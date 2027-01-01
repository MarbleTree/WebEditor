# WE-M1.6-CP0-R1 — Completion Record

```
Document:     WE-M1.6-CP0-R1-Completion
Checkpoint:   WE-M1.6-CP0-R1
Milestone:    WE-M1.6 — Production Editor and Blazor Integration
Directive:    WE-M1.6-CP0-R1, revision 1.0
Revision:     1.2
Date:         2026-12-31
Status:       Delivered — targeted closure delivered; awaiting final Project Lead architectural review
```

---

## 1. Disposition

WE-M1.6-CP0-R1 is **delivered**. It is a documentation-only corrective planning checkpoint. It corrects seven
review findings against the conditionally accepted WE-M1.6-CP0 delivery and leaves the corrected contracts ready for
Project Lead review.

**A targeted closure of this same checkpoint has also been delivered** (§10). The corrective round's direction was approved
and **F-C16-01 closed**; five further conditions — **C01**–**C05** — were resolved **within CP0-R1**, not as a separate
CP0-R2 milestone. No broad architectural planning round was reopened to do it.

**This record does not claim architectural acceptance.** CP0 remains **conditionally accepted**, not finally accepted.
No ADR has been accepted. No implementation checkpoint is authorised, and **WE-M1.6-A remains not authorised**.

---

## 2. Entry baseline, as verified

| Item | Expected | Verified |
|---|---|---|
| HEAD | `d4eba8b82b92e1cd883baa533ac8267480de8bfb` | matches |
| Working tree | clean at entry | clean |
| Canonical engine artifact | 424 678 B / `fcf8b97c…` | 424 678 B / `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` |
| Shared browser artifact | 260 723 B / `3b329933…` | 260 723 B / `3b32993357a309f8e441d34f8d2465e50f5dc230ab0a3b0c8c90a29a9e780ce1` |
| Playground bundle | — | 58 921 B / `1b85c096d860bfd97a55e4a6e48b47d4758cbb42bdd7cffa819c276320cbac60` |
| Blazor interop verification harness asset | — | 14 568 B / `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` |

No unexpected baseline change was found, so nothing was silently adopted.

---

## 3. Finding-by-finding resolution

| # | Finding | Resolution | Recorded in |
|---|---|---|---|
| **F-C16-01** | Shared browser artifact identity contradiction | **Three identities are now distinguished:** the CP0 baseline browser artifact (260 723 B / `3b329933…`, a historical record only), the canonical engine artifact (must remain byte-identical, re-pinned unchanged), and the **future authorized shared browser artifact**, whose identity is **acquired** at WE-M1.6-A by a five-step procedure — adapter and relocated helpers land, module is rebuilt, bytes and SHA-256 are measured, the isolation gate is revised **in the same change** to pin them as *present*, and B/C/D re-verify that identity unchanged. AD-C16-03 now states that it **causes** the identity change; a stripped production variant is still rejected. | ADR-014 **AD-E02** / **AD-E03**; ArchitecturePlan §6.2, §6.3, **AD-C16-02**, **AD-C16-03**, §9.2; ImplementationPlan A scope and A-1/A-6; VerificationPlan matrix 2, 2a, gate I-2 |
| **F-C16-02** | Raw-document ceiling is not a message ceiling | **Bounded chunked transfer replaces the raw-size ceiling.** `maxDocumentTransferBytes` default **2 MiB**, ceiling **8 MiB**, deliberately **equal to** the accepted `maxImportBytes` so transport is reconciled with — not bypassing or widening — the import boundary; `maxTransferChunkBytes` default **48 KiB** of encoded payload. Transfer identity, sequence, aggregate byte count, whole-payload digest, atomic publication through the accepted prepare-then-commit path, cancellation and cleanup are specified; at most one transfer is in flight per instance. The **effective message ceiling is a measured quantity** pinned by A-stage boundary cases using the accepted 30 000- and 60 000-character workloads, which must **load, edit and export successfully**. Growth past an ordinary message limit is solved because the message limit is no longer the document limit; a document past the aggregate allowance yields a named `documentTransferLimitExceeded` refusal with the document left dirty and the save unacknowledged. No per-keystroke whole-document serialization check. **SEC-08 stays Open at WE-M5.3.** | ADR-014 **AD-E06** and Consequences; HostIntegrationContract §6.2, §6.3, §8; ArchitecturePlan **AD-C16-06**, §9.1, §9.2; ImplementationPlan A scope item 3, A-8, A-9, B-3, B-4, §2.5; VerificationPlan matrix 16, 17, §6 rules, M-8 |
| **F-C16-03** | Operation ordering and replacement | **One totally ordered operation sequence per instance** with named **linearization points**. A result that reached its linearization point is **always delivered**, even if a later operation was issued and refused. Three outcomes are distinguishable: **refused** (`Committed=false`, `DocumentPreserved=true`), **committed and acknowledged**, and **committed with acknowledgement lost** (`Committed=true`, `acknowledgementLost=true`). Replacement requires a matching `expectedChangeToken` (`changeTokenMismatch`) and explicit `discardUnexportedEdits` (`unexportedEditsExist`). Cancellation before commit cancels; cancellation after commit is refused as a rollback. Recovery from an unknown outcome is an idempotent re-export compared by token. No second document authority is introduced. | HostIntegrationContract §4.2, §4.3, §4.5–§4.8, §11; ADR-014 **AD-E12**; ArchitecturePlan **AD-C16-11**; ImplementationPlan B-5, B-6, B-7; VerificationPlan matrix 12, 12a, 13 |
| **F-C16-04** | Notifications, tokens and saved state | **A narrow browser-local commit observer is added alongside — not in place of — the accepted history observer**, with kinds `commit`, `restored`, `replaced`, `noChange`, `refused`, `selection`, `projection`, `mode` and `historyAvailability`, derived from the existing `TransactionOutcome` fields (`status`, `canonicalAdvanced`, `snapshotGeneration`, `projectionGeneration`) rather than from an invented engine identity. The change token is minted **synchronously at the commit point in the browser**. **Dirty is browser-owned** (`dirty = currentToken != savedToken`); **saved is host-owned** through token-qualified `ConfirmSavedAsync(token)` that refuses `staleSavedToken`, so saving an older export cannot mark a newer state clean. Notification delivery is **coalesced to the latest state in one pending slot per instance** (the CP0 queue of 16 is replaced), driven by the observer and **not** by undo-group closure or history-recording success; a throwing host callback is reported once as `hostCallbackFailed` without rolling back the document. The accepted history grouping architecture is unchanged. | HostIntegrationContract §5.1–§5.4, §4.7, §11; ADR-014 **AD-E13**; ArchitecturePlan **AD-C16-10**, **AD-C16-12**; ImplementationPlan B-2, A scope; VerificationPlan matrix 10, 10a |
| **F-C16-05** | Circuit disconnection and disposal ownership | **Detection moves browser-side**, using the reconnect-state events the existing `ReconnectModal.razor.js` already uses (`show` / `hide` / `failed` / `rejected`, `Blazor.reconnect()` true / false / throw, `Blazor.resumeCircuit()`, `location.reload()`), because a `JSDisconnectedException` is observable only when a call is already attempted. **`Disconnected` is not `Detached`:** the instance keeps its document, edits and history, continues to authorise editing browser-side, and marks committed edits unsaved. A successful reconnection to the **same** circuit keeps the **same** component instances and only re-synchronises — CP0's "a reconnected circuit is a new component instance" is corrected; full reconnection **reconstruction** remains deferred. Duplicate attachment is prevented browser-side by the root claim plus an attachment record keyed to the instance token. Disposal uses a browser-layer **release latch**: each resource is released **exactly once**, the root claim is released in the same commit as an **accepted** `dispose()`, and a declined disposal reports `DisposeFailed` while keeping ownership explicit. Browser-side cleanup runs even when interop is unavailable. Retry is **bounded** and driven by the browser's update-completion event — never a timer or the existing unbounded document-visibility loop. | HostIntegrationContract §3.1, §3.7, §7.1–§7.10, §11; ADR-014 **AD-E08**, **AD-E11**; ArchitecturePlan **AD-C16-07**, **AD-C16-13**; ImplementationPlan B-10, B-12; VerificationPlan matrix 15, 16, 16a, M-9 |
| **F-C16-06** | RCL asset ownership and staged gates | **`WebEditor.Component` owns its static web assets** — canonical engine artifact, shared browser artifact, component interop adapter surface and component CSS — and an independent Blazor host consumes them by project reference alone, resolving fingerprinted URLs from its own static web asset manifest, with no reference to `WebEditor.csproj` and no hand-copied JavaScript. The one-engine-module identity rule is preserved: exactly one copy of each artifact reaches the consumer's asset set, and no publish output is nested in the consumer (the `BLAZOR106` condition). Hosting requires an **interactive** render mode. Staging is corrected so **A verifies the browser adapter, the acquired asset identity and production asset isolation without the production Razor component**; B verifies the reusable component and its lifecycle in an **independent consumer**; C verifies the production UI and reference route; D verifies the complete integration. | ADR-014 **AD-E14**; ArchitecturePlan §6.3 new rows, **AD-C16-14**, §9.1; ImplementationPlan §1 note, B scope item 7, B-14, B-15, §7 rows; VerificationPlan matrix 18a, gate I-9, I-10, I-11; HostIntegrationContract **§8.1** and §11 row 7 |
| **F-C16-07** | Initialization, mode and toolbar interaction | **Four document states are defined:** attached with no document, valid empty canonical document, loaded canonical document, and a **refused initial load** that stays attached and reports the failure — never silently replaced by an empty document. `NewDocumentAsync()` maps to the accepted `newEmpty()`; supplying no initial document leaves the component attached and visibly not-ready-to-edit. `InitialDocumentName` is **removed** — the host owns names and metadata outside the canonical document contract. Mode precedence is a **request acknowledged by the browser**; no claim is made that a host parameter applied synchronously before acknowledgment. Razor may render the toolbar while selection-dependent command handling stays browser-local, preserving the accepted transient command-target capture, authorization, stale-target refusal and release behaviour. **`CanUndo` and `CanRedo` are derived independently** from `historyAvailability().undo` and `.redo` — the accepted session already returns separate booleans, so a single `HistoryAvailable` value is insufficient. | HostIntegrationContract §2, §3.1, §3.5, §7.3, §10 Q8, §11; ADR-014 **AD-E15**; ArchitecturePlan **AD-C16-15**; ImplementationPlan C scope and C-3, §2.3; VerificationPlan matrix 8, 11, 14, 19a, M-10 |

---

## 4. Files changed

| File | Change |
|---|---|
| `Docs/v2/milestones/WE-M1.6-CP0-R1-Directive.md` | **New.** The authorization as received, the reviewed baseline, the approved direction, the seven findings, required deliverables and the authorization boundary |
| `Docs/v2/milestones/WE-M1.6-CP0-R1-Completion.md` | **New.** This record |
| `Docs/v2/adr/ADR-014-ProductionEditorComponentAndHostIntegration.md` | Revision 1.0 → **1.1**. AD-E02 rewritten to the three-identity model with the acquisition procedure; AD-E03 given its consequence; AD-E06 replaced by bounded chunked transfer; AD-E08 replaced by browser-side reconnect detection; AD-E10 amended; **AD-E11…AD-E15 added**; Consequences updated including the SEC-08 milestone discrepancy; Amendments table populated with all seven findings |
| `Docs/v2/milestones/WE-M1.6-HostIntegrationContract.md` | Revision 1.0 → **1.1**. Ownership table, §2 parameters (`InitialDocumentName` removed), §3.1 lifecycle states, §3.2 `LoadAsync(expectedChangeToken, discardUnexportedEdits)` and `NewDocumentAsync()`, §3.3 `Committed` and `ConfirmSavedAsync`, §3.5 `CanUndo` / `CanRedo`, §3.6 fault table, §3.7 `EditorDisposeResult`, §4.2 linearization policy, §4.7 latest-state coalescing, §5.1–§5.4 commit observer / token / dirty-saved, §6.2 bounded transfer, §7.1–§7.10 lifecycle, §8 chunked interop surface, a new **§8.1 hosting and render-mode requirements**, §9, §10 open questions, and a new **§11 superseded CP0 positions** table |
| `Docs/v2/milestones/WE-M1.6-ArchitecturePlan.md` | Revision 1.0 → **1.1**. §6.2 three-identity model, §6.3 revised gate rows, AD-C16-02 / AD-C16-03 / AD-C16-06 / AD-C16-07 revised, **AD-C16-11…AD-C16-15 added**, §9.1 ADR-amendment table updated with the SEC-08 milestone discrepancy, and a new **§9.2 superseded CP0 positions** table |
| `Docs/v2/milestones/WE-M1.6-ImplementationPlan.md` | Revision 1.0 → **1.1**. WE-M1.6-A scope and exit criteria A-1…A-9 with identity acquisition and transfer boundary cases; WE-M1.6-B scope and exit criteria B-1…B-15 including the independent consumer; WE-M1.6-C scope and C-3; §2.3 history row; §2.5 document-scale paragraph; §7 boundary-adjustment table |
| `Docs/v2/milestones/WE-M1.6-VerificationPlan.md` | Revision 1.0 → **1.1**. Matrix rows 1, 2, 2a, 8, 10, 10a, 11, 12, 12a, 13, 15, 16, 16a, 17, 18, 18a, 19, 19a; §6 measurement rules; gate requirements I-2, I-8, I-9, I-10, I-11; manual scenarios M-8, M-9, M-10; §8 deferred limitations including the SEC-08 discrepancy; new **§10 traceability from the CP0-R1 findings to verification** |
| `Docs/v2/milestones/WE-M1.6-CP0-Completion.md` | Revision 1.0 → **1.1**. A new **§10 conditional acceptance recorded at CP0-R1** section; §§1–9 unchanged apart from the disposition sentence pointing to it |
| `Docs/v2/migration-log-v2.md` | Revision 1.92 → **1.93**, with the CP0-R1 entry appended |
| `Docs/v2/ROADMAP.md` | Revision 1.78 → **1.79**, WE-M1.6 entry noting the corrective checkpoint |

Historical entries were not rewritten. Where CP0 text is superseded, the superseded position is preserved in a
dedicated table (HostIntegrationContract §11, ArchitecturePlan §9.2, ADR-014 Amendments) so the review trail stays
readable. The **targeted closure** (§10) then revised the same five documents again — HostIntegrationContract to **1.2**
with a new **§11.1**, ArchitecturePlan to **1.2** with a new **§9.3**, ImplementationPlan to **1.2**, VerificationPlan to
**1.2** with a new **§11**, and ADR-014 to **1.2** with Amendments **8–12** — leaving the CP0-R1 positions traceable in
those new tables rather than rewriting them.

---

## 5. Proposed decisions added by this checkpoint

| Register | Decision | Subject |
|---|---|---|
| ADR-014 | **AD-E11** | Exactly-once resource release with a typed declined-disposal result |
| ADR-014 | **AD-E12** | One totally ordered operation sequence with named linearization points |
| ADR-014 | **AD-E13** | Browser-local commit observer, browser-owned dirty state, host-owned token-qualified saved state |
| ADR-014 | **AD-E14** | The component library owns its static web assets; independent-host consumption |
| ADR-014 | **AD-E15** | Four document states, acknowledged mode transitions, independent Undo and Redo availability |
| ArchitecturePlan | **AD-C16-11 … AD-C16-15** | The architectural counterparts of AD-E11 … AD-E15 |

Every decision remains **Proposed — awaiting Project Lead approval**.

---

## 6. Verification actually performed at this checkpoint

| Gate | Command | Result |
|---|---|---|
| .NET tests | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **Passed! Failed: 0, Passed: 130, Skipped: 0, Total: 130** (net10.0) |
| Default-production build | `dotnet build WebEditor/WebEditor.csproj` | **Build succeeded. 0 Warning(s) 0 Error(s)** |
| Asset digests | SHA-256 of the four generated assets | All four **unchanged** from the accepted baseline (§2 above) |
| Document encoding | lone-LF count and em-dash count per revised file | **loneLF = 0** in every revised file; CRLF preserved; non-ASCII punctuation intact |
| Diff scope | `git diff --stat` | Documentation files only — no C#, TypeScript, Razor, JavaScript, test, project, build, CI or generated artifact touched |

### Verification limitation

**Node.js and npm are not installed in this environment**, so `npm run test:unit` (3 207 tests / 131 files),
`npm run test:playground` (254 tests), `npm run test:blazor` and `npm run test:production-isolation` **could not be
executed locally**. They are reported as **not executed here**, not as passing. Linux CI is the authoritative execution
for those suites at the delivered HEAD, and the CP0 baseline values above are cited as prior evidence only.

No proposed WE-M1.6 verification was executed, and none is claimed.

### Delivered head and CI record

| Identity | Value |
|---|---|
| Delivery commit | `1a304f4e7b18bbcae320b996ccab30e4192d3bc9` |
| Linux CI run | **212** (`53180173898`) — **success**, first attempt, `ubuntu-24.04` |
| `engine` job | `164681870068` — strict typecheck, the engine build publishing the Blazor asset, fixture provenance, the Vitest unit suite, the Playwright smoke tests and the live Blazor host interop test |
| `host` job | `164682438637` — the .NET build and publish, the .NET tests, the Playground browser integration tests and Default-production isolation |

Run 212 is the authoritative execution of the suites that could not run locally, and it executed the full gate set at
the delivery commit above. This identity is recorded by a following documentation-only commit, which is itself covered
by the run it triggers; no result is claimed here for a run that has not completed.

---

## 7. Unresolved questions submitted for Project Lead review

Recorded in HostIntegrationContract §10. They require Project Lead input before WE-M1.6-B:

**Refined by the targeted closure.** Questions 3, 4 and 6 below state the CP0-R1 positions; the closure replaced them — the
chunk and aggregate numbers became a **derivation method** with three distinct boundaries, and the save-recovery question
became a **contract requirement** (the bounded recovery export path). Three further questions were added at the closure:
whether an initial host-supplied document is already persisted (**proposed: no, it is an unsaved import**), whether a
document stays dirty after a recovery-only export (**proposed: yes**), and whether `SyncStateAsync()` is the general
reconciliation tool (**proposed: always available, required after `Outcome = Unknown` and after a failed final
notification**). Those rows are in HostIntegrationContract §10 rows 11–13.

| # | Question | Position taken |
|---|---|---|
| 1 | Should a "disabled" host state exist alongside read-only? | **No** — the accepted session's `Suspended` is an internal safety state surfaced through faults, not a host mode |
| 2 | Is session-local `Revision` or `ChangeToken` the host's persistence identity? | **`ChangeToken`** — the engine states that identity is not revision |
| 3 | What are the right `maxTransferChunkBytes` and aggregate defaults? | Proposed 48 KiB and 2 MiB / 8 MiB; the **effective message ceiling is a measured quantity**, and the measurement requirement — not the specific numbers — is the contract |
| 4 | Should the aggregate bound equal the accepted import allowance, or be tighter? | Proposed **equal**, so transport never accepts what the browser layer would refuse. A tighter bound is a review input; a **wider** one is not permitted |
| 5 | Should same-circuit reconnection re-authorise editing, or should the instance stay terminal? | Proposed re-authorise from retained browser state; full reconnection **reconstruction** stays deferred. **This is the sharpest question in the corrective and needs explicit approval** |
| 6 | Should a document above the aggregate bound get a dedicated save-recovery UX at WE-M1.6? | Proposed a named refusal and a stated presentation only; a recovery flow is a larger change and is not authorised here |
| 7 | Is `DisposeFailed` recoverable, or should the host be told to reload? | Proposed recoverable by retry on a bounded schedule with browser-side release at teardown; the attempt count is a review input |
| 8 | Does the host need a document *name*? | **No** — removed from the component under **F-C16-07** |
| 9 | Should `IJSStreamReference` be the chunking mechanism where available? | The contract is **transport-agnostic**; a host's streaming primitive may implement it. What must be verified is identity, ordering, integrity, atomic publication, cancellation and cleanup |
| 10 | SEC-08's resolution milestone is **WE-M1.2** in ADR-005 line 29 and **WE-M5.3** in `WE-SECURITY-REGISTER.md` line 42 | **Unresolved documentation discrepancy.** This delivery follows the register (WE-M5.3) and submits the discrepancy for reconciliation; no file was edited to settle it |

---

## 8. Governance boundary

- WE-M1.5 remains closed and accepted. It was not reopened.
- **TD-72**, **TD-73**, **TD-74**, the extreme coordinate-index availability limitation and the formatting-heavy
  history retention limitation are preserved unchanged.
- No C#, TypeScript, Razor, JavaScript, test, project file, build configuration, CI configuration or generated artifact
  was modified. No streaming, chunked transfer, notification, lifecycle or production component was implemented.
- No benchmarking and no native IME investigation was initiated.
- **SEC-08 remains Open.** This delivery narrows the production editor path's exposure in the contract and explicitly
  does not claim resolution.
- WE-M1.6-A, -B, -C and -D remain **not authorised**. They are planning boundaries only.
- Architectural acceptance is the Project Lead's to record, not this checkpoint's. **CP0 is conditionally accepted,
  not finally accepted.**

---

## 9. Next action

The Project Lead reviews the revision 1.1 contracts and ADR-014 and either accepts, amends or rejects AD-C16-01…AD-C16-15,
AD-E01…AD-E15 and the proposed ADR-005 / ADR-012 / ADR-013 amendments, and resolves the open questions in §7 —
question 5 (same-circuit reconnection) being the one that most changes the shipped behaviour. Only after that review,
and a separate authorisation, may WE-M1.6-A begin.

**As amended by the targeted closure:** the Project Lead reviews the **revision 1.2** contracts and ADR-014 revision **1.2**,
in which the five closure conditions are resolved. Question 5 remains the sharpest, now refined by **C04** to "suspend while
disconnected, then resume to the host's current authorization". **WE-M1.6-A remains not authorised** until that final review
accepts the closure.

---

## 10. Targeted closure of WE-M1.6-CP0-R1

```
Delivered:    Targeted closure, within CP0-R1 (no separate CP0-R2 milestone)
Conditions:   C01–C05
Reviewed:     HEAD 62ca42471336419bcecc945625aac0e41bbd70bf, Linux CI run 213 (53181970578) — success
Disposition:  The revised architecture direction is approved; F-C16-01 is closed; the Razor Class Library, staged
              production integration, initialization-state and toolbar recommendations are accepted
Scope:        Documentation only. No broad planning round; only the five conditions were resolved.
```

### 10.1 Entry baseline, as verified

| Item | Expected | Verified |
|---|---|---|
| HEAD and origin | `62ca42471336419bcecc945625aac0e41bbd70bf` | matches, working tree clean |
| Canonical engine artifact | 424 678 B / `fcf8b97c…` | unchanged |
| Shared browser artifact | 260 723 B / `3b329933…` | unchanged |
| Playground bundle | 58 921 B / `1b85c096…` | unchanged |
| Blazor interop harness asset | 14 568 B / `d96ca5ed…` | unchanged |
| Regression gates | 3 207 TypeScript / 254 Chromium / 130 .NET, production isolation, engine byte-identical | as reported by CI run 213 |

### 10.2 Condition-by-condition resolution

| # | Condition | Resolution | Recorded in |
|---|---|---|---|
| **C01** | Transport and saveability | **Three distinct boundaries replace one borrowed allowance.** Ordinary **import** stays the accepted `maxImportBytes` gate — encoded bytes, checked before decode (`browser/src/limits.ts:20`) — and is explicitly **not** a bound on the serialized size of an edited document. Ordinary **export** (`maxDocumentExportBytes`) is derived from the transport allowance in force: `maxInteropResponseBytes` default **64 KiB**, ceiling 128 KiB, supported minimum **4 KiB** (`MIN_INTEROP_RESPONSE_BYTES`, `browser/src/limits.ts:209`). **Recovery export** is bounded by the engine's own canonical serialization limit `WireLimits.maxEncodedBytes` = **67 108 864** bytes (`src/validation/limits.ts:24`), whose header already records that neither limit family stands in for a host transport limit. A fixed **48 KiB** chunk is rejected as unsafe: the accepted `serializedBytes` / `escapeBytes` model expands markup and non-ASCII text up to six times, so 48 KiB of payload can reach ~288 KiB on the wire. The chunk bound is **derived by measurement** against the allowance in force, with 8 KiB of canonical text as a conservative review default. Growth is covered by a named `documentExportLimitExceeded` refusal followed by a bounded **recovery export** reporting `RecoveryOnly` and `ReimportSupported`, dirty preserved, no false acknowledgement; at the serialization bound `documentNotSerializable` names the case with no partial bytes (`writer.ts` refuses `OUTPUT_OVERSIZED`, `api.ts serializeDocument` returns empty text). The exact remaining boundary is stated: canonical serialization above 67 108 864 bytes is not exportable under the accepted engine limits. No per-keystroke serialization pass. **SEC-08 stays Open.** | HostIntegrationContract §6.2, new §6.4, new §6.5, §3.3, §7.10, §11.1; ADR-014 **AD-E06** + Consequences + Amendment 8; ArchitecturePlan **AD-C16-06**, §9.1, §9.3; ImplementationPlan §2.5, A scope 3, A-10, A-11, B-4, §7; VerificationPlan matrix 16, 17, 17a, §6 rules, §8, M-8, §11 |
| **C02** | Unsaved document protection | **Committed, exported and persisted are three states**, with `dirty = currentToken != persistedToken` and export success explicitly **not** persistence success. `NewDocumentAsync()` carries **identical** protection to `LoadAsync()`. The expected change token is validated at the **browser-local linearization point after the final chunk** of a multi-chunk transfer. An initial host-supplied document is an **unsaved imported** document — dirty from the start; persistence is declared only by a token-qualified `ConfirmSavedAsync(token)`. A failed saved-state acknowledgement neither invalidates a successful backend persistence nor clears a newer document's dirty state, and a recovery-only export leaves dirty set. | HostIntegrationContract §3.2, §3.3, §4.2 three-state table, §5.4, §7.3, §10 rows 11–12, §11.1; ADR-014 **AD-E12**, **AD-E13** + Amendment 9; ArchitecturePlan **AD-C16-10**, **AD-C16-11**, §9.3; ImplementationPlan B-7; VerificationPlan matrix 10a, 12, 13, §11 |
| **C03** | Operation outcomes and notifications | **Four outcomes** replace the three: refused before commit, cancelled before commit, committed and acknowledged, and **commit outcome unknown** because communication was interrupted — reported as `Outcome = Unknown`, **never** `Committed = true`. Each issued operation retains a bounded per-instance **operation receipt** `{operationId, expectedToken, resultingToken, sequence, outcome}` so the outcome can be reconciled through `SyncStateAsync()` while the browser instance survives, and stays unknown once it does not. The interop commands carry `expectedChangeToken` and `discardUnexportedEdits`. Browser-minted tokens and latest-state coalescing are preserved; **document-change identity is separated** from mode, history-availability and saved-state notifications, which travel on `OnState` or the operation result. The delivery **schedule** is explicit and bounded — one delivery per animation-frame window, one callback in flight, at most three attempts, then `DeliveryFailed` with a single fault and `SyncStateAsync()` reconciliation — replacing any unconditional eventual-delivery claim and never producing one .NET call per keystroke. | HostIntegrationContract §3.2, §3.3, §3.5, §3.6, §4.2 four-outcome table and receipt, §4.7 schedule, §4.8, §5.1, §8; ADR-014 **AD-E12**, **AD-E13** + Amendment 10; ArchitecturePlan **AD-C16-11**, **AD-C16-12**, §9.3; ImplementationPlan B-2, B-6; VerificationPlan matrix 10, 12a, §11 |
| **C04** | Reconnection and disposal | Editing is **suspended** while host communication is unavailable — the CP0-R1 "editing remains authorised" position is corrected — with committed document state, history and dirty state retained. Resume happens only after confirming the surviving instance **and** re-applying the host's current editing authorization, so a previously read-only instance stays read-only. The component carries **no dependency on the application's `ReconnectModal.razor.js`**: it observes an interactive host's reconnect-state signalling itself and accepts the explicit `noteHostConnectionState` **hosting lifecycle bridge**, and never replicates that script's unbounded visibility-triggered retry. Where the host reloads the page on definitive loss, unsaved canonical data is made visible and exportable **before** the reload; nothing is claimed after browser termination or page destruction. Disposal: `DisposeAsync()` is the `IAsyncDisposable` member returning a bare **`ValueTask`**, and **`CloseAsync()`** returns `Task<EditorDisposeResult>`; browser-side cleanup ownership stays valid when interop is unavailable, and a declined close is reported as pending, never as completed. Offline editing, automatic persistent drafts and full circuit reconstruction remain deferred. | HostIntegrationContract §7.1, §7.6 rows and bridge, §7.8, §8, §11.1; ADR-014 **AD-E08**, **AD-E11** + Amendment 11; ArchitecturePlan **AD-C16-07**, **AD-C16-13**, **AD-C16-14**, §9.3; ImplementationPlan B-10, B-12; VerificationPlan matrix 15, 16a, M-9, §11 |
| **C05** | Final documentary consistency | ArchitecturePlan **§6.3** gains an explicit **A / B / C / D stage-ownership table**, and VerificationPlan gate **I-11** and matrix **17a** match it: A verifies the adapter and artifact identity, B the library in an independent consumer, C the production UI and reference route, D the whole integration. **Protocol-boundary measurement must be performed in a live Blazor host** — the existing `npm run test:blazor` harness (`tools/run-blazor-interop.mjs`, specs in `e2e/blazor/`, served `/engine-interop`) — and a browser-only test may not be cited as SignalR evidence. Reviewed browser-artifact identity may be **re-acquired at a later checkpoint** when its authorized browser-layer change requires it, with the engine pin unchanged. The verification matrix now requires **suspended editing during disconnection** (matrix 16a, M-9). The four document states are reconciled across architecture, host contract and UI plan; contradictory `Options.Mode` references are replaced by the actual public parameter **`Mode`**; and .NET 10 Blazor terminology is corrected — `@rendermode InteractiveServer`, `DotNetObjectReference` with `invokeMethodAsync` (the mechanism the v1 component already uses at `Components/WebEditor.razor:122` and `wwwroot/js/editor/serialization.js:31`) — replacing the invalid `DotNet.DotNetCallback` / `@ComponentReference` phrasing. | HostIntegrationContract §6.2, §8.1, §11.1; ArchitecturePlan §6.3 staging table, §9.3, **AD-C16-02**, **AD-C16-14**; ImplementationPlan §1 note, A-10, §7; VerificationPlan matrix 17a, gate I-11, §11; ADR-014 **AD-E02**, **AD-E06** + Amendment 12 |

### 10.3 Verification performed for the closure

| Gate | Command | Result |
|---|---|---|
| .NET tests | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **Passed! Failed: 0, Passed: 130, Skipped: 0, Total: 130** (net10.0) |
| Default-production build | `dotnet build WebEditor/WebEditor.csproj` | **Build succeeded. 0 Warning(s) 0 Error(s)** |
| Asset digests | SHA-256 of the four generated assets | All four **unchanged** from §10.1 above |
| Document encoding | lone-LF count per revised file | **loneLF = 0**; CRLF preserved |
| Diff scope | `git diff --name-only` | Documentation files only — no C#, TypeScript, Razor, JavaScript, test, project, build, CI or generated artifact touched |

The same **verification limitation** applies as in §6: Node.js and npm are absent locally, so the TypeScript, Chromium,
Blazor-interop and production-isolation suites are **not executed here** and are reported as such; Linux CI is authoritative
at the delivered HEAD. No proposed WE-M1.6 verification was executed, and none is claimed.

### 10.4 Governance position after the closure

- **SEC-08 remains Open** at resolution milestone **WE-M5.3** in the security register, which is authoritative for that
  record; the ADR-005 line-29 discrepancy is still recorded and unresolved.
- **TD-72**, **TD-73** and **TD-74** are unchanged and outside this closure.
- No ADR is **adopted**. ADR-014 is a proposed document at revision 1.2.
- **WE-M1.6-A, -B, -C and -D remain not authorised.** The closure is submitted for final architectural review; CP0 is
  **conditionally accepted**, not finally accepted.
- No implementation, test-source, project, build, CI or generated artifact change was made, and no streaming, chunked-transfer,
  notification, lifecycle or production component was implemented.

### 10.5 Delivered head and CI record

| Identity | Value |
|---|---|
| Closure commit | `5d178d985b3e07e0f5bbade5698e38fc126e92f9` |
| Linux CI run | **214** (`53210874473`) — **success**, first attempt, `ubuntu-24.04` |
| `engine` job | `164779177162` — strict typecheck, the engine build publishing the Blazor asset, fixture provenance, the Vitest unit suite, the Playwright smoke tests and the live Blazor host interop test |
| `host` job | `164779681432` — the .NET build and publish, the .NET tests, the Playground browser integration tests and Default-production isolation |

Run 214 is the authoritative execution of the TypeScript, Chromium Playground, Blazor-interop and production-isolation
suites, which did not run on the delivering machine, having no Node.js toolchain. The canonical engine artifact was
re-verified byte-identical at that head. This identity is recorded by a following documentation-only commit, which is
itself covered by the run it triggers.
