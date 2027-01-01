# WE-M1.6-CP0 — Completion Record

```
Document:     WE-M1.6-CP0-Completion
Checkpoint:   WE-M1.6-CP0
Milestone:    WE-M1.6 — Production Editor and Blazor Integration
Directive:    WE-M1.6-CP0-Directive, revision 1.0
Revision:     1.1
Date:         2026-12-31
Status:       Conditionally accepted — corrective delivery WE-M1.6-CP0-R1 in review
```

---

## 1. Disposition

WE-M1.6-CP0 is **delivered**. It is a documentation-only architectural planning checkpoint. The
architecture is specified to the point where it can be reviewed.

**This record does not claim architectural acceptance.** The Project Lead has not yet reviewed the
proposed decisions. No ADR has been accepted. No implementation checkpoint is authorised. WE-M1.6-A
remains **not authorised**. The review that has since taken place is recorded in **§10** as **conditional**
acceptance only.

---

## 2. What CP0 establishes

| Deliverable | Path | Owns |
|---|---|---|
| Directive | `Docs/v2/milestones/WE-M1.6-CP0-Directive.md` | The authorisation as received, and the verified entry baseline |
| Architecture plan | `Docs/v2/milestones/WE-M1.6-ArchitecturePlan.md` | WP1 inventory, WP2 boundaries and packaging, WP5 assets and isolation, WP6 UI, article-page integration, the decision register AD-C16-01…AD-C16-10, proposed ADR amendments |
| Host integration contract | `Docs/v2/milestones/WE-M1.6-HostIntegrationContract.md` | WP3 typed host API, document ownership, notification semantics, bounded transport, WP4 lifecycle state machine, interop surface, open questions |
| Implementation plan | `Docs/v2/milestones/WE-M1.6-ImplementationPlan.md` | WP7 capability-boundary reconciliation, checkpoints A–D with scope, dependencies, exit criteria and identified boundary adjustments |
| Verification plan | `Docs/v2/milestones/WE-M1.6-VerificationPlan.md` | The verification matrix, automated requirements, manual acceptance scenarios, regression gates, production isolation requirements I-1…I-8, deferred limitations |
| Completion record | this document | Delivery summary, evidence, unresolved questions |
| Proposed ADR | `Docs/v2/adr/ADR-014-ProductionEditorComponentAndHostIntegration.md` | Decisions AD-E01…AD-E10, **status: proposed** |

Each contract has exactly one authoritative home; the other documents reference it rather than
restating it.

---

## 3. Changed files

**New (7):**

```
Docs/v2/milestones/WE-M1.6-CP0-Directive.md
Docs/v2/milestones/WE-M1.6-ArchitecturePlan.md
Docs/v2/milestones/WE-M1.6-HostIntegrationContract.md
Docs/v2/milestones/WE-M1.6-ImplementationPlan.md
Docs/v2/milestones/WE-M1.6-VerificationPlan.md
Docs/v2/milestones/WE-M1.6-CP0-Completion.md
Docs/v2/adr/ADR-014-ProductionEditorComponentAndHostIntegration.md
```

**Modified (5), all governance documents:**

| File | Revision | Change |
|---|---|---|
| `Docs/v2/ROADMAP.md` | 1.77 → 1.78 | WE-M1.6 entry corrected from "not authorised" to "authorised at CP0 planning scope only", with A–D listed as not authorised and the proposed-decision record added; the status line at the head is extended accordingly |
| `Docs/v2/WE-FUNCTIONAL-PARITY.md` | 1.11 → 1.12 | The Undo/redo row is reconciled: engine, browser and Playground UI are delivered and accepted under ADR-013; the remaining target is the production UI at WE-M1.6-C |
| `Docs/v2/WE-TECHNICAL-DEBT.md` | 1.72 → 1.73 | A revision note recording the TD-73 / TD-74 erratum; no item opened, closed, reopened or re-scoped |
| `Docs/v2/migration-log-v2.md` | 1.91 → 1.92 | A CP0 entry appended |
| `Docs/v2/milestones/WE-M1.5-Acceptance.md` | 1.0 → 1.1 | An erratum section appended; the body is left exactly as written |

**No other file of any kind was touched.** `git status --porcelain` at delivery shows exactly the
twelve paths above and nothing else. No C#, TypeScript, Razor, JavaScript, test, project, build,
CI, specification or generated asset file was modified.

---

## 4. Entry baseline re-verification

| Item | Expected | Observed |
|---|---|---|
| Repository HEAD | `8353044338343894b96da670485291078444d636` | matches |
| Working tree | clean | clean before delivery |
| Accepted WE-M1.5 implementation revision | `4d82f4718b8cec078c6d3b6d64de838c277b9cde` | present in history |
| Engine artifact | 424 678 bytes | matches |
| Engine SHA-256 | `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` | matches |
| Browser artifact | 260 723 bytes, `3b32993357a309f8e441d34f8d2465e50f5dc230ab0a3b0c8c90a29a9e780ce1` | matches |
| Playground artifact | 58 921 bytes, `1b85c096d860bfd97a55e4a6e48b47d4758cbb42bdd7cffa819c276320cbac60` | matches |
| Verification-harness artifact | 14 568 bytes, `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | matches |

No unexpected baseline change was found.

---

## 5. Proposed architectural decisions

All are **Proposed — awaiting Project Lead approval**. None is asserted as accepted.

| ID | Decision | Authoritative location |
|---|---|---|
| **AD-C16-01** | The reusable component lives in a **Razor Class Library** consumed by `WebEditor.csproj` and by future hosts. Keeping it inside the application project and shipping only the browser artifacts are both compared and rejected | ArchitecturePlan §2.3, §9 |
| **AD-C16-02** | The accepted shared browser artifact becomes **production-available unchanged** and digest-pinned; a stripped production variant is deferred. ADR-012's **Q-P09** is superseded for the module's *availability* while **AD-P08** isolation is strengthened | ArchitecturePlan §6, §9 |
| **AD-C16-03** | **One production browser adapter inside the shared browser layer**, with the engine-capacity refusal and response-budget fitting moved out of the Playground host | ArchitecturePlan §6, §9 |
| **AD-C16-04** | A **per-instance engine root claim**, released on dispose, replacing the single fixed Playground root name | ArchitecturePlan §9 |
| **AD-C16-05** | Host API shape: **whole-document transport**; `Execute(command)`, `selectionChanged` and `resourceRequested` are **not** adopted, and notifications carry bounded scalars only | HostIntegrationContract §3, §5 |
| **AD-C16-06** | One `maxDocumentTransportBytes` allowance — default **256 KiB**, ceiling **512 KiB** — enforced in both directions with a typed refusal; `maxImportBytes` is not widened and **no SignalR limit is raised** | HostIntegrationContract §6 |
| **AD-C16-07** | Lifecycle: Blazor **rerendering is inert** against the browser-owned surface, and **circuit loss is terminal** for the instance | HostIntegrationContract §7 |
| **AD-C16-08** | The production toolbar is **component-owned and capability-exact** | ArchitecturePlan §7 |
| **AD-C16-09** | The article-page integration is **additive**; v1 retirement is out of scope for WE-M1.6 | ArchitecturePlan §8 |
| **AD-C16-10** | **Split document ownership** with a component-minted opaque change token; explicit export is the only path to saved bytes, and the host sees history **availability** only | HostIntegrationContract §4, §5 |

**Proposed ADR amendments** (ArchitecturePlan §9.1): ADR-005 (transport-limit disposition),
ADR-012 (production availability of the shared browser module). Both are recorded as pending
approval. **No accepted ADR file was edited.** ADR-014 is added as a new proposed record.

---

## 6. Verification evidence actually obtained

Executed on this machine:

| Gate | Result |
|---|---|
| `git status --porcelain` | exactly the twelve documentation paths; no implementation file changed |
| Artifact identity re-hash | engine 424 678 B `fcf8b97c…`, browser 260 723 B `3b329933…`, Playground 58 921 B `1b85c096…`, verification harness 14 568 B `d96ca5ed…` — all match the pinned values in `tools/verify-production-isolation.mjs` |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **Passed 130, Failed 0, Skipped 0** |
| `dotnet build WebEditor/WebEditor.csproj` at default `WebEditorDevTooling=false` | Build succeeded, 0 warnings, 0 errors — the default-production application build is intact |
| Documentation encoding integrity | every new file is UTF-8 without BOM, all line endings CRLF, zero bare LF, non-ASCII characters preserved |
| Planning delivery commit | `bbf5e97b1a1be0ec4600369d02c68ecfdfbb6a88` on `master` — the six milestone documents, proposed ADR-014 and the five governance reconciliations |
| CI transcription commit | `56b439e570c002674100b42c341e456c1fa58a96` on `master`; `origin/master` confirmed at the same revision |
| Linux CI at the planning delivery head | run **209** (`53123589149`) **completed / success** on the first attempt — `engine` job `164504146762`, `host` job `164504530772` |
| Linux CI at the transcription head | run **210** (`53124746351`) **completed / success** on the first attempt — `engine` job `164507767174`, `host` job `164508164938` |

Not executed on this machine — **verification limitation**:

| Gate | Why |
|---|---|
| `npm run typecheck` | Node.js and npm are not installed on this machine |
| `npm run test:unit` (3 207 tests) | same |
| `npm run test:playground` (254 Chromium tests) | same |
| `npm run test:blazor` (Playwright interop harness) | same |
| `npm run test:production-isolation` | same |

These gates did not run on this machine. They are unchanged by CP0 — no source, test or configuration
file was modified — and they ran on **Linux CI run 209** at the delivered head, where every step of both
jobs succeeded: the `engine` job through strict typecheck, the engine build publishing the Blazor asset,
fixture provenance, the Vitest unit suite, the Playwright smoke tests and the live Blazor host interop
test; the `host` job through the .NET build and publish, the .NET tests, the Playground browser integration
tests and Default-production isolation. **No result is claimed here for any gate that did not run here** —
the counts quoted above for the TypeScript and Playground suites are the baseline figures recorded in the
directive, not measurements taken during CP0. Both runs executed the full gate set on `ubuntu-24.04`, and
because the workflow runs on every push, a further documentation-only transcription is itself covered by the
run it triggers.

The `NU1903` warning about `Microsoft.Extensions.Validation 10.0.13` during the .NET restore is
pre-existing and unrelated to CP0.

---

## 7. Unresolved questions

Recorded in HostIntegrationContract §10. They require Project Lead input before WE-M1.6-B:

1. **Q1 — Transport ceiling.** The accepted ADR-005 / SEC-08 discrepancy leaves the effective
   whole-document transport ceiling ambiguous. CP0 proposes a bounded strategy and refuses to raise
   limits, but the final ceiling and its enforcement point need approval.
2. **Q2 — Change-notification granularity.** Whether the host receives one notification per committed
   transaction or a coalesced notification per user action affects RiverAtrium's save batching.
3. **Q3 — Revision identity ownership.** `snapshot.getRevision()` is session-local and the engine
   states that identity is not revision. CP0 proposes a component-minted opaque change token; the
   Project Lead must confirm the host's persistence identity.
4. **Q4 — Read-only versus disabled.** Whether these are one state or two, and what each forbids.
5. **Q5 — Circuit reconnection.** Whether a Blazor circuit loss may re-attach to a surviving browser
   session or must always rebuild it.
6. **Q6 — Reference integration presentation.** Whether the article-page reference integration is a
   route, a query-parameter variant of the existing page, or a separate page.
7. **Q7 — Packaging review.** Whether the Project Lead accepts keeping the component in the existing
   project (AD-C16-02) or prefers a separate Razor Class Library now.

---

## 8. Governance boundary

- WE-M1.5 remains closed and accepted. It was not reopened. The WE-M1.5 acceptance record was
  amended only by the appended TD-73 / TD-74 erratum at revision 1.1.
- TD-72, TD-73, TD-74, the extreme coordinate-index availability limitation and the formatting-heavy
  history retention limitation are preserved unchanged.
- No benchmarking, native IME investigation, or implementation work was initiated.
- WE-M1.6-A, -B, -C and -D remain **not authorised**. They are planning boundaries only.
- Architectural acceptance is the Project Lead's to record, not this checkpoint's.

---

## 9. Next action

The Project Lead reviews this delivery and either accepts, amends or rejects AD-C16-01…AD-C16-10,
AD-E01…AD-E10 and the proposed ADR-005 / ADR-012 amendments. Only after that review, and a
separate authorisation, may WE-M1.6-A begin.

---

## 10. Conditional acceptance recorded at CP0-R1

*(appended at revision 1.1; §§1–9 above are unchanged)*

The Project Lead reviewed this delivery at head `d4eba8b82b92e1cd883baa533ac8267480de8bfb`, with Linux CI run
211 (`53125914957`) independently verified, and recorded WE-M1.6-CP0 as **conditionally accepted**: the architecture
direction and the proposed ADR-014 are approved as appropriate CP0 deliverables, and seven corrections —
**F-C16-01** through **F-C16-07** — were issued and are addressed in `WE-M1.6-CP0-R1-Completion.md`.

CP0 is therefore **not finally accepted**. Where a corrective finding applies, the positions in §§2–9 above are
superseded by the revision 1.1 planning documents, ADR-014 revision 1.1, and the superseded-position tables
(HostIntegrationContract §11, ArchitecturePlan §9.2).

The unresolved questions in §7 are narrowed by the corrective delivery: **Q1** by bounded chunked transfer
(**F-C16-02**), **Q2** by latest-state coalescing (**F-C16-04**), **Q3** by a browser-minted token with token-qualified
saved-state acknowledgement (**F-C16-04**), **Q4** by declining a distinct disabled state (**F-C16-07**), **Q5** by
browser-detected disconnection that preserves the instance, with full reconnection reconstruction still deferred
(**F-C16-05**), and **Q7** by the separate Razor Class Library (**F-C16-06**). **Q6** — the reference integration's
presentation — remains open for review.
