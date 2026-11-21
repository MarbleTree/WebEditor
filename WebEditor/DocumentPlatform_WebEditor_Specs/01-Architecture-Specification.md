# Shared Document Architecture Specification

**Status:** Proposed | **Target:** .NET 10

## 1. Executive Summary
DocumentPlatform and WebEditor should share one canonical, format-neutral document model. The model is a set of logical C# types; DJSON is its versioned JSON serialization. DocumentPlatform is the processing/conversion foundation; WebEditor is the editing UI. Neither should duplicate the canonical model.

## 2. Goals
- One shared model for both products.
- Explicit, versioned DJSON.
- Preserve existing DJSON v1 through a compatibility/migration path.
- Separate canonical content, editor transient state, and host application state.
- Validation, diagnostics, safe resource references, and format capability reporting.

## 3. Non-goals (initial)
- Replacing existing PDF implementation.
- Arbitrary fixed-layout PDF text editing.
- Full Word feature parity.
- Collaboration.
- Rewriting the editor engine before discovery.
- New storage system.

## 4. Responsibilities
### DocumentPlatform.Core
Canonical types, DJSON version/envelope, serialization, schema and semantic validation, migration infrastructure, diagnostics, resource-reference contracts.

### DocumentPlatform.Pdf
PDF-specific processing and operations; consume canonical model as appropriate.

### DocumentPlatform.OpenDocument.Core
ODF package infrastructure and XML/package utilities; not the canonical editor model.

### DocumentPlatform.OpenDocument.Text
ODT text structures and mapping between ODT and canonical model.

### DocumentPlatform.Conversion
Conversion orchestration, adapters, options, and diagnostic aggregation; no second canonical model.

### WebEditor.Component
UI, DOM integration, selection, commands, undo/redo, transient state; consumes/produces canonical model and DJSON.

### Host application
API, authorization, persistence, resource storage, configuration, service integration.

## 5. Dependency rules
Preferred: WebEditor.Component → DocumentPlatform.Core; Pdf → Core; OpenDocument.Text → OpenDocument.Core + Core; Conversion → Core and format adapters; host composes services.

Forbidden: DocumentPlatform → WebEditor; persistence/auth types in canonical model; cyclic references; duplicate model definitions. Verify actual graph before changing references.

## 6. Data boundaries
Canonical data: content, semantic formatting, settings, styles, sections, logical resource references.
Transient editor state: caret/selection, toolbar state, DOM/browser handles, drag/resize, undo history, focus/viewport.
Host state: identity, authorization, storage IDs/URLs, upload workflow, API state.

## 7. Resources
Use logical resource IDs. Avoid base64 payloads by default. A host resource provider resolves, stores, authorizes, and loads resources. Core describes resources but does not own storage.

## 8. Validation and diagnostics
Layers: JSON syntax; envelope/version; version schema; canonical invariants; security/resource limits; target-format capability checks.
Diagnostics should contain code, severity, message, location, feature, target format (if relevant), suggested action.

## 9. Extensions and unknown content
Preserve unknown content when feasible. If preservation cannot be guaranteed, report it and avoid silent loss. Use documented namespaced extension IDs and versioned payloads.

## 10. Quality requirements
Deterministic serialization where practical; stable IDs where needed; defensive size/nesting/resource limits; safe XML/HTML/URI handling; tests for round-trip, migration, malformed inputs, unsupported features.

## 11. Implementation order
1. Discovery and compatibility inventory (no code).
2. Approve model.
3. Core model/tests.
4. DJSON 2.0/schema.
5. v1 compatibility reader/migration.
6. DocumentPlatform integration.
7. WebEditor integration.
8. Interop/regression.

## 12. Acceptance
Both products share the model; v1 data is not silently lost; DocumentPlatform remains independent of WebEditor; existing PDF/ODF behavior is preserved; migration/serialization tests exist.
