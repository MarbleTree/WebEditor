# WebEditor Document JSON Specification (Current)

This document describes the **current** JSON format produced by `wwwroot/js/editor/serialization.js` (`buildDocumentModel`) and consumed by the Blazor app.

## 1. Top-level structure

```json
{
  "schema": "we-content",
  "version": 1,
  "meta": {
	"title": "Article title",
	"language": "en-US",
	"documentWidthPercent": 100
  },
  "blocks": []
}
```

### Fields

- `schema` (`string`): currently always `"we-content"`.
- `version` (`number`): currently always `1`.
- `meta` (`object`)
  - `title` (`string`): taken from first `<h1>` text in editor, fallback `"Untitled"`.
  - `language` (`string`): browser `navigator.language`, fallback `"en-US"`.
  - `documentWidthPercent` (`number`, optional): document content width as a percentage of the editor/preview box (`60`, `80`, or `100`).
  - `documentWidthPx` (`number`, optional): explicit document content width in pixels when the Pixel width option is used.
- `blocks` (`array`): ordered content blocks.

## 2. Block model

Each block has:

- `id` (`string`): generated as `b1`, `b2`, ...
- `type` (`string`): one of `heading`, `paragraph`, `blockquote`, `code`, `list`, `table`, `attachment`
- `align` (`string|null`, optional): text alignment when present. Supported values: `left`, `center`, `right`, `justify`.

Additional fields depend on block `type`.

### 2.1 Heading block

```json
{
  "id": "b1",
  "type": "heading",
  "level": 1,
	"blockAlign": "center",
  "blockWidth": 620,
  "content": [ /* runs */ ]
}
```

- `level` (`number`): produced from HTML tag (`H1`/`H2`/`H3` currently).
- `blockAlign` (`string`, optional): heading block alignment (`left`, `center`, `right`).
- `blockWidth` (`number`, optional): heading block width in px when resized.
- `content` (`array<run>`)

### 2.2 Paragraph block

```json
{
  "id": "b2",
  "type": "paragraph",
  "align": "center",
	"blockAlign": "left",
  "blockWidth": 640,
  "content": [ /* runs */ ]
}
```

- `content` (`array<run>`)
- `blockAlign` (`string`, optional): paragraph block alignment (`left`, `center`, `right`).
- `blockWidth` (`number`, optional): paragraph block width in px when resized.

### 2.3 Blockquote block

```json
{
  "id": "b3",
  "type": "blockquote",
	"blockAlign": "right",
	"quoteStyle": "accent",
	"quoteCitation": "Ada Lovelace",
  "blockWidth": 520,
  "content": [ /* runs */ ]
}
```

- `content` (`array<run>`)
- `blockAlign` (`string`, optional): blockquote alignment (`left`, `center`, `right`).
- `blockWidth` (`number`, optional): blockquote width in px when resized.
- `quoteStyle` (`string`, optional): visual quote preset (`classic`, `soft`, `accent`).
- `quoteCitation` (`string`, optional): citation/source text rendered as a quote footer row.

### 2.4 List block

```json
{
  "id": "b4",
  "type": "list",
  "ordered": false,
  "items": [
	[ /* runs for LI #1 */ ],
	[ /* runs for LI #2 */ ]
  ]
}
```

- `ordered` (`boolean`): `true` for `<ol>`, `false` for `<ul>`
- `items` (`array<array<run>>`): each list item is an array of runs.

### 2.5 Table block

```json
{
  "id": "b5",
  "type": "table",
	"tableWidth": 640,
	"cellPadding": 6,
  "cellBorderWidth": 1,
  "cellBorderColor": "rgb(204, 204, 204)",
  "columnWidths": [220, 420],
  "rowHeights": [42, 36],
	"cellMeta": [
	[
	  { "isHeader": true, "colSpan": 2 },
	  null
	],
	[
	  null,
	  { "rowSpan": 2 }
	]
  ],
	"cellStyles": [
	[
	  { "backgroundColor": "#fef3c7", "verticalAlign": "middle" },
	  null
	],
	[
	  null,
	  { "verticalAlign": "bottom" }
	]
  ],
  "rows": [
    [
      [ { "text": "R1C1" } ],
      [ { "text": "R1C2" } ]
    ],
    [
      [ { "text": "R2C1" } ],
      [ { "text": "R2C2" } ]
    ]
  ]
}
```

- `rows` (`array<array<array<run>>>`): table rows -> cells -> inline runs.
- `tableWidth` (`number`, optional): explicit table width in px when user resizes table border.
- `cellPadding` (`number`, optional): shared cell padding in px from the table cell style preset.
- `cellBorderWidth` (`number`, optional): shared border width in px from the table cell style preset.
- `cellBorderColor` (`string`, optional): shared border color from the table cell style preset.
- `columnWidths` (`array<number>`, optional): per-column pixel widths when user resizes vertical cell borders.
- `rowHeights` (`array<number>`, optional): per-row pixel heights when user resizes horizontal cell borders.
- `cellMeta` (`array<array<object|null>>`, optional): per-cell structural metadata aligned with `rows` indexes.
  - `colSpan` (`number`, optional): colspan value for merged cells.
  - `rowSpan` (`number`, optional): rowspan value for merged cells.
  - `isHeader` (`boolean`, optional): when `true`, preview renders `<th>`.
- `cellStyles` (`array<array<object|null>>`, optional): per-cell visual style metadata aligned with `rows` indexes.
  - `backgroundColor` (`string`, optional): CSS color used for cell background.
  - `verticalAlign` (`string`, optional): one of `middle` or `bottom` (`top` is treated as default).

### 2.6 Code block

```json
{
  "id": "b6",
  "type": "code",
  "blockAlign": "center",
	"showLineNumbers": true,
  "codeWidth": 760,
  "codeHeight": 220,
  "content": [
	{ "text": "const value = 1;\nconsole.log(value);" }
  ]
}
```

- `content` (`array<run>`): serialized code text runs. New lines are represented by `"\n"` within run text.
- `blockAlign` (`string`, optional): code block container alignment (`left`, `center`, `right`).
- `showLineNumbers` (`boolean`, optional): whether the code block line-number gutter is shown.
- `codeWidth` (`number`, optional): explicit code block width in px when resized horizontally.
- `codeHeight` (`number`, optional): explicit minimum code block height in px when resized vertically.

### 2.7 Attachment block

```json
{
  "id": "b5",
  "type": "attachment",
  "attachmentId": "optional-id-or-null",
  "src": "https://...",
	"alt": "image alt text",
  "imageWidthPercent": 50,
  "imageDisplay": "medium"
}
```

- `attachmentId` (`string|null`): from `data-attachment-id`
- `src` (`string|null`): from `<img src>` (URL or inline `data:image/...;base64,...`)
- `alt` (`string`): from `<img alt>`, fallback empty string
- `imageWidthPercent` (`number`, optional): explicit image width in percent.
- `imageDisplay` (`string`, optional): display option (`inline`, `small`, `medium`, `large`, `full`).

Notes:
- Uploaded images are serialized into JSON as attachment blocks.
- Inline base64 data URLs are supported for small files. The default inline limit is 50 KiB (51,200 bytes).
- In Add Article, larger images are uploaded to StorageService. `attachmentId` is the storage object GUID, `src` is the WebEditor download path, and the article's `attachments` array contains the distinct storage IDs referenced by the document. The preview resolves stored images by ID; inline and hosted images still use `src`.
- Storage uploads require a configured tenant and existing attachment folder. The storage tenant must match the ArticleService tenant. See the README for configuration and supported image types.
- Editors without storage uploads enabled prompt for a hosted image URL instead.
- The inline limit is configurable through `InlineImageMaxBytes` / `data-inline-image-max-bytes`.
- JSON sync to .NET is bounded by `data-dotnet-sync-max-bytes` (default `256 KB`); saving is blocked if the current document exceeds it.

## 3. Inline run model

Run shape:

```json
{
  "text": "Hello",
  "marks": ["bold", "italic", { "type": "link", "href": "https://example.com" }]
}
```

- `text` (`string`): text content.
- `marks` (`array`, optional): inline formatting.

### Supported marks

- `"bold"`
- `"italic"`
- `"underline"`
- Link object:

```json
{ "type": "link", "href": "https://example.com" }
```

On the .NET side, marks deserialize to `DocumentMark` (`Type`, `Href`) through a custom converter: a bare string becomes a simple mark and an object becomes `{ type, href }`. The JSON shape above is unchanged when serialized. Unknown mark types and shapes are tolerated and ignored when rendering; link `href` values are sanitized before rendering.

### Line breaks

`<br>` is emitted as a run with `"text": "\n"`.

## 4. Mapping from HTML/editor to JSON (current)

- `H1/H2/H3` -> `heading`
- `P` -> `paragraph`
- `BLOCKQUOTE` -> `blockquote`
- `UL/OL` -> `list`
- `TABLE` -> `table`
- `PRE` / `CODE` -> `code`
- `IMG` -> `attachment`
- Block `align` comes from element `style.textAlign` (when set).
- Plain text nodes (non-empty) at root -> `paragraph`
- Unknown element tags currently fall back to `paragraph` with extracted runs.

## 5. Full example

```json
{
  "schema": "we-content",
  "version": 1,
  "meta": {
	"title": "My Article",
	"language": "en-US"
  },
  "blocks": [
	{
	  "id": "b1",
	  "type": "heading",
	  "level": 1,
	  "content": [
		{ "text": "My Article" }
	  ]
	},
	{
	  "id": "b2",
	  "type": "paragraph",
	  "content": [
		{ "text": "This is ", "marks": ["italic"] },
		{ "text": "WebEditor", "marks": ["bold"] },
		{ "text": " content." }
	  ]
	},
	{
	  "id": "b3",
	  "type": "list",
	  "ordered": true,
	  "items": [
		[{ "text": "First" }],
		[{ "text": "Second", "marks": [{ "type": "link", "href": "https://example.com" }] }]
	  ]
	}
  ]
}
```

## 6. Notes for integration

- JSON producer currently uses **camelCase** field names.
- C# models use PascalCase and are deserialized with case-insensitive options in UI paths.
- Toolbar alignment commands map to `justifyLeft`, `justifyCenter`, `justifyRight`, `justifyFull`; persisted JSON values are `left`, `center`, `right`, `justify`.
- For future versioning, treat `schema` + `version` as compatibility keys.
