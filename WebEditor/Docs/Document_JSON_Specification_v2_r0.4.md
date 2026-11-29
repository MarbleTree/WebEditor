# Document JSON Specification v2 (Draft)

*Draft r0.4 · 21 Nov 2026 · Extends `we-content` v1 so one format covers WebEditor, DOCX, ODT, PDF, HTML and Markdown*

## 0. Status and scope

**Status:** proposed successor to historical v0.3; owner approval required. M1.4 may finish its existing scope; reconcile M1 foundational requirements before M1 acceptance. Full schema is M2, migration M3, packaging M4 subject to approval. No claim of implemented capability.


Document JSON (DJSON) is the shared storage and interchange format of WebEditor and DocumentPlatform. v1 is what the editor produces today: seven block types, list items and table cells that hold only inline runs, and four inline marks. v2 readers migrate valid v1 documents and adds what Word, OpenDocument and PDF need.

**Goals**

- One JSON document can represent content from DOCX, ODT, PDF, HTML and Markdown, and can be exported back with defined fidelity.
- Whatever the format cannot model is preserved, not dropped (section 12).
- v1 documents keep working: readers accept v1, writers emit v2.
- Stable IDs, so comments, revisions, collaboration and diffs can point at nodes.
- Machine-checkable: a published JSON Schema plus generated C# and TypeScript types.

**Non-goals**

- Byte-identical round-trip of arbitrary DOCX, ODT or PDF files. The target is the fidelity outcomes defined in section 14.
- Running macros, scripts or other active content from any source format.
- Vertical writing modes (`tbRl`, `tb-rl`) and East Asian character grids. They are preserved in `x` and reported (`docx.vertical-text`, `odt.vertical-text`, `docx.char-grid`); the text is shown horizontally.
- Spreadsheets and presentations (they could later reuse the envelope and resources).

**What v2 adds**

| Area | v1 | v2 |
| --- | --- | --- |
| Structure | One flat `blocks` array | Sections with page setup, headers, footers and notes; flat `blocks` accepted only on read |
| Containers | List items and table cells hold runs | They hold blocks, so lists nest and cells can contain paragraphs, lists and tables |
| Styles | None | Paragraph, character, table and list styles with inheritance; numbering definitions |
| Inline | Text plus four marks | About 25 marks and inline nodes (tab, image, field, note reference, bookmark, math) |
| Review | None | Comments and tracked changes |
| Resources | Inline `src` or storage GUID | One resource table for images, fonts and files |
| Fixed layout | None | Pages with positioned items, for PDF import, annotation and text editing |
| Round-trip | None | `x` passthrough payloads, fallbacks and an import report |
| IDs | Regenerated as `b1`, `b2`, … | Stable, unique per document |

The words MUST, SHOULD and MAY are used as in RFC 2119. These keywords are normative only when written in uppercase.

## 1. Conventions

- **Encoding:** UTF-8 JSON, camelCase names, no comments, finite numbers only.
- **IDs:** strings of 1–64 characters from `A-Z a-z 0-9 _ - . :`. Content node IDs are globally unique across all content stories, including cached results and fallbacks. Blocks, list items, rows, cells, sections, pages, fixed items, lines and fixed runs require IDs; other inline items may have IDs, except bookmark edges which require them. Registry keys for styles, resources, notes, numbering definitions, numbering instances, comments, revisions and bookmark pairs are unique within their own typed namespace. A comment record uses its `id` as registry key. Host author IDs are not document IDs. References are not identities. Writers MUST NOT change the ID of an existing node when re-saving. New IDs SHOULD be random with a type prefix (`p_8f3a21`). Valid unique v1 IDs (`b1`, `b2`, …) are kept as they are; readers MUST NOT assume an ID pattern.
- **Lengths:** absolute lengths are numbers in **points** (pt, 1/72 inch). Where allowed, a percentage is a string such as `"50%"`. Font sizes are in pt and may be fractional (`10.5`). Angles are in degrees, clockwise.
- **Legacy pixels:** v1 fields measured in pixels (`blockWidth`, `codeWidth`, `codeHeight`, `tableWidth`, `columnWidths`, `rowHeights`) are CSS pixels at 96 dpi. Migration converts with pt = px × 0.75.
- **Colors:** `"#rrggbb"` or `"#rrggbbaa"`, the keyword `"auto"`, or a theme reference `{ "theme": "accent1", "tint": 0.4 }`. v1 CSS strings such as `rgb(204, 204, 204)` are accepted on read and written back as hex.
- **Dates and language:** ISO 8601 UTC timestamps; language tags follow BCP 47 (`en-US`, `ar`, `ja-JP`).
- **Line breaks:** v2 text runs MUST NOT contain `\n`; a line break is an inline `lineBreak` node. Code blocks keep `\n` inside their text. Readers convert v1 `\n` runs.
- **Text length and positions:** lengths and limits count Unicode code points. Editors MUST NOT split a surrogate pair or a grapheme cluster (combining marks, emoji sequences, variation selectors, CJK extension B and above), and SHOULD use platform grapheme segmentation for cursor movement and deletion.
- **Unknown data:** unknown fields MUST be preserved by tools that load and save a document, and ignored by renderers. Unknown `type` values follow section 12.
- **References:** reference fields (`styleId`, `resourceId`, `noteId`, `commentId`, `revisionId`, `numberingId`, `parentId`, bookmark targets and other links) MUST resolve to an entry in the matching table or index. A dangling reference is a validation error. Readers SHOULD recover as defined in section 15.3.

## 2. Design principles

1. **Structure, style and layout are separate.** `styleId` names a reusable style, `format` and `marks` hold direct overrides, and `layout` holds the block's box (width, alignment, wrapping).
2. **Containers hold blocks.** `listItem`, `tableCell`, `blockquote`, `group`, `frame`, notes, comments and headers/footers all contain block arrays, as Word and ODF documents do.
3. **Canonical form over source form.** Word stores a list as numbered paragraphs, HTML as `ul/li`. DJSON has one representation (nested `list` blocks); importers normalize and exporters regenerate.
4. **Nothing is silently lost.** What cannot be modeled goes into `x` or an `opaque` node, and every loss is listed in the import report.
5. **Editable and renderable.** Cached results (field values, table of contents entries, fallback images) are stored next to the data they come from.
6. **Versioned and discoverable.** `version` is a major number; the `features` list tells a reader what optional machinery the document uses before it parses further.
7. **Safe by default.** No executable content, allow-listed URL schemes, XML payloads inert (section 15).

## 3. Document envelope

```json
{ "schema": "djson", "version": 2, "minor": 0, "layoutMode": "paged",
  "features": ["styles", "sections", "comments"],
  "meta": {}, "settings": {}, "theme": {}, "styles": {}, "numbering": {},
  "resources": {}, "sections": [], "notes": {}, "comments": [], "revisions": {},
  "x": {}, "importReport": {} }
```

| Field | Type | Meaning |
| --- | --- | --- |
| `schema` | string | `"djson"` for v2 documents. Readers MUST also accept legacy `"we-content"` for v1 and transitional v2 documents. |
| `version` | number | `2`. Readers MUST also accept `1`. |
| `minor` | number | Additive revision of the major version; default `0` (see Versioning below). |
| `layoutMode` | string | Named `layoutMode` so it is not confused with the block-level `layout` box object. `"flow"` (web, no pages; default), `"paged"` (flowing content with page setup, as Word and ODT) or `"fixed"` (positioned items on pages, as PDF). |
| `features` | string\[\] | Optional capabilities in use: `styles`, `sections`, `fields`, `notes`, `comments`, `tracked-changes`, `floating-objects`, `fixed-layout`, `math`, `content-controls`, `east-asian`. A reader that lacks one SHOULD warn and MAY open the document read-only. |
| `meta` | object | Document properties (below). |
| `settings` | object | Document-wide behavior (below). |
| `theme` | object | Theme colors and fonts (below). |
| `styles` | object | Style definitions (section 7). |
| `numbering` | object | List numbering definitions (section 7.4). |
| `numberingInstances` | object | Logical sequence definitions keyed by instance ID (section 7.4). |
| `resources` | object | Images, fonts and files by ID (section 10). |
| `sections` | array | Content, in order (section 8). Used when `layoutMode` is `flow` or `paged`. |
| `pages` | array | Positioned content. Used when `layoutMode` is `fixed` (section 11). |
| `notes` | object | Footnote and endnote bodies by ID (section 8.4). |
| `comments` | array | Comment threads (section 9.1). |
| `revisions` | object | Tracked-change records by ID (section 9.2). |
| `x` | object | Format-specific passthrough (section 12). |
| `importReport` | object | Result of the last import (section 14). |
| `view` | object | Editor-only presentation, never exported (below). |

Canonical documents MUST contain exactly one content field: `sections` for flow/paged or `pages` for fixed. Top-level `blocks` is reader-only shorthand for a single flow section. Canonical writers emit explicit `layoutMode`, `schema: "djson"`, `version: 2`, `minor: 0` for this baseline. Empty arrays are permitted. Recovery is defined in section 15.3.

**`meta`**

| Field | Type | Notes |
| --- | --- | --- |
| `title` | string | v1: first `<h1>` text, fallback `"Untitled"`. |
| `subject`, `description`, `category` | string | Optional. |
| `keywords` | string\[\] | Optional. |
| `language` | string | Default content language. |
| `authors` | string\[\] | Creators. |
| `created`, `modified` | date | ISO 8601 UTC. |
| `lastModifiedBy` | string | Optional. |
| `revision` | number | Save counter, optional. |
| `custom` | object | Name to string, number, boolean or date. Maps to DOCX custom properties and ODF user-defined metadata. |

**`settings`**

| Field | Type | Notes |
| --- | --- | --- |
| `defaultLanguage` | string | Used where a run has no `language` mark. |
| `defaultTabStop` | number | pt; default 36. |
| `direction` | string | `ltr` (default) or `rtl` for the document. |
| `trackRevisions` | boolean | Whether new edits are recorded as tracked changes. |
| `notes` | object | `{ footnotes: { position, numbering }, endnotes: { position, numbering } }`; numbering = `{ format, start, restart }` with restart `continuous`, `section` or `page`. |
| `evenAndOddHeaders` | boolean | Different headers on even and odd pages. |
| `mirrorMargins` | boolean | Facing pages. |
| `hyphenation` | object | `{ auto, zone, consecutiveLimit }`, optional. |
| `eastAsian` | object | `{ noBreakBefore, noBreakAfter }`: strings of characters that may not start or end a line, overriding the language defaults (section 5.4) |
| `extensions` | array | Optional extension registry entries: `{ name, schema, version }` for `ext:<vendor>.<name>` payloads. |
| `compat` | object | Source-format quirks the importer decided to keep (for example `{ "docx": { "mode": 15 } }`). |

**`theme`** has `colors` (`dark1`, `light1`, `dark2`, `light2`, `accent1`–`accent6`, `hyperlink`, `followedHyperlink`) and `fonts` (`major`, `minor`, each a family name or `{ latin, eastAsia, complexScript }`).

**`view`** holds what only the web editor needs and exporters MUST ignore: `contentWidth` (`{ "percent": 80 }` or `{ "pt": 480 }`, replacing v1 `meta.documentWidthPercent` and `documentWidthPx`), zoom and ruler preferences.

**Versioning**

- `version` is the **major** number. It changes only for breaking changes: removing or renaming a field, or changing what a field means.
- `minor` counts **additive** changes inside a major version: new optional fields, marks, node types, enum values and report codes. It defaults to `0`.
- A reader MUST accept any `minor` of a major version it supports, and MUST preserve fields it does not know (section 15.4).
- A reader that meets a `version` higher than it supports MUST NOT guess: it refuses the document or opens it read-only, and says why.
- A writer MUST list in `features` every optional capability the document uses.
- Changes to this specification are recorded in section 18. Specification revisions use r-prefixed identifiers (r0.4); they are not wire versions and are not serialized. This unreleased draft may revise prior draft shapes without increasing minor; released contracts follow the compatibility rules above.

## 4. Compatibility with v1

**Rules**

1. A v2 reader MUST accept `version: 1` and migrate it in memory using the table below. It MUST accept both schema identifiers (`"we-content"` and `"djson"`) during the transition period.
2. A v2 writer emits `version: 2`. It MAY offer a v1 downgrade for old consumers; the downgrade is lossy (see the end of this section).
3. Migration is deterministic and idempotent; IDs, text and visible formatting are preserved. Allocate missing or repaired IDs using `m_` plus the first 32 lowercase hex characters of SHA-256 over UTF-8 of the typed namespace, a colon, and the original JSON Pointer (RFC 6901). Reserve existing valid IDs first; on collision append `:1`, `:2`, etc. to the hash input until unique. Synthetic children use their deterministic normalized path with an explicit synthetic role suffix. Never regenerate valid IDs on a subsequent migration.
4. Drafts of this specification wrote the document mode as a top-level string `layout`. Readers SHOULD read that as `layoutMode` when `layoutMode` is absent.

**Migration table**

| v1 | v2 |
| --- | --- |
| Top-level `blocks` | `sections[0].blocks` with no page setup |
| `meta.documentWidthPercent`, `meta.documentWidthPx` | `view.contentWidth` |
| Block `align` | `format.align` |
| Block `blockAlign` | `layout.align` |
| Block `blockWidth` (px) | `layout.width` (pt) |
| `heading.level` 1–3 | Same field; 1–9 allowed |
| List `items`: array of run arrays | `items`: `listItem` objects, each with `blocks: [ paragraph ]` |
| Table `rows` of cells of runs | Cells with `blocks: [ paragraph ]`; `columnWidths` to `columns[].width`; `rowHeights` to `rows[].height` |
| `cellMeta` `colSpan`, `rowSpan`, `isHeader` | Cell `colSpan`, `rowSpan`, `header`; a `null` slot that is covered by a span is dropped |
| `cellStyles` `backgroundColor`, `verticalAlign` | Cell `background`, `vAlign` |
| `tableWidth`, `cellPadding`, `cellBorderWidth`, `cellBorderColor` | `table.layout.width`, `table.format.cellPadding`, `table.format.borders` |
| `blockquote` `quoteStyle`, `quoteCitation` | Unchanged names; `content` moves into `blocks` |
| `code` `showLineNumbers`, `codeWidth`, `codeHeight` | `showLineNumbers` unchanged; sizes to `layout.width`, `layout.height` (pt) |
| `attachment` with `attachmentId`, `src` | `image` block with a `resourceId`; the `src` or storage GUID moves into `resources` |
| `imageWidthPercent`, `imageDisplay` | `size.width` as a percentage string; `layout.display` unchanged |
| Run `text` containing `\n` | Text split around `lineBreak` nodes |
| Marks `bold`, `italic`, `underline`, `link` | Unchanged |
| Plain-string marks and `{ type, href }` objects | Unchanged shapes |

**Downgrade v2 to v1** keeps headings, paragraphs, flat lists (nested items flattened), tables (cells reduced to inline runs, blocks joined by line breaks), code, images and the four marks. Everything else is dropped; the downgrade MUST add a warning listing the dropped features.

## 5. Inline content

A `content` array holds **inline items**: text runs and inline nodes.

### 5.1 Text runs

```json
{ "text": "Hello", "marks": ["bold", { "type": "link", "href": "https://example.com" }] }
```

- `text` is a non-empty string. `marks` is optional.
- A run has no `type` (or `"type": "text"`). Inline nodes always have a `type`.
- Formatting marks are a **set** keyed by type; review marks are keyed by (type, typed reference). Duplicate keys are invalid. Unknown marks preserve original order and payload. Review changes use the ordering defined in section 9.2. Writers MAY merge adjacent runs only when marks, unknown fields, passthrough and identity semantics permit it; never merge group ruby runs automatically.
- A mark is a string when it has no attributes (`"bold"`) and an object otherwise (`{ "type": "color", "value": "#c00000" }`).

### 5.2 Marks

| Mark | Form | Attributes | Notes |
| --- | --- | --- | --- |
| `bold`, `italic` | string or object | `value` (boolean) | String means true; false cancels inheritance |
| `underline` | string or object | `style` (`single`, `double`, `dotted`, `dashed`, `wavy`, `thick`), `color` | v1 string form means `single` |
| `strike` | string or object | `double` |  |
| `subscript`, `superscript` | string |  | Mutually exclusive |
| `code` | string |  | Inline monospace |
| `smallCaps`, `allCaps` | string |  |  |
| `link` | object | `href`, `title`, `target` | v1. `href` may be `#name` for a bookmark in this document |
| `color` | object | `value` | Text color |
| `highlight` | object | `value` | Marker color behind text |
| `font` | object | `family`, `fallback`, `eastAsia`, `complexScript`, `hint` | Font slots and the `hint` that picks one for ambiguous characters: section 5.4 |
| `fontSize` | object | `pt` |  |
| `letterSpacing` | object | `pt` | Expanded or condensed |
| `scale` | object | `percent` | Horizontal stretch |
| `position` | object | `pt` | Raised (positive) or lowered text |
| `language` | object | `tag` | Overrides document language; drives spell-check and hyphenation |
| `direction` | object | `value` (`ltr`, `rtl`) | Run-level bidi override |
| `style` | object | `styleId` | Character style |
| `comment` | object | `commentId` | Range of a comment (section 9.1) |
| `insertion`, `deletion` | object | `revisionId` | Tracked change (section 9.2) |
| `formatChange` | object | `revisionId`, `before` | Tracked formatting change; `before` holds the previous marks |
| `hidden` | string |  | Hidden text; kept and not rendered |
| `ruby` | object | `text`, `position` (`over`, `under`), `align` (`center`, `left`, `right`, `distribute`, `spread`), `fontSize` | Phonetic guide (furigana, pinyin, bopomofo) over the run's text; section 5.4 |
| `emphasis` | object | `style` (`dot`, `comma`, `circle`, `underDot`), `position` (`over`, `under`) | East Asian emphasis marks |

For toggle marks `bold`, `italic`, `underline`, `strike`, `smallCaps`, `allCaps`, `code`, `hidden`, `subscript`, `superscript`, an object with `value: false` explicitly disables the property; string or object without value enables it. Disabled marks MUST NOT specify active styling attributes. Absence inherits; resolved subscript and superscript cannot both be enabled. Unknown marks MUST be preserved and ignored by renderers. A mark that sets a property already set by the run's `style` overrides it.

### 5.3 Inline nodes

| `type` | Fields | Notes |
| --- | --- | --- |
| `lineBreak` | `kind`: `line` (default), `page`, `column`; `clear`: `none`, `left`, `right`, `all` | Replaces `\n` in text |
| `tab` |  | A tab character |
| `image` | `resourceId`, `alt`, `title`, `decorative`, `size`, `crop`, `rotation`, `layout` | Inline or anchored image; see section 10.2 |
| `noteRef` | `noteId` | Footnote or endnote reference mark |
| `field` | `kind`, `instruction`, `content` | Section 8.5 |
| `bookmark` | `id`, `bookmarkId`, `name`, `edge`: `start` or `end` | Range anchor; link target for `#name` |
| `symbol` | `font`, `char` | Special character from a symbol font |
| `math` | `format`: `latex`, `mathml`, `omml`; `source`; `display` | Inline formula. OMML is stored in `source` as XML text |
| `contentControl` | `kind`, `tag`, `alias`, `placeholder`, `value`, `content` | Word content controls and ODF form fields; see section 6.12 |
| `opaque` | `kind`, `description`, `fallback`, `x` | Unmodeled inline object; see section 12 |

Soft hyphen, non-breaking hyphen and non-breaking space are the Unicode characters U+00AD, U+2011 and U+00A0 inside text.

### 5.4 East Asian text (CJK)

Chinese (Simplified and Traditional), Japanese and Korean text is supported, including mixed Latin, digit and punctuation runs. Vertical writing is out of scope (section 0).

- **Language.** CJK runs SHOULD carry a `language` mark or inherit one (`ja-JP`, `zh-Hans`, `zh-Hant`, `ko-KR`). The language selects glyph variants of unified Han characters, line-breaking tailoring and default fonts. Importers read `w:lang` (`eastAsia`) and ODF `fo:language-asian` with `fo:country-asian`.
- **Font slots.** `font.family` is used for Latin characters, `font.eastAsia` for East Asian characters and `font.complexScript` for complex scripts. The slot is chosen per character by Unicode block: East Asian means CJK Unified Ideographs and extensions, compatibility ideographs, Hiragana, Katakana, Bopomofo, Hangul, CJK Symbols and Punctuation, Halfwidth and Fullwidth Forms, and enclosed or compatibility CJK forms. Ambiguous characters (quotation marks, dashes, ellipsis, some symbols) use `font.hint` when it is `eastAsia`, otherwise the slot of the surrounding text.
- **Missing glyphs.** A renderer or exporter MUST report characters that no available font covers (for example `pdf.glyph-missing`) instead of drawing empty boxes silently. Hosts SHOULD configure fallback fonts with CJK coverage per language.
- **Line breaking.** Line breaks follow Unicode UAX #14 with the tailoring chosen by `format.eastAsian.lineBreak`. With `kinsoku` on, characters that may not start a line (closing brackets, small kana, the prolonged sound mark, most punctuation) or end a line (opening brackets) are kept off those positions. `settings.eastAsian` can replace the default lists. `overflowPunctuation` lets punctuation hang past the margin; `autoSpaceLatin` and `autoSpaceDigits` add the usual spacing between East Asian and Latin text or digits; `breakLatinWords` allows a Latin word to wrap mid-word.
- **Ruby.** The `ruby` mark puts a phonetic annotation over or under the text of the run it is on. The canonical form is group ruby: one annotation for the whole run. Per-character ruby is written as one run per base character. Editors SHOULD keep a ruby annotation with its base text when the text is moved or split.
- **Emphasis.** The `emphasis` mark covers the East Asian emphasis dots, commas and circles.
- **Width forms.** Full-width and half-width characters stay as the Unicode characters the author typed. No normalization is applied.
- **Search.** "Whole word" matching is not meaningful without a segmentation dictionary; tools SHOULD match substrings for CJK text.
- **Numbering.** East Asian list formats are listed in section 7.4.

## 6. Blocks

### 6.1 Common fields

Every block is an object with these fields; type-specific fields follow in 6.2 onward.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Required. Stable, unique (section 1). |
| `type` | string | Required. One of the types below, or `ext:<vendor>.<name>` (section 12). |
| `styleId` | string | Optional named style (section 7.2). |
| `format` | object | Optional direct formatting specific to node type: paragraph/heading use §7.1, table §6.7, list §6.4, horizontalRule §6.9. Unsupported properties are preserved but not applied. |
| `layout` | object | Optional box: `width`, `height` (pt or percentage string), `align` (`left`, `center`, `right`), `display` (images), `margin`. Replaces v1 `blockAlign`, `blockWidth`. |
| `revision` | object | Optional `{ revisionId, kind }` with kind `insert` or `delete`, for a block inserted or deleted as a whole (section 9.2). |
| `commentIds` | string\[\] | Optional comments attached to the whole block (images, tables). |
| `x` | object | Optional passthrough (section 12). |

Block types: `paragraph`, `heading`, `list`, `blockquote`, `code`, `table`, `image`, `horizontalRule`, `pageBreak`, `toc`, `group`, `frame`, `contentControl`, `opaque`. v1 `attachment` is read as `image`.

### 6.2 `paragraph`

`content` (inline items, section 5). May be empty. Alignment, indents and spacing come from `styleId` and `format`.

### 6.3 `heading`

`level` (1–9) and `content`. Exporters map a heading to the paragraph style `Heading N` (DOCX) or `text:h` with `outline-level` (ODT). Importers turn any paragraph whose style carries an outline level of 1–9 into a heading.

### 6.4 `list` and `listItem`

```json
{ "id": "l1", "type": "list", "ordered": true, "numberingId": "num1", "start": 1,
  "items": [ { "id": "li1", "blocks": [ { "id": "p1", "type": "paragraph", "content": [ { "text": "One" } ] },
    { "id": "l2", "type": "list", "ordered": false, "items": [] } ] } ] }
```

- `ordered` (v1), `numberingId` (optional, section 7.4), `numberingInstanceId` (optional), `start` (number), `restart` (boolean), `format` (optional override of the level's number format), `items`.
- A `listItem` has `id`, `blocks`, and optional `checked` (boolean, makes it a task item) and `x`.
- **Nesting** is a `list` block inside a `listItem`. Nesting depth is the list level (0-based) used to pick the numbering level.
- **Continuation:** Lists continue only when they share an explicit `numberingInstanceId`; sharing `numberingId` alone does not continue a count. Absent instance means an independent sequence. An explicit `restart: true` resets the current level to `start` or the definition default. Instances are scoped to one content story; cross-story reuse is invalid.
- **Depth beyond the numbering definition:** a list nested deeper than its numbering definition has levels (Word defines at most 9, ODF 10) reuses the last defined level. When a numbering level and `ordered` disagree, the level's `format` wins; `ordered` is only a hint for lists without `numberingId` and for formats such as HTML.
- Paragraphs never carry numbering of their own. Word's `numPr` and ODF's list attributes are normalized into list blocks on import and regenerated on export.

### 6.5 `blockquote`

`blocks` (v1 `content` is migrated into one paragraph), optional `quoteStyle` (`classic`, `soft`, `accent`) and `quoteCitation` (string). Maps to the Quote paragraph style in DOCX and to an indented paragraph style in ODT; the citation becomes a trailing paragraph on export.

### 6.6 `code`

`content` (text runs; `\n` allowed), optional `language` (identifier such as `csharp`), `showLineNumbers`, `wrap` (boolean). Maps to a monospace paragraph style (`Code`) on export to DOCX and ODT.

### 6.7 `table`

```json
{ "id": "t1", "type": "table", "styleId": "TableGrid",
  "format": { "cellPadding": 4.5, "borders": { "all": { "style": "single", "width": 0.75, "color": "#cccccc" } },
              "tableLayout": "fixed", "look": { "firstRow": true, "bandedRows": true } },
  "layout": { "width": "100%", "align": "left" },
  "columns": [ { "width": 165 }, { "width": 315 } ],
  "rows": [ { "id": "r1", "header": true, "height": 31.5,
    "cells": [ { "id": "c1", "colSpan": 2, "background": "#fef3c7", "vAlign": "middle",
                 "blocks": [ { "id": "p2", "type": "paragraph", "content": [ { "text": "Title" } ] } ] } ] } ] }
```

- `columns`: array of `{ width }` (pt, or `null` for auto). `format.tableLayout` is `fixed` or `auto`.
- `rows[]`: `id`, `header` (repeat as header row), `height`, `heightRule` (`atLeast` or `exact`), `cantSplit`, `cells`.
- `cells[]`: `id`, `blocks` (at least one paragraph), `colSpan`, `rowSpan`, `header`, `background`, `vAlign` (`top`, `middle`, `bottom`), `borders`, `padding`, `width`, `direction`, `noWrap`.
- **Merged cells:** the span sits on the origin cell; the cells it covers are **omitted** from their rows (the HTML model). A row's cells therefore start at the first uncovered grid column. Importers from Word (`vMerge`) and ODT (`covered-table-cell`) convert to this form; exporters add the covering cells back.
- **Grid rule.** Let `n` be `columns.length`. Keep a counter per grid column, all starting at 0. For each row, place cells left to right: skip any column whose counter is above 0, put the cell at the first free column, let it occupy `colSpan` columns, and set those counters to `rowSpan`. After the row, lower every counter by 1 (never below 0). A cell therefore never needs a placeholder for the columns that a `rowSpan` above it covers.
- **Valid grid.** A table MUST have at least one column; spans are positive integers defaulting to 1. A table is valid when every cell fits (`start + colSpan <= n`), no two cells overlap, and no `rowSpan` runs past the last row. A row MAY have fewer cells than free columns; the missing cells are empty. v1 tables migrate with `columns` derived from the widest row.
- **Invalid grid recovery.** Repair in row-major order: normalize invalid spans to 1, clamp rowSpan to remaining rows and colSpan to the contiguous free columns beginning at the first free column; if no column remains, preserve the unplaced cell in recovery data. Fill trailing free slots with deterministic empty cells if needed. Report `validation.invalid-structure` (section 15.3).
- `format`: `cellPadding` (pt, or `{ top, right, bottom, left }`), `borders` (`top`, `right`, `bottom`, `left`, `insideH`, `insideV`, or `all`; each `{ style, width, color }`), `cellSpacing`, `look` (conditional-format switches, section 7.3), `direction`.
- A table MAY appear inside a cell. Maximum nesting depth is set by the validation limits in section 15.

### 6.8 `image` (block)

Fields: `resourceId`, `alt`, `title`, `size` (`{ width, height }` in pt or percentage strings; one may be omitted to keep aspect ratio), `crop` (`{ left, top, right, bottom }` in percent), `rotation`, `layout`, `caption` (inline items, or `captionBlocks`), `decorative` (boolean; no alt needed). `layout.display` keeps the v1 values `inline`, `small`, `medium`, `large`, `full` as editor presets. Floating images and wrapping are in section 10.2.

### 6.9 `horizontalRule` and `pageBreak`

`horizontalRule` is a divider line (`format` may set width, color and style). `pageBreak` has `kind`: `page` (default) or `column`. Section breaks are not blocks; they are the boundary between two entries of `sections` (section 8.1).

### 6.10 `toc`

```json
{ "id": "toc1", "type": "toc", "levels": { "from": 1, "to": 3 }, "hyperlinks": true,
  "title": "Contents", "entries": [ { "id": "p9", "type": "paragraph", "styleId": "TOC1", "content": [] } ],
  "instruction": "TOC \\o \"1-3\" \\h" }
```

A table of contents is generated from headings (or from `styleIds` listed in `sources`). `entries` is the cached result so documents can be rendered without recomputing; editors regenerate it. `instruction` keeps the original Word field text or ODF index definition for same-format export.

### 6.11 `group` and `frame`

- `group`: `blocks`, optional `name`, `layout`, `styleId`. A transparent container: HTML `div`, ODF `text:section`, Word block-level structure. It may carry `hidden` and `protected` flags.
- `frame`: a floating or positioned object that holds blocks (text box) or a drawing. Fields: `kind` (`textBox`, `shape`, `drawing`), `anchor` (`{ to: "paragraph", "page", "character" or "margin", hAlign, vAlign, x, y }`; offsets in pt), `wrap` (`inline`, `square`, `tight`, `through`, `topBottom`, `none`), `behindText`, `size`, `rotation`, `blocks` (text box content), `geometry` (preset name such as `rect`, `ellipse`), `fill`, `line`, `fallback` (image resource), `x`. Editors that cannot edit a `frame` MUST keep it intact.

### 6.12 `contentControl`

A structured field: Word content control (`w:sdt`) or ODF form control. Fields: `kind` (`text`, `richText`, `date`, `dropdown`, `comboBox`, `checkbox`, `picture`, `repeating`), `tag`, `alias`, `placeholder`, `value`, `options` (for lists), `locked` (`content`, `control`, `both`), `blocks` (block form) or `content` (inline form). Editors SHOULD allow editing the content and MUST preserve the control. The block form is a block type; the inline form is the inline node of the same name.

### 6.13 `opaque` and `ext:` blocks

`opaque` holds an object the model cannot represent (SmartArt, OLE object, chart, vector drawing, unknown XML). Fields: `kind`, `description` (plain text shown in accessibility tools), `fallback` (an `image` block or resource used for display), `x`. See section 12 for the rules.

## 7. Formatting and styles

### 7.1 Paragraph format (`format`)

| Field | Type | Meaning |
| --- | --- | --- |
| `align` | string | `left`, `center`, `right`, `justify` (v1), `distribute` |
| `indent` | object | `{ left, right, firstLine, hanging }` in pt. `firstLine` and `hanging` are mutually exclusive |
| `spacing` | object | `{ before, after, line, lineRule, beforeAuto, afterAuto }`. `lineRule`: `multiple` (`line` is a factor, 1.15), `atLeast` or `exact` (`line` in pt) |
| `keepNext`, `keepLines` | boolean | Pagination hints; honored in paged layout |
| `pageBreakBefore` | boolean |  |
| `widowControl` | boolean | Default true |
| `outlineLevel` | number | 0 body text, 1–9 outline level |
| `tabs` | array | `{ pos, kind (left, center, right, decimal, bar), leader (none, dot, hyphen, underscore) }` |
| `borders` | object | `top`, `right`, `bottom`, `left`, `between`; each `{ style, width, color, space }` |
| `shading` | object | `{ fill, pattern, color }` |
| `direction` | string | `ltr` or `rtl` |
| `suppressLineNumbers`, `suppressHyphenation` | boolean |  |
| `eastAsian` | object | `{ lineBreak, kinsoku, overflowPunctuation, autoSpaceLatin, autoSpaceDigits, breakLatinWords }`. `lineBreak` is `strict`, `normal` or `loose`; the rest are booleans (section 5.4) |

`align` in v1 meant text alignment, so it moves into `format`. The block's position on the page is `layout.align`.

### 7.2 Styles

```json
"styles": {
  "defaults": { "format": { "spacing": { "after": 8, "line": 1.15, "lineRule": "multiple" } },
                "marks": [ { "type": "font", "family": "Calibri" }, { "type": "fontSize", "pt": 11 } ] },
  "items": {
    "Normal": { "type": "paragraph", "name": "Normal", "builtin": "normal" },
    "Heading1": { "type": "paragraph", "name": "Heading 1", "builtin": "heading1", "basedOn": "Normal", "next": "Normal",
                  "format": { "keepNext": true, "outlineLevel": 1 }, "marks": [ "bold", { "type": "fontSize", "pt": 20 } ] },
    "Emphasis": { "type": "character", "name": "Emphasis", "marks": [ "italic" ] }
  } }
```

- Style `type`: `paragraph`, `character`, `table`, `list`.
- Fields: `name` (display name), `builtin` (well-known identity), `basedOn`, `next` (style of the following paragraph), `link` (paired paragraph and character style), `format`, `marks` (the same mark vocabulary as runs), `hidden`, `quick` (show in the style gallery), `priority`.
- Built-in identities: `normal`, `heading1`–`heading9`, `title`, `subtitle`, `quote`, `intenseQuote`, `code`, `listParagraph`, `caption`, `footnoteText`, `footnoteReference`, `header`, `footer`, `toc1`–`toc9`, `tocHeading`, `hyperlink`, `strong`, `emphasis`, `tableGrid`. Importers map source style names to these where they match; exporters use them to pick the right source style.
- **Resolution order**, lowest to highest: `styles.defaults` → table style (inside tables) → paragraph style chain → character style chain → direct `format` and `marks`.
- A `basedOn` inheritance chain MUST NOT be cyclic; `next` may self-reference and `link` may be reciprocal. These are not inheritance edges. An unresolved `basedOn` falls back to `Normal`.
- **Toggle properties** (Word's bold and italic, which XOR across styles) are resolved by the importer into explicit values; where it cannot, it keeps the original in `x.docx`.

### 7.3 Table styles

A `table` style has `format` (default borders and padding) and `conditions`, formatting applied to parts of a table: `firstRow`, `lastRow`, `firstCol`, `lastCol`, `bandedRows`, `bandedCols`, `topLeft`, `topRight`, `bottomLeft`, `bottomRight`. Each condition holds `marks`, `format`, `background` and `borders`. The table's `format.look` switches conditions on or off (default: `firstRow` and `bandedRows`).

### 7.4 Numbering

```json
"numbering": { "num1": { "multiLevel": true, "levels": [
  { "level": 0, "format": "decimal", "text": "%1.", "start": 1, "suffix": "tab", "indent": { "left": 36, "hanging": 18 } },
  { "level": 1, "format": "lowerLetter", "text": "%2)", "restartAfter": 0 },
  { "level": 2, "format": "bullet", "text": "\u2022", "marks": [ { "type": "font", "family": "Symbol" } ] } ] } }
```

- `format`: `decimal`, `lowerLetter`, `upperLetter`, `lowerRoman`, `upperRoman`, `bullet`, `none`, plus the localized formats of Word and ODF (`ordinal`, `cardinalText`, `arabicAbjad`, `hebrew1`, …), kept as strings. East Asian formats: `decimalFullWidth`, `decimalEnclosedCircle`, `ideographDigital`, `chineseCounting`, `chineseLegalSimplified`, `japaneseCounting`, `japaneseLegal`, `koreanCounting`, `koreanDigital`, `aiueo`, `iroha`, `ganada`, `chosung`. Names follow Word; importers map the ODF equivalents.
- `text` is a template; `%1` to `%9` are the counters of levels 1–9.
- `suffix`: `tab` (default), `space`, `none`. `restartAfter`: the level whose increment restarts this one.
- Headings can be numbered by a multi-level definition referenced from the heading style (`format.numbering: { numberingId, level }` on a style only). Direct paragraph numbering stays a list block.
- `numberingInstances` maps instance IDs to `{ "numberingId": "num1" }` (definition optional for default numbering). A list referencing an instance MUST agree with its definition if it also supplies `numberingId`; otherwise inherit the instance definition. Counters advance in logical list order, nested levels reset according to `restartAfter`, and an explicit start overrides only the current level at its first item.
- Without `numberingId`, a list uses the defaults of `ordered`: decimal or bullet at every level.
- Counters are shown for levels 1–9 only (`%1`–`%9`); deeper nesting follows the rule in section 6.4.

## 8. Document structure and page layout

### 8.1 Sections

```json
{ "id": "s1",
  "page": { "size": { "width": 595.3, "height": 841.9 }, "name": "A4", "orientation": "portrait",
            "margins": { "top": 72, "right": 72, "bottom": 72, "left": 72, "header": 36, "footer": 36, "gutter": 0 } },
  "columns": { "count": 2, "gap": 18, "separator": true },
  "titlePage": true, "pageNumbering": { "start": 1, "format": "decimal" },
  "headers": { "default": [], "first": [], "even": [] }, "footers": { "default": [] },
  "blocks": [] }
```

- `blocks` is the section's content. A section ends where the next begins; the first section has no `break`; later sections, including the last, may have one.
- `break` (on the section that **starts** after a break): `nextPage` (default), `continuous`, `evenPage`, `oddPage`, `nextColumn`.
- `page`: `size` in pt (portrait values; `orientation` says how it is shown), `name` (`A4`, `Letter`, `Legal`, `A3`, `A5`, `custom`), `margins` in pt. `gutter` and `mirrorMargins` (settings) support binding.
- `columns`: `count`, `gap`, `separator`, or `widths` for unequal columns.
- `pageNumbering`: `start`, `format` (same values as numbering formats), optional `chapter` style linkage.
- Also optional: `vAlign` (`top`, `center`, `justify`, `bottom`), `lineNumbering` (`{ start, countBy, restart, distance }`), `direction`, `notes` (overrides of the document note settings), `border` (page border), `background` (page color).
- **Flow documents:** when `layoutMode` is `flow`, `page` is absent and the section is one continuous column sized by `view.contentWidth`. This is how WebEditor v1 documents behave.

### 8.2 Headers and footers

`headers` and `footers` map `default`, `first` and `even` to arrays of blocks. `first` is used when `titlePage` is true; `even` when `settings.evenAndOddHeaders` is true. A missing entry means "inherit from the previous section"; an empty array means "no header". Headers and footers normally contain `field` nodes (page number, page count).

### 8.3 Pagination hints

Pagination is **computed**, never stored in `sections`. Documents MAY carry the last computed result in `x.layoutCache` (page count, page of each heading) for fast display, but a renderer MUST NOT trust it after an edit. Word's `lastRenderedPageBreak` and ODF page-break hints are importer inputs only.

### 8.4 Notes

```json
"notes": { "n1": { "kind": "footnote", "blocks": [ { "id": "p20", "type": "paragraph", "styleId": "FootnoteText", "content": [ { "text": "See appendix A." } ] } ] } }
```

The body lives in `notes`; the reference is the inline node `{ "type": "noteRef", "noteId": "n1" }`. `kind` is `footnote` or `endnote`. The visible number is computed from `settings.notes` and the order of references; it is not stored. Notes MAY contain any block. A `noteRef` MUST NOT occur inside a note.

### 8.5 Fields

```json
{ "type": "field", "kind": "pageNumber", "format": "decimal", "instruction": "PAGE", "content": [ { "text": "1" } ] }
```

- `kind`: `pageNumber`, `pageCount`, `sectionPage`, `date`, `time`, `author`, `title`, `fileName`, `ref` (cross-reference to a bookmark), `pageRef`, `seq` (caption counter, with `name`), `mergeField` (`name`), `toc`, `custom`.
- `content` is the cached result (inline items); `instruction` is the original Word field code or ODF variable definition, kept for same-format export; `dirty` (boolean) asks a renderer to recompute.
- Unknown field codes become `kind: "custom"`, with `instruction` and `content` preserved.

### 8.6 Bookmarks and cross-references

Bookmarks are paired inline nodes (`edge: start` and `edge: end`, same `bookmarkId`, distinct node `id` values). Exactly one start and one end in the same story are required, in logical order; name on both edges MUST agree. Overlapping bookmark ranges are allowed. A point bookmark has both edges adjacent. `link` marks with `href: "#name"` and `ref` fields target a bookmark by `name`. Names are unique and, for Word compatibility, at most 40 characters of letters, digits and underscores; importers rename on conflict and report it.

## 9. Review: comments and tracked changes

### 9.1 Comments

```json
"comments": [ { "id": "c1", "author": { "id": "u_12", "name": "Ada Lovelace", "initials": "AL" },
  "created": "2026-11-18T10:05:00Z", "resolved": false,
  "blocks": [ { "id": "p30", "type": "paragraph", "content": [ { "text": "Source?" } ] } ] },
  { "id": "c2", "parentId": "c1", "author": { "name": "Grace" }, "created": "2026-11-18T10:20:00Z", "blocks": [] } ]
```

- A comment is anchored by the `comment` mark (`{ "type": "comment", "commentId": "c1" }`) on the text it covers. A comment on an image, table or other non-text block uses the block's `commentIds`.
- A reply has `parentId`. A thread is a root comment and its replies, in `created` order.
- `author`: `{ id, name, initials }`; `id` is the account in the host system, optional for imported comments.
- `resolved` (boolean), `modified`, and `x` (for Word's `commentsExtended` and `people` parts).
- Deleting the commented text SHOULD keep the comment as detached (`anchor: "detached"`), not delete it silently.

### 9.2 Tracked changes

Each change has a record in `revisions` and is referenced from the content it affects.

```json
"revisions": { "r1": { "kind": "insert", "author": { "name": "Ada" }, "date": "2026-11-18T10:00:00Z" },
               "r2": { "kind": "delete", "author": { "name": "Ada" }, "date": "2026-11-18T10:01:00Z" } }
```

| Change | Representation |
| --- | --- |
| Inserted text | Run with mark `{ "type": "insertion", "revisionId": "r1" }` |
| Deleted text | Run with mark `deletion`; the text stays in the document |
| Formatting change | Mark `formatChange` with `before` holding the previous marks; the run carries the new ones |
| Paragraph inserted or deleted | Block field `revision: { revisionId, kind }` |
| Paragraph property change | Block `x.<ns>.formatChange` plus a `revisions` entry of kind `paragraphChange` with `before` (`{ styleId, format }`) |
| Table row or cell inserted, deleted | Same `revision` field on the row or cell |
| Moved content | `moveFrom` and `moveTo` entries sharing a `moveId`; content carries the matching `insertion` and `deletion` marks |

**Rules**

- Revision kinds: `insert`, `delete`, `formatChange`, `paragraphChange`, `moveFrom`, `moveTo`, `tableChange`.
- **Accept** an insertion: remove the mark. **Reject** it: remove the content. **Accept** a deletion: remove the content. **Reject** it: remove the mark. Formatting changes accept by dropping `before`, reject by restoring it.
- The *original* view (everything rejected) and the *final* view (everything accepted) MUST both be derivable without losing anything else.
- Changes by different authors on the same text nest as separate marks. Review marks preserve outer-to-inner array order (relative to other review marks); resolve innermost first. Multiple format changes MUST retain their individual before snapshots. A moveFrom uses deletion and a moveTo insertion; paired move IDs resolve together. If nesting cannot be reconstructed, retain source data and report rather than invent ordering; `settings.trackRevisions` says whether new edits create records.
- A suggestion made in WebEditor's Suggestion mode uses exactly this model, so suggestions survive export to DOCX and ODT.

## 10. Resources and images

### 10.1 Resource table

```json
"resources": {
  "img1": { "kind": "image", "mediaType": "image/png", "width": 640, "height": 480, "sha256": "3a7b…",
            "source": { "kind": "storage", "storageId": "588fb695-8ef0-4d8f-b044-c6e01733c00b" } },
  "img2": { "kind": "image", "mediaType": "image/jpeg", "source": { "kind": "inline", "data": "/9j/4AAQ…" } },
  "font1": { "kind": "font", "family": "Calibri", "postscriptName": "Calibri-Bold", "embedded": false },
  "file1": { "kind": "file", "mediaType": "application/xml", "name": "theme1.xml", "source": { "kind": "inline", "data": "…" } }
}
```

- `kind`: `image`, `font`, `file` (any other part, such as unmodeled DOCX parts).
- `source.kind`: `inline` (Base64 `data`, small files; default limit 50 KiB as in v1), `url` (`http` or `https`), `storage` (`storageId`, resolved by the host; the v1 `attachmentId`), `package` (`path` inside the source file, only while an import is in progress).
- Images: `mediaType` (`image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/avif`, `image/svg+xml`, `image/tiff`, `image/bmp`, plus `image/x-emf` and `image/x-wmf` as preserved-only), `width` and `height` in pixels, `dpi`, `sha256`, `bytes`.
- Fonts: `family`, `postscriptName`, `embedded`, `subset`, `format` (`truetype`, `opentype`, `cff`, `type1`, `type3`, `cid`), `toUnicode` (whether the PDF font maps codes back to text), `substitute` (resource ID of a replacement font).
- A resource MAY be removed from the logical resource table only when no known or potentially referencing opaque/unknown data can reference it; otherwise retain it. StorageService alone controls physical deletion, authorization and shared reference lifetime.
- The article-level `attachments` array of the v1 integration is derived: the set of `storageId` values in `resources`.

### 10.2 Image placement

An image is a block (`image`) or an inline node (`image`). Both share these fields.

| Field | Meaning |
| --- | --- |
| `resourceId` | Required. |
| `alt`, `title`, `decorative` | Accessibility text. A non-decorative image SHOULD have `alt`. |
| `size` | `{ width, height }` in pt or percentage strings. |
| `crop` | `{ left, top, right, bottom }` in percent of the source image. |
| `rotation`, `flip` | Degrees clockwise; `flip`: `horizontal`, `vertical`, `both`. |
| `layout.display` | Editor preset: `inline`, `small`, `medium`, `large`, `full` (v1). |
| `wrap` | `inline` (default), `square`, `tight`, `through`, `topBottom`, `none`. Anything other than `inline` makes the image **floating**. |
| `anchor` | For floating images: `{ to, hAlign, vAlign, x, y }` as in `frame` (section 6.11). |
| `behindText` | Floating image drawn behind the text. |
| `border`, `effects` | Optional; unknown effects are kept in `x`. |
| `link` | Optional `{ href }`. |

A reader that cannot float an image SHOULD show it inline at the anchor position.

## 11. Fixed layout (PDF)

With `layoutMode: "fixed"` the document has `pages` instead of `sections`. Each page holds positioned items, which is how a PDF stores content. This model exists so PDFs can be viewed, annotated, filled and edited **in place** without first being converted to flowing text.

**Coordinates:** points; origin at the top-left corner of the page; y grows downward. Importers MUST transform PDF user space through UserUnit, selected crop box origin, page rotation and applicable content matrices into displayed top-left page coordinates; transform all relevant corners and baselines. Store source transforms when needed for inverse mapping. The simple y = pageHeight − y applies only to unrotated, zero-origin, unit-scale coordinates. Page size and item boxes are in displayed orientation; rotation records source rotation and MUST NOT be applied a second time.

```json
{ "id": "pg1", "number": 1, "size": { "width": 595.3, "height": 841.9 }, "rotation": 0,
  "items": [
    { "id": "tx1", "type": "text", "box": { "x": 72, "y": 90, "width": 300, "height": 28 }, "tag": "P", "readingOrder": 1,
      "lines": [ { "id": "ln1", "baseline": 108, "box": { "x": 72, "y": 92, "width": 214, "height": 14 },
        "runs": [ { "id": "ru1", "text": "Invoice total: ", "font": { "resourceId": "font1", "size": 12 }, "color": "#000000" },
                  { "id": "ru2", "text": "1,240.00", "font": { "resourceId": "font2", "size": 12 }, "color": "#000000" } ] } ] },
    { "id": "im1", "type": "image", "box": { "x": 400, "y": 60, "width": 120, "height": 40 }, "resourceId": "img1" },
    { "id": "an1", "type": "annotation", "kind": "highlight", "rects": [ { "x": 72, "y": 92, "width": 214, "height": 14 } ],
      "color": "#ffff00", "author": "Ada", "contents": "Check this" } ] }
```

**Page fields:** `id`, `number` (label as shown, string or number), `size`, `rotation` (0, 90, 180, 270), `cropBox`, `background`, `items`, `x`.

**Item types**

| `type` | Fields | Notes |
| --- | --- | --- |
| `text` | `box`, `rotation`, `tag` (structure role: `P`, `H1`–`H6`, `L`, `Table`, `Artifact`), `readingOrder`, `lines[]` | A line has `baseline`, `box`, `runs[]` |
| `image` | `box`, `resourceId`, `matrix`, `mask` |  |
| `path` | `box`, `fill`, `stroke`, `x.pdf.operators` | Vector graphics; kept as opaque operators, not edited |
| `annotation` | `kind`, `rects`, `color`, `opacity`, `contents`, `author`, `date`, `replies`, `appearance` (resource), `flags` | Kinds: `highlight`, `underline`, `strikeout`, `squiggly`, `text`, `freeText`, `ink` (`inkLists`), `line`, `square`, `circle`, `stamp`, `link` (`target`: `{ uri }` or `{ page, x, y }`), `redact` |
| `formField` | `fieldType` (`text`, `checkbox`, `radio`, `dropdown`, `list`, `button`, `signature`), `name`, `value`, `defaultValue`, `options`, `flags` (`required`, `readOnly`, `multiline`, `password`), `box` |  |

**Run fields:** `text`, `font` (`resourceId`, `size`, optional `bold`, `italic` hints), `color`, `charSpacing`, `wordSpacing`, `scale`, `rise`, `renderMode` (`fill`, `stroke`, `invisible` for OCR text), `glyphs` (optional `[ { code, advance } ]` for exact positioning), `x.pdf` (origin in the content stream).

**Editing rules**

1. **Edit** means changing `runs[].text` of a text item. The writer re-encodes the new text with the run's font. If a character has no glyph in an embedded subset font, the writer MUST use `font.substitute` or fail the edit with report code `pdf.glyph-missing`; it MUST NOT silently drop characters.
2. **True removal:** replaced or deleted text is removed from the content stream, not covered by a white rectangle. A `redact` annotation alone is not removal. Applied secure redaction MUST remove affected content and recoverable copies from streams, resources, metadata, attachments and preserved payloads, perform full rewrite without prior revisions, and verify the result or fail. Incremental saving is forbidden for secure redaction.
3. Text items are line-oriented. Reflow across lines happens only inside one `text` item; there are no paragraphs spanning items. Moving or resizing an item changes its `box` and `lines`.
4. **OCR text** (`renderMode: invisible`) is searchable and selectable but is not editable as page content; editing it shows a visual overlay (a new `text` item) and flags the page.
5. **Signed PDFs:** editing invalidates existing digital signatures. A tool MUST warn before it saves such an edit and MAY offer an incremental save that keeps the original bytes for ordinary edits only; distinguish operation modes `incremental`, `rewrite`, `secureRedaction`. Never claim signature validity or secure deletion for an incremental update.
6. **Encrypted PDFs:** passwords are used for import only and are never stored in the document.

**Other fixed-layout data:** `outline` (top-level; PDF bookmarks as `[ { title, dest: { page, x, y }, children } ]`), `meta` from the PDF Info dictionary, `x.pdf.xmp` (raw XMP), tagged structure in `tag` and `readingOrder`.

**Conversion between layouts** is an explicit operation, never implicit. Fixed to paged (PDF to editable document) rebuilds paragraphs, columns, tables and lists with heuristics; each decision is reported in `importReport`, and nodes keep `x.pdf.source` pointing back at the page items. Paged to fixed (export) is performed by the exporter, which paginates and writes the PDF.

## 12. Passthrough, fallbacks and extension types

### 12.1 The `x` object

`x` is a map from a **namespace** to a payload. Namespaces: `docx`, `odt`, `pdf`, `html`, `layoutCache`, or a vendor name in reverse-DNS form (`com.example.crm`). It may appear on the document, a section, any block, a text run, an inline node or a mark.

```json
"x": { "docx": { "xml": "<w:pPr><w:pStyle w:val=\"Body\"/></w:pPr>", "modelHash": "sha256:9f2c…" } }
```

- A payload is `{ xml }` (a string), `{ json }` (an object) or `{ resourceId }` (a stored `file` resource, for anything over 64 KB).
- **Node-level `x`** keeps the source representation of that node's **own properties** (for example `w:pPr`, `w:rPr`, `w:tblPr`), not of its children. Each child node carries its own `x`. **Document-level `x.docx.package`** keeps unmodeled parts of the package (relationships, content types, theme, settings, font table, custom XML) as `file` resources.

### 12.2 Re-emission rules

1. On import, the importer stores `modelHash` on each `x` payload. It is `sha256:` followed by the lowercase hex SHA-256 of the UTF-8 bytes of the node's modeled fields serialized with the JSON Canonicalization Scheme (RFC 8785). Modeled fields are all fields of the node except `x`, `id` and the arrays of child nodes (`content`, `blocks`, `items`, `rows`, `cells`, `lines`, `runs`). A change inside a paragraph therefore does not automatically invalidate the hash of the table that contains it. Use a versioned projection: exclude only declared child collections (including captionBlocks, entries, headers/footers and fallback blocks where applicable), omit optional defaults only where explicitly defined; otherwise preserve absence versus present values. Normalize known unordered formatting marks by type and preserve relative review/unknown mark order. Unknown non-child fields participate conservatively. Reject non-JCS-compatible numbers or invalid Unicode rather than hashing ambiguously.
2. When exporting to the **same format**, if the node's current hash equals `modelHash` AND every relevant dependency is verified unchanged, the exporter MAY re-emit the stored source unchanged subject to security policy. Payloads MAY carry `dependencies` (typed references with SHA-256 digests of JCS projections or raw resource bytes) and `dependencyHash` (SHA-256 of the JCS dependency array sorted by reference type and ID). Capture all relevant transitive style, theme, numbering, resource and package relationship dependencies; absent or unverifiable dependencies prevent unconditional reuse unless independence is proven. If it differs, the exporter regenerates the node from modeled fields, merges attributes of `x` it can prove unaffected, and records anything it dropped in the `exportReport` (section 14.2).
3. Exporting to a **different format** ignores foreign namespaces. Content that exists only in `x.docx` is therefore lost when saving as ODT, and the `exportReport` lists it.
4. Tools that edit a document MUST NOT delete or alter `x` they do not understand.

### 12.3 Unknown and extension types

- A reader that meets an unknown block `type`, inline node `type` or mark MUST keep it. A renderer shows its `fallback` (a block array, or an `image` resource) if present, otherwise a placeholder labeled with `description` or the type name. Editors treat it as atomic: it can be moved, copied or deleted but not edited.
- **Extension types** are named `ext:<vendor>.<name>` (for example `ext:acme.callout`). They SHOULD provide a `fallback`, and the vendor SHOULD list them in `settings.extensions` as `{ name, schema, version }` so tools can validate them.
- `opaque` is the generic container for source objects with no counterpart: charts, SmartArt, OLE objects, vector drawings. It always has `kind` and SHOULD have `description` and `fallback`.

### 12.4 Active content

Macros (`vbaProject`), scripts, embedded executables and external-data connections are not modeled and are **not** stored in `x` by default. An importer MAY keep them only when the host enables it explicitly, and no renderer or exporter ever executes them.

## 13. Format mappings

These tables define how each format maps to DJSON. They are the contract for importers and exporters; anything not listed is preserved in `x` or reported.

### 13.1 Units

| Source | Unit | To points |
| --- | --- | --- |
| DOCX paragraph and page measures | twip (1/20 pt) | divide by 20 |
| DOCX font size (`w:sz`) | half-point | divide by 2 |
| DOCX border width (`w:sz` in borders) | eighth of a point | divide by 8 |
| DOCX line spacing (`w:line`, rule `auto`) | 240ths of a line | divide by 240 for the `multiple` factor |
| DOCX table width `pct` | fiftieths of a percent | divide by 50, then write as percentage |
| DOCX drawings (DrawingML) | EMU | divide by 12700 |
| ODT lengths | `cm`, `mm`, `in`, `pt` | cm × 28.3465; mm × 2.83465; in × 72 |
| PDF user space | 1/72 inch | unchanged (flip the y axis, section 11) |
| HTML and v1 pixels | CSS px at 96 dpi | multiply by 0.75 |

### 13.2 DOCX (WordprocessingML)

| DOCX | DJSON | Notes |
| --- | --- | --- |
| `w:p`, `w:pStyle` | `paragraph` or `heading`, `styleId` | Heading when the style has an outline level of 1–9 |
| `w:jc` (`both`) | `format.align` (`justify`) | `start` and `end` map by `direction` |
| `w:ind` | `format.indent` | `hanging` and `firstLine` are exclusive |
| `w:spacing` | `format.spacing` | `lineRule` auto, atLeast, exact to `multiple`, `atLeast`, `exact` |
| `w:keepNext`, `w:keepLines`, `w:pageBreakBefore`, `w:widowControl`, `w:outlineLvl` | same-named `format` fields | `outlineLvl` 0–8 becomes 1–9 |
| `w:tabs`, `w:pBdr`, `w:shd`, `w:bidi` | `format.tabs`, `borders`, `shading`, `direction` |  |
| `w:r`, `w:t` | text run | Adjacent runs with equal marks are merged |
| `w:b`, `w:i`, `w:u`, `w:strike`, `w:dstrike`, `w:vertAlign`, `w:caps`, `w:smallCaps`, `w:vanish` | marks `bold`, `italic`, `underline`, `strike`, `subscript`/`superscript`, `allCaps`, `smallCaps`, `hidden` |  |
| `w:color`, `w:highlight`, `w:rFonts`, `w:sz`, `w:spacing`, `w:w`, `w:position`, `w:lang`, `w:rtl`, `w:rStyle` | marks `color`, `highlight`, `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `style` | Theme colors keep `{ theme }` |
| `w:ruby` (`w:rt`, `w:rubyPr`) | `ruby` mark | `w:rubyAlign` to `align`; base text stays in the run |
| `w:em` | `emphasis` mark | |
| `w:kinsoku`, `w:overflowPunct`, `w:autoSpaceDE`, `w:autoSpaceDN`, `w:wordWrap`, `w:noLineBreaksAfter`, `w:noLineBreaksBefore` | `format.eastAsian`, `settings.eastAsian` | |
| `w:textDirection` (vertical values), `w:eastAsianLayout` (`vert`), `w:docGrid` | Preserved in `x.docx` | Reported as `docx.vertical-text` or `docx.char-grid`; shown horizontally |
| `w:br`, `w:tab`, `w:sym`, `w:noBreakHyphen` | `lineBreak`, `tab`, `symbol`, U+2011 | A page break alone in a paragraph becomes a `pageBreak` block |
| `w:hyperlink` | `link` mark | `r:id` to `href`; `w:anchor` to `#name` |
| `w:bookmarkStart`, `w:bookmarkEnd` | `bookmark` nodes |  |
| `w:fldSimple`, `w:fldChar`, `w:instrText` | `field` | Complex fields are collapsed; the instruction text is kept |
| `w:footnoteReference`, `w:endnoteReference`, `footnotes.xml`, `endnotes.xml` | `noteRef`, `notes` | Separator notes are not imported |
| `w:tbl`, `w:tblGrid`, `w:tr`, `w:tc` | `table`, `columns`, `rows`, `cells` |  |
| `w:gridSpan`, `w:vMerge` | `colSpan`, `rowSpan` | Covered cells are omitted |
| `w:tblHeader`, `w:trHeight`, `w:cantSplit` | row `header`, `height`, `cantSplit` |  |
| `w:tcPr` (`w:shd`, `w:vAlign`, `w:tcBorders`, `w:tcW`) | cell `background`, `vAlign`, `borders`, `width` |  |
| `w:tblPr` (`w:tblStyle`, `w:tblW`, `w:jc`, `w:tblBorders`, `w:tblCellMar`, `w:tblLayout`, `w:tblLook`) | table `styleId`, `layout.width`, `layout.align`, `format.borders`, `cellPadding`, `tableLayout`, `look` |  |
| `w:numPr`, `numbering.xml` | `list` blocks, `numbering` | Paragraphs are grouped by `numId`, nested by `ilvl` |
| `w:drawing` (`pic:pic`) | `image` | `wp:inline` is inline; `wp:anchor` is floating (`wrap`, `anchor`) |
| `wps:txbx`, `wps:wsp` | `frame` |  |
| charts, SmartArt, `w:object`, VML `w:pict` | `opaque` with `fallback` image | Reported as `preserved` |
| `w:sectPr` | `sections[]` | `pgSz`, `pgMar`, `cols`, `titlePg`, `pgNumType`, `type`, header and footer references |
| `w:hdr`, `w:ftr` parts | `headers`, `footers` |  |
| `w:sdt` | `contentControl` |  |
| `w:commentRangeStart`, `w:commentRangeEnd`, `comments.xml` | `comment` mark, `comments` |  |
| `w:ins`, `w:del`, `w:rPrChange`, `w:pPrChange`, `w:moveFrom`, `w:moveTo` | `revisions`, marks `insertion`, `deletion`, `formatChange` |  |
| `m:oMath`, `m:oMathPara` | `math` (`omml`) |  |
| `styles.xml`, `w:docDefaults` | `styles.items`, `styles.defaults` | Latent styles are not imported |
| `theme1.xml`, `settings.xml` | `theme`, `settings`, `x.docx.package` |  |
| `docProps/core.xml`, `app.xml`, `custom.xml` | `meta`, `meta.custom` |  |
| Everything else (custom XML, VBA, fonts, glossary) | `x.docx.package` as `file` resources | VBA is dropped unless enabled (12.4) |

### 13.3 ODT (OpenDocument Text)

| ODT | DJSON | Notes |
| --- | --- | --- |
| `text:p`, `text:h` (`text:outline-level`) | `paragraph`, `heading` |  |
| `text:span`, `text:a` | marks, `link` |  |
| `text:line-break`, `text:tab`, `text:s` | `lineBreak`, `tab`, spaces | `text:s` with `text:c` expands to that many spaces |
| `text:ruby`, `text:ruby-base`, `text:ruby-text` | `ruby` mark | |
| `style:text-emphasize` | `emphasis` mark | |
| `style:line-break`, `style:punctuation-wrap`, `style:text-autospace` | `format.eastAsian` | |
| `style:writing-mode` (`tb-rl`, `tb-lr`) | Preserved in `x.odt` | Reported as `odt.vertical-text`; shown horizontally |
| `text:list`, `text:list-item`, `text:list-style-name` | `list`, `listItem`, `numbering` | Nested `text:list` becomes a nested `list` block |
| `text:note` (`footnote`, `endnote`) | `noteRef`, `notes` |  |
| `text:bookmark`, `text:bookmark-start`, `text:bookmark-end` | `bookmark` |  |
| `text:page-number`, `text:page-count`, `text:date`, `text:variable-*` | `field` |  |
| `text:table-of-content` | `toc` | Index source kept in `instruction` |
| `table:table`, `table:table-column`, `table:table-row`, `table:table-cell` | `table`, `columns`, `rows`, `cells` | `table:table-header-rows` sets row `header` |
| `table:number-columns-spanned`, `table:number-rows-spanned`, `table:covered-table-cell` | `colSpan`, `rowSpan` | Covered cells are omitted |
| `draw:frame` with `draw:image` | `image` | `text:anchor-type` selects inline or floating |
| `draw:frame` with `draw:text-box` | `frame` |  |
| `draw:object`, `draw:plugin`, charts | `opaque` | MathML objects become `math` |
| `text:section` | `group` |  |
| `office:annotation`, `office:annotation-end` | `comment` mark, `comments` |  |
| `text:tracked-changes`, `text:changed-region`, `text:change-start` and `-end` | `revisions`, marks |  |
| `style:style`, `style:default-style` | `styles.items`, `styles.defaults` |  |
| `office:automatic-styles` | Resolved into direct `format` and `marks` | Exporters regenerate automatic styles |
| `style:page-layout`, `style:master-page`, `style:header`, `style:footer`, `style:header-first`, `style:header-left` | `sections[].page`, `headers`, `footers` | One section per master page change |
| `form:*` controls | `contentControl` |  |
| `meta.xml` (`dc:title`, `dc:creator`, `meta:creation-date`, `meta:user-defined`) | `meta` |  |

ODT and DOCX share the same DJSON model, so DOCX to ODT conversion is import followed by export. Features that exist only in one format travel in that format's `x` namespace and are lost, with a report entry, when exporting to the other.

### 13.4 PDF

**Import** produces `layoutMode: "fixed"` (section 11).

| PDF | DJSON |
| --- | --- |
| Page tree, `MediaBox`, `CropBox`, `Rotate` | `pages[]` with `size`, `cropBox`, `rotation` |
| Text operators (`BT`, `Tj`, `TJ`, `Tf`, `Tm`, `Td`) | `text` items with lines and runs, grouped by proximity and baseline |
| Image XObjects, inline images | `image` items and `resources` |
| Fonts (Type1, TrueType, CFF, Type3, CID) | `resources` of kind `font` |
| Path and shading operators, forms XObjects | `path` items kept as opaque operators |
| Annotations (`Highlight`, `Underline`, `StrikeOut`, `Text`, `FreeText`, `Ink`, `Stamp`, `Link`, `Redact`) | `annotation` items |
| AcroForm fields | `formField` items |
| Outlines | `outline` |
| Info dictionary, XMP | `meta`, `x.pdf.xmp` |
| Tagged structure tree | `tag`, `readingOrder` |
| Encryption, signatures | Reported; passwords never stored (section 11) |

**Export from a paged or flow document** paginates the content, embeds font subsets, writes images, turns links into `Link` annotations, headings into an outline and, when requested, a tagged structure and the PDF/A profile. **Export from a fixed document** writes each page's items back to content streams, with edited runs re-encoded and original operators removed.

### 13.5 HTML

| HTML | DJSON | Notes |
| --- | --- | --- |
| `p`, `h1`–`h6` | `paragraph`, `heading` |  |
| `ul`, `ol`, `li` (nested) | `list`, `listItem` | `input type=checkbox` in `li` becomes `checked` |
| `blockquote` (with `cite`) | `blockquote` (`quoteCitation`) |  |
| `pre`, `code` | `code` | `class="language-x"` sets `language` |
| `table`, `thead`, `colgroup`, `td colspan rowspan` | `table`, header rows, `columns`, spans |  |
| `img` | `image` | `src` becomes a resource; `alt` kept |
| `a` | `link` mark |  |
| `strong`/`b`, `em`/`i`, `u`, `s`/`del`, `sub`, `sup`, `mark`, `code` | marks |  |
| `span` with `style` (`color`, `font-size`, `font-family`, `background-color`) | marks `color`, `fontSize`, `font`, `highlight` | `px` converted to pt; values validated |
| `br`, `hr` | `lineBreak`, `horizontalRule` |  |
| `div`, `section`, `article` | `group` |  |
| `figure`, `figcaption` | `image` with `caption` |  |
| `style="text-align"`, `dir`, `lang` | `format.align`, `direction`, `language` mark |  |
| `script`, `iframe`, `object`, `form` controls, event attributes | Removed; reported as `html.removed` | Never kept in `x` |

HTML import always runs through the allow-list sanitizer before mapping. v1 behavior, where an unknown element becomes a paragraph, is replaced by: unknown block element becomes a `group` or `paragraph` plus a report entry. HTML export writes semantic HTML, resolves styles to inline CSS or classes, and sanitizes URLs. Paged documents export as one continuous page with `break-after: page` for page breaks.

### 13.6 Markdown and plain text

| Markdown | DJSON | Export loss |
| --- | --- | --- |
| `#` to `######` | `heading` | None |
| Paragraphs, hard breaks | `paragraph`, `lineBreak` | None |
| Lists, task lists (`- [ ]`) | `list`, `checked` | Numbering formats other than 1. become 1. |
| `>` | `blockquote` | Citation becomes a trailing line |
| Fenced code with language | `code` | None |
| GFM tables | `table` | Spans, multi-block cells and cell colors are lost; row and column spans are expanded |
| `![alt](src)` | `image` | Size, crop, wrapping and captions are lost |
| `**`, `*`, `~~`, backticks, links | marks | Underline, color, font, size, highlight are lost |
| `***` | `horizontalRule` | None |
| `[^1]` footnotes | `noteRef`, `notes` | None |
| YAML front matter | `meta` | Only title, authors, keywords, language |
| `$...$`, `$$...$$` | `math` (`latex`) | None |
| Raw HTML | Sanitized, then mapped as in 13.5 | Unsupported tags removed |

Export to Markdown drops styles, sections, headers and footers, comments and tracked changes (an option may write accepted changes only), and lists every dropped feature in the export report. **Plain text** export writes paragraphs separated by blank lines, list markers as text, tables as tab-separated rows, and no formatting.

## 14. Fidelity outcomes and import/export reporting

This section defines the required fidelity outcomes and the normative shape of `importReport` and `exportReport`.

### 14.1 Fidelity outcomes

Importers and exporters MUST classify each feature they process into exactly one of these outcomes:

- `exact`: round-tripped with no semantic loss.
- `normalized`: represented canonically in DJSON with equivalent visible or behavioral result.
- `preserved`: kept in `x` and/or `opaque` with fallback, but not fully modeled or editable.
- `lossy`: partially represented with known loss.
- `dropped`: removed by policy or unsupported by design.

Tools SHOULD summarize outcomes per format in `importReport.summary`.

### 14.2 `importReport` and `exportReport`

`importReport` is optional. When present, it MUST follow this shape:

```json
{
  "sourceFormat": "docx",
  "created": "2026-11-18T10:15:00Z",
  "tool": { "name": "WebEditor", "version": "2.0.0" },
  "summary": { "exact": 120, "normalized": 35, "preserved": 9, "lossy": 3, "dropped": 1 },
  "entries": [
    {
      "code": "docx.opaque.smartart",
      "severity": "info",
      "outcome": "preserved",
      "message": "SmartArt preserved as opaque with image fallback.",
      "nodeId": "o_14",
      "sourcePath": "/word/document.xml#/w:document[1]/w:body[1]/w:p[24]"
    }
  ]
}
```

Field requirements:

- `sourceFormat`: one of `docx`, `odt`, `pdf`, `html`, `markdown`, `plaintext`, `djson-v1`, `unknown`.
- `created`: ISO 8601 UTC.
- `summary`: non-negative counters; omitted counters are treated as zero.
- `entries`: ordered log, stable across deterministic imports (logical traversal order, then code and sourcePath for ties; timestamps and localized messages excluded from regression comparisons).
- `entries[].severity`: `info`, `warning`, `error`.
- `entries[].outcome`: one of the outcome values in 14.1.
- `entries[].code`: stable machine code (`<format>.<category>.<detail>`).
- `entries[].nodeId`, `entries[].sourcePath`: optional but SHOULD be present when known.
- `entries[].count`: optional number of occurrences merged into one entry.
- `truncated`: optional boolean. Tools SHOULD write at most 1,000 entries; past that limit they merge entries with the same `code` and `outcome` using `count` and set `truncated` to `true`. `summary` always counts every occurrence.
- **Severity guidance:** `preserved` and `normalized` are `info`; `lossy` and `dropped` are `warning`; `error` is for a policy violation or a feature that could not be imported or exported at all.

**`exportReport`** has the same shape with `targetFormat` in place of `sourceFormat`. An exporter returns it next to its output; it is **not** stored in the document (only `importReport` is). An exporter MUST produce one for every cross-format export and whenever any feature is `lossy` or `dropped`. Content that exists only in another format's `x` namespace is reported with `crossformat.foreign-x-dropped`.

### 14.3 Required report codes

Implementations MAY add codes, but MUST use these when applicable:

- `pdf.glyph-missing`
- `pdf.signature-present`
- `pdf.encrypted`
- `docx.opaque.smartart`
- `docx.active-content-dropped`
- `odt.active-content-dropped`
- `html.removed`
- `crossformat.foreign-x-dropped`
- `validation.dangling-reference`
- `validation.limit-exceeded`
- `validation.duplicate-id`
- `validation.cycle`
- `validation.invalid-structure`

When multiple conditions apply, tools SHOULD report one entry per condition rather than collapsing details. Recommended codes:

| Code | Usual outcome | Meaning |
| --- | --- | --- |
| `docx.signature-present` | `preserved` | A digital signature exists; editing invalidates it |
| `docx.vertical-text`, `odt.vertical-text` | `preserved` | Vertical writing kept in `x`, shown horizontally |
| `docx.char-grid` | `preserved` | East Asian character grid kept in `x`, not applied |
| `pdf.active-content-dropped` | `dropped` | JavaScript, launch actions or embedded files removed |
| `pdf.scanned-page` | `lossy` | Page is an image; only an OCR text layer is available |
| `pdf.type3-font` | `lossy` | Type 3 font text cannot be edited in place |
| `html.style-dropped` | `lossy` | CSS that has no DJSON equivalent was removed |
| `md.table-spans-lost` | `lossy` | Merged cells expanded on export to Markdown |
| `validation.remote-blocked` | `dropped` | A remote resource was not fetched (section 15.5) |

## 15. Security, validation and recovery

### 15.1 URL and external resource policy

Renderers and importers MUST allow only these URI schemes in links and resource URLs:

- `https`
- `http`
- `mailto`
- `tel`
- relative URL references with no scheme, which MUST NOT start with `//` or `\` (protocol-relative and network-path forms)

Everything else (`javascript:`, `data:`, `file:`, custom schemes, and malformed URIs) MUST be blocked and reported (`html.removed` or `validation.dangling-reference` as appropriate).

`resource.source.kind: "url"` MUST use `http` or `https`.

**One exception.** An importer for v1 documents or HTML MAY accept `data:image/png`, `data:image/jpeg`, `data:image/gif` and `data:image/webp` as the source of an image and MUST immediately convert it to an `inline` resource (section 10.1). `data:` is never allowed in links or in `source.kind: "url"`.

**SVG.** `image/svg+xml` resources MUST have scripts, event attributes, `foreignObject` and external references removed on import. Renderers SHOULD show SVG through an image element and never inline it into the page.

### 15.2 Validation limits

To prevent resource exhaustion, implementations MUST enforce limits equal to or stricter than:

- Maximum encoded JSON size: 64 MiB; maximum JSON nesting depth: 256; aggregate decoded resources: 512 MiB (host may set stricter limits)
- Maximum block nesting depth: 64
- Maximum list nesting depth: 16
- Maximum table nesting depth: 8
- Maximum nodes in one document: 1,000,000
- Maximum inline run text length: 1,000,000 code points
- Maximum `x` payload inlined as string: 64 KiB (larger payloads MUST use `resourceId`)

When a limit is exceeded, import MUST fail or truncate deterministically and MUST emit `validation.limit-exceeded`.

### 15.3 Reference integrity and recovery rules

Reference fields and required recovery behavior:

| Reference | Target | On dangling reference |
| --- | --- | --- |
| `styleId` | `styles.items` | Ignore style assignment and use resolved defaults |
| `numberingId` | `numbering` | Use format defaults (`decimal` or `bullet`) |
| `resourceId` | `resources` | Render placeholder; keep node and report |
| `noteId` | `notes` | Drop the `noteRef` node and report |
| `comment` mark `commentId`, block `commentIds` | `comments[].id` | Remove invalid comment association and report |
| `insertion`/`deletion`/`formatChange` mark `revisionId`, block `revision.revisionId` | `revisions` | Remove invalid revision mark/field and report |
| comment `parentId` | `comments[].id` | Promote to root thread and report |
| `link.href: "#name"`, field/bookmark refs | bookmark `name` | Keep literal link text; unresolved target is non-navigable |
| `fallback.resourceId` | `resources` | Keep object without fallback and report |
| Duplicate `id` | an earlier node with the same ID | Keep the first in document order. Give each later node a deterministic new ID; preserve conflicting registry records in recovery data, and report `validation.duplicate-id` |
| Cycle in `basedOn` or comment `parentId` | the same table | Ignore the reference that closes the cycle and report `validation.cycle` |
| `layoutMode` does not match the content field, or more than one of `sections`, `pages`, `blocks` is present | the document | Honor a valid explicit mode with matching content. Otherwise infer `pages` as fixed, `sections` as paged when page setup exists or flow otherwise, and `blocks` as flow. If no matching field exists and several are present, prefer `sections`, then `pages`, then `blocks`. Move nonselected content into inert `x.recovery.json` (or a recovery resource when large), never leave conflicting arrays in canonical output. Preserve original values and diagnostic paths; if policy forbids preservation, report loss or fail. Report `validation.invalid-structure` |
| Invalid table grid | `columns`, spans | Clamp spans, add empty cells, report `validation.invalid-structure` |
| Feature used but missing from `features` | the document | Treat it as declared and report a warning |

Recovery MUST retain discarded modeled values in inert `x.recovery.json` or a resource, subject to security and size limits; report any inability to retain them. Readers SHOULD continue loading after applying the recovery rule, unless policy requires strict validation failure.

### 15.4 Unknown fields and schema profile

To satisfy forward compatibility:

- Before schema validation, parsers MUST reject duplicate JSON member names and invalid Unicode. Parsers MUST preserve unknown properties during load/save.
- Validators SHOULD use a permissive profile (`additionalProperties: true`) for runtime editing.
- A strict profile MAY be offered for CI/publishing, but it MUST treat unknown namespaced extension payloads and `x` content as valid.

### 15.5 Remote resources

- A server MUST NOT fetch a `url` resource during import, export or rendering unless the host enables it. When enabled, it fetches only `https` by default and MUST resolve the host first and refuse loopback, link-local, private (RFC 1918 and unique-local) and multicast addresses and cloud metadata endpoints. It MUST validate and pin the actual connection endpoint against the approved resolution, rejecting DNS rebinding and all non-global addresses. It MUST repeat the check after every redirect, follow at most 3 redirects, send no cookies or credentials, enforce a size limit (default 20 MiB) and a timeout (default 10 s), and accept only a response whose content type matches the declared media type.
- A blocked fetch is reported as `validation.remote-blocked`.
- Clients SHOULD NOT load remote images automatically in documents from untrusted sources, because the request tells the sender who opened the document. They show a placeholder with an action to load.

### 15.6 Import hardening

- **XML.** Parsers for DOCX and ODT parts and for XML inside `x` MUST disable DTD processing, external entities and XInclude, MUST have no network access, and MUST limit entity expansion.
- **ZIP packages** (DOCX, ODT and DJSON packages): enforce finite limits on entry count (default 10,000), total uncompressed size (default 512 MiB) and per-entry compression ratio (default 100:1). Reject traversal segments, absolute paths, backslashes, drive prefixes, symbolic links, duplicate normalized paths and case-fold collisions; enforce limits on actual streamed decompression.
- **Images:** limit pixel dimensions (default 100 megapixels) and decoded size before decoding; reject truncated or unknown formats.
- **PDF:** limit page and object counts; never run document JavaScript, launch actions or embedded files, and report them as `pdf.active-content-dropped`.
- **`x` payloads** are stored data. They are never executed or evaluated, and only the same-format exporter parses them, under the rules above.
- Every limit has a finite default and may be changed by the host. Exceeding one fails or truncates the import deterministically and emits `validation.limit-exceeded`.

## 16. Conformance classes

To make capability claims comparable, implementations SHOULD declare one or more conformance classes:

- `core-flow`: `layoutMode: flow`, blocks, inline marks/nodes, resources, v1 migration.
- `paged`: sections, page setup, headers/footers, notes, fields, styles/numbering.
- `review`: comments and tracked changes.
- `fixed-pdf`: `layoutMode: fixed`, page items, annotations, form fields.
- `roundtrip-preserving`: `x` passthrough, `modelHash` re-emission, and import/export reporting.
- `cjk-text`: `ruby` and `emphasis` marks, `format.eastAsian`, `settings.eastAsian`, East Asian font slots and numbering formats (section 5.4).

Additional classes: `accessibility` (section 19), `portable-package` (section 20). M1 model-only acceptance is a milestone gate, not a claim of `core-flow` conformance; M2 structural/semantic validation and M3 migration are required before such a claim.

A conforming class implementation MUST satisfy all MUST requirements in sections used by that class.

The first four classes correspond to the feature groups used in planning: `core-flow` is content, `paged` is layout, `review` is review, and `roundtrip-preserving` is advanced-object preservation. `fixed-pdf` and `cjk-text` are independent of them.

## 17. Glossary

- **Canonical model:** DJSON's normalized representation used across source formats.
- **Direct formatting:** Block `format` or run `marks` applied on content, not via `styleId`.
- **Fixed layout:** A document with `layoutMode: "fixed"` and positioned page items (`pages[]`).
- **Flow layout:** A document with `layoutMode: "flow"`, without page geometry in content.
- **Paged layout:** A flow document with section/page setup (`sections[]` with page metadata).
- **Fallback:** Renderable replacement content used when a type is unknown or not editable.
- **Opaque object:** A preserved but not fully modeled object (`type: "opaque"`).
- **Passthrough (`x`):** Format-specific payload preserved for same-format round-trip.
- **Round-trip:** Import to DJSON and export back while preserving modeled semantics and declared passthrough behavior.
- **Transitional v2 document:** A v2 document that still uses legacy `schema: "we-content"` for compatibility.
- **Ruby:** A phonetic or explanatory annotation set over or under East Asian text (furigana, pinyin, bopomofo).
- **Kinsoku:** East Asian line-breaking rules that keep certain characters off the start or end of a line.
- **Grapheme cluster:** A user-perceived character, which may consist of several code points.
- **Layout mode:** The document-level `layoutMode` value: `flow`, `paged` or `fixed`.

## 18. Revision history

| Specification revision | Date | Changes |
| --- | --- | --- |
| v0.1 | 18 Nov 2026 | First draft: model, blocks, styles, sections, review, resources, fixed layout, passthrough, format mappings. |
| v0.2 | 18 Nov 2026 | Schema name `djson` with legacy `we-content`; fidelity outcomes and `importReport`; security, limits and recovery rules; conformance classes; glossary. |
| v0.3 | 21 Nov 2026 | Top-level `layout` renamed `layoutMode` and table `format.layout` renamed `format.tableLayout`. `minor` field and versioning rules. East Asian text support (section 5.4: `ruby`, `emphasis`, `format.eastAsian`, font slots, numbering, mappings); vertical writing declared a non-goal. `exportReport`, report caps, severity guidance and more codes. `modelHash` defined (SHA-256 over RFC 8785). Table grid rule. Recovery rules for duplicate IDs, cycles and mode mismatch. `data:` exception for v1 images, `//` forbidden, SVG sanitizing. Remote resource and import hardening rules (sections 15.5, 15.6). Notes rule corrected. List depth and numbering precedence. "Tiers" renamed "outcomes". |
| r0.4 | 21 Nov 2026 | Architecture stabilization; typed identity, canonical content, editing, accessibility, packaging, validation and reference appendices. |

## 19. Accessibility

Structural validity is independent of accessibility conformance. Missing semantic information from imported documents MUST remain distinguishable from explicit declarations. Accessibility diagnostics do not invalidate an otherwise valid model. The `accessibility` profile checks the applicable requirements below; human evaluation of meaningful alternatives and reading order remains necessary and is not a claim of WCAG or PDF/UA compliance.

- Non-decorative image placements (including fixed images) MUST have nonempty meaningful `alt` for this profile. `decorative: true` explicitly excludes an image from reading order; missing alt is unknown, not decorative. A title is not a substitute. Importers preserve known alternatives without inventing them.
- `settings.defaultLanguage` is the content default, falling back to `meta.language`; a run `language` mark overrides it. If neither is present, language is unknown. The profile requires a valid BCP 47 default and valid overrides. Preserve bidi direction separately from language.
- Heading levels represent semantic hierarchy, not font size. Report skipped levels as review warnings. Links SHOULD have meaningful visible purpose; optional `accessibleName` supplements link text when needed. Content controls MAY carry `accessibleName` and `accessibleDescription`; the profile requires a meaningful name. Opaque objects require meaningful description or an accessible fallback.
- Table `rows[].header` remains a repeated visual header hint. `cells[].header` is semantic; `headerScope` MAY be `row`, `column`, `rowGroup`, `columnGroup` on semantic header cells. `headerIds` on data cells references header cell IDs in the same table. Explicit associations override inferred scope. The profile requires understandable associations for data tables; complex merged tables use explicit associations when scope is ambiguous. An optional `tableRole: "layout"` distinguishes non-data tables; default is `data`. Repeated visual headers alone do not establish semantic headers.
- Flow/paged logical order is the ordered section/block/inline traversal, not painting order. Floating objects are read at their owning logical position. Headers, footers, notes and comment bodies are separate stories; notes may be accessed at references. Fixed `readingOrder` is an optional positive integer rank on any meaningful item, unique per page; absence means unknown, partial ranks do not assert completeness. Artifact/decorative nodes are excluded. The profile requires complete ranks for meaningful fixed items and accessible alternatives where applicable. Untagged PDF order inferred from geometry MUST be reported as inferred, not source-authored.
- Exporters map semantics where supported: HTML alt/role/scope/headers/lang; DOCX image descriptions, header hints and language; ODT image descriptions, table headers and language; tagged PDF structure and alternative text. Report unsupported or approximate mappings using section 14; never claim a tagged or accessible export solely from the presence of these fields.

Stable diagnostic codes: `accessibility.alt-missing`, `accessibility.language-missing`, `accessibility.header-association`, `accessibility.reading-order`, `accessibility.name-missing`, `accessibility.heading-order`. Invalid references remain semantic validation errors regardless of profile.

## 20. Optional portable package

Working extension `.djsonz`; package format `djson-package`, integer package version 1, independent of document wire version. The package is a ZIP transport, not a Core model dependency. Required entries at root: `manifest.json`, `document.json` (UTF-8). Resource bytes reside under `resources/`. No executable entries. A portable package uses a manifest mapping canonical resource IDs to byte entries; it does not reinterpret transient foreign-import `source.kind: package`.

Manifest example is Appendix F. Required manifest fields: `schema`, `version`, `document` (descriptor with path, bytes, sha256), `resources` (map of resource ID to descriptor with path, mediaType, bytes, sha256). Digests are lowercase 64 hex SHA-256 over raw entry bytes; byte lengths are nonnegative integers. A packaged document retains ordinary resource descriptors; manifest bytes take precedence over external resolution for listed IDs. On unpack the host verifies bytes and resolves to inline or authorized storage sources without fetching original URLs. Packaged templates with external references are not supported by package v1: every resource MUST have a manifest entry, including fonts and opaque files; missing bytes or embedding rights cause packaging failure. Do not silently include credentials or private URLs; sanitize source descriptors to valid inline or host storage references as appropriate, and report changes. A package-local resource may use `source.kind: "portable"` with no path, valid only inside this transport; unpack MUST replace it before publishing standalone DJSON. Core need not accept portable sources.

Paths MUST be normalized relative ASCII slash-separated paths, no empty, dot or dot-dot segments, backslash, drive prefix, leading slash, control characters or case-fold duplicates. Resource paths MUST start with `resources/`; each descriptor resolves to exactly one entry. No unlisted files, duplicate entries or symlinks; unknown manifest properties are preserved or rejected if unsupported, never interpreted as commands. Verify lengths, digest and media policy before use. Apply §15.6 streaming limits and bound manifest size to 8 MiB. Do not extract to arbitrary filesystem paths. Manifest keys are serialized using RFC 8785 for deterministic output; ZIP bytes need not be identical. Package creation/extraction is transactional; failure MUST NOT publish partial results. Packaging is implemented in a separate DocumentPlatform layer; StorageService owns persistence and authorization. M4 delivery requires approval and negative security tests.

## 21. Editing and validation semantics

A content story is an independently ordered body (main section sequence, each header/footer, each note or comment, or fixed page). Owned nodes have one parent and cannot form cycles. Traversal follows declared child arrays in order, then auxiliary stories by stable key order; caches and fallbacks are included in identity validation but not counted twice as rendered content. References do not imply ownership. Empty paragraphs and sections are valid; cells require at least one paragraph (possibly empty). Container arrays must not be null. Unknown node children are not guessed; retain raw object and fallback. Copy operations atomically allocate fresh owned node IDs and remap internal references; external references remain only if valid and authorized. Move and format preserve IDs. Split keeps original ID on leading part, allocates trailing ID; merge retains leading ID and reconciles anchors; deletion resolves references or detaches comments, never silently removes unrelated records. Undo restores previous identities unless conflict requires explicit remapping. Editing offsets are Unicode code points, converted at UTF-16 boundaries; reject unpaired surrogates and prevent edits inside grapheme clusters (UAX 29). Do not normalize Unicode content implicitly. Collaboration transport and concurrent position mapping remain future work.

Validation has separate stages: bounded JSON parsing; structural validation against Draft 2020-12 schema (M2); semantic checks (IDs, typed references, cycles, table grid, bookmark pairs, numbering, security); capability/accessibility checks; optional resource-byte verification. Unknown extensions are preserved. Canonical writer never emits recovery-only shapes. Strict failures are distinct from lenient repairs; emit stable diagnostics and identify affected path. Schema-valid does not imply semantic-valid or supported. Tests record revision, profile, expected structural/semantic results, diagnostic codes and normalized output where applicable. M1 requires core model invariants and tests, not full wire validation. M2 delivers schema, serializer and JSON fixtures; M3 validates migration against real v1 corpus. Examples below are illustrative, not executed implementation evidence.

## Appendices

### A. Flow example

See `examples/flow.json` in the companion package. Includes nested lists, table, language and a bookmark.

### B. Migration before/after

See `examples/v1-before.json` and `examples/v2-after.json`. The pair illustrates the shorthand and alignment migration; verify against actual v1 repository fixtures in M3.

### C. Feature-by-format matrix

Design targets only, not verified implementation support. E = exact target where semantics align; N = normalized; P = preserved via same-format payload; L = potentially lossy; D = unavailable/dropped. Import/export direction and source variation may change the outcome; actual reports are authoritative.

| Feature | DJSON | WebEditor | DOCX | ODT | PDF | HTML | Markdown | Plain text |
|---|---|---|---|---|---|---|---|---|
| Text and headings | E | E | N | N | L | N | N | L |
| Nested lists | E | E | N | N | L | N | L | L |
| Merged tables | E | E | N | N | L | N | L | L |
| Styles/numbering | E | N | N | N | L | L | L | D |
| Images/alt | E | E | N | N | L | N | L | D |
| Comments/revisions | E | N | N | N | L | L | D | D |
| CJK ruby | E | N | N | N | L | N | L | L |
| Page setup | E | N | N | N | N | L | D | D |
| Fixed page geometry | E | N | L | L | N | L | D | D |
| Opaque source data | E | P | P | P | P | P | D | D |
| Logical reading order | E | E | N | N | L | N | L | L |

### D. Paged example

See `examples/paged.json` for two sections with an incoming page break.

### E. Fixed example

See `examples/fixed.json` for positioned text and reading order. Font resource resolution is host-dependent.

### F. Package example

See `examples/package-manifest.json` and the companion `example.djsonz`. The manifest verifies document and resource bytes; example only, not a security certification.

### G. Diagnostics

See `examples/diagnostic.json` for a missing resource diagnostic. Strict validation fails; lenient rendering retains a placeholder and reports the issue.

### H. Accessibility

The flow example includes language, header scope, explicit header associations and a decorative image. Missing alternatives are accessibility warnings, while a header reference to a nonexistent cell is a semantic error. See `examples/fixture-expectations.json` for proposed cases (M2 implementation pending).
