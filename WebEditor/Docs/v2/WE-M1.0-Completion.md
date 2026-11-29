# WE-M1.0 completion report — Architecture reconciliation and tooling foundation

Date: 2026-11-29 | Agent: GitHub Copilot (WE-M1.0 implementation agent)
Directive: WE-M1.0 (authorized by the project owner) | Predecessor: WE-M0 (architecturally accepted)
Result: **complete for WE-M1.0**; STOP requested before WE-M1.1.

## 1. Revisions

| Item | Value |
|---|---|
| Baseline repository revision | `fd47d43e28362b8a9b6501e58b786adc5242d8b6` (branch `master`, working tree clean) |
| Resulting revision | WE-M1.0 commit `2c0c6eba0117d5235d3116b3dfa98c124a6eab70`, provenance/line-ending fix `f2ddcf522996c2e0461b01589c597567d6d95bd2`, CI asset-publication fix `18b14b2a39bc50e5e50e4cb0110d6af36404b3e2`, CI-run record `025fac969f7474f9d1be873885c61bc5e8a9c164`, stray-folder cleanup `9203bbeaddbd79c3e784ad3181cd9eef8df5ca1c`, plus the final documentation commit recording the green runs; all pushed to `master` |
| Upstream contract authority | `MarbleTree/DocumentPlatform` branch `main`, commit `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, fetched 2026-11-29T17:51:17Z UTC |
| Specification authority | `Docs/Document_JSON_Specification_v2_r0.4.md` + approved amendments (`DJSON_v2_r0.4_Legacy_Compatibility_Amendment.md`, adoption decision A1-A8); governance `PROJECT_GOVERNANCE.md` Revision 1.1 (2026-11-25) |
| Implemented profile | canonical flow profile `m1-flow`; schemaId `urn:djson:schema:v2:r0.4:profile:m1-flow` |

## 2. Deliverables

| # | Deliverable | Status |
|---|---|---|
| 1 | WE-M1.0 completion report (this file) | Done |
| 2 | Reconciled architecture and roadmap | Done (`ROADMAP.md`, `ARCHITECTURE.md` rev 1.1) |
| 3 | Updated ADRs and owner-decision record | Done (ADR-001…ADR-006 annotated; **ADR-007** added) |
| 4 | Working TypeScript build infrastructure | Done (`WebEditor/EditorEngine/`, strict TS + Vite) |
| 5 | Working unit and browser test infrastructure | Done (Vitest, Playwright, Blazor interop smoke) |
| 6 | GitHub Actions configuration | Done (`.github/workflows/we-m1-toolchain.yml`); CI run reported in §7 |
| 7 | Shared contract fixture inventory and provenance | Done (`fixtures/upstream/` + `PROVENANCE.json`) |
| 8 | Technical debt and security registers | Done (`WE-TECHNICAL-DEBT.md`, `WE-SECURITY-REGISTER.md`) |
| 9 | Detailed WE-M1.1 implementation directive | Done (`milestones/WE-M1.1-Directive.md`) |
| 10 | Updated `migration-log-v2.md` | Done (WE-M1.0 entry appended) |

## 3. Files added, modified, removed

### Added
- `WebEditor/Docs/GOVERNANCE.md` — governance mirror pinned to upstream revision
- `WebEditor/Docs/v2/adr/ADR-007-V2-Only-No-Legacy-Compatibility.md`
- `WebEditor/Docs/v2/WE-TECHNICAL-DEBT.md`, `WebEditor/Docs/v2/WE-SECURITY-REGISTER.md`
- `WebEditor/Docs/v2/WE-M1.0-Repository-Inventory.md`
- `WebEditor/Docs/v2/WE-M1.0-Completion.md` (this file)
- `WebEditor/Docs/v2/milestones/WE-M1.1-Directive.md`
- `WebEditor/EditorEngine/**` — `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`,
  `vitest.config.ts`, `playwright.config.ts`, `playwright.blazor.config.ts`, `src/**`, `tests/**`,
  `e2e/**`, `tools/**`, `fixtures/upstream/**` (54 files incl. `PROVENANCE.json`)
- `WebEditor/Components/EngineInterop.razor`, `WebEditor/Components/Pages/EngineInteropSmoke.razor`
- `WebEditor.Tests/EngineInteropTests.cs`
- `.github/workflows/we-m1-toolchain.yml`

### Modified
- `.gitignore` — added `session-state/`, `node_modules/`, `WebEditor/EditorEngine/dist/`,
  `WebEditor/EditorEngine/.vite/`, generated `WebEditor/wwwroot/js/engine/`,
  `WebEditor/EditorEngine/test-results/`, root scratch `/_*`
- `WebEditor/Docs/v2/ROADMAP.md` (rev 1.1), `ARCHITECTURE.md` (rev 1.1),
  `MIGRATION_STRATEGY.md` (rev 1.1, rewritten v2-only), `CAPABILITY_MATRIX.md` (rev 1.1),
  `TEST_STRATEGY.md` (rev 1.1), `migration-log-v2.md`, `WE-M0-Discovery.md` (addendum),
  `milestones/WE-M1-Directive.md` (rev 1.2, F01-F08 dispositions)
- `WebEditor/Docs/v2/adr/ADR-001…ADR-006.md` — owner-decision sections; ADR-001 §3 superseded
- `WebEditor/DocumentPlatform_WebEditor_Specs/04-DJSON-v1-Migration-Specification.md` — status → Superseded
- `WebEditor/EditorEngine/package.json` — `exports.import` corrected to the real artifact path

### Removed
- `Docs/document-json-spec.md`, `Docs/editor-architecture.md`, `Docs/webeditor-component-spec.md`
  (byte-identical duplicates of `WebEditor/Docs/` counterparts; SHA-256 verified before deletion)
- `WebEditor/Tests/EngineInteropTests.cs` (0-byte stray file created during interop wiring)

No v1 module, v1 fixture and no existing .NET test file was deleted or weakened.

## 4. Dependencies introduced

Node.js **v26.13.1** (LTS line), npm **11.20.0**. Committed lockfile `WebEditor/EditorEngine/package-lock.json`.

| Package | Version |
|---|---|
| vite | 8.4.0 |
| vitest | 5.1.2 |
| playwright / @playwright/test | 1.65.1 |
| typescript (compiler) | 7.0.2 |
| @types/node | 26.6.11 |

No React or other frontend framework. No ArticleService, StorageService or Blazor dependency inside the engine.
.NET toolchain unchanged: SDK 11.0.100, target `net10.0`, bUnit 2.15.2.

## 5. Commands and actual results (local Windows verification)

Environment: Windows, `dotnet` SDK 11.0.100, target `net10.0`; Node v26.13.1; npm 11.20.0.

| Command | Result |
|---|---|
| `dotnet build WebEditor.slnx` | exit 0 — `Build succeeded. 0 Warning(s) 0 Error(s)` |
| `dotnet test WebEditor.slnx` | exit 0 — **Failed: 0, Passed: 122, Skipped: 0, Total: 122** (119 baseline + 3 new interop tests) |
| `npm ci` (EditorEngine) | exit 0 — deterministic restore from committed lockfile |
| `npm run typecheck` | exit 0 — strict TypeScript, no diagnostics |
| `npm run build` | exit 0 — Vite lib build → `dist/webeditor-engine.esm.js`; publish step → `WebEditor/wwwroot/js/engine/index.mjs` (1,953 bytes) |
| `npm run test:unit` | exit 0 — Vitest, 1 file, **6/6 tests passed** |
| `npm run test:e2e` | exit 0 — Playwright, **1/1 passed** (module loads in a real browser) |
| `npm run test:blazor` | exit 0 — Playwright + live Blazor host, **1/1 passed** (3.2 s); the page imported the ES module and read `@marbtree/webeditor-engine@2.0.0+WE-M1.0` |
| `npm run fixtures:verify` | exit 0 — **54/54** files hash-verified (53 fixtures + `manifest.json`); 19 `accept-*` / 34 `refuse-*` |

## 6. Architectural decisions recorded

1. **ADR-007** — v2-only, no legacy compatibility obligations (owner decision; supersedes ADR-001 §3 and the
   mandatory v1 requirements in the planning documents).
2. **Documentation tree** — `WebEditor/Docs/` is canonical; root `Docs/` duplicates deleted.
3. **Governance** — upstream `PROJECT_GOVERNANCE.md` is authoritative; `WebEditor/Docs/GOVERNANCE.md` is a
   synchronized mirror, not a competing document.
4. **Engine strategy** — replace, not rewrite in place: new module set at `WebEditor/EditorEngine/`; the v1
   prototype is reference code with no compatibility obligation.
5. **Structure deviation** — the proposed structure is kept, with two additions: `playwright.blazor.config.ts`
   (a second Playwright config for the Blazor-host smoke test, because the default config drives a static
   page and the Blazor test needs a live host URL) and `tools/` (fixture fetch/verify and asset-publish scripts
   needed to keep provenance and generated assets reproducible).
6. **Render mode** — `EngineInterop.razor` uses `@rendermode InteractiveServer`; without it Blazor renders the
   component statically and JS interop silently never runs (root cause found during WE-M1.0 verification).
7. **Generated assets are not committed** — `WebEditor/wwwroot/js/engine/` is gitignored; CI therefore runs the
   Node build before the .NET test job (`needs: engine`).

## 7. CI evidence

Local Windows verification is reported separately from CI, as required.

- Workflow file: `.github/workflows/we-m1-toolchain.yml` (Linux `ubuntu-24.04`, Node pinned to 26,
  two jobs: `engine` then `host` with `needs: engine`). The `host` job restores Node dependencies and
  runs `npm run build` itself before `dotnet test`, because each job gets its own container and checkout
  and the published bundle is gitignored (see TD-17).
- CI results are reported in §7.1 and only from observed workflow runs.

### 7.1 Observed workflow runs

| Run | Commit | Jobs | Result |
|---|---|---|---|
| 1 — [`46303496457`](https://github.com/MarbleTree/WebEditor/actions/runs/46303496457) | `2c0c6eba0117d5235d3116b3dfa98c124a6eab70` | `engine` (job `141473503119`) | **FAILED** at step 7 of 10, "Verify upstream fixture provenance"; steps 1-6 (checkout, Node pin, `npm ci`, typecheck, build) succeeded; Vitest, Chromium install and Playwright skipped. `host` job skipped because of `needs: engine`. |
| 2 — [`46308346786`](https://github.com/MarbleTree/WebEditor/actions/runs/46308346786) | `f2ddcf522996c2e0461b01589c597567d6d95bd2` | `engine` (job `141488777290`) **succeeded**, all 10 steps: checkout, Node pin, `npm ci`, typecheck, build, provenance verify, Vitest, Chromium install, Playwright. `host` (job `141488919303`) **FAILED** at step 6 of 6, `.NET tests`; steps 3-5 (`dotnet --version`, `dotnet restore`, `dotnet build`) succeeded. | Overall **FAILED** |
| 3 — [`46313518699`](https://github.com/MarbleTree/WebEditor/actions/runs/46313518699) | `18b14b2a39bc50e5e50e4cb0110d6af36404b3e2` | `engine` (job `141505063318`) **succeeded**, all 10 steps green. `host` (job `141505183793`) **succeeded**, all 9 steps green: checkout, Node pin, `npm ci`, engine bundle publish, `dotnet --version`, `dotnet restore`, `dotnet build`, `.NET tests`. | **PASSED** |
| 4 — [`46313953039`](https://github.com/MarbleTree/WebEditor/actions/runs/46313953039) | `025fac969f7474f9d1be873885c61bc5e8a9c164` | `engine` and `host` | **PASSED** (documentation-only push) |
| 6 — [`46314506928`](https://github.com/MarbleTree/WebEditor/actions/runs/46314506928) | `7f234bb6c5d4886698adb91d3b393553e57e2b2e` | `engine` and `host` | **PASSED** — green at the revision that records runs 3-5 |

Runs 3-6 are green end to end (engine job 10/10 steps, host job 9/9 steps including the `.NET tests` step).
The documentation commits that record these runs each trigger a further run of the same workflow; no source,
test or workflow change followed them.

**Diagnosis of run 1 (fixed during WE-M1.0, see TD-18):** the fixture hashes recorded in `PROVENANCE.json`
had been computed from Windows working copies that carry CRLF, while the committed blobs and the Linux
checkout are LF. Verification therefore passed on Windows and failed on Linux. The fix recomputed every
recorded hash from the exact upstream blob bytes at the pinned commit `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`
(re-fetched from the upstream repository) and added `.gitattributes` rules pinning `text eol=lf` for the
engine sources and the vendored corpus, so the working copy is byte-identical on every platform. The
re-vendoring step asserted that all 54 upstream files were identical to the previously vendored copies
modulo CR bytes — **no upstream fixture content or expected outcome was changed**.

**Diagnosis of run 2 (fixed during WE-M1.0, see TD-17):** the `engine` job is now fully green on Linux, so
the provenance fix is confirmed. The remaining failure is the `.NET tests` step: `EngineInteropTests.Engine_module_is_served_from_the_Blazor_static_asset_root` starts the Blazor host through `WebApplicationFactory`
and asserts `GET /js/engine/index.mjs` returns HTTP 200 with the compiled module. That file is a
**generated, gitignored** artifact, and the `engine` job built it in a different container, so it was absent
from the `host` job's checkout. The failure was reproduced on Windows by deleting the generated file: `dotnet test`
then reports `Failed: 1, Passed: 121`, and after `npm run build` republishes it, `Failed: 0, Passed: 122`.
The fix is structural, not a weakened assertion: the `host` job now runs
`npm ci` and `npm run build` before `dotnet test`, so the asset it serves is the one the committed sources
produce. No test assertion was changed or removed.

## 8. Deviations, blockers and deferred work

- **Deviation:** `npm run test:blazor` starts a real Blazor host per run; slow but acceptable at smoke scale
  (TD-15). The bUnit test asserts DOM presence of the ping element; the returned string value is asserted
  end-to-end in the browser e2e instead (TD-16) because Blazor does not defer interop return values from
  bUnit's static render path.
- **Deviation:** `child.wait()` is unavailable in Node 26.13.1; the launcher awaits the child `close`/`error`
  events instead.
- **Resolved (was unverified):** push authentication to the HTTPS remote works, and the GitHub `ubuntu-24.04`
  image carries a .NET SDK able to build and run the `net10.0` solution. Both are confirmed by observed runs
  3-6, in which `dotnet restore`, `dotnet build` and the `.NET tests` step all pass on Linux.
- **Deferred:** everything in the out-of-scope list; WE-M1.1 is prepared but **not** authorized.
- **Retired from active planning (documented, not deleted):** the synthetic `we-v1-corpus` fixture set as a
  conformance source (TD-04) and all mandatory v1 requirements (ADR-007).
- **Note on `.gitignore`:** `session-state/`, `node_modules/`, `WebEditor/EditorEngine/dist/`, `.vite/`, the
  generated `WebEditor/wwwroot/js/engine/` assets and `test-results/` are ignored, and no such artifact is
  tracked. Four `session-state/` files (`m0-build.txt`, `m0-test.txt`, `baseline-test-output.txt`,
  `files/scratch/json-contract-probe.cs`) were already tracked at the baseline revision, so `.gitignore`
  alone does not untrack them; they were left in place because they are WE-M0 milestone evidence and
  untracking them would be unrelated cleanup.

## 9. Acceptance criteria — self-assessment

| Criterion | Status |
|---|---|
| No mandatory v1 compatibility requirements remain in active planning documents | Met (ADR-007 applied across ROADMAP, ARCHITECTURE, MIGRATION_STRATEGY, CAPABILITY_MATRIX, TEST_STRATEGY, WE-M1-Directive) |
| Shared DJSON contract authority and upstream revision recorded | Met (§1) |
| Documentation governance established | Met (`GOVERNANCE.md` mirror + canonical tree) |
| TypeScript strict compilation succeeds | Met locally |
| Editor engine build succeeds | Met locally |
| Vitest smoke tests pass | Met locally (6/6) |
| Playwright smoke tests pass | Met locally (1/1) |
| Blazor can load the generated module | Met locally (bUnit 3 tests + browser 1 test) |
| Applicable .NET tests pass | Met (122/122) |
| Dependency versions and lockfile committed | Met |
| Security findings and technical debt recorded | Met (SEC-01…SEC-10, TD-01…TD-17) |
| WE-M1.1 directive ready for architecture review | Met |
| No unauthorized feature implementation | Met (only a module-loading smoke surface exists) |

## 10. Stop condition

WE-M1.0 is complete. **Architecture review of WE-M1.0 and of `WE-M1.1-Directive.md` is requested before any
WE-M1.1 work.** WE-M1.1 is not authorized and has not been started.
