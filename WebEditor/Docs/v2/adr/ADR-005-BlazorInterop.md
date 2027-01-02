# ADR-005: BlazorInterop

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility.

## Proposed decision
Browser-owned session with batched host API. See ARCHITECTURE.md for detailed constraints.

## Alternative
Per-keystroke interop. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
Revision conflicts and disposal must be tested. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.

## M0 evidence (WE-M0, 2026-11-28)
- Concrete v1 evidence: v1 already matches the ADR. The interop surface is `init(root, dotNetRef, initialHtml)` (`WebEditor.razor:224`), `getDocument(root) → DocumentSnapshot{Json,Error}` (`WebEditor.razor:160`, consumed at `163-174 GetCurrentDocumentAsync`), `dispose(root)` (`244-266`), and `UploadImage(IJSStreamReference, fileName, contentType) → UploadResult{Id,Error}` (`176-201`), with `HandleDocumentChanged(string)` `[JSInvokable]` at `229`. Transport is already batched: one whole JSON document per change, not per keystroke. Sixteen `data-*` attributes wire the page to the modules (`WebEditor.razor:16`).
- Alternatives actually available: (a) keep the current surface as the baseline; (b) extend it with explicit command/transaction transport.
- Compatibility impact: (a) is the lowest-risk option and keeps existing tests meaningful, but whole-document sync means ADR-003's transaction granularity is invisible to the host, so host-side conflict detection stays coarse. Note the transport limits already disagree: SignalR frames are capped at 512 KiB (`Program.cs:12`) while the client guard `DotNetSyncMaxBytes` is 256 KiB (`WebEditor.razor:155`) — a 2× mismatch recorded as unverified in practice.
- Owner decision required: approve (a) as the baseline surface, and decide whether v2 adds a transaction transport or keeps whole-document sync. Also decide whether the 256 KiB / 512 KiB mismatch is reconciled.

## Owner decision (WE-M1.0, 2026-11-29)

Approved (a) as the baseline surface. WE-M1.0 adds a verified interop smoke path only: `WebEditor/Components/EngineInterop.razor`
(`@rendermode InteractiveServer`) imports the Vite-built ES module `js/engine/index.mjs` and calls `ping()`;
verified by `WebEditor.Tests/EngineInteropTests.cs` (3 tests) and `EditorEngine/e2e/blazor/interop.spec.ts`.
No transaction transport is added. The 256 KiB / 512 KiB mismatch is **not** reconciled at WE-M1.0; it is
recorded as SEC-08 with resolution milestone WE-M1.2.

## WE-M1.6 amendment disposition (applied at the CP0 final acceptance, 2026-12-31)

**Applied, not proposed.** With the Project Lead's acceptance of WE-M1.6-CP0, WE-M1.6-CP0-R1 and the targeted closure
(closure revision `5d178d985b3e07e0f5bbade5698e38fc126e92f9`, reviewed HEAD `f118173f20e8fd644a3a4a67f2cb7b75c2a6e92d`,
Linux CI run **215** `53211928043`), the amendment first proposed at WE-M1.6-CP0 and revised at CP0-R1 becomes a disposition
of this ADR:

- The WE-M1.6-CP0 **raw-size document transport ceiling** (256 KiB default / 512 KiB ceiling) is **not adopted**. Document
  movement across this interop boundary uses **bounded chunked document transfer** under **three distinct boundaries**: ordinary
  import bounded by `maxImportBytes` (an import gate, checked before decode), ordinary export bounded by an allowance **derived
  from the response allowance in force**, and recovery export bounded by the engine's own `maxEncodedBytes`. Per-message bounds
  are **measured against the encoder that carries the message**, per **AD-C16-06** and ADR-014 **AD-E06**.
- **No accepted allowance is widened.** `maxInteropResponseBytes` keeps its **64 KiB default** and **4 KiB supported minimum**;
  the SignalR frame is not raised.
- **SEC-08 remains open.** The milestone discrepancy noted at line 29 above (WE-M1.2 here, WE-M5.3 in
  `WE-SECURITY-REGISTER.md`) is **still not resolved**; this ADR's successor documents follow the register, and the discrepancy
  stays submitted for Project Lead reconciliation.
- The baseline surface itself — `init` / `getDocument` for the v1 article editor — is **unchanged**. The bounded transfer surface
  is additive and belongs to the WE-M1.6 checkpoints, whose implementation is **submitted for review, not accepted**.
