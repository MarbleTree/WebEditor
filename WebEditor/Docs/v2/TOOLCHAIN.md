# WebEditor v2 toolchain record

Revision: 1.0 | Date: 2026-12-02 | Scope: WE-M1.1-R1 (finding M11-F08)
This file records the **reproducible** toolchain for both halves of the repository and the exact build/publish
commands. It exists so a clean checkout can be rebuilt without re-discovering the toolchain, and so local
Windows verification and Linux CI verification can be compared against the same pinned versions.

## 1. Pinned and observed versions

| Toolchain | Pin mechanism | Value recorded 2026-12-02 (local Windows) |
|---|---|---|
| Node.js | `WebEditor/EditorEngine/package.json` `engines.node: ">=26"`; `actions/setup-node@v4` `node-version: '26'` in both CI jobs | `v26.13.1` |
| npm | shipped with the pinned Node.js distribution (no separate pin; recorded in the CI log by the "Record Node.js and npm versions" step) | `11.20.0` |
| .NET CLI | resolved by the `ubuntu-24.04` image in CI (recorded by the "Report .NET toolchain version" step); local Windows install | `11.0.100` |
| .NET target framework | `WebEditor/WebEditor.csproj` `<TargetFramework>` | `net10.0` |
| TypeScript | `devDependencies` + committed `WebEditor/EditorEngine/package-lock.json` (lockfile v3) | `7.0.2` |
| Vite (engine build) | committed lockfile | `8.4.0` |
| Vitest (unit/conformance tests) | committed lockfile | `5.1.2` |
| Playwright / `@playwright/test` (browser tests) | committed lockfile | `1.65.1` |
| ESLint (not run by CI) | committed lockfile | `10.16.0` |
| `@types/node` | committed lockfile | `26.6.11` |

The committed lockfile is the reproducibility mechanism for every JavaScript/TypeScript dependency: `npm ci`
installs exactly these versions and fails if `package.json` and the lockfile disagree. Runtime engine
dependencies are none (`"dependencies": {}`); everything above is tooling (`devDependencies`), consistent with
ADR-008 §2 (the JSON boundary has no runtime dependency).

Local and CI configuration agree: both use the Node.js 26 line, and the CI log step prints the resolved
`node --version` / `npm --version` next to `dotnet --version` so drift is visible in one place.

## 2. Clean-checkout dependency restoration

```
npm ci            # WebEditor/EditorEngine — installs exactly the committed lockfile
dotnet restore WebEditor.slnx   # repository root — resolves the .NET package references
```

Both commands are exercised in CI (engine job and host job each run `npm ci` after their own checkout, and the
host job runs `dotnet restore` before `dotnet build`). Verified green in the WE-M1.1-R1 CI run (see
`WebEditor/Docs/v2/WE-M1.1-R1-Completion.md`).

## 3. Engine build and publish commands

Run from `WebEditor/EditorEngine`:

```
npm run typecheck      # tsc --p tsconfig.json (strict, noEmit)
npm run build          # vite build, then npm run build:browser, then tools/publish-to-blazor.mjs
npm run fixtures:verify # SHA-256 provenance check of the vendored upstream corpus
npm run test:unit      # vitest run (unit + conformance + regression tests)
npm run test:e2e       # playwright test (static browser pages)
npm run test:blazor    # tools/run-blazor-interop.mjs (live Blazor host + browser interop)
```

`npm run build` produces `WebEditor/EditorEngine/dist/webeditor-engine.esm.js` and publishes it to
`WebEditor/wwwroot/js/engine/index.mjs` (193,876 bytes at WE-M1.1-R1). That published asset is **generated and
gitignored** (`.gitignore`: `WebEditor/wwwroot/js/engine/`), so any consumer that needs it must run `npm run build`
first — this is the ordering requirement recorded as TD-17/TD-23.

Since **WE-M1.6-A** the same command also builds the shared browser layer (`vite.browser.config.ts`) and publishes it to
`WebEditor/wwwroot/js/browser/index.mjs` (**291 021 bytes** measured at WE-M1.6-A, SHA-256 `ba4af1da95514b341a34076f9bd0e5c5a5b75509dd7adb53bf1d2cc0cb1cabab`).
`tools/publish-to-blazor.mjs` publishes **both** artifacts, reports each one's byte length and SHA-256, and fails when either
input is missing; `WebEditor/wwwroot/js/browser/` is gitignored under the same rule, and neither publication requires
`WebEditorDevTooling=true`. The canonical engine artifact is unchanged at **424 678 bytes** / SHA-256
`fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`.

## 4. Host build, publish and test commands

Run from the repository root:

 ```
 dotnet restore WebEditor.slnx
 dotnet build WebEditor.slnx
 dotnet test WebEditor.slnx
 dotnet publish WebEditor/WebEditor.csproj -o dist-verification
 ```

`dotnet publish` copies the Blazor static-asset tree into the publish output, so the generated engine asset is
present in the actual published artifact:

```
dist-verification/wwwroot/js/engine/index.mjs   193,876 bytes
```

The publish output directory is gitignored (`dist-verification/` in `.gitignore`) and exists only to make the
asset-inclusion claim verifiable. The CI host job runs the same command and asserts the file exists
(`ls -l dist-verification/wwwroot/js/engine/index.mjs`), which fails the job if the generated asset is not part
of the published output. The output directory is deliberately a sibling of the `WebEditor/` project directory
rather than a directory inside it: a publish copy inside the project tree places a second
`wwwroot/Components/Layout/ReconnectModal.razor.js` where the Blazor compiler scans for JS modules, and the next
build of `WebEditor.csproj` then fails with `BLAZOR106` (the failure observed in run `46725258004`).

## 5. Static-asset preflight

`WebEditor/EditorEngine/tools/run-blazor-interop.mjs` checks the served asset before any browser work:

* hard gate — the host must serve `/js/engine/index.mjs` (HTTP 200) and the body must carry the
  `@marbletree/webeditor-engine` namespace;
* WE-M1.1-R1 strengthening (non-blocking) — the served body is hashed (SHA-256) and compared with the bundle
  built by the same run, so a stale or partially published asset is visible in the log. The browser spec still
  asserts the engine marker in the page that actually loaded the module, so the run is not failed by this check.
