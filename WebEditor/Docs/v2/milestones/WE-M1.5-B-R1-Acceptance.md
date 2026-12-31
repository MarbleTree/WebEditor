# WE-M1.5-B/R1 — Formal architectural acceptance

**Status:** **accepted.** This record closes the acceptance that the **WE-M1.5-B-R1** completion record
deliberately left open — **§11** of that record says the checkpoint is *"submitted for architectural review, with
acceptance not claimed by this record"*, and this is the record that removes that qualification.
**Date:** 2026-12-30
**Revision:** 1.0
**Authority:** the **WE-M1.5-B/R1** directive, *"Browser Session Integration Closure and Final Consistency Closure"*,
**approved for implementation**, and the **WE-M1.5-D** directive's **WP0**, which authorizes recording formal
architectural acceptance of the preceding checkpoints through the existing milestone governance process before
**WE-M1.5-D** commences.

---

## 1. What is being accepted

**WE-M1.5-B/R1** — the browser session integration closure, **WP1–WP5**, together with its **Final Consistency Closure**
(**C01–C03**), authorized against the same delivery and recorded inside the same checkpoint.

| Item | Accepted |
|---|---|
| **F-B-01** — the native event boundary | **accepted** — the selection controller reports the caret-movement boundary and the session, as history's owner, closes the group; one predicate decides it for the probe path and the native path alike. |
| **F-B-02** — history mutation authorization | **accepted** — `undo()` and `redo()` pass the same authorization ladder the dispatcher uses, in the same order, with `refused` and `unavailable` kept distinct. |
| **F-B-03** — selection restoration verification | **accepted** — the adoption path's readback verdict is the answer; an unproven coordinate is reported **unavailable** and the published selection is cleared explicitly. |
| **F-B-04** — session consistency and failure handling | **accepted** — a reentrancy flag around both update sequences, a fault guard that withdraws the activation, and the safe suspended state verified rather than asserted. |
| **C01** — the post-adoption projection-failure posture | **accepted** — the accepted canonical document and both history branches survive a projection failure after adoption. |
| **C02** — the composition lifecycle | **accepted** — the history activation is held across an in-flight composition and released when composition ends. |
| **C03** — the recovery lifecycle's final point | **accepted as closed by WE-M1.5-C** — **WE-M1.5-B/R1** left the recovery lifecycle open at its final point and **H-84** closes it; the closure is credited to **WE-M1.5-C**, not retroactively to this checkpoint. |

## 2. What was accepted unchanged

The **WE-M1.5-B/R1** directive states that **F01, F02 and F03 are architecturally approved and were not reopened**; this
record confirms that reading. The accepted history engine, its limits, its grouping policy, the transaction architecture,
the `TransactionRequest` contract, the seven-stage measurement contract and the IME implementation are **unchanged** by
this checkpoint, and no file under `WebEditor/EditorEngine/src/` was modified. The published engine bundle is
**byte-identical** at **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`.

The contract rules this checkpoint added — **H-66…H-71** (§20), **H-72…H-75** (§21) and **H-76…H-79** (§21.4) — are
accepted as written, including the reconciliation of **H-71** with the approved post-adoption projection-failure posture.

## 3. What remains open after this acceptance

| Item | Status |
|---|---|
| Undo and redo as user gestures | **WE-M1.5-C** — no keyboard shortcut and no toolbar control existed at this checkpoint, and none is claimed here. |
| Full performance and retention verification | **WE-M1.5-D**. |
| **TD-72, TD-73, TD-74** | **open and unchanged**. |
| Hybrid history, inverse transactions, certification, replay chains, checkpoint escalation | **deferred** — not implemented, not scheduled. |

## 4. Evidence relied on

| Gate | Result |
|---|---|
| Delivered head | `f27fc9e7156ad8048d91e379e4561aabf67b2815` (integration closure), `c926fd85d0cb843d1df7b4cc436a3cae912365b5` (final consistency closure), recorded green at `a043dc8d7d8014180fb09cea5cb2207e50b1d892` |
| Linux CI at the integration closure head | **run 191 (`52388689109`)**, green on the first attempt, `ubuntu-24.04`, Node pinned to **26** |
| Linux CI at the final consistency closure head | **run 193 (`52441606560`)**, green on the first attempt, `ubuntu-24.04`, Node pinned to **26** |
| TypeScript strict type check | exit **0** |
| Vitest unit suite | **126 files / 3 153 cases** pass at the closure head |
| Chromium Playground suite | **233 cases** pass at the closure head |
| .NET host suite | **130 passed, 0 failed** |
| Default-production isolation | exit **0**, every exclusion `ok`, with the pinned-engine gate re-executed on the runner |

## 5. Governance

**WE-M1.5-B/R1** and its final consistency closure are **formally accepted** by this record. **WE-M1.5-B** is accepted
through the same authority the **R1** directive rests on, as that directive states. This record does **not** accept
**WE-M1.5-C**, **WE-M1.5-C-R1** (accepted separately at `WE-M1.5-C-R1-Acceptance.md`) or **WE-M1.5**, and it does not
advance the milestone. **WE-M1.5-D** is authorized by its own directive and is recorded separately.
