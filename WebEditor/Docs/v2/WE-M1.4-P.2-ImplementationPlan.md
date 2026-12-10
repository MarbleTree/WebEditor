# WE-M1.4-P.2 — Selection and interaction implementation plan

**Status:** prepared by **WE-M1.4-P.2-CP0** (CP0-WP3) and **submitted for architectural review**. This document authorizes
nothing by itself: **P.2 implementation remains unauthorized until this plan is reviewed**. P.3, P.4, WE-M1.5 and WE-M1.6
remain unauthorized. Where this plan contradicts the P.0 plan's P.2 sketch (`milestones/WE-M1.4-P-ImplementationPlan.md`
§3 "P.2 — Selection and interaction"), this document is the later proposal and the review decides; the sketch is not
silently overwritten.
**Date:** 2026-12-09
**Revision:** 1.0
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

**Representation (proposed):** store the list of UTF-16 offsets at which a **surrogate pair starts** in the run, as a
frozen typed array, plus the run's UTF-16 length and code-point length.

```
codePointOffset(utf16) = utf16 − (number of pair starts strictly below utf16)
utf16Offset(cp)        = cp + (number of pair starts at or below cp)
```

Rationale: a full `Int32Array` of length `L+1` per run costs 4 bytes per UTF-16 code unit for every document, whereas the
pair-start list costs 4 bytes per **non-BMP character**, which is the only thing that makes the two scales differ. The
representation is exact for BMP text (empty list, identity conversion) and exact for astronomic text (binary search over
the pair starts). It introduces **no** grapheme logic.

| # | Conversion rule |
|---|---|
| CC-01 | A UTF-16 offset that falls **between a high and a low surrogate** is rejected outright with `playground.invalidPosition` (F03.3). It is never advanced or rewound. |
| CC-02 | Offsets outside `0..length` are rejected with `playground.invalidPosition`, not clamped. |
| CC-03 | The map is built from the run's **own** text as the renderer saw it. It is never rebuilt by reading the DOM, and it is never rebuilt for a node of a superseded generation. |
| CC-04 | Adjacent text runs in one container are addressed by **cumulative logical length** (B-07): the bridge walks the container's projected runs in order and subtracts each run's logical length to find the run a DOM caret falls in. A DOM caret at the boundary between two runs resolves to the single shared logical offset; the tie is broken by the explicit affinity argument, never by node identity. |
| CC-05 | A **zero-length** run contributes 0 to the cumulative length and is never a caret target (B-06). It must still be counted, or every later offset shifts. |
| CC-06 | A **formatting boundary** between two runs of identical text is not snapped: two DOM carets on either side of the boundary resolve to two different logical offsets only if the runs are distinct; where the runs are distinct they are distinct offsets (B-08). |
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
| DOM → logical | `(node, offset)` from `getSelection()`, a click, or a synthetic range | `DocumentPosition` + classification | hand-computed code-point tables in `browser/tests/offset-map.test.ts`; Playwright fixtures with authored expected coordinates |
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

### 7.1 New derived-index allowances (proposed; values need review)

These are **Playground/browser resource constraints, not canonical validation rules**, and must not widen any engine
allowance. They join the existing effective allowance record so the session, renderer, bridge and diagnostics collector
keep one shared effective record (C01).

| Proposed key | Default | Ceiling | What it counts |
|---|---:|---:|---|
| `maxBridgeIndexEntries` | 20,000 | 100,000 | one entry per projected text-bearing run, plus one entry per surrogate pair in the projected text (the pair-start lists) |
| `maxConversionSteps` | 4,096 | 65,536 | the run-walk and binary-search steps permitted for **one** coordinate conversion, so a pathological projection cannot make one click cost the whole document |
| `maxSelectionEndpoints` | 2 | 2 | fixed: a selection has exactly two endpoints; a third is a defect, not a limit |

`maxProjectedNodes`, `maxProjectedTextCodeUnits`, `maxLabelChars`, `maxInspectorChars`, `maxDiagnosticRecords`,
`maxDiagnosticPayloadChars` and `maxInteropResponseBytes` (with its CP0 C03 floor of 4 KiB) are unchanged and continue to
apply. `maxBridgeIndexEntries` is **reserved against** `maxProjectedTextCodeUnits`: an index cannot be built for text the
projection was not allowed to project, so the two gates must be checked in that order.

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
| Supplementary plane | `A😀B` (UTF-16 length 4, code points 3) | UTF-16 1 → offset 1; UTF-16 3 → offset 2; **UTF-16 2 → `playground.invalidPosition`** | offset 1 → UTF-16 3; offset 2 → UTF-16 4 |
| Combining marks | `e` + U+0300 + `x` | the bridge reports the exact code-point offset and does **not** decide caret legality | a legal caret from `moveCursor` addresses the cluster boundary |
| Emoji ZWJ sequence | family emoji (multiple code points, one cluster) | interior offsets are reported exactly; legality is delegated | only engine-legal carets are addressed |
| Empty paragraph | paragraph with no runs | the caret affordance → `(container, 0)` | `(container, 0)` → the affordance node |
| Zero-length run | run with `""` between two runs | never a target; offsets after it are unshifted | no DOM caret is ever written inside it |
| Line break / tab | `a`, lineBreak, `b` | lineBreak contributes 1; interior refused | offset 1 addresses the boundary after the break |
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

2,321 TypeScript tests across 104 files (the CP0 figure), 130 .NET tests, 53 pinned upstream fixtures, 64 canonical
byte-stability tests, 68 revision-family protection tests, 77 multi-command R1 and closure tests, 24 CP0-A counting-boundary
tests, 4 engine Playwright tests, 9 live Blazor interop tests, 36 Playground Playwright tests (the CP0 figure). New P.2
tests are additive and reported as new counts.

---

## 9. Proposed P.2 sub-checkpoints

| Sub-checkpoint | Scope | Exit evidence |
|---|---|---|
| **P.2a** — offset map and coordinate conversion, DOM-free | `offsetMap.ts` plus its unit tables | every §8.1 conversion row passes as an authored expectation; no DOM dependency in `offsetMap.ts` |
| **P.2b** — bridge against a live projection | `bridge.ts`, generation binding, refusal codes | both directions pass against a real browser page; stale/foreign/unsupported refusals carry the §10 codes |
| **P.2c** — selection state, restoration and event ownership | `selection.ts`, `interaction.ts`, selection inspector, Razor wiring | drag/click/keyboard navigation produce the authored logical selection; restoration survives re-projection, replacement and disposal; the registered listener set equals the P.2 set |

Each sub-checkpoint remains subject to architectural review; none is authorized by this document.

---

## 10. Unresolved architectural questions (must be settled before implementation)

| # | Question | Why it cannot be decided by the implementer |
|---|---|---|
| Q-P2-01 | **Grapheme-interior DOM caret.** A mouse click can land inside a cluster. Refuse (`playground.positionUnmappable`) or normalize to a cluster boundary? F03.6 permits normalization only inside the equivalence class, and a cluster boundary is a *different* logical offset. | It is exactly the "intentional browser-position normalization policy" AD-P05 says must be explicitly proposed and reviewed. |
| Q-P2-02 | **Element child-boundary offsets.** Browsers hand element positions for clicks between inline runs. CC-14 accepts only unambiguous same-container boundaries; is that sufficient for usable mouse selection, or must the accepted set be widened? | Widening changes which DOM positions are addressable, i.e. the bridge's public semantics. |
| Q-P2-03 | **Index construction timing.** Eager at render (bounded by the same pass as F07.2/F07.3, but costs every projection) or lazy per run on first coordinate query (cheaper, but the bound is discovered later and the "reserve before allocation" rule needs a per-run form)? | It changes where presentation refusal is observed and what a developer sees. |
| Q-P2-04 | **Cross-container selection.** Refuse in P.2 (this plan's SL-05) or allow paragraph-crossing selection now? | It determines whether P.2's selection model is single-container, and P.3's `replaceSelection` reach depends on it. |
| Q-P2-05 | **Affinity defaulting for DOM-derived positions.** SL-04 proposes `downstream` for clicks. Is a default acceptable at all, or must every DOM-derived entry point require an explicit affinity from the caller? | `MAP_POSITION_OPTION_KEYS = ['affinity']` is accepted surface; a default is a policy, not an implementation detail. |
| Q-P2-06 | **New allowance keys.** `maxBridgeIndexEntries` and `maxConversionSteps` are new keys on the effective allowance record. Reusing existing gates instead would conflate projection size with index size. | Adding keys changes the approved ceiling table in `WE-M1.4-P.1-R1-Completion.md` §4, which CP0 approved as-is. |
| Q-P2-07 | **Logically collapsed selection in the DOM.** The DOM cannot express affinity, so restoration must choose one representation. Which, and what does the inspector show? | It is a user-visible fidelity decision. |
| Q-P2-08 | **Navigation keys in P.2.** The P.0 sketch put a navigation subset of `input.ts` in P.2. Keyboard navigation dispatches `moveCursor`, which is read-only, but it is still an editing-adjacent listener. | The scope exclusion "no keyboard editing" and the P.0 sketch are in tension; the review must say which wins. |

---

## 11. Exit gate for P.2

P.2 is complete when: every §8.1 expectation passes in both directions against the actual published artifacts; the
refusal vocabulary in InteractionContract §10 is produced by real paths and by no other path; selection survives
re-projection, same-snapshot refresh, document replacement and disposal; the registered listener set equals the P.2 set;
index and conversion accounting are reserved before allocation and released with their generation; the engine artifact
byte length and SHA-256 are unchanged; production isolation remains verified; and the full inherited and new verification
pipeline passes locally and on Linux CI.

**Do not begin P.3 automatically.**
