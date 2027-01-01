
# WE-M1.6-CP0 — Verification Plan

**Status:** **proposed.** Nothing in this document has been executed as WE-M1.6 verification. Rows marked *proposed*
describe work to be done at a future authorised checkpoint; rows marked *previously verified* point at evidence that
already exists at the accepted baseline. **No proposed result is claimed anywhere in this plan.**

**Date:** 2026-12-31 · **Revision:** 1.0 · **Milestone:** WE-M1.6-CP0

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
| 1 | Default-production component initialisation | **Newly proposed** | Headless check drives the component to `Ready` in a published default-`WebEditorDevTooling` output | Product owner opens the reference route on a published build | A (adapter only), B, C, D |
| 2 | Actual production asset identity | **Newly proposed** | Digest pin: browser 260 723 B `3b329933…`, engine 424 678 B `fcf8b97c…`; served bytes compared to disk before use | none | A, D |
| 3 | Canonical DJSON loading and export | **Newly proposed** for the component path; **previously verified** at the session layer | Load → edit → `ExportAsync` → re-load → byte-identical canonical text; assert `schema: "djson"`, `version: 2`, and absence of `we-content` | Product owner saves from the reference page and re-opens | B, C, D |
| 4 | Invalid document refusal | **Newly proposed** for the component path; **previously verified** at the session layer | Malformed, oversized and wrong-schema inputs refuse with a named code and leave the previous document untouched | none | B, D |
| 5 | Text editing, selection and navigation | **Previously verified**, re-run as regression | Existing browser suites; plus a component-level check that the toolbar drives the same accepted paths | Product owner types, selects and navigates on the reference page | C, D |
| 6 | Existing formatting behaviour | **Previously verified**, re-run | Existing mark, colour, highlight, link and clear-formatting suites | Product owner applies each control | C, D |
| 7 | Combined foreground colour and highlight | **Previously verified**, re-run | The accepted Amendment A4 pair rule and its fixtures | Product owner applies both to one selection | C, D |
| 8 | Undo and redo | **Previously verified** at the session layer; **newly proposed** for the toolbar | Existing history suites; plus toolbar enabled/disabled state tracking `historyAvailability()` | Product owner undoes and redoes a mixed edit sequence | C, D |
| 9 | Read-only mutation prevention | **Newly proposed** | In read-only mode every mutation call is refused at the session layer while selection and navigation continue to work; the refusal is asserted, not inferred from a hidden button | Product owner attempts every mutation control in read-only | B, C, D |
| 10 | Change notification correctness | **Newly proposed** | A typing burst yields at most one notification carrying only `{changeToken, revision, dirty, mode, historyAvailable, droppedNotifications}`; no document in the payload; no .NET round trip per keystroke | none | B, D |
| 11 | Host parameter update behaviour | **Newly proposed** | `Mode` change takes effect before the next interaction; `InitialDocumentText` change after the initial load is ignored; `MaxDocumentTransportBytes` is clamped, never widened | none | B, D |
| 12 | Document replacement and stale callbacks | **Newly proposed** | Two overlapping `LoadAsync` calls; the superseded response is dropped by sequence and token; history retirement is reported when the snapshot identity differs | none | B, D |
| 13 | Preservation of unexported committed edits | **Newly proposed** | Edit, do not export, export: the exported bytes contain every committed edit; a refused replacement leaves them intact | none | B, D |
| 14 | Multiple editor instance isolation | **Newly proposed** | Two components on one page: independent sessions, selections, histories and root claims; disposing one leaves the other working | Product owner edits both simultaneously | B, C, D |
| 15 | Disposal and resource cleanup | **Newly proposed** | `DisposeAsync()` twice; dispose during an in-flight update; listeners, observers, selection, clipboard and command target released; root claim released exactly once | none | B, D |
| 16 | Interop and transport failures | **Newly proposed** | Over-allowance load and export refuse with `documentTransportLimitExceeded` and no bytes crossed; `JSDisconnectedException` is terminal and does not re-attach; a save is never acknowledged from a refusal | Product owner observes the failure presentation | B, D |
| 17 | Practical document-size workloads | **Previously verified** as evidence, **newly proposed** as component behaviour | The accepted 30 000- and 60 000-character shapes load, edit and export through the component; an over-allowance formatted shape refuses with a named code | Product owner works a 10–20 page document | C, D |
| 18 | Development asset exclusion | **Revised, previously verified** | The revised gate rows in ArchitecturePlan §6.3, including the negative HTML control assertions | none | A, D |
| 19 | Existing accepted regression suites | **Previously verified**, re-run | 3 207 unit / 254 Chromium / 130 .NET, with the engine artifact byte-identical | none | D |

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
| M-8 | Trigger an over-allowance document | The named refusal is presented; the host does not report a save |
| M-9 | Break the Blazor circuit | The "editor no longer live; reload" presentation appears; no silent re-attach |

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
| Formatted documents must be measured in **encoded bytes**, not characters | A formatting-heavy document can cross `maxDocumentTransportBytes` while its text is modest, which is why §6 of the host contract treats the refusal as an expected outcome |
| TD-73 and TD-74 remain open and must appear in the acceptance record as unresolved | WE-M1.6 introduces no incremental or partial projection and no navigation-behaviour change |

---

## 7. Production isolation requirements

The revised gate is a **strengthening**, not a relaxation. Requirements:

| # | Requirement |
|---|---|
| I-1 | Every current gate assertion is retained: the Playground and harness assets are absent; `/playground`, `/engine-interop`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` are not served; `/js/engine/index.mjs` is served; the engine is pinned byte for byte |
| I-2 | `wwwroot/js/browser/index.mjs` moves from *asserted absent* to **asserted present and digest-pinned** at 260 723 B / `3b329933…` |
| I-3 | `/js/browser/index.mjs` moves from *not served* to **served, HTTP 200** |
| I-4 | The production component's route and assets are asserted **served**, and the component is asserted to **initialise** with `WebEditorDevTooling` at its default |
| I-5 | The published production HTML is asserted to contain **none** of the development control identities (`we-playground-toolbar`, `we-playground-history`, `we-playground-color`, `we-playground-highlight`, `we-playground-link`, `we-playground-probe`, `we-playground-selection`, `we-playground-open-file`, `we-playground-sample-select`, `we-playground-stage`) nor the development control labels enumerated in ArchitecturePlan §6.3 |
| I-6 | The gate's success message is revised in the same change, because the current wording would otherwise assert something the publication no longer does |
| I-7 | Publication output stays **outside** `WebEditor/`, since a nested publish output is enumerated as a second copy of the static web assets and fails the host build with `BLAZOR106` |
| I-8 | If a separate component project is introduced (AD-C16-01), its static-web-assets root is covered by the same assertions, so isolation cannot be achieved by publishing the development surface into the library instead of the app |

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
| Formatting-heavy history retention limits under the ADR-013 allowances | Unchanged; the component exposes `HistoryAvailable` only |
| Documents above `maxDocumentTransportBytes` | Refused by name; chunked export via `IJSStreamReference` is **deferred** beyond WE-M1.6 |
| **SEC-08** | Stays **Open** with resolution milestone **WE-M5.3**; WE-M1.6 narrows the "no document-size limit enforced end-to-end" clause for the production editor path and does not close the row |
| Circuit reconnection | Not supported; terminal for the instance |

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
