# WE-SECURITY-REGISTER — WebEditor v2 security register

Revision: 1.0 | Date: 2026-11-29 | Scope: WebEditor v2 (WE-M1.0 and later)
Authority for shared document semantics: `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`
(see `WebEditor/Docs/GOVERNANCE.md`).

Security requirements apply to WebEditor v2. Obsolete v1 behavior is not hardened; findings are carried forward
only where the same boundary exists in v2. No finding below may be closed by weakening an existing test.

| ID | Finding | Severity | Affected components | Status | Proposed resolution milestone | Verification requirements |
|---|---|---|---|---|---|---|
| SEC-01 | Image proxy is unauthenticated: `/storage/images/{id:guid}` forwards to StorageService without authorization, exposing every image by GUID | 🔴 HIGH | `WebEditor/Program.cs:58-91`, `WebEditor/Services/StorageServiceClient.cs` | Open | WE-M1.2 (transport/interop) | Authorization check on the route; negative test that an unauthorized/foreign-tenant GUID is refused; no GUID enumeration |
| SEC-02 | Raw HTML injection: `InitialHtml` is injected as raw HTML into the page, bypassing the sanitizer | 🔴 HIGH | `WebEditor/Components/Pages/WebEditor.razor:211`, `WebEditor/Services/DocumentHtmlRenderer.cs` | Open | WE-M1.1 (strict loading + validation boundary) | Renderer sanitizes or refuses authored HTML; bUnit test asserts `<script>`/event-handler payloads do not reach the DOM |
| SEC-03 | Unsafe URL handling: `HtmlSafety.SanitizeLinkUrl` accepts protocol-relative (`//host`) and backslash (`\evil.com`) URLs | 🟠 MEDIUM | `WebEditor/Services/HtmlSafety.cs`, `WebEditor/wwwroot/js/editor/html-sanitizer.js` | Open | WE-M1.1 | Table-driven tests: `//x`, `\x`, `javascript:`, `data:` refused; only allow-listed schemes accepted |
| SEC-04 | Duplicate JSON members accepted: System.Text.Json permits duplicate keys, but DJSON §15.4 requires rejection | 🟠 MEDIUM | `WebEditor/Services/DocumentJson.cs`; new `EditorEngine/src/serialization` | Open | WE-M1.1 (strict JSON loading) | Strict loader rejects duplicate members; upstream `refuse-*` fixture with duplicate members must be refused |
| SEC-05 | Invalid Unicode accepted: unpaired surrogates are not rejected | 🟠 MEDIUM | `WebEditor/Services/DocumentJson.cs`; new `EditorEngine/src/validation` | Open | WE-M1.1 | Validation rejects unpaired surrogates and invalid escapes; upstream fixture refused with diagnostic |
| SEC-06 | Unknown-content loss: unknown fields and block types are silently dropped on load/save | 🟠 MEDIUM | `WebEditor/Services/DocumentJson.cs`; new `EditorEngine/src/model` (unknown-property preservation) | Open | WE-M1.1 | Round-trip test preserves unknown members byte-for-byte in canonical output; no silent drop |
| SEC-07 | Resource lifecycle: orphaned StorageService objects; no dispose path for images/uploads | 🟡 LOW | `WebEditor/Program.cs` (upload route), `StorageServiceClient.cs` | Open | WE-M1.2 | Lifecycle test: upload then delete leaves no orphan; dispose endpoint exercised |
| SEC-08 | Document transport and limits: SignalR frame limit 512 KiB vs `DotNetSyncMaxBytes` 256 KiB; no document-size limit enforced end-to-end | 🔴 HIGH | `WebEditor/Program.cs`, `WebEditor/wwwroot/js/editor/dotnet-sync.js`, `EditorEngine/src/interop` | Open | WE-M1.2 | Single authoritative limit constant; oversize document refused with a diagnostic; both transports tested at the boundary |
| SEC-09 | `"AllowedHosts": "*"` ships in the tracked default configuration | 🟡 LOW | `WebEditor/appsettings.json:18` | Open | WE-M1.2 | Host allow-list configured; test asserts a disallowed `Host` header is refused |
| SEC-10 | Fixture provenance drift: vendored upstream fixtures must stay pinned to an upstream revision | 🟡 LOW | `WebEditor/EditorEngine/fixtures/upstream/`, `tools/fetch-upstream-fixtures.mjs` | Open (guardrail) | WE-M1.1 | `npm run fixtures:verify` must pass in CI; hash mismatch fails the build |

## Notes

- Severity is assigned for WebEditor v2 risk, not for the retired v1 prototype.
- SEC-04, SEC-05 and SEC-06 are contract requirements inherited from the DJSON specification; the normative
  wording lives upstream and is not restated here beyond the disposition.
- WE-M1.0 adds no new security exposure: the new engine module exports only `ping()` and `LAYERS`, and the
  interop page imports a same-origin fingerprinted asset. Verified by `WebEditor.Tests/EngineInteropTests.cs`
  and `EditorEngine/e2e/blazor/interop.spec.ts`.
