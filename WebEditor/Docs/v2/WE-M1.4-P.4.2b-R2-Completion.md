# WE-M1.4-P.4.2b-R2 — Native IME Composition Commit Reliability: completion record

**Status:** **implemented and verified against a browser-driven native composition pipeline. Submitted for Project Lead
architectural review and for product-owner native Korean IME verification. This record claims neither acceptance.**
**Directive:** `milestones/WE-M1.4-P.4.2b-R2-Directive.md` (revision 1.0, priority P0, baseline `25bd7409ba93c9f20096cba977fcf5edef5d5b13`,
the R1 delivery head whose CI run 158 `50540309300` was green).
**Amends:** `milestones/WE-M1.4-P.4.2b-CompositionContract.md` (1.1 → **1.2**), `milestones/WE-M1.4-P-VerificationPlan.md`
(1.35 → **1.36**), `ROADMAP.md`, `migration-log-v2.md`, `WE-TECHNICAL-DEBT.md`.

---

## 1. Commit identities

| Item | Identity | Note |
|---|---|---|
| Directive baseline | `25bd7409ba93c9f20096cba977fcf5edef5d5b13` | the P.4.2b-R1 delivery head; inherited CI baseline run **158 (`50540309300`)**, green |
| Implementation head | the commit carrying the two source changes and the new cases | `browser/src/bridge.ts`, `browser/src/session.ts`, `browser/tests/bridge.test.ts`, `e2e/playground/editing.spec.ts` |
| Documentation head | the commit that carries this record | the R2 directive, the contract amendment, this record, and the four reconciled registers |
| Files changed | 4 source/test/spec files, **+780 / −41** | `bridge.ts` +128/−22, `session.ts` +41/−4, `bridge.test.ts` +86/−15, `editing.spec.ts` +525/−0 |
| Canonical engine | **unchanged** | `wwwroot/js/engine/index.mjs` **389 556 bytes** `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, byte-identical to the acceptance head |
| Navigation sources | **unchanged** | no file in the accepted P.4.2a-R1 navigation layer was touched; its behaviour is re-verified, not re-implemented |
| Playground host | **unchanged** | `playground/src/host.ts` untouched; the served Playground artifact is byte-identical to R1's |

---

## 2. Finding register

The R2 directive names phases rather than findings. The investigation produced two independent defects, one regression
of its own making, and one correction to R1's recorded evidence. All four are registered here.

| Finding | Severity | Resolution | Decided by |
|---|---|---|---|
| **F-P42b-R2-01** — the projection observer's queue is drained before the terminal composition event is dispatched, so the deviation the browser wrote is unobservable at commit | Critical | **resolved.** The observer callback now classifies every record it is handed, and the classification is retained for the generation rather than for the record queue. | The probe transcripts in §3 (before: `kinds=0/0/0` with `held=1`; after: `lastStatus: applied`), and the unit cases "a deviation the observer callback delivered is still classified" and "a structural deviation the callback delivered is still structure, and still refuses a commit" |
| **F-P42b-R2-02** — a native composition that starts where the caret's run has no text node *creates* one, which the R1 attribution clause read as a structural deviation | Critical | **resolved.** A pure text-node creation is attributed to the owned composition, bounded by the reviewed allowance; every other structural record still refuses. | The unit cases "a composition into a run with no text node creates that node, which is text creation (WE-M1.4-P.4.2b-R2)" and "a structural deviation that removes or replaces a node is never text creation (WE-M1.4-P.4.2b-R2)", and the served-browser case that composes into an empty paragraph |
| **F-P42b-R2-03** — the F-P42b-R2-01 fix initially moved the accepted integrity accounting out of the drain path, weakening an accepted diagnostic | Medium | **repaired in the same delivery.** The drain path keeps charging `drainRecords` and invalidating `proofEstablished`; the callback path only witnesses and classifies. | The accepted tamper cases in `playground.spec.ts` ("an unexpected DOM mutation is recovered from the accepted snapshot", "a projection the page changed underneath is refused before the engine is reached", "a projection replaced wholesale is refused and recovered"), all green |
| **F-P42b-R2-04** — R1's recorded Chromium event order was attributed to a CDP method that does not exist | Evidence integrity | **corrected.** `Input.enable` is not a CDP domain method and `Input.imeCommitComposition` does not exist; R1's probe used an unsupported parameter shape and never obtained the order it claimed. R2 re-measured the order with the methods that do exist. | §3.1 |

**No finding is closed by a documentation change.** Each has a source change and at least one case that fails without it.

---

## 3. Phase A root-cause evidence

### 3.1 How the evidence was obtained, and what R1's evidence was worth

The product-owner failure happens under the **native Windows Korean IME**, which this environment cannot drive. The
closest available evidence is Chromium's **own composition pipeline**, driven over the Chrome DevTools Protocol against
the served Playground page: `Input.imeSetComposition {text, selectionStart, selectionEnd}` advances the native
composition buffer exactly as an IME does, and `Input.insertText {text}` is Chromium's documented commit path. Both
produce genuine `compositionstart` / `compositionupdate` / `beforeinput` / `input` / `compositionend` events with
`isComposing` set by the browser, not by a synthetic `new CompositionEvent(...)`.

R1's probe called `Input.enable` (not a CDP method) and `Input.imeCommitComposition` (does not exist), and passed
`{insertText: …}` where the real methods take `{text: …}`. Chromium ignored the malformed calls, so R1's "measured
Chromium order" was never measured. R2's numbers below are from calls that returned successfully.

The measured sequence for one syllable, on the served Playground page:

```text
compositionstart        data=<first keystroke>            isComposing=true
  compositionupdate     data=<buffer>                     isComposing=true
  beforeinput           insertCompositionText             isComposing=true   cancelable=false
  input                 insertCompositionText             isComposing=true
  … one triple per keystroke as the buffer grows …
compositionupdate       data=<final buffer>               isComposing=true
beforeinput             insertCompositionText             isComposing=true
input                   insertCompositionText             isComposing=true
compositionend          data=<final buffer>               isComposing=false
selectionchange
```

Two facts in that trace drove the fix. First, the **terminal `beforeinput`/`input` pair still carries
`isComposing: true`** — the browser ends the composition only after dispatching them, so an implementation cannot
use `isComposing` to tell the terminal pair from an intermediate one. Second, the `input` pair arrives **before**
`compositionend`, and the projection observer's callback runs at a microtask checkpoint that falls **between** them.

### 3.2 The failure as it actually happened (before the fix)

Driving one syllable into `a[]bc` on the served page, with the R2 diagnostics armed:

```text
before: {"canonical":"a<U+AC06>bc","projectionText":"a<U+AC06>bc","caret":"#text#7:1","activeElement":"BODY","activeInStage":false}
trace:  "start","update","beforeinput insertCompositionText","input insertCompositionText","end","recover"
counters: {"commits":0,"dispatched":0,"recoveries":1,"compositionRefusals":1}
refusal:  projectionStale "the projection in force has changed outside this session: projection-mutation-detected [origin=composition held=1 snap=match proj=match kinds=0/0/0]"
after:  {"canonical":"a<U+AC06>bc","projectionText":"abc","caret":"#text#1:1","activeElement":"BODY","activeInStage":false}
```

The canonical document still held the syllable — the commit was **refused**, not applied — while the projection was
rebuilt from the pre-composition snapshot and showed `abc`. The refusal detail is the whole story: `held=1` says the
bridge knew a deviation had occurred, and `kinds=0/0/0` says it could not say what kind. The observer callback had
already been handed the record and emptied the queue; the bridge had retained only a boolean.

The consequence chain explains the product-owner's exact words ("characters appear during active composition, a
completed syllable disappears when its composition completes", and the R1 symptom of later keystrokes producing nothing):

1. the browser writes the syllable into the projection in place, and the observer sees it;
2. the terminal event reaches the dispatcher, which refuses it as `projectionStale`;
3. recovery replaces the editing host with a re-projection of the **pre-composition** snapshot, discarding the syllable;
4. focus is left on `BODY` with the native selection outside the editor, so the next keystroke produces **no events at all**.

### 3.3 The same drive after the fix

```text
before: {"canonical":"a<U+AC06>bc","projectionText":"a<U+AC06>bc","caret":"#text#7:1","activeElement":"BODY","activeInStage":false}
trace:  "start","update","beforeinput insertCompositionText","input insertCompositionText","end","commit"
counters: {"commits":1,"dispatched":1,"recoveries":0,"compositionRefusals":0}
after:  {"canonical":"a<U+AC06><U+AC9C>bc","projectionText":"a<U+AC06><U+AC9C>bc","caret":"#text#7:3","activeElement":"DIV","activeInStage":true}
```

The first syllable commits (`dispatched: 1`, no recovery), the caret is restored inside the editor (`activeInStage: true`),
and the **second** syllable then composes and commits on the replacement host — which is the product-owner's
continuous-typing scenario, and it works.

---

## 4. Failure classification (directive §3.2)

The observed mechanism is **Case B — commit attempted but refused** — with a **Case D**-shaped consequence.

* Case B is the primary classification: the terminal event reached the dispatcher, the canonical transaction was
  **never dispatched** (`dispatched: 0`), and projection recovery discarded the transient composing text from the
  visible surface while the canonical document still held it.
* Case D appears only as the *following* lifecycle effect: because recovery left focus on `BODY`, every later IME
  keystroke produced zero events, so previously committed syllables were no longer reachable for further composition.
* Case A is ruled out: the terminal events were observed, recorded, and reached the dispatcher (the refusal is logged
  with its origin and generations).
* Case C is ruled out: the canonical readback and the projection disagreed in the *opposite* direction — canonical held
  the text, the projection did not.

The directive's requested comparison — visible content against canonical DJSON readback immediately after composition
termination — is the pair of `before`/`after` records above, taken from the served page.

---

## 5. Projection integrity attribution (directive §3.3)

The R1 attribution condition was `childList === 0 && attributes === 0 && characterData > 0`. Measured against the
browser's own writes:

* Composing where the caret's projected run **already has a text node** produces only `characterData` records. R1's
  condition accepted these.
* Composing where the caret's projected run **has no text node** (an empty paragraph, a caret affordance, the end of a
  run) makes Chromium **create** one: exactly one `childList` record whose only added node is a `#text` node and whose
  removed-node list is empty. R1's condition refused it, which is why the failure was intermittent across caret
  positions.
* Other `childList` records at commit time come from the editor's **own** recovery and commit re-projection, not from
  the browser, and are still refused.

So the answer to the directive's question is: yes, valid native composition produces mutations outside the R1
classification, and they can be attributed safely because the created node is a text node inside the session's own
editing region, in the generation the composition was opened in. The widened gate is
`attributes === 0 && childList === textInsertions && characterData + textInsertions > 0 && insertedTextUnits <= maxCompositionTextUnits`
— every structural record must be a pure text creation, and the created text must fit the reviewed allowance. Structural
mutations are not globally permitted: a record that removes a node, replaces a node, adds an element, or creates more
text than the allowance still refuses the commit.

---

## 6. Native editing surface stability (directive §4.2)

R1's hypothesis — that replacing the editing host at composition termination interrupts the native IME — is
**disproved as the root cause**. In the after-fix trace the commit replaces the editing host (the projection is
re-projected into a new `DIV`) and the next syllable still composes and commits, with the caret restored inside the
editor. The interruption R1 observed was a consequence of the **refusal path**: a refused commit recovers, and recovery
left focus on `BODY` with the native selection outside the editor. Fixing the refusal removes the interruption.

No delay, timer, `requestAnimationFrame`, or browser-specific timing workaround was introduced. The composition surface
is not made persistent; the accepted transient architecture is retained, as the R2 directive permits.

---

## 7. Phase B implementation correction

Three changes, all inside the composition and projection seams.

1. **`bridge.ts` — the observer callback witnesses and classifies.** `noteMutationRecords` classifies every record the
   callback is handed (witness only: it does not charge `drainRecords` and does not invalidate `proofEstablished`),
   while `drainPendingRecords` keeps the accepted accounting exactly as it was. The classification is stored per
   generation, so it outlives the record queue.
2. **`bridge.ts` — generation-scoped mutation kinds.** `projectionMutationKinds()` returns the kinds for the generation
   the caller is qualifying, not for whatever records happen to be queued. A replacement projection releases the
   classification with the generation.
3. **`bridge.ts` + `session.ts` — text creation is attributed, bounded.** `isTextCreation` recognises a `childList`
   record whose only additions are text nodes and whose removal list is empty; `freshMutationKinds` counts
   `textInsertions` and `insertedTextUnits`; the session gate accepts only the all-text-creation shape within
   `maxCompositionTextUnits`, and the diagnostic now reports `text=n/units` so the accepted shape is visible in a trace.

Prohibited measures were not used: projection integrity validation is still on, native mutations are not accepted
unconditionally, no DOM is imported into canonical DJSON, the canonical transaction dispatcher is still the only
publication path, no selection is relocated, no Hangul-specific reconstruction exists, and no subsequent input is
suppressed.

---

## 8. Regression coverage

**Unit (Vitest, `bridge.test.ts`)** — 6 new/renamed cases in the mutation-kinds describe:

* "a composition into a run with no text node creates that node, which is text creation (WE-M1.4-P.4.2b-R2)"
* "a structural deviation that removes or replaces a node is never text creation (WE-M1.4-P.4.2b-R2)"
* "the classification belongs to the generation, so it outlives the record queue"
* "a deviation the observer callback delivered is still classified (WE-M1.4-P.4.2b-R2)"
* "a structural deviation the callback delivered is still structure, and still refuses a commit (WE-M1.4-P.4.2b-R2)"
* "a replacement projection releases the classification with the generation"

**Served-browser (Playwright, Chromium, `e2e/playground/editing.spec.ts`)** — a new describe of 6 cases that drive
Chromium's native composition pipeline over CDP against the served Playground page, asserting against the browser's
own `compositionend` data rather than hard-coded characters:

| Case | What it reproduces |
|---|---|
| "a composition the browser wrote into the projection in place commits, and the next syllable composes" | the exact R2 mechanism: the browser's in-place write must commit, and the following syllable must still compose |
| "the directive Korean matrix types continuously through the native composition pipeline" | the directive's §5.1 matrix typed syllable-by-syllable with no repositioning between compositions |
| "a native composition places at a caret inside text, at the end of text, and over a selection" | caret-position coverage, including the no-text-node case that produced F-P42b-R2-02 |
| "a native composition commits in a heading, a list item and a wrapped visual line" | the directive's block and wrap contexts |
| "Backspace, Escape and arrow keys behave around a native composition" | the directive's §5.2 lifecycle keys |
| "a composition commit survives save, reload and DJSON readback equivalence" | the directive's §5.2 save/reload/readback requirement |

The 6 cases are Chromium-only (the CDP composition primitives are Chromium's), which is why the Firefox run now reports
6 skipped where R1 reported 4.

---

## 9. Diagnostics

The development-only composition trace gained one field: the attribution diagnostic now appends
`text=<insertions>/<insertedTextUnits>` to the mutation detail, so a trace distinguishes "the browser created a text
node" from "the browser restructured the projection". Everything else the directive's §3.1 asks for was already carried
by the R1 diagnostics (event sequence and type, `inputType`/`isComposing`, data length, composition identity and state,
canonical selection before and after, snapshot and projection generations, target ownership and connectivity, recovery
and publication counts, restoration outcome, host identity) and is reproduced in §3 above. Diagnostics remain bounded,
disabled in production, and free of document text.

---

## 10. Verification

| Suite | Result |
|---|---|
| TypeScript typecheck | clean |
| TypeScript unit suite | **2 846 passed across 113 files** |
| .NET suites | **130 passed** (unchanged; no .NET source touched) |
| DJSON conformance | **53 fixtures** (unchanged) |
| Chromium Playground, full | **214 passed, 0 failed** (2.5 m), exit code 0, with served-artifact identity printed for all three assets before any browser work |
| Firefox composition subset | **7 passed** (`--grep "composition\|composed"`) |
| Firefox navigation subset | **81 passed** (4.3 m) |
| Firefox full suite | **197 passed / 11 failed / 6 skipped** (5.1 m) — the 11 are the inherited set in §12; no F05 timeout this run |
| Engine browser tests | **4 passed** |
| Live Blazor integration | **9 passed** |
| Default-production isolation | green: dev assets not published, dev routes 404, `/js/engine/index.mjs` 200 and byte-identical |

---

## 11. Artifact identities

| Asset | Bytes | SHA-256 | Note |
|---|---|---|---|
| Canonical engine | 389 556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged** from the acceptance head — proof that no engine change was made |
| Browser layer | 231 200 (231 198 served chars) | `a11c75e7c7706ae4d5dcb39e89f74562092230e2d828f5e848acc1cf01b388a3` | changed from R1's 229 887 / `32a152cb…` by +1 313 bytes, which is the whole implementation |
| Playground host | 52 840 (52 766 served chars) | `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7` | **unchanged** from R1 — `playground/src/host.ts` was not touched |

---

## 12. Inherited baseline reconciliation

| Inherited | Delivered | Reason |
|---|---|---|
| 2 842 unit tests / 113 files | **2 846 / 113** | +6 new bridge cases, −2 renamed in place (the two R1 cases about the queue-scoped kinds were retargeted at the generation) |
| 208 Chromium Playground cases | **214** | +6 CDP composition cases |
| 130 .NET tests, 53 DJSON fixtures, 4 engine browser tests, 9 live Blazor tests | unchanged | no .NET, DJSON or engine source touched |
| 80 navigation-related cases on Chromium and Firefox | **81 on Firefox** | the accepted navigation count, re-measured; no navigation source changed |
| Firefox full-suite failures | 11 of the inherited 12 | the inherited set is `editing.spec.ts` 1072, 1121, 1418, 1527, 1631, 1646, 1665, 1692, 2235, 2272, 2374 — all reproduced by title, none caused by this change. The twelfth (the F05 Playground page-load timeout) did not recur in this run; it is run-varying host stress, tracked under TD-71 |
| Firefox skipped | 4 → **6** | the 6 CDP composition cases are Chromium-only |

No inherited assertion that composition must be refused was weakened. The R1 cases that asserted the queue-scoped
classification were retargeted at the generation because the queue is the mechanism R2 proved unreliable; their safety
guarantee (a structural deviation refuses a commit) is preserved by the renamed case and by the accepted tamper cases.

---

## 13. Manual native Korean IME acceptance procedure

This is the gate the directive sets, and it is the product owner's to run.

1. Check out the R2 head and run `dotnet run --project WebEditor.Playground -c Release -- --port 5197`, or use the
   published Playground artifact above.
2. Open the Playground page, press **Edit** on, and select the plain-text sample.
3. Using the **actual Windows Korean keyboard** (Korean input method, not pasted text and not synthetic events), type
   each row continuously without pausing between syllables and without repositioning the caret:
   `한` + Space, `한글`, `안녕하세요`, `한글이 becomes`, `대한민국`, `가 /  na /  da /  ma /  la /  ba`, `한한한`, `한글 English 123`
4. After each row, confirm three things: the visible text matches what was typed; the canonical readback
   (`document → DJSON`) contains the same characters; and the caret is inside the editor and ready for the next row.
5. Repeat the sentence row in an empty paragraph, in the middle of existing text, at the end of existing text, over a
   noncollapsed selection, in a heading, in a list item, and on a wrapped visual line.
6. Save the document, reload it, and confirm the DJSON readback is equivalent to what was typed.
7. If a row fails, open the development diagnostics (`?dev=1`) and capture the composition trace: the event sequence,
   the refusal code and detail, and the counters. That trace is the evidence the next correction needs.

The directive's acceptance gate is the sentence `한글이 becomes` entered continuously, displayed correctly, preserved in
canonical DJSON, and retained after save and reload.

---

## 14. Explicitly not done

* No DJSON specification change, no canonical engine change, no .NET change.
* No Korean-specific composition implementation, no keyboard mapping, no Hangul reconstruction.
* No weakening of projection integrity: integrity validation stays on, structural mutations are not globally permitted,
  and the accepted tamper cases still pass.
* No resource allowance increase: `maxCompositionTextUnits` is unchanged and is now applied to text-node creation.
* No persistent composition surface, no timer, no delay, no browser-specific timing workaround.
* No undo/redo, no bidirectional or vertical-writing support, no navigation refactoring, no formatting interoperability
  work.
* No production editor integration change beyond the existing authorized boundary.
* P.4.3, WE-M1.5, WE-M1.6 and subsequent milestones remain unauthorized.

---

## 15. Deviations, limitations and inherited residuals

1. **The native Windows Korean IME was not exercised.** The evidence is Chromium's own composition pipeline driven
   over CDP, which is a **browser-driven native composition pipeline**, not an operating-system IME. The directive's
   acceptance gate is explicitly not satisfied by this record.
2. **CDP composition primitives re-compose the inserted text.** `Input.insertText` while a composition is active inserts
   into the active buffer rather than committing it, so the probe's syllable constants are precomposed Hangul **code
   points** rather than IME-derived readings. The served-browser cases therefore assert against the browser's own
   reported `compositionend` data, not against hard-coded characters, so they cannot pass on a text the browser did not
   itself compose.
3. **Firefox has no CDP.** Firefox composition coverage is the 7 synthetic-event and navigation cases; the 6 CDP cases
   are reported as skipped rather than silently dropped.
4. **The F05 Playground page-load timeout did not recur but is not fixed.** It remains an inherited TD-71 residual
   (host log: `HTTP request failed after 4xxxms`, one request measured at ~27.6 s under parallel load).
5. **The composition surface is still transient.** R2 proves the transient surface survives continuous composition
   when commits are not refused; it does not make the surface persistent. If a future native-IME trace shows a
   replacement-host problem, that is an architectural proposal for the PL, not a change to make here.

---

## 16. Documentation reconciliation

| Document | Revision | Change |
|---|---|---|
| `milestones/WE-M1.4-P.4.2b-R2-Directive.md` | 1.0 (new) | the directive as issued |
| `milestones/WE-M1.4-P.4.2b-CompositionContract.md` | 1.1 → **1.2** | §3 root cause, §7 measured browser sequences, §8 commit procedure, §11 terminal-event authority, §12 resource bounds, §16 verification claims, §17 open limitations |
| `milestones/WE-M1.4-P-VerificationPlan.md` | 1.35 → **1.36** | new §23.10 for the R2 CDP composition lane and the reconciled counts |
| `ROADMAP.md` | 1.54 → **1.55** | R2 recorded as implemented and verified, awaiting PL and product-owner acceptance |
| `migration-log-v2.md` | 1.67 → **1.68** | the composition attribution behaviour change and its migration note |
| `WE-TECHNICAL-DEBT.md` | 1.62 → **1.63** | TD-71 residual note for the non-recurring F05 timeout |

---

## 17. Governance and acceptance lanes

The directive requires the four lanes to be recorded separately. They are, and they are in different states:

| Lane | State |
|---|---|
| Implementation delivery | **complete** — both root causes corrected, regression cases added, documents delivered |
| CI verification | **complete** — Linux CI run **159 (`50584466322`)** green on both jobs at the delivered documentation head, which builds and verifies the implementation source (§18) |
| Native functional acceptance | **not satisfied** — the product owner has not yet confirmed native Korean IME input on the R2 build |
| Architectural acceptance | **not claimed** — submitted for Project Lead review |

No PL or product-owner acceptance is claimed by this record. The directive is explicit that the next milestone must not
be advanced until formal acceptance is issued.

---

## 18. Linux CI evidence

**Both commits were pushed in one push (`25bd740..2a48067`), so GitHub created a single run, at the delivered documentation head. That run builds and verifies the implementation source, so it is the CI evidence for both heads.**

| Head | Commit | Run | Engine job | Host job | Result |
|---|---|---|---|---|---|
| Implementation | `5d5d5f86f21157483d1022efc9a1955d9071619f` | no separate run (same push) | — | — | covered by run 159 below |
| Delivered (documentation) | `2a480679f867f3727aa2c95278a21e4748909cdc` | **159 (`50584466322`)** | `156084576748` | `156084996341` | **green, both jobs, attempt 1** |

**Run 159 timeline.** Started `2026-12-20T05:09:56Z`; the engine job completed `05:11:26Z` and the host job completed `05:19:55Z`, both `ubuntu-24.04`, both `success`, no re-run and no attempt 2.

**Engine job steps, all `success`:** strict TypeScript type check; editor engine build; upstream fixture provenance (**53** fixtures, 19 accept and 34 refuse, every one matching its recorded upstream SHA-256); **Vitest unit tests — `Tests 2846 passed`, `Test Files 113 passed`**; Chromium install; **Playwright browser smoke tests — `4 passed`**; **live Blazor host browser interop — `9 passed`**. The interop step logged the served engine asset as **389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — identical to the bundle built this run**, which is the CI-side confirmation that the canonical engine is unchanged.

**Host job steps, all `success`:** engine bundle published into the Blazor asset root; development-only browser and Playground artifacts published; .NET restore, host build with development tooling, publish, **.NET tests — `Passed! - Failed: 0, Passed: 130, Skipped: 0, Total: 130`**, Chromium install, step 14 **"Playground browser integration tests" — `214 passed (6.5m)`**, and step 15 **"Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)" — `success`**, which **ran rather than being skipped**. Before any browser work the Playground step printed the served identity of all three development artifacts: `/js/engine/index.mjs` **389 556 chars** `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, `/js/browser/index.mjs` **231 198 chars** `a11c75e7c7706ae4d5dcb39e89f74562092230e2d828f5e848acc1cf01b388a3` and `/js/playground/index.mjs` **52 766 chars** `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7`, each **identical to the artifact on disk** and each matching §11. The isolation step logged `the engine asset is published unchanged: 389556 bytes sha256 ab2cf4e5…`, then `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` each **not served (HTTP 404)** while `/js/engine/index.mjs` **is served (HTTP 200)**, closing with `the default production publication excludes the Playground, the browser layer and the verification harness, and preserves the accepted engine asset`.

**Comparison baseline.** Inherited run **158 (`50540309300`)** at the R1 delivered head `25bd7409ba93c9f20096cba977fcf5edef5d5b13` was green with **2 842** unit tests and **208** Playground cases. Run 159 is green with **2 846** unit tests and **214** Playground cases: **+4 unit cases and +6 browser cases, no inherited case removed**, and the same engine asset identity on both runs.

**What CI does and does not establish here.** CI establishes the deterministic layers: typecheck, unit and .NET suites, fixture provenance, engine smoke and live interop tests, the Chromium Playground suite — including the 6 DevTools-Protocol composition cases, which are Chromium-only — and production isolation. It does **not** exercise a real operating-system Korean IME, and it does not run the Firefox suite. **Product-owner native IME usability acceptance remains the §13 procedure's to satisfy, and architectural acceptance remains the Project Lead's to grant.**
