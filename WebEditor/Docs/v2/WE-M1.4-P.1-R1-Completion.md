# WE-M1.4-P.1-R1 — Playground Foundation corrections: completion report

**Revision:** 1.0 | **Date:** 2026-12-09 | **Status:** **R1 implementation complete and verified locally and on Linux CI;
submitted for architectural review.** The R1 review **conditionally accepted WE-M1.4-P.1** and authorized exactly the six
corrections F01–F06; all six are implemented, and the full inherited and new verification set passes on this machine and on
`ubuntu-24.04` (§5 and §11). **WE-M1.4-P.2 remains unauthorized pending architectural review of R1**; P.3, P.4, WE-M1.5 and WE-M1.6
remain unauthorized.

**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. Reviewed engine baseline `19d57748427097e38201e904cc9bc881f655cb3f`.

## 1. Disposition and authority

WE-M1.4-P.1 is **conditionally accepted**. The R1 review approved the fundamental architecture, the development isolation
mechanism, the engine dependency-injection pattern, the read-only rendering profile and the verification strategy, and it
approved **TD-67** for closure within its original development-harness packaging scope. It then authorized **WE-M1.4-P.1-R1**
to address F01–F06 only.

Nothing in R1 changes the read-only posture. There is still no DOM-to-logical selection bridge, no interactive document
mutation, no keyboard or clipboard editing, no formatting command, no paragraph split or merge interaction, no history or
undo/redo, no full IME composition, no new engine API or command, no canonical engine modification, and no DocumentPlatform
or DJSON change. R1 is presentation, lifecycle and transport work.

## 2. Repository entry gate — verified

| Gate item | Requirement | Evidence |
|---|---|---|
| Latest master head | Inspect before changing anything | `54af742e02fbfa31967dc2088b997ecc74ea810f`, equal to `origin/master`, working tree clean. This is the **recorded R1 starting SHA** and is the P.1 documentation-transcription commit, not the reviewed engine baseline |
| WE-M1.4 final architectural acceptance recorded | — | `WE-M1.4.6-Completion.md` §13; `WE-TECHNICAL-DEBT.md` revision 1.25 |
| Documentation-only milestone closure present | — | `54af742` and `b0b33c8` change no engine source; the P.1 implementation head is `3778c49a8c7bf9a5c286b410b0fe1ce13911182b` |
| Accepted production engine unchanged | — | `WebEditor/EditorEngine/src/**` untouched at the R1 head; engine artifact 389,556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| Pinned upstream contract unchanged | — | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, profile `urn:djson:schema:v2:r0.4:profile:m1-flow`; 53 pinned fixtures verified |
| Accepted verification baseline available | — | P.1 §9 counts re-run at the R1 head: 2,258 → 2,321 TypeScript tests, 129 → 130 .NET tests, 22 → 32 Playground browser tests; every inherited count is met or exceeded |

## 3. The six corrections

| # | Correction | Where | Permanent evidence |
|---|---|---|---|
| F01 | Presentation allowance ownership | `browser/src/limits.ts`, `diagnostics.ts`, `renderer.ts`, `session.ts` | `browser/tests/limits.test.ts` (19 tests), allowance-identity assertions in `session.test.ts` |
| F02 | Bounded projection accounting | `browser/src/renderer.ts` | `browser/tests/renderer.test.ts` (10 new boundary tests), ledger self-verification on every build |
| F03 | Atomic document replacement | `browser/src/session.ts`, `renderer.ts` | `browser/tests/session.test.ts` (6 new tests), 3 changed inherited expectations (§6) |
| F04 | Browser-local file import | `playground/src/host.ts`, `playground/src/index.ts`, `WebEditor/Components/PlaygroundPanel.razor` | 21 new host unit tests, 5 new real-browser tests, 2 new .NET assertions |
| F05 | Host lifecycle | `playground/src/index.ts`, `PlaygroundPanel.razor` | 3 new real-browser navigation/reattachment tests, 1 new .NET disposal test |
| F06 | Aggregate interop response bounds | `browser/src/limits.ts`, `diagnostics.ts`, `playground/src/host.ts`, `playground/src/index.ts` | 7 new envelope unit tests, 2 new real-browser budget tests |

### F01 — presentation allowance ownership

`limits.ts` now owns the policy. `DEFAULT_ALLOWANCES` (line 49) is a frozen record; `PresentationAllowances` is all-`readonly`;
`PRESENTATION_ALLOWANCE_KEYS` (38) is the complete inventory the resolver walks; `PRESENTATION_CEILINGS` (74) states the
approved upper bound for each gate. `allowancesOf` (129) always returns a **caller-owned frozen record** built key-by-key by
`frozenRecord` (85) — never the defaults object, so no caller can write through a shared reference. A non-integer, zero or
negative value is reported as a configuration fault rather than silently replaced, mirroring how the engine reports an
out-of-range allowance in `settings.invalid`; an override above a ceiling is also a fault, and the effective value is clamped
to the ceiling so the fault is visible while a widened gate never takes effect.

`isResolvedRecord` (100) makes resolution idempotent: a record this layer already resolved — frozen, structurally complete,
every value a positive safe integer inside its ceiling — is returned as-is. That is what lets one effective record be shared
**by reference** through `session.presentationAllowances()` (122), `renderer.allowancesEnforced()` (259) and
`collector.allowancesEnforced()` (68), so the three layers cannot drift to different gates. `session.ts` resolves the caller's
overrides once in its constructor and hands the resolved record to the renderer and the collector; neither re-derives its own
copy, and no mutable effective allowance reference is exposed to any caller.

The canonical engine allowances are untouched: these are presentation gates in the browser layer only.

### F02 — bounded projection accounting

The P.1 renderer materialized `snapshot.walk({ maxNodes: null })` and only then applied the structural bound, which is an
unbounded intermediate collection used to calculate a bound. R1 replaces that with three stages against the accepted public
surface:

1. `snapshot.structuralNodeCount()` (renderer.ts:288) is consulted first. It is a length read over the snapshot's own node
   list, not a traversal.
2. The traversal is then run through the accepted bounded surface with `walk({ maxNodes: allowance + 1 })` (300–301).
3. A refusal follows on `!ok` (302), on `truncated` (314) or on a count above the allowance (321). A truncated or failed
   traversal never presents partial content as complete.

Allocation is now charged **before** it happens. `ProjectionBudget` (141) separates `fits` (a check that charges nothing) from
`chargeOrFail` (the reservation an allocation site makes). The structural build loop only *predicts* a block's cost
(416–425: one node for a bare block, two for a block carrying a label); `tag()` and `textNode()` make the real reservation.
That split is what allows a whole block to be refused before any of its DOM exists. The first R1 draft double-charged — the
loop reserved the structural element and `createStructuralElement` reserved it again, and a placeholder was charged 3 while
building 2 — and the ledger self-verification caught it as `projection accounting mismatch: 33 nodes built against 39
accounted`. The mismatch check (505–514) runs on **every** build, so the ledger cannot silently drift again.

The four accounting domains are now distinct fields on `RenderOutcome` (105–132): `nodes` (canonical structural occurrences
the bounded traversal reported), `domNodes` with its `elements`/`textNodes` split (every node this projection created),
`textUnits` (code units of *authored* text carried into the projection — renderer-owned labels are not authored text) and
`indexEntries` (derived index entries published for structural and inline addresses). A closed node ledger
(`NODE_LEDGER_CATEGORIES`, 81–89) reports `structural-element`, `placeholder-element`, `placeholder-label`, `table-auxiliary`,
`inline-wrapper`, `inline-text` and `caret-affordance`, and every category is present even at zero so a reader can tell
"measured and absent" from "never measured". `caret-affordance` is the category a future milestone may populate and P.1
does not; it is reported at zero rather than omitted.

`inlineContentOf` (373–377) carries an explicit limitation comment: the accepted public query returns a block's inline
content as one array, so the inline projection is materialized before the remaining node allowance is known. The array is
bounded by the structural traversal that already passed, and the *allocation* of each inline node is still charged before
it happens, but no accepted public query supports a narrower inline bound. Per the directive, the limitation is reported
rather than resolved through a private engine dependency or a new engine API.

### F03 — atomic document replacement

`session.open()` (200–239) is now prepare-then-commit rather than adopt-render-rollback. The validated candidate snapshot and
the detached candidate projection are prepared first; the renderer commits its candidate root only when the whole build
succeeded (renderer.ts:518–522), so a refused build leaves no half-built tree attached anywhere. On success the candidate
snapshot and projection are adopted together. On refusal the current snapshot identity, snapshot generation, projection
generation, projection root and every live DOM handle are preserved, and only bounded refusal diagnostics are published.
No second authoritative document model exists: the candidate is temporary state during preparation, and it is released on
refusal.

A successful same-snapshot refresh still advances the projection generation and invalidates superseded handles — `render()`
(259) is the explicit refresh path, and `projectedRoot()` (301) and `summary()` (307) read `activeOutcome()` so a refresh
cannot report a stale projection.

### F04 — browser-local file import

The panel now carries a real `<input type="file">` with a visible label alongside the retained textarea import and the sample
controls. `PlaygroundPanel.razor` exposes `FileInputId = "we-playground-file"`, `BindFileAsync()` and `OpenFileAsync()`, which
drive the two new browser commands `bindFile` and `openFile`. Nothing about the file's contents crosses the interop boundary
in either direction: the browser holds the `File` object, and the page only asks the module to open what its own control has
selected.

`host.bindFileInput()` (227) binds a `change` listener that this same host owns, so `detach()` can release it. `host.openFile()`
(256–303) checks `File.size` against the **effective** `maxImportBytes` *before* reading a single byte, so an oversized file
costs a stat rather than a decode, and refuses with `oversizeImport` while leaving the current document untouched. The read
is `await file.text()`, and after it the host re-checks its own lifecycle in this order: disposal (285, `sessionDisposed`),
then a newer import sequence (289), then a changed selection (293), then a changed snapshot generation (297). Disposal is
checked first so a disposed host can never be resurrected by a read that finished late; the other three mean a superseded
read can never replace a newer document. A read the browser refuses to complete is an ordinary `documentRefused`. Cancellation
of the selection is handled the same way: no file selected is a refusal that leaves the document unchanged.

Five real-browser tests drive the actual control through Playwright's `setInputFiles` for a valid file, an invalid document,
an oversized file, a cancelled selection, and replacement atomicity under a refused import.

### F05 — host lifecycle

`PlaygroundPanel.razor` implements `IAsyncDisposable`. `DisposeAsync()` calls the browser `detach` command in a best-effort
`try`/`catch` — a disconnected circuit must not be the reason cleanup is skipped — and then disposes the module-level host
reference. `IComponentDisposable` does not exist in this SDK, so the component interface plus the module-level reference are
the mechanism actually available, and both halves are covered: the .NET test asserts the component is `IAsyncDisposable`,
that `DisposeAsync` exists, and that it issues a `wePlaygroundCommand(..., 'detach')` invocation.

`wePlaygroundAttach` (index.ts:113–158) now refuses a superseded attach (131–138) and **disposes the host it is replacing**
before swapping the module reference (146–148), so an obsolete host never stays alive alongside its replacement. `host.detach()`
(host.ts:577) removes the selection listener, releases the bound file control, bumps the open sequence so an in-flight
document or file read cannot publish, clears the container, releases the engine root and disposes the session; it is
idempotent. A `MutationObserver` lifecycle guard (index.ts:53, 80–97) rejects projection into a detached container rather
than re-parenting stale content. Pending asynchronous initialization and file import both check disposal before publishing,
so neither can resurrect a disposed host.

Three real-browser tests cover navigation away and back, reattachment to a different container, and reattachment with a
different engine module URL. The third is worth recording precisely: `/js/engine/index.mjs` and its fingerprinted twin
`/js/engine/index.<fingerprint>.mjs` resolve to the **same** module instance, so a test that wants a second engine module
must request `/js/engine/index.mjs?probe=1`, which the browser treats as a distinct specifier. Probing both instances'
registered-root counts across a page navigation and reattachment is what proves the old root was released.

### F06 — aggregate interop response bounds

The browser-local Blob export design is retained. What R1 adds is a **conservative aggregate serialized response budget**
applied to every variable-length browser→Blazor response.

`limits.ts` measures `serializedBytes()` as a recursive JSON wire-byte count rather than a character count, using the
interop encoder's escaping model: `"` and `\` keep their two-byte JSON escapes, and every other character is priced by
`escapeByteFor(unit)` (278) — the five short-form control escapes (`\b`, `\t`, `\n`, `\f`, `\r`, i.e. 0x08/0x09/0x0a/0x0c/
0x0d) cost **two bytes each** (a backslash plus one character, the same as any other escape), and everything else that the encoder escapes — markup characters, `'`, and all non-ASCII — costs
six bytes as `\uXXXX`. Each surrogate half costs six bytes, so a pair costs twelve. The earlier belief that quote characters
cost six bytes on the wire was Razor's HTML-JSON escaping, not interop; the measurement now reflects the encoder that actually
runs.

`maxInteropResponseBytes` is 64 KiB by default with a 128 KiB ceiling. Three shaping functions apply it:

* `DiagnosticCollector.publish()` (diagnostics.ts:156–188) measures the summary envelope with an empty record array and
  adds records newest-first with explicit separator accounting, so a full window of maximum-size records is trimmed to fit.
  `omitted` reports how many records the byte budget dropped, distinct from `dropped` (what the record allowance discarded)
  and `total` (every record the session ever produced). The invariant `retained + omitted === total - dropped` is asserted.
  The scalars and the by-code table survive even when every record is dropped, and the published window stays chronological.
* `fitFindingsList(envelope, budget)` (host.ts:607) trims a findings array — used by both the diagnostics and the **export**
  envelopes.
* `fitTextResponse(envelope, budget)` (host.ts:637) cuts a long text field by escaped bytes and counts `charsOmitted`; it
  pulls a cut back one code unit when it would land between the halves of a surrogate pair, so half a character is never
  published.

Both counters written after a measurement (`responseBytes`, `findingsOmitted`/`charsOmitted`) are reserved up front through
`COUNTER_DIGITS = 19` — the widest a safe integer can be — which makes the reported `responseBytes` a **provable upper bound**
on the envelope as published. The first R1 draft measured the envelope with those counters still at `0` and then wrote
multi-digit values into it, and a unit test asserting `JSON.stringify(outcome).length <= outcome.responseBytes` failed;
that is the reason the reservation exists.

R1 also closed a real gap the P.1 design left: the **`inspect` and `export` responses were never measured against any
budget**. `maxInspectorChars` bounds the inspector by characters, which is the right unit for what a developer reads and the
wrong unit for what the transport carries — a view inside 64 KiB of characters can be ~384 KiB on the wire. `index.ts` now
builds an envelope for the export case and calls `fitFindingsList` (205–224), and for the inspect case calls `fitTextResponse`
(226–247) before reporting `shownChars` and `truncated`.

Canonical export content is never truncated: the full text leaves as an object URL, and no download is offered for a failed
or incomplete canonical serialization. Successful canonical export byte stability is unchanged and still asserted byte for
byte in a real browser.

## 4. Effective allowance ownership and ceilings

| Allowance | Default | Ceiling | What it gates |
|---|---:|---:|---|
| `maxImportBytes` | 2 MiB | 8 MiB | Raw document input, checked before decode; for F04, checked against `File.size` before any read |
| `maxProjectedNodes` | 20,000 | 100,000 | Generated DOM nodes in one projection, charged per category |
| `maxProjectedTextCodeUnits` | 1,000,000 | 4,000,000 | Authored text code units carried into a projection |
| `maxLabelChars` | 64 | 256 | Renderer-owned placeholder and read-only labels |
| `maxInspectorChars` | 64 KiB | 256 KiB | Characters of canonical text the inspector may display |
| `maxDiagnosticRecords` | 200 | 1,000 | Records the collector retains |
| `maxDiagnosticPayloadChars` | 512 | 2,048 | Characters in one diagnostic record's payload, including its path |
| `maxInteropResponseBytes` | 64 KiB | 128 KiB | Serialized bytes of one browser→host response (R1 F06) |

The Blazor panel passes **no** overrides, so a live page runs the defaults; `wePlaygroundAttach(engineModuleUrl, containerId)`
exposes no allowances parameter. A caller that does supply overrides may narrow any gate and may not widen one past its
ceiling. The approved P.1 defaults are unchanged by R1; `maxInteropResponseBytes` is the one new key, added because F06
requires an aggregate response bound that no existing key expresses.

Two details of this section were superseded by **WE-M1.4-P.2-CP0**, which approved the ceiling values above as written: the
attach entry point gained a third parameter (an attachment token, C02), and `maxInteropResponseBytes` gained a supported
minimum of 4 KiB below which configuration is rejected (C03). See `WE-M1.4-P.2-CP0-Completion.md`.

**Addendum (WE-M1.4-P.2a, 2026-12-10 — not a correction).** The table above remains the R1 allowance set and its approved
ceilings are unchanged. P.2a adds two further approved presentation allowances to the same effective record —
`maxBridgeIndexEntries` (default 20,000, ceiling 100,000) and `maxConversionSteps` (default 4,096, ceiling 65,536) — so the
complete set is **ten keys** (`WE-M1.4-P.2b` C04 corrects this sentence, which read "nine" when written), and it confirms that
`maxSelectionEndpoints` is **not** a key: a selection has exactly two endpoints and no configuration can make a third legal.
See `WE-M1.4-P.2-ImplementationPlan.md` §7.1 and `WE-M1.4-P.2a-Completion.md` §7.

## 5. Verification

| Suite | Command | Result |
|---|---|---|
| TypeScript unit | `npx vitest run` | **2,321 tests across 104 files** (P.1 baseline 2,258 / 103; +63: `browser/tests/limits.test.ts` 19 new, `renderer.test.ts` 17 → 27, `session.test.ts` 28 → 34, `playground/tests/host.test.ts` 23 → 51) |
| TypeScript typecheck | `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| Engine browser | `npm run test:e2e` | **4 passed** (unchanged) |
| Live Blazor interop | `npm run test:blazor` | **9 passed** (unchanged) |
| Playground browser | `npm run test:playground` | **32 passed** (22 inherited + 10 R1: F04 ×5, F05 ×3, F06 ×2), exit 0, with the served browser and Playground artifacts hash-matched to the artifacts on disk |
| .NET | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed** (P.1 baseline 129, +1 disposal test); without the property the test project raises its deliberate MSBuild error |
| Fixtures | `npm run fixtures:verify` | 53 pinned fixtures verified, 19 accept / 34 refuse, provenance hashes verified |
| Production isolation | `npm run test:production-isolation` | exit 0 — all six exclusions `ok`, engine asset published byte for byte unchanged |

### Artifact identities

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| `WebEditor/wwwroot/js/engine/index.mjs` | 389,556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — **unchanged**, the accepted engine |
| `WebEditor/wwwroot/js/browser/index.mjs` | 32,719 | `5b0a0799b40a41d5767e9f2e26e57ef923709ec0b7b939f412be3187ddbd204d` — development-only |
| `WebEditor/wwwroot/js/playground/index.mjs` | 51,326 | `ac196a1b83b7f5249d4876d125c3f5756f8eb3173ba687cc297bd8676f19946b` — development-only |
| `WebEditor/wwwroot/js/engine-interop/verification.mjs` | 14,568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` — unchanged content, development-only |

The browser artifact grew 25,560 → 32,719 bytes and the Playground artifact 38,505 → 51,326 bytes. Both are development-only
and both are asserted not to contain the engine specifier, so the single-instance property is unchanged.

## 6. Changed inherited assertions

The directive requires every inherited assertion change to be justified. There are three, all consequences of F03:

| Test | P.1 assertion | R1 assertion | Reason |
|---|---|---|---|
| `session.test.ts` replacement-refusal case | After a refused replacement the session re-projects the previous snapshot, so the projection generation **advances** | After a refused replacement the projection generation is **unchanged** and the previous root and its DOM handles are still live | F03 requires refusal to preserve projection generation and existing DOM handles; the P.1 rollback-and-rebuild behaviour is the behaviour F03 supersedes (deviation D-P01-07) |
| `session.test.ts` handle-invalidation case | A superseded projection's handles are stale because a rebuild replaced them | Handles from the preserved projection remain valid; only a successful re-project invalidates them | Same reason — handle identity is now stable across a refusal |
| `renderer.test.ts` accounting expectations | A single `nodes` figure | `nodes`, `domNodes`, `textUnits` and `indexEntries` asserted separately, with the ledger summing to `domNodes` | F02 requires the four domains to be distinguished rather than conflated in one number |

No other inherited assertion changed. The 22 Playground browser tests, the 4 engine tests, the 9 Blazor interop tests, the
53 fixture verifications and the 129 inherited .NET tests all pass with their original expectations.

**Additive extensions are not assertion changes, and are recorded separately.** The .NET gate tests were extended without
replacing any expectation: `FixedCommandNames` grows 7 → 8 with `openFile` (F04 adds a command the panel offers before the
module answers anything), the route test gains two `Assert.Contains` checks for `id="we-playground-file"` and
`data-role="playground-file"`, and the bUnit panel test gains one selector assertion for
`input[id='we-playground-file'][type='file'][data-role='playground-file']`. The new 130th test is the F05 disposal test. The
Playground browser suite's 22 inherited tests are untouched; the 10 R1 tests are appended in their own describe block.

## 7. Deviation dispositions

The R1 review dispositioned all nine P.1 implementation deviations.

| # | Disposition | R1 effect |
|---|---|---|
| D-P01-01 | **Accepted** — engine injected, not imported | Unchanged; still the mechanism behind the single-instance proof |
| D-P01-02 | **Temporarily accepted** — the Playground artifact bundles the browser layer | Not resolved in R1. **Shared browser-module integration is a mandatory P.2 entry requirement**, not R1 scope; no selection or editing infrastructure was introduced merely to remove the duplication |
| D-P01-03 | **Accepted** — samples embedded in `samples.ts` | Unchanged |
| D-P01-04 | **Accepted** — `PlaygroundPanel.razor` naming | Unchanged |
| D-P01-05 | **Accepted** — browser-side textarea read instead of `@bind` | Unchanged. The unexplained Razor `@bind` observation remains a **documented observation, not a confirmed compiler defect**; no investigation or workaround expansion was performed |
| D-P01-06 | **Accepted subject to F06** — bounded export envelope plus Blob download | Now conditioned on F06, which is delivered: the envelope is measured in serialized bytes, and the inspect and export responses are inside the same budget |
| D-P01-07 | **Superseded by F03** — atomic refusal by rollback | Replaced by prepare-then-commit. The intent (never adopt what cannot be displayed) is preserved; the mechanism changes from rollback-and-rebuild to candidate-then-commit |
| D-P01-08 | **Accepted** — render-time development gate | Unchanged |
| D-P01-09 | **Accepted** — explicit `WebEditorDevTooling` opt-in | Unchanged, and is now the basis for closing TD-67 |

## 8. TD-67 closure

TD-67 is **closed within its original development-harness packaging scope**. The item was, in its own words, that the live
interoperability verification harness is served from the host's production asset root, with a deployment-readiness requirement
that the page and its assets be excluded from published output or appropriately restricted. That requirement is now met and
permanently verified: the `WebEditorDevTooling` property defaults to `false`, and one conditional `Content Remove` list drops
the verification page, the smoke page, the Playground page and panel, and the `wwwroot/js/engine-interop/**`,
`wwwroot/js/browser/**` and `wwwroot/js/playground/**` asset trees. `EditorEngine/tools/verify-production-isolation.mjs`
publishes with the property at its default and asserts in the **served** publication that `/engine-interop`, `/playground` and
all three module URLs answer 404 while the engine asset is published byte for byte unchanged. It exits 0 and runs in CI.

The closure is scoped honestly. TD-67's proposed resolution shape was a *verification-only asset root*; what was built is an
**explicit opt-in**, and the architect approved that shape for this item. The scope of the item is packaging of development
infrastructure, and that scope is closed. The opt-in's ergonomic cost — `dotnet test WebEditor.slnx` without the property
fails with a deliberate MSBuild error — is retained as recorded behaviour (D-P01-09), not as debt. **TD-42, TD-52, TD-62,
TD-63, TD-65 and TD-66 remain retained**, and **TD-55, TD-61 and TD-64 remain resolved**.

## 9. Remaining limitations and risks

| # | Limitation |
|---|---|
| L-R1-01 | The Playground is still read-only with respect to the document. R1 adds a file *open*, not an edit. No selection bridge, no mutation, no history. |
| L-R1-02 | Browser-layer code duplication (D-P01-02) is unresolved by design. Two `EditorSession` classes exist in the app. P.2 must resolve it on entry. |
| L-R1-03 | The page cannot tune the presentation gates: `wePlaygroundAttach` exposes no allowances parameter, so a live page always runs the defaults. The ceilings are therefore policy for callers that do supply overrides, not a live tuning surface. |
| L-R1-04 | `fitTextResponse` has a floor: below roughly 186 bytes of budget the record's own overhead plus the counter reserve leaves no room for text, so the field is empty and `responseBytes` exceeds the budget. Documented and covered by an explicit test; the property test starts at 256 bytes. |
| L-R1-05 | The inline projection is still materialized as one array before the remaining node allowance is known (renderer.ts:373–377). No accepted public query supports a narrower inline bound; the limitation is reported, not hidden. |
| L-R1-06 | The exact Blazor interop message-size threshold remains unknown (~360 KB survives, ~640 KB kills the WebSocket). The design bounds every response instead of tuning against it, and a framework change could move the cliff. |
| L-R1-07 | The Razor `@bind` observation remains unexplained. Per §7 it is an observation, not a confirmed defect, and no workaround expansion was done. |
| L-R1-08 | No performance measurement exists. The interaction-processing protocol remains specified and unexecuted, because there is still no interaction. |
| L-R1-09 | The `caret-affordance` ledger category is measured at zero. It exists so a future milestone's nodes are counted rather than discovered late, and P.1/R1 generate none. |

## 10. Exit gate — assessed against the directive's §12

| # | Gate item | Status |
|---|---|---|
| 1 | F01–F06 corrected | **met** — §3, correction by correction, each with independent regression tests |
| 2 | Independently specified regression tests pass | **met** — 63 new TypeScript unit tests, 10 new real-browser tests, 1 new .NET test, all green |
| 3 | Accepted engine unchanged | **met** — 389,556 bytes `ab2cf4e5…`; `WebEditor/EditorEngine/src/**` untouched |
| 4 | Development and production isolation remain verified | **met** — `test:production-isolation` exit 0, all six exclusions `ok` |
| 5 | Full inherited and new verification pipeline passes locally | **met** — 2,321 / 104, 130 .NET, 4 + 9 + 32 Playwright, 53 fixtures |
| 6 | Linux CI success | **met** — run 81 (`48426105504`) on `ubuntu-24.04` (§11) |
| 7 | Implementation and documentation committed and pushed | **met** — implementation `e42c07654a6ccc667120605e85d517261a43be87`, documentation commit follows |
| 8 | Submit WE-M1.4-P.1-R1 for architectural review | **met** — §12 |
| 9 | Do not begin P.2 automatically | **met** — no P.2 selection or editing infrastructure exists; the vocabulary in `codes.ts` is unchanged |

## 11. CI observation

| Run | Head | Conclusion |
|---|---|---|
| 81 (`48426105504`) | `e42c07654a6ccc667120605e85d517261a43be87` | `success` — `engine` job: strict type check, engine build, fixture provenance, Vitest unit tests, Playwright smoke tests, live Blazor host interop; `host` job: engine and Playground publish, host build with `-p:WebEditorDevTooling=true`, host publish with the engine asset present, .NET tests, Playground browser integration tests, default-production isolation |

Run 81 is the exit-gate item 6 evidence for the R1 implementation head. Its `host` job ran, in order, "Build .NET host with
the development tooling enabled", "Publish .NET host and verify the generated engine asset is in the publish output",
".NET tests (xUnit, bUnit, Blazor JS interop)", "Install Chromium for Playwright", "Playground browser integration tests"
and "Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)". The Playground step's own log line, and the closing
lines of the isolation step (verbatim, with the SHA-256 elided in one place only):

```
  32 passed (58.6s)
[production-isolation] the default production publication excludes the Playground, the browser layer and the verification
  ok   the engine asset is published unchanged: 389556 bytes sha256 ab2cf4e5…
  ok   /playground is not served (HTTP 404)
  ok   /js/browser/index.mjs is not served (HTTP 404)
  ok   /js/engine-interop/verification.mjs is not served (HTTP 404)
  ok   /js/engine/index.mjs is served (HTTP 200)
```

So the 32 Playground browser tests and the production-isolation contract are both established on `ubuntu-24.04`, not only
on Windows. The commit that adds this report is documentation-only and, by the convention recorded in the migration log,
does not transcribe its own CI run.

## 12. Architectural checkpoint

WE-M1.4-P.1-R1 is **submitted for architectural review**. The review agenda is: whether prepare-then-commit is the right
replacement for the rollback it supersedes; whether the closed node ledger and the four accounting domains are the right
presentation-accounting shape, given the inline-materialization limitation the directive asked to be reported; whether the
aggregate serialized response budget and its escaped-byte measurement are the right transport contract, including the
`fitTextResponse` floor; whether the ceiling values in §4 are the policy the architect wants; and whether the F04/F05
lifecycle mechanism — component `IAsyncDisposable` plus module-level disposal, since `IComponentDisposable` does not exist in
this SDK — is acceptable.

The governance record keeps visible: **WE-M1.4-P.1 is conditionally accepted**; R1 is implementation complete and verified
locally and on CI; R1 architectural acceptance and verification closure remain **pending as architect decisions**. **WE-M1.4-P.2
is not authorized pending this review**, and P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized. **P.2 has not been started.**
