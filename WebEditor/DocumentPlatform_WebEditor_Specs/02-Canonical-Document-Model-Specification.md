# Canonical Document Model Specification

**Status:** Proposed; reconcile with actual WebEditor DJSON v1 before approval.

## 1. Purpose
A format-neutral, editor-neutral logical model. C# types define the model; DJSON serializes it.

## 2. Principles
Semantic content, explicit node types, versioned evolution, unknown-content preservation, separation from editor/host state, stable IDs where needed. Model details must be checked against v1 before finalizing.

## 3. Proposed top-level structure
Document → Metadata, Settings, Styles, Resources, Sections. Sections contain layout properties and block content. This is a proposal, not a commitment.

## 4. Metadata
Potential fields: title, author, subject, created/modified timestamps (documented UTC policy), language, keywords, custom metadata/extensions. Exclude authorization and host-storage data.

## 5. Settings
Generic defaults, language, default styles, compatibility/layout defaults. Avoid editor-only preferences absent a cross-editor need.

## 6. Styles
Reusable semantic definitions: paragraph, character/text, heading, list, table, cell. Typed properties, not arbitrary CSS. Decide direct-format precedence after v1/format discovery. Candidate properties: font, size, weight, italic, underline, strike, colors, highlight, alignment, spacing, indentation, borders, table/cell properties.

## 7. Sections/layout
Possible page size, orientation, margins, header/footer references, columns, page numbering. Units must be explicit and documented.

## 8. Block nodes (candidate)
Paragraph, heading, list, table, image, quote, code block, page break, section break, extension/unknown.
Each has an explicit `type` discriminator and typed properties. Heading may be a distinct node or paragraph with semantic level; decide after inventory.

- **Paragraph:** inline content and paragraph formatting/style.
- **Heading:** explicit bounded level or semantic paragraph style.
- **List:** items, ordered/unordered, nesting and numbering metadata; don't depend on text prefixes.
- **Table:** rows/cells and block content; define spans and sizing.
- **Image:** resource reference, alt text, dimensions/caption/alignment.
- **Quote:** semantic quote content.
- **Code block:** text, optional language; preserve whitespace.
- **Breaks:** explicit structural semantics and conversion behavior.

## 9. Inline nodes (candidate)
Text, hyperlink, line break, tab, inline image, field, bookmark, extension/unknown.
Text formatting uses typed marks or formatting object, not canonical HTML.
- Text: text, style reference, direct formatting.
- Hyperlink: safe URI and display content.
- Break/tab: explicit where interoperability needs.
- Inline image: resource reference, alt text, dimensions.
- Field: explicit type and fallback/display value; optional/future.

## 10. Resources
Candidate fields: ID, media type, logical name, dimensions, alt/description, checksum, extension metadata. Storage URI is not canonical by default.

## 11. IDs/references
Define ID format and uniqueness scope. Validate duplicates, dangling style/resource refs, malformed/overlong IDs. Avoid unstable IDs on each serialization.

## 12. Extensions
Explicit extension identifier, optional version, preservation strategy. Unknown nodes must round-trip where possible; otherwise editor displays a placeholder and reports limitations.

## 13. Validation
Required fields, valid node combinations, nesting limits, ID uniqueness, reference integrity, enum values, resource limits; format-specific capability warnings belong in adapters.

## 14. Discovery decisions
Inventory exact v1 property names/types, block/inline taxonomy, tables, images/attachments, formatting, HTML import/export, IDs, serializer behavior, fixtures.

## 15. Acceptance
Typed model with tests; documented invariants; no browser/editor/storage dependencies; JSON round-trip; unknown-extension behavior tested; compatibility mapping approved.
