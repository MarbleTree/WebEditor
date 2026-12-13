# WE-M1.4-P.2c-R1 — Architectural Acceptance

*Preserved verbatim at the instruction's own request ("Preserve this acceptance instruction in the repository"). Received
2026-12-15 against repository head `b2e1fb942173868792f3f7bfbf372c293416eb20`, the WE-M1.4-P.2c-R1 CI transcription head
that Linux CI run 105 (`49079847505`) verified. This file is the authority for the formal acceptance of WE-M1.4-P.2c and
WE-M1.4-P.2c-R1, and for the four findings that WE-M1.4-P.3 planning must carry forward. It is **not** a P.3 authorization:
the instruction is explicit that the canonical engine is not modified and that P.3 implementation does not begin until the
detailed P.3 implementation directive is issued.*

---

# WE-M1.4-P.2c-R1 — Architectural Acceptance

WE-M1.4-P.2c and WE-M1.4-P.2c-R1 are formally accepted at repository head `b2e1fb942173868792f3f7bfbf372c293416eb20`.

Linux CI run 105 (`49079847505`) has been independently confirmed successful.

All six R1 corrections are accepted. TD-68 is resolved. No additional P.2 correction milestone is required.

Record architectural acceptance in the roadmap, migration log, completion report and relevant governance documents.

Carry the following findings into P.3 planning:

1. Validate current native selection ownership before intercepting editing or navigation events. An existing canonical selection alone is insufficient.
2. Reconcile deferred-navigation event cancellation with the approved interaction contract.
3. Clarify preparation resource accounting in the documentation to match the implementation.
4. Avoid claiming constant total navigation complexity. Distinguish generation-proof reuse, offset-map search work and delegated engine work.

Preserve this acceptance instruction in the repository.

Do not modify the canonical engine or begin P.3 implementation until the detailed P.3 implementation directive is issued.

---

## 1. What this acceptance closes

| Item | Disposition |
|---|---|
| `WE-M1.4-P.2c` native selection and caret navigation | **formally accepted** at head `b2e1fb942173868792f3f7bfbf372c293416eb20` |
| `WE-M1.4-P.2c-R1` corrections **R1-01…R1-06** | **all six accepted** — generation-wide projection integrity, projection observer lifecycle, canonical selection ownership, selection event ownership and restoration, affinity and keyboard behaviour, empty paragraph usability |
| **TD-68** (the empty paragraph's caret affordance not being hit-testable) | **resolved** |
| Further P.2 corrective milestones | **none required** — no `WE-M1.4-P.2c-R2` and no additional CP0 |
| Linux CI verification | run **105 (`49079847505`)** on the acceptance head, **independently confirmed successful** |
| `WE-M1.4-P.3` | **not authorized for implementation** — planning inputs only, until the detailed P.3 implementation directive is issued |
| The canonical engine | **unchanged** — 389 556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` as recorded elsewhere in this repository |

The acceptance head is the **R1 CI transcription head**, not the R1 implementation commit: the implementation is
`5647f79a1497359371d324e7d4141e4cb2d2a831`, its documentation commit is `4601aaee5d09382e33ffd944570c4385e7618b46`, and
the accepted tree is the tip reached by the transcription commits `7ee59b4259e96de73aa94aefa77a4c3c30fdede8`,
`f9b9a99…` and `b2e1fb942173868792f3f7bfbf372c293416eb20`.

## 2. Findings carried into P.3 planning

The findings are recorded here in the order the instruction issues them, with the implementation behaviour each one
qualifies, so that a later P.3 agent reads the finding against the code rather than against a paraphrase.

| # | Finding as issued | Where it is recorded | What the accepted implementation actually does |
|---|---|---|---|
| **F-P3-01** | Validate current native selection ownership before intercepting editing or navigation events; an existing canonical selection alone is insufficient. | `milestones/WE-M1.4-P-InteractionContract.md` §21; `WE-M1.4-P.2c-ImplementationPlan.md` §16 | `browser/src/selection.ts` `ownsCaret()` accepts **either** a canonical selection of the current snapshot and projection generation **or** a native selection wholly inside the projection. A retained canonical selection therefore proves ownership on its own today. P.3 must require the **native** check before intercepting an editing or navigation key, because a canonical selection does not show where the browser's caret currently is. |
| **F-P3-02** | Reconcile deferred-navigation event cancellation with the approved interaction contract. | InteractionContract §3.3 and §21; ImplementationPlan §16 | Two mismatches exist. (a) §3.3 classifies `Home` / `End` as **supported** container-relative caret moves, while P.2c-R1 refuses every key except Left / Right by name with `playground.navigationUnsupported` (L-P2c-01). (b) `onKeyDown` calls `preventDefault()` for Left and Right **before** navigating, so a Left or Right that is then refused — an unmappable or grapheme-interior endpoint — still cancels the browser's own caret move, whereas S-17 states that a refused key's default behaviour is not suppressed. P.3 must state the cancellation policy per key group, including the editing keys it will intercept. |
| **F-P3-03** | Clarify preparation resource accounting in the documentation to match the implementation. | `WE-M1.4-P.2c-R1-Completion.md` §2; ImplementationPlan §16 | The whole-run text comparison performed at candidate preparation is charged against **`maxProjectedTextCodeUnits`** (1 000 000 development / 4 000 000 production) — the allowance that applies to reading authored text — and **never** against `maxConversionSteps`; offset-map construction is reserved against **`maxBridgeIndexEntries`** (20 000 / 100 000). Charging preparation against the per-conversion allowance would make a run longer than 4 096 units unaddressable, which is exactly what R1-01 removed. Earlier wording implied the per-conversion allowance applied to preparation. |
| **F-P3-04** | Avoid claiming constant total navigation complexity; distinguish generation-proof reuse, offset-map search work and delegated engine work. | `WE-M1.4-P.2c-R1-Completion.md` §§8, 9, 14; `milestones/WE-M1.4-P-VerificationPlan.md` §16.4; ImplementationPlan §16 | A conversion in an unchanged generation charges **17 steps** for the 5-unit `HELLO` run: 1 provenance + 1 projected-root attachment + 4 ancestor walk + 1 container lookup + 1 run lookup + 7 run integrity + 1 projected-root host relationship + 1 generation-proof reuse. The generation-proof reuse is **1 step and no canonical read**. The offset-map conversion performs a **binary search** over the surrogate-pair index, so its search steps grow **logarithmically in surrogate-pair count** — 0 to 1 for a BMP-only run — and are independent of run length only for such runs; the ancestor walk grows with DOM depth. Delegated engine calls are counted separately and are never steps. No constant **total** complexity is claimed. |

## 3. Scope of this acceptance record

This checkpoint is **documentation only**. No source file, test, fixture, project file or artifact changed, so the published
identities recorded elsewhere stay valid: the canonical engine at 389 556 bytes, the shared browser artifact at 97 081 bytes
`b15320329f6d69872213935b9f6e102eb3ed1af066eb1035dda0e673e3bf42fb`, the Playground artifact at 38 171 bytes
`79a64815f2f40b428ce44ac9e3bdd2adf16cc3feeb145eeec26c9195312ee70e`, and the verification harness at 14 568 bytes.
Findings 3 and 4 are corrections of **claims in prose**, and are fixed where those claims were made rather than by
changing the code that produced the measured counts.

Findings 1 and 2 are **behavioural refinements deferred to P.3** by this instruction. They are not implemented here:
changing keyboard interception or event cancellation now would alter accepted, verified interaction behaviour outside
the scope of an acceptance record, and the accepted P.2c-R1 behaviour is what run 105 verified.

**P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized for implementation.** This record authorizes P.3 *planning* only.
