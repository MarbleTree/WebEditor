# WE-M1.4-P — Rendering coverage and content-security contract

**Status:** **accepted** at WE-M1.4-P.0 architectural review (revision 1.1, 2026-12-08) with the amendment recorded in
§11. This is the positive rendering coverage matrix and content-security policy the Playground renderer is required to satisfy;
it is **not** implementation authorization for WE-M1.4-P.2 through WE-M1.4-P.4, nor for WE-M1.5 or WE-M1.6. The P.1 renderer
implements the positive profile in §2/§3/§4 and the placeholder policy in §5; the mutation columns remain future checkpoints.
No accepted WE-M1.4 contract is amended; the vocabularies consulted below are quoted from the accepted validator and transaction
layers as written.
**Date:** 2026-12-08
**Revision:** 1.10 (1.0 was the P.0 proposal; 1.1 records the accepted disposition and amendment; 1.2 records the P.1 renderer in §12; 1.3 records the WE-M1.4-P.1-R1 accounting correction in §13; 1.4 records the WE-M1.4-P.2-CP0 module-ownership record in §14; 1.5 records the WE-M1.4-P.2b projection-ownership record in §15; 1.6 records the WE-M1.4-P.2b-R1 projection-integrity record in §16; 1.7 records the WE-M1.4-P.2c-CP0 integrity-mechanism record in §17; 1.8 records the WE-M1.4-P.2c interaction-coverage record in §18, which makes §17's planned interaction column actual; **1.9 records the WE-M1.4-P.2c-R1 rendering record in §19, which resolves L-P2c-05 and amends §17's observation row; 1.10 records the WE-M1.4-P.3 rendering record in §20**)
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

## 11. P.0 architectural disposition and normative amendment (accepted, 2026-12-08)

**Q-P08 — approved as the limited flow rendering profile.** The positive profile is: paragraphs, headings, code blocks, text
runs, line breaks and tabs. Blockquotes, groups, lists and tables are projected **read-only**. Unsupported content uses safe
placeholders. Critically, the architect requires that mutation authorization be reconciled **separately for every command family
and container type** against the accepted WE-M1.4 command coverage: the §2/§3 mutation columns are not a consequence of the
rendering columns, and a construct that renders is not thereby authorized for mutation. Rendering authorization never implies
mutation authorization.

**F06 — rendering security reconciliation.** The following supersede or tighten §4 and §6 as written:

| # | Rule |
|---|---|
| F06.1 | **Links are inert visual affordances for the whole Playground milestone.** §6 `L-01`/`L-02` are superseded: no anchor
navigation behaviour is created at all, so no normal editing interaction can navigate through an authored link. The scheme
allow-list in `L-01` is retained only to classify a link for *presentation* (affordance vs plain text); it no longer gates the
creation of a navigable anchor, because no navigable anchor is created. |
| F06.2 | **Accepted colour and style token mapping is a fixed renderer-owned table.** A `color` or `highlight` mark's value is
looked up in an allow-list of named tokens; a `style` mark's `styleId` is looked up in an allow-list of style tokens. An
**unsupported value falls back to the unstyled projection** plus an affordance, and is never written into a DOM `style` attribute
or an arbitrary class name. This is the §4 `color`/`highlight`/`style` rows made explicit. |
| F06.3 | **Hidden text is an inspection policy, not a deletion policy.** A `hidden` mark is projected so the content remains
present, selectable and inspectable, and the presentation must make clear that the de-emphasis is a presentation affordance. The
canonical `hidden` mark is unchanged by projection. |
| F06.4 | **Presentation-only labels are distinguished from canonical content.** Placeholder text, affordance markers, structural
projection captions and inspector chrome are renderer-owned labels. They must be visually and structurally distinguishable from
projected canonical content, must never be reachable as caret targets, and must never be mistaken for document text (this
sharpens `R-04` and `R-06`). |
| F06.5 | **Canonical byte stability is scoped to canonical serialized input.** The `R-07` round-trip requirement means: serializing
the current owned snapshot and re-importing it yields identical bytes. It does **not** claim that arbitrary original JSON whitespace
or formatting is preserved — an import whose input is non-canonical whitespace is not expected to export back to that input. Tests
must compare against the canonical serialization of the input, not against the raw uploaded bytes. |

## 12. P.1 renderer implementation record (2026-12-08)

`browser/src/renderer.ts` implements the approved positive profile against the public snapshot query surface. It reads the
snapshot; it never writes to it, and no parallel document model exists.

| Area | What P.1 does |
|---|---|
| Structure | Paragraphs, headings, code blocks, blockquotes, lists, tables, groups, horizontal rules and page breaks are projected through `coverage.ts` tables. Containers that are projected read-only are labelled as such by the renderer, so a developer cannot mistake a rendered table for an editable one. |
| Text | Text runs, line breaks and tabs are projected as elements, never as characters. An empty paragraph becomes an empty block rather than being omitted, which is what keeps logical position counting honest. |
| Formatting | Colour and highlight values are looked up in a renderer-owned token table keyed on the mark's `ColorValue`, and the resulting class name is the renderer's own prefixed name. An unmapped value falls back to the unstyled projection (F06.2). |
| Links | A link mark produces an inert affordance element with **no `href` at all**, so F06.1 is satisfied structurally rather than by removing behaviour. The e2e suite asserts `{anchors: 0, withHref: 0}` inside the stage. |
| Unsupported and opaque content | A fixed placeholder label bounded by `maxLabelChars`, carrying the kind or extension name and never the authored payload (R-04). The canonical content remains in the snapshot and is reachable through the inspector. |
| Security | All text reaches the DOM through `createTextNode`; no authored value is ever assigned to `innerHTML`. The hostile-content sample's `<script>`/`<img onerror>`/`</p><p>injected` text produces text nodes only, asserted at element and attribute level rather than by an `outerHTML` substring check. |
| Resources | Nothing in the renderer can load a resource: no `img`, no `link`, no `fetch`. The e2e suite asserts zero external requests while opening a document that references resources, with `blob:` excluded because the Playground's own download uses it. |
| Gates | F07.2/F07.3 are checked **before** projection work, and a refusal is atomic: at P.1 by rollback (D-P01-07), at R1 by prepare-then-commit (**F03**), so the previous projection root and DOM handles are never disturbed in the first place (§13). |

Three defects in the first draft of the renderer were found by the unit tests written against the real API, and fixed in
production code rather than papered over in the tests: colour tokens were keyed on the wrong member of `ColorValue`; the class
names the renderer emitted did not match the stylesheet's prefix; and `refused()` did not record the refusal in `lastOutcome()`,
so a refused render left a stale outcome visible. The third is the reason `lastOutcome()` now has an explicit test.

## 13. WE-M1.4-P.1-R1 rendering accounting record (2026-12-09)

The approved positive profile in §2–§6 and the placeholder policy in §5 are **unchanged** — R1 renders exactly what P.1 rendered.
What R1 corrects is **how the renderer's resource use is bounded and reported**, because P.1 applied its structural bound *after*
materializing an unbounded traversal (`snapshot.walk({ maxNodes: null })`) and reported one number where four different quantities
were being conflated.

### 13.1 The four accounting domains

A projection result now reports these separately, and they are deliberately **not** interchangeable:

| Domain | What it counts | Why it is separate |
|---|---|---|
| Structural occurrences | The structural nodes the traversal visited — the quantity `Snapshot.structuralNodeCount()` and the bounded `walk` bound apply to. | It is the engine-facing quantity; it is usually **smaller** than the DOM cost of the same document. |
| Generated DOM nodes | Every node the renderer created: structural elements, inline wrappers, text nodes, empty-paragraph caret affordances, table auxiliary elements (`caption`, `thead`, `tbody`, `th`), placeholder elements and placeholder text. | This is the quantity the presentation allowance is meant to limit, and it is the one P.1 under-counted. |
| Projected text units | Code units of text the renderer placed into text nodes. | Text volume grows independently of node count and is what the payload and inspector bounds protect. |
| Derived index entries | Offset-map and coverage-table entries the renderer keeps for its own use. | These are transient presentation state, permitted by AD-P01, but they still cost memory and must be bounded. |

### 13.2 Charge before allocate

The renderer now **reserves** a node's cost before creating it. The build loop only *predicts* whether the next structural element
fits (`fits(elementNodes)`, where an element costs 1 node for a label-less projection and 2 for a labelled one); the actual
reservation happens inside `tag()` and `textNode()`, so the code that allocates is the code that charges. A refusal therefore
means "this allocation would have exceeded the allowance", not "we built too much and noticed". The traversal itself is bounded
first: a `structuralNodeCount()` pre-check, then `walk({ maxNodes: allowance + 1 })`, with `ok:false`, `truncated:true` and an
over-allowance count each producing a refusal rather than a partial presentation.

### 13.3 The closed node ledger

Every reservation names one of the ledger's categories, and the renderer **verifies its own ledger against the nodes it actually
built on every projection**, refusing with `projectionStale` if they disagree. This is what caught a real double-charge defect during
R1: the build loop charged a structural element and `tag()` charged it again, and a placeholder was charged 3 but built 2 — a
mismatch of 33 nodes built against 39 accounted on a fixture document. The ledger is not a diagnostic convenience; it is the
mechanism that keeps the four domains honest, and the exact-boundary and boundary-plus-one tests in `browser/tests/renderer.test.ts`
include documents where the structural occurrence count and the generated DOM node count **differ**, which is the case a single
number would hide.

### 13.4 Recorded limitation

`inlineContentOf` still materializes an inline subtree's content before its node cost is known, so the inline projection is the
one place where an over-allowance is discovered after a bounded intermediate exists rather than before it. The accepted public
query surface cannot express a narrower bound than the whole inline subtree, and per the R1 directive the **limitation is reported
rather than worked around**: no private engine dependency and no new engine API were introduced. The inline cost is still charged
and still refused atomically, and the intermediate is released on refusal, so the bound holds — what is not yet achieved is
*pre-materialization* prediction for inline content. This is carried as a limitation in `WE-M1.4-P.1-R1-Completion.md` §9.

Rendering support remains **presentation only**: none of this authorizes mutation of any projected kind, and the mutation columns
of §6 remain future checkpoints.

## 14. WE-M1.4-P.2-CP0 rendering record (2026-12-09)

CP0 changed **no rendering rule**. The block, inline and mark matrices in §2–§4, the placeholder policy in §5, the safe DOM
construction policy in §7 and the invariants in §9 are exactly as R1 recorded them, and no projected kind gained or lost support.
What CP0 changed is **where the renderer lives**:

| Aspect | CP0 status |
|---|---|
| Coverage matrix | **Unchanged.** No kind was added, removed or re-classified, and the read-only structural projections and placeholders are byte-identical in behaviour. |
| Accounting domains | **Unchanged.** The four domains of §13.1 and the closed node ledger of §13.3 are untouched; the renderer's own test file is not modified by CP0. |
| Charge-before-allocate | **Unchanged**, including the §13.4 limitation: `inlineContentOf` still materializes an inline subtree's content before its node cost is known. CP0 neither resolved nor widened it, and no private engine dependency or new engine API was introduced. |
| Module ownership | **Changed.** `FlowRenderer`, its stylesheet and its coverage constants are exported from the shared browser module and *imported* by the Playground artifact instead of being compiled into it. The renderer is therefore a single definition per resolved module identity, and the Playground artifact no longer contains a second copy of it. |
| Stylesheet guard | **Unchanged, and clarified as evidence.** `installStylesheet()` is guarded per **document**, not per module instance, so the presence of the renderer stylesheet proves nothing about how many copies of the browser module were loaded. Single-instance proof is the served-artifact and prototype-patch observation recorded in `WE-M1.4-P.2-CP0-Completion.md`, never a stylesheet check. |

The mutation columns of §6 remain future checkpoints, and CP0 introduced no interaction that could mutate any of them.

## 15. WE-M1.4-P.2b projection-ownership record (2026-12-10)

P.2b changed **no coverage rule**. The block, inline and mark matrices in §2–§4, the placeholder policy in §5, the safe DOM
construction policy in §7 and the invariants in §9 are exactly as CP0 recorded them, and **no projected kind gained or lost
support**. What P.2b added is the presentation affordance the coverage matrix already anticipated, and the ownership metadata the
bridge needs.

| Aspect | P.2b status |
|---|---|
| Coverage matrix | **Unchanged.** No kind was added, removed or re-classified. Unsupported and opaque content is still preserved canonically and projected as a bounded placeholder, and a placeholder still offers no addressable interior. |
| Empty-block projection | **Changed as approved (CC-12).** A supported empty flow block now projects one caret affordance standing for logical offset zero: `span.we-caret`, `data-we-role="caret-affordance"`, `aria-hidden="true"`, empty, and the block's `textContent` is still the empty string. No authored placeholder character is introduced and the canonical document is never repaired to make rendering easier. |
| Node ledger | **Populated, not extended.** `caret-affordance` was already a category of the §13.3 closed ledger, reserved and measured at zero from R1 precisely because an empty paragraph is a supported caret target; P.2b is the milestone that makes that measurement non-zero. The renderer still verifies its ledger against the nodes it actually built on every projection, and the exact-boundary and boundary-plus-one tests still include documents whose structural count and DOM count differ. |
| Node accounting | **Affordances are charged.** The affordance is reserved against `maxProjectedNodes` before allocation like every other node, which is why two inherited `maxProjectedNodes: 3` fixtures in `browser/tests/session.test.ts` became `4`: the empty document's paragraph now projects one more node. No ceiling, default or refusal semantics moved. |
| Provenance | **New, and issued only during authorized rendering.** Every addressable node the renderer creates is stamped in a per-generation `WeakMap` with kind (`container` \| `run` \| `affordance` \| `presentation`), canonical container key and `SnapshotAddress`, canonical occurrence or inline identity, snapshot identity and projection generation. Non-addressable nodes receive a stamped non-addressable default, so "unstamped" and "stamped but not addressable" remain distinguishable. Stamping happens where nodes are created, never by inspecting DOM content afterwards. |
| Addressable coverage | **Equals the approved matrix.** Addressable kinds are flow container elements, run text nodes and their wrappers, and the caret affordance. Placeholders, atomic inline items (line break, tab, image, formula, page break), read-only structural projections' interiors and zero-length authored runs are stamped **non-addressable** and carry their refusal reason, so the bridge can say *why* a click there has no coordinate rather than mapping it to the nearest supported point. |
| §13.4 limitation | **Unchanged.** `inlineContentOf` still materializes an inline subtree's content before its node cost is known. P.2b neither resolved nor widened it, and introduced no private engine dependency and no new engine API. |
| Release | **Generation-scoped.** Provenance maps, the addressable-node list and the container handles belong to one projection generation and are dropped when that generation is superseded or the session is disposed, so classifying a stale node never retains a superseded projection. |

Rendering support remains **presentation only**: none of this authorizes mutation of any projected kind, and the mutation
columns of §6 remain future checkpoints. P.2b introduced no interaction that could mutate any of them — the bridge reads
coordinates and produces nothing.

## 16. WE-M1.4-P.2b-R1 projection-integrity record (2026-12-10)

R1 changed **no coverage rule** either. The matrices in §2–§4, the placeholder policy in §5, the safe DOM construction policy
in §7 and the invariants in §9 are exactly as §15 recorded them, and the provenance mechanism §15 describes is **accepted
unchanged**. R1 addresses the gap that mechanism left open: a stamp proves which canonical occurrence *created* a node, not
that the node is still **where that occurrence projected it**.

| Aspect | R1 status |
|---|---|
| Coverage matrix | **Unchanged.** No kind gained or lost support, and no addressable kind became mutable. |
| Provenance | **Accepted, and now supplemented rather than replaced.** The §15 `WeakMap` stamp remains the only accepted ownership proof, and DOM attributes, class names, root containment and caller-supplied metadata remain refused. What R1 adds is a **bounded integrity check** on the relevant projected path in both conversion directions, so a stamped node that has been moved, reordered, replaced, detached or emptied is no longer usable for coordinate conversion. |
| Integrity checks | **New, bounded and charged.** Active projection generation; actual renderer-issued node identity; expected container key and `SnapshotAddress`; expected inline occurrence; expected parent and wrapper relationship; child-slot identity and ordering against the indexed table; text-node coordinate consistency against the node's **current** content; caret-affordance structure; and validity of the returned DOM offset. Each check is charged against the conversion allowance, and the text-consistency scan reserves one unit per UTF-16 code unit before reading. |
| Divergence | **Refused as `projectionStale`.** A refused divergence never reconstructs canonical content from the DOM, never mutates the canonical snapshot, and never relocates the coordinate. Budget exhaustion detected *inside* an integrity check is reported as `oversizeProjection`, never as damage. |
| Text divergence | **Detected without a retained duplicate model.** Each run record carries transient digests of the text it was built from (UTF-16 length plus two 32-bit rolling digests), so a shortened node, a same-length replacement and a changed surrogate-pair distribution are all caught. The node's current text is read transiently and never retained as a second authored-text model. |
| Empty affordance | **Structure verified.** Inserting a child into the caret affordance, moving it, or re-parenting it is refused; the affordance remains presentation-only and the paragraph's authored content remains empty. |
| Integrity scope | **Relevant path only — a recorded limitation.** Unrelated DOM damage inside the live root may go unnoticed, because scanning the whole projection on every conversion would cost more than the allowance it protects. Recorded as L-R1-01 in `WE-M1.4-P.2b-R1-Completion.md` §13, not presented as a guarantee. |
| Asynchronous observation | **Not implemented.** A mutation-observer or generation-invalidation strategy remains a candidate for a later checkpoint; R1 does not rely on one, and no synchronous conversion path is left unprotected by an asynchronous observer that has not yet fired. |
| Interaction recovery | **Out of scope for R1.** No automatic interaction recovery, native selection restoration or editing handler was introduced; those remain P.2c and P.3 obligations. |

The rendering contract's central claim is unchanged and now better protected: the DOM is a **presentation projection** whose
content is derived from the canonical snapshot, and nothing in the Playground is permitted to turn DOM state back into
canonical state. R1 authorizes no P.2c, P.3, P.4, WE-M1.5 or WE-M1.6 work.

## 17. WE-M1.4-P.2c-CP0 integrity-mechanism record (2026-12-11)

CP0 changed **no coverage rule**. The matrices in §2–§4, the placeholder policy in §5, the safe DOM construction policy in
§7 and the invariants in §9 are exactly as §16 recorded them. CP0 replaces two of the *mechanisms* §16 described, and supersedes
three of its rows.

| §16 row | CP0 disposition |
|---|---|
| Text divergence (transient digests) | **Superseded.** Digests are removed. Text integrity is a deterministic comparison of the projected text node's `data` against the authoritative canonical text re-read through `Snapshot.inlineContentOf`, reserved before it is performed, with the canonical read charged as a delegated engine call. Same-length replacement, shortening, surrogate-pair redistribution **and** a change that alters the Unicode coordinate mapping are all detected, and the collision that the retired scheme missed is a regression test. |
| Asynchronous observation (not implemented) | **Superseded.** A `MutationObserver` scoped to the projection root is attached after the index is built and is **drained synchronously** (`takeRecords()`) before coordinate-sensitive operations and before each success return. A non-empty drain sets a sticky, generation-qualified invalidation flag; the observer is stopped for the duration of an authorized replacement render, which is what distinguishes authorized rendering from unexpected DOM change without relying on callback delivery. |
| Integrity scope (relevant path only) | **Narrowed, not removed.** The drain detects damage anywhere in the projection root, so relocation anywhere is now refused conservatively; the *per-node* structural checks remain relevant-path checks. The observer does not see changes to the projection root's own parent list, which stays covered by the accepted attachment and ownership checks. |
| Provenance | **Unchanged, and explicitly insufficient on its own.** A renderer-issued stamp is still the only accepted ownership proof, and CP0 records that provenance is **not** proof of current structural location: a stamped node can be stamped and relocated. |
| Coverage matrix | **Unchanged.** No kind gained or lost support; no addressable kind became mutable. |
| Interaction recovery | **Still out of scope.** CP0 adds no selection controller, no capture or restoration, no `selectionchange` listener, no pointer or keyboard handlers. |

**Planned interaction dimension (not yet normative at §17).** `WE-M1.4-P.2c-ImplementationPlan.md` §8 proposes an interaction column
over the existing structural matrix — capture / restore / navigate per projection kind — so that every accepted kind has an
explicit verdict rather than an inferred one. It is recorded there as **planned**; **§18 makes it actual**, and the plan's
proposed column is superseded by the measured verdicts below.

**Authorization at §17.** WE-M1.4-P.2c-CP0 corrections and planning are authorized; the P.2c implementation is not. P.3, P.4,
WE-M1.5 and WE-M1.6 remain unauthorized. *(Superseded by §18.)*

---

## 18. WE-M1.4-P.2c interaction-coverage record (2026-12-12)

P.2c changes **no coverage rule and no projection shape**. The matrices in §2–§4, the placeholder policy in §5, the safe
DOM construction policy in §7 and the invariants in §9 are exactly as §16 recorded them, and **PA-01 — §17's proposed renderer
segmentation of long runs — is declined**: no paragraph is split into several text-bearing runs, so the run-index inventory
and the coverage matrix are untouched. What P.2c adds is the **interaction column** §17 planned, now with measured verdicts.

### 18.1 Interaction column over the §2 block matrix

The engine accepts a `DocumentPosition` only for `paragraph`, `heading` and `code`, so those three are the only blocks with
their own interaction verdicts; structural blocks inherit from their projected children, and non-text-bearing blocks have no
addressable position at all.

| Block kind | Capture | Restore | Navigate | Basis |
|---|---|---|---|---|
| `paragraph` | **yes** | **yes** | **yes** — including across its own container boundary in story order | engine position surface; Playground WP7 cases 1–5, 8, 9 |
| `heading`, `code` | **yes** | **yes** | **yes** where the engine authorizes the boundary | same surface; the engine, not the browser layer, decides boundary legality |
| `blockquote`, `group`, `list`, `table` | **inherited from children** | **inherited** | **inherited** — a caret may move between two paragraphs sitting under different structural parents | drain-scoped ownership plus the engine's container-boundary movement |
| `image`, `horizontalRule`, `pageBreak`, `opaque`, `ext:*` | **no addressable position** | **no** | **no** | §2's caret-target column is unchanged; the controller reports unavailability rather than fabricating a caret (InteractionContract S-03) |

**Mutation authorization is unchanged for every row.** P.2c dispatches no document mutation command, so no block gained a
**yes** in §2's mutation column, and contenteditable remains inactive.

### 18.2 Interaction column over the §3 inline matrix

| Inline kind | Capture | Restore | Navigate |
|---|---|---|---|
| `text` (non-empty) | **yes**, one caret per code point plus boundaries, Unicode-safe — supplementary characters, combining marks and emoji ZWJ sequences resolve at grapheme boundaries and interior offsets are refused | **yes** | **yes** — one grapheme per key, by the engine's own `Intl.Segmenter` |
| `text` (zero-length) | **no distinct target**, unchanged | n/a | n/a |
| `lineBreak`, `tab`, `image`, `field`, `bookmark`, `symbol`, `math`, `contentControl`, `noteRef`, `opaque`, `ext:*` | **yes**, exactly one boundary caret each | **yes** at that boundary | **stepped over as one unit** — the engine's cursor crosses an atomic occurrence in a single step, so no key lands inside it |

### 18.3 What the served projection looks like after P.2c

The projection the Playground serves is the P.2b-R1 projection unchanged: same elements, same `data-we-role` and `data-we-id`
attributes, same run spans, same empty-paragraph caret affordance. The only page-level addition is the development Playground's
own selection control and its report fields, which live **outside** the projected root and are therefore never candidates for
ownership. The shared browser module and the accepted engine artifact keep their identity, and the Playground artifact grows only
through call sites into the browser layer (`attachSelection`, `selectionCapture`, `selectionRestore`, `selectionNavigate`,
`selectionSummary`, `projectionVerification`) — it still imports the browser layer rather than embedding it.

### 18.4 Two interaction limits found in the served page

| # | Limit | Evidence |
|---|---|---|
| L-P2c-05 | The empty paragraph's caret affordance exists in the projection but **paints no box** (the paragraph's own box has height 0), so a real user click cannot place a caret in an empty paragraph. Capture and restoration of that caret are correct once the native selection exists there. | Playground WP7 case 5 establishes the native selection through the Selection API and says so in place; recorded in `WE-M1.4-P.2c-ImplementationPlan.md` §12 |
| L-P2c-06 | The Playground stage **scrolls horizontally**, so an offset far into a very long run is outside the viewport and cannot be clicked. Long-run interaction is therefore exercised near the start of the run and continued by keyboard. | Playground WP7 case 16; offsets measured in the served page |

---

## 19. WE-M1.4-P.2c-R1 rendering record (2026-12-15)

R1 changes **no coverage rule, no projection shape and no ledger category**. The matrices in §2–§4, the placeholder policy in
§5, the safe DOM construction policy in §7, the invariants in §9 and the closed node ledger of §13.3 are exactly as §18 recorded
them, and renderer segmentation of long runs (PA-01) **remains declined**. Two things change.

| Area | R1 disposition |
|---|---|
| Empty-block caret affordance | **Corrected (R1-06, resolves L-P2c-05).** The `span.we-caret` affordance §18 describes is unchanged in identity — `data-we-role="caret-affordance"`, `aria-hidden="true"`, empty, still the block's only caret target, still charged as one projected node — and the renderer stylesheet gains one presentation rule giving it a non-zero inline box. No authored placeholder character is introduced, the paragraph's `textContent` is still the empty string, and the canonical document is never repaired. A real browser mouse click now places the caret (Playground WP7 case 5 asserts the affordance's measured box is non-zero and then clicks it). |
| Projection observation | **Amended against §17's row.** The observer is no longer stopped for the duration of an authorized replacement render. It is attached for the whole projection generation — the active projection stays protected while a candidate is prepared, and the candidate is observed before it is published, so there is **no unobserved integrity-proof window**. Authorized rendering is distinguished from unexpected DOM change by draining and clearing pending records at publication and before coordinate-sensitive operations, not by suspending observation. Child-list, character-data and attribute changes are all observed, and records are never enumerated or retained merely to establish that mutation occurred. |
| Integrity proof scope | **Widened from per-operation to per-generation.** Text and structural integrity are verified once during candidate preparation and the proof is reused for every coordinate operation while the generation is unchanged; a mutation makes the generation invalidation sticky. This is a bridge mechanism, not a coverage change, and it is what allows addressable runs longer than 4 096 UTF-16 units (see `WE-M1.4-P.2c-R1-Completion.md` §2 and §4). |
| §18.4 limits | **L-P2c-05 resolved; L-P2c-06 unchanged.** Horizontal scrolling of the Playground stage remains a documented limit; the long-run verification case clicks near the start of the run and continues by keyboard, which is why no minimal stage change was made. |

**Authorization at §19.** WE-M1.4-P.2c-R1 is authorized and implemented; it authorizes no further work. P.3, P.4, WE-M1.5 and
WE-M1.6 remain unauthorized, and R1 is submitted for architectural review rather than continued automatically.

**Authorization.** WE-M1.4-P.2c is implemented and submitted for architectural review. **P.3, P.4, WE-M1.5 and WE-M1.6
remain unauthorized**, and P.2c does not continue automatically into P.3.
## 20. WE-M1.4-P.3 rendering record (2026-12-18)

P.3 turns the mutation columns of §2–§4 from future checkpoints into actual behaviour, and adds one renderer correction.
**No coverage rule in §2–§9 is withdrawn**, the placeholder policy in §5 is unchanged, the safe DOM construction policy in
§7 is unchanged, and the closed node ledger of §13.3 still accounts for every projected node. What follows is what the
renderer now does.

### 20.1 The mark coverage the toolbar can drive

| Mark | Rendered as | Authority |
|---|---|---|
| `bold`, `italic`, `underline`, `strike` | `.we-bold` / `.we-italic` / `.we-underline` / `.we-strike` | §3 mark table, unchanged |
| `superscript`, `subscript` | `.we-sup` / `.we-sub` | §3 mark table, unchanged |
| `color` | `.we-ink`, `.we-paper`, `.we-accentRed/Blue/Green/Grey/Purple/Orange/Teal`, `.we-highlightYellow` through `COLOR_TOKENS` | §3 mark table, unchanged |
| `highlight` | `.we-highlightYellow/Silver/Green/Blue/Rose` through `HIGHLIGHT_TOKENS` | **corrected in P.3** |
| `link` | `.we-link-inert` — a styled span, never an `<a>`, never an `href`, never focusable as a navigation target | §6 inert-link rule, unchanged |
| `code`, `smallCaps`, `allCaps`, `hidden`, `style` | rendered as before, with **no toolbar control** | §6.6 of the P.3 directive: readable and preserved, not authored here |
| Deferred mark kinds | `.we-mark-deferred` plus `data-we-color="unmapped"` / `data-we-highlight="unmapped"` | §5 placeholder policy, unchanged |

**The highlight correction.** Before P.3 the renderer styled a `highlight` mark with one hard-coded background and ignored
the mark's own colour value, so a canonical highlight colour could be **stored without ever being visibly rendered** — the
exact claim the P.3 directive §6.3 forbids. The `highlight` case now resolves through `HIGHLIGHT_TOKENS` with the same
unmapped fallback the `color` case already used, and the four missing classes were added to the renderer's inline stylesheet.
`COLOR_TOKENS` and `HIGHLIGHT_TOKENS` are the single authority for what a colour *looks like*: the toolbar palette, the
renderer and the verification suite name the same set, so no supported value is claimed that is merely stored.

### 20.2 Controlled editing does not change the projection shape

Enabling editing adds **no projected node**: the `contenteditable` attribute is written to the off-page session root, not to
the published flow root, and the non-editing state is expressed as **absence** of the attribute rather than
`contenteditable="false"`. Writing it on-page after the bridge attached would have been observed as an unexpected native
mutation and would have invalidated the projection generation — which is why the ordering matters and why the ledger of
§13.3 is unchanged by P.3.

The presentation-only caret affordance §19 records (R1-06, TD-68) is preserved exactly: `span.we-caret`,
`data-we-role="caret-affordance"`, `aria-hidden="true"`, empty, the block's only caret target, charged as one projected
node, and **absent from exported DJSON and from clipboard text**. A newly created empty paragraph is therefore clickable,
navigable and editable with no authored placeholder.

### 20.3 Projection protection stays on while editing is enabled

§19's whole-generation observation is not relaxed for the editing posture. The observer remains attached for the whole
projection generation, integrity is proved once per generation and reused, and a mutation makes the invalidation sticky.
Controlled rendering is distinguished from unauthorized native mutation by draining and clearing pending records at
publication and before coordinate-sensitive operations — never by suspending observation. A non-cancelable native input or
an unexpected DOM change is therefore still detected, and recovery re-projects the accepted canonical snapshot rather than
adopting DOM content.

### 20.4 Playground page chrome correction

The Playground report element is a `<pre>` whose unbounded single-line JSON propagated a ~7,774 px min-content width into a
flex item with `min-width: auto`, widening the page and scrolling the projection stage off-screen (`scrollLeft: 976`,
stage `left: -806`, `elementFromPoint` returning null). Real mouse interaction with the stage and the toolbar was then
impossible. The development page now wraps the report (`white-space: pre-wrap`, `word-break: break-all`,
`overflow-wrap: break-word`, `max-width: 100%`) and gives `main { min-width: 0 }`. Note that `overflow-wrap: break-word`
alone does **not** reduce min-content width in Chromium; `word-break: break-all` is what does. This is development-page
chrome only — it changes no projection class, no ledger figure and no production stylesheet (`css/editor.css` is the v1
production editor stylesheet and is untouched).

**Authorization at §20.** WE-M1.4-P.3 is authorized by `milestones/WE-M1.4-P.3-Directive.md` and implemented. It authorizes
no further work: **P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized**, and P.3 is submitted for architectural review and
product-owner usability verification rather than continued automatically.
