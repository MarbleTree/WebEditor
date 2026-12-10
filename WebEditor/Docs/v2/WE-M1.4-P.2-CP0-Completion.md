# WE-M1.4-P.2-CP0 — Completion report

**Milestone:** WE-M1.4-P.2-CP0 — Browser infrastructure closure and selection readiness
**Revision:** 1.0
**Date:** 2026-12-09
**Status:** **complete** — C01–C03 closed with permanent regression evidence, shared browser-module integration implemented and
verified, P.2 implementation plan authored. **Submitted for architectural review.**
**Repository baseline:** `3d16bc82b95702efa5b6810f8f77788b83cb7e4e`
**R1 implementation:** `e42c07654a6ccc667120605e85d517261a43be87` — **conditionally accepted**
**Inherited verified CI:** run 81 (`48426105504`)
**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`

## 1. Disposition and entry gate

The architect reviewed WE-M1.4-P.1-R1 and recorded a **conditional acceptance**: F02, F03 and F04 are accepted on the submitted
implementation and verification evidence; the presentation ceiling values recorded in `WE-M1.4-P.1-R1-Completion.md` §4 are
**approved as written**; F01, F05 and F06 required the localized closure corrections C01, C02 and C03 defined in the CP0
directive. **No separate R2 milestone was required.** TD-67 **remains closed** within its original development-harness packaging
scope.

CP0 combines those three closure corrections with the two mandatory preparation items — shared browser-module integration
(WP2) and the P.2 implementation plan (WP3). **Actual P.2 selection implementation remains unauthorized pending CP0 review**;
P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized.

| Gate item | Evidence |
|---|---|
| WE-M1.4 final architectural acceptance recorded | `WE-M1.4-Architecture.md` and the migration log, unchanged by CP0 |
| Documentation-only milestone closure present | HEAD `3d16bc8` is the R1 documentation commit; its own CI run is not transcribed, per convention |
| Accepted production engine unchanged | `WebEditor/wwwroot/js/engine/index.mjs` is **389,556 bytes**, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — byte-identical to the accepted artifact; no engine source, test, fixture, API or contract file is in the CP0 diff |
| Pinned upstream contract unchanged | `MarbleTree/DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; `npm run fixtures:verify` re-verified all 53 fixtures against their recorded upstream hashes |
| Accepted verification baseline available | R1 baseline re-run in full at CP0 (see §12) |

**Starting SHA:** `3d16bc82b95702efa5b6810f8f77788b83cb7e4e`.
**Resulting implementation SHAs:** `e55ec33c1807fc3b8c278e93bbbc174617668af2` (C01–C03, WP2, WP3, tests) and
`a3d547da613fec70038b3ab049d188338d35c4ff` (a fixture-hygiene follow-up: the worst-escaping payload in
`playground/tests/response-budget.test.ts` carried a literal U+0000 code point, which made git treat the file as binary; the
same code point is now spelled as an escape, so the measured string is unchanged and the file stays text).
**Documentation commit:** the commit containing this report and the governance updates. A commit cannot contain its own
SHA; the implementation SHAs are the two above, and the documentation commit follows them on `master`.

## 2. C01 — Effective allowance provenance

**The defect.** R1's resolver reused a supplied allowance record by identity when `Object.isFrozen` accepted it. Frozenness says
only that no property can be added, deleted or redefined — it says nothing about the *value behind* a property. A frozen object
holding an accessor whose closure returns a different number on each read passes every structural and range inspection while the
effective gates quietly move underneath the session, renderer and diagnostic collector that share the record.

**The correction** (`browser/src/limits.ts`):

| Requirement | Implementation | Anchor |
|---|---|---|
| Only resolver-created records take the identity fast path | A module-private `WeakSet` of resolved records; `isResolvedRecord` tests membership, never `isFrozen` | `limits.ts:106` `RESOLVED_RECORDS`, `:129` `isResolvedRecord`, `:117` registration inside `frozenRecord` |
| Capture each accepted external value once | The resolver reads every key into a `Map<string, number>` **before** validating anything, then validates and consumes the captured values | `limits.ts:147` `allowancesOf` |
| Validate and consume the same captured value | Range checks, ceiling narrowing and the response-budget floor all read the map, never the source object again | `limits.ts:147`–`:222` |
| Owned frozen scalar record | `frozenRecord(values)` builds a fresh frozen record from captured scalars and registers it | `limits.ts:108` |
| Faulting accessors handled consistently with the browser configuration contract | A throwing accessor or key list is reported as a configuration fault by the resolver; `EditorSession`'s constructor surfaces it as a `TypeError`, matching the pre-existing fault behaviour for invalid values | `limits.ts:147`–`:222`, `session.ts:105` |
| Approved defaults and ceilings preserved | Unchanged, byte-for-byte, including the approved §4 ceiling values the R1 review accepted | `limits.ts:49`, `:74` |

**Regression evidence** — 6 new tests in `browser/tests/limits.test.ts` (19 → 25): an externally frozen record whose accessors
answer a different value on each read is rebuilt from one capture rather than adopted; a record with a faulting accessor and one
with a faulting key list both become configuration faults; the default record is not adopted by identity from a caller; a
legitimately resolver-created record still takes the fast path; and the shared-identity property across session, renderer and
collector still holds. One fixture detail is worth recording for future authors: `Object.defineProperty` creates **non-enumerable**
accessors, so a hostile fixture must pass `enumerable: true` or the resolver never sees the property at all.

No canonical engine change of any kind.

## 3. C02 — Pending attachment lifecycle

**The defect.** R1 owned the *published* host but not an *attachment in flight*. `wePlaygroundAttach` suspends at
`await import(engineModuleUrl)`; during that window a disposal, a container removal, or a same-id container replacement could not
be observed, because there was no host to invalidate and ownership was inferred from an engine URL and a container id.

**The ownership model** (`playground/src/index.ts`):

| Mechanism | Behaviour | Anchor |
|---|---|---|
| Attachment token | `wePlaygroundAttach(engineModuleUrl, containerId, attachment)` and `wePlaygroundCommand(engineModuleUrl, command, argument, attachment)` take a token the **page** issues. A missing or empty token is refused (`attach needs an attachment token`), never guessed. | `index.ts:192`, `:284` |
| Lifecycle counter | `lifecycleSequence` is bumped by every publish and every disposal; an attach records `attempt = lifecycleSequence + 1` and compares after the import. | `index.ts:34`, `:216`, `:225` |
| Pending attachment marker | `pendingAttachment` names the attachment currently in flight, so a disposal can invalidate an attachment that has **no published host to release**. | `index.ts:64`, `:219`, `:226`, `:240`, `:252`, `:263`, `:326`–`:337` |
| Post-import rechecks | After the engine import: (a) lifecycle recheck — `a newer attach or a disposal superseded this one`; (b) **element identity and connectivity** recheck — `the container element is no longer in the page`. A disconnected element and a replacement element with the same id are both refused. | `index.ts:225`–`:248` |
| Obsolete disposal | `releaseHost` and the lifecycle guard are token-bound; a component whose token does not own the host is refused with `playground.staleGeneration` and cannot release a newer component's host, whether or not that newer attachment has published. | `index.ts:128`, `:159`, `:303` |
| Failed or superseded attachment | Registers no engine root, retains no session, publishes no projection. | asserted in `attachment.test.ts` against `registeredRootCount` |
| Idempotent cleanup preserved | A detach with nothing live and nothing pending stays the accepted `playground.notAttached` refusal; the `summary` command remains answerable once from the cached final state. | `index.ts:315`–`:344` |
| Asynchronous file-read supersession preserved | R1 F04's behaviour is untouched. | `host.ts` `openFile` |

**Razor plumbing** (`WebEditor/Components/PlaygroundPanel.razor`): each component instance mints one token
(`PlaygroundPanel.razor:126`) and passes it at all six interop call sites (`:185` attach, `:198` bindFile, `:210` command,
`:274` summary, `:290` samples, `:351` detach). `DisposeAsync` (`:342`) therefore cannot release a host a *newer* component
published, and disposal does not depend on server interop succeeding on a disconnected circuit — the browser-side lifecycle guard
and token checks are the fallback.

**Determinism without a production seam.** The unit tests exploit the fact that the attach path's only suspension point is
`await import(url)` while the detach path contains no `await`: a test starts an attach, then calls the detach **without awaiting**
it, which is guaranteed to complete inside the import window. No timer, no injected delay and no test-only export was added.

**Regression evidence** — `playground/tests/attachment.test.ts`, 11 new tests: disposal during engine import; a superseded
attach cannot be revived by a later command; a caller that did not start the pending attach cannot release it; a container taken
out of the page during the import is not attached to; a same-id replacement container is refused; two competing attaches where
only the later publishes; an obsolete component cannot release a newer component's host; a second detach disposes nothing and
keeps the accepted refusal; the same attachment reattaching to the same element reuses the host; a different attachment replaces
the host and releases the old engine root; an attach without a token is refused.

**Real-browser evidence** — three of the directive's required cases are verified against a live `dotnet run` host in
`e2e/playground/playground.spec.ts`: `a disposal during engine import leaves no host, no root and no projection` (`:996`),
`a same-ID container replacement during attachment is refused` (`:1048`) and `a delayed obsolete disposal cannot release a
newer attachment` (`:1082`).

## 4. C03 — Complete response budget and export closure

| Requirement | Implementation | Anchor |
|---|---|---|
| Supported minimum budget, documented and enforced | `MIN_INTEROP_RESPONSE_BYTES = 4 * 1024`; a configuration below it is a configuration fault naming the minimum, not a silent narrowing | `limits.ts:95`, `:209`–`:213` |
| Approved 64 KiB default and 128 KiB ceiling preserved | unchanged | `limits.ts:88`, `:127` |
| Complete envelopes accounted, including discriminator and wrapper fields | `wrapperBytes(kind, key)` measures the serialized cost of the envelope minus the payload; every fitter adds it, and `OUTCOME_WRAPPER_BYTES` is the outcome envelope's fixed part | `host.ts:684`, `:68`, `:445`–`:461` |
| Budget applied consistently to all variable-length browser→host responses | diagnostics (`diagnosticsWrapperBytes()` → `session.diagnosticsPublished(overhead)`), inspector, export preview and outcome envelopes all go through the same fitters | `host.ts:579`, `:622`, `:636`, `index.ts:95`–`:96` |
| `responseBytes` bounds the complete measured response under the documented encoding model | the fitters measure the whole envelope, so the published figure is an upper bound of what is actually returned | `host.ts:705`–`:776` |
| Explicit omission and truncation indicators preserved | `findingsOmitted`, `charsOmitted`, and the additive `detailTruncated` on refusal details | `host.ts:76`, `:451`, `:460` |
| No oversized response merely because the fixed part cannot fit | the detail line is dropped and the code plus generations still say what happened; the path is unreachable in a supported configuration because the minimum is 4 KiB | `host.ts:455`–`:461` |
| All variable-length refusal fields bounded | `refusal()` and `refusalText()` in the entry point cap caller-supplied command names, container ids and sample names at `maxDiagnosticPayloadChars`; `diagnosticPayloadBound()` keeps that bound derived from the effective record rather than a second constant | `index.ts:105`, `:114`, `host.ts:475` |
| Blob creation explicitly gated on successful, complete canonical serialization; obsolete URLs revoked | `offerDownload` is called only on the `ok && !truncated` branch, and `revokeDownload()` runs first | `index.ts:503`, `:519` |
| Canonical export bytes never truncated | the export path serializes whole and hands the Blob the exact text; the preview is what shrinks, with `previewTruncated: true` | `index.ts` export branch |
| Wording corrected | the R1 completion report's claim that a short-form control escape occupies one byte is corrected to **two bytes** | `WE-M1.4-P.1-R1-Completion.md` §5 |

**Regression evidence** — `playground/tests/response-budget.test.ts`, 14 new tests, deliberately **not** using the production
byte counter for their expectations: the file carries an independent test-side encoder (`stringBytes`, `wireBytes`, `utf8Bytes`)
written from the escaping rules, and asserts exact-boundary and boundary-plus-one cases for the export, inspector, diagnostics and
refusal envelopes; that the fixed part of every published envelope fits inside the 4 KiB minimum (which is what makes the
minimum a *supported* figure rather than an arbitrary one); that a document with 150 refusals publishes fewer than 200 records
inside 64 KiB with every detail capped; that an inspector view over the character allowance falls back to the inspector's own
`inspectorOverflow` shape rather than an oversized message; and that a failed or incomplete serialization produces no downloadable
content.

## 5. CP0-WP2 — Shared browser-module integration

**Dependency direction implemented:** Playground → shared browser module → injected canonical engine. Standalone browser
verification consumes the same shared browser module.

| Design point | Decision and reason |
|---|---|
| Module specifier | The Playground bundle emits **one external relative import**, `from "../browser/index.mjs"`. From `/js/playground/index.<fp>.mjs` that resolves to `/js/browser/index.mjs`, which the import map Blazor **already emits** rewrites to the fingerprinted browser URL — the same URL the page's own asset import uses, hence one module instance. |
| Why not a bare specifier | Only one `<script type="importmap">` may exist per document and Blazor emits it for its own fingerprinted assets; the .NET 11 SDK has no `BlazorImportMap` item that could add an entry, and `blazor.web.js` is a classic script, so a bare specifier cannot be resolved without a second import map. |
| Build mechanism | A `resolveId` hook with `enforce: 'pre'` in `vite.playground.config.ts` maps the exact source specifier `'../../browser/src/index'` to `{ id: '../browser/index.mjs', external: true }`. TypeScript and vitest keep resolving real on-disk paths, so unit tests and typechecking are unaffected and vitest dedupes by resolved path. |
| No duplicated ownership registries | The Playground no longer declares its own `EditorSession`, renderer, allowance or code-vocabulary copies; all of them come from the single browser specifier (`index.ts:20`, `host.ts:28`–`:37`, `inspectorJson.ts:12`). |
| Preserved | browser-local document ownership, engine dependency injection, standalone browser verification, development-only packaging and default-production isolation. No production-facing browser API commitment was made — the shared module stays development-only and is absent from a default publish. |

**Proof of shared runtime identity** (the directive requires more than artifact sizes or a specifier search):

| Evidence class | What it shows |
|---|---|
| Served artifact — Playground | The served Playground artifact contains exactly one `from "../browser/index.mjs"` import and **does not** contain the browser layer's own payload marker (the renderer's `.we-placeholder{font-family:ui-monospace,monospace` rule). |
| Served artifact — browser | The served browser artifact **does** contain that marker, so its absence above is not a minification accident. |
| Runtime behaviour | Patching `EditorSession.prototype.render` on the **fingerprinted browser URL taken from the page's own resource entries** makes the Playground's next render carry a marker element in the stage. The Playground is therefore using the module the page loaded, not a copy it embedded. |
| Artifact size | Reported for information only: **51,326 → 22,723 bytes**. |

**Deviation D-P01-02 (browser-layer code duplication) is resolved**, and it was resolved without adding any selection or
editing infrastructure.

## 6. Regression tests and changed inherited assertions

| Suite | R1 baseline | CP0 |
|---|---|---|
| TypeScript tests | 2,321 across 104 files | **2,352 across 106 files** (+31: `limits.test.ts` 19 → 25, `attachment.test.ts` 11 new, `response-budget.test.ts` 14 new) |
| Playground Playwright tests | 32 | **36** (+4 CP0) |
| .NET tests | 130 | 130 (unchanged) |
| Engine Playwright / live Blazor interop | 4 / 9 | 4 / 9 (unchanged) |
| Pinned upstream fixtures | 53 | 53 (unchanged, re-verified) |

**Inherited assertions changed — three, each because a correction changed the behaviour being asserted:**

| Test | Change | Reason |
|---|---|---|
| `browser/tests/limits.test.ts` "an override may narrow any gate" | the sweep now excludes `maxInteropResponseBytes` | C03 gives that key a supported **minimum**, so "any gate may be narrowed" is no longer true for it; a separate test asserts the floor is refused rather than clamped silently |
| `playground/tests/host.test.ts` R1 F06 fitted-size pair (×2) | expected retained-record counts and fitted sizes changed | R1 measured the **payload**; C03 measures the **complete envelope** including discriminator and wrapper fields, so a given budget legitimately retains slightly less |

Two expectations were **authored** to match the accepted contract rather than changed: the CP0 `attachment.test.ts` detach-after-detach
case and the CP0 e2e delayed-disposal case both expect `playground.notAttached`, which is the R1-defined answer to a detach with
nothing live. The inherited R1 F05 reattachment spec's three direct interop calls were updated for the new attachment-token
parameter **without changing what they assert**.

## 7. Effective allowance ownership and ceilings

Ownership after C01: one frozen default record; caller overrides may narrow but never bypass an explicit ceiling; the effective
record is built by the resolver, registered in a private `WeakSet`, and shared **by identity** across the session, renderer and
diagnostic collector. No mutable effective allowance reference reaches a caller, and no externally supplied record — frozen or
not — is adopted by identity.

| Gate | Default | Ceiling | CP0 change |
|---|---|---|---|
| `maxImportBytes` | 2 MiB | 8 MiB | none |
| `maxProjectedNodes` | 20,000 | 100,000 | none |
| `maxProjectedTextCodeUnits` | 1,000,000 | 4,000,000 | none |
| `maxLabelChars` | 64 | 256 | none |
| `maxInspectorChars` | 64 KiB | 256 KiB | none |
| `maxDiagnosticRecords` | 200 | 1,000 | none |
| `maxDiagnosticPayloadChars` | 512 | 2,048 | now applied to refusal details as well as diagnostic records |
| `maxInteropResponseBytes` | 64 KiB | 128 KiB | **new supported minimum 4 KiB**; below it is a configuration fault |

Canonical engine allowances are untouched.

## 8. Presentation accounting domains

Unchanged from R1, and CP0 changed no renderer rule. The four distinct domains remain: **structural occurrence count** (the
bounded traversal probe), **generated DOM node count** (the closed ledger the renderer verifies against its own output),
**projected text units**, and **derived index entries**. Reservations are made before allocation inside `tag()` and `textNode()`;
the build loop only predicts. The recorded limitation carries forward: `inlineContentOf` still materializes an inline subtree's
content before its node cost is known, because no accepted public query can express a narrower bound; the limitation is reported,
not worked around, and no private engine dependency or new engine API was introduced.

## 9. Interop response budget and measurement method

`serializedBytes` is a **conservative encoded-byte estimate** of the interop encoder's HTML-safe escaping, **not** measured
transport framing — the repository has no independent evidence of Blazor's exact WebSocket framing, and CP0 does not claim any.
Under that model: a short-form JSON escape (`\b \t \n \f \r`, `\"`, `\\`) costs **two bytes**; any other escaped character costs
**six** (`\uXXXX`), so a surrogate pair costs twelve. `responseBytes`, where published, bounds the **complete** response under that
model because the fitters measure the whole envelope. The budget is not tuned against any empirically observed failure threshold;
the 4 KiB minimum exists so no caller can request a response whose fixed part cannot fit.

## 10. Lifecycle evidence

| Requirement | Evidence |
|---|---|
| Explicit detach | unit: `attachment.test.ts` second-detach case; e2e: inherited R1 idempotence spec |
| Component disposal | .NET: `WebEditor.Tests` component-disposal test (130 total); browser: token-bound `DisposeAsync` path |
| Navigation away and return | inherited R1 F05 e2e spec, re-run green |
| Reattachment to a different container / different engine URL | inherited R1 F05 e2e spec, updated for the token parameter |
| Release of old registered roots, sessions and projections | unit assertions against the engine's `registeredRootCount`; e2e assertions against a distinct engine module instance |
| Revocation of obsolete Blob URLs | `revokeDownload()` before every new offer; R1 e2e download specs re-run green |
| Disposal of JavaScript interop references | token checks plus `releaseHost()` clearing host, token, container element and pending attachment |
| Idempotent cleanup | refusal without double-disposal; the cached final summary is answerable exactly once |
| Pending initialization or file import cannot resurrect a disposed host | `attachment.test.ts` pending-attach cases; R1 file-read supersession tests |
| Real-browser navigation and reattachment regression tests | 3 new CP0 e2e specs plus the inherited R1 lifecycle specs, 36 green in total |

## 11. Artifact identities

Reported separately as the directive requires. The browser and Playground artifacts are **generated** (`git check-ignore` shows
`.gitignore` lines 384–385) and CI regenerates them with `npm run publish:playground` before running the Playground suite, so
these are the identities of the artifacts the local verification consumed.

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `WebEditor/wwwroot/js/engine/index.mjs` | 389,556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — **unchanged**, the accepted artifact |
| `WebEditor/wwwroot/js/browser/index.mjs` | 33,073 | `a009c297732d72d9eaf9ca49e5a2434f57d485927b58c72260042b0d3d50fb5b` — was 32,719 at R1 (+354 B: provenance tracking, the 4 KiB floor, widened re-exports) |
| `WebEditor/wwwroot/js/playground/index.mjs` | 22,723 | `476010af2c45fb40c937f7e8baafa19f084ac62d9d8b6b57778e373aaa430662` — was 51,326 at R1 (**−28,603 B**: the embedded browser layer is gone; the growth from C02/C03 is included) |
| `WebEditor/wwwroot/js/engine-interop/verification.mjs` | 14,568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` — unchanged |

## 12. Verification and CI

| Command | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| `npx vitest run` | **2,352 passed / 106 files**, 0 failures |
| `npm run publish:playground` | browser and Playground artifacts rebuilt to the identities in §11 |
| `npm run test:playground` | **36 passed**, exit 0, against a real `dotnet run` host with each served asset hash-compared to disk |
| `npm run test:e2e` | 4 passed |
| `npm run test:blazor` | 9 passed |
| `npm run fixtures:verify` | 53 fixtures, 19 accept / 34 refuse, provenance verified |
| `npm run test:production-isolation` | exit 0 — `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all 404; `/js/engine/index.mjs` served |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed** |

Workflow `WE-M1 toolchain verification` on `ubuntu-24.04`:

| Run | Head | Conclusion |
|---|---|---|
| 83 (`48474642575`) | `e55ec33c1807fc3b8c278e93bbbc174617668af2` | **success** — the full CP0 implementation |
| 84 (`48475113236`) | `ba94563` (superseded by the amended `a3d547d`) | **success** — recorded for completeness |
| 85 (`48475191073`) | `a3d547da613fec70038b3ab049d188338d35c4ff` | **success** — both jobs green: `engine` (strict type check, engine build, fixture provenance, Vitest, Playwright smoke, live interop) and `host` (engine + browser/Playground artifact publication, .NET build and tests, Playground browser integration tests, default-production isolation) |

The `host` job publishes the browser and Playground artifacts before running the Playground suite, which is why the gitignored artifacts need not be committed: CI regenerates them from source on the same head it tests.

## 13. Remaining limitations and risks

| # | Limitation | Assessment |
|---|---|---|
| L-CP0-01 | `inlineContentOf` still materializes an inline subtree before its node cost is known | carried forward from R1 §10.3; the bound still holds and the intermediate is released on refusal, but pre-materialization prediction is not achieved |
| L-CP0-02 | The response budget is a conservative **estimate**, not measured transport framing | deliberate; the directive requires the distinction be stated, and no independent transport evidence exists |
| L-CP0-03 | The attachment token is a page-minted string, not a capability | sufficient against the races in scope (a component cannot forge another component's token by accident); it is not a security boundary and is not presented as one |
| L-CP0-04 | The shared-module proof depends on Blazor's import map continuing to map plain asset paths to fingerprinted paths | verified against the served page for the current SDK; a future SDK change to import-map generation would surface as a Playground module-resolution failure, not as silent duplication |
| L-CP0-05 | The unexplained Razor textarea binding observation remains an observation | unchanged; no investigation or workaround expansion was authorized |
| L-CP0-06 | No interaction-processing interval or performance claim exists | P.4 scope; CP0 makes none |
| L-CP0-07 | P.2 selection, P.3 mutation and P.4 performance remain unbuilt | by design; the eight unresolved P.2 questions are recorded in `WE-M1.4-P.2-ImplementationPlan.md` §10 rather than answered in code |

## 14. Exit gate

| Directive §10 item | Status |
|---|---|
| C01–C03 corrected with permanent regression evidence | **met** — §2/§3/§4 with 6 + 11 + 14 unit tests and 3 real-browser lifecycle specs |
| Shared browser-module integration implemented and verified | **met** — §5, with served-artifact and runtime-behaviour identity proof |
| P.2 implementation plan complete and ready for architectural review | **authored** — `WE-M1.4-P.2-ImplementationPlan.md`, with §10 naming eight unresolved questions |
| Canonical engine unchanged | **met** — 389,556 bytes / `ab2cf4e5…` |
| Production isolation verified | **met** — re-run after the module change, all exclusions `ok` |
| Full inherited and new verification passes locally and on Linux CI | **met** — locally in full, and on `ubuntu-24.04` in runs 83 and 85 |
| Implementation and documentation committed and pushed | implementation pushed (`e55ec33`, `a3d547d`); this report and the governance updates follow them on `master` |
| Submit CP0 for architectural review | **done** — this report and the reconciled milestone documents are the submission |

**WE-M1.4-P.2 selection implementation was not started.** No DOM-to-logical position bridge, selection controller, interactive
mutation, keyboard or clipboard editing, formatting command, paragraph split or merge interaction, contenteditable behaviour,
history or undo/redo, new engine API, canonical engine modification, or DocumentPlatform/DJSON change exists in the CP0 diff —
and `browser/src/codes.ts` is unchanged, which is the vocabulary-level evidence that no interaction layer was introduced.
