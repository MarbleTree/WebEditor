// WE-M1.4-P.1 (WP2): the browser-local editor session.
//
// The session is the single owner of the document the Playground is presenting. It holds one published snapshot,
// one renderer and one bounded diagnostic collector, and it is the only place a document enters the browser layer.
// Everything it publishes about the document is derived from that snapshot through the public query surface, so there
// is no second mutable document model anywhere in the browser layer (AD-P01).
//
// P.1 is read-only by decision: there is no mutation dispatch here, no DOM selection integration and no fabricated
// initial caret. The session deliberately has no method that could change a document, which is what makes the read-only
// posture a structural fact rather than a UI convention.
//
// R1 F03 changes how a replacement is adopted. P.1 installed the candidate snapshot, projected it, and rolled the
// adoption back by re-projecting the previous snapshot when the projection was refused - which moved the projection
// generation and replaced every DOM handle the caller held, for an open that was rejected. The session now prepares
// first: the candidate snapshot is projected, and only a completed projection is committed together with the snapshot.
// A refusal leaves the snapshot, both generations, the projected root and every handle exactly as they were, and
// publishes a bounded refusal diagnostic and nothing else.
//
// R1 F01 also fixes what the session owns: allowances are resolved once into a frozen effective record, and that same
// record - not a caller-supplied copy of it - is handed to the renderer and the diagnostic collector, so the three
// layers enforce identical gates and no caller can widen one through a reference it still holds.

import type { Snapshot, SnapshotResult } from '../../src/snapshot/snapshot';
import type { SnapshotAddress } from '../../src/traversal/types';
import type { Finding } from '../../src/validation/diagnostics';
import type { DocumentPosition, DocumentSelection } from '../../src/selection/types';
import type { RenderOutcome, RenderFault, ProvenanceKind } from './renderer';
import type { TransactionCommand, TransactionOptions, TransactionResult, TransactionMapping } from '../../src/transactions/types';
import type { History, HistoryGroupSummary, HistoryLimits, HistoryLimitOverrides, HistoryGroupingOverrides,
    HistoryRecordResult, HistoryRetention, HistoryRestoreResult } from '../../src/history/types';

import { FlowRenderer } from './renderer';
import { CoordinateBridge } from './bridge';
import type { BridgeAffinity, BridgeCoordinate, BridgeRefusal, BridgeIndexSummary,
    BridgeVerification, MutationKindCounts } from './bridge';
import { DiagnosticSummary, DiagnosticsCollector } from './diagnostics';
import { PresentationAllowances, allowancesOf, capText, utf8Length } from './limits';
import { PlaygroundCode, codeText } from './codes';
import { ChangeToken, ChangeTokenMinter, DocumentSafetySnapshot, DocumentSafetyState, nextInstanceToken } from './identity';
import { digestOf } from './digest';
import { EngineModule, isEngineModule } from './engine';
import { EditingHost } from './editing';
import { FormattingController, inspectionOptions, FORMAT_ACTION } from './formatting';
import type { FormatOutcome, ToolbarSummary } from './formatting';
import { ClipboardController } from './clipboard';
import type { ClipboardReport } from './clipboard';
import { SelectionController, sameEndpoints, sameEndpointPosition, sameAddress, navigationMoved } from './selection';
import type { CanonicalSelection, CaretOwnership, InteractionOutcome, NavigationReport, SelectionCounters,
    SelectionSummary } from './selection';
import { VisualNavigator } from './navigation';
import { PerformanceCollector, stageNow } from './performance';
import type { InteractionEnvelope, PerformanceSummary } from './performance';
import type { TransactionTiming } from './performance';

export type { TransactionTiming } from './performance';

/**
 * P.3 §5.1: the bound on `newId` candidate attempts (contract §7).
 *
 * A candidate that collides costs one identity query, so the bound is also the bound on the work an Enter gesture
 * can spend on identity authorship. 64 is far past any realistic document and keeps the worst case finite.
 */
const ID_ATTEMPT_LIMIT = 64;

/**
 * An engine finding bounded for display (R1 F06).
 *
 * The shape belongs to the browser layer rather than the engine because the truncation indicators are this layer's
 * concern: the engine reports what it found, and the Playground reports how much of it it was allowed to show.
 */
export interface BoundedFinding {
    code: string;
    severity: string;
    message: string;
    messageTruncated: boolean;
    path: string | null;
    pathTruncated: boolean;
}

/** What one open attempt did. Every field is a scalar or an engine finding, so the outcome can be displayed safely. */
export interface OpenOutcome {
    ok: boolean;
    /** The canonical classification the boundary reported, or the Playground layer's own when it declined first. */
    classification: string;
    /** A Playground-layer code when this layer refused, otherwise null. */
    code: PlaygroundCode | null;
    /** The engine's own findings, bounded for display. Never used to decide anything. */
    findings: BoundedFinding[];
    /** The snapshot generation now in force. Unchanged when the open was refused. */
    snapshotGeneration: number;
    /** The projection generation now in force. Unchanged when the open was refused. */
    projectionGeneration: number;
    /** Structural occurrences the boundary counted for the accepted document. */
    nodeCount: number;
    /** The projection built for the accepted document, or null. */
    render: RenderOutcome | null;
}

/** A scalar summary of the session, for the host's status strip and the inspectors. */
export interface SessionSummary {
    disposed: boolean;
    hasDocument: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    snapshotIdentity: string | null;
    revision: number | null;
    structuralNodes: number | null;
    projectedElements: number | null;
    projectedTextUnits: number | null;
    placeholders: number | null;
    readOnlyProjections: number | null;
    linkAffordances: number | null;
}

/**
 * P.3 WP7 §10.4, extended by WE-M1.4-P.4.3 §3: where the measurable time in one editing dispatch went.
 *
 * The shape is declared in `performance.ts`, beside the stage vocabulary it describes, and re-exported here so the session,
 * the collector and every published report share one definition rather than two that could drift apart.
 */

/**
 * The stage spans measured so far in one dispatch.
 *
 * A refusal reports the stages it actually reached rather than a row of zeros: an event that was refused still cost the
 * handler its processing and the caret gate its resolution, and a reader who could not see that would mistake a refusal
 * for a transaction too fast to measure. The object is mutated in place as the dispatch proceeds, and every return path
 * hands the same object to `timing()`, so a duration can never be reported for a stage that never ran - the call counts
 * say which stages ran, and the collector turns the others to `null`.
 *
 * `endedAt` is the other half of the interval: the clock reading taken at the moment the last stage that ran finished.
 * P-7 is measured from `enteredAt` to `endedAt`, which is what makes its endpoint the one the contract documents
 * ("through selection restoration") rather than the moment the outcome object happens to be assembled (P.4.3-R1 F02).
 */
interface StageSpan {
    /** The handler's event entry, when the request came from a handler that measured one. Null means P-7 has no start. */
    enteredAt: number | null;
    /** The end of the last stage this dispatch ran. Null means no stage ran, so P-7 has no end either. */
    endedAt: number | null;
    /** P-1: browser event processing, taken from the handler's envelope. */
    eventMs: number;
    eventCalls: number;
    /** P-2: DOM-to-logical resolution, summed over the handler's resolutions and the dispatcher's own. */
    resolutionMs: number;
    resolutionCalls: number;
    /** P-3: engine transaction execution. */
    transactionMs: number;
    transactionCalls: number;
    /** P-4: position and selection mapping. */
    mappingMs: number;
    mappingCalls: number;
    /** P-5: projection and index rebuilding. */
    projectionMs: number;
    projectionCalls: number;
    /** P-6: selection restoration. */
    restorationMs: number;
    restorationCalls: number;
}

/**
 * F-P3-08 (contract §22.6): the internal request contract one dispatch has to satisfy.
 *
 * The three values the previous positional signature carried cannot carry the ownership contract: the dispatcher cannot
 * tell whether a selection arrived from an editing intent that passed the caret ownership gate, or from a toolbar
 * control's retained command target. Those two authorities are deliberately different (directive §3.2, §7.2) - one
 * requires a current native selection, the other is allowed to act without one - so the request names which one
 * supplied the selection and the dispatcher checks that authority's own record rather than taking the caller's word for
 * it. This type is browser-local: nothing in it belongs to the canonical engine surface.
 */
export interface TransactionRequest {
    commands: TransactionCommand[];
    gesture: string;
    /** The owned canonical selection the request was built from. */
    selection: CanonicalSelection | null;
    /**
     * `intent` - an editing, keyboard or clipboard intent whose selection came through the caret ownership gate, and
     * which therefore requires the selection this session currently owns. `command-target` - a toolbar command acting
     * on the retained target, which is accepted only against the session's own revalidated record of that target.
     * `composition` - WE-M1.4-P.4.2b: the one transaction a composition session commits, accepted only against this
     * session's own record of the composition it started. It is the only origin exempt from the native re-derivation the
     * `intent` path performs, for a reason that has to be stated rather than assumed: a composition commit re-projects the
     * accepted snapshot first, so the native selection at dispatch time sits on nodes that generation has already retired.
     * The exemption costs the check nothing it could have made, and the composition record is what replaces it - the
     * selection is still the single one the selection controller owns, re-qualified against the recovered projection.
     */
    origin: 'intent' | 'command-target' | 'composition';
    /**
     * WE-M1.4-P.4.2b: the composition identity this request claims, required by the `composition` origin and absent
     * for every other one. The dispatcher matches it against its own record rather than taking the caller's word for it.
     */
    compositionId?: number;
    /**
     * WE-M1.4-P.4.3 §3: the handler-side half of this interaction, supplied by the event handler that built the request.
     *
     * P-1 and P-2 are not measurable inside the dispatcher: by the time a request arrives, the handler that resolved the
     * user's caret has already returned. The handler therefore starts a clock at its own entry and attaches what it
     * measured. Absent means the request did not come from a browser event handler this layer timed - a host-invoked
     * toolbar command, a direct test dispatch - and the dispatcher then reports P-1 and P-7 as not measured rather than
     * inventing a start for them.
     */
    interaction?: InteractionEnvelope | null;
}

/**
 * Whether two canonical selections name the same range at the same generations.
 *
 * Used by the dispatcher to compare a request's selection with the authority it claims. Coordinates are compared
 * exactly - a difference is a difference, and nothing here normalizes or relocates one (directive §5, contract §22.6).
 */
function sameSelection(a: CanonicalSelection, b: CanonicalSelection): boolean {
    if (a === b) {
        return true;
    }
    if (a.snapshotGeneration !== b.snapshotGeneration || a.projectionGeneration !== b.projectionGeneration
        || a.collapsed !== b.collapsed || a.direction !== b.direction) {
        return false;
    }
    return sameEndpoints(a, b);
}

/**
 * WE-M1.5-B-R1 WP1: whether a coalescible transaction starts from the caret the previous one left behind.
 *
 * Coalescing an entry into a running group is a claim that the user is still doing the same continuous thing, and the
 * grouping interval and the group kind say nothing about where the caret is - they would happily coalesce a typing burst
 * at the start of a paragraph with one at the end of it. The caret is therefore compared by structural location and
 * offset. Deliberately narrower than `sameSelection`: consecutive transactions name consecutive snapshots of one document,
 * so the snapshot identity a coordinate is qualified by differs by construction and cannot be part of the comparison, and
 * an affinity says which side of a boundary the coordinate bridge chose rather than which caret the user is at.
 * @returns true when both carets name the same position in the document.
 */
function sameCaretLocation(a: DocumentPosition, b: DocumentPosition): boolean {
    if (a.offset !== b.offset || a.container.path.length !== b.container.path.length) {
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

function sameStoredCaret(a: DocumentSelection, b: DocumentSelection): boolean {
    return sameCaretLocation(a.anchor, b.anchor) && sameCaretLocation(a.focus, b.focus);
}

/**
 * WE-M1.4-P.4.2b-R1 F-P42b-04: whether a composition commit's commands are the ones the captured selection dictates.
 *
 * The editing layer builds the command, but the dispatcher is the place that decides whether the canonical engine runs, so
 * it verifies the shape rather than trusting the caller's construction. A composition commits exactly one command, and its
 * kind follows from the captured selection's own collapsedness: `insertText` at the caret for a collapsed selection,
 * `replaceSelection` over the range for a noncollapsed one. A request that claims composition authority while carrying a
 * deletion, a split, a second command, or a target the session never captured is refused here, before the engine is reached.
 *
 * @returns the fault message, or null when the commands match the captured selection.
 */
function compositionCommandFault(commands: TransactionCommand[], selection: CanonicalSelection): string | null {
    if (commands.length !== 1) {
        return 'a composition commit must carry exactly one canonical command';
    }
    const command = commands[0];
    if (selection.collapsed) {
        if (command.kind !== 'insertText') {
            return 'a composition over a collapsed selection must insert text';
        }
        if (!sameAddress(command.container, selection.focus.container)
            || command.offset !== selection.focus.offset
            || command.affinity !== selection.focus.affinity) {
            return 'the composition insert does not name the caret this composition captured';
        }
    } else {
        if (command.kind !== 'replaceSelection') {
            return 'a composition over a noncollapsed selection must replace that selection';
        }
        if (!sameEndpointPosition(command.selection.anchor, selection.anchor)
            || !sameEndpointPosition(command.selection.focus, selection.focus)) {
            return 'the composition replacement does not name the selection this composition captured';
        }
    }
    return null;
}

/**
 * WE-M1.4-P.4.2b-R2 Phase A: the bounded breakdown behind a projection-integrity refusal.
 *
 * The integrity gate has five inputs, and a refusal that reports only `projection-mutation-detected` cannot say which one
 * failed - a stale generation pair and an empty record set look identical in the field, which is exactly the ambiguity that
 * made the native-IME commit failure hard to classify. The breakdown names the held composition id, whether each generation
 * matched, and the record-kind counts. It carries no document text and no event history, so it stays inside the diagnostic
 * budget the composition contract sets.
 */
function compositionAttribution(
    origin: string,
    held: { id: number; snapshotGeneration: number; projectionGeneration: number; } | null,
    snapshotGeneration: number,
    projectionGeneration: number,
    kinds: MutationKindCounts,
): string {
    return ` [origin=${origin}` +
        ` held=${held === null ? 'none' : held.id}` +
        ` snap=${held === null ? '-' : (held.snapshotGeneration === snapshotGeneration ? 'match' : held.snapshotGeneration + '!=' + snapshotGeneration)}` +
        ` proj=${held === null ? '-' : (held.projectionGeneration === projectionGeneration ? 'match' : held.projectionGeneration + '!=' + projectionGeneration)}` +
        ` kinds=${kinds.childList}/${kinds.attributes}/${kinds.characterData}` +
        ` text=${kinds.textInsertions}/${kinds.insertedTextUnits}]`;
}

/**
 * P.3 WP1 §3.3: what one canonical transaction dispatch did.
 *
 * The four outcomes the directive distinguishes are all visible here without folding any of them into another:
 *
 *   - **applied** - `ok: true`, `canonicalAdvanced: true`, a new snapshot generation and a new projection;
 *   - **no-change** - `ok: true`, `canonicalAdvanced: false`, both generations unmoved and no projection rebuilt;
 *   - **refused** - `ok: false`, `canonicalAdvanced: false`, the origin snapshot preserved, the engine's own code in
 *     `engineCode`, and no fallback to native editing;
 *   - **applied with an unmappable selection** - `ok: true`, `canonicalAdvanced: true`, `code: 'selectionUnmappable'`,
 *     `selectionStatus: 'cleared'`;
 *   - **applied with a projection failure** - `canonicalAdvanced: true` together with `projectionFailed: true`, which is
 *     what keeps the accepted canonical result and the displayed state explicitly distinguished rather than silently
 *     rolling one back into the other.
 *
 * `code` is null when the refusal is the engine's rather than this layer's, exactly as `OpenOutcome` does: the engine's
 * own code and bounded findings carry it, and this layer does not invent a Playground label for a canonical decision.
 */
export interface TransactionOutcome {
    ok: boolean;
    /** The engine's outcome vocabulary: `applied` / `no-change` / `refused` / `invalid` / `snapshot-mismatch`. */
    status: string;
    /** True when an accepted result replaced the snapshot, whatever happened to the projection afterwards. */
    canonicalAdvanced: boolean;
    code: PlaygroundCode | null;
    /** The engine's own first finding code, or the empty string when this layer refused first. */
    engineCode: string;
    detail: string;
    findings: BoundedFinding[];
    commandsApplied: number;
    /** Mapping steps the post-transaction selection resolution consumed, or 0 when no mapping was applied. */
    mappingSteps: number;
    snapshotGeneration: number;
    projectionGeneration: number;
    /** `restored` / `cleared` / `preserved` / `unavailable`. */
    selectionStatus: string;
    projectionFailed: boolean;
    timing: TransactionTiming;
    /** WE-M1.5-B WP2: what the session's history did with this transaction (H-44: reported, never assumed). */
    history: TransactionHistoryRecord;
}

/**
 * WE-M1.5-B WP1: the history allowances and grouping policy a host may pass to one editing session.
 *
 * Every field is optional and inherits when unset, and the engine's own settings validation is the authority on the
 * ranges: an allowance outside the approved ceiling refuses the session rather than being clamped into it (H-46,
 * WE-M1.5-A-R1 WP1). A host may tighten the three retention allowances and the two grouping limits; it may not widen
 * either family past the ceiling the history layer publishes.
 */
export interface HistorySettings {
    limits?: Partial<HistoryLimitOverrides> | null;
    grouping?: Partial<HistoryGroupingOverrides> | null;
}

/**
 * WE-M1.5-B WP2: what one transaction's history record published.
 *
 * The record is the engine's own accounting, bounded for display the same way every other finding is. `recorded: false`
 * is an outcome rather than a fault: a refused or no-change transaction records nothing and leaves both branches exactly
 * as they were (H-30, H-31), and an oversized entry reports `history.entryOversized` while the forward edit still stands
 * (H-33).
 */
export interface TransactionHistoryRecord {
    recorded: boolean;
    /** Why nothing was recorded: `no-change`, `not-applied`, a refusal code, or the empty string. */
    reason: string;
    /** The group the entry joined, or the kind of the group it started. */
    groupKind: string;
    /** `stored` / `absent` / `rejected` for each side of the transaction (WE-M1.5-A-R1 WP3). */
    beforeSelectionStatus: string;
    afterSelectionStatus: string;
    truncated: boolean;
    retention: HistoryRetention;
    findings: BoundedFinding[];
}

/**
 * WE-M1.5-B WP4: the outcome of one session-level undo or redo.
 *
 * The five outcomes the directive asks to be reported apart are all visible here without any of them being folded into
 * another: `restored` adopted a state, `no-change` moved a branch without adopting one, `no-entry` found an empty branch,
 * `unavailable` found a branch whose anchor retention retired, and `refused` declined for a named reason and changed
 * nothing. The engine's own code accompanies a refusal; this layer never invents a Playground label for a canonical
 * decision (H-47, InteractionContract §10).
 */
export interface HistoryOutcome {
    ok: boolean;
    direction: 'undo' | 'redo';
    status: string;
    code: PlaygroundCode | null;
    /** The engine's own first finding code, or the empty string when this layer declined first. */
    engineCode: string;
    detail: string;
    findings: BoundedFinding[];
    /** True when the session adopted a different canonical snapshot. */
    canonicalAdvanced: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    /** `restored` / `cleared` / `preserved` / `unavailable`. */
    selectionStatus: string;
    projectionFailed: boolean;
    /** The group the operation adopted, as the engine's frozen summary. */
    group: HistoryGroupSummary | null;
    /** How many entries that group held. */
    entries: number;
    retention: HistoryRetention;
    truncated: boolean;
}

/**
 * WE-M1.5-B WP1/WP5: the scalar state of the history this session owns.
 *
 * `identity` is what makes cross-session isolation observable: two sessions hold two histories, and their activation
 * identities are minted from different history identities, so a guard from one is refused by the other as a session
 * mismatch rather than being silently accepted (H-56…H-59). Nothing here retains a snapshot or a selection.
 */
export interface HistorySummary {
    disposed: boolean;
    identity: string;
    activation: string | null;
    limits: HistoryLimits;
    retention: HistoryRetention;
    /** The retained groups, oldest first, as the engine's frozen summaries. */
    groups: readonly HistoryGroupSummary[];
    /**
     * WE-M1.5-B-R1 WP4: the empty string when the history chain is intact, and the fault that broke it otherwise.
     *
     * A history this session could not extend is never silently carried on: the guard is withdrawn so no later transaction
     * can splice a gap into a chain this layer cannot name, and what broke it stays readable here for as long as the session
     * lives.
     */
    fault: string;
    /**
     * WE-M1.5-B-R1 C01: whether this session would attempt a restoration at all.
     *
     * A chain this session could not extend still holds the groups it retained before the break, so `retention` and
     * `groups` alone would tell a host an undo is available when the session has already decided to refuse one. This is
     * the history's own availability, decided before the session's editing authorization is consulted, and it is the
     * answer `undo` and `redo` give with `status: 'unavailable'`.
     */
        available: boolean;
    /**
     * WE-M1.5-D-R1 F-D03: whether history retention has emptied the branch of the document *currently in force*.
     *
     * `retention.truncated` and `retention.retiredGroups` are lifetime telemetry: they describe every document this
     * history has ever held, and they are deliberately not rewound by a document replacement, because a reader who wants
     * to know whether this session has ever been under retention pressure needs them. Neither of them can answer the
     * question a host actually asks when it labels a branch, which is whether *this* document ever had a group retired.
     * A freshly opened or successfully replaced document therefore has an original empty branch even while the lifetime
     * flag still says `true` for the document it replaced.
     */
    documentTruncated: boolean;
    }

    /**
     * WE-M1.5-C WP3: whether this session would attempt an undo or a redo right now.
     *
     * Derived from the two authorities the session already holds - the history's own availability and branch shape, and the
     * editing authorization ladder `restore` runs - rather than from a second undo/redo stack this layer keeps. Both halves
     * are the same conditions in the same order, so a control reading this cannot disagree with what `undo` and `redo` would
     * answer. The branch counts are published so a host can tell "there is no entry" from "this session would not restore
     * one at all" instead of guessing which of the two a disabled control stands for.
     */
    export interface HistoryAvailability {
        disposed: boolean;
        /** The history's own availability: no recording fault, an activation in force, and the session alive. */
        historyAvailable: boolean;
        /** The session's authorization: a document in force, editing enabled, not suspended, no composition in flight. */
        authorized: boolean;
        undoGroups: number;
        redoGroups: number;
        undo: boolean;
        redo: boolean;
        /** The first rung of `restore`'s ladder that would decline, or the empty string when a restoration would run. */
        reason: string;
    }

/**
 * WE-M1.5-C WP0: which half of the session established an editing suspension.
 *
 * `'projection'` names a fault this layer entered on its own, which an automatic projection recovery may leave. `'host'`
 * names a suspension someone outside this layer asked for, which no recovery inside this layer is allowed to undo. The
 * type is exported for the editing host's own `suspendEditing` seam; it is a type-only import there, so no runtime cycle
 * is introduced between the session and the editing host.
 */
export type SuspensionOrigin = 'projection' | 'host';

/**
 * WE-M1.6-A (WP4): what a caller asserts about the document it is replacing.
 *
 * Both fields are opt-in, and that is deliberate: the accepted Playground opens documents without naming a prior state,
 * and its behaviour is regression-covered as it stands. A production host supplies both, which is what turns "the host
 * asked for a replacement" into "the host asked for a replacement of the document it saw" (HostIntegrationContract §4.1,
 * ImplementationPlan A-4).
 *
 * WE-M1.6-A-R1 (F-A01): the optionality is bounded rather than removed. A caller that supplies an authorization and
 * replaces a document that **is** in force is held to the accepted C02 contract: the token is mandatory, and discarding
 * work the host was never given requires the explicit `discardUnexportedEdits` declaration. A caller that supplies no
 * authorization at all — the accepted Playground, which has no notion of a change token — keeps the behaviour its
 * regression gates cover.
 */
export interface ReplacementAuthorization {
    /**
     * The change token the caller believes is in force, or null when it makes no expectation.
     *
     * Checked where the replacement commits rather than where it was requested, so a transfer that completed after the
     * document moved underneath it is refused instead of overwriting work the caller never saw.
     *
     * WE-M1.6-A-R1 (F-A01): while a document is in force, null and the empty string are refusals rather than bypasses.
     */
    expectedChangeToken: string | null;
    /** True when a payload identical to the document already in force must be refused rather than adopted. */
    requireDistinctDocument: boolean;
    /**
     * WE-M1.6-A (WP4) / corrected under WE-M1.6-A-R1 (F-A01): the caller's intentional discard authorization.
     *
     * The accepted C02 contract names this pair: ordinary replacement is refused whenever the document is dirty, which
     * includes edits the host exported but never persisted, and the host may proceed only by declaring the discard. It
     * is token-qualified because the token above is what identifies the state being discarded — declaring discard
     * against a token that is not current is a stale-token refusal, never a licence.
     */
    discardUnexportedEdits: boolean;
}

/**
 * WE-M1.6-A (WP4): the kinds of state change this session reports to its host.
 *
 * Deliberately *not* the same thing as a history-availability notification: `setHistoryObserver` reports what the Undo/Redo
 * controls can do, which moves for reasons that have nothing to do with the document (authorization, suspension, a
 * recording fault). A commit record says what happened to the document or its presentation, which is what a host needs
 * in order to decide whether it has anything to persist (HostIntegrationContract §4.1).
 */
export type CommitKind = 'replaced' | 'commit' | 'restored' | 'projection';

/** One state change, reported with the identity it produced. Every field is a scalar, so it can cross an interop boundary. */
export interface CommitRecord {
    kind: CommitKind;
    /** The change token now in force, or the empty string when the document itself did not change. */
    changeToken: string;
    snapshotGeneration: number;
    projectionGeneration: number;
}

export class EditorSession {
    private readonly engine: EngineModule;
    private readonly allowances: PresentationAllowances;
    private readonly renderer: FlowRenderer;
    private readonly diagnostics: DiagnosticsCollector;
    /**
     * WE-M1.4-P.4.3 §3 and §6: the bounded interaction stage collector.
     *
     * Owned by the session because the session is what dispatches interactions, and because disposal has to release it:
     * a detached Playground that kept its samples would be unbounded retention of performance data. It holds only scalars,
     * so it is an inspector over the interactions this session has dispatched and not a history of the document - it cannot
     * say what the document was before an edit, and nothing here makes it able to.
     */
    private readonly performance: PerformanceCollector;
    /**
     * P.2b: the coordinate bridge belongs to the session, not to the caller. It is constructed with the session's
     * own fault-free effective allowance record, which is the only configuration it will consume (C03), and it
     * owns one coordinate index per projection generation so the aggregate index accounting (C01) has a single
     * owner across the whole projection.
     */
    private readonly bridge: CoordinateBridge;

    /**
     * P.4.2a: the browser-local visual navigation mechanism.
     *
     * Owned by the session because the state it holds - the preferred horizontal caret position - is qualified by the
     * snapshot and projection generations this session is presenting, and because the occasions that invalidate it
     * (canonical mutation, document replacement, projection replacement, layout change, loss of ownership, disposal) are
     * all session events. It holds no snapshot, no projection and no DOM reference, so releasing it is a matter of
     * dropping five numbers rather than running a release protocol.
     */
    private readonly navigator: VisualNavigator;

    /**
     * P.2c WP2: the canonical selection owner. The session owns it, so there is exactly one authoritative interaction
     * selection per browser session, qualified by the snapshot and projection generations this session is presenting.
     */
    private readonly selection: SelectionController;

    /**
     * P.3 WP1: the controlled editing host.
     *
     * Owned by the session for the same reason the selection controller is: there must be exactly one set of editing
     * listeners and exactly one intent slot per browser session, so a second caller attaching its own handlers cannot
     * produce a second dispatch path (directive §9.4). The host is constructed with the session's own seams, so no
     * snapshot and no engine handle is handed out through it.
     */
    private readonly editingHost: EditingHost;

    /**
     * P.3 WP4/WP5: the inline formatting command layer.
     *
     * Owned by the session for the same reason as the other two controllers: the toolbar command target must be a single
     * bounded piece of state per browser session, so two callers cannot each retain a stale target and dispatch against
     * it (directive §7.2). Like the others it is constructed with session-owned seams, so no engine handle and no
     * retained snapshot reference crosses into it.
     */
    private readonly formatting: FormattingController;

    /**
     * P.3 WP6: the basic clipboard layer.
     *
     * Copy, cut and paste are handled here and nowhere else, because directive §2.2 makes the clipboard events the
     * primary authority for those intents. The controller shares this session's intent slot with the editing host
     * rather than keeping its own, which is what stops a dispatched paste or cut from being re-dispatched by the
     * browser's follow-on `beforeinput` and `input` events (directive §8.3, §9.4).
     */
    private readonly clipboard: ClipboardController;

    /**
     * WE-M1.5-B WP1: the one bounded snapshot history this editing session owns.
     *
     * It is created with the session and disposed with it, so there is exactly one history per editing session and no
     * global undo stack anywhere in the browser layer (H-51, H-54, ADR-013). It is not a second document state owner:
     * it holds references to the snapshots the engine published, and the session's own `snapshot` field stays the single
     * authority on what the page is presenting. The history is opened before any collaborator is constructed, so a host
     * that supplies an allowance outside the approved ceiling gets a refusal at construction rather than a session that
     * half-integrates history.
     */
    private readonly history: History;

    /**
     * The host's DOM insertion for a projection this session created. The session never touches the page itself, so a
     * controlled projection recovery has to ask the host to place the root it just made; without that, the recovered
     * projection is off-page and every coordinate in it is refused as outside the projected root.
     */
    private painter: ((root: HTMLElement | null) => void) | null = null;

    /**
     * WE-M1.5-C WP3: the host's Undo/Redo availability observer. The session is the only thing that owns the history,
     * so it is the only thing allowed to say whether a restoration is available; the host is told rather than asked to
     * work it out, which is what keeps a Playground toolbar from becoming a second stack.
     */
    private historyObserver: ((availability: HistoryAvailability) => void) | null = null;

    private snapshot: Snapshot | null = null;
    private snapshotGeneration = 0;
    private initialized = false;
    private disposed = false;

    /**
     * P.3 WP1: whether this session presents its projection as a controlled editing host.
     *
     * `contenteditable` is an input mechanism, not document authority (directive §3.1): enabling it lets the browser
     * observe the user's gesture, and every mutation still goes through one canonical transaction dispatch. It is off
     * unless a caller turns it on, so the read-only posture P.1 established stays the default and a Playground that
     * never enables it behaves exactly as it did.
     */
    private editing = false;
    /**
     * The safe non-editable state directive §3.3 requires after an applied result could not be projected: editing stops
     * against a projection this session no longer has, and stays stopped until a projection succeeds. The accepted
     * canonical result is not rolled back to get there.
     */
    private editingSuspended = false;
    /**
     * F-P3-08: this session's own record of the toolbar command target it captured, qualified by both generations.
     *
     * The formatting layer keeps a target for the control that captured it; the dispatcher needs an independent record
     * so a request claiming command-target authority can be checked against this session rather than against the caller.
     * It is bounded at one entry, and it is released on dispatch, cancellation, document replacement and disposal.
     */
    private commandTarget: {
        selection: CanonicalSelection;
        snapshotGeneration: number;
        projectionGeneration: number;
    } | null = null;
    /**
     * WE-M1.4-P.4.2b: this session's own record of the composition it started, bounded at one entry.
     *
     * The editing host holds the composition session itself - the listeners are its state - but the dispatcher has to be
     * able to check a request claiming composition authority against something this session holds, exactly as F-P3-08
     * requires of a request claiming a command target. The record is not a second selection authority: it names the
     * composition's identity and the generations it was started against, and the selection the commit acts on is the
     * single one the selection controller owns. It is released on commit, on cancellation, on document replacement,
     * on projection replacement, when editing is withdrawn, and on disposal.
     */
    private compositionRecord: {
        id: number;
        snapshotGeneration: number;
        projectionGeneration: number;
    } | null = null;
    /**
     * The session-local counter behind `splitBlock.newId` (Architecture Q-P06, contract §7). Deterministic, bounded and
     * collision-checked against the current snapshot through the published identity query; no random or timestamp-derived
     * authored identity is produced anywhere in this layer.
     */
    private identitySequence = 0;

    /**
     * WE-M1.5-B WP2: this session's own record of the activation it believes the history currently holds.
     *
     * The accepted history contract makes that activation a required guard on `recordTransaction`, `undo` and `redo`
     * (H-62), and the guard has to be held by the caller rather than read out of the history at the point of use: a
     * session that re-read the current activation immediately before recording could never report the desynchronisation
     * the guard exists to catch. The session therefore updates this field only at the points where it knows an adoption
     * happened - an activation, a committed record, a restoration - and leaves it untouched when the history refused.
     */
    private historyActivation: string | null = null;
    /**
     * WE-M1.5-B WP3: when this session last accepted a transaction, on the same monotonic clock the stage spans use.
     *
     * The grouping policy's inactivity boundary is decided from the interval the *session* measured, because the engine
     * reads no clock of its own (AD-10). Null means the session has activated a state but accepted no transaction into it
     * yet, which is the first transaction of a group rather than an inactive one.
     */
    private historyLastTransactionAt: number | null = null;
    /**
     * WE-M1.5-B-R1 WP1: the caret the last applied transaction left behind, and the kind of group it belonged to.
     *
     * Coalescing an edit into the open group is a claim that the user is still doing the same continuous thing, and the
     * interval and the group kind alone do not establish that: they say nothing about where the caret is. The session
     * therefore checks that a coalescible transaction starts from the caret the previous one ended at before it lets the
     * entry join a running group. A caret that moved somewhere else interrupts the group even when no boundary notification
     * reached this layer, which is what keeps the boundary rule from depending on every caller remembering to report it.
     * The caret is compared by structural location and offset rather than by snapshot identity, because consecutive
     * transactions name consecutive snapshots of the same document.
     */
    private historyLastCaret: DocumentSelection | null = null;
    private historyLastGroupKind = '';
    /**
     * WE-M1.5-B-R1 WP4: a history this session could not extend, as distinct from a history that declined to record.
     *
     * Every other non-recording outcome in this layer is a typed answer the history itself gave. A throw out of the
     * recording seam is not an answer, it is the chain being broken, and continuing to append to a chain this layer cannot
     * account for would present the user with an undo history that silently skips what happened. The guard is withdrawn
     * so the accepted history refuses every later record as origin-stale instead, and the fault is published.
     */
    private historyFault = '';
    /**
     * WE-M1.5-D-R1 F-D03: the lifetime retirement counters as they stood when the current document's activation was
     * established.
     *
     * The history's own counters are cumulative over the life of the history, and `activate` clears the branches without
     * rewinding them, so the only way to say "this document was truncated" rather than "some document in this session's
     * life was truncated" is to remember where the counters stood for the document now in force and compare. Two scalars
     * are kept rather than a copy of the retention record, and nothing about the document's states is retained for the
     * sake of the diagnostic.
     */
    private historyDocumentRetiredGroups = 0;
    private historyDocumentOversizedEntries = 0;
    /**
     * WE-M1.5-B-R1 WP4: whether a session update is in progress.
     *
     * A transaction dispatch and a history restoration both replace the snapshot, the projection, the selection and the
     * history guard as one sequence. A host callback that runs inside that sequence - the painter being the obvious one -
     * and dispatches a transaction or drives an undo re-enters the sequence with half of it applied, and the outer update
     * then finishes over state it no longer holds. The flag is what makes that nested call a refusal rather than a second
     * owner of the same update.
     */
    private sessionUpdating = false;
    /**
     * WE-M1.5-B-R1 C03: the projection root this session last published to its host.
     *
     * The session hands a root to the host through `open`'s outcome or through the painter, and the host decides where it
     * goes on the page; this layer keeps no other reference to the displayed surface. When a presentation boundary fails
     * and no replacement root can be put in its place, this is the only handle this layer has on the surface that has to
     * stop accepting input.
     */
    private publishedRoot: HTMLElement | null = null;

    /**
     * WE-M1.5-C WP0: which half of the session established the editing suspension currently in force, or `''` when none
     * is.
     *
     * A suspension a projection fault established is liftable by a successful projection recovery; one a host asked for
     * is not, because undoing it would be this layer making an editing decision that belongs to someone else. The origin
     * is recorded once, by whoever establishes the suspension, and a later `suspendEditing` call arriving behind an
     * existing one never rewrites it - so a projection fault arriving behind a host suspension cannot smuggle that
     * suspension into being liftable.
     */
    private suspensionOrigin: SuspensionOrigin | '' = '';

    /**
     * WE-M1.6-A WP4: the identity prefix for this session's change tokens.
     *
     * A token from one adapter instance can never validate against another's, so a stale token carried over from a
     * replaced instance is refused on its face rather than being compared against a counter that happens to agree.
     */
    private instanceToken = '';
    private changeTokens: ChangeTokenMinter = null as unknown as ChangeTokenMinter;
    /**
     * WE-M1.6-A WP4: what this session knows about its document's safety, as committed / exported / persisted.
     *
     * The three facts are kept apart because a host that has handed bytes out has not stored them, and a document whose
     * bytes were stored is not dirty. Nothing in this layer can move the persisted fact: only a host acknowledgment can,
     * which is what stops an export from clearing the dirty state (ImplementationPlan A-11).
     */
    private readonly safety = new DocumentSafetyState();
    /**
     * WE-M1.6-A WP4: the integrity digest of the payload that established the document currently in force.
     *
     * Held so an identical-replacement check can be answered without re-serializing the document, and taken over the
     * payload rather than over a re-serialization of it, so a byte-for-byte identical payload and a text payload that
     * decodes to the same document both compare equal to the state they established.
     *
     * WE-M1.6-A-R1 targeted closure (C01): this is the digest of the payload that *arrived*, not of the document that
     * resulted, so it answers the duplicate-request question only while nothing has been committed against the document
     * since it arrived. The other half of the identity question is answered at the boundary itself.
     */
    private documentDigest = '';
    /**
     * WE-M1.6-A WP4: the host's observer of this session's state changes.
     *
     * Registered the way the projection painter is, by the host that owns the editor, and called only where a change
     * actually committed: a refusal moves nothing and therefore reports nothing.
     */
    private commitObserver: ((record: CommitRecord) => void) | null = null;

    /**
     * The engine is injected rather than imported, so the host, the browser layer and the Playground all name the
     * same resolved module URL and therefore share one module instance (Q-P05).
     */
    constructor(engine: EngineModule, allowances?: Partial<PresentationAllowances> | null,
        history?: HistorySettings | null) {
        if (!isEngineModule(engine)) {
            throw new TypeError('the injected module is not the published engine module');
        }
        const resolved = allowancesOf(allowances ?? null);
        if (resolved.faults.length > 0) {
            throw new TypeError(
                'invalid presentation allowance: ' + resolved.faults.join('; '));
        }
        this.engine = engine;
        this.allowances = resolved.allowances;
        // WE-M1.6-A WP4: one token mint per session, prefixed so tokens from different instances cannot be confused. The
        // prefix comes from the shared instance sequence in ./identity, which is also where an adapter derives its root
        // claim, so the two identities for one editor are the same identity.
        this.instanceToken = nextInstanceToken();
        this.changeTokens = new ChangeTokenMinter(this.instanceToken);
        // WE-M1.5-B WP1: one history per editing session, opened from the host's tightened allowances and nothing else.
        // The engine's own settings validation decides what an approved allowance is, so this layer does not restate the
        // ceilings and cannot be talked into widening one; a refusal names the allowance the host got wrong.
        const settings = history ?? null;
        const opened = engine.createHistory({
            limits: settings === null || settings.limits === undefined ? null : settings.limits,
            grouping: settings === null || settings.grouping === undefined ? null : settings.grouping,
        });
        if (!opened.ok || opened.history === null) {
            throw new TypeError('invalid history settings: ' + opened.diagnostics.map((finding) =>
                finding.code + ': ' + finding.message).join('; '));
        }
        this.history = opened.history;
        // The collector is built after the allowances are resolved, so an override bounds diagnostic retention and
        // payload size as well as projection size.
        this.diagnostics = new DiagnosticsCollector(this.allowances);
        // WE-M1.4-P.4.3 §6: the same resolved record bounds the performance window, so a development host that narrows
        // `maxPerformanceSamples` narrows one inspector and nothing else.
        this.performance = new PerformanceCollector(this.allowances);
        this.renderer = new FlowRenderer(this.allowances);
        this.bridge = new CoordinateBridge(this.engine, this.renderer, this.allowances);
        // P.4.2a: the browser-local visual navigation mechanism. It is given the same resolved allowance record the
        // bridge and renderer enforce, so a navigation gate cannot be widened for one layer and not another, and it is
        // given the session as its context: the navigator may ask who owns a node and where the projected root is, and
        // may not ask for a provenance record, a snapshot handle or an index.
        this.navigator = new VisualNavigator(this.engine, {
            snapshot: () => this.snapshot,
            snapshotGeneration: () => this.snapshotGeneration,
            projectionGeneration: () => this.renderer.projectionId(),
            projectedRoot: () => this.projectedRoot(),
            nodeOwnershipOf: (node) => this.nodeOwnershipOf(node),
            mapDomPosition: (node, domOffset, affinity) =>
                this.domPositionForSelection(node, domOffset, affinity),
            mapLogicalPosition: (container, offset, affinity) =>
                this.logicalPositionForSelection(container, offset, affinity),
        }, this.allowances);
        this.selection = new SelectionController(this.engine, {
            snapshot: () => this.snapshot,
            snapshotGeneration: () => this.snapshotGeneration,
            projectionGeneration: () => this.renderer.projectionId(),
            ownershipOf: (node) => this.renderer.provenanceOf(node) !== null
                ? 'owned'
                : this.renderer.wasEverStamped(node) ? 'stale' : 'foreign',
            mapDomPosition: (node, domOffset, affinity) =>
                this.domPositionForSelection(node, domOffset, affinity),
            mapLogicalPosition: (container, offset, affinity) =>
                this.logicalPositionForSelection(container, offset, affinity),
            recoverProjection: () => this.recoverProjection(),
            // WE-M1.5-B-R1 WP1: the session's half of the caret boundary. The selection controller is the only layer that
            // sees a native keydown or a native selection change, and the session is the only layer that owns a history
            // group, so the controller reports the boundary and the session closes the group. Both probe-driven and
            // event-driven interactions arrive through this one seam, which is what keeps them from diverging.
            caretBoundary: (kind) => this.caretBoundary(kind),
        }, this.navigator);
        this.editingHost = new EditingHost(this.engine, {
            snapshot: () => this.snapshot,
            snapshotGeneration: () => this.snapshotGeneration,
            projectionGeneration: () => this.renderer.projectionId(),
            isEditing: () => this.isEditing(),
            nodeOwnership: (node) => node instanceof Node && this.renderer.provenanceOf(node) !== null ? 'owned' : 'foreign',
            establishCaret: (event) => this.selection.establishCaret(event),
            currentSelection: () => this.selection.currentSelection(),
            transact: (request) => this.transact(request),
            // WE-M1.5-C WP1: the keyboard's undo/redo intents run through the same two operations the toolbar and the
            // session API use, with the whole authorization ladder in front of them. One route per direction, so a
            // shortcut cannot become a second, weaker history than the one `undo`/`redo` publish.
            historyRestore: (direction) => direction === 'redo' ? this.redo() : this.undo(),
            recoverProjection: () => this.recoverProjection(),
            suspendEditing: (reason) => this.suspendEditing(reason, 'projection'),
            authorNewId: () => this.authorNewId(),
            record: (code, detail) => this.diagnostics.record('editing', code, detail,
                this.snapshotGeneration, this.renderer.projectionId()),
            // WE-M1.4-P.4.2b: the composition seams. `beginComposition` and `endComposition` are the session's half of the
            // one composition this session may hold, so the dispatcher can check a commit against a record it owns rather
            // than against the host's assertion. `compositionTextUnits` hands the host the reviewed allowance rather than
            // a figure of its own, and `setCompositionContext` tells the selection controller that the composition - not
            // the browser's caret inside the composing text - owns the selection for the duration.
            beginComposition: (id) => this.beginComposition(id),
            endComposition: () => this.endComposition(),
            compositionTextUnits: () => this.allowances.maxCompositionTextUnits,
            setCompositionContext: (active) => this.selection.setCompositionContext(active),
            restoreSelection: () => this.restoreAndVerifyNativeSelection(),
        });
        this.formatting = new FormattingController({
            snapshot: () => this.snapshot,
            snapshotGeneration: () => this.snapshotGeneration,
            projectionGeneration: () => this.renderer.projectionId(),
            maxProjectedNodes: () => this.allowances.maxProjectedNodes,
            currentSelection: () => this.selection.currentSelection(),
            selectRange: (snapshot, selection, options) => this.engine.selectRange(snapshot, selection, options),
            transact: (request) => this.transact(request),
            record: (code, detail) => this.diagnostics.record('formatting', code, detail,
                this.snapshotGeneration, this.renderer.projectionId()),
        });
        this.clipboard = new ClipboardController({
            snapshotGeneration: () => this.snapshotGeneration,
            projectionGeneration: () => this.renderer.projectionId(),
            maxProjectedNodes: () => this.allowances.maxProjectedNodes,
            isEditing: () => this.isEditing(),
            currentSelection: () => this.selection.currentSelection(),
            establishCaret: (event) => this.selection.establishCaret(event),
            selectRange: (selection) => this.snapshot === null
                ? null
                : this.engine.selectRange(this.snapshot, { anchor: selection.anchor, focus: selection.focus },
                    inspectionOptions(this.allowances.maxProjectedNodes)),
            inlineContent: (address) => this.snapshot === null
                ? null
                : this.snapshot.inlineContentOf(address),
            transact: (request) => this.transact(request),
            isDuplicateIntent: (gesture) => this.editingHost.isDuplicateIntent(gesture),
            recordIntent: (gesture, transaction) => this.editingHost.recordIntent(gesture, transaction),
            record: (code, detail) => this.diagnostics.record('clipboard', code, detail,
                this.snapshotGeneration, this.renderer.projectionId()),
        });
    }

    /**
     * The presentation allowances this session enforces.
     *
     * Published read-only so a host can show what it is enforcing and size its own display work to the same
     * allowance, without being able to widen anything.
     */
    presentationAllowances(): PresentationAllowances {
        return this.allowances;
    }

    /**
     * WE-M1.6-A WP4: the change token for the document state this session currently has in force.
     *
     * Published as a scalar string, never as the mint or the safety record: a host can echo a token back to authorize a
     * replacement or an export, and it cannot read or move this layer's state through it. The empty string means no
     * document state has been committed yet.
     */
    changeToken(): string {
        return this.safety.snapshot().currentToken;
    }

    /**
     * This instance's identity. An adapter derives its root claim from the same value, so the root a browser owns and the
     * tokens it mints name the same editor.
     */
    instanceTokenOf(): string {
        return this.instanceToken;
    }

    /**
     * WE-M1.6-A WP4: the committed / exported / persisted distinction, as scalars.
     *
     * A host reading this can tell that it has bytes it has not stored apart from having no bytes at all, which is the
     * difference between "save your work" and "you have nothing unsaved". The persisted token moves only when a host
     * acknowledges storing the bytes, so this layer can never report a document clean on the strength of an export.
     */
    documentSafety(): DocumentSafetySnapshot {
        return this.safety.snapshot();
    }

    /**
     * WE-M1.6-A WP4: register the host's observer of this session's committed state changes.
     *
     * Called where a change actually committed - a document replacement, an applied transaction, a restoration, a
     * re-projection - and never for a refusal, because a refusal left nothing to report. The record carries the change
     * token the commit produced, which is what a later host notification can identify.
     */
    setCommitObserver(observer: (record: CommitRecord) => void): void {
        this.commitObserver = observer;
    }

    /**
     * WE-M1.6-A WP4: credit a host with having stored the canonical bytes of the state it names.
     *
     * Only a host acknowledgment reaches this method, which is what keeps an export from quietly clearing the dirty
     * state. A token that does not parse against this session's mint, or that names a state other than the one in force,
     * is declined: accepting it would report a document clean on the strength of bytes this layer cannot describe.
     *
     * WE-M1.6-A-R1 (F-A03): a state whose bytes were handed out only through the recovery path is declined here as
     * well, and an acknowledgment of a state older than the one already confirmed stored is declined rather than
     * allowed to move the record backwards. Both refusals are reported to the caller rather than absorbed.
     */
    notePersisted(changeToken: string, receiverBytes = -1, receiverDigest = ''): boolean {
        const parsed = this.changeTokens.parse(changeToken);
        const current = this.safety.snapshot();
        if (parsed === null || current.currentToken === '' || parsed.value !== current.currentToken) {
            this.diagnostics.record('identity', 'staleExpectedToken',
                'a persistence acknowledgment named ' + (changeToken === '' ? 'no state' : changeToken) +
                ' while ' + (current.currentToken === '' ? 'no state' : current.currentToken) + ' is in force',
                this.snapshotGeneration, this.renderer.projectionId());
            return false;
        }
        if (!this.safety.notePersist(parsed, receiverBytes, receiverDigest)) {
            this.diagnostics.record('identity', 'staleExpectedToken',
                'the state named by ' + changeToken + ' is not one this session can credit as stored',
                this.snapshotGeneration, this.renderer.projectionId());
            return false;
        }
        return true;
    }

    /**
     * WE-M1.6-A WP3: record that the canonical bytes of the state named by `changeToken` were handed to the host.
     *
     * The token is the one captured when the export began, not the one in force now: if the person kept editing while
     * the export was in flight, the bytes describe the older state and the record says so rather than crediting the
     * newest state with an export it never produced.
     *
     * WE-M1.6-A-R1 (F-A03): `recoveryOnly` carries the second boundary across this seam, so the session knows that the
     * bytes it handed out were recovery bytes. A recovery export is not ordinary persistence, and this is what stops a
     * later host acknowledgment from treating it as such.
     */
    noteExported(changeToken: string, recoveryOnly = false, exportBytes = -1, exportDigest = ''): boolean {
        const parsed = this.changeTokens.parse(changeToken);
        if (parsed === null) {
            return false;
        }
        this.safety.noteExport(parsed, recoveryOnly, exportBytes, exportDigest);
        return true;
    }

    /**
     * WE-M1.6-A WP4: publish one committed state change.
     *
     * The token is minted by the caller at the commit itself, so the record a host receives names the state that is now
     * in force rather than a state the caller hoped for. A refusal never reaches here.
     */
    private noteCommit(kind: CommitKind, token: ChangeToken | null): void {
        if (token !== null) {
            // WE-M1.6-A-R1 targeted closure (C02): the kind crosses this seam because the safety record has to know
            // whether this commit established a document or disturbed the one already established.
            this.safety.noteCommit(token, kind);
        }
        if (this.commitObserver === null) {
            return;
        }
        this.commitObserver({
            kind,
            changeToken: token === null ? '' : token.value,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
        });
    }

    /**
     * Put the session into its empty live state.
     *
     * Initialization deliberately does not create a document. A session with no snapshot is a distinct state from a
     * session holding an empty document, and the host needs to be able to tell them apart.
     */
    initialize(): void {
        if (this.initialized || this.disposed) {
            return;
        }
        this.initialized = true;
        this.diagnostics.record('session-initialize', null, 'session initialized with no document', 0, 0);
    }

    /**
     * Open a canonical DJSON document, replacing whatever the session holds.
     *
     * One path serves both the first open and every later replacement, so a replacement cannot drift from an
     * initialization. A refused open leaves the current snapshot, the current projection and both generations
     * exactly as they were: the session is never left holding a half-loaded document.
     */
    open(input: string | Uint8Array, authorization?: ReplacementAuthorization | null): OpenOutcome {
        // WE-M1.5-B-R1 C02: a replacement commits the snapshot, the projection, the selection, the composition and the
        // history activation as one sequence. A host callback that runs partway through an update and opens a document
        // would commit its own replacement and then be overwritten by the outer update's, so the replacement is refused
        // with the code that names it rather than becoming a second owner of the same update.
        if (this.sessionUpdating) {
            this.diagnostics.record('open', 'reentrant',
                'a document was opened while this session was still completing another update',
                this.snapshotGeneration, this.renderer.projectionId());
            return this.refuse('reentrant',
                'this session is still completing another update, so a document replacement is refused', null, null);
        }
        // WE-M1.5-B-R1 C02: the replacement owns the guard for its whole commit, so a host callback running inside it
        // cannot start a second one. The `finally` is what stops a fault partway through a commit from leaving the session
        // permanently unable to open a document.
        this.sessionUpdating = true;
        try {
            return this.openLocked(input, authorization ?? null);
        } finally {
            this.sessionUpdating = false;
            // WE-M1.5-C WP3: a document replacement - and a refused one - is an occasion the directive lists, because
            // establishing a new document empties both branches and a refusal leaves them exactly where they were.
            this.notifyHistory();
        }
    }

    /** WE-M1.5-B-R1 C02: the replacement itself, once the session has established it may run one. */
    private openLocked(input: string | Uint8Array, authorization: ReplacementAuthorization | null): OpenOutcome {
        if (this.disposed) {
            return this.refuse('sessionDisposed', 'the session has been disposed', null, null);
        }

        // WE-M1.6-A WP4: the replacement authorization is checked here, inside the session's own update guard, rather
        // than at the point where the caller asked for the replacement. A document transfer can complete long after the
        // request that started it, and the question "is this still the document the caller meant to replace?" has to be
        // answered against the state in force when the replacement commits. Nothing can interleave between this check
        // and the adoption below: the guard above refuses a nested replacement, and this layer runs on one thread, so
        // the check and the commit are one indivisible sequence (HostIntegrationContract §4.1).
        //
        // WE-M1.6-A-R1 (F-A01): the accepted C02 contract is enforced at this boundary rather than offered by it. The
        // gates run in the order the contract states them, and each one refuses without touching the snapshot, the
        // projection, the selection, the composition, the history or either generation.
        if (authorization !== null) {
            const safety = this.safety.snapshot();
            const inForce = safety.currentToken !== '';
            const expected = authorization.expectedChangeToken;

            if (inForce) {
                // A replacement of a document that is in force has to name it. An earlier revision let a null or empty
                // token through, which made the whole protection opt-out-able by the caller who simply omitted it: the
                // production path could reach this boundary with no expectation at all and still overwrite a document
                // the person was looking at (CP0-R1 targeted closure C02).
                if (expected === null || expected === '') {
                    this.diagnostics.record('open', 'replacementUnauthorized',
                        'a replacement of the document in force was supplied without an expected change token',
                        this.snapshotGeneration, this.renderer.projectionId());
                    return this.refuse('replacementUnauthorized',
                        'a document replacement must name the document state it replaces', null, null);
                }
                if (!this.safety.isCurrentToken(expected)) {
                    this.diagnostics.record('open', 'staleExpectedToken',
                        'the replacement expected ' + expected + ' while ' +
                        (safety.currentToken === '' ? 'no state' : safety.currentToken) +
                        ' is in force',
                        this.snapshotGeneration, this.renderer.projectionId());
                    return this.refuse('staleExpectedToken',
                        'the document this caller expected to replace is no longer the one in force', null, null);
                }
            }

            // WE-M1.6-A-R1 targeted closure (C01): "is this the document already in force?" is a question about the
            // document, not about the bytes that first arrived for it. The earlier revision compared the incoming payload
            // with the digest taken at open time, so a document the person had since edited still looked unchanged: an
            // intentional reload of the original payload was refused as a no-op, and a payload that merely differed from
            // the canonical form of the document in force was let through as though it were a change.
            //
            // Two facts are sufficient to call a replacement a no-op, and neither is cached across commits: the payload
            // is byte-for-byte the payload that established this document while nothing has been committed against it
            // since, or the payload is the canonical serialization of the document now in force. Where neither can be
            // established - a document this layer cannot serialize - the boundary declines to claim identity and the
            // discard gate decides. The serialization is taken here, at the replacement boundary, and never per keystroke.
            if (authorization.requireDistinctDocument) {
                const incoming = digestOf(input);
                // The payload is byte-for-byte the one that established this document, and nothing has been committed
                // against that document since it arrived. This is the accidental duplicate request.
                const sameAsEstablishingPayload = this.documentDigest !== ''
                    && !safety.editedSinceLoad && incoming === this.documentDigest;
                // The payload is the canonical serialization of the document now in force. This is the actual no-op
                // replacement, including one whose bytes came back from an export of the document already on screen.
                const canonical = this.canonicalOfDocumentInForce();
                const sameAsDocumentInForce = canonical !== null && incoming === digestOf(canonical);

                if (sameAsEstablishingPayload || sameAsDocumentInForce) {
                    // Replacing the document with itself would discard the edits the person has made to it since it was
                    // loaded, which is exactly the loss the identical-replacement protection exists for. The refusal leaves
                    // the current document, selection and history untouched.
                    //
                    // WE-M1.6-A-R1 (F-A01): this gate runs ahead of the discard gate on purpose. A payload that is the
                    // document already in force is a no-op the caller did not need to authorize, and reporting it as a
                    // discard the caller failed to declare would describe a loss that cannot happen. The two facts stay
                    // distinguishable in the code (ImplementationPlan A-4).
                    this.diagnostics.record('open', 'identicalReplacement',
                        'the supplied payload is identical to the document in force',
                        this.snapshotGeneration, this.renderer.projectionId());
                    return this.refuse('identicalReplacement',
                        'the document supplied is the document already in force', null, null);
                }
            }

            // WE-M1.6-A-R1 (F-A01): the discard gate. The accepted contract refuses ordinary replacement whenever the
            // document is **dirty** — the state in force is not the state the host last confirmed it stored — and that
            // condition already covers both kinds of work at risk: edits the host exported but never persisted, and edits
            // it was never even handed the bytes of, since any edit mints a token behind the persisted one. `unexported
            // EditsExist` is published separately because it answers a different question (has anything been handed out
            // at all); gating on it as well would refuse a document the host has stored but simply never re-exported.
            if (inForce && safety.dirty && !authorization.discardUnexportedEdits) {
                this.diagnostics.record('open', 'discardUnauthorized',
                    'the document in force holds unsaved edits and the caller did not declare the discard',
                    this.snapshotGeneration, this.renderer.projectionId());
                return this.refuse('discardUnauthorized',
                    'the document in force holds edits the caller has not authorized discarding', null, null);
            }
        }

        // Allowance F07.1: the size gate runs before any decode or parse, so an oversized import is refused without
        // first allocating a parsed copy of itself.
        const bytes = typeof input === 'string' ? utf8Length(input) : input.byteLength;
        if (bytes > this.allowances.maxImportBytes) {
            this.diagnostics.record('open', 'oversizeImport',
                bytes + ' bytes exceed the import allowance of ' + this.allowances.maxImportBytes,
                this.snapshotGeneration, this.renderer.projectionId());
            return this.refuse('oversizeImport',
                bytes + ' bytes exceed the import allowance of ' + this.allowances.maxImportBytes,
                null, null);
        }

        const loaded = this.engine.loadDocument(input, null);
        if (!loaded.accepted || loaded.document === null) {
            const findings = this.bound(loaded.diagnostics);
            this.diagnostics.record('open', 'documentRefused',
                'classification ' + loaded.classification + ': ' + findings.map((f) => f.code).join(', '),
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: false,
                classification: loaded.classification,
                code: 'documentRefused',
                findings,
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                nodeCount: loaded.nodeCount,
                render: null,
            };
        }

        const created: SnapshotResult = this.engine.createSnapshot(loaded.document, null);
        if (!created.ok || created.snapshot === null) {
            const findings = this.bound(created.diagnostics);
            this.diagnostics.record('open', 'documentRefused',
                'the accepted document could not be published as a snapshot',
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: false,
                classification: 'snapshot',
                code: 'documentRefused',
                findings,
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                nodeCount: loaded.nodeCount,
                render: null,
            };
        }

        // R1 F03: prepare, then commit. The candidate snapshot is projected *before* anything about the session changes,
        // so a presentation refusal cannot adopt a document it has decided not to show, and it cannot disturb the
        // projection that is already in force. There is no rollback path because nothing is adopted speculatively.
        // R1-02: the observer of the projection in force stays attached for the whole preparation window. The candidate
        // root is built off-page, so the session's own authorized writes cannot reach that observer, and a refused
        // replacement leaves the active projection, its observer and the caller's valid selection exactly as they were.
        const render = this.renderer.render(created.snapshot);
        if (!render.ok) {
            // Nothing moved: the owned snapshot, its generation, the projection generation, the projected root and
            // every DOM handle the caller holds are exactly as they were. Only a bounded refusal diagnostic is
            // published, and the candidate snapshot is left for the caller to release.
            this.diagnostics.record('open', render.faults[0].code, render.faults[0].detail,
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: false,
                classification: 'playground',
                code: render.faults[0].code,
                findings: [],
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                nodeCount: loaded.nodeCount,
                render: null,
            };
        }

        // Commit. The validated candidate snapshot and its completed projection are adopted together, in one step, so
        // there is no interval in which the session holds a document the page is not showing. The coordinate index
        // for the new projection is built as part of the same commit; if it is refused, the projection is still
        // adopted and still readable, and only coordinate conversion reports the refusal (P.2b section 8).
        // P.2c WP2 (plan §2.3): the selection belonging to the superseded snapshot is released *before* the new
        // generation is published, so there is no interval in which the controller holds a selection that belongs to a
        // document the session no longer has. A refused open never reaches here, which is what preserves the caller's
        // current valid selection across a refused replacement.
        // F-P3-07 review confirmation: a replacement invalidates a toolbar control's retained target, it does not
        // downgrade the control's next request into one that never captured a target. The retirement therefore leaves
        // the bounded one-request fact behind, so the request is refused instead of formatting whatever selection the
        // new document happens to have in force.
        this.formatting.invalidateTarget();
        this.selection.release();
        this.commandTarget = null;
        // WE-M1.4-P.4.2b WP5: a document replacement terminates an in-flight composition. The composition's captured
        // selection belongs to the superseded snapshot, so it must not be able to commit into the document the page is
        // now showing - the directive states this as a requirement rather than a consequence. The host's own session is
        // cancelled first, so its listeners cannot act on a composition event that arrives after the replacement.
        this.editingHost.withdrawComposition('document replaced');
        this.compositionRecord = null;
        // WE-M1.5-D-R1 F-D03: whether this open supersedes a *different* document. The history clears both branches only
        // when the snapshot identity differs, so this is the one condition under which the current-document counters
        // taken below may be rebased; re-opening the document already in force keeps that document's own truncation state.
        const replacedIdentity = this.snapshot === null ? null : this.snapshot.identity;
        this.snapshot = created.snapshot;
        this.snapshotGeneration += 1;
        this.applyEditingHost(render.root);
        this.bridge.attach(created.snapshot, render);
        // WE-M1.5-B-R1 C03: the outcome hands this root to the caller, which puts it on the page. From that moment it is
        // the displayed surface, and this is the only handle this layer keeps on it.
        this.publishedRoot = render.root;
        // WE-M1.5-B WP1: the history follows the document. `activate` is the document-loading seam the accepted contract
        // names, and it is the only guard-free seam because it is what establishes the first activation (H-51, H-62). A
        // snapshot whose identity differs from the one held clears both branches, so a replacement retires the history of
        // the document it replaced and the new document starts with an empty undo branch rather than an undo chain that
        // describes a document no longer in force.
        const activated = this.history.activate(created.snapshot, null);
        if (activated.status === 'restored' && activated.activation !== null) {
            this.historyActivation = activated.activation.identity;
            // WE-M1.5-B-R1 C01: a document whose activation this session could establish starts a new chain, so the
            // fault that broke the replaced document's chain is retired here rather than living on for the rest of the
            // session's life. A replacement whose activation could not be established never reaches this branch, which
            // is what preserves the existing fault instead of silently repairing a chain this layer cannot prove.
            this.historyFault = '';
            // WE-M1.5-D-R1 F-D03: the new document starts with an empty branch of its own, so the lifetime counters are
            // baselined where they stand. They are not reset - they still describe every group this history has ever
            // retired - but nothing retired for the replaced document can count as truncation of this one. A replacement
            // that could not be activated keeps the previous baseline, which is what keeps the existing document's
            // diagnostic state intact through a failed open.
            if (replacedIdentity === null || replacedIdentity !== created.snapshot.identity) {
                const counters = this.history.retention();
                this.historyDocumentRetiredGroups = counters.retiredGroups;
                this.historyDocumentOversizedEntries = counters.oversizedEntries;
            }
        } else {
            // The session refuses to hold a guard it cannot prove. Every later record then reports the history's own
            // origin-stale refusal rather than splicing a gap into a chain this layer cannot name.
            this.historyActivation = null;
            this.diagnostics.record('open', null,
                'the history could not activate the document this session opened: ' +
                (activated.diagnostics[0]?.code ?? 'no reason given'),
                this.snapshotGeneration, render.projectionId);
        }
        // The interval the grouping policy decides from restarts with the new document, so the first edit of a replacement
        // is the start of a group rather than a continuation of one the replaced document was in.
        this.historyLastTransactionAt = null;
        // WE-M1.5-B-R1 WP1: so does the caret continuity check. A replacement's first edit cannot be coalesced into a
        // group the replaced document was in, and the caret it is typed at names a document the previous caret never did.
        this.historyLastCaret = null;
        this.historyLastGroupKind = '';

        this.diagnostics.record('open', null, 'opened ' + loaded.nodeCount + ' structural occurrences',
            this.snapshotGeneration, render.projectionId);

        // WE-M1.6-A WP4: the payload that established this document, digested for the identical-replacement check, and
        // the change token this commit mints. Both happen at the commit itself, so a refused open - at any rung above -
        // leaves the previous document's digest and the previous token exactly as they were.
        //
        // WE-M1.6-A-R1 targeted closure (C01): this digest describes the payload, not the resulting document, so the
        // boundary treats it as evidence about a duplicate request only while nothing has been committed against the
        // document since it arrived. The document-in-force comparison is made separately, at the boundary.
        this.documentDigest = digestOf(input);
        this.noteCommit('replaced', this.changeTokens.next());

        return {
            ok: true,
            classification: 'accepted',
            code: null,
            findings: [],
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: render.projectionId,
            nodeCount: loaded.nodeCount,
            render,
        };
    }

    /**
     * Create a valid empty document.
     *
     * The document is built as canonical text and then run through the same boundary as every other open, so its
     * validity is the boundary's answer rather than an assumption made here. It carries one section with one empty
     * paragraph, which is a supported caret target; nothing invents a caret itself.
     */
    newEmpty(authorization?: ReplacementAuthorization | null): OpenOutcome {
        return this.open(EMPTY_DOCUMENT_TEXT, authorization ?? null);
    }

    /**
     * Re-project the current snapshot without re-reading any input.
     *
     * Used when the host needs a fresh projection - after the page changed around it, or when the inspector wants a
     * new set of handles. The snapshot generation does not move; the projection generation does. This is the controlled
     * projection-recovery primitive of P.2c WP1: it takes no input, cannot change the accepted snapshot, and replaces
     * the projection and its coordinate index as one commit, so a caller that finds the projection invalid recovers it
     * and then re-reads the coordinate it needs.
     */
    render(): RenderOutcome | null {
        // WE-M1.5-B-R1 C02: re-projection replaces the projection and its coordinate index as one commit, so a host
        // callback that asked for one partway through another update would leave that update finishing over a root this
        // session no longer has. The session's own authorized re-projections - `suspendEditing` and the controller's
        // recovery - run inside a guarded region and call `renderLocked` directly, which is what keeps recovery
        // authorized without opening a second public route into the document.
        if (this.sessionUpdating) {
            this.diagnostics.record('projection', 'reentrant',
                'a projection was requested while this session was still completing another update',
                this.snapshotGeneration, this.renderer.projectionId());
            return null;
        }
        this.sessionUpdating = true;
        let outcome: RenderOutcome | null;
        try {
            outcome = this.renderLocked();
        } finally {
            this.sessionUpdating = false;
        }
        // WE-M1.6-A WP4: a host-driven re-projection moved the presentation without moving the document, so it is
        // reported with no change token. This layer's own authorized recoveries (`recoverProjection`, `suspendEditing`)
        // call `renderLocked` directly and report nothing: they change no document state a host would need notified
        // about, and a notification per automatic recovery would be per-keystroke noise for the very faults the
        // recovery exists to hide.
        if (outcome !== null && outcome.ok) {
            this.noteCommit('projection', null);
        }
        return outcome;
    }

    /** WE-M1.5-B-R1 C02: the re-projection itself, for this layer's authorized callers as well as for hosts. */
    private renderLocked(): RenderOutcome | null {
        if (this.disposed) {
            return null;
        }
        if (this.snapshot === null) {
            return null;
        }
        const outcome = this.renderer.render(this.snapshot);
        // A successful refresh retires the previous projection's handles and coordinate index; a refused refresh
        // leaves both exactly as they were, because nothing was adopted.
        if (outcome !== null && outcome.ok) {
            this.applyEditingHost(outcome.root);
            this.bridge.attach(this.snapshot, outcome);
            // P.2c WP2 / R1-03: the projection generation moved, so the selection captured against the previous projection
            // is obsolete as a set of DOM coordinates. Its logical coordinates came from the accepted snapshot, so it is
            // revalidated against the projection now in force and kept only if both endpoints still resolve there; anything
            // else is cleared rather than retained as active state. A snapshot replacement is different, and releases the
            // selection outright (see `open`).
            this.selection.requalifyForProjection();
            // WE-M1.4-P.4.2b WP5: a caller-driven projection replacement is one of the occasions the lifecycle table names
            // for deterministic composition termination. The browser was writing composing text into the projection this
            // call just replaced, so the composition is ended rather than left pointing at a surface that no longer exists.
            this.editingHost.withdrawComposition('projection replaced');
            this.compositionRecord = null;
        }
        return outcome;
    }

    /**
     * The canonical serialization of the current document.
     *
     * Serialization goes through the snapshot's own canonical text, so what the Playground exports is the byte
     * sequence the accepted engine would publish for the state it holds - which is what makes an import/export
     * round trip a byte-stability test rather than a formatting comparison.
     */
    exportCanonical(): { ok: boolean; text: string; findings: BoundedFinding[]; truncated: boolean } {
        if (this.disposed || this.snapshot === null) {
            return { ok: false, text: '', findings: [], truncated: false };
        }

        const serialized = this.snapshot.canonicalText();
        return {
            ok: serialized.ok,
            text: serialized.text,
            findings: this.bound(serialized.diagnostics),
            truncated: serialized.truncated,
        };
    }

    /**
     * WE-M1.6-A-R1 targeted closure (C01): the canonical text of the document in force, for the identical-replacement
     * comparison at the replacement boundary. Null when this layer cannot produce one, which the gate reads as "identity
     * cannot be claimed" rather than as "the documents differ". Deliberately separate from `exportCanonical`: this is an
     * internal comparison, not an export, so it records no findings and credits no export.
     */
    private canonicalOfDocumentInForce(): string | null {
        if (this.snapshot === null) {
            return null;
        }
        const serialized = this.snapshot.canonicalText();
        return serialized.ok && !serialized.truncated ? serialized.text : null;
    }

    /** The element this session's projection created for an address, or null when it is not part of it. */
    elementOf(address: SnapshotAddress): HTMLElement | null {
        return this.renderer.elementOf(address);
    }

    /**
     * P.2b: the scalar ownership facts for one node, for a developer report.
     *
     * The provenance record itself is deliberately not handed out: it carries a canonical container address, which is
     * engine-shaped and must not cross an interop boundary. These two scalars say whether the node is one this projection
     * stamped and whether it carries a coordinate, which is all a bounded report can honestly claim about it.
     */
    nodeOwnershipOf(node: Node): { kind: ProvenanceKind; addressable: boolean } | null {
        const provenance = this.renderer.provenanceOf(node);
        return provenance === null ? null : { kind: provenance.kind, addressable: provenance.addressable };
    }

    /** P.2b: browser coordinate to canonical logical coordinate. See `CoordinateBridge.mapDomPosition`. */
    mapDomPosition(node: Node, domOffset: number, affinity: BridgeAffinity,
        projectionGeneration?: number): BridgeCoordinate | BridgeRefusal {
        return this.bridge.mapDomPosition(node, domOffset, affinity, projectionGeneration);
    }

    /**
     * P.2b: canonical logical coordinate to browser coordinate. See `CoordinateBridge.mapLogicalPosition`.
     *
     * The session supplies its own current snapshot rather than asking the caller for one: a snapshot is an engine-owned
     * handle, and the host is not allowed to hold or transport one (directive section 11).
     */
    mapLogicalPosition(container: SnapshotAddress, offset: number, affinity: BridgeAffinity,
        projectionGeneration?: number): BridgeCoordinate | BridgeRefusal {
        return this.bridge.mapLogicalPosition(this.snapshot, container, offset, affinity, projectionGeneration);
    }

    /** P.2b: the scalar shape of the current coordinate index, including its aggregate accounting inventory. */
    coordinateIndexSummary(): BridgeIndexSummary | null {
        return this.bridge.indexSummary();
    }

    /**
     * P.2c WP1: register the host's DOM insertion.
     *
     * The session never touches the page, so a controlled projection recovery has to ask the host to place the root it
     * just made. Without a painter, recovery still replaces the projection and its index, but the root stays off-page
     * and the bridge's accepted on-page check then refuses every coordinate in it.
     */
    setProjectionPainter(painter: (root: HTMLElement | null) => void): void {
        // WE-M1.5-B-R1 C02: the painter is the presentation half of an update. Replacing it while an update is in
        // progress would let the outer update hand its root to a host that has already changed its mind about where roots
        // go, so the request is declined until the update in progress has returned.
        if (this.sessionUpdating) {
            this.diagnostics.record('projection', 'reentrant',
                'the projection painter was changed while this session was still completing another update',
                this.snapshotGeneration, this.renderer.projectionId());
            return;
        }
        this.painter = painter;
    }

    /**
     * WE-M1.5-C WP3: register the host's Undo/Redo availability observer.
     *
     * Registered once, by the host that owns the controls, the way the projection painter is registered. The observer is
     * called with the session's own availability after every occasion the directive lists - a transaction, a restoration,
     * a document replacement, a truncation or recording fault, an authorization change, a projection failure or recovery,
     * a composition lifecycle change, and disposal - so the control state follows the session rather than the other way
     * round. Unlike the painter it is not part of an update's commit sequence: it reports a finished state, so replacing
     * it mid-update cannot strand a half-committed one.
     */
    setHistoryObserver(observer: (availability: HistoryAvailability) => void): void {
        this.historyObserver = observer;
    }

    /**
     * P.2c WP2: attach the `selectionchange` and `keydown` listeners to the projection's owner document.
     *
     * The document rather than the root: `selectionchange` is only delivered on the document, and a root-level key
     * listener would never fire while the page's focus is on the body. P.3 amends the second half of the original
     * reasoning - under P.3 the projection *is* contenteditable when a caller enables editing - but the document remains
     * the correct attachment point, because the editing handler must also see keys whose target is outside the projection
     * in order to decline them (F-P3-01).
     */
    attachSelection(document: Document): boolean {
        if (this.disposed) {
            return false;
        }
        this.selection.attach(document);
        return true;
    }

    /**
     * P.3 WP1: attach the controlled editing listeners.
     *
     * Same document as `attachSelection`, for the same reason: keyboard, composition and `beforeinput` events are
     * dispatched at the focused node or at the editing host, never reliably at the projection root. The handlers
     * decline events that do not belong to this projection rather than ignoring the ones whose target is outside it
     * (F-P3-01), which is only possible when they can see the whole document.
     */
    attachEditing(document: Document): boolean {
        if (this.disposed) {
            return false;
        }
        this.editingHost.attach(document);
        return true;
    }

    /** Detach the controlled editing listeners without disposing the session. */
    detachEditing(): void {
        // WE-M1.4-P.4.2b WP5: withdrawing the editing listeners terminates the composition they were serving. A
        // composition left active under detached listeners would retain a canonical selection and a composition record
        // for a surface this session is no longer observing.
        this.editingHost.cancelComposition('editing listeners detached');
        this.editingHost.release();
    }

    /** The bounded editing report: attachment state, counters and the most recent intent outcome. */
    editingSummary(): ReturnType<EditingHost['summary']> {
        return this.editingHost.summary();
    }

    editingCounters(): ReturnType<EditingHost['countersSummary']> {
        return this.editingHost.countersSummary();
    }

    /**
     * WE-M1.4-P.4.2b-R1 §8: the bounded composition event sequence, forwarded from the editing host.
     *
     * Fixed vocabulary tokens, newest last, capped at the host's own limit - never composed text and never an event object
     * - which is what lets a developer read the ordering this layer actually saw without the page retaining an event history.
     */
    compositionTrace(): ReturnType<EditingHost['compositionTrace']> {
        return this.editingHost.compositionTrace();
    }

    /**
     * P.3 WP6: attach the clipboard listeners.
     *
     * Same document as `attachSelection` and `attachEditing`: `copy`, `cut` and `paste` are dispatched at the focused
     * element and bubble, so a listener on the projection root would miss them, and the handlers need the whole document
     * in order to decline the events that do not belong to this projection (directive §2.2).
     */
    attachClipboard(document: Document): boolean {
        if (this.disposed) {
            return false;
        }
        this.clipboard.attach(document);
        return true;
    }

    /** Detach the clipboard listeners without disposing the session. */
    detachClipboard(): void {
        this.clipboard.release();
    }

    /** The bounded clipboard report: the last request, its code and its counts. */
    clipboardSummary(): ClipboardReport | null {
        return this.clipboard.summary();
    }

    clipboardCounters(): ReturnType<ClipboardController['countersSummary']> {
        return this.clipboard.countersSummary();
    }

    /**
     * P.3 WP1: turn the projection in force into a controlled editing host.
     *
     * `contenteditable` is an input mechanism, not document authority (directive §3.1): it lets the browser observe the
     * user's gesture and produce the events the editing layer reads, while every mutation still goes through one
     * canonical transaction dispatch. It is off unless a caller turns it on, so the read-only posture P.1 established
     * stays the default and a Playground that never enables it behaves exactly as it did.
     *
     * Enabling it re-projects. The projection observer watches the published root *including its own attributes*, so
     * setting `contenteditable` on a root already on the page would be recorded as an unexpected DOM change and would
     * invalidate the projection generation the session is about to dispatch against. A fresh root is built off-page,
     * carries the attribute from the start, and is then attached, so the attribute change is never observed.
     */
    setEditing(enabled: boolean): boolean {
        // WE-M1.5-B-R1 C02: turning the editing host on re-projects and re-attaches the bridge, which is part of an
        // update's commit sequence. A host callback that switched it partway through another update would leave that
        // update publishing into a surface whose authorization has already moved on.
        if (this.sessionUpdating) {
            this.diagnostics.record('editing', 'reentrant',
                'the editing host was changed while this session was still completing another update',
                this.snapshotGeneration, this.renderer.projectionId());
            return false;
        }
        this.sessionUpdating = true;
        try {
            return this.setEditingLocked(enabled);
        } finally {
            this.sessionUpdating = false;
            // WE-M1.5-C WP3: an authorization change is an occasion the directive lists in both directions, and a failed
            // switch is included because the host's own answer is what the control has to follow.
            this.notifyHistory();
        }
    }

    /** WE-M1.5-B-R1 C02: the editing-host switch itself, once the session has established it may run one. */
    private setEditingLocked(enabled: boolean): boolean {
        if (this.disposed) {
            return false;
        }
        if (!enabled) {
            // Turning the host off is not a recovery, so it is the one direction that may retire the suspension record
            // outright: the read-only posture the host asked for subsumes it, and there is no fault left for a later
            // automatic recovery to be careful about.
            this.editing = false;
            this.editingSuspended = false;
            this.suspensionOrigin = '';
            // WE-M1.4-P.4.2b WP5: switching editing off terminates an active composition. The directive names "editing mode
            // disabled" among the occasions needing deterministic termination, and the reason is concrete: without the
            // contenteditable attribute the browser stops writing composing text into the projection, so a composition that
            // stayed active would be retaining state for an input surface that has just been taken away.
            this.editingHost.withdrawComposition('editing mode disabled');
            this.compositionRecord = null;
        } else {
            // WE-M1.5-C WP0: enabling the host is a recovery *attempt*, and an attempt that fails must leave the session
            // exactly where it was. The suspension is therefore not cleared here - it is lifted below, once the replacement
            // projection has actually been built - so a refused reconstruction cannot report an editable session sitting
            // behind a surface this layer has already stopped presenting.
            this.editing = true;
        }
        // F-P3-02 scopes unsupported-navigation cancellation to the editing context, so the navigation handler has to
        // learn about the same switch the editing host does.
        this.selection.setEditingContext(enabled);
        if (this.snapshot === null) {
            return true;
        }
        const outcome = this.renderer.render(this.snapshot);
        if (outcome === null || !outcome.ok) {
            // The request is remembered for the next commit; the projection in force is left exactly as it was rather
            // than half-enabled.
            // WE-M1.5-C WP0: when the session is suspended, the projection in force is one this layer has already stopped
            // presenting, so the recovery that was just refused must not put the editing attribute back on it. The displayed
            // surface is withdrawn from editing instead, which is the same verdict every other failed presentation gives.
            if (this.editingSuspended) {
                this.retireDisplayedEditing();
            } else {
                this.applyEditingHost(this.projectedRoot());
            }
            return false;
        }
        // WE-M1.5-C WP0: the reconstruction has now succeeded, so this is the point at which a recovery may lift the
        // suspension. It happens before the attribute is written because `applyEditingHost` has to write it while the root
        // is still off-page - the projection observer watches the published root including its own attributes, so a write
        // after `bridge.attach` would be recorded as an unexpected native change and would invalidate the very generation
        // this session is about to dispatch against. `setEditing(true)` is the host's own authorization act, so unlike the
        // automatic `recoverProjection` path it lifts a suspension of either origin.
        if (enabled && this.editingSuspended) {
            this.editingSuspended = false;
            this.suspensionOrigin = '';
        }
        this.applyEditingHost(outcome.root);
        this.bridge.attach(this.snapshot, outcome);
        if (!this.paintProjection(outcome.root, 'the editing host')) {
            // WE-M1.5-B-R1 C02/C03: the projection is in force but the host could not put it on the page, so this session
            // has no editing surface it can vouch for. The request is reported as not granted, and the state entered is
            // the one directive §3.3 names rather than a half-enabled host behind a projection nobody is showing.
            // WE-M1.5-C WP0: the lift above has already cleared the suspension, so `suspendEditing` is not inert here and
            // re-enters the safe state; the freshly painted surface is then retired directly as well, because `suspendEditing`
            // builds its own replacement and may not be able to present that either.
            this.suspendEditing('the projection painter failed', 'projection');
            this.retireDisplayedEditing();
            return false;
        }
        this.selection.requalifyForProjection();
        // WE-M1.4-P.4.2b WP5: enabling the editing host re-projects, which replaces the projection a composition in flight
        // was writing into. The composition is ended for the same reason `render` ends one.
        this.editingHost.withdrawComposition('editing host re-projected');
        this.compositionRecord = null;
        return true;
    }

    /** Whether the projection in force is currently a controlled editing host. */
    isEditing(): boolean {
        return this.editing && !this.editingSuspended;
    }

    /**
     * Whether editing has been withdrawn after an applied result could not be projected.
     *
     * Reported separately from `isEditing` because the two states mean different things to a developer: one is the
     * default read-only posture, the other is a fault this layer entered on its own and can only leave by recovering
     * the projection (directive §3.3).
     */
    isEditingSuspended(): boolean {
        return this.editingSuspended;
    }

    /**
     * P.3 §3.3: enter the safe non-editable state after an applied result could not be projected.
     *
     * Editing stops against a projection this session no longer has; the accepted canonical result is deliberately not
     * rolled back to get there. The state clears on the next successful projection commit, which is what `open`,
     * `render`, `recoverProjection` and `setEditing` all do.
     */
    suspendEditing(reason: string, origin: SuspensionOrigin = 'host'): void {
        if (this.editingSuspended) {
            return;
        }
        this.editingSuspended = true;
        this.suspensionOrigin = origin;
        // WE-M1.4-P.4.2b WP5: the safe non-editable state admits no in-flight composition. A composition whose commit
        // would have to run against a projection this session no longer has is terminated here rather than left to fail
        // at its terminal event.
        this.editingHost.withdrawComposition('editing suspended');
        this.compositionRecord = null;
        // WE-M1.5-B-R1 C03: the safe state also retires the selection and the coordinate authority that was measured
        // against it. A caret the controller still publishes behind a projection this session has stopped presenting is
        // state this layer has already reported unavailable, and `clearSelection` releases the navigator's preferred
        // position and geometry with it.
        this.selection.clearSelection();
        this.navigator.releasePreferred();
        this.navigator.releaseGeometry();
        this.diagnostics.record('editing', 'projectionFailed',
            'editing suspended: ' + reason, this.snapshotGeneration, this.renderer.projectionId());
        // A *replacement* root is still preferred, for the accepted reason: the observer watches the published root
        // including its own attributes, so an attribute write after attach is recorded as an unexpected native change.
        // WE-M1.5-B-R1 C03 closes the case that rule could not reach: when no replacement can be built, or the host cannot
        // put one on the page, the surface still showing is the one this session made editable, and it must not keep
        // accepting input while `isEditingSuspended()` reports the safe state. The generation that surface belongs to is
        // already refused for editing - the dispatcher's suspension and projection rungs come first - and recovery
        // replaces both the projection and its observer, so the recorded attribute change cannot mislead a later
        // operation into trusting it.
        if (this.snapshot !== null) {
            this.renderLocked();
            this.paintProjection(this.projectedRoot(), 'the suspended projection');
        }
        this.retireDisplayedEditing();
        // WE-M1.5-C WP3: projection failure is an occasion the directive lists. The history is untouched by it, but a
        // suspended session refuses a restoration, so both controls have to stop offering one.
        this.notifyHistory();
    }

    /**
     * F-P3-01: the ownership gate an editing or keyboard intent must pass before this layer intercepts an event.
     *
     * Published so the editing handler consults the session's single gate rather than owning a second, weaker notion
     * of "the caret is ours". The retained canonical selection is what the gate produces, never what it is proved by.
     */
    establishCaret(event: Event | null): CaretOwnership {
        return this.selection.establishCaret(event);
    }

    /** The canonical selection this session currently owns, or null when it owns none. */
    currentSelection(): CanonicalSelection | null {
        return this.selection.currentSelection();
    }

    // ------------------------------------------------------------------ P.3 WP4/WP5: formatting commands
    //
    // These are the only route a toolbar control has into the document, and each one builds an existing canonical
    // mark payload through the formatting layer rather than accepting a payload shape from the caller: the published
    // mark definitions stay authoritative, and a Playground cannot invent a mark property or a colour representation
    // (directive §6.1).

    /**
     * Toggle one exposed mark kind over the current selection (directive §6.2).
     *
     * A kind that carries a payload - colour, highlight, hyperlink - removes when the mark is already applied and
     * refuses when it is not, rather than dispatching a payload-less `setMarks` the engine would reject.
     */
    toggleMark(kind: string): FormatOutcome {
        return this.formatting.format(kind, null);
    }

    /** Apply or remove an underline style or a double strikethrough, using only accepted mark vocabulary. */
    setMarkStyle(kind: 'underline' | 'strike', style: string, double: boolean): FormatOutcome {
        return this.formatting.styled(kind, style, double);
    }

    /** Apply a palette colour as text colour or highlight, or remove the existing one when no colour is given. */
    setColor(kind: 'color' | 'highlight', hex: string | null): FormatOutcome {
        return this.formatting.color(kind, hex);
    }

    /** Apply a hyperlink whose value passes the presentation layer's URI safety policy, or remove the existing one. */
    setLink(href: string | null): FormatOutcome {
        return this.formatting.link(href);
    }

    /** Clear the authorized, exposed formatting marks over the current selection (directive §6.4). */
    clearFormatting(): FormatOutcome {
        return this.formatting.clearFormatting();
    }

    /**
     * The bounded toolbar state report (directive §7.3).
     *
     * One entry per exposed control, derived from canonical selection content and never from rendered CSS. An
     * inspection that cannot complete inside the applicable allowance reports `unavailable` rather than a formatting
     * state this layer cannot establish.
     */
    toolbarState(): ToolbarSummary {
        return this.formatting.toolbarSummary();
    }

    /**
     * P.3 §7.2: capture the current canonical selection as a transient toolbar command target.
     *
     * A control that must take focus (a colour selector, a hyperlink field) calls this first, because taking focus can
     * collapse or discard the selection the user meant to format. The capture is qualified by both generations, and
     * `formatting` revalidates it before dispatch.
     *
     * F-P3-08 adds the session's own copy of that record: the dispatcher has to be able to check a request that claims
     * command-target authority against something this session holds, rather than against the caller's assertion that it
     * captured a target. One entry only, released on the same occasions the formatting layer releases its own.
     */
    captureCommandTarget(): boolean {
        if (!this.formatting.captureTarget()) {
            return false;
        }
        const selection = this.selection.currentSelection();
        this.commandTarget = selection === null
            ? null
            : {
                selection,
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
            };
        return true;
    }

    /** Release a retained toolbar command target without dispatching anything (cancellation, disposal). */
    releaseCommandTarget(): void {
        this.formatting.releaseTarget();
        this.commandTarget = null;
    }

    /**
     * WE-M1.4-P.4.2b: begin the session's half of a composition.
     *
     * The editing host owns the composition session; this is the record the dispatcher checks a composition commit
     * against, and it is written here so the host cannot assert an authority this session does not hold. One entry only.
     * The generations are the ones the composition was started against, which is what makes a commit into a replacement
     * document impossible: a snapshot replacement releases the record outright, and a projection replacement re-qualifies
     * it only while the same snapshot is in force.
     */
    beginComposition(id: number): boolean {
        if (this.disposed || this.snapshot === null || this.compositionRecord !== null) {
            return false;
        }
        this.compositionRecord = {
            id,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
        };
        // WE-M1.5-C WP3: an in-flight composition refuses a restoration until it commits, so the controls follow the
        // lifecycle rather than the document.
        this.notifyHistory();
        return true;
    }

    /**
     * WE-M1.4-P.4.2b: end the session's half of a composition, without dispatching anything.
     *
     * Idempotent, because cancellation and a terminal event can both reach it, and the directive requires cancellation to
     * be safe to repeat across browsers that differ on whether Escape itself delivers `compositionend`.
     */
    endComposition(): void {
        this.compositionRecord = null;
        // WE-M1.5-C WP3: the other half of the composition lifecycle occasion. Idempotent, and so is this push.
        this.notifyHistory();
    }

    /** Whether this session started a composition it has not yet ended. */
    compositionActive(): boolean {
        return this.compositionRecord !== null;
    }

    /**
     * WE-M1.4-P.4.2b WP5: the composition record belongs to a projection generation, not to a DOM.
     *
     * A controlled projection recovery keeps the snapshot and replaces the projection, so the record is re-qualified onto
     * the projection now in force rather than retired - which is what lets a commit proceed against the recovered
     * projection the contract describes. A snapshot replacement is a different act and retires the record outright (see
     * `open`), and so do editing withdrawal, projection failure and disposal.
     */
    private requalifyCompositionRecord(): void {
        if (this.compositionRecord === null) {
            return;
        }
        this.compositionRecord = {
            id: this.compositionRecord.id,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
        };
    }

    formattingCounters(): ReturnType<FormattingController['countersSummary']> {
        return this.formatting.countersSummary();
    }

    /**
     * P.3 §3.2: the one session-level transaction path.
     *
     * Every accepted editing intent arrives here with the commands the editing layer built from an owned canonical
     * selection, and `applyTransaction` is called exactly once for it. There is no second route into the document and
     * no speculative mutation anywhere on this path: the candidate result is prepared, and only a completed result is
     * committed together with its projection, exactly as `open` does for a document.
     *
     * The post-transaction caret is not computed here. It is obtained by mapping the pre-command coordinate through
     * the result's own mapping with the affinity the contract §6 table names for that command (B-17: `mapPosition`
     * and `mapSelection` are the only way a pre-command coordinate becomes a post-command one), and then handed to
     * the selection controller, which resolves it against the projection now in force.
     *
     * F-P3-08: the whole current-selection and editing-authorization contract is enforced here, before `applyTransaction`
     * is reached, rather than only inside the controller that built the request. Individual controller checks stay in
     * place - they produce the friendly refusals users see - but they are no longer the only thing standing between a
     * malformed request and the engine. Nothing on this path normalizes or relocates an invalid coordinate: an invalid
     * request is refused with the code that names the fault.
     */
       transact(request: TransactionRequest): TransactionOutcome {
           // WE-M1.5-B-R1 WP4: one update at a time. A transaction dispatch replaces the snapshot, the projection, the
           // selection and the history guard as a single sequence, and a host callback that runs partway through that
           // sequence - the painter being the obvious one - and dispatches a transaction would otherwise commit its own
           // result and then be overwritten by the outer dispatch's, leaving the history holding an entry for a state no
           // longer in force. The nested call is refused with the code that names it rather than becoming a second owner
           // of the same update.
           if (this.sessionUpdating) {
               const reentered: StageSpan = {
                   enteredAt: null, endedAt: null, eventMs: 0, eventCalls: 0, resolutionMs: 0, resolutionCalls: 0,
                   transactionMs: 0, transactionCalls: 0, mappingMs: 0, mappingCalls: 0, projectionMs: 0,
                   projectionCalls: 0, restorationMs: 0, restorationCalls: 0,
               };
               return this.transactionRefusal('reentrant',
                   'a transaction was dispatched while this session was still completing another update',
                   reentered, stageNow());
           }
           this.sessionUpdating = true;
           let outcome: TransactionOutcome;
           try {
               outcome = this.dispatchTransaction(request);
           } finally {
               this.sessionUpdating = false;
           }
           // WE-M1.6-A WP4: an applied transaction is a document commit, so this is where its change token is minted.
           // A no-change or refused result advanced no canonical state and therefore mints nothing: a token that names
           // no change would let a later authorization claim a replacement of a state that never happened.
           if (outcome.canonicalAdvanced) {
               this.noteCommit('commit', this.changeTokens.next());
           }
           // WE-M1.4-P.4.3 §6: one sample per dispatch, into the ring the session's allowance bounds. The collector reads the
           // stage call counts from the timing it is given, so a stage the path never reached is stored as not measured
           // rather than as a duration of zero, and the sample it retains can never grow past the fixed stage vocabulary.
           //
           // WE-M1.4-P.4.3-R1 F03: a disposed session records nothing. `dispatchTransaction` still refuses with
           // `sessionDisposed`, and that refusal is still returned to the caller unchanged, but it is not an interaction this
           // session performed - it is the session saying it no longer performs interactions. Without this gate, `dispose()`
           // clears the window and every later attempt repopulates it, so a session that has been taken off the page keeps
           // measurement data alive for as long as anything still holds a reference to it.
               if (!this.disposed) {
                   this.performance.record(outcome.timing, request.gesture, outcome.status);
               }
               // WE-M1.5-C WP3: every transaction outcome moves the history - an applied one opens or extends a group, a
               // truncation or a recording fault retires it - so this is the occasion the directive names for a control
               // refresh. A refusal that reached nothing moves no group, and the availability it pushes is unchanged.
               this.notifyHistory();
               return outcome;
           }

    /**
     * The dispatch body, separated from the sample recording so every return path is recorded exactly once.
     *
     * @see `transact` for the contract this path enforces.
     */
    private dispatchTransaction(request: TransactionRequest): TransactionOutcome {
        const started = stageNow();
        const commands = request.commands;
        const gesture = request.gesture;
        const pre = request.selection;
        // WE-M1.4-P.4.3 §3: the stage spans measured so far. Seeded from the handler's envelope, so a refusal that happens
        // before the engine is reached still reports the event processing and the caret resolution it really did, and P-7
        // starts at the handler's entry rather than at this dispatcher's. A request with no envelope has no P-1 and no
        // P-7 start, which is reported as such rather than measured from a start this layer did not observe.
        const envelope = request.interaction ?? null;
        const stages: StageSpan = {
            enteredAt: envelope === null ? null : envelope.enteredAt,
            // The handler's envelope exit is the endpoint a pre-dispatch refusal has, since the handler's stages are the
            // only ones that ran. Derived from the envelope rather than read here, so it is the reading the handler itself
            // took rather than a later one that would fold the dispatcher's checks into P-7.
            endedAt: envelope === null ? null : envelope.enteredAt + envelope.eventMs + envelope.resolutionMs,
            eventMs: envelope === null ? 0 : envelope.eventMs,
            // P.4.3 §3: P-1 is the browser event processing stage. A host command that entered this layer through
            // interop did the same handler-side work with no event behind it, so the work stays inside P-7 but is not
            // credited to P-1, and the collector reports P-1 for that interaction as never measured.
            eventCalls: envelope === null || !envelope.fromEvent ? 0 : 1,
            resolutionMs: envelope === null ? 0 : envelope.resolutionMs,
            resolutionCalls: envelope === null ? 0 : envelope.resolutionCalls,
            transactionMs: 0,
            transactionCalls: 0,
            mappingMs: 0,
            mappingCalls: 0,
            projectionMs: 0,
            projectionCalls: 0,
            restorationMs: 0,
            restorationCalls: 0,
        };
        if (this.disposed) {
           return this.transactionRefusal('sessionDisposed', 'the session has been disposed', stages, started);
       }
       if (this.snapshot === null) {
           return this.transactionRefusal('selectionStale',
               'there is no document in force, so no canonical selection can be owned', stages, started);
       }
       // F-P3-08: the session's editing authorization belongs to the dispatch contract, not only to the handlers. A
       // session that has withdrawn its controlled editing host does not accept a canonical transaction, whatever
       // request arrives.
       if (!this.editing) {
           return this.transactionRefusal('editingDisabled',
               'this session does not currently authorize editing', stages, started);
       }
       // Directive §3.3: after a projection failure this session does not continue editing against a stale projection.
       if (this.editingSuspended) {
           return this.transactionRefusal('projectionFailed',
               'editing is suspended until the projection is recovered', stages, started);
       }
       // WE-M1.4-P.4.2b composition contract §6 and §10: while a composition session is active, the browser is writing into
       // the projection and the composition session is the only thing allowed to reach the document. An editing intent, a
       // toolbar mark command or a clipboard dispatch that arrives mid-composition is refused here, before the engine is
       // reached, rather than dispatched into a projection the user is still typing into and silently reordered against
       // the commit.
       if (this.compositionRecord !== null && request.origin !== 'composition') {
           return this.transactionRefusal('compositionActive',
               'a composition session is active, so this request cannot dispatch a canonical transaction', stages, started);
       }
       if (commands.length === 0) {
           return this.transactionRefusal('intentUnsupported', 'no command was constructed for the intent',
               stages, started);
       }
       if (pre === null) {
           return this.transactionRefusal('selectionStale',
               'the intent has no owned canonical selection to dispatch against', stages, started);
       }
       // F-P3-08: a projection has to be in force, and it has to be the projection of the snapshot in force. Editing
       // against a projection this session no longer has is what directive §3.3 forbids; the two cases are reported
       // apart because they need different recovery.
       const projectedIdentity = this.renderer.projectedIdentity();
       if (projectedIdentity === null) {
           return this.transactionRefusal('projectionStale',
               'no projection is in force for this session to edit', stages, started);
       }
       if (projectedIdentity !== this.snapshot.identity) {
           return this.transactionRefusal('projectionStale',
               'the projection in force did not come from the snapshot in force', stages, started);
       }
       // F-P3-08: a projection that is present and current still has to be intact. A record the bridge's projection
       // observer has queued is a change to the published projection this renderer did not author, and a root that no
       // longer sits under the host it was published into is the same class of damage. Directive §3.3 forbids editing
       // against either, so the transaction is refused here rather than derived from a projection the page has changed
       // underneath. Nothing is repaired and nothing mutated is imported into the canonical snapshot.
       //
       // WE-M1.4-P.4.2b-R1 F-P42b-02 and F-P42b-05: the pending deviation is classified before it is judged, because one
       // deviation is this layer's own work and another is not. A native composition writes its composing text into the
       // text node the caret sits in, which the observer reports as `characterData` records with no node added, removed
       // or reattributed; that is the composition this session is holding, at the generations it captured, and the commit
       // transaction's own re-projection replaces it. A structural deviation is not attributable to the IME, so the
       // refusal stands for it unchanged. The exemption is scoped to one composition at the current generations and to
       // text-only records - it is not a relaxation of the check, and every other request against the same projection
       // is still refused by the gate above at line 1093.
       //
       // WE-M1.4-P.4.2b-R2: the classification had to be widened, and the evidence is in the completion report. A
       // composition whose caret sits in a projected run that has no text node at all - an empty paragraph, which directive
       // §5.1 requires - makes the browser create that text node before it can write into it, and the observer reports one
       // `childList` record that adds a text node and removes nothing. Judged by the R1 rule that is a structural deviation,
       // so the commit was refused, the recovery replaced the editing host, and the syllable the user had just typed
       // disappeared. The attribution therefore accepts a structural record only when *every* structural record in the
       // generation created text and removed nothing (`childList === textInsertions`), and only while the text those records
       // created stays inside the composition text allowance. A record that removes, moves or reattributes a node, adds an
       // element, or touches an attribute still refuses, as does a generation that mixes a text creation with either.
       const kinds = this.bridge.projectionMutationKinds();
       const heldComposition = this.compositionRecord;
       const compositionMutation = request.origin === 'composition'
           && heldComposition !== null
           && heldComposition.snapshotGeneration === this.snapshotGeneration
           && heldComposition.projectionGeneration === this.renderer.projectionId()
           && kinds.attributes === 0
           && kinds.childList === kinds.textInsertions
           && kinds.characterData + kinds.textInsertions > 0
           && kinds.insertedTextUnits <= this.allowances.maxCompositionTextUnits;
       const integrity = this.bridge.projectionIntegrity();
       if (!integrity.ok && !compositionMutation) {
           return this.transactionRefusal('projectionStale',
               'the projection in force has changed outside this session' +
               (integrity.reason === '' ? '' : ': ' + integrity.reason) +
               compositionAttribution(request.origin, heldComposition, this.snapshotGeneration,
                   this.renderer.projectionId(), kinds), stages, started);
       }
       // F-P3-08: the selection's own generation qualification, checked against the session rather than assumed. A
       // stale snapshot generation and a stale projection generation are different faults with different recovery, so
       // they keep their own codes.
       if (pre.snapshotGeneration !== this.snapshotGeneration) {
           return this.transactionRefusal('snapshotStale',
               'the selection is qualified by a snapshot generation this session no longer owns', stages, started);
       }
       if (pre.projectionGeneration !== this.renderer.projectionId()) {
           return this.transactionRefusal('staleGeneration',
               'the selection is qualified by a projection generation that is no longer current', stages, started);
       }
       // F-P3-08: the coordinates themselves have to name the snapshot in force. They are checked exactly; an invalid
       // coordinate is refused rather than normalized or relocated (directive §5).
       if (pre.anchor.container.snapshotId !== this.snapshot.identity
           || pre.focus.container.snapshotId !== this.snapshot.identity) {
           return this.transactionRefusal('invalidPosition',
               'the selection names coordinates in a snapshot this session does not own', stages, started);
       }
       // F-P3-08: applicable command ownership. An ordinary editing request acts on the selection this session currently
       // owns, which is the selection the caret ownership gate established for it. A toolbar command may act without an
       // active native selection, but only through the command-target path, and only against this session's own
       // revalidated record of that target - which is consumed exactly once.
       if (request.origin === 'composition') {
           // WE-M1.4-P.4.2b composition contract §8 and §9: the composition commit, consumed exactly once. The record is
           // this session's own, written when the composition started, so a request cannot claim composition authority
           // for a composition this session never began, and a second commit for the one it did begin. The generations are
           // checked against the session rather than assumed, which is what stops a stale composition committing into a
           // replacement document: `open` releases the record, and a projection recovery re-qualifies it only while the
           // same snapshot is in force.
           const record = this.compositionRecord;
           this.compositionRecord = null;
           if (record === null
               || record.id !== request.compositionId
               || record.snapshotGeneration !== this.snapshotGeneration
               || record.projectionGeneration !== this.renderer.projectionId()) {
               return this.transactionRefusal('compositionCommitRefused',
                   'the request claims a composition session this session does not currently hold', stages, started);
           }
           // The selection authority stays the single one the selection controller owns. The composition captured it at
           // start; the recovery the commit performs re-qualified it against the projection now in force, and this is the
           // same comparison an ordinary intent makes. What the composition path does not do is re-derive the *native*
           // selection: the commit re-projected first, so the browser's caret is sitting on nodes that generation has
           // already retired, and requiring it to name the selection would refuse every composition this layer can commit.
           // Nothing is skipped that could have been satisfied - the native caret inside a composition is composing text
           // that is not in the canonical document at all, and is deliberately not an authority anywhere on this path.
           const current = this.selection.currentSelection();
           if (current === null) {
               return this.transactionRefusal('compositionCommitRefused',
                   'the selection this composition captured could not be re-established in the recovered projection',
                   stages, started);
           }
           if (!sameSelection(current, pre)) {
               return this.transactionRefusal('compositionCommitRefused',
                   'the selection this composition commits is not the selection this session currently owns',
                   stages, started);
           }
           // WE-M1.4-P.4.2b-R1 F-P42b-04: the commit's shape, verified independently of the layer that built it. Exactly
           // one command, of the kind the captured selection's collapsedness dictates, naming that captured selection.
           // An unauthorized command kind, a mismatched target, a stale request and a replayed authorization are all
           // rejected here rather than reaching the canonical engine.
           const fault = compositionCommandFault(commands, pre);
           if (fault !== null) {
               return this.transactionRefusal('compositionCommitRefused', fault, stages, started);
           }
           } else if (request.origin === 'command-target') {
           const target = this.commandTarget;
           this.commandTarget = null;
           if (target === null
               || target.snapshotGeneration !== this.snapshotGeneration
               || target.projectionGeneration !== this.renderer.projectionId()
               || !sameSelection(target.selection, pre)) {
               return this.transactionRefusal('selectionStale',
                   'the request claims a toolbar command target this session does not currently hold', stages, started);
           }
       } else {
           // F-P3-08 review confirmation: an ordinary intent acts on the selection the caret ownership gate established
           // for it, so a session holding no current canonical selection carries no ownership evidence for this request
           // and cannot dispatch it. The command-target path above is the only route that may operate without an active
           // native selection, and only against this session's own revalidated record of that target.
               const current = this.selection.currentSelection();
               if (current === null) {
                   return this.transactionRefusal('selectionStale',
                       'this intent carries no selection this session currently owns', stages, started);
               }
               if (!sameSelection(current, pre)) {
                   return this.transactionRefusal('selectionStale',
                       'the selection this intent dispatches is not the selection this session currently owns', stages, started);
               }
               // F-P3-08 ownership lifecycle closure: what the two checks above establish is that this session *retains*
               // this selection. Retention is generation-qualified, not native-qualified, so a native selection that has
               // since been removed, moved outside the editor or replaced by another selection still reads as current until
               // the `selectionchange` event for that change is delivered - and an intent must not mutate a range nobody is
               // looking at in the meantime. The browser's selection is therefore re-derived through the same ownership gate
               // and coordinate resolution a capture uses, and compared exactly with the selection this request dispatches.
               // The command-target path above stays exempt: it is the independently attested route, and it is revalidated
               // against this session's own record rather than against the native selection.
               // WE-M1.4-P.4.3 §3 P-2: this re-derivation is DOM-to-logical selection resolution, and it is the dispatcher's
               // own rather than the handler's, so it is added to the same stage the handler's caret gate contributed to.
               // Counting it separately would report one interaction as having resolved the user's caret twice without saying
               // that both resolutions were real work.
               const nativeStarted = stageNow();
               const native = this.selection.rederiveNativeSelection();
               const nativeFinished = stageNow();
               stages.resolutionMs += nativeFinished - nativeStarted;
               stages.resolutionCalls += 1;
               stages.endedAt = nativeFinished;
               if (!native.ok || native.selection === null || !sameSelection(native.selection, pre)) {
                   return this.transactionRefusal('selectionStale',
                       'the selection this intent dispatches is no longer the selection the browser is showing', stages, started);
               }
           }
       // Contract §22.6 keeps the collapsed-selection formatting refusal in the dispatcher as a backstop, even when a
       // toolbar control should have disabled itself. The backstop is command-scoped rather than global: a collapsed
       // selection is the ordinary state for a caret insertion, so only a mark command is refused here.
       if (pre.collapsed && commands.some((command) =>
           command.kind === FORMAT_ACTION.apply || command.kind === FORMAT_ACTION.remove)) {
           return this.transactionRefusal('intentUnsupported',
               'a formatting command requires a noncollapsed selection', stages, started);
       }

        const origin = this.snapshot;
        const originGeneration = this.snapshotGeneration;
        const originProjection = this.renderer.projectionId();

        const transactionStarted = stageNow();
        const result = this.engine.applyTransaction(origin, commands, null);
        const transactionFinished = stageNow();
        stages.transactionMs = transactionFinished - transactionStarted;
        stages.transactionCalls = 1;
        stages.endedAt = transactionFinished;

        if (result.status === 'no-change') {
            // No-change preserves snapshot identity and rebuilds nothing. The selection is left exactly as it was,
            // because nothing about the document moved.
            // WE-M1.5-B WP2: the history is told about the transaction and records nothing, which is what keeps a redo
            // the user could still perform available across a keystroke that changed no content (H-30).
            const history = this.recordHistory(result, pre, null, gesture, commands[0].kind);
            return {
                ok: true,
                status: result.status,
                canonicalAdvanced: false,
                code: null,
                engineCode: '',
                detail: '',
                findings: this.bound(result.diagnostics),
                commandsApplied: result.commandsApplied,
                mappingSteps: 0,
                snapshotGeneration: originGeneration,
                projectionGeneration: originProjection,
                selectionStatus: 'preserved',
                projectionFailed: false,
                timing: this.timing(started, stages),
                history,
            };
        }

        const applied = result.snapshot;
        if (result.status !== 'applied' || applied === null) {
            // Refused: the origin snapshot is preserved, no mapping exists, and the previous selection survives only
            // while it is still valid against the unchanged projection. There is deliberately no fallback to native
            // editing here - the handler that reached this point already cancelled the browser's default.
            // WE-M1.4-P.4.3 §3 P-6: this restore is the selection-restoration stage on the refusal path. It is timed as
            // P-6 rather than left inside the dispatch aggregate, because a reader comparing a refused gesture with an
            // applied one needs to see that the refusal still put the caret back - and P-7 has to cover it to be the
            // interaction interval the contract defines.
            const restoredStarted = stageNow();
            const restored = this.selection.restore();
            const restoredFinished = stageNow();
            stages.restorationMs = restoredFinished - restoredStarted;
            stages.restorationCalls = 1;
            stages.endedAt = restoredFinished;
            this.diagnostics.record('transaction', null,
                'refused ' + gesture + ': ' + (result.diagnostics[0]?.code ?? result.status),
                originGeneration, originProjection);
            // WE-M1.5-B WP2: a refused transaction is reported to the history and records nothing, so neither branch
            // moves and a redo the user has not yet taken survives the refusal (H-30, H-19: a refusal neither extends
            // nor closes the open group).
            const history = this.recordHistory(result, pre, null, gesture, commands[0].kind);
            return {
                ok: false,
                status: result.status,
                canonicalAdvanced: false,
                code: null,
                engineCode: result.diagnostics[0]?.code ?? '',
                detail: result.diagnostics[0]?.message ?? '',
                findings: this.bound(result.diagnostics),
                commandsApplied: result.commandsApplied,
                mappingSteps: 0,
                snapshotGeneration: originGeneration,
                projectionGeneration: originProjection,
                selectionStatus: restored.ok ? 'preserved' : 'unavailable',
                projectionFailed: false,
                timing: this.timing(started, stages),
                history,
            };
        }

        // Applied. The mapping is consumed here and then released: nothing below retains it, the pre-command coordinate
        // it was derived from, or the origin snapshot (directive §10.5).
        const mappingStarted = stageNow();
        const mapped = this.mapPostTransactionSelection(result.mapping, pre, commands[0].kind);
        const mappingFinished = stageNow();
        stages.mappingMs = mappingFinished - mappingStarted;
        // P-4 is charged once per mapping call the contract §6 table makes, whatever the engine's own step count is.
        stages.mappingCalls = mapped.steps === 0 ? 0 : 1;
        stages.endedAt = mappingFinished;

        this.snapshot = applied;
        this.snapshotGeneration += 1;
        // P.4.2a §6.2: a canonical mutation is one of the occasions that invalidates the preferred horizontal caret
        // position. The stored position is already generation-qualified, so a stale aim could never be *used*; it is
        // dropped here as well so the state a host can observe after a mutation is "no preferred position" rather than
        // "a position that happens not to match". R1-03 (F-P42a-03): the geometry measured against the pre-mutation layout
        // is obsolete for the same reason, so it is released here rather than left for a generation check to reject.
        this.navigator.releasePreferred();
        this.navigator.releaseGeometry();

        // WE-M1.4-P.4.3 §3 P-5: this stage is the whole projection work one interaction performs - the renderer's
        // rebuild and index work, the editing-host and observer reattachment the new root requires, and the host's
        // synchronous DOM attachment of that root through the `painter` callback. It is *not* the browser painting
        // anything: the callback hands the new root to the host and returns as soon as the host has attached it, and the
        // paint the browser then performs is outside P-5 and outside every stage this layer measures (P.4.3-R1 F02).
        // The Playground Verification Plan's §4 row names the stage as "rendering (projection rebuild and index rebuild)";
        // the measured baseline is what settled the boundary: on the 400-block fixture the interval after the renderer
        // returned carried more cost than the rebuild itself, which left P-7 larger than the stages it contains by an
        // amount no stage accounted for. Attributing the work here is a measurement decision; nothing about what the
        // layer does changed.
        const projectionStarted = stageNow();
        const outcome = this.renderer.render(applied);
        if (outcome === null || !outcome.ok) {
            const projectionFailedFinished = stageNow();
            stages.projectionMs = projectionFailedFinished - projectionStarted;
            stages.projectionCalls = 1;
            stages.endedAt = projectionFailedFinished;
            // Directive §3.3: the accepted canonical result and the displayed state are explicitly distinguished. The
            // canonical result stands, the projection failure is published as a typed failure, and editing enters the
            // safe non-editable state rather than continuing against a projection this session no longer has.
            this.suspendEditing(outcome === null ? 'the renderer produced no outcome' : outcome.faults[0].code, 'projection');
            this.diagnostics.record('transaction', 'projectionFailed',
                'applied ' + gesture + ' but the result could not be projected',
                this.snapshotGeneration, originProjection);
            // WE-M1.5-B WP2: the canonical result the engine published stands, so the history follows the document even
            // though this layer could not present it. The entry is recorded against the states the engine established,
            // not against a projection this session does not have.
            const history = this.recordHistory(result, pre, mapped.positions, gesture, commands[0].kind);
            return {
                ok: true,
                status: result.status,
                canonicalAdvanced: true,
                code: 'projectionFailed',
                engineCode: '',
                detail: outcome === null ? '' : outcome.faults[0].detail,
                findings: [],
                commandsApplied: result.commandsApplied,
                mappingSteps: mapped.steps,
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                selectionStatus: 'unavailable',
                projectionFailed: true,
                timing: this.timing(started, stages),
                history,
            };
        }

        this.applyEditingHost(outcome.root);
        this.bridge.attach(applied, outcome);
        const painted = this.paintProjection(outcome.root, 'the projection this transaction published');
        const projectionFinished = stageNow();
        stages.projectionMs = projectionFinished - projectionStarted;
        stages.projectionCalls = 1;
        stages.endedAt = projectionFinished;
        if (!painted) {
            // WE-M1.5-B-R1 C02/C03: the presentation boundary failed after the canonical result was adopted. A snapshot
            // adoption inside the accepted layer has no inverse and none is invented: the canonical result and the
            // activation that names it stand, the selection this transaction would have published is retired, editing
            // enters the safe non-editable state, and the history still follows the document.
            this.selection.clearSelection();
            this.suspendEditing('the projection painter failed', 'projection');
            const history = this.recordHistory(result, pre, mapped.positions, gesture, commands[0].kind);
            this.diagnostics.record('transaction', 'projectionFailed',
                'applied ' + gesture + ' but the result could not be presented',
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: true,
                status: result.status,
                canonicalAdvanced: true,
                code: 'projectionFailed',
                engineCode: '',
                detail: 'the projection this transaction published could not be presented',
                findings: [],
                commandsApplied: result.commandsApplied,
                mappingSteps: mapped.steps,
                snapshotGeneration: this.snapshotGeneration,
                // The projection this transaction built is not the one in force after a presentation failure: the safe
                // state re-projects the canonical snapshot, and the reported generation is the one actually in force.
                projectionGeneration: this.renderer.projectionId(),
                selectionStatus: 'unavailable',
                projectionFailed: true,
                timing: this.timing(started, stages),
                history,
            };
        }

        const restorationStarted = stageNow();
        let selectionStatus = 'preserved';
        let code: PlaygroundCode | null = null;
        if (mapped.positions === null) {
            // Directive §3.3: an applied result with an unmappable selection keeps the applied result, clears the
            // unavailable selection state and publishes `playground.selectionUnmappable`. Nothing is fabricated in its
            // place and no caret is silently relocated.
            this.selection.clearSelection();
            selectionStatus = 'cleared';
            code = 'selectionUnmappable';
            this.diagnostics.record('transaction', 'selectionUnmappable',
                'applied ' + gesture + ' but the resulting selection could not be mapped',
                this.snapshotGeneration, outcome.projectionId);
        } else {
            const adopted = this.selection.adopt(mapped.positions.anchor, mapped.positions.focus);
            if (adopted.status === 'unmappable') {
                this.selection.clearSelection();
                selectionStatus = 'cleared';
                code = 'selectionUnmappable';
                this.diagnostics.record('transaction', 'selectionUnmappable',
                    'applied ' + gesture + ' but the mapped selection is not addressable in the new projection',
                    this.snapshotGeneration, outcome.projectionId);
            } else {
                selectionStatus = adopted.ok ? 'restored' : 'preserved';
            }
        }
        const restorationFinished = stageNow();
        stages.restorationMs = restorationFinished - restorationStarted;
        stages.restorationCalls = 1;
        // WE-M1.4-P.4.3 §3: this is the documented endpoint of P-7. Everything after it - the diagnostic record and the
        // outcome object - is deliberately outside the interaction interval rather than inside it because the outcome
        // object happened to be built there (P.4.3-R1 F02).
        stages.endedAt = restorationFinished;

        // WE-M1.5-B WP2: the history records the transaction after the interaction interval closes, exactly as the
        // diagnostic record does, so P-6 and P-7 keep the boundaries the accepted P.4.3 contract gives them. The record
        // carries the session's logical selection on each side of the transaction - the coordinate the dispatcher acted
        // on, qualified by the origin snapshot, and the post-transaction coordinate the mapping produced, qualified by the
        // result snapshot (H-24, H-25) - and the guard this session holds rather than one read out of the history at the
        // point of use (H-62).
        const history = this.recordHistory(result, pre, mapped.positions, gesture, commands[0].kind);

        this.diagnostics.record('transaction', null,
            'applied ' + gesture + ' (' + result.commandsApplied + ' command' +
            (result.commandsApplied === 1 ? '' : 's') + ')',
            this.snapshotGeneration, outcome.projectionId);

        return {
            ok: true,
            status: result.status,
            canonicalAdvanced: true,
            code,
            engineCode: '',
            detail: '',
            findings: this.bound(result.diagnostics),
            commandsApplied: result.commandsApplied,
            mappingSteps: mapped.steps,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: outcome.projectionId,
            selectionStatus,
            projectionFailed: false,
            timing: this.timing(started, stages),
            history,
        };
    }

    /**
     * The command-specific post-transaction coordinate (contract §6).
     *
     * The five caret gestures all reduce to mapping the pre-command coordinate with the affinity the table names, which
     * is why there is no separate policy computation here: `downstream` is what makes an insertion, a replacement and a
     * split adopt the position *after* what the user just produced, and the caret's own affinity is what a deletion or a
     * merge needs. A mark command maps the whole selection so the developer keeps the range they formatted.
     */
    private mapPostTransactionSelection(mapping: TransactionMapping | null,
        pre: CanonicalSelection, kind: string): { positions: DocumentSelection | null; steps: number } {
        if (mapping === null) {
            return { positions: null, steps: 0 };
        }
        if (kind === 'setMarks' || kind === 'clearMarks') {
            const mapped = this.engine.mapSelection(mapping, { anchor: pre.anchor, focus: pre.focus }, null);
            if (mapped.status !== 'ok' || mapped.selection === null) {
                return { positions: null, steps: 1 };
            }
            return { positions: mapped.selection, steps: 1 };
        }

        // The coordinate to map, and the affinity to map it with. For a noncollapsed selection the ordered endpoint is
        // the one the policy names; `direction` is the engine's own answer, so this is not a second selection model.
        const forward = pre.direction === 'forward';
        const start = forward ? pre.anchor : pre.focus;
        const end = forward ? pre.focus : pre.anchor;
        let position: DocumentPosition;
        let affinity: string;
        if (kind === 'insertText') {
            position = pre.collapsed ? pre.focus : start;
            affinity = 'downstream';
        } else if (kind === 'replaceSelection') {
            position = start;
            affinity = 'downstream';
        } else if (kind === 'splitBlock') {
            position = pre.focus;
            affinity = 'downstream';
        } else if (kind === 'deleteSelection') {
            position = start;
            affinity = start.affinity;
        } else if (kind === 'mergeBlocks') {
            position = pre.collapsed ? pre.focus : end;
            affinity = position.affinity;
        } else {
            return { positions: null, steps: 0 };
        }

        // The replay reads the affinity of the position it is given (mapping.ts:551); the option below only pins the
        // affinity of the position it returns. A caret captured at the end of a container carries `upstream` (B-19), so
        // supplying the policy affinity here is what makes the §6 table's "caret after what was typed" policy actually
        // move the caret past the inserted text instead of leaving it in front of it.
        const supplied: DocumentPosition = { container: position.container, offset: position.offset, affinity };
        const mapped = this.engine.mapPosition(mapping, supplied, { affinity });
        if (mapped.status !== 'ok' || mapped.position === null) {
            return { positions: null, steps: 1 };
        }
        return { positions: { anchor: mapped.position, focus: mapped.position }, steps: 1 };
    }

    private transactionRefusal(code: PlaygroundCode, detail: string, stages: StageSpan,
        started: number): TransactionOutcome {
        this.diagnostics.record('transaction', code, detail, this.snapshotGeneration, this.renderer.projectionId());
        return {
            ok: false,
            status: 'not-dispatched',
            canonicalAdvanced: false,
            code,
            engineCode: '',
            detail,
            findings: [],
            commandsApplied: 0,
            mappingSteps: 0,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
            selectionStatus: 'preserved',
            projectionFailed: false,
            timing: this.timing(started, stages),
            // A refusal this layer made never reached the engine, so there is no transaction to report to the history and
            // no branch to move.
            history: this.noHistoryRecord('not-dispatched'),
        };
    }

    /**
     * WE-M1.5-B WP4: undo the most recent editing group this session's history holds.
     *
     * The accepted history engine owns the branch and the retained states; this method is the session-level dispatch that
     * puts a restored state into force and reports what happened. It is deliberately not the browser's own undo: directive
     * §4 forbids native browser undo history, and `historyUnsupported` (P.3 §10) remains the code for a request that tries
     * to drive it.
     */
    undo(): HistoryOutcome {
        return this.restore('undo');
    }

    /** WE-M1.5-B WP4: redo the most recently undone editing group. */
    redo(): HistoryOutcome {
        return this.restore('redo');
    }

    /**
     * WE-M1.5-B WP6: the history this session currently holds, as a bounded scalar record.
     *
     * Entry identities and group kinds are reported; the retained states themselves are never handed out, so a caller cannot
     * acquire a document state the session is not showing.
     */
    historySummary(): HistorySummary {
        const retention = this.history.retention();
        return {
            disposed: this.disposed,
            identity: this.history.identity,
            activation: this.historyActivation,
            limits: this.history.limits,
            retention,
            groups: this.history.groups(),
            fault: this.historyFault,
            available: !this.disposed && this.historyFault === '' && this.historyActivation !== null,
            // WE-M1.5-D-R1 F-D03: truncation of the document in force, decided from the counters that stood when this
            // document's activation was established. A disposed session's counters are zeroed, so this reads false there
            // as well; `disposed` is what a host should read for that case.
            documentTruncated: retention.retiredGroups > this.historyDocumentRetiredGroups
                || retention.oversizedEntries > this.historyDocumentOversizedEntries,
        };
    }

    /**
     * WE-M1.5-C WP3: whether this session would attempt an undo or a redo right now.
     *
     * The two halves are read separately because they answer different questions, and a control has to be able to tell
     * them apart: `historyAvailable` is the branch's own trustworthiness (H-56…H-59 and the R1 WP4 fault), and `authorized`
     * is the same ladder `restore` walks before it consults the engine (R1 WP2). A group count of zero with both halves
     * true is "nothing to undo"; either half false is "undo is not available to this session right now", and the session
     * would report the corresponding refusal rather than a restoration.
     */
    historyAvailability(): HistoryAvailability {
        const retention = this.history.retention();
        const historyAvailable = !this.disposed && this.historyFault === '' && this.historyActivation !== null;
        const authorized = !this.disposed && this.snapshot !== null && this.editing && !this.editingSuspended
            && this.compositionRecord === null;
        const reason = this.disposed
            ? 'the session has been disposed'
            : this.historyFault !== ''
                ? 'this session could not extend its history'
                : this.historyActivation === null
                    ? 'this session has no activation for a state to restore'
                    : this.snapshot === null
                        ? 'this session has no document in force'
                        : !this.editing
                            ? 'editing is disabled for this session'
                            : this.editingSuspended
                                ? 'editing is suspended until the projection is recovered'
                                : this.compositionRecord !== null
                                    ? 'a composition is in flight'
                                    : '';
        return {
            disposed: this.disposed,
            historyAvailable,
            authorized,
            undoGroups: retention.undoGroups,
            redoGroups: retention.redoGroups,
            undo: historyAvailable && authorized && retention.undoGroups > 0,
            redo: historyAvailable && authorized && retention.redoGroups > 0,
            reason,
        };
    }

    /** WE-M1.5-C WP3: hand the current availability to the host that owns the Undo/Redo controls. */
    private notifyHistory(): void {
        if (this.historyObserver === null) {
            return;
        }
        this.historyObserver(this.historyAvailability());
    }

    /**
     * WE-M1.5-B WP4/WP5: one history restoration, in either direction.
     *
     * The engine decides whether a restoration is available and performs the snapshot adoption; this method decides what
     * "the session is now in the restored state" means, and it does that in one order. The projection is prepared *before*
     * anything about the session changes, so a restoration this layer cannot present never leaves the session holding a
     * canonical state the page is not showing while still claiming the old projection.
     *
     * Once the projection is in hand, the commit is a single sequence with no failure point left in it: the snapshot and its
     * generation, the navigation state that was qualified by the superseded snapshot, the editing host and bridge, the
     * host's paint, the activation identity the history published for the restored state, the toolbar target and in-flight
     * composition that were captured against a snapshot which no longer exists, and finally the selection - restored through
     * the same post-transaction path an applied transaction uses, with the stored caret or range and the stored affinity,
     * never mapped or relocated (H-25, H-28). A refusal changes none of it: the branch, the snapshot, both generations,
     * the projection and the published selection are exactly as they were (H-46).
     *
     * WE-M1.5-B-R1 WP2 puts the session's editing authorization in front of that. Undo and redo change the document, so they
     * are editing operations and take the same rules as a dispatched transaction: the ladder below runs in the same order
     * the dispatcher's does, and a refusal at any rung leaves both branches, the canonical state, the selection and the
     * activation guard exactly as they were. The order is not arbitrary - a disposed session has no state to speak of, a
     * session with no document has a history but nothing in force to restore (that is `unavailable`, not a refusal), and
     * only then does it matter whether the host is currently allowing edits at all.
     *
     * WE-M1.5-B-R1 WP4 adds the reentrancy guard. The commit sequence replaces the snapshot, the projection, the selection
     * and the guard as one unit; a host callback that runs inside it - the painter being the obvious one - and drives
     * another undo re-enters the sequence over state the outer call no longer holds. The nested call is refused rather
     * than allowed to become a second owner of the same update.
     */
    private restore(direction: 'undo' | 'redo'): HistoryOutcome {
        if (this.disposed) {
            return this.historyRefusal(direction, 'refused', 'sessionDisposed',
                'the session has been disposed, so it holds no history to restore');
        }
        if (this.sessionUpdating) {
            return this.historyRefusal(direction, 'refused', 'reentrant',
                direction + ' was driven while this session was still completing another update');
        }
        if (this.historyFault !== '') {
            return this.historyRefusal(direction, 'unavailable', 'historyUnavailable',
                'this session could not extend its history, so its branches are not trustworthy: ' + this.historyFault);
        }
        if (this.snapshot === null || this.historyActivation === null) {
            return this.historyRefusal(direction, 'unavailable', 'historyNoEntry',
                'this session has no document in force, so its history holds no state to restore');
        }
        if (!this.editing) {
            return this.historyRefusal(direction, 'refused', 'editingDisabled',
                'editing is disabled for this session, so a history restoration is refused');
        }
        if (this.editingSuspended) {
            return this.historyRefusal(direction, 'refused', 'projectionFailed',
                'editing is suspended until the projection is recovered, so a history restoration is refused');
        }
        if (this.compositionRecord !== null) {
            return this.historyRefusal(direction, 'refused', 'compositionActive',
                'a composition is in flight, so a history restoration is refused until it commits');
        }

        this.sessionUpdating = true;
        try {
            return this.restoreLocked(direction);
        } finally {
            this.sessionUpdating = false;
            // WE-M1.5-C WP3: a restoration moves one group between the branches, so the opposite control may have just
            // become available. A refusal moves nothing and pushes the same availability back.
            this.notifyHistory();
        }
    }

    /**
     * WE-M1.5-B-R1 WP4: the restoration itself, once the session has established it may run one.
     *
     * Split out from `restore` so the authorization ladder and the reentrancy flag have one obvious scope: the flag is
     * cleared by a `finally` whether the restoration restored, refused or threw, which is what stops a fault in the
     * commit sequence from leaving the session permanently unable to edit.
     */
    private restoreLocked(direction: 'undo' | 'redo'): HistoryOutcome {
        const result = direction === 'undo'
            ? this.history.undo({ expectedActivation: this.historyActivation })
            : this.history.redo({ expectedActivation: this.historyActivation });

        if (result.status !== 'restored') {
            const code: PlaygroundCode = result.status === 'no-entry'
                ? 'historyNoEntry'
                : result.status === 'unavailable'
                    ? 'historyUnavailable'
                    : result.status === 'no-change'
                        ? 'historyNoChange'
                        : 'historyRefused';
            this.diagnostics.record('history', null,
                direction + ' reported ' + result.status +
                (result.diagnostics.length === 0 ? '' : ': ' + result.diagnostics[0].code),
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: result.status === 'no-change',
                direction,
                status: result.status,
                code,
                engineCode: result.diagnostics[0]?.code ?? '',
                detail: result.diagnostics[0]?.message ?? '',
                findings: this.bound(result.diagnostics),
                canonicalAdvanced: false,
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                selectionStatus: 'preserved',
                projectionFailed: false,
                group: result.group,
                entries: result.group === null ? 0 : result.group.entries.length,
                retention: this.history.retention(),
                truncated: result.truncated,
            };
        }

        const restored = result.snapshot as Snapshot;
        const outcome = this.renderer.render(restored);
        if (outcome === null || !outcome.ok) {
            // The engine has already adopted the state, and a snapshot adoption inside the accepted layer has no inverse,
            // so the canonical result stands. The presentation failure is published exactly as directive §3.3 requires it
            // for a transaction - `canonicalAdvanced: true` with `projectionFailed: true` - and editing enters the safe
            // non-editable state rather than continuing against a projection this session no longer has.
            this.snapshot = restored;
            this.snapshotGeneration += 1;
            this.navigator.releasePreferred();
            this.navigator.releaseGeometry();
            this.historyActivation = result.activation === null ? null : result.activation.identity;
            this.historyLastTransactionAt = null;
            this.historyLastCaret = null;
            this.historyLastGroupKind = '';
            this.formatting.invalidateTarget();
            this.commandTarget = null;
            this.editingHost.withdrawComposition('document state restored');
            this.compositionRecord = null;
            // WE-M1.5-B-R1 WP3: the unavailable selection state is cleared explicitly rather than left holding a caret
            // into a projection this session no longer has. Reporting `selectionStatus: 'unavailable'` while the
            // controller still published the previous selection would be a report the session could not honour.
            this.selection.clearSelection();
            this.suspendEditing(outcome === null ? 'the renderer produced no outcome' : outcome.faults[0].code, 'projection');
            this.diagnostics.record('history', 'projectionFailed',
                direction + ' restored a state this session could not project',
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: true,
                direction,
                status: 'restored',
                code: 'projectionFailed',
                engineCode: '',
                detail: outcome === null ? '' : outcome.faults[0].detail,
                findings: [],
                canonicalAdvanced: true,
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                selectionStatus: 'unavailable',
                projectionFailed: true,
                group: result.group,
                entries: result.group === null ? 0 : result.group.entries.length,
                retention: this.history.retention(),
                truncated: result.truncated,
            };
        }

        this.snapshot = restored;
        this.snapshotGeneration += 1;
        this.navigator.releasePreferred();
        this.navigator.releaseGeometry();
        // WE-M1.5-B-R1 C02: the activation the history published for the restored state replaces the one this session
        // held *before* the host is asked to present it. The previous ordering let a painter that threw leave the new
        // snapshot in force behind the guard for the state it replaced, which is the desynchronisation C02 names; with
        // the guard written first, every later restoration - including one driven from a host callback - is refused
        // against the state actually in force rather than one that no longer is.
        this.historyActivation = result.activation === null ? null : result.activation.identity;
        this.historyLastTransactionAt = null;
        this.applyEditingHost(outcome.root);
        this.bridge.attach(restored, outcome);
        if (!this.paintProjection(outcome.root, 'the restored projection')) {
            // WE-M1.5-B-R1 C02/C03: the engine adopted the state and a snapshot adoption inside the accepted layer has
            // no inverse, so the canonical result and the activation that names it stand. The presentation failure is
            // reported as the projection failure it is, the selection is retired and the displayed surface stops
            // accepting input; no inverse transaction and no rollback mapping is fabricated.
            this.formatting.invalidateTarget();
            this.commandTarget = null;
            this.editingHost.withdrawComposition('document state restored');
            this.compositionRecord = null;
            this.selection.clearSelection();
            this.suspendEditing('the projection painter failed', 'projection');
            this.diagnostics.record('history', 'projectionFailed',
                direction + ' restored a state this session could not present',
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: true,
                direction,
                status: 'restored',
                code: 'projectionFailed',
                engineCode: '',
                detail: 'the restored projection could not be presented',
                findings: [],
                canonicalAdvanced: true,
                snapshotGeneration: this.snapshotGeneration,
                // As for a dispatched transaction, the generation reported is the projection actually in force once the
                // safe state has re-projected the canonical snapshot.
                projectionGeneration: this.renderer.projectionId(),
                selectionStatus: 'unavailable',
                projectionFailed: true,
                group: result.group,
                entries: result.group === null ? 0 : result.group.entries.length,
                retention: this.history.retention(),
                truncated: result.truncated,
            };
        }
        // A restoration supersedes the snapshot, so a toolbar target or an in-flight composition captured against it names
        // state that no longer exists. Both are retired here for the same reason `open()` retires them across a document
        // replacement.
        this.formatting.invalidateTarget();
        this.commandTarget = null;
        this.editingHost.withdrawComposition('document state restored');
        this.compositionRecord = null;

        let selectionStatus: HistoryOutcome['selectionStatus'] = 'preserved';
        let code: PlaygroundCode = 'historyRestored';
        if (result.selection === null) {
            // The entry stored no selection, so the session publishes none rather than leaving the previous one pointing
            // into a projection that has been replaced.
            this.selection.clearSelection();
            selectionStatus = 'cleared';
        } else {
            const adopted = this.selection.adopt(result.selection.anchor, result.selection.focus);
            if (adopted.status === 'unmappable') {
                this.selection.clearSelection();
                selectionStatus = 'cleared';
                code = 'selectionUnmappable';
                this.diagnostics.record('history', 'selectionUnmappable',
                    direction + ' restored a state whose stored selection is not addressable in the new projection',
                    this.snapshotGeneration, outcome.projectionId);
            } else if (adopted.ok) {
                // WE-M1.5-B-R1 WP3: `adopt` is the adoption path, and it already mapped both endpoints through the bridge,
                // wrote them to the page and proved the write with an independent readback before publishing the pair.
                // Re-writing the selection after it would be a second native write of a coordinate the browser was just
                // shown to hold, and a write the readback did not earn. The readback's verdict is the answer.
                selectionStatus = 'restored';
            } else {
                // The pair was addressable but the page write could not be proved, so the session says so rather than
                // claiming the historical selection is in force. `adopt` already decided what the controller retains -
                // the previous selection where that is still coherent, nothing otherwise - so this layer reports the
                // outcome it was given and does not paper over it with a second attempt at a coordinate the readback
                // already rejected.
                selectionStatus = 'unavailable';
                code = 'selectionRestoreUnverified';
                this.diagnostics.record('history', 'selectionRestoreUnverified',
                    direction + ' restored a state whose selection this session could not prove in the page: ' +
                    (adopted.diagnostic?.reason ?? ''),
                    this.snapshotGeneration, outcome.projectionId);
            }
        }
        this.diagnostics.record('history', null,
            direction + ' restored ' + (result.group === null ? 'one state' : result.group.entries.length + ' entr' +
                (result.group.entries.length === 1 ? '' : 'ies')),
            this.snapshotGeneration, outcome.projectionId);
        // WE-M1.6-A WP4: a restoration replaced the document, so the state the person is looking at has a new identity.
        // A token minted here is what tells a host that an export it began against the pre-restoration token described
        // a state that is no longer in force.
        this.noteCommit('restored', this.changeTokens.next());
        return {
            ok: true,
            direction,
            status: 'restored',
            code,
            engineCode: '',
            detail: '',
            findings: this.bound(result.diagnostics),
            canonicalAdvanced: true,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: outcome.projectionId,
            selectionStatus,
            projectionFailed: false,
            group: result.group,
            entries: result.group === null ? 0 : result.group.entries.length,
            retention: this.history.retention(),
            truncated: result.truncated,
        };
    }

    /**
     * WE-M1.5-B-R1 WP2: a history restoration this session declined before consulting the engine.
     *
     * The published `status` distinguishes the two ways a restoration can be declined, because they are different answers
     * to different questions: `refused` means the session would not perform the operation at all, and `unavailable` means
     * it would have, but there is nothing in force to restore. Reporting both as `unavailable` would tell a host that a
     * disabled editor has an empty history, which is not what it observed.
     */
    private historyRefusal(direction: 'undo' | 'redo', status: 'refused' | 'unavailable',
        code: PlaygroundCode, detail: string): HistoryOutcome {
        this.diagnostics.record('history', code, detail, this.snapshotGeneration, this.renderer.projectionId());
        return {
            ok: false,
            direction,
            status,
            code,
            engineCode: '',
            detail,
            findings: [],
            canonicalAdvanced: false,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
            selectionStatus: 'preserved',
            projectionFailed: false,
            group: null,
            entries: 0,
            retention: this.history.retention(),
            truncated: false,
        };
    }

    /**
     * WE-M1.5-B WP2: report a dispatched transaction to the history.
     *
     * The record carries the session's logical selection on each side of the transaction - the coordinate the dispatcher
     * acted on, qualified by the origin snapshot, and the post-transaction coordinate the mapping produced, qualified by
     * the result snapshot (H-24, H-25) - plus the grouping key this session decided and the interval since the previous
     * applied transaction, which is what the accepted inactivity rule closes a group on (H-33). The guard is the identity
     * this session holds rather than one read out of the history at the point of use, so a history this session was never
     * told about reports its own origin-stale refusal instead of splicing a gap into a chain this layer cannot name (H-62).
     *
     * The activation this session holds is replaced only when the record actually established a new state, or when the
     * history says the entry was oversized and adopted the result anyway. A refusal leaves the guard untouched: silently
     * re-reading the current activation would repair a desynchronised guard and hide the fault it exposed.
     *
     * WE-M1.5-B-R1 WP1 adds the caret backstop. The boundary notification is the session's normal way of learning that a
     * caret moved, and the notification can only come from a layer that saw the movement; the dispatcher cannot know that
     * the caret the user is now typing at is a different one from the caret the last entry ended at. So before an entry
     * joins a running group, this layer compares the caret the transaction acted on with the caret the previous applied
     * transaction left. A discontinuity closes the group first, which makes the coalescing rule hold even on an interaction
     * path that never reported a boundary.
     *
     * WE-M1.5-B-R1 WP4 adds the fault guard. Every other non-recording outcome here is a typed answer the history itself
     * gave, and this layer reports it and moves on. A throw out of the recording seam is not an answer - it is the chain
     * being broken at a point this layer cannot account for, and the canonical state has already been adopted by the time
     * the record is attempted. Continuing to append would present the user with an undo history that silently skips what
     * happened, so the activation guard is withdrawn instead: every later record then reports its own origin-stale refusal
     * rather than splicing a gap, and the fault is published on the outcome and in the summary.
     *
     * WE-M1.5-B-R1 C01 extends that to the typed answers that mean the same thing. A history that refuses to record a
     * transaction this session already applied - anything other than the approved oversized-entry outcome, which adopts the
     * result and severs the older branch by rule - is describing a chain this layer cannot name either, so it establishes
     * the same fault. And once a fault is established the seam is not asked again: a broken recording seam that is called
     * once per keystroke is a broken seam that keeps being called, and the fault this layer already holds is the answer.
     */
    private recordHistory(result: TransactionResult, pre: DocumentSelection | null,
        after: DocumentSelection | null, gesture: string, kind: string): TransactionHistoryRecord {
        const elapsed = this.historyLastTransactionAt === null
            ? null
            : Math.max(0, Math.round(stageNow() - this.historyLastTransactionAt));
        const groupKind = this.groupKindFor(gesture, kind);
        // WE-M1.5-B-R1 C01: a fault this session already established is the answer, and it is given without touching the
        // seam that produced it. The caret backstop and the record below would both ask a broken history a second time.
        if (this.historyFault !== '') {
            return {
                recorded: false,
                reason: 'history.recordingFault',
                groupKind: '',
                beforeSelectionStatus: 'absent',
                afterSelectionStatus: 'absent',
                truncated: false,
                retention: this.history.retention(),
                findings: [],
            };
        }
        if (result.status === 'applied' && this.historyFault === '' && pre !== null
            && this.historyLastCaret !== null && groupKind === this.historyLastGroupKind
            && (groupKind === 'typing' || groupKind === 'deletion')
            && !sameStoredCaret(pre, this.historyLastCaret)) {
            this.history.closeGroup();
        }
        let record: HistoryRecordResult;
        try {
            record = this.history.recordTransaction(result, {
                beforeSelection: pre,
                afterSelection: after,
                group: groupKind,
                elapsedMs: elapsed,
                expectedActivation: this.historyActivation,
            });
        } catch (fault) {
            this.historyFault = fault instanceof Error ? fault.message : String(fault);
            this.historyActivation = null;
            this.historyLastCaret = null;
            this.historyLastGroupKind = '';
            this.historyLastTransactionAt = null;
            this.diagnostics.record('history', 'historyRefused',
                'the history could not be extended: ' + this.historyFault,
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                recorded: false,
                reason: 'history.recordingFault',
                groupKind: '',
                beforeSelectionStatus: 'absent',
                afterSelectionStatus: 'absent',
                truncated: false,
                retention: this.history.retention(),
                findings: [],
            };
        }
        if (result.status === 'applied' && !record.recorded && record.reason !== 'history.entryOversized'
            && record.reason !== 'no-change' && record.reason !== 'not-applied') {
            // WE-M1.5-B-R1 C01: the document already moved, and the history has refused to describe the move. That is not
            // an outcome this layer can carry on from, so it is the same fault a throw out of the seam is: the guard is
            // withdrawn, the caret and interval continuity are dropped with it, and every later record and restoration
            // reports the fault rather than a chain this layer cannot name. The approved oversized-entry outcome is
            // excluded above, so retention pressure and a severed branch keep their existing behaviour.
            this.historyFault = 'the history refused to record an applied transaction: ' + record.reason +
                (record.diagnostics.length === 0 ? '' : ' (' + record.diagnostics[0].message + ')');
            this.historyActivation = null;
            this.historyLastCaret = null;
            this.historyLastGroupKind = '';
            this.historyLastTransactionAt = null;
            this.diagnostics.record('history', 'historyRefused',
                'the history could not be extended: ' + this.historyFault,
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                recorded: false,
                reason: 'history.recordingFault',
                groupKind: record.groupKind,
                beforeSelectionStatus: record.beforeSelectionStatus,
                afterSelectionStatus: record.afterSelectionStatus,
                truncated: record.truncated,
                retention: record.retention,
                findings: this.bound(record.diagnostics),
            };
        }
        if (record.recorded || record.reason === 'history.entryOversized') {
            const activation = this.history.currentActivation();
            this.historyActivation = activation === null ? null : activation.identity;
        }
        if (result.status === 'applied') {
            this.historyLastTransactionAt = stageNow();
            // The caret this transaction left is the caret the next coalescible entry must start from. A no-change or
            // refused result adopted nothing, so it neither advances nor invalidates that caret (H-19).
            this.historyLastCaret = after;
            this.historyLastGroupKind = groupKind;
        }
        return {
            recorded: record.recorded,
            reason: record.reason,
            groupKind: record.groupKind,
            beforeSelectionStatus: record.beforeSelectionStatus,
            afterSelectionStatus: record.afterSelectionStatus,
            truncated: record.truncated,
            retention: record.retention,
            findings: this.bound(record.diagnostics),
        };
    }

    /**
     * WE-M1.5-B WP3: the grouping key for one dispatched transaction.
     *
     * The accepted policy coalesces only typing and deletion, so the key is what separates the gestures that may join a
     * running group from the ones that must stand alone. A cut is reported as `single` rather than `deletion` even though
     * its command is `deleteSelection`: coalescing a cut into a typing group would merge two gestures the user did not
     * perform as one continuous activity. A gesture this table does not name gets `single`, which is always a unit.
     */
    private groupKindFor(gesture: string, kind: string): string {
        if (gesture === 'paste') {
            return 'paste';
        }
        if (gesture === 'cut') {
            return 'single';
        }
        if (kind === 'insertText' || kind === 'replaceSelection') {
            return 'typing';
        }
        if (kind === 'deleteSelection') {
            return 'deletion';
        }
        if (kind === 'splitBlock') {
            return 'split';
        }
        if (kind === 'mergeBlocks') {
            return 'merge';
        }
        if (kind === 'setMarks' || kind === 'clearMarks') {
            return 'formatting';
        }
        return 'single';
    }

    /**
     * WE-M1.5-B WP3: close the open group.
     *
     * Caret movement and mouse selection change no content, so they end the typing or deletion group they interrupted rather
     * than joining it or starting a new one (H-31, H-32). `closeGroup` mutates no branch and takes no guard, so a refusal
     * from either interaction can be handled without the history having to be rolled back - which is why the close is
     * conditional on the interaction having succeeded (H-19: a refusal neither extends nor closes a group).
     */
    private closeHistoryGroup(): void {
        if (this.disposed) {
            return;
        }
        this.history.closeGroup();
    }

    /** A transaction this layer never dispatched has no history record; this is the shape of that absence. */
    private noHistoryRecord(reason: string): TransactionHistoryRecord {
        return {
            recorded: false,
            reason,
            groupKind: '',
            beforeSelectionStatus: 'absent',
            afterSelectionStatus: 'absent',
            truncated: false,
            retention: this.history.retention(),
            findings: [],
        };
    }

    /**
     * The published stage breakdown for one dispatch (P.3 §10.4, WE-M1.4-P.4.3 §3, corrected by P.4.3-R1 F02).
     *
     * P-7 is computed independently of the other stages - from the handler's own event entry to `endedAt`, the moment
     * the last stage this dispatch ran finished - and it is not the sum of the other stages. It includes the work between
     * them (the authorization checks, the snapshot handover) that no individual stage accounts for, which is why the
     * contract states the containment relation as P-7 ≥ P-1 + P-2 + P-3 + P-4 + P-5 + P-6 and why the difference is
     * published per sample by the collector rather than left for a reader to derive from stage medians.
     *
     * The endpoint matters. Before R1, P-7 was stopped at the reading taken while this function ran, which is after the
     * diagnostic record and the outcome object were built - a stage the contract does not name, so the interval was
     * larger than the one the contract documents. `endedAt` is taken at the documented endpoint instead, and the
     * unmeasured work after it is simply outside P-7.
     *
     * The six inner stages are disjoint: the handler's selection resolutions are charged to P-2 and removed from P-1
     * (`InteractionTimer.envelope`), so a sum of them is a meaningful quantity. Neither figure is a user-visible latency:
     * browser paint, compositing and any host round trip are outside both (Verification Plan F08), and P-5 stops at the
     * host's synchronous DOM attachment rather than at any paint.
     *
     * `dispatchMs` and `totalMs` are retained from P.3 so a report a developer read then still carries the fields it
     * carried; `totalMs` starts at the dispatcher rather than at the event, which is exactly the difference P-7 exists to
     * make visible.
     */
    private timing(started: number, stages: StageSpan): TransactionTiming {
        const finished = stageNow();
        return {
            eventMs: stages.eventMs,
            eventCalls: stages.eventCalls,
            resolutionMs: stages.resolutionMs,
            resolutionCalls: stages.resolutionCalls,
            transactionMs: stages.transactionMs,
            transactionCalls: stages.transactionCalls,
            mappingMs: stages.mappingMs,
            mappingCalls: stages.mappingCalls,
            projectionMs: stages.projectionMs,
            projectionCalls: stages.projectionCalls,
            restorationMs: stages.restorationMs,
            restorationCalls: stages.restorationCalls,
            interactionMs: stages.enteredAt === null || stages.endedAt === null ? 0 : stages.endedAt - stages.enteredAt,
            interactionCalls: stages.enteredAt === null || stages.endedAt === null ? 0 : 1,
            dispatchMs: stages.transactionMs + stages.mappingMs + stages.projectionMs + stages.restorationMs,
            totalMs: finished - started,
        };
    }

    /**
     * P.3 WP1: mark the projected root as a controlled editing host, or as not one.
     *
     * The attribute is written only where it differs, so a commit that changes nothing writes nothing.
     */
    /**
     * Put the controlled editing-host attribute on a projection root.
     *
     * Two rules make this safe. First, it runs on the *off-page* root, before `bridge.attach` puts an observer on it:
     * the observer watches the published root including its own attributes, so an attribute write after attach would be
     * recorded as an unexpected DOM change and would invalidate the very projection generation the session is about to
     * dispatch against. Second, the non-editing state is the *absence* of the attribute rather than `contenteditable="false"`:
     * a renderer-built root carries no such attribute, so turning editing off costs no mutation at all, and a stale
     * `"false"` left on a root cannot be mistaken for an editing host by a later generation.
     */
    private applyEditingHost(root: HTMLElement | null): void {
        if (root === null) {
            return;
        }
        if (this.editing && !this.editingSuspended) {
            if (root.getAttribute('contenteditable') !== 'true') {
                root.setAttribute('contenteditable', 'true');
            }
        } else if (root.hasAttribute('contenteditable')) {
            root.removeAttribute('contenteditable');
        }
    }

    /**
     * WE-M1.5-B-R1 C02: hand a projection root to the host, and treat a failure at that boundary as a fault.
     *
     * The painter is the only place this layer hands control to the host inside an update, and a host that throws there
     * has already been given a projection this session attached and indexed. Letting the throw escape would leave the
     * canonical snapshot, the activation and the projection each holding a different state, with the reentrancy guard
     * cleared by a `finally` and nothing published about why. The failure is therefore caught at the boundary, recorded,
     * and reported to the caller as a presentation failure; the accepted canonical result is never rolled back for it, and
     * no inverse transaction or rollback mapping is invented to undo it.
     */
    private paintProjection(root: HTMLElement | null, context: string): boolean {
        if (this.painter === null) {
            return true;
        }
        try {
            this.painter(root);
            this.publishedRoot = root;
            return true;
        } catch (fault) {
            this.diagnostics.record('projection', 'projectionFailed',
                context + ' could not be presented: ' +
                (fault instanceof Error ? fault.message : String(fault)),
                this.snapshotGeneration, this.renderer.projectionId());
            return false;
        }
    }

    /**
     * WE-M1.5-B-R1 C03: take the editing surface off the page when this session cannot replace it with a non-editable one.
     *
     * The accepted posture is that the non-editing state is the *absence* of `contenteditable`, written on a root before
     * it is published so the projection observer never sees the write. That covers every path that can build a replacement
     * root. It cannot cover a presentation failure, where the root still on the page is one this session made editable and
     * can no longer vouch for; a displayed surface that keeps accepting input while `isEditingSuspended()` reports the
     * safe state is a second owner of the editing decision. So the attribute is taken off whatever root this layer knows
     * is displayed. Where that root is the one under an observer, the record it produces is a verdict on a generation
     * already refused by the dispatcher's own suspension and projection rungs, and recovery replaces the generation and
     * its observer, so nothing is made to trust a projection this layer damaged.
     */
    private retireDisplayedEditing(): void {
        const projected = this.projectedRoot();
        const published = this.publishedRoot;
        this.publishedRoot = null;
        const retired = new Set<HTMLElement>();
        for (const root of [projected, published]) {
            // One root can be both the projection in force and the one the host put on the page; it is retired once.
            if (root === null || retired.has(root) || !root.isConnected
                || !root.hasAttribute('contenteditable')) {
                continue;
            }
            retired.add(root);
            root.removeAttribute('contenteditable');
            this.diagnostics.record('editing', 'projectionFailed',
                'the displayed projection was withdrawn from editing: ' +
                (root === projected ? 'the projection in force' : 'the superseded projection still on the page'),
                this.snapshotGeneration, this.renderer.projectionId());
        }
    }

    /**
     * WE-M1.5-B-R1 WP1: the session's half of a caret boundary.
     *
     * Directive §10.5 and the WP3 table name one behaviour for both ways a caret can move: the open typing or deletion
     * group is closed and nothing is recorded. The kind is carried because the two arrive from different native events -
     * a `selectionchange` this layer did not author, and a `keydown` navigation - and a host that owns a history may need
     * to tell them apart. It retires nothing of its own: the accepted layer leaves a retained toolbar command target in
     * place across a keyboard navigation and lets it go stale by generation, which is what makes the next formatting
     * request refuse through its own code (F-P3-07). The probe-driven path releases its target beside this call, exactly
     * where the accepted code always has, so closing a group never changes what the toolbar reports.
     */
    private caretBoundary(kind: 'capture' | 'navigation'): void {
        this.closeHistoryGroup();
    }

    /**
     * WE-M1.5-B WP3 / R1 WP1: take in a selection the host established by pointing at the page.
     *
     * A mouse selection is caret movement by another name - it changes no content - so it closes the typing or deletion
     * group it interrupted rather than joining it. R1 narrows that to a selection that actually moved the caret: an
     * unchanged capture interrupted nothing, and closing a group on it would let a host that re-asserts the same selection
     * shred a continuous typing group into single-entry groups.
     */
    selectionCapture(): InteractionOutcome {
        const captured = this.selection.captureAtBoundary();
        if (captured.caretMoved) {
            this.caretBoundary('capture');
        }
        return captured.outcome;
    }

    /** P.2c WP4: write the canonical selection back to the current projection. */
    selectionRestore(): InteractionOutcome {
        return this.selection.restore();
    }

    /**
     * WE-M1.4-P.4.2b-R1 F-P42b-04: restore the canonical selection into the page and report whether the browser established
     * it.
     *
     * Directive §6 is explicit that re-qualifying the *canonical* selection is not proof the native one was restored, so the
     * write and its independent readback are both performed here. `SelectionController.restore` already refuses to publish
     * a selection it could not verify, so its verdict is the answer rather than a second guess. Focus is not stolen: when
     * the page's current focus sits outside this projection, the interaction belongs to another control and this session
     * reports the refusal instead of moving a caret into its own surface.
     */
    private restoreAndVerifyNativeSelection(): boolean {
        const root = this.projectedRoot();
        if (root === null) {
            return false;
        }
        const active = root.ownerDocument.activeElement;
        // F-P42b-04: focus that belongs to another control is not this editor's to disturb. `body` and the document
        // element are what a document reports when no control holds focus at all, so they are not foreign controls and
        // do not decline the write; a node outside this projection that is neither of them is.
        const neutral = active === null
            || active === root
            || active === root.ownerDocument.body
            || active === root.ownerDocument.documentElement;
        if (!neutral && this.renderer.provenanceOf(active) === null) {
            return false;
        }
        return this.selection.restore().ok;
    }

    /**
     * P.2c WP5 / P.4.2a WP1: one keyboard caret navigation.
     *
     * `control` says whether a platform word/page modifier was held, which is what separates Ctrl+Left from Left and
     * Ctrl+Home from Home. The gesture is then decided by the same authority table the `keydown` handler consults, so
     * the Playground probe cannot drive a navigation the real keyboard would not drive (directive §2.3).
     *
     * Directive §10.5: a navigation that moved the caret leaves a formatting command target pointing at a position that
     * no longer exists. The target is released here rather than in the controller, because the target is the session's
     * to hold and the accepted P.3 ownership, invalidation and consumption rules are the session's to enforce. A
     * no-change result moves nothing and so retires nothing.
     */
    selectionNavigate(key: string, shift: boolean, control?: boolean): InteractionOutcome {
        const outcome = this.selection.navigate(key, shift, control === true);
        const moved = navigationMoved(outcome);
        if (moved && this.commandTarget !== null) {
            this.releaseCommandTarget();
        }
        // WE-M1.5-B WP3 / R1 WP1: a caret movement closes the open group, but only when it actually moved. A no-change
        // result interrupted nothing, and a refused navigation must not close a group it did not perform (H-19). The
        // boundary is the same one the native keydown path reports, so the probe and the keyboard cannot disagree.
        if (moved) {
            this.caretBoundary('navigation');
        }
        return outcome;
    }

    /** P.4.2a §14: the most recent navigation, as a bounded scalar record. */
    selectionNavigation(): NavigationReport | null {
        return this.selection.navigationSummary();
    }

    /**
     * R1-03 (F-P42a-03): the bounded, DOM-free shape of the navigation geometry this session currently retains.
     *
     * Directive §5.4 asks for deterministic state inspection rather than garbage-collection timing, so a host can observe
     * "nothing retained" after a release path. The shape is scalars only: the projected element is reported as whether an
     * entry exists and is still connected, never as a reference.
     */
    navigationGeometry(): { cacheEntry: boolean; lineCount: number; blockConnected: boolean; caretHintEntry: boolean;
        preferredEntry: boolean; } {
        return this.navigator.geometryRetained();
    }

    /** P.2c WP6: the bounded selection inspector record. */
    selectionSummary(): SelectionSummary {
        return this.selection.summary();
    }

    /** P.2c WP6: the controller's counters, so a host can show that repeated interaction retains no state. */
    selectionCounters(): SelectionCounters {
        return this.selection.countersSummary();
    }

    /**
     * P.2c WP1: the projection-integrity accounting line.
     *
     * Section 10 of the plan reports verification work separately from charged, reserved and delegated work, so a host
     * can show what one generation's drain and text comparisons cost without folding them into the conversion totals.
     * The record belongs to a single projection generation and every field is a bounded scalar.
     */
    projectionVerification(): BridgeVerification {
        return this.bridge.verificationSummary();
    }

    /**
     * The projected root, or null when nothing is projected.
     *
     * R1 F03: this is the projection in force, not the most recent attempt. A refused replacement leaves the root
     * the page is already showing available, rather than reporting nothing.
     */
    projectedRoot(): HTMLElement | null {
        const outcome = this.renderer.activeOutcome();
        return outcome === null || !outcome.ok ? null : outcome.root;
    }

    /** The scalar state of the session. Nothing here retains a snapshot, a mapping or a DOM node. */
    summary(): SessionSummary {
        // R1 F03: the counts describe the projection actually in force, so a refused replacement reports the document
        // still being shown rather than the attempt that was rejected.
        const outcome = this.renderer.activeOutcome();
        const projected = outcome !== null && outcome.ok;

        return {
            disposed: this.disposed,
            hasDocument: this.snapshot !== null,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
            snapshotIdentity: this.snapshot === null ? null : this.snapshot.identity,
            revision: this.snapshot === null ? null : this.snapshot.revision,
            structuralNodes: projected ? outcome.nodes : null,
            projectedElements: projected ? outcome.elements : null,
            projectedTextUnits: projected ? outcome.textUnits : null,
            placeholders: projected ? outcome.placeholders : null,
            readOnlyProjections: projected ? outcome.readOnly : null,
            linkAffordances: projected ? outcome.linkAffordances : null,
        };
    }

    /** The bounded diagnostic summary. */
    diagnosticsSummary() {
        return this.diagnostics.summary();
    }

    /**
     * R1 F06: the diagnostic window as it may be handed across the interop boundary.
     *
     * The per-record payload cap bounds one record; this bounds the whole response. The number of records removed is
     * reported rather than left implicit, so a developer can tell a trimmed tail from the complete retained set.
     *
     * CP0 C03: `responseOverheadBytes` is the fixed cost of the envelope the caller publishes this window inside.
     * The caller measures it with `serializedBytes` rather than estimating it, so the reported size bounds the
     * complete browser-to-host response instead of only the window within it.
     */
    diagnosticsPublished(responseOverheadBytes = 0): DiagnosticSummary {
        return this.diagnostics.publish(responseOverheadBytes);
    }

    /**
     * WE-M1.4-P.4.3 §3: the bounded stage aggregates for the interactions this session has dispatched.
     *
     * Counts and aggregates only, over the retained window, with `basis` naming whether that window is the whole session
     * or only its tail. The samples themselves stay inside the collector: publishing them would make the response size
     * grow with the sample allowance for no measurement gain, and the contract asks for the stage statistics, not for a
     * per-interaction log.
     */
    performanceSummary(): PerformanceSummary {
        return this.performance.summary();
    }

    /**
     * WE-M1.4-P.4.3 §3: empty the retained sample window.
     *
     * The window is already bounded, so this is not how retention is kept under control - it is how a developer or a
     * benchmark isolates one measurement window. Only the samples are cleared: the document, its transactions, its
     * mappings and its diagnostics are untouched, and nothing about the cleared samples is retained.
     */
    performanceClear(): void {
        this.performance.clear();
    }

    /** WE-M1.4-P.4.3 §3: the aggregates as they may cross the interop boundary, measured against the response budget. */
    performancePublished(responseOverheadBytes = 0): PerformanceSummary {
        return this.performance.publish(responseOverheadBytes);
    }

    /** WE-M1.4-P.4.3 §6: the sample allowance this session actually enforces, as a scalar. */
    performanceSampleAllowance(): number {
        return this.allowances.maxPerformanceSamples;
    }

    /**
     * WE-M1.6-A-R1 (F-A05): whether this session's resources have already been released.
     *
     * A caller that owns something *outside* the session — the production adapter's engine root claim — needs to know
     * whether a disposal it attempted actually released this session, so it releases its own resource exactly once
     * instead of on every attempt. `dispose()` returning false does not by itself say which of the two happened: a
     * declined disposal left everything in place, and a completed one did not.
     */
    isDisposed(): boolean {
        return this.disposed;
    }

    /**
     * Dispose the session.
     *
     * Idempotent: a second disposal is a no-op, and every later operation reports `sessionDisposed` rather than
     * throwing. The projection is detached, every DOM handle is released, the diagnostic store is cleared and the
     * snapshot reference is dropped, so a disposed session cannot keep a document alive through a closure.
     */
    dispose(): boolean {
        // WE-M1.5-B-R1 C02: disposal releases every piece of state an in-progress update is in the middle of replacing.
        // A host callback that disposed the session partway through an update would have the outer update finish over
        // released collaborators, so the disposal is declined while an update is incomplete; the caller disposes once the
        // update it is running inside has returned.
        if (this.sessionUpdating) {
            this.diagnostics.record('session-dispose', 'reentrant',
                'a disposal was attempted while this session was still completing another update',
                this.snapshotGeneration, this.renderer.projectionId());
            return false;
        }
        this.sessionUpdating = true;
        try {
            return this.disposeLocked();
        } finally {
            this.sessionUpdating = false;
        }
    }

    /** WE-M1.5-B-R1 C02: the disposal itself, once the session has established it may run one. */
    private disposeLocked(): boolean {
        if (this.disposed) {
            return false;
        }
        this.disposed = true;
        // P.3: disposal withdraws the controlled editing host along with everything else this session owns, so the
        // status readout cannot keep reporting an editing surface that has been taken off the page.
        this.editing = false;
        this.editingSuspended = false;
        this.suspensionOrigin = '';
        // P.2c WP2: the listeners and the retained selection go away with the session, so a disposed session cannot
        // keep a document alive through a selection closure any more than it can through a snapshot reference.
        this.selection.dispose();
        this.editingHost.dispose();
        // P.3 §7.2: a retained toolbar command target is released with the session, so disposal cannot leave a
        // generation-qualified canonical selection reachable through a closure.
        this.formatting.dispose();
        this.commandTarget = null;
        // WE-M1.4-P.4.2b: the composition record goes with the session. `editingHost.dispose()` releases the host's own
        // composition state; the record is the session's to hold, and an owned resource must not depend on a collaborator's
        // disposal order to be released.
        this.compositionRecord = null;
        // P.3 WP6: the clipboard listeners and the last clipboard report go away with the session. The report holds
        // bounded scalars rather than clipboard text, but releasing it keeps disposal free of any retained content.
        this.clipboard.dispose();
        // WE-M1.5-B WP1: the history is owned by the session, so disposal releases it rather than leaving the retained
        // states reachable through a closure. `dispose()` releases every snapshot the history still holds and marks the
        // history unusable, so a disposed session cannot keep a document alive any more than it can through a snapshot
        // reference of its own. The activation and the grouping interval go with it: a disposed history reports its own
        // disposed status rather than accepting a guard from a session that no longer exists.
        this.history.dispose();
        this.historyActivation = null;
        this.historyLastTransactionAt = null;
        this.historyLastCaret = null;
        this.historyLastGroupKind = '';
        // R1-03 (F-P42a-03): the navigator is owned by the session rather than by the selection controller, so disposal
        // releases its retained navigation geometry explicitly. `selection.dispose()` would already route here, but the
        // session is the ownership boundary the lifecycle table names, and an owned resource must not depend on a
        // collaborator's disposal order to be released.
        this.navigator.releaseGeometry();
        this.bridge.detach();
        this.renderer.dispose();
        this.diagnostics.clear();
        // WE-M1.4-P.4.3 §6: the performance samples go with the session. A detached Playground that kept its ring would
        // be unbounded retention of measurement data across a reopen, which is the case the lifecycle scenarios exercise.
        this.performance.clear();
        this.snapshot = null;
        this.diagnostics.record('session-dispose', null, 'session disposed', this.snapshotGeneration, this.renderer.projectionId());
        // WE-M1.5-C WP3: the last occasion the directive lists. The history is released, so the availability pushed here
        // is the one that says so: a control still on the page stops offering a restoration rather than keeping the state
        // it had when the session was taken off it.
        this.notifyHistory();
        return true;
    }

    /**
     * P.2c WP3: the bridge seam for a selection endpoint, from the browser's side.
     *
     * The affinity arrives as a plain string because that is how the engine types `DocumentPosition.affinity`, and it is
     * passed through without a default: the bridge is the single authority for the affinity vocabulary and refuses a
     * spelling it does not define, so an unknown affinity can never be silently relocated to one the bridge does define.
     */
    private domPositionForSelection(node: Node, domOffset: number, affinity: string): BridgeCoordinate | BridgeRefusal {
        return this.bridge.mapDomPosition(node, domOffset, affinity);
    }

    /** P.2c WP3: the bridge seam for a selection endpoint, from the canonical side. See `mapLogicalPosition`. */
    private logicalPositionForSelection(container: SnapshotAddress, offset: number, affinity: string):
        BridgeCoordinate | BridgeRefusal {
        return this.bridge.mapLogicalPosition(this.snapshot, container, offset, affinity);
    }

    /**
     * P.2c WP1: the controller's one controlled projection recovery.
     *
     * `render()` re-projects the accepted snapshot without re-reading any input, so the snapshot is preserved and mutated
     * DOM content is never imported into it. The painter then places the new root on the page, which is what makes the
     * recovered coordinates addressable again; without a painter the recovery still retires the old projection, and the
     * bridge's accepted on-page check refuses coordinates in a root that is not on the page.
     */
    private recoverProjection(): boolean {
        if (this.snapshot === null) {
            return false;
        }
        const outcome = this.renderer.render(this.snapshot);
        if (outcome === null || !outcome.ok) {
            // WE-M1.5-C WP0: a recovery this layer could not complete must not leave the session reporting an editing
            // surface it has stopped presenting. When a projection fault established the suspension, the surface still on
            // the page is one this layer made editable and can no longer vouch for, so it is withdrawn from editing. A
            // refused refresh while the session is *not* suspended leaves the previous projection intact and in force,
            // exactly as it was, so nothing is retired in that case.
            if (this.editingSuspended) {
                this.retireDisplayedEditing();
            }
            this.notifyHistory();
            return false;
        }
        // WE-M1.5-C-R1 F-C01: the suspension a projection fault established is lifted here, before the replacement root
        // is made the editing host, for exactly the reason `setEditingLocked` gives: `applyEditingHost` writes the attribute
        // only while the session is authorized and not suspended, so a lift after the write would attach and paint a root
        // the session has just stopped presenting as non-editable, and the page would then be showing a surface that keeps
        // refusing input while `isEditing()` reports the recovered authorization. The write therefore happens on the off-page
        // root, which the projection observer does not watch, so the recovery introduces no unexpected projection mutation.
        // Only a projection-origin suspension is lifted: a suspension the host or an active composition established is not
        // this layer's to end, and an explicitly read-only session is not lifted at all, because `this.editing` is untouched
        // here and is what `applyEditingHost` tests alongside the suspension.
        if (this.editingSuspended && this.suspensionOrigin === 'projection') {
            this.editingSuspended = false;
            this.suspensionOrigin = '';
        }
        this.applyEditingHost(outcome.root);
        this.bridge.attach(this.snapshot, outcome);
        if (!this.paintProjection(outcome.root, 'the recovered projection')) {
            // WE-M1.5-B-R1 C02: a recovery whose presentation boundary threw is reported as a recovery that did not
            // happen, so the caller re-establishes the projection rather than continuing over coordinates the host never
            // put on the page. WE-M1.5-C-R1 F-C01: the lift above has already cleared the suspension, so `suspendEditing`
            // is not inert here and re-enters the safe state; the freshly painted surface is then retired directly as well,
            // because `suspendEditing` builds its own replacement and may not be able to present that either. The caller
            // still sees a recovery that returned false, and the session is found suspended with the displayed DOM
            // non-editable, which is the state every other failed presentation gives.
            this.suspendEditing('the projection painter failed', 'projection');
            this.retireDisplayedEditing();
            this.notifyHistory();
            return false;
        }
        // R1-03: the retained selection is revalidated here rather than inside `render`, and after the recovered root is
        // on the page. A revalidation that ran before the painter had placed the root could only ever be refused by the
        // bridge's on-page check, so a recovery could never preserve a selection whose logical coordinates are still valid.
        this.selection.requalifyForProjection();
        // WE-M1.4-P.4.2b: this is the controlled recovery a composition commit performs on its own behalf, so the
        // composition record is re-qualified onto the projection now in force rather than retired. The snapshot did not
        // move, so the record's snapshot qualification is unchanged and still true; a snapshot replacement retires it
        // outright (see `open`).
        this.requalifyCompositionRecord();
        // WE-M1.5-B-R1 C03: a successful recovery is the way back from a projection failure, and the suspension the failure
        // established was lifted above, before the recovered root was presented. The canonical snapshot and the history
        // activation still match each other - recovery re-renders the snapshot this session holds and never rewinds the
        // history - so the session is left authorized, editable on the page, and addressed by the same activation.
        // WE-M1.5-C WP3: projection recovery is the other half of the occasion above. A recovery this session could not
        // complete is reported at its own return points above; this one re-synchronizes the authorization, so the controls
        // are told what the session is now actually able to do.
        this.notifyHistory();
        return true;
    }

    /**
     * P.3 §5.1: author the `newId` a `splitBlock` command needs.
     *
     * The policy contract §7 requires is the one Q-P06 recorded: a session-local deterministic counter, each candidate
     * checked for collision against the current snapshot through the published identity query. Nothing here is random
     * or derived from a clock, so the same gesture sequence on the same document produces the same identities and a
     * verification run can state them exactly. The candidate shape stays inside the authored-identity alphabet
     * `[A-Za-z0-9_-.:]` and at most 64 characters, and the attempt bound keeps the worst case finite.
     */
    private authorNewId(): string | null {
        if (this.snapshot === null) {
            return null;
        }
        for (let attempt = 0; attempt < ID_ATTEMPT_LIMIT; attempt += 1) {
            this.identitySequence += 1;
            const candidate = 'we-p3-' + this.identitySequence;
            if (candidate.length > 64) {
                this.identitySequence -= 1;
                return null;
            }
            if (this.engine.findById(this.snapshot, candidate, null).status !== 'found') {
                return candidate;
            }
        }
        return null;
    }

    private refuse(code: PlaygroundCode, detail: string, classification: string | null, nodeCount: number | null): OpenOutcome {
        return {
            ok: false,
            classification: classification === null ? 'playground' : classification,
            code,
            findings: [],
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
            nodeCount: nodeCount === null ? 0 : nodeCount,
            render: null,
        };
    }

    /**
     * Bound engine findings for display, without using them to decide anything (allowances F07.6/F07.7, R1 F06).
     *
     * R1 bounds every variable-length field, including the finding's path: a long canonical path is unbounded text
     * from the document's point of view, and a host that escapes quotes expands it again on the wire. Each cut is
     * reported by its own indicator rather than being silently applied.
     */
    private bound(findings: Finding[]): BoundedFinding[] {
        const kept: BoundedFinding[] = [];
        for (let index = 0; index < findings.length && index < this.allowances.maxDiagnosticRecords; index += 1) {
            const finding = findings[index];
            const message = capText(finding.message, this.allowances.maxDiagnosticPayloadChars);
            const path = capText(finding.path ?? '', this.allowances.maxDiagnosticPayloadChars);
            kept.push({
                code: finding.code,
                severity: finding.severity,
                message: message.text,
                messageTruncated: message.truncated,
                path: path.text === '' ? null : path.text,
                pathTruncated: path.truncated,
            });
        }
        return kept;
    }
}

/**
 * The canonical text of a valid empty document: one section holding one empty paragraph.
 *
 * The paragraph carries an empty `content` collection rather than no content at all, so the document is a supported
 * caret target from the moment it is created.
 */
const EMPTY_DOCUMENT_TEXT = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [
        {
            id: 's1',
            blocks: [
                { id: 'p1', type: 'paragraph', content: [] },
            ],
        },
    ],
});

/** The published form of a Playground code, re-exported so a caller does not import two modules for one label. */
export function playgroundCodeText(code: PlaygroundCode): string {
    return codeText(code);
}

/** A fault shape is re-exported so the host can type a render fault without importing the renderer. */
export type SessionRenderFault = RenderFault;
