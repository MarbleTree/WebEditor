# WE-M1.4.4 — Mark Mutation Implementation Plan (`setMarks`, `clearMarks`)

**Status:** authorized by the WE-M1.4.4 directive (2026-12-07), which authorizes this checkpoint **with a mandatory
entry correction** to the accepted WE-M1.4.3-R1 structural result-node prediction. §0 records that correction and its
evidence; §21 records the implemented coverage as delivered. **WE-M1.4.4-R1 — Mark Mutation Corrective Hardening** is
separately authorized (2026-12-08) and amends this plan at §13; the F01–F05 corrections are implemented and the plan's
§2.2 mark-kind matrix, §9 accounting and §11 verification statements now describe the R1 behaviour. WE-M1.4.5 and every
later checkpoint remain **not authorized** until architectural acceptance of WE-M1.4.4.

**Prepared from:** WE-M1.4 directive revision 2.0 (AD-08, AD-09, AD-10, AD-12), the accepted transaction contract
(`WE-M1.4-TransactionContract.md`), the accepted command coverage matrix (`WE-M1.4-CommandCoverage.md`), the accepted
position-mapping contract (`WE-M1.4-PositionMappingContract.md`), ADR-011, and the accepted CP0 semantic-protection
predicates.

**Repository baseline:** `1614fa886e96082976f8215fa8d57c883b3c75d6`.
**Accepted structural implementation:** `2cfda280188d21a5531df23b5113021213bf058b`.
**Entry-correction commit:** `a131166a93d02cf8298dd2e0721b5080388ca134`.
**Implementation commit:** `a31fd7c`.
**Pinned upstream:** `MarbleTree/DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (unchanged; the canonical
validator, the `DocumentPlatform` specification and the DJSON profile are not modified anywhere in this checkpoint).

---

## 0. Mandatory entry correction (prerequisite, landed first)

The accepted WE-M1.4.3-R1 structural split prediction added the straddled run's mark growth as

```ts
predicted += 1 + content[straddle].marks.length;
```

which counts only the immediate mark records and misses the nested canonical model records a mark carries — `Mark.value:
ColorValue` for a `color` or `highlight` mark, and the equivalent nested records of any other mark the pinned model gives a
payload. The prediction therefore under-counted the result tree it bounds, so a split could pass prediction and then be
refused by the binding canonical gate, which is exactly the drift CP03 exists to prevent.

The correction reuses the accepted shape-gate walk rather than inventing a second counting definition:

```ts
predicted += countShapeNodes(content[straddle], 'InlineItem', countingLimits).modelNodes;
```

`countShapeNodes` (`src/validation/model-shape.ts`) is the same internal helper the canonical gate uses, so prediction and
gate stay in one accounting domain and nested mark-value records are counted by the gate's own rules. The payload-node
accounting needs no separate change: the helper's `modelNodes` figure is the whole subtree in the gate's domain, which is
the quantity `maxResultNodes` bounds.

Regression evidence for the correction is `tests/m14-4-entry-nested-mark-nodes.test.ts` (16 tests): unmarked text-run
partition; a run carrying multiple simple marks; a run carrying a supported colour mark with a `ColorValue` record; other
authorized marks carrying nested canonical model records; shared mark-object references counted by occurrence rather than by
identity; the exact effective result-node allowance minus one, at the allowance and plus one; predictable refusal before
result allocation; and failure atomicity. The canonical validator was not changed and no separate counting definition was
added.

Consequence for this checkpoint: a mark command's own node prediction is measured in the same domain, so the entry
correction is load-bearing for mark mutation as well as for structural mutation (measured: a bare mark over one run requires
10 result nodes, a colour mark with a nested `ColorValue` requires 11).

---

## 1. Authority and scope

The command coverage matrix already pins the two mark command records, and this plan does **not** re-propose them:

| Command | Authorized scope |
|---|---|
| `setMarks` | noncollapsed selections inside **one** supported text-bearing container; apply or update only the explicitly requested supported mark kinds |
| `clearMarks` | the same selection scope; remove only the explicitly requested supported mark kinds |
| collapsed selection | typed refusal (`selection.selectionInvalid`) — pending typing marks remain deferred |
| cross-container selection | refusal (`transaction.crossContainerUnsupported`) — cross-container formatting remains unsupported, and the selection is inspected, never divided into per-container edits |
| pending typing marks | out of scope (no typing state exists in the engine) |
| registry creation or modification | out of scope — no path in this checkpoint writes a registry definition |

The canonical DJSON model stays the only authoritative document representation. There is no parallel formatting model, no
run-style cache, no intermediate snapshot publication and no multi-command execution. Mutation authorization is derived
from the pinned canonical model and the accepted transaction contract, **not** from the fact that the canonical reader
accepts something: a canonically readable mark set is not automatically a mark set this checkpoint may edit.

---

## 2. Positive coverage matrix (published before mutation behaviour)

The matrix below is the authoritative statement of what the two commands guarantee. It is transcribed from the header of
`src/transactions/markMutation.ts`, which carries the same text in code so the implementation and the documentation cannot
drift.

### 2.1 Container coverage

| Container kind | Support | Basis |
|---|---|---|
| `paragraph` | ✅ supported | text-bearing under the pinned flow profile; has a logical-offset index |
| `heading` | ✅ supported | text-bearing under the pinned flow profile |
| `code` | ✅ supported | text-bearing under the pinned flow profile |
| `list`, `blockquote`, `group`, `table` | ❌ refuse | nest blocks rather than holding text directly |
| `image`, `horizontalRule`, `pageBreak` | ❌ refuse | atomic blocks with no interior position |
| `opaque` | ❌ refuse | never mutated |
| `ext:` / unknown kinds | ❌ refuse | not canonical kinds |

Every refusal above answers `selection.containerNotTextBearing`, because a mark command needs the container's logical-offset
index and none exists. The supported set is exactly what the accepted `classifyBlockType` reports as `text-bearing`.

### 2.2 Mark-kind coverage — the explicit mutation-authorization vocabulary (WE-M1.4.4-R1, F03/AD-M04)

Canonical **recognition** and mutation **authorization** are separate vocabularies. The pinned `KNOWN_MARK_TYPES` collection
(25 kinds) is the reader's vocabulary and is unchanged; the mark commands act on the 14 kinds below. WE-M1.4.4 used the
whole 25-kind collection as its mutation policy, which silently authorized families whose partitioning, merging and contextual
semantics had never been reviewed; R1 replaces that policy.

| Group | Kinds | Request rule |
|---|---|---|
| **Authorized**, payload-validated (6) | `underline` (style `single\|double\|dotted\|dashed\|wavy\|thick` or empty, plus a colour), `strike` (double flag plus a colour), `link` (`href` required — `https\|http\|mailto\|tel` or relative — plus `title`, `target`), `color` (colour required), `highlight` (colour required), `style` (`styleId` naming an existing character style) | the request must satisfy the pinned payload rule for that kind |
| **Authorized**, bare (8) | `bold`, `italic`, `subscript`, `superscript`, `code`, `smallCaps`, `allCaps`, `hidden` | written as bare names by the pinned draft; any payload attribute on one of them refuses `transaction.markInvalid` |
| **Deferred** known (11) | `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`, `deletion`, `formatChange` | recognized by the reader, **refused by both commands** with `transaction.markInvalid` in request proof. Their canonical meaning is not invented: an existing document carrying them stays readable and their records are preserved by unrelated operations where semantic preservation is established |
| `description` | accepted on **every** kind | the pinned validator accepts it on every mark kind |
| `ext:<vendor>.<name>`, any name outside the vocabulary | ❌ refuse | warning-bearing for the accepted validator (`validation.markUnknown`, `validation.extensionNameInvalid`), so applying one would introduce a canonical warning; a mark request carries no extension carrier at all, so it could not author one even if the type were accepted |

### 2.3 Occurrence coverage

| Occurrence kind | Behaviour |
|---|---|
| ordinary `text` runs | the only occurrences a mark command gives marks to |
| `lineBreak`, `tab`, `image`, `field`, `bookmark`, `noteRef`, `formula`, `symbol`, `contentControl`, `math`, `av:`/`ext:` kinds, `opaque` | preserved verbatim, receive no mark — the pinned model attaches marks per occurrence and the pinned contract defines no formatting semantics for those occurrence kinds |
| selection covering only such occurrences | no canonical effect, commits as a no-change |
| tolerated zero-length text runs | never selected by a half-open interval, kept verbatim, never merged, never re-created; no path in the module builds an empty run |

### 2.4 Protected-occurrence coverage

A text run the accepted CP0 predicates protect may only be kept whole and untouched: a run carrying an extension carrier or
unknown payload bag in its own `x`/`unknown` fields; a run carrying a mark with its own carrier or payload bag; a run carrying
an unknown or extension mark type; or a run carrying a simultaneous `color` and `highlight` pair. A command that would change
such a run's mark set refuses `transaction.resultInvalid`; a command that provably changes nothing on it keeps the run verbatim,
so protected occurrences survive untouched rather than being refused wholesale.

**WE-M1.4.4-R1 (AD-M02, AD-M03)** adds one barrier of its own to the mark commands: a run carrying a **revision-family** mark
(`comment`, `insertion`, `deletion`, `formatChange`) is also a partition and merge barrier, because splitting such a run or
folding it into a neighbour changes which text the revision covers, and safety could not be established. Conservative protection
is the authorized policy. The shared `protectedTextRun()` predicate used by the accepted text and structural commands is
**not** widened — that would change accepted behaviour without architectural justification — so the revision-family barrier is
mark-command-local (TD-61).

---

## 3. Shared architecture

Mark mutation reuses the accepted transaction lifecycle end to end: caller-data single capture, ownership and shape
validation, selection resolution, budget planning, working-copy acquisition, mutation execution, canonical validation,
result snapshot construction, mapping publication. No new lifecycle stage is introduced, and no intermediate or partially
validated formatting state can escape: the module is internal, reached only from `applyTransaction`, and returns either a
refusal or a record of what actually ran (AD-01, AD-02).

A new sibling module `src/transactions/markMutation.ts` owns planning, resource accounting, execution and local
normalization, mirroring the accepted layout of `textMutation.ts` and `structuralMutation.ts`. It exports
`planMarkMutation`, `executeMarkMutation` and `applyMarkMutationCommand`, consumed by `execution.ts` at the same step where
text and structural mutations run today. Shared helpers were exported from `textMutation.ts` (the CP0 protection predicates,
the normalization window facilities) and `validator.ts` (`isColorWellFormed`) rather than duplicated. Nothing here
re-implements the model, segmentation, protection, addressing or counting.

Order inside one command, chosen so a budget refusal is cheap: selection proof → container proof → caret proof → request
proof → planning → budget accounting → node prediction → execution → no-change proof.

---

## 4. `setMarks` semantics

- Applies or updates **only** the explicitly requested supported kinds. Where a run already carries the kind, the record is
  updated in place; where it does not, the record is appended.
- Every other mark of the run and all applicable understood metadata are preserved verbatim.
- Partial-run selections reconstruct only the necessary text-run partitions; the original logical text is preserved exactly,
  with no Unicode normalization and no re-encoding.
- Conflicting semantic attributes are never silently replaced: the request describes the whole record the engine leaves
  behind, so a request for a kind replaces that kind's record and nothing else (see §12 for the recorded ambiguity).
- Unsupported mark kinds, invalid mark values, duplicate requested kinds and combinations that would introduce a canonical
  error or a new or worsened warning refuse before any result structure exists.
- No registry definition is created or modified, and there is no implicit mark-toggle behaviour: a `setMarks` request never
  removes a mark.

## 5. `clearMarks` semantics

- Removes only the explicitly requested supported kinds, proved by **kind only** — a removal request is operative only
  through its kind, so a payload attribute is ignored rather than required. Requiring a payload would make a `color` or
  `link` mark unclearable without reading its value back, and the shared `MarkRequest` vocabulary cannot distinguish a
  supplied attribute from a defaulted one.
- Unrelated formatting and applicable metadata are preserved.
- Clearing an absent mark introduces no run reconstruction: the affected window is walked, nothing changes, and the command
  short-circuits.
- If the whole operation has no canonical effect, the accepted no-change contract returns the **original snapshot** with an
  identity mapping and 0 applied changes.
- `clearMarks` is **not** "clear all formatting": only the named kinds are removed.

## 6. Protected-content policy

The accepted CP0 semantic-protection predicates are reused unchanged. Protected text runs are never partitioned, modified,
removed or merged where semantic safety cannot be established. Unknown or extension mark payloads are never propagated, and
unsupported semantic attachments are never discarded. Untouched protected occurrences are preserved byte-for-byte.

Explicit policy for selections containing atomic or opaque inline occurrences: they are **left verbatim and unmarked**
rather than refused, because leaving an occurrence untouched is not a modification and the directive authorizes conservative
refusal only where the operation would require modifying or interpreting unsupported content. A selection whose occurrences
are all non-text therefore commits as a no-change. Existing tolerated zero-length runs are preserved; no new empty text run
is created.

## 7. Local run normalization

The accepted bounded text-mutation normalization principles are reused. Only runs this command created or reconstructed
participate, and only when their complete relevant metadata — every mark record and every nested mark subtree — is equivalent.
No global normalization is performed, and protected, opaque, atomic and zero-length occurrences act as barriers, so the pass
cannot absorb an unbounded run chain. Every inspected and materialized occurrence is charged against the applicable allowance.

## 8. Position and selection mapping

Mark mutation changes no logical text offset and no structural address, so the published mapping is an **identity-coordinate
mapping bound to the exact origin and result snapshots**. A changed formatting result still has a distinct owned result
snapshot. Anchor and focus roles, logical offsets, affinity and selection direction are preserved; caret validity is recomputed
through the accepted result-snapshot mechanisms; no implicit position normalization is performed.

The published step is one `mark` step:

```ts
{ kind: 'mark', container: containerAddress, startOffset, endOffset,
  removedLength: 0, insertedLength: 0, targetContainer: null, affinity: plan.affinity }
```

A coordinate-identity mapping over a **changed** snapshot is distinguished from a no-change transaction, which returns the
**original** snapshot with no mapping at all.

Gap found and closed: `applySteps` in `src/transactions/mapping.ts` had no `mark` step case, so any mark result made every
mapped position `unmappable`. The case was added to the accepted replay rather than special-casing mark transactions.

## 9. Resource accounting

| Allowance | Charge |
|---|---|
| `maxAffectedOccurrences` | every origin occurrence in the affected window, every run the command reconstructs, every normalization neighbour the bounded pass may inspect — charged from the plan, before any result structure is allocated |
| `maxStructuralChanges` | 1 for the rewritten content collection of the one text-bearing container; 0 for a command that reconstructs nothing |
| `maxResultNodes` | predicted through the accepted shape gate: the working copy's own node count plus exactly the mark-subtree growth the command creates, using the same resolved allowance the final canonical gate enforces (CP03) |
| `maxWorkingCopyNodes` | charged by `applyTransaction` before the copy is acquired, unchanged by this checkpoint |
| `maxMappingSteps` | one step for an applied mark command, charged by `applyTransaction` |
| `maxAddressCorrections` | 0 — no structural address and no logical offset changes |
| `maxInsertedCodePoints` | 0 — a mark command inserts no text |
| `maxCommands` | charged by command normalization, unchanged |

Requested mark operations are caller data nested inside a command, so their count is bounded by the accepted
`maxMarkRequests` command budget (`MAX_MARK_REQUESTS_CEILING` = 1024), enforced by command normalization before this module
runs. The allowance family stays exactly the eight documented allowances (M14.1-F05); what this module charges for the
requests is their materialization cost, which the shape-gate prediction counts exactly — one mark record per named kind per
reconstructed run, plus every nested canonical model record a mark carries. Enumeration and allocation are both bounded before
an oversized result structure exists. Final canonical validation through the accepted snapshot path stays mandatory and is
not a substitute for the above.

## 10. Test plan

Permanent regression coverage required by the directive, as implemented:

| Area | Suite | Tests |
|---|---|---|
| Entry correction (nested mark-value nodes) | `tests/m14-4-entry-nested-mark-nodes.test.ts` | 16 |
| Formatting behaviour | `tests/m14-4-mark-formatting.test.ts` | 45 |
| Semantic protection | `tests/m14-4-mark-protection.test.ts` | 21 |
| Position and mapping | `tests/m14-4-mark-mapping.test.ts` | 23 |
| Resource accounting and atomicity | `tests/m14-4-mark-budget.test.ts` | 31 |

The formatting suite covers entire-run and partial-run formatting, formatting across multiple ordinary runs, adding supported
marks, updating existing supported marks, removing explicitly requested marks, preservation of unrelated marks, no-change
setting and clearing, supported mark-value records, conflicting and unsupported marks, and invalid mark requests. The
protection suite covers protected text runs, unknown and extension mark payloads, warning-bearing mark sets, opaque and atomic
inline boundaries, zero-length occurrence preservation, no new empty runs, no new or worsened canonical warnings, and
preservation of unrelated registry entries and references. The mapping suite covers forward and backward selections, grapheme
safe endpoints, combining-character and ZWJ interior refusal, collapsed-selection and cross-container refusal, identity-coordinate
mapping, exact origin/result ownership and original-snapshot identity on no-change. The budget suite covers every applicable
allowance at its boundary and beyond, nested mark-value node accounting, long selections and many-run documents, bounded
normalization, exact inherited constraints, canonical validation failure, no published result or mapping on refusal, byte
identical origin after success and refusal, and deterministic canonical output.

The inherited 1,577 TypeScript tests across 75 files and all 122 .NET tests are preserved. Seven inherited assertions across
four WE-M1.4.1-R1 suites (`m14-1-r1-caller-capture` 2, `m14-1-r1-deep-ownership` 2, `m14-1-r1-null-validation` 2,
`m14-1-r1-resource-budget` 1) encoded the stale `transaction.primitiveUnavailable` boundary for `setMarks`/`clearMarks` and
were corrected individually with a recorded justification, because that boundary no longer exists once the commands are
implemented.

## 11. Verification plan

Strict `tsc`, the full TypeScript suite, the 53 upstream fixtures with provenance verification, canonical byte-stability
verification, the production build and asset publication, Playwright, live Blazor interoperability, .NET restore/build/publish
and tests, Linux CI, and targeted mark-mutation performance measurements through `tools/measure-m1-4-4-mark-mutations.mjs`.
Small documents, long runs, many-run selections, partial formatting and budget refusals are all measured, and total transaction
latency is reported separately from isolated phase timings.

## 12. Architectural ambiguities reported, not invented

1. **Supplied vs defaulted mark attributes are indistinguishable.** `normalizeMarkRequest` fully defaults `MarkRequest`, so
   the engine cannot tell an attribute the caller supplied from one the vocabulary filled in. The implemented policy is
   whole-record replacement for `setMarks` and kind-only removal for `clearMarks`; no merge rule was invented. Recorded as
   TD-56.
2. **Atomic and opaque occurrences inside a selection.** The directive asks for an explicit policy; the implemented policy is
   partial marking (occurrences left verbatim and unmarked) rather than refusal, since leaving an occurrence untouched is not a
   modification. Recorded as TD-59 so callers cannot read success as whole-selection coverage.
3. **A protected run can never be repaired.** A run carrying a simultaneous `color` + `highlight` pair is warning-bearing
   yet protected, so the engine can detect a tolerated warning it is forbidden to remove. Conservative refusal is implemented;
   the repair rule is left to a later checkpoint. Recorded as TD-57.
4. **Bare revision-family marks.** `comment`, `insertion`, `deletion` and `formatChange` are canonically valid as bare kinds
   but carry no revision semantics in this checkpoint. WE-M1.4.4-R1 (AD-M04) resolves the authorization half of this: the
   family is **deferred**, so neither command may name it, and a run carrying it is protected from partitioning and merging.
   No revision tracking, annotation authoring or repair semantics was implemented. Recorded as TD-58 and TD-61.

## 13. WE-M1.4.4-R1 — corrective hardening amendments

| Amendment | Effect on this plan |
|---|---|
| **F01** | §5's partition arithmetic is replaced by one shared clamped calculation (`partitionWindowRun`) used by planning, node prediction and execution; the §9 charge formula for reconstructed runs is `1 + (before > 0) + (after > 0)` over clamped coordinates |
| **F02** | §5 and §9 are reordered: window boundaries come from binary search over the container's prefix index, the affected-window lower bound is refused **before** any plan entry exists, and charges are taken incrementally with an immediate stop. Planning work is reported through counters (§9), which is the evidence of boundedness |
| **F03** | §2.2 above is the authorization matrix; §12 item 4 is resolved as a deferral |
| **F04** | §9's `maxResultNodes` prediction is measured over the **normalized** result region (`originShape − originRegion + resultRegion` with the accepted `countShapeNodes`), so it is the canonical result-node count; the pre-normalization bound stays charged against `maxAffectedOccurrences`. The unpriced `maxTextRunCodePoints` length of a merged run is a documented conservative limitation (TD-62) |
| **F05** | §7's normalization pass collects each merge group's fragments and materializes the merged run once; the pairwise fold was removed as dead code, and §11's performance statements distinguish total transaction latency from isolated phase timings rather than attributing a difference to one phase |

## 14. Exit gate

1. The structural nested-mark accounting entry correction passes — ✅ `a131166a93d02cf8298dd2e0721b5080388ca134`, 16 tests.
2. Both mark commands satisfy their authorized scope — ✅ §2 matrix, 120 mark tests.
3. Logical text content and position offsets are preserved — ✅ identity-coordinate mapping, 0 inserted code points.
4. Protected-content and warning-safety policies are enforced — ✅ §2.4, protection suite.
5. Local normalization is correct and bounded — ✅ §7, charged neighbours, barrier cases.
6. Complete resource accounting is established — ✅ §9, budget suite, measured charges.
7. Snapshot ownership and failure atomicity remain intact — ✅ ownership tests, byte-identical origin after success and refusal.
8. All required verification passes — ✅ see `WE-M1.4.4-Completion.md`.
9. Documentation accurately describes the implemented guarantees — ✅ see the updated contracts and registers.

WE-M1.4.5 remains **not authorized** pending architectural acceptance of WE-M1.4.4.
