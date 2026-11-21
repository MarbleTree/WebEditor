# DJSON 2.0 Specification (Proposal)

**Status:** Proposed; dependent on DJSON v1 compatibility inventory.

## 1. Purpose
DJSON is the versioned JSON serialization of the canonical document model. The C# model and semantic rules are authoritative; JSON defines representation.

## 2. Illustrative envelope
```json
{
  "format": "DJSON",
  "version": "2.0",
  "document": {
    "metadata": {},
    "settings": {},
    "styles": [],
    "resources": [],
    "sections": []
  }
}
```
Finalize only after reviewing existing v1 and agreeing on the model.

## 3. Requirements
Format ID and version; explicit node discriminators; version-specific schema; semantic validation; no editor state; no host auth/database fields; resource references by ID by default; unknown extensions preserved where possible; documented serialization determinism.

## 4. JSON conventions
Specify property casing, date/time format/time zone, enum representation, units, omitted vs null properties, defaults, and normalization. Avoid ambiguity.

## 5. Nodes
Use explicit `type` discriminators. Example (illustrative):
```json
{
  "type": "paragraph",
  "id": "p-01",
  "styleId": "normal",
  "content": [
    { "type": "text", "text": "Hello", "marks": { "bold": true } }
  ]
}
```
Actual shape must be reconciled with v1.

## 6. Styles
Document-level style collection referenced by IDs. Define category, ID, name, optional base style, typed properties, direct-format precedence, unknown-property policy.

## 7. Resources
Reference resources by ID. Resource descriptors identify media type and metadata. Host provider resolves resources and handles authorized access.

## 8. Schema/validation
Publish schema per major version. Validation pipeline: syntax → envelope → version/schema → canonical semantics → safety limits. JSON Schema is not a substitute for semantic checks.

## 9. Versioning
Major for incompatible structure/semantics; minor for defined additive compatibility; patch for clarifications. Decide whether version is major.minor or major.minor.patch. Reject or clearly report unsupported major versions.

## 10. Unknown content
Preserve safe unknown extensions; diagnose unsupported content. Never silently discard it.

## 11. Migration
v1 reader maps to canonical model; v2 writer emits v2. Migration is explicit, deterministic, and leaves original source unchanged.

## 12. Illustrative sample
```json
{
  "format": "DJSON",
  "version": "2.0",
  "document": {
    "metadata": { "title": "Example" },
    "settings": {},
    "styles": [],
    "resources": [],
    "sections": [
      {
        "id": "s-1",
        "properties": {},
        "blocks": [
          {
            "type": "paragraph",
            "id": "p-1",
            "content": [{ "type": "text", "text": "Example text" }]
          }
        ]
      }
    ]
  }
}
```
This example is not a finalized schema.

## 13. Acceptance
Approved schema, tested serializer/deserializer, strict version detection, unsupported-content diagnostics, v1 fixtures, no silent loss.
