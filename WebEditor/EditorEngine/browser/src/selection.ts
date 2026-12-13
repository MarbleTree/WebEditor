// WE-M1.4-P.2c WP2-WP5: canonical selection ownership, native selection capture, native selection restoration and
// keyboard caret navigation.
//
// This module owns the *interaction* selection and nothing else. The canonical snapshot owns the document, the renderer
// owns the DOM projection, and the coordinate bridge (P.2b, closed by CP0) owns the only mapping between a DOM position
// and a logical one. Everything below is expressed through the `SelectionContext` seam, so this file holds no second
// document model and no second coordinate model (WP2: "Do not create a competing document or selection-coordinate model").
//
// The authoritative value is a canonical logical selection qualified by the snapshot generation and the projection
// generation it was captured against. Every read of a retained selection goes through `authority()` first, so a selection
// belonging to a superseded snapshot or projection is reported as stale rather than used (WP2: "Never retain an active
// selection belonging to a superseded snapshot or projection").
//
// What this module may do: read the browser's native Selection (capture), write it (restoration, navigation), call the
// accepted engine selection/position/navigation APIs, and convert through the bridge. What it must never do (WP5 §5.4 and
// the milestone's scope exclusions):
//   - dispatch `insertText`, `deleteContent`, `execCommand` or any other document mutation command;
//   - activate `contenteditable`;
//   - segment text itself - the engine's grapheme segmentation is the only one;
//   - approximate visual-line navigation from logical document offsets;
//   - import mutated DOM content into the canonical snapshot;
//   - clamp, normalise or relocate an endpoint to make an operation succeed.
//
// The engine types are imported as types only, exactly as the bridge does, so the shipped browser artifact keeps no
// runtime dependency on the engine bundle and the published engine stays byte-identical.

import type { Snapshot } from '../../src/snapshot/snapshot';
import type { SnapshotAddress } from '../../src/traversal/types';
import type { DocumentPosition, DocumentSelection, PositionResult, SelectionResult } from '../../src/selection/types';

import { engineCapabilityFault } from './engine';
import type { EngineModule } from './engine';
import type { BridgeBoundScale, BridgeCoordinate, BridgeRefusal } from './bridge';
import type { PlaygroundCode } from './codes';

/**
 * The engine vocabularies this module uses, restated as local literal sets rather than imported as values, for the same
 * reason the bridge restates `BRIDGE_AFFINITY`: a value import would pull the engine into the browser bundle. The unit
 * tests assert each local set is exactly the engine's set, so a vocabulary change on either side fails a test rather than
 * silently diverging.
 */
const MOVE_DIRECTION = new Set(['forward', 'backward']);
const COLLAPSE_TARGET = new Set(['anchor', 'focus', 'ordered-start', 'ordered-end']);
const SELECTION_DIRECTION = new Set(['forward', 'backward', 'collapsed']);

/** The endpoint a diagnostic refers to. `both` names the ownership gate, which is evaluated for the pair. */
const SELECTION_ENDPOINT = new Set(['anchor', 'focus', 'both']);

/** The operation a diagnostic refers to. */
const SELECTION_OPERATION = new Set(['capture', 'restore', 'navigate']);

export const SELECTION_VOCABULARIES = Object.freeze({
    direction: SELECTION_DIRECTION,
    endpoint: SELECTION_ENDPOINT,
    operation: SELECTION_OPERATION,
    moveDirection: MOVE_DIRECTION,
    collapseTarget: COLLAPSE_TARGET,
});

/**
 * The seam this controller needs from its owner. `EditorSession` implements it; the tests implement it. Keeping it an
 * interface rather than importing the session avoids a cycle, and it is deliberately narrow: the controller can ask what
 * the current snapshot and generations are, ask who owns a node, convert in either direction, and ask for one controlled
 * projection recovery. It cannot replace the snapshot, and it cannot reach the engine except through the injected module.
 */
export interface SelectionContext {
    snapshot(): Snapshot | null;
    snapshotGeneration(): number;
    projectionGeneration(): number;
    /** Who owns a node: this projection, a superseded projection, or nobody. */
    ownershipOf(node: Node): 'owned' | 'stale' | 'foreign';
    mapDomPosition(node: Node, domOffset: number, affinity: string): BridgeCoordinate | BridgeRefusal;
    mapLogicalPosition(container: SnapshotAddress, offset: number, affinity: string): BridgeCoordinate | BridgeRefusal;
    /** Re-project the accepted snapshot (WP1's controlled recovery). False when there is nothing to re-project. */
    recoverProjection(): boolean;
}

/** The state of the controller's counters. Every field is a scalar; none retains a history (WP6). */
export interface SelectionCounters {
    /** `selectionchange` events observed while the listener was attached. */
    eventsSeen: number;
    /** Events attributed to this controller's own write and consumed without recapture. */
    selfEvents: number;
    /** Events attributed to a write made against a superseded projection. */
    staleSelfEvents: number;
    /** Events treated as browser-authored and therefore captured. */
    externalEvents: number;
    captures: number;
    captureRefusals: number;
    restores: number;
    restoreRefusals: number;
    navigations: number;
    navigationRefusals: number;
    /** Controlled projection recoveries caused (WP1: ordinary selection changes must keep this at 0). */
    recoveries: number;
}

/** The bounded selection inspector record (WP6). Scalars and engine addresses only - never DOM nodes or snapshots. */
export interface SelectionSummary {
    /** A canonical selection is retained and still belongs to the current snapshot and projection. */
    available: boolean;
    /** A canonical selection is retained at all, current or not. */
    retained: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    /** The generations the retained selection was captured against, or -1 when none is retained. */
    selectionSnapshotGeneration: number;
    selectionProjectionGeneration: number;
    /** The logical containers as engine addresses. Spelling them out is the host's job, never this layer's. */
    anchorContainer: SnapshotAddress | null;
    focusContainer: SnapshotAddress | null;
    anchorOffset: number;
    focusOffset: number;
    anchorAffinity: string;
    focusAffinity: string;
    direction: string;
    collapsed: boolean;
    /** `none` / `captured` / `refused`. */
    captureStatus: string;
    /** `none` / `restored` / `refused`; a successful navigation writes the native selection and so reports here. */
    restoreStatus: string;
    /** The most recent interaction refusal, in the bridge's vocabulary. */
    code: PlaygroundCode | null;
    reason: string;
    endpoint: string;
    operation: string;
    steps: number;
    delegatedCalls: number;
    limit: number | null;
    counted: number | null;
    lowerBound: number | null;
    upperBound: number | null;
    boundScale: BridgeBoundScale | null;
    counters: SelectionCounters;
}

/** A refusal, in the bridge's vocabulary, qualified by the endpoint and operation that failed (WP6). */
export interface InteractionDiagnostic {
    code: PlaygroundCode | null;
    reason: string;
    endpoint: string;
    operation: string;
    steps: number;
    delegatedCalls: number;
    limit: number | null;
    counted: number | null;
    lowerBound: number | null;
    upperBound: number | null;
    boundScale: BridgeBoundScale | null;
}

/** The outcome of one capture, restoration or navigation. */
export interface InteractionOutcome {
    ok: boolean;
    /** The canonical selection now held, when the operation succeeded. */
    selection: CanonicalSelection | null;
    diagnostic: InteractionDiagnostic | null;
}

/** The canonical selection this controller owns (WP2). */
export interface CanonicalSelection {
    snapshotGeneration: number;
    projectionGeneration: number;
    anchor: DocumentPosition;
    focus: DocumentPosition;
    /** `forward` / `backward` / `collapsed`, as the engine's own `createSelection` answered it. */
    direction: string;
    collapsed: boolean;
}

/** The browser's own selection, read as a pair of DOM endpoints plus the direction it was made in. */
interface NativeEndpoints {
    anchorNode: Node;
    anchorOffset: number;
    focusNode: Node;
    focusOffset: number;
    direction: string;
}

/**
 * The `selectionchange` ownership token (WP4 §4.3, amendment A03). A synchronous boolean guard is insufficient: the
 * event `selectionchange` fires is delivered after the write, possibly after a later write or a whole replacement. The
 * token therefore carries the endpoints the controller wrote and the projection generation it wrote them against, and
 * events are classified by comparing that content. It is a single slot, so it cannot grow.
 */
interface OwnershipToken {
    sequence: number;
    anchorNode: Node;
    anchorOffset: number;
    focusNode: Node;
    focusOffset: number;
    projectionGeneration: number;
}

export class SelectionController {
    private current: CanonicalSelection | null = null;
    private token: OwnershipToken | null = null;
    private tokenSequence = 0;

    private document: Document | null = null;
    private attached = false;

    private captureStatus = 'none';
    private restoreStatus = 'none';
    private last: InteractionDiagnostic | null = null;

    /**
     * The work the operation in progress performed (WP6 accounting). A success leaves no diagnostic to carry these figures,
     * so the controller keeps them itself: the inspector reports the same two numbers whether an operation succeeded or
     * was refused, while the refusal-only fields (limit, counted, bounds) still come from the diagnostic.
     */
    private performedSteps = 0;
    private performedCalls = 0;
    /** The engine calls the collapse-and-move step of one navigation delegated. */
    private moveEngineCalls = 0;

    private counters: SelectionCounters = {
        eventsSeen: 0, selfEvents: 0, staleSelfEvents: 0, externalEvents: 0,
        captures: 0, captureRefusals: 0, restores: 0, restoreRefusals: 0,
        navigations: 0, navigationRefusals: 0, recoveries: 0,
    };

    /**
     * The engine is injected, as it is for the session, so the controller and the session resolve to one module instance
     * (Q-P05). The capability proof is the same one the session makes, so an engine that predates the selection and
     * navigation APIs is refused at construction naming the entry point it lacks rather than failing later (PR-01).
     */
    constructor(
        private readonly engine: EngineModule,
        private readonly context: SelectionContext,
    ) {
        const missing = engineCapabilityFault(this.engine);
        if (missing !== '') {
            throw new TypeError(missing);
        }
    }

    // ------------------------------------------------------------- lifecycle

    /**
     * Attach the `selectionchange` and `keydown` listeners.
     *
     * The document is the projection's owner document, not the projection root: `selectionchange` is only ever delivered
     * on the document, and the projection is not contenteditable (a scope exclusion), so a root-level key listener would
     * never fire while the page's focus is on the body. Both handlers qualify against `authority()` before doing anything,
     * so no listener is *effective* until a projection exists.
     */
    attach(document: Document): void {
        if (this.attached) return;
        this.attached = true;
        this.document = document;
        document.addEventListener('selectionchange', this.onSelectionChange);
        document.addEventListener('keydown', this.onKeyDown);
    }

    /**
     * Release everything the controller holds, including the generation qualification. Used on disposal and by the
     * session's snapshot-replacement path, which drops the obsolete selection *before* the new generation is published
     * (WP2 lifecycle: a successful replacement releases obsolete selection state).
     */
    release(): void {
        this.current = null;
        this.token = null;
        this.captureStatus = 'none';
        this.restoreStatus = 'none';
        this.last = null;
    }

    /**
     * Drop the retained selection because the projection was rebuilt while the snapshot stayed current. The next capture
     * re-reads the live DOM, so a controlled recovery re-establishes the selection rather than leaving it dangling.
     *
     * The ownership token deliberately survives this: the browser's selection is still sitting on the retired projection's
     * nodes, and the `selectionchange` event its earlier write caused may arrive after the rebuild. Clearing the token here
     * would classify that delayed event as browser-authored and start a capture, which is the recursion WP1 and WP4 forbid.
     * Kept, it is instead attributed to a superseded projection and only counted.
     */
    releaseForProjection(): void {
        this.current = null;
    }

    dispose(): void {
        if (this.attached && this.document !== null) {
            this.document.removeEventListener('selectionchange', this.onSelectionChange);
            this.document.removeEventListener('keydown', this.onKeyDown);
        }
        this.attached = false;
        this.document = null;
        this.release();
    }

    // ------------------------------------------------------------- availability

    /**
     * The single read-site qualification (WP2 §2.4). Every operation consults this first, so a retained selection that
     * belongs to a superseded snapshot or projection can never be used, and no operation can invent a caret when there
     * is no projection to address.
     */
    private authority(): { snapshot: Snapshot; snapshotGeneration: number; projectionGeneration: number } | null {
        const snapshot = this.context.snapshot();
        const projectionGeneration = this.context.projectionGeneration();
        if (snapshot === null || projectionGeneration === 0) return null;
        return { snapshot, snapshotGeneration: this.context.snapshotGeneration(), projectionGeneration };
    }

    /** The retained selection, but only while it still belongs to the current snapshot and projection. */
    currentSelection(): CanonicalSelection | null {
        const authority = this.authority();
        if (authority === null || this.current === null) return null;
        if (this.current.snapshotGeneration !== authority.snapshotGeneration) return null;
        if (this.current.projectionGeneration !== authority.projectionGeneration) return null;
        return this.current;
    }

    // ------------------------------------------------------------- WP3 capture

    /**
     * Capture the browser's current selection as a canonical selection.
     *
     * Both endpoints are validated before anything is published, so a capture never yields a partial selection and never
     * clamps, normalises or relocates an endpoint. A refusal naming `projectionStale` gets exactly one controlled recovery
     * and one retry; a second failure is reported rather than retried, so an unexpected DOM change costs one recovery
     * rather than a loop.
     */
    capture(): InteractionOutcome {
        const first = this.captureOnce();
        if (first.ok) return first;
        if (first.diagnostic === null || first.diagnostic.code !== 'projectionStale') return first;
        this.counters.recoveries += 1;
        if (!this.context.recoverProjection()) return first;
        return this.captureOnce();
    }

    private captureOnce(): InteractionOutcome {
        const authority = this.authority();
        if (authority === null) {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            return this.fail('capture', 'both', 'projectionStale', 'there is no projection in force to capture a selection from');
        }
        const native = this.readNative();
        if (native === null) {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            return this.fail('capture', 'both', 'selectionStale', 'the browser reports no selection endpoints');
        }

        // The ownership gate runs for the pair before either endpoint is converted, so a selection outside the editor is
        // refused as a whole and the browser's own selection is left exactly as it was (WP3 §3.5).
        const anchorOwnership = this.context.ownershipOf(native.anchorNode);
        const focusOwnership = this.context.ownershipOf(native.focusNode);
        if (anchorOwnership === 'foreign' || focusOwnership === 'foreign') {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            return this.fail('capture', 'both', 'outsideProjection', 'the selection is not wholly inside the editor projection');
        }
        if (anchorOwnership === 'stale' || focusOwnership === 'stale') {
            // A node this layer stamped for a projection that has since been superseded. Reported, not recovered: the
            // browser's endpoints themselves are dead, so re-projecting cannot make them live.
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            return this.fail('capture', 'both', 'staleNode', 'a selection endpoint was stamped by a superseded projection');
        }

        const anchor = this.context.mapDomPosition(native.anchorNode, native.anchorOffset,
            this.affinityFor(native.anchorNode, native.anchorOffset, native.direction));
        if (!anchor.ok) {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            return this.failFromBridge('capture', 'anchor', anchor);
        }
        const focus = this.context.mapDomPosition(native.focusNode, native.focusOffset,
            this.affinityFor(native.focusNode, native.focusOffset, native.direction));
        if (!focus.ok) {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            // The anchor's work is included, so the reported figure is the conversion the capture attempted as a whole.
            return this.failFromBridge('capture', 'focus', focus, anchor.steps + focus.steps, anchor.delegatedCalls + focus.delegatedCalls);
        }

        const created = this.engine.createSelection(authority.snapshot, this.positionOf(anchor), this.positionOf(focus));
        if (created.status !== 'ok' || created.selection === null) {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            return this.fail('capture', 'both', 'positionUnmappable',
                'the engine refused the captured pair: ' + (created.diagnostics[0]?.code ?? created.status),
                anchor.steps + focus.steps, anchor.delegatedCalls + focus.delegatedCalls + 1);
        }

        const selection: CanonicalSelection = {
            snapshotGeneration: authority.snapshotGeneration,
            projectionGeneration: authority.projectionGeneration,
            anchor: created.selection.anchor,
            focus: created.selection.focus,
            direction: created.direction,
            collapsed: created.collapsed,
        };
        this.current = selection;
        this.captureStatus = 'captured';
        // The two endpoint conversions plus the engine call that made the pair: the work this capture performed.
        this.recordWork(anchor.steps + focus.steps, anchor.delegatedCalls + focus.delegatedCalls + 1);
        this.last = null;
        this.counters.captures += 1;
        return { ok: true, selection, diagnostic: null };
    }

    private readNative(): NativeEndpoints | null {
        const native = this.document?.defaultView?.getSelection() ?? null;
        if (native === null || native.anchorNode === null || native.focusNode === null) return null;
        const anchorNode = native.anchorNode;
        const focusNode = native.focusNode;
        return {
            anchorNode,
            anchorOffset: native.anchorOffset,
            focusNode,
            focusOffset: native.focusOffset,
            direction: this.nativeDirection(anchorNode, native.anchorOffset, focusNode, native.focusOffset, native.direction),
        };
    }

    /**
     * Which *name* of an ambiguous DOM boundary the browser used. This never computes a coordinate: it only chooses
     * between the two affinities the bridge already defines for the same boundary. `Selection.direction` is used where
     * the browser implements it; jsdom does not, so the offset and document-order derivations below are load-bearing in
     * the unit environment and are not a fallback that only runs in tests.
     */
    private nativeDirection(anchorNode: Node, anchorOffset: number, focusNode: Node, focusOffset: number, direction: string | null | undefined): string {
        if (direction === 'forward' || direction === 'backward') return direction;
        if (anchorNode === focusNode) {
            return anchorOffset < focusOffset ? 'forward' : 'backward';
        }
        // Bit 4 is DOCUMENT_POSITION_FOLLOWING: the focus comes after the anchor in document order.
        return (anchorNode.compareDocumentPosition(focusNode) & 4) !== 0 ? 'forward' : 'backward';
    }

    /**
     * The affinity policy (WP3 §3.4, amendment A05, InteractionContract B-19), in the order the plan fixes it:
     *
     * 1. intent, from the browser's own anchor/focus direction;
     * 2. a legality clamp, because an offset of 0 has no upstream meaning and an offset at the end of the node has no
     *    downstream meaning - the clamp names the same boundary with the only affinity that is legal for it, and never
     *    moves it;
     * 3. otherwise refuse, which is what an out-of-range offset does: it is left for the bridge to refuse with its own
     *    bounds, rather than being corrected here.
     */
    private affinityFor(node: Node, offset: number, direction: string): string {
        const length = node.nodeType === 3 ? (node as Text).data.length : node.childNodes.length;
        if (offset === 0) return 'downstream';
        if (offset === length) return 'upstream';
        return direction === 'backward' ? 'upstream' : 'downstream';
    }

    /** The logical position a bridge coordinate resolves to, on the engine's own container-relative scale. */
    private positionOf(coordinate: BridgeCoordinate): DocumentPosition {
        return { container: coordinate.container, offset: coordinate.logicalOffset, affinity: coordinate.affinity };
    }

    // ------------------------------------------------------------- WP4 restoration

    /**
     * Restore the retained canonical selection to the current projection.
     *
     * The complete target selection is mapped and validated before the browser's selection is touched, and the write uses
     * `setBaseAndExtent` so a backward selection stays backward (amendment A04). DOM node identity is not required to
     * match the capture: the endpoints are re-derived from the projection in force, so an equivalent DOM representation of
     * the same logical position restores successfully (WP4).
     */
    restore(): InteractionOutcome {
        const selection = this.currentSelection();
        if (selection === null) {
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            return this.fail('restore', 'both', 'selectionStale', 'there is no current canonical selection to restore');
        }
        const anchor = this.context.mapLogicalPosition(selection.anchor.container, selection.anchor.offset, selection.anchor.affinity);
        if (!anchor.ok) {
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            return this.failFromBridge('restore', 'anchor', anchor);
        }
        const focus = this.context.mapLogicalPosition(selection.focus.container, selection.focus.offset, selection.focus.affinity);
        if (!focus.ok) {
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            return this.failFromBridge('restore', 'focus', focus, anchor.steps + focus.steps, anchor.delegatedCalls + focus.delegatedCalls);
        }
        const view = this.document?.defaultView ?? null;
        const native = view?.getSelection() ?? null;
        if (native === null) {
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            return this.fail('restore', 'both', 'staleNode', 'the projection document exposes no selection to restore into');
        }
        try {
            native.removeAllRanges();
            native.setBaseAndExtent(anchor.node, anchor.domOffset, focus.node, focus.domOffset);
        } catch {
            // `removeAllRanges` has already run, so the browser's selection is now empty rather than unchanged. That is
            // reported honestly: the canonical selection is retained, nothing is published as restored, and the caller
            // is told the native selection was cleared.
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            return this.fail('restore', 'both', 'positionUnmappable',
                'the browser rejected the mapped endpoints; the native selection was cleared and the canonical selection was retained',
                anchor.steps + focus.steps, anchor.delegatedCalls + focus.delegatedCalls);
        }
        this.writeToken(anchor, focus);
        this.restoreStatus = 'restored';
        // Both endpoints were mapped through the bridge; the engine itself is not consulted by a restore.
        this.recordWork(anchor.steps + focus.steps, anchor.delegatedCalls + focus.delegatedCalls);
        this.last = null;
        this.counters.restores += 1;
        return { ok: true, selection, diagnostic: null };
    }

    // ------------------------------------------------------------- WP5 navigation

    /**
     * Apply one caret-navigation key. The engine's cursor is the only segmentation (WP5: no second Unicode algorithm),
     * and no document mutation command is dispatched.
     *
     * `key` is the browser's `KeyboardEvent.key`; the mapping below is the plan's §5.3 table. Anything outside it is
     * refused as unsupported rather than approximated. The new canonical value is validated against the current projection
     * before it is published or written to the browser, so a failed navigation leaves both the canonical selection and the
     * native selection untouched.
     */
    navigate(key: string, shift: boolean): InteractionOutcome {
        const authority = this.authority();
        if (authority === null) {
            this.counters.navigationRefusals += 1;
            return this.fail('navigate', 'both', 'selectionStale', 'there is no projection in force to navigate');
        }
        if (key !== 'ArrowLeft' && key !== 'ArrowRight') {
            this.counters.navigationRefusals += 1;
            return this.fail('navigate', 'both', 'navigationUnsupported',
                'the ' + key + ' key\'s movement semantics are not established by the engine\'s published cursor API');
        }
        const direction = key === 'ArrowRight' ? 'forward' : 'backward';

        let selection = this.currentSelection();
        if (selection === null) {
            // A key press with no current selection is still a caret request. It is honoured only where the browser
            // already has a selection inside the editor to derive it from; otherwise it is refused rather than fabricated
            // at an assumed position (WP2: "Do not fabricate a caret when the projection has no supported addressable
            // position").
            const captured = this.captureOnce();
            if (!captured.ok || captured.selection === null) {
                this.counters.navigationRefusals += 1;
                return this.fail('navigate', 'both', 'selectionStale',
                    'there is no current selection to navigate and the browser exposes no selection inside the editor to derive one from');
            }
            selection = captured.selection;
        }

        const moved = this.moveEndpoint(selection, direction, !shift);
        if (moved === null) {
            this.counters.navigationRefusals += 1;
            return this.outcome(false);
        }

        const anchor = shift ? selection.anchor : moved;
        const created = this.engine.createSelection(authority.snapshot, anchor, moved);
        if (created.status !== 'ok' || created.selection === null) {
            this.counters.navigationRefusals += 1;
            return this.fail('navigate', 'focus', 'positionUnmappable',
                'the engine refused the navigated pair: ' + (created.diagnostics[0]?.code ?? created.status));
        }

        const next: CanonicalSelection = {
            snapshotGeneration: authority.snapshotGeneration,
            projectionGeneration: authority.projectionGeneration,
            anchor: created.selection.anchor,
            focus: created.selection.focus,
            direction: created.direction,
            collapsed: created.collapsed,
        };

        const anchorDom = this.context.mapLogicalPosition(next.anchor.container, next.anchor.offset, next.anchor.affinity);
        if (!anchorDom.ok) {
            this.counters.navigationRefusals += 1;
            return this.failFromBridge('navigate', 'anchor', anchorDom);
        }
        const focusDom = this.context.mapLogicalPosition(next.focus.container, next.focus.offset, next.focus.affinity);
        if (!focusDom.ok) {
            this.counters.navigationRefusals += 1;
            return this.failFromBridge('navigate', 'focus', focusDom,
                anchorDom.steps + focusDom.steps, anchorDom.delegatedCalls + focusDom.delegatedCalls);
        }
        const view = this.document?.defaultView ?? null;
        const native = view?.getSelection() ?? null;
        if (native === null) {
            this.counters.navigationRefusals += 1;
            return this.fail('navigate', 'both', 'staleNode', 'the projection document exposes no selection to write the caret into');
        }
        try {
            native.removeAllRanges();
            native.setBaseAndExtent(anchorDom.node, anchorDom.domOffset, focusDom.node, focusDom.domOffset);
        } catch {
            this.counters.navigationRefusals += 1;
            return this.fail('navigate', 'both', 'positionUnmappable',
                'the browser rejected the navigated endpoints; the native selection was cleared and the canonical selection was retained');
        }
        this.writeToken(anchorDom, focusDom);
        this.current = next;
        this.restoreStatus = 'restored';
        // The cursor work is the engine's own: the collapse and move calls, the pair the engine was asked to create, and
        // the two conversions that mapped the result back onto the projection.
        this.recordWork(anchorDom.steps + focusDom.steps,
            anchorDom.delegatedCalls + focusDom.delegatedCalls + this.moveEngineCalls + 1);
        this.last = null;
        this.counters.navigations += 1;
        return { ok: true, selection: next, diagnostic: null };
    }

    /**
     * Move one endpoint by one grapheme using the engine's cursor.
     *
     * Without Shift, a noncollapsed selection collapses deterministically first: the caret goes to the ordered end when
     * moving forward and the ordered start when moving backward, which is the browser's convention and the engine's own
     * `ordered-start`/`ordered-end` collapse target. With Shift the anchor is kept and the focus is extended, so a
     * backward selection keeps extending backward.
     */
    private moveEndpoint(selection: CanonicalSelection, direction: string, collapse: boolean): DocumentPosition | null {
        const authority = this.authority();
        if (authority === null) return null;
        this.moveEngineCalls = 0;

        let from = selection.focus;
        if (collapse && !selection.collapsed) {
            const target = direction === 'forward' ? 'ordered-end' : 'ordered-start';
            this.moveEngineCalls += 1;
            const collapsed = this.engine.collapseSelection(authority.snapshot,
                { anchor: selection.anchor, focus: selection.focus } satisfies DocumentSelection, target, null);
            if (collapsed.status !== 'ok' || collapsed.position === null) {
                this.last = {
                    code: this.mapEngineCode(collapsed.diagnostics[0]?.code ?? ''),
                    reason: 'the engine refused to collapse the selection: ' + (collapsed.diagnostics[0]?.code ?? collapsed.status),
                    endpoint: 'focus',
                    operation: 'navigate',
                         steps: 0,
                        delegatedCalls: 1,
                        limit: null, counted: null, lowerBound: null, upperBound: null, boundScale: null,
                    };
                    this.recordWork(0, 1);
                    return null;
            }
            from = collapsed.position;
        }

        this.moveEngineCalls += 1;
        const moved = this.engine.moveCursor(authority.snapshot, from, direction, null);
        if (moved.status !== 'ok' || moved.position === null) {
            this.last = {
                code: this.mapEngineCode(moved.diagnostics[0]?.code ?? ''),
                reason: 'the engine refused the ' + direction + ' move: ' + (moved.diagnostics[0]?.code ?? moved.status),
                endpoint: 'focus',
                operation: 'navigate',
                steps: 0,
                delegatedCalls: 1,
                limit: null, counted: null, lowerBound: null, upperBound: null, boundScale: null,
            };
            this.recordWork(0, 1);
            return null;
        }
        return moved.position;
    }

    /**
     * Map an engine refusal onto the bridge's vocabulary. A caret requested inside a grapheme is the same answer the
     * bridge gives for an invalid position; a cursor that cannot pass a boundary, and a cursor that ran out of its own
     * step budget, are the same answer the bridge gives for an unmappable position. `navigationUnsupported` is reserved
     * for keys whose semantics this milestone has not established, so an engine refusal never masquerades as one.
     */
    private mapEngineCode(code: string): PlaygroundCode {
        return code === 'selection.cursorNotCaret' ? 'invalidPosition' : 'positionUnmappable';
    }

    // ------------------------------------------------------------- WP1/WP4 event ownership

    /**
     * Classify a `selectionchange` event against the ownership token, then act at most once.
     *
     * The four cases are the plan's §4.3 table. The important consequence for WP1 and WP7 is that a self-generated event
     * never captures, restores or recovers, and an event attributed to a superseded projection is only counted: so a
     * delayed event cannot start recursive capture, restoration or projection recovery.
     */
    private readonly onSelectionChange = (event: Event): void => {
        void event;
        this.counters.eventsSeen += 1;
        const authority = this.authority();
        if (authority === null) return;

        const token = this.token;
        if (token === null) {
            this.counters.externalEvents += 1;
            this.capture();
            return;
        }
        if (authority.projectionGeneration !== token.projectionGeneration) {
            this.token = null;
            this.counters.staleSelfEvents += 1;
            return;
        }
        const native = this.readNative();
        if (native !== null
            && native.anchorNode === token.anchorNode && native.anchorOffset === token.anchorOffset
            && native.focusNode === token.focusNode && native.focusOffset === token.focusOffset) {
            // The event this controller's own write caused. The token is single-use, so a second delivery of the same
            // event is not mistaken for a browser-authored change.
            this.token = null;
            this.counters.selfEvents += 1;
            return;
        }
        this.token = null;
        this.counters.externalEvents += 1;
        this.capture();
    };

    /**
     * The caret-navigation entry point.
     *
     * Unhandled keys return immediately, and a key is refused without being prevented when its semantics are not
     * established (Up, Down, Home, End), so the page keeps its native behaviour for both. Left and right are prevented in
     * both directions: on success because the controller applied the native selection itself, and on refusal because
     * letting the browser move its own caret would desync it from the canonical selection. Neither case dispatches a
     * document mutation command.
     */
    private readonly onKeyDown = (event: KeyboardEvent): void => {
        const key = event.key;
        if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown'
            && key !== 'Home' && key !== 'End') {
            return;
        }
        if (this.authority() === null) return;
        if (key === 'ArrowLeft' || key === 'ArrowRight') {
            event.preventDefault();
            this.navigate(key, event.shiftKey);
        }
    };

    /**
     * Keep the work an operation performed, so the inspector reports it on success as well as on refusal.
     */
    private recordWork(steps: number, delegatedCalls: number): void {
        this.performedSteps = steps;
        this.performedCalls = delegatedCalls;
    }

    private writeToken(anchor: BridgeCoordinate, focus: BridgeCoordinate): void {
        this.tokenSequence += 1;
        this.token = {
            sequence: this.tokenSequence,
            anchorNode: anchor.node,
            anchorOffset: anchor.domOffset,
            focusNode: focus.node,
            focusOffset: focus.domOffset,
            projectionGeneration: this.context.projectionGeneration(),
        };
    }

    // ------------------------------------------------------------- accounting

    /**
     * The bounded inspector record (WP6). It reuses the bridge's refusal vocabulary and reports the controller's own
     * counters; nothing here serialises a DOM node, a snapshot, an internal index or an engine handle, and no field grows.
     */
    summary(): SelectionSummary {
        const authority = this.authority();
        const current = this.currentSelection();
        const diagnostic = this.last;
        return {
            available: current !== null,
            retained: this.current !== null,
            snapshotGeneration: authority === null ? 0 : authority.snapshotGeneration,
            projectionGeneration: authority === null ? 0 : authority.projectionGeneration,
            selectionSnapshotGeneration: this.current === null ? -1 : this.current.snapshotGeneration,
            selectionProjectionGeneration: this.current === null ? -1 : this.current.projectionGeneration,
            anchorContainer: current === null ? null : current.anchor.container,
            focusContainer: current === null ? null : current.focus.container,
            anchorOffset: current === null ? 0 : current.anchor.offset,
            focusOffset: current === null ? 0 : current.focus.offset,
            anchorAffinity: current === null ? '' : current.anchor.affinity,
            focusAffinity: current === null ? '' : current.focus.affinity,
            direction: current === null ? '' : current.direction,
            collapsed: current === null ? false : current.collapsed,
            captureStatus: this.captureStatus,
            restoreStatus: this.restoreStatus,
            code: diagnostic === null ? null : diagnostic.code,
            reason: diagnostic === null ? '' : diagnostic.reason,
            endpoint: diagnostic === null ? '' : diagnostic.endpoint,
            operation: diagnostic === null ? '' : diagnostic.operation,
            steps: this.performedSteps,
            delegatedCalls: this.performedCalls,
            limit: diagnostic === null ? null : diagnostic.limit,
            counted: diagnostic === null ? null : diagnostic.counted,
            lowerBound: diagnostic === null ? null : diagnostic.lowerBound,
            upperBound: diagnostic === null ? null : diagnostic.upperBound,
            boundScale: diagnostic === null ? null : diagnostic.boundScale,
            counters: { ...this.counters },
        };
    }

    /** The counters on their own, for a host that reports them without the selection itself. */
    countersSummary(): SelectionCounters {
        return { ...this.counters };
    }

    private outcome(ok: boolean): InteractionOutcome {
        return { ok, selection: null, diagnostic: this.last };
    }

    /** A refusal this module decided, with no bridge bounds to report. */
    private fail(operation: string, endpoint: string, code: PlaygroundCode, reason: string,
        steps = 0, delegatedCalls = 0): InteractionOutcome {
        this.last = {
            code, reason, endpoint, operation, steps, delegatedCalls,
            limit: null, counted: null, lowerBound: null, upperBound: null, boundScale: null,
        };
        this.recordWork(steps, delegatedCalls);
        return { ok: false, selection: null, diagnostic: this.last };
    }

    /** A refusal the bridge decided, reported in the bridge's own terms with its bounds and bound scale intact. */
    private failFromBridge(operation: string, endpoint: string, refusal: BridgeRefusal,
        steps = refusal.steps, delegatedCalls = refusal.delegatedCalls): InteractionOutcome {
        this.last = {
            code: refusal.code, reason: refusal.reason, endpoint, operation,
            steps, delegatedCalls,
            limit: refusal.limit, counted: refusal.counted,
            lowerBound: refusal.lowerBound, upperBound: refusal.upperBound, boundScale: refusal.boundScale,
        };
        this.recordWork(steps, delegatedCalls);
        return { ok: false, selection: null, diagnostic: this.last };
    }
}
