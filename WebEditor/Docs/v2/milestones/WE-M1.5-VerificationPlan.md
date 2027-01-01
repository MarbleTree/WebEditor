# WE-M1.5 — Verification plan

**Status:** **proposed at 1.0; reconciled at 1.1 against the WE-M1.5-A evidence; reconciled at 1.2 against the
WE-M1.5-A-R1 correction; reconciled at 1.3 against the WE-M1.5-A-R1 final targeted closure; reconciled at 1.4 against the
delivered WE-M1.5-B browser session integration; reconciled at 1.5 against the WE-M1.5-B-R1 integration closure; reconciled
at 1.6 against the WE-M1.5-B-R1 final consistency closure; reconciled at 1.7 against the delivered WE-M1.5-C keyboard and toolbar integration; reconciled at 1.8 against the WE-M1.5-C-R1 targeted architectural consistency correction; reconciled at 1.9 against the delivered WE-M1.5-D final performance, history retention and verification checkpoint; reconciled at 1.10 against the WE-M1.5-D-R1 targeted measurement and diagnostics correction.** §§1–10 are the CP0 plan unchanged. §11 records the evidence WE-M1.5-A
actually produced, the deviations from this plan's case
numbering and wording, and the measurement that §8 required to be committed. §12 records the additional regression evidence
WE-M1.5-A-R1 adds and the committed artifact that §11 left as a follow-up. §13 records the evidence the WE-M1.5-A-R1 final
targeted closure adds and the measurement re-run at the closure bundle. **§14 records the browser-layer evidence WE-M1.5-B
adds — the first evidence in this milestone that observes history through an editing session rather than through the history
layer directly — and the two prohibitions §2 inherited that it changes. §15 records the evidence WE-M1.5-B-R1 adds: the
 first in this milestone that drives history through **actual native events** in Chromium rather than through a session
method.** §16 records the evidence the WE-M1.5-B-R1 final consistency closure adds. §17 records the evidence the delivered
WE-M1.5-C keyboard and toolbar integration adds — the first evidence in this milestone that drives history through actual
keyboard and toolbar gestures in Chromium — and the deviation from §10's case numbering that the sixteen named workflows
introduce. §18 records the evidence the WE-M1.5-C-R1 targeted architectural consistency correction adds: the first evidence
in this milestone that drives projection recovery through the **automatic** recovery path rather than an explicit enabling
call, and the first that puts two editing hosts in one document to test which one a keystroke belongs to. **§19 records the
evidence the delivered WE-M1.5-D final performance, history retention and verification checkpoint adds — the first evidence
in this milestone that measures the history layer under load rather than only asserting its structure, and the first that
publishes committed machine-readable measurement evidence.** **§20 records the evidence the WE-M1.5-D-R1 correction adds and the
figures in §19 it replaces.** **§21 records the formal architectural acceptance and milestone closure of WE-M1.5, which adds
no evidence of its own and closes the verification obligation of every checkpoint above.**
**Revision:** 1.11 (1.0 was the WE-M1.5-CP0 proposal; 1.1 appends §11, the WE-M1.5-A reconciliation, and marks the
disposition at §4 and §5; 1.2 appends §12, the WE-M1.5-A-R1 reconciliation, and closes §11's published-artifact follow-up;
1.3 appends §13, the WE-M1.5-A-R1 final targeted closure, and re-records the committed measurement at the closure bundle;
1.4 appends §14, the WE-M1.5-B browser session integration, and records the two inherited prohibitions it had to honour;
1.5 appends §15, the WE-M1.5-B-R1 integration closure, and records the real-Chromium native-event evidence; 1.6 appends §16,
the WE-M1.5-B-R1 final consistency closure, and records the evidence that re-executes §15's at the closure head; 1.7 appends
§17, the WE-M1.5-C keyboard and toolbar integration, and records the sixteen real-Chromium workflows it adds and the intent-level
and recovery-level unit cases behind them; 1.8 appends §18, the WE-M1.5-C-R1 targeted architectural consistency correction,
and records the ten regression cases behind the two findings it closes; 1.9 appends §19, the delivered WE-M1.5-D final
performance, history retention and verification checkpoint, and records the retention and lifecycle items V-D-R-01…V-D-R-12,
the five real-Chromium diagnostics cases, the two committed measurement tools and the evidence they publish; 1.10 appends §20, the WE-M1.5-D-R1 targeted measurement and
diagnostics correction, and records the outcome-separated distributions, the past-the-binding retention walk and the
current-document truncation vocabulary; 1.11 appends §21, the formal architectural acceptance and milestone closure of
WE-M1.5, and marks this plan **complete and accepted**)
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

> **Disposition (revision 1.1):** this section is what CP0 proposed. WE-M1.5-A's delivered evidence is reconciled against
> it in §11 — the twelve properties the review named, and the two cases whose vocabulary this checkpoint did not deliver.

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

> **Disposition (revision 1.1):** **not produced at WE-M1.5-A.** These cases belong to the hybrid path, which the review
> preserved as a documented alternative rather than building. They remain requirements for that path; see §11.3.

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

## 11. Amendment — the WE-M1.5-A evidence as delivered

**Revision 1.1, 2026-12-26, on the WE-M1.5-A directive received against head `390158691f22ae4197310f85dd4efe06a47f04d2`
with authorization approved for implementation.** §§1–10 stand as proposed. This section records the evidence WE-M1.5-A
actually produced, against the twelve properties the review named rather than against the case numbering CP0 guessed at.

### 11.1 The twelve properties, and where each is closed

| # | Property (the review's list) | Closed by |
|---|---|---|
| 1 | Undo and redo for all seven command kinds | `tests/m15-a-snapshot-history.test.ts` |
| 2 | Atomic multi-command transactions | `tests/m15-a-snapshot-history.test.ts` |
| 3 | Exact canonical byte restoration | `tests/m15-a-snapshot-history.test.ts` — canonical text is compared, never rendered text |
| 4 | Before/after selection ownership | `tests/m15-a-selection-and-branching.test.ts` — including that a selection captured against one snapshot is **invalid** against another |
| 5 | Redo branch invalidation | `tests/m15-a-selection-and-branching.test.ts` — including the case where the forward edit arrives after the session re-activated a state |
| 6 | Refused and no-change outcomes | `tests/m15-a-selection-and-branching.test.ts` — both preserve the undo and redo branches and record nothing |
| 7 | Retention limits and observable eviction | `tests/m15-a-retention.test.ts` — counts asserted after every operation, not only at the end |
| 8 | Oversized history entry handling | `tests/m15-a-retention.test.ts` — the entry is reported unretainable, the chain is severed, and the forward edit still applies |
| 9 | Cross-session isolation | `tests/m15-a-lifecycle.test.ts` |
| 10 | Document replacement and disposal | `tests/m15-a-lifecycle.test.ts` |
| 11 | Stale identity rejection | `tests/m15-a-lifecycle.test.ts` |
| 12 | Atomic restoration failure | `tests/m15-a-lifecycle.test.ts` — a refused restoration leaves the branch, the active state and the activation unchanged |

The WP5 grouping policy is closed separately at `tests/m15-a-grouping.test.ts`: the bounded policy itself, and the history
boundaries the policy produces. **81 cases** across the five files.

### 11.2 §4 case dispositions

| Case | Disposition |
|---|---|
| **V-A-01 … V-A-04** | Delivered as properties 1–3 and 12 above. `V-A-02`'s authored-id behaviour (`splitBlock` retiring `newId`, `mergeBlocks` re-creating a retired id) is proved by canonical bytes rather than by id inspection. |
| **V-A-05, V-A-06** | Delivered against the **renamed** allowances: `maxHistoryUndoGroups` and `maxHistoryRetainedNodes` replace `maxHistoryEntries` and the two checkpoint allowances. The "never exceeds the budget at any point" assertion is kept. |
| **V-A-07** | Delivered: the condition reports `history.entryOversized` rather than `checkpoint-infeasible`, and the forward transaction still succeeds (H-43b). |
| **V-A-08** | Delivered. |
| **V-A-09** | Partly. A foreign snapshot refuses the accepted `validation.snapshotUnowned`, as proposed. **`history.sessionMismatch` is not delivered**, because a WE-M1.5-A history carries no session reference — ownership is proved against the history instance and the snapshot, not against a session token. Recorded as a deviation, not a pass. |
| **V-A-10** | Delivered, including repeated disposal and post-disposal attempts. |
| **V-A-11** | Delivered against **three** allowances rather than five; the two hybrid-path allowances are not introduced, so there is nothing to test for them at A. |
| **V-A-12** | Delivered: a different document identity clears both branches; the same identity only refreshes the activation. |
| **V-A-13** | Delivered — the accepted WE-M1.4 and WE-M1.4-P suites pass **unmodified**. |

### 11.3 §5 (WE-M1.5-B evidence) — not at A

§5's cases are the hybrid path's evidence and are **not** produced at WE-M1.5-A: there is no certification verdict, no
chain and no escalation to test. They remain valid requirements for that path if and when it is authorized. **V-B-01,
the differential case, is the test that would decide whether the hybrid is worth building at all** — it requires chain
replay and checkpoint adoption to agree byte-for-byte — and it is deliberately left unattempted rather than approximated.

### 11.4 V-11 — the committed measurement, and what it does not do

The requirement is met at A rather than at B, because the review's decision to build the snapshot design first makes this
measurement A's evidence. `tools/measure-m1-5-snapshot-retention.mjs` is committed, imports the built engine bundle,
**hashes that bundle before printing any figure**, and asserts no threshold.

| Shape | canonical bytes | structural nodes | undo groups kept at the defaults | retained payload | binding allowance |
|---|---|---|---|---|---|
| 30 000 sparse prose | 41 926 | 336 | 50 | 2 097 525 B (50.0×) | group allowance (50) |
| 30 000 formatted prose | 69 155 | 1 388 | 23 | 1 591 439 B (23.0×) | node allowance |
| 60 000 sparse prose | 83 843 | 670 | 48 | 4 025 688 B (48.0×) | node allowance |
| 60 000 formatted prose | 137 852 | 2 765 | 11 | 1 516 856 B (11.0×) | node allowance |

The run also reports the coalesced-group cost (**one** unique snapshot, 1.00× the document, against 50× for the same
transactions uncoalesced), an eviction run against a deliberately tight node allowance, and a `heapUsed` delta reported
as corroboration only.

**Two deviations from §8's wording, recorded rather than smoothed over.** The tool prints its report to stdout rather than
publishing a file outside `WebEditor/`, and it hashes the bundle it imports rather than re-verifying a served-asset digest
chain. Both are within the existing `tools/measure-*.mjs` convention; if the review requires a published artifact, that is
a small follow-up and should be asked for explicitly.

**The two shapes are both measured**, at both 30 000 and 60 000 characters, as §8 requires. The 6 003-node shape CP0
named is not reproduced; the heavily formatted shape above reaches 2 765 nodes, and the review's own list asked for
"heavily formatted content" rather than that specific fixture. **No claim of acceptable performance is made or permitted
from the absence of a timing failure**, and TD-73 remains open: the heap rows above are the shape its resolution has to
improve on.

### 11.5 Governance of this amendment

This section records evidence; it accepts nothing. **TD-72, TD-73 and TD-74 remain open and unchanged, and no case here
resolves any of them.**

## 12. Reconciliation — the evidence WE-M1.5-A-R1 adds

**Revision 1.2, 2026-12-27, on the WE-M1.5-A-R1 directive received against the WE-M1.5-A delivery with authorization
authorized.** §§1–11 stand. This section records what the correction verified, and closes the one follow-up §11 named.

### 12.1 The new suite

`tests/m15-a-r1-ownership.test.ts` — **34 cases** in six groups, deterministic and engine-level, alongside the five
WE-M1.5-A suites (83 cases) which were updated only where R1 legitimately changed observable semantics — including the
primary-workload retention shape, re-shaped as §12.4 records:

| Group | What it pins |
|---|---|
| Large and small transitions | A 30 000-character document shrunk to a small one, and a small one grown large, are charged for the pair of states the transition actually spans; a transition that cannot fit is **reported** while the forward edit still advances. |
| Shared-snapshot accounting | A snapshot named by two boundaries is charged once; the **active** snapshot is charged when a retained group names it; an **active-only** document is charged not at all; a freshly restored snapshot is charged nothing until a group names it. |
| Restoration identity | Three undos and three redos mint six distinct fresh identities; canonical text and authored ids are preserved byte-for-byte; the historical snapshots are untouched; `stateId` and `snapshotId` differ; published records are frozen. |
| Admission | Before and after selections qualified with the wrong snapshot, with a third snapshot, and in malformed forms are refused at record time and reported per side; caller mutation of a supplied selection cannot reach the stored one; fabricated mappings, fabricated command counts, unknown statuses and unowned snapshots are refused; a no-change transaction leaves both branches intact. |
| Group boundaries | `closeGroup()` mutates no document, records no entry and moves no branch; a new group starts after a close; a double close reports `no-group`; a zero-net group is removed; closing with the redo branch parked keeps redo intact; an undo whose text already matches reports `no-change`. |
| Isolation and disposal | Closing in one session does not close another; a disposed history closes, records and restores nothing and reports `disposed` everywhere. |

### 12.2 The measurement, now a committed artifact

§11 recorded that the retention tool printed its figures to the console and left publishing them as a follow-up the review
should ask for explicitly. **WE-M1.5-A-R1 asks, and closes it**: the tool now writes
`verification/WE-M1.5-A-R1/snapshot-retention-r1.json` and the matching `.md` rendering from the same in-memory report,
with the bundle's bytes and SHA-256 recorded before any figure is read, and a `README.md` beside them giving each file's
bytes and digest. The run is reproducible with `node --expose-gc tools/measure-m1-5-snapshot-retention.mjs`; without
`--expose-gc` the heap rows say **not measured** rather than publish a delta the tool cannot trust.

The R1 run adds a **restoration scenario** the A run did not have: 20 undo and redo steps over a 20-group chain, showing
the retained charge **unchanged** before and after. That is the point of the row — restorations mint fresh live snapshots but
accumulate no retained state, so the correction's extra work does not show up as growth in the budget the allowances police.

### 12.3 What is deliberately not verified here

No browser session, no keyboard or toolbar affordance, no inverse transaction, no hybrid path, no persistence, no schema
change and no IME behaviour is tested, because none is implemented. **No machine-dependent performance threshold is
introduced into CI**: the measurement publishes figures and compares none of them to a target. The full engine suite
(122 files, 3 066 cases) passes, and the WE-M1.4 and WE-M1.4-P suites pass **unmodified**.

### 12.4 The CI ceiling, and what was not done about it

The first R1 delivery's Linux CI run (**186**, `52149407467`, head `cc39cc1bc8793b863875052eb933b6aac8a3ef4d`) failed at the engine job's **Vitest unit tests** step: `tests/m15-a-retention.test.ts > heavily
formatted prose stays inside the node allowance` exceeded the runner's 5 000 ms per-test ceiling at **5 104 ms** while costing
about 300 ms locally. The suite already relied on that ceiling; the correction's restoration path closed the margin.

Two responses were rejected: raising the per-test timeout, and adding a duration assertion — both are machine-dependent
thresholds, which §12.3 forbids. What was done instead is to keep the claim and drop the cost: the case now records three
groups over the 30 000-character formatted shape and states the binding arithmetic directly (one state costs 1 460 nodes and
about 71 KiB, so a default 50-group branch needs 74 460 nodes against a 32 768 allowance, while its 3.62 MiB of payload
stays inside 8 MiB), with a second case checking the 60 000-character formatted state itself (2 918 nodes inside the
allowance, 148 818 for a full branch). The full 50-group cost of every shape remains the measurement tool's job, and its
output is the committed artifact under `verification/WE-M1.5-A-R1/`. Deterministic arithmetic over published accounting is
verifiable in CI; wall-clock cost is not.

### 12.5 Governance of this reconciliation

This section records evidence; it accepts nothing. `milestones/WE-M1.5-A-R1-Completion.md` carries the delivered surface and
its interpretation, and `adr/ADR-013` Amendment 2 carries the normative form of the same decision. **TD-72, TD-73 and
TD-74 remain open and unchanged, and no case here resolves any of them.**

## 13. Reconciliation — the evidence the WE-M1.5-A-R1 final targeted closure adds

**Revision 1.3, 2026-12-28, on the WE-M1.5-A-R1 final closure directive received against the R1 delivery head
`d2dda8ce7c279d0a9a63a1dec289cdfe0e7a0938`.** §§1–12 stand. The closure adds one suite and re-runs one measurement; it
adds no new verification property, because the four corrections close properties §12 already claimed and had not fully
enforced.

### 13.1 The closure suite

`tests/m15-a-r1-closure.test.ts` — **19 cases** in four groups, deterministic and engine-level:

| Group | What it pins |
|---|---|
| C01 — the guard | A missing, null or malformed guard on `recordTransaction`, `undo` or `redo` reports `invalid` / `history-invalid`; a guard this history issued but the session superseded reports `refused` / `activation-stale`; a guard from another history reports `refused` / `session-mismatch`; `activate()` remains the guard-free seam; a refused call leaves the branches and the open group exactly as they were. |
| C02 — deep ownership | Mutating a caller-created **address step**, the **path array**, or the **offsets and affinity** after recording cannot change the retained selection, which undo then re-publishes unchanged. |
| C03 — constraints | Undo and redo re-publish under the historical target's tightened model, wire and diagnostic allowances; canonical equivalence and a fresh identity hold; a subsequent transaction that exceeds a restored allowance is still refused with `validation.limit-exceeded`. |
| C04 — zero-net finalisation | A zero-net group is dropped at an **automatic** boundary as well as at an explicit close; an undo cannot park one in the redo branch and cannot spend a user-visible step on it; a dropped group releases exactly the snapshots it owned; a real group is never dropped; redo invalidation on a real forward edit is preserved. |

One §12.1 case changed outcome legitimately: the "no-change undo" case now asserts `no-entry` with `undoGroups: 0`,
`redoGroups: 0` and `zeroNetGroupsRemoved: 1`, because under C04 the zero-net group is no longer in the undo branch at all.
The six history suites were also migrated to the mandatory guard signature — 35 `recordTransaction`, 61 `undo` and 20
`redo` call sites — which changes no assertion.

### 13.2 The measurement, re-run at the closure bundle

The tool was updated for the mandatory guard and re-run against the **424 678-byte** closure bundle
(`fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`). The committed files under `verification/WE-M1.5-A-R1/`
are that run, and `README.md` records their current digests. **Every deterministic row is identical to the first R1 run** —
retained snapshot counts and canonical byte charges across the four document shapes, and the unchanged charge across 20
restorations — with only the timestamp, elapsed-time rows and heap-delta rows moving. That identity is the verification that
C01–C04 changed no retention accounting, and it is the kind of claim §2's inherited prohibitions require: the figure is
reported, not inferred.

`tools/verify-production-isolation.mjs` is re-pinned to the same bundle and re-run green: the publication excludes the
Playground, the browser layer and the verification harness, and preserves the pinned engine asset byte for byte. The full
engine suite now passes at **123 files, 3 085 cases**, and the WE-M1.4 and WE-M1.4-P suites still pass **unmodified**.

### 13.3 Governance of this reconciliation

This section records evidence; it accepts nothing. `milestones/WE-M1.5-A-R1-Completion.md` §9 carries the delivered closure,
`adr/ADR-013` Amendment 3 and `WE-M1.5-HistoryContract.md` §19 carry the normative form. **TD-72, TD-73 and TD-74 remain
open and unchanged.**

---

## 14. WE-M1.5-B — the browser-layer evidence

**Revision 1.4, 2026-12-28, on the WE-M1.5-B directive received against the accepted head
`0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2`.** §§1–13 stand. This section records what was actually observed at the session
layer, and it is the first evidence in this milestone that exercises history **through** an editing session — the layer where
the DOM, the projection and the logical selection can each be made to disagree with the model.

### 14.1 The new suite

`browser/tests/m15-b-session-history.test.ts` — **37 deterministic cases in six groups**, jsdom-backed, with **no engine
module import**: the session is driven through its published surface and a test-local `ENGINE` literal, exactly as the
inherited browser suites are. Every case asserts through the session's own published records — canonical text, the logical
selection, the rendered projection and `historySummary()` — never by reaching into the history instance.

| Group | Cases | What it pins |
|---|---|---|
| Session history ownership and lifecycle (WP1) | 5 | Establishing a document establishes the history that describes it; the approved defaults apply when the host supplies no policy; a host may **tighten** the allowances without widening any; an allowance outside the approved ceiling **refuses the session** rather than being clamped; disposing the session disposes its history and a later undo **says so**. |
| Transaction recording (WP2) | 6 | An applied transaction records one entry carrying both selections; a refused transaction records nothing and leaves both branches exactly as they were; a transaction this layer never dispatched reports the **absence of a record**, not a fault; a no-change transaction records nothing and does **not** invalidate a redo the user can still take; retention pressure reports an oversized entry **without discarding the forward edit**; retention pressure retires the oldest groups and keeps the newest forward edit. |
| Grouping behaviour (WP3) | 11 | Continuous typing is one group **and every keystroke still applied immediately**; continuous Backspace and continuous Delete each form one coalesced deletion group; a caret movement and a mouse selection each **close** the group and add no entry; a caret movement that **moved** closes the group; a navigation this session **refuses** leaves the open group untouched; a change of activity closes the group; a **cut** is a unit even though its command is a deletion; inactivity closes the group; the approved group-length limit closes the group. |
| Undo and redo dispatch (WP4) | 8 | Undo restores the state and the caret the group started from; redo restores the state and the caret it ended at; undo restores a **range selection with the affinity it was captured with**; an empty undo branch and an empty redo branch both report **no entry**; a session with no document reports **unavailable** history rather than a fault; formatting, a paragraph split and a paragraph merge are each **independent groups** that undo on their own. |
| Branch truth and restoration atomicity (WP2, WP5) | 6 | A forward edit discards the redo branch it would have superseded; a keystroke that changed nothing costs the user **no undo step**; a refused restoration leaves **every part of the session as it was**; a branch whose anchor retention retired reports **unavailable**, not *no entry*; retention pressure retires the oldest group without losing the newer ones; a restoration leaves the canonical model, the projection, the selection and the branch **in agreement**. |
| Cross-session isolation (WP1) | 1 | Two editing sessions hold two histories that cannot act on each other. |

### 14.2 Two inherited prohibitions this checkpoint had to honour, and one it changed

* **The DOM is never a document source** (**H-C01**) is now tested where it is easiest to violate: the restoration cases assert
  the projection rebuilt **from the canonical model**, and no case reads the DOM to decide what the document is.
* **No native browser undo history** is asserted by construction — the suite drives `undo()` and `redo()` on the session and
  never a `document.execCommand`, and the code that refuses an attempt to drive native undo remains distinct from the codes
  describing this layer's own history operations.
* **The one deviation from §2's determinism rules is the inactivity case.** It cannot be made deterministic by shrinking the
  interval, because on a loaded runner two back-to-back keystrokes can exceed a 5 ms interval, which would make the *negative*
  half of the property fail. The case therefore widens the policy interval to **1 000 ms** and waits **1 200 ms**, so the
  boundary is decided by the pause rather than by scheduling noise. This is the same shape the WE-M1.5-A-R1 CI correction
  chose, and it is recorded here rather than smoothed over.

### 14.3 Suite totals, artifacts and gates

| Gate | Result |
|---|---|
| TypeScript unit suite | **124 files / 3 122 cases pass** — the inherited **123 / 3 085** plus **37** in one new file. The **WE-M1.4 and WE-M1.4-P suites pass unmodified**; eleven inherited files gain only `createHistory` in their test-local `ENGINE` literals. |
| Typecheck | exit **0**. |
| Compiled browser suites and Chromium end-to-end | pass; the served module remains byte-identical to the published bundle. |
| Default-production isolation | passes end to end with the Playground, the browser layer and the verification harness unpublished and unserved and the development routes HTTP **404**. The pinned engine identity is **unchanged** at **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **no re-pin**, because no file under `src/` was modified. |
| Browser artifact | **238 148 bytes** `9717b2e8c6487b962e03879d09d3924759f435176654b9a79dfa9db88ee211cc` → **246 545 bytes** `048161baa0c31097651c58867309a923c05bf274dd7ec6ec4f38effb412ae11a` (**+8 397 bytes**), development-only. |
| Performance thresholds | **none added.** No duration assertion, no retention budget assertion, no machine-dependent figure in CI. The **TD-73** work this integration makes reachable stays deferred. |

### 14.4 Governance of this reconciliation

This section records evidence; it does not accept **WE-M1.5-B**, which is submitted for architectural review. It records that
**WE-M1.5-A** and **WE-M1.5-A-R1 including its final targeted closure** are **formally accepted** at the head named above, on
the authority of `milestones/WE-M1.5-A-Acceptance.md`, created by this delivery rather than by a documentation-only checkpoint.
**TD-72, TD-73 and TD-74 remain open and unchanged.**

## 15. WE-M1.5-B-R1 — the native-event and failure-path evidence

**Revision 1.5, 2026-12-28, on the WE-M1.5-B-R1 directive received against the WE-M1.5-B delivery head
`1a804b37b5bed11607c2c42a109c8cd7e0c05f2e`.** §§1–14 stand. §14's suite drove history through **session methods** —
`selectionCapture()`, `selectionNavigate()`, `undo()`. That was enough to prove the grouping table and not enough to prove
the property the review asked about, because the method a probe calls is not the path a user's finger takes. This section
records the evidence that closes the gap, and the failure paths §14 could not reach.

### 15.1 The new deterministic suite

`browser/tests/m15-b-r1-session-history.test.ts` — **19 deterministic cases in four groups**, jsdom-backed, same harness
shape as §14's suite: no engine module import, a test-local `ENGINE` literal, and every assertion through the session's
published records.

| Group | Cases | What it pins |
|---|---|---|
| Native caret boundaries (WP1) | 5 | A **real `keydown`** arrow key closes the open typing group and the next keystroke opens a second one; a navigation this layer **refuses** adds no entry, changes no group and leaves the caret alone; a **real `selectionchange`** from a mouse selection is a boundary; **self-generated and repeated unchanged** selection events leave the group open, so a host that re-asserts a selection cannot shred a typing group; a caret that moved **without** any boundary notification still cannot coalesce, because the continuity check is independent of the notification. |
| History mutation authorization (WP2) | 6 | Undo and redo refused with **editing disabled**, with **editing suspended** (named through `projectionFailed`), and while a **composition is in flight** (the composition survives); a session with **no document** reports **unavailable**, and a **disposed** session reports its own disposition — four answers that must not collapse into one; a refused restoration leaves the caret, the snapshot and the projection exactly as they were. |
| Selection restoration verification (WP3) | 3 | A native write the browser did not establish is reported **unavailable** with `selectionRestoreUnverified`, never *preserved*; the adoption path performs **exactly one** native write and **one** readback per restoration, so no coordinate is written twice; the caret the restoration claims is proved by reading the **page's own selection**. |
| Session consistency and failure handling (WP4) | 5 | A history this session **could not extend** is reported, the guard is withdrawn, and no later record splices a gap; a restored state this session **cannot project** leaves the verified **safe suspended state** with no selection published and the guard still valid; a host callback that **dispatches, undoes or redoes mid-update** is refused as `reentrant` and the session recovers; retention pressure still preserves the accepted forward edit and leaves the chain fault-free; a restoration in one session leaves the other session and its history untouched. |

The fault cases are reached by **seams the accepted layer already publishes**, not by reaching into private state: the
history is an interface, so a delegating object literal can fail its `recordTransaction`; a projection failure is served by
a **real** oversized snapshot under a tightened `maxProjectedNodes`, which the renderer refuses before it walks anything; and
a native write failure is a page whose `setBaseAndExtent` declines to establish the coordinate.

### 15.2 The real-Chromium evidence

`e2e/playground/browser-history-boundary.spec.ts` — **3 cases in real Chromium**, against the artifact the Playground host
actually serves, discovered from the page's own resource timing rather than assumed. Each drives an **independent**
`EditorSession` staged beside the page's own session, and interrupts it with `page.keyboard.press()` and a real mouse drag
rather than a session method:

| Case | What it pins |
|---|---|
| A real arrow key closes the open typing group | Chromium's own `keydown` reaches the session through the controller and closes the group; the keystroke records nothing; the next typed character opens a second group. The page's own session owns the Playground caret and leaves this projection alone, so only this session's controller acted. |
| A real mouse drag closes the open typing group | A drag Chromium resolves into a `selectionchange` is a boundary, and the caret the session retained is the one the drag left. |
| A keystroke this layer refuses closes nothing | `PageDown` on a document with nothing below it is refused, and the open group, the entry count and the caret are all untouched. |

This is the first evidence in the milestone that observes **H-72** rather than the rule it stands in for. The inherited
Playground suites pass unmodified at the same head, which is what makes the one behaviour the closure had to preserve
visible: a keyboard navigation leaves a retained toolbar command target **retained but stale** rather than releasing it, so
the next formatting request refuses through its own code (F-P3-07). That case is inherited, and it is the reason the
boundary seam closes a group without also retiring a toolbar target.

### 15.3 Suite totals, artifacts and gates

| Gate | Result |
|---|---|
| TypeScript unit suite | **125 files / 3 141 cases pass** — §14's **124 / 3 122** plus **19** in one new file. Every inherited WE-M1.4, WE-M1.4-P and WE-M1.5-B assertion passes **unmodified**. |
| Typecheck | exit **0**. |
| Chromium Playground suite | **233 cases** — §14's inherited suite plus the three new boundary cases — **232 pass and the one failure is an inherited load-flaky case**, `playground.spec.ts` "navigating away and back leaves one host, one root and one projection (R1 F05)", which exceeds its 30 s navigation timeout only under seven parallel workers against one host and passes in isolation and on re-run; no boundary case fails. |
| Default-production isolation | re-run end to end; the pinned engine identity is **unchanged** at **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **no re-pin**, because no file under `src/` was modified. |
| Browser artifact | **246 545 bytes** `048161baa0c31097651c58867309a923c05bf274dd7ec6ec4f38effb412ae11a` → **250 624 bytes** `a24abfa318f229a1dd3d941a0830cdac90adeb0545cb4ead0a8797f8d6aaa1d0` (**+4 079 bytes**), development-only. |
| Linux CI | **run 191 (`52388689109`) green on the first attempt** at the implementation head `f27fc9e7156ad8048d91e379e4561aabf67b2815` on `ubuntu-24.04` with Node pinned to **26** — `engine` and `host` both success, the `host` job green through the **.NET tests**, the **Playground browser integration tests** and **Default-production isolation**. |
| Performance thresholds | **none added.** No duration assertion and no machine-dependent figure in CI; **TD-73** stays deferred. |

### 15.4 Governance of this reconciliation

This section records evidence; it does not accept **WE-M1.5-B-R1**, which is submitted for architectural review, and it does
not re-open **WE-M1.5-B**, whose review produced this closure. **WE-M1.5-A** and **WE-M1.5-A-R1 including its final targeted
closure** remain **formally accepted** at the head named in §14. **TD-72, TD-73 and TD-74 remain open and unchanged.**

## 16. WE-M1.5-B-R1 — the final consistency closure's evidence

**Revision 1.6, 2026-12-28, on the Final Consistency Closure directive received against the R1 delivery head
`2f0df724ffa2b396eb919eb102d3369488540cd9`.** §15 stands and is not weakened: the closure adds no Chromium case of its own,
and instead re-executes §15's real-Chromium evidence at the closure head, because the closure changes only the session layer
the boundary spec already drives.

### 16.1 The new deterministic suite

`browser/tests/m15-b-r1-consistency.test.ts` — **12 deterministic cases in three groups**, jsdom-backed, same harness shape as
§14's and §15's suites: no engine module import, a test-local `ENGINE` literal, and every assertion through the session's
published records.

| Item | Case | Directive's named requirement |
|---|---|---|
| **V-CS-01** | An applied edit followed by a typed history refusal: the fault is named, the activation withdrawn, the entry count unchanged, and the canonical edit preserved. | C01 — applied edit followed by a typed history refusal. |
| **V-CS-02** | Undo that was available becoming unavailable once the chain is broken, naming the fault, with the snapshot generation unmoved by the refused pair. | C01 — previously available undo becoming unavailable after a history fault. |
| **V-CS-03** | Continued canonical editing without extending a broken chain, proved by counting the recording seam's invocations rather than trusting the report. | C01 — continued canonical editing without extending a broken chain. |
| **V-CS-04** | A document this session can establish clearing the fault and restarting the chain, with the seam live again. | C01 — successful document replacement restoring normal history operation. |
| **V-CS-05** | A replacement this session cannot establish preserving the existing fault, the canonical text, the generation and the branches. | C01 — failed document replacement preserving the existing fault state. |
| **V-CS-06** | A painter callback that opens a document mid-update being refused with `reentrant`, with the nested disposal and dispatch declined for the same reason and the outer edit the only change. | C02 — a painter callback attempting document replacement. |
| **V-CS-07** | A painter callback that disposes the session mid-update being declined, the session staying usable and disposing normally once the update returns. | C02 — a painter callback attempting session disposal. |
| **V-CS-08** | A painter callback throwing during an applied edit: canonical state, activation and page agreeing, the guard released despite the throw, and the next request refused for suspension rather than reentrancy. | C02 — a painter callback throwing during an applied edit. |
| **V-CS-09** | A painter callback throwing during a restoration: the restored state stands with the activation the history published for it, and a further restoration is refused. | C02 — a painter callback throwing during undo or redo. |
| **V-CS-10** | Recovery after a presentation fault leaving the session able to edit, with the guard not permanently active. | C02 — successful recovery without leaving the reentrancy guard permanently active. |
| **V-CS-11** | A projection this session cannot build taking the editing attribute off the page it is still showing, with session state **and** actual DOM editability verified, the selection and coordinate authority retired, and the activation for the canonical state preserved. | C03 — the displayed DOM surface cannot remain editable while the session reports editing suspended. |
| **V-CS-12** | Recovery keeping the canonical state and the activation identity that names it, with the page editable again and the pre-fault undo still taking the edit back. | C03 — recovery does not require restoring an obsolete history state. |

**Faults are injected at the boundary that produces them.** The history refusal is a delegating history object that poisons
**one numbered** `recordTransaction` call with a refusal the accepted engine itself produces (`history.groupInvalid`), every
other method delegating, so the chain is shown intact before and after. The projection failure §16 verifies on the page is a
**renderer refusal** served by a tightened `maxProjectedNodes` against a mark that splits a run — the history result behind it
is the genuine one for that mark, which is what the directive required this case to stop faking at the history seam. A painter
throw is injected at the presentation boundary through the published `setProjectionPainter` seam, never through private state.

### 16.2 The inherited evidence, re-executed at the closure head

| Evidence | Result |
|---|---|
| §15's deterministic suites | `m15-b-r1-session-history.test.ts` (**19**) and `m15-b-session-history.test.ts` (**12**) pass unmodified, as do the WE-M1.4 and WE-M1.4-P browser suites. |
| §15's real-Chromium boundary spec | **3 cases pass** against the artifact this head publishes, with the served browser asset's own sha256 reported identical to the artifact on disk. |
| §15's Chromium Playground suite | **233 cases**, **232 pass** and the one failure is the same inherited load-flaky case §15.3 records (`playground.spec.ts` "navigating away and back leaves one host, one root and one projection (R1 F05)"), which exceeds its 30 s navigation timeout only under parallel workers against one host. |
| Default-production isolation | re-run end to end at the closure head; the pinned engine identity is **unchanged** and **not re-pinned**. |

### 16.3 Suite totals, artifacts and gates

| Gate | Result |
|---|---|
| TypeScript unit suite | **126 files / 3 153 cases pass** — §15's **125 / 3 141** plus **12** in one new file. Every inherited WE-M1.4, WE-M1.4-P, WE-M1.5-B and WE-M1.5-B-R1 assertion passes **unmodified**. |
| Typecheck | exit **0**. |
| Chromium Playground suite | **233 cases — 232 pass**, the single failure being the inherited load-flaky case above; the three boundary cases pass. |
| Default-production isolation | re-run end to end; the pinned engine identity is **unchanged** at **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **no re-pin**, because no file under `src/` was modified. |
| Browser artifact | **250 624 bytes** `a24abfa3…` → **256 951 bytes** `1ac16389f173baae02f68946d5d081a398f49c4bdaa3b79b13a3d5824368c024` (**+6 327 bytes**), development-only. |
| Linux CI | **run 193 (`52441606560`) green on the first attempt** at the closure head `c926fd85d0cb843d1df7b4cc436a3cae912365b5` on `ubuntu-24.04` with Node pinned to **26** — `engine` and `host` both success, the `engine` job green through the **Vitest unit suite including the 12 new consistency cases** and the `host` job green through the **.NET tests**, the **Playground browser integration tests** and **Default-production isolation**. |
| Performance thresholds | **none added.** No duration assertion and no machine-dependent figure in CI; **TD-73** stays deferred. |

### 16.4 Governance of this reconciliation

This section records evidence; it does not accept the closure, which remains submitted for architectural review, and it does
not re-open **WE-M1.5-B** or the R1 closure's approved work packages. **TD-72, TD-73 and TD-74 remain open and unchanged.**
---

## §17. WE-M1.5-C — the keyboard and toolbar integration's evidence

**Revision 1.7, 2026-12-29, on the WE-M1.5-C directive received against the WE-M1.5-B-R1 final consistency closure head
`a043dc8d7d8014180fb09cea5cb2207e50b1d892`.** §16 stands and is not weakened: its 12 deterministic cases pass unmodified,
and this checkpoint's WP0 **extends §16's C03 group** rather than replacing it, because the defect it closes is the last
point of the lifecycle that group already covers.

### 17.1 The sixteen real-Chromium workflows

`e2e/playground/history.spec.ts` — **16 named workflows in one file**, driven through the Playground host in real Chromium
against the artifact this head publishes, with every assertion made through the host's published records and the rendered page
rather than through private state.

| Item | Workflow | Directive's named requirement |
|---|---|---|
| **V-C-01** | the toolbar Undo and Redo controls restore the document | 1 — Toolbar Undo and Redo. |
| **V-C-02** | the keyboard shortcuts restore the document, in both directions | 2 — Keyboard Undo and Redo. |
| **V-C-03** | continuous typing is one undo group | 3 — Continuous typing as one undo group. |
| **V-C-04** | a caret movement separates undo groups | 4 — Caret movement separating undo groups. |
| **V-C-05** | a formatting command is restored | 5 — Formatting restoration. |
| **V-C-06** | a paragraph split and a paragraph merge are both restored | 6 — Paragraph split and merge restoration. |
| **V-C-07** | a cut and a paste are both restored | 7 — Paste and cut restoration. |
| **V-C-08** | a new edit invalidates the redo branch | 8 — Redo invalidation after a new edit. |
| **V-C-09** | a restoration puts the caret, the selection and its direction back | 9 — Caret, selection and affinity restoration. |
| **V-C-10** | the controls are disabled exactly when the session would refuse | 10 — Correct disabled-button states. |
| **V-C-11** | a document replacement resets the history | 11 — Document replacement resetting history. |
| **V-C-12** | a history shortcut outside the owning editor is left alone | 12 — Keyboard shortcuts outside the editor. |
| **V-C-13** | a duplicate history event does not run the intent twice | 13 — Duplicate keyboard and beforeinput event suppression. |
| **V-C-14** | Undo and Redo stay refused while a composition is in flight | 14 — Undo/Redo authorization during composition. |
| **V-C-15** | a projection fault and a history fault both withdraw the restoration | 15 — History fault and projection-suspension behavior. |
| **V-C-16** | two sessions keep independent histories | 16 — Two-session history independence. |

### 17.2 The deterministic evidence behind the workflows

| Suite | Cases | What it adds |
|---|---|---|
| `browser/tests/m15-c-history-intents.test.ts` | **11 new** | The intent layer in isolation, jsdom-backed and with no engine module import: Ctrl+Z dispatching one undo and cancelling the browser gesture; Ctrl+Y and Ctrl+Shift+Z being redo, with Ctrl+Shift+Z not read as a modified undo; the macOS Command equivalents carrying the same directions **with no platform branch**; a bare `z` or `y` staying ordinary typing; an Alt combination being owned, cancelled and refused rather than dispatched; a history key aimed at another control being left completely untouched; the beforeinput and input events behind one keydown not executing the intent twice; a history beforeinput with no editor-owned intent behind it still being refused; an active composition owning the keyboard so a history key cannot reach the session; a restoration the session refused being reported as refused rather than as a restoration; and a history gesture while editing is locked being left to the browser. |
| `browser/tests/m15-b-r1-consistency.test.ts` | **15 — 12 + 3 new** | The C03 group extended with the WP0 lifecycle: a recovery this session cannot project leaving it suspended **and the displayed DOM non-editable**; recovery after **repeated** failed attempts re-synchronizing the session while the history still restores; and a suspension the host established **not** being lifted by this layer's own projection recovery. |

### 17.3 Gates at the delivered head

| Gate | Result |
|---|---|
| TypeScript unit suite | **127 files / 3 167 cases pass** — §16's **126 / 3 153** plus **11** intent cases in one new file and **3** recovery cases in the existing consistency file. Every inherited WE-M1.4, WE-M1.4-P, WE-M1.5-B and WE-M1.5-B-R1 assertion passes **unmodified**. |
| Typecheck | exit **0**. |
| .NET host suite | **130 cases pass** with `-p:WebEditorDevTooling=true`, re-run after the Razor toolbar change. |
| Chromium Playground suite | **249 cases pass** — §16's **233** plus the 16 new workflows — run under host ownership, with the inherited load-flaky case §15.3 records (R1 F05) passing at **24.3 s** inside its 30 s allowance. |
| Default-production isolation | exit **0**, every exclusion `ok`, the engine asset byte-identical. |
| Engine artifact | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **unchanged**, **no re-pin**, because no file under `src/` was modified. |
| Browser artifact | **260 021 bytes** `bec3770a66d7b921596d8305114c4e4d386e7d37746590ef454b0332a2594da7`, development-only. |
| Playground artifact | **57 332 bytes** `ca4637a153ab973202b108847879b6eabaf7189d40e41cf4e43bb2398999d065`. |
| Linux CI | **run 195 (`52594719665`) green on the first attempt** at the delivered head `8b11051b32c04baad2fa5d405d34b619356d1495` on `ubuntu-24.04` with Node pinned to **26** — the `engine` job green through strict typecheck, the engine build, fixture provenance, the Vitest unit suite including the 11 new intent cases, the Playwright smoke tests and the live Blazor interop test; the `host` job green through the .NET tests, the Playground browser integration tests including the 16 new workflows, and Default-production isolation, which re-executes the pinned-engine gate on the runner. The inherited load-flaky case passes inside its allowance under CI's parallel workers. |
| Performance thresholds | **none added.** No duration assertion and no machine-dependent figure in CI; **TD-73** stays deferred and full performance and retention verification remains **WE-M1.5-D**. |

### 17.4 Deviations from §10's prediction

§10 predicted case numbering for this checkpoint. The delivered evidence instead follows **the directive's sixteen named
workflows**, numbered **V-C-01…V-C-16** in the directive's own order, and the WP0 recovery cases **extend §16's C03 group**
rather than opening a new file, which is what keeps the R1 lifecycle evidence in one place. The two inherited Playground cases
that asserted history gestures were refused are **updated, not deleted**: their subject was the absence of this affordance,
which this checkpoint deliberately removes.

### 17.5 Governance of this reconciliation

This section records evidence; it does not accept **WE-M1.5-C**, which is submitted for architectural review, and it does not
re-open **WE-M1.5-B**, the R1 closure, or their approved work packages. **TD-72, TD-73 and TD-74 remain open and unchanged.**

---

## §18. WE-M1.5-C-R1 — the targeted architectural consistency correction's evidence

**Revision 1.8, 2026-12-29, on the WE-M1.5-C-R1 directive received against the conditionally accepted WE-M1.5-C delivery
head `967fe9ebee29607d4b8f696d83e5cf04c13259b4`.** §17 stands and is not weakened: its 16 real-Chromium workflows and its
11 intent cases pass unmodified, and the only inherited expectation touched anywhere in this checkpoint is the counter
relocation recorded at §18.2. The correction adds no new gate and no new performance threshold.

### 18.1 The ten regression cases

| Item | Case | Finding it closes | Where |
|---|---|---|---|
| **V-CR1-01** | automatic recovery from a projection-origin suspension presents a root that is actually editable | F-C01 — the attribute must be established before the observer is attached. | `browser/tests/m15-c-r1-recovery.test.ts` |
| **V-CR1-02** | `isEditing()`, `isEditingSuspended()`, the displayed `contenteditable` and the availability read agree | F-C01 — at the suspension, at the failed attempt and after recovery, with the observer's publications recorded at each step. | `m15-c-r1-recovery.test.ts` |
| **V-CR1-03** | ordinary editing and a history restoration both work after an automatic recovery | F-C01 — the recovered host is usable, not merely reported usable. | `m15-c-r1-recovery.test.ts` |
| **V-CR1-04** | repeated failed automatic recovery, then a successful one | F-C01 — a refused attempt leaves the session suspended and the displayed DOM non-editable; the next attempt can still succeed. | `m15-c-r1-recovery.test.ts` |
| **V-CR1-05** | host-origin suspension and an explicitly disabled session are preserved | F-C01 — automatic recovery never over-rules the host or re-authorizes a read-only session. | `m15-c-r1-recovery.test.ts` |
| **V-CR1-06** | projection observer integrity after recovery | F-C01 — the editing-attribute transition introduces no unexpected projection mutation. | `m15-c-r1-recovery.test.ts` |
| **V-CR1-07** | an unsupported history shortcut aimed at a foreign control | F-C02 — ownership refusal only: no history refusal, no observer publication, no cancellation. | `m15-c-history-intents.test.ts` |
| **V-CR1-08** | an unsupported history shortcut aimed at **another editor instance** | F-C02 — no dispatch, no diagnosis, no modification of the other editor's history. | `m15-c-history-intents.test.ts` |
| **V-CR1-09** | a foreign **supported** shortcut remains untouched | F-C02 — the inherited expectation is preserved rather than re-stated. | `m15-c-history-intents.test.ts` |
| **V-CR1-10** | owned shortcuts on both rungs still run and still refuse | F-C02 — the correction does not soften the owned path. | `m15-c-history-intents.test.ts` |

**Six cases in the new file, four in the existing one** — the numbering above is the directive's finding order, and the
intent file's describe block is titled for **F-C02** so the coverage is traceable to the finding it answers.

### 18.2 What the evidence had to be in order to be evidence

* **The automatic path only.** `recoverProjection()` is private and the directive forbids substituting an explicit
  `setEditing(true)` call, which is the path WE-M1.5-B-R1 already fixed. The cases drive recovery the way the product does:
  a native mutation of the **displayed** root plus a `selectionchange` event, so `selection.capture()` refuses with
  `projectionStale` and that refusal is the caller of recovery.
* **A painter that places the root and then throws.** A painter that throws without placing leaves the caret's node stamped
  by a superseded projection, the next capture is refused as `staleNode`, and recovery never runs — the case would then
  prove nothing about the recovery lifecycle. Placing-then-throwing keeps the in-force projection displayed.
* **Two hosts in one document.** The ownership cases need a second `EditingHost` whose root the first does not own, so the
  rig answers ownership per node and disposes **every** attached host afterwards; otherwise a second editor leaks into later
  cases and the ownership gate is tested against a fixture the product cannot produce.
* **The counter relocation, recorded rather than hidden.** A foreign unsupported shortcut used to produce
  `historyRefusals + 1` and an observer publication; it now produces `ownershipRefusals + 1` alone. The inherited foreign
  **supported** case already expected `ownershipRefusals: 1, historyRefusals: 0`, so the bump relocates — no inherited
  assertion, admission policy or expectation was weakened to obtain a green run.
* **The new cases fail against the pre-correction code.** Reverting `browser/src/session.ts` alone fails **4 of the 6**
  recovery cases on the displayed root's `contenteditable`; reverting `browser/src/editing.ts` alone fails **2 of the 15**
  intent cases. The foreign **supported** case passes pre-correction, as it should: it is a preservation case.
* **A browser wait is baselined before the control is pressed.** The Playground publishes every envelope into one report
  slot, so a case that reads the slot *after* pressing a control can capture that press's own envelope as its baseline and
  then wait for a change that can never happen — which is how the inherited WP4 case 12 (`history.spec.ts:633`) failed three
  times in a row when §17's Chromium gate was re-run, while an instrumented run showed the press restoring the document
  (`undo: false, redo: true`) and publishing `{"kind":"history",…"status":"restored"}` two seconds later. The case now
  baselines before the press, as `pressHistory()` and the two real formatting presses already do. The awaited `kind`, the
  canonical exported-document assertion and the 20 s budget are unchanged, and awaiting a different `kind` at that line still
  fails (`Expected: "format" / Received: "history"`) — the wait is live, not vacuous.

### 18.3 Gates at the delivered head

| Gate | Result |
|---|---|
| TypeScript unit suite | **128 files / 3 177 cases pass** — §17's **127 / 3 167** plus the 6 recovery cases in one new file and the 4 ownership cases in the existing intent file. Every inherited WE-M1.4, WE-M1.4-P, WE-M1.5-B, WE-M1.5-B-R1 and WE-M1.5-C assertion passes **unmodified**. |
| Typecheck | exit **0**. |
| Chromium Playground suite | **249 cases pass** — §17's count unchanged, all 16 `history.spec.ts` workflows `ok`, after the wait-ordering correction above (the run before it reported **247/249** and **248/249** with case 12 failing on its own baseline); the same suite on the Linux runner reports **249 passed (7.0 m)**. |
| .NET host suite | **130 cases pass** with `-p:WebEditorDevTooling=true`. |
| Default-production isolation | exit **0**, every exclusion `ok`, the engine asset reported identical to the build. |
| Engine artifact | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-for-byte unchanged**, **no re-pin**, because no file under `WebEditor/EditorEngine/src/` was modified. |
| Browser artifact | **260 213 bytes** `6726fc2b7785c71daf4bf87c20437e3400df9b9c933bc04b384f0bd17d54475d` — **+192 bytes** over §17's **260 021 bytes** `bec3770a…`, which is the two ordering corrections; development-only. |
| Playground artifact | **57 332 bytes** `ca4637a153ab973202b108847879b6eabaf7189d40e41cf4e43bb2398999d065` — **unchanged**; the page references the browser artifact rather than bundling it. |
| Linux CI | **run 200 (`52644604462`) green on the first attempt** at the delivered head `944af27529a5be6a13b89a56bf9369b4a42396fa` on `ubuntu-24.04` with Node pinned to **26** — the `engine` job green through strict typecheck, the engine build, fixture provenance, the Vitest unit suite including the 10 new cases, the Playwright smoke tests and the live Blazor interop test; the `host` job green through the .NET tests, the Playground browser integration tests (**249 passed, 7.0 m**) and Default-production isolation, which re-executes the pinned-engine gate on the runner. The F-C01/F-C02 head `7b32cb28c6b06d2ddb5a4b9412719788521231c3` was likewise green at **run 198 (`52632026905`)**, and the documentation head before the harness correction at run 197 (`52631952059`). |
| Performance thresholds | **none added.** No duration assertion and no machine-dependent figure in CI; **TD-73** stays deferred and full performance and retention verification remains **WE-M1.5-D**. |

### 18.4 Governance of this reconciliation

This section records evidence; it does not accept **WE-M1.5-C** or **WE-M1.5-C-R1**, both of which remain submitted for
architectural review, and it does not re-open the accepted undo/redo architecture, the toolbar integration, the history
authority or §17's browser verification. **TD-72, TD-73 and TD-74 remain open and unchanged**, default-production isolation is
preserved, and no WE-M1.5-D work is started here.

---

## §19. WE-M1.5-D — the final performance, history retention and verification checkpoint's evidence

**Revision 1.9, 2026-12-31, on the WE-M1.5-D directive received (revision 1.0, *approved for implementation*) against the
reviewed head `ef73c29fbfe32fd1efd3c0ca3676f8f968932063`, whose Linux CI run 201 (`52646755514`) the reviewing architect
independently verified.** §7's CP0 case list stands as proposed; this section records what D actually produced against the
amended architecture, and it is the first evidence in this milestone that **measures** the history layer under load rather
than only asserting its structure.

### 19.1 What D had to reconcile rather than build

The affordance §7's **V-D-01** and **V-D-03** asked for already exists: WE-M1.5-C delivered the toolbar and keyboard controls,
the availability read and the sixteen real-Chromium workflows, and those are **accepted** evidence. D therefore **cites and
re-executes** them inside its own gate rather than re-authoring them, and adds only what the amended contract still lacks —
a **bounded** history diagnostic, the retention and lifecycle suites, and the committed measurement evidence.

### 19.2 The retention and lifecycle items

| Item | Requirement it closes | Where |
|---|---|---|
| **V-D-R-01** | 60 separate editing groups at the **default** allowances evict oldest-first and **never refuse a forward edit** | `browser/tests/m15-d-retention.test.ts` |
| **V-D-R-02** | a tightened group allowance still evicts oldest-first; the survivors are the newest groups | `m15-d-retention.test.ts` |
| **V-D-R-03** | an allowance smaller than the document still never refuses a forward edit | `m15-d-retention.test.ts` |
| **V-D-R-04** | continuous typing holds one open group; a caret boundary closes it and the next keystroke opens another | `m15-d-retention.test.ts` |
| **V-D-R-05** | a coalesced group costs one retained snapshot where separate groups cost one per entry | `m15-d-retention.test.ts` |
| **V-D-R-06** | an entry that cannot be retained is reported as an **oversized entry**, and the forward edit still stands | `m15-d-retention.test.ts` |
| **V-D-R-07** | a truncated history still restores, and the truncation is visible in the same read | `m15-d-retention.test.ts` |
| **V-D-R-08** | repeated undo and redo cycles leave the retained charges exactly where they were | `browser/tests/m15-d-lifecycle.test.ts` |
| **V-D-R-09** | restoring past the retained branch is an **empty branch**, not a failure | `m15-d-lifecycle.test.ts` |
| **V-D-R-10** | a new edit after an undo discards the redo branch and the states it held | `m15-d-lifecycle.test.ts` |
| **V-D-R-11** | document replacement empties both branches and charges nothing; a replacement after a truncation **clears the fault** | `m15-d-lifecycle.test.ts` |
| **V-D-R-12** | disposal, multiple independent sessions, and a retained charge never reading as an absence | `m15-d-lifecycle.test.ts` |

**Every one of these asserts the invariants after each relevant operation**, not at the end of a scenario: the group count,
entry count, unique snapshot count, retained node total and retained payload bytes are re-read after every accepted edit,
eviction, restoration and disposal, and each read is checked against the allowance it approaches. Two rules the amended
contract requires are proved rather than assumed: **a limit never refuses a valid forward edit** (`forward edits refused | 0
of 60` in all five engine shapes; `all 55 typed character(s) landed; no allowance refused a valid forward edit` in the browser
walk), and **an unmeasurable snapshot is not counted as zero cost** — it is published through `unmeasurableSnapshots` beside
the byte total. The allowance values themselves are **not changed anywhere in this checkpoint**.

### 19.3 The five real-Chromium diagnostics cases

`e2e/playground/history-diagnostics.spec.ts` drives the served Playground and reads only the page's **own published state**:
the six availability states distinctly (available, empty at the original beginning, empty after truncation, unavailable or
severed, temporarily unauthorized, disposed); the toolbar and keyboard availability read at each of them; the button state
against the published state; a 51-group walk that proves eviction and truncation through the published counts; and the
fixed scalar key set of the diagnostic at an empty, a mid-sized and a truncated history. **The pre-existing stale-envelope
hazard of the page's single report slot is handled by separating consecutive same-kind commands with an `inspect` envelope.**

**The recorded correction inside D's own suite.** The first version asserted `pendingGroup === false` immediately after a
caret gesture and failed intermittently. The cause is in the layer, not the test: `pendingGroup` is `#openGroup !== null`,
the open group is finalised **lazily** at the next accepted transaction or by `closeGroup()` from
`caretBoundary('capture'|'navigation')`, and `selection.ts` calls that only for a **browser-authored** `selectionchange`
whose capture really moved the caret, or a keydown navigation that reported `moved` (**H-19** — a refused or no-change
navigation closes nothing). Reading the flag right after a gesture therefore races with an event this layer did not author,
and an arrow key can legitimately resolve to no-change; the original assertion had been passing **vacuously** on a stale
envelope. The helper now moves the caret with a **real pointer click ahead of the caret** — the accepted capture path, the
same idiom as the accepted `history.spec.ts` case "a caret movement separates undo groups" — and proves the boundary through
the **published `undoGroups` count**, which would not grow if the boundary had failed to close. Green at `--repeat-each=5`
(**25 passed**) and inside the full suite.

### 19.4 The committed measurement evidence

Two committed tools, one shared fixture module, and six evidence files **outside `WebEditor/`**:

* `tools/measure-m1-5-d-workloads.mjs` — the canonical engine and the history layer only, with the transaction, recording
  and restoration rows attributed separately, 3 warmup / 25 measured samples, 60 editing groups, 65 scenarios, and heap
  corroboration rows taken under `node --expose-gc`.
* `tools/measure-m1-5-d-browser.mjs` — end-to-end presentation in a live Chromium session against the served Playground,
  with a 55-group retention walk and a 30 000 ms stage guard; **no projection cost is attributed to the history layer**.
* `verification/WE-M1.5-D/workloads.{json,md,-manifest.json}` and `verification/WE-M1.5-D/browser.{json,md,-manifest.json}`,
  each carrying reproduction commands, environment and toolchain, fixture identities with SHA-256, served-asset byte counts
  and digests, effective allowances, sample counts and methodology, median and p95 distributions, retention accounting,
  heap observations where available, raw machine-readable results, and limitations.

**The three findings the measurements produced are recorded, not corrected here** (see `WE-M1.5-D-Completion.md` §11): the
allowances bound the history layer's **accounting** and not the heap (the Node `heapUsed` delta over 60 published snapshots
is 22–47× the published retained payload figure); the **node allowance binds well below the group allowance** in formatting-heavy
documents, so practically reachable undo depth is 47, 22, 10 and 4 groups rather than 50 in four of the five shapes; and the
4 000-run stress shape **cannot be edited through the browser layer at all** (`events: 1, dispatched: 0, refused: 1,
ownershipRefusals: 1`), with the engine refusing `splitBlock` there as `transaction.budgetExceeded`. Each is evidence for a
**separately authorized correction**; **TD-73** and **TD-74** stay open and the technical-debt register is not edited.

### 19.5 Gates at the delivered head

| Gate | Result |
|---|---|
| TypeScript unit suite | **131 files / 3 203 cases pass** — §18's **128 / 3 177** plus three new files and 26 new cases; every inherited assertion passes **unmodified** |
| Typecheck | exit **0** |
| Chromium Playground suite | **254 passed (3.1 m)** — §18's **249** plus the 5 new diagnostics cases, all inherited cases green |
| .NET host suite | **130 passed, 0 failed** with `-p:WebEditorDevTooling=true` |
| Playwright smoke and live Blazor interop | exit **0** for both |
| Default-production isolation | exit **0**, every exclusion `ok`, `/playground` not served (**HTTP 404**) |
| Engine artifact | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-for-byte unchanged**, **no re-pin**, no file under `WebEditor/EditorEngine/src/` modified |
| Browser artifact | **260 213 bytes** `6726fc2b7785c71daf4bf87c20437e3400df9b9c933bc04b384f0bd17d54475d` — **unchanged**; the browser layer was not touched |
| Playground artifact | **57 332 → 58 870 bytes** `11d3d43dd7dbef445a7d51bd53056e8024d9462dc51ff00075564acbba42d28c` — the `history-state` command and its handler; development-only |
| Performance thresholds | **none added**; no duration assertion and no machine-dependent figure in CI (**PF-4**, **F08**) |

### 19.6 Governance of this reconciliation

This section records evidence; it does **not** accept **WE-M1.5-D** and does **not** accept **WE-M1.5** as a milestone, and
**WE-M1.6 remains unauthorized**. Hybrid history, inverse transactions, certification, replay chains and checkpoint escalation
remain **deferred**; **TD-72, TD-73 and TD-74 remain open and unchanged**; default-production isolation is preserved; and
**no claim of acceptable performance is made** — the figures describe what the architecture costs, and acceptability remains a
separate architectural and product-owner judgement.

---

## §20. WE-M1.5-D-R1 — the targeted measurement and diagnostics correction's evidence

**Revision 1.10, 2026-12-31, on the WE-M1.5-D-R1 directive received (*approved for implementation*) against the reviewed
head `cdeb7a2b2f0aa63aae64078e768f50c3bae3aa02`.** §§1–19 stand as written. This section records what R1 **re-measured**, what
it **added to the case set**, and what it **corrected in the published vocabulary** — it does not restate §19's evidence, which
is superseded at the file level rather than in place.

### 20.1 What R1's evidence proves that §19's did not

| Property | §19's evidence | R1's evidence |
|---|---|---|
| A distribution contains only operations that happened | Not guaranteed: the engine tool aggregated every sample regardless of restoration status, so the formatted 60 000-character undo row (7 restorations, 18 empty-history answers) reported a **0.00 ms median** | Every stage prepares its operation outside the timed region and proves the outcome: the same row now reads `attempted 25 \| restored 25 \| other outcomes none`, and the reviewed row's counts are kept in `WE-M1.5-D-R1-Completion.md` §2 as the before-evidence |
| A browser stage measured what its name says | Completion predicates could already be satisfied before the gesture (a character that already existed, a paragraph count that had not changed) | Each stage carries its own proof: the exact inserted text, `pendingGroup false` for a boundary, the projected italic-element count for a mark, before-and-after paragraph counts for split and merge, and snapshot/projection **generation spans** for a restoration |
| Retention was verified **past** the first binding allowance | The walk stopped at 90 % of an allowance, so post-boundary behaviour was claimed rather than observed | The walk runs to the first allowance that actually binds and **20 groups past it**: 70 / 68 / 43 / 31 groups walked, binding at group 51 / 48 / 23 / 11, **0** groups outside the allowances after every step, undo and redo both `restored` after the boundary, and every typed character reaching the projection |
| A replaced document's history state describes **that document** | The `trimmed` rung read the history instance's lifetime truncation flag, so a fresh document could be reported as trimmed | The rung reads `documentTruncated`; the envelope publishes `truncated` and `retiredGroups` as **lifetime** figures beside it, and the browser evidence shows `truncated true` with `documentTruncated false` after a replacement |
| A refusal is reported with its actual reason | The stress shape's refusal was characterized from one probe keystroke | All three gestures are probed and the published reason is recorded — `playground.oversizeProjection` with `coordinate-index-unavailable:aggregateIndexBudgetExceeded` — beside the fact that the document **does** open and project 29 780 characters, and the restoration-cycle row reports `0 confirmed of 5 attempted \| stopped at cycle 1 undo status control-disabled` |

### 20.2 Cases R1 adds

Four new TypeScript cases, all on the F-D03 surface, taking the suite from **3 203** to **3 207**:

* `playground/tests/history-state.test.ts` — a successfully replaced document reports its **own** empty branch even though the
  session's lifetime chain reports `truncated true` and `retiredGroups 20`; a **refused** replacement leaves the current
  document's diagnostic state unchanged; the replacement document can be **truncated in its own right**, which then flips
  `documentTruncated`.
* `browser/tests/m15-d-lifecycle.test.ts` — the replacement document is bounded in its own right and a refused open keeps the
  current reading, with `documentTruncated === false` asserted inside the accepted **V-D-R-11** walk.

No inherited case was changed, weakened or reinterpreted, and the Chromium Playground suite's case count is **unchanged at 254**
— the F-D03 vocabulary is asserted at the session and Playground-host level, where the states can be driven deterministically,
rather than by adding a browser case that would duplicate them.

### 20.3 Gates at the R1 delivered head

See `WE-M1.5-D-R1-Completion.md` §7. In summary: **131 files / 3 207 cases**, the **254**-case Chromium Playground suite, **130**
.NET host cases, Playwright smoke and live Blazor interop at exit **0**, default-production isolation at exit **0** with
`/playground` not served, and the canonical engine bundle **byte-for-byte unchanged** at 424 678 bytes `fcf8b97c…`. The shared
browser artifact moves **260 213 → 260 723 bytes** and the Playground artifact **58 870 → 58 921 bytes**, both development-only
surfaces; **no timing threshold is added to CI**.

### 20.4 Governance of this reconciliation

This section records evidence; it does **not** accept **WE-M1.5-D-R1**, does **not** accept **WE-M1.5** as a milestone, and does
**not** authorize **WE-M1.6**. Nothing in the accepted history architecture, the retention allowances, the lifecycle behaviour or
the product owner's eight manual acceptance tests is changed by R1: what changed is the **integrity of the evidence** §19 pointed
at and the **consistency of one diagnostic**. **TD-72, TD-73 and TD-74 remain open and unchanged**, and the corrected stress-shape
evidence is a reason to keep **TD-74** open with a precise symptom rather than a reason to resolve it here. *(§21 supersedes
this section's reservation.)*

---

## 21. Formal architectural acceptance and milestone closure (2026-12-31)

**This plan is complete and accepted.** Every verification obligation it defines — the CP0 plan §§1–10 and the evidence
§§11–20 record against it — is satisfied, and **WE-M1.5 is closed** by `milestones/WE-M1.5-Acceptance.md` (revision 1.0) at
closure head `3733ee9638e06565f584684743811279240b93ca`, whose Linux CI run **206** (`53038313026`) is green on the first
attempt. The accepted baseline is **3 207 TypeScript cases across 131 files**, the **254**-case Chromium Playground suite,
**130** .NET host cases, Playwright smoke and live Blazor interop at exit **0**, default-production isolation at exit **0** with
`/playground` not served, and the canonical engine bundle **byte-for-byte unchanged** at **424 678 bytes**
`fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`.

**What the accepted verification record is.** Structure asserted at unit and engine level; behaviour driven through real
Chromium native events, keyboard and toolbar gestures; retention verified **at** and **past** the first binding allowance with
deterministic invariants re-checked after every relevant operation; committed machine-readable and human-readable measurement
evidence outside `WebEditor/`, with reproduction commands, environment, fixture identities, served-asset digests, effective
allowances, sample counts, distributions, retention accounting, heap corroboration labelled as corroboration, and limitations
named rather than omitted.

**Standing rules this closure leaves in force, unchanged.** **PF-4**: no machine-dependent timing threshold enters CI, and no
case asserts a duration. **F08**: a passing suite establishes correctness, never performance acceptability, which remains a
separate architectural and product-owner judgement. **PF-1**: figures are re-read from the repository, not copied. An
unmeasurable retained snapshot is never counted as zero, and an unavailable measurement is reported as **not measured** rather
than as a zero or a success.

**What acceptance does not change.** The retention allowances stay at **50 / 32 768 / 8 MiB** with ceilings **200 / 131 072 /
32 MiB**; **TD-72**, **TD-73** and **TD-74** remain **open and unchanged**; the corrected evidence is accepted as **measurement
evidence**, not as a production performance certification; and **no further verification, measurement or benchmark cycle is
authorized or initiated** — no `WE-M1.5-E`, no `WE-M1.5-D-R2`, and no re-run of any accepted case.

**Governance.** **WE-M1.5 is closed. WE-M1.6 is the next planned milestone and is not authorized for implementation by this
closure.** This section adds no test, no tool and no artifact; it records the disposition of the evidence §§11–20 already
published.
