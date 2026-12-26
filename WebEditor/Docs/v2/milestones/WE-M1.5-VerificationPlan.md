# WE-M1.5 — Verification plan

**Status:** **proposed.** Delivered by WE-M1.5-CP0 for architectural review, so the review can see what evidence WE-M1.5
would be required to produce before it is accepted. Nothing here is authorized, and no case below exists yet.
**Date:** 2026-12-26
**Revision:** 1.0
**Authority:** the accepted WE-M1.4 verification baseline and the accepted WE-M1.4-P verification record through
**WE-M1.4-P.4.3** and **WE-M1.4-P.4.3-R1** (`milestones/WE-M1.4-P-VerificationPlan.md` revision 1.43, §25, §26, §27 and
§28).
This plan is **additive**: it does not modify, weaken, re-interpret or re-run any accepted case, and it inherits the
accepted plan's prohibitions unchanged.
**Depends on:** `WE-M1.5-Architecture.md`, `WE-M1.5-HistoryContract.md`, `WE-M1.5-ImplementationPlan.md`.

## 1. Baseline preservation

The accepted baseline remains exactly as recorded. At the WE-M1.5-CP0 head the inheritable figures are the ones the
accepted plan records — **2 946** unit cases in **116** files, **230** Chromium Playground cases, and the accepted
navigation and composition subsets — and WE-M1.5 adds to them rather than restating them. **The canonical engine bundle
identity at the CP0 head is 389 325 bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`;** WE-M1.5-A
changes it, and from that point each checkpoint must publish its own identity rather than inherit this one.

**Nothing in WE-M1.5 may change an accepted case, an accepted expectation, or an accepted refusal semantic.** Where a
checkpoint needs an accepted case changed, that is a finding it must report, not an edit it may make.

## 2. Inherited prohibitions (unchanged, restated because they bind hardest here)

| # | Prohibition | Source |
|---|---|---|
| **PF-4 (inherited)** | **No automated case may assert a duration threshold.** Suites assert structure, counts, canonical bytes, ownership and attribution only. A slow machine produces a slow run, not a failure. | Accepted plan PF-4 |
| **F08 (inherited)** | **The absence of a timing failure establishes nothing about acceptability.** No WE-M1.5 record may claim undo is fast because nothing failed. | Accepted plan F08 |
| **P.4.3-R1 (inherited)** | **A figure from a path the case did not verify is worse than no figure.** A case whose precondition did not hold publishes a mismatch with its figures withheld. | Accepted plan §26/§27 |
| **P.4.3-R1 (inherited)** | **Unmeasured must stay distinct from measured zero.** A never-reached stage or an inapplicable cell says so; it does not report zero. | Accepted plan §26/§27 |
| **P.4.3-R1 (inherited)** | **A measurement tool must prove the served artifact's SHA-256 against disk before measuring** and refuse to measure against anything else. | Accepted plan §27 |
| **AD-P07 (inherited)** | **No accidental history buffer.** A diagnostic, sample or projection-generation structure may not become a history, and a history may not be inherited. | ADR-012 |
| **AD-P01 (inherited)** | **The DOM is never a document source.** No case may establish an expectation by reading the DOM, and no history behaviour may be validated against it. | ADR-012 |
| **Evidence placement (inherited)** | **Verification-only evidence lives outside `WebEditor/`**, because `WebEditor/WebEditor.csproj` keeps default compile items enabled; byte-verified evidence is LF-pinned. | WE-M1.4-A4 and P.4.3-R1 precedent |

## 3. What WE-M1.5 must prove, in one sentence per property

| # | Property | Class of evidence |
|---|---|---|
| **P-1** | Undo restores the **byte-identical** canonical serialization of the target state. | Canonical byte comparison, deterministic. |
| **P-2** | Redo restores the byte-identical state that was undone. | Same. |
| **P-3** | A certified chain replay is byte-identical to the checkpoint-served result for the same sequence. | Differential comparison — the strongest case in the plan. |
| **P-4** | The certification verdict is never optimistic: every §H-12 condition has a fixture that forces escalation. | Negative-case per condition. |
| **P-5** | Undo and redo are atomic: any failure leaves document, selection, projection, cursor and history untouched. | Before/after comparison per refusal code. |
| **P-6** | The caret or selection the user had is restored exactly, including affinity and range-vs-caret shape. | Selection comparison through the session's own published state. |
| **P-7** | Retention budgets are enforced, eviction is oldest-first, and truncation is observable and reported. | Counts and codes at defaults and at tightened allowances. |
| **P-8** | Coalescing groups continuous typing and breaks at the §5 boundaries, and one undo press returns one gesture. | Entry-sequence and keystroke-count cases. |
| **P-9** | Refused and no-change transactions produce no entry and do not discard redo. | Sequence cases. |
| **P-10** | History is per-session, owned, disposed with the session, and never shared. | Dual-host and lifecycle cases. |
| **P-11** | **No history state is read from the DOM.** | Adversarial DOM-corruption case. |
| **P-12** | Retained memory at the primary workload is within the reviewed budgets. | Committed measurement tool, no threshold asserted. |

## 4. WE-M1.5-A evidence — history layer foundation

All of §4 is **engine-level, deterministic, and closes without a browser.** This is deliberate: the correctness of undo
must be established before any browser code can be blamed for or excuse a defect in it.

| Case | Property | What it asserts |
|---|---|---|
| **V-A-01** | P-1, P-2 | For each of the seven command kinds, and for atomic multi-command transactions, undo then redo returns canonical bytes identical to the recorded before and after states. |
| **V-A-02** | P-1 | Undo across a `splitBlock` restores the pre-split shape **and retires the authored `newId`**; undo across a `mergeBlocks` **re-creates the retired paragraph's authored id**, not a new one. |
| **V-A-03** | P-1 | Undo across `setMarks` / `clearMarks` restores the prior mark state **and the prior run boundaries**, proved by canonical bytes rather than by rendered equivalence. |
| **V-A-04** | P-5 | For each `history.*` code, the attempt leaves canonical bytes, selection, cursor position, entry sequence and diagnostics identical to before. |
| **V-A-05** | P-7 | `maxHistoryEntries` at default and at a tightened value: oldest-first eviction, exact counts, and `history.retired` beyond the truncation point. |
| **V-A-06** | P-7 | `maxHistoryCheckpoints` and `maxHistoryCheckpointNodes`: the retained node total never exceeds the budget at any point in a driven sequence, asserted after every operation rather than only at the end. |
| **V-A-07** | P-7 | A document whose node count exceeds the whole node budget: the history truncates, reports checkpoint-infeasible, and **the forward transaction still succeeds** (H-43b). |
| **V-A-08** | P-10 | Two histories over one engine are independent: operations on one never change the other's entries, cursor or retained totals. |
| **V-A-09** | P-10 | Ownership: a history called by a foreign session refuses `history.sessionMismatch`; a foreign snapshot refuses `validation.snapshotUnowned`. |
| **V-A-10** | Lifecycle | Disposal clears and marks disposed; repeated disposal is a no-op; post-disposal attempts refuse `history.disposed` and retain nothing. |
| **V-A-11** | Allowances | Each of the five allowances: default honoured, ceiling enforced, tightening honoured, loosening refused. |
| **V-A-12** | Baseline | A load establishes a baseline checkpoint and empty entries; a replacement retires and restarts (H-51, H-52). |
| **V-A-13** | Preservation | The accepted WE-M1.4 engine suites pass **unmodified**. |

## 5. WE-M1.5-B evidence — certification, chains and escalation

| Case | Property | What it asserts |
|---|---|---|
| **V-B-01** | **P-3 (the differential case)** | For a driven sequence of edits, undo served by chain replay produces canonical bytes **identical** to undo served by checkpoint adoption with the budgets forced to escalate every entry. The two paths must agree exactly, or the hybrid is not a hybrid. |
| **V-B-02** | P-4 | One fixture per §H-12 condition — opaque occurrence contact, non-re-creatable identity, mark/run state beyond payload bound, unprovable byte identity, payload bound, chain bound — each asserting the entry escalates to a checkpoint. |
| **V-B-03** | P-4 | A mark-heavy selection over many runs produces a **negative** verdict and a checkpoint entry, proving the §4.3 item 3 concern is handled rather than ignored. |
| **V-B-04** | P-1 | Undo of a deletion spanning an atomic or opaque inline occurrence restores it exactly, via checkpoint. |
| **V-B-05** | Chain bound | An undo never replays more than `maxHistoryDerivedChain` steps; at a tightened value the chain closes early and the entry escalates. |
| **V-B-06** | P-8 interaction | A sequence of typing, format, paste, split and merge produces the **predicted mix** of entry kinds, reported as counts. |
| **V-B-07** | P-12 | The committed retention tool reports retained bytes, entry counts, checkpoint counts and retained node totals at 30 000 and 60 000 characters in **both** the sparse-prose and the run/mark-heavy 6 003-node shape. **No threshold asserted; the report is published, not judged.** |
| **V-B-08** | Preservation | A's §4 cases still pass with B present, and the accepted suites still pass unmodified. |

## 6. WE-M1.5-C evidence — session integration

| Case | Property | What it asserts |
|---|---|---|
| **V-C-01** | P-8 | Typing a word produces one entry; one undo press removes the whole word; a backspace-then-type sequence needs two presses. |
| **V-C-02** | P-8 | Format, paste, split and merge are each their own undo unit, and typing on either side of them is a separate unit. |
| **V-C-03** | P-8 | Navigation, selection change and caret clicks produce **no** entry and close an open group. |
| **V-C-04** | P-6 | Undo restores the caret or selection the user had, with affinity and range shape preserved, for every gesture in §5. |
| **V-C-05** | P-6 | A selection that does not validate against the restored model refuses `history.selectionInvalid` and **does not relocate, clamp, collapse or default to document start**. |
| **V-C-06** | P-9 | A refused keystroke and a `no-change` keystroke produce no entry and leave redo available. |
| **V-C-07** | P-9 / redo invalidation | A new accepted edit discards redo; a refusal, a navigation and a selection change do not. |
| **V-C-08** | P-5 | A forced undo failure leaves the projection payload, the canonical model and the published selection byte-identical, and the user can still undo in the other direction. |
| **V-C-09** | **P-11 (the adversarial case)** | The DOM is deliberately corrupted — text changed, a node removed — immediately before an undo. The restore is unaffected, the projection is rebuilt from the canonical model, and the corruption does not enter any history record. |
| **V-C-10** | P-10 | Two sessions on one page have independent histories, budgets, cursors and disposals. |
| **V-C-11** | Lifecycle | Load, replacement and disposal wire to H-51…H-55; a disposed session's transaction attempts keep their accepted refusal semantics and record nothing. |
| **V-C-12** | Preservation | The accepted WE-M1.4-P suites — navigation, selection, clipboard, composition, refusal — pass **unmodified**. |

## 7. WE-M1.5-D evidence — Playground and closure

| Case | Property | What it asserts |
|---|---|---|
| **V-D-01** | Affordance | The four availability states — available, at-beginning, trimmed, disposed — are reported distinctly from the page's own published state, and a `no-change` is never rendered as success. |
| **V-D-02** | P-7 | History diagnostics are bounded by the reviewed allowances and cannot themselves become a history. |
| **V-D-03** | End-to-end | The scripted user sequence: type a paragraph, undo it in one press, redo it, format a range, undo the format, split a block, undo the split — asserting canonical bytes and selection at every step. |
| **V-D-04** | P-12 | The committed tool's report at the primary workload, published under `verification/WE-M1.5-D/` with byte counts and SHA-256 digests, **outside `WebEditor/`**. |
| **V-D-05** | Preservation | The inherited Playground suite is not regressed; the inherited failure set is reported as the same set, not reinterpreted. |

## 8. Measurement evidence and what it may be used for

**V-11 (a requirement, not a case).** The memory and cost figures quoted in `WE-M1.5-Architecture.md` §7.2 and §7.3 are
partly **session-local** — measured during this planning checkpoint with a retention script that is **not committed**.
They may be used to justify a *choice of architecture*, and they may **not** be used as acceptance evidence for WE-M1.5.
**WE-M1.5-B must replace them with a committed tool** that proves served-asset digests before measuring, publishes its
report outside `WebEditor/`, and asserts no threshold. Until that exists, §7's figures are labelled as what they are.

**The two shapes must both be measured.** Sparse prose at 30 000 and 60 000 characters, and the run/mark-heavy 6 003-node
shape. Quoting one as if it represented the other is the error TD-73's own record warns against.

**No claim of acceptable performance is made or permitted from the absence of a timing failure.** The retention report
describes what the architecture costs; it does not establish that the cost is acceptable, which remains a product-owner
judgement.

## 9. Coverage the plan does not claim

Native IME behaviour (**TD-72 open, untouched**), long-paragraph vertical navigation (**TD-74 open, untouched**),
persistent or collaborative history, production integration, and any Firefox-specific history behaviour — the inherited
Playground Firefox limitation is carried forward unchanged and is not re-run to make a WE-M1.5 claim.

## 10. Governance

**Proposed, not accepted.** This plan states the evidence WE-M1.5-A through -D would have to produce; it authorizes no
checkpoint and adds no case. **WE-M1.6 and M2 remain unauthorized. TD-72, TD-73 and TD-74 remain open and unchanged, and
no case in this plan resolves any of them.**
