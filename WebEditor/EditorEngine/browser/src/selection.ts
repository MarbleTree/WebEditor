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
import { INTENT_OWNER, keyIntentOf, NAVIGATION_GESTURE, navigationGestureOf } from './intents';
import { NAVIGATION_STATUS, LINE_EQUIVALENCE } from './navigation';
import type { NavigationIntent, NavigationOutcome, VisualNavigator } from './navigation';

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
    /**
     * WE-M1.5-B-R1 WP1: tell the owner that the caret moved as a result of an interaction this layer did not author.
     *
     * This is the one boundary notification the session's history grouping policy listens to, and it is optional so a host
     * that owns no history is unaffected. The controller calls it for exactly two cases: a browser-authored `selectionchange`
     * whose capture really did move the caret, and a `keydown` navigation that reported `moved`. It never calls it for a
     * self-generated event, a capture that found the caret where it already was, or a navigation that was refused or
     * resolved to no change - those interrupt nothing, and closing a group on them would split a gesture the user performed
     * as one continuous activity.
     */
    caretBoundary?(kind: 'capture' | 'navigation'): void;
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
    /** P.4.2a: authorized navigation intents that resolved to a deterministic boundary no-change result. */
    navigationNoChanges: number;
    /** Controlled projection recoveries caused (WP1: ordinary selection changes must keep this at 0). */
    recoveries: number;
    /** P.3 F-P3-01: events the ownership gate declined to intercept, so the page kept its own behaviour. */
    ownershipRefusals: number;
    /** P.3 F-P3-02: navigation keys owned, cancelled and diagnosed inside the editing context. */
    unsupportedNavigation: number;
    /** R1-04 (F-P42a-05): native selection writes this controller attempted. */
    nativeWrites: number;
    /** R1-04: independent native selection reads performed after a write, before any canonical state was published. */
    nativeReadbacks: number;
    /** R1-04: writes whose readback did not confirm the intended selection, so nothing was published from them. */
    readbackMismatches: number;
    /** R1-FINAL (F-P42a-05): read-back carets whose visual-line equivalence had to be decided from rendered geometry. */
    readbackLineChecks: number;
    /** R1-FINAL: geometry queries those visual-line decisions performed, charged against the navigation allowance. */
    readbackGeometryQueries: number;
    /**
     * WE-M1.4-P.4.2b: events this controller declined to act on because a composition session owns the caret.
     *
     * Both halves of the gate count here: a `selectionchange` the browser caused by writing composing text into the
     * projection, and an IME-owned key such as an arrow key that is navigating a candidate rather than a caret.
     */
    compositionSuppressed: number;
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
    /** P.4.2a: the most recent navigation, or null when no navigation has been attempted. */
    navigation: NavigationReport | null;
    counters: SelectionCounters;
    /** R1-04 (F-P42a-05) §7.5: how far the last publication attempt got - see `publicationStage` on the controller. */
    publicationStage: string;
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
    /**
     * P.4.2a: for a navigation, whether the caret actually moved. A boundary no-change result is `ok` and leaves the
     * selection exactly as it was, so `ok` alone cannot distinguish "moved" from "already there". Absent for capture
     * and restoration, which have no such third outcome.
     */
    navigationStatus?: string;
}

/**
 * The bounded navigation report (P.4.2a directive §14).
 *
 * Scalars, engine addresses and counts only - no DOM node, no snapshot, no geometry collection, no document text. It
 * records what the intent was, where the caret went, and how much work the visual mechanism did, which is what the
 * directive asks diagnostics to identify.
 */
export interface NavigationReport {
    /** The `KeyboardEvent.key` the report was produced for. */
    key: string;
    gesture: string;
    /** `moved` / `no-change` / `refused`. */
    status: string;
    snapshotGeneration: number;
    projectionGeneration: number;
    sourceContainer: SnapshotAddress | null;
    sourceOffset: number;
    destinationContainer: SnapshotAddress | null;
    destinationOffset: number;
    destinationAffinity: string;
    /** The preferred horizontal caret position in force afterwards, in CSS px from the projection root's left edge. */
    preferredX: number | null;
    /** True when this operation established the preferred position rather than carrying one forward. */
    preferredEstablished: boolean;
    geometryQueries: number;
    hitTests: number;
    candidates: number;
    lineSteps: number;
    blockSteps: number;
    bridgeConversions: number;
    delegatedCalls: number;
    textCharsInspected: number;
    segments: number;
    traversal: number;
    /** R1-03 (F-P42a-04): visual-line grouping comparisons, charged against `maxNavigationLineGroupComparisons`. */
    lineGroupComparisons: number;
    /** P.4.2a §12: visual-line measurements answered from the navigator's one-entry line cache. */
    lineCacheHits: number;
    /** R1-01 (F-P42a-04) §8.1: line-box measurements that had to be taken because the cache did not answer. */
    lineCacheMisses: number;
    /** The refusal, when the status is `refused`. */
    code: PlaygroundCode | null;
    reason: string;
    limit: number | null;
    counted: number | null;
    /** P.4.2a §11: `visible` / `scrolled` / `no-box` / `budget` / `unsupported` / `no-caret` / `no-viewport`. */
    scrollStatus: string;
    /** Layout queries the caret-visibility check used, charged against `maxNavigationScrollQueries`. */
    scrollQueries: number;
}

/**
 * The outcome of adopting the canonical selection a transaction produced (P.3 §3.3).
 *
 * `unmappable` is distinguished from `refused` because the two lead to different published outcomes: an unmappable
 * post-transaction pair clears the selection state and reports `playground.selectionUnmappable` while the applied
 * canonical result stands, whereas a refusal to write at all leaves the previous selection in force where it is still
 * valid.
 */
export interface SelectionAdoption {
    ok: boolean;
    status: 'restored' | 'unmappable' | 'refused';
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

/**
 * Whether two canonical selections name the same pair of endpoints.
 *
 * Exported because both halves of this layer need the same question - the selection controller asks it when a capture
 * finds the caret elsewhere (P.4.2a-R1, F-P42a-02), and the session dispatcher asks it when a request claims a selection
 * it owns. Coordinates are compared exactly - a difference is a difference, and nothing here normalises or relocates one,
 * which is the same discipline the dispatcher applies to a request's claimed generations (directive §5, contract §22.6).
 * Only the two endpoints are compared: generations, direction and collapsed-ness are checked by whichever caller needs
 * them, and a pair that matches already answers the same way for both.
 */
export function sameEndpoints(before: CanonicalSelection, after: CanonicalSelection): boolean {
    return sameEndpointPosition(before.anchor, after.anchor) && sameEndpointPosition(before.focus, after.focus);
}

/**
 * Whether a capture found the same carets the retained selection already named.
 *
 * Deliberately narrower than `sameEndpoints`. An endpoint's affinity says which side of a boundary the coordinate bridge
 * placed the caret on, and one caret can be reported with either one: the navigator publishes the caret it chose with the
 * affinity its hit test asked for, and reading the browser's own caret back at that same boundary can answer with the other.
 * Treating that alone as a movement would end a vertical navigation sequence on the second key of every sequence
 * (P.4.2a-R1, F-P42a-02). The container and offset are the caret's identity for this purpose - the same identity the
 * navigator's own caret-line record is keyed by. The dispatcher's comparison of a request's claimed selection stays exact.
 */
function sameCaretEndpoints(before: CanonicalSelection, after: CanonicalSelection): boolean {
    return sameCaretPosition(before.anchor, after.anchor) && sameCaretPosition(before.focus, after.focus);
}

function sameCaretPosition(a: DocumentPosition, b: DocumentPosition): boolean {
    return a.offset === b.offset && sameAddress(a.container, b.container);
}

/**
 * WE-M1.5-B-R1 WP1: whether one navigation outcome actually moved the caret.
 *
 * `ok` alone cannot answer this: a navigation that resolved to a deterministic boundary no-change result is `ok` and
 * leaves the selection exactly where it was, and a refusal is not `ok` at all. The published probe path and the native
 * `keydown` path both decide the boundary from this one predicate, which is what makes them one mechanism rather than
 * two rules that can drift apart.
 */
export function navigationMoved(outcome: InteractionOutcome): boolean {
    return outcome.ok && outcome.navigationStatus === 'moved';
}

export function sameAddress(a: SnapshotAddress, b: SnapshotAddress): boolean {
    if (a.snapshotId !== b.snapshotId || a.path.length !== b.path.length) {
        return false;
    }
    for (let index = 0; index < a.path.length; index += 1) {
        if (a.path[index].container !== b.path[index].container || a.path[index].index !== b.path[index].index) {
            return false;
        }
    }
    return true;
}

export function sameEndpointPosition(a: DocumentPosition, b: DocumentPosition): boolean {
    if (a.offset !== b.offset || a.affinity !== b.affinity
        || a.container.snapshotId !== b.container.snapshotId
        || a.container.path.length !== b.container.path.length) {
        return false;
    }
    for (let index = 0; index < a.container.path.length; index += 1) {
        if (a.container.path[index].container !== b.container.path[index].container
            || a.container.path[index].index !== b.container.path[index].index) {
            return false;
        }
    }
    return true;
}

/** The browser's own selection, read as a pair of DOM endpoints. */
interface NativeEndpoints {
    anchorNode: Node;
    anchorOffset: number;
    focusNode: Node;
    focusOffset: number;
}

/**
 * R1-04 (F-P42a-05): the result of a native write and its independent readback.
 *
 * `stage` names where the attempt stopped, which is what directive §7.5 asks the diagnostics to distinguish: a resolved
 * and validated candidate is not a written selection, and a written selection is not a published one. A success carries
 * the endpoints the browser was proved to be showing, so the caller publishes from the verified pair rather than from the
 * pair it requested.
 */
type NativePublication = {
    ok: true;
    stage: 'readback';
    anchor: BridgeCoordinate;
    focus: BridgeCoordinate;
    steps: number;
    delegatedCalls: number;
} | {
    ok: false;
    stage: 'ownership' | 'write' | 'readback';
    reason: string;
    /** The bridge's own refusal, when a read-back endpoint could not be mapped. */
    refusal: BridgeRefusal | null;
    steps: number;
    delegatedCalls: number;
    /**
     * R1-FINAL (F-P42a-05): the allowance a readback ran out of and the work it performed first, present only when an
     * allowance closed. A refusal that carries a limit is a typed resource exhaustion, not a visual mismatch, and a
     * host acting on it should look at the allowance rather than at the caret.
     */
    limit?: number | null;
    counted?: number;
};

/**
 * R1-FINAL (F-P42a-05): what the visual-line comparison decided about one read-back caret, and what it measured to
 * decide it. `queries` is performed work only: a charge the geometry allowance declined is not counted.
 */
interface VisualCaretDecision {
    equivalent: boolean;
    /** Why the read-back caret was rejected, when it was. */
    reason: string;
    queries: number;
    limit: number | null;
}

/**
 * F-P3-01: the result of the ownership gate an editing or keyboard intent must pass before an event is intercepted.
 *
 * The inherited `ownsCaret()` answered true on a retained canonical selection alone, which let a keyboard event mutate
 * the document while the caret the user was actually looking at belonged to something else, or to nothing at all. The
 * gate now establishes all of the following, and reports which of them failed:
 *
 *   - current session and projection availability;
 *   - current native selection ownership - the browser has endpoints, and both of them are inside the current projection;
 *   - applicable event-target and focus ownership - where the event carries a target and where the document's focus is;
 *   - valid snapshot and projection generations;
 *   - exact canonical selection resolution - the native pair converted through the bridge and accepted by the engine.
 *
 * An outside or straddling native selection therefore never authorizes a document mutation, and the retained canonical
 * selection is what the gate *produces*, never what it is proved by.
 */
export interface CaretOwnership {
    ok: boolean;
    /** The exact canonical selection the intent resolves to, when ownership holds. */
    selection: CanonicalSelection | null;
    diagnostic: InteractionDiagnostic | null;
    /** `owned` / `foreign` / `stale` / `none` for the browser's own endpoints. */
    nativeOwnership: string;
    /** `owned` / `foreign` / `stale` / `not-applicable` for the event target, where it is a node at all. */
    targetOwnership: string;
    /** `owned` / `outside` / `unfocused` for the document's focus. */
    focusOwnership: string;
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

    /**
     * P.4.2a: the browser-local visual mechanism, injected by the session.
     *
     * Null when the host has no visual mechanism at all, in which case every newly authorized navigation intent is
     * refused with `navigationCapabilityUnavailable` rather than approximated from logical offsets - the P.3 refusal
     * posture, kept for a mechanism that is absent rather than for a gesture that is unsupported.
     */
    private readonly navigator: VisualNavigator | null;

    /** The most recent navigation report, bounded to one slot (directive §14). */
    private lastNavigation: NavigationReport | null = null;

    /**
     * R1-04 (F-P42a-05) §7.5: how far the last selection publication actually got.
     *
     * `candidate` means a pair was resolved, `validated` that the bridge accepted both endpoints, `written` that the
     * browser was asked for them without throwing, `readback` that the native selection was independently read, and
     * `published` only that the readback confirmed the intended selection and the canonical state was therefore made
     * authoritative. `restore-failed` names a restoration that stopped before publication.
     */
    private publicationStage = '';

    /** P.3 F-P3-02: set by the session when the projection becomes a controlled editing host. */
    private inEditingContext = false;

    /**
     * WE-M1.4-P.4.2b: set by the editing host while a composition session owns the caret.
     *
     * The host is the only thing that can start or end a composition; the controller reads this for exactly one decision
     * per event. While it is true neither handler acts: capturing the caret the browser moves through composing text
     * would import projected DOM content into the canonical document, and navigating an arrow key would take a candidate-
     * navigation keystroke away from the operating system's IME.
     */
    private inCompositionContext = false;

    private counters: SelectionCounters = {
        eventsSeen: 0, selfEvents: 0, staleSelfEvents: 0, externalEvents: 0,
        captures: 0, captureRefusals: 0, restores: 0, restoreRefusals: 0,
        navigations: 0, navigationRefusals: 0, navigationNoChanges: 0, recoveries: 0,
        ownershipRefusals: 0, unsupportedNavigation: 0,
        nativeWrites: 0, nativeReadbacks: 0, readbackMismatches: 0, readbackLineChecks: 0, readbackGeometryQueries: 0,
        compositionSuppressed: 0,
    };

    /**
     * The engine is injected, as it is for the session, so the controller and the session resolve to one module instance
     * (Q-P05). The capability proof is the same one the session makes, so an engine that predates the selection and
     * navigation APIs is refused at construction naming the entry point it lacks rather than failing later (PR-01).
     *
     * P.4.2a adds the optional visual navigator. It is injected rather than constructed here because the mechanism needs
     * the renderer's node provenance and the session's effective allowance record, neither of which belongs to this
     * controller; and it is optional so a host that supplies no visual mechanism still gets the accepted P.3 behaviour.
     */
    constructor(
        private readonly engine: EngineModule,
        private readonly context: SelectionContext,
        navigator?: VisualNavigator | null,
    ) {
        const missing = engineCapabilityFault(this.engine);
        if (missing !== '') {
            throw new TypeError(missing);
        }
        this.navigator = navigator ?? null;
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
     *
     * P.4.2a: the preferred horizontal caret position goes with it. Directive §6.2 lists document replacement, projection
     * replacement, loss of ownership and disposal among the occasions that invalidate it, and all three route here.
     */
    release(): void {
        this.current = null;
        this.token = null;
        this.captureStatus = 'none';
        this.restoreStatus = 'none';
        this.last = null;
        this.lastNavigation = null;
        // WE-M1.4-P.4.2b: a withdrawn controller holds no composition context either. The flag is state, and state that
        // outlives the thing that justified it is exactly what the lifecycle table forbids.
        this.inCompositionContext = false;
        // R1-03 (F-P42a-03): withdrawing the retained selection also withdraws the navigation geometry that was measured
        // against it. `releasePreferred()` drops the preferred horizontal position; `releaseGeometry()` drops the measured
        // line boxes and the projected element they were measured against, so neither can outlive the state that justified
        // it. Releasing here is what makes document replacement, session disposal and ownership loss actual releases rather
        // than merely stale-cache rejections.
        this.navigator?.releasePreferred();
        this.navigator?.releaseGeometry();
    }

    /**
     * R1-03: revalidate the retained selection after the projection was rebuilt while the snapshot stayed current.
     *
     * The previous logical selection is revalidated before it is restored: both endpoints are re-mapped through the bridge
     * against the projection now in force, and only when both resolve is the same selection kept - re-qualified with the
     * projection generation that replaced the one it was captured against. Anything else is cleared, so an obsolete-
     * generation selection is never retained as active state.
     *
     * The ownership token is deliberately *not* released here. It is generation-qualified, so a `selectionchange` event
     * delivered after the rebuild is recognised as coming from the retired projection and counted as stale rather than
     * being mistaken for a browser-authored change - which is the evidence WP4 asks for, that a delayed self-generated
     * event neither captures, restores nor recovers the projection recursively. The token is a single bounded slot, and
     * its references to the retired projection are released the moment that event discards it (R1-04).
     */
    requalifyForProjection(): void {
        const previous = this.current;
        this.current = null;
        // P.4.2a §6.2: a rebuilt projection is a layout change, so any measured horizontal caret aim is obsolete even
        // where the logical selection survives the revalidation below. R1-03 (F-P42a-03) adds the geometry cache to the
        // same boundary: it retains a live projected element and the boxes measured inside it, so a superseded projection
        // must have those references dropped rather than left to be rejected on the next lookup.
        this.navigator?.releasePreferred();
        this.navigator?.releaseGeometry();
        if (previous === null) {
            return;
        }
        const anchor = this.context.mapLogicalPosition(previous.anchor.container, previous.anchor.offset,
            previous.anchor.affinity);
        const focus = this.context.mapLogicalPosition(previous.focus.container, previous.focus.offset,
            previous.focus.affinity);
        if (!anchor.ok || !focus.ok) {
            return;
        }
        this.current = {
            snapshotGeneration: this.context.snapshotGeneration(),
            projectionGeneration: this.context.projectionGeneration(),
            anchor: previous.anchor,
            focus: previous.focus,
            direction: previous.direction,
            collapsed: previous.collapsed,
        };
    }

    /**
     * R1-03: retire the active canonical selection.
     *
     * There is at most one active selection, qualified by the current snapshot and projection generation. A capture that
     * cannot produce one - because the browser reports no selection, because it lies outside the projection, straddles its
     * boundary, or resolves to coordinates the bridge or the engine refuses - invalidates it, and a selection that cannot
     * be re-established from the browser's current state is not kept as active state.
     */
    private clearActiveSelection(): void {
        this.current = null;
        // P.4.2a §6.2: loss of selection ownership invalidates the preferred horizontal caret position. R1-03 (F-P42a-03)
        // releases the navigation-owned geometry at the same boundary, per the ownership-loss row of the lifecycle table.
        this.navigator?.releasePreferred();
        this.navigator?.releaseGeometry();
    }

    /**
     * R1-03: keep the previous selection only while it is still the selection in force.
     *
     * True when the retained selection still belongs to the current snapshot and projection, still resolves to coordinates
     * in the projection in force, and is still what the browser is natively showing at those coordinates. Otherwise the
     * retained selection is cleared, so a refused operation can never leave an obsolete selection published as active.
     */
    private retainPreviousSelection(): boolean {
        const previous = this.currentSelection();
        if (previous === null) {
            this.current = null;
            return false;
        }
        const anchor = this.context.mapLogicalPosition(previous.anchor.container, previous.anchor.offset,
            previous.anchor.affinity);
        const focus = this.context.mapLogicalPosition(previous.focus.container, previous.focus.offset,
            previous.focus.affinity);
        const native = this.readNative();
        if (anchor.ok && focus.ok && native !== null
            && native.anchorNode === anchor.node && native.anchorOffset === anchor.domOffset
            && native.focusNode === focus.node && native.focusOffset === focus.domOffset) {
            return true;
        }
        this.current = null;
        return false;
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

    /**
     * F-P3-08: the browser's current selection re-derived at the generations now in force.
     *
     * `currentSelection()` is generation-qualified, which is not the same thing as native-qualified: a selection captured
     * a moment ago stays current across a native selection that has since been removed, moved outside the editor or
     * replaced by another selection, right up until the `selectionchange` event for that change is delivered. The
     * dispatch boundary cannot wait for that event, so it re-derives the browser's selection the way a capture does -
     * ownership gate on both endpoints, then the bridge conversion of each, then the engine's own pair - and hands the
     * result back for the caller to compare with the selection it was about to act on.
     *
     * This is a read, not a capture: nothing is retained, cleared, counted or recorded, and the capture ledger and the
     * ownership token are untouched. The check can therefore be repeated, and it cannot itself invalidate the selection
     * it is checking. The reason it reports is diagnostic only; the caller decides what a refusal costs.
     */
    rederiveNativeSelection(): { ok: boolean; reason: string; selection: CanonicalSelection | null } {
        const authority = this.authority();
        if (authority === null) {
            return { ok: false, reason: 'noProjection', selection: null };
        }
        const native = this.readNative();
        if (native === null) {
            return { ok: false, reason: 'removed', selection: null };
        }
        // The same pair-level ownership gate a capture runs, so a selection that has left the editor - or straddles its
        // boundary, or was stamped by a superseded projection - is reported as a whole rather than half-converted.
        const anchorOwnership = this.context.ownershipOf(native.anchorNode);
        const focusOwnership = this.context.ownershipOf(native.focusNode);
        if (anchorOwnership !== 'owned' || focusOwnership !== 'owned') {
            return { ok: false, reason: anchorOwnership === 'stale' || focusOwnership === 'stale'
                ? 'staleEndpoint'
                : 'outsideEditor', selection: null };
        }
        const anchor = this.context.mapDomPosition(native.anchorNode, native.anchorOffset,
            this.affinityFor(native.anchorNode, native.anchorOffset));
        const focus = this.context.mapDomPosition(native.focusNode, native.focusOffset,
            this.affinityFor(native.focusNode, native.focusOffset));
        if (!anchor.ok || !focus.ok) {
            return { ok: false, reason: 'unmappable', selection: null };
        }
        const created = this.engine.createSelection(authority.snapshot, this.positionOf(anchor), this.positionOf(focus));
        if (created.status !== 'ok' || created.selection === null) {
            return { ok: false, reason: 'positionUnmappable', selection: null };
        }
        return {
            ok: true,
            reason: '',
            selection: {
                snapshotGeneration: authority.snapshotGeneration,
                projectionGeneration: authority.projectionGeneration,
                anchor: created.selection.anchor,
                focus: created.selection.focus,
                direction: created.direction,
                collapsed: created.collapsed,
            },
        };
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

    /**
     * WE-M1.5-B-R1 WP1: capture the browser's selection *and* answer whether the caret moved.
     *
     * A capture that finds the caret where the retained selection already named it is not a movement. That distinction is
     * what separates a browser-authored caret change - which interrupts the typing or deletion group in progress - from the
     * re-read of a duplicated or coalesced `selectionchange` for a write this controller already tokened, which interrupts
     * nothing. The endpoints are compared with the same caret identity `captureOnce` uses (container and offset, not the
     * affinity the bridge happened to report), so the probe path and the event path agree on what a movement is.
     */
    captureAtBoundary(): { outcome: InteractionOutcome; caretMoved: boolean } {
        const before = this.current;
        const outcome = this.capture();
        const after = this.current;
        return {
            outcome,
            caretMoved: outcome.ok && after !== null && (before === null || !sameCaretEndpoints(before, after)),
        };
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
            // R1-03: with no native selection to capture, the active selection is invalidated rather than retained.
            this.clearActiveSelection();
            return this.fail('capture', 'both', 'selectionStale', 'the browser reports no selection endpoints');
        }

        // The ownership gate runs for the pair before either endpoint is converted, so a selection outside the editor is
        // refused as a whole and the browser's own selection is left exactly as it was (WP3 §3.5). R1-03 distinguishes a
        // selection that straddles the projection boundary from one that is wholly outside it, and retires the active
        // selection in both cases.
        const anchorOwnership = this.context.ownershipOf(native.anchorNode);
        const focusOwnership = this.context.ownershipOf(native.focusNode);
        if (anchorOwnership === 'foreign' || focusOwnership === 'foreign') {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            this.clearActiveSelection();
            return this.fail('capture', 'both', 'outsideProjection', anchorOwnership === focusOwnership
                ? 'the selection is not wholly inside the editor projection'
                : 'the selection straddles the projection boundary');
        }
        if (anchorOwnership === 'stale' || focusOwnership === 'stale') {
            // A node this layer stamped for a projection that has since been superseded. Reported, not recovered: the
            // browser's endpoints themselves are dead, so re-projecting cannot make them live.
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            this.clearActiveSelection();
            return this.fail('capture', 'both', 'staleNode', 'a selection endpoint was stamped by a superseded projection');
        }

        const anchor = this.context.mapDomPosition(native.anchorNode, native.anchorOffset,
            this.affinityFor(native.anchorNode, native.anchorOffset));
        if (!anchor.ok) {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            this.clearActiveSelection();
            return this.failFromBridge('capture', 'anchor', anchor);
        }
        const focus = this.context.mapDomPosition(native.focusNode, native.focusOffset,
            this.affinityFor(native.focusNode, native.focusOffset));
        if (!focus.ok) {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            this.clearActiveSelection();
            // The anchor's work is included, so the reported figure is the conversion the capture attempted as a whole.
            return this.failFromBridge('capture', 'focus', focus, anchor.steps + focus.steps,
                anchor.delegatedCalls + focus.delegatedCalls);
        }

        const created = this.engine.createSelection(authority.snapshot, this.positionOf(anchor), this.positionOf(focus));
        if (created.status !== 'ok' || created.selection === null) {
            this.captureStatus = 'refused';
            this.counters.captureRefusals += 1;
            this.clearActiveSelection();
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
        // P.4.2a-R1 (F-P42a-02): a capture that names a caret elsewhere than the one this controller retained is a caret
        // the user moved by means this layer never measured - a click, a drag, another script's write. The vertical
        // navigation sequence and the horizontal aim it established belong to the caret that is gone, so they are released
        // with it. A capture that finds the caret where it already was is not a movement: it is the recapture `establishCaret`
        // performs on every owned navigation key, and the re-read of a duplicated or coalesced `selectionchange` for a write
        // this controller already tokened, and neither may reset a sequence that is still in force (R1 directive §4.3, §6).
        if (this.current !== null && !sameCaretEndpoints(this.current, selection)) {
            this.navigator?.releasePreferred();
        }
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
        return {
            anchorNode: native.anchorNode,
            anchorOffset: native.anchorOffset,
            focusNode: native.focusNode,
            focusOffset: native.focusOffset,
        };
    }

    /**
     * The affinity policy (R1-05, InteractionContract B-19). Native capture defaults are fixed by position:
     *
     *   - an interior position, a container start and an empty container are downstream;
     *   - the end of a nonempty container is upstream.
     *
     * Selection direction is deliberately not consulted. Deriving affinity from how a selection happened to be made - the
     * superseded A05 disposition - made one caret mean different things depending on the gesture that produced it, so two
     * equivalent native representations of the same position could not be expected to yield one canonical position and
     * affinity. This never computes a coordinate and never moves one: it only names which of the two affinities the bridge
     * already defines for the offset the browser supplied. An out-of-range offset is left for the bridge to refuse with
     * its own bounds rather than being corrected here.
     */
    private affinityFor(node: Node, offset: number): string {
        const length = node.nodeType === 3 ? (node as Text).data.length : node.childNodes.length;
        if (length === 0) return 'downstream';
        if (offset === length) return 'upstream';
        return 'downstream';
    }

    /** The logical position a bridge coordinate resolves to, on the engine's own container-relative scale. */
    private positionOf(coordinate: BridgeCoordinate): DocumentPosition {
        return { container: coordinate.container, offset: coordinate.logicalOffset, affinity: coordinate.affinity };
    }

    /**
     * The character a caret boundary names: the one its affinity points at.
     *
     * Only a text boundary names one. A boundary at an element edge names a child position instead, and the bridge is
     * what resolves that, so no character evidence exists to compare.
     */
    private pointedCharacter(dom: BridgeCoordinate): { node: Text; index: number } | null {
        if (dom.node.nodeType !== 3) {
            return null;
        }
        const text = dom.node as Text;
        const index = dom.affinity === 'upstream' ? dom.domOffset - 1 : dom.domOffset;
        if (index < 0 || index >= text.data.length) {
            return null;
        }
        return { node: text, index };
    }

    /**
     * R1-FINAL (F-P42a-05): whether the caret the browser established is the caret this layer wrote, at a line break.
     *
     * Two DOM boundaries can name one canonical position while sitting on opposite visual lines: at a soft wrap, the
     * boundary that ends the last run of the line above and the boundary that starts the first run of the line below
     * both map to the same container and the same offset, so container-and-offset equivalence accepts a caret the browser
     * put on the other side of the break.
     *
     * The first correction to that compared the characters each boundary points at, and the review found the substitution
     * unsound: different adjacent characters do not prove a line break exists. Two boundaries naming one canonical
     * position arise both at a soft wrap, where they really are two visual lines, and at a formatting-run boundary inside
     * one line, where the browser is free to normalise a caret from one run's end to the next run's start without the
     * caret the user is looking at moving at all. Only rendered geometry can tell those apart, so the decision asks the
     * navigation layer's own bounded probe rather than inventing a second coordinate model (directive §7.3).
     *
     * The accepted P.3 equivalence survives wherever the geometry cannot contradict it: the same DOM boundary spelled with
     * either affinity, a pair naming one character, and a boundary the host gave no rendered box for. What is refused is a
     * caret the geometry can *show* to be on another visual line, and a comparison the geometry allowance closed before
     * it could charge - the latter as a typed resource exhaustion, with the allowance and the work performed in the
     * diagnostic, never as a visual mismatch.
     */
    private sameVisualCaret(proposed: BridgeCoordinate, read: BridgeCoordinate): VisualCaretDecision {
        if (proposed.node === read.node && proposed.domOffset === read.domOffset) {
            return { equivalent: true, reason: '', queries: 0, limit: null };
        }
        const intended = this.pointedCharacter(proposed);
        const established = this.pointedCharacter(read);
        if (intended !== null && established !== null
            && intended.node === established.node && intended.index === established.index) {
            // One character on the caret's pointed side at both boundaries: the same caret however the browser spelled
            // it. This is identity of the character, not identity of a boundary, so it needs no measurement.
            return { equivalent: true, reason: '', queries: 0, limit: null };
        }
        if (this.navigator === null) {
            // No navigator means no geometry to contradict the accepted equivalence with, and this layer does not build
            // its own.
            return { equivalent: true, reason: '', queries: 0, limit: null };
        }
        const line = this.navigator.caretLineEquivalence(
            { node: proposed.node, offset: proposed.domOffset, affinity: proposed.affinity },
            { node: read.node, offset: read.domOffset, affinity: read.affinity });
        this.counters.readbackGeometryQueries += line.queries;
        if (line.status === LINE_EQUIVALENCE.sameLine) {
            this.counters.readbackLineChecks += 1;
            return { equivalent: true, reason: '', queries: line.queries, limit: null };
        }
        if (line.status === LINE_EQUIVALENCE.differentLines) {
            this.counters.readbackLineChecks += 1;
            return { equivalent: false,
                reason: 'the browser established the caret at the other side of a line break than the one intended',
                queries: line.queries, limit: null };
        }
        if (line.status === LINE_EQUIVALENCE.budget) {
            return { equivalent: false,
                reason: 'the readback ran out of the maxNavigationGeometryQueries allowance before it could establish '
                    + 'which visual line the browser placed the caret on',
                queries: line.queries, limit: line.limit };
        }
        // `undecided`: the host rendered no box for one of the boundaries. Nothing is demonstrably wrong, and refusing
        // here would reject the accepted P.3 restoration contract on a layout the browser did not report.
        return { equivalent: true, reason: '', queries: line.queries, limit: null };
    }

    /**
     * R1-04 (F-P42a-05): write a validated pair to the browser and prove the browser established it.
     *
     * Steps 3 to 7 of the sequence the R1 directive §7.2 requires. Validating the proposed endpoints and mapping them
     * through the bridge - steps 1 and 2, done by the caller - says what this layer *asked for*; it says nothing about
     * what the browser did. A native write can throw, do nothing at all, or land on endpoints other than the ones it was
     * given, and publishing the proposed selection in any of those cases would make an unverified proposal authoritative.
     * So the current ownership, integrity and generation conditions are confirmed again immediately before the write, the
     * native selection is then read back independently of the write, both read endpoints are re-mapped through the bridge,
     * and only a readback that names the intended selection lets the caller publish.
     *
     * The equivalence policy (§7.3) is deliberately narrower than an affinity-insensitive comparison and deliberately
     * wider than `sameEndpoints`. Container and offset are the caret's identity, so a legitimate alternative DOM
     * representation of the same logical position, and the bridge's own affinity choice at a soft-wrap boundary, both
     * verify - which is what the accepted P.3 restoration contract requires. Affinity is not compared, because the
     * browser reports the caret at a DOM boundary and the bridge is free to name either affinity for it. Container and
     * offset *are* compared, and they are compared positionally - read anchor against proposed anchor, read focus
     * against proposed focus - so a reversed selection direction and a genuinely different visual-line position are both
     * refused rather than waved away. A different visual line inside a wrapped paragraph has a different logical offset,
     * so it cannot pass. The dispatcher's exact comparison of a request's claimed selection (`sameEndpoints`) is
     * untouched: this looser rule belongs to restoration verification only.
     *
     * R1-FINAL (F-P42a-05) refines where that policy stops. Container and offset are the caret's identity *as the
     * bridge sees it*, and at a line break the bridge gives the two halves of one break the same identity: the caret
     * that ends the line above and the caret that starts the line below are one canonical position spelled at two
     * DOM boundaries. When the browser established the other boundary from the one this layer wrote, the readback is
     * refused only if the rendered geometry can show the two carets on different visual lines (`sameVisualCaret`); a
     * boundary pair the geometry places on one line, or gives no box for, is the accepted equivalence and still
     * verifies. A boundary the browser spelled at an element edge is decided the same way, by measuring the caret it
     * steps into rather than by assuming either answer.
     */
    private writeAndVerify(authority: { snapshotGeneration: number; projectionGeneration: number },
        proposed: CanonicalSelection, anchorDom: BridgeCoordinate, focusDom: BridgeCoordinate): NativePublication {
        // Step 3: ownership, projection integrity and generations, re-confirmed rather than assumed from the moment the
        // endpoints were resolved. A pair resolved against a projection that has since been superseded is never written.
        const current = this.authority();
        if (current === null
            || current.snapshotGeneration !== authority.snapshotGeneration
            || current.projectionGeneration !== authority.projectionGeneration) {
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'ownership', refusal: null, steps: 0, delegatedCalls: 0,
                reason: 'the generations the endpoints were resolved against are no longer current' };
        }
        if (this.context.ownershipOf(anchorDom.node) !== 'owned'
            || this.context.ownershipOf(focusDom.node) !== 'owned') {
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'ownership', refusal: null, steps: 0, delegatedCalls: 0,
                reason: 'a resolved endpoint no longer belongs to the projection in force' };
        }

        // Step 4: the write itself.
        const view = this.document?.defaultView ?? null;
        const native = view === null ? null : view.getSelection();
        if (native === null) {
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'write', refusal: null, steps: 0, delegatedCalls: 0,
                reason: 'the projection document exposes no selection to write into' };
        }
        this.counters.nativeWrites += 1;
        try {
            // R1-04: `setBaseAndExtent` after both endpoints are validated; no unconditional `removeAllRanges`. The
            // base/extent order is the anchor/focus order, so the direction the user had is the direction the browser
            // is left with (directive §10.3).
            native.setBaseAndExtent(anchorDom.node, anchorDom.domOffset, focusDom.node, focusDom.domOffset);
        } catch {
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'write', refusal: null, steps: 0, delegatedCalls: 0,
                reason: 'the browser threw when the validated endpoints were written' };
        }
        this.publicationStage = 'written';

        // Step 5: the native selection is read back independently of the write. A write that silently did nothing is
        // caught here rather than assumed to have succeeded.
        this.counters.nativeReadbacks += 1;
        const read = this.readNative();
        if (read === null) {
            this.counters.readbackMismatches += 1;
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'readback', refusal: null, steps: 0, delegatedCalls: 0,
                reason: 'the browser reports no selection endpoints after the write' };
        }
        if (this.context.ownershipOf(read.anchorNode) !== 'owned'
            || this.context.ownershipOf(read.focusNode) !== 'owned') {
            this.counters.readbackMismatches += 1;
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'readback', refusal: null, steps: 0, delegatedCalls: 0,
                reason: 'a read-back endpoint is not inside the projection in force' };
        }

        // Step 6: both read endpoints are validated through the bridge, on the bridge's own terms.
        const readAnchor = this.context.mapDomPosition(read.anchorNode, read.anchorOffset,
            this.affinityFor(read.anchorNode, read.anchorOffset));
        if (!readAnchor.ok) {
            this.counters.readbackMismatches += 1;
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'readback', refusal: readAnchor, steps: readAnchor.steps,
                delegatedCalls: readAnchor.delegatedCalls,
                reason: 'the read-back anchor is not addressable in the projection' };
        }
        const readFocus = this.context.mapDomPosition(read.focusNode, read.focusOffset,
            this.affinityFor(read.focusNode, read.focusOffset));
        if (!readFocus.ok) {
            this.counters.readbackMismatches += 1;
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'readback', refusal: readFocus,
                steps: readAnchor.steps + readFocus.steps,
                delegatedCalls: readAnchor.delegatedCalls + readFocus.delegatedCalls,
                reason: 'the read-back focus is not addressable in the projection' };
        }

        // Step 7: the read-back pair must name the selection that was asked for, endpoint by endpoint.
        if (!sameCaretPosition(this.positionOf(readAnchor), proposed.anchor)
            || !sameCaretPosition(this.positionOf(readFocus), proposed.focus)) {
            this.counters.readbackMismatches += 1;
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'readback', refusal: null,
                steps: readAnchor.steps + readFocus.steps,
                delegatedCalls: readAnchor.delegatedCalls + readFocus.delegatedCalls,
                reason: 'the browser established endpoints other than the intended selection' };
        }
        // R1-FINAL: the same canonical position can be spelled at either half of a line break, and the comparison above
        // cannot see through that. Whether the two spellings are one caret or two is a question about the rendered page,
        // so it is answered by the navigation layer's bounded geometry probe rather than by the DOM alone. A refusal that
        // carries a limit is the allowance closing, not a visual mismatch, and says so.
        const anchorCaret = this.sameVisualCaret(anchorDom, readAnchor);
        const focusCaret = anchorCaret.equivalent ? this.sameVisualCaret(focusDom, readFocus) : null;
        const rejected = !anchorCaret.equivalent ? anchorCaret : focusCaret;
        if (rejected !== null && !rejected.equivalent) {
            this.counters.readbackMismatches += 1;
            this.publicationStage = 'restore-failed';
            return { ok: false, stage: 'readback', refusal: null,
                steps: readAnchor.steps + readFocus.steps,
                delegatedCalls: readAnchor.delegatedCalls + readFocus.delegatedCalls,
                reason: rejected.reason,
                limit: rejected.limit,
                counted: rejected.queries };
        }

        // Step 8 belongs to the caller: only now may the canonical selection be made authoritative.
        this.publicationStage = 'readback';
        return { ok: true, stage: 'readback', anchor: readAnchor, focus: readFocus,
            steps: readAnchor.steps + readFocus.steps,
            delegatedCalls: readAnchor.delegatedCalls + readFocus.delegatedCalls };
    }

    /**
     * R1-04 (F-P42a-05) §7.4: the typed failure for a publication that never reached `published`.
     *
     * The code distinguishes the three cases a host can act on differently: nothing valid is left at all, the browser
     * refused the write outright, or the write appeared to succeed and only the independent readback proves it did not.
     * R1-FINAL adds a fourth: the readback ran out of a resource allowance before it could decide whether the caret the
     * browser established was the intended one, which is a typed resource refusal rather than a visual mismatch. The
     * stage is carried in the reason so a resolved candidate, a write and a readback remain distinguishable (§7.5), and
     * the bridge's own bounds are carried through when a read-back endpoint was the thing that could not be mapped.
     */
    private failRestoration(operation: string, written: { stage: string; reason: string; refusal: BridgeRefusal | null;
        limit?: number | null; counted?: number; },
        steps: number, calls: number, retained: boolean): InteractionOutcome {
        // A limit that is not null can only come from an allowance that closed, so it outranks every other code: the
        // resource that ran out is what a host can act on, and whether a valid selection survived is already carried in
        // the reason.
        const exhausted = written.refusal === null && (written.limit ?? null) !== null;
        const code: PlaygroundCode = exhausted
            ? 'navigationBudgetExceeded'
            : retained ? (written.stage === 'readback' ? 'selectionRestoreUnverified' : 'positionUnmappable')
            : 'selectionStale';
        const refusal = written.refusal;
        this.last = {
            code,
            reason: written.stage + ': ' + written.reason + '; '
                + (retained ? 'the previous selection remains valid and is retained'
                    : 'no valid selection remains: selection unavailable'),
            endpoint: 'both',
            operation,
            steps,
            delegatedCalls: calls,
            limit: refusal === null ? (written.limit ?? null) : refusal.limit,
            counted: refusal === null ? (exhausted ? (written.counted ?? 0) : null) : refusal.counted,
            lowerBound: refusal === null ? null : refusal.lowerBound,
            upperBound: refusal === null ? null : refusal.upperBound,
            boundScale: refusal === null ? null : refusal.boundScale,
        };
        this.recordWork(steps, calls);
        return { ok: false, selection: null, diagnostic: this.last };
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
            // R1-03: a retained selection the bridge can no longer resolve is not an active selection.
            this.clearActiveSelection();
            return this.failFromBridge('restore', 'anchor', anchor);
        }
        const focus = this.context.mapLogicalPosition(selection.focus.container, selection.focus.offset, selection.focus.affinity);
        if (!focus.ok) {
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            this.clearActiveSelection();
            return this.failFromBridge('restore', 'focus', focus, anchor.steps + focus.steps,
                anchor.delegatedCalls + focus.delegatedCalls);
        }
        const view = this.document?.defaultView ?? null;
        const native = view?.getSelection() ?? null;
        if (native === null) {
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            this.clearActiveSelection();
            return this.fail('restore', 'both', 'staleNode', 'the projection document exposes no selection to restore into');
        }
        // R1-04 (F-P42a-05) steps 3-7: the write and its independent readback. The mapped pair says what this layer asked
        // for; only the readback says the browser established it, and only then is the canonical selection made authoritative.
        const authority = this.authority();
        if (authority === null) {
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            this.clearActiveSelection();
            return this.fail('restore', 'both', 'projectionStale',
                'there is no projection in force to restore a selection into');
        }
        const written = this.writeAndVerify(authority, selection, anchor, focus);
        if (!written.ok) {
            // §7.4: the unverified proposal is never published. The previous selection survives only while it is
            // independently valid; otherwise the authoritative selection is cleared and the navigation state is released with
            // it. The canonical document and the projection are untouched, no transaction is started, and no retry is
            // attempted.
            this.restoreStatus = 'refused';
            this.counters.restoreRefusals += 1;
            const retained = this.retainPreviousSelection();
            if (!retained) {
                this.clearActiveSelection();
            }
            return this.failRestoration('restore', written,
                anchor.steps + focus.steps + written.steps,
                anchor.delegatedCalls + focus.delegatedCalls + written.delegatedCalls, retained);
        }
        // The token records the endpoints the browser was *proved* to be showing rather than the ones that were requested, so
        // the `selectionchange` this write causes is recognised as this controller's own even where the browser normalised
        // the DOM representation of the same logical position.
        this.writeToken(written.anchor, written.focus);
        this.restoreStatus = 'restored';
        this.publicationStage = 'published';
        // Both endpoints were mapped through the bridge, and both read endpoints were mapped again to verify the write.
        this.recordWork(anchor.steps + focus.steps + written.steps,
            anchor.delegatedCalls + focus.delegatedCalls + written.delegatedCalls);
        this.last = null;
        this.counters.restores += 1;
        return { ok: true, selection, diagnostic: null };
    }

    // ------------------------------------------------------------- WP5 navigation

    /**
     * P.3: adopt the canonical selection a canonical transaction produced, and write it to the projection.
     *
     * This is the post-transaction half of the restoration contract, and it reuses the WP4 rules unchanged: the complete
     * target selection is mapped and validated before the browser's selection is touched, the write uses `setBaseAndExtent`
     * so a backward selection stays backward (amendment A04), and DOM node identity is not required to match the capture
     * because the endpoints are re-derived from the projection now in force.
     *
     * The direction and collapsed-ness are the engine's own answer for the pair, taken from `createSelection`, so a
     * `setMarks` result keeps the range the user had selected in the direction they selected it (contract §6) rather
     * than a direction this layer inferred.
     *
     * A pair the bridge cannot resolve is reported as `unmappable` and leaves both the canonical selection and the
     * browser's selection untouched. The caller then decides whether to clear the selection - it is the caller that knows
     * whether the canonical result was applied, and only the caller may publish `playground.selectionUnmappable` (directive
     * §3.3: never fabricate or silently relocate a caret).
     */
    adopt(anchor: DocumentPosition, focus: DocumentPosition): SelectionAdoption {
        const authority = this.authority();
        if (authority === null) {
            this.counters.restoreRefusals += 1;
            return {
                ok: false,
                status: 'refused',
                selection: null,
                diagnostic: this.fail('restore', 'both', 'projectionStale',
                    'there is no projection in force to restore a post-transaction selection into').diagnostic,
            };
        }

        const created = this.engine.createSelection(authority.snapshot, anchor, focus);
        if (created.status !== 'ok' || created.selection === null) {
            this.counters.restoreRefusals += 1;
            return {
                ok: false,
                status: 'unmappable',
                selection: null,
                diagnostic: this.fail('restore', 'both', 'positionUnmappable',
                    'the engine refused the post-transaction pair: ' + (created.diagnostics[0]?.code ?? created.status)).diagnostic,
            };
        }

        const anchorDom = this.context.mapLogicalPosition(created.selection.anchor.container,
            created.selection.anchor.offset, created.selection.anchor.affinity);
        if (!anchorDom.ok) {
            this.counters.restoreRefusals += 1;
            return {
                ok: false,
                status: 'unmappable',
                selection: null,
                diagnostic: this.failFromBridge('restore', 'anchor', anchorDom).diagnostic,
            };
        }
        const focusDom = this.context.mapLogicalPosition(created.selection.focus.container,
            created.selection.focus.offset, created.selection.focus.affinity);
        if (!focusDom.ok) {
            this.counters.restoreRefusals += 1;
            return {
                ok: false,
                status: 'unmappable',
                selection: null,
                diagnostic: this.failFromBridge('restore', 'focus', focusDom,
                    anchorDom.steps + focusDom.steps, anchorDom.delegatedCalls + focusDom.delegatedCalls).diagnostic,
            };
        }

        const view = this.document?.defaultView ?? null;
        const native = view?.getSelection() ?? null;
        if (native === null) {
            this.counters.restoreRefusals += 1;
            return {
                ok: false,
                status: 'refused',
                selection: null,
                diagnostic: this.fail('restore', 'both', 'staleNode',
                    'the projection document exposes no selection to restore into').diagnostic,
            };
        }
        const next: CanonicalSelection = {
            snapshotGeneration: authority.snapshotGeneration,
            projectionGeneration: authority.projectionGeneration,
            anchor: created.selection.anchor,
            focus: created.selection.focus,
            direction: created.direction,
            collapsed: created.collapsed,
        };

        // R1-04 (F-P42a-05) steps 3-7, shared with `restore` and `publishNavigation`: the write is proved by an independent
        // readback before the post-transaction selection becomes authoritative.
        const written = this.writeAndVerify(authority, next, anchorDom, focusDom);
        if (!written.ok) {
            this.counters.restoreRefusals += 1;
            const retained = this.retainPreviousSelection();
            if (!retained) {
                this.clearActiveSelection();
            }
            const diagnostic = this.failRestoration('restore', written,
                anchorDom.steps + focusDom.steps + written.steps,
                anchorDom.delegatedCalls + focusDom.delegatedCalls + 1 + written.delegatedCalls, retained).diagnostic;
            return { ok: false, status: 'refused', selection: null, diagnostic };
        }

        // The token records the endpoints the browser was proved to be showing; see `restore`.
        this.writeToken(written.anchor, written.focus);
        this.current = next;
        this.captureStatus = 'captured';
        this.restoreStatus = 'restored';
        this.publicationStage = 'published';
        // Both endpoints were mapped through the bridge, the engine call that made the pair is counted with them, and both
        // read endpoints were mapped again to verify the write.
        this.recordWork(anchorDom.steps + focusDom.steps + written.steps,
            anchorDom.delegatedCalls + focusDom.delegatedCalls + 1 + written.delegatedCalls);
        this.last = null;
        this.counters.restores += 1;
        return { ok: true, status: 'restored', selection: next, diagnostic: null };
    }

    /**
     * P.3: retire the active canonical selection because a transaction left it unavailable.
     *
     * Directive §3.3: an applied result with an unmappable selection keeps the applied canonical result, clears the
     * unavailable selection state and publishes `playground.selectionUnmappable`. Nothing is fabricated in its place, and
     * the browser's own selection is deliberately not touched here - the caller re-projects first, and re-projection is
     * what decides what the browser shows.
     */
    clearSelection(): void {
        this.current = null;
        this.captureStatus = 'none';
        // P.4.2a §6.2: the caret this layer no longer owns has no measured aim either, and R1-03 (F-P42a-03) releases the
        // navigation geometry with it.
        this.navigator?.releasePreferred();
        this.navigator?.releaseGeometry();
    }

    // ------------------------------------------------------------- WP5 navigation

    /**
     * Apply one caret-navigation key (P.4.2a directive §4-§10).
     *
     * `key` is the browser's `KeyboardEvent.key` and `control` says whether a platform word/page modifier was held. The
     * gesture is decided by `navigationGestureOf`, the same function the `keydown` authority table uses, so the synthetic
     * Playground probe and a real keyboard cannot classify one gesture differently (directive §2.3).
     *
     * Two mechanisms answer, and which one answers belongs to the gesture rather than the caller:
     *   - `caretBackward`/`caretForward` move one grapheme through the engine's cursor, exactly as P.3 accepted;
     *   - every other authorized gesture resolves through the injected visual navigator, and every destination it
     *     produces is a coordinate the coordinate bridge proved before it was used.
     *
     * Collapse-and-move policy (directive §10.2). For the newly authorized gestures the reference endpoint is always the
     * current *focus*: an unshifted operation on a noncollapsed selection collapses to the focus and moves from there
     * in one step, so collapsing never costs an extra grapheme or line movement. Shift keeps the anchor and moves only
     * the focus, which is what makes extension, reduction and anchor-crossing reversal fall out of the engine's own
     * `createSelection` rather than from any reordering of a DOM Range. Left/Right keep their accepted P.3
     * collapse-to-ordered-endpoint behaviour unchanged.
     *
     * No document mutation command is dispatched, and no projection is rebuilt: navigation publishes a selection and
     * writes the native selection, nothing else.
     */
    navigate(key: string, shift: boolean, control?: boolean): InteractionOutcome {
        const authority = this.authority();
        if (authority === null) {
            this.counters.navigationRefusals += 1;
            return this.refusedNavigation(this.fail('navigate', 'both', 'selectionStale',
                'there is no projection in force to navigate'));
        }
        const gesture = navigationGestureOf(key, control === true);
        if (gesture === NAVIGATION_GESTURE.unsupportedNavigation
            || gesture === NAVIGATION_GESTURE.pageNavigation) {
            this.counters.navigationRefusals += 1;
            return this.refusedNavigation(this.fail('navigate', 'both', 'navigationUnsupported',
                'the ' + key + ' key\'s movement semantics are not established by this milestone'));
        }

        let selection = this.currentSelection();
        if (selection === null) {
            // A key press with no current selection is still a caret request. It is honoured only where the browser
            // already has a selection inside the editor to derive it from; otherwise it is refused rather than fabricated
            // at an assumed position (WP2: "Do not fabricate a caret when the projection has no supported addressable
            // position").
            const captured = this.captureOnce();
            if (!captured.ok || captured.selection === null) {
                this.counters.navigationRefusals += 1;
                return this.refusedNavigation(this.fail('navigate', 'both', 'selectionStale',
                    'there is no current selection to navigate and the browser exposes no selection inside the editor '
                    + 'to derive one from'));
            }
            selection = captured.selection;
        }

        const logical = gesture === NAVIGATION_GESTURE.caretBackward || gesture === NAVIGATION_GESTURE.caretForward;
        let anchor: DocumentPosition;
        let focus: DocumentPosition;
        let logicalMoveEstablished = false;
        if (logical) {
            const direction = gesture === NAVIGATION_GESTURE.caretForward ? 'forward' : 'backward';
            const moved = this.moveEndpoint(selection, direction, !shift);
            if (moved === null) {
                this.counters.navigationRefusals += 1;
                // R1-03: the previous selection survives a refused navigation only while its generation and its native
                // representation are still valid.
                this.retainPreviousSelection();
                return this.refusedNavigation(this.outcome(false));
            }
            anchor = shift ? selection.anchor : moved;
            focus = moved;
            logicalMoveEstablished = true;
        } else {
            const navigator = this.navigator;
            if (navigator === null) {
                this.counters.navigationRefusals += 1;
                this.retainPreviousSelection();
                return this.refusedNavigation(this.fail('navigate', 'focus', 'navigationCapabilityUnavailable',
                    'this session supplies no visual navigation mechanism, so the ' + key + ' key has no destination'));
            }
            const result = navigator.navigate(gesture as NavigationIntent, selection.focus);
            this.lastNavigation = this.reportOf(key, gesture, authority, selection.focus, result);
            if (result.status === NAVIGATION_STATUS.refused) {
                this.counters.navigationRefusals += 1;
                this.retainPreviousSelection();
                return this.refusedNavigation(this.fail('navigate', 'focus', result.code ?? 'positionUnmappable', result.reason,
                    result.metrics.bridgeConversions, result.metrics.delegatedCalls + result.metrics.candidates));
            }
            if (result.status === NAVIGATION_STATUS.noChange) {
                // Directive §6.3: a deterministic boundary result. The selection is left exactly as it was - not
                // republished, not collapsed, not relocated - and no native write is made, so a delayed
                // `selectionchange` cannot be provoked by a key that moved nothing.
                this.counters.navigationNoChanges += 1;
                this.recordWork(result.metrics.bridgeConversions, result.metrics.delegatedCalls);
                this.last = null;
                return { ok: true, selection, diagnostic: null, navigationStatus: NAVIGATION_STATUS.noChange };
            }
            anchor = shift ? selection.anchor : (result.destination as DocumentPosition);
            focus = result.destination as DocumentPosition;
        }

        const published = this.publishNavigation(authority, anchor, focus);
        if (logicalMoveEstablished && published.ok) {
            // P.4.2a-R1 (F-P42a-02) §4.3: a logical grapheme move is a horizontal caret movement, and it is established
            // synchronously here, so the vertical navigation sequence is terminated at once rather than left to the
            // `selectionchange` the write causes - which arrives as a self event and must not be reinterpreted as a
            // user-driven movement. The visual intents above already release the aim inside the navigator itself.
            this.navigator?.releasePreferred();
        }
        return published;
    }

    /**
     * Validate and publish the pair a navigation produced.
     *
     * Both endpoints go through the engine and then the bridge *before* anything is written, and the native write is
     * verified: this is the accepted P.3 restoration path (R1-04), reused rather than duplicated, so a navigation that
     * the browser refuses leaves the previous selection in force where it is still independently valid and reports
     * selection-unavailable where it does not (directive §10.4).
     */
    private publishNavigation(authority: { snapshot: Snapshot; snapshotGeneration: number; projectionGeneration: number },
        anchor: DocumentPosition, focus: DocumentPosition): InteractionOutcome {
        const created = this.engine.createSelection(authority.snapshot, anchor, focus);
        if (created.status !== 'ok' || created.selection === null) {
            this.counters.navigationRefusals += 1;
            this.retainPreviousSelection();
            return this.refusedNavigation(this.fail('navigate', 'focus', 'positionUnmappable',
                'the engine refused the navigated pair: ' + (created.diagnostics[0]?.code ?? created.status)));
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
            this.retainPreviousSelection();
            return this.refusedNavigation(this.failFromBridge('navigate', 'anchor', anchorDom));
        }
        const focusDom = this.context.mapLogicalPosition(next.focus.container, next.focus.offset, next.focus.affinity);
        if (!focusDom.ok) {
            this.counters.navigationRefusals += 1;
            this.retainPreviousSelection();
            return this.refusedNavigation(this.failFromBridge('navigate', 'focus', focusDom,
                anchorDom.steps + focusDom.steps, anchorDom.delegatedCalls + focusDom.delegatedCalls));
        }
        const view = this.document?.defaultView ?? null;
        const native = view?.getSelection() ?? null;
        if (native === null) {
            this.counters.navigationRefusals += 1;
            this.retainPreviousSelection();
            return this.refusedNavigation(this.fail('navigate', 'both', 'staleNode',
                'the projection document exposes no selection to write the caret into'));
        }
        this.publicationStage = 'validated';
        // R1-04 (F-P42a-05) steps 3-7: the write is proved by an independent readback before the navigated selection
        // becomes authoritative, so a browser that ignores or rewrites the endpoints cannot leave the editor believing
        // the caret moved.
        const written = this.writeAndVerify(authority, next, anchorDom, focusDom);
        if (!written.ok) {
            this.counters.navigationRefusals += 1;
            // R1-04: the previous selection survives only while it is independently valid, and no document transaction is
            // started by a refused navigation (directive §7.4).
            const retained = this.retainPreviousSelection();
            if (!retained) {
                this.clearActiveSelection();
            }
            const failure = this.failRestoration('navigate', written,
                anchorDom.steps + focusDom.steps + written.steps,
                anchorDom.delegatedCalls + focusDom.delegatedCalls + this.moveEngineCalls + 1 + written.delegatedCalls,
                retained);
            return this.refusedNavigation(failure);
        }

        // The token records the endpoints the browser was proved to be showing, so the `selectionchange` this write causes
        // is recognised as self-generated even where the browser normalised the DOM representation.
        this.writeToken(written.anchor, written.focus);
        this.current = next;
        this.restoreStatus = 'restored';
        this.publicationStage = 'published';
        // P.4.2a directive §11: the caret this navigation just established is the caret the user is looking at. The
        // scroll runs only after both the canonical and the native selection are written and verified, and its outcome
        // cannot change the navigation's - a skipped scroll is never a failed navigation.
        const scroll = this.navigator === null
            ? { status: 'no-navigator', queries: 0 }
            : this.navigator.ensureCaretVisible(written.focus.node, written.focus.domOffset);
        if (this.lastNavigation !== null) {
            this.lastNavigation.scrollStatus = scroll.status;
            this.lastNavigation.scrollQueries = scroll.queries;
        }
        // The cursor work is the engine's own: the collapse and move calls, the pair the engine was asked to create, the
        // two conversions that mapped the result onto the projection, and the two that mapped the readback back to
        // canonical positions to verify it.
        this.recordWork(anchorDom.steps + focusDom.steps + written.steps,
            anchorDom.delegatedCalls + focusDom.delegatedCalls + this.moveEngineCalls + 1 + written.delegatedCalls);
        this.last = null;
        this.counters.navigations += 1;
        return { ok: true, selection: next, diagnostic: null, navigationStatus: NAVIGATION_STATUS.moved };
    }

    /** The bounded report for one visual navigation (directive §14). */
    private reportOf(key: string, gesture: string,
        authority: { snapshotGeneration: number; projectionGeneration: number },
        from: DocumentPosition, result: NavigationOutcome): NavigationReport {
        const destination = result.destination;
        return {
            key,
            gesture,
            status: result.status,
            snapshotGeneration: authority.snapshotGeneration,
            projectionGeneration: authority.projectionGeneration,
            sourceContainer: from.container,
            sourceOffset: from.offset,
            destinationContainer: destination === null ? null : destination.container,
            destinationOffset: destination === null ? 0 : destination.offset,
            destinationAffinity: destination === null ? '' : destination.affinity,
            preferredX: result.preferredX,
            preferredEstablished: result.preferredEstablished,
            geometryQueries: result.metrics.geometryQueries,
            hitTests: result.metrics.hitTests,
            candidates: result.metrics.candidates,
            lineSteps: result.metrics.lineSteps,
            blockSteps: result.metrics.blockSteps,
            bridgeConversions: result.metrics.bridgeConversions,
            delegatedCalls: result.metrics.delegatedCalls,
            textCharsInspected: result.metrics.textCharsInspected,
            segments: result.metrics.segments,
            traversal: result.metrics.traversal,
            lineGroupComparisons: result.metrics.lineGroupComparisons,
            lineCacheHits: result.metrics.lineCacheHits,
            lineCacheMisses: result.metrics.lineCacheMisses,
            code: result.code,
            reason: result.reason,
            limit: result.limit,
            counted: result.counted,
            scrollStatus: '',
            scrollQueries: 0,
        };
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
            // R1-05: an unshifted arrow on a noncollapsed selection collapses it and stops there. Left collapses to the
            // ordered start, Right to the ordered end, and no additional grapheme is moved after the collapse - the
            // superseded behaviour moved the caret one grapheme past the end the user had just selected.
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
            return collapsed.position;
        }

        // Shift+Left and Shift+Right move the focus endpoint by one grapheme, which extends or reduces the selection
        // depending on which side the focus is on. An unshifted arrow on a collapsed selection moves the caret. Either
        // way the engine's cursor is the only segmentation.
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
     * The four cases are the plan's §4.3 table, as amended by R1-04. The important consequence for WP1 and WP7 is that a
     * self-generated event never captures, restores or recovers, and an event whose token belongs to a superseded projection
     * is counted as stale and only then followed by an evaluation of the current native selection: so a delayed event cannot
     * start recursive capture, restoration or projection recovery.
     */
    private readonly onSelectionChange = (event: Event): void => {
        void event;
        this.counters.eventsSeen += 1;
        const authority = this.authority();
        if (authority === null) return;

        // WE-M1.4-P.4.2b: a composition session owns the caret while it is active. The browser writes composing text
        // into the projection and moves the native caret through it on every update; capturing any of those carets would
        // turn projected DOM content into a canonical selection, which is the authority inversion the directive forbids.
        // The composition session retains the selection the user had before composing and restores it at termination.
        if (this.inCompositionContext) {
            this.counters.compositionSuppressed += 1;
            return;
        }

        const token = this.token;
        if (token === null) {
            this.counters.externalEvents += 1;
            if (this.captureAtBoundary().caretMoved) {
                this.context.caretBoundary?.('capture');
            }
            return;
        }
        if (authority.projectionGeneration !== token.projectionGeneration) {
            // R1-04: a token belonging to a superseded projection is discarded, which releases the DOM references it
            // holds, and the current native selection is then evaluated. The event itself is never acted on as a write
            // of this generation, so a delayed, duplicated or coalesced self event cannot start recursive capture,
            // restoration or projection recovery.
            this.token = null;
            this.counters.staleSelfEvents += 1;
            // P.4.2a §6.2: the projection changed underneath the caret, so a measured horizontal aim is obsolete. R1-03
            // (F-P42a-03): the same projection-generation change is the projection-replacement boundary for the geometry
            // cache, so the obsolete measured references are released here as well.
            this.navigator?.releasePreferred();
            this.navigator?.releaseGeometry();
            this.capture();
            return;
        }
        const native = this.readNative();
        if (native !== null
            && native.anchorNode === token.anchorNode && native.anchorOffset === token.anchorOffset
            && native.focusNode === token.focusNode && native.focusOffset === token.focusOffset) {
            // The event this controller's own write caused. The token is single-use, so a second delivery of the same
            // event is not mistaken for a browser-authored change.
            //
            // P.4.2a §6.2: and this is precisely the case that must NOT reset the preferred horizontal caret position.
            // A vertical navigation writes the native selection, so the `selectionchange` it causes arrives here as a
            // self event; treating it as a user-driven caret change would drop the aim the user was holding every time
            // they moved down onto a shorter line.
            this.token = null;
            this.counters.selfEvents += 1;
            return;
        }
        // A browser-authored caret change - a click, a drag, another script's write. P.4.2a §6.2: the caret moved for a
        // reason this layer did not measure, so the preferred horizontal position is invalidated with it.
        this.token = null;
        this.counters.externalEvents += 1;
        this.navigator?.releasePreferred();
        // WE-M1.5-B-R1 WP1: the same boundary the probe-driven capture reports, and only for a capture that really moved
        // the caret. A duplicated delivery of an event this controller already consumed arrives here with the caret where
        // it already was, and interrupting nothing must not end a group the user is still in the middle of.
        if (this.captureAtBoundary().caretMoved) {
            this.context.caretBoundary?.('capture');
        }
    };

    /**
     * The caret-navigation entry point.
     *
     * Unhandled keys return immediately, and a key is refused without being prevented when its semantics are not
     * established (Up, Down, Home, End), so the page keeps its native behaviour for both. Left and right are prevented
     * in both directions: on success because the controller applied the native selection itself, and on refusal because
     * letting the browser move its own caret would desync it from the canonical selection. Neither case dispatches a
     * document mutation command.
     *
     * R1-05 adds an ownership gate in front of all of it. A key is only intercepted when the editor owns the caret: a
     * canonical selection of the current generation, or a native selection wholly inside the projection. A key pressed
     * while the page's caret belongs to something else (another element, or no caret at all) is left completely
     * alone, so the editor never swallows the page's own keyboard behaviour.
     *
     * P.3 supersedes two parts of that paragraph, and the supersession is recorded rather than silently applied:
     *
     *   - F-P3-01: the gate is no longer "a canonical selection of the current generation, or a native selection inside
     *     the projection". It is the full `establishCaret()` gate, and a retained canonical selection is its output, not
     *     its input.
     *   - F-P3-02: within the owned editing context, an unsupported navigation key is cancelled as well as diagnosed.
     *     Leaving Up/Down/Home/End uncancelled would let the browser move its own caret out from under the canonical
     *     selection, which is the desync the paragraph above already refuses to allow for Left and Right. Home/End
     *     remain deferred as *behaviour* - no visual-line approximation is introduced - while being owned as an *intent*.
     *     "Within the owned editing context" is read literally: the cancellation is scoped to the period during which
     *     the projection is a controlled editing host. Outside it the root is not contenteditable, no native caret
     *     movement can desync a canonical selection from an editing surface, and swallowing Up or Home would take away
     *     page keyboard behaviour the editor has no claim on - the P.2 posture the inherited coverage pins.
     *
     * P.4.2a supersedes the "remain deferred as behaviour" half of that last bullet, and the supersession is recorded
     * rather than silently applied: Up/Down, Home/End, Ctrl+Left/Right and Ctrl+Home/End now have destinations, produced
     * by the visual navigator and proved by the coordinate bridge. Nothing else about the paragraph above changes. The
     * editing-context scoping is kept literally for every navigation key except the accepted logical Left/Right pair,
     * so a projection the host has deliberately made non-editable is not claimed for keyboard navigation either, and
     * the keys that still have no destination - Page Up/Down, Ctrl+Up/Down and any other key in the navigation family
     * - are cancelled and diagnosed exactly as they were in P.3.
     */
    private readonly onKeyDown = (event: KeyboardEvent): void => {
        if (this.authority() === null) return;
        // WE-M1.4-P.4.2b WP4: an arrow key pressed while a composition is active is navigating the IME's candidate
        // text, not the document's caret. It is neither navigated nor cancelled: the browser keeps its own behaviour,
        // and the canonical selection the composition captured at start is left as the only selection authority.
        if (this.inCompositionContext) {
            this.counters.compositionSuppressed += 1;
            return;
        }
        // One authority per intent, decided by the published table rather than by which listener was attached first
        // (F-P3-02). A key this handler does not own is left entirely alone here, whatever the other handler does with
        // it.
        const intent = keyIntentOf(event);
        if (intent.owner !== INTENT_OWNER.navigation) return;
        // P.4.2a keeps the F-P3-02 scoping exactly as it was. Only the accepted logical Left/Right path is intercepted
        // whenever the caret is owned; every other navigation key - including the ones P.4.2a now gives destinations
        // to - is intercepted only while the projection is a controlled editing host, because outside it swallowing Up
        // or Home would take away page keyboard behaviour the editor has no claim on. This is also how navigation
        // respects the editing-disabled policy: a projection the host has deliberately made non-editable is not claimed
        // for keyboard navigation either.
        const caretOwned = intent.gesture === NAVIGATION_GESTURE.caretBackward
            || intent.gesture === NAVIGATION_GESTURE.caretForward;
        if (!caretOwned && !this.inEditingContext) return;
        if (!this.establishCaret(event).ok) {
            this.counters.ownershipRefusals += 1;
            return;
        }
        if (caretOwned) {
            event.preventDefault();
            const navigated = this.navigate(intent.key, event.shiftKey);
            // WE-M1.5-B-R1 WP1: a native arrow key that moved the caret is the interaction the history grouping policy
            // has to see, and it reaches the session through the same seam the probe-driven navigation uses. A refusal
            // or a boundary no-change result moved nothing, so it closes nothing.
            if (navigationMoved(navigated)) {
                this.context.caretBoundary?.('navigation');
            }
            return;
        }
        // Owned and cancelled: the editing context keeps its native behaviour out of a caret it owns, whether or not
        // this layer can then find a destination for the key. A key with no destination mechanism at all - Page Up/Down,
        // Ctrl+Up/Down, and the rest of the navigation family - is diagnosed as unsupported navigation, exactly as in
        // P.3. A key that does have one is answered by the controller, which records its own moved / no-change / refused
        // outcome; the two are counted separately because the distinction the directive asks diagnostics to preserve is
        // between "no mechanism for this key" and "mechanism refused".
        event.preventDefault();
        if (intent.gesture === NAVIGATION_GESTURE.pageNavigation
            || intent.gesture === NAVIGATION_GESTURE.unsupportedNavigation) {
            this.counters.unsupportedNavigation += 1;
            this.fail('navigate', 'both', 'navigationUnsupported', intent.reason);
            return;
        }
        const navigated = this.navigate(intent.key, event.shiftKey, event.ctrlKey || event.metaKey);
        // WE-M1.5-B-R1 WP1: the visual navigation keys (Up/Down, Home/End, Ctrl+Left/Right) close an open history group
        // on exactly the same condition the logical pair does, because to the user they are caret movement too.
        if (navigationMoved(navigated)) {
            this.context.caretBoundary?.('navigation');
        }
    };

    /**
     * P.3 F-P3-02: record whether the projection is currently the editing context.
     *
     * The session owns this flag (`setEditing` is the only thing that can make a projection an editing host); the
     * controller only reads it, and only to decide whether an unsupported navigation key is owned enough to cancel.
     */
    setEditingContext(inEditing: boolean): void {
        this.inEditingContext = inEditing;
    };

    /**
     * WE-M1.4-P.4.2b: record whether a composition session currently owns the caret.
     *
     * The editing host owns this flag - it is the only thing that can start or end a composition - and the controller
     * only reads it. Releasing the composition context is part of every composition termination path, so ordinary typing
     * and navigation resume the moment a composition ends; `release()` and `dispose()` clear it as well, so a withdrawn
     * or disposed controller cannot be left holding a composition context that no longer exists.
     */
    setCompositionContext(active: boolean): void {
        this.inCompositionContext = active;
    };

    /**
     * F-P3-01: establish that the event the caller is about to intercept acts on the editor's caret, and resolve the
     * exact canonical selection it acts on.
     *
     * The order below is the requirement. Session and projection availability come first, because with no projection
     * there is nothing to own. The browser's own endpoints come next: a retained canonical selection is never taken as
     * evidence of ownership, so a keyboard or editing event cannot mutate the document while the caret the user is
     * looking at belongs to another element, straddles the projection boundary, or does not exist. The event target and
     * the document focus are qualified where they are applicable - a synthetic event dispatched at the document carries
     * no node target, and a page whose focus is the body has no specific focus, and neither of those is a reason to
     * refuse a caret the browser is genuinely showing inside the projection. Exact canonical resolution comes last,
     * through the bridge and then the engine, so the selection the intent will dispatch with is proved rather than
     * assumed.
     */
    establishCaret(event: Event | null): CaretOwnership {
        const authority = this.authority();
        if (authority === null) {
            this.counters.ownershipRefusals += 1;
            return {
                ok: false,
                selection: null,
                nativeOwnership: 'none',
                targetOwnership: 'not-applicable',
                focusOwnership: 'unfocused',
                diagnostic: this.fail('ownership', 'both', 'projectionStale',
                    'there is no projection in force whose caret an event could act on').diagnostic,
            };
        }

        const native = this.readNative();
        if (native === null) {
            this.counters.ownershipRefusals += 1;
            this.clearActiveSelection();
            return {
                ok: false,
                selection: null,
                nativeOwnership: 'none',
                targetOwnership: this.targetOwnershipOf(event),
                focusOwnership: this.focusOwnership(),
                diagnostic: this.fail('ownership', 'both', 'selectionStale',
                    'the browser reports no selection endpoints, so no caret is owned').diagnostic,
            };
        }

        const anchorOwnership = this.context.ownershipOf(native.anchorNode);
        const focusNodeOwnership = this.context.ownershipOf(native.focusNode);
        if (anchorOwnership === 'foreign' || focusNodeOwnership === 'foreign') {
            this.counters.ownershipRefusals += 1;
            // An outside or straddling native selection must not authorize a document mutation, and it retires the
            // active canonical selection rather than being merged with it (P.2c-R1, preserved by P.3).
            this.clearActiveSelection();
            return {
                ok: false,
                selection: null,
                nativeOwnership: 'foreign',
                targetOwnership: this.targetOwnershipOf(event),
                focusOwnership: this.focusOwnership(),
                diagnostic: this.fail('ownership', 'both', 'selectionOutsideProjection', anchorOwnership === focusNodeOwnership
                    ? 'the selection is not wholly inside the editor projection'
                    : 'the selection straddles the projection boundary').diagnostic,
            };
        }
        if (anchorOwnership === 'stale' || focusNodeOwnership === 'stale') {
            this.counters.ownershipRefusals += 1;
            this.clearActiveSelection();
            return {
                ok: false,
                selection: null,
                nativeOwnership: 'stale',
                targetOwnership: this.targetOwnershipOf(event),
                focusOwnership: this.focusOwnership(),
                diagnostic: this.fail('ownership', 'both', 'staleNode',
                    'a selection endpoint was stamped by a superseded projection').diagnostic,
            };
        }

        const targetOwnership = this.targetOwnershipOf(event);
        if (targetOwnership === 'foreign' || targetOwnership === 'stale') {
            this.counters.ownershipRefusals += 1;
            return {
                ok: false,
                selection: null,
                nativeOwnership: 'owned',
                targetOwnership,
                focusOwnership: this.focusOwnership(),
                diagnostic: this.fail('ownership', 'both', 'outsideProjection',
                    'the event is targeted at a node that does not belong to the current projection').diagnostic,
            };
        }
        if (this.focusOwnership() === 'outside') {
            this.counters.ownershipRefusals += 1;
            return {
                ok: false,
                selection: null,
                nativeOwnership: 'owned',
                targetOwnership,
                focusOwnership: 'outside',
                diagnostic: this.fail('ownership', 'both', 'outsideProjection',
                    'the document\'s focus is on an element outside the projection').diagnostic,
            };
        }

        const captured = this.captureOnce();
        if (!captured.ok || captured.selection === null) {
            this.counters.ownershipRefusals += 1;
            return {
                ok: false,
                selection: null,
                nativeOwnership: 'owned',
                targetOwnership,
                focusOwnership: 'owned',
                diagnostic: captured.diagnostic,
            };
        }
        return {
            ok: true,
            selection: captured.selection,
            nativeOwnership: 'owned',
            targetOwnership,
            focusOwnership: 'owned',
            diagnostic: null,
        };
    }

    /**
     * Who owns the node an event was targeted at.
     *
     * `not-applicable` is a real answer and not a pass: an event dispatched directly at the document, or a `selectionchange`
     * which is only ever delivered on the document, carries no node to qualify. It is reported so a caller can see that
     * the target check contributed nothing to the decision rather than assuming it succeeded.
     *
     * P.3 widens that answer to the page's own body and root element. A keyboard event whose target is the page rather
     * than an element is what a browser produces when nothing specific has focus, and it is the shape the inherited
     * coverage dispatches; calling it "foreign" would refuse every caret the browser is genuinely showing inside the
     * projection. Whether the keyboard is acting on a *specific* outside element is the separate question `focusOwnership`
     * answers, so nothing is let through by this widening that the focus check would otherwise catch.
     */
    private targetOwnershipOf(event: Event | null): string {
        if (event === null) return 'not-applicable';
        const target = event.target;
        if (target === null || !(target instanceof Node)) return 'not-applicable';
        const document = this.document;
        if (document !== null && (target === document || target === document.documentElement || target === document.body)) {
            return 'not-applicable';
        }
        return this.context.ownershipOf(target);
    }

    /**
     * Who owns the document's current focus.
     *
     * `unfocused` covers a page with no focus or a focus on the root element itself, which is the state a non-editable
     * page is in and is not a refusal. `outside` is a refusal: the keyboard is acting on a specific element that is
     * not part of the projection, so the editor has no business intercepting the key.
     */
    private focusOwnership(): string {
        const document = this.document;
        if (document === null) return 'unfocused';
        const active = document.activeElement;
        if (active === null || active === document.body || active === document.documentElement) return 'unfocused';
        return this.context.ownershipOf(active) === 'owned' ? 'owned' : 'outside';
    }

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
            navigation: this.lastNavigation,
            counters: { ...this.counters },
            // R1-04 (F-P42a-05) §7.5: the furthest stage the last publication attempt reached. A resolved candidate is
            // not a published result, so the stage is reported separately from the counters.
            publicationStage: this.publicationStage,
        };
    }

    /** The counters on their own, for a host that reports them without the selection itself. */
    countersSummary(): SelectionCounters {
        return { ...this.counters };
    }

    /**
     * P.4.2a: the most recent navigation on its own, for the Playground's bounded navigation report (directive §14).
     * One slot, scalars and engine addresses only, so this cannot grow and cannot retain a DOM node.
     */
    navigationSummary(): NavigationReport | null {
        return this.lastNavigation;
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

    /**
     * Directive §10: a navigation outcome names its own disposition. `navigationStatus` is set on every navigation
     * result - moved, no-change or refused - so a diagnostic can tell "no mechanism exists for this key" apart from
     * "a mechanism exists and refused", which is the distinction the navigation contract asks the diagnostics to preserve
     * and which the refusal code alone does not carry.
     */
    private refusedNavigation(outcome: InteractionOutcome): InteractionOutcome {
        outcome.navigationStatus = NAVIGATION_STATUS.refused;
        return outcome;
    }
}
