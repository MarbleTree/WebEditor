# WE-M1.4-P.4.3 — Architectural Acceptance

*Received from the Project Lead on 2026-12-26 against repository head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`, the
WE-M1.4-P.4.3-R1 final evidence closure's transcription head. This file is the authority for the formal architectural
acceptance of **WE-M1.4-P.4.3** and of its **WE-M1.4-P.4.3-R1** corrective delivery including that delivery's final
evidence closure, and for the closure of the three corrective findings **F01**, **F02** and **F03**. It is **not** an
authorization for any further P.4.3 work: the instruction is explicit that no further correction or benchmark cycle is
initiated. It authorizes **WE-M1.5-CP0 at architecture and planning scope only**.*

---

# Acceptance instruction, as received

> **WE-M1.5-CP0 — History Architecture and Implementation Planning**
> Authorization: Architecture and planning only.
>
> Accepted baseline: `d6778386ab5956fbfd9c1fea35b344be9984fa4c`
>
> **WP1 — Previous milestone closure**
> - Record formal architectural acceptance of WE-M1.4-P.4.3 and P.4.3-R1.
> - Close F01, F02 and F03.
> - Reconcile the roadmap, verification plan and migration log.
> - Preserve TD-72 and TD-73.
> - Register the newly identified long-paragraph navigation limitation as deferred technical debt.
> - Do not initiate further P.4.3 correction or benchmark cycles.

---

## 1. What this acceptance closes

| Item | Disposition |
|---|---|
| **WE-M1.4-P.4.3** performance and practical usability | **formally accepted** at head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`. The Playground Verification Plan §4 seven-stage measurement contract is **implemented, not merely specified**, and its measured baseline over seven shapes from 523 to 100 960 characters in both long-paragraph and multi-block forms is the accepted baseline. |
| **WE-M1.4-P.4.3-R1** targeted architectural correction | **formally accepted** — measurement semantics, evidence integrity and the disposal lifecycle are the accepted shape of the measurement layer. |
| **WE-M1.4-P.4.3-R1 final evidence closure** | **formally accepted** — outcome read-back through the product's own published interfaces, outside the measured interval, is the accepted verification rule for benchmark cells with an observable product. |
| **F01** evidence integrity | **closed.** A transaction status is no longer treated as an outcome: every cell with an observable product reads that product back through the product's own existing inspection interfaces, always outside the measured interval. The merge's block count falls by exactly one with projected characters unchanged; navigation must move the retained logical caret; multi-block selection must place its endpoints in different blocks; loading must leave the fixture's own counts; serialization must return its own envelope. **37 outcome read-backs** are recorded in the committed artifact. |
| **F02** measurement semantics | **closed** — and already **accepted by the reviewing architect** at the R1 round; this acceptance records the closure, it does not re-open it. `eventMs` excludes the time charged to P-2, P-7 is measured `enteredAt → endedAt`, per-sample containment replaces median subtraction, and a never-reached stage renders as **never measured**, never as zero. |
| **F03** disposal lifecycle | **closed** — and already **accepted by the reviewing architect** at the R1 round. A disposed session records no sample; the disposed-session refusal keeps its exact semantics; five deterministic lifecycle cases cover it. |
| **TD-73** disposition | **accepted as recorded, and preserved.** TD-73 remains **🟠 MEDIUM and open**, its implementation resolution deferred until the WE-M1.5 history architecture has been established. It is **not closed, not re-scoped and not reduced** by this acceptance. |
| **TD-72** | **preserved unchanged.** Native IME reliability remains deferred, 🟠 MEDIUM and open; no IME development is resumed and no native IME observation is recorded as evidence. |
| Further P.4.3 correction or benchmark cycles | **none authorized.** No `WE-M1.4-P.4.3-R2`, no further R1 round, and no new benchmark run is initiated by this acceptance. |
| **WE-M1.5** | **authorized at CP0 planning scope only** — architecture, contract, implementation plan, verification plan and the decision record. **No WE-M1.5 implementation checkpoint is authorized by this acceptance.** |
| **WE-M1.6**, **M2** | **remain unauthorized.** |

## 2. The accepted chain

The accepted tree is the **transcription head** below. The last commits that changed code, tests or verification tooling
are the R1 implementation commit and the F01 evidence closure commit.

| Role | Commit | Linux CI |
|---|---|---|
| P.4.3 implementation head | `e33431784677e39d1578a867a59754c88e850b37` | run **172** (`51729981116`) |
| P.4.3 final delivered head | `3dd57d7b4d966c379c51193790eee4153ce7c36a` | run **174** (`51738132110`) — engine `159942490123`, host `159943132366`, both `ubuntu-24.04` attempt 1 |
| P.4.3 documentation tip | `70728a16d815570f87e7de7f1681ff9cfba68b37` | run **175** (`51742869367`) — engine `159957652441`, host `159958355326` |
| P.4.3-R1 reviewed head | `d9944b2027b5ab740b7a179cce5c2027c2e9a34c` | run **177** (`51746745030`) |
| P.4.3-R1 delivered head | `638f4a404c376e1968ca252d79c15ed37e8923df` | run **178** (`51833497054`) — engine `160247507035`, host `160248259649` |
| R1 transcription commit | `c622a4ab2efeba777045a60f0df7c233e796df82` | the head the final evidence closure directive names as its baseline |
| F01 evidence closure commit | `775fff72ab6ced9afe233c54e6fbb9e2aa12b9c5` | the only commit in this chain that changed a tool: `tools/measure-m1-4-p43-stages.mjs` |
| **Acceptance head** | `d6778386ab5956fbfd9c1fea35b344be9984fa4c` | corrects two transcription details in the closure records; changes no source, test, fixture or artifact |

**The CI sequence is recorded as it happened, not smoothed over.** Run **173** (`51734218561`) **failed** at the P.4.3
documentation transcription head because that milestone's own retention regression drove **500** real transactions past the
default 200-sample window and exceeded the 5 000 ms Vitest timeout on the shared runner. It was corrected by narrowing the
window through the same reviewed allowance and driving **60** transactions with identical assertions — **no assertion was
weakened, no timeout raised and no test skipped.** That regression is the machine dependence **F08** exists to prevent, and
it is why no CI timing assertion is introduced anywhere in this chain.

## 3. What acceptance does not change

* **TD-73 stays 🟠 MEDIUM and open**, with its implementation resolution deferred until the WE-M1.5 history architecture
  has been established. The deferral is a dependency ordering, not a postponement of the concern, and this acceptance
  does not resolve it, reduce it, or claim acceptable performance on its behalf.
* **TD-72 stays 🟠 MEDIUM, deferred and unchanged.** No IME development is resumed, no Korean-specific fix is attempted,
  the composition architecture is unchanged, and no native IME observation is recorded as evidence.
* **No product behaviour changed.** The engine artifact is **byte-identical at 389 325 bytes** `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`; the browser layer and the Playground runtime are unchanged from the R1 delivery. The only source file the closure chain touched is `WebEditor/EditorEngine/tools/measure-m1-4-p43-stages.mjs`, which is not compiled, published or referenced by any product artifact.
* **No allowance, refusal code, contract clause or assertion was changed** by this acceptance or by the closure it accepts.
* **The P.4.3 baseline remains retained as historical record**, and the corrected R1 baseline names what it supersedes
  rather than replacing it. Nothing in the historical record is edited retroactively.
* **Product-owner usability verification remains a separate gate.** This acceptance is **architectural**. The 10–20 page
  primary target and the beyond-50-page desirable capability remain **planning objectives**, not enforced limits and not
  CI timing assertions, and the band between the two largest measured shapes remains **bracketed, not measured**.

## 4. Evidence re-verified against this repository, not asserted

The acceptance conditions were checked against the tree at the acceptance head rather than restated from the records:

| Artifact | Size | SHA-256 | Check |
|---|---:|---|---|
| `verification/WE-M1.4-P.4.3-R1/p43-stages-r1.json` | **295 801** | `261df69bef7575efaf5b4a0d12987dd6d0b1edac9d6dde8055820ac7d4aea527` | **re-hashed on disk at this head — matches the record** |
| `verification/WE-M1.4-P.4.3-R1/p43-stages-r1.md` | **39 800** | `31be03f45d279c05ddc7a235d80c67dad53c3d8e83c331efea6fe76f84c9c78c` | **re-hashed on disk at this head — matches the record** |
| `WebEditor/EditorEngine/dist/webeditor-engine.esm.js` | **389 325** | `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` | **re-hashed on disk at this head — byte-identical to the accepted engine** |

Both evidence files sit **outside `WebEditor/`** by design: `WebEditor/WebEditor.csproj` is an SDK-style project with
default compile items enabled, so anything beneath it is absorbed by the production host's globs. They are LF-pinned by
`.gitattributes`.

**What the committed artifact proves at this head:** **91** cells, **42** measured by the closure run, **49** carried behind
a served-artifact digest guard with per-cell provenance, **86** publishing figures, **56** with seven-stage figures, **3**
not applicable, **2** path mismatches, **0** skipped, **37** outcome read-backs, at schema **revision 1.1** with **15**
measured iterations after **3** warm-ups on every figure-bearing cell. Containment holds over **56** cells across **630**
measured samples with **210** excluded — all from the two formatting cells — maximum residual **0.50 ms**, median-of-medians
**0**, and **0** negative residuals.

**What it does not prove, and must not be claimed to prove:** that the product is fast. Per plan **PF-4** no case asserts a
duration threshold, and per **F08** the absence of a timing failure establishes nothing about acceptability.

## 5. The newly identified limitation, registered as deferred technical debt

The final evidence closure surfaced a limitation that is **not** a performance question and **not** a TD-73 symptom:

> **Vertical navigation inside a single paragraph that spans more than the viewport moves neither the layer's retained
> logical selection nor Chromium's own caret.** Verified at **20 006** and **100 002** characters, at offset **0** and at
> offset **1 000**; it works at **5 000** characters and on every multi-block shape. The benchmark publishes those two
> cells as **path mismatches with their figures withheld**, because they did not do the thing they claim to measure.

This is registered as **TD-74** in `WE-TECHNICAL-DEBT.md` **§49**, with its resolution **deferred**. It is a limitation
inside **delivered, authorized** P.4.2a navigation, so it is debt rather than a deferred capability, and the governance
rule that debt is not a deferred capability cuts in this direction: the capability exists and is accepted, and its
behaviour at extreme single-paragraph length is a defect that no milestone in this chain was authorized to fix. **No
navigation behaviour was changed by P.4.3, by P.4.3-R1, by the closure, or by this acceptance.**

## 6. Governance

**WE-M1.4-P.4.3 and WE-M1.4-P.4.3-R1, including the final evidence closure, are formally accepted and closed.** The
seven-stage measurement contract, its evidence-integrity rules, its measurement semantics, its disposal lifecycle and its
outcome read-back verification are the accepted shape of the Playground measurement layer, inside ADR-012 and the accepted
P.3 interaction contract rather than as a second authority alongside them.

**No further P.4.3 corrective or benchmark cycle is authorized or initiated.** **WE-M1.5 is authorized at CP0 planning
scope only** — `milestones/WE-M1.5-Architecture.md`, `WE-M1.5-HistoryContract.md`, `milestones/WE-M1.5-ImplementationPlan.md`,
`milestones/WE-M1.5-VerificationPlan.md` and `adr/ADR-013-HistoryOwnershipUndoRedoAndRetention.md`, all **proposed** and
awaiting their own architectural review. **WE-M1.6 and M2 remain unauthorized. TD-72 and TD-73 are preserved unchanged;
TD-74 is registered as deferred debt and is not resolved.**

Reconciliation delivered by this acceptance: `ROADMAP.md` **1.63 → 1.64**, `migration-log-v2.md` **1.77 → 1.79**,
`WE-TECHNICAL-DEBT.md` **1.71 → 1.72** (new **§49**), `WE-M1.4-P-VerificationPlan.md` **1.42 → 1.43** (new **§28**, which
adds no case and re-produces no measure), acceptance sections appended to
`milestones/WE-M1.4-P.4.3-Completion.md` and `milestones/WE-M1.4-P.4.3-R1-Completion.md`, and the WE-M1.5-CP0 completion
record at `milestones/WE-M1.5-CP0-Completion.md`. **No CI transcription cycle is initiated.**
