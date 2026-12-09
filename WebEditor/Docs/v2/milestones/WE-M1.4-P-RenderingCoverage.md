# WE-M1.4-P — Rendering coverage and content-security contract

**Status:** proposed at WE-M1.4-P.0 (2026-12-08) and **submitted for architectural review**. This is the positive rendering
coverage matrix and content-security policy the Playground renderer is required to satisfy. It is **not** implementation
authorization for WE-M1.4-P.1 through WE-M1.4-P.4, and no renderer described here exists yet. No accepted WE-M1.4 contract
is amended; the vocabularies consulted below are quoted from the accepted validator and transaction layers as written.
**Date:** 2026-12-08
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. Governing decisions: `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md`
AD-P01/AD-P06; `milestones/WE-M1.4-P-Architecture.md` §7; `milestones/WE-M1.4-P-InteractionContract.md` §5.

## 1. Rendering profile

A **limited flow-document renderer**. It projects the canonical snapshot into a disposable DOM tree for reading and for
interaction; it is not a layout engine. `WebEditor/EditorEngine/src/rendering/index.ts` and `src/layout/index.ts` remain
`DEFERRED` stubs pointing at WE-M1.6, and the Playground renderer lives **outside** the frozen engine bundle. Pagination,
fixed layout and production document layout are not implemented.

Rendering is a **total function over the snapshot**: every block and every inline in the canonical document has exactly one
projection outcome in the matrices below, so nothing is dropped from the DOM and nothing in the DOM is absent from the
document.

## 2. Block coverage matrix

The accepted block vocabulary is `KNOWN_BLOCK_TYPES` (`src/validation/validator.ts` line 849): `paragraph`, `heading`,
`list`, `blockquote`, `code`, `table`, `image`, `horizontalRule`, `pageBreak`, `group`, `opaque`. Extension block names
(`ext:`) are additionally possible and already carry the validator warning that "M1 does not render it".

| Block kind | Projection | Caret targets | Mutation authorization |
|---|---|---|---|
| `paragraph` | flow block element containing its inline projection | yes — full inline caret coverage | **yes** — the only text-bearing block `splitBlock` / `mergeBlocks` act on |
| `heading` | flow block element with a heading role, containing its inline projection | yes | **no** — text-bearing for selection and inspection, but `splitBlock` / `mergeBlocks` act on `paragraph` only; a split/merge intent here is refused `playground.intentUnsupported` |
| `code` | flow block element rendered as preformatted text | yes | **no** — same reason as `heading` |
| `blockquote` | read-only structural projection: a container element whose child blocks are each projected by this matrix | inherited from children | **no** — a valid *parent* for split/merge of contained paragraphs, but the blockquote itself is never split or merged |
| `group` | read-only structural projection, as `blockquote` | inherited from children | **no** — as above |
| `list` | read-only structural projection: list container plus projected list items | inherited from children | **no** — list authoring is excluded; `listFormat`-carrying paragraphs refuse with `transaction.resultInvalid` |
| `table` | read-only structural projection: table container plus projected rows, cells and their blocks | inherited from children | **no** — table authoring is excluded; `tableFormat`-carrying paragraphs refuse with `transaction.resultInvalid` |
| `image` (block placement) | safe placeholder (see §5) | **no** | **no** — image authoring is excluded |
| `horizontalRule` | safe decorative element, no text | **no** | **no** |
| `pageBreak` | safe non-rendering marker with an explicit visible affordance | **no** | **no** — pagination is excluded |
| `opaque` | safe placeholder carrying the authored kind label only (see §5) | **no** | **no** — preserved verbatim in the canonical snapshot |
| `ext:*` block | safe placeholder carrying the authored extension name label only | **no** | **no** — consistent with the validator's "M1 does not render it" position |

A block whose `type` is not in the accepted vocabulary is projected as the `opaque` placeholder row. A block carrying
`styleId`, `kind`, `name`, `hidden`, `protected`, `description`, `fallback`, `level` or `quoteStyle` is projected by its
kind; those attributes are **not** transferred to DOM attributes (see §7).

## 3. Inline coverage matrix

The accepted inline vocabulary is `KNOWN_INLINE_TYPES` (`src/validation/validator.ts` line 853): `text`, `lineBreak`,
`tab`, `image`, `noteRef`, `field`, `bookmark`, `symbol`, `math`, `contentControl`, `opaque`. `noteRef` is a
`DEFERRED_INLINE_TYPE`; `field`, `bookmark`, `symbol`, `math`, `contentControl` are `RESERVED_INLINE_TYPES`.

| Inline kind | Projection | Logical length | Caret target | Mutation authorization |
|---|---|---|---|---|
| `text` (non-empty) | DOM text node, value assigned as data (never parsed) | Unicode code points | yes, one per code point plus boundaries | **yes** — `insertText`, `replaceSelection`, `deleteSelection` |
| `text` (zero-length) | no DOM text node, or an empty text node that is never a caret target | 0 | **no** distinct target | n/a — contributes no editable content |
| `lineBreak` | a `<br>`-equivalent element that contributes no text characters | 1 | yes, exactly one | **no** — no command inserts or deletes a `lineBreak` directly; deletion of it happens only through `deleteSelection` where the accepted coverage permits |
| `tab` | a safe element carrying a single tab glyph affordance | 1 | yes, exactly one | **no** direct authoring; `keydown Tab` is authorized only where the coverage matrix permits a `tab` inline (InteractionContract §3.3) |
| `image` (inline placement) | safe placeholder (see §5) | 1 | yes, exactly one (the item boundary) | **no** — image authoring excluded |
| `field` | safe placeholder labelled `field` | 1 | yes, exactly one | **no** |
| `bookmark` | safe placeholder labelled `bookmark` | 1 | yes, exactly one | **no** |
| `symbol` | safe placeholder labelled `symbol` | 1 | yes, exactly one | **no** |
| `math` | safe placeholder labelled `math` | 1 | yes, exactly one | **no** |
| `contentControl` | safe placeholder labelled `contentControl` | 1 | yes, exactly one | **no** |
| `noteRef` | safe placeholder labelled `noteRef` | 1 | yes, exactly one | **no** — deferred inline type |
| `opaque` (inline) | safe placeholder labelled `opaque` | 1 | yes, exactly one | **no** — preserved verbatim |
| `ext:*` inline | safe placeholder labelled with the extension name | 1 | yes, exactly one | **no** |

The logical lengths above are the accepted AD-04 rules: `text` = Unicode code points, `lineBreak` = 1, supported atomic
non-text (`image`, `field`, `bookmark`, `tab`, `ext:`) = 1, opaque inline = 1, formatting mark = 0. The renderer must
project exactly one caret position per unit of logical length, which is what makes the bridge (InteractionContract §5)
total.

## 4. Mark rendering matrix

The accepted authorized mark kinds are the 14 in `AUTHORIZED_MARK_TYPES` (`src/transactions/markMutation.ts` line 188);
the 11 deferred kinds are in `DEFERRED_MARK_TYPES` (line 189). `KNOWN_MARK_TYPES` (validator line 863) has 25 entries.

| Mark kind | Rendered as | Source of the styling value |
|---|---|---|
| `bold` | semantic emphasis element with `font-weight` from the renderer's own fixed stylesheet | renderer stylesheet, never the document |
| `italic` | semantic emphasis element with `font-style` | renderer stylesheet |
| `underline` | semantic element with `text-decoration: underline` | renderer stylesheet |
| `strike` | semantic element with `text-decoration: line-through` | renderer stylesheet |
| `subscript` | `<sub>`-equivalent | renderer stylesheet |
| `superscript` | `<sup>`-equivalent | renderer stylesheet |
| `code` | monospace element | renderer stylesheet |
| `smallCaps` | `font-variant: small-caps` | renderer stylesheet |
| `allCaps` | `text-transform: uppercase` | renderer stylesheet |
| `hidden` | visually de-emphasized element that remains present and selectable | renderer stylesheet — the content stays in the projection so it can be inspected and preserved |
| `color` | one of a **fixed allow-list of named colour tokens** mapped to renderer colours | renderer stylesheet; the document's colour value is **not** written into a DOM `style` attribute (§7) |
| `highlight` | one of a **fixed allow-list of named highlight tokens** | renderer stylesheet |
| `link` | an anchor element **only** under the §6 URI policy; otherwise a plain text run plus a link affordance marker | document `href`, filtered |
| `style` | a class token from a **fixed allow-list of style tokens** | renderer stylesheet; the document `styleId` is not written into the DOM as an arbitrary class (§7) |
| `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`, `deletion`, `formatChange` | **not rendered as styling** — projected as unstyled text with an optional deferred-mark affordance | n/a — deferred mark kinds are not mutation-authorized and must not acquire a rendering path that implies they are |

`BARE_MARK_TYPES` (`bold`, `italic`, `code`, `smallCaps`, `allCaps`, `hidden`, `subscript`, `superscript`) carry no payload;
a payload attribute on one of them refuses with `transaction.markInvalid`, and the renderer must not invent a rendering for
such a payload.

## 5. Placeholder policy for unsupported and opaque content

| Rule | Statement |
|---|---|
| R-01 | Unsupported and opaque content is **preserved in the canonical snapshot**. The placeholder is a rendering affordance only; the underlying nodes are never removed, rewritten or replaced. |
| R-02 | A placeholder is built from **fixed template text plus a bounded, escaped label** derived from the authored `type` name. The label is assigned as text data, never as markup. |
| R-03 | A placeholder is **not** a caret target for block-level content, and contributes exactly one caret position for an unsupported **inline** (whose logical length is 1). |
| R-04 | A placeholder must not display authored attribute values, authored text content, authored `styleId`s, authored resource identifiers or authored extension payloads. Only the authored kind name is shown. |
| R-05 | Rendering support is not mutation authorization: the mutation column in §2/§3 is authoritative, and a construct with no caret target must reject every intent reaching it. |
| R-06 | A placeholder must be visually distinct from rendered content and must state that the content is preserved but not displayed, so a developer cannot mistake a placeholder for an empty block. |
| R-07 | Round-trip requirement: export after opening a document containing unsupported content must be byte-identical to the input. The placeholder must not participate in serialization in any way. |

## 6. Link and resource policy

| Rule | Statement |
|---|---|
| L-01 | A `link` mark's `href` is passed through a **scheme allow-list** before any anchor element is created. Authorized: `#`-fragment, and `https:`. Everything else — `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, `about:`, bare scheme-less values, and anything whose parse fails — is projected as plain text with a link affordance marker and no anchor. |
| L-02 | An anchor that is created carries `rel="noopener noreferrer"` and **no** `target` value taken from the document. The accepted `target` mark key is not transferred to a DOM `target` attribute. |
| L-03 | **No external resource loading is initiated merely because an imported document references a resource.** A document's `resources` registry may declare a `source` with `kind`, `data`, `href`, `storageId` or `path`; none of those may become an `<img src>`, a `background-image`, a `@font-face` or a `<link>`. Image placements render as placeholders (§2/§3). |
| L-04 | No `@import`, no stylesheet URL, no web-font fetch, no `fetch()` and no `XMLHttpRequest` may be issued on behalf of document content. |
| L-05 | Inline extension content (`ext:` names, `extension.xml` / `extension.json` / `extension.resourceId` payloads) is **never interpreted**. It is preserved verbatim in the snapshot and projected as a placeholder naming only the extension name. |
| L-06 | `title`, `alt`, `description` and `decorative` values from image placements are not written into DOM `title`/`alt` attributes as authored content; the placeholder shows a fixed label instead (§7). |

## 7. Safe DOM construction policy

| Rule | Statement |
|---|---|
| S-01 | All document content is treated as **untrusted**. |
| S-02 | Text is inserted with `document.createTextNode` / `node.textContent` / `Node.textContent` assignment. **`innerHTML` must never receive authored content.** `outerHTML`, `insertAdjacentHTML` and `document.write` are likewise prohibited for authored content. |
| S-03 | Attributes are set with `setAttribute` using values from the renderer's own fixed allow-lists, never from authored values. Where an authored value must be surfaced at all, it is surfaced as text data. |
| S-04 | No authored value is written into a `style` attribute or a `class` attribute. Styling comes from renderer-owned class tokens drawn from a fixed set (§4). |
| S-05 | No authored value is used as a CSS custom property, a `data-*` value that is later parsed, an element name, an attribute name, or a selector. |
| S-06 | The projection root carries a fixed, renderer-owned structure; authored block/inline names never become element names. |
| S-07 | Diagnostic display is itself untrusted-content handling: diagnostic records show **bounded, escaped** summaries (counts, kinds, addresses rendered through `addressText`, offsets) and never echo authored text. |
| S-08 | A document whose size exceeds the accepted import limits is refused at the existing canonical validation boundary; the Playground does not raise any limit and does not truncate-and-accept. |
| S-09 | Unexpected DOM mutations are detected by mutation observation and recovered by re-projection from the authoritative snapshot (InteractionContract §3.9). Recovery is not a security repair — it is the same canonical-authority rule as AD-P01. |

## 8. Opening a document

| Rule | Statement |
|---|---|
| O-01 | Opening a document uses the **existing canonical validation boundary** (`loadDocument` / `validateDocument`). No Playground-specific validation, no relaxed profile, no second validator. |
| O-02 | A refused import must not replace the current valid session document. The current snapshot, selection, projection and diagnostic state are unchanged, and the typed refusal is published. |
| O-03 | **No silent repair.** Invalid input is not normalized, defaulted, stripped or completed. The validator's diagnostics are surfaced as bounded summaries. |
| O-04 | Built-in sample documents are authored fixtures that must each pass the canonical boundary before the Playground ships, and must include at least one document exercising unsupported and opaque content so R-07 round-trip stability is exercised in the real host. |
| O-05 | Export writes the canonical serialization of the current owned snapshot (`serializeDocument`) — never a DOM-derived document. Import → export with no edit must be byte-stable. |

## 9. Rendering invariants the renderer must maintain

| # | Invariant |
|---|---|
| I-01 | Total projection: every block and inline in the snapshot has exactly one projection outcome in §2/§3/§5. |
| I-02 | Caret-position parity: the number of caret positions the projection exposes for a container equals that container's logical length + 1 (paragraph-level), matching the accepted logical lengths in §3. |
| I-03 | No synthetic characters: the projection introduces no newline, tab or space characters that are not present as canonical inline nodes. Canonical text never contains a newline (refusal fixture `refuse-text-newline.json`). |
| I-04 | Deterministic projection: rendering the same snapshot twice produces structurally identical DOM with identical caret-position tables. |
| I-05 | Snapshot binding: the projection root records the owned snapshot identity and generation it was built from; the bridge refuses to resolve against a mismatch. |
| I-06 | No document mutation: the renderer is read-only with respect to the snapshot; it may not call any transaction entry point. |
| I-07 | Bounded retention: the renderer retains no snapshot other than the one it projected, and its index tables are rebuilt rather than accumulated. |

## 10. Explicit exclusions

No pagination. No fixed layout. No production document layout. No page or column breaks in the projection flow. No
rendering of tables or images as authored content. No rich HTML clipboard rendering. No extension payload interpretation.
No external resource loading. No font resolution or substitution. No print stylesheet. No zoom, scroll or viewport
virtualization behaviour beyond what the browser provides natively. No incremental layout caching or index redesign.
