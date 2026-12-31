// WE-M1.4-P.1 (WP4): the Playground host.
//
// This is the presentation and document-control layer the Blazor page drives. It owns exactly one editor session,
// puts that session's projection into one container element, and turns every session result into a plain JSON-safe
// record so nothing engine-shaped crosses the interop boundary.
//
// The host is deliberately thin: it does not read documents, project them or decide anything about them. Every
// operation is delegated to the session, which is the single owner of the document (AD-P01). What the host adds is
// only the affordances a developer needs - New, Open, Samples, Export, Inspect - and the DOM plumbing that puts a
// projection on the page.
//
// There is no editing affordance here at all. P.1 has no toolbar, no keyboard handling and no mutation path, so there
// is nothing in this layer that could change a document.
//
// R1 adds three things to this layer, none of which is an editing affordance:
//   - F04: a real browser-local file-open control. The browser hands this layer a File object, the import allowance is
//     checked against `File.size` before any contents are read, and the read is checked against the host's lifecycle
//     when it completes, so a superseded or disposed host can never replace a newer document;
//   - F05: the host releases everything it owns on detach - the projection, the session, the engine root, the file
//     listener and the selected file - so replacing a host cannot leave an obsolete one alive;
//   - F06: every response this layer hands across the interop boundary is measured in its serialized encoding and
//     trimmed to an aggregate budget, with the omission reported. Canonical export content is the one thing that is
//     never trimmed, because it leaves as an object URL rather than as a message.
//
// R1 F03 also changes what a refused replacement paints: the host only writes to the container when a projection
// completed, so a rejected document leaves the page showing the document it was already showing.

// CP0-WP2: the Playground depends on the browser layer through its entry module only. The published artifact therefore
// carries one import of that module instead of a second copy of its implementation (D-P01-02), which is what keeps one
// editor runtime per page.
import {
    EditorSession, EngineModule, isEngineModule, PLAYGROUND_ROOT,
    DEFAULT_ALLOWANCES, PresentationAllowances, capText, escapeByteFor, serializedBytes, utf8Length,
    RENDERER_STYLESHEET, STYLESHEET_MARKER,
    PlaygroundCode, codeText, BridgeAffinity,
    HistoryOutcome, HistoryAvailability,
    FormatOutcome, ToolbarSummary,
    COLOR_PALETTE, HIGHLIGHT_PALETTE,
} from '../../browser/src/index';
import { projectInspectorJson, InspectorOutcome, inspectorCodeText } from './inspectorJson';
import { projectPerformancePanel, PERFORMANCE_DISCLAIMER } from './perfPanel';
import type { PerformancePanel } from './perfPanel';
import { SAMPLE_NAMES, SAMPLE_DESCRIPTIONS, sampleText } from './samples';

/**
 * The page's document-supply control, named by this layer rather than read out of a Blazor field.
 *
 * Blazor's `@bind` would need a server round trip for every paste before the text could reach the session. Reading
 * the element here keeps document text browser-local (AD-P03) and means the value the developer sees is the value
 * that is opened.
 */
export const OPEN_INPUT_ID = 'we-playground-open';

/**
 * The page's file-selection control (R1 F04).
 *
 * Named here for the same reason as the open control: the browser layer owns the element it reads. The page passes this
 * id to `bindFile`, and the selected File object never travels through C# in either direction.
 */
export const FILE_INPUT_ID = 'we-playground-file';

/**
 * WE-M1.4-P.4.1-R1 (WP3): the page's sample selector.
 *
 * Read here for the same reason as the open and file controls: which sample to open is a document choice, so the
 * selector's value stays browser-local and the page only reports that the person made a selection.
 */
export const SAMPLE_SELECT_ID = 'we-playground-sample';

/**
 * P.2b: the page's coordinate-probe control.
 *
 * Named here for the same reason as the other two controls this layer reads: the request is a coordinate, and reading
 * it here keeps the bridge call inside the browser layer (AD-P03) - the page only names the element and clicks the
 * button. What comes back is a scalar report: no DOM node, no provenance record, no coordinate index and no engine
 * handle is ever published across the interop boundary (directive section 11).
 */
export const PROBE_INPUT_ID = 'we-playground-probe';

/**
 * P.2c WP6: the page's selection-interaction control.
 *
 * Read by this layer for the same reason as the probe control: the request names an action and, for a navigation, a
 * key name, so nothing about the browser's selection or the document comes in through C#, and nothing but scalars
 * goes back out (directive section 11, WP6).
 */
export const SELECTION_INPUT_ID = 'we-playground-selection';

/**
 * P.3 WP5: the toolbar control group.
 *
 * The page owns the buttons; this layer owns the one listener it needs on them. A toolbar control can take focus, and
 * taking focus can discard the native selection the user meant to format, so the command target is captured on
 * `mousedown` - before the browser moves focus - rather than when the command runs, by which time the selection the
 * developer had is already gone (directive §7.2).
 */
export const TOOLBAR_ID = 'we-playground-toolbar';

/**
 * P.3 WP5: the page's colour, highlight and hyperlink entry controls.
 *
 * Read by this layer for the same reason as the probe and selection controls: a colour and an href are document content,
 * so reading them here keeps them out of C# in both directions. The value is validated against the accepted mark
 * vocabulary and the presentation layer's URI policy in the browser layer, so the page cannot put an unsupported colour
 * or an unsafe URI into the document.
 */
export const COLOR_INPUT_ID = 'we-playground-color';
export const HIGHLIGHT_INPUT_ID = 'we-playground-highlight';
export const LINK_INPUT_ID = 'we-playground-link';

/**
 * WE-M1.5-C WP2: the page's Undo and Redo controls.
 *
 * Named here for the same reason as the toolbar group and the colour controls - one owner for the id, and the browser
 * layer binds what it needs to them itself. What this layer owns over the two buttons is their enabled state and nothing
 * else: the session pushes the availability, and the host writes the one attribute the browser reads. The page's markup
 * deliberately carries no `disabled` binding for them, because a Blazor re-render after a command would otherwise put back
 * the attribute the session has since taken away.
 */
export const UNDO_BUTTON_ID = 'we-playground-undo';
export const REDO_BUTTON_ID = 'we-playground-redo';

/**
 * P.2b: the longest child-index path a probe report may carry.
 *
 * A projected tree can be as deep as the node allowance, so the path is bounded on its own rather than being left to
 * the aggregate response budget alone, and the cut is reported rather than left to the reader's guess.
 */
const PROBE_PATH_MAX_ENTRIES = 64;

/**
 * P.2c WP6: the longest key name a selection request may name.
 *
 * The vocabulary is the browser's, not this layer's - an unrecognised key is refused by the controller with its own
 * code rather than being filtered out here - so the request grammar only bounds the string.
 */
const SELECTION_KEY_MAX_CHARS = 32;

/**
 * The widest a JSON number for a safe integer can be. `fitFindings` reserves two of these because the two counters
 * it writes (`findingsOmitted`, `responseBytes`) are not known when the envelope is measured.
 */
const COUNTER_DIGITS = 19;

/**
 * CP0 C03: the fixed cost of the `{ kind: 'outcome', outcome: ... }` envelope every HostOutcome is published inside.
 * Measured once with the same encoder the fitters use, so a reported `responseBytes` bounds the complete response.
 * Exported so verification can state the envelope cost rather than assume it away.
 */
export const OUTCOME_WRAPPER_BYTES = wrapperBytes('outcome', 'outcome');

/** CP0 C03: the fixed cost of the `{ kind: 'probe', probe: ... }` envelope a coordinate report is published inside. */
export const PROBE_WRAPPER_BYTES = wrapperBytes('probe', 'probe');

/** P.2c WP6: the fixed cost of the `{ kind: 'selection', selection: ... }` envelope an inspector record is published inside. */
export const SELECTION_WRAPPER_BYTES = wrapperBytes('selection', 'selection');

// P.3: the fixed cost of the four editing envelopes, measured the same way as the three above so the fitters and the
// response-budget verification share one figure for each.
export const FORMAT_WRAPPER_BYTES = wrapperBytes('format', 'format');
export const TOOLBAR_WRAPPER_BYTES = wrapperBytes('toolbar', 'toolbar');
export const EDITING_WRAPPER_BYTES = wrapperBytes('editing', 'editing');
export const CLIPBOARD_WRAPPER_BYTES = wrapperBytes('clipboard', 'clipboard');
export const HISTORY_WRAPPER_BYTES = wrapperBytes('history', 'history');
export const HISTORY_STATE_WRAPPER_BYTES = wrapperBytes('history-state', 'historyState');

/** A document control's result. Every field is JSON-safe, which is what lets Blazor deserialize it. */
export interface HostOutcome {
    ok: boolean;
    /** What the control did, in one line. */
    detail: string;
    /** CP0 C03: true when `detail` was cut to the diagnostic payload allowance. Absent when nothing was cut. */
    detailTruncated?: boolean;
    /** The Playground code when this layer refused, otherwise null. */
    code: string | null;
    /** The canonical classification the boundary reported, or `playground` when this layer declined first. */
    classification: string;
    /** The engine's own findings, bounded field by field by the session. */
    findings: {
        code: string;
        severity: string;
        message: string;
        messageTruncated: boolean;
        path: string | null;
        pathTruncated: boolean;
    }[];
    /** R1 F06: findings removed to fit the aggregate response budget, reported rather than hidden. */
    findingsOmitted: number;
    /** R1 F06: serialized size of this envelope as published, measured after JSON encoding. */
    responseBytes: number;
    /** Generations now in force. */
    snapshotGeneration: number;
    projectionGeneration: number;
    /** Structural occurrences and projection counters for the current state. */
    nodeCount: number;
    projectedElements: number;
    placeholders: number;
    readOnlyProjections: number;
    linkAffordances: number;
    /** True when the projection is on the page. */
    attached: boolean;
}

/** The host's own state, for the status strip. */
export interface HostSummary {
    attached: boolean;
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
    diagnosticRecords: number;
    latestDiagnostic: string | null;
    /** True while this host holds a claimed root in the engine's registry. */
    engineRootRegistered: boolean;
    /** P.3: whether the projection in force is a controlled editing host. */
    editing: boolean;
}

/**
 * P.2b: a bounded coordinate-probe report.
 *
 * Every field is a scalar. The two coordinate sides are named by what they are - a canonical container path spelled
 * out as text and a browser child-index path - rather than by the things they address, because a DOM node, a provenance
 * record, a coordinate index and an engine handle must not be serialized across the interop boundary. The accounting
 * fields beside them are the bridge's own charged-step and aggregate-entry figures, so a developer can see the gate a
 * refusal came from without the report becoming a dump of internal state.
 */
export interface ProbeReport {
    ok: boolean;
    /** Which conversion ran, or null when the request never reached one. */
    direction: 'domToLogical' | 'logicalToDom' | null;
    /** The Playground code when the bridge refused, otherwise null. */
    code: string | null;
    /** The bridge's own machine-readable reason, capped to the diagnostic payload allowance. */
    reason: string;
    reasonTruncated: boolean;
    /** The canonical side: each structural step spelled `container/index`, joined with `, `. */
    containerPath: string | null;
    containerPathTruncated: boolean;
    logicalOffset: number | null;
    /** The browser side: the child-index path from the projected root, and the DOM offset within that node. */
    domPath: number[] | null;
    domPathTruncated: boolean;
    domOffset: number | null;
    /** The renderer's provenance kind for the resolved node, and whether it carries a coordinate. */
    nodeKind: string | null;
    nodeAddressable: boolean | null;
    /** The affinity the conversion resolved with, as the bridge understood it. */
    affinity: string | null;
    /** The engine's own caret answer for the canonical coordinate. */
    caret: boolean | null;
    atContainerStart: boolean | null;
    atContainerEnd: boolean | null;
    /** The grapheme cluster around the coordinate, in logical offsets, when the engine reports one. */
    graphemeStartOffset: number | null;
    graphemeEndOffset: number | null;
    /** The nearest addressable coordinates the bridge reported instead of snapping, and the budget figures. */
    lowerBound: number | null;
    upperBound: number | null;
    /** The coordinate space the two bounds above are expressed in, or null when no bound was reported (R1 F04). */
    boundScale: string | null;
    limit: number | null;
    counted: number | null;
    /** Conversion-work accounting for this one conversion (plan section 7.1, C02). */
    steps: number;
    delegatedCalls: number;
    stepAllowance: number;
    /** The coordinate index's aggregate accounting (plan section 7.1, C01). */
    indexAvailable: boolean;
    indexContainers: number;
    indexRuns: number;
    indexAddressableNodes: number;
    indexPairEntries: number;
    /** R1 F02: the two retained boundary tables, charged into the same aggregate allowance. */
    indexSlotEntries: number;
    indexPrefixEntries: number;
    indexEntriesUsed: number;
    indexEntryAllowance: number;
    /** R1 F06: serialized size of this report as published, including the envelope around it. */
    responseBytes: number;
}

/** P.2b: the closed shape of a parsed probe request. */
type ProbeRequest =
    | { ok: false; code: PlaygroundCode; reason: string }
    | { ok: true; direction: 'domToLogical'; path: number[]; offset: number; affinity: BridgeAffinity }
    | { ok: true; direction: 'logicalToDom'; path: { container: string; index: number }[]; offset: number; affinity: BridgeAffinity };

/**
 * P.2c WP6: a bounded selection-inspector record.
 *
 * Every field is a scalar. The two canonical endpoints are spelled out as container paths in text, exactly as the
 * coordinate probe does it, because a DOM node, a snapshot, a coordinate index and an engine handle must not be
 * serialized across the interop boundary. The refusal fields reuse the bridge's vocabulary, and the two accounting
 * lines beside them - the controller's counters and the projection-integrity verification figures - are what let a
 * developer see that repeated interaction retains no state without the record becoming a history (WP6, plan section 10).
 */
export interface SelectionReport {
    ok: boolean;
    /** Which action ran, or null when the request never reached one. */
    action: 'inspect' | 'capture' | 'restore' | 'navigate' | null;
    /** A canonical selection is retained and still belongs to the snapshot and projection in force. */
    available: boolean;
    /** A canonical selection is retained at all, current or not. */
    retained: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    /** The generations the retained selection was captured against, or -1 when none is retained. */
    selectionSnapshotGeneration: number;
    selectionProjectionGeneration: number;
    /** The anchor endpoint: structural path spelled `container/index`, joined with `, `, plus offset and affinity. */
    anchorContainerPath: string | null;
    anchorContainerPathTruncated: boolean;
    anchorOffset: number | null;
    anchorAffinity: string | null;
    /** The focus endpoint, in the same spelling. */
    focusContainerPath: string | null;
    focusContainerPathTruncated: boolean;
    focusOffset: number | null;
    focusAffinity: string | null;
    /** `forward` / `backward` / `collapsed`, as the engine's own selection API answered it. */
    direction: string | null;
    collapsed: boolean | null;
    /** `none` / `captured` / `refused`. */
    captureStatus: string;
    /** `none` / `restored` / `refused`; a successful restoration or navigation writes the native selection. */
    restoreStatus: string;
    /** The most recent interaction refusal, in the bridge's vocabulary, with the endpoint and operation that failed. */
    code: string | null;
    reason: string;
    reasonTruncated: boolean;
    endpoint: string | null;
    operation: string | null;
    /** Conversion-work accounting for that refusal (plan section 7.1, C02). */
    steps: number;
    delegatedCalls: number;
    stepAllowance: number;
    limit: number | null;
    counted: number | null;
    lowerBound: number | null;
    upperBound: number | null;
    boundScale: string | null;
    /** The controller's counters: bounded scalars, and the only thing it retains about past interactions (WP6). */
    eventsSeen: number;
    selfEvents: number;
    staleSelfEvents: number;
    externalEvents: number;
    captures: number;
    captureRefusals: number;
    restores: number;
    restoreRefusals: number;
    navigations: number;
    navigationRefusals: number;
    /** P.4.2a: authorized navigation intents that resolved to a deterministic boundary no-change result. */
    navigationNoChanges: number;
    recoveries: number;
    /**
     * P.4.2a §14: the bounded navigation line for the navigation this request performed, or the neutral values when
     * the request performed no navigation. Scalars and counts only - no DOM node, no snapshot, no geometry collection
     * and no document text, so this cannot grow and cannot retain an obsolete projection.
     */
    navigationKey: string | null;
    /** The gesture the keyboard table classified the key as. */
    navigationGesture: string | null;
    /** `moved` / `no-change` / `refused`. */
    navigationStatus: string | null;
    /** The navigation's own disposition: the boundary it stopped at, or the reason it refused. */
    navigationCode: string | null;
    navigationReason: string;
    /** The canonical code-point offsets the navigation moved between (directive §10 diagnostics). */
    navigationSourceOffset: number;
    navigationDestinationOffset: number;
    navigationDestinationAffinity: string;
    /** The preferred horizontal caret position in force afterwards, CSS px from the projection root's left edge. */
    navigationPreferredX: number | null;
    navigationPreferredEstablished: boolean;
    navigationGeometryQueries: number;
    navigationHitTests: number;
    navigationCandidates: number;
    navigationLineSteps: number;
    navigationBlockSteps: number;
    navigationBridgeConversions: number;
    navigationDelegatedCalls: number;
    navigationTextChars: number;
    navigationSegments: number;
    navigationTraversal: number;
    navigationLineGroupComparisons: number;
    navigationLineCacheHits: number;
    navigationLineCacheMisses: number;
    /** P.4.2a §11: `visible` / `scrolled` / `no-box` / `budget` / `unsupported` / `no-caret` / `no-viewport`. */
    navigationScrollStatus: string | null;
    navigationScrollQueries: number;
    /** WP1: the projection-integrity line, reported separately from charged, reserved and delegated work. */
    verificationDrainRecords: number;
    verificationPreparationRuns: number;
    verificationPreparationTextUnits: number;
    verificationPreparationStructuralChecks: number;
    verificationProofReuses: number;
    verificationTextComparisons: number;
    verificationIntegrityProved: boolean;
    verificationObserverAttached: boolean;
    verificationMutationDetected: boolean;
    /** R1 F06: serialized size of this report as published, including the envelope around it. */
    responseBytes: number;
}

/**
 * P.3 WP4/WP5: the result of one formatting command, as scalars.
 *
 * The three fields that describe what this layer decided (`action`, `state`, `mark`) sit beside the four that describe
 * what the canonical transaction did (`status`, `canonicalAdvanced`, `commandsApplied`, `mappingSteps`), which is what
 * lets a developer see why a toggle chose to apply rather than remove without the record becoming a document dump. The
 * timing line is the directive's §10.4 split, reported as observations rather than assertions.
 */
export interface FormatReport {
    ok: boolean;
    /** The mark kind the control addressed, or `format` for the clear-formatting control. */
    mark: string;
    /** `setMarks` / `clearMarks`, or empty when nothing was dispatched. */
    action: string;
    /** The mark state observed before the action: `applied` / `not-applied` / `mixed` / `unavailable`. */
    state: string;
    code: string | null;
    detail: string;
    detailTruncated: boolean;
    /** The engine's transaction status: `applied` / `no-change` / `refused` / `invalid` / `snapshot-mismatch`. */
    status: string;
    canonicalAdvanced: boolean;
    engineCode: string;
    commandsApplied: number;
    mappingSteps: number;
    /** `restored` / `cleared` / `preserved` / `unavailable`. */
    selectionStatus: string;
    projectionFailed: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    /** Directive §10.4: the measured stages, reported separately rather than folded into one figure. */
    dispatchMs: number;
    transactionMs: number;
    mappingMs: number;
    projectionMs: number;
    restorationMs: number;
    totalMs: number;
    responseBytes: number;
}

/** One row of the toolbar state report (directive §7.3). */
export interface ToolbarControlReport {
    control: string;
    /** False when the control needs a range and the current selection is collapsed or unavailable. */
    enabled: boolean;
    /** `applied` / `not-applied` / `mixed` / `unavailable`. */
    state: string;
}

export interface ToolbarReport {
    ok: boolean;
    /** `range` / `collapsed` / `none`, as the selection controller answered it. */
    selection: string;
    controls: ToolbarControlReport[];
    /** True when the fixed control list itself had to be dropped to fit the response budget. */
    controlsTruncated: boolean;
    code: string | null;
    detail: string;
    detailTruncated: boolean;
    responseBytes: number;
}

/**
 * P.3 WP1: the controlled editing host's own state.
 *
 * The counters are the only thing the layer retains about past intents (directive §9.4, §10.5), and the `last*` block is
 * the single most recent intent rather than a history, which is what keeps a long typing run from growing a log.
 */
export interface EditingReport {
    attached: boolean;
    /** Whether the projection in force is a controlled editing host. */
    enabled: boolean;
    /** True after an applied result could not be projected: the safe non-editable state. */
    suspended: boolean;
    events: number;
    dispatched: number;
    refused: number;
    cancelled: number;
    duplicatesSuppressed: number;
    ownershipRefusals: number;
    compositionRefusals: number;
    historyRefusals: number;
    /** WE-M1.5-C WP1: history restorations this host dispatched through the session's own undo/redo operations. */
    historyIntents: number;
    mutationsRecovered: number;
    idsAuthored: number;
    /**
     * WE-M1.4-P.4.2b §8: the bounded composition diagnostics.
     *
     * Every field below is a scalar, and none of them retains composed text, an event or a DOM reference - which is what
     * the directive's "do not retain unrestricted input text or event histories" requirement comes down to in a form a
     * developer can actually read. `compositionRefusals` keeps its P.3 meaning: a composition event this layer declined
     * to serve because it could not own it.
     */
    /** Whether one composition session is active in this editor right now. */
    compositionActive: boolean;
    compositionStarts: number;
    compositionUpdates: number;
    compositionCommits: number;
    compositionCancellations: number;
    /** IME-owned keys suppressed rather than navigated or dispatched (WP4). */
    compositionKeysSuppressed: number;
    /** Terminal or follow-on composition events suppressed as duplicates of one already handled (WP3). */
    compositionEventsSuppressed: number;
    /** Compositions terminated by the reviewed text allowance rather than by truncation (WP5). */
    compositionExhaustions: number;
    /**
     * WE-M1.4-P.4.2b-R1 §8: the corrective findings' diagnostics.
     *
     * `compositionRestarts` names the case the product owner's continuous typing can produce - a `compositionstart` arriving
     * while this layer is still holding one. `compositionCommitRecoveries` counts the rebuilds this layer performs because a
     * commit did not publish, which is the recovery the single-rebuild design moved from before the transaction to after it.
     * The pair of selection counters is the difference between "the canonical document is intact" and "the caret the user
     * was looking at is back", which F-P42b-04 requires to be proved separately. `compositionTrace` is the bounded event
     * sequence - at most COMPOSITION_TRACE_LIMIT tokens of fixed vocabulary, never composed text and never an event object -
     * which is what a product owner needs in order to produce the trace this environment cannot generate on its own.
     */
    /** A second `compositionstart` superseded an open composition session. */
    compositionRestarts: number;
    /** Projection recoveries performed because a composition commit did not publish. */
    compositionCommitRecoveries: number;
    /** Native selections restored and independently verified after a composition terminated without publishing. */
    compositionSelectionRestored: number;
    /** Terminations where the native selection could not be restored and verified. */
    compositionSelectionRestoreFailed: number;
    /** The bounded composition event sequence: fixed tokens, newest last, no composed text. */
    compositionTrace: string[];
    lastGesture: string;
    /** The accepted canonical command the last intent dispatched, or empty when nothing was dispatched. */
    lastCommand: string;
    lastOwner: string;
    lastSupport: string;
    lastCancelled: boolean;
    lastDispatched: boolean;
    lastCode: string | null;
    lastStatus: string;
    lastCanonicalAdvanced: boolean;
    lastSelectionStatus: string;
    /** Commands the engine accepted and mapping steps it consumed for the last dispatched intent. Unprefixed, as in
     * `FormatReport`, because these describe the transaction rather than the browser gesture that produced it. */
    commandsApplied: number;
    mappingSteps: number;
    /** Directive §10.4: the measured stages of the last dispatched intent, reported separately rather than folded into
     * one figure. All zero when the last intent dispatched nothing, which is what distinguishes a refusal from a
     * transaction too fast to measure. */
    dispatchMs: number;
    transactionMs: number;
    mappingMs: number;
    projectionMs: number;
    restorationMs: number;
    totalMs: number;
    /** The diagnostic text for the last intent. Named `detail`, as in every other published record, because this is the
     * field the response-budget fitter caps; the `last*` fields above describe the intent itself. */
    detail: string;
    detailTruncated: boolean;
    responseBytes: number;
}

/**
 * P.3 WP6: the last clipboard request.
 *
 * The text itself is deliberately absent: a copy or a paste can be as long as the selection, and the directive bounds
 * clipboard work rather than retaining its product. What is published is the count of code points and line breaks the
 * representation contained, which is enough for a developer to see what the policy accepted.
 */
export interface ClipboardReport {
    ok: boolean;
    /** `copy` / `cut` / `paste`. */
    action: string;
    /** The accepted canonical command dispatched, or empty when nothing was dispatched. */
    command: string;
    /** False when the event was outside this projection and was left to the browser. */
    handled: boolean;
    code: string | null;
    detail: string;
    detailTruncated: boolean;
    engineCode: string;
    /** Code points placed on, or read from, the clipboard. A count, not retained content. */
    characters: number;
    /** Line breaks the constructed representation contains. */
    lines: number;
    status: string;
    canonicalAdvanced: boolean;
    selectionStatus: string;
    snapshotGeneration: number;
    projectionGeneration: number;
    eventsSeen: number;
    requestsHandled: number;
    refusals: number;
    dispatches: number;
    duplicatesSuppressed: number;
    conversionRefusals: number;
    responseBytes: number;
}

/**
 * WE-M1.5-C WP2/WP3: the result of one Undo or Redo control press.
 *
 * The report carries the session's own verdict rather than a boolean, because the directive is explicit that a no-entry,
 * a no-change or a refusal must not be presented as a restoration: `status` and `code` name which of those it was, and
 * `canonicalAdvanced` says whether the document actually moved. The availability fields are the session's read taken
 * after the operation, which is what lets the page see what is left to restore without keeping a stack of its own.
 */
export interface HistoryReport {
    ok: boolean;
    /** `undo` / `redo`. */
    direction: string;
    /** The engine's verdict: `restored` / `no-entry` / `no-change` / `refused` / `unavailable`. */
    status: string;
    code: string | null;
    detail: string;
    detailTruncated: boolean;
    engineCode: string;
    /** True only when the session adopted a different canonical snapshot. */
    canonicalAdvanced: boolean;
    /** `restored` / `cleared` / `preserved` / `unavailable`. */
    selectionStatus: string;
    /** True when the state was adopted but this layer could not present it. */
    projectionFailed: boolean;
    /** The kind of editing group the operation adopted, as the engine's frozen summary. */
    groupKind: string;
    entries: number;
    /** Whether retention retired groups as part of this operation. */
    truncated: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    /** The session's availability read after the operation. */
    undoGroups: number;
    redoGroups: number;
    undoAvailable: boolean;
    redoAvailable: boolean;
    responseBytes: number;
}

/**
 * WE-M1.5-D WP3: the session's history state as the page's diagnostics envelope reads it.
 *
 * This is a scalar record and nothing else. It carries the retention accounting the history layer publishes for itself
 * and the availability the Undo/Redo controls already read, so the page can tell an empty branch from a trimmed one, from
 * a severed one, from a temporarily unauthorized one and from a disposed session without keeping anything. The retained
 * groups themselves are deliberately **not** published: a list of up to two hundred group summaries, each with its own
 * entries, would be an unbounded history sitting in the diagnostics surface (AD-P07), which is exactly what this record
 * exists to avoid.
 */
export interface HistoryStateReport {
    disposed: boolean;
    /**
     * The one field that distinguishes the six states, in the order the session decides them: `disposed`, `unavailable`
     * (a fault severed the chain or no activation is in force), `refused` (the branch is sound but this session would
     * decline right now), `trimmed` (retention retired something and nothing is left to restore), `at-beginning` (nothing
     * was ever recorded) and `available`.
     */
    state: string;
    /** The branch's own trustworthiness, before editing authorization is consulted. */
    historyAvailable: boolean;
    /** The session's authorization ladder: a document in force, editing enabled, not suspended, no composition in flight. */
    authorized: boolean;
    /** The empty string while the chain is intact, and the fault that broke it otherwise (WE-M1.5-B-R1 WP4). */
    fault: string;
    faultTruncated: boolean;
    /** The first rung of the authorization ladder that would decline, or the empty string when a restoration would run. */
    reason: string;
    reasonTruncated: boolean;
    undoGroups: number;
    redoGroups: number;
    undoAvailable: boolean;
    redoAvailable: boolean;
    /** The retention summary, exactly as the history layer publishes it. */
    pendingGroup: boolean;
    entries: number;
    uniqueSnapshots: number;
    unmeasurableSnapshots: number;
    retainedNodes: number;
    retainedPayloadBytes: number;
    retiredGroups: number;
    oversizedEntries: number;
    zeroNetGroupsRemoved: number;
    /**
     * Lifetime truncation: set for as long as this history has ever retired a group or dropped an oversized entry, and
     * deliberately not rewound by a document replacement (WE-M1.5-D-R1 F-D03). Read beside `documentTruncated`, not instead
     * of it.
     */
    truncated: boolean;
    /**
     * WE-M1.5-D-R1 F-D03: whether retention has emptied the branch of the document currently in force. A newly opened or
     * successfully replaced document reports `false` even while the lifetime flag above still reports the document it
     * replaced, which is what keeps "this document never had a group retired" apart from "some document in this session's
     * life did".
     */
    documentTruncated: boolean;
    /** The effective allowances this session's history is bounded by. */
    maxHistoryUndoGroups: number;
    maxHistoryRetainedNodes: number;
    maxHistoryRetainedPayloadBytes: number;
    responseBytes: number;
}

/** P.2c WP6: the closed shape of a parsed selection request. */
type SelectionRequest =
    | { ok: false; code: PlaygroundCode; reason: string }
    | { ok: true; action: 'inspect' | 'capture' | 'restore'; }
    | { ok: true; action: 'navigate'; key: string; shift: boolean; control: boolean };

export class PlaygroundHost {
    private readonly engine: EngineModule;
    private readonly session: EditorSession;
    private container: HTMLElement | null = null;
    private stylesheetInstalled = false;

    // P.3 WP5: the page's toolbar group. The listener is a stable reference so detach can name the same function it
    // added, and the element is released with the host (F05).
    private toolbarControl: HTMLElement | null = null;
    // WE-M1.5-C WP2/WP3: the page's two history controls. The host holds the elements so detach can release them (F05)
    // and so the availability observer can name them; it holds no undo or redo state of its own.
    private undoControl: HTMLButtonElement | null = null;
    private redoControl: HTMLButtonElement | null = null;
    private readonly onToolbarPress = (): void => {
        // `mousedown` reaches this handler before the browser moves focus to the control, which is the only point at
        // which the selection the developer had can still be captured: a colour selector or a hyperlink field takes
        // focus, and taking focus can discard the native selection. What is captured is the session's own generation-qualified
        // canonical selection, released by the command that consumes it, so a control that is clicked and then abandoned
        // cannot leave a target behind for an unrelated keyboard event to use (directive §7.2).
        this.session.captureCommandTarget();
    };

    // R1 F04: the page's file control and the selection it currently holds. The File is the browser's own handle and
    // its contents are only read on demand, after the import allowance has been checked against its size. The listener
    // belongs to this host so detach can release it (F05), and the sequence number lets a completed read tell whether
    // it is still the current one.
    private fileControl: HTMLInputElement | null = null;
    private selectedFile: File | null = null;
    private importSequence = 0;
    /** The handler is a stable reference so addEventListener and removeEventListener name the same function. */
    private readonly onFileChange = (event: Event): void => {
        const target = event.target as HTMLInputElement | null;
        // A canceled selection or a cleared input yields no file, which is an ordinary "nothing selected" state rather
        // than an error: the previous document stays open and the next command reports the refusal.
        this.selectedFile = target !== null && target.files !== null && target.files.length > 0 ? target.files[0] : null;
    };

    constructor(engine: EngineModule, allowances?: Partial<PresentationAllowances> | null) {
        if (!isEngineModule(engine)) {
            throw new TypeError('the injected module is not the published engine module');
        }
        this.engine = engine;
        this.session = new EditorSession(engine, allowances ?? null);
    }

    /**
     * R1 F01: the effective allowances this host's session enforces.
     *
     * Published as the session's own frozen record, so the page can show and size itself against the gates actually
     * in force - including the aggregate interop response budget - without being able to widen any of them.
     */
    allowancesEnforced(): PresentationAllowances {
        return this.session.presentationAllowances();
    }

    /**
     * Put the host onto the page.
     *
     * The container is the only element the host is allowed to write into, and it writes nothing but the renderer's
     * own projection. The stylesheet is installed once per document and is entirely renderer-owned: no authored value
     * from a document reaches it (amendment F06.2).
     */
    attach(container: HTMLElement): boolean {
        if (this.container !== null) {
            return false;
        }
        this.container = container;
        this.installStylesheet();
        // P.2c WP1: a controlled projection recovery replaces the projection, and the session never touches the page
        // itself, so it has to ask the owner of the container to place the root it just made. Without this the recovered
        // root stays off-page and the bridge's accepted on-page check refuses every coordinate in it.
        this.session.setProjectionPainter((root) => this.paintRoot(root));
        this.session.initialize();
        // Claiming a root in the engine's own registry is what lets the host prove, by reading the count back through
        // its own module reference, that the host and the Playground resolved to one engine module instance.
        this.engine.registerRoot(PLAYGROUND_ROOT);
        // P.2c WP2: the selection controller listens on the document, because `selectionchange` is only delivered there
        // and the projection is not contenteditable, so the page's focus stays where the browser put it. The listeners
        // belong to the session's controller, which `detach` disposes (F05).
        this.session.attachSelection(container.ownerDocument);
        // P.3 WP1/WP6: keyboard, composition and `beforeinput` events are dispatched at the focused node, and `copy`,
        // `cut` and `paste` at the focused element, so both of those listeners belong to the document for exactly the
        // reason `attachSelection` does. They are attached whether or not editing is enabled: while the projection is not
        // an editing host every handler declines, so a Playground that never turns editing on behaves as it did in P.2c,
        // and nothing outside this projection is intercepted either way (directive §2.2).
        this.session.attachEditing(container.ownerDocument);
        this.session.attachClipboard(container.ownerDocument);
        // P.3 WP5: the toolbar's command-target capture, bound to the page's toolbar group by id the way the probe and
        // selection controls are read by id, and released by detach (F05).
        this.bindToolbar();
        // WE-M1.5-C WP2/WP3: the two history controls are bound the same way the toolbar group is - by id, on the page,
        // released with the host. The observer is registered before the editing default is applied below, so the first
        // availability push the session makes for `setEditing(true)` reaches controls that already exist.
        this.bindHistoryControls();
        // WE-M1.4-P.4.1-R1 (WP2): the Playground opens in the editing state. This is the same authorization call the
        // developer tools' "Edit on" control makes - `session.setEditing` is the only route to the controlled editing
        // host, and it still decides for itself whether the projection carries the attribute - so the default is asked
        // for through the accepted gate rather than around it. With no snapshot yet in force the session records the
        // request without projecting anything, and every later document commit applies it, which is what makes a
        // document replacement respect the mode the person has in force.
        this.session.setEditing(true);
        return true;
    }

    private installStylesheet(): void {
        if (this.stylesheetInstalled) {
            return;
        }
        // The rule is per-document, not per-host: a page that ever hosts more than one Playground must not accumulate
        // duplicate copies of the same renderer-owned stylesheet.
        if (document.querySelector('style[' + STYLESHEET_MARKER + ']') !== null) {
            this.stylesheetInstalled = true;
            return;
        }
        const style = document.createElement('style');
        style.setAttribute('data-we-renderer', 'flow');
        style.textContent = RENDERER_STYLESHEET;
        document.head.appendChild(style);
        this.stylesheetInstalled = true;
    }

    /**
     * Create a valid empty document.
     *
     * The document goes through the same canonical boundary as every other open, so "valid" is the boundary's answer.
     */
    newDocument(): HostOutcome {
        return this.publish(this.session.newEmpty(), 'created a valid empty document');
    }

    /**
     * Open canonical DJSON text supplied by the page.
     *
     * A refused open leaves the current document and projection untouched, which is what the caller reports back to
     * the developer as "the current document is still the one you were looking at".
     */
    openText(text: string): HostOutcome {
        return this.publish(this.session.open(text), 'opened the supplied document');
    }

    /**
     * Open whatever text the page's document-supply control currently holds.
     *
     * A missing or empty control is an ordinary refusal, not a crash: the session's own boundary reports an empty
     * input, and the current document is left in place.
     */
    openSuppliedText(): HostOutcome {
        const control = document.getElementById(OPEN_INPUT_ID) as HTMLTextAreaElement | null;
        return this.publish(this.session.open(control === null ? '' : control.value), 'opened the supplied document');
    }

    /**
     * Bind the page's file control (R1 F04).
     *
     * The selection stays browser-local: the browser hands this layer a File object through the native change event,
     * and no file contents travel through C# in either direction. Binding is idempotent, and the listener is owned by
     * this host so that detach releases it (F05) - a disposed host never keeps a file, a listener or a selection alive.
     */
    bindFileInput(inputId: string): HostOutcome {
        if (this.container === null) {
            return this.note(false, 'the Playground is not attached', 'notAttached');
        }
        const control = document.getElementById(inputId) as HTMLInputElement | null;
        if (control === null || control.type !== 'file') {
            return this.note(false, 'no file input with id ' + inputId, 'notAttached');
        }
        if (this.fileControl === control) {
            return this.note(true, 'the file control is already bound', null);
        }
        if (this.fileControl !== null) {
            this.fileControl.removeEventListener('change', this.onFileChange);
        }
        control.addEventListener('change', this.onFileChange);
        this.fileControl = control;
        this.selectedFile = control.files !== null && control.files.length > 0 ? control.files[0] : null;
        return this.note(true, 'the file control is bound; choose a file to open it', null);
    }

    /**
     * Open the file the page's Open control currently has selected (R1 F04, WE-M1.4-P.4.1-R1 WP1).
     *
     * The import allowance is checked against `File.size` before a single byte is read, so an oversized file costs a
     * stat rather than a decode. The read is then re-checked against the host's own lifecycle: a newer selection, a
     * newer document or a disposal that happened while the read was in flight all supersede it, and in every one of
     * those cases the current document is left exactly as it was. A failed read - a file the browser will no longer
     * hand over - is an ordinary refusal.
     *
     * P.4.1-R1 changes how the selection is found and what happens to it afterwards. The Open control is the picker
     * itself, so the page's own change handler can reach this command before the host's listener does; the file is
     * therefore read from the control rather than from a listener-cached reference. And the selection is released once
     * the attempt completes, because a control still holding the same file makes a second pick of that file something
     * the browser reports no change for - and the directive requires that picking the same file again works.
     *
     * F-P41R1-01: the attempt number and the file handle are claimed together, before anything is awaited, and the
     * cleanup below is qualified by both. The page serializes its commands, but a picker selection is not a command:
     * a newer file is already in the control the moment the person picks it while an older read is still in flight and
     * its deferred command is still queued, so an unqualified reset would erase that newer choice and leave the
     * deferred command reporting that nothing is selected.
     */
    async openFile(): Promise<HostOutcome> {
        if (this.container === null) {
            return this.note(false, 'the Playground is not attached', 'notAttached');
        }
        const control = document.getElementById(FILE_INPUT_ID) as HTMLInputElement | null;
        const file = control !== null && control.files !== null && control.files.length > 0
            ? control.files[0]
            : null;
        // Recording the handle here is what lets the checks below tell whether a newer picker selection landed
        // while the read was in flight.
        this.selectedFile = file;
        // Claimed before the first return so every exit - including a refusal that never read a byte - knows which
        // selection it owns, and can leave a newer one alone.
        const attempt = this.importSequence + 1;
        this.importSequence = attempt;
        try {
            if (file === null) {
                return this.note(false, 'no file is selected; the current document is unchanged', 'documentRefused');
            }

            const allowance = this.session.presentationAllowances().maxImportBytes;
            if (file.size > allowance) {
                return this.note(false,
                    file.size + ' bytes exceed the import allowance of ' + allowance
                        + '; the file was not read and the current document is unchanged',
                    'oversizeImport');
            }

            const generationBefore = this.session.summary().snapshotGeneration;

            let text: string;
            try {
                text = await file.text();
            } catch {
                return this.note(false, 'the selected file could not be read; the current document is unchanged',
                    'documentRefused');
            }

            if (this.container === null || this.session.summary().disposed) {
                return this.note(false, 'the Playground was disposed during the read; the current document is unchanged',
                    'sessionDisposed');
            }
            if (attempt !== this.importSequence) {
                return this.note(false, 'a newer file selection superseded this read; the current document is unchanged',
                    'documentRefused');
            }
            if (this.selectedFile !== file) {
                return this.note(false, 'the file selection changed during the read; the current document is unchanged',
                    'documentRefused');
            }
            if (this.session.summary().snapshotGeneration !== generationBefore) {
                return this.note(false, 'a newer document replaced the one this read started against; the current document is unchanged',
                    'documentRefused');
            }

            return this.publish(this.session.open(text), 'opened the selected file');
        } finally {
            this.releaseFileControl(control, file, attempt);
        }
    }

    /**
     * Spend the picker's selection once an open attempt has completed (WE-M1.4-P.4.1-R1 WP1, F-P41R1-01).
     *
     * A file input reports a change only when its value differs, so a control left holding the file that was just
     * opened would make choosing that same file again a silent no-op. Resetting the value is a programmatic change,
     * so it does not itself fire the change event the page listens for.
     *
     * The reset belongs to the attempt that still owns the selection. `PlaygroundPanel`'s command gate serializes
     * commands, not selections: the browser puts a newly chosen file into the control immediately, while the older
     * attempt's read is still in flight and the deferred command for the new file is still queued. Clearing on every
     * exit would therefore spend a choice this attempt never made - both clearing the newer file from the picker and
     * dropping the handle its listener cached - so the sequence number and the file handle are both checked first.
     */
    private releaseFileControl(control: HTMLInputElement | null, file: File | null, attempt: number): void {
        if (attempt !== this.importSequence) {
            // A newer import attempt owns the sequence now; its selection is not this one's to spend.
            return;
        }
        if (file !== null && this.selectedFile === file) {
            this.selectedFile = null;
        }
        if (control === null || control.files === null || control.files.length === 0) {
            return;
        }
        if (control.files[0] !== file) {
            // The control holds a different file: the person has already chosen again.
            return;
        }
        control.value = '';
    }

    /**
     * Open one of the built-in sample documents.
     *
     * WE-M1.4-P.4.1-R1 (WP3): the page's sample selector is a dropdown rather than a row of per-sample buttons, and
     * C# never learns which option the person chose, so an empty name means "read the selector". A name is still
     * accepted for a caller that has one. Either way the choice goes through the same canonical open as every other
     * document, and a name the sample set does not contain is an ordinary refusal that leaves the document in force
     * untouched.
     *
     * F-P41R1-02: a select reports a change only when its value differs, so a dropdown left showing the sample that
     * was just opened would make choosing that same sample again - which the product owner does after editing its
     * contents - a silent no-op. The selector is therefore returned to its neutral placeholder option once an attempt
     * completes, and the reset is qualified by identity so a dropdown that already holds a different choice, belonging
     * to a newer interaction, is left alone.
     */
    openSample(name: string): HostOutcome {
        const control = document.getElementById(SAMPLE_SELECT_ID) as HTMLSelectElement | null;
        const chosen = name === ''
            ? (control === null ? '' : control.value)
            : name;
        const text = sampleText(chosen);
        if (text === null) {
            this.releaseSampleSelect(control, chosen);
            return this.refuse('sampleRefused',
                chosen === '' ? 'the sample selector holds no selection' : 'no built-in sample named ' + chosen);
        }
        const outcome = this.publish(this.session.open(text), 'loaded the ' + chosen + ' sample');
        this.releaseSampleSelect(control, chosen);
        return outcome;
    }

    /**
     * Return the sample selector to its placeholder once an open attempt has completed (F-P41R1-02).
     *
     * The page's dropdown carries a placeholder option whose value is the empty string, so resetting the value both
     * re-arms the control for a repeat choice of the same sample and leaves a neutral state on the toolbar. Setting
     * the value programmatically does not fire the change event, so this cannot re-enter the open command.
     */
    private releaseSampleSelect(control: HTMLSelectElement | null, chosen: string): void {
        if (control === null || chosen === '' || control.value !== chosen) {
            return;
        }
        control.value = '';
    }

    /** The names the Samples control can offer. */
    samples(): { name: string; description: string }[] {
        const listed: { name: string; description: string }[] = [];
        for (const name of SAMPLE_NAMES) {
            listed.push({ name, description: SAMPLE_DESCRIPTIONS[name] });
        }
        return listed;
    }

    /**
     * The canonical serialization of the current document.
     *
     * Export returns the engine's canonical text unchanged. It is not run through the inspector allowance, because
     * export is the document itself rather than a display of it.
     */
    exportText(): { ok: boolean; text: string; truncated: boolean; findings: string[] } {
        const exported = this.session.exportCanonical();
        const findings: string[] = [];
        for (const finding of exported.findings) {
            findings.push(finding.code + ': ' + finding.message);
        }
        return { ok: exported.ok, text: exported.text, truncated: exported.truncated, findings };
    }

    /** The bounded canonical JSON display. */
    inspect(): InspectorOutcome {
        const exported = this.session.exportCanonical();
        return projectInspectorJson(exported.text, this.session.presentationAllowances().maxInspectorChars);
    }
    /**
     * P.2b: run one coordinate probe and publish a bounded scalar report.
     *
     * The request is read from the page's own control, exactly like the supplied-document and file controls, so no
     * coordinate travels through C# on the way in and no node, index or handle travels on the way out. The bridge does
     * all of the coordinate work; this layer only turns its result into scalars and bounds the report.
     */
    probe(): ProbeReport {
        const control = document.getElementById(PROBE_INPUT_ID) as HTMLInputElement | null;
        const request = control === null ? '' : control.value;
        return this.probeText(request);
    }

    private probeText(request: string): ProbeReport {
        const allowances = this.session.presentationAllowances();
        const report: ProbeReport = {
            ok: false,
            direction: null,
            code: null,
            reason: '',
            reasonTruncated: false,
            containerPath: null,
            containerPathTruncated: false,
            logicalOffset: null,
            domPath: null,
            domPathTruncated: false,
            domOffset: null,
            nodeKind: null,
            nodeAddressable: null,
            affinity: null,
            caret: null,
            atContainerStart: null,
            atContainerEnd: null,
            graphemeStartOffset: null,
            graphemeEndOffset: null,
            lowerBound: null,
            upperBound: null,
            boundScale: null,
            limit: null,
            counted: null,
            steps: 0,
            delegatedCalls: 0,
            stepAllowance: allowances.maxConversionSteps,
            indexAvailable: false,
            indexContainers: 0,
            indexRuns: 0,
            indexAddressableNodes: 0,
            indexPairEntries: 0,
            indexSlotEntries: 0,
            indexPrefixEntries: 0,
            indexEntriesUsed: 0,
            indexEntryAllowance: allowances.maxBridgeIndexEntries,
            responseBytes: 0,
        };

        // The index inventory is reported whatever the conversion decides, so a developer can tell an unavailable index
        // from an unavailable coordinate without asking the layer for its internals.
        const index = this.session.coordinateIndexSummary();
        if (index !== null) {
            report.indexAvailable = index.available;
            report.indexContainers = index.containers;
            report.indexRuns = index.runs;
            report.indexAddressableNodes = index.addressableNodes;
            report.indexPairEntries = index.pairIndexEntries;
            report.indexSlotEntries = index.slotEntries;
            report.indexPrefixEntries = index.prefixEntries;
            report.indexEntriesUsed = index.entriesUsed;
            report.indexEntryAllowance = index.entryAllowance;
        }

        const parsed = this.parseProbe(request);
        if (!parsed.ok) {
            report.code = codeText(parsed.code);
            report.reason = parsed.reason;
            this.fitProbe(report);
            return report;
        }
        report.direction = parsed.direction;
        report.affinity = parsed.affinity;

        if (parsed.direction === 'domToLogical') {
            const node = this.nodeFromPath(parsed.path);
            if (node === null) {
                // The request does not name a node of the projection in force. The bridge is not asked about a node this
                // layer could not resolve, and nothing is guessed at a nearby path.
                report.code = codeText('outsideProjection');
                report.reason = 'the request path does not name a node of the projection in force';
                this.fitProbe(report);
                return report;
            }
            const converted = this.session.mapDomPosition(node, parsed.offset, parsed.affinity);
            if (!converted.ok) {
                report.code = codeText(converted.code);
                report.reason = converted.reason;
                report.steps = converted.steps;
                report.delegatedCalls = converted.delegatedCalls;
                report.limit = converted.limit;
                report.counted = converted.counted;
                report.lowerBound = converted.lowerBound;
                report.upperBound = converted.upperBound;
                report.boundScale = converted.boundScale === undefined ? null : converted.boundScale;
                this.fitProbe(report);
                return report;
            }
            const path = this.pathFromRoot(converted.node);
            if (path === null) {
                // The bridge proved this node connected before handing it back, so an unreachable node means the
                // projection changed underneath the conversion. Refused rather than reported as a coordinate.
                report.code = codeText('projectionStale');
                report.reason = 'the resolved node is no longer reachable from the projected root';
                this.fitProbe(report);
                return report;
            }
            report.ok = true;
            report.containerPath = this.containerPathOf(converted.container.path);
            report.logicalOffset = converted.logicalOffset;
            report.domPath = path.path;
            report.domPathTruncated = path.truncated;
            report.domOffset = converted.domOffset;
            const ownership = this.session.nodeOwnershipOf(converted.node);
            report.nodeKind = ownership === null ? null : ownership.kind;
            report.nodeAddressable = ownership === null ? null : ownership.addressable;
            report.caret = converted.caret;
            report.atContainerStart = converted.atContainerStart;
            report.atContainerEnd = converted.atContainerEnd;
            report.graphemeStartOffset = converted.graphemeStartOffset;
            report.graphemeEndOffset = converted.graphemeEndOffset;
            report.steps = converted.steps;
            report.delegatedCalls = converted.delegatedCalls;
            this.fitProbe(report);
            return report;
        }

        // The canonical side is addressed by the snapshot in force, which this layer qualifies itself: a snapshot is an
        // engine-owned handle, so the developer names only the structural path (directive section 11).
        const snapshotIdentity = this.session.summary().snapshotIdentity;
        if (snapshotIdentity === null) {
            report.code = codeText('sessionDisposed');
            report.reason = 'the session holds no document to address';
            this.fitProbe(report);
            return report;
        }
        const container = { snapshotId: snapshotIdentity, path: parsed.path };
        const converted = this.session.mapLogicalPosition(container, parsed.offset, parsed.affinity);
        if (!converted.ok) {
            report.code = codeText(converted.code);
            report.reason = converted.reason;
            report.steps = converted.steps;
            report.delegatedCalls = converted.delegatedCalls;
            report.limit = converted.limit;
            report.counted = converted.counted;
            report.lowerBound = converted.lowerBound;
            report.upperBound = converted.upperBound;
            report.boundScale = converted.boundScale === undefined ? null : converted.boundScale;
            this.fitProbe(report);
            return report;
        }
        const path = this.pathFromRoot(converted.node);
        if (path === null) {
            report.code = codeText('projectionStale');
            report.reason = 'the resolved node is no longer reachable from the projected root';
            this.fitProbe(report);
            return report;
        }
        report.ok = true;
        report.containerPath = this.containerPathOf(converted.container.path);
        report.logicalOffset = converted.logicalOffset;
        report.domPath = path.path;
        report.domPathTruncated = path.truncated;
        report.domOffset = converted.domOffset;
        const ownership = this.session.nodeOwnershipOf(converted.node);
        report.nodeKind = ownership === null ? null : ownership.kind;
        report.nodeAddressable = ownership === null ? null : ownership.addressable;
        report.caret = converted.caret;
        report.atContainerStart = converted.atContainerStart;
        report.atContainerEnd = converted.atContainerEnd;
        report.graphemeStartOffset = converted.graphemeStartOffset;
        report.graphemeEndOffset = converted.graphemeEndOffset;
        report.steps = converted.steps;
        report.delegatedCalls = converted.delegatedCalls;
        this.fitProbe(report);
        return report;
    }

    /**
     * P.2b: parse the probe request the page's control holds.
     *
     * The grammar is closed and the request is measured before it is parsed, the way an oversized import is: a request
     * that cannot fit the response budget cannot produce a report that fits it either, and refusing it costs no work.
     */
    private parseProbe(request: string): ProbeRequest {
        if (request === '') {
            return { ok: false, code: 'invalidPosition', reason: 'no probe request was entered' };
        }
        if (utf8Length(request) > this.responseBudget()) {
            return { ok: false, code: 'oversizeImport',
                reason: 'the probe request exceeds the interop response budget and was not parsed' };
        }
        let value: unknown;
        try {
            value = JSON.parse(request);
        } catch {
            return { ok: false, code: 'invalidPosition', reason: 'the probe request is not JSON' };
        }
        if (value === null || typeof value !== 'object' || Array.isArray(value)) {
            return { ok: false, code: 'invalidPosition', reason: 'the probe request is not an object' };
        }
        const record = value as Record<string, unknown>;
        const direction = record.direction;
        if (direction !== 'dom' && direction !== 'logical') {
            return { ok: false, code: 'invalidPosition', reason: 'the probe request needs direction dom or logical' };
        }
        const rawPath = record.path;
        if (!Array.isArray(rawPath) || rawPath.length > PROBE_PATH_MAX_ENTRIES) {
            return { ok: false, code: 'invalidPosition',
                reason: 'the probe request path must be an array of at most ' + PROBE_PATH_MAX_ENTRIES + ' entries' };
        }
        const offset = record.offset;
        if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
            return { ok: false, code: 'invalidPosition', reason: 'the probe offset is not a non-negative safe integer' };
        }
        const affinity = record.affinity;
        if (affinity !== 'upstream' && affinity !== 'downstream') {
            return { ok: false, code: 'invalidPosition', reason: 'the probe affinity must be upstream or downstream' };
        }
        if (direction === 'dom') {
            const path: number[] = [];
            for (const entry of rawPath) {
                if (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < 0) {
                    return { ok: false, code: 'invalidPosition',
                        reason: 'a dom path entry is not a non-negative child index' };
                }
                path.push(entry);
            }
            return { ok: true, direction: 'domToLogical', path, offset, affinity };
        }
        // The canonical side is spelled the way the engine spells it - one `container/index` step per entry - so the
        // request can be checked against the structural address without this layer inventing a second address grammar.
        const path: { container: string; index: number }[] = [];
        for (const entry of rawPath) {
            if (typeof entry !== 'string' || entry.length === 0 || entry.length > PROBE_PATH_MAX_ENTRIES) {
                return { ok: false, code: 'invalidPosition', reason: 'a logical path entry is not a structural segment' };
            }
            const split = entry.lastIndexOf('/');
            const container = split < 0 ? '' : entry.slice(0, split);
            const indexText = split < 0 ? '' : entry.slice(split + 1);
            if (container === '' || !/^[0-9]+$/.test(indexText)) {
                return { ok: false, code: 'invalidPosition',
                    reason: 'a logical path entry must be spelled container/index' };
            }
            const index = Number(indexText);
            if (!Number.isSafeInteger(index) || index < 0) {
                return { ok: false, code: 'invalidPosition', reason: 'a logical path index is not a safe child index' };
            }
            path.push({ container, index });
        }
        return { ok: true, direction: 'logicalToDom', path, offset, affinity };
    }

    /**
     * P.2c WP6: run one selection interaction and publish a bounded scalar inspector record.
     *
     * The request is read from this page's own control, exactly like the coordinate probe, so no key name, node,
     * snapshot or engine handle comes in through C# and nothing but scalars goes out. The controller owns every
     * decision about the selection; this layer only spells the canonical container addresses out as text and bounds
     * the record.
     */
    selection(): SelectionReport {
        const control = document.getElementById(SELECTION_INPUT_ID) as HTMLInputElement | null;
        const request = control === null ? '' : control.value;
        return this.selectionText(request);
    }

    private selectionText(request: string): SelectionReport {
        const allowances = this.session.presentationAllowances();
        const report: SelectionReport = {
            ok: false,
            action: null,
            available: false,
            retained: false,
            snapshotGeneration: 0,
            projectionGeneration: 0,
            selectionSnapshotGeneration: -1,
            selectionProjectionGeneration: -1,
            anchorContainerPath: null,
            anchorContainerPathTruncated: false,
            anchorOffset: null,
            anchorAffinity: null,
            focusContainerPath: null,
            focusContainerPathTruncated: false,
            focusOffset: null,
            focusAffinity: null,
            direction: null,
            collapsed: null,
            captureStatus: 'none',
            restoreStatus: 'none',
            code: null,
            reason: '',
            reasonTruncated: false,
            endpoint: null,
            operation: null,
            steps: 0,
            delegatedCalls: 0,
            stepAllowance: allowances.maxConversionSteps,
            limit: null,
            counted: null,
            lowerBound: null,
            upperBound: null,
            boundScale: null,
            eventsSeen: 0,
            selfEvents: 0,
            staleSelfEvents: 0,
            externalEvents: 0,
            captures: 0,
            captureRefusals: 0,
            restores: 0,
            restoreRefusals: 0,
            navigations: 0,
            navigationRefusals: 0,
            navigationNoChanges: 0,
            navigationKey: null,
            navigationGesture: null,
            navigationStatus: null,
            navigationCode: null,
            navigationReason: '',
            navigationSourceOffset: 0,
            navigationDestinationOffset: 0,
            navigationDestinationAffinity: '',
            navigationPreferredX: null,
            navigationPreferredEstablished: false,
            navigationGeometryQueries: 0,
            navigationHitTests: 0,
            navigationCandidates: 0,
            navigationLineSteps: 0,
            navigationBlockSteps: 0,
            navigationBridgeConversions: 0,
            navigationDelegatedCalls: 0,
            navigationTextChars: 0,
            navigationSegments: 0,
            navigationTraversal: 0,
            navigationLineGroupComparisons: 0,
            navigationLineCacheHits: 0,
            navigationLineCacheMisses: 0,
            navigationScrollStatus: null,
            navigationScrollQueries: 0,
            recoveries: 0,
            verificationDrainRecords: 0,
            verificationPreparationRuns: 0,
            verificationPreparationTextUnits: 0,
            verificationPreparationStructuralChecks: 0,
            verificationProofReuses: 0,
            verificationTextComparisons: 0,
            verificationIntegrityProved: false,
            verificationObserverAttached: false,
            verificationMutationDetected: false,
            responseBytes: 0,
        };

        const parsed = this.parseSelection(request);
        if (!parsed.ok) {
            report.code = codeText(parsed.code);
            report.reason = parsed.reason;
            this.fitSelection(report);
            return report;
        }
        report.action = parsed.action;

        // `inspect` deliberately performs nothing: it reads the state the browser's own mouse and keyboard left behind,
        // which is what makes the real-browser verification in WP7 evidence about the page rather than about this layer.
        if (parsed.action === 'capture') {
            this.session.selectionCapture();
        } else if (parsed.action === 'restore') {
            this.session.selectionRestore();
        } else if (parsed.action === 'navigate') {
            this.session.selectionNavigate(parsed.key, parsed.shift, parsed.control);
        }

        // The record is the controller's own answer after the interaction, never a mixture of the interaction's return
        // value and a separately read state: one read, one source.
        const summary = this.session.selectionSummary();
        report.available = summary.available;
        report.retained = summary.retained;
        report.snapshotGeneration = summary.snapshotGeneration;
        report.projectionGeneration = summary.projectionGeneration;
        report.selectionSnapshotGeneration = summary.selectionSnapshotGeneration;
        report.selectionProjectionGeneration = summary.selectionProjectionGeneration;
        if (summary.anchorContainer !== null) {
            report.anchorContainerPath = this.containerPathOf(summary.anchorContainer.path);
        }
        report.anchorOffset = summary.anchorContainer === null ? null : summary.anchorOffset;
        report.anchorAffinity = summary.anchorContainer === null ? null : summary.anchorAffinity;
        if (summary.focusContainer !== null) {
            report.focusContainerPath = this.containerPathOf(summary.focusContainer.path);
        }
        report.focusOffset = summary.focusContainer === null ? null : summary.focusOffset;
        report.focusAffinity = summary.focusContainer === null ? null : summary.focusAffinity;
        report.direction = summary.direction === '' ? null : summary.direction;
        report.collapsed = summary.available ? summary.collapsed : null;
        report.captureStatus = summary.captureStatus;
        report.restoreStatus = summary.restoreStatus;
        report.code = summary.code === null ? null : codeText(summary.code);
        report.reason = summary.reason;
        report.endpoint = summary.endpoint === '' ? null : summary.endpoint;
        report.operation = summary.operation === '' ? null : summary.operation;
        report.steps = summary.steps;
        report.delegatedCalls = summary.delegatedCalls;
        report.limit = summary.limit;
        report.counted = summary.counted;
        report.lowerBound = summary.lowerBound;
        report.upperBound = summary.upperBound;
        report.boundScale = summary.boundScale === null ? null : summary.boundScale;
        const counters = summary.counters;
        report.eventsSeen = counters.eventsSeen;
        report.selfEvents = counters.selfEvents;
        report.staleSelfEvents = counters.staleSelfEvents;
        report.externalEvents = counters.externalEvents;
        report.captures = counters.captures;
        report.captureRefusals = counters.captureRefusals;
        report.restores = counters.restores;
        report.restoreRefusals = counters.restoreRefusals;
        report.navigations = counters.navigations;
        report.navigationRefusals = counters.navigationRefusals;
        report.navigationNoChanges = counters.navigationNoChanges;
        report.recoveries = counters.recoveries;
        // P.4.2a §14: the navigation line, read from the controller's own single-slot record rather than reconstructed
        // here. It is reported for the navigation this request performed; a request that performed none leaves the
        // neutral values, which is what lets a developer tell "no navigation ran" from "a navigation moved nothing".
        const navigation = this.session.selectionNavigation();
        if (navigation !== null && parsed.action === 'navigate') {
            report.navigationKey = navigation.key;
            report.navigationGesture = navigation.gesture;
            report.navigationStatus = navigation.status;
            report.navigationCode = navigation.code === null ? null : codeText(navigation.code);
            report.navigationReason = navigation.reason;
            report.navigationSourceOffset = navigation.sourceOffset;
            report.navigationDestinationOffset = navigation.destinationOffset;
            report.navigationDestinationAffinity = navigation.destinationAffinity;
            report.navigationPreferredX = navigation.preferredX;
            report.navigationPreferredEstablished = navigation.preferredEstablished;
            report.navigationGeometryQueries = navigation.geometryQueries;
            report.navigationHitTests = navigation.hitTests;
            report.navigationCandidates = navigation.candidates;
            report.navigationLineSteps = navigation.lineSteps;
            report.navigationBlockSteps = navigation.blockSteps;
            report.navigationBridgeConversions = navigation.bridgeConversions;
            report.navigationDelegatedCalls = navigation.delegatedCalls;
            report.navigationTextChars = navigation.textCharsInspected;
            report.navigationSegments = navigation.segments;
            report.navigationTraversal = navigation.traversal;
            report.navigationLineGroupComparisons = navigation.lineGroupComparisons;
            report.navigationLineCacheHits = navigation.lineCacheHits;
            report.navigationLineCacheMisses = navigation.lineCacheMisses;
            report.navigationScrollStatus = navigation.scrollStatus === '' ? null : navigation.scrollStatus;
            report.navigationScrollQueries = navigation.scrollQueries;
        }
        // WP1's verification line is reported beside the interaction rather than folded into the conversion totals,
        // which is how a developer can see that a long run of caret movements is not re-scanning the whole text.
        const verification = this.session.projectionVerification();
        report.verificationDrainRecords = verification.drainRecords;
        report.verificationPreparationRuns = verification.preparationRuns;
        report.verificationPreparationTextUnits = verification.preparationTextUnits;
        report.verificationPreparationStructuralChecks = verification.preparationStructuralChecks;
        report.verificationProofReuses = verification.proofReuses;
        report.verificationTextComparisons = verification.textComparisons;
        report.verificationIntegrityProved = verification.integrityProved;
        report.verificationObserverAttached = verification.observerAttached;
        report.verificationMutationDetected = verification.mutationDetected;

        // An inspection always answers; the other three actions report the interaction they performed. The refusal
        // fields above already carry the controller's own answer for whichever of them failed.
        report.ok = parsed.action === 'inspect'
            || (parsed.action === 'capture' && summary.captureStatus !== 'refused')
            || (parsed.action === 'restore' && summary.restoreStatus !== 'refused')
            || (parsed.action === 'navigate' && summary.code === null);
        this.fitSelection(report);
        return report;
    }

    /**
     * P.2c WP6: parse the selection request the page's control holds.
     *
     * The grammar is closed and the request is measured before it is parsed, the way an oversized import is. A key
     * name is bounded but not filtered: an arrow this milestone has not established is refused by the controller with
     * its own code, which keeps the vocabulary in one place instead of two.
     */
    private parseSelection(request: string): SelectionRequest {
        if (request === '') {
            return { ok: false, code: 'invalidPosition', reason: 'no selection request was entered' };
        }
        if (utf8Length(request) > this.responseBudget()) {
            return { ok: false, code: 'oversizeImport',
                reason: 'the selection request exceeds the interop response budget and was not parsed' };
        }
        let value: unknown;
        try {
            value = JSON.parse(request);
        } catch {
            return { ok: false, code: 'invalidPosition', reason: 'the selection request is not JSON' };
        }
        if (value === null || typeof value !== 'object' || Array.isArray(value)) {
            return { ok: false, code: 'invalidPosition', reason: 'the selection request is not an object' };
        }
        const record = value as Record<string, unknown>;
        const action = record.action;
        if (action !== 'inspect' && action !== 'capture' && action !== 'restore' && action !== 'navigate') {
            return { ok: false, code: 'invalidPosition',
                reason: 'the selection request needs action inspect, capture, restore or navigate' };
        }
        if (action !== 'navigate') {
            return { ok: true, action: action as 'inspect' | 'capture' | 'restore' };
        }
        const key = record.key;
        if (typeof key !== 'string' || key.length === 0 || key.length > SELECTION_KEY_MAX_CHARS) {
            return { ok: false, code: 'invalidPosition',
                reason: 'the navigation key must be a key name of at most ' + SELECTION_KEY_MAX_CHARS + ' characters' };
        }
        const shift = record.shift;
        if (typeof shift !== 'boolean') {
            return { ok: false, code: 'invalidPosition', reason: 'the navigation shift flag must be true or false' };
        }
        // P.4.2a: the platform word/page modifier. It is optional so the accepted P.2c request shape keeps working
        // unchanged, and it is a boolean rather than a key name because which physical key carries it is platform-
        // dependent - the same reason the keyboard table treats Ctrl and Command as one class.
        const control = record.control;
        if (control !== undefined && typeof control !== 'boolean') {
            return { ok: false, code: 'invalidPosition', reason: 'the navigation control flag must be true or false' };
        }
        return { ok: true, action: 'navigate', key, shift, control: control === true };
    }

    /** P.2c WP6: trim an inspector record to the aggregate response budget. */
    private fitSelection(report: SelectionReport): void {
        fitSelectionReport(report, this.responseBudget(), this.session.presentationAllowances().maxDiagnosticPayloadChars);
    }

    /**
     * P.2b: the node a child-index path names, or null when it names none.
     *
     * The walk starts at the projection in force, so a path can only ever address a node this projection created; a
     * text node has no children, which is what makes a path that tries to descend into one refuse on its own terms.
     */
    private nodeFromPath(path: number[]): Text | HTMLElement | null {
        const root = this.session.projectedRoot();
        if (root === null) {
            return null;
        }
        let current: Node = root;
        for (const entry of path) {
            const child = current.childNodes.item(entry);
            if (child === null) {
                return null;
            }
            current = child;
        }
        // The root is an element and every projected child is either an element or a text node, so a path that resolves
        // at all resolves to one of the two node kinds the bridge accepts.
        return current as Text | HTMLElement;
    }

    /**
     * P.2b: the canonical container path as text, spelled the way the engine spells it.
     *
     * A snapshot address is engine-shaped and must not be serialized across the interop boundary, so the report carries
     * the same information as a plain string: every structural step as `container/index`, in order.
     */
    private containerPathOf(path: readonly { container: string; index: number }[]): string {
        const parts: string[] = [];
        for (const step of path) {
            parts.push(step.container + '/' + step.index);
        }
        return parts.join(', ');
    }

    /**
     * P.2b: the child-index path from the projected root to one node, which is how a browser coordinate is named
     * without naming the node.
     *
     * The walk goes up to the root and never past it, so a disconnected or foreign node has no path at all rather than a
     * plausible-looking one. The path is cut to the published maximum with the cut reported.
     */
    private pathFromRoot(node: Node): { path: number[]; truncated: boolean } | null {
        const root = this.session.projectedRoot();
        if (root === null) {
            return null;
        }
        const reversed: number[] = [];
        let current: Node | null = node;
        let hops = 0;
        while (current !== null && current !== root) {
            const parent: Node | null = current.parentNode;
            if (parent === null) {
                return null;
            }
            const children = parent.childNodes;
            let index = -1;
            for (let position = 0; position < children.length; position += 1) {
                if (children.item(position) === current) {
                    index = position;
                    break;
                }
            }
            if (index < 0) {
                return null;
            }
            reversed.push(index);
            current = parent;
            hops += 1;
            if (hops > 4096) {
                return null;
            }
        }
        if (current !== root) {
            return null;
        }
        reversed.reverse();
        const truncated = reversed.length > PROBE_PATH_MAX_ENTRIES;
        return { path: truncated ? reversed.slice(0, PROBE_PATH_MAX_ENTRIES) : reversed, truncated };
    }

    /**
     * Re-project the current document.
     *
     * The snapshot generation does not move; the projection generation does, which is the F05 rule: handles from the
     * previous projection are invalid even though the document did not change.
     *
     * R1 F03: the container is only rewritten when a projection completed. A refresh that was refused leaves the page
     * showing the projection that is in force rather than clearing it, because the document did not change.
     */
    refresh(): HostOutcome {
        const render = this.session.render();
        if (render === null) {
            return this.refuse('sessionDisposed', 'the session holds no document to project');
        }
        if (render.ok) {
            this.paint(render);
        }
        const summary = this.session.summary();
        const outcome: HostOutcome = {
            ok: render.ok,
            detail: render.ok
                ? 're-projected the current document'
                : 'the current document could not be re-projected; the projection on the page is unchanged',
            code: render.ok ? null : codeText(render.faults[0].code),
            classification: render.ok ? 'accepted' : 'playground',
            findings: [],
            findingsOmitted: 0,
            responseBytes: 0,
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            nodeCount: render.nodes,
            projectedElements: summary.projectedElements ?? 0,
            placeholders: summary.placeholders ?? 0,
            readOnlyProjections: summary.readOnlyProjections ?? 0,
            linkAffordances: summary.linkAffordances ?? 0,
            attached: this.container !== null,
        };
        this.fitFindings(outcome);
        return outcome;
    }

    private publish(open: ReturnType<EditorSession['open']>, detail: string): HostOutcome {
        // R1 F03: a refused open carries no projection, so nothing is painted and the page keeps showing the document
        // that is still in force.
        if (open.render !== null) {
            this.paint(open.render);
        }
        const summary = this.session.summary();
        const outcome: HostOutcome = {
            ok: open.ok,
            detail: open.ok ? detail : this.refusalDetail(open.code),
            code: open.code === null ? null : codeText(open.code),
            classification: open.classification,
            findings: open.findings.map((finding) => ({
                code: finding.code,
                severity: finding.severity,
                message: finding.message,
                messageTruncated: finding.messageTruncated,
                path: finding.path,
                pathTruncated: finding.pathTruncated,
            })),
            findingsOmitted: 0,
            responseBytes: 0,
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            nodeCount: open.nodeCount,
            projectedElements: summary.projectedElements ?? 0,
            placeholders: summary.placeholders ?? 0,
            readOnlyProjections: summary.readOnlyProjections ?? 0,
            linkAffordances: summary.linkAffordances ?? 0,
            attached: this.container !== null,
        };
        this.fitFindings(outcome);
        return outcome;
    }

    /**
     * R1 F06: trim a variable-length response to the aggregate interop budget.
     *
     * The per-record bounds are already applied by the session; this is the aggregate one.
     *
     * CP0 C03: the measurement includes the envelope this record is published inside, and the two variable fields
     * are bounded in order - the findings array first, then the caller-derived detail line, which is built from a
     * sample name, a command name or a container id and is therefore not bounded by anything else. A response is
     * never published oversized: if the fixed part alone cannot fit, the detail line is dropped and the code and
     * generations still say what happened.
     */
    private fitFindings(outcome: HostOutcome): void {
        if (fitFindingsList(outcome, this.responseBudget(), OUTCOME_WRAPPER_BYTES)) {
            return;
        }

        const capped = capText(outcome.detail, this.session.presentationAllowances().maxDiagnosticPayloadChars);
        outcome.detail = capped.text;
        outcome.detailTruncated = capped.truncated;
        if (fitFindingsList(outcome, this.responseBudget(), OUTCOME_WRAPPER_BYTES)) {
            return;
        }

        // The supported minimum budget makes this path unreachable in a supported configuration - `response-budget.test.ts`
        // measures the fixed part of every published envelope and proves it fits inside MIN_INTEROP_RESPONSE_BYTES -
        // so it only runs for a configuration that has already been reported as unsupportable.
        outcome.detail = '';
        outcome.detailTruncated = true;
        fitFindingsList(outcome, this.responseBudget(), OUTCOME_WRAPPER_BYTES);
    }

    /** The aggregate budget every response this layer publishes is measured against (R1 F06). */
    responseBudget(): number {
        return this.session.presentationAllowances().maxInteropResponseBytes;
    }

    /** P.2b: trim a coordinate report to the aggregate response budget. */
    private fitProbe(report: ProbeReport): void {
        fitProbeReport(report, this.responseBudget(), this.session.presentationAllowances().maxDiagnosticPayloadChars);
    }

    /**
     * CP0 C03: the per-field bound for a refusal line this entry builds itself.
     *
     * The entry, not the host, produces a few refusal details (an unknown command, a missing argument), so it needs the
     * same gate the host uses rather than a second constant that could drift from the effective allowance.
     */
    diagnosticPayloadBound(): number {
        return this.session.presentationAllowances().maxDiagnosticPayloadChars;
    }

    /**
     * A one-line result for a control that has no document outcome of its own.
     *
     * Used by the file controls (F04), whose refusals are about the selection or the host's lifecycle rather than about
     * a document the canonical boundary rejected. The current document and projection are unchanged in every case.
     */
    private note(ok: boolean, detail: string, code: PlaygroundCode | null): HostOutcome {
        const summary = this.session.summary();
        const outcome: HostOutcome = {
            ok,
            detail,
            code: code === null ? null : codeText(code),
            classification: ok ? 'accepted' : 'playground',
            findings: [],
            findingsOmitted: 0,
            responseBytes: 0,
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            nodeCount: 0,
            projectedElements: summary.projectedElements ?? 0,
            placeholders: summary.placeholders ?? 0,
            readOnlyProjections: summary.readOnlyProjections ?? 0,
            linkAffordances: summary.linkAffordances ?? 0,
            attached: this.container !== null,
        };
        this.fitFindings(outcome);
        return outcome;
    }

    /**
     * Name the boundary that declined.
     *
     * The three Playground-layer refusals mean different things to a developer - the text was never parsed, the document
     * was accepted but cannot be displayed, or the canonical boundary itself said no - so the one-line report says which.
     * In every case the document the developer was looking at is unchanged.
     */
    private refusalDetail(code: string | null): string {
        switch (code) {
            case 'oversizeImport':
                return 'the supplied text exceeds the import allowance and was not parsed; the current document is unchanged';
            case 'oversizeProjection':
                return 'the document is too large to project within the presentation allowance; the current document is unchanged';
            default:
                return 'the document was refused; the previous document is unchanged';
        }
    }

    private refuse(code: PlaygroundCode, detail: string): HostOutcome {
        return this.note(false, detail, code);
    }

    /** Replace the container's children with the renderer's projection, or clear it when nothing is projected. */
    private paint(render: { root: HTMLElement | null }): void {
        this.paintRoot(render.root);
    }

    /**
     * P.2c WP1: the DOM insertion the session asks for during a controlled projection recovery.
     *
     * The same rule as every other paint this layer performs: the container is the only element this host writes into,
     * and it writes nothing but a root the renderer produced. A detached host has no container, so recovery cannot leave
     * a root anywhere.
     */
    private paintRoot(root: HTMLElement | null): void {
        if (this.container === null) {
            return;
        }
        while (this.container.firstChild !== null) {
            this.container.removeChild(this.container.firstChild);
        }
        if (root !== null) {
            this.container.appendChild(root);
        }
    }

    /** The host's state plus the bounded diagnostic tail, for the status strip. */
    summary(): HostSummary {
        const session = this.session.summary();
        const diagnostics = this.session.diagnosticsSummary();
        const latest = diagnostics.records.length > 0
            ? diagnostics.records[diagnostics.records.length - 1]
            : null;
        return {
            attached: this.container !== null,
            disposed: session.disposed,
            hasDocument: session.hasDocument,
            snapshotGeneration: session.snapshotGeneration,
            projectionGeneration: session.projectionGeneration,
            snapshotIdentity: session.snapshotIdentity,
            revision: session.revision,
            structuralNodes: session.structuralNodes,
            projectedElements: session.projectedElements,
            projectedTextUnits: session.projectedTextUnits,
            placeholders: session.placeholders,
            readOnlyProjections: session.readOnlyProjections,
            linkAffordances: session.linkAffordances,
            diagnosticRecords: diagnostics.records.length,
            latestDiagnostic: latest === null ? null : latest.kind,
            engineRootRegistered: this.container !== null,
            editing: this.session.isEditing(),
        };
    }

    /**
     * CP0 C03: the fixed cost of the diagnostics response this layer publishes.
     *
     * The collector trims against the summary shape it measures itself. What the page actually publishes is a
     * differently shaped record - the window is named `diagnostics` and five differently-named scalars sit beside it -
     * so the difference between the two shapes is declared rather than assumed. It is measured against the summary's
     * own record shape, which carries `seq` and `detailTruncated` that the published records do not, so the declared
     * figure over-states rather than under-states the cost.
     */
    diagnosticsWrapperBytes(): number {
        const summaryShape = {
            total: 0,
            retained: 0,
            dropped: 0,
            byCode: [] as { code: string; count: number }[],
            records: [] as unknown[],
            omitted: 0,
            serializedBytes: 0,
        };
        const publishedShape = {
            kind: 'diagnostics',
            diagnostics: [] as unknown[],
            diagnosticsTotal: 0,
            diagnosticsRetained: 0,
            diagnosticsDropped: 0,
            diagnosticsOmitted: 0,
            diagnosticsBytes: 0,
        };
        return Math.max(0, serializedBytes(publishedShape) - serializedBytes(summaryShape));
    }

    /**
     * The diagnostic window as it may cross the interop boundary (R1 F06).
     *
     * `publish()` applies the aggregate response budget on top of the per-record payload cap, so a full ring of
     * maximum-size records still fits one message. Records stay in chronological order; the ones removed are the oldest
     * ones, and the removal is reported by `diagnosticsReport` rather than being left implicit.
     */
    diagnostics(): {
        kind: string;
        code: string | null;
        detail: string;
        snapshotGeneration: number | null;
        projectionGeneration: number | null;
    }[] {
        const listed: {
            kind: string;
            code: string | null;
            detail: string;
            snapshotGeneration: number | null;
            projectionGeneration: number | null;
        }[] = [];
        for (const record of this.session.diagnosticsPublished(this.diagnosticsWrapperBytes()).records) {
            listed.push({
                kind: record.kind,
                code: record.code,
                detail: record.detail,
                snapshotGeneration: record.snapshotGeneration,
                projectionGeneration: record.projectionGeneration,
            });
        }
        return listed;
    }

    /** R1 F06: how much of the diagnostic window the response budget carried, and how much it had to leave out. */
    diagnosticsReport(): { total: number; retained: number; dropped: number; omitted: number; serializedBytes: number } {
        const published = this.session.diagnosticsPublished(this.diagnosticsWrapperBytes());
        return {
            total: published.total,
            retained: published.retained,
            dropped: published.dropped,
            omitted: published.omitted,
            serializedBytes: published.serializedBytes,
        };
    }

    /**
     * WE-M1.4-P.4.3 §3: the fixed cost of the performance response this layer publishes.
     *
     * The collector trims against its own summary shape; the page publishes the panel shape, which carries the F08
     * disclaimer and the `empty` flag the summary does not. The difference is declared rather than assumed, measured the
     * same way the diagnostics wrapper is, so the collector budgets against the record the page really sends. The stage,
     * outcome and containment rows are shared by both shapes, so only the panel-only fields count as wrapper overhead.
     */
    performanceWrapperBytes(): number {
        const containmentShape = {
            method: '',
            samples: 0,
            notMeasured: 0,
            minMs: 0,
            medianMs: 0,
            p95Ms: 0,
            maxMs: 0,
            sumMs: 0,
        };
        const summaryShape = {
            total: 0,
            retained: 0,
            dropped: 0,
            basis: '',
            clockMs: 0,
            stages: [] as unknown[],
            outcomes: [] as unknown[],
            containment: containmentShape,
            omitted: 0,
            serializedBytes: 0,
        };
        const publishedShape = {
            kind: 'performance',
            performance: {
                ok: true,
                total: 0,
                retained: 0,
                dropped: 0,
                basis: '',
                clockMs: 0,
                stages: [] as unknown[],
                outcomes: [] as unknown[],
                containment: containmentShape,
                excludes: PERFORMANCE_DISCLAIMER,
                empty: false,
                omitted: 0,
                serializedBytes: 0,
            },
        };
        return Math.max(0, serializedBytes(publishedShape) - serializedBytes(summaryShape));
    }

    /**
     * WE-M1.4-P.4.3 §3: the seven-stage panel as it may cross the interop boundary.
     *
     * The rows are the stage vocabulary, so the payload has a fixed size and the response budget is measured rather than
     * assumed to hold. Nothing about the document is in the record: every field is a count, a duration or a label this
     * layer owns, which is what keeps the panel an inspector over interactions rather than a second view of the page.
     */
    performanceReport(): PerformancePanel {
        const published = this.session.performancePublished(this.performanceWrapperBytes());
        return projectPerformancePanel(published, serializedBytes);
    }

    /**
     * WE-M1.4-P.4.3 §3 and §6: start measuring from here.
     *
     * The collector is already bounded, so this is not how retention is kept under control; it is how a developer or a
     * benchmark isolates one measurement window. Only the samples are cleared. The document, its transactions, its
     * mappings and its diagnostics are untouched, and nothing about the cleared samples is retained - the inspector
     * does not become a history of what was measured before.
     */
    clearPerformanceSamples(): { ok: true; cleared: number; basis: string } {
        const cleared = this.session.performanceSummary().total;
        this.session.performanceClear();
        return { ok: true, cleared, basis: 'explicit-clear' };
    }

    /**
     * P.3 WP5: bind the page's toolbar group so a control press can capture a command target.
     *
     * Bound by id rather than passed in, like the probe and selection controls: the page names the element and this
     * layer owns what is done with it. A page with no toolbar group is an ordinary state - a host attached to a
     * container whose page has no editing affordance - so it returns false rather than refusing the attach.
     */
    bindToolbar(): boolean {
        if (this.toolbarControl !== null) {
            return true;
        }
        const toolbar = document.getElementById(TOOLBAR_ID);
        if (toolbar === null) {
            return false;
        }
        toolbar.addEventListener('mousedown', this.onToolbarPress);
        this.toolbarControl = toolbar as HTMLElement;
        return true;
    }

    /**
     * WE-M1.5-C WP3: bind the page's Undo and Redo controls to the session's own availability.
     *
     * A page with no history controls is an ordinary state, the same way a container with no editing affordance is, so
     * this returns false rather than refusing the attach. The observer is the only route by which these controls learn
     * what they can do: the session pushes at every occasion its state moves, and this layer never inspects a history,
     * counts a stack or infers an availability from a command having run.
     */
    bindHistoryControls(): boolean {
        if (this.undoControl !== null || this.redoControl !== null) {
            return true;
        }
        const undo = document.getElementById(UNDO_BUTTON_ID);
        const redo = document.getElementById(REDO_BUTTON_ID);
        this.undoControl = undo as HTMLButtonElement | null;
        this.redoControl = redo as HTMLButtonElement | null;
        if (this.undoControl === null && this.redoControl === null) {
            return false;
        }
        this.session.setHistoryObserver((availability) => this.applyHistoryAvailability(availability));
        this.applyHistoryAvailability(this.session.historyAvailability());
        return true;
    }

    /** WE-M1.5-C WP3: write the session's availability onto the two controls. */
    private applyHistoryAvailability(availability: HistoryAvailability): void {
        // `disabled` is the only thing this layer writes on these controls, and it is written only from the session's
        // read. A control the session would refuse behind is disabled rather than left to report a refusal after a press,
        // which is what makes the button's state the same answer the keyboard shortcut would give.
        if (this.undoControl !== null) {
            this.undoControl.disabled = !availability.undo;
        }
        if (this.redoControl !== null) {
            this.redoControl.disabled = !availability.redo;
        }
    }

    /**
     * P.3 WP5: the colour the page's colour or highlight control currently holds.
     *
     * Read here rather than passed in, for the same reason the open, probe and selection controls are read here: a colour
     * is document content, and a `@bind` would put a server round trip in front of every formatting command. An empty
     * value is the control's removal option, not an absent value, and the formatting layer decides whether the colour is
     * one the renderer can actually display (directive §6.3).
     */
    colorControlValue(which: 'color' | 'highlight'): string | null {
        const id = which === 'color' ? COLOR_INPUT_ID : HIGHLIGHT_INPUT_ID;
        const control = document.getElementById(id);
        if (control === null) {
            return null;
        }
        // A `<select>` reports its current choice through `.value`; the palette option marked for removal reports the
        // empty string, which is what routes the command to `clearMarks` for that kind.
        return (control as HTMLSelectElement).value;
    }

    /**
     * P.3 WP5: the hyperlink value the page's link control currently holds.
     *
     * The value is not filtered here: the presentation layer's URI safety policy is the single place that decides what
     * may be authored, which keeps one gate rather than two that could drift apart (directive §6.2).
     */
    linkControlValue(): string | null {
        const control = document.getElementById(LINK_INPUT_ID);
        return control === null ? null : (control as HTMLInputElement).value;
    }

    /**
     * P.3 §6.3: the colour palette this build's renderer can actually display.
     *
     * Published from the browser layer's own vocabulary rather than restated in the page, so the page's colour options
     * cannot drift from the values the renderer is verified to display. Directive §6.3 forbids claiming support for a
     * colour that is merely stored, so the page only ever offers colours this list proves are rendered.
     */
    palette(): { color: string[]; highlight: string[] } {
        return { color: [...COLOR_PALETTE], highlight: [...HIGHLIGHT_PALETTE] };
    }

    /**
     * P.3 §7.2: retain the current canonical selection as a transient command target, on request.
     *
     * A diagnostic rather than part of the editing path: a stale target can only be observed by capturing one and then
     * replacing the document, which no ordinary control sequence does. The capture is qualified by both generations
     * where it is taken, and the formatting layer rejects it rather than dispatching against it.
     */
    captureTarget(): HostOutcome {
        const ok = this.session.captureCommandTarget();
        return this.note(ok,
            ok
                ? 'the current canonical selection is retained as a command target'
                : 'no current selection could be retained as a command target',
            ok ? null : 'selectionStale');
    }

    /**
     * P.3 WP1: turn controlled editing on or off.
     *
     * Enabling it re-projects, because the projection observer watches the published root's own attributes and writing
     * `contenteditable` onto a root already on the page would be recorded as an unexpected native change. A failed
     * rebuild leaves the projection in force exactly as it was and the request remembered for the next commit.
     */
    setEditing(enabled: boolean): HostOutcome {
        const ok = this.session.setEditing(enabled);
        return this.note(ok,
            ok
                ? enabled
                    ? 'the projection in force is now a controlled editing host'
                    : 'controlled editing is off; the projection is read-only again'
                : 'the projection could not be rebuilt with the requested editing state; the projection in force is unchanged',
            ok ? null : 'projectionFailed');
    }

    /** Whether the projection in force is currently a controlled editing host. */
    editingEnabled(): boolean {
        return this.session.isEditing();
    }

    /**
     * WE-M1.5-C WP2: undo, through exactly the operation the Ctrl+Z shortcut reaches.
     *
     * The button and the keyboard are two affordances for one session operation, and neither is allowed a path of its
     * own: both call `session.undo`, which walks its authorization ladder and asks the accepted history for the
     * restoration. The focus and selection behaviour the directive asks of a toolbar press is the same one every other
     * toolbar control already gets from the group's `mousedown` capture in `bindToolbar`.
     */
    undo(): HistoryReport {
        return this.historyOutcome('undo', this.session.undo());
    }

    /** WE-M1.5-C WP2: redo, through exactly the operation the Ctrl+Y / Ctrl+Shift+Z shortcut reaches. */
    redo(): HistoryReport {
        return this.historyOutcome('redo', this.session.redo());
    }

    /** WE-M1.5-C WP3: project one history outcome into the bounded record the page reads. */
    private historyOutcome(direction: 'undo' | 'redo', outcome: HistoryOutcome): HistoryReport {
        const availability = this.session.historyAvailability();
        const report: HistoryReport = {
            ok: outcome.ok,
            direction,
            status: outcome.status,
            code: outcome.code === null ? null : codeText(outcome.code),
            detail: outcome.detail,
            detailTruncated: false,
            engineCode: outcome.engineCode,
            canonicalAdvanced: outcome.canonicalAdvanced,
            selectionStatus: outcome.selectionStatus,
            projectionFailed: outcome.projectionFailed,
            groupKind: outcome.group === null ? '' : outcome.group.kind,
            entries: outcome.entries,
            truncated: outcome.truncated,
            snapshotGeneration: outcome.snapshotGeneration,
            projectionGeneration: outcome.projectionGeneration,
            undoGroups: availability.undoGroups,
            redoGroups: availability.redoGroups,
            undoAvailable: availability.undo,
            redoAvailable: availability.redo,
            responseBytes: 0,
        };
        fitEditingReport(report, this.responseBudget(), this.diagnosticPayloadBound(), HISTORY_WRAPPER_BYTES);
        return report;
    }

    /**
     * WE-M1.5-D WP3: publish the history state without moving the document.
     *
     * Both authorities are read from the session rather than reconstructed here: `historySummary()` is the retention
     * accounting and the chain's own fault, and `historyAvailability()` is the same pair of ladders the Undo/Redo controls
     * are driven from, so a diagnostic reading this cannot disagree with what a press would do. The state is decided in the
     * order the session decides it, which is what keeps "there is nothing to undo" apart from "retention retired it", from
     * "this session would not restore anything right now", and from "this session is gone".
     */
    historyState(): HistoryStateReport {
        const summary = this.session.historySummary();
        const availability = this.session.historyAvailability();
        const retention = summary.retention;
        const state = summary.disposed
            ? 'disposed'
            : summary.fault !== '' || !availability.historyAvailable
                ? 'unavailable'
                : !availability.authorized
                    ? 'refused'
                    : retention.undoGroups === 0 && summary.documentTruncated
                        ? 'trimmed'
                        : retention.undoGroups === 0
                            ? 'at-beginning'
                            : 'available';
        // The two free-text fields are capped with the same allowance every other published diagnostic uses, so this
        // record is bounded in its text as well as its numbers: a fault line an engine or an injected seam wrote at
        // arbitrary length cannot make the diagnostics surface grow (AD-P07).
        const cappedFault = capText(summary.fault, this.diagnosticPayloadBound());
        const cappedReason = capText(availability.reason, this.diagnosticPayloadBound());
        const report: HistoryStateReport = {
            disposed: summary.disposed,
            state,
            historyAvailable: availability.historyAvailable,
            authorized: availability.authorized,
            fault: cappedFault.text,
            faultTruncated: cappedFault.truncated,
            reason: cappedReason.text,
            reasonTruncated: cappedReason.truncated,
            undoGroups: availability.undoGroups,
            redoGroups: availability.redoGroups,
            undoAvailable: availability.undo,
            redoAvailable: availability.redo,
            pendingGroup: retention.pendingGroup,
            entries: retention.entries,
            uniqueSnapshots: retention.uniqueSnapshots,
            unmeasurableSnapshots: retention.unmeasurableSnapshots,
            retainedNodes: retention.retainedNodes,
            retainedPayloadBytes: retention.retainedPayloadBytes,
            retiredGroups: retention.retiredGroups,
            oversizedEntries: retention.oversizedEntries,
            zeroNetGroupsRemoved: retention.zeroNetGroupsRemoved,
            truncated: retention.truncated,
            documentTruncated: summary.documentTruncated,
            maxHistoryUndoGroups: summary.limits.maxHistoryUndoGroups,
            maxHistoryRetainedNodes: summary.limits.maxHistoryRetainedNodes,
            maxHistoryRetainedPayloadBytes: summary.limits.maxHistoryRetainedPayloadBytes,
            responseBytes: 0,
        };
        // Every field is a scalar, so the record has a fixed size and the only thing the budget can report is that a
        // configuration already published as unsupportable cannot hold it. Nothing is dropped, because dropping a
        // retention scalar would leave a summary that reads as a zero rather than as an omission. The counter digits are
        // reserved exactly as the other envelopes reserve them, so the figure bounds the response as published.
        report.responseBytes = serializedBytes(report) + 2 * COUNTER_DIGITS + HISTORY_STATE_WRAPPER_BYTES;
        return report;
    }

    /**
     * P.3 WP4: run one formatting command and publish a bounded record.
     *
     * The mark kind is the control's own vocabulary; anything outside the nine exposed controls is refused by the
     * formatting layer with `markUnsupported` rather than reaching the engine. The command target a toolbar press
     * captured is consumed here and released, so the next control starts from the selection actually in force.
     */
    format(mark: string): FormatReport {
        return this.formatOutcome(mark, this.session.toggleMark(mark));
    }

    /** P.3 WP4: apply a palette text colour or highlight, or remove the existing one when no colour is given. */
    formatColor(kind: 'color' | 'highlight', hex: string | null): FormatReport {
        return this.formatOutcome(kind, this.session.setColor(kind, hex));
    }

    /** P.3 WP4: apply a hyperlink that passes the URI safety policy, or remove the existing one. */
    formatLink(href: string | null): FormatReport {
        return this.formatOutcome('link', this.session.setLink(href));
    }

    /** P.3 WP4: clear the authorized, exposed formatting marks over the current selection. */
    clearFormatting(): FormatReport {
        return this.formatOutcome('format', this.session.clearFormatting());
    }

    /** P.3 WP4: an underline style or a double strikethrough, within the accepted mark vocabulary. */
    formatStyle(kind: 'underline' | 'strike', style: string, double: boolean): FormatReport {
        return this.formatOutcome(kind, this.session.setMarkStyle(kind, style, double));
    }

    private formatOutcome(mark: string, outcome: FormatOutcome): FormatReport {
        const transaction = outcome.transaction;
        const report: FormatReport = {
            ok: outcome.ok,
            mark,
            action: outcome.action,
            state: outcome.state,
            code: outcome.code === null ? null : codeText(outcome.code),
            detail: outcome.detail,
            detailTruncated: false,
            status: transaction === null ? '' : transaction.status,
            canonicalAdvanced: transaction === null ? false : transaction.canonicalAdvanced,
            engineCode: transaction === null ? '' : transaction.engineCode,
            commandsApplied: transaction === null ? 0 : transaction.commandsApplied,
            mappingSteps: transaction === null ? 0 : transaction.mappingSteps,
            selectionStatus: transaction === null ? '' : transaction.selectionStatus,
            projectionFailed: transaction === null ? false : transaction.projectionFailed,
            snapshotGeneration: transaction === null ? this.session.summary().snapshotGeneration
                : transaction.snapshotGeneration,
            projectionGeneration: transaction === null ? this.session.summary().projectionGeneration
                : transaction.projectionGeneration,
            dispatchMs: transaction === null ? 0 : transaction.timing.dispatchMs,
            transactionMs: transaction === null ? 0 : transaction.timing.transactionMs,
            mappingMs: transaction === null ? 0 : transaction.timing.mappingMs,
            projectionMs: transaction === null ? 0 : transaction.timing.projectionMs,
            restorationMs: transaction === null ? 0 : transaction.timing.restorationMs,
            totalMs: transaction === null ? 0 : transaction.timing.totalMs,
            responseBytes: 0,
        };
        fitEditingReport(report, this.responseBudget(), this.diagnosticPayloadBound(), FORMAT_WRAPPER_BYTES);
        return report;
    }

    /**
     * P.3 WP5: the bounded toolbar state report (directive §7.3).
     *
     * One row per exposed control, so the record cannot grow with the document, and derived only from canonical selection
     * content - never from rendered CSS. `unavailable` is a distinct answer meaning the inspection could not complete
     * inside the applicable allowance, which the directive requires over guessing a formatting state.
     */
    toolbarReport(): ToolbarReport {
        const summary = this.session.toolbarState();
        const controls: ToolbarControlReport[] = [];
        for (const entry of summary.entries) {
            controls.push({ control: entry.control, enabled: entry.enabled, state: entry.state });
        }
        const report: ToolbarReport = {
            ok: true,
            selection: summary.selection,
            controls,
            controlsTruncated: false,
            code: null,
            detail: summary.diagnostics.length === 0 ? '' : summary.diagnostics.join('; '),
            detailTruncated: false,
            responseBytes: 0,
        };
        fitEditingReport(report, this.responseBudget(), this.diagnosticPayloadBound(), TOOLBAR_WRAPPER_BYTES);
        if (report.responseBytes > this.responseBudget()) {
            // The control list is fixed at ten rows, so a record that still does not fit is a configuration already
            // reported as unsupportable. The list is dropped and the removal reported rather than publishing oversized.
            report.controls = [];
            report.controlsTruncated = true;
            fitEditingReport(report, this.responseBudget(), this.diagnosticPayloadBound(), TOOLBAR_WRAPPER_BYTES);
        }
        return report;
    }

    /**
     * P.3 WP1: the controlled editing host's own report.
     *
     * The counters are the only thing the layer retains about past intents, and the `last*` block is the single most
     * recent intent rather than a history, which is what keeps a long typing run from growing a log (directive §10.5).
     */
    editingReport(): EditingReport {
        const state = this.session.editingSummary();
        const counters = state.counters;
        const last = state.last;
        const lastTransaction = last === null ? null : last.transaction;
        const report: EditingReport = {
            attached: state.attached,
            enabled: this.session.isEditing(),
            suspended: this.session.isEditingSuspended(),
            events: counters.events,
            dispatched: counters.dispatched,
            refused: counters.refused,
            cancelled: counters.cancelled,
            duplicatesSuppressed: counters.duplicatesSuppressed,
            ownershipRefusals: counters.ownershipRefusals,
            compositionRefusals: counters.compositionRefusals,
            historyRefusals: counters.historyRefusals,
            historyIntents: counters.historyIntents,
            mutationsRecovered: counters.mutationsRecovered,
            idsAuthored: counters.idsAuthored,
            compositionActive: this.session.compositionActive(),
            compositionStarts: counters.compositionStarts,
            compositionUpdates: counters.compositionUpdates,
            compositionCommits: counters.compositionCommits,
            compositionCancellations: counters.compositionCancellations,
            compositionKeysSuppressed: counters.compositionKeysSuppressed,
            compositionEventsSuppressed: counters.compositionEventsSuppressed,
            compositionExhaustions: counters.compositionExhaustions,
            compositionRestarts: counters.compositionRestarts,
            compositionCommitRecoveries: counters.compositionCommitRecoveries,
            compositionSelectionRestored: counters.compositionSelectionRestored,
            compositionSelectionRestoreFailed: counters.compositionSelectionRestoreFailed,
            compositionTrace: this.session.compositionTrace(),
            lastGesture: last === null ? '' : last.gesture,
            lastCommand: last === null ? '' : last.command,
            lastOwner: last === null ? '' : last.owner,
            lastSupport: last === null ? '' : last.support,
            lastCancelled: last === null ? false : last.cancelled,
            lastDispatched: last === null ? false : last.dispatched,
            lastCode: last === null || last.code === null ? null : codeText(last.code),
            detail: last === null ? '' : last.detail,
            detailTruncated: false,
            lastStatus: lastTransaction === null ? '' : lastTransaction.status,
            lastCanonicalAdvanced: lastTransaction === null ? false : lastTransaction.canonicalAdvanced,
            lastSelectionStatus: lastTransaction === null ? '' : lastTransaction.selectionStatus,
            commandsApplied: lastTransaction === null ? 0 : lastTransaction.commandsApplied,
            mappingSteps: lastTransaction === null ? 0 : lastTransaction.mappingSteps,
            dispatchMs: lastTransaction === null ? 0 : lastTransaction.timing.dispatchMs,
            transactionMs: lastTransaction === null ? 0 : lastTransaction.timing.transactionMs,
            mappingMs: lastTransaction === null ? 0 : lastTransaction.timing.mappingMs,
            projectionMs: lastTransaction === null ? 0 : lastTransaction.timing.projectionMs,
            restorationMs: lastTransaction === null ? 0 : lastTransaction.timing.restorationMs,
            totalMs: lastTransaction === null ? 0 : lastTransaction.timing.totalMs,
            responseBytes: 0,
        };
        fitEditingReport(report, this.responseBudget(), this.diagnosticPayloadBound(), EDITING_WRAPPER_BYTES);
        return report;
    }

    /**
     * P.3 WP6: the last clipboard request.
     *
     * The clipboard text itself is deliberately absent: a copy or a paste can be as long as the selection, and the
     * directive bounds clipboard work rather than retaining its product. What is published is how many code points and
     * line breaks the representation contained, which is enough to see what the format policy accepted.
     */
    clipboardReport(): ClipboardReport {
        const state = this.session.clipboardSummary();
        const counters = this.session.clipboardCounters();
        const transaction = state === null ? null : state.transaction;
        const report: ClipboardReport = {
            ok: state === null ? false : state.ok,
            action: state === null ? '' : state.action,
            command: state === null ? '' : state.command,
            handled: state === null ? false : state.handled,
            code: state === null || state.code === null ? null : codeText(state.code),
            detail: state === null ? 'no clipboard request has been made' : state.detail,
            detailTruncated: false,
            engineCode: state === null ? '' : state.engineCode,
            characters: state === null ? 0 : state.characters,
            lines: state === null ? 0 : state.lines,
            status: transaction === null ? '' : transaction.status,
            canonicalAdvanced: transaction === null ? false : transaction.canonicalAdvanced,
            selectionStatus: transaction === null ? '' : transaction.selectionStatus,
            snapshotGeneration: this.session.summary().snapshotGeneration,
            projectionGeneration: this.session.summary().projectionGeneration,
            eventsSeen: counters.events,
            requestsHandled: counters.handled,
            refusals: counters.refused,
            dispatches: counters.dispatched,
            duplicatesSuppressed: counters.duplicatesSuppressed,
            conversionRefusals: counters.conversionRefusals,
            responseBytes: 0,
        };
        fitEditingReport(report, this.responseBudget(), this.diagnosticPayloadBound(), CLIPBOARD_WRAPPER_BYTES);
        return report;
    }

    /**
     * Take the host off the page (R1 F05).
     *
     * Everything this host owns is released: the projection is detached and its DOM handles dropped, the session is
     * disposed and its snapshot reference let go, the engine root is unregistered, the file listener is removed and the
     * selected file is released. A second detach is a no-op, and every later control reports `sessionDisposed` rather
     * than throwing, so a host that has been replaced cannot be driven back into life.
     */
    detach(): boolean {
        if (this.container === null) {
            return this.session.summary().disposed;
        }
        if (this.fileControl !== null) {
            this.fileControl.removeEventListener('change', this.onFileChange);
            this.fileControl = null;
        }
        if (this.toolbarControl !== null) {
            this.toolbarControl.removeEventListener('mousedown', this.onToolbarPress);
            this.toolbarControl = null;
        }
        // P.3 §7.2: a retained toolbar command target is released when the document is replaced or the host is disposed,
        // so it cannot outlive the interaction it was captured for.
        this.session.releaseCommandTarget();
        this.selectedFile = null;
        // A read still in flight is superseded by the sequence bump below, so a completed file read cannot resurrect
        // this host or replace the document a later page is showing.
        this.importSequence += 1;
        while (this.container.firstChild !== null) {
            this.container.removeChild(this.container.firstChild);
        }
                 this.container = null;
                 this.engine.disposeRoot(PLAYGROUND_ROOT);
                 const disposed = this.session.dispose();
                 // WE-M1.5-C WP3: disposal is the last occasion the session pushes availability, so the two history controls are
                 // released after it rather than before: a page whose host has gone away shows both controls disabled rather than
                 // holding whatever state they had when the session was taken off it.
                 this.undoControl = null;
                 this.redoControl = null;
                 return disposed;
             }
        }

/**
 * CP0 C03: the fixed cost the published response envelope adds on top of the record the fitters measure.
 *
 * A response is never only the record: the host wraps it in `{ kind, ... }` or `{ kind, name: record }`, and that
 * wrapper is part of what crosses the interop boundary. Measuring it by building the envelope around a minimal
 * payload and subtracting the minimal payload gives the exact wrapper cost under the same encoder the fitters use,
 * because the wrapper text does not depend on the payload. `key === null` means the response fields are spread
 * into the same object as the discriminator, which costs the same as naming a wrapper field.
 */
export function wrapperBytes(kind: string, key: string | null): number {
    const payload = { probe: '' };
    const envelope = key === null
        ? { kind, probe: '' }
        : { kind, [key]: payload };
    return serializedBytes(envelope) - serializedBytes(payload);
}

/**
 * R1 F06: trim a findings array to the aggregate response budget.
 *
 * The envelope is measured with an empty findings array and then grown item by item against the serialized encoding,
 * so a response can never exceed the budget no matter how many findings the boundary produced. What did not fit is
 * counted rather than left implicit. The two counters are written after the measurement, so their final width is
 * reserved up front: a safe integer is at most 19 digits, which makes the reported size an upper bound on the
 * envelope as published rather than an estimate of it.
 *
 * CP0 C03: `wrapper` is the fixed cost of the envelope this record is published inside, so `responseBytes` bounds
 * the complete browser-to-host response rather than only the record within it. The return value says whether the
 * complete response fits; a caller told it does not must publish a bounded refusal instead of this record.
 */
export function fitFindingsList(
    envelope: { findings: unknown[]; findingsOmitted: number; responseBytes: number },
    budget: number,
    wrapper = 0,
): boolean {
    const supplied = envelope.findings;
    const kept: unknown[] = [];
    envelope.findings = kept;

    let serialized = serializedBytes(envelope) + 2 * COUNTER_DIGITS + wrapper;
    for (let index = 0; index < supplied.length; index += 1) {
        const cost = serializedBytes(supplied[index]) + (kept.length === 0 ? 0 : 1);
        if (serialized + cost > budget) {
            break;
        }
        kept.push(supplied[index]);
        serialized += cost;
    }

    envelope.findingsOmitted = supplied.length - kept.length;
    envelope.responseBytes = serialized;
    return serialized <= budget;
}

/**
 * R1 F06: cut a long text field to the aggregate response budget, measured in serialized bytes.
 *
 * The inspector allowance bounds that view by characters, which is the right unit for what a developer reads and the
 * wrong unit for what the transport carries: the interop encoder turns markup and non-ASCII text into six bytes per
 * code unit, so a view inside the character allowance can still be several times the byte budget. The cut is made at
 * the largest prefix the budget can carry and the characters it left out are counted, not dropped silently.
 *
 * CP0 C03: `wrapper` is the fixed cost of the envelope this record is published inside, and the return value says
 * whether the complete response fits. When it does not, shortening the text field cannot rescue the record: the
 * caller must publish a bounded refusal instead.
 */
export function fitTextResponse(
    envelope: { text: string; charsOmitted: number; responseBytes: number },
    budget: number,
    wrapper = 0,
): boolean {
    // The envelope is measured with the text removed, so what is left is the fixed cost of the record itself plus the
    // widest the two counters written after the measurement can be, plus the envelope published around it.
    const overhead = serializedBytes({ ...envelope, text: '' }) + 2 * COUNTER_DIGITS + wrapper;
    const allowed = budget - overhead;

    let used = 0;
    let cut = 0;
    for (let index = 0; index < envelope.text.length; index += 1) {
        const cost = escapeByteFor(envelope.text.charCodeAt(index));
        if (used + cost > allowed) {
            break;
        }
        used += cost;
        cut += 1;
    }

    // A cut that lands between the halves of a surrogate pair would publish half a character, so it is pulled back
    // one code unit; the six bytes that high half would have cost are given back.
    if (cut > 0 && cut < envelope.text.length) {
        const last = envelope.text.charCodeAt(cut - 1);
        if (last >= 0xd800 && last <= 0xdbff) {
            cut -= 1;
            used -= 6;
        }
    }

    envelope.charsOmitted = envelope.text.length - cut;
    envelope.text = envelope.text.slice(0, cut);
    envelope.responseBytes = overhead + used;
    return overhead <= budget;
}

/**
 * P.2b: trim a coordinate report to the aggregate response budget.
 *
 * Three fields can vary: the bridge's reason line and the canonical container path, both bounded by the per-record
 * diagnostic allowance, and the child-index path, bounded by its own published maximum. If the report still does not
 * fit, those three are dropped and the measurement is taken again - the scalars that say what happened (the code, the
 * offsets, the accounting) are never the part that gets removed, and the removal is reported.
 *
 * The counter written after the measurement is reserved at its widest, so the figure published is an upper bound on the
 * envelope as published rather than an estimate of it.
 */
export function fitProbeReport(report: ProbeReport, budget: number, diagnosticBound: number): void {
    const cappedReason = capText(report.reason, diagnosticBound);
    report.reason = cappedReason.text;
    report.reasonTruncated = cappedReason.truncated;
    if (report.containerPath !== null) {
        const cappedPath = capText(report.containerPath, diagnosticBound);
        report.containerPath = cappedPath.text;
        report.containerPathTruncated = cappedPath.truncated;
    }
    if (report.domPath !== null && report.domPath.length > PROBE_PATH_MAX_ENTRIES) {
        report.domPath = report.domPath.slice(0, PROBE_PATH_MAX_ENTRIES);
        report.domPathTruncated = true;
    }

    if (serializedBytes(report) + 2 * COUNTER_DIGITS + PROBE_WRAPPER_BYTES <= budget) {
        report.responseBytes = serializedBytes(report) + 2 * COUNTER_DIGITS + PROBE_WRAPPER_BYTES;
        return;
    }
    report.reason = '';
    report.reasonTruncated = true;
    report.containerPath = null;
    report.containerPathTruncated = true;
    report.domPath = null;
    report.domPathTruncated = true;
    report.responseBytes = serializedBytes(report) + 2 * COUNTER_DIGITS + PROBE_WRAPPER_BYTES;
}

/**
 * P.2c WP6: trim a selection-inspector record to the aggregate response budget.
 *
 * The three fields that can vary are the refusal reason and the two canonical container paths, all bounded by the
 * per-record diagnostic allowance first. If the record still does not fit, those three are dropped and the measurement
 * is taken again: the scalars that say what happened - the code, the offsets, the direction, the accounting and the
 * counters - are never the part removed, and the removal is reported.
 */
export function fitSelectionReport(report: SelectionReport, budget: number, diagnosticBound: number): void {
    const cappedReason = capText(report.reason, diagnosticBound);
    report.reason = cappedReason.text;
    report.reasonTruncated = cappedReason.truncated;
    if (report.anchorContainerPath !== null) {
        const cappedAnchor = capText(report.anchorContainerPath, diagnosticBound);
        report.anchorContainerPath = cappedAnchor.text;
        report.anchorContainerPathTruncated = cappedAnchor.truncated;
    }
    if (report.focusContainerPath !== null) {
        const cappedFocus = capText(report.focusContainerPath, diagnosticBound);
        report.focusContainerPath = cappedFocus.text;
        report.focusContainerPathTruncated = cappedFocus.truncated;
    }

    if (serializedBytes(report) + 2 * COUNTER_DIGITS + SELECTION_WRAPPER_BYTES <= budget) {
        report.responseBytes = serializedBytes(report) + 2 * COUNTER_DIGITS + SELECTION_WRAPPER_BYTES;
        return;
    }
    report.reason = '';
    report.reasonTruncated = true;
    report.anchorContainerPath = null;
    report.anchorContainerPathTruncated = true;
    report.focusContainerPath = null;
    report.focusContainerPathTruncated = true;
    report.responseBytes = serializedBytes(report) + 2 * COUNTER_DIGITS + SELECTION_WRAPPER_BYTES;
}

/**
 * P.3: trim one of the editing records to the aggregate response budget.
 *
 * The pattern is the probe and selection fitters' unchanged: the one variable field is capped to the per-record diagnostic
 * allowance first, and if the record still does not fit that field is dropped and the measurement retaken. The scalars
 * that say what happened are never the part removed, and the counter written after the measurement is reserved at its
 * widest so the published figure is an upper bound rather than an estimate.
 */
export function fitEditingReport(
    report: { detail: string; detailTruncated: boolean; responseBytes: number },
    budget: number,
    diagnosticBound: number,
    wrapper: number,
): void {
    const capped = capText(report.detail, diagnosticBound);
    report.detail = capped.text;
    report.detailTruncated = report.detailTruncated || capped.truncated;

    if (serializedBytes(report) + 2 * COUNTER_DIGITS + wrapper <= budget) {
        report.responseBytes = serializedBytes(report) + 2 * COUNTER_DIGITS + wrapper;
        return;
    }
    report.detail = '';
    report.detailTruncated = true;
    report.responseBytes = serializedBytes(report) + 2 * COUNTER_DIGITS + wrapper;
}

/** The allowances the host was built with, so the page can show what it is enforcing. */
export const HOST_ALLOWANCES: PresentationAllowances = DEFAULT_ALLOWANCES;

/** The published form of a host code, re-exported so the page needs only this module for labels. */
export function hostCodeText(code: PlaygroundCode): string {
    return codeText(code);
}
