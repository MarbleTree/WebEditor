# WE-M1.5 — History, undo and redo: implementation plan

**Status:** **proposed at 1.0; amended at 1.1 by the WE-M1.5-A review, which authorized and delivered WE-M1.5-A and
re-scoped WE-M1.5-B as the hybrid path; reconciled at 1.2 by the WE-M1.5-A-R1 correction, which re-sequences B, C and D
and puts the hybrid path on a deferred track of its own; reconciled at 1.3 by the WE-M1.5-A-R1 final targeted closure;
reconciled at 1.4 by the delivered WE-M1.5-B browser session integration; reconciled at 1.5 by the WE-M1.5-B-R1 integration
closure; reconciled at 1.7 by the delivered WE-M1.5-C keyboard and toolbar integration, which also closes the final point of
the R1 recovery lifecycle at WP0; reconciled at 1.8 by the WE-M1.5-C-R1 targeted architectural consistency correction, which
closes two ordering findings inside C's own review cycle.** §§0–8 are the CP0 plan unchanged. §9 records the
sequence as WE-M1.5-A left it and what that checkpoint actually did against it; §10 records the sequence as it now stands; §11
records the WE-M1.5-A-R1 final targeted closure, which adds no checkpoint and closes four criteria inside R1; **§12 records
WE-M1.5-B executing the browser integration scope §10 reassigned to it; §13 records WE-M1.5-B-R1, which adds no checkpoint either
and closes four findings inside B's own review cycle; §14 records the final consistency closure, which adds no checkpoint a
third time and closes three residual F04 items inside R1's; §15 records the delivered WE-M1.5-C keyboard and toolbar integration, which adds no checkpoint a fourth time and closes the
recovery lifecycle's final point inside this delivery; §16 records the WE-M1.5-C-R1 targeted architectural consistency
correction, which adds no checkpoint a fifth time and closes two findings inside C's review cycle; **§17 records the
delivered WE-M1.5-D final performance, history retention and verification checkpoint, which adds no checkpoint a sixth time
and closes the milestone's measurement and retention obligations inside D itself.** **§18 records the WE-M1.5-D-R1 targeted measurement and diagnostics correction, which adds no checkpoint a seventh time and closes three findings about the trustworthiness of D's evidence and the consistency of one diagnostic.** **§19 records the
formal architectural acceptance and milestone closure of WE-M1.5, which adds no checkpoint an eighth time, accepts every
checkpoint above, and closes the milestone.**
**Date:** 2026-12-31
**Revision:** 1.11 (1.0 was the WE-M1.5-CP0 proposal; 1.1 appends §9, the WE-M1.5-A amendment, and marks the amended
sequence at §1; 1.2 appends §10, the WE-M1.5-A-R1 reconciliation, and renumbers B/C/D to the approved sequence; 1.3 appends
§11, the WE-M1.5-A-R1 final targeted closure, and adds AC-R1-6…AC-R1-9; 1.4 appends §12, the WE-M1.5-B browser session
integration, and adds AC-B-I1…AC-B-I7; 1.5 appends §13, the WE-M1.5-B-R1 integration closure, and adds AC-B-R1-1…AC-B-R1-6;
1.6 appends §14, the WE-M1.5-B-R1 final consistency closure, and adds AC-B-R1-C01…AC-B-R1-C03; 1.7 appends §15, the WE-M1.5-C keyboard and
toolbar integration, and adds AC-C-01…AC-C-06; 1.8 appends §16, the WE-M1.5-C-R1 targeted architectural consistency correction,
and adds AC-CR1-01 and AC-CR1-02; 1.9 appends §17, the delivered WE-M1.5-D final performance, history retention and
verification checkpoint, reconciles D-1…D-5 against the delivered implementation, and adds AC-D-01…AC-D-05 as delivered; 1.10 appends §18, the WE-M1.5-D-R1 targeted measurement and diagnostics correction, and adds AC-DR1-01…AC-DR1-03;
1.11 appends §19, the formal architectural acceptance and milestone closure of WE-M1.5, and marks this plan **complete and
accepted**)
**Authority:** the accepted WE-M1.4 foundation at head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`, and the accepted
Playground foundation through **WE-M1.4-P.4.3** and **WE-M1.4-P.4.3-R1**, which WE-M1.5-CP0 formally accepts
(`milestones/WE-M1.4-P.4.3-Acceptance.md`).
**Depends on:** `WE-M1.5-Architecture.md` (the chosen architecture: hybrid snapshot-anchored transaction history),
`WE-M1.5-HistoryContract.md` (the rules H-00…H-59 and the allowance class), `WE-M1.5-VerificationPlan.md` (what each
checkpoint must prove).

## 0. What this plan is, and the exclusions it enforces

WE-M1.5 is **one capability**: undo and redo over transaction records, for one session's document. It is decomposed so
that the hard part — proving an undo restores the exact prior model, at a bounded cost — is finished and reviewed **before**
any browser code touches it.

**Exclusions that hold for every checkpoint below.** These are not deferrals to be quietly reversed inside a checkpoint;
each is a boundary the review must re-authorize if it wants the work done.

| Excluded | Where it belongs |
|---|---|
| Persistent history, on-disk journals, history across page reloads | A later milestone; not authorized by WE-M1.5 |
| Collaborative or concurrent history, CRDT transforms, merge of divergent histories | WE-M2 and beyond |
| DJSON schema change of any kind | Not required by this plan; the schema is not touched |
| IME corrections, composition handling, TD-72 | **TD-72 remains open and untouched**; no checkpoint resumes it |
| Performance optimization, incremental projection, document virtualization, TD-73 resolution | **TD-73 remains open**; its resolution is a separate directive that this plan must not obstruct (`WE-M1.5-Architecture.md` §8) |
| Production editor integration, Blazor/renderer work | WE-M1.6 |
| Paragraph alignment authoring | M2; it does not exist, so there is nothing to undo |
| Long-paragraph vertical navigation (TD-74) | Not touched. **TD-74 is registered deferred debt; no checkpoint here resolves it** |

## 1. Checkpoint sequence

> **Disposition (revision 1.1):** the sequence below is what CP0 proposed. The review authorized **WE-M1.5-A** as a
> bounded snapshot foundation and re-scoped **WE-M1.5-B** as the hybrid path rather than the next mandatory checkpoint.
> Read §9.1 before acting on this table.

| Checkpoint | Scope | Layer | Gate |
|---|---|---|---|
| **WE-M1.5-A** | History layer foundation: record kinds, ownership, retention allowances, cursor semantics, undo/redo **served by checkpoint snapshots**, refusal vocabulary. | Engine (`src/history/`) | Requires review acceptance of the architecture and contract. |
| **WE-M1.5-B** | Inverse record derivation, the **certification verdict**, payload bounding, chain bounding, checkpoint escalation. | Engine (`src/history/`, `src/transactions/`) | Requires A closed. |
| **WE-M1.5-C** | Browser session integration: coalescing, gesture boundaries, selection restoration, redo invalidation, undo/redo atomicity in the session. | Browser layer (`browser/src/`) | Requires B closed. |
| **WE-M1.5-D** | Playground affordance, bounded diagnostics, verification closure, performance record at the primary workload. | Playground + tooling | Requires C closed. |
| **WE-M1.5-R1** | **Reserved, not allocated.** A corrective is opened only if review or verification finds a defect in A–D. | — | — |

Each checkpoint is **implemented, verified and delivered for review separately**, following the WE-M1.4 and WE-M1.4-P
convention: implementation authority comes from a directive, acceptance comes from review, and a completion record never
claims acceptance for itself.

## 2. WE-M1.5-A — history layer foundation

### 2.1 Scope

Replace the `DEFERRED` stub at `src/history/index.ts` with the owned history layer, **serving undo and redo from
checkpoint snapshots only**. After A, undo is exact and unconditional; it is also memory-hungry, and that is expected and
temporary. A deliberately does not contain inverse derivation, certification or escalation — those are B, so A's correctness
proof is not entangled with B's cost work.

### 2.2 Work items

| # | Item |
|---|---|
| **A-1** | Record types: `HistoryEntry` (checkpoint kind), `HistoryEnvelope` (options), `HistoryResult` reusing the accepted `TransactionResult` status vocabulary, and the frozen selection record. All built to the accepted prove-before-read rule (AD-12). |
| **A-2** | `createHistory(sessionRef, allowances)` / `disposeHistory()`: one history per session, ownership proved on every operation (**H-03**), disposal terminal and idempotent (**H-04**). |
| **A-3** | The five allowances of `WE-M1.5-HistoryContract.md` §13, with defaults, ceilings and a resolver that walks an inventory the way the presentation allowances do. A development host may tighten; no host may loosen. |
| **A-4** | `undo()` / `redo()` over the cursor model, checkpoint-served, returning the accepted result shape (**H-08**) and the full `history.*` refusal vocabulary (§2.2 of the contract). |
| **A-5** | Retention and eviction: `maxHistoryEntries`, `maxHistoryCheckpoints`, `maxHistoryCheckpointNodes`, oldest-first eviction, **observable truncation** with `history.retired` (**H-42**, **H-43**, **H-43b**). |
| **A-6** | History diagnostics: entry count, checkpoint count, retained checkpoint node total, truncation state — bounded, inspectable, and not a second history (**H-44**). |
| **A-7** | Baseline and replacement behaviour: load establishes a baseline checkpoint; replacement retires and restarts (**H-51**, **H-52**). |

### 2.3 Acceptance criteria for A

| # | Criterion | How it is proved |
|---|---|---|
| **AC-A-1** | Undo and redo restore the **byte-identical** canonical serialization of the target state, always, for every command kind and for atomic multi-command transactions. | Deterministic engine cases comparing canonical bytes against the recorded target. |
| **AC-A-2** | Every refusal leaves document, selection, cursor, entries and diagnostics **exactly** as before. | Atomicity cases per refusal code, with a before/after canonical comparison. |
| **AC-A-3** | Retention budgets are enforced at defaults and at tightened values; eviction is oldest-first; truncation is observable and reports `history.retired`. | Retention cases driving real transactions past each budget, asserting counts and codes. |
| **AC-A-4** | No history state is reachable from the engine; the engine holds no stack. | Module surface review plus a case proving two histories over one engine are independent (**H-56**). |
| **AC-A-5** | No allowance may be loosened by a host; tightening is honoured. | Resolver cases per allowance. |
| **AC-A-6** | Disposal releases all retained records; a disposed history retains nothing and refuses with `history.disposed`. | Lifecycle cases, including repeated disposal and post-disposal attempts. |
| **AC-A-7** | The accepted transaction contracts are unchanged: `applyTransaction`'s shape, statuses, codes and mappings are byte-identical in behaviour. | The existing WE-M1.4 suites pass unmodified. |

### 2.4 What A must not do

No inverse derivation, no certification, no escalation, no browser code, no DOM reading, no Playground change, no
schema change, no timing assertion, no persistent storage.

## 3. WE-M1.5-B — inverse records, certification and escalation

### 3.1 Scope

Add the second entry kind and the rule that decides which kind an accepted transaction becomes. This is where the
architecture's memory claim is either earned or falsified.

### 3.2 Work items

| # | Item |
|---|---|
| **B-1** | Inverse record derivation for each of the seven command kinds, including the authored-id retention `mergeBlocks` and `splitBlock` require (**H-C05**). |
| **B-2** | The **certification verdict** published per transaction alongside the mapping (**H-11**…H-14): opaque-occurrence contact, identity re-creatability, prior mark and run state capture, byte-identity proof, payload bound, chain bound. |
| **B-3** | Chain replay execution against an anchor checkpoint, bounded by `maxHistoryDerivedChain`, subject to the accepted transaction budgets and atomicity. |
| **B-4** | Escalation: a negative verdict or an over-long chain produces a checkpoint entry instead. The escalation path **is** WE-M1.5-A's behaviour, so B adds no new restore mechanism. |
| **B-5** | `maxHistoryInversePayload` bounding, and the **checkpoint-infeasible** truncation path (**H-43**, **H-43b**). |
| **B-6** | A committed retention measurement tool for the primary workload (see `WE-M1.5-VerificationPlan.md` V-11), so the memory claims in `WE-M1.5-Architecture.md` §7 stop being session-local. |

### 3.3 Acceptance criteria for B

| # | Criterion | How it is proved |
|---|---|---|
| **AC-B-1** | For every entry kept as a transaction entry, the chain replay restores **byte-identical** canonical serialization of the target state. | Per-command-kind and per-combination cases comparing canonical bytes. |
| **AC-B-2** | The certification verdict is **never optimistic**: for each §H-12 condition, a fixture exists that makes it fail, and the entry escalates. | One negative case per condition, asserting the entry kind. |
| **AC-B-3** | Escalation is exercised, not theoretical: a run of mark-heavy and structural edits produces the predicted mix of entry kinds. | Sequence cases asserting entry-kind composition. |
| **AC-B-4** | Retained memory at the primary workload (30 000–60 000 characters, sparse prose **and** the run/mark-heavy 6 003-node shape) is within the §13 budgets at defaults, and is reported by the committed tool. | `node tools/measure-m1-5-retention.mjs`-class tool proving served-asset digests before measuring, publishing a report outside `WebEditor/`. **No duration threshold is asserted.** |
| **AC-B-5** | Chain depth is bounded: an undo never replays more than `maxHistoryDerivedChain` steps. | Depth cases at tightened allowance. |
| **AC-B-6** | A checkpoint-infeasible condition truncates and reports; it never refuses the user's forward edit. | Budget cases at a document larger than the whole node budget. |
| **AC-B-7** | A's correctness criteria still hold with B present, and the WE-M1.4 suites still pass unmodified. | Full engine suite. |

### 3.4 What B must not do

No browser code, no DOM reading, no coalescing policy (that is C's session decision), no schema change, no
projection or transaction-architecture change, and **no attempt to reduce TD-73**.

## 4. WE-M1.5-C — browser session integration

### 4.1 Scope

Make the session's gestures the history's entries: coalescing, boundaries, selection restoration, redo invalidation, and
undo/redo atomicity as the user experiences it.

### 4.2 Work items

| # | Item | Contract rule |
|---|---|---|
| **C-1** | Session owns a history created at document-establishment, disposed with the session (**H-01**…H-05). | §1 |
| **C-2** | Coalescing groups for continuous typing, with the open/close rules (**H-15**…H-20). | §4 |
| **C-3** | Gesture boundaries: format, paste, split and merge each close a group and produce their own entry; navigation and selection change produce none (**H-21**…H-23). | §5 |
| **C-4** | Selection capture at acceptance and restoration after undo/redo, validated against the restored model (**H-24**…H-29). | §6 |
| **C-5** | Redo invalidation on a new accepted edit only (**H-30**…H-34). | §7 |
| **C-6** | Refused and no-change transactions produce no entry and do not discard redo (**H-35**…H-39). | §8 |
| **C-7** | Session-level atomicity: a failed undo leaves document, selection, projection and history untouched (**H-46**…H-50). | §10 |
| **C-8** | Document load/replacement/disposal wiring (**H-51**…H-55) and per-session independence (**H-56**…H-59). | §11, §12 |
| **C-9** | The history allowance inventory is exposed through the session's existing envelope so a host can tighten it, and the history's retention state is reported in diagnostics. | §9 |

### 4.3 Acceptance criteria for C

| # | Criterion | How it is proved |
|---|---|---|
| **AC-C-1** | One undo press after continuous typing returns the whole coalesced run in a single step; a backspace-then-type sequence needs two presses. | Browser-layer deterministic cases driving the session's own dispatch path. |
| **AC-C-2** | Format, paste, split and merge are each their own undo unit, and typing before and after them is separate. | Per-gesture cases asserting entry-kind and entry-count sequences. |
| **AC-C-3** | Undo restores the exact caret or selection the user had, including affinity and range-vs-caret shape; a non-validating selection refuses rather than relocating. | Selection cases per gesture, plus a forced `history.selectionInvalid` case. |
| **AC-C-4** | A new edit discards redo; a refused keystroke, a navigation and a selection change do not. | Redo cases per trigger. |
| **AC-C-5** | A failed undo leaves the projection byte-identical and the selection unchanged, and the user can still undo the other way. | Atomicity cases with projection and canonical comparison. |
| **AC-C-6** | **No history state is read from the DOM.** The DOM is written to, never read from, by the history path. | A case in which the DOM is deliberately corrupted before an undo, asserting the restore is unaffected and the projection is rebuilt from the model. |
| **AC-C-7** | Two sessions on one page have independent histories, budgets and disposals. | Dual-host cases. |
| **AC-C-8** | Existing Playground and session behaviour is preserved: navigation, selection, clipboard, composition and refusal semantics are unchanged. | The accepted WE-M1.4-P suites pass unmodified. |

### 4.4 What C must not do

No Playground UI (that is D), no engine change beyond what B published, no IME handling change (**TD-72 untouched**),
no projection optimization, no persistence.

## 5. WE-M1.5-D — Playground affordance and closure

### 5.1 Scope

Expose undo and redo in the Playground, report history state honestly, close the verification plan, and record the
performance and memory posture at the primary workload.

### 5.2 Work items

| # | Item |
|---|---|
| **D-1** | Undo/redo controls in the Playground, with the availability states the contract defines: available, at-beginning (`history.noUndo`), trimmed (`history.retired`), disposed. |
| **D-2** | History state in the page's own diagnostics envelope: entry count, checkpoint count, retained node total, truncation state. |
| **D-3** | The verification plan's browser cases: typing coalescing, gesture boundaries, selection restoration, redo invalidation, atomicity, two-session independence. |
| **D-4** | A performance and retention record at the primary workload, produced by the committed tool, published **outside** `WebEditor/` (the `verification/WE-M1.5-*` convention, because `WebEditor/WebEditor.csproj` keeps default compile items enabled). |
| **D-5** | Milestone completion record, roadmap and migration-log reconciliation. |

### 5.3 Acceptance criteria for D

| # | Criterion | How it is proved |
|---|---|---|
| **AC-D-1** | The affordance reports the four availability states distinctly and never claims success for a `no-change` or a refusal. | Playground cases reading the page's own published state. |
| **AC-D-2** | History diagnostics are bounded by the reviewed allowances and cannot become a history themselves. | Retention cases on the diagnostics envelope. |
| **AC-D-3** | The end-to-end user experience matches the contract: type a paragraph, undo it in one press, redo it, format a range, undo the format, split, undo the split. | Scripted browser sequences with canonical and selection assertions. |
| **AC-D-4** | The retention and cost record is reproducible from the committed tool, which proves served-asset digests before measuring. **No timing threshold is asserted anywhere.** | Tool re-run; report committed outside `WebEditor/`. |
| **AC-D-5** | The inherited Playground suite is not regressed by WE-M1.5. | Suite comparison against the accepted inherited baseline. |

## 6. Acceptance criteria that apply to every checkpoint

| # | Rule |
|---|---|
| **AC-∀-1** | A completion record states **implemented and CI verified**, never *accepted*. Acceptance is a separate review act recorded in `migration-log-v2.md` and an `*-Acceptance.md` record. |
| **AC-∀-2** | No automated case asserts a duration threshold (plan **PF-4**), and no checkpoint may claim acceptability from the absence of a timing failure (**F08**). |
| **AC-∀-3** | Verification-only evidence lives outside `WebEditor/` and is LF-pinned where it is byte-verified. |
| **AC-∀-4** | Every new resource class is a reviewed allowance with a default and a ceiling; nothing is bounded by an unreviewed constant. |
| **AC-∀-5** | The accepted WE-M1.4 engine suites and the accepted WE-M1.4-P suites pass **unmodified** at every checkpoint. A checkpoint that needs them changed is changing an accepted contract and must say so explicitly. |
| **AC-∀-6** | No checkpoint reads the DOM as document state (**H-00**), and no checkpoint widens AD-P01 or AD-P07. |

## 7. Sequencing risk, stated honestly

| Risk | Where it bites | Mitigation in this plan |
|---|---|---|
| **The certification predicate is too conservative to be useful.** | B. If almost every entry escalates, WE-M1.5 degenerates into Approach A and the memory argument collapses. | **AC-B-3** requires escalation to be exercised *and* entry-kind composition to be reported; **AC-B-4** requires the memory figure at the primary workload. If the mix is bad, that is a finding for **WE-M1.5-R1**, not something to paper over. |
| **The predicate is optimistic and undo restores a different document.** | B, and it is the worst failure mode in the milestone. | **AC-B-1** compares canonical bytes, not rendered text; **AC-B-2** requires a negative fixture per condition. |
| **Coalescing changes what users see.** | C. | **AC-C-1** and **AC-C-8**: per-keystroke projection is unchanged, and the accepted suites pass unmodified. |
| **History becomes an accidental memory leak.** | A and C. | **AC-A-3**, **AC-A-6**, **AC-C-9**, **AC-D-2**: budgets, disposal, and reported retained totals. |
| **WE-M1.5 forecloses TD-73's fix.** | Architecture, not a checkpoint. | `WE-M1.5-Architecture.md` §8 states the obligations; **AC-∀-5** forbids a transaction- or projection-architecture change here, so the seam stays where the design expects it. |

## 8. Governance

**Nothing in this plan is authorized.** WE-M1.5-CP0 delivers it for review. The review's disposition decides whether
WE-M1.5-A is authorized at all, and whether the §13 allowance set is accepted as proposed or amended. **WE-M1.6 and M2
remain unauthorized. TD-72, TD-73 and TD-74 remain open, unchanged, and are not resolved by any checkpoint here.**

## 9. Amendment — the plan as WE-M1.5-A changed it

**Revision 1.1, 2026-12-26, on the WE-M1.5-A directive received against head `390158691f22ae4197310f85dd4efe06a47f04d2`
with authorization approved for implementation.** §§0–8 stand as proposed. This section records the sequence as it now
stands and what WE-M1.5-A actually did against it.

### 9.1 The sequence, amended

| Checkpoint | Status after the WE-M1.5-A review |
|---|---|
| **WE-M1.5-A** | **Authorized and delivered.** Bounded immutable snapshot history at `src/history/`, engine-level tests, and a committed retention measurement. Submitted for architectural review; acceptance is not claimed by this plan. |
| **WE-M1.5-B** | **Re-scoped, not authorized.** Inverse derivation, certification, chain replay and escalation are the **hybrid path**, now a documented future alternative. It is gated on the evidence A produces — specifically on whether the undo window A's node allowance gives on heavily formatted content turns out to be short enough to justify the hybrid's cost. B is not the next mandatory checkpoint. |
| **WE-M1.5-C** | Unchanged in scope (browser session integration, coalescing, gesture boundaries). **Now gated on A rather than on B**, because A already serves exact undo. |
| **WE-M1.5-D** | Unchanged in scope (Playground affordance, diagnostics, verification closure). |
| **WE-M1.5-R1** | Still reserved and unallocated. |

### 9.2 §2.2 work items, as delivered

| Planned item | Delivered as |
|---|---|
| **A-1** record types | `src/history/types.ts`: one entry kind (before/after snapshot identities plus before/after logical selections), frozen group summaries, activation records, retention accounting, and a history-specific status vocabulary rather than the accepted `TransactionResult` statuses — the deviation §17.5 of the contract records. Prove-before-read (AD-12) is honoured on every options and selection record. |
| **A-2** `createHistory` / disposal | `createHistory(options)` returns an **owned instance**; there is no session reference and no engine-side registry, so AC-A-4's "the engine holds no stack" is satisfied structurally rather than by inspection. `dispose()` is terminal and idempotent and reports how many snapshots it released. |
| **A-3** the five allowances | **Three** allowances (`maxHistoryUndoGroups`, `maxHistoryRetainedNodes`, `maxHistoryRetainedPayloadBytes`) with the defaults and ceilings the review named, resolved through a validator that refuses an out-of-ceiling override rather than clamping it. |
| **A-4** `undo()` / `redo()` | Delivered over two ordered branch arrays rather than a cursor between entries, with the same observable semantics, plus `activate()` as the ownership-safe restoration seam that mints a fresh activation and refuses a stale claim. |
| **A-5** retention and eviction | Delivered: oldest-first retirement across undo, redo and the pending group, unique-snapshot accounting, an oversized-entry path that severs the chain, and a published `truncated` flag. `history.retired` is not delivered as a code (contract §17.5). |
| **A-6** history diagnostics | `retention()` and `groups()` publish the counts; diagnostics are bounded per history. |
| **A-7** baseline and replacement | Delivered: `activate()` over a different document identity clears both branches; the same identity only refreshes the activation. |
| **A-8** (added by the review) | A bounded, deterministic **grouping policy** — `evaluateGrouping`, with an inactivity interval and a maximum group length, driven by a caller-supplied elapsed interval so the engine reads no clock (AD-10). Defined at A; browser grouping is C. |

### 9.3 §2.3 acceptance criteria, disposition

| Criterion | Disposition |
|---|---|
| **AC-A-1** byte-identical restore for every command kind and for atomic multi-command transactions | Met — canonical bytes are compared, for all seven command kinds and for multi-command transactions. |
| **AC-A-2** every refusal leaves everything as before | Met — including the selection-invalid and stale-activation paths. |
| **AC-A-3** budgets enforced, oldest-first, truncation observable | Met in amended form: observable through `truncated`, `retiredGroups` and `oversizedEntries` rather than through `history.retired`. |
| **AC-A-4** no history state reachable from the engine | Met structurally; cross-session isolation is tested. |
| **AC-A-5** tightening honoured, loosening refused | Met, including the ceiling refusal. |
| **AC-A-6** disposal releases everything | Met, including repeated disposal and post-disposal attempts. |
| **AC-A-7** accepted transaction contracts unchanged | Met — the WE-M1.4 and WE-M1.4-P suites pass **unmodified** (2 946 tests at baseline, all still green). |

The review added the criteria the delivered checkpoint is measured against: the twelve deterministic engine-level
properties and the reproducible memory measurement at 30 000 and 60 000 characters in both shapes, recorded in
`WE-M1.5-VerificationPlan.md` §4 and evidenced in `WE-M1.5-A-Completion.md`.

### 9.4 What WE-M1.5-A did **not** do

No inverse derivation, no certification, no chain replay, no escalation, no browser code, no DOM reading, no Playground
change, no schema change, no timing assertion, no persistent storage — §2.4 as written, and the delivered checkpoint
keeps it. **B-6's committed retention tool is delivered early at A** (`tools/measure-m1-5-snapshot-retention.mjs`), because
the review's decision to build A first makes that measurement A's evidence rather than B's.

### 9.5 Governance of this amendment

This section reconciles the plan with the delivered checkpoint; it authorizes nothing. **TD-72, TD-73 and TD-74 remain
open, unchanged, and are not resolved by any checkpoint here.**

## 10. Reconciliation — the sequence as WE-M1.5-A-R1 sets it

**Revision 1.2, 2026-12-27, on the WE-M1.5-A-R1 directive received against the WE-M1.5-A delivery with authorization
authorized.** The directive is explicit that this is a targeted correction checkpoint, not a redesign, and it supplies the
sequence below as the approved one. §§1–9 stand as written; where this section renumbers, it supersedes §9.1.

### 10.1 The approved sequence

| Checkpoint | Scope | Status |
|---|---|---|
| **WE-M1.5-CP0** | Architecture and planning. | **Complete.** |
| **WE-M1.5-A** | History engine foundation. | **Delivered** — submitted for architectural review, not self-declared accepted. |
| **WE-M1.5-A-R1** | Architectural correction: the retention invariant, snapshot activation and ownership, transaction and selection admission, grouping lifecycle. | **Authorized**, and delivered by this checkpoint; itself submitted for review without claiming acceptance. |
| **WE-M1.5-B** | Browser session integration. | **Pending.** |
| **WE-M1.5-C** | Keyboard and toolbar integration. | **Pending.** |
| **WE-M1.5-D** | Final verification and performance. | **Pending.** |
| **Hybrid history** | Inverse records, certification, replay chains, checkpoint escalation. | **Deferred** — a documented future alternative on its own track, not a mandatory dependency of B, C or D. |

**The inverse-transaction checkpoint is not retained as a mandatory dependency.** §9.1 re-scoped *WE-M1.5-B* to mean the
hybrid path; the approved sequence instead frees B, C and D for integration work and moves the hybrid machinery to a
named deferred track. Where §§3–5 of this plan describe B/C/D scopes, read them against the table above: the *work* they
describe still has to happen, but the browser integration that §4 planned as "C" is now **B**, its keyboard and toolbar
affordance is now **C**, and the closure and performance work §5 planned as "D" keeps its letter.

### 10.2 What WE-M1.5-A-R1 adds to the plan's acceptance criteria

| Criterion | Where it comes from | What it requires |
|---|---|---|
| **AC-R1-1** | Directive WP1 | All three allowances enforced across undo, redo and any retained pending group, with the figures published for the state each operation leaves behind; a failed payload measurement is never zero cost; an otherwise valid forward edit is never refused for retention reasons; truncation and unavailable history are observable. |
| **AC-R1-2** | Directive WP2 | Every successful undo and redo activates a **fresh engine-owned snapshot identity**; historical snapshots are preserved unmodified; historical selections are validated and re-bound to the newly activated snapshot; published activation records are immutable; recording, undo and redo all require a valid current activation guard. |
| **AC-R1-3** | Directive WP3 | Mappings verified through the existing `isOwnedMapping` API; transaction status, command count, origin identity and result identity verified; before/after selections validated against their corresponding snapshots **at record time**; retained selection data defensively copied and frozen; absent distinguished from invalid; invalid metadata cannot poison the chain or desynchronise it from an accepted edit. |
| **AC-R1-4** | Directive WP4 | Zero-net groups removed by canonical content equivalence; redo invalidation preserved when a real forward edit occurs; undo and redo never report success when content did not change; an explicit group-closing operation that mutates no document and records no entry; the bounded grouping policy preserved. |
| **AC-R1-5** | Directive WP5 | The listed regression coverage, plus a rerun of the retention measurement at 30 000 and 60 000 characters in both shapes, committed under `verification/WE-M1.5-A-R1/`, with **no machine-dependent performance threshold in CI**. |

### 10.3 What WE-M1.5-A-R1 did **not** do

No browser session integration, no Undo/Redo toolbar or keyboard bindings, no inverse transactions, no hybrid history,
no persistent history, no DJSON schema change, no deferred IME correction, no unrelated performance optimisation — and
all previously accepted WE-M1.4 behaviour is preserved, with the WE-M1.4 and WE-M1.4-P suites passing unmodified.

### 10.4 Governance of this reconciliation

This section reconciles the plan with the approved checkpoint sequence; it authorizes nothing and accepts nothing.
**TD-72, TD-73 and TD-74 remain open, unchanged, and are not resolved by any checkpoint here.**

## 11. Closure — the plan as the WE-M1.5-A-R1 final targeted closure leaves it

**Revision 1.3, 2026-12-28, on the WE-M1.5-A-R1 final closure directive received against the R1 delivery head
`d2dda8ce7c279d0a9a63a1dec289cdfe0e7a0938`.** The directive names four corrections and forbids another redesign, so **no
checkpoint is added**: the closure completes **WE-M1.5-A-R1**, and the §10.1 sequence table stands unchanged.

### 11.1 Two of the R1 criteria were only partly met at the first R1 head

| Criterion | Disposition after the closure |
|---|---|
| **AC-R1-2** | The activation-guard clause — "recording, undo and redo all require a valid current activation guard" — was met in the weaker form *enforced when supplied*. **C01 meets it as written**: the guard is mandatory, and missing / malformed, stale and cross-session guards are reported as three different outcomes. |
| **AC-R1-4** | The zero-net clause was met only at the explicit close. **C04 meets it as written**: every finalisation — automatic boundary, explicit close, and both restoration paths — drops a canonically equal group, so none can be parked in the redo branch or consume a user-visible undo step. |

### 11.2 What the closure adds

| Criterion | Where it comes from | What it requires |
|---|---|---|
| **AC-R1-6** (C01) | Closure C01 | `recordTransaction`, `undo` and `redo` each require a valid current activation guard; missing, null, malformed, stale and cross-session guards are refused with distinct outcomes; initialization through the authorized activation seam is preserved; existing history tests and callers are updated to the mandatory form. |
| **AC-R1-7** (C02) | Closure C02 | The complete retained selection is defensively copied and frozen — nested snapshot addresses, paths and path steps — using the engine's existing address construction mechanism; regression coverage uses caller-mutable addresses and proves that mutating the original cannot corrupt a retained selection. |
| **AC-R1-8** (C03) | Closure C03 | Effective model, wire and diagnostic constraints are preserved across restoration using the engine's existing constraint-ownership APIs; canonical equivalence and fresh snapshot identity are verified; undo/redo regression tests under tightened snapshot constraints confirm that subsequent transactions still respect them. |
| **AC-R1-9** (C04) | Closure C04 | Zero-net removal applies whenever an open group is finalised, including automatic boundaries; undo cannot park a zero-net group in the redo branch; zero-net groups consume no user-visible undo step; redo invalidation and retention reference accounting are preserved. |

### 11.3 What the closure did **not** do

No browser session integration, no Undo/Redo toolbar or keyboard bindings, no inverse transactions, no hybrid history,
no persistent history, no DJSON schema change, no deferred IME correction, no unrelated performance optimisation. The
allowances, the entry architecture and the public export surface are unchanged; the published engine bundle changes only
because the history layer is part of it, and `tools/verify-production-isolation.mjs` is re-pinned to that bundle rather than
the isolation claim being weakened.

### 11.4 Governance of this closure

This section reconciles; it authorizes nothing and accepts nothing. `adr/ADR-013` Amendment 3 and `WE-M1.5-HistoryContract.md`
§19 carry the normative form, and `milestones/WE-M1.5-A-R1-Completion.md` §9 records the delivery. **TD-72, TD-73 and TD-74
remain open, unchanged, and are not resolved by the closure.**

---

## 12. WE-M1.5-B — the browser session integration as delivered

**Revision 1.4, 2026-12-28, on the WE-M1.5-B directive received against the accepted head
`0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2`.** The directive's binding constraint is that the integration must introduce
**no second document state owner** and must **change no accepted transaction architecture**. §10.1's table stands; this
section records B moving from **Pending** to **Delivered**.

### 12.1 Which criteria B was measured against

The **`AC-B-1 … AC-B-7`** criteria in §3 are the *hybrid* criteria — canonical-bytes replay, certification verdicts, chain
depth, escalation. Under §10.1 those belong to the **deferred hybrid track** and are **not** WE-M1.5-B's criteria; B was
measured against the criteria its own directive supplied, recorded here as **`AC-B-I1 … AC-B-I7`** so the two sets never read
as one.

| Criterion | Where it comes from | What it requires | Delivered as |
|---|---|---|---|
| **AC-B-I1** | Directive WP1 | One history instance per editing session, initialized when a document is established, cleared on document replacement, disposed with its owning session, isolated across sessions, with hosts able to tighten the approved retention allowances. | `session.ts` constructor and `open()`; `dispose()`; out-of-range allowances refused, never clamped. |
| **AC-B-I2** | Directive WP2 | Recording integrated into the existing session dispatcher, with before/after selections, the current activation guard supplied, and the active snapshot and history activation synchronised; refused and no-change transactions must not invalidate redo; retention pressure must not discard a valid forward edit. | `recordHistory` at every dispatcher outcome site; `not-dispatched` outcome on the refusal path; the transaction result is decided by the engine alone. |
| **AC-B-I3** | Directive WP3 | The grouping table as specified — typing, Backspace and Delete coalesced; caret movement, mouse selection, formatting, paste/cut, split/merge as boundaries; document load resetting history — with the approved limits preserved and every keystroke still applying immediately. | `groupKindFor`, `closeHistoryGroup`, boundaries in `selectionCapture` and `selectionNavigate`. |
| **AC-B-I4** | Directive WP4 | Session-level undo and redo through the accepted history API, restoring the engine-owned snapshot, the logical selection and affinity, updating the active activation identity, rebuilding the projection from the canonical model, and reporting unavailable / refused / no-entry accurately, with no native browser undo history. | `undo()`, `redo()`, `restore()`, `historyRefusal()`. |
| **AC-B-I5** | Directive WP5 | Consistency across canonical state, active snapshot identity, history activation, logical selection, rendered projection and undo/redo availability, with a refused restoration leaving the session not partially updated. | One update sequence in `restore()`; §20.1 **H-71** is the normative form. |
| **AC-B-I6** | Directive WP6 | Deterministic browser-layer regression tests for the listed properties, with all previously accepted WE-M1.4 suites still green. | `browser/tests/m15-b-session-history.test.ts`, **37 cases**; **124 files / 3 122 tests** pass. |
| **AC-B-I7** | Directive scope exclusions | No toolbar or keyboard affordance, no hybrid or inverse history, no persistent history, no DJSON schema change, no TD-72/73/74 work. | Honoured; **no file under `src/` was modified**. |

### 12.2 What B actually changed

`browser/src/session.ts` carries the whole integration — the history instance, its activation, the recording seam, the group
boundaries, `undo` / `redo` / `historySummary` / `restore` / `dispose`. `browser/src/engine.ts` publishes `createHistory` on
the engine module surface and adds it to `ENGINE_CAPABILITIES`; `browser/src/index.ts` re-exports this layer's four history
records; `browser/src/codes.ts` adds five codes. **Eleven** inherited test files gain `createHistory` in their test-local
`ENGINE` literals — the harness matching the published module shape, with no assertion altered. **No file under `src/` was
touched**, which is why the pinned engine identity did not move and why `tools/verify-production-isolation.mjs` needed no
re-pin.

### 12.3 Decisions the plan did not anticipate

| Decision | Why it is recorded |
|---|---|
| A **cut** is grouped as `single`, not `deletion`. | It changes what one undo step covers, so it is a user-visible grouping choice rather than an implementation detail. Recorded in `milestones/WE-M1.5-B-Completion.md` §4. |
| A restoration whose **projection** step fails follows the contract's §3.3 posture rather than rolling the model back. | The model and the returned snapshot already agree; only the render failed. Silently reverting would contradict H-70. |
| `HistorySettings` publishes **partial** override records. | The accepted runtime resolves an unset allowance from the inherited family; requiring a host to restate all three to tighten one would be a worse interface than the plan implied. The engine still decides validity. |
| `HistorySummary` publishes this layer's own **group records**. | `HistoryGroupSummary` expresses openness only as `boundary === 'pending'`, so grouping would otherwise be unobservable at the browser layer. No retained snapshot is exposed. |
| A **refused** navigation does not close a group it did not perform. | Closing a boundary the user never crossed is itself a state change; the rule is H-69's second clause. |

### 12.4 What B did **not** do

No Undo/Redo toolbar button, keyboard shortcut or menu item — that is **WE-M1.5-C**. No hybrid or inverse-transaction history,
no persistent or collaborative history, no DJSON schema change, no incremental projection, no IME correction (**TD-72**), no
deferred performance optimisation (**TD-73**), and no long-paragraph navigation correction (**TD-74**). The engine's accepted
architecture, allowances and public surface are exactly as accepted.

### 12.5 Governance of this section

This section reconciles the plan with the delivered checkpoint. It records **WE-M1.5-A** and **WE-M1.5-A-R1 including its
final targeted closure** as **formally accepted** at head `0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2` on the authority of
`milestones/WE-M1.5-A-Acceptance.md`, which this delivery creates rather than deferring to a documentation-only checkpoint.
**WE-M1.5-B itself is submitted for architectural review and does not self-declare acceptance. TD-72, TD-73 and TD-74 remain
open and unchanged.**

## 13. WE-M1.5-B-R1 — the integration closure as delivered

**Revision 1.5, 2026-12-28, on the WE-M1.5-B-R1 directive received against the WE-M1.5-B delivery head
`1a804b37b5bed11607c2c42a109c8cd7e0c05f2e`.** Like the WE-M1.5-A-R1 closure at §11, this adds **no checkpoint**: it closes
four findings inside B's own review cycle, and the directive is explicit that the accepted history engine is not redesigned.
§10.1's sequence stands; B moves from *Delivered, submitted for review* to *Delivered, closure delivered, submitted again*.

### 13.1 The criteria R1 was measured against

| Criterion | Where it comes from | What it requires | Delivered as |
|---|---|---|---|
| **AC-B-R1-1** | Directive WP1 | Actual native keyboard navigation and actual native mouse selection close an open group; probe-driven and event-driven interactions share one boundary mechanism; self-generated events, unchanged captures and refused navigation close nothing; coalescing requires logical selection continuity. | `SelectionContext.caretBoundary`, `navigationMoved`, `captureAtBoundary` in `selection.ts`; `caretBoundary()` and the caret backstop in `session.ts`. |
| **AC-B-R1-2** | Directive WP2 | Undo and redo obey the session's editing authorization across the six named session states, and a refused operation preserves canonical state, selection, activation and both branches. | The ladder in `restore()`, ordered like the dispatcher's, with `refused` and `unavailable` kept distinct. |
| **AC-B-R1-3** | Directive WP3 | The historical selection and affinity are preserved, the native readback is consumed and reported, a stale selection is never reported as preserved, unavailable selection state is cleared explicitly, and no duplicate native write is issued where adoption already verified. | `adopt`'s verdict as the sole answer; `selectionStatus: 'unavailable'` with `selectionRestoreUnverified`; `selection.clearSelection()` on the failure path; the trailing re-write removed. |
| **AC-B-R1-4** | Directive WP4 | Snapshot and activation stay synchronized; nested or reentrant mutation is prevented; an unexpected recording failure is explicit and never silently continued; forward edits survive retention pressure; the safe suspended state is verified after a projection failure; the contract is reconciled with that posture. | `sessionUpdating` around both update sequences; `historyFault` with the guard withdrawn; `HistorySummary.fault`; §21.2 of the contract. |
| **AC-B-R1-5** | Directive WP5 | Targeted regression coverage for the nine named cases, all existing coverage retained, and **real Chromium** verification of the native event boundaries. | `browser/tests/m15-b-r1-session-history.test.ts` (**19 cases**) and `e2e/playground/browser-history-boundary.spec.ts` (**3 cases**). |
| **AC-B-R1-6** | Directive scope restrictions | No toolbar control, no keyboard shortcut, no history engine redesign, no hybrid history, no DJSON schema change, no deferred technical debt. | Honoured; **no file under `src/` was modified** and the engine artifact is byte-identical. |

### 13.2 What R1 actually changed

Two files, and both were already in B's own change set. `browser/src/selection.ts` gains the boundary seam — an optional
context callback, one exported predicate, and one capture variant that answers whether the caret moved — so the controller
that sees the native event is the layer that reports it. `browser/src/session.ts` gains the caret-continuity backstop, the
recording fault guard, the authorization ladder, the reentrancy flag, and the selection-verification corrections. **No file
under `src/` was touched**, so the pinned engine identity did not move and `tools/verify-production-isolation.mjs` needed no
re-pin.

### 13.3 Decisions this closure made, and one it refused to make

| Decision | Why it is recorded |
|---|---|
| The boundary seam **does not retire a toolbar command target**. | The accepted layer leaves a retained target in place across a keyboard navigation and lets it go stale by generation, which is what makes the next formatting request refuse through its own code (F-P3-07). Retiring it from the shared seam turned a *stale* report into an *absent* one and broke an inherited Chromium case. The probe path releases its target where the accepted code always has, beside the call rather than inside it. |
| A recording failure withdraws the activation guard rather than re-trying or ignoring. | Every other non-recording outcome is a typed answer the history gave. A throw is not an answer; it is the chain broken at a point this layer cannot name, and the canonical state has already been adopted. Withdrawing the guard makes every later record refuse through the accepted origin rule instead of splicing a gap. |
| `refused` and `unavailable` are kept apart on the history path. | A disabled editor does not have an empty history. Collapsing the two tells the host something it did not observe. |
| The suspended state after a projection failure is **verified**, not asserted. | H-71's guarantee and the approved post-adoption posture govern different failure points; §21.2 of the contract states the boundary, and the case asserts non-editable, no published selection, and a still-valid guard. |
| The IME implementation was not touched. | The directive forbids it, and the composition refusal needed no change to composition itself — only to what undo and redo do while one is in flight. |

### 13.4 What R1 did **not** do

No Undo/Redo toolbar button, keyboard shortcut or menu item — that stays **WE-M1.5-C**. No hybrid or inverse-transaction
history, no persistent history, no DJSON schema change, no incremental projection, no IME correction (**TD-72**), no deferred
performance optimisation (**TD-73**), and no long-paragraph navigation correction (**TD-74**). The history engine, its
allowances and its public surface are exactly as B left them.

### 13.5 Governance of this section

This section reconciles the plan with the delivered closure. It records **WE-M1.5-A** and **WE-M1.5-A-R1 including its final
targeted closure** as **formally accepted** at head `0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2`, and **WE-M1.5-B** as
**delivered and under review** at head `1a804b37b5bed11607c2c42a109c8cd7e0c05f2e`. **WE-M1.5-B-R1 is submitted for
architectural review and does not self-declare acceptance. TD-72, TD-73 and TD-74 remain open and unchanged.**

## 14. WE-M1.5-B-R1 — the final consistency closure

**Revision 1.6, 2026-12-28, on the Final Consistency Closure directive received against the R1 delivery head
`2f0df724ffa2b396eb919eb102d3369488540cd9`.** §13 stands and is not reopened: the review that produced this closure **approved
AC-B-R1-1, AC-B-R1-2 and AC-B-R1-3** as delivered, and found AC-B-R1-4 true of the mechanism it introduced but not yet of that
mechanism's lifecycle. The closure adds **no checkpoint** — the third time in this milestone that a closure has stayed inside
its own review cycle — and the only implementation file it touches is `browser/src/session.ts`.

### 14.1 The criteria the closure was measured against

| Criterion | Requirement | Where it is held |
|---|---|---|
| **AC-B-R1-C01** | An unexpected typed recording refusal following an applied transaction is a history consistency fault, not only a thrown exception; the invalid activation is withdrawn and no undo or redo runs against an outdated chain; the accepted canonical edit and the approved oversized-entry and retention-pressure behaviour are preserved; a broken seam is not asked again; the fault clears on a verified document establishment; availability reports the actual fault state. | `recordHistory`'s classification of the engine's answer and its fault short-circuit; `historyFault` withdrawing `historyActivation`; `HistorySummary.available`; `restore()`'s `unavailable` rung naming the fault; `openLocked`'s verified-activation branch. |
| **AC-B-R1-C02** | The reentrancy policy extends to document replacement, disposal and the other public operations that could invalidate an in-progress update; authorized internal projection and recovery survive it; a throwing painter leaves canonical state and activation consistent; no later operation runs on an incomplete update; no inverse transaction or rollback mapping is fabricated. | The guard checked by `open`, `render`, `setEditing`, `dispose` and `setProjectionPainter`, and **owned** by the first four around their `*Locked` bodies; `paintProjection` containing every hand-off; `restoreLocked` publishing the activation before it paints. |
| **AC-B-R1-C03** | The accepted canonical state survives a post-adoption projection failure; the displayed DOM surface cannot remain editable while the session reports editing suspended; unavailable selections and stale coordinate authority are explicitly retired; the activation for the canonical state is preserved; the projection-failure case injects the fault at the presentation boundary with a genuine coherent history result; recovery needs no obsolete history state. | `suspendEditing` clearing the selection and releasing the caret hint, preferred coordinate and line geometry; `retireDisplayedEditing` taking `contenteditable` off the root the page is showing; `projectionSuspension` distinguishing a liftable suspension; the C03 case's tightened `maxProjectedNodes` against a real mark. |

### 14.2 What the closure actually changed

| Change | Shape |
|---|---|
| Fault classification | `recordHistory` now distinguishes the accepted engine's ordinary non-recording answers (`no-change`, `not-applied`) and its approved unretainable entry (`history.entryOversized`) from a refusal of a transaction this layer already applied, and raises the fault for the latter as it already did for a throw. |
| Fault short-circuit | While a fault stands, the recording seam is not called again: the outcome is produced from the fault state alone. |
| Availability as a published field | `HistorySummary` gained `available`, so a host reads the fault state rather than inferring it from an activation that may be stale. |
| Guard ownership | The public wrappers that *establish* an update (`open`, `render`, `setEditing`, `dispose`) now hold the guard themselves, so a host callback cannot replace the document or release the session mid-handover; `setProjectionPainter` only checks it. |
| Painter containment | `paintProjection` replaced five bare painter calls; it records the failure, publishes the root only on success, and returns a verdict the caller can act on. |
| Presentation-failure outcomes | `dispatchTransaction` and `restoreLocked` gained a branch for a projection this layer could not present: canonical stands, history is recorded, the selection is retired, editing enters the safe state, and the outcome reports `projectionFailed` with the live projection identity. |
| Safe-state enforcement | `suspendEditing` now clears the published selection, releases the coordinate authority and re-projects, and `retireDisplayedEditing` strips the editing attribute from the root the page is still showing. |
| Recovery | `recoverProjection` treats a painter throw as a failed recovery, and lifts `editingSuspended` only when the suspension was established by a projection failure. |

### 14.3 Decisions the closure made, and one it refused to make

* **The fault is classified from the engine's answer, not from the exception type.** The accepted engine already publishes
  ordinary non-recording reasons; treating them as faults would have turned approved behaviour (oversized entries, retention
  pressure) into a broken chain.
* **The guard is owned by the operations that establish an update, and only checked by the ones that observe it.** A painter
  change is not an update, and taking the guard there would have blocked the host's legitimate recovery sequence.
* **A projection-established suspension is liftable; a host- or composition-established one is not.** Refusing to distinguish
  them would have let the session's own recovery overrule a host that deliberately suspended editing.
* **The C03 case was rewritten rather than extended.** The directive asked for fault injection at the presentation boundary with
  a genuine coherent history result; the inherited case faked the result at the history seam, so the case now drives a real mark
  through a real recording into a renderer refusal.
* **It refused to fabricate an inverse transaction or a rollback mapping**, and refused to restore an obsolete history state as
  the price of a projection failure — the accepted post-adoption posture, now enforced on the page rather than only reported.

### 14.4 What the closure did **not** do

No history engine redesign and no file under `src/`; no new architectural checkpoint; no Undo/Redo toolbar control or keyboard
binding (**WE-M1.5-C** remains pending on this closure's acceptance); no inverse or hybrid history; no DJSON schema change; no
IME change; **TD-72**, **TD-73** and **TD-74** unchanged; and no weakening of the approved **F01–F03** work packages.

### 14.5 Governance of this section

This section reconciles the plan with the delivered closure. **WE-M1.5-A** and **WE-M1.5-A-R1 including its final targeted
closure** remain **formally accepted**; **WE-M1.5-B** remains **delivered with its closure delivered**; and **WE-M1.5-B-R1 with
its final consistency closure is submitted for architectural review and does not self-declare acceptance.** **WE-M1.5-C** may
not be started until that review accepts it. **TD-72, TD-73 and TD-74 remain open and unchanged.**
---

## §15. WE-M1.5-C — the keyboard and toolbar integration

**Delivered 2026-12-29 against the WE-M1.5-B-R1 final consistency closure head `a043dc8d7d8014180fb09cea5cb2207e50b1d892`,
and submitted for architectural review with acceptance not claimed.** §10 predicted this checkpoint: the history engine was
accepted, the session owned it, and nothing a person could reach it with existed. This checkpoint adds **no new architectural
mechanism** — it makes the accepted mechanism reachable, and it first closes the one lifecycle point §14 left open.

### 15.1 Criteria this checkpoint claims

| Criterion | What it requires | Where it is met |
|---|---|---|
| **AC-C-01** | The recovery lifecycle's final point is closed: a recovery attempt that fails changes nothing, and one that succeeds synchronizes editing authorization, actual DOM editability, coordinate authority and history activation, preserving the accepted document and both branches. | `session.setEditingLocked` lifts the suspension only after a successful reconstruction; `SuspensionOrigin` decides whether the automatic path may lift it; `retireDisplayedEditing` on a refused attempt; the C03 group's three new cases. |
| **AC-C-02** | Undo and redo are editor-owned intents on the supported keys, routed through the session's own `undo`/`redo`, with the browser's document history never mutating the projection, one dispatch per gesture, and unrelated keys outside the owning editor untouched. | `intents.ts` keydown and `beforeinput` rows; `editing.ts runHistoryIntent` and the `historyRestore` seam; the bounded generation-qualified intent slot. |
| **AC-C-03** | The Playground carries Undo and Redo together near the beginning of the existing toolbar, with icons, accessible names and tooltips naming the shortcuts, driving the same two operations the shortcuts do, and no separate history panel. | `Components/PlaygroundPanel.razor`; `host.undo()`/`host.redo()`; `UndoAsync`/`RedoAsync` through the existing command path. |
| **AC-C-04** | Control state comes from the session's own history-and-authorization read and is re-published on every occasion the directive lists, with no second stack in the host and no no-entry, no-change or refused operation reported as a restoration. | `session.historyAvailability()`, `setHistoryObserver`, `notifyHistory` at every occasion; `host.bindHistoryControls` and `applyHistoryAvailability`; `historyOutcome` builds `HistoryReport`. |
| **AC-C-05** | The affordance is verified in real Chromium across the sixteen named workflows, with the inherited evidence re-executed unmodified. | `e2e/playground/history.spec.ts` (16); `browser/tests/m15-c-history-intents.test.ts` (11); the extended C03 group (3); **127 files / 3 167 cases**, **249** Chromium cases, **130** .NET cases. |
| **AC-C-06** | The exclusions hold: no engine change, no inverse or hybrid history, no persistent history, no DJSON schema change, no IME change, no unrelated toolbar redesign, no incremental projection, and TD-72, TD-73 and TD-74 unchanged. | No file under `WebEditor/EditorEngine/src/`; the engine bundle byte-identical at **424 678 bytes**; the debt register not edited. |

### 15.2 What changed

| Area | Change |
|---|---|
| Suspension lifecycle | `SuspensionOrigin = 'projection' — 'host'` replaces the `projectionSuspension` boolean; `suspendEditing(reason, origin = 'host')` records the origin once and never rewrites it under an existing suspension. |
| Recovery attempt | `setEditingLocked(true)` sets `editing = true` only, and lifts the suspension after `renderer.render()` succeeds; a refusal while suspended retires the displayed editing attribute and returns `false`. |
| Automatic recovery | `recoverProjection()` lifts only a `'projection'`-origin suspension, and retires the displayed surface on both of its failure paths. |
| Intent table | The keydown history row and the `historyUndo`/`historyRedo` rows move from `refused` to `supported`, keeping their `history` owner; `shiftKey` decides the direction and Alt stays refused. |
| Editing host | `runHistoryIntent` with the ownership gate first, cancellation before restoration, the `historyRestore` seam into `session.undo`/`redo`, and the new `historyIntents` counter beside `duplicatesSuppressed` and `historyRefusals`. |
| Session availability | `historyAvailability()` splitting `historyAvailable` from `authorized` with group counts and a `reason`; `setHistoryObserver`/`notifyHistory` at every occasion the directive lists. |
| Playground host | `bindHistoryControls`, `applyHistoryAvailability` writing only `disabled`, `undo`/`redo` and the bounded `HistoryReport`. |
| Blazor page | The `History` group with the two controls replacing the "Future" placeholders, and `.we-playground-history[disabled]` styling. |

### 15.3 Decisions this checkpoint made, and one it refused to make

* **A recovery attempt is not a recovery.** The suspension is state about the projection, so it is lifted by evidence
  that a projection exists, not by a request for one.
* **Origin rather than a flag**, because the question a suspension has to answer is not "how did we get here" but "who may
  leave", and the automatic path must not overrule a host that suspended editing deliberately.
* **The intent rows changed support rather than ownership**, which is what keeps the editing and navigation handlers from
  ever claiming a history gesture and keeps an orphan native history event refused.
* **`disabled` is written by the browser layer and never bound in the Razor**, because a component re-render would restore
  an attribute the session had taken away.
* **`historyAvailable` and `authorized` stay separate** in the availability read, so "nothing to undo" cannot be confused
  with "not permitted right now".
* **It refused to keep a second undo/redo stack** in the toolbar or the Playground host, refused to report a refused
  restoration as a restoration, and refused to intercept a history key this editor does not own.

### 15.4 What this checkpoint did **not** do

No history engine redesign and no file under `WebEditor/EditorEngine/src/`; no inverse or hybrid transaction history; no
persistent history; no DJSON schema change; no IME implementation change; no unrelated toolbar redesign; no incremental
projection optimization; no long-paragraph navigation correction; no deferred performance or retention work, which remains
**WE-M1.5-D**; and no new architectural checkpoint.

### 15.5 Governance of this section

This section reconciles the plan with the delivered checkpoint. **WE-M1.5-A** and **WE-M1.5-A-R1 including its final targeted
closure** remain **formally accepted**; **WE-M1.5-B** remains **delivered with its closure delivered**; and **WE-M1.5-B-R1
with its final consistency closure and this delivery's WP0 recovery closure is submitted for architectural review**.
**WE-M1.5-C is submitted for architectural review and does not self-declare acceptance**, and **WE-M1.5-D** remains
unauthorized. **TD-72, TD-73 and TD-74 remain open and unchanged.**

---

## §16. WE-M1.5-C-R1 — the targeted architectural consistency correction

**Delivered 2026-12-29 against the conditionally accepted WE-M1.5-C delivery head `967fe9ebee29607d4b8f696d83e5cf04c13259b4`,
and submitted for architectural review with acceptance not claimed.** The review accepted the undo/redo architecture, the
toolbar integration, the history authority and the browser verification, and found two localised points where the affordance
layer did not hold an invariant it had already established elsewhere. This checkpoint adds **no checkpoint of its own** — a
fifth time the sequence has closed findings inside an existing review cycle — and it changes no mechanism.

### 16.1 Criteria this correction claims

| Criterion | What it requires | Where it is met |
|---|---|---|
| **AC-CR1-01** (F-C01, P1) | Automatic projection recovery presents the editing host it authorizes: the editing attribute is established on the replacement root before the projection observer is attached, a failed reconstruction or presentation re-enters the suspended non-editable state, host-origin suspension and an explicitly read-only session are preserved, snapshot identity and history activation are unchanged, and the availability the control reads reflects the completed outcome. | `session.recoverProjection` — the `'projection'`-origin lift moved ahead of `applyEditingHost`/`bridge.attach`/`paintProjection`, mirroring `setEditingLocked`; `suspendEditing('the projection painter failed', 'projection')` plus `retireDisplayedEditing()` and `notifyHistory()` on the paint-failure path; `browser/tests/m15-c-r1-recovery.test.ts` (6 cases, V-CR1-01…V-CR1-06). |
| **AC-CR1-02** (F-C02, P2) | Event ownership is established before either history rung may cancel, refuse or dispatch, so foreign supported and unsupported shortcuts are untouched and no other editor's history is modified, with the composition and duplicate-event protections unchanged. | `editing.onKeyDown` — the `nodeOwnership(event.target) === 'foreign'` gate hoisted to the top of the `history` branch, ahead of the supported/unsupported split, with the gate inside `runHistoryIntent` retained as defence in depth; four cases in `browser/tests/m15-c-history-intents.test.ts` (V-CR1-07…V-CR1-10). |

### 16.2 What changed

| Area | Change |
|---|---|
| Automatic recovery ordering | `recoverProjection()` lifts a `'projection'`-origin suspension **before** the replacement root is made an editing host, attached and painted, so the attribute is written on the off-page root and the observer never records it as a native mutation. |
| Paint-failure path | The painter failure now re-enters the safe state through `suspendEditing(…, 'projection')` — which is only effective because the lift has already happened — retires the displayed editing attribute, and publishes the availability. |
| History keydown | The ownership gate moves from inside `runHistoryIntent` to the head of the history branch in `onKeyDown`, so it precedes the unsupported rung as well as the supported one. |
| Test rig | `m15-c-history-intents.test.ts` answers `nodeOwnership` per node so a second `EditingHost` can coexist in one document, and disposes every attached host after each case. |
| Nothing else | No change to `setEditingLocked`, the intent table, the availability read, the Playground host, the Razor page, or any file under `WebEditor/EditorEngine/src/`. |

### 16.3 Decisions this correction made

* **The lift precedes presentation, not the other way round**, because the projection observer watches the published root
  including its own attributes: an attribute written after `bridge.attach` would be recorded as an unexpected native mutation
  and would invalidate the generation the recovery had just established.
* **The failure path re-enters rather than merely reporting**, because `retireDisplayedEditing()` is conditional on not being
  suspended; lifting first is what makes the re-entry real instead of inert.
* **`this.editing` is not part of the lift**, which is what keeps an explicitly read-only session read-only through recovery
  while still letting recovery lift a suspension this layer's own projection failure established.
* **One gate above both rungs rather than a gate in each**, because the finding was that the two rungs disagreed; the gate
  inside `runHistoryIntent` is kept as defence in depth rather than duplicated into a third place.
* **The counter relocation is recorded, not hidden**: a foreign unsupported shortcut now produces `ownershipRefusals + 1`
  instead of `historyRefusals + 1` and an observer publication, and the inherited foreign-supported expectation is unchanged.

### 16.4 What this correction did **not** do

No new history architecture; no canonical-engine modification (the published bundle is byte-for-byte unchanged); no history
persistence or serialization; no additional editing feature; no projection optimization; no IME correction; no WE-M1.5-D
implementation; no change to the accepted toolbar layout or availability read; and no new architectural checkpoint.

### 16.5 Governance of this section

This section reconciles the plan with the delivered correction. **WE-M1.5-A** and **WE-M1.5-A-R1 including its final targeted
closure** remain **formally accepted**; **WE-M1.5-B** remains **delivered with its closure delivered**; **WE-M1.5-B-R1** with
its final consistency closure and the **WE-M1.5-C** WP0 recovery closure remains **submitted for architectural review**; and
**WE-M1.5-C-R1 is submitted for architectural review, with formal acceptance of WE-M1.5-C explicitly not recorded here** and
product-owner manual acceptance still to be re-run against this head. **WE-M1.5-D** remains unauthorized. **TD-72, TD-73 and
TD-74 remain open and unchanged.**

---

## §17. WE-M1.5-D — the final performance, history retention and verification checkpoint as delivered

**Revision 1.9, 2026-12-31, on the WE-M1.5-D directive received (revision 1.0, *approved for implementation*) against the
reviewed head `ef73c29fbfe32fd1efd3c0ca3676f8f968932063`.** §§0–16 stand as written; the WP0 acceptance entry records that
**WE-M1.5-B/R1** and **WE-M1.5-C/R1** are now **formally accepted**, so the sentence above about D being unauthorized is the
state at §16's revision and is not edited retroactively. **D is authorized by its own directive.**

### 17.1 Scope as delivered

D is a **verification and measurement** checkpoint. It exposes one new surface — a bounded `history-state` diagnostic on the
Playground host and panel — and spends the rest of its work on evidence: retention and lifecycle suites, five real-Chromium
diagnostics cases, two committed measurement tools and the reports they publish. **It optimises nothing and implements no
feature.**

### 17.2 D-1…D-5 reconciled against the delivered implementation

| Item | §5.2 as proposed | As delivered |
|---|---|---|
| **D-1** | Undo/redo controls with the availability states the contract defines | **Already delivered and accepted at WE-M1.5-C** — the controls, the availability read and the sixteen real-Chromium workflows are inherited accepted evidence. D does not re-build them; it re-executes them inside its own gate (**254 passed**) and adds the availability **read** to the diagnostics envelope |
| **D-2** | History state in the page's own diagnostics envelope: entry count, **checkpoint count**, retained node total, truncation state | Delivered as `historyState()` in `playground/src/host.ts` with a `history-state` command kind in `playground/src/index.ts` and a page control in `PlaygroundPanel.razor`. **The amended contract has no checkpoints** — checkpoint escalation is deferred — so the envelope publishes **unique retained snapshots** and **unmeasurable snapshots** in their place, plus undo/redo group counts, entries, retained nodes, retained payload bytes, retired groups, oversized entries, zero-net groups removed, the truncation flags, the three effective allowances and `responseBytes` |
| **D-3** | The verification plan's browser cases | Delivered as `e2e/playground/history-diagnostics.spec.ts` (**five** cases) for the diagnostics and retention requirements, with the gesture, selection, atomicity and two-session cases **reused from the accepted WE-M1.5-C suite rather than duplicated** |
| **D-4** | A performance and retention record from the committed tool, published outside `WebEditor/` | Delivered as `tools/m1-5-d-fixtures.mjs` (shared five-workload fixtures), `tools/measure-m1-5-d-workloads.mjs` (engine and history layer) and `tools/measure-m1-5-d-browser.mjs` (end-to-end presentation), with six evidence files under `verification/WE-M1.5-D/` |
| **D-5** | Milestone completion record, roadmap and migration-log reconciliation | Delivered as `milestones/WE-M1.5-D-Completion.md`, this §17, `WE-M1.5-VerificationPlan.md` §19, `ROADMAP.md` **1.75** and `migration-log-v2.md` **1.89** |

### 17.3 Acceptance criteria as delivered

| # | Criterion | How it was proved |
|---|---|---|
| **AC-D-1** | The affordance reports the availability states distinctly and never claims success for a `no-change` or a refusal | Six states distinguished in `playground/tests/history-state.test.ts` and read from the page's own published state in the Chromium suite; refusals published as refusals |
| **AC-D-2** | History diagnostics are bounded by the reviewed allowances and cannot become a history themselves | A fixed scalar key set with no arrays and no identifiers, asserted at an empty, a mid-sized and a truncated history; `responseBytes` 626–680 B regardless of history size (**AD-P07** applied to D's own surface) |
| **AC-D-3** | The end-to-end user experience matches the contract | **Inherited accepted evidence** — WE-M1.5-C's sixteen workflows — re-run green inside D's 254-case gate, plus the browser tool's undo/redo cycles through the controls |
| **AC-D-4** | The retention and cost record is reproducible from the committed tool, which proves served-asset digests before measuring; **no timing threshold is asserted anywhere** | Both tools prove each served asset's SHA-256 against disk before measuring, follow the accepted **TD-71** host lifecycle rules, and publish reproduction commands, environment, fixture identities, allowances, sample counts, distributions and limitations; **no duration is compared against anything** |
| **AC-D-5** | The inherited Playground suite is not regressed | **254 passed** — every inherited case green; the count moves 249 → 254 by **addition**, with no inherited case changed, weakened or reinterpreted |

### 17.4 What D did **not** do

No hybrid or inverse-transaction history, no certification, no replay chains, no checkpoint escalation, no history persistence
or serialization, no collaborative history, no word-level undo grouping, no DJSON schema change, no incremental projection, no
document virtualization, no IME correction, no long-paragraph navigation correction, no production editor integration, no
WE-M1.6 or M2 functionality, and **no new architectural checkpoint**. **No allowance value was changed** — 50 / 32 768 / 8 MiB
defaults and 200 / 131 072 / 32 MiB ceilings are verified as they stand — and **no artificial document-size limit was introduced**.
**No file under `WebEditor/EditorEngine/src/` was modified**, so the canonical engine bundle is byte-for-byte unchanged and the
isolation gate was re-run rather than re-pinned. **TD-72, TD-73 and TD-74 remain open and unchanged.**

### 17.5 Governance of this section

**WE-M1.5-D is implemented and submitted for architectural review.** This section does not accept D, does not accept **WE-M1.5**
as a milestone, and does not authorize **WE-M1.6**. The measurements produced three material findings — the allowances bound
the history layer's **accounting** rather than the heap; the **node allowance binds well below the group allowance** in
formatting-heavy documents; and the 4 000-run stress shape cannot be edited through the browser layer at all — and each is
**recorded with a recommendation for a separately authorized correction**, not corrected inside D. **No claim of acceptable
performance is made**: the figures describe what the architecture costs, and acceptability remains a separate architectural and
product-owner judgement.

---

## §18. WE-M1.5-D-R1 — the targeted measurement and diagnostics correction

**Revision 1.10, 2026-12-31, on the WE-M1.5-D-R1 directive received (*approved for implementation*) against the reviewed
head `cdeb7a2b2f0aa63aae64078e768f50c3bae3aa02`, with D's implementation revision `f76f94e464016755234c28cf94e7087ed96f80df`
conditionally accepted.** §§0–17 stand as written and are not edited retroactively. **R1 adds no checkpoint a seventh time**:
it closes three localized findings inside D's own review cycle, and all three concern **evidence integrity and diagnostic
consistency** rather than the accepted history architecture, its allowances or its lifecycle behaviour.

### 18.1 The findings and where each was closed

| # | Finding | Where closed | What changed |
|---|---|---|---|
| **F-D01** | Measurement outcome integrity: a distribution could be built from samples that refused, answered empty-history or changed nothing — the formatted 60 000-character workload's undo row mixed seven successes with eighteen empty-history answers and reported a zero-millisecond median | `tools/measure-m1-5-d-workloads.mjs`, `tools/measure-m1-5-d-browser.mjs` | Every stage prepares a valid operation **outside** the timed region, proves the operation performed what the stage names, and publishes attempted / confirmed / refused / no-entry / no-change counts beside the distribution. The engine tool now reports `attempted 25 \| restored 25 \| other outcomes none` for undo and redo in all five workloads; the browser tool proves each typed character, each closed group boundary, each canonical mark change, each before-and-after paragraph count, and each restoration generation advance, and excludes guard expiries from every latency figure |
| **F-D02** | The browser retention walk stopped at 90 % of an allowance, so the post-boundary behaviour D claimed to verify was never actually reached | `tools/measure-m1-5-d-browser.mjs` | The premature completion condition is removed. Each editable workload walks from a **fresh history baseline** to the **first allowance that actually binds** and **20 groups past it** — 70 / 68 / 43 / 31 groups, binding at group 51 / 48 / 23 / 11 — checks all three allowances after every group (**0 outside**), distinguishes *allowance reached* from *history record declined* from *forward transaction refused*, and reads undo and redo after the boundary (both `restored`) |
| **F-D03** | `historyState()` derived its trimmed state from the history instance's **lifetime** truncation flag, so a successfully replaced document could be reported as truncated although it had never been evicted | `browser/src/session.ts`, `playground/src/host.ts` | The session keeps a per-document baseline of the lifetime retirement counters, rebased only when a document actually replaces the current one, and publishes `documentTruncated` beside the cumulative `truncated` / `retiredGroups` / `oversizedEntries`; the Playground's `trimmed` rung reads the document flag. A refused replacement leaves the current document's diagnostic state untouched |

### 18.2 Acceptance criteria as delivered

| # | Criterion | How it is proved |
|---|---|---|
| **AC-DR1-01** | A published distribution describes only operations that were confirmed to have happened, and every other outcome is counted beside it | The regenerated rows in `verification/WE-M1.5-D/workloads.md` and `browser.md`: outcome counts beside every stage, `not measured` rather than zero where a stage was never reached, and `single successful sample, not a distribution` where a stage could only be driven once |
| **AC-DR1-02** | Retention is verified **at** and **past** the first binding allowance in the live browser, not short of it | The four editable workloads' walk rows in `verification/WE-M1.5-D/browser.md`: binding group, charges at the binding, charges after the walk, groups accepted past the binding, per-group allowance checks, and post-boundary undo and redo |
| **AC-DR1-03** | A newly opened or successfully replaced document reports its **own** empty history, and lifetime truncation stays distinguishable from it | `playground/tests/history-state.test.ts` (three new cases: replacement after truncation, refused replacement, truncation of the replacement) and `browser/tests/m15-d-lifecycle.test.ts` (the replacement's own bounded branch), with the browser evidence publishing `truncated true (lifetime)` beside `documentTruncated false` |

### 18.3 What R1 did **not** do

No hybrid or inverse-transaction history, no change to any retention allowance, no projection optimization or virtualization,
no word-level undo, no IME correction, no long-paragraph navigation correction, no production editor integration, no
WE-M1.6 functionality, and **no new checkpoint**. **No file under `WebEditor/EditorEngine/src/` was modified**, so the canonical
engine bundle remains byte-for-byte unchanged at 424 678 bytes `fcf8b97c…`; the correction is confined to the browser session's
own diagnostic state, the Playground's read of it, and the two committed measurement tools. **TD-72, TD-73 and TD-74 remain
open**, and the stress shape's refusal is now reported with its actual reason (`playground.oversizeProjection`,
`coordinate-index-unavailable:aggregateIndexBudgetExceeded`) rather than inferred from a single gesture. **No timing threshold
was added to CI.**

### 18.4 Governance of this section

**WE-M1.5-D-R1 is implemented and submitted for architectural review.** This section does not accept R1, does not accept **WE-M1.5**
as a milestone, and does not authorize **WE-M1.6**. The history architecture, the retention allowances, the lifecycle behaviour
and the product owner's eight manual acceptance tests remain as accepted; what changed is the **trustworthiness of the evidence**
D published and the **consistency of one diagnostic**. *(§19 supersedes this paragraph.)*

---

## 19. Formal architectural acceptance and milestone closure (2026-12-31)

**This plan is complete and accepted.** Every checkpoint it sequences — **WE-M1.5-A**, **A-R1** and its final targeted closure,
**WE-M1.5-B**, **B-R1** and its final consistency closure, **WE-M1.5-C**, **C-R1**, **WE-M1.5-D** and **WE-M1.5-D-R1** — is
formally accepted, and **WE-M1.5 is closed** by `milestones/WE-M1.5-Acceptance.md` (revision 1.0) at closure head
`3733ee9638e06565f584684743811279240b93ca`, whose Linux CI run **206** (`53038313026`) is green on the first attempt. The
accepted implementation revision of the milestone is **`4d82f4718b8cec078c6d3b6d64de838c277b9cde`**, the **WE-M1.5-D-R1**
implementation commit.

**What the accepted plan is.** The sequence as executed — snapshot history in the engine, history in the browser session,
keyboard and toolbar restoration, then final verification and measurement, with each **R1** round closing its own findings
inside its own review cycle and **no checkpoint added by any of them**. The **CP0** hybrid path in §§0–8 is retained as the
historical proposal and is **superseded**, not executed: inverse transactions, certification, replay chains and checkpoint
escalation remain deferred, and no open item depends on them.

**What acceptance does not change.** The retention allowances stay at **50 / 32 768 / 8 MiB** with ceilings **200 / 131 072 /
32 MiB**; the amended architecture, contract, lifecycle behaviour and the product owner's eight manual acceptance tests of
2026-12-30 stand as previously accepted, with **no further manual cycle required**; **TD-72**, **TD-73** and **TD-74** remain
**open and unchanged**; and no implementation work of any kind is opened by this closure — **no WE-M1.5-E, no WE-M1.5-D-R2,
no further corrective or measurement cycle**.

**Governance.** **WE-M1.5 is closed. WE-M1.6 is the next planned milestone and is not authorized for implementation by this
closure**; it requires its own authorization directive. The canonical engine bundle is byte-for-byte unchanged at **424 678
bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`, and this closure changes no source file, test,
fixture or artifact.
