# WE-TECHNICAL-DEBT — WebEditor v2 technical debt register

Revision: 1.2 | Date: 2026-12-02 | Scope: WebEditor v2
This register records **debt and deferred capability** only. Deferred capability is never presented as debt,
and debt is never presented as a deferred feature (upstream governance §4, rule 6).
Authority: `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.
Revision 1.1 corrects the deferred-capability milestone assignments against ROADMAP (finding M10-F07).
Revision 1.2 records the debt introduced by WE-M1.1-R1 (TD-25…TD-28) and re-points TD-23 to the corrected bundle size.

## 1. Debt items

| ID | Item | Severity | Affected components | Proposed resolution milestone | Verification requirement |
|---|---|---|---|---|---|
| TD-01 | 23 v1 prototype JS modules (6,547 lines) in `WebEditor/wwwroot/js/editor/` implement an unapproved v1 model and are not part of the v2 engine | 🟠 MEDIUM | `WebEditor/wwwroot/js/editor/*` | WE-M2.0 (removal after v2 UI exists) | Dependency inventory before deletion; app still builds and e2e passes |
| TD-02 | 5 v1 model classes (`WebEditor/Models/*.cs`) encode the v1 document model, not DJSON v2 | 🟠 MEDIUM | `WebEditor/Models/*` | WE-M1.1–WE-M2.0 | v2 model replaces them; retired v1 tests documented as retired |
| TD-03 | `WebEditor/Services/DocumentJson.cs` uses `System.Text.Json` defaults that violate DJSON §15.4 (duplicate members, unpaired surrogates) | 🟠 MEDIUM | `WebEditor/Services/DocumentJson.cs` | **Resolved for v2 at WE-M1.1**: `EditorEngine/src/serialization/wire.ts` is a strict reader with its own UTF-8 validation, duplicate-member refusal and numeric-lexeme handling; the v1 C# path is unchanged and remains debt | v2 refusal tests green; v1 path still unreplaced (TD-01 removal) |
| TD-04 | `fixtures/v1-corpus-r0.json` is a historical v1 corpus, not an approved conformance source | 🟡 LOW | `WebEditor/Docs/v2/fixtures/v1-corpus-r0.json` | Retired at WE-M1.0 (kept as evidence) | Not referenced by any active test plan |
| TD-05 | No CI existed at WE-M0; nothing enforced build/type/test reproducibility | 🟠 MEDIUM | repository root | WE-M1.0 (this milestone) | Linux workflow run observed green |
| TD-06 | No browser-level test harness existed at WE-M0; all UI behavior was untested | 🟠 MEDIUM | `WebEditor/EditorEngine/e2e/` | WE-M1.0 (this milestone) | Playwright smoke tests pass locally and in CI |
| TD-07 | Duplicate documentation trees (root `Docs/` and `WebEditor/Docs/`) | 🟡 LOW | root `Docs/*.md` | WE-M1.0 (this milestone) | Root duplicates deleted; single canonical tree |
| TD-08 | `session-state/` and generated Node artifacts were not ignored | 🟡 LOW | `.gitignore` | WE-M1.0 (this milestone) | `git status` clean after `npm ci` and `npm run build` |
| TD-09 | Block IDs are regenerated on every save (`wwwroot/js/editor/serialization.js:637-642`), so v1 cannot satisfy the stable-identity rule | 🟠 MEDIUM | v1 prototype | WE-M1.1 (v2 stable identity) | v2 identity module keeps IDs stable across save; regression test |
| TD-10 | Editing uses deprecated `document.execCommand` (`undo` semantics unverifiable) | 🟡 LOW | `wwwroot/js/editor/wysiwyg-editor.js` | WE-M1.4 (transaction foundation) | v2 transactions replace execCommand; no execCommand in v2 engine |
| TD-11 | Selection is DOM-range based with no model-level selection | 🟡 LOW | `wwwroot/js/editor/selection.js` | WE-M1.3 (positions and selection) | Not applicable at WE-M1.1/WE-M1.2 |
| TD-12 | No undo/redo history exists in the engine | 🟡 LOW | engine | WE-M1.5 (undo/redo) | Not applicable at WE-M1.1-WE-M1.4 |
| TD-13 | The v2 engine has no DJSON model yet; only a module-loading smoke surface exists | 🟡 LOW | `WebEditor/EditorEngine/src/` | **Resolved at WE-M1.1** | `src/model`, `src/serialization`, `src/validation` and `src/api.ts` implement the canonical flow profile; 53-fixture conformance green |
| TD-14 | Playwright browser installation is not pinned to a version in CI | 🟡 LOW | `.github/workflows`, `playwright.config.ts` | WE-M1.0 (this milestone) | CI pins Node and installs Chromium explicitly |

## 2. Deferred capabilities (not debt)

Recorded so they are never mistaken for unfinished work. None is authorized before its milestone.

| ID | Capability | Deferred to |
|---|---|---|
| DC-01 | Canonical flow document representation, envelope, sections, strict loading, unknown-property preservation | **Delivered at WE-M1.1** |
| DC-02 | Canonical serialization and shared-fixture verification | **Delivered at WE-M1.1** |
| DC-03 | Production editing transactions (insert/delete/format) | WE-M1.4 (commands and transactions) |
| DC-04 | Document selection and positions | WE-M1.3 (positions and selection) |
| DC-05 | Undo/redo history | WE-M1.5 (undo/redo) |
| DC-06 | Production document renderer and production Blazor editing integration | WE-M1.6 (basic renderer and Blazor integration) |
| DC-07 | Paged layout | WE-M6 |
| DC-07b | Fixed layout | WE-M8 |
| DC-08 | Advanced formatting authoring | WE-M4 (formatting and styles) |
| DC-11 | Resource authorization, transport and lifecycle integration with the host | WE-M5.2 (host callbacks and resource providers) / WE-M5.3 (save/load and DP integration) |
| DC-09 | Collaboration | out of scope for v2 M-series |
| DC-10 | DJSON v1 compatibility, migration, downgrade, dual-engine support | **Withdrawn** (ADR-007) |

## 3. Debt introduced by WE-M1.0 itself

| ID | Item | Status |
|---|---|---|
| TD-15 | `WebEditor/EditorEngine/tools/run-blazor-interop.mjs` starts a full Blazor host per run (slow, single-threaded) | Accepted; acceptable at smoke-test scale |
| TD-16 | The Blazor interop page asserts DOM presence only; the returned string value is asserted in the browser e2e instead | Accepted; bUnit does not defer interop return values |
| TD-17 | The .NET interop tests depend on a generated asset (`WebEditor/wwwroot/js/engine/index.mjs`) that is **not** committed; CI must run `npm run build` before `dotnet test` | **Resolved at WE-M1.0 (CI wiring):** the `host` job runs `npm ci` + `npm run build` before `dotnet test`, because each Actions job has its own container and checkout and the generated bundle is gitignored. The coupling remains a real ordering requirement and is documented in the workflow file |
| TD-18 | Byte-exact fixture provenance is platform-sensitive: the stock `.gitattributes` (`* text=auto`) plus a Windows `core.autocrlf` checkout inserts CRLF, so hashes recorded from a Windows working copy do not match the Linux checkout | **Resolved at WE-M1.0**: `.gitattributes` pins `text eol=lf` for the engine sources and the vendored corpus, and `PROVENANCE.json` records SHA-256 of the exact upstream blob bytes |

## 4. Debt introduced by WE-M1.1 itself

| ID | Item | Status |
|---|---|---|
| TD-19 | The canonical binder, validator and writer are one large module each (`binder.ts` 2.7k lines, `validator.ts` 3.8k lines, `writer.ts` 2.9k lines) rather than one module per node kind | Accepted at WE-M1.1; the split is a readability concern, not a contract concern. A later milestone may split by node kind without changing behaviour |
| TD-20 | The reader keeps a two-pass shape (pre-scan, then DOM parse) mirroring upstream, so a valid document is tokenised twice | Accepted; the pre-scan exists so size, depth and Unicode refusals happen before allocation and so upstream's paired `json.syntax` + `json.tooDeep` reporting is reproducible |
| TD-21 | `LoadResult` exposes a `truncated` and `unrepresentable` flag that upstream's read result does not expose, so consumers of this API see more than the upstream shape | Accepted and documented in `src/api.ts`; it is additive, not a contract change, and the conformance runner ignores it when comparing to upstream |
| TD-22 | The validator's finding helper drops upstream's registry `key` argument, so a registry-scoped finding carries only its path | Accepted deviation, recorded in the completion report; no fixture depends on the key |
| TD-23 | The engine bundle published to `WebEditor/wwwroot/js/engine/index.mjs` grew from 1,953 bytes (WE-M1.0) to 186,538 bytes (WE-M1.1) and is still gitignored, so CI must regenerate it before `dotnet test` | Accepted; the ordering requirement is already documented in `.github/workflows/we-m1-toolchain.yml` (TD-17) and is now enforced by a pre-flight asset check in `tools/run-blazor-interop.mjs`. **WE-M1.1-R1:** the bundle is 193,876 bytes; the preflight additionally compares the served bundle against the bundle built in the same run by SHA-256 (non-blocking), and the CI host job asserts the asset is present in the actual `dotnet publish` output |
| TD-24 | `WebEditor/Components/EngineInterop.razor` depended on an `@onclick` re-render after asynchronous module initialization, making the smoke test timing-sensitive | **Resolved:** initialization explicitly calls `StateHasChanged` after the first ping, and the button is disabled until the module is ready. Browser regressions verify automatic rendering and subsequent clicks for both normal startup and a deliberately blocked module import; no click-retry workaround remains |

## 5. Debt introduced by WE-M1.1-R1 itself

| ID | Item | Status |
|---|---|---|
| TD-25 | The approved upstream diagnostic vocabulary has no code for "the diagnostic collection budget was exhausted" and no `envelopeConflict` classification, so the engine exposes the additive `truncated` boolean (TD-21) and classifies envelope conflicts as `structural` | Accepted and documented in `src/api.ts`, `src/validation/validator.ts` and `WE-M1.1-R1-Completion.md` §3 (M11-F02); architecture review requested on whether upstream should name both conditions (§11) |
| TD-26 | The complete structural comparison required by M11-F05 lives in the test tree (`tests/model-equivalence.ts`), not in a production module, because WE-M1.1-R1 authorizes no new public surface | Accepted; the primitive is expected to be consumed by WE-M1.2's read-only addressing surface, which is where a production comparison belongs |
| TD-27 | `rejectMalformedModel()` guards the document, section and block containers; malformed shapes deeper than that are still detected by the existing structural walk rather than by the guard | Accepted at WE-M1.1-R1; both paths refuse, so no invalid document is exposed as valid |
| TD-28 | The WE-M0 session artifacts (`session-state/m0-build.txt`, `session-state/m0-test.txt`, `session-state/baseline-test-output.txt`, `session-state/files/scratch/json-contract-probe.cs`) were untracked and deleted, so the WE-M0 command output and the JSON-contract probe are preserved as recorded text only and are no longer reproducible as executables | Accepted; the evidence text is preserved in `WebEditor/Docs/v2/WE-M0-Discovery.md` (command table and mismatch row 13) and in the migration log, which is the documentation-tree requirement |
