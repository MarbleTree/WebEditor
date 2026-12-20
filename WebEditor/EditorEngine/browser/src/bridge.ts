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
// ## Aggregate index accounting (R1 F02, superseding directive C01's four-kind inventory)
//
// P.2a charged one run's pair entries against `maxBridgeIndexEntries`. A projection-wide index must charge the whole
// projection against one allowance, so this module owns one aggregate budget per projection generation. The retained
// inventory is closed and has **six** entry kinds; the P.2b list of four under-counted the two per-occurrence tables every
// indexed container retains, which is why R1 reopens C01:
//
// | Entry kind | What it is |
// |---|---|
// | `container-record` | one record per text-bearing flow container: its element, its caret affordance, its child-slot table and its cumulative-offset prefix |
// | `node-association` | one retained reference per addressable DOM node, i.e. exactly the renderer's `addressableNodes`. Still charged even where that node was already charged against `maxProjectedNodes`: the two allowances bound different resources |
// | `child-slot-entry` | one slot per child node of each indexed container, including non-text children (structural inline occurrences, placeholders, line breaks, tabs, caret affordances) |
// | `cumulative-prefix-entry` | one element per occurrence of each indexed container **plus one terminal element**, so a non-text occurrence is accounted for by its slot entry and by the prefix entries spanning it |
// | `run-record` | one coordinate record per projected text-bearing run: its map, its logical span, its child index and its text-unit length |
// | `pair-index-element` | one 4-byte element of a run's surrogate-pair index, charged by the offset map itself |
//
// So the retained cost is `1 + addressableNodes + childNodes + (occurrences + 1)` per indexed container plus `1 + pairs`
// per text-bearing run. Capacity is reserved *before* each allocation: a container's child count and occurrence count are
// both known before its first slot or prefix append, and a run's pair count is discovered by the bounded counting pass in
// `offsetMap.ts`, charged against the running remainder, and only then is that run's map built with a gate no larger than
// what was reserved for it. An aggregate overflow is therefore discovered before the oversized allocation, not after it
// (RA-01), and the whole index is refused atomically, leaving the read-only projection exactly as it was (RA-02). These
// are entry-count figures, not heap measurements: they bound how many things the index retains, not bytes.
//
// ## Temporary construction (R1 F02)
//
// A separate bounded domain, proven against `maxProjectedNodes` rather than folded into the retained count:
//
// | Collection | Bound | Release |
// |---|---|---|
// | the renderer's `addressableRecords()` array | one entry per addressable node, so `maxProjectedNodes` | when `build()` returns |
// | the per-container grouping map | one entry per addressable container, which cannot exceed the node bound | when `build()` returns |
// | the child-lookup map and the per-container child-index array | one entry per child of one container, which cannot exceed the node bound | per container iteration |
// | the ancestor-walk path array of one conversion | one entry per hop, and hops are charged against `maxConversionSteps` | when the conversion returns |
// | the inline-content outcome one conversion reads for one container (CP0-A) | that container's own occurrence list, which the renderer already bounded when it projected the container | when the conversion returns |
// | the mutation-record array one drain returns (CP0-B) | one record per DOM change recorded since the generation was published | when the conversion returns |
//
// The canonical text a comparison reads is the snapshot's own transient record, obtained through the published query surface:
// it is never retained on a bridge record, never published, and never used to reconstruct canonical content (RA-05).
//
// ## Conversion-work budget (R1 F01, superseding directive C02)
//
// `maxConversionSteps` bounds **one complete coordinate conversion**, not each stage of one, and it is enforced by
// reserving capacity *before* the work it reserves rather than by inspecting a counter afterwards. The charged inventory:
//
// | Charged operation | Cost |
// |---|---|
// | provenance lookup | 1 |
// | projected-root attachment | 1, checked before any node beneath it is treated as live |
// | ancestor traversal | 1 per hop, each hop reserved before it is taken |
// | container lookup | 1 |
// | run lookup | 1 |
// | each structural integrity check (F03) | 1, charged even though constant-time, so the figure names every check performed |
// | canonical text comparison (F03, CP0-A) | 1 per UTF-16 code unit of the run, reserved in full before the comparison starts |
// | structural mutation-record drain (CP0-B) | 1 per pending mutation record, charged after the single drain call that discovers the count |
// | child-slot resolution | 1 per slot examined |
// | cumulative-prefix read | 1 per read |
// | offset-map comparison | worst case reserved before the search, actual charged after |
//
// Excluded as constant-time under that documented policy: scalar comparisons, arithmetic, property reads and object
// allocation. Canonical engine calls are never charged as steps; they are counted separately as `delegatedCalls`, and this
// allowance is **not** a bound on canonical engine work or on wall-clock latency (RA-04, directive C02). The published
// `steps` figure is the work actually consumed by the conversion; a worst-case reservation (an offset-map search, a
// comparison) is capacity held *before* the work, and the unused part of it is returned rather than reported as spent.
//
// A zero remaining allowance is representable internally: every charge takes the allowance and the work already done as
// separate values, so "nothing left" is never encoded as the configured default. A final defensive gate is nevertheless
// applied before each success return, so no result whose charged work exceeds the allowance can be published.
//
// ## Projection integrity (R1 F03)
//
// Renderer-issued provenance proves node *ownership*; it does not prove the node still sits where the index says it sits.
// Both directions therefore verify the relevant structure before using it: the active projection generation, the renderer-issued
// identity of the supplied node, the expected container and inline occurrence, the expected parent and wrapper relationship,
// child-slot identity and ordering, text-node coordinate consistency, empty-affordance structure and the validity of the
// returned DOM offset. Divergence is refused as `projectionStale`; nothing is reconstructed from the DOM and nothing is
// repaired. A node the projection never stamped stays `outsideProjection` - that is a foreign node, not a diverged one.
//
// **Text integrity is deterministic (CP0-A).** The two rolling digests R1 stored per run are gone: they are polynomial
// hashes over a 32-bit ring, so a collision is algebraically constructible rather than merely unlikely, and a pair of digests
// is not an exact-equality proof. What is retained per run is one scalar - the UTF-16 length of the canonical text the offset
// map was built from. At conversion the bridge re-reads the authoritative canonical text for that run's occurrence through the
// accepted published query surface (`Snapshot.inlineContentOf`, the same read the index was built from), then compares the
// live text node's data against it code unit by code unit. The length gate is charged first and catches shortening and growth
// in constant time; the comparison itself is reserved in full against the same conversion budget before it starts, and the
// canonical read is a delegated engine call counted separately, never charged as a step. A run longer than the remaining
// allowance is therefore refused unproved rather than converted on an unproved node.
//
// **Structural location is proved for the whole relevant path (CP0-B).** The R1 checks proved the run-to-container relationship
// only, so an owned flow container moved to a different structural parent inside the projection root - or reordered among its
// siblings, or relocated together with a nested container - still converted at the stale address. The bridge now observes the
// published projection root for `childList` and `characterData` changes for the lifetime of that generation and drains the
// pending records synchronously before a coordinate is published. Records created by the authorized render are not in scope:
// the observer starts after the index is built, and the host only ever mutates the container it puts the root in. Any record
// the drain finds is an unexpected change, so the generation is invalidated conservatively and stays refused until the next
// projection replaces it. This is a deterministic invalidation mechanism, not a repair, and renderer-issued provenance is
// never treated as proof of current structural location.
//
// ## Refusal-bound scales (R1 F04)
//
// Every refusal bound is reported with the scale and origin it is measured in, because the bridge's coordinate spaces and
// the engine's contexts do not share one (see `BridgeBoundScale`). For a surrogate pair starting at run-relative UTF-16
// offset `s`, the addressable boundaries are `s` and `s + 2` and the invalid interior is `s + 1`; P.2b reported the upper
// boundary as `s + 1`, which is the interior itself, and R1 corrects it. Grapheme-interior bounds come from the engine's own
// context and are container-relative code points; they are never relabelled into the caller's coordinate space.
//
// ## Construction-refusal vocabulary (R1 F05)
//
// When index construction refuses, the bridge retains that typed refusal and reports it from every later conversion, so
// resource exhaustion (`oversizeProjection`), stale projection (`projectionStale`), invalid coordinate infrastructure
// (`invalidPosition`) and unsupported mapping (`positionUnmappable`) stay distinguishable instead of collapsing into
// `oversizeProjection`. Before any index has been established at all, conversion reports `positionUnmappable` with the
// reason `coordinate-index-not-established`.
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
    /** Browser-layer comparison work charged by this conversion (C02, enforced per R1 F01). */
    steps: number;
    /** Canonical engine calls made by this conversion, counted separately from `steps`. */
    delegatedCalls: number;
}

/**
 * The scale and origin a refusal bound is measured in (R1 F04). A bound is never silently converted between these, and
 * a bound is never described as being in the caller's own scale unless the row below establishes that it is.
 */
export type BridgeBoundScale =
    /** UTF-16 code units counted from the start of one projected text run - the DOM text-node offset space. */
    | 'utf16-run-relative'
    /** Unicode code points counted from the start of one projected text run - the offset map's own output space. */
    | 'codepoint-run-relative'
    /** Unicode code points counted from the start of one flow container - the engine's logical and grapheme space. */
    | 'codepoint-container-relative'
    /** A child index within one projected container element. */
    | 'dom-child-index';

/** A refused coordinate. The nearest addressable boundaries are reported; none of them is adopted. */
export interface BridgeRefusal {
    ok: false;
    /** The interaction contract's refusal code, kept distinct across invalid/unmappable/foreign/stale conditions. */
    code: PlaygroundCode;
    /** A machine-readable sub-reason, never authored content. */
    reason: string;
    /** The conversion work actually performed before the refusal (CP0-C). */
    steps: number;
    delegatedCalls: number;
    /** The allowance a budget refusal hit, or null. */
    limit: number | null;
    /** What a budget or aggregate refusal counted, when it counted anything. For a conversion budget this is the work the
     * conversion *attempted* - the performed steps plus the shortfall the failed reservation needed (CP0-C). */
    counted: number | null;
    /** The two addressable boundaries around an unmappable coordinate, in the scale named below. */
    lowerBound: number | null;
    upperBound: number | null;
    /** The scale those bounds are measured in, or null when neither is reported (R1 F04). */
    boundScale: BridgeBoundScale | null;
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
    /** Retained child-slot entries (R1 F02). */
    slotEntries: number;
    /** Retained cumulative-prefix entries, including each container's terminal element (R1 F02). */
    prefixEntries: number;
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
    /** The wrapper's index in its container's child list, used to re-prove the wrapper's slot (R1 F03). */
    readonly childIndex: number;
    readonly wrapper: HTMLElement;
    readonly text: Text;
    readonly map: OffsetMap;
    readonly startOffset: number;
    readonly endOffset: number;
    /** UTF-16 code units in the canonical text this run projects, captured at construction (R1 F03). */
    readonly textUnits: number;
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
    /** This container's retained slot and prefix entries, for the published inventory (R1 F02). */
    readonly slotEntries: number;
    readonly prefixEntries: number;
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
    readonly slotEntries: number;
    readonly prefixEntries: number;
    readonly faults: string[];
}

/** A construction refusal: no coordinate index could be built for this projection. */
interface IndexRefusal {
    readonly code: PlaygroundCode;
    readonly reason: string;
    readonly counted: number;
    readonly limit: number;
}

/**
 * One conversion's charged work (R1 F01). `steps` is browser-layer work already reserved and performed; `delegated` counts
 * canonical engine calls, which are reported separately and never charged against the allowance. The holder is passed by
 * reference so a helper can charge against the same budget the caller is spending, and so a remaining allowance of zero
 * stays representable instead of being encoded as the configured default.
 */
interface ConversionWork {
    steps: number;
    delegated: number;
    /** The amount the most recent failed reservation attempted, recorded by `charge` and `reserve` (CP0-C). */
    attempted: number;
}

/** What one projection-integrity verification decided, when it found a problem (R1 F03). */
interface IntegrityFault {
    /** True when the verification could not be completed inside the conversion allowance. */
    budget: boolean;
    /** What diverged, when anything did. */
    reason: string;
}

/**
 * WE-M1.4-P.4.2b-R1 F-P42b-02: one deviation classified by mutation kind.
 *
 * Three scalars, so the classification can be reported and compared without retaining a record, a node or any text.
 *
 * WE-M1.4-P.4.2b-R2 adds two more, because three cannot answer the question the dispatcher has to ask. A native composition
 * whose caret sits in a projected run that has no text node - an empty paragraph - makes the browser *create* that text
 * node, which the observer reports as a `childList` record. Counting it as plain structure refused every composition typed
 * into an empty paragraph, so the two fields below say how much of the structural deviation is text creation and how much
 * text was created, which is what lets the attribution stay narrow and still be bounded.
 */
export interface MutationKindCounts {
    characterData: number;
    childList: number;
    attributes: number;
    /** How many of the `childList` records removed nothing and added text nodes only (R2, see `noteMutationRecords`). */
    textInsertions: number;
    /** UTF-16 code units in the text nodes those records created, so an attribution can be charged against an allowance. */
    insertedTextUnits: number;
}

/**
 * P.2c WP1/§10: the projection-integrity accounting line, reported separately from charged, reserved and delegated
 * work. Every field is a bounded scalar, and the whole record belongs to one projection generation: `attach()`
 * starts a fresh one, so a long session that re-projects repeatedly cannot accumulate a history.
 */
export interface BridgeVerification {
    /** Mutation records the drain found, summed over the generation. */
    drainRecords: number;
    /** Runs whose live text was compared against canonical text while the candidate projection was prepared (R1-01). */
    preparationRuns: number;
    /** UTF-16 code units compared during preparation, charged against the projection text allowance. */
    preparationTextUnits: number;
    /** Structural relationships proved during preparation: one per projected child slot, plus the affordance. */
    preparationStructuralChecks: number;
    /** Conversions that reused this generation's whole-projection proof instead of re-comparing a run. */
    proofReuses: number;
    /** Full canonical text comparisons performed after a mutation invalidated the generation's proof. */
    textComparisons: number;
    /** Whether this generation's whole-projection text and structural integrity currently stands proved. */
    integrityProved: boolean;
    /** Whether an observer is attached to the projection in force. */
    observerAttached: boolean;
    /** The sticky, generation-qualified invalidation verdict. */
    mutationDetected: boolean;
}

/**
 * The worst-case number of comparisons the offset map's binary search can perform for a run indexing `pairs` pairs.
 *
 * The search halves a range of `pairs + 1` candidates, so this is ceil(log2(pairs + 1)); an identity run costs nothing. The
 * bridge reserves this figure before the search runs (R1 F01) and returns the unused part of it afterwards, so the map is
 * never handed a fresh allowance and never discovered to have overrun one.
 */
function searchWorstCase(pairs: number): number {
    let steps = 0;
    for (let bound = 1; bound < pairs + 1; bound <<= 1) {
        steps += 1;
    }
    return steps;
}

export class CoordinateBridge {
    private readonly engine: EngineModule;
    private readonly renderer: FlowRenderer;
    private readonly allowances: PresentationAllowances;

    private index: ProjectionIndex | null = null;
    private refusal: IndexRefusal | null = null;
    private disposed = false;
    /**
     * CP0-B: the observer watching the published projection root for structural changes this renderer did not author, and the
     * sticky flag recording that such a change has been seen. Both belong to one projection generation and are released when
     * that generation is replaced or the session is disposed.
     */
    private projectionObserver: MutationObserver | null = null;
    private mutationDetected = false;
    /**
     * WE-M1.4-P.4.2b-R2: the kinds of the deviation seen in the projection generation in force.
     *
     * `mutationDetected` is a boolean, and the observer's callback is delivered at a microtask checkpoint. In a real browser
     * that checkpoint always falls before the terminal composition event reaches the transaction dispatcher, so by the time
     * the dispatcher asks, `takeRecords()` has an empty queue and the flag is the only trace of the deviation left. Classifying
     * the records *as they are seen* - whether the callback delivers them or a drain takes them - is what lets the composition
     * attribution survive that ordering instead of only working when every event is dispatched inside one synchronous task.
     * The counts belong to one projection generation, exactly like the flag, and are released when that generation is replaced.
     */
    private mutationKinds: MutationKindCounts = CoordinateBridge.freshMutationKinds();
    /**
     * R1-01: the generation-wide integrity proof. Established while a candidate projection is prepared - every run's live
     * text compared against the canonical text its offset map was built from, and every projected child slot cross-checked
     * against its provenance - and reused by every conversion in that generation while no unexpected mutation has been
     * seen. It replaces the single-slot run memo: no per-run proof is retained and no authored text is copied.
     */
    private proofGeneration = -1;
    private proofEstablished = false;
    /**
     * R1-02: the projection root this generation published and the host element it was published into. A change to the
     * root's own parent list is outside the observer's scope, so the relationship is re-proved per operation instead
     * (closes L-P2c-03).
     */
    private observedRoot: Element | null = null;
    private expectedHost: Node | null = null;
    /** The generation's integrity accounting (plan §10). */
    private verification: BridgeVerification = this.freshVerification();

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
     * Establish the coordinate index for a newly committed projection generation (directive §8, Q-P2-03, R1-01, R1-02).
     *
     * The session calls this only after a projection has completed and been adopted, so a refused replacement never
     * disturbs the index that is in force. The previous generation's index is released here, which is what keeps a
     * long session that re-projects repeatedly from accumulating indexes (RA-03). The candidate is observed before
     * preparation verifies its integrity, and the whole-projection proof is adopted only if nothing changed in between.
     */
    attach(snapshot: Snapshot, outcome: RenderOutcome): void {
        this.refusal = null;
        this.disposed = false;
        const candidateRoot = outcome.root;
        if (!outcome.ok || candidateRoot === null) {
            // Defensive: the session does not call this for a refused projection. Reported rather than guessed at, and
            // R1-02: nothing about the projection in force is disturbed - its index, its observer, its proof and the
            // caller's valid selection all stay exactly as they were, so a refused replacement never leaves the active
            // projection unobserved.
            this.refusal = {
                code: outcome.faults.length === 0 ? 'oversizeProjection' : outcome.faults[0].code,
                reason: 'projection-unavailable',
                counted: 0,
                limit: this.allowances.maxBridgeIndexEntries,
            };
            return;
        }
        // R1-02: observation starts before the integrity proof is claimed, so there is no unobserved publication window.
        const candidateObserver = this.createProjectionObserver(candidateRoot);
        this.index = null;
        this.verification = this.freshVerification();
        // R1-01: `build` performs the generation's text and structural integrity verification as part of preparation.
        const built = this.build(snapshot, outcome);
        // The renderer has already retired the previous root for a completed build, so the previous generation's observer
        // watches a node that is off the page: it is released here and the candidate's observer takes over.
        this.releaseProjectionObserver();
        this.projectionObserver = candidateObserver;
        this.mutationDetected = false;
        this.mutationKinds = CoordinateBridge.freshMutationKinds();
        // R1-02: the candidate was observed for the whole of its preparation, so the records queued at the moment of
        // publication are the preparation's own authorized writes. They are cleared without being enumerated, charged or
        // treated as damage: preparation is synchronous, so nothing else could have written to the candidate inside that
        // window, which is what makes "authorized rendering" decidable rather than inferred. From here on, a pending record
        // is an unexpected change to the published projection.
        this.projectionObserver?.takeRecords();
        this.observedRoot = candidateRoot;
        this.expectedHost = candidateRoot.parentNode;
        if (built === null) {
            // RA-02: the partial index is discarded and the refusal is typed. The read-only projection stays, and it
            // stays observed, but nothing about it is proved.
            this.proofGeneration = -1;
            this.proofEstablished = false;
            return;
        }
        this.index = built;
        this.proofGeneration = built.generation;
        this.proofEstablished = !this.mutationDetected;
    }

    /** Release every generation-scoped resource. The session calls this on disposal. */
    detach(): void {
        this.releaseProjectionObserver();
        this.index = null;
        this.refusal = null;
        this.proofGeneration = -1;
        this.proofEstablished = false;
        this.observedRoot = null;
        this.expectedHost = null;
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
        const work: ConversionWork = { steps: 0, delegated: 0, attempted: 0 };

        if (this.disposed) {
            return this.refuse('sessionDisposed', 'the session has been disposed', work.steps, work.delegated);
        }
        // P.2c WP1: the mutation verdict is established at the *start* of the operation, before any coordinate work is
        // spent on a projection that has already changed. The verdict itself is reported by the accepted structural
        // checks, so a caller still learns which relationship diverged; the drain's own generic verdict is reported by
        // the check before the success return (CP0-B). A projection-root host relationship is reported here, because no
        // narrower check can see it (R1-02). Only a drain that cannot be reserved inside the allowance is reported
        // immediately, because no coordinate can be proved without the budget for it.
        const integrityFault = this.noteStructuralMutations(work);
        if (integrityFault !== null) {
            return this.divergence(integrityFault, 'the projection root no longer sits in the host it was published into',
                work);
        }
        if (projectionGeneration !== undefined && projectionGeneration !== null
            && projectionGeneration !== this.renderer.projectionId()) {
            return this.refuse('staleGeneration', 'the coordinate names projection generation '
                + projectionGeneration + ' while generation ' + this.renderer.projectionId() + ' is in force',
                work.steps, work.delegated);
        }
        if (this.index === null) {
            return this.unavailable(work);
        }
        if (affinity !== BRIDGE_AFFINITY.upstream && affinity !== BRIDGE_AFFINITY.downstream) {
            return this.refuse('invalidPosition', 'affinity is required and must be upstream or downstream',
                work.steps, work.delegated);
        }
        if (node === null) {
            return this.refuse('invalidPosition', 'no DOM node was supplied', work.steps, work.delegated);
        }
        // R1 F03: the index in force must belong to the projection in force. attach() pairs them; this gate turns a pairing
        // that has drifted apart into a refusal instead of a conversion against a superseded index.
        if (this.index.generation !== this.renderer.projectionId()) {
            return this.refuse('projectionStale', 'the coordinate index is not the one for the projection in force',
                work.steps, work.delegated);
        }

        // PO-01: the node itself is looked up in the current generation's provenance. Nothing else is ownership proof.
        if (!this.charge(work)) {
            return this.overBudget(work, 0);
        }
        const provenance = this.renderer.provenanceOf(node);
        if (provenance === null) {
            if (this.renderer.wasEverStamped(node)) {
                return this.refuse('staleNode', 'the node was stamped by a superseded projection', work.steps,
                    work.delegated);
            }
            return this.refuse('outsideProjection', 'the node is not one this projection created', work.steps,
                work.delegated);
        }

        // PO-04: containment in the root is not enough. The node must still descend from the root actually in force.
        const outcome = this.renderer.activeOutcome();
        if (outcome === null || !outcome.ok || outcome.root === null) {
            return this.refuse('outsideProjection', 'no projection is in force', work.steps, work.delegated);
        }
        // R1 F03: the root in force must itself still be on the page. A root that has been detached makes every node beneath
        // it a coordinate that is no longer live, and `elementOf` already refuses such a node (amendment F05), so the bridge
        // must not resolve coordinates through it either.
        if (!this.charge(work)) {
            return this.overBudget(work, 0);
        }
        if (!outcome.root.isConnected) {
            return this.refuse('projectionStale', 'the projected root is no longer attached to the document', work.steps,
                work.delegated);
        }
        const walk = this.ancestorWalk(node, outcome.root, work);
        if (walk.budget) {
            return this.overBudget(work, 0);
        }
        if (!walk.connected) {
            return this.refuse('outsideProjection', 'the node does not descend from the projected root', work.steps,
                work.delegated);
        }

        if (!provenance.addressable) {
            // The record names the refusal its own category decided: a read-only or non-text-bearing projection is
            // outside the addressable projection (CC-11), while a placeholder, label, line break or tab interior is
            // simply unmappable (CC-08/CC-09/CC-10).
            return this.refuse(provenance.refusal === null ? 'positionUnmappable' : provenance.refusal,
                provenance.reason === '' ? 'the node has no addressable interior' : provenance.reason, work.steps,
                work.delegated);
        }

        const container = this.index.containers.get(provenance.containerKey);
        if (!this.charge(work)) {
            return this.overBudget(work, 0);
        }
        if (container === undefined) {
            return this.refuse('positionUnmappable', 'the node\'s container is not in the coordinate index', work.steps,
                work.delegated);
        }

        let logicalOffset = 0;

        if (provenance.kind === PROVENANCE_KIND.run) {
            const run = container.runs.get(provenance.inlineIndex);
            if (!this.charge(work)) {
                return this.overBudget(work, 0);
            }
            if (run === undefined) {
                return this.refuse('positionUnmappable', 'index-occurrence-mismatch', work.steps, work.delegated);
            }
            // R1 F03: ownership is not location. The node is proved to still sit at the slot the index recorded for it
            // before its offset is used, so a stamped node that has been moved elsewhere in the projection is refused
            // rather than converted at the wrong coordinate.
            const runFault = this.verifyRun(container, run, node, work);
            if (runFault !== null) {
                return this.divergence(runFault, 'the projected run no longer sits where the index recorded it', work);
            }
            // R1 F03: a text node whose current content no longer supports its stored offset map must not be used.
            const textFault = this.verifyText(container, run, work);
            if (textFault !== null) {
                return this.divergence(textFault, 'the projected text no longer matches the canonical text the index recorded',
                    work);
            }
            if (node.nodeType === 3) {
                // A text-node offset is expressed in UTF-16 code units and converted by the P.2a map (B-02).
                const converted = this.toCodePoint(run.map, domOffset, work);
                if (!converted.ok) {
                    return this.fromConversion(converted, run.map, work, 'utf16-run-relative');
                }
                logicalOffset = run.startOffset + converted.offset;
            } else if (node.nodeType === 1) {
                // The run wrapper: only its child boundaries are coordinates, and they are the run's own two ends.
                const boundary = this.wrapperBoundary(node as HTMLElement, domOffset);
                if (boundary === null) {
                    return this.refuse('invalidPosition', 'the offset is outside the run wrapper\'s child count',
                        work.steps, work.delegated, (node as HTMLElement).childNodes.length, domOffset, {
                            lower: 0,
                            upper: (node as HTMLElement).childNodes.length,
                            scale: 'dom-child-index',
                        });
                }
                logicalOffset = boundary === 'start' ? run.startOffset : run.endOffset;
            } else {
                return this.refuse('positionUnmappable', 'the node type carries no coordinate', work.steps,
                    work.delegated);
            }
        } else if (provenance.kind === PROVENANCE_KIND.affordance) {
            // The empty-paragraph caret affordance stands for logical offset zero and for nothing else (CC-12).
            const affordanceFault = this.verifyAffordance(container, node as HTMLElement, work);
            if (affordanceFault !== null) {
                return this.divergence(affordanceFault, 'the caret affordance no longer sits where the index recorded it',
                    work);
            }
            if (domOffset !== 0) {
                return this.refuse('invalidPosition', 'the caret affordance has no children', work.steps, work.delegated, 0,
                    domOffset, { lower: 0, upper: 0, scale: 'dom-child-index' });
            }
            logicalOffset = 0;
        } else if (provenance.kind === PROVENANCE_KIND.container) {
            // An element child boundary, accepted only when the child-slot table resolves it to one coordinate in this
            // container.
            if (!this.charge(work)) {
                return this.overBudget(work, 0);
            }
            if (container.element.childNodes.length !== container.slots.length) {
                return this.refuse('projectionStale', 'the projected container no longer matches its child-slot table',
                    work.steps, work.delegated);
            }
            if (!Number.isSafeInteger(domOffset) || domOffset < 0 || domOffset > container.slots.length) {
                return this.refuse('invalidPosition', 'the offset is outside the projected child count', work.steps,
                    work.delegated, container.slots.length, domOffset, {
                        lower: 0,
                        upper: container.slots.length,
                        scale: 'dom-child-index',
                    });
            }
            if (domOffset === container.slots.length) {
                if (!this.charge(work)) {
                    return this.overBudget(work, 0);
                }
                logicalOffset = container.logicalLength;
            } else {
                // R1 F03: the child standing at that boundary must still be the occurrence the slot table says it is.
                const slotFault = this.verifySlot(container, domOffset, work);
                if (slotFault !== null) {
                    return this.divergence(slotFault, 'the projected child at that boundary no longer matches the indexed occurrence',
                        work);
                }
                if (!this.charge(work)) {
                    return this.overBudget(work, 0);
                }
                const slot = container.slots[domOffset];
                if (!this.charge(work)) {
                    return this.overBudget(work, 0);
                }
                logicalOffset = slot < 0 ? 0 : container.prefix[slot];
            }
        } else {
            return this.refuse('positionUnmappable', 'the node kind carries no coordinate', work.steps, work.delegated);
        }

        // Directive §9: the published engine query proves the coordinate exists and whether it is a legal caret. It
        // never relocates the coordinate it was given, and nothing here adopts a changed one.
        const resolved = this.engine.resolvePosition(this.index.snapshot, {
            container: container.address,
            offset: logicalOffset,
            affinity,
        });
        work.delegated += 1;
        const statusRefusal = this.mapEngineStatus(resolved, work);
        if (statusRefusal !== null) {
            return statusRefusal;
        }
        const context = resolved.context as PositionContext;
        if (context.caret !== true) {
            // A code-point coordinate inside a grapheme cluster is a valid coordinate and not a legal caret. It is
            // refused; the cluster's two boundaries are reported separately (CC-07, CC-10). The bounds are the engine's
            // own container-relative code-point coordinates (R1 F04).
            const grapheme = context.grapheme;
            return this.refuse('positionUnmappable', 'the offset is inside a grapheme cluster and is not a caret',
                work.steps, work.delegated, null, null, {
                    lower: grapheme === null ? null : grapheme.startOffset,
                    upper: grapheme === null ? null : grapheme.endOffset,
                    scale: 'codepoint-container-relative',
                });
        }

        // CP0-B: a coordinate is never published out of a projection that changed after this generation was published.
        const mutationFault = this.verifyStructuralMutations(work);
        if (mutationFault !== null) {
            return this.divergence(mutationFault, 'the projection changed after this generation was published', work);
        }

        // Defensive final gate (R1 F01). Every charged operation reserves its work before performing it, so this is
        // unreachable by construction; it exists so that no result whose charged work exceeds the allowance can be
        // published even if a charge is ever missed in a future edit.
        if (work.steps > this.allowances.maxConversionSteps) {
            return this.overBudget(work, 0);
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
            steps: work.steps,
            delegatedCalls: work.delegated,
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
        const work: ConversionWork = { steps: 0, delegated: 0, attempted: 0 };

        if (this.disposed) {
            return this.refuse('sessionDisposed', 'the session has been disposed', work.steps, work.delegated);
        }
        // P.2c WP1: as in the other direction, the mutation verdict is established before the operation spends work on
        // a projection that has already changed. Restoration and navigation both enter through here, so a caret is never
        // written into a projection this layer has invalidated.
        const integrityFault = this.noteStructuralMutations(work);
        if (integrityFault !== null) {
            return this.divergence(integrityFault, 'the projection root no longer sits in the host it was published into',
                work);
        }
        if (projectionGeneration !== undefined && projectionGeneration !== null
            && projectionGeneration !== this.renderer.projectionId()) {
            return this.refuse('staleGeneration', 'the coordinate names projection generation '
                + projectionGeneration + ' while generation ' + this.renderer.projectionId() + ' is in force',
                work.steps, work.delegated);
        }
        if (this.index === null) {
            return this.unavailable(work);
        }
        if (snapshot === null) {
            return this.refuse('invalidPosition', 'no snapshot was supplied', work.steps, work.delegated);
        }
        if (snapshot.identity !== this.renderer.projectedIdentity()) {
            return this.refuse('snapshotStale', 'the snapshot supplied is not the one the projection was built from',
                work.steps, work.delegated);
        }
        if (container === null || typeof container.snapshotId !== 'string' || !Array.isArray(container.path)) {
            return this.refuse('invalidPosition', 'the container address is not a structural address', work.steps,
                work.delegated);
        }
        if (!Number.isSafeInteger(offset) || offset < 0) {
            return this.refuse('invalidPosition', 'the logical offset is not a non-negative safe integer', work.steps,
                work.delegated);
        }
        if (affinity !== BRIDGE_AFFINITY.upstream && affinity !== BRIDGE_AFFINITY.downstream) {
            return this.refuse('invalidPosition', 'affinity is required and must be upstream or downstream', work.steps,
                work.delegated);
        }
        // R1 F03: the index in force must belong to the projection in force.
        if (this.index.generation !== this.renderer.projectionId()) {
            return this.refuse('projectionStale', 'the coordinate index is not the one for the projection in force',
                work.steps, work.delegated);
        }

        // Directive §9: prove the position exists and is a legal caret using the accepted published API. This is the
        // only authority for caret legality, and it is consulted before any DOM node is chosen.
        const resolved = this.engine.resolvePosition(snapshot, {
            container,
            offset,
            affinity,
        });
        work.delegated += 1;
        const statusRefusal = this.mapEngineStatus(resolved, work);
        if (statusRefusal !== null) {
            return statusRefusal;
        }
        const context = resolved.context as PositionContext;
        if (context.caret !== true) {
            const grapheme = context.grapheme;
            return this.refuse('positionUnmappable', 'the offset is inside a grapheme cluster and is not a caret',
                work.steps, work.delegated, null, null, {
                    lower: grapheme === null ? null : grapheme.startOffset,
                    upper: grapheme === null ? null : grapheme.endOffset,
                    scale: 'codepoint-container-relative',
                });
        }

        const key = pathKeyOf(container.path);
        if (!this.charge(work)) {
            return this.overBudget(work, 0);
        }
        if (key === null) {
            return this.refuse('invalidPosition', 'the container path is outside the accepted container vocabulary',
                work.steps, work.delegated);
        }
        const record = this.index.containers.get(key);
        if (!this.charge(work)) {
            return this.overBudget(work, 0);
        }
        if (record === undefined) {
            // The engine accepts the address but this projection does not project it as an addressable container:
            // read-only structural projections and non-flow blocks land here (CC-11).
            return this.refuse('outsideProjection', 'the container is not an addressable projected container', work.steps,
                work.delegated);
        }
        if (context.container.logicalLength !== record.logicalLength) {
            // The derived prefix and the engine's own container length disagree. Refused rather than reconciled. Both
            // figures are container-relative code points (R1 F04).
            return this.refuse('positionUnmappable', 'index-logical-length-mismatch', work.steps, work.delegated,
                context.container.logicalLength, record.logicalLength, {
                    lower: 0,
                    upper: context.container.logicalLength,
                    scale: 'codepoint-container-relative',
                });
        }
        if (!this.charge(work)) {
            return this.overBudget(work, 0);
        }
        if (record.element.childNodes.length !== record.slots.length) {
            return this.refuse('projectionStale', 'the projected container no longer matches its child-slot table',
                work.steps, work.delegated);
        }

        const projectionRoot = this.renderer.activeOutcome()!.root as Node;
        // R1 F03: as in the other direction, a detached root is not the projection in force for coordinate purposes.
        if (!this.charge(work)) {
            return this.overBudget(work, 0);
        }
        if (!projectionRoot.isConnected) {
            return this.refuse('projectionStale', 'the projected root is no longer attached to the document', work.steps,
                work.delegated);
        }
        const inline = context.inline;

        if (inline !== null && inline.type === 'text' && inline.atomic !== true) {
            // The engine's own affinity resolution names the text run the caret belongs to, so the tie-break between
            // equivalent adjacent-run boundaries is decided by the accepted engine's affinity rather than by a competing
            // rule here. The caret is placed in that run's text node at the UTF-16 offset the accepted map derives, which
            // covers both an interior offset and either end of the run.
            const run = record.runs.get(inline.index);
            if (!this.charge(work)) {
                return this.overBudget(work, 0);
            }
            if (run === undefined) {
                return this.refuse('positionUnmappable', 'index-occurrence-mismatch', work.steps, work.delegated);
            }
            if (context.runRelativeOffset < 0 || context.runRelativeOffset > run.map.codePointLength) {
                // The engine's own run-relative offset disagrees with this projection's run record. Refused, not repaired.
                return this.refuse('positionUnmappable', 'run-offset-out-of-range', work.steps, work.delegated,
                    run.map.codePointLength, context.runRelativeOffset, {
                        lower: 0,
                        upper: run.map.codePointLength,
                        scale: 'codepoint-run-relative',
                    });
            }
            // R1 F03: the run must still sit where the index recorded it, and its text must still match the canonical
            // text the map was built from, before either is used to produce a caret.
            const runFault = this.verifyRun(record, run, run.text, work);
            if (runFault !== null) {
                return this.divergence(runFault, 'the projected run no longer sits where the index recorded it', work);
            }
            const textFault = this.verifyText(record, run, work);
            if (textFault !== null) {
                return this.divergence(textFault, 'the projected text no longer matches the canonical text the index recorded',
                    work);
            }
            const converted = this.toUtf16(run.map, context.runRelativeOffset, work);
            if (!converted.ok) {
                return this.fromConversion(converted, run.map, work, 'codepoint-run-relative');
            }
            const walk = this.ancestorWalk(run.text, projectionRoot, work);
            if (walk.budget) {
                return this.overBudget(work, 0);
            }
            if (!walk.connected) {
                return this.refuse('projectionStale', 'the run\'s text node is no longer part of the projection', work.steps,
                    work.delegated);
            }
            const mutationFault = this.verifyStructuralMutations(work);
            if (mutationFault !== null) {
                return this.divergence(mutationFault, 'the projection changed after this generation was published', work);
            }
            if (work.steps > this.allowances.maxConversionSteps) {
                return this.overBudget(work, 0);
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
                steps: work.steps,
                delegatedCalls: work.delegated,
            };
        }

        // The engine named no text run for this coordinate: it is a container boundary, or a boundary beside a non-text
        // inline. The child index is chosen by affinity alone from the child-slot table, so each affinity gets one
        // unambiguous DOM position and the two spellings of an equivalent boundary are separated deterministically.
        let domNode: Text | HTMLElement;
        let domOffset: number;
        if (record.occurrenceCount === 0) {
            if (offset !== 0) {
                return this.refuse('invalidPosition', 'the offset is beyond the empty container\'s length', work.steps,
                    work.delegated, record.logicalLength, offset, {
                        lower: 0,
                        upper: record.logicalLength,
                        scale: 'codepoint-container-relative',
                    });
            }
            if (record.affordance === null) {
                return this.refuse('positionUnmappable', 'the empty container has no caret affordance', work.steps,
                    work.delegated);
            }
            // R1 F03: the affordance must still be the container's own empty child.
            const affordanceFault = this.verifyAffordance(record, record.affordance, work);
            if (affordanceFault !== null) {
                return this.divergence(affordanceFault, 'the caret affordance no longer sits where the index recorded it',
                    work);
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
                    // R1 F01: the slot read and the prefix read are each charged, and the scan stops as soon as the
                    // allowance is exhausted instead of walking the whole container.
                    if (!this.charge(work)) {
                        return this.overBudget(work, 0);
                    }
                    const occurrence = record.slots[slot];
                    if (occurrence < 0) {
                        continue;
                    }
                    if (!this.charge(work)) {
                        return this.overBudget(work, 0);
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
                    if (!this.charge(work)) {
                        return this.overBudget(work, 0);
                    }
                    const occurrence = record.slots[slot];
                    if (occurrence < 0) {
                        continue;
                    }
                    if (!this.charge(work)) {
                        return this.overBudget(work, 0);
                    }
                    if (record.prefix[occurrence + 1] <= offset) {
                        childIndex = slot + 1;
                    }
                }
            }
            domNode = record.element;
            domOffset = childIndex;
            // R1 F03: the children abutting the boundary being returned must still be the occurrences the slot table
            // records, so a reordered or replaced child cannot produce a boundary coordinate that disagrees with the
            // index. A boundary at either end of the child list has one abutting child, and the other is out of range.
            for (let slot = childIndex - 1; slot <= childIndex; slot += 1) {
                if (slot < 0 || slot >= record.slots.length) {
                    continue;
                }
                const slotFault = this.verifySlot(record, slot, work);
                if (slotFault !== null) {
                    return this.divergence(slotFault, 'the projected child at that boundary no longer matches the indexed occurrence',
                        work);
                }
            }
        }

        const walk = this.ancestorWalk(domNode, projectionRoot, work);
        if (walk.budget) {
            return this.overBudget(work, 0);
        }
        if (!walk.connected) {
            return this.refuse('projectionStale', 'the resolved node is no longer part of the projection', work.steps,
                work.delegated);
        }

        // CP0-B: the same drain guards the boundary coordinate this direction also publishes.
        const mutationFault = this.verifyStructuralMutations(work);
        if (mutationFault !== null) {
            return this.divergence(mutationFault, 'the projection changed after this generation was published', work);
        }

        // Defensive final gate (R1 F01), as in the other direction.
        if (work.steps > this.allowances.maxConversionSteps) {
            return this.overBudget(work, 0);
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
            steps: work.steps,
            delegatedCalls: work.delegated,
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
                slotEntries: 0,
                prefixEntries: 0,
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
            slotEntries: this.index.slotEntries,
            prefixEntries: this.index.prefixEntries,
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
     * Every entry kind of the closed inventory is charged per container, before that container's records are allocated,
     * against one running aggregate. Nothing is allocated for a container whose cost does not fit.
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
        let slotEntries = 0;
        let prefixEntries = 0;
        const faults: string[] = [];

        for (const group of groups.values()) {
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
            const children = element.childNodes;

            // R1 F02: the container's whole retained cost is known at this point - its record, its share of the node
            // associations, one child-slot entry per projected child and one cumulative-prefix entry per caret position -
            // and is reserved before any of it is allocated, so an oversized container is refused before its slot table
            // exists rather than after it is built.
            const cost = group.nodes + 1 + children.length + (occurrences.length + 1);
            if (reserved + cost > allowance) {
                this.refusal = { code: 'oversizeProjection', reason: 'aggregateIndexBudgetExceeded',
                    counted: reserved + cost, limit: allowance };
                return null;
            }
            reserved += cost;
            nodeAssociations += group.nodes;
            containerRecords += 1;
            slotEntries += children.length;
            prefixEntries += occurrences.length + 1;

            // The child-slot table comes from the projection's own stamped children. Provenance is what makes a child
            // mean an occurrence; DOM order only supplies presentation order, and the sequence is cross-checked against
            // the occurrence list so a disagreement is a refusal rather than a wrong coordinate.
            const slots: number[] = [];
            let affordance: HTMLElement | null = null;
            // Which child projects which occurrence, and which child slot each occurrence projects to. The run records are
            // bound through the former rather than by child position, so a run can never be attached to a node that does
            // not name it; the latter is stored on the record so the conversion can re-prove a run's slot from the record
            // itself (R1 F03).
            const childOf = new Map<number, Node>();
            const childIndexByOccurrence: number[] = [];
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
                childIndexByOccurrence[provenance.inlineIndex] = index;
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

            // R1-01: the structural half of the generation-wide integrity proof. Every projected child has now been matched
            // to its own provenance record and the resulting sequence cross-checked against the snapshot's occurrence list,
            // which is what a later conversion means when it re-proves a child slot. The empty container's caret affordance
            // is proved here too, so its conversion only has to re-check that nothing has changed.
            this.verification.preparationStructuralChecks += children.length;
            if (affordance !== null) {
                this.verification.preparationStructuralChecks += 1;
                if (affordance.childNodes.length !== 0 || occurrences.length !== 0) {
                    this.refusal = { code: 'projectionStale', reason: 'caret-affordance-diverged', counted: 0,
                        limit: allowance };
                    return null;
                }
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
                    // R1-01: the text half of the generation-wide integrity proof, performed while this candidate is being
                    // prepared instead of once per conversion. Both sides are already in scope - the canonical text the
                    // offset map was built from and the text node this projection wrote - so no duplicate authored-text
                    // model is retained. The units compared are charged against the projection text allowance, the
                    // allowance that applies to reading authored text, and never against the per-conversion allowance:
                    // that is what lets a run longer than `maxConversionSteps` be addressable at all.
                    const live = (textNode as Text).data;
                    if (this.verification.preparationTextUnits + live.length
                        > this.allowances.maxProjectedTextCodeUnits) {
                        this.refusal = {
                            code: 'oversizeProjection',
                            reason: 'preparationTextBudgetExceeded',
                            counted: this.verification.preparationTextUnits + live.length,
                            limit: this.allowances.maxProjectedTextCodeUnits,
                        };
                        return null;
                    }
                    this.verification.preparationTextUnits += live.length;
                    this.verification.preparationRuns += 1;
                    if (live !== occurrence.text) {
                        // The candidate's DOM does not carry the canonical text it was asked to project. Refused as it is
                        // seen, never repaired, and the snapshot is untouched.
                        this.refusal = { code: 'projectionStale', reason: 'run-text-content-diverged', counted: 0,
                            limit: allowance };
                        return null;
                    }
                    runs.set(index, {
                        inlineIndex: index,
                        childIndex: childIndexByOccurrence[index] ?? -1,
                        wrapper: wrapper as HTMLElement,
                        text: textNode as Text,
                        map,
                        startOffset: prefix[index],
                        endOffset: prefix[index] + length,
                        textUnits: occurrence.text.length,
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
                slotEntries: children.length,
                prefixEntries: occurrences.length + 1,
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
            slotEntries,
            prefixEntries,
            faults,
        };
    }

    /**
     * Walk from a node to the projected root, reserving one step per hop *before* taking it (R1 F01).
     *
     * The walk is capped by the allowance that remains for the conversion in progress, which replaces the hard-coded 4,096-hop
     * limit P.2b used: a walk can no longer run past the budget it is supposed to sit inside of, and a long detached chain
     * costs the allowance rather than a fixed unrelated number.
     */
    private ancestorWalk(node: Node, root: Node, work: ConversionWork): { connected: boolean; budget: boolean } {
        let cursor: Node = node;
        while (cursor !== root) {
            if (!this.charge(work)) {
                return { connected: false, budget: true };
            }
            const parent = cursor.parentNode;
            if (parent === null) {
                return { connected: false, budget: false };
            }
            cursor = parent;
        }
        return { connected: true, budget: false };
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

    /**
     * Reserve `amount` steps of the conversion in progress before performing them (R1 F01).
     *
     * False means the work would exceed the allowance, so the caller must refuse and must not perform the work. The allowance
     * and the work already spent are separate values, which is what keeps a remaining allowance of zero representable rather
     * than encoded as the configured default.
     */
    private charge(work: ConversionWork, amount = 1): boolean {
        if (work.steps + amount > this.allowances.maxConversionSteps) {
            work.attempted = amount;
            return false;
        }
        work.steps += amount;
        return true;
    }

    /**
     * True when `amount` more steps can be reserved before the work they cover. Used for multi-step reservations, and it
     * records the amount it refused so the refusal can name the work that was attempted but not performed (CP0-C).
     */
    private reserve(work: ConversionWork, amount: number): boolean {
        if (work.steps + amount > this.allowances.maxConversionSteps) {
            work.attempted = amount;
            return false;
        }
        return true;
    }

    /** The refusal a conversion gets when reserved work would exceed the allowance (R1 F01, CP0-C).
     *
     * The two figures a budget refusal reports are deliberately different. `steps` is the work the conversion actually
     * performed before it stopped; `counted` is the work it attempted - that performed work plus the amount the failed
     * reservation needed and could not be given. `charge` and `reserve` record that amount on the conversion when they
     * refuse, so the refusal names the shortfall without every caller having to repeat it. `extra` covers a caller that
     * attempted further work beyond the recorded shortfall; no current caller does.
     */
    private overBudget(work: ConversionWork, extra: number): BridgeRefusal {
        return this.refuse('oversizeProjection', 'conversionBudgetExceeded', work.steps, work.delegated,
            this.allowances.maxConversionSteps, work.steps + work.attempted + extra);
    }

    /**
     * The refusal a failed integrity check gets (R1 F01 and F03).
     *
     * An integrity check that could not be afforded is a budget exhaustion, not a divergence: the projection is not known
     * to be damaged, it is merely unproved, and it must not be reported as damage. A check that was afforded and failed
     * is projection divergence, and the fault's own reason is appended so a developer control can name the check that failed.
     */
    private divergence(fault: IntegrityFault, message: string, work: ConversionWork): BridgeRefusal {
        return fault.budget
            ? this.overBudget(work, 0)
            : this.refuse('projectionStale', message + ': ' + fault.reason, work.steps, work.delegated);
    }

    /**
     * Re-prove that a run record still describes the projection (R1 F03).
     *
     * Provenance says a node was created by this projection; it does not say the node is still in the place the index
     * recorded. Every check below is charged, so the reported step count names every check performed. Divergence is reported,
     * never repaired.
     */
    private verifyRun(record: ContainerIndex, run: RunIndex, node: Node,
        work: ConversionWork): IntegrityFault | null {
        // The supplied node must be one of the two nodes this record names. `markRun` stamps a run wrapper and its text
        // node with the same provenance record, so provenance alone cannot tell them apart, and a stamped node moved under
        // another container still carries its own record.
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (node !== run.text && node !== run.wrapper) {
            return { budget: false, reason: 'run-node-identity-diverged' };
        }
        // Expected parent relationship: the wrapper still hangs directly off the container element this record holds.
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (run.wrapper.parentNode !== record.element) {
            return { budget: false, reason: 'run-parent-diverged' };
        }
        // Child-slot identity: the slot this record was built from still names this occurrence.
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (record.slots[run.childIndex] !== run.inlineIndex) {
            return { budget: false, reason: 'run-slot-diverged' };
        }
        // Slot ordering: the child actually at that index is still this wrapper.
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (record.element.childNodes[run.childIndex] !== run.wrapper) {
            return { budget: false, reason: 'run-child-order-diverged' };
        }
        // Wrapper relationship: the text node is still inside the wrapper it was projected into.
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (run.text.parentNode !== run.wrapper) {
            return { budget: false, reason: 'run-text-parent-diverged' };
        }
        // The projected wrapper carries exactly one child, so a node inserted beside the text is divergence.
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (run.wrapper.childNodes.length !== 1) {
            return { budget: false, reason: 'run-wrapper-child-count-diverged' };
        }
        // And that child is the text node this record holds.
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (run.wrapper.childNodes[0] !== run.text) {
            return { budget: false, reason: 'run-text-identity-diverged' };
        }
        return null;
    }

    /**
     * Prove that a run's live text node still carries the canonical text the offset map was built from (R1 F03, CP0-A).
     *
     * The comparison is deterministic. The authoritative canonical text is re-read for this run's occurrence through the
     * accepted published query surface - the same `Snapshot.inlineContentOf` read the index was built from - and the live
     * text node's data is compared against it code unit by code unit. No digest stands in for that comparison, so no
     * algebraically constructible hash collision can make a changed text pass, and no duplicate authored-text model is
     * retained: the snapshot's own transient record is the only copy of the canonical text in scope.
     *
     * The length gate is charged first and catches shortening and growth in constant time. The canonical read is a delegated
     * engine call: it is counted separately and never charged against the conversion allowance. The comparison is reserved in
     * full before it starts, so a run longer than the remaining allowance is refused unproved rather than scanned past the
     * allowance.
     */
    private verifyText(record: ContainerIndex, run: RunIndex, work: ConversionWork): IntegrityFault | null {
        // R1-01: this generation's whole-projection text integrity was proved while the candidate was being prepared,
        // and no unexpected mutation has invalidated that proof, so this run's text is already proved. The lookup costs
        // one step and no canonical read, which is what makes a run longer than the per-conversion allowance addressable
        // at all: the comparison is charged once per generation, against the allowance that applies to reading authored
        // text, and never once per caret movement. The run's structural position is still re-proved by `verifyRun` on
        // every conversion, and any text change produces a drain record that clears `proofEstablished`, so a reuse is a
        // completed proof rather than a skipped one.
        if (this.proofEstablished && this.index !== null && this.proofGeneration === this.index.generation) {
            if (!this.charge(work)) {
                return { budget: true, reason: '' };
            }
            this.verification.proofReuses += 1;
            return null;
        }
        // The generation's proof is not in force: an unexpected mutation cleared it, so this run is re-proved
        // deterministically (CP0-A) in order to *name* the divergence. Re-proving one run does not re-establish the
        // generation's proof - an invalidated generation stays refused until the next projection replaces it (R1-02).
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        const live = run.text.data;
        if (live.length !== run.textUnits) {
            return { budget: false, reason: 'run-text-length-diverged' };
        }
        // The authoritative canonical text for this occurrence, obtained through the published query surface.
        const content = this.index === null
            ? null
            : this.index.snapshot.inlineContentOf(record.address);
        work.delegated += 1;
        if (content === null || content.status !== 'found') {
            return { budget: false, reason: 'run-canonical-content-unavailable' };
        }
        const occurrence = content.occurrences[run.inlineIndex];
        if (occurrence === undefined || occurrence.index !== run.inlineIndex || occurrence.type !== 'text') {
            return { budget: false, reason: 'run-canonical-occurrence-unavailable' };
        }
        if (occurrence.text.length !== run.textUnits) {
            // The snapshot no longer publishes the text length the map was built from. Refused, never reconciled.
            return { budget: false, reason: 'run-canonical-length-diverged' };
        }
        if (!this.reserve(work, run.textUnits)) {
            return { budget: true, reason: '' };
        }
        work.steps += run.textUnits;
        this.verification.textComparisons += 1;
        if (live !== occurrence.text) {
            return { budget: false, reason: 'run-text-content-diverged' };
        }
        return null;
    }

    /**
     * Prove that a child-slot boundary still represents the occurrence the index recorded (R1 F03).
     *
     * A foreign child substituted at the same index is divergence even when the child count is unchanged, and a stamped
     * child that names a different occurrence is a reordering. Slot -1 is the empty container's caret affordance, whose
     * structure is proved here too.
     */
    private verifySlot(record: ContainerIndex, childIndex: number,
        work: ConversionWork): IntegrityFault | null {
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        const child = record.element.childNodes[childIndex];
        if (child === undefined) {
            return { budget: false, reason: 'container-child-missing' };
        }
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        const provenance = this.renderer.provenanceOf(child);
        if (provenance === null || provenance.containerKey !== record.key) {
            return { budget: false, reason: 'container-child-foreign' };
        }
        const slot = record.slots[childIndex];
        if (slot < 0) {
            // The caret affordance: still the container's own affordance, still empty, and the container still has no
            // occurrences to stand in for.
            if (!this.charge(work)) {
                return { budget: true, reason: '' };
            }
            if (child !== record.affordance || record.occurrenceCount !== 0) {
                return { budget: false, reason: 'caret-affordance-diverged' };
            }
            if (!this.charge(work)) {
                return { budget: true, reason: '' };
            }
            if (child.childNodes.length !== 0) {
                return { budget: false, reason: 'caret-affordance-diverged' };
            }
            return null;
        }
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (provenance.inlineIndex !== slot) {
            return { budget: false, reason: 'container-slot-order-diverged' };
        }
        return null;
    }

    /**
     * Attach a projection observer to a root (CP0-B, R1-02).
     *
     * The observer is created while the candidate projection is being prepared - before its integrity proof is claimed and
     * before it is published - so there is no window in which a published projection's proof stands while nothing is
     * watching it. The session's own authorized writes are excluded because they happen on a candidate root that is not
     * yet published and on the container the root sits in, never inside the root in force; that is what replaces the
     * render-window suspension R1-02 removes.
     */
    private createProjectionObserver(root: Element | null): MutationObserver | null {
        if (root === null) {
            return null;
        }
        const observer = new MutationObserver((records: MutationRecord[]) => {
            // R2: the callback is the first witness of the deviation in a real browser, so the kinds are classified here
            // rather than left to a later drain that would find an empty queue.
            this.noteMutationRecords(records);
        });
        // Structure, text and presentation attributes are all inside the observed scope. `observe(root, …)` includes the
        // root itself, so a change to the root's own child list is seen; a change to the root's *parent* list is not,
        // and is re-proved by the host-relationship check below (R1-02, closes L-P2c-03).
        observer.observe(root, {
            childList: true,
            characterData: true,
            subtree: true,
            attributes: true,
        });
        return observer;
    }

    /** Release the observer of the generation being retired (CP0-B). */
    private releaseProjectionObserver(): void {
        if (this.projectionObserver !== null) {
            this.projectionObserver.disconnect();
            this.projectionObserver = null;
        }
        this.mutationDetected = false;
        this.mutationKinds = CoordinateBridge.freshMutationKinds();
    }

    /**
     * R1-02: drain the observer's pending records without enumerating or retaining them.
     *
     * `takeRecords()` is the only synchronous way to clear the queue, and the count is all the generation needs: a
     * mutation is a verdict, not a work item, so no record is walked, stored or inspected. Called before the generation
     * is published and at the start of every coordinate-sensitive operation.
     */
    private drainPendingRecords(): number {
        return this.pendingRecords().length;
    }

    /**
     * WE-M1.4-P.4.2b-R1 F-P42b-02 / R2: the deviation of the projection generation in force, classified into its mutation kinds.
     *
     * `projectionIntegrity` answers whether the projection may be trusted; this answers *what* the browser did to it. A
     * native composition writes the composing text into the text node the caret sits in, which is a `characterData` deviation
     * with no node added, removed or reattributed, while a stray paste, a drag or a browser restructure rebuilds the subtree.
     * The transaction dispatcher uses the distinction to decide whether a composition commit may proceed against a projection
     * whose only deviation is the composing text itself - the case in which the commit's own re-projection is the recovery, rather
     * than a rebuild of the editing host inside the terminal composition event.
     *
     * WE-M1.4-P.4.2b-R2: the counts cover the generation, not merely the records still sitting in the queue. The observer's
     * callback has already emptied the queue by the time a real browser delivers a terminal composition event, so a reading
     * limited to `takeRecords()` reports a text-only deviation as no deviation at all and refuses every real composition.
     * The reading stays conservative in the direction that matters: it never reports *fewer* kinds than the generation has
     * actually shown, and the integrity verdict below still refuses the generation unchanged.
     *
     * @returns the record counts per mutation kind for the generation in force. Every field is a scalar; no record, node or
     * text is retained.
     */
    projectionMutationKinds(): MutationKindCounts {
        this.pendingRecords();
        return { ...this.mutationKinds };
    }

    /**
     * R1-02: drain the observer's pending records, classifying them as they are taken.
     *
     * `takeRecords()` is the only synchronous way to clear the queue. The count is all the generation's *verdict* needs - a
     * mutation is a verdict, not a work item, so no record is stored or inspected after this call - but R2 shows the *kind*
     * has to outlive the call, because the callback path empties the queue without ever going through here.
     *
     * Two things belong to the drain alone. The accounting charge is a charge for records this layer *took*, and the
     * whole-projection proof is cleared so the coordinate operation that is about to start can re-establish it and report the
     * narrower divergence it then finds. WE-M1.4-P.4.2b-R1 §10.2 fixed which refusal a developer sees for a projection the
     * observer's callback has already witnessed change - the sticky mutation verdict, ahead of any text comparison - so the
     * callback below deliberately does not re-open the proof to change that diagnostic.
     */
    private pendingRecords(): MutationRecord[] {
        if (this.projectionObserver === null) {
            return [];
        }
        const pending = this.projectionObserver.takeRecords();
        if (pending.length === 0) {
            return [];
        }
        this.verification.drainRecords += pending.length;
        // The whole-projection proof covered the generation as it was published; a drain clears it, and the operation that
        // drained it re-proves the generation before answering.
        this.proofEstablished = false;
        this.noteMutationRecords(pending);
        return pending;
    }

    /**
     * WE-M1.4-P.4.2b-R2: witness one batch of deviation records for the projection generation in force.
     *
     * Both paths that can empty the observer's queue report through here: the synchronous drain above, and the observer's
     * own callback, which a real browser delivers at a microtask checkpoint *before* the terminal composition event reaches
     * the transaction dispatcher. The flag and the kind counts are the whole verdict, and both are released with the
     * generation. Nothing is charged or re-proved here, which is what keeps the accepted refusal diagnostic exactly where
     * R1-02 put it.
     */
    private noteMutationRecords(records: MutationRecord[]): void {
        if (records.length === 0) {
            return;
        }
        this.mutationDetected = true;
        for (const record of records) {
            if (record.type === 'characterData') {
                this.mutationKinds.characterData += 1;
            } else if (record.type === 'attributes') {
                this.mutationKinds.attributes += 1;
            } else {
                this.mutationKinds.childList += 1;
                // WE-M1.4-P.4.2b-R2: a composition whose caret sits in a run with no text node has to have one created
                // before the IME can write into it. That is a structural record, but it is separable from a restructure:
                // nothing was removed or moved, and what appeared is text alone. Only such records count, and they count
                // towards `textInsertions` rather than replacing `childList`, so the caller can require the two to agree
                // and thereby refuse a generation that mixed a text creation with any other structural change. The code
                // units of the created text are summed so that agreement can be charged against an allowance rather than
                // accepted without bound. No node and no text is retained.
                if (CoordinateBridge.isTextCreation(record)) {
                    this.mutationKinds.textInsertions += 1;
                    for (const added of record.addedNodes) {
                        this.mutationKinds.insertedTextUnits += (added as Text).length;
                    }
                }
            }
        }
    }

    /**
     * WE-M1.4-P.4.2b-R2: whether one `childList` record only created text.
     *
     * A removal, a move or a non-text node is a restructure of the projection, which is never attributable to the IME. The
     * test inspects the record and keeps nothing from it.
     */
    private static isTextCreation(record: MutationRecord): boolean {
        if (record.removedNodes.length > 0 || record.addedNodes.length === 0) {
            return false;
        }
        for (const added of record.addedNodes) {
            if (added.nodeType !== 3) {
                return false;
            }
        }
        return true;
    }

    /** A projection generation's deviation classification, before it has seen anything (R2). */
    private static freshMutationKinds(): MutationKindCounts {
        return { characterData: 0, childList: 0, attributes: 0, textInsertions: 0, insertedTextUnits: 0 };
    }

    /**
     * Drain the projection observer before a coordinate is published (CP0-B).
     *
     * `takeRecords()` is synchronous, so discovery does not depend on the observer's callback having been delivered: a change
     * made since the generation was published is found at the moment a coordinate is about to be converted. Any record at all
     * is an unexpected change - the authorized render's own mutations happened before the observer started, and the host only
     * ever mutates the container the root sits in - so the generation is invalidated conservatively and stays refused until the
     * next projection replaces it. Nothing is repaired, and nothing mutated is imported into the canonical snapshot.
     *
     * The drain is charged one step per record, after the single call that discovers the count. A projection with more pending
     * records than the remaining allowance is refused as budget exhaustion, so an unproved coordinate is never published.
     */
    private verifyStructuralMutations(work: ConversionWork): IntegrityFault | null {
        if (this.projectionObserver === null) {
            return null;
        }
        if (this.mutationDetected) {
            return { budget: false, reason: 'projection-mutation-detected' };
        }
        const records = this.drainPendingRecords();
        if (records === 0) {
            return null;
        }
        if (!this.reserve(work, records)) {
            return { budget: true, reason: '' };
        }
        work.steps += records;
        return { budget: false, reason: 'projection-mutation-detected' };
    }

    /**
     * P.2c WP1 / R1-02: establish the generation's integrity verdict at the start of a coordinate-sensitive operation.
     *
     * Pending mutation records are drained and the generation invalidated before any coordinate work is spent, so the
     * operation cannot publish a coordinate out of a projection that has changed. The mutation verdict is deliberately not
     * *reported* here: the accepted structural checks run first, so when one of them can name the divergence that is the
     * diagnostic the caller gets, and the drain's own generic verdict is reported by the check before the success return
     * (CP0-B). A projection-root host relationship has no narrower check, so it *is* reported here (R1-02). Only a drain
     * whose records cannot be reserved inside the allowance is reported immediately, because no coordinate can be
     * proved without the budget for it.
     */
    private noteStructuralMutations(work: ConversionWork): IntegrityFault | null {
        // R1-02: the root's own parent list is outside the observer's scope, so the host relationship is re-proved here.
        // The first parent the published root is seen under is its expected host; a later move to a different parent, or
        // a removal from the page, is a divergence. A root that has not been published yet has no host to disagree with.
        if (this.observedRoot !== null) {
            if (!this.charge(work)) {
                return { budget: true, reason: '' };
            }
            const parent = this.observedRoot.parentNode;
            if (this.expectedHost === null) {
                if (parent !== null) {
                    this.expectedHost = parent;
                }
            } else if (parent !== null && parent !== this.expectedHost) {
                // A detached root already has the accepted connectivity gate, which names the document rather than the
                // host, so only a genuine change of host is reported here.
                return { budget: false, reason: 'projection-root-host-diverged' };
            }
        }
        const records = this.drainPendingRecords();
        if (records === 0) {
            return null;
        }
        if (!this.reserve(work, records)) {
            return { budget: true, reason: '' };
        }
        work.steps += records;
        return null;
    }

    /**
     * F-P3-08: the projection-integrity verdict the transaction dispatcher needs before it can authorize a canonical
     * transaction (contract §22.6, directive §3.3).
     *
     * A record still queued in the projection observer is a change to the published projection that this renderer did not
     * author, and a root that no longer sits under the host it was published into is the same class of damage. Neither is
     * repaired here and nothing mutated is imported into the canonical snapshot: the verdict is a refusal, and the
     * generation stays refused until the next projection replaces it. The check spends no conversion work and charges no
     * allowance; a drain it performs is counted in the generation's ordinary integrity accounting, exactly as the
     * coordinate path counts one.
     */
    projectionIntegrity(): { ok: boolean; reason: string } {
        if (this.projectionObserver === null) {
            // No observer means no generation in force to prove. The dispatcher's own projection checks name that case
            // with a narrower code, so the integrity verdict deliberately does not claim a second fault for it.
            return { ok: true, reason: '' };
        }
        if (this.mutationDetected) {
            return { ok: false, reason: 'projection-mutation-detected' };
        }
        if (this.observedRoot !== null && this.expectedHost !== null) {
            const parent = this.observedRoot.parentNode;
            if (parent !== null && parent !== this.expectedHost) {
                return { ok: false, reason: 'projection-root-host-diverged' };
            }
        }
        if (this.drainPendingRecords() > 0) {
            return { ok: false, reason: 'projection-mutation-detected' };
        }
        return { ok: true, reason: '' };
    }

    /** A fresh integrity accounting record for the generation about to be published (plan §10, R1-01). */
    private freshVerification(): BridgeVerification {
        return {
            drainRecords: 0,
            preparationRuns: 0,
            preparationTextUnits: 0,
            preparationStructuralChecks: 0,
            proofReuses: 0,
            textComparisons: 0,
            integrityProved: false,
            observerAttached: false,
            mutationDetected: false,
        };
    }

    /**
     * P.2c: the projection-integrity accounting line, as scalars only.
     *
     * Reported separately from charged, reserved and delegated work (plan §10) so a developer control can see how much
     * verification a generation has done without being able to widen any gate with it.
     */
    verificationSummary(): BridgeVerification {
        return {
            drainRecords: this.verification.drainRecords,
            preparationRuns: this.verification.preparationRuns,
            preparationTextUnits: this.verification.preparationTextUnits,
            preparationStructuralChecks: this.verification.preparationStructuralChecks,
            proofReuses: this.verification.proofReuses,
            textComparisons: this.verification.textComparisons,
            integrityProved: this.proofEstablished,
            observerAttached: this.projectionObserver !== null,
            mutationDetected: this.mutationDetected,
        };
    }

    /** Prove that the caret affordance a conversion is about to return is still the projected affordance (R1 F03). */
    private verifyAffordance(record: ContainerIndex, node: Node, work: ConversionWork): IntegrityFault | null {
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (node !== record.affordance || record.occurrenceCount !== 0) {
            return { budget: false, reason: 'caret-affordance-diverged' };
        }
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (record.affordance === null || record.affordance.parentNode !== record.element) {
            return { budget: false, reason: 'caret-affordance-parent-diverged' };
        }
        if (!this.charge(work)) {
            return { budget: true, reason: '' };
        }
        if (node.childNodes.length !== 0) {
            return { budget: false, reason: 'caret-affordance-children-diverged' };
        }
        return null;
    }

    private refuse(code: PlaygroundCode, reason: string, steps = 0, delegatedCalls = 0, limit: number | null = null,
        counted: number | null = null, bounds?: {
            lower: number | null;
            upper: number | null;
            scale: BridgeBoundScale;
        }): BridgeRefusal {
        return {
            ok: false,
            code,
            reason,
            steps,
            delegatedCalls,
            limit,
            counted,
            lowerBound: bounds === undefined ? null : bounds.lower,
            upperBound: bounds === undefined ? null : bounds.upper,
            // R1 F04: a reported bound is always accompanied by the scale and origin it is measured in.
            boundScale: bounds === undefined ? null : bounds.scale,
        };
    }

    /**
     * The refusal a conversion gets when no coordinate index is in force (RA-02, R1 F05).
     *
     * The typed construction refusal is preserved rather than flattened into `oversizeProjection`, so resource exhaustion,
     * a stale projection, invalid coordinate infrastructure and an unsupported mapping stay distinguishable to a developer
     * control. Before any index has been established at all, the refusal says so instead of implying a budget failure.
     */
    private unavailable(work: ConversionWork): BridgeRefusal {
        if (this.refusal === null) {
            return this.refuse('positionUnmappable', 'coordinate-index-not-established', work.steps, work.delegated,
                this.allowances.maxBridgeIndexEntries, 0);
        }
        return this.refuse(this.refusal.code, 'coordinate-index-unavailable:' + this.refusal.reason, work.steps,
            work.delegated, this.refusal.limit, this.refusal.counted);
    }

    /** Map an engine position status onto the interaction contract's refusal vocabulary. */
    private mapEngineStatus(resolved: PositionContextResult, work: ConversionWork): BridgeRefusal | null {
        if (resolved.status === 'ok' && resolved.context !== null) {
            return null;
        }
        switch (resolved.status) {
            case 'snapshot-mismatch':
                return this.refuse('snapshotStale', 'the address is not qualified by the snapshot in force', work.steps,
                    work.delegated);
            case 'refused':
                // A container the engine will not treat as text-bearing is outside the addressable projection (CC-11).
                return this.refuse('outsideProjection', 'the container is not a text-bearing projection target', work.steps,
                    work.delegated);
            case 'not-found':
            case 'boundary':
                return this.refuse('invalidPosition', 'the container address does not resolve', work.steps,
                    work.delegated);
            case 'invalid':
                return this.refuse('invalidPosition', 'the supplied coordinate is not a valid position', work.steps,
                    work.delegated);
            default:
                return this.refuse('invalidPosition', 'the engine refused the position: ' + resolved.status, work.steps,
                    work.delegated);
        }
    }

    /**
     * One text-node offset to a code-point offset, inside the one conversion budget (R1 F01).
     *
     * The search's worst-case cost is reserved before it runs and the map is handed only the allowance that remains, so the
     * allowance is neither restarted for the map stage nor discovered after the fact to have been exceeded. The unused part
     * of the reservation is returned to the budget, so a run that resolves in fewer comparisons is charged for what it did.
     */
    private toCodePoint(map: OffsetMap, utf16Offset: number,
        work: ConversionWork): { ok: true; offset: number } | {
            ok: false; reason: string; limit: number | null; pairStart: number | null;
        } {
        const worst = searchWorstCase(map.surrogatePairCount);
        const remaining = this.allowances.maxConversionSteps - work.steps;
        if (!this.reserve(work, worst)) {
            return { ok: false, reason: 'conversionBudgetExceeded', limit: this.allowances.maxConversionSteps,
                pairStart: null };
        }
        work.steps += worst;
        // The budget handed to the map is the allowance remaining *before* the reservation, which the reservation already
        // covers; subtracting it twice would leave the search no comparisons to make at an exact allowance.
        const converted = map.toCodePoint(utf16Offset, remaining);
        work.steps -= worst - converted.steps;
        if (converted.ok) {
            return { ok: true, offset: converted.offset };
        }
        return { ok: false, reason: converted.reason,
            limit: converted.reason === 'outOfRange' ? converted.limit : null,
            pairStart: converted.reason === 'surrogateInterior' ? converted.pairStart : null };
    }

    /** One code-point offset to a text-node offset, inside the one conversion budget (R1 F01). */
    private toUtf16(map: OffsetMap, codePointOffset: number,
        work: ConversionWork): { ok: true; offset: number } | {
            ok: false; reason: string; limit: number | null; pairStart: number | null;
        } {
        const worst = searchWorstCase(map.surrogatePairCount);
        const remaining = this.allowances.maxConversionSteps - work.steps;
        if (!this.reserve(work, worst)) {
            return { ok: false, reason: 'conversionBudgetExceeded', limit: this.allowances.maxConversionSteps,
                pairStart: null };
        }
        work.steps += worst;
        const converted = map.toUtf16(codePointOffset, remaining);
        work.steps -= worst - converted.steps;
        if (converted.ok) {
            return { ok: true, offset: converted.offset };
        }
        return { ok: false, reason: converted.reason,
            limit: converted.reason === 'outOfRange' ? converted.limit : null, pairStart: null };
    }

    /**
     * Bind an offset-map conversion refusal to the interaction contract's codes (plan §4.2, CC-01/CC-02).
     *
     * `scale` names the coordinate space the caller supplied, which is also the space every bound below is reported in
     * (R1 F04). Nothing is converted or relabelled between scales here.
     */
    private fromConversion(converted: { ok: false; reason: string; limit: number | null; pairStart: number | null },
        map: OffsetMap, work: ConversionWork, scale: BridgeBoundScale): BridgeRefusal {
        if (converted.reason === 'conversionBudgetExceeded') {
            return this.refuse('oversizeProjection', 'conversionBudgetExceeded', work.steps, work.delegated,
                this.allowances.maxConversionSteps, work.steps + work.attempted);
        }
        if (converted.reason === 'surrogateInterior') {
            // R1 F04: for a pair whose high surrogate sits at run-relative UTF-16 offset s, the addressable boundaries are
            // s and s + 2, and s + 1 is the invalid interior itself. P.2b reported s + 1 as the upper boundary, which named
            // the interior as if it were a usable position.
            return this.refuse('invalidPosition', 'the offset is inside a surrogate pair', work.steps, work.delegated,
                null, null, {
                    lower: converted.pairStart,
                    upper: converted.pairStart === null ? null : converted.pairStart + 2,
                    scale: 'utf16-run-relative',
                });
        }
        if (converted.reason === 'outOfRange') {
            return this.refuse('invalidPosition', 'the offset is outside the run\'s length', work.steps, work.delegated,
                converted.limit, null, {
                    lower: 0,
                    upper: scale === 'utf16-run-relative' ? map.utf16Length : map.codePointLength,
                    scale,
                });
        }
        return this.refuse('invalidPosition', 'the offset is not an integer', work.steps, work.delegated);
    }
}
