# WE-M1.4-P.3 — Architectural Acceptance

*Preserved at the instruction's own request ("Preserve this acceptance record in `WebEditor/Docs/v2/milestones/WE-M1.4-P.3-Acceptance.md`").
Received 2026-12-14 against repository head `9c349547c3b8ffa67baba07a5488a5a8edbba7d2` — the WE-M1.4-P.3 documentation head that Linux
CI run 121 (`49442362391`) verified — with the implementation closure commit `f9ad12fc9897076d128511615621841f0722d575`.
This file is the authority for the **formal architectural acceptance of WE-M1.4-P.3** and for the **accepted verification baseline**
recorded in §2. It is **not** an implementation authorization: the instruction states that **P.4, WE-M1.5, WE-M1.6 and M2 remain
unauthorized until the next implementation directive is issued**, and that **product-owner usability verification remains pending**
(§3). It requests no source change, and none was made (§5).*

---

# WE-M1.4-P.3 — Architectural Acceptance

**Status:** Architecturally accepted

**Accepted repository head:**
`9c349547c3b8ffa67baba07a5488a5a8edbba7d2`

**Implementation closure commit:**
`f9ad12fc9897076d128511615621841f0722d575`

**Verified Linux CI:**
Run 121 (`49442362391`), successful.

## 1. Acceptance

The WE-M1.4-P.3 implementation and its subsequent architectural corrections are formally accepted.

All ten architectural review findings, F-P3-01 through F-P3-10, are closed.

The ownership lifecycle closure is accepted, including:

- Non-consuming toolbar-state inspection.
- Stale command-target refusal.
- Same-generation selection supersession.
- Preservation of expected toolbar focus transitions.
- Synchronous native-selection verification before ordinary transaction dispatch.
- Independently attested toolbar command-target authorization.
- Projection integrity verification before canonical mutation.

No additional architectural correction milestone is required.

## 2. Accepted verification baseline

- 2,653 TypeScript unit tests across 111 files.
- 130 .NET tests.
- 53 pinned upstream fixtures.
- 4 engine browser tests.
- 9 live Blazor integration tests.
- 114 Playground browser tests.
- Successful Linux CI.
- Shared runtime identity.
- Default-production isolation.

Canonical engine artifact:

Bytes: `389556`

SHA-256:
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`

## 3. Governance

Preserve this acceptance record in:

`WebEditor/Docs/v2/milestones/WE-M1.4-P.3-Acceptance.md`

Reconcile the completion report, roadmap, migration log and relevant governance records.

Distinguish architectural acceptance from product-owner usability acceptance.

Product-owner usability verification remains pending.

Preserve all existing limitations and future interoperability requirements.

No source changes are requested by this acceptance instruction.

P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized until the next implementation directive is issued.

---

## 1. What this acceptance closes

| Item | Disposition |
|---|---|
| `WE-M1.4-P.3` interactive editing and basic formatting | **formally accepted** at head `9c349547c3b8ffa67baba07a5488a5a8edbba7d2`; the implementation closure commit is `f9ad12fc9897076d128511615621841f0722d575` |
| Architectural review findings **F-P3-01 … F-P3-10** | **all ten closed** — F-P3-01 and F-P3-02 by the P.3 implementation against the P.2c-R1 acceptance findings; F-P3-03, F-P3-04 and F-P3-10 by the correction delivery `95ef68fe3ccff1373700226d0bd6e8cf029e8abc`; F-P3-05 closed by the owner's acceptance of the CI-harness corrections at head `9f7fb5f32292b935479e5db6e89c1cffbf5a1b06` with runs 110 (`49219630073`) and 111 (`49222787647`) confirmed, with **no product implementation correction required**; F-P3-06 … F-P3-09 by the final architectural correction directive `milestones/WE-M1.4-P.3-Review-Directive.md` **1.1**, implemented at `33d53aa64fb57ce3cf9708fbbfda677e5b89aae4` |
| The **final review confirmation** properties | **accepted** — the command-target invalidation mechanism, the mandatory owned current selection at the dispatch boundary and the projection-integrity verdict consulted before `applyTransaction`, delivered at `a64a5a712e78af55ee18d42cdd3fe4a7369b3cea` and verified by run 117 (`49415819891`) |
| The **ownership lifecycle closure** | **accepted**, item by item: `peekTarget()`/`resolveTarget(consume)` so toolbar-state inspection reports a command target's three states without consuming invalidation evidence; refusal of a stale captured target rather than formatting another selection; supersession of a retained target by an unrelated selection change **inside the same generation pair**; preservation of the expected toolbar focus transition (a null current selection is not a change); synchronous re-derivation of the browser's selection through the ownership gate and coordinate bridge before an ordinary intent may dispatch; the independently attested `command-target` route as the **sole** exception; and `projectionIntegrity()` — including pending unauthorized DOM mutations — proved before canonical mutation. Delivered at `f9ad12fc9897076d128511615621841f0722d575`, verified by runs 119 (`49440325526`) and 121 (`49442362391`) |
| Further P.3 corrective milestones | **none required** — no `WE-M1.4-P.3-R1` and no additional review checkpoint |
| Linux CI verification | run **121 (`49442362391`)** on the accepted head, **independently confirmed successful** |
| Product-owner usability verification | **pending** — see §3 |
| `WE-M1.4-P.4`, `WE-M1.5`, `WE-M1.6`, `M2` | **unauthorized** until the next implementation directive is issued |
| The canonical engine | **unchanged** — 389 556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |

The accepted head is the **documentation head** of the P.3 arc, not the implementation commit: the implementation is
`f9ad12fc9897076d128511615621841f0722d575`, its documentation reconciliation is `0b7c904882eb332369df41ee3c3a68e7f784b839`,
and the accepted tree is the tip reached by the CI-evidence commit `9c349547c3b8ffa67baba07a5488a5a8edbba7d2`. All three heads
are green on Linux CI (runs 119, 120 and 121 respectively).

## 2. The accepted verification baseline

These are the figures the acceptance adopts as the baseline for the next authorized milestone. They are the figures measured
at the implementation closure commit and re-confirmed on the accepted head by Linux CI run 121; nothing in this acceptance
record re-measures them.

| Measure | Accepted value |
|---|---|
| TypeScript unit tests | **2 653 across 111 files** |
| .NET tests | **130** (`dotnet test WebEditor.slnx -p:WebEditorDevTooling=true`) |
| Pinned upstream fixtures | **53** (54 files recorded in `PROVENANCE.json`; 19 accept and 34 refuse dispositions matching their recorded expectations) |
| Engine browser tests | **4** |
| Live Blazor integration tests | **9** |
| Playground browser tests | **114** |
| Linux CI | run **121 (`49442362391`)** on `ubuntu-24.04`, **success**, attempt 1, started 2026-12-15T01:55:15Z, completed 02:01:52Z, with the `engine` job's strict type check, fixture provenance, Vitest unit tests, Playwright smoke tests and live Blazor interop steps green and the `host` job's .NET tests, **Playground browser integration tests** and **Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** steps green |
| Shared runtime identity | the Playground artifact imports the shared browser layer exactly once and carries no browser-layer payload; the served-page check reports every served module byte-identical to the artifact on disk |
| Default-production isolation | `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` are HTTP 404 in a default publication; `/js/engine/index.mjs` is served unchanged |
| Canonical engine artifact | **389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`** |
| Shared browser artifact at the accepted head | **164 036 bytes `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5`** |
| Playground artifact at the accepted head | **46 935 bytes `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404`** |

## 3. Architectural acceptance is not product-owner usability acceptance

Two different questions were asked about WE-M1.4-P.3, and they now have different answers.

| Question | Answer after this acceptance |
|---|---|
| Is the P.3 architecture, its implementation and its evidence **architecturally** sound, complete against the approved directive and free of open review findings? | **Yes** — accepted at head `9c349547c3b8ffa67baba07a5488a5a8edbba7d2`, with all ten findings closed and no further corrective milestone required |
| Is the Playground **usable** as a product — is its interaction ergonomics, toolbar affordance, editing feel and sample-document workflow acceptable to the product owner? | **Not established.** Product-owner usability verification remains pending, and it is a product judgement the architectural review does not substitute for |

The practical consequence is narrow and deliberate. Architectural acceptance closes the **engineering** review: the accepted
behaviour, contracts, allowances, refusal vocabulary and verification baseline are fixed, and a later milestone may not silently
redesign, revert or weaken them. It does **not** authorize WE-M1.4-P.4, and it does not claim that the Playground is ready for
product use. The instruction is explicit that P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized **until the next implementation
directive is issued**, and this record does not start one.

## 4. Limitations and future interoperability requirements preserved by this acceptance

Acceptance freezes these as the accepted state of P.3. None is reopened, none is presented as debt, and none is authorized for
change by this record.

| # | Preserved limitation or requirement | Status after acceptance |
|---|---|---|
| L-P3-01 | **Logical-only navigation** — visual-line, vertical, word and page navigation and `Home`/`End` are refused by name, not approximated | accepted as-is; **P.4 scope**, and P.4 is not authorized |
| L-P3-02 | **IME composition is refused, not supported** — ordinary Unicode editing works, IME input does not, and unsupported composition fails safely without corrupting the document | accepted as-is; deferred |
| L-P3-03 | **Full re-projection of an accepted result** — no incremental rendering; measured acceptable at 20 000 units on the verification machine | accepted as-is; a rendering redesign is not authorized |
| L-P3-04 | **Single-line plain-text clipboard only** — multiline, HTML-only, image and file payloads are refused | accepted as-is; rich-text clipboard remains step 6 of the product direction |
| L-P3-05 | **Colour and highlight authoring confined to the supported palettes** (8 text colours, 5 highlights) | accepted as-is |
| L-P3-06 | **Clipboard and document state are not externally atomic** for cut | accepted as-is, stated rather than papered over |
| L-P3-07 | **Toolbar state is `unavailable` when inspection exceeds `maxProjectedNodes`**, distinct from `mixed` | accepted as-is |
| L-P2c-03 / L-P2c-06 | the projection observer cannot see the projection root's own parent list (backed by the explicit host-relationship check), and horizontal stage scrolling | carried forward unchanged from P.2c |
| **Formatting interoperability** | simultaneous foreground `color` and `highlight` on one text run is **unrepresentable** in the accepted mark model: the pinned validator refuses the pair, the protection predicate treats such a run as protected, and `transactions/markMutation.ts` refuses a command that would create it | **remains a requirement on future DJSON formatting interoperability** — not P.3 debt, and not a change to the canonical specification or engine. **Superseded for the pair only (2026-12-21, WE-M1.4-A4):** DocumentPlatform **Amendment A4** (DJSON r0.4.1) declares the two marks independent and WebEditor has adopted the amended contract, so the pair is now an ordinary mark set at all three layers named here. This row stands as the P.3 acceptance record; see `WE-M1.4-A4-Completion.md` for the amended state |
| **History boundary** | no undo/redo, no inverse mapping, no snapshot history and no typing-grouping policy; only the current owned snapshot plus bounded transient interaction state is retained | accepted as-is; **WE-M1.5** would introduce history and is unauthorized |
| **Native formatting input** | native `formatText*` and `insertLink` mutation paths remain unsupported; browser formatting input is not a canonical mutation route | accepted as-is |
| **Layout scope** | no pagination, fixed layout or production document layout; unsupported and opaque content is preserved in the canonical snapshot and rendered as an explicit read-only placeholder | accepted as-is; rendering support is not mutation authorization |
| **Hyperlink inertness** | applied hyperlinks remain inert in the editor | accepted as-is |
| **Development isolation** | the Playground route, its assets and its sample documents are excluded from a default publication; **TD-67 remains closed** within its development-harness packaging scope | accepted as-is, on the isolation evidence re-run at the implementation closure commit |

## 5. Scope of this record

This checkpoint is **documentation only**. No source file, test, fixture, project file or published artifact changed, so the
identities in §2 stay valid without being rebuilt: the canonical engine at 389 556 bytes, the shared browser artifact at 164 036
bytes `baeb99bd…`, and the Playground artifact at 46 935 bytes `757511bc…`. The verification figures are **carried forward** from
the implementation closure commit and from Linux CI run 121 on the accepted head; the local suite was not re-run, following the
precedent that an acceptance record does not re-produce evidence that CI has already produced on the accepted tree. **TD-67's**
isolation evidence is likewise **not** re-verified a fourteenth time, because no artifact changed.

Documents reconciled by this acceptance: `WE-M1.4-P.3-Completion.md` (**1.6 → 1.7**, header status and new **§23**),
`ROADMAP.md` (**1.36 → 1.37**, revision sentence and the P-arc bullet), `migration-log-v2.md` (**1.43 → 1.44**, new entry),
`WE-TECHNICAL-DEBT.md` (**1.42 → 1.43**, acceptance revision paragraph and new **§31**),
`milestones/WE-M1.4-P-InteractionContract.md` (**→ 1.15**, new **§26**, which records acceptance without changing any rule in
§§1–25), `milestones/WE-M1.4-P-VerificationPlan.md` (**→ 1.16**, new **§17.12**, which adopts the §2 baseline without changing
§§1–17.11), and `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md` (**1.10 → 1.11**, governance-after-acceptance paragraph).
The preserved directives — `milestones/WE-M1.4-P.3-Directive.md`, `milestones/WE-M1.4-P.3-Review-Directive.md` and
`milestones/WE-M1.4-P.3-Ownership-Lifecycle-Directive.md` — are **not** edited.

## 6. Governance

**WE-M1.4-P.3 is closed as an engineering matter.** The next action is the product owner's usability verification and, separately,
the next implementation directive — not a P.3 correction, and not automatic continuation into P.4. **WE-M1.4-P.4, WE-M1.5,
WE-M1.6 and M2 remain unauthorized** until such a directive is issued, and a later milestone is never implicitly authorized by
an acceptance record.
