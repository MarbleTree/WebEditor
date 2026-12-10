// WE-M1.4-P.2b: the bidirectional DOM position bridge (AD-P05, directive §§4-9, plan §7.1 RA-01..RA-06).
//
// This module is the only path in the browser layer between a DOM coordinate and a canonical logical coordinate. Both
// directions are separate published operations, and both obey the same rules:
//
//   - The engine-owned snapshot remains the sole authority (AD-P01). The bridge reads it through the published query
//     surface and never writes it; it holds no document text, no parallel tree and no reconstructed content (RA-05).
//   - A DOM node is accepted only on renderer-issued provenance (AD-S01, PO-01). No DOM attribute, class name, element
//     name or caller-supplied record is ownership proof, and root containment alone proves nothing (PO-04).
//   - The UTF-16/code-point scale conversion is delegated entirely to the P.2a offset map (B-02). Nothing here re-derives
//     it, and nothing here performs Unicode normalization or grapheme segmentation (CC-07).
//   - Caret legality is answered only by the published engine query `resolvePosition`, whose `context.caret` reports
//     whether the exact coordinate supplied is a caret boundary. `normalizePosition` is deliberately never called,
//     because it relocates a coordinate rather than reporting whether it may be used (CC-16, directive §9).
//   - Nothing is snapped. An offset inside a surrogate pair, inside a grapheme cluster, inside an atomic inline item or
//     inside a placeholder is refused with its own reason, and the addressable boundaries around it are reported as
//     separate fields so a developer can see them without the bridge adopting one (CC-01, CC-10).
//
// ## Aggregate index accounting (directive C01)
//
// P.2a charged one run's pair entries against `maxBridgeIndexEntries`. A projection-wide index must charge the whole
// projection against one allowance, so this module owns one aggregate budget per projection generation, with a closed
// inventory of four retained entry kinds:
//
// | Entry kind | What it is |
// |---|---|
// | `pair-index-element` | one 4-byte element of a run's surrogate-pair index, charged by the offset map itself |
// | `run-record` | one coordinate record per projected text-bearing run, holding its map and its logical span |
// | `node-association` | one retained reference per addressable DOM node, i.e. exactly the renderer's `addressableNodes` |
// | `container-record` | one record per text-bearing flow container, holding its element, its affordance, its child-slot
// | | table and its cumulative-offset prefix - one prefix element per occurrence plus one terminal element, which is
// | | why it is charged only after that container's occurrences have been charged as run records |
//
// Capacity is reserved *before* each allocation: a run's pair count is discovered by the bounded counting pass in
// `offsetMap.ts`, charged against the running remainder, and only then is that run's map built with a gate no larger
// than what was reserved for it. An aggregate overflow is therefore discovered before the oversized allocation, not after
// it (RA-01), and the whole index is refused atomically, leaving the read-only projection exactly as it was (RA-02).
//
// ## Conversion-work accounting (directive C02)
//
// `maxConversionSteps` bounds **one complete coordinate conversion**, not each stage of one. The bridge charges one
// continuous budget across the provenance lookup, the ancestor walk to the projected root, the container and run lookups,
// the child-slot resolution and the offset map's binary-search comparisons, and refuses when the total would exceed the
// allowance. Canonical engine work is counted separately as `delegatedCalls` and is **not** charged against
// `maxConversionSteps`: this allowance bounds the browser layer's comparison work, not all canonical engine work and
// not wall-clock latency (RA-04, directive C02).
//
// ## Lifecycle (directive §8, Q-P2-03)
//
// The index is built eagerly for each committed projection generation and released when that generation is superseded or
// the session is disposed (RA-03). A refused index construction leaves the read-only document viewable and makes
// coordinate conversion explicitly unavailable; an obsolete index is never used as a fallback for a new projection.

import type { Snapshot } from '../../src/snapshot/snapshot';
import type { SnapshotAddress } from '../../src/traversal/types';
import type { PositionContext, PositionContextResult } from '../../src/selection/types';

import { EngineModule, isEngineModule } from './engine';
import { PlaygroundCode } from './codes';
import { PresentationAllowances, allowancesOf } from './limits';
import { buildOffsetMap, countSurrogatePairs, OffsetMap } from './offsetMap';
import { pathKeyOf, PROVENANCE_KIND } from './renderer';
import type { FlowRenderer, RenderOutcome } from './renderer';

/**
 * The affinity a coordinate carries at the bridge boundary (directive §5: affinity is required, never inferred).
 *
 * The two spellings are the engine's own `POSITION_AFFINITY` values. The equivalence is asserted in the unit tests
 * rather than imported, so the shipped browser artifact keeps no runtime dependency on engine internals.
 */
export const BRIDGE_AFFINITY = {
    upstream: 'upstream',
    downstream: 'downstream',
} as const;

export type BridgeAffinity = (typeof BRIDGE_AFFINITY)[keyof typeof BRIDGE_AFFINITY];

/** A resolved coordinate. Every field is a scalar, a node reference or an engine address; none carries document text. */
export interface BridgeCoordinate {
    ok: true;
    /** The renderer-owned node the coordinate resolves to. */
    node: Text | HTMLElement;
    /** UTF-16 offset inside a text node, or child index inside an element. */
    domOffset: number;
    /** The canonical container the coordinate belongs to, as the renderer issued it. */
    container: SnapshotAddress;
    /** Code-point offset inside that container, on the engine's own scale. */
    logicalOffset: number;
    affinity: BridgeAffinity;
    /** Always true: a coordinate this module returns was proven a caret boundary by the engine. */
    caret: true;
    atContainerStart: boolean;
    atContainerEnd: boolean;
    /** The container-relative cluster span around the caret, or -1/-1 when the engine reported none. */
    graphemeStartOffset: number;
    graphemeEndOffset: number;
    /** Browser-layer comparison work charged by this conversion (C02). */
    steps: number;
    /** Canonical engine calls made by this conversion, counted separately from `steps`. */
    delegatedCalls: number;
}

/** A refused coordinate. The nearest addressable boundaries are reported; none of them is adopted. */
export interface BridgeRefusal {
    ok: false;
    /** The interaction contract's refusal code, kept distinct across invalid/unmappable/foreign/stale conditions. */
    code: PlaygroundCode;
    /** A machine-readable sub-reason, never authored content. */
    reason: string;
    steps: number;
    delegatedCalls: number;
    /** The allowance a budget refusal hit, or null. */
    limit: number | null;
    /** What a budget or aggregate refusal counted, when it counted anything. */
    counted: number | null;
    /** The two addressable boundaries around an unmappable coordinate, in the caller's own scale. */
    lowerBound: number | null;
    upperBound: number | null;
}

export type BridgeConversion = BridgeCoordinate | BridgeRefusal;

/** The state of the coordinate index for the projection generation in force. Scalars only (RA-06). */
export interface BridgeIndexSummary {
    /** True when a coordinate index is in force and conversion is available. */
    available: boolean;
    /** The projection generation the index belongs to, or the generation in force when none is. */
    generation: number;
    containers: number;
    runs: number;
    addressableNodes: number;
    pairIndexEntries: number;
    /** Aggregate entries retained against `maxBridgeIndexEntries`. */
    entriesUsed: number;
    entryAllowance: number;
    stepAllowance: number;
    /** The refusal that made conversion unavailable, when there is one. */
    code: PlaygroundCode | null;
    reason: string;
    /** Aggregate entries the counting pass needed when the refusal was an aggregate overflow. */
    countedEntries: number;
    /** Allowance configuration faults carried by any built map, reported rather than defaulted (C03). */
    faults: string[];
}

/** One projected text-bearing run: its DOM pair, its coordinate map and the logical span it contributes. */
interface RunIndex {
    readonly inlineIndex: number;
    readonly wrapper: HTMLElement;
    readonly text: Text;
    readonly map: OffsetMap;
    readonly startOffset: number;
    readonly endOffset: number;
}

/** One text-bearing flow container and the presentation-order model of its children. */
interface ContainerIndex {
    readonly key: string;
    readonly address: SnapshotAddress;
    readonly element: HTMLElement;
    /** The caret affordance for an empty flow block, or null when the block has occurrences. */
    readonly affordance: HTMLElement | null;
    /** The occurrence each child projects, in DOM order; -1 marks the caret affordance. */
    readonly slots: readonly number[];
    /** Cumulative logical offsets, one longer than the occurrence list (coverage invariant I-02 parity). */
    readonly prefix: readonly number[];
    readonly runs: Map<number, RunIndex>;
    readonly occurrenceCount: number;
    readonly logicalLength: number;
}

/** The index for one projection generation. Released wholesale when that generation is superseded. */
interface ProjectionIndex {
    readonly generation: number;
    readonly snapshot: Snapshot;
    readonly containers: Map<string, ContainerIndex>;
    readonly entriesUsed: number;
    readonly pairEntries: number;
    readonly runRecords: number;
    readonly nodeAssociations: number;
    readonly containerRecords: number;
    readonly faults: string[];
}

/** A construction refusal: no coordinate index could be built for this projection. */
interface IndexRefusal {
    readonly code: PlaygroundCode;
    readonly reason: string;
    readonly counted: number;
    readonly limit: number;
}

export class CoordinateBridge {
    private readonly engine: EngineModule;
    private readonly renderer: FlowRenderer;
    private readonly allowances: PresentationAllowances;

    private index: ProjectionIndex | null = null;
    private refusal: IndexRefusal | null = null;
    private disposed = false;

    /**
     * Bind the bridge to the engine, the renderer that issues provenance and the session's one effective allowance record.
     *
     * The allowance record must be the session's own resolved object, so the bridge enforces the same gates as the session,
     * renderer and diagnostic collector by reference rather than by copying values (C03). A record with faults, or one
     * this module would have to rebuild, is rejected here as well as in the session: a bridge can never be built on
     * unnoticed default substitution.
     */
    constructor(engine: EngineModule, renderer: FlowRenderer, allowances: PresentationAllowances) {
        if (!isEngineModule(engine)) {
            throw new TypeError('the coordinate bridge was not given the published engine module');
        }
        const resolved = allowancesOf(allowances);
        if (resolved.faults.length > 0 || resolved.allowances !== allowances) {
            throw new TypeError(
                'the coordinate bridge requires the session\'s own fault-free effective allowance record: '
                + resolved.faults.join('; '));
        }
        this.engine = engine;
        this.renderer = renderer;
        this.allowances = allowances;
    }

    /**
     * Establish the coordinate index for a newly committed projection generation (directive §8, Q-P2-03).
     *
     * The session calls this only after a projection has completed and been adopted, so a refused replacement never
     * disturbs the index that is in force. The previous generation's index is released here, which is what keeps a
     * long session that re-projects repeatedly from accumulating indexes (RA-03).
     */
    attach(snapshot: Snapshot, outcome: RenderOutcome): void {
        this.index = null;
        this.refusal = null;
        this.disposed = false;
        if (!outcome.ok) {
            // Defensive: the session does not call this for a refused projection. Reported rather than guessed at.
            this.refusal = {
                code: 'oversizeProjection',
                reason: 'projection-unavailable',
                counted: 0,
                limit: this.allowances.maxBridgeIndexEntries,
            };
            return;
        }
        const built = this.build(snapshot, outcome);
        if (built === null) {
            // RA-02: the partial index is discarded and the refusal is typed. The read-only projection stays.
            return;
        }
        this.index = built;
    }

    /** Release every generation-scoped resource. The session calls this on disposal. */
    detach(): void {
        this.index = null;
        this.refusal = null;
        this.disposed = true;
    }

    /**
     * Convert a DOM coordinate into a canonical logical coordinate.
     *
     * Ownership is proved first, in the order the interaction contract distinguishes the refusals: a node this renderer
     * never stamped is foreign, a node stamped by a superseded projection is stale, and a stamped node that no longer
     * descends from the projected root is outside the projection. Only then is the coordinate itself examined.
     */
    mapDomPosition(node: Node | null, domOffset: number, affinity: string,
        projectionGeneration?: number): BridgeConversion {
        let steps = 0;
        let delegated = 0;

        if (this.disposed) {
            return this.refuse('sessionDisposed', 'the session has been disposed');
        }
        if (projectionGeneration !== undefined && projectionGeneration !== null
            && projectionGeneration !== this.renderer.projectionId()) {
            return this.refuse('staleGeneration', 'the coordinate names projection generation '
                + projectionGeneration + ' while generation ' + this.renderer.projectionId() + ' is in force');
        }
        if (this.index === null) {
            return this.unavailable(steps, delegated);
        }
        if (affinity !== BRIDGE_AFFINITY.upstream && affinity !== BRIDGE_AFFINITY.downstream) {
            return this.refuse('invalidPosition', 'affinity is required and must be upstream or downstream');
        }
        if (node === null) {
            return this.refuse('invalidPosition', 'no DOM node was supplied');
        }

        // PO-01: the node itself is looked up in the current generation's provenance. Nothing else is ownership proof.
        const provenance = this.renderer.provenanceOf(node);
        steps += 1;
        if (provenance === null) {
            if (this.renderer.wasEverStamped(node)) {
                return this.refuse('staleNode', 'the node was stamped by a superseded projection', steps, delegated);
            }
            return this.refuse('outsideProjection', 'the node is not one this projection created', steps, delegated);
        }

        // PO-04: containment in the root is not enough. The node must still descend from the root actually in force.
        const outcome = this.renderer.activeOutcome();
        if (outcome === null || !outcome.ok || outcome.root === null) {
            return this.refuse('outsideProjection', 'no projection is in force', steps, delegated);
        }
        const walk = this.ancestorWalk(node, outcome.root);
        steps += walk.hops;
        if (!walk.connected) {
            return this.refuse('outsideProjection', 'the node does not descend from the projected root', steps,
                delegated);
        }

        if (!provenance.addressable) {
            // The record names the refusal its own category decided: a read-only or non-text-bearing projection is
            // outside the addressable projection (CC-11), while a placeholder, label, line break or tab interior is
            // simply unmappable (CC-08/CC-09/CC-10).
            return this.refuse(provenance.refusal === null ? 'positionUnmappable' : provenance.refusal,
                provenance.reason === '' ? 'the node has no addressable interior' : provenance.reason, steps,
                delegated);
        }

        const container = this.index.containers.get(provenance.containerKey);
        steps += 1;
        if (container === undefined) {
            return this.refuse('positionUnmappable', 'the node\'s container is not in the coordinate index', steps,
                delegated);
        }

        let logicalOffset = 0;

        if (provenance.kind === PROVENANCE_KIND.run) {
            const run = container.runs.get(provenance.inlineIndex);
            steps += 1;
            if (run === undefined) {
                return this.refuse('positionUnmappable', 'index-occurrence-mismatch', steps, delegated);
            }
            if (node.nodeType === 3) {
                // A text-node offset is expressed in UTF-16 code units and converted by the P.2a map (B-02).
                const converted = this.toCodePoint(run.map, domOffset, steps);
                steps = converted.steps;
                if (!converted.ok) {
                    return this.fromConversion(converted, run.map, steps, delegated);
                }
                logicalOffset = run.startOffset + converted.offset;
            } else if (node.nodeType === 1) {
                // The run wrapper: only its child boundaries are coordinates, and they are the run's own two ends.
                const boundary = this.wrapperBoundary(node as HTMLElement, domOffset);
                if (boundary === null) {
                    return this.refuse('invalidPosition', 'the offset is outside the run wrapper\'s child count',
                        steps, delegated, (node as HTMLElement).childNodes.length, domOffset, 0,
                        (node as HTMLElement).childNodes.length);
                }
                logicalOffset = boundary === 'start' ? run.startOffset : run.endOffset;
            } else {
                return this.refuse('positionUnmappable', 'the node type carries no coordinate', steps, delegated);
            }
        } else if (provenance.kind === PROVENANCE_KIND.affordance) {
            // The empty-paragraph caret affordance stands for logical offset zero and for nothing else (CC-12).
            if (domOffset !== 0) {
                return this.refuse('invalidPosition', 'the caret affordance has no children', steps, delegated, 0,
                    domOffset, 0, 0);
            }
            logicalOffset = 0;
        } else if (provenance.kind === PROVENANCE_KIND.container) {
            // An element child boundary, accepted only when the child-slot table resolves it to one coordinate in this
            // container.
            if (container.element.childNodes.length !== container.slots.length) {
                return this.refuse('projectionStale', 'the projected container no longer matches its child-slot table',
                    steps, delegated);
            }
            if (!Number.isSafeInteger(domOffset) || domOffset < 0 || domOffset > container.slots.length) {
                return this.refuse('invalidPosition', 'the offset is outside the projected child count', steps,
                    delegated, container.slots.length, domOffset, 0, container.slots.length);
            }
            if (domOffset === container.slots.length) {
                logicalOffset = container.logicalLength;
            } else {
                const slot = container.slots[domOffset];
                steps += 1;
                logicalOffset = slot < 0 ? 0 : container.prefix[slot];
            }
        } else {
            return this.refuse('positionUnmappable', 'the node kind carries no coordinate', steps, delegated);
        }

        // Directive §9: the published engine query proves the coordinate exists and whether it is a legal caret. It
        // never relocates the coordinate it was given, and nothing here adopts a changed one.
        const resolved = this.engine.resolvePosition(this.index.snapshot, {
            container: container.address,
            offset: logicalOffset,
            affinity,
        });
        delegated += 1;
        const statusRefusal = this.mapEngineStatus(resolved, steps, delegated);
        if (statusRefusal !== null) {
            return statusRefusal;
        }
        const context = resolved.context as PositionContext;
        if (context.caret !== true) {
            // A code-point coordinate inside a grapheme cluster is a valid coordinate and not a legal caret. It is
            // refused; the cluster's two boundaries are reported separately (CC-07, CC-10).
            const grapheme = context.grapheme;
            return this.refuse('positionUnmappable', 'the offset is inside a grapheme cluster and is not a caret',
                steps, delegated, null, null,
                grapheme === null ? null : grapheme.startOffset,
                grapheme === null ? null : grapheme.endOffset);
        }

        return {
            ok: true,
            // The node type was proven in the branch above: a projected run's text node, a run wrapper, a flow
            // container element or a caret affordance span - all of which are Text or HTMLElement.
            node: node.nodeType === 3 ? node as Text : node as HTMLElement,
            domOffset,
            container: container.address,
            logicalOffset,
            affinity: affinity as BridgeAffinity,
            caret: true,
            atContainerStart: context.atContainerStart,
            atContainerEnd: context.atContainerEnd,
            graphemeStartOffset: context.grapheme === null ? -1 : context.grapheme.startOffset,
            graphemeEndOffset: context.grapheme === null ? -1 : context.grapheme.endOffset,
            steps,
            delegatedCalls: delegated,
        };
    }

    /**
     * Convert a canonical logical coordinate into a DOM coordinate.
     *
     * The position is proved against the active snapshot through the published engine API before any DOM is produced,
     * so a coordinate the engine does not accept never becomes a DOM caret here. The returned node is always a node
     * this projection created, and it is re-proved owned and connected before it is handed back. Nothing is fabricated
     * and nothing is snapped to a nearby supported coordinate.
     */
    mapLogicalPosition(snapshot: Snapshot | null, container: SnapshotAddress | null, offset: number,
        affinity: string, projectionGeneration?: number): BridgeConversion {
        let steps = 0;
        let delegated = 0;

        if (this.disposed) {
            return this.refuse('sessionDisposed', 'the session has been disposed');
        }
        if (projectionGeneration !== undefined && projectionGeneration !== null
            && projectionGeneration !== this.renderer.projectionId()) {
            return this.refuse('staleGeneration', 'the coordinate names projection generation '
                + projectionGeneration + ' while generation ' + this.renderer.projectionId() + ' is in force');
        }
        if (this.index === null) {
            return this.unavailable(steps, delegated);
        }
        if (snapshot === null) {
            return this.refuse('invalidPosition', 'no snapshot was supplied');
        }
        if (snapshot.identity !== this.renderer.projectedIdentity()) {
            return this.refuse('snapshotStale', 'the snapshot supplied is not the one the projection was built from',
                steps, delegated);
        }
        if (container === null || typeof container.snapshotId !== 'string' || !Array.isArray(container.path)) {
            return this.refuse('invalidPosition', 'the container address is not a structural address');
        }
        if (!Number.isSafeInteger(offset) || offset < 0) {
            return this.refuse('invalidPosition', 'the logical offset is not a non-negative safe integer');
        }
        if (affinity !== BRIDGE_AFFINITY.upstream && affinity !== BRIDGE_AFFINITY.downstream) {
            return this.refuse('invalidPosition', 'affinity is required and must be upstream or downstream');
        }

        // Directive §9: prove the position exists and is a legal caret using the accepted published API. This is the
        // only authority for caret legality, and it is consulted before any DOM node is chosen.
        const resolved = this.engine.resolvePosition(snapshot, {
            container,
            offset,
            affinity,
        });
        delegated += 1;
        const statusRefusal = this.mapEngineStatus(resolved, steps, delegated);
        if (statusRefusal !== null) {
            return statusRefusal;
        }
        const context = resolved.context as PositionContext;
        if (context.caret !== true) {
            const grapheme = context.grapheme;
            return this.refuse('positionUnmappable', 'the offset is inside a grapheme cluster and is not a caret',
                steps, delegated, null, null,
                grapheme === null ? null : grapheme.startOffset,
                grapheme === null ? null : grapheme.endOffset);
        }

        const key = pathKeyOf(container.path);
        steps += 1;
        if (key === null) {
            return this.refuse('invalidPosition', 'the container path is outside the accepted container vocabulary',
                steps, delegated);
        }
        const record = this.index.containers.get(key);
        if (record === undefined) {
            // The engine accepts the address but this projection does not project it as an addressable container:
            // read-only structural projections and non-flow blocks land here (CC-11).
            return this.refuse('outsideProjection', 'the container is not an addressable projected container', steps,
                delegated);
        }
        if (context.container.logicalLength !== record.logicalLength) {
            // The derived prefix and the engine's own container length disagree. Refused rather than reconciled.
            return this.refuse('positionUnmappable', 'index-logical-length-mismatch', steps, delegated,
                context.container.logicalLength, record.logicalLength, null, null);
        }
        if (record.element.childNodes.length !== record.slots.length) {
            return this.refuse('projectionStale', 'the projected container no longer matches its child-slot table',
                steps, delegated);
        }

        const projectionRoot = this.renderer.activeOutcome()!.root as Node;
        const inline = context.inline;

        if (inline !== null && inline.type === 'text' && inline.atomic !== true) {
            // The engine's own affinity resolution names the text run the caret belongs to, so the tie-break between
            // equivalent adjacent-run boundaries is decided by the accepted engine's affinity rather than by a competing
            // rule here. The caret is placed in that run's text node at the UTF-16 offset the accepted map derives, which
            // covers both an interior offset and either end of the run.
            const run = record.runs.get(inline.index);
            steps += 1;
            if (run === undefined) {
                return this.refuse('positionUnmappable', 'index-occurrence-mismatch', steps, delegated);
            }
            if (context.runRelativeOffset < 0 || context.runRelativeOffset > run.map.codePointLength) {
                // The engine's own run-relative offset disagrees with this projection's run record. Refused, not repaired.
                return this.refuse('positionUnmappable', 'run-offset-out-of-range', steps, delegated,
                    run.map.codePointLength, context.runRelativeOffset, 0, run.map.codePointLength);
            }
            const converted = this.toUtf16(run.map, context.runRelativeOffset, steps);
            steps = converted.steps;
            if (!converted.ok) {
                return this.fromConversion(converted, run.map, steps, delegated);
            }
            if (!this.stillOwned(run.text) || !this.ancestorWalk(run.text, projectionRoot).connected) {
                return this.refuse('projectionStale', 'the run\'s text node is no longer part of the projection', steps,
                    delegated);
            }
            return {
                ok: true,
                node: run.text,
                domOffset: converted.offset,
                container: record.address,
                logicalOffset: offset,
                affinity: affinity as BridgeAffinity,
                caret: true,
                atContainerStart: context.atContainerStart,
                atContainerEnd: context.atContainerEnd,
                graphemeStartOffset: context.grapheme === null ? -1 : context.grapheme.startOffset,
                graphemeEndOffset: context.grapheme === null ? -1 : context.grapheme.endOffset,
                steps,
                delegatedCalls: delegated,
            };
        }

        // The engine named no text run for this coordinate: it is a container boundary, or a boundary beside a non-text
        // inline. The child index is chosen by affinity alone from the child-slot table, so each affinity gets one
        // unambiguous DOM position and the two spellings of an equivalent boundary are separated deterministically.
        let domNode: Text | HTMLElement;
        let domOffset: number;
        if (record.occurrenceCount === 0) {
            if (offset !== 0) {
                return this.refuse('invalidPosition', 'the offset is beyond the empty container\'s length', steps,
                    delegated, record.logicalLength, offset, 0, record.logicalLength);
            }
            if (record.affordance === null) {
                return this.refuse('positionUnmappable', 'the empty container has no caret affordance', steps,
                    delegated);
            }
            domNode = record.affordance;
            domOffset = 0;
        } else {
            const downstream = affinity === BRIDGE_AFFINITY.downstream;
            let childIndex: number;
            if (downstream) {
                // The first child whose span starts at or after the offset.
                childIndex = record.slots.length;
                for (let slot = 0; slot < record.slots.length; slot += 1) {
                    steps += 1;
                    const occurrence = record.slots[slot];
                    if (occurrence < 0) {
                        continue;
                    }
                    if (record.prefix[occurrence] >= offset) {
                        childIndex = slot;
                        break;
                    }
                }
            } else {
                // The last child whose span ends at or before the offset, then one past it.
                childIndex = 0;
                for (let slot = 0; slot < record.slots.length; slot += 1) {
                    steps += 1;
                    const occurrence = record.slots[slot];
                    if (occurrence < 0) {
                        continue;
                    }
                    if (record.prefix[occurrence + 1] <= offset) {
                        childIndex = slot + 1;
                    }
                }
            }
            domNode = record.element;
            domOffset = childIndex;
        }

        if (!this.stillOwned(domNode) || !this.ancestorWalk(domNode, projectionRoot).connected) {
            return this.refuse('projectionStale', 'the resolved node is no longer part of the projection', steps,
                delegated);
        }

        return {
            ok: true,
            node: domNode,
            domOffset,
            container: record.address,
            logicalOffset: offset,
            affinity: affinity as BridgeAffinity,
            caret: true,
            atContainerStart: context.atContainerStart,
            atContainerEnd: context.atContainerEnd,
            graphemeStartOffset: context.grapheme === null ? -1 : context.grapheme.startOffset,
            graphemeEndOffset: context.grapheme === null ? -1 : context.grapheme.endOffset,
            steps,
            delegatedCalls: delegated,
        };
    }

    /** The state of the coordinate index, as a host may display it. Scalars only (RA-06). */
    indexSummary(): BridgeIndexSummary {
        if (this.index === null) {
            return {
                available: false,
                generation: this.renderer.projectionId(),
                containers: 0,
                runs: 0,
                addressableNodes: 0,
                pairIndexEntries: 0,
                entriesUsed: 0,
                entryAllowance: this.allowances.maxBridgeIndexEntries,
                stepAllowance: this.allowances.maxConversionSteps,
                code: this.refusal === null ? null : this.refusal.code,
                reason: this.refusal === null ? '' : this.refusal.reason,
                countedEntries: this.refusal === null ? 0 : this.refusal.counted,
                faults: [],
            };
        }
        let runs = 0;
        let pairs = 0;
        const faults: string[] = [];
        for (const container of this.index.containers.values()) {
            for (const run of container.runs.values()) {
                runs += 1;
                pairs += run.map.surrogatePairCount;
                for (const fault of run.map.allowanceFaults()) {
                    if (faults.indexOf(fault) < 0) {
                        faults.push(fault);
                    }
                }
            }
        }
        return {
            available: true,
            generation: this.index.generation,
            containers: this.index.containers.size,
            runs,
            addressableNodes: this.index.nodeAssociations,
            pairIndexEntries: pairs,
            entriesUsed: this.index.entriesUsed,
            entryAllowance: this.allowances.maxBridgeIndexEntries,
            stepAllowance: this.allowances.maxConversionSteps,
            code: null,
            reason: '',
            countedEntries: 0,
            faults,
        };
    }

    /**
     * Build the whole index for one projection generation, or refuse it without leaving a partial index behind.
     *
     * The four entry kinds of the closed inventory are charged per container, before that container's records are
     * allocated, against one running aggregate. Nothing is allocated for a container whose cost does not fit.
     */
    private build(snapshot: Snapshot, outcome: RenderOutcome): ProjectionIndex | null {
        const allowance = this.allowances.maxBridgeIndexEntries;
        const records = this.renderer.addressableRecords();

        // The node associations are exactly the renderer's addressable nodes, so they are known before anything is
        // allocated here, and each container's share of them is charged with that container's own record.
        const groups = new Map<string, { address: SnapshotAddress; nodes: number }>();
        for (const record of records) {
            if (record.containerAddress === null) {
                this.refusal = { code: 'positionUnmappable', reason: 'provenance-without-container', counted: 0,
                    limit: allowance };
                return null;
            }
            const existing = groups.get(record.containerKey);
            if (existing === undefined) {
                groups.set(record.containerKey, { address: record.containerAddress, nodes: 1 });
            } else {
                existing.nodes += 1;
            }
        }

        const containers = new Map<string, ContainerIndex>();
        let reserved = 0;
        let pairEntries = 0;
        let runRecords = 0;
        let nodeAssociations = 0;
        let containerRecords = 0;
        const faults: string[] = [];

        for (const group of groups.values()) {
            if (reserved + group.nodes + 1 > allowance) {
                this.refusal = { code: 'oversizeProjection', reason: 'aggregateIndexBudgetExceeded',
                    counted: reserved + group.nodes + 1, limit: allowance };
                return null;
            }
            reserved += group.nodes + 1;
            nodeAssociations += group.nodes;
            containerRecords += 1;

            const key = pathKeyOf(group.address.path);
            if (key === null) {
                this.refusal = { code: 'invalidPosition', reason: 'container-path-unkeyable', counted: 0,
                    limit: allowance };
                return null;
            }

            // The element is the one this projection created for that address. The connectivity gate in `elementOf`
            // is deliberately not applied here: the index is built during the commit, before the host attaches the
            // new root, and every conversion re-proves that the node still descends from the root in force.
            const element = this.renderer.handleOf(group.address);
            if (element === null) {
                this.refusal = { code: 'projectionStale', reason: 'container-element-unavailable', counted: 0,
                    limit: allowance };
                return null;
            }

            const occurrences = snapshot.inlineContentOf(group.address).occurrences;

            // The child-slot table comes from the projection's own stamped children. Provenance is what makes a child
            // mean an occurrence; DOM order only supplies presentation order, and the sequence is cross-checked against
            // the occurrence list so a disagreement is a refusal rather than a wrong coordinate.
            const slots: number[] = [];
            let affordance: HTMLElement | null = null;
            // Which child projects which occurrence. The run records are bound through this map rather than by child
            // position, so a run can never be attached to a node that does not name it.
            const childOf = new Map<number, Node>();
            const children = element.childNodes;
            for (let index = 0; index < children.length; index += 1) {
                const child = children[index];
                const provenance = this.renderer.provenanceOf(child);
                if (provenance === null) {
                    this.refusal = { code: 'projectionStale', reason: 'unstamped-child-in-container', counted: 0,
                        limit: allowance };
                    return null;
                }
                if (provenance.inlineIndex < 0) {
                    if (provenance.kind !== PROVENANCE_KIND.affordance) {
                        this.refusal = { code: 'positionUnmappable', reason: 'non-coordinate-child-in-container',
                            counted: 0, limit: allowance };
                        return null;
                    }
                    affordance = child as HTMLElement;
                    slots.push(-1);
                    continue;
                }
                slots.push(provenance.inlineIndex);
                childOf.set(provenance.inlineIndex, child);
            }

            let expected = 0;
            for (const slot of slots) {
                if (slot < 0) {
                    continue;
                }
                if (slot !== expected) {
                    this.refusal = { code: 'positionUnmappable', reason: 'index-occurrence-mismatch', counted: 0,
                        limit: allowance };
                    return null;
                }
                expected += 1;
            }
            if (expected !== occurrences.length) {
                this.refusal = { code: 'positionUnmappable', reason: 'index-occurrence-count-mismatch', counted: 0,
                    limit: allowance };
                return null;
            }

            const prefix: number[] = [0];
            const runs = new Map<number, RunIndex>();
            for (let index = 0; index < occurrences.length; index += 1) {
                const occurrence = occurrences[index];
                let length = 1;
                if (occurrence.type === 'text') {
                    // Reserve this run's cost against the running aggregate, then build its map with a gate no larger
                    // than what was reserved for it. The pair count comes from the same bounded counting pass the map
                    // itself uses, so the reservation and the allocation cannot disagree.
                    const remaining = allowance - reserved;
                    const counted = countSurrogatePairs(occurrence.text, remaining < 0 ? 0 : remaining);
                    if (!counted.ok) {
                        if (counted.reason === 'malformedText') {
                            this.refusal = { code: 'positionUnmappable', reason: 'index-malformed-text', counted: 0,
                                limit: allowance };
                            return null;
                        }
                        if (counted.reason !== 'overLimit') {
                            // The engine published something that is not a string for a text occurrence. Reported,
                            // never repaired.
                            this.refusal = { code: 'positionUnmappable', reason: 'index-text-not-a-string', counted: 0,
                                limit: allowance };
                            return null;
                        }
                        this.refusal = { code: 'oversizeProjection', reason: 'aggregateIndexBudgetExceeded',
                            counted: reserved + 1 + counted.countedPairs, limit: allowance };
                        return null;
                    }
                    const pairCount = counted.count;
                    if (reserved + 1 + pairCount > allowance) {
                        this.refusal = { code: 'oversizeProjection', reason: 'aggregateIndexBudgetExceeded',
                            counted: reserved + 1 + pairCount, limit: allowance };
                        return null;
                    }
                    reserved += 1 + pairCount;

                    const built = buildOffsetMap(occurrence.text, {
                        ...this.allowances,
                        maxBridgeIndexEntries: pairCount === 0 ? 1 : pairCount,
                        maxConversionSteps: this.allowances.maxConversionSteps,
                    });
                    if (!built.ok) {
                        this.refusal = { code: 'oversizeProjection', reason: 'index-construction-refused', counted:
                            reserved, limit: allowance };
                        return null;
                    }
                    const map = built.map;
                    for (const fault of map.allowanceFaults()) {
                        if (faults.indexOf(fault) < 0) {
                            faults.push(fault);
                        }
                    }
                    if (map.surrogatePairCount !== pairCount) {
                        this.refusal = { code: 'positionUnmappable', reason: 'index-pair-count-disagreement', counted:
                            0, limit: allowance };
                        return null;
                    }
                    length = map.codePointLength;
                    pairEntries += map.surrogatePairCount;
                    runRecords += 1;

                    const wrapper = childOf.get(index);
                    if (wrapper === undefined || wrapper.nodeType !== 1) {
                        this.refusal = { code: 'projectionStale', reason: 'run-wrapper-unavailable', counted: 0,
                            limit: allowance };
                        return null;
                    }
                    const textNode = wrapper.childNodes[0];
                    if (textNode === undefined || textNode.nodeType !== 3) {
                        this.refusal = { code: 'projectionStale', reason: 'run-text-node-unavailable', counted: 0,
                            limit: allowance };
                        return null;
                    }
                    runs.set(index, {
                        inlineIndex: index,
                        wrapper: wrapper as HTMLElement,
                        text: textNode as Text,
                        map,
                        startOffset: prefix[index],
                        endOffset: prefix[index] + length,
                    });
                }
                prefix.push(prefix[index] + length);
            }

            // Coverage invariant I-02: the projection must expose logicalLength + 1 caret positions. The engine's own
            // container length is the authority for that figure, so the derived prefix is proved against it once here
            // rather than being trusted and re-checked on every conversion.
            const proof = this.engine.resolvePosition(snapshot, {
                container: group.address,
                offset: 0,
                affinity: BRIDGE_AFFINITY.downstream,
            });
            if (proof.status !== 'ok' || proof.context === null
                || proof.context.container.logicalLength !== prefix[occurrences.length]) {
                this.refusal = { code: 'positionUnmappable', reason: 'index-logical-length-mismatch', counted: 0,
                    limit: allowance };
                return null;
            }

            containers.set(key, {
                key,
                address: group.address,
                element,
                affordance,
                slots,
                prefix,
                runs,
                occurrenceCount: occurrences.length,
                logicalLength: prefix[occurrences.length],
            });
        }

        return {
            generation: this.renderer.projectionId(),
            snapshot,
            containers,
            entriesUsed: reserved,
            pairEntries,
            runRecords,
            nodeAssociations,
            containerRecords,
            faults,
        };
    }

    /** Walk to the projected root once, reporting both connectivity and the hops charged. */
    private ancestorWalk(node: Node, root: Node): { connected: boolean; hops: number } {
        let hops = 0;
        let cursor: Node | null = node;
        while (cursor !== null && cursor !== root) {
            cursor = cursor.parentNode;
            hops += 1;
            if (hops > 4096) {
                break;
            }
        }
        return { connected: cursor === root, hops };
    }

    /** A node the generation in force stamped. */
    private stillOwned(node: Node): boolean {
        const provenance = this.renderer.provenanceOf(node);
        return provenance !== null && provenance.projectionGeneration === this.renderer.projectionId();
    }

    /** Which end of a run wrapper a child boundary is, or null when it is not a boundary at all. */
    private wrapperBoundary(wrapper: HTMLElement, domOffset: number): 'start' | 'end' | null {
        if (domOffset === 0) {
            return 'start';
        }
        if (domOffset === wrapper.childNodes.length) {
            return 'end';
        }
        return null;
    }

    private refuse(code: PlaygroundCode, reason: string, steps = 0, delegatedCalls = 0, limit: number | null = null,
        counted: number | null = null, lowerBound: number | null = null,
        upperBound: number | null = null): BridgeRefusal {
        return { ok: false, code, reason, steps, delegatedCalls, limit, counted, lowerBound, upperBound };
    }

    /** The refusal a conversion gets when no coordinate index is in force (RA-02, directive §8). */
    private unavailable(steps: number, delegatedCalls: number): BridgeRefusal {
        return this.refuse('oversizeProjection', this.refusal === null
            ? 'coordinate-index-unavailable'
            : 'coordinate-index-unavailable:' + this.refusal.reason, steps, delegatedCalls,
            this.refusal === null ? this.allowances.maxBridgeIndexEntries : this.refusal.limit,
            this.refusal === null ? null : this.refusal.counted, null, null);
    }

    /** Map an engine position status onto the interaction contract's refusal vocabulary. */
    private mapEngineStatus(resolved: PositionContextResult, steps: number,
        delegatedCalls: number): BridgeRefusal | null {
        if (resolved.status === 'ok' && resolved.context !== null) {
            return null;
        }
        switch (resolved.status) {
            case 'snapshot-mismatch':
                return this.refuse('snapshotStale', 'the address is not qualified by the snapshot in force', steps,
                    delegatedCalls);
            case 'refused':
                // A container the engine will not treat as text-bearing is outside the addressable projection (CC-11).
                return this.refuse('outsideProjection', 'the container is not a text-bearing projection target', steps,
                    delegatedCalls);
            case 'not-found':
            case 'boundary':
                return this.refuse('invalidPosition', 'the container address does not resolve', steps, delegatedCalls);
            case 'invalid':
                return this.refuse('invalidPosition', 'the supplied coordinate is not a valid position', steps,
                    delegatedCalls);
            default:
                return this.refuse('invalidPosition', 'the engine refused the position: ' + resolved.status, steps,
                    delegatedCalls);
        }
    }

    /**
     * One text-node offset to a code-point offset, charged against the one conversion allowance (C02).
     *
     * The map's own gate is the session's allowance; the bridge adds its own charged work to the map's reported steps
     * and refuses if the *total* exceeds it, so the allowance is not restarted for the map stage.
     */
    private toCodePoint(map: OffsetMap, utf16Offset: number, steps: number): { ok: true; offset: number; steps: number }
        | { ok: false; reason: string; steps: number; limit: number | null; pairStart: number | null } {
        if (steps > this.allowances.maxConversionSteps) {
            return { ok: false, reason: 'conversionBudgetExceeded', steps,
                limit: this.allowances.maxConversionSteps, pairStart: null };
        }
        const converted = map.toCodePoint(utf16Offset);
        const total = steps + converted.steps;
        if (converted.ok) {
            if (total > this.allowances.maxConversionSteps) {
                return { ok: false, reason: 'conversionBudgetExceeded', steps: total,
                    limit: this.allowances.maxConversionSteps, pairStart: null };
            }
            return { ok: true, offset: converted.offset, steps: total };
        }
        if (converted.reason === 'conversionBudgetExceeded' || total > this.allowances.maxConversionSteps) {
            return { ok: false, reason: 'conversionBudgetExceeded', steps: total,
                limit: this.allowances.maxConversionSteps, pairStart: null };
        }
        return { ok: false, reason: converted.reason, steps: total,
            limit: converted.reason === 'outOfRange' ? converted.limit : null,
            pairStart: converted.reason === 'surrogateInterior' ? converted.pairStart : null };
    }

    private toUtf16(map: OffsetMap, codePointOffset: number, steps: number): { ok: true; offset: number; steps: number }
        | { ok: false; reason: string; steps: number; limit: number | null; pairStart: number | null } {
        if (steps > this.allowances.maxConversionSteps) {
            return { ok: false, reason: 'conversionBudgetExceeded', steps,
                limit: this.allowances.maxConversionSteps, pairStart: null };
        }
        const converted = map.toUtf16(codePointOffset);
        const total = steps + converted.steps;
        if (converted.ok) {
            if (total > this.allowances.maxConversionSteps) {
                return { ok: false, reason: 'conversionBudgetExceeded', steps: total,
                    limit: this.allowances.maxConversionSteps, pairStart: null };
            }
            return { ok: true, offset: converted.offset, steps: total };
        }
        if (converted.reason === 'conversionBudgetExceeded' || total > this.allowances.maxConversionSteps) {
            return { ok: false, reason: 'conversionBudgetExceeded', steps: total,
                limit: this.allowances.maxConversionSteps, pairStart: null };
        }
        return { ok: false, reason: converted.reason, steps: total,
            limit: converted.reason === 'outOfRange' ? converted.limit : null, pairStart: null };
    }

    /** Bind an offset-map conversion refusal to the interaction contract's codes (plan §4.2, CC-01/CC-02). */
    private fromConversion(converted: { ok: false; reason: string; steps: number; limit: number | null;
        pairStart: number | null }, map: OffsetMap, steps: number,
        delegatedCalls: number): BridgeRefusal {
        if (converted.reason === 'conversionBudgetExceeded') {
            return this.refuse('oversizeProjection', 'conversionBudgetExceeded', converted.steps, delegatedCalls,
                converted.limit, converted.steps, null, null);
        }
        if (converted.reason === 'surrogateInterior') {
            // The two addressable boundaries around the pair, in the caller's own scale (CC-01).
            return this.refuse('invalidPosition', 'the offset is inside a surrogate pair', converted.steps,
                delegatedCalls, null, null, converted.pairStart,
                converted.pairStart === null ? null : converted.pairStart + 1);
        }
        if (converted.reason === 'outOfRange') {
            return this.refuse('invalidPosition', 'the offset is outside the run\'s length', converted.steps,
                delegatedCalls, converted.limit, null, 0, map.utf16Length);
        }
        return this.refuse('invalidPosition', 'the offset is not an integer', converted.steps, delegatedCalls);
    }
}
