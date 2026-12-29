// WE-M1.4-P.1: the browser editing layer's public surface.
//
// This is the artifact the Playground host loads, and the only thing a host is expected to import. It is deliberately
// separate from the engine bundle: the engine is an external dependency of this module rather than a copy inside it
// (Q-P05), so the host, the browser layer and the Playground all resolve to one engine module instance.
//
// CP0-WP2 makes that single-module rule apply one level up as well. The Playground now imports this module and nothing
// else from the browser layer, so the published Playground artifact holds one import of it rather than a second copy
// of the browser implementation (D-P01-02). The consequence is that this surface has to carry everything the Playground
// actually consumes, which is why the measurement helpers below are re-exported here.
//
// The layer is development-only for this milestone (Q-P09). It is not a production-facing editor API and nothing here
// is offered as one.

// Types are re-exported with `export type` so the value graph the bundler walks stays closed: every name below
// that is not a runtime value is declared as such, which is what lets the browser artifact build.
export { EditorSession, playgroundCodeText } from './session';
export type { OpenOutcome, SessionSummary, SessionRenderFault, HistorySettings, TransactionHistoryRecord,
    HistoryOutcome, HistorySummary, HistoryAvailability } from './session';

export { isEngineModule, engineCapabilityFault, PLAYGROUND_ROOT } from './engine';
export type { EngineModule } from './engine';

export { FlowRenderer, RENDERER_STYLESHEET, STYLESHEET_MARKER, pathKeyOf } from './renderer';
export type { RenderOutcome, RenderFault, ProvenanceKind } from './renderer';

export { DiagnosticsCollector } from './diagnostics';
export type { DiagnosticRecord, DiagnosticSummary } from './diagnostics';

// WE-M1.4-P.4.3 §3: the seven-stage measurement contract. The collector is part of the shared browser layer because
// the session owns it; the stage vocabulary is exported so a report cannot invent a stage the plan does not define.
export { PerformanceCollector, PERFORMANCE_STAGES, InteractionTimer, stageNow, clockResolutionMs } from './performance';
export type { InteractionStages, TransactionTiming, InteractionEnvelope, PerformanceStageSummary,
    PerformanceOutcomeSummary, PerformanceContainmentSummary, PerformanceSummary } from './performance';

export {
    DEFAULT_ALLOWANCES, PRESENTATION_CEILINGS, MIN_INTEROP_RESPONSE_BYTES,
    allowancesOf, utf8Length, serializedBytes, escapeByteFor, capText,
} from './limits';
export type { PresentationAllowances } from './limits';

// P.2a: the Unicode coordinate map for one text-bearing run. It is part of the shared browser layer, not of the
// Playground artifact, so the Playground reaches it through this module and one instance is shared (D-P01-02).
export { buildOffsetMap } from './offsetMap';
export type { OffsetMap, OffsetConversion, OffsetMapRefusal } from './offsetMap';

// P.2b: the bidirectional coordinate bridge. The session owns the instance, so a host normally reaches conversion
// through `EditorSession`; the class and its result shapes are published here so a developer-facing control can name
// them, and so the shared-module rule (D-P01-02) keeps one copy in the browser artifact rather than a second in the
// Playground artifact.
export { CoordinateBridge, BRIDGE_AFFINITY } from './bridge';
export type { BridgeAffinity, BridgeCoordinate, BridgeRefusal, BridgeConversion, BridgeIndexSummary,
    BridgeVerification } from './bridge';

// P.2c: the canonical selection owner. As with the bridge, the session owns the instance, so a host reaches capture,
// restoration and navigation through `EditorSession`; the controller and its record shapes are published here so a
// developer-facing inspector can name them and the shared-module rule (D-P01-02) keeps one copy in the browser artifact
// rather than a second in the Playground artifact.
export { SelectionController, SELECTION_VOCABULARIES } from './selection';
export type { SelectionContext, SelectionCounters, SelectionSummary, InteractionDiagnostic, InteractionOutcome,
    CanonicalSelection, CaretOwnership, SelectionAdoption } from './selection';

// P.3: the intent-authority table, the controlled editing host, the inline formatting command layer and the basic
// clipboard layer. As with the bridge and the selection controller, the session owns each instance, so a host reaches
// editing, formatting and clipboard behaviour through `EditorSession`; the modules and their record shapes are published
// here so a developer-facing inspector can name them, and so the shared-module rule (D-P01-02) keeps one copy in the
// browser artifact rather than a second in the Playground artifact.
export { INTENT_OWNER, INTENT_SUPPORT, INPUT_CLASSIFICATION, keyIntentOf, inputIntentOf } from './intents';
export type { KeyIntent, InputIntent } from './intents';

export { EditingHost } from './editing';
export type { EditingContext, EditingCounters, EditingOutcome } from './editing';

export { FormattingController, MARK_STATE, FORMAT_ACTION, FORMAT_GESTURE, inspectionOptions } from './formatting';
export type { FormattingContext, CommandTarget, FormatOutcome, ToolbarStateEntry, ToolbarSummary } from './formatting';

export { ClipboardController, CLIPBOARD_GESTURE } from './clipboard';
export type { ClipboardContext, ClipboardCounters, ClipboardReport } from './clipboard';

export { PLAYGROUND_CODES, isPlaygroundCode, codeText } from './codes';
export type { PlaygroundCode } from './codes';

export {
    BLOCK_RENDER,
    BLOCK_COVERAGE,
    INLINE_COVERAGE,
    KNOWN_BLOCK_TYPES,
    AUTHORIZED_MARK_TYPES,
    DEFERRED_MARK_TYPES,
    BARE_MARK_TYPES,
    COLOR_TOKENS,
    HIGHLIGHT_TOKENS,
    STYLE_TOKENS,
    P3_MARK_CONTROLS,
    CLEAR_FORMATTING_MARKS,
    COLOR_PALETTE,
    HIGHLIGHT_PALETTE,
    isKnownBlockType,
    isKnownInlineType,
    isExtensionName,
    isSupportedColorHex,
    isSupportedHighlightHex,
} from './coverage';

export { LINK_CLASSIFICATION, classifyHref, applyInertLinkAffordance } from './uriPolicy';
