// WE-M1.4-P.1: the browser editing layer's public surface.
//
// This is the artifact the Playground host loads, and the only thing a host is expected to import. It is deliberately
// separate from the engine bundle: the engine is an external dependency of this module rather than a copy inside it
// (Q-P05), so the host, the browser layer and the Playground all resolve to one engine module instance.
//
// The layer is development-only for this milestone (Q-P09). It is not a production-facing editor API and nothing here
// is offered as one.

// Types are re-exported with `export type` so the value graph the bundler walks stays closed: every name below
// that is not a runtime value is declared as such, which is what lets the browser artifact build.
export { EditorSession, playgroundCodeText } from './session';
export type { OpenOutcome, SessionSummary, SessionRenderFault } from './session';

export { isEngineModule, PLAYGROUND_ROOT } from './engine';
export type { EngineModule } from './engine';

export { FlowRenderer, RENDERER_STYLESHEET, STYLESHEET_MARKER, pathKeyOf } from './renderer';
export type { RenderOutcome, RenderFault } from './renderer';

export { DiagnosticsCollector } from './diagnostics';
export type { DiagnosticRecord, DiagnosticSummary } from './diagnostics';

export { DEFAULT_ALLOWANCES, allowancesOf, utf8Length } from './limits';
export type { PresentationAllowances } from './limits';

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
    STYLE_TOKENS,
    isKnownBlockType,
    isKnownInlineType,
    isExtensionName,
} from './coverage';

export { LINK_CLASSIFICATION, classifyHref, applyInertLinkAffordance } from './uriPolicy';
