# WE-M1.5-CP0 — History architecture and implementation planning: completion record

**Directive:** WE-M1.5-CP0, received 2026-12-26 against accepted baseline `d6778386ab5956fbfd9c1fea35b344be9984fa4c`,
authorization **architecture and planning only**.
**Disposition at this head:** **delivered.** Planning documents written, previous milestone closed, roadmap and registers
reconciled. **No implementation, no source change, no CI cycle.**
**Date:** 2026-12-26

## 0. What this checkpoint is

WE-M1.5-CP0 is a planning checkpoint in the repository's established CP0 shape: it closes the milestone before it,
proposes the architecture for the milestone after it, and stops for review. It is **not** WE-M1.5-A and it authorizes no
implementation. The deliverable is a reviewable proposal, not a feature.

## 1. Work packages

| WP | Deliverable | Where |
|---|---|---|
| **WP1** | Formal architectural acceptance of **WE-M1.4-P.4.3** and **WE-M1.4-P.4.3-R1** (with its final evidence closure), closing **F01**, **F02** and **F03**; TD-72 and TD-73 preserved; the long-paragraph navigation limitation registered as deferred debt; no further P.4.3 cycle. | `milestones/WE-M1.4-P.4.3-Acceptance.md` (new), acceptance sections appended to `milestones/WE-M1.4-P.4.3-Completion.md` and `milestones/WE-M1.4-P.4.3-R1-Completion.md`, `WE-TECHNICAL-DEBT.md` **§49** (TD-74) |
| **WP2** | Evaluation of the three candidate history architectures across correctness, memory, implementation complexity, selection restoration and future extensibility, with one recommended and justified. | `milestones/WE-M1.5-Architecture.md` §3–§5, `adr/ADR-013` AD-H03 |
| **WP3** | The history contract: ownership and lifecycle, entry semantics, typing coalescing, format/paste/split/merge boundaries, selection and caret restoration, redo invalidation, refused and no-change handling, undo/redo atomicity, bounded retention and memory policy, load/replace/export/dispose, multiple sessions, and the rule that the DOM is never a document source. | `milestones/WE-M1.5-HistoryContract.md` (H-00…H-59), `adr/ADR-013` AD-H01…AD-H13 |
| **WP4** | Cost evaluation at the primary workload of ≈30 000–60 000 characters, in both the sparse-prose and run/mark-heavy shapes, and the design obligations that keep TD-73 resolvable. | `milestones/WE-M1.5-Architecture.md` §7 and §8 |
| **WP5** | Implementation plan with checkpoints and acceptance criteria, verification plan, architectural decision record, roadmap and milestone reconciliation. | `milestones/WE-M1.5-ImplementationPlan.md`, `milestones/WE-M1.5-VerificationPlan.md`, `adr/ADR-013-HistoryOwnershipUndoRedoAndRetention.md`, `ROADMAP.md` 1.64, `migration-log-v2.md` 1.79 |

## 2. The architectural recommendation, in one paragraph

**Adopt a hybrid, snapshot-anchored transaction history.** Entries record transactions, not documents; an entry stays
inverse-only only when the engine publishes a **certification verdict** that its inverse restores the origin model
**byte-identically**; anything unverifiable, and anything whose chain would exceed the reviewed chain bound, escalates to a
**checkpoint entry** that retains an owned snapshot and restores in `O(1)`. Full immutable snapshot history is exact but
costs **≈41–71 MB** for a 200-entry window at the primary workload and **≈3.5 GB** on the run/mark-heavy shape. Forward-plus-
inverse history is cheap but cannot be certified: the accepted contracts define no inverse, do not promise byte-identical
compensating restoration, require an authored id a merge inverse would have to re-create, cannot invert an opaque inline
occurrence, and leave undo able to **refuse** on budget while still paying whole-document acquisition cost. The hybrid is
exact **by construction** and bounded **by allowance**, and its fallback path is the snapshot design — so its worst case is
the exact design's behaviour and never the reverse.

## 3. Evidence the recommendation rests on

| Basis | Figure | Status |
|---|---|---|
| ADR-009's committed snapshot measurement | **≈35 MB** retained at **12 000** model nodes — **≈2.9 KB per node** | **Measured and committed.** The anchor for every memory claim. |
| `WE-M1.4-Performance-Baseline.md` run/mark-heavy shape | **6 003** structural nodes, **111 942** canonical bytes | **Committed.** Derived retention **≈17 MB** per snapshot. |
| `WE-M1.4-P.4.3-R1` corrected stage matrix | P-7 median **1.8 ms** at 523 characters / 8 blocks → **34.6 ms** at 100 960 / 400 blocks; P-3 **13.1 ms**, P-5 **15.4 ms** at the largest shape | **Committed.** Establishes that an undo executed as a transaction is not cheap. |
| `WE-TECHNICAL-DEBT.md` **TD-42** | Transaction working-copy acquisition is **O(document)** | **Committed.** |
| Session-local retention measurement | **0.205 MB** at 30 000 characters / 52 nodes; **0.357 MB** at 60 000 / 102; **0.602 MB** at 100 960 / 171; `createSnapshot` **0.56 / 1.41 / 1.81 ms** | **Measured in this planning session, not committed.** Corroborates the derived figures. **`WE-M1.5-VerificationPlan.md` V-11 requires a committed tool before these are used as acceptance evidence.** |

**Both shapes are quoted with their shape.** A sparse 60 000-character document (102 nodes) and a run/mark-heavy 60 000-
character document (6 003 nodes) differ by about **50×** in retention. TD-73's own record warns that neither fixture
represents the other, and this checkpoint follows that rule.

## 4. Explicit exclusions honoured

| Exclusion | Evidence it was honoured |
|---|---|
| No undo/redo implementation | No file under `WebEditor/EditorEngine/src/`, `browser/src/` or `playground/` was touched. `src/history/index.ts` remains the `DEFERRED` stub. |
| No engine or browser-layer source change | The commit changes **documentation only**. The engine artifact is byte-identical at **389 325 bytes** `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`, re-hashed at this head. |
| No DJSON schema change | No fixture, corpus, profile or schema file touched; the pinned corpus and its digests are unchanged. |
| No IME correction | **TD-72 preserved unchanged**; no composition code, test or contract touched. |
| No performance optimization | No projection, transaction or snapshot mechanics touched. **TD-73 preserved unchanged**, and `WE-M1.5-Architecture.md` §8 states the obligations that keep its resolution reachable. |
| No production integration | No host, renderer, Blazor or `WebEditor.csproj` surface touched. |
| No persistent or collaborative history | Explicitly out of scope in the contract §14 and in ADR-013 AD-H13. |
| No CI transcription cycle | No CI run is initiated or transcribed by this checkpoint. |

**Not committed:** three pre-existing **zero-byte** untracked scratch files in `WebEditor/EditorEngine/tools/`
(`probe-p43r1.mjs`, `probe-p43r1c.mjs`, `probe-p43r1d.mjs`) that predate this session. They are left exactly as they were
found, untracked and untouched; they are not part of this delivery and are not deleted by it.

## 5. Proposed implementation checkpoints and their acceptance gates

| Checkpoint | One-line scope | Gate |
|---|---|---|
| **WE-M1.5-A** | Engine history layer foundation — records, ownership, allowances, cursor, **checkpoint-served** undo/redo, `history.*` vocabulary. | **AC-A-1…AC-A-7**: byte-identical restore for every command kind; atomicity per refusal code; budgets enforced with observable truncation; no history reachable from the engine; disposal releases everything; accepted suites unmodified. |
| **WE-M1.5-B** | Inverse derivation, the certification verdict, chain replay, escalation, payload bounding, and a committed retention tool. | **AC-B-1…AC-B-7**: chain replay byte-identical to checkpoint-served restore (**V-B-01**, the differential case); a negative fixture per certification condition; escalation exercised and the entry-kind mix reported; retention measured at the primary workload in both shapes with no threshold asserted. |
| **WE-M1.5-C** | Browser session integration — coalescing, gesture boundaries, selection restoration, redo invalidation, session-level atomicity, per-session independence. | **AC-C-1…AC-C-8**: one undo press returns one gesture; format/paste/split/merge are their own units; exact caret/selection restore with no relocation on failure; redo discarded only by an accepted document-changing edit; a deliberately corrupted DOM does not affect the restore (**AC-C-6**); accepted WE-M1.4-P suites unmodified. |
| **WE-M1.5-D** | Playground affordance, bounded history diagnostics, verification closure, performance and retention record. | **AC-D-1…AC-D-5**: four distinct availability states; diagnostics bounded and not themselves a history; the scripted end-to-end user sequence; a reproducible retention report published outside `WebEditor/`; the inherited Playground suite not regressed. |
| **WE-M1.5-R1** | **Reserved, not allocated.** | Opened only if review or verification finds a defect in A–D. |

**Nothing above is authorized by this checkpoint.** The review of `WE-M1.5-Architecture.md` and `WE-M1.5-HistoryContract.md`
is the gate on authorizing WE-M1.5-A.

## 6. Known limitations of this planning delivery, stated plainly

1. **Some of the cost figures are session-local.** The retention numbers in §3 were measured during this checkpoint with a
   script that is not committed. They are sufficient to **choose** an architecture and insufficient to **accept** one;
   `WE-M1.5-VerificationPlan.md` **V-11** makes that a requirement on WE-M1.5-B rather than a loose end.
2. **The certification predicate is the proposal's weakest point.** It is specified conservatively — uncertainty escalates —
   but its real-world selectivity is unknown. If it rejects almost every entry, the hybrid degenerates into snapshot-per-
   entry. `V-B-06` and `V-B-07` are designed to expose that rather than hide it, and the result would be a **WE-M1.5-R1**
   finding.
3. **The allowance set is a proposal, not a reviewed inventory.** Five new allowances with defaults and ceilings are
   suggested; the review may tighten, merge or re-unit them — in particular `maxHistoryCheckpoints` and
   `maxHistoryCheckpointNodes` may collapse into one budget (`Q-H04`).
4. **Node-count as the memory unit is an inference from one committed measurement.** ADR-009's 12 000-node figure is the
   only committed anchor. If a future representation changes per-node retention, the budget's *effect* changes with it
   (`WE-M1.5-Architecture.md` §8 obligation 5).
5. **No browser behaviour was observed for this proposal.** Everything in the contract that concerns the DOM is written
   from the accepted AD-P01/AD-P07 rules and the accepted readback precedent, not from new observation.

## 7. Governance

**WE-M1.4-P.4.3 and WE-M1.4-P.4.3-R1 are formally accepted and closed** at head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`
by `milestones/WE-M1.4-P.4.3-Acceptance.md`. **WE-M1.5 is authorized at CP0 planning scope only**; its architecture,
contract, implementation plan and verification plan are **proposed** and await their own architectural review. **WE-M1.6
and M2 remain unauthorized.**

**TD-72** remains 🟠 MEDIUM, deferred and unchanged. **TD-73** remains 🟠 MEDIUM and open, its implementation resolution
deferred until the WE-M1.5 history architecture is established — which this checkpoint supplies, without resolving TD-73
and without claiming that it can be resolved. **TD-74** is registered as deferred technical debt in `WE-TECHNICAL-DEBT.md`
§49 and is not resolved here.

**Stop here and await architectural review.** No implementation is started, no benchmark is re-run, and no CI cycle is
initiated.
