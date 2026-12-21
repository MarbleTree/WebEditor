# WE-M1.4-A4 — C01 cross-implementation interoperability evidence

This directory is a **verification-only archive**. Nothing in it is compiled, published, packaged or
executed by any build or test lane:

* it is **not** referenced by `WebEditor.slnx`, `WebEditor/WebEditor.csproj`, `WebEditor.Tests/WebEditor.Tests.csproj`,
  `WebEditor/EditorEngine/package.json`, the vitest or Playwright configurations, or any GitHub Actions workflow;
* it sits **outside `WebEditor/`** deliberately — `WebEditor/WebEditor.csproj` is an SDK-style project that keeps
  default compile items enabled, so any `.cs` file beneath `WebEditor/` would be compiled into the production host.
  Keeping the C# harness at the repository root makes that impossible;
* the two `.json` artifacts are pinned to LF by `.gitattributes` so their recorded SHA-256 digests stay true on
  every checkout.

The evidence is preserved here (rather than only in a session working area) so the WE-M1.4-A4 completion report's
C01 claims can be re-derived from the repository itself.

## Contents

| Path | Role |
|---|---|
| `webeditor-a4-export.json` | The canonical DJSON produced by an actual WebEditor `setMarks` transaction carrying both the foreground colour and the background highlight. **379 bytes**, SHA-256 `b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf`. |
| `documentplatform-a4-reexport.json` | DocumentPlatform's canonical re-write of that document at implementation revision `c7fbb991b8acfafd642e355a09ce659c658a4041`. **413 bytes**, SHA-256 `8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697`. |
| `export-from-webeditor.mjs` | Imports the published production engine bundle `WebEditor/wwwroot/js/engine/index.mjs`, applies one `setMarks` transaction with both marks, writes the canonical serialization verbatim, then re-loads it to prove intra-engine byte stability. |
| `read-back-in-webeditor.mjs` | Feeds `documentplatform-a4-reexport.json` back through the WebEditor engine (symmetry check). |
| `interop/Program.cs` | Console harness: `DocumentJsonReader.Read` → `DocumentValidator` → `DocumentJsonWriter.Write` → `DocumentJsonReader.Read`, asserting acceptance, exactly one `color` hex `ff0000`, exactly one `highlight` hex `ffff00`, zero diagnostics, and byte-stable re-write. Prints `RESULT: PASS`. |
| `interop/InteropA4.csproj` | Scratch project that `ProjectReference`s DocumentPlatform's `src/DocumentPlatform.Core/DocumentPlatform.Core.csproj`. The DocumentPlatform checkout is supplied with the `DocumentPlatformA4Dir` MSBuild property; there is **no** committed dependency on DocumentPlatform. |

## Reproducing the evidence

Prerequisites: Node.js, the generated engine bundle (`npm run build` in `WebEditor/EditorEngine` publishes it into
`WebEditor/wwwroot/js/engine/`), a .NET SDK, and a DocumentPlatform checkout at the accepted A4 implementation
revision `c7fbb991b8acfafd642e355a09ce659c658a4041`.

```powershell
# 1. WebEditor authors the colour pair through a real transaction
node verification/WE-M1.4-A4/export-from-webeditor.mjs

# 2. DocumentPlatform's accepted A4 reader/writer reads, writes and re-reads it
dotnet run --project verification/WE-M1.4-A4/interop/InteropA4.csproj `
  "-p:DocumentPlatformA4Dir=<path to the DocumentPlatform checkout>" -- `
  verification/WE-M1.4-A4/webeditor-a4-export.json

# 3. WebEditor reads DocumentPlatform's canonical output back
node verification/WE-M1.4-A4/read-back-in-webeditor.mjs
```

Step 2 writes `documentplatform-a4-reexport.json` next to the input file. Both harnesses resolve every path
relative to their own location, so they run from any working directory.

Expected: step 1 reports `status=applied commandsApplied=1 diagnostics=[]`, `bytes=379` and the SHA-256 above,
with `byteStable=true`; step 2 ends with `RESULT: PASS`; step 3 reports `accepted=true` with zero diagnostics
and both marks intact.
