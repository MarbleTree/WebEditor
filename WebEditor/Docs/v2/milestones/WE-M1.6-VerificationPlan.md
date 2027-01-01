
# WE-M1.6 — Verification Plan

**Status:** **proposed, revision 1.1.** Nothing in this document has been executed as WE-M1.6 verification. Rows marked
*proposed* describe work to be done at a future authorised checkpoint; rows marked *previously verified* point at evidence
that already exists at the accepted baseline. **No proposed result is claimed anywhere in this plan.** Revised at
**WE-M1.6-CP0-R1** so every requirement is traceable to a review finding; the traceability table is **§10**.

**Date:** 2026-12-31 · **Revision:** 1.1 · **Milestone:** WE-M1.6-CP0-R1

**This document owns:** the automated verification matrix, product-owner manual acceptance scenarios, production
isolation requirements and regression gates. The contracts being verified live in `WE-M1.6-HostIntegrationContract.md`;
the checkpoint exit criteria live in `WE-M1.6-ImplementationPlan.md`.

---

## 1. Evidence classes

| Class | Meaning | Rule |
|---|---|---|
| **Previously verified** | Evidence that exists at the accepted baseline `83530443…` and can be re-run | May be cited with its existing identity; re-running it proves it still passes, nothing more |
| **Newly proposed** | WE-M1.6 verification that does not exist yet | Must be labelled as proposed until executed |
| **Deferred limitation** | Accepted, registered limitations WE-M1.6 does not resolve | Must be named in the acceptance record as *not exercised*, never silently omitted |

The baseline evidence available for re-use: **3 207** TypeScript unit tests across **131** files, **254** Chromium
Playground tests, **130** .NET tests, and the canonical engine artifact at **424 678** bytes
`fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`.

---

## 2. The verification matrix

| # | Area | Class | Automated | Manual | Checkpoint |
|---|---|---|---|---|---|
| 1 | Default-production component initialisation | **Newly proposed** | Headless check drives the production **adapter** to a document state in a published default-`WebEditorDevTooling` output at A (no component exists yet); the same check drives the **component** at B, C and D | Product owner opens the reference route on a published build | A (adapter only), B, C, D |
| 2 | Actual production asset identity | **Newly proposed** | Digest pin: browser at the **identity acquired at A** (measured bytes and SHA-256, recorded as measured), engine 424 678 B `fcf8b97c…` **unchanged**; served bytes compared to disk before use | none | A, D |
| 2a | Acquired-identity discipline | **Newly proposed** (**F-C16-01**) | The gate pins the browser artifact at the digest measured in the same change that added the adapter; B, C and D re-verify that the digest is **unchanged since A**; the CP0 baseline `3b329933…` / 260 723 B is cited only as historical evidence of what CP0 verified | none | A, B, C, D |
| 3 | Canonical DJSON loading and export | **Newly proposed** for the component path; **previously verified** at the session layer | Load → edit → `ExportAsync` → re-load → byte-identical canonical text; assert `schema: "djson"`, `version: 2`, and absence of `we-content` | Product owner saves from the reference page and re-opens | B, C, D |
| 4 | Invalid document refusal | **Newly proposed** for the component path; **previously verified** at the session layer | Malformed, oversized and wrong-schema inputs refuse with a named code and leave the previous document untouched | none | B, D |
| 5 | Text editing, selection and navigation | **Previously verified**, re-run as regression | Existing browser suites; plus a component-level check that the toolbar drives the same accepted paths | Product owner types, selects and navigates on the reference page | C, D |
| 6 | Existing formatting behaviour | **Previously verified**, re-run | Existing mark, colour, highlight, link and clear-formatting suites | Product owner applies each control | C, D |
| 7 | Combined foreground colour and highlight | **Previously verified**, re-run | The accepted Amendment A4 pair rule and its fixtures | Product owner applies both to one selection | C, D |
| 8 | Undo and redo | **Previously verified** at the session layer; **newly proposed** for the toolbar | Existing history suites; plus toolbar enabled/disabled state tracking `historyAvailability().undo` and `.redo` **independently**, covering undo-available-with-redo-unavailable and the reverse (**F-C16-07**) | Product owner undoes and redoes a mixed edit sequence | C, D |
| 9 | Read-only mutation prevention | **Newly proposed** | In read-only mode every mutation call is refused at the session layer while selection and navigation continue to work; the refusal is asserted, not inferred from a hidden button | Product owner attempts every mutation control in read-only | B, C, D |
| 10 | Commit-notification correctness | **Newly proposed** (**F-C16-04**) | A typing burst yields at most **one coalesced** notification carrying the **latest** change token; the observer distinguishes `commit`, `restored`, `replaced`, `noChange`, `refused`, `selection`, `projection`, `mode` and `historyAvailability`; a no-change keystroke produces `noChange` and not `commit`; no document in the payload; no .NET round trip per keystroke; coalescing does not depend on undo-group closure | none | A (observer), B, D |
| 10a | Dirty and saved-state ownership | **Newly proposed** (**F-C16-04**) | `dirty` is browser-owned and equals `currentToken != savedToken`; `ConfirmSavedAsync(token)` marks saved only for the exported token; confirming an **older** export does **not** clear dirty for a newer state; a stale token refuses with `staleSavedToken`; a throwing host callback is reported once as `hostCallbackFailed` without rolling back the document | none | B, D |
| 11 | Host parameter update behaviour | **Newly proposed** (**F-C16-07**) | A `Mode` change is **acknowledged by the browser** before it is treated as applied; `InitialDocumentText` change after the initial load is ignored; `MaxDocumentTransferBytes` is clamped, never widened; no assertion may claim synchronous application of a host parameter before browser acknowledgement | none | B, D |
| 12 | Document replacement and stale callbacks | **Newly proposed** (**F-C16-03**) | Two overlapping `LoadAsync` calls are **ordered**, not lost: the result of the operation that linearised is delivered even though the later one is refused; a replacement without a matching `expectedChangeToken` refuses with `changeTokenMismatch`; a replacement without `discardUnexportedEdits` refuses with `unexportedEditsExist`; history retirement on differing snapshot identity is reported | none | B, D |
| 12a | Committed-versus-refused distinguishability | **Newly proposed** (**F-C16-03**) | An acknowledgement interrupted after commit reports `Committed=true` with `acknowledgementLost`, and the host can recover by idempotent re-export and token comparison; a refusal reports `Committed=false` with `DocumentPreserved=true` and leaves document, selection and history untouched | none | B, D |
| 13 | Preservation of unexported committed edits | **Newly proposed** (**F-C16-03**, **F-C16-04**) | Edit, do not export, export: the exported bytes contain every committed edit and carry the token of that state; a refused replacement leaves them intact; a replacement that would discard them requires explicit authorisation | none | B, D |
| 14 | Multiple editor instance isolation | **Newly proposed** | Two components on one page: independent sessions, selections, histories and root claims; disposing one leaves the other working; formatting targets belong to the focused instance | Product owner edits both simultaneously | B, C, D |
| 15 | Disposal and resource cleanup | **Newly proposed** (**F-C16-05**) | `DisposeAsync()` twice; dispose during an in-flight update returns a **declined** typed result and keeps ownership; listeners, observers, selection, clipboard and command target are each released **exactly once**; the root claim is released only with an **accepted** dispose; browser-side cleanup still runs when interop is unavailable | none | B, D |
| 16 | Interop and transport failures | **Newly proposed** (**F-C16-02**, **F-C16-05**) | A truncated, out-of-order or digest-mismatched transfer never publishes and is never acknowledged; a document past the aggregate allowance refuses with `documentTransportLimitExceeded` and stays dirty; a save is never acknowledged from a refusal; disconnection is detected from the browser's reconnect-state events rather than from a `JSDisconnectedException` alone | Product owner observes the failure presentation | B, D |
| 16a | Circuit disconnection and reconnection | **Newly proposed** (**F-C16-05**) | While disconnected the instance keeps its document, edits and history, continues to authorise editing browser-side, and marks committed edits unsaved; a successful reconnection to the **same** circuit re-synchronises **without creating a second attachment** and without reconstructing the component; definitive circuit loss produces a named terminal state; retry is **bounded** and driven by the browser's update-completion event, never by a timer or a document-visibility loop | Product owner disconnects and reconnects | B, D |
| 17 | Practical document-size workloads | **Previously verified** as evidence, **newly proposed** as component behaviour (**F-C16-02**) | The accepted 30 000-character sparse and 60 000-character formatted shapes **load, edit and export successfully** through chunked transfer; the **measured** worst-case encoded chunk message stays inside the effective limit of each supported host configuration; a document grown by editing past an ordinary message limit still exports | Product owner works a 10–20 page document | A, B, C, D |
| 18 | Development asset exclusion | **Revised, previously verified** | The revised gate rows in ArchitecturePlan §6.3, including the negative HTML control assertions | none | A, D |
| 18a | Independent-host consumption | **Newly proposed** (**F-C16-06**) | A consumer project referencing **only** `WebEditor.Component` builds at default `WebEditorDevTooling`, serves both artifacts at the acquired digests, contains no development asset, route or control identity, and initialises the component; exactly one copy of each artifact reaches the consumer's static web asset set; no publish output is nested in the consumer (`BLAZOR106`) | Product owner runs the consumer build | B, D |
| 19 | Existing accepted regression suites | **Previously verified**, re-run | 3 207 unit / 254 Chromium / 130 .NET, with the engine artifact byte-identical | none | D |
| 19a | Document-state distinction | **Newly proposed** (**F-C16-07**) | `Attached` with no document, `ReadyEmpty` from `newEmpty()`, `ReadyLoaded` from a supplied document, and a **refused initial load** that stays `Attached` and reports the failure — never silently replaced by an empty document; focus transfer into the editor and keyboard-only toolbar use drive the accepted commands | Product owner starts a new document and reloads a saved one | B, C, D |

---

## 3. Automated verification requirements

| Requirement | Detail |
|---|---|
| **Against served artifacts, not source** | Any browser-level check must prove the SHA-256 of each served asset against disk before driving it, following the pattern the existing performance tool already enforces |
| **One publication, several assertions** | The isolation gate publishes once and asserts the whole production surface; per-checkpoint re-publication would let a stale publication pass |
| **No duration thresholds** | No automated case may assert a timing threshold. Stages a path never reached are reported as never measured, never as zero |
| **Refusals are asserted positively** | A refusal is proven by its code and by the untouched prior state, not by the absence of a change |
| **No synthetic substitute for manual acceptance** | A headless check standing in for product-owner native verification is the defect TD-72 registers; it must not recur here |

---

## 4. Product-owner manual acceptance scenarios

| # | Scenario | Expected |
|---|---|---|
| M-1 | Open the reference route on a published default-production build | The component initialises; no development control is visible anywhere on the page |
| M-2 | Type, select, navigate, apply each toolbar control, undo and redo | Every control behaves as the accepted Playground does, with no diagnostic surface present |
| M-3 | Apply foreground colour and highlight to one selection together | Both are present, per the accepted A4 rule |
| M-4 | Switch the host to read-only and attempt every mutation | Every mutation is refused; selection and navigation still work; the mode is stated in the UI |
| M-5 | Work a 10–20 page document, save, reload, re-open | The saved document re-opens identically |
| M-6 | Open two editors at once and edit both | Independent behaviour; neither affects the other |
| M-7 | Navigate away with an editor open | No error surfaces; the instance disposes |
| M-8 | Work a document larger than an ordinary interop message | The document loads, edits and **saves** through chunked transfer; only a document past the aggregate allowance produces the named refusal, and the host does not report a save |
| M-9 | Break the Blazor circuit, then restore it | The editor states that it is not live and that edits are retained but unsaved; on reconnection to the same circuit the **same** editor resumes with its document, selection and history intact and no second editor appears; on definitive loss the terminal presentation is shown and no unbounded retry occurs |
| M-10 | Start a new document from the reference page with no document supplied | The component presents the empty-document state from `newEmpty()`; a failed initial load is shown as a failure, never as an empty document |

Each scenario must be recorded as **performed** or **not performed**. A scenario that is not performed is listed as
not performed.

---

## 5. Regression gates

| Gate | Command | Baseline |
|---|---|---|
| TypeScript unit | `npm run test:unit` | 3 207 tests / 131 files |
| Chromium Playground | `npm run test:playground` | 254 tests |
| Blazor interop harness | `npm run test:blazor` | the accepted harness suite |
| .NET | `dotnet test` | 130 tests |
| Typecheck | `npm run typecheck` | clean |
| Production isolation | `npm run test:production-isolation` | exit 0, with the **revised** rows |
| Engine artifact | the gate's byte pin | 424 678 B / `fcf8b97c…` unchanged |

A WE-M1.6 change that alters the engine artifact digest is a regression signal, not a packaging detail, and must be
explained before it is accepted.

---

## 6. Document-scale and performance evidence rules

| Rule | Reason |
|---|---|
| The 30 000- and 60 000-character shapes are **evidence**, not page-count equivalents and not hard limits | TD-73's own record describes the 100 000-character multi-block shape as "the observed practical limit rather than an unsupported case"; the practical target remains 10–20 pages |
| No claim of production readiness may be drawn from the absence of a timing failure | TD-73 records this explicitly (plan F08) |
| Formatted documents must be measured in **encoded bytes**, not characters | A formatting-heavy document can cross a message limit while its text is modest, which is why transfer is bounded in **encoded chunk bytes** with an aggregate allowance equal to `maxImportBytes` (host contract §6) |
| The effective transport message ceiling is a **measured** quantity | The protocol envelope, JSON encoding and escaping are not constants I can assert from documentation; boundary cases must record the measured ceiling for each supported host configuration |
| No per-keystroke whole-document serialization check may be added to police message size | Principle 6 forbids reintroducing whole-document cost per keystroke; transport bounding belongs at the explicit transfer boundary |
| TD-73 and TD-74 remain open and must appear in the acceptance record as unresolved | WE-M1.6 introduces no incremental or partial projection and no navigation-behaviour change |

---

## 7. Production isolation requirements

The revised gate is a **strengthening**, not a relaxation. Requirements:

| # | Requirement |
|---|---|
| I-1 | Every current gate assertion is retained: the Playground and harness assets are absent; `/playground`, `/engine-interop`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` are not served; `/js/engine/index.mjs` is served; the engine is pinned byte for byte |
| I-2 | `wwwroot/js/browser/index.mjs` moves from *asserted absent* to **asserted present and digest-pinned at the identity acquired at A** — measured in the same change that adds the adapter, and re-verified unchanged at B, C and D (**F-C16-01**) |
| I-3 | `/js/browser/index.mjs` moves from *not served* to **served, HTTP 200** |
| I-4 | The production component's route and assets are asserted **served**, and the component is asserted to **initialise** with `WebEditorDevTooling` at its default |
| I-5 | The published production HTML is asserted to contain **none** of the development control identities (`we-playground-toolbar`, `we-playground-history`, `we-playground-color`, `we-playground-highlight`, `we-playground-link`, `we-playground-probe`, `we-playground-selection`, `we-playground-open-file`, `we-playground-sample-select`, `we-playground-stage`) nor the development control labels enumerated in ArchitecturePlan §6.3 |
| I-6 | The gate's success message is revised in the same change, because the current wording would otherwise assert something the publication no longer does |
| I-7 | Publication output stays **outside** `WebEditor/`, since a nested publish output is enumerated as a second copy of the static web assets and fails the host build with `BLAZOR106` |
| I-8 | If a separate component project is introduced (AD-C16-01), its static-web-assets root is covered by the same assertions, so isolation cannot be achieved by publishing the development surface into the library instead of the app |
| I-9 | The same assertions run against an **independent consumer** that references only the component library, so the library cannot become an alternative route for leaking development assets (**F-C16-06**) |
| I-10 | The component library contributes **exactly one** copy of each artifact to the consumer's static web asset set, and no publish output is nested inside the consuming application (**F-C16-06**) |
| I-11 | No A-stage exit criterion may require a B- or C-stage artifact. A verifies the browser adapter, the acquired asset identity and production asset isolation **without the production Razor component** (**F-C16-06**) |

I-5 is the row that makes this a strengthening: today the gate proves the development **routes** are gone; the revised
gate also proves the development **controls** cannot leak into production markup even if an asset boundary is drawn
carelessly. This is the accepted AD-P08 rule — hiding a navigation link is not sufficient isolation — applied to the
new surface.

---

## 8. Deferred limitations that must be named, not omitted

| Item | WE-M1.6 disposition |
|---|---|
| **TD-72** native IME reliability | Deferred by product-owner decision; **not exercised** by any WE-M1.6 verification; no reopening |
| **TD-73** whole-document interaction cost | Open; WE-M1.6 adds no projection or transaction change; the component inherits the cost |
| **TD-74** long-paragraph vertical navigation | Open; the reference page must be expected to exhibit it on a single paragraph longer than the viewport |
| Extreme coordinate-index availability limitations | Unchanged; the component exposes no index surface |
| Formatting-heavy history retention limits under the ADR-013 allowances | Unchanged; the component exposes **`CanUndo` and `CanRedo` separately**, derived from the accepted `historyAvailability()` fields (**F-C16-07**) |
| Documents above the aggregate transfer allowance | Refused by name with the save unacknowledged; the allowance is **equal to** the accepted `maxImportBytes` and is not widened; the effective per-message ceiling is **measured**, not assumed (**F-C16-02**) |
| **SEC-08** | Stays **Open** with resolution milestone **WE-M5.3**; WE-M1.6 narrows the "no document-size limit enforced end-to-end" clause for the production editor path and does not close the row. Planning documentation cannot resolve it, and no claim of resolution is made |
| Circuit reconnection | **Partially deferred.** Detection, instance preservation, re-synchronisation and bounded retry are specified; full session re-attachment after definitive circuit loss remains **deferred** beyond WE-M1.6 (**F-C16-05**) |
| ADR-005 / SEC-08 milestone discrepancy | ADR-005 line 29 states SEC-08's resolution milestone is **WE-M1.2**; `WE-SECURITY-REGISTER.md` line 42 states **WE-M5.3**. Recorded, **not resolved**; this plan follows the register and submits the discrepancy for Project Lead reconciliation |

---

## 9. Evidence discipline

1. No row of §2 may be reported as passed until it has been executed at the delivered HEAD.
2. Re-running an accepted suite proves it still passes; it does not establish production readiness, native IME
   reliability or performance acceptability.
3. A manual scenario that was not performed is recorded as not performed.
4. A refusal is evidence only when the code, the untouched prior state and the absence of a host acknowledgement are
   all asserted.
5. The canonical engine artifact digest is part of the evidence, not a footnote: an unchanged digest is what proves
   WE-M1.6 did not buy isolation or convenience by altering the engine.
6. An **acquired** artifact identity must be reported as measured at the checkpoint that changed it. Presenting a
   measured digest as a pre-existing accepted constant is a reporting defect, and the CP0 baseline browser digest is
   historical evidence only.

---

## 10. Traceability from the CP0-R1 findings to verification

Each corrective finding has verification requirements above. This table is the review trail: finding → requirement.

| Finding | What must be verified | Where |
|---|---|---|
| **F-C16-01** shared browser artifact identity | The browser artifact is pinned at the identity **acquired at A**, re-verified unchanged at B/C/D, and the CP0 baseline digest is cited only as history | Matrix 2, 2a; ImplementationPlan A-1, A-6; gate I-2 |
| **F-C16-02** bounded transport and saveability | The 30 000 and 60 000 workloads load, edit and **export**; measured per-message ceilings; growth past a message limit still exports; partial transfers never publish or acknowledge; no per-keystroke serialization check | Matrix 16, 17; §6 rules; ImplementationPlan A-8, A-9, B-3, B-4; M-8 |
| **F-C16-03** operation ordering | Overlapping operations are ordered and committed results delivered; refusal versus lost-acknowledgement are distinguishable; replacement requires token match and discard authorisation | Matrix 12, 12a, 13; ImplementationPlan B-5, B-6, B-7 |
| **F-C16-04** notifications, tokens and saved state | Observer kind taxonomy; one coalesced latest-state notification; token minted at commit; dirty browser-owned, saved host-owned with token qualification; host callback failure reported without rollback | Matrix 10, 10a; ImplementationPlan B-2; contract §5 |
| **F-C16-05** circuit and disposal ownership | Browser-side disconnection detection; edits retained and unsaved; same-circuit reconnection preserves the instance; no duplicate attachment; exactly-once release; declined disposal reported honestly; bounded retry | Matrix 15, 16, 16a; ImplementationPlan B-10, B-12; M-9 |
| **F-C16-06** RCL assets and staged gates | Independent consumer referencing only the library; one copy of each artifact; no nested publish output; no B/C artifact required as an A exit criterion | Matrix 18a; gate I-9, I-10, I-11; ImplementationPlan B-14, B-15, §7 |
| **F-C16-07** initialization, mode and toolbar | Four document states; refused initial load never replaced; acknowledged mode transitions; independent Undo/Redo; focus transfer, keyboard toolbar use, multiple instances, formatting-target ownership | Matrix 8, 11, 14, 19a; ImplementationPlan C-3; M-10 |
