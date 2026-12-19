# WE-M1.4-P.4.2a-R1 — Architectural Acceptance

*Received from the Project Lead on 2026-12-18 against repository head `51a8d064aa3973e963f5fd93b6e06badc06f2c9b`, the
readback equivalence closure's documentation head, which Linux CI run 152 (`50411384013`) verified. This file is the
authority for the formal acceptance of **WE-M1.4-P.4.2a** and its **WE-M1.4-P.4.2a-R1** corrective delivery, and for the
disposition of the five architectural findings **F-P42a-01 … F-P42a-05**. It is **not** an authorization for any further
milestone: the instruction is explicit that this is documentation reconciliation only and that no additional implementation
or corrective milestone is authorized.*

---

# Acceptance instruction, as received

> The Project Lead formally accepts WE-M1.4-P.4.2a and its R1 corrective delivery at HEAD
> `51a8d064aa3973e963f5fd93b6e06badc06f2c9b`, verified by Linux CI run 152.
>
> All five architectural findings are closed. Record acceptance in the completion report, roadmap, migration log and
> relevant governance documents.
>
> Documentation reconciliation only. No additional implementation or corrective milestone is authorized.

---

## 1. What this acceptance closes

| Item | Disposition |
|---|---|
| `WE-M1.4-P.4.2a` keyboard and visual-line navigation | **formally accepted** at head `51a8d064aa3973e963f5fd93b6e06badc06f2c9b` |
| `WE-M1.4-P.4.2a-R1` **Priority 1** (preferred horizontal caret position) | **accepted** — manually verified by the product owner and formally accepted by the Project Lead on **2026-12-16**; its 14 unit and 9 real-browser cases are the protected baseline and pass unchanged at the acceptance head |
| `WE-M1.4-P.4.2a-R1` **Priority 2** (navigation architecture closure) | **accepted** at the head above |
| `WE-M1.4-P.4.2a-R1` **final correction** (R1-FINAL, three outstanding acceptance findings) | **accepted** at the head above |
| `WE-M1.4-P.4.2a-R1` **readback equivalence closure** (F-P42a-05, final round) | **accepted** at the head above |
| **F-P42a-01** visual destination validation | **closed** — membership in the intended visual line plus the requested boundary direction, validated independently of the hit-test result |
| **F-P42a-02** preferred horizontal position lifecycle | **closed without regression** — the protected Priority 1 baseline reproduces exactly, with no browser tolerance widened |
| **F-P42a-03** geometry cache ownership and release | **closed** — obsolete navigation geometry released at every lifecycle boundary, maximum retained state documented and inspectable |
| **F-P42a-04** resource accounting and exhaustion semantics | **closed** — every gate charges before performing, performed-work counters exclude refused work, typed exhaustion distinguished from boundary, capability and destination refusals |
| **F-P42a-05** native selection restoration and publication | **closed** — native write verified by independent readback, visual-line equivalence decided from rendered geometry rather than character identity |
| Further corrective milestones | **none authorized** — no `WE-M1.4-P.4.2a-R2`, no further R1 round |
| Linux CI verification | run **152 (`50411384013`)** on the acceptance head, **confirmed successful** on the first attempt |
| `WE-M1.4-P.4.2b`, the DJSON formatting interoperability workstream, `P.4.3`, `WE-M1.5`, `WE-M1.6`, `M2` | **remain unauthorized** |
| The canonical engine | **unchanged** — 389 556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |

## 2. The accepted chain

The accepted tree is the **documentation head**, reached through the corrective rounds below; the last commit that changed
code, tests or verification tooling is the readback equivalence closure's implementation commit.

| Role | Commit | Linux CI |
|---|---|---|
| P.4.2a baseline | `b826eece79c3aa3322621d829f81be60536d7e1d` | run 132 (`49691327745`) |
| P.4.2a delivery head | `6bd6fb913c3f4c5ccaf5d3c5f56b4d49f9b45ed0` | the head the R1 Priority 1 directive names as its baseline; it records Linux CI run **135 (`49870666720`)** green |
| R1 Priority 1 delivery | `28707a2b6dd1c87036b23c8b1344029fb966dda1` | run 137 (`49955933173`) |
| R1 Priority 2 baseline | `0200a3f9c0ffde18e907ab641586db5b6f3c3247` | run 140 (`49964455804`) |
| R1 Priority 2 delivery | `dfcd50d06254d44f68ba76d96e48c7a2ae2e3426` | run 147 (`50254335234`) |
| R1-FINAL final correction | `2215b3bce5c4547d8704a5634c480c8bf6b9adf4` | run 148 (`50376949250`) |
| Readback closure baseline | `0e4a6ae31a2753b96db729aeb1c0d35004a8b009` | run 150 (`50382955836`) |
| Readback closure implementation | `803958d630e236c3dab6c0b6f638ddc088f610bf` | run 151 (`50404193995`) |
| **Acceptance head** | `51a8d064aa3973e963f5fd93b6e06badc06f2c9b` | run **152 (`50411384013`)** — `engine` job `155538417134` (23:34:54 → 23:36:44), `host` job `155539250698` (23:36:46 → 23:44:07), both `ubuntu-24.04` attempt 1, every step success with the failure-diagnostics upload skipped because nothing failed |

## 3. What acceptance does not change

* **Product-owner usability verification is a separate gate.** The Project Lead's acceptance is **architectural**. Priority 1
  was manually verified by the product owner; the wider Playground usability observations recorded against P.4.2a remain
  recorded, and this acceptance does not retroactively claim them.
* **TD-71 stays 🟡 LOW and open**, now with **two** residuals: a runner still does not build the host it verifies when the
  opt-in host-assembly escape hatch is used, and browser verification runs share `test-results/`, so two Playwright runs
  started at once interfere. **TD-70 remains open and unchanged. TD-67 remains closed** on executed local and CI evidence.
  **No debt item is introduced, closed or reopened by this acceptance.**
* **Firefox coverage remains a recorded limitation.** The navigation subset is green at **80/80 on Chromium and 80/80
  on Firefox**; the full Firefox Playground suite is **189 passed / 13 failed**, all failures inherited and none a
  navigation case. A green navigation subset is not a green full Firefox suite.
* **No allowance, refusal code, contract clause or assertion changed** at this round. `maxNavigationGeometryQueries` remains
  96, `maxNavigationLineGroupComparisons` remains 8 192, and the §22.6 exact endpoint comparison for transaction-request
  validation is untouched.

## 4. Artifact identities at the acceptance head

Re-measured on disk at this round — the acceptance commit changes no source, test, fixture or project file, so the
identities recorded at the closure head hold unchanged.

| Artifact | Size | SHA-256 |
|---|---:|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — **byte-identical to the accepted baseline** |
| `wwwroot/js/browser/index.mjs` | **212 330** | `9d7bb56b56af1fb87cbe40e1077dff9b28131d876ba30cd9ea43c421456d8971` — **+14 685** over the accepted 197 645, carrying all four Priority 2 corrections, the three final corrections and the readback closure |
| `wwwroot/js/playground/index.mjs` | **52 115** | `07aee152633484f6cfdf5e75657b0fd4b84f969145cb08a8646c1ee8922daa1a` |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` |

## 5. Governance

**WE-M1.4-P.4.2a and WE-M1.4-P.4.2a-R1 are formally accepted and closed.** The navigation architecture, its geometry
ownership and release model, its bounded resource accounting, and its native selection restoration and readback verification
are the accepted shape of the shared browser editing layer, inside ADR-012 and the accepted P.3 interaction contract rather
than as a second authority alongside them.

**No further corrective milestone is authorized, and no subsequent milestone is authorized by this acceptance.**
`WE-M1.4-P.4.2b`, the DJSON formatting interoperability workstream, `P.4.3`, `WE-M1.5`, `WE-M1.6` and `M2` remain
unauthorized until the Project Lead authorizes them.
