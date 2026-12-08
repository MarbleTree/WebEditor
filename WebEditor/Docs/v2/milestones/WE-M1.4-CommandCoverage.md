# WE-M1.4 — Command coverage matrix

**Status:** vocabulary authorized at WE-M1.4.1; per-command implementation status recorded per row.
**The three text commands are implemented at WE-M1.4.2** (§1 rows and §9); **the two structural commands `splitBlock`
and `mergeBlocks` are implemented at WE-M1.4.3** (§1 rows and §13); **the two mark commands `setMarks` and `clearMarks`
are implemented at WE-M1.4.4 and hardened at WE-M1.4.4-R1** (§1 rows, §4, §14 and §15); **multi-command execution over an
ordered command list is implemented at WE-M1.4.5** (§1 rows, §6 and §16); **WE-M1.4.6 integrates and verifies the seven
commands individually and in supported mixed transactions against independently specified expectations (§18)**.
**Date:** 2026-12-08 (WE-M1.4.6 integration coverage record; WE-M1.4.5-R1 closure 2026-12-07)
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. No canonical inline, block or mark kind is invented here; the kind tables
are the pinned ones (`src/validation/validator.ts` `BLOCK_TYPES`, `INLINE_TYPES`, `KNOWN_MARK_TYPES`).

## 1. The authorized command vocabulary

| Command | Record keys (closed) | Initial scope | Implemented at |
|---|---|---|---|
| `insertText` | `kind, container, offset, affinity, text` | one supported text-bearing container | WE-M1.4.2 |
| `deleteSelection` | `kind, selection` | one supported text-bearing container | WE-M1.4.2 |
| `replaceSelection` | `kind, selection, text` | one supported text-bearing container, one atomic operation | WE-M1.4.2 |
| `splitBlock` | `kind, container, offset, affinity, newId` | a supported paragraph under its existing parent | WE-M1.4.3 |
| `mergeBlocks` | `kind, first, second` | adjacent compatible paragraphs under the same parent | WE-M1.4.3 |
| `setMarks` | `kind, selection, marks` | supported existing inline mark vocabulary, one text-bearing container | WE-M1.4.4 |
| `clearMarks` | `kind, selection, marks` | explicit removal of supported inline marks, one text-bearing container | WE-M1.4.4 |

There is no other command kind. A command record carrying a field outside its row is refused with
`transaction.commandInvalid`; an unknown `kind` is refused with `transaction.commandKindUnknown`.

## 2. Canonical block kinds and command reach

Pinned block kinds: `paragraph`, `heading`, `list`, `blockquote`, `code`, `table`, `image`, `horizontalRule`,
`pageBreak`, `group`, `opaque`. Text-bearing kinds in the flow profile: `paragraph`, `heading`, `code`.

| Block kind | `insertText` / `deleteSelection` / `replaceSelection` | `splitBlock` | `mergeBlocks` | `setMarks` / `clearMarks` |
|---|---|---|---|---|
| `paragraph` | supported | supported (authored identity preserved, explicit `newId`) | supported when adjacent, same parent, compatible metadata | supported |
| `heading` | supported (text-bearing) | refused — splitting a heading is a structural restructure, not authorized | refused | supported |
| `code` | supported (text-bearing) | refused | refused | supported |
| `list`, `blockquote`, `group`, `table` | refused — not text-bearing | refused | refused | refused |
| `image`, `horizontalRule`, `pageBreak` | refused — atomic, no interior position | refused | refused | refused |
| `opaque` | refused — opaque content is never mutated | refused | refused | refused |
| unknown / extension kind | refused — not a supported canonical kind | refused | refused | refused |

A non-text-bearing container named by a text command refuses through the selection contract with
`selection.containerNotTextBearing`; a container that does not exist refuses with `selection.containerUnresolved`; an
address belonging to another snapshot refuses with `snapshot-mismatch` and the transaction status `snapshot-mismatch`.

## 3. Inline occurrence categories and mutation reach

Pinned inline kinds: `text`, `lineBreak`, `image`, `field`, `bookmark`, `tab`, `formula`, `symbol`, `link`, `av:`,
`ext:`.

| Inline category | Mutation authorized | Refusal condition |
|---|---|---|
| `text` | edited by text commands; runs split locally, merged only when full formatting and semantic metadata are equivalent | interior-grapheme endpoint refuses rather than snapping |
| `lineBreak` | logical length 1; deleted only when the whole occurrence is selected | partial selection of one occurrence refuses |
| supported atomic non-text (`image`, `field`, `bookmark`, `tab`, `ext:` names) | deletion only when the complete occurrence is selected and removal is canonically valid | partial selection refuses |
| opaque inline occurrence (`av:` and opaque payloads) | **none** — inspectable, never mutated | any mutation refuses |
| formatting mark | logical length 0 | never a mutation target on its own |

## 4. Mark vocabulary

`setMarks` and `clearMarks` name the canonical mark types from the pinned kind table:
`bold`, `italic`, `underline`, `strike`, `subscript`, `superscript`, `code`, `smallCaps`, `allCaps`, `hidden`,
`link`, `color`, `highlight`, `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`,
`style`, `comment`, `insertion`, `deletion`, `formatChange`.

A `MarkRequest` may name only the canonical mark attributes `type, style, double, href, title, target, value, styleId,
description`. There is no extension carrier in a mark request, so a command cannot author extension data, a new style,
font or other registry definition, or an opaque payload. `setMarks` adds or updates only the explicitly requested kinds
and preserves unrelated marks; `clearMarks` removes only the explicitly named kinds. Conflicting or unsupported
combinations refuse; partial modification of an opaque mark or opaque inline payload refuses.

**Implementation status at WE-M1.4.4:** the record shape and every attribute type are proved (`transaction.markInvalid`),
an empty mark list is refused rather than treated as a no-op, and `type` membership in the canonical kind table is now
enforced at request-normalization time rather than deferred to result validation. The 25 known kinds split into **6
payload-validated kinds** (`underline`, `strike`, `link`, `color`, `highlight`, `style`) whose payload attributes are
checked against the accepted mark rules, and **19 bare kinds** (`bold`, `italic`, `subscript`, `superscript`, `code`,
`smallCaps`, `allCaps`, `hidden`, `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`,
`comment`, `insertion`, `deletion`, `formatChange`) whose payload attributes must all be absent. `description` is accepted
on every kind. An `ext:`-prefixed or otherwise unknown kind refuses `transaction.markInvalid` before any mark is copied, so
a command can never author an extension mark, a new style, font or other registry definition, or an opaque payload.

## 5. Refusal conditions common to every command

| Condition | Status | Code |
|---|---|---|
| snapshot not published by the snapshot layer | `invalid` | `validation.snapshotUnowned` |
| option record malformed or unknown allowance | `invalid` | `validation.settingsInvalid` |
| command list not an array | `invalid` | `transaction.commandListInvalid` |
| list longer than `maxCommands` | `refused` | `transaction.budgetExceeded` |
| command record malformed / unknown field | `invalid` | `transaction.commandInvalid` |
| unknown command kind | `invalid` | `transaction.commandKindUnknown` |
| inserted text not a string, or carries an unpaired surrogate | `invalid` | `transaction.textInvalid` |
| total inserted code points above `maxInsertedCodePoints` | `refused` | `transaction.budgetExceeded` |
| selection spans more than one container | `refused` | `transaction.crossContainerUnsupported` |
| mark command with a collapsed selection | `refused` | `selection.selectionInvalid` |
| `mergeBlocks` naming the same paragraph twice | `refused` | `selection.selectionInvalid` |
| `splitBlock` without an explicit non-empty `newId` | `invalid` | `transaction.identityInvalid` |
| working copy above `maxWorkingCopyNodes` | `refused` | `transaction.workingCopyUnavailable` |
| command list holding more than one command | executed as one atomic transaction at WE-M1.4.5 (§16); the former `transaction.primitiveUnavailable` refusal is retired, and thirteen assertions that encoded it are individually documented in `WE-M1.4.5-Completion.md` §8 |
| mark command naming an unsupported, unknown or `ext:` mark kind, a malformed mark value, or a duplicated kind | `invalid` | `transaction.markInvalid` |
| mark command whose requested change would create a canonical mark conflict or duplicate | `refused` | `transaction.markInvalid` |
| mark command over a protected or warning-bearing text run | `refused` | `transaction.resultInvalid` |
| validated structural command of an unsupported block kind (`splitBlock`/`mergeBlocks` on heading, code, list, blockquote, table, image, horizontal rule, page break, group, opaque) | `refused` | `transaction.resultInvalid` |
| text command endpoint inside a grapheme cluster | `refused` | `selection.cursorNotCaret` |
| text command target container is not text-bearing (`list`, `blockquote`, `group`, `table`) | `refused` | `selection.containerNotTextBearing` |
| text command container cannot be resolved in the origin snapshot | `refused` | `selection.containerUnresolved` |
| text command address belongs to another snapshot | `invalid` | `snapshot-mismatch` |
| non-text inline occurrence only partly selected, or of a kind the pinned matrix does not authorize for removal | `refused` | `selection.selectionInvalid` |
| opaque inline occurrence inside the deleted range | `refused` | `selection.selectionInvalid` |
| text command would **split** a text run carrying `x` or unknown metadata | `refused` | `transaction.resultInvalid` |
| text command would **remove** a whole text run carrying `x` or unknown metadata | `refused` | `transaction.resultInvalid` |
| deleting all content of a `code` container | `invalid` | `validation.blockPayloadInvalid` |
| affected occurrences above `maxAffectedOccurrences` | `refused` | `transaction.budgetExceeded` |
| structural changes above `maxStructuralChanges` | `refused` | `transaction.budgetExceeded` |
| published mapping steps above `maxMappingSteps` | `refused` | `transaction.budgetExceeded` |
| result canonical node count above `maxResultNodes` | `refused` | `validation.limit-exceeded` |

## 6. Coordinate semantics for multi-command transactions

1. Every supplied address is validated against the **origin** snapshot before anything executes.
2. Each command's coordinates are then mapped through the preceding successful commands' recorded transformations.
3. Commands execute in supplied order.
4. A command whose mapped target no longer satisfies its preconditions refuses; the whole transaction is refused.
5. An origin address is never reinterpreted as a working-copy address, and a command may not implicitly target a newly
   created container through a fabricated origin address. Content created by one command is targeted by a later
   transaction; transaction-local target handles are deferred.

**Overlapping targets.** Two commands whose ranges overlap are executed in supplied order against the working copy, and
the second command's coordinates are the mapping of its origin coordinates through the first command's recorded
transformation. Where that mapping collapses (both endpoints land on the same boundary because the first command deleted
the second command's content), the second command's preconditions are re-checked against the mapped target and it refuses
rather than editing an unrelated range. Overlap is therefore observable and deterministic, never order-dependent by
accident.

## 7. WE-M1.4.1-R1 malformed-input coverage

The corrective patch WE-M1.4.1-R1 changes no row above and authorizes no new command. It makes the refusal conditions of
§5 total for malformed ordinary caller data: a null command, a null command-list element, a null selection, a null selection
endpoint, a null mark request and a null nested mark value answer the typed refusal statuses and codes of §5 rather than an
exception, because `isPlainRecord()` rejects `null` before any prototype read. Non-data objects are refused (class instances,
arrays where a record is required, and built-ins such as `Date`, `Map`, `Set` or `RegExp`, whose prototype is neither
`Object.prototype` nor `null`), while null-prototype records are accepted as data records because they inherit nothing. An
accessor-bearing plain record is accepted with a documented caveat: the prototype rule governs inheritance, not own
properties, so an own accessor runs once during normalization and the value it returned then is the value the transaction
used. Nested mark requests are capped per command and diagnostic vectors are sliced with a
`producerTruncated` marker, so a malformed command cannot accumulate an unbounded temporary record set. Regression coverage:
`tests/m14-1-r1-null-validation.test.ts` (16 tests) and `tests/m14-1-r1-resource-budget.test.ts` (20 tests).

## 8. WE-M1.4.1-R1 corrective follow-up (M14.1-F07)

The follow-up changes no row above and authorizes no new command. It strengthens the accessor caveat of §7 into a guarantee:
each **supported** field of a caller record is read exactly once into an engine-owned capture, and the value proof and the
defensive copy both consume that capture, so a getter, an accessor or a Proxy trap can no longer answer one value to the
proof and a different value to the copy — the value the transaction uses is the value that was proved. The read itself is
contained: a throwing accessor or a Proxy trap over a command record answers `transaction.commandInvalid`, over a nested
allowance record answers `validation.settingsInvalid`, over a structural address answers `transaction.addressInvalid`, and
over the command list itself answers `transaction.commandInvalid` (faulting element trap) or `transaction.commandListInvalid`
(faulting `length` trap). No caller-owned object is frozen, so caller records stay writable and unmodified. Regression
coverage: `tests/m14-1-r1-caller-capture.test.ts` (42 tests).

## 9. WE-M1.4.2 — text mutation coverage

**Implemented:** `insertText`, `deleteSelection`, `replaceSelection` for a **single-command** transaction over one
supported text-bearing container. The command vocabulary, the record keys and every row above §5 are unchanged; only the
`primitiveUnavailable` boundary row moved.

| Item | Delivered scope |
|---|---|
| Text-bearing containers | `paragraph`, `heading`, `code` (the authorized coverage matrix). `list`, `blockquote`, `group`, `table` refuse with `selection.containerNotTextBearing`. |
| Offsets | container-relative Unicode **code-point** offsets, resolved through the accepted story layer; endpoints must be grapheme boundaries. |
| Removable non-text occurrences | `lineBreak`, `image`, `field`, `bookmark`, `tab`, `ext:` names — **only when the complete occurrence is selected** and removal is canonically valid. `formula`/`math`, `symbol`, `link`, `av:` and opaque payloads are never mutated. |
| Formatting inheritance | the inserted run inherits the canonical `marks` array of the affinity-selected adjacent **text run** (upstream → previous item, downstream → next item, caret inside a run → that run); an absent or non-text neighbour yields the canonical empty array. |
| Local normalization | text runs are split where needed and merged only when every non-`text` field deep-equals and at least one side was created by this command; unknown and opaque payloads are carried by value. |
| No-change outcomes | empty inserted text, a collapsed selection and a canonically unchanged replacement all return the **origin snapshot identity** with `commandsApplied: 0`. |
| Atomicity | `replaceSelection` is one planning pass, one mapping step and one published snapshot; no intermediate deletion state is published. |
| Multi-command lists | refuse as a whole with `transaction.primitiveUnavailable`; a supported prefix is never executed. |

Regression coverage: `tests/m14-2-text-insertion.test.ts` (30), `tests/m14-2-text-deletion.test.ts` (24),
`tests/m14-2-text-replacement.test.ts` (19), `tests/m14-2-unicode-text-mutation.test.ts` (16),
`tests/m14-2-position-mapping.test.ts` (30), `tests/m14-2-atomicity.test.ts` (19),
`tests/m14-2-resource-budgets.test.ts` (23) — 161 new tests.

**Reported at WE-M1.4.2, resolved by the architectural review:** the interior-grapheme endpoint code, the empty-container
and atomic-occurrence inheritance policy and the `link` removability question are settled by answers B, C and F (below in
§10); the replacement endpoint affinities are settled by answer A in `WE-M1.4-PositionMappingContract.md` §5.

## 10. WE-M1.4.2-R1 — corrective coverage

| Item | Coverage after the corrective review |
|---|---|
| Answer B — interior-grapheme endpoint | `selection.cursorNotCaret` is confirmed as the reused code; no new diagnostic is introduced |
| Answer C — inheritance policy | an empty `marks` array is approved when the affinity-selected neighbour is absent, atomic or otherwise not a supported text run; an empty container inherits none; paragraph properties and document-level styles are preserved; the engine never searches across atomic occurrences and introduces no pending typing marks |
| Answer D — replacement inheritance source | non-collapsed selections inherit from the original ordered start and its affinity; logically collapsed selections inherit from the **original focus position and its affinity**; inheritance is resolved before content is deleted or modified |
| Answer F — atomic occurrences | a completely selected, supported, nonopaque atomic occurrence is removable and has logical length 1; an occurrence beginning at the deletion end is not selected; `link` and other unsupported inline occurrences keep refusing pending explicit semantic coverage review |
| Answer G — empty code content | deleting all content of a `code` container answers `invalid` / `validation.blockPayloadInvalid` atomically; the block is not converted, removed or padded |
| Metadata preservation (F01) | existing-run slices keep their semantic fields; merges require equivalent complete metadata; splitting or removing a run that carries `x` or unknown metadata refuses with `transaction.resultInvalid` |
| Normalization window (F02) | only immediate neighbours may participate, newly created runs are the only fold seeds, a zero-length run is a barrier, and every participating occurrence is charged before allocation |
| Empty edits (F03) | logically empty edits short-circuit to `no-change` with origin identity before working-copy acquisition |
| Zero-length runs (F04) | tolerated zero-length text runs in the affected window are preserved; unrelated canonical warnings are not repaired |
| Inherited limits (F05) | the result snapshot inherits the origin's applicable model limits and diagnostics bound |

Regression coverage: `tests/m14-2-r1-metadata-preservation.test.ts` (14),
`tests/m14-2-r1-normalization-window.test.ts` (15), `tests/m14-2-r1-empty-edits.test.ts` (20),
`tests/m14-2-r1-zero-length-runs.test.ts` (14), `tests/m14-2-r1-inherited-limits.test.ts` (10) — 73 new tests.

## 11. WE-M1.4.2-R1 — closure coverage

The command vocabulary, the block-kind reach and every row above §5 are unchanged; the closure patch narrows what a text
command may touch and proves the endpoint and limit guarantees.

| Item | Coverage after the closure patch |
|---|---|
| Protected text runs (CP01) | a text run carrying its own canonical `x` or unknown payload, **or** a mark carrying canonical `x` or an unknown payload, may not be modified, split, removed or merged while it lies inside an edited range; the transaction refuses `transaction.resultInvalid`. Prefix deletion, suffix deletion and partial replacement that would leave a surviving slice of a protected run all refuse. Merge candidates carrying equivalent unknown metadata also refuse, because payload equality does not establish merge semantics. Insertion at an adjacent valid boundary still applies when the protected occurrence itself is unchanged |
| Empty-edit caret proof (CP02) | collapsed `deleteSelection` and empty `replaceSelection` inside a combining-character grapheme or inside an emoji ZWJ sequence refuse with `selection.cursorNotCaret` instead of answering `no-change`; a valid collapsed selection whose anchor and focus affinities differ still answers `no-change` with origin identity; a valid no-change under a restrictive working-copy allowance still applies |
| Effective constraint inheritance (CP03) | the origin's individual depth allowances (`maxBlockDepth`, `maxListDepth`, `maxTableDepth`), the text-run code-point allowance, the inline-extension and resource payload allowances, the applicable wire allowances and the diagnostic allowance are inherited exactly, so nondefault asymmetric depth families with identical combined depth bounds behave differently; a mutation exceeding an inherited constraint refuses |
| Warning safety (CP04) | existing tolerated warnings are preserved across insert/delete/replace; no new warning category is introduced; an existing tolerated condition cannot be worsened; diagnostic truncation cannot be mistaken for warning safety; nothing is published on a warning-policy refusal |

Closure regression coverage: `tests/m14-2-r1-protected-metadata.test.ts` (13), `tests/m14-2-r1-empty-edits.test.ts` (28),
`tests/m14-2-r1-effective-constraints.test.ts` (17), `tests/m14-2-r1-warning-safety.test.ts` (13), plus the three
individually justified expectation updates in `tests/m14-2-r1-metadata-preservation.test.ts` (14).

## 12. WE-M1.4.3-CP0 — foundation prerequisite coverage

The vocabulary, the block-kind reach and every row above §5 are unchanged. CP0 adds no command, no scope and no
implementation of a structural or mark primitive; it narrows what the three text commands may touch and pins the
diagnostic-allowance guarantee.

| Item | Coverage after CP0 |
|---|---|
| Diagnostic allowance inheritance (C01) | the result snapshot's diagnostic allowance is the narrowing of the origin's allowance and the caller override, so an omitted, equal, smaller or **larger** override all behave within the origin's bound; inherited diagnostic constraints hold across successive transactions; a validation whose findings exceed the effective allowance truncates and refuses atomically |
| Warning-bearing mark protection (C02) | a run whose mark set contains an unknown mark type, an `ext:` mark type (well formed or malformed) or a simultaneous `color` + `highlight` pair is protected: prefix deletion, suffix deletion, partial replacement leaving a surviving slice, and merge candidates carrying equivalent unsafe mark sets all refuse `transaction.resultInvalid`; insertion at an adjacent valid boundary still applies; an unsafe neighbour is never inherited; a run carrying only known, non-conflicting marks remains editable |

CP0 regression coverage: `tests/m14-3-cp0-diagnostic-inheritance.test.ts` (13), `tests/m14-3-cp0-warning-bearing-marks.test.ts`
(20).

## 13. WE-M1.4.3 — structural command coverage

The vocabulary, the block-kind reach table in §2 and every row above §5 are unchanged: WE-M1.4.3 implements the two
structural commands already authorized by the matrix, it does not widen the vocabulary and it adds no command.

| Item | Coverage after WE-M1.4.3 |
|---|---|
| `splitBlock` implemented scope | paragraph blocks only, at a grapheme-safe container-relative logical offset, tail inserted immediately after the origin under the same parent. Supported parents: document root, `section`, `group`, `listItem`, table cell (every canonically valid paragraph position). Empty-paragraph splitting (start, middle, end and empty → two empty) is authorized; no empty text run is manufactured |
| `mergeBlocks` implemented scope | compatible adjacent paragraphs under the same parent where `second` is the immediate next sibling of `first`. Empty/nonempty combinations, two empty paragraphs, survivor identity and retired-identity removal are all covered. Cross-parent merge, reversed order, nonadjacency and identical addresses refuse |
| Explicit `newId` | command-shape validation (non-empty string, pinned node-id shape) refuses `transaction.identityInvalid` with status `invalid`; a well-formed id colliding with an applicable existing identity in the origin document refuses `transaction.resultInvalid`. No automatic ID generation |
| Metadata copy/refusal | copied to the tail: `format`, `layout`, `styleId`. Refused attachments: block `x`/`unknown` bags, `numberingId`, `numberingInstanceId`, `listFormat`, `ordered`, `start`, `restart`, `format.numbering`, `tableFormat`, `image`, child collections. Merge requires equivalent `type`, `kind`, `styleId` and deep-equal `format`/`layout` |
| Inline relocation coverage | relocated whole (WE-M1.4.3-R1 F01 positive authorization): `text`, `lineBreak` and `tab`, and only when the item carries no carrier bag and no opaque, unknown or semantically unsafe mark set. Refused relocation: `image` (every accepted image carries a paragraph-level resource edge), `noteRef` (deferred), `field`, `bookmark`, `symbol`, `math`, `contentControl` (reserved), `opaque`, any `ext:`-prefixed kind, unknown non-extension kinds, any item carrying a carrier bag, and any protected run. Canonical acceptance is never treated as relocation safety |
| Protected/warning-bearing content | a text run straddling a split boundary that is protected (`x`/unknown payload present) or carries an unsafe mark set (unknown mark type, `ext:` mark, `color` + `highlight` pair) refuses `transaction.resultInvalid`; a protected run is never relocated whole into the tail either, so occurrences are never partitioned or duplicated. **WE-M1.4.5 entry correction C01** adds the revision family (`comment`, `insertion`, `deletion`, `formatChange`) to that barrier through the shared `protectedMutationRun()` predicate in `src/transactions/protection.ts`, so a revision-bearing run also refuses a straddling split and is never relocated into the tail |
| Zero-length occurrences | AD-S01 partition (before `P` stays in the head; at and after `P` moves to the tail), independent of affinity; an empty occurrence that moves to the tail is a whole-occurrence move and is therefore subject to the relocation coverage row above, while one that stays in the head is not relocated at all; ordering, metadata and tolerated duplicates preserved; zero-length barriers survive merges because no normalization runs at the join |
| Address corrections | every ID-bearing address of the shifted siblings and their ID-bearing descendants is corrected and charged; the preflight walk is remaining-budget-aware (WE-M1.4.3-R1 F02) and bounded in every dimension by the R1 closure patch CP01: it walks with collection-index cursor frames so a child collection is never expanded onto the traversal stack in bulk, stops at allowance + 1 ID-bearing occurrences, inspects at most allowance + 1 child entries, keeps peak pending traversal frames at 1–4 regardless of subtree width, and reports all five work figures in the refusal reason; exhaustion refuses `transaction.budgetExceeded` atomically with no correction record allocated |
| Budget coverage | `affectedOccurrences` (split `content.length + createdRuns + 2` charging both the retained original and the created tail paragraph, merge `firstBlock.content.length + secondBlock.content.length + 2` charging both the retained first and the retired second paragraph — WE-M1.4.3-R1 F03 plus the R1 closure patch CP02, with the split's lower bound checked before any content scan), `structuralChanges` = 3 (a different resource dimension from `affectedOccurrences`; the two may overlap), `maxAddressCorrections`, `maxResultNodes` predicted before result allocation in the canonical gate's accounting domain through the shared `countShapeNodes` helper (R1 closure CP03) and still enforced by the accepted snapshot walk bound, `maxWorkingCopyNodes`, and the inherited model/wire/diagnostic constraints |
| Mapping | split and merge step kinds replay per PositionMappingContract §6; both split-boundary affinities, merge offsets, unaffected siblings/descendants, forward and backward selections, logically collapsed selections with differing affinities, valid mapped cross-container selections, grapheme changes at merge joins, foreign/fabricated mappings and exact origin/result ownership are pinned |
| Still refused | multi-command lists; heading/code splitting; list restructuring; table-row/cell structural editing; cross-parent merge; cross-container deletion or replacement; mark mutation across containers; history/undo/redo; UI and Developer Playground integration |

WE-M1.4.3 regression coverage: `tests/m14-3-split-block.test.ts` (47), `tests/m14-3-merge-blocks.test.ts` (25),
`tests/m14-3-structural-mapping.test.ts` (25), `tests/m14-3-structural-address-correction.test.ts` (20),
`tests/m14-3-reference-safety.test.ts` (15), `tests/m14-3-structural-atomicity.test.ts` (36) — 168 new tests.

WE-M1.4.3-R1 regression coverage, including its architectural closure: `tests/m14-3-r1-inline-relocation.test.ts` (26,
unchanged — F01 is accepted and its coverage did not move), `tests/m14-3-r1-address-enumeration.test.ts` (21, extended by
CP01's traversal-frame, child-entry and wide/deep-shape cases), `tests/m14-3-r1-resource-accounting.test.ts` (24, extended by
CP02's finalized charges and early lower-bound refusals), `tests/m14-3-r1-cp03-node-prediction.test.ts` (18, new — CP03's
gate-domain requirement boundaries) — 89 new tests, with inherited assertions updated only where an accounting rule or the relocation policy changed — one reserved-kind
relocation in `tests/m14-3-split-block.test.ts` now refuses (F01), five `maxAffectedOccurrences` boundaries in `tests/m14-3-structural-atomicity.test.ts` move by one (two by F03, three further by CP02) and three result-node tests in the
same file measure the requirement in the canonical gate's domain (CP03); each change is justified individually in
`WE-M1.4.3-R1-Completion.md` §5.

## 14. WE-M1.4.4 — mark mutation coverage

The vocabulary, the block-kind reach table in §2 and every row above §5 are unchanged: WE-M1.4.4 implements the two mark
commands already authorized by the matrix. It adds no command, no mark kind and no registry capability. The positive
coverage matrix below was published before any mutation behaviour was implemented, and the implementation is bounded by
it.

| Item | Implemented coverage |
|---|---|
| Text-bearing containers | `paragraph`, `heading`, `code` — the same set `classifyBlockType` reports as text-bearing. `list`, `blockquote`, `group`, `table`, `image`, `horizontalRule`, `pageBreak`, `opaque`, `ext:` and unknown kinds refuse `selection.containerNotTextBearing`, because a mark command needs the container's logical-offset index and none exists |
| Mark kinds (**WE-M1.4.4-R1, AD-M04**) | an explicit **mutation-authorization** vocabulary, **not** the pinned `KNOWN_MARK_TYPES` collection. Authorized (14): `bold`, `italic`, `underline`, `strike`, `subscript`, `superscript`, `code`, `smallCaps`, `allCaps`, `hidden`, `color`, `highlight`, `link`, `style`. Of these, 6 are payload-validated (`underline` style+colour, `strike` double+colour, `link` required `href`+`title`+`target`, `color` required colour, `highlight` required colour, `style` required `styleId`) and 8 are bare and must carry no payload attribute; `description` is accepted on every kind. Canonical **recognition** still covers all 25 kinds — the reader is unchanged — but recognition no longer implies mutation authorization |
| Deferred mark kinds (**WE-M1.4.4-R1**) | `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`, `deletion`, `formatChange` (11 known kinds). Both `setMarks` and `clearMarks` refuse a request naming one with `transaction.markInvalid`, in request proof, before any protection or partition logic runs. Their canonical meaning is unchanged: an existing document carrying them stays readable, and their records are preserved verbatim by unrelated operations where semantic preservation is established. The revision family (`comment`, `insertion`, `deletion`, `formatChange`) additionally makes a run carrying it a merge/partition barrier for mark commands, because partitioning or merging such a run changes which text the revision covers |
| Refused mark kinds | any `ext:<vendor>.<name>` name, any name outside the pinned vocabulary, and any payload the pinned rules reject — `transaction.markInvalid`, before any mark is copied. Applying an extension or unknown mark type would introduce the accepted `validation.markUnknown` warning, and a mark request carries no extension carrier at all |
| `setMarks` semantics | replaces the whole mark record of each explicitly named kind — updated in place where the run already carries that kind, appended in request order where it does not — and preserves every other mark of the run verbatim, including its own order. Existing marks are never reordered, and no implicit toggle is introduced |
| `clearMarks` semantics | removes the explicitly named kinds **by kind only**; the other attributes of a removal request are ignored, because the shared `MarkRequest` record is fully defaulted by normalization and a supplied attribute cannot be distinguished from a defaulted one. Clearing an absent mark reconstructs nothing. It is never "clear all formatting" |
| Request proof | a `setMarks` request must satisfy the pinned payload rule for its kind, because it describes the whole record the engine leaves behind; a `clearMarks` request proves only its kind. A command naming one kind twice refuses `transaction.markInvalid` (the pinned `validation.markDuplicate` error). A request list longer than `MAX_MARK_REQUESTS_CEILING` refuses before any mark is copied |
| Non-text occurrences | ordinary `text` runs are the only occurrences a mark command gives marks to. `lineBreak`, `tab`, `image`, `field`, `bookmark`, `noteRef`, `formula`, `symbol`, `contentControl`, `math`, `av:`, `ext:` and `opaque` occurrences inside the selection are preserved verbatim and receive no mark; a selection covering only such occurrences has no canonical effect and commits as a no-change |
| Protected occurrences | the accepted CP0 predicates decide, unchanged: a run carrying its own `x`/`unknown` payload, a mark carrying a carrier or payload bag, an unknown or extension mark type, or a simultaneous `color` + `highlight` pair may only be kept whole and untouched. A command that would change such a run's mark set refuses `transaction.resultInvalid`; a command that provably changes nothing on it keeps the run verbatim. **WE-M1.4.4-R1 (AD-M02, AD-M03)** adds the revision family to the barrier and confirms that protected text is never silently skipped: an operation that would require modifying it refuses atomically, while a selection covering only non-text occurrences may commit as no-change. **WE-M1.4.5 entry correction C01** makes that barrier shared rather than mark-command-local — one `protectedMutationRun()` predicate in `src/transactions/protection.ts` is consumed by the text, structural and mark primitives alike, and TD-61 is resolved |
| Local normalization | only runs this command created or reconstructed may fold, and only with an immediate equivalent neighbour; equivalence is the full record deep-equal including every mark subtree. Protected, opaque, atomic and zero-length occurrences are barriers, and every inspected neighbour is charged. **WE-M1.4.4-R1 (F05)**: each merge group's text fragments are collected and the merged run is materialized **once** — the accepted pairwise fold, which re-materialized the accumulated text at every step, was removed as dead code when both the text and mark paths switched to the shared single-materialization pass |
| Zero-length runs | never selected by a half-open interval, kept verbatim, never a merge participant, never re-created; no path in the module builds an empty run |
| No-change contract | a command whose requested marks are already exactly present (setting) or already absent (clearing) returns the **origin snapshot identity** with `commandsApplied: 0` and no mapping step — distinct from a changed result, which owns a new snapshot and an identity-coordinate mapping |
| Position mapping | logical text offsets and structural addresses are unchanged, so the published mapping carries one `mark` step whose replay is a coordinate identity; anchor/focus roles, offsets, affinity and direction are preserved and caret validity is recomputed against the result snapshot |
| Still refused | cross-container mark mutation (`transaction.crossContainerUnsupported`), collapsed mark commands (`selection.selectionInvalid`), multi-command lists, pending typing marks, automatic registry creation or modification, and any new structural mutation kind |

WE-M1.4.4 regression coverage: `tests/m14-4-entry-nested-mark-nodes.test.ts` (16, the WE-M1.4.3-R1 entry correction),
`tests/m14-4-mark-formatting.test.ts` (45), `tests/m14-4-mark-protection.test.ts` (21), `tests/m14-4-mark-mapping.test.ts`
(23), `tests/m14-4-mark-budget.test.ts` (31) — 136 new tests, plus four individually documented assertion corrections in
`tests/m14-1-r1-null-validation.test.ts`, `tests/m14-1-r1-resource-budget.test.ts`, `tests/m14-1-r1-caller-capture.test.ts`
and `tests/m14-1-r1-deep-ownership.test.ts`, each of which previously asserted the `primitiveUnavailable` boundary that
this milestone moved.

## 15. WE-M1.4.4-R1 — mark mutation corrective hardening

The vocabulary, the block-kind reach table in §2 and every row above §15 are unchanged. WE-M1.4.4-R1 adds no command,
no mark kind, no allowance and no registry capability; it corrects the mark commands' **partition coordinates, planning
order, authorization policy, node-prediction basis and normalization materialization**.

| Item | Corrected coverage |
|---|---|
| Local partition coordinates (F01) | one shared internal calculation (`partitionWindowRun`) used by planning, node prediction and execution clamps both selection coordinates into the run's own span before subtracting, so every local offset is nonnegative and within the source run's logical length, the selected middle has positive length, the produced slice lengths sum to the original run length and their concatenation is exactly the original text. No path depends on out-of-range behaviour of the code-point slicer |
| Planning order (F02) | window boundaries located by binary search over the container's accepted prefix index; the affected-window lower bound compared **before** any plan entry exists; origin occurrences, planned runs and normalization neighbours charged incrementally with an immediate stop; planning work reported as counters (origin occurrences inspected, replacement-plan entries created, planned reconstructed runs, mark-set materialization evidence, normalization candidates) |
| Authorization (F03) | the mark-kind rows of §14 above: 14 authorized, 11 deferred, extension and unknown refused |
| Node prediction (F04) | the predicted result-node figure is measured **after** local normalization, so it is the normalized canonical result-node count rather than a pre-normalization materialization bound; the pre-normalization bound remains charged against `maxAffectedOccurrences`, and the effective inherited model allowance is the narrowed `maxNodes` the final gate uses. Measured consequence: the 200-run partial-formatting selection requires **81** result nodes, where WE-M1.4.4 predicted 336 |
| Normalization (F05) | fragments collected, merged run materialized once, window bounds and all barriers preserved |
| Still refused | every refusal in §14, plus a request naming a deferred known kind |

WE-M1.4.4-R1 regression coverage: `tests/m14-4-r1-partition.test.ts` (15), `tests/m14-4-r1-authorization.test.ts` (48),
`tests/m14-4-r1-planning.test.ts` (12), `tests/m14-4-r1-nodes-normalization.test.ts` (12) — 87 new tests, plus **one**
individually documented assertion correction in `tests/m14-4-mark-formatting.test.ts`, whose bare-kind sweep previously
asserted that all 19 bare pinned kinds are applied by `setMarks`; that assertion encoded the F03 defect and is now split
into the authorized half (applied) and the deferred half (refused by both commands). Suite totals: **1,800 TypeScript
tests across 84 files** and **122 .NET tests**. See `WE-M1.4.4-R1-Completion.md`.

## 16. WE-M1.4.5 — multi-command coverage

The vocabulary of §1, the block-kind reach table of §2, the inline-occurrence reach of §3, the mark vocabulary of §4 and
every per-command row above §16 are unchanged. WE-M1.4.5 adds **no command kind, no mark kind, no allowance and no public
entry point**. What it changes is that a validated command list of length greater than one is now executed rather than
refused, and that §6's coordinate semantics are implemented rather than forward-looking.

| Composition | Coverage |
|---|---|
| Text + text | two insertions, two deletions, and an insertion followed by a deletion whose origin range the insertion moved, each mapping through the first command's recorded step |
| Text + mark | an insertion followed by formatting of an origin range that shifted, and formatting of a range the insertion collapsed |
| Mark + text | formatting followed by an edit of the same origin range, and formatting followed by an edit whose caret became interior to a grapheme cluster |
| Mark + mark | `setMarks` then `clearMarks` over one occurrence (repeated work charged twice), and two formatting commands over disjoint runs |
| Text + split / split + text | an insertion then a split at an origin offset that shifted, and a split then an edit whose origin offset maps into the created tail |
| Merge + text | a merge then an edit of a position in the retired second paragraph, which maps into the retained paragraph using its pre-merge logical length |
| Multiple structural operations | split + split, split + merge, and three splits at increasing offsets, each with its own correction stage |
| Structural shifts then unrelated commands | a split that re-indexes siblings followed by an edit of a sibling addressed by origin path, which still resolves |
| Mixed families | one list containing text, mark and structural commands, asserting the published step order and the per-stage corrections |
| Overlapping commands | two insertions at one origin position with upstream affinity, two with downstream affinity, overlapping deletions, replace-then-format, format-then-replace, a range collapsed by an earlier deletion |
| Invalidated targets | a structural command whose target was retired by an earlier command (`transaction.containerUnresolved`), a mapped selection that becomes cross-container (`transaction.crossContainerUnsupported`), a mapped caret that is no longer valid (`selection.cursorNotCaret`), a fabricated address for a container this transaction created (`transaction.containerUnresolved`) |
| No reordering, no reinterpretation | every case above executes in supplied order, and no command is converted into another command kind to make it succeed |

Regression coverage: `tests/m14-5-composition.test.ts` (22), `tests/m14-5-mapping.test.ts` (20), `tests/m14-5-atomicity.test.ts`
(31) and `tests/m14-5-no-change.test.ts` (12) — **85 new tests**. Suite totals: **1,955 TypeScript tests across 89 files**
and **122 .NET tests**. See `WE-M1.4.5-Completion.md`.

## 17. WE-M1.4.5-R1 — mapping composition and transaction safety coverage

The authorized vocabulary is unchanged again: **no command kind, no mark kind, no allowance and no public entry point**.
R1 corrects how the seven commands' transformations are replayed, recorded, bounded and charged when more than one of
them runs in a single transaction.

| Correction | Coverage |
|---|---|
| Stage-local rebound (F01) | split then an earlier split shifting the created tail; split rebound then merge-induced address shifts; merge rebound then split-induced shifts; merge rebound then another merge shift; several successive structural corrections after a rebound; rebound then text insertion, deletion or replacement; upstream and downstream affinity at split boundaries; forward, backward and logically collapsed selections; nested paragraph containers; and the decisive case where the wrongly targeted paragraph would also have accepted the offset, proving the correction prevents silent mutation of unrelated content rather than merely avoiding a refusal |
| Stage-relative records (F02) | a later command acting on a container shifted by an earlier one; a later command acting on a split-created tail through a legitimately mapped origin position; a split-created tail shifting again before publication; a previously moved container later retired; a stage-relative path absent from the origin; a stage-relative path absent from the result; a stage-relative path naming unrelated content in the origin or result; published address ownership; internal record immutability; no working-view token leakage; single-command compatibility; deterministic canonical output |
| Correction provenance (F03) | a split-created tail shifted by a later split; a split at the last origin paragraph then a later structural shift; an origin path reused by a created occurrence; a previously corrected origin occurrence later retired by a merge; multiple adjacent sibling shifts; nested descendant corrections; a net identity correction; a correction group containing both created and surviving original occurrences; the cumulative correction allowance being distinct from the net published count; exact origin and result ownership |
| Intermediate bounds (F04) | intermediate growth from nested mark-value records; a structural occurrence count that fits while the complete canonical node count exceeds the allowance; intermediate growth followed by a shrinking command; the exact intermediate allowance and one node beyond it; text growth across multiple commands; normalization producing an oversized text run; an intermediate inherited-constraint violation followed by a potentially repairing command; the final result allowance being enforced independently; refusal before oversized allocation where established; failure atomicity |
| Cumulative accounting (F05) | repeated no-change mark commands; repeated no-change commands over a large affected window; mixed applied and no-change commands; the cumulative affected-occurrence allowance being exhausted by actual planning work; a no-change command with a spent mapping-step allowance (it commits); a changed command with a spent mapping-step allowance (it refuses before materializing); repeated work on the same occurrence; correction work exceeding the allowance despite a smaller net correction list; exact cumulative boundaries; failure atomicity |

Regression coverage: `tests/m14-5-r1-rebound.test.ts` (13), `tests/m14-5-r1-records.test.ts` (17),
`tests/m14-5-r1-intermediate.test.ts` (12) and `tests/m14-5-r1-accounting.test.ts` (17) — **59 new tests**.
Suite totals: **2,014 TypeScript tests across 93 files** and **122 .NET tests**. Six inherited assertions are
individually documented in `WE-M1.4.5-R1-Completion.md` §5. See `WE-M1.4.5-R1-Completion.md`.

## 18. WE-M1.4.6 — integrated command coverage

The authorized vocabulary is unchanged for the last time in this milestone: **no command kind, no mark kind, no block
kind, no allowance key and no public entry point is added**. WE-M1.4.6 does not implement anything new here; it exercises
the seven commands **singly and in supported mixed transactions against expectations written out independently of the
engine** (authorization AD-I01), so a cell of this matrix is no longer traceable only to a suite that compares one engine
path with another.

| Command | Independently specified integration case | `tests/m14-6-integrated-commands.test.ts` |
|---|---|---|
| `insertText` | a grapheme cluster inserted with every other container byte-identical; a multi-code-point flag counted as two grapheme clusters; an insertion into a list item's paragraph, a blockquote's paragraph and a table cell's paragraph | 3 cases |
| `deleteSelection` | a deletion that removes across a formatting boundary, leaving the surviving run's formatting intact | 1 case |
| `replaceSelection` | a substitution that replaces the selected text and keeps the untouched run's formatting verbatim | 1 case |
| `splitBlock` | a split that authors the tail identity at the offset the caller supplied and keeps the marked run inside the tail | 1 case |
| `mergeBlocks` | a merge that retains the first paragraph's identity, retires the second and keeps both runs; and a merge executing on adjacent compatible paragraphs | 2 cases |
| `setMarks` | a request that replaces one mark kind while every other mark is preserved verbatim, including its nested payload | 1 case |
| `clearMarks` | a removal of the named kind after which local normalization joins the runs | 1 case |
| Protection (all commands) | a run carrying a revision-family mark refused for a mark change, and the same protected run refused for a text edit | 2 cases |
| Mixed families | several structural transformations followed by a text mutation and a mark mutation in one transaction; a mark family and a text family composing on one container | 2 cases |
| No-change | an empty insertion answering `noChange` with the origin snapshot's own identity and an empty mapping | 1 case |
| Atomicity | a command addressed at a container an earlier command retired refusing the whole transaction; a malformed command refusing without executing a prefix; a refusal after an applied prefix publishing nothing | 3 cases |
| Unsupported scope | a mapped selection an earlier split pushed across a container boundary refusing; each supported kind executing rather than reporting an unavailable primitive; an unauthorized command kind refusing the whole list | 3 cases |

**Refusal matrix unchanged.** No refusal code was added, removed or re-pointed. The refusals this milestone exercises use
the codes §5 and the per-command sections already established — `transaction.containerUnresolved` for a container an earlier
command retired, `transaction.crossContainerUnsupported` for a selection a split pushed across a container boundary,
`transaction.commandKindUnknown` for an unauthorized kind, `transaction.offsetInvalid` and `transaction.resultInvalid` for
coordinates and results the accepted matrix already refuses. Cross-container editing, revision authoring, pending typing marks
and every other unsupported scope stay refused exactly as before.

**Evidence.** `tests/m14-6-integrated-commands.test.ts` — **21 tests**, every expectation authored from the document the
directive describes: canonical content of each affected container, logical text, formatting, authored occurrence identities,
structural addresses, mapping steps and net corrections, refusal codes, and the content that must not have changed. The
engine's own single-command resolution is not used as an oracle in this file. Suite totals at the WE-M1.4.6 head: **2,181
TypeScript tests across 99 files** and **123 .NET tests**. See `WE-M1.4.6-Completion.md`.
