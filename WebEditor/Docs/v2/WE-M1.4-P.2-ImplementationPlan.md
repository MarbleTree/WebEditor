# WE-M1.4-P.2 — Selection and interaction implementation plan

**Status:** **revision 1.2, governing** — revision 1.0 was **approved subject to the amendments recorded in §0** by the
WE-M1.4-P.2a directive, which also **authorized WE-M1.4-P.2a**. The **WE-M1.4-P.2b directive** architecturally **accepts
WE-M1.4-P.2a** (no separate P.2a-R1 milestone), keeps **revision 1.1 as the governing plan** and **authorizes WE-M1.4-P.2b**
subject to the amendments recorded in **§12**. The **WE-M1.4-P.2b-R1 directive** accepts the P.2b architecture, **reopens C01
and C02** for correction and **authorizes F01–F05**, recorded as **§13**, which supersedes §12's C01 and C02 rows; **revision
1.2 remains the governing plan for P.2 itself**. The **WE-M1.4-P.2c directive** accepts the P.2b-R1 architecture, authorizes
**WE-M1.4-P.2c-CP0 only**, and delivers its own plan in **`WE-M1.4-P.2c-ImplementationPlan.md` revision 1.0**, which is the
authority for P.2c WP1–WP7; this document is **not** rewritten into a P.2c plan, and **P.2c selection-controller implementation
remains gated on CP0 architectural acceptance**. P.3, P.4, WE-M1.5
and WE-M1.6 remain unauthorized. Where this plan contradicts the P.0 plan's P.2
sketch (`milestones/WE-M1.4-P-ImplementationPlan.md` §3 "P.2 — Selection and interaction"), this document is the later
proposal and the review decides; the sketch is not silently overwritten.
**Date:** 2026-12-11
**Revision:** 1.3
**Amendments in revision 1.1:** §0 records the review's decisions (AD-S01…AD-S04 and the Q-P2-01…Q-P2-08 dispositions);
§4.2 carries the corrected Unicode conversion mathematics; §7.1 states the approved allowance values and removes
`maxSelectionEndpoints` as a configurable gate; §8.1 corrects the supplementary-plane and line-break expectations;
§8.3 corrects the inherited baseline to the CP0 figures; §10 is closed. **§12 is the P.2b addendum**, which narrowed §7.1's
entry definition to a four-kind inventory since superseded by **§13, the WE-M1.4-P.2b-R1 addendum**, which restates that
inventory as six kinds, makes the conversion budget pre-emptive rather than retrospective, adds the projection-integrity policy,
the `boundScale` refusal-coordinate contract and the preserved construction-refusal vocabulary, and restates caret legality
after InteractionContract B-04's normative rewrite. **Revision 1.3 adds no plan content**: it records that the **WE-M1.4-P.2c-CP0**
checkpoint closed the bridge prerequisites this plan depends on — deterministic text integrity in place of the retired rolling
digests, and a generation-scoped structural drain in place of path inspection alone — and that P.2c's own plan now lives in
`WE-M1.4-P.2c-ImplementationPlan.md` revision 1.0, submitted for architectural review. Nothing in §§0–13 below is superseded.
**Entry state:** WE-M1.4-P.1-R1 implementation `e42c07654a6ccc667120605e85d517261a43be87` plus the WE-M1.4-P.2-CP0
corrections recorded in `WE-M1.4-P.2-CP0-Completion.md`. Repository baseline for CP0: `3d16bc82b95702efa5b6810f8f77788b83cb7e4e`.
**Pinned upstream:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`.
**Reviewed authorities this plan implements:** `milestones/WE-M1.4-P-InteractionContract.md` §5 bridge rules B-01…B-18,
§6 post-transaction selection policy, §10 refusal vocabulary, §12 amendments F02.1–F02.5 and F03.1–F03.6;
`milestones/WE-M1.4-P-Architecture.md` AD-P01…AD-P08; `milestones/WE-M1.4-P-RenderingCoverage.md` coverage matrix;
`milestones/WE-M1.4-P-VerificationPlan.md`; `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md`;
`ENGINE_API.md` revision 1.19 (frozen public surface — **this plan adds no engine API**).

---

## 0. Review decisions incorporated in revision 1.1

The WE-M1.4-P.2a directive approved revision 1.0 subject to the decisions below. They are recorded here because they
constrain the implementation, not the review: an implementer may not re-decide any of them.

| # | Decision | Consequence for the implementation |
|---|---|---|
| AD-S01 | **Node provenance.** Root containment alone does not prove node ownership. Provenance must be **renderer-issued** and bound to the actual node, its canonical container and its projection generation. | A foreign node injected inside the active projection root is rejected. Membership of the root subtree is never the ownership test. |
| AD-S02 | **Selection lifecycle.** A refused replacement preserves the logical selection and its DOM handles. A successful same-snapshot refresh preserves the logical selection and regenerates the DOM representation. A successful unrelated document replacement clears the previous selection. | `mapSelection` is never called without a legitimate engine-owned transaction mapping. Transaction-mapped selection restoration belongs to **P.3**. Disposal releases selection state. |
| AD-S03 | **Asynchronous event attribution.** Same-task suppression is insufficient. Programmatic selection writes carry **bounded attribution** to the expected native selection and the owning projection generation. | Asynchronous acknowledgment must not overwrite preserved logical affinity. Genuine user events are never suppressed by a blanket time-based window. Implementation is deferred to **P.2c**. |
| AD-S04 | **Independent verification.** Both conversion directions need independently authored expected-value tables. | Round-trip equality is secondary evidence only, and can never be the sole assertion for a coordinate. |

The questions §10 posed are resolved as follows (the dispositions are the directive's, not the implementer's):

| # | Disposition |
|---|---|
| Q-P2-01 | **Exact conversion, no snapping.** An illegal grapheme-interior or surrogate-interior caret placement is refused. No silent relocation. |
| Q-P2-02 | Element child-boundary offsets are accepted **only** at unambiguous same-container boundaries (CC-14 as written is sufficient). |
| Q-P2-03 | **Eager** index construction per projection generation. A refused index makes selection **unavailable** without invalidating the read-only projection. |
| Q-P2-04 | **Single-container** Playground selection only. The canonical selection model is not narrowed by this. |
| Q-P2-05 | **Explicit affinity at the bridge boundary**; a default applies only to ordinary mouse placement at the interaction boundary. Engine-produced and programmatically restored affinity is preserved. |
| Q-P2-06 | `maxBridgeIndexEntries` and `maxConversionSteps` are **approved** as new allowance keys (§7.1). Selection endpoint count is a **fixed invariant**, not a configurable allowance. |
| Q-P2-07 | Both logical endpoints and both affinities are preserved. For a logically collapsed selection, the **focus affinity** determines the equivalent DOM representation. |
| Q-P2-08 | Read-only **Left/Right**, **Shift+Left/Right** and logical-container **Home/End** navigation is authorized in **P.2c**. Visual vertical navigation and PageUp/PageDown are deferred. |

---

## 1. Scope, authority and entry requirements

### 1.1 What P.2 is

P.2 makes the Playground able to **address and select** canonical content with a mouse and a keyboard, and to keep that
selection correct across re-projection, document replacement and disposal. It ends with a developer able to click a caret
anywhere the projection exposes one, drag a selection across supported content, and see the engine's own logical coordinates
for what they did.

P.2 **does not change the document**. There is no mutation dispatch in P.2: no `insertText`, no `replaceSelection`, no
`splitBlock`, no clipboard, no formatting, no undo. Mutation integration is P.3 and is separately unauthorized.

The reason P.2 exists as a separate checkpoint is that selection correctness is the *precondition* for mutation
correctness (Architecture §11 ordering, plan risk R-03): a caret that cannot be recovered after a re-projection makes every
later command unverifiable.

### 1.2 Entry requirements CP0 satisfied

| Entry requirement | CP0 evidence |
|---|---|
| Shared browser-module integration (CP0-WP2) — Playground → shared browser module → injected engine, one infrastructure instance per module identity | `vite.playground.config.ts` external specifier `../browser/index.mjs`; the Playground artifact is 22,723 B and contains no browser payload; the real-browser spec patches `EditorSession.prototype.render` on the fingerprinted browser URL and observes the marker in the Playground's own stage |
| Projection ownership is atomic (F03 prepare-then-commit) | R1 F03, re-verified by the CP0 attachment specs |
| Host lifecycle cannot resurrect a disposed host (C02) | `playground/tests/attachment.test.ts` (11 deterministic cases) plus three real-browser cases |
| Presentation allowances have provable ownership and one effective record (C01) | `browser/tests/limits.test.ts` provenance block |
| Aggregate interop response budget is complete (C03) | `playground/tests/response-budget.test.ts` (14 cases) |
| Read-only rendering coverage is fixed and known | `WE-M1.4-P-RenderingCoverage.md` matrix, unchanged by CP0 |

**Consequence for P.2:** the bridge, the offset map and the selection controller live in the **shared browser layer**
(`WebEditor/EditorEngine/browser/src/`), not in the Playground. The Playground only wires controls to them. This is
mandatory, because standalone browser verification must consume the same module (CP0-WP2 dependency direction).

### 1.3 Hard exclusions

No editing event handlers (`beforeinput`, `input`, `paste`, `cut`, `copy`, composition) beyond the detection-only listeners
needed to keep the projection authoritative. No mutation dispatch. No history. No IME composition system. No new engine
API, command, or canonical contract change. No change to the accepted engine artifact (389,556 bytes, SHA-256
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`). No production-facing browser API commitment.

---

## 2. Proposed module boundaries

| Proposed file | Layer | Responsibility |
|---|---|---|
| `browser/src/offsetMap.ts` | browser | DOM-free per-run UTF-16 ↔ code-point conversion tables; grapheme-free by construction |
| `browser/src/bridge.ts` | browser | bidirectional DOM position ↔ logical position resolution against a projection generation |
| `browser/src/selection.ts` | browser | engine-owned logical selection state, native-DOM-selection projection, restoration, refusal records |
| `browser/src/interaction.ts` | browser | `selectionchange` / pointer / navigation-key listeners, suppression windows, generation ownership |
| `browser/src/index.ts` | browser | widened published surface (no new engine surface, only browser-layer surface) |
| `playground/src/inspectorSelection.ts` | playground | the logical selection inspector the P.0 plan already proposed (container, offset, affinity, direction) |
| `playground/src/host.ts` | playground | selection controls and report wiring only |
| `Components/PlaygroundPanel.razor` | host | selection affordance controls and status fields |

The bridge may import only the engine's published surface (`createPosition`, `resolvePosition`, `comparePositions`,
`normalizePosition`, `moveCursor`, `createSelection`, `getSelectionRange`, `collapseSelection`, `selectRange`,
`snapshot.walk`, `snapshot.structuralNodeCount()`, `Snapshot.inlineContentOf`, `isOwnedSnapshot`,
`mapPosition`, `mapSelection`) and must not reach internal exports (`publishMapping`, `createIdentityMapping`,
`applySteps`, record constructors). It must not add any DOM dependency under `WebEditor/EditorEngine/src/**`.

---

## 3. §6.1 Projection ownership

### 3.1 The ownership chain

One `EditorSession` owns one snapshot and one projection. The projection owns the DOM nodes. The bridge owns derived
indexes **about** those nodes and nothing else.

| Object | Owner | Lifetime |
|---|---|---|
| Canonical snapshot | the session (engine-published, `isOwnedSnapshot` proved) | replaced atomically, never mutated in place |
| Snapshot generation | the session | advances only on a canonical replacement |
| Projection generation | the session | advances on every successful projection, including an explicit same-snapshot refresh |
| Projection root and its descendants | the projection | replaced atomically; the superseded root is disconnected |
| Offset maps and bridge indexes | the projection generation | built for one generation, released with it |
| Engine-owned logical selection | the session | cleared or re-derived on projection invalidation (see §5) |
| Native DOM selection | the browser, not the session | an input device's state; never canonical, never read back into the document |

### 3.2 Rules

| # | Rule |
|---|---|
| PO-01 | A coordinate, handle or index entry is bound to the **(snapshot identity, snapshot generation, projection generation)** triple at the moment it is created. Every later use re-proves all three. |
| PO-02 | A node from a superseded projection is refused with `playground.staleNode`; a position naming a superseded snapshot generation with `playground.staleGeneration`; a snapshot the session no longer owns with `playground.snapshotStale`. These three are distinct conditions and must not be collapsed. |
| PO-03 | A node the projection did not create — including a node inside another component, an inspector's own markup, or a node the developer injected — is refused with `playground.outsideProjection`. Ownership is proved by walking the projection's own root, never by comparing class names. |
| PO-04 | A **disconnected** node is not automatically stale: it is stale only if its generation is superseded. A disconnected node from the *current* generation is refused as `outsideProjection` (it is no longer addressable by the browser). The distinction matters because a re-projection disconnects the old root without invalidating the new one. |
| PO-05 | An explicit same-snapshot refresh advances the projection generation and therefore invalidates every bridge entry, offset map and DOM handle, while leaving snapshot identity and snapshot generation unchanged. This is the R1 F03 contract and P.2 must not weaken it to make restoration easier. |
| PO-06 | Document replacement is prepare-then-commit (R1 F03): the candidate snapshot and candidate projection are built detached; on success both are adopted together; on refusal the current snapshot identity, both generations, the current root and every live handle are unchanged. A selection that was live before a refused replacement is still live afterwards. |
| PO-07 | Disposal releases the session, the projection, every index, every listener and every object URL. Any coordinate, selection or command after disposal is refused (`playground.sessionDisposed` for session-scoped work, `playground.notAttached` for host-scoped work). Disposal is idempotent and cannot be undone by a pending asynchronous operation (C02 attachment tokens). |
| PO-08 | Nothing in P.2 may hold a reference to a superseded projection to make restoration easier. Restoration re-derives from the engine-owned logical selection against the *current* projection. |

---

## 4. §6.2 Coordinate conversion

### 4.1 Two DOM position kinds (F03.1 is normative)

| DOM kind | Offset meaning | Accepted range |
|---|---|---|
| Text node | UTF-16 code-unit offset in `0..node.length` | never a child count |
| Element node | child-boundary index in `0..node.childNodes.length` | never a character offset |

The bridge takes `(node, offset)` exactly as the browser supplies it and dispatches on `node.nodeType`. Conflating the
two is the single most likely defect in this milestone, so the unit tests assert both kinds against the *same* visual
caret with independently specified expected logical coordinates.

### 4.2 The per-run offset map (`offsetMap.ts`)

A text-bearing run's projected text node holds UTF-16 code units; the engine's `DocumentPosition.offset` is a **code-point**
offset. The map is built per run, DOM-free, and unit-tested against explicit tables.

**Representation (approved):** the UTF-16 offsets at which a **surrogate pair starts** in the run, in increasing order,
in **private backing storage**, plus the run's UTF-16 length and code-point length. Let `s[i]` be the UTF-16 offset at which
the `i`-th pair starts (`i` zero-based), and let `p[i] = s[i] − i` be that pair's **code-point** start offset. `p` is
strictly increasing, so it can be binary-searched **derived from `s[i]` and `i`**; no second complete array is stored.

```
codePointOffset(u) = u − count(s[i] < u)      u a valid UTF-16 boundary
utf16Offset(c)     = c + count(p[i] < c)      c a valid code-point boundary, with p[i] = s[i] − i
```

Both comparisons are **strict**. The inverse formula compares a code-point offset against **code-point** offsets `p[i]`;
comparing a code-point offset directly against the UTF-16 pair-start offsets `s[i]` is wrong, and is the defect this
revision corrects. A UTF-16 offset lying **between the two code units of a pair** is rejected *before* the forward formula
is applied, so the subtraction is never performed on a position that only looks addressable.

Worked example — `A😀B`: UTF-16 length 4, code-point length 3, one pair with `s[0] = 1` and therefore `p[0] = 1`.

| UTF-16 boundary | Forward result | Inverse (code point → UTF-16) |
|---:|---|---|
| 0 | `0 − 0 = 0` | code point 0 → `0 + 0 = 0` |
| 1 | `1 − 0 = 1` | code point 1 → `1 + 0 = 1` |
| 2 | **rejected** — surrogate interior, because `s[0] = 1 = 2 − 1` | n/a |
| 3 | `3 − 1 = 2` | code point 2 → `2 + 1 = 3` |
| 4 | `4 − 1 = 3` | code point 3 → `3 + 1 = 4` |

The inverse expected offsets are therefore **0, 1, 3, 4**.

Rationale: a full `Int32Array` of length `L+1` per run costs 4 bytes per UTF-16 code unit for every document, whereas the
pair-start list costs 4 bytes per **non-BMP character**, which is the only thing that makes the two scales differ. The
representation is exact for BMP text (empty list, identity conversion) and exact for astronomic text (binary search over
the pair starts). It introduces **no** grapheme logic and retains **no** copy of the run's text, so it cannot become a
secondary document model.

| # | Conversion rule |
|---|---|
| CC-01 | A UTF-16 offset that falls **between a high and a low surrogate** is rejected outright (F03.3). It is never advanced or rewound. In P.2a the per-run map reports this as its own typed refusal reason; the P.2b bridge is the path that publishes it as `playground.invalidPosition`. |
| CC-02 | Offsets outside `0..length` are rejected, not clamped — in the map by its own refusal reason, in the bridge as `playground.invalidPosition`. |
| CC-03 | The map is built from the run's **own** text as the renderer saw it. It is never rebuilt by reading the DOM, and it is never rebuilt for a node of a superseded generation. |
| CC-04 | Adjacent text runs in one container are addressed by **cumulative logical length** (B-07): the bridge walks the container's projected runs in order and subtracts each run's logical length to find the run a DOM caret falls in. A DOM caret at the boundary between two runs resolves to the single shared logical offset; the tie is broken by the explicit affinity argument, never by node identity. |
| CC-05 | A **zero-length** run contributes 0 to the cumulative length and is never a caret target (B-06). It must still be counted, or every later offset shifts. |
| CC-06 | **Adjacent runs share a logical boundary** regardless of their text or formatting differences: the DOM caret at the junction of two runs and the DOM caret at the end of the first run resolve to the **same** logical offset. A formatting boundary is not snapped (B-08): two carets are distinct only where they address different logical offsets, never merely because a formatting change intervenes. |
| CC-07 | **Grapheme legality is never decided in the browser.** The bridge returns the exact code-point offset and a classification (`caret-boundary` / `inside-cluster-unknown`); the caret legality question is answered only by `moveCursor` / `normalizePosition` (B-04, AD-P05). The browser layer contains no `Intl.Segmenter`, no `String.prototype` iteration and no combining-mark table. |
| CC-08 | `lineBreak` and `tab` contribute exactly 1 logical unit (AD-04) and have no addressable interior. Their DOM representation is a single element; a DOM position inside it is refused. |
| CC-09 | An **atomic inline item** contributes 1 logical unit with a before and an after boundary and no interior (B-09, F03.4). There is no in-item caret and no in-item text offset. |
| CC-10 | An **unsupported or opaque placeholder** is not addressable: a DOM caret inside it is refused with `playground.positionUnmappable`, carrying the placeholder's kind and the nearest addressable boundaries as separate fields. The canonical content stays in the snapshot untouched. |
| CC-11 | A **read-only structural projection** (table, list, section chrome) exposes no caret: a DOM position inside one is refused with `playground.outsideProjection`. Rendering support is not mutation or addressability authorization (AD-P06). |
| CC-12 | An **empty paragraph** resolves through the renderer's caret affordance to `(container, 0)` (B-05). The affordance node is the only addressable node in that paragraph. |
| CC-13 | **Nested supported text containers** are resolved by the container the run actually belongs to; the bridge must not flatten nesting (B-14). |
| CC-14 | Element child-boundary offsets are accepted **only** where the boundary is unambiguous within one text-bearing container: the boundary between two projected children of the same paragraph resolves to the shared logical offset. A boundary whose neighbours belong to different containers, or which has no text neighbour, is refused with `playground.positionUnmappable` rather than guessed. |
| CC-15 | Round-trip acceptance is **logical** equivalence (F03.5): `DOM → logical → DOM → logical` must yield the same logical position. DOM node identity is not required and must not be asserted. |
| CC-16 | Normalization is permitted only inside that equivalence class (F03.6). An invalid position is never relocated to a different logical offset (Q-P02). |

### 4.3 Direction discipline

The two directions are implemented and specified **separately**, and each has its own expected-value tables:

| Direction | Input | Output | Independent evidence |
|---|---|---|---|
| DOM → logical | `(node, offset)` from `getSelection()`, a click, or a synthetic range | `DocumentPosition` + classification | hand-computed code-point tables in `browser/tests/offsetMap.test.ts`; Playwright fixtures with authored expected coordinates |
| logical → DOM | a `DocumentPosition` the engine produced or the developer authored | `(node, offset)` pair the browser can address | authored DOM paths in `browser/tests/bridge.test.ts`; Playwright reads `getSelection()` and asserts node path + UTF-16 offset |

A round-trip equality assertion alone is **not** acceptable evidence: a mirrored defect in both directions would hide it
(CP0 §6.6). Round-trip is used only as a secondary check after both directions pass their own tables.

---

## 5. §6.3 Selection lifecycle

### 5.1 Two selections, one authority

| Selection | Authority | Readable by | Writable by |
|---|---|---|---|
| Engine-owned logical selection (`DocumentSelection`, anchor + focus, never reordered) | **canonical interaction state** | the session, the inspectors, the host report | the session only, from a resolved DOM selection or an explicit programmatic set |
| Native DOM selection (`window.getSelection()`) | browser device state | the bridge (as an input) | the browser and the session's restoration write |

The native selection is never read into the document, never used to derive canonical content, and never assumed to agree
with the logical selection. Disagreement is normal (the browser may collapse, reorder or drop it) and is handled by
re-projection, not by trusting it.

### 5.2 Selection states and transitions

| # | State / transition | Contract |
|---|---|---|
| SL-01 | **Collapsed** selection: anchor and focus are equal positions including affinity. The DOM projection is a caret. |
| SL-02 | **Forward** (anchor before focus) and **backward** (focus before anchor) are preserved exactly: `createSelection` takes anchor and focus as supplied and never reorders them (ENGINE_API §8.1). Direction is reported through `getSelectionRange` and `SELECTION_DIRECTION`. |
| SL-03 | **Logically collapsed** selection: anchor and focus have the same container and offset but **different affinity**. This is a real state, not an artifact, and must survive both projection and restoration. The DOM cannot express affinity, so restoration picks the documented default and the logical record keeps the truth. |
| SL-04 | **Affinity policy** (proposed, needs review): a DOM-derived position carries no affinity, so the bridge requires an explicit `affinity` argument at every entry point (`MAP_POSITION_OPTION_KEYS = ['affinity']`). The default is `downstream` for a caret created by a click and `upstream` for one created by a backward deletion intent — the latter is only exercised in P.3. No affinity is ever inferred from geometry. |
| SL-05 | **Cross-container selection**: a selection whose anchor and focus are in different text-bearing containers is **refused** with `playground.selectionUnmappable` in P.2. No clamping, no partial selection, no nearest-container guess. Whether P.2 or P.3 widens this to paragraph-crossing selection is an open question (Q-P2-04). |
| SL-06 | **Selection refusal** leaves the previous logical selection exactly as it was, publishes one bounded diagnostic, and does not touch the DOM selection. |
| SL-07 | **Programmatic restoration**: after any re-projection, the session re-derives the DOM range for the current logical selection against the new projection and writes it with one `setBaseAndExtent` (or `setPosition` when collapsed). Restoration failure is a typed diagnostic, never a silent caret loss and never a fabricated caret (F01 cross-reference: an unmappable mapped selection **clears** the active selection and publishes the diagnostic). |
| SL-08 | **Projection invalidation**: a projection-generation advance invalidates the DOM range and every index entry, then re-derives from the logical record (PO-05, SL-07). It does not invalidate the logical record itself. |
| SL-09 | **Document replacement**: a successful replacement re-derives the selection through `mapSelection` against the candidate projection; a refused replacement leaves the selection and all its handles live (PO-06). |
| SL-10 | **Disposal**: the logical record and the DOM range are both released; any later selection read answers `playground.sessionDisposed`. |
| SL-11 | A selection endpoint that resolves outside the current projection is refused with `playground.selectionOutsideProjection`; a foreign node with `playground.outsideProjection`. Both leave the previous selection intact. |

### 5.3 Restoration ordering (normative)

`re-project → advance projection generation → re-derive DOM range from the logical record → write native selection →
publish bounded selection diagnostic`. Any implementation that writes the native selection before re-deriving it is
wrong, and a test asserts the ordering by observing that the written range's nodes belong to the new root.

---

## 6. §6.4 Event ownership

### 6.1 The accepted F02 amendment governs

The F02 asynchronous event-suppression amendment (InteractionContract §12, F02.1–F02.5) is the reviewed authority:

| Amendment | Consequence for P.2 |
|---|---|
| F02.1 self-mutation attribution | the session attributes an observed DOM change to itself only when it is inside a suppression window it opened; it does not assume every unattributed change is external |
| F02.2 observer lifecycle | one observer per projection generation, disconnected when that generation is superseded; no observer outlives its generation |
| F02.3 generation check | an event whose target belongs to a superseded generation is refused with `playground.staleNode` |
| F02.4 no recursive recovery | recovery from an unexpected DOM change is a single re-projection from the authoritative snapshot; a second unexpected change during recovery is reported, not chased |
| F02.5 over-suppression is a defect | genuine user events must still be processed; a test asserts that a real drag is observed after a programmatic restoration window closes |

### 6.2 P.2 event surface

| Event | P.2 role | Authority |
|---|---|---|
| `selectionchange` | the only signal that the native selection changed; resolved to a logical selection through the bridge | **input**, never canonical |
| `pointerdown` / `pointermove` / `pointerup` | drag intent and caret placement; the browser's own hit-testing is not read back | **input** |
| `keydown` | navigation keys only (arrows, Home/End, PageUp/PageDown mapped to `moveCursor`/`normalizePosition`), each `preventDefault()`d so no `beforeinput` is generated (F04.1 disjointness) | **input**, dispatch is engine-only |
| `beforeinput` / `input` | **detection only** in P.2: an unattributed `input` triggers the recovery path (re-project from the snapshot); no mutation is dispatched | detection, never authority (F04.3) |
| `MutationObserver` on the projection root | unexpected DOM change detection per F02 | detection |
| composition, paste, cut, copy | **not registered in P.2.** Their absence is asserted by the vocabulary test: the codes `compositionUnsupported`, `clipboardFormatUnsupported` and `clipboardMultilineUnsupported` remain unemittable | — |

### 6.3 Ownership rules

| # | Rule |
|---|---|
| EV-01 | Every listener is registered by the session against a **generation token** and is removed when that generation is superseded or the session is disposed. A listener cannot be registered twice for one generation. |
| EV-02 | Listener **registration order is not precedence** (F04.2): correctness must hold under arbitrary registration order, so a test registers the session's listeners after page-level listeners and re-runs the same expectations. |
| EV-03 | Events are delivered asynchronously. Every handler re-proves (snapshot identity, snapshot generation, projection generation, attachment token) before acting; a stale delivery is refused with `playground.staleGeneration` or `playground.staleNode` and publishes nothing else. |
| EV-04 | A suppression window is opened only around a programmatic selection write, is closed in the same task, and is bounded by the generation that opened it. A window may never suppress a subsequent genuine user interaction. |
| EV-05 | No editing handler is registered in P.2. A test enumerates the session's registered listener kinds and asserts the set equals the P.2 set. |
| EV-06 | Disposal removes every listener and disconnects every observer; the C02 attachment token is what makes a disposal during an asynchronous operation provable. |

---

## 7. §6.5 Resource accounting

### 7.1 Approved derived-index allowances (Q-P2-06 resolved)

These are **Playground/browser resource constraints, not canonical validation rules**, and must not widen any engine
allowance. They join the existing effective allowance record, so the session, renderer, bridge and diagnostics collector
keep one shared effective record (C01) and the two new gates travel through the same ownership and provenance mechanism as
the existing ones.

| Key | Default | Ceiling | What it counts |
|---|---:|---:|---|
| `maxBridgeIndexEntries` | 20,000 | 100,000 | every entry the bridge retains: one per projected text-bearing run **plus** one per surrogate pair in the projected text (the pair-start lists). P.2a's per-run map counts only the pair entries; the projection-wide bridge in P.2b must charge the run entries as well |
| `maxConversionSteps` | 4,096 | 65,536 | the comparison work permitted for **one** coordinate conversion — the run-walk steps and the binary-search comparisons — so a pathological projection cannot make one click cost the whole document |

**An index entry is** one 4-byte element of a pair-start list, or one run record in a projection-wide index. **A
conversion step is** one comparison performed against an index during one conversion. The linear scan that builds a run's
index is **not** charged against `maxConversionSteps` — it is bounded by `maxProjectedTextCodeUnits`, which is checked
first — but it is measured and reported, and its storage is charged entry by entry against `maxBridgeIndexEntries` before
allocation (RA-01).

`maxSelectionEndpoints` is **not** an allowance and is not a key. A selection has exactly two endpoints; a third endpoint
is a defect, and no configuration can make one legal. It is a fixed invariant of the selection model, and it does not narrow
the canonical selection model (Q-P2-04).

`maxProjectedNodes`, `maxProjectedTextCodeUnits`, `maxLabelChars`, `maxInspectorChars`, `maxDiagnosticRecords`,
`maxDiagnosticPayloadChars` and `maxInteropResponseBytes` (with its CP0 C03 floor of 4 KiB) are unchanged and continue to
apply. `maxBridgeIndexEntries` is **reserved against** `maxProjectedTextCodeUnits`: an index cannot be built for text the
projection was not allowed to project, so the two gates must be checked in that order.

**P.2b amendment (directive C01).** The sentence above is the P.2a reading of "every entry the bridge retains". P.2b
replaces it with a **closed inventory of four retained entry kinds** — `pair-index-element`, `run-record`, `node-association`
and `container-record` — charged against **one** aggregate budget per projection generation, with capacity reserved before
each allocation so aggregate overflow is discovered before the oversized allocation rather than after it. The definition is
in §12 and in `browser/src/bridge.ts`'s header; the values in the table above are unchanged.

### 7.2 Accounting rules

| # | Rule |
|---|---|
| RA-01 | Allocation is **reserved before** it happens: the bridge counts a run's entries and refuses before appending them. No unbounded intermediate collection is permitted merely to compute a bound (the F02 rule, extended to the bridge). |
| RA-02 | Overflow is refused atomically: the partially built index is discarded, the previous index (if any) stays valid, and the refusal is typed. The projection is **not** torn down by an index refusal — the document remains viewable, coordinates are simply unavailable. |
| RA-03 | Index entries are released with their projection generation. A long session that re-projects repeatedly must not accumulate indexes; a test asserts reachable index size after N re-projections stays constant. |
| RA-04 | Conversion work is counted, not timed. `maxConversionSteps` is a work bound; the interaction-processing interval (F08 naming) is measured separately as advisory evidence and is never a correctness assertion. |
| RA-05 | No secondary document model: the bridge may hold offsets, run identities and pair-start lists. It may not hold a copy of text content, a parallel tree, or a reconstructed document. A test asserts the bridge exposes no function returning document text. |
| RA-06 | Diagnostic fields about the bridge (entry counts, refusal reasons, nearest boundaries) go through the same bounded diagnostic payload and aggregate response budget as every other field (C01/C03). |

---

## 8. §6.6 Verification

### 8.1 Independently specified expectations, both directions

| Fixture | Content | DOM → logical expectation | logical → DOM expectation |
|---|---|---|---|
| ASCII run | `Hello` in one run | click after `l` → `(paragraph 0/0, offset 3)` | offset 3 → `(text node, UTF-16 3)` |
| Adjacent runs | `ab` bold + `cd` plain | boundary between runs → offset 2 with explicit affinity; caret after `c` → offset 3 | offset 2 → the shared boundary, tie broken by affinity only |
| Supplementary plane | `A😀B` (UTF-16 length 4, code points 3) | UTF-16 0 → 0, 1 → 1, **2 → refused (surrogate interior)**, 3 → 2, 4 → 3 | code point 0 → UTF-16 0, 1 → 1, 2 → 3, 3 → 4 |
| Combining marks | `e` + U+0300 + `x` | the bridge reports the exact code-point offset and does **not** decide caret legality | a legal caret from `moveCursor` addresses the cluster boundary |
| Emoji ZWJ sequence | family emoji (multiple code points, one cluster) | interior offsets are reported exactly; legality is delegated | only engine-legal carets are addressed |
| Empty paragraph | paragraph with no runs | the caret affordance → `(container, 0)` | `(container, 0)` → the affordance node |
| Zero-length run | run with `""` between two runs | never a target; offsets after it are unshifted | no DOM caret is ever written inside it |
| Line break / tab | `a`, lineBreak, `b` | the DOM caret after the break element → logical offset **2**; the interior of the break element is refused | offset 1 → the boundary **before** the break, offset 2 → the boundary **after** it |
| Atomic item | image inline | before/after carets only | interior refused |
| Placeholder | unsupported inline | `playground.positionUnmappable` with kind and nearest boundaries | no DOM write |
| Read-only projection | table cell text | `playground.outsideProjection` | no DOM write |
| Stale handle | node from a superseded projection | `playground.staleNode` | n/a |
| Foreign node | a node in another component | `playground.outsideProjection` | n/a |
| Stale generation | position naming an old generation | `playground.staleGeneration` | n/a |

Every row above is authored as an **expected value in the test**, not computed by the implementation. The DOM → logical
tables are hand-computed; the logical → DOM tables name the expected DOM path and offset.

### 8.2 Real-browser requirements

| Requirement | Mechanism |
|---|---|
| Against the **actual published** browser and Playground artifacts | the specs import the fingerprinted URLs read from `performance.getEntriesByType('resource')`, exactly as the CP0 shared-module spec does |
| Real user interaction | `page.mouse.down/move/up`, `page.click`, `page.keyboard.press` — not calls into bridge functions |
| Independently specified expected logical coordinates | the page's own selection inspector reports container, offset, affinity and direction; the spec asserts those fields against authored values |
| Not round-trip-only | each direction has its own table; round-trip equality is a secondary assertion only |
| One module instance | the CP0 identity probe is inherited: patching the browser module's prototype changes the Playground's render |
| Engine artifact unchanged | CI asserts 389,556 bytes and the accepted SHA-256 |

### 8.3 Inherited counts that must not move

2,352 TypeScript tests across 106 files (the CP0 figure), 130 .NET tests, 53 pinned upstream fixtures, 64 canonical
byte-stability tests, 68 revision-family protection tests, 77 multi-command R1 and closure tests, 24 CP0-A counting-boundary
tests, 4 engine Playwright tests, 9 live Blazor interop tests, 36 Playground Playwright tests (the CP0 figure). New P.2
tests are additive and reported as new counts.

---

## 9. Proposed P.2 sub-checkpoints

| Sub-checkpoint | Scope | Exit evidence |
|---|---|---|
| **P.2a** — offset map and coordinate conversion, DOM-free (**authorized by the WE-M1.4-P.2a directive**) | `browser/src/offsetMap.ts` plus its unit tables and the two §7.1 gates | every §8.1 conversion row passes as an authored expectation in both directions; no DOM dependency in `offsetMap.ts`; index and conversion accounting reserved before allocation |
| **P.2b** — bridge against a live projection (**authorized by the WE-M1.4-P.2b directive; delivered**) | `bridge.ts`, generation binding, refusal codes | both directions pass against a real browser page; stale/foreign/unsupported refusals carry the §10 codes |
| **P.2c** — selection state, restoration and event ownership (**requires subsequent authorization**) | `selection.ts`, `interaction.ts`, selection inspector, Razor wiring | drag/click/keyboard navigation produce the authored logical selection; restoration survives re-projection, replacement and disposal; the registered listener set equals the P.2 set |

P.2a and P.2b are authorized and delivered. **P.2c remains subject to architectural authorization** and is not authorized
by this document.

---

## 10. The revision 1.0 questions, and the dispositions that closed them

Revision 1.0 posed eight questions an implementer could not decide. The WE-M1.4-P.2a directive settled each of them; the
dispositions are normative and are summarised in §0. The questions are kept here so the reasoning that produced them is
not lost.

| # | Question (as posed in revision 1.0) | Disposition |
|---|---|---|
| Q-P2-01 | **Grapheme-interior DOM caret.** A mouse click can land inside a cluster. Refuse or normalize to a cluster boundary? F03.6 permits normalization only inside the equivalence class, and a cluster boundary is a *different* logical offset. | **Exact coordinate conversion; refuse illegal placement.** No silent snapping. Surrogate interiors are refused by the map (CC-01); grapheme legality remains a question for `moveCursor` / `normalizePosition` (CC-07), which the browser layer never answers. |
| Q-P2-02 | **Element child-boundary offsets.** Is CC-14's same-container set sufficient for usable mouse selection, or must it be widened? | **Sufficient as written.** Only unambiguous same-container element child boundaries are accepted; anything else is refused rather than guessed. |
| Q-P2-03 | **Index construction timing.** Eager at render, or lazy per run on first coordinate query? | **Eager, per projection generation.** A refused index makes selection **unavailable** without invalidating the read-only projection (RA-02), so a developer keeps the view and loses the caret. |
| Q-P2-04 | **Cross-container selection.** Refuse in P.2 or allow paragraph-crossing selection now? | **Single-container Playground selection only.** The canonical selection model is **not** narrowed; the refusal is a Playground policy, not a model change. |
| Q-P2-05 | **Affinity defaulting for DOM-derived positions.** Is a default acceptable at all? | **Explicit affinity at the bridge boundary.** A default applies only to ordinary mouse placement at the interaction boundary; engine-produced and programmatically restored affinity is preserved unchanged. |
| Q-P2-06 | **New allowance keys.** Would adding keys to the effective allowance record disturb the ceiling table CP0 approved? | **Approved as new keys** with the values in §7.1. `maxSelectionEndpoints` is **not** a key: selection endpoint count is a fixed invariant. Every existing default, ceiling and the 4 KiB response floor is preserved. |
| Q-P2-07 | **Logically collapsed selection in the DOM.** The DOM cannot express affinity, so restoration must choose one representation. | **Both logical endpoints and both affinities are preserved.** For a logically collapsed selection, the **focus affinity** determines the equivalent DOM representation, and the inspector reports the preserved affinity rather than the chosen DOM form. |
| Q-P2-08 | **Navigation keys in P.2.** The P.0 sketch put a navigation subset of `input.ts` in P.2, against the "no keyboard editing" exclusion. | **Deferred to P.2c:** read-only Left/Right, Shift+Left/Right and logical-container Home/End. Visual vertical navigation and PageUp/PageDown are deferred further. P.2a and P.2b register no keyboard listener. |

---

## 11. Exit gate for P.2

P.2 is complete when: every §8.1 expectation passes in both directions against the actual published artifacts; the
refusal vocabulary in InteractionContract §10 is produced by real paths and by no other path; selection survives
re-projection, same-snapshot refresh, document replacement and disposal; the registered listener set equals the P.2 set;
index and conversion accounting are reserved before allocation and released with their generation; the engine artifact
byte length and SHA-256 are unchanged; production isolation remains verified; and the full inherited and new verification
pipeline passes locally and on Linux CI.

---

## 12. P.2b addendum (authorized 2026-12-10 by the WE-M1.4-P.2b directive)

The directive keeps revision 1.1 governing and amends it in four respects. These amendments are normative for P.2b and
later checkpoints.

| # | Amendment | Where implemented |
|---|---|---|
| C01 | `maxBridgeIndexEntries` is enforced **aggregately across the whole projection**, not per run, against the closed four-kind inventory in `browser/src/bridge.ts` (header): `pair-index-element`, `run-record`, `node-association` (exactly the renderer's addressable nodes) and `container-record` (element, affordance, child-slot table and cumulative-offset prefix — one prefix element per occurrence plus one terminal, charged only after those occurrences are charged as run records). Capacity is reserved before each allocation; the whole index is refused atomically on overflow. | `bridge.ts` `build` reservation loop, `BridgeIndexSummary` |
| C02 | `maxConversionSteps` bounds **one complete coordinate conversion** with one continuous budget spanning provenance lookup, ancestor walk, container and run lookups, child-slot resolution and offset-map comparisons. Canonical engine work is counted separately as `delegatedCalls` and is **not** charged; the allowance bounds neither all engine work nor wall-clock latency. | `bridge.ts` header, `mapDomPosition`, `mapLogicalPosition` |
| C03 | The bridge consumes the session's **owned, successfully resolved** effective allowance record; invalid configuration or unnoticed default substitution is refused, and the CP0 C01 provenance mechanism is preserved. | `limits.ts` `allowancesOf`, `session.ts` |
| C04 | Documentation corrections: the typed-array freezing comment in `offsetMap.ts`; the "100,001-entry" wording in the P.2a report (the ceiling is **100,000**); the allowance inventory described as nine keys (**there are ten**); and `constructionUnits` described as **accounted text units across the construction passes** rather than exact character-read operations. No Unicode algorithm redesign. | `offsetMap.ts`, `WE-M1.4-P.2a-Completion.md`, `WE-M1.4-P.1-R1-Completion.md` |

**Caret legality (plan §9, directive §9).** The published engine result that proves caret legality is
`resolvePosition(snapshot, address, offset)` → `PositionContextResult`, whose `context.caret` is true only when the exact
coordinate supplied is a caret boundary. `normalizePosition` is **never** called by the browser layer: it relocates a
coordinate rather than reporting whether it may be used. This refines InteractionContract **B-04**, whose wording said a
mid-grapheme caret "is normalized by `normalizePosition`"; the contract text is not silently rewritten — the refinement is
recorded in `milestones/WE-M1.4-P-InteractionContract.md` §16 and in `WE-M1.4-P.2b-Completion.md` §8.

**P.2c is not authorized by this addendum and was not started.**

## 13. WE-M1.4-P.2b-R1 addendum (authorized 2026-12-10 by the WE-M1.4-P.2b-R1 directive)

The R1 directive keeps revision 1.2 governing and amends §12 in the respects below. **These amendments supersede the C01 and
C02 rows of §12**, which recorded the four-kind inventory and the after-the-fact conversion budget that R1 found incomplete;
**C03 and C04 stand unchanged**. Nothing in this addendum authorizes P.2c, P.3, P.4, WE-M1.5 or WE-M1.6.

| # | Amendment | Where implemented |
|---|---|---|
| F01 | `maxConversionSteps` bounds **one complete coordinate conversion** with **one** budget that **reserves capacity before** each charged operation: provenance lookup, root attachment, one per ancestor hop (the hard-coded 4,096-hop limit is removed in favour of the remaining allowance), container and run lookup, each integrity check, one per UTF-16 unit of any text-divergence scan, child-slot resolution, prefix read, and the closed-form worst case `ceil(log2(pairs + 1))` of any offset-map search. The **remaining** allowance is passed **into** offset-map conversion (`OffsetMap.toCodePoint`/`toUtf16` accept an optional per-call budget; `searchLimit(budget)` clamps the published ceiling), so a zero remaining allowance is representable internally without substituting the configured default. A final defensive gate still refuses publication of any successful result whose charged work exceeds the allowance. Constant-time operations are excluded under a documented policy. Engine calls remain `delegatedCalls` and bound neither engine work nor wall-clock latency. | `bridge.ts` `ConversionWork`, `charge`/`reserve`/`overBudget`, `searchWorstCase`; `offsetMap.ts` budget parameters |
| F02 | The retained index is accounted against a closed **six-kind** inventory under one aggregate `maxBridgeIndexEntries` allowance per projection generation: `container-record`, `node-association`, `text-run-record`, `pair-index-element`, `child-slot-entry` and `cumulative-prefix-entry`, with the identity `entriesUsed = containers + addressableNodes + slotEntries + prefixEntries + runs + pairIndexEntries`, per container `1 + addressableNodes + childNodes + (occurrences + 1)` and per run `1 + pairCount`. Capacity is reserved before each retained append, so an oversized projection is refused **before** the slot table is built; node associations stay charged even where the DOM node was already charged against `maxProjectedNodes`; **no second configurable index allowance is introduced**. A separate **temporary-construction** domain is bounded by `maxProjectedNodes` for per-container grouping and child-lookup collections released at the end of each container's construction, and the retained entry count is never presented as an exact heap-memory measurement. | `bridge.ts` header inventory, `build`, `attach`; `BridgeIndexSummary` |
| F03 | Both conversion directions verify a **bounded integrity policy** over the relevant projected path: active projection generation, actual renderer-issued node identity, expected container key and `SnapshotAddress`, expected inline occurrence, expected parent and wrapper relationship, child-slot identity and ordering against the indexed table, text-node coordinate consistency against the node's **current** content, caret-affordance structure, and validity of the returned DOM offset. Divergence is refused as `projectionStale` with a named fault; it never reconstructs canonical content from the DOM, never mutates the canonical snapshot and never relocates the coordinate. Text divergence is detected with transient per-run digests (UTF-16 length plus two 32-bit rolling digests) and **no retained duplicate authored-text model**. Integrity scanning is charged against the same conversion budget, and budget exhaustion inside a check is reported as `oversizeProjection`, never as damage. | `bridge.ts` `verifyRun`, `verifyText`, `verifySlot`, `verifyAffordance`, `digestsOf` |
| F04 | Every refusal bound carries a **`boundScale`** discriminator — `utf16-run-relative`, `codepoint-run-relative`, `codepoint-container-relative`, `dom-child-index` — and the surrogate upper boundary is `pairStart + 2`: for a pair at UTF-16 offset `s`, `s` and `s + 2` are addressable and `s + 1` is the invalid interior. Surrogate-interior bounds are run-relative UTF-16 coordinates; grapheme-interior bounds returned by the engine are canonical container-relative code-point coordinates, and neither is described as being in the caller's own scale unless that is established. Bounds are never silently converted or relabelled. | `bridge.ts` `BridgeBoundScale`, `toCodePoint`, `toUtf16`, `fromConversion` |
| F05 | The original **typed construction refusal is preserved**: resource exhaustion, stale projection, invalid coordinate infrastructure and unsupported mapping remain distinguishable when a later conversion is attempted, and with **no index yet established** the refusal is `positionUnmappable` with sub-reason `coordinate-index-not-established`, otherwise `coordinate-index-unavailable:<recorded reason>`. No new interaction code is introduced; the existing codes carry the new sub-reasons. | `bridge.ts` `unavailable`, `indexSummary` |

**Caret legality, restated normatively.** InteractionContract **B-04 is rewritten** (contract revision 1.6) to require exact
caret validation through `resolvePosition` with **refusal without relocation**; the original allowance wording is preserved as
the historical record in that contract's §16.1, with the change recorded in §17. `normalizePosition` remains uncalled on the
coordinate path. `moveCursor` **computes** a new caret position and does not mutate the canonical document; the bridge does not
use it because it must answer whether a supplied coordinate is a caret, which is what `resolvePosition` reports.

**Grapheme-interior refusal** remains `positionUnmappable` with a distinct sub-reason, and the development **coordinate probe**
remains available alongside the future selection inspector, per the R1 resolutions. Recorded limitations **L-R1-01 … L-R1-05**
and open questions **Q-R1-01 … Q-R1-04** are in `WE-M1.4-P.2b-R1-Completion.md` §§13–14.
