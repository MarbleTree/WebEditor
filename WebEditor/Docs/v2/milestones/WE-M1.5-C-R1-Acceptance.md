# WE-M1.5-C/R1 — Formal architectural acceptance

**Status:** **accepted.** This record closes the acceptance that the **WE-M1.5-C-R1** completion record deliberately
left open — that record states *"WE-M1.5-C-R1 is submitted for architectural review, formal acceptance of WE-M1.5-C is
not recorded here, product-owner manual acceptance is to be re-run against this head"*, and this is the record that
removes that qualification. It accepts **WE-M1.5-C** together with its **targeted architectural consistency correction
(R1)**, including the final projection-recovery correction and the final event-ownership correction.
**Date:** 2026-12-30
**Revision:** 1.0
**Authority:** the **WE-M1.5-C-R1** directive, *"Targeted Architectural Consistency Correction"*, **approved for
implementation**, and the **WE-M1.5-D** directive's **WP0**, which authorizes recording formal architectural acceptance
of the preceding checkpoints through the existing milestone governance process before **WE-M1.5-D** commences.

---

## 1. What is being accepted

| Item | Accepted |
|---|---|
| **WE-M1.5-C** — keyboard and toolbar Undo/Redo | **accepted** — the review of the C delivery accepted the existing undo/redo architecture, the toolbar integration, the history authority and the browser integration, and raised only two localized findings. |
| **F-C01** (P1) — automatic projection recovery consistency | **closed and accepted** — `recoverProjection()` lifts the `'projection'`-origin suspension **before** `applyEditingHost`, `bridge.attach` and `paintProjection`, so the editing attribute is written on the **off-page** root and the published root is editable at the moment it is published; a failed attempt re-enters the safe state; `notifyHistory()` publishes the availability the control reads on every path. |
| **F-C02** (P2) — history shortcut event ownership | **closed and accepted** — the `nodeOwnership(event.target) === 'foreign'` gate is hoisted to the **head** of the history branch, ahead of the supported/unsupported split, with the gate inside `runHistoryIntent` retained as defence in depth. |
| **H-87** — a recovery must present the editing host it authorizes | **accepted** as written at `WE-M1.5-HistoryContract.md` §23. |
| **H-88** — event ownership precedes every history rung, without exception | **accepted** as written at `WE-M1.5-HistoryContract.md` §23. |
| **H-80…H-86** — the gestures, the controls and the state a control may show | **accepted** as written at §22, unchanged by the correction. |
| The recovery lifecycle's final point (**C02** of the **WE-M1.5-B-R1** consistency closure) | **closed** — **H-84** closes the explicit path and **H-87** closes the automatic path. The lifecycle is no longer open at any point. |
| Product-owner manual acceptance | **confirmed complete** against the delivered head, 2026-12-30 — see §4. |

## 2. The eight manual acceptance tests

The product owner confirmed successful completion of all eight manual acceptance tests on **2026-12-30**:

| # | Test | Result |
|---|---|---|
| 1 | Keyboard Undo and Redo, including **Ctrl+Shift+Z** | **pass** |
| 2 | Toolbar Undo and Redo | **pass** |
| 3 | Typing groups and caret-movement boundaries | **pass** |
| 4 | Formatting history | **pass** |
| 5 | Paragraph splitting and merging | **pass** |
| 6 | Clipboard history | **pass** |
| 7 | Redo invalidation | **pass** |
| 8 | History availability and event ownership | **pass** |

**Continuous-typing grouping is explicitly accepted as-is.** The product owner accepted the current continuous-typing
grouping behaviour. **Word-level undo is a possible future enhancement, not an outstanding acceptance finding**, and it
is not implemented, scheduled, or recorded as debt by this acceptance.

## 3. What the correction did not touch

No file under `WebEditor/EditorEngine/src/` was modified. The canonical engine bundle is **byte-for-byte unchanged** at
**424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`, and the isolation gate was
**re-executed rather than re-pinned**. The shared browser artifact moves **260 021 → 260 213 bytes**
`6726fc2b7785c71daf4bf87c20437e3400df9b9c933bc04b384f0bd17d54475d`, which is the two ordering corrections, and remains
development-only; the Playground artifact is unchanged at **57 332 bytes**
`ca4637a153ab973202b108847879b6eabaf7189d40e41cf4e43bb2398999d065`.

The recorded deviation is accepted as recorded: a foreign **unsupported** shortcut previously produced
`historyRefusals + 1` plus an observer publication and now produces `ownershipRefusals + 1` alone — the bump **relocates**
with the gate, and the inherited foreign **supported** case already expected `ownershipRefusals: 1, historyRefusals: 0`,
so no inherited expectation was softened.

## 4. Evidence relied on

| Gate | Result |
|---|---|
| Implementation commit | `0e3c1397339f788c670090d508675ff55f543c89` |
| Traceability commit | `7b32cb28c6b06d2ddb5a4b9412719788521231c3` (comment-only) |
| Verification-harness commit | `0a0e314f71a411e8b31204f79b961b7eb8d2124f` (`e2e/playground/history.spec.ts` wait ordering) |
| Delivered head | `944af27529a5be6a13b89a56bf9369b4a42396fa` |
| Linux CI at the F-C01/F-C02 head | **run 198 (`52632026905`)**, green on the first attempt |
| Linux CI at the delivered head | **run 200 (`52644604462`)**, green on the first attempt, with **`249 passed (7.0 m)`** on the runner |
| Linux CI at the reviewed head | **run 201 (`52646755514`)**, independently verified green at `ef73c29fbfe32fd1efd3c0ca3676f8f968932063` |
| TypeScript strict type check | exit **0** |
| Vitest unit suite | **128 files / 3 177 cases** pass |
| Chromium Playground suite | **249 cases** pass |
| .NET host suite | **130 passed, 0 failed** |
| Default-production isolation | exit **0**, every exclusion `ok`, with the pinned-engine gate re-executed on the runner |

## 5. What remains open after this acceptance

| Item | Status |
|---|---|
| Full performance and retention verification | **WE-M1.5-D** — authorized by its own directive and recorded separately. |
| **TD-72, TD-73, TD-74** | **open and unchanged**. |
| Hybrid history, inverse transactions, certification, replay chains, checkpoint escalation | **deferred** — not implemented, not scheduled. |
| Word-level undo grouping | **not a finding** — a possible future enhancement, explicitly out of scope. |

## 6. Governance

**WE-M1.5-C** and **WE-M1.5-C-R1** are **formally accepted** by this record, together with **WE-M1.5-B/R1** and its
final consistency closure at `WE-M1.5-B-R1-Acceptance.md`. This record does **not** accept **WE-M1.5-D** and does **not**
accept **WE-M1.5** as a milestone: **WE-M1.5-D** remains *implemented and submitted for architectural review* until the
architect reviews its delivery, and **WE-M1.6** is not advanced.
