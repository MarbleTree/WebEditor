# WE-M1.4 — Command coverage matrix

**Status:** vocabulary authorized at WE-M1.4.1; per-command implementation status recorded per row.
**The three text commands are implemented at WE-M1.4.2** (§1 rows and §9); the structural and mark commands remain
unimplemented (WE-M1.4.3, WE-M1.4.4) and multi-command execution remains deferred (WE-M1.4.5).
**Date:** 2026-12-06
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
| `setMarks` | `kind, selection, marks` | supported existing inline mark vocabulary | WE-M1.4.4 |
| `clearMarks` | `kind, selection, marks` | explicit removal of supported inline marks | WE-M1.4.4 |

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

**Implementation status at WE-M1.4.1:** the record shape and every attribute type are proved (`transaction.markInvalid`),
and an empty mark list is refused rather than treated as a no-op. Membership of `type` in the canonical kind table is
enforced by the existing mark validation at WE-M1.4.4, when the mark primitives exist.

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
| validated command list holding more than one command (the WE-M1.4.5 boundary) | `refused` | `transaction.primitiveUnavailable` |
| validated structural or mark command (`splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks`) | `refused` | `transaction.primitiveUnavailable` |
| text command endpoint inside a grapheme cluster | `refused` | `selection.cursorNotCaret` |
| text command target container is not text-bearing (`list`, `blockquote`, `group`, `table`) | `refused` | `selection.containerNotTextBearing` |
| text command container cannot be resolved in the origin snapshot | `refused` | `selection.containerUnresolved` |
| text command address belongs to another snapshot | `invalid` | `snapshot-mismatch` |
| non-text inline occurrence only partly selected, or of a kind the pinned matrix does not authorize for removal | `refused` | `selection.selectionInvalid` |
| opaque inline occurrence inside the deleted range | `refused` | `selection.selectionInvalid` |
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

**Reported contract gaps (not resolved here):** §5 names no code for an interior-grapheme endpoint, so the accepted
`selection.cursorNotCaret` is reused; formatting inheritance for an empty container and at an atomic-occurrence boundary
is not fully specified, so the canonical empty marks array is used; the pinned matrix does not state whether `link` is
removable, so it is refused.
