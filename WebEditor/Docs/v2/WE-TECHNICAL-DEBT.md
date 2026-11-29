# WE-TECHNICAL-DEBT — WebEditor v2 technical debt register

Revision: 1.0 | Date: 2026-11-29 | Scope: WebEditor v2
This register records **debt and deferred capability** only. Deferred capability is never presented as debt,
and debt is never presented as a deferred feature (upstream governance §4, rule 6).
Authority: `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.

## 1. Debt items

| ID | Item | Severity | Affected components | Proposed resolution milestone | Verification requirement |
|---|---|---|---|---|---|
| TD-01 | 23 v1 prototype JS modules (6,547 lines) in `WebEditor/wwwroot/js/editor/` implement an unapproved v1 model and are not part of the v2 engine | 🟠 MEDIUM | `WebEditor/wwwroot/js/editor/*` | WE-M2.0 (removal after v2 UI exists) | Dependency inventory before deletion; app still builds and e2e passes |
| TD-02 | 5 v1 model classes (`WebEditor/Models/*.cs`) encode the v1 document model, not DJSON v2 | 🟠 MEDIUM | `WebEditor/Models/*` | WE-M1.1–WE-M2.0 | v2 model replaces them; retired v1 tests documented as retired |
| TD-03 | `WebEditor/Services/DocumentJson.cs` uses `System.Text.Json` defaults that violate DJSON §15.4 (duplicate members, unpaired surrogates) | 🟠 MEDIUM | `WebEditor/Services/DocumentJson.cs` | WE-M1.1 | Strict loader in `EditorEngine/src/serialization` plus refusal tests |
| TD-04 | `fixtures/v1-corpus-r0.json` is a historical v1 corpus, not an approved conformance source | 🟡 LOW | `WebEditor/Docs/v2/fixtures/v1-corpus-r0.json` | Retired at WE-M1.0 (kept as evidence) | Not referenced by any active test plan |
| TD-05 | No CI existed at WE-M0; nothing enforced build/type/test reproducibility | 🟠 MEDIUM | repository root | WE-M1.0 (this milestone) | Linux workflow run observed green |
| TD-06 | No browser-level test harness existed at WE-M0; all UI behavior was untested | 🟠 MEDIUM | `WebEditor/EditorEngine/e2e/` | WE-M1.0 (this milestone) | Playwright smoke tests pass locally and in CI |
| TD-07 | Duplicate documentation trees (root `Docs/` and `WebEditor/Docs/`) | 🟡 LOW | root `Docs/*.md` | WE-M1.0 (this milestone) | Root duplicates deleted; single canonical tree |
| TD-08 | `session-state/` and generated Node artifacts were not ignored | 🟡 LOW | `.gitignore` | WE-M1.0 (this milestone) | `git status` clean after `npm ci` and `npm run build` |
| TD-09 | Block IDs are regenerated on every save (`wwwroot/js/editor/serialization.js:637-642`), so v1 cannot satisfy the stable-identity rule | 🟠 MEDIUM | v1 prototype | WE-M1.1 (v2 stable identity) | v2 identity module keeps IDs stable across save; regression test |
| TD-10 | Editing uses deprecated `document.execCommand` (`undo` semantics unverifiable) | 🟡 LOW | `wwwroot/js/editor/wysiwyg-editor.js` | WE-M2.0 | v2 transactions replace execCommand; no execCommand in v2 engine |
| TD-11 | Selection is DOM-range based with no model-level selection | 🟡 LOW | `wwwroot/js/editor/selection.js` | WE-M2.0 (deferred capability, see §2) | Not applicable at WE-M1.x |
| TD-12 | No undo/redo history exists in the engine | 🟡 LOW | engine | WE-M2.0 (deferred capability, see §2) | Not applicable at WE-M1.x |
| TD-13 | The v2 engine has no DJSON model yet; only a module-loading smoke surface exists | 🟡 LOW | `WebEditor/EditorEngine/src/` | WE-M1.1 (authorized separately) | WE-M1.1 directive accepted |
| TD-14 | Playwright browser installation is not pinned to a version in CI | 🟡 LOW | `.github/workflows`, `playwright.config.ts` | WE-M1.0 (this milestone) | CI pins Node and installs Chromium explicitly |

## 2. Deferred capabilities (not debt)

Recorded so they are never mistaken for unfinished work. None is authorized before its milestone.

| ID | Capability | Deferred to |
|---|---|---|
| DC-01 | Canonical flow document representation, envelope, sections, strict loading, unknown-property preservation | WE-M1.1 |
| DC-02 | Canonical serialization and shared-fixture verification | WE-M1.1 |
| DC-03 | Production editing transactions (insert/delete/format) | WE-M2.0 |
| DC-04 | Document selection | WE-M2.0 |
| DC-05 | Undo/redo history | WE-M2.0 |
| DC-06 | Production document renderer | WE-M2.0 |
| DC-07 | Paged or fixed-layout editing | WE-M3.0 |
| DC-08 | Advanced formatting | WE-M2.0 |
| DC-09 | Collaboration | out of scope for v2 M-series |
| DC-10 | DJSON v1 compatibility, migration, downgrade, dual-engine support | **Withdrawn** (ADR-007) |

## 3. Debt introduced by WE-M1.0 itself

| ID | Item | Status |
|---|---|---|
| TD-15 | `WebEditor/EditorEngine/tools/run-blazor-interop.mjs` starts a full Blazor host per run (slow, single-threaded) | Accepted; acceptable at smoke-test scale |
| TD-16 | The Blazor interop page asserts DOM presence only; the returned string value is asserted in the browser e2e instead | Accepted; bUnit does not defer interop return values |
| TD-17 | The .NET interop tests depend on a generated asset (`WebEditor/wwwroot/js/engine/index.mjs`) that is **not** committed; CI must run `npm run build` before `dotnet test` | **Resolved at WE-M1.0 (CI wiring):** the `host` job runs `npm ci` + `npm run build` before `dotnet test`, because each Actions job has its own container and checkout and the generated bundle is gitignored. The coupling remains a real ordering requirement and is documented in the workflow file |
| TD-18 | Byte-exact fixture provenance is platform-sensitive: the stock `.gitattributes` (`* text=auto`) plus a Windows `core.autocrlf` checkout inserts CRLF, so hashes recorded from a Windows working copy do not match the Linux checkout | **Resolved at WE-M1.0**: `.gitattributes` pins `text eol=lf` for the engine sources and the vendored corpus, and `PROVENANCE.json` records SHA-256 of the exact upstream blob bytes |
