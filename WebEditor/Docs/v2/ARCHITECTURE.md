# WebEditor v2 architecture

Revision: 1.2 | Date: 2026-12-16 | Status: reconciled with ADR-007 (v2-only; no legacy compatibility obligations) and with the WE-M1.4-P.4.2a navigation contract

## Boundaries
DocumentPlatform owns canonical DJSON, validation, migration, conversion and document processing. WebEditor owns browser editing and presentation. ArticleService owns lifecycle; StorageService owns persistence/resources. Host applications compose these services. The reusable editor must not depend directly on ArticleService or StorageService clients; adapters belong in the host. No React dependency is proposed.

## v2-only scope (ADR-007)

The architecture above describes WebEditor v2 only. There is no v2-to-v1 bridge, no dual engine and no
compatibility layer: the engine reads and writes the approved canonical DJSON v2 contract and refuses
unsupported inputs with diagnostics. "Migration" appears in the boundaries section only as a description of
what DocumentPlatform owns; it is not a WebEditor requirement. The v1 prototype in `WebEditor/wwwroot/js/editor/`
is a reference UI kept for comparison, not a product requirement (see WE-M1.0-Repository-Inventory.md).

## Logical layers
```text
Host (Blazor / application services)
    | load/save, resource resolver, capabilities, events
Blazor component facade + JS interop
    | versioned session API
Browser editor session (TypeScript proposed)
    | input -> selection -> command -> transaction -> validation
Canonical DJSON state + history + indexes
    | change set -> layout -> DOM projection
Flow / paged / fixed layout engines
```
Browser owns active session state; host owns durable persistence. Do not invoke server interop per keystroke. Batch notifications and snapshots; flush pending edits before save. Use revision tokens to prevent stale host updates overwriting dirty state; explicitly handle conflicts. Dispose listeners, timers, object URLs and JS references on component disposal. Reconnect must not silently discard edits.

## Model and editing
Use approved DJSON types and fixtures, not a competing wire model. Preserve unknown fields and opaque nodes including fallback and x payloads; do not execute them. Canonical sections for flow/paged, pages for fixed. Index owned content IDs globally, registries by typed namespace. Keep derived indexes, selection, history, layout and UI state outside persisted DJSON. All writes through atomic transactions; validate affected invariants before commit; failed operations leave state and history unchanged. Transactions carry forward/inverse changes or equivalent reversible snapshots, selection before/after and affected IDs. Coalesce typing only across compatible edits; composition is one logical undo unit. New edits clear redo. Copy remaps owned IDs/internal references; move preserves IDs; split/merge follow spec §21; delete reconciles references. Unsupported edits fail explicitly, never silently drop data.

## Selection and input
Proposed internal position: story identifier, stable node ID, code-point offset or structural boundary, affinity. Anchor/focus preserve direction. Map DOM UTF-16 offsets to code points and enforce grapheme boundaries; use platform segmentation where available. Do not normalize Unicode implicitly. Handle beforeinput, composition events, clipboard and keyboard through command pipeline; reconcile browser mutations without using HTML as source of truth. IME safety begins in M1 design, full gate M2. Cross-story selection is not assumed supported. Preserve focus and selection across rendering.

## Layout and rendering
Flow is first. Paged engine derives automatic page boundaries; explicit breaks and page settings are model content. Fixed engine uses canonical page coordinates and invertible viewport transforms; zoom never changes stored geometry. Keep layout caches disposable. Render text as text, sanitize any permitted HTML, allow-list URLs and never execute imported active content. Unknown nodes show safe placeholders/fallbacks and remain preserved. Use semantic DOM, keyboard navigation, accessible toolbar and image/table semantics.

## Keyboard and visual-line navigation (WE-M1.4-P.4.2a)

Navigation is a browser-layer responsibility and is deliberately not a canonical concept. The canonical engine remains the sole authority for position validity, grapheme boundaries, logical document ordering and selection construction; it holds no visual-line, wrap or caret-geometry state and is unchanged by this milestone. The shared browser layer classifies keyboard intent, discovers visual lines from the rendered geometry of the *current* valid projection, keeps a bounded browser-local preferred horizontal caret position, and resolves every candidate destination back through the coordinate bridge before the engine validates it. A navigation operation may change the canonical selection, the native selection, bounded browser-local navigation state, scroll position and bounded diagnostics; it never invokes `applyTransaction`, never creates a snapshot or projection generation, never rebuilds the projection and never authors DOM content. Where geometry, a resource allowance or the existing structural contracts cannot establish a valid destination, the layer returns a typed refusal rather than fabricating a caret, clamping a coordinate or inferring canonical adjacency from visual proximity.

## Host API (conceptual, not frozen)
Load(document, revision, capabilityProfile); GetSnapshot(); Execute(command); SetReadOnly(flag); Dispose(). Events: changed(revision, dirty), selectionChanged, diagnostics, resourceRequested. Host supplies resource resolution/upload, save and authorization. Do not expose raw DOM as public document API. Exact C#/JS signatures and package layout require M0 ADR approval. Resource references remain canonical; transient object URLs are not persisted. No remote fetch by default. Do not delete shared resources from editor commands.

## Security and fidelity
Bound input, nesting, resource sizes and operation cost using approved limits; reject ambiguous duplicate JSON keys before parsing into ordinary objects. Treat clipboard and imported content as untrusted. Enforce authorization in host/service, not only UI. Preserve fidelity diagnostics and distinguish unsupported from invalid. For passthrough dependencies, invalidate/reconcile affected preservation metadata under approved contract; do not promise re-emission of stale payloads. Secure PDF redaction requires verified DocumentPlatform rewrite and sanitization; overlay is not redaction.

## Technology proposal
Retain .NET 10 and Blazor. Incrementally introduce TypeScript into native ES modules; avoid wholesale rewrite. Proposed Vitest for pure browser logic, Playwright for browser workflows, existing xUnit for .NET. M0 verifies tooling, packaging, browser targets and CI compatibility before adoption.
