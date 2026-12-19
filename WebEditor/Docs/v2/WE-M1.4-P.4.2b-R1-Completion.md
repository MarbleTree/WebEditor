# WE-M1.4-P.4.2b-R1 — IME Functional Correction and Architectural Closure: completion record

**Status:** **implemented and verified. Submitted for Project Lead architectural review and for product-owner native
Korean IME verification. This record claims neither acceptance.**
**Directive:** `milestones/WE-M1.4-P.4.2b-R1-Directive.md` (revision 1.1, baseline `0210d713c797fd50320466d6aaf3270321dab5a0`,
inherited CI baseline run 156 `50469193588`, green).
**Amends:** `milestones/WE-M1.4-P.4.2b-CompositionContract.md` (1.0 → **1.1**), `milestones/WE-M1.4-P-VerificationPlan.md`
(1.33 → **1.34**), `ROADMAP.md`, `migration-log-v2.md`, `WE-TECHNICAL-DEBT.md`.

---

## 1. Commit identities

| Item | Identity | Note |
|---|---|---|
| Directive baseline | `0210d713c797fd50320466d6aaf3270321dab5a0` | the P.4.2b delivery head; inherited CI baseline run **156 (`50469193588`)**, green |
| Implementation head | `0563a9f34be8538f05c6d40f89af9f294d714002` | the five corrective findings' source changes, 35 new unit cases, 4 new served-browser cases, and the preserved R1 directive |
| Documentation head | the commit that carries this record | the contract amendment, this record, and the four reconciled registers |
| Files changed | 10 source/test/spec files, **+1 344 / −96** | `browser/src/{bridge,editing,selection,session}.ts`, `browser/tests/{bridge,composition,editing,session}.test.ts`, `e2e/playground/editing.spec.ts`, `playground/src/host.ts` |
| Canonical engine | **unchanged** | `wwwroot/js/engine/index.mjs` **389 556 bytes** `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| Navigation sources | **unchanged** | no file in the accepted P.4.2a-R1 navigation layer was touched; its behaviour is re-verified, not re-implemented |

---

## 2. Finding register

| Finding | Directive severity | Resolution | Decided by |
|---|---|---|---|
| **F-P42b-05** — continuous Korean composition loses characters | Critical | **resolved in the implementation, with the mechanism measured rather than assumed.** A commit no longer rebuilds the projection twice inside one `compositionend`; it performs exactly one rebuild — its own re-projection. | Probe measurement (§3.1), the unit case "back-to-back Korean syllables commit separately with no caret repositioning between them", and the served-browser case "two syllables composed back to back commit twice without the caret moving" |
| **F-P42b-02** — terminal-event authority and duplicate insertion | High | **resolved.** Two distinct discriminators replace the single text-and-generation test: a second terminal event of the same composition, and the keydown-less follow-on input a commit produces. A refused commit now recovers the projection the browser wrote into. | The unit cases "a keydown-less repeat of the committed text is the terminal echo, and does not insert twice", "suppression keys on composition identity and keystrokes, never on text equality" and "a refused composition commit recovers the projection the browser wrote into", plus the served-browser case that mutates the live projection in place |
| **F-P42b-01** — composition ownership and focus lifecycle | High | **resolved.** The ownership test runs ahead of composition keyboard handling; `body`/`documentElement` are neutral focus, not a foreign control. | The unit cases "a foreign Escape during an owned composition is neither cancelled nor acted on" and "a foreign control that cannot restore focus has its focus left alone", plus the served-browser case "Escape cancels this editor's composition and never a foreign control's event" |
| **F-P42b-04** — composition transaction attestation and restoration | High | **resolved.** The dispatcher independently verifies the commit's shape before the engine is reached, and a recovery that keeps the surface restores the native selection and verifies it by readback. | Six new dispatcher cases in `session.test.ts` and the `compositionSelectionRestored` / `compositionSelectionRestoreFailed` counters |
| **F-P42b-03** — composition resource-bound bypass | Medium | **resolved.** The reviewed allowance is applied before retention on all five paths, including the late-initialization path that previously stored `event.data` unchecked. | The unit cases "a late composition start at exactly the allowance opens", "a late composition start one unit over the allowance refuses and retains nothing" and "terminal data over the allowance is refused before the duplicate-suppression record is written" |

**No finding is closed by a documentation change.** Each has a source change and at least one case that fails without it.

---

## 3. Root-cause evidence for the product-owner-reported Korean failure (F-P42b-05)

### 3.1 What the PL hypothesis predicted, and what was measured

The PL hypothesis was that rebuilding the editable DOM during composition termination may interrupt the native IME as it
begins composing the next syllable. This environment cannot run a Windows Korean IME, so the hypothesis was tested against
**the mechanism it names**, using Chrome DevTools Protocol against the served Playground editor - a real Chromium driving the
real artifact, with the real contenteditable and the real projection observer.

| Measured | Result |
|---|---|
| Chromium's terminal event order for one syllable | `compositionstart` -> (`beforeinput` `insertCompositionText` -> `input` `insertCompositionText` -> `compositionupdate`) per keystroke -> terminal `beforeinput`/`input` `insertCompositionText` **with `isComposing` still `true`** -> `compositionend` with the final data -> `selectionchange` |
| What the browser writes into the projection | the **projected text node's data**, in place: `characterData` records only, **no node added, removed or reattributed** |
| What the previous implementation did inside one `compositionend` | **two** replacements of the published `div.we-flow` element and its whole subtree - the recovery this layer performed, then the transaction's own re-projection |
| What the next syllable's events then looked like | their target was a **retired** node, so the ownership gate classified them `foreign` and returned before any counter, session or commit could act |

**The mechanism is therefore confirmed, not assumed:** the layer destroyed and recreated the IME's editing host twice inside
the terminal event of the syllable before, and the first keystroke of the next syllable arrived at a node that had already
been retired. That matches the reported symptom precisely - the first syllable generally appears, later syllables lose their
initial consonant, and pausing between syllables makes it work.

### 3.2 The correction

`finishComposition` no longer calls `recoverProjection()` before dispatching. The commit performs **one** rebuild: the
transaction's own re-projection of the accepted snapshot. The suspect projection the composing text was written into is
admitted by an **attributed integrity gate** in `EditorSession.transact`:

- `bridge.projectionMutationKinds()` classifies the pending deviation instead of only flagging it;
- the deviation is admitted **only** when it is `characterData`-only (`childList === 0 && attributes === 0 &&
  characterData > 0`), **and** the request claims `origin: 'composition'`, **and** this session currently holds a
  composition record at the session's own snapshot and projection generations;
- any structural deviation is not attributable to an IME and is refused with `projectionStale` exactly as before, and **every
  non-composition request against the same projection is still refused by the accepted gate**.

The integrity check is scoped to one composition at one generation pair. It is not disabled, not made optional, and not
broadened. Where a commit **refused**, the composing text is still in the projection, so `finishComposition` recovers it
there - that single rebuild is counted by `compositionCommitRecoveries`, and leaving it would let unaccounted native DOM
mutation stand behind the next transaction.

### 3.3 What this does and does not prove

The evidence establishes that the double destruction happened, that it was caused by this layer, and that it no longer does.
**It does not establish that continuous typing with a real Windows Korean IME now succeeds** - no automation in this repository
can drive an operating-system IME, and the directive says so. The bounded trace and counters in §9 are the instrument for the
product owner's trace, and §13 is the acceptance procedure. **Product-owner usability acceptance is pending.**

---

## 4. F-P42b-02 - terminal-event authority

The inherited documentation described a follow-on `insertText` while the tests exercised only `insertCompositionText`, and
the inherited Chromium case stamped the terminal input `isComposing: false`. The probe showed the real Chromium terminal pair
carries **`isComposing: true`**, so on Chromium's actual order the terminal pair are progress updates and `compositionend` is
the **sole** commit for a syllable - nothing is suppressed at all.

Two tests, deliberately different:

| Situation | Test | Where it fires |
|---|---|---|
| A second **terminal** event of the same composition | `isDuplicateComposition(id, text)` - identity, text, and the generation pair currently in force | `onCompositionEnd` and the terminal input path |
| The **keydown-less follow-on input** a commit produces | `isCompositionFollowOn(event)` - insertion type only; a terminal record at the current generation pair; **no printable keydown at that pair since**; `event.data` equal to the applied terminal's text | `onBeforeInput` (cancels the echo) and `onInput` (declines it without cancelling) |

Constraints the directive imposes, and how each is met:

- **Text equality alone must not suppress** - the discriminator is the absence of a keystroke. A repeated act always starts
  with a keydown, so `keydownAt` (stamped at the top of `onKeyDown`, before the intent table can discard the key, only for an
  unowned single-character key) lets a genuine repeat through.
- **Retired DOM target identity must not be the sole test** - the follow-on test never consults the event's target; the
  ownership gate is a separate, earlier concern.
- **Deletions are never echoes** - only `insertText` and `insertCompositionText` are considered, so Backspace or Delete
  immediately after a composition is dispatched as a genuine act.
- **A refused terminal suppresses nothing** - the terminal record is written only when the transaction applied.
- **Consecutive identical compositions are preserved** - identity is part of the terminal test, and the unit case
  "two consecutive identical composed strings both commit" still passes.
- **Actual temporary DOM mutation and recovery must be in the regression, not only synthetic events** - the served-browser
  case "a composition the browser wrote into the projection in place commits once and leaves the projection canonical"
  writes into the live projected text node mid-composition exactly as the measured browser does, then asserts the commit
  applies, the projection is rebuilt from canonical state, and the echo pair is declined.

**Superseded, in place:** the inherited unit case "a plain insertion with the same text as the last commit is not
suppressed" asserted the opposite of what the layer now does, and its premise - that a keydown-less insertion event is a
genuine act - cannot hold, because a keydown-less insertion carrying the committed text at the terminal generation pair
**is** the browser's echo. The guarantee it protected is preserved in the form the directive asks for, as
"a keystroke-initiated insertion with the same text as the last commit is not suppressed", and the echo behaviour is
asserted positively by "a keydown-less repeat of the committed text is the terminal echo, and does not insert twice".
The comment block at that site records the supersession rather than deleting it.
---

## 5. F-P42b-01 - ownership and focus lifecycle

| Situation | Behaviour |
|---|---|
| Keydown at a node this session does not own, while a composition is active | the ownership test runs **before** composition keyboard handling: no cancel, no counter, no recovery. A foreign control's `Escape`, `Enter`, `Backspace` or arrow key behaves as it would with no editor on the page. |
| `Escape` on an owned composition | cancels it, is cancelled itself, recovers the projection, restores and verifies the native selection |
| `Escape` outside an active composition | unchanged accepted P.3 behaviour - no intent, no cancellation |
| Focus loss, or the caret moved outside this projection mid-composition | the composition terminates through the cancellation path and is not re-opened; the next ordinary keystroke is handled normally |
| Another editor becoming active, editing-mode withdrawal, session detachment or disposal | `withdrawComposition` / `cancelComposition`; the session's composition record is released at the same moment, so no stale composition can commit into a replacement document |
| Focus currently on a real focusable control outside this projection | native selection restoration **declines to write** - a terminated composition must not steal that focus |
| `document.activeElement` is `body` or `documentElement` | **neutral focus**, not a foreign control: that is what a document reports when no control holds focus, and it does not decline restoration |

The last row was itself a defect found during this delivery: the first version of `restoreAndVerifyNativeSelection()` declined
restoration whenever `document.activeElement` was not the projection root, which in a real page means `body`, so every
cancellation reported `compositionSelectionRestoreFailed`. The served-browser case caught it; the fix is the neutral-focus
rule above, and the foreign-control rule is kept and asserted separately.

A terminated composition never blocks subsequent ordinary editing or navigation: the composition context, the session record
and the obsolete navigation state are released on every termination path, asserted by "ordinary typing and navigation resume
immediately after a composition terminates" and by the served-browser case that types and arrow-navigates right after a commit.

---

## 6. F-P42b-04 - transaction attestation and native selection restoration

Composition authority is bound to session identity, composition identity, the original validated canonical selection, the
snapshot generation and the projection generation - including the requalification an authorized recovery performs.

At the dispatcher, independently of the layer that built the request:

| Check | Refusal |
|---|---|
| Exactly one permitted composition command, consumed once | `compositionCommitRefused` - a replayed authorization finds the record already consumed |
| `insertText` for a collapsed captured selection, naming its container, offset and affinity | `compositionCommitRefused` |
| `replaceSelection` for a noncollapsed captured selection, naming its anchor and focus | `compositionCommitRefused` |
| Composition identity and generations matching the session | `compositionCommitRefused` - a stale request or an id this session never began |
| Unauthorized command kinds, mismatched targets, two commands in one commit | refused **before the canonical engine is reached** |

`compositionCommandFault(commands, selection)` in `browser/src/session.ts` performs the shape check; `sameAddress` and
`sameEndpointPosition` are exported from `browser/src/selection.ts` for it. **No second canonical selection authority is
created** - the checks compare against the single `SelectionController` selection.

**Restoration.** Canonical selection requalification alone is not proof the browser put the caret back. After a recovery that
keeps the surface, `restoreAndVerifyNativeSelection()` writes the captured selection through the real selection API and
reads the result back, counting `compositionSelectionRestored` or `compositionSelectionRestoreFailed`. It declines to write
when a real foreign control holds focus (§5).

---

## 7. F-P42b-03 - resource accounting

The reviewed `maxCompositionTextUnits` allowance (default **1 024** UTF-16 code units, ceiling **16 384**, unchanged) is now
applied **before retention** on every path that can retain composition text:

1. initial composition data (`compositionstart`);
2. **late composition initialization** (`beginCompositionFromIntent`) - the path that previously stored `event.data` unchecked;
3. composition updates (`compositionupdate`);
4. terminal composition data (`finishComposition`);
5. retained duplicate-suppression state - reachable only with text the terminal check already admitted.

Exhaustion on any path produces the typed `compositionBudgetExceeded` outcome, `compositionExhaustions += 1`, composition
terminated, **nothing published and nothing truncated**. Exact-limit and immediately-beyond-limit behaviour is pinned for the
late path ("a late composition start at exactly the allowance opens" / "a late composition start one unit over the allowance
refuses and retains nothing") and for the terminal path ("terminal data over the allowance is refused before the duplicate-suppression
record is written"). **No inherited allowance was increased.**
---

## 8. Mandatory regression coverage

Directive §8's required areas, each mapped to the case that decides it. **Synthetic**, **browser-driven** and **native IME**
evidence are kept distinct throughout.

| Required area | Synthetic (jsdom) | Browser-driven (served artifact, synthetic events) | Native IME |
|---|---|---|---|
| Continuous multi-syllable Korean composition | "back-to-back Korean syllables commit separately with no caret repositioning between them" | "two syllables composed back to back commit twice without the caret moving" | **pending, §13** |
| Consecutive identical compositions | "two consecutive identical composed strings both commit" | - | pending |
| Transition from one composition to the next without pointer repositioning | "a compositionstart arriving over an open session is counted as a restart, not silently discarded" | the two-syllable case above | pending |
| Duplicate terminal input events | "a terminal input followed by compositionend commits once", "compositionend arriving before the terminal input still commits once" | the in-place-mutation case | n/a |
| Composition-related follow-on `insertText` | "a keydown-less repeat of the committed text is the terminal echo, and does not insert twice", "suppression keys on composition identity and keystrokes, never on text equality" | the in-place-mutation case, which sees the real echo pair | n/a |
| Temporary native DOM mutation and recovery | "a refused composition commit recovers the projection the browser wrote into", "a committed composition performs no projection recovery of its own" | "a composition the browser wrote into the projection in place commits once and leaves the projection canonical" | n/a |
| Focus loss and pointer repositioning during composition | "a composition whose caret sits outside this projection cannot start", "a foreign control that cannot restore focus has its focus left alone" | "Escape cancels this editor's composition and never a foreign control's event" | pending |
| Foreign Escape key events | "a foreign Escape during an owned composition is neither cancelled nor acted on" | the same-named browser case | n/a |
| Multiple editor instances | "a composition cannot start while another session holds the record", "a composition event naming a foreign control is left completely alone" | the foreign-node half of the inherited case 27 | n/a |
| Native selection restoration after cancellation | "an owned Escape cancels the composition and restores the native selection" | `compositionSelectionRestored` asserted in the cancellation cases | pending |
| Unauthorized composition transaction commands | "a composition request carrying an unauthorized command kind is refused", "a deletion cannot be smuggled in under composition authority", "two commands in one composition commit are refused", "an insert that does not name the caret this composition captured is refused", "a replacement that does not name the selection this composition captured is refused" | n/a | n/a |
| Stale and replayed composition authorization | "a replayed authorization for the composition it consumed is refused", "a composition id this session never began cannot claim composition authority", "a composition request carrying no composition at all is refused" | n/a | n/a |
| Late-start resource exhaustion | the two late-allowance cases in §7 | n/a | n/a |
| Ordinary typing and navigation immediately following composition | "ordinary typing and navigation resume the moment the composition ends", "ordinary typing and navigation resume immediately after a composition terminates" | "ordinary typing and arrow navigation work immediately after a composition commits" | pending |

**Inherited assertions superseded, with their guarantees preserved.** (a) The served-browser case at
`e2e/playground/editing.spec.ts:1806` carried `isComposing: false` on the terminal input; that event shape is not what
Chromium produces, and the case is rewritten to the measured order with the same expectations on commit count, canonical text
and native selection. (b) The unit case described in §4. Both are recorded in place, and neither weakens a safety guarantee:
foreign events are still declined, nothing reaches the document except through one canonical transaction, the projection is
never read back as an authority, and native history stays refused.

---

## 9. Diagnostics

Bounded, development-only, scalar-or-token only. No field retains composed text, an event object or a DOM reference.

| Instrument | Finding it serves |
|---|---|
| `compositionRestarts` | F-P42b-05 - a `compositionstart` arriving while one is open is counted, not silently discarded |
| `compositionCommitRecoveries` | F-P42b-02 - the single rebuild performed when a commit refused and left composing text in the projection |
| `compositionSelectionRestored` / `compositionSelectionRestoreFailed` | F-P42b-04 - whether the native selection was restored **and independently verified** |
| `compositionTrace()` | all five - a fixed-vocabulary token ring (`start`, `update`, `input-update`, `end`, `commit`, `refuse`, `cancel`, `restart`, `suppress`, `recover`, `restore-ok`, `restore-fail`), newest last, capped at `COMPOSITION_TRACE_LIMIT` |

The trace is the instrument the directive asks for when it says that if the implementation environment cannot execute a real
Windows Korean IME, a bounded development-only event diagnostic must be provided so the product owner can supply the trace.
It is surfaced on the Playground development report alongside the eleven composition counters. The unit case "the composition
trace is bounded and holds no composed text" pins both halves of that claim.
---

## 10. Verification

| Gate | Result |
|---|---|
| Strict type check | exit **0** |
| TypeScript unit tests | **2 842 passed** across **113 files**, 0 failed |
| .NET tests | **130 passed**, 0 failed, `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` built from current source |
| Pinned upstream fixtures | **53 verified** (19 accept / 34 refuse), provenance unchanged |
| Engine browser tests | **4 passed** |
| Live Blazor integration tests | **9 passed**, against a runner-owned host on an isolated port, engine asset digest-verified first |
| Chromium Playground suite | **208 passed, 0 failed** (2.6 m), with served-artifact identity proof printed for all three assets before any browser work |
| Firefox Playground full suite | **196 passed / 12 failed** (5.9 m) - 11 are the inherited `editing.spec.ts` set recorded in verification plan §§21.4, 22.3 and 23.3; the 12th is `playground.spec.ts:914 ... (R1 F05)`, which failed with `Test timeout of 30000ms exceeded` at `page.goto`/`waitForSelector`, i.e. a page-load timeout, and **passes in an isolated Firefox run** of the same case. It is run-varying, not composition, navigation or selection |
| Firefox composition cases | **7 passed** in a dedicated subset run, and all 7 `ok` in the full Firefox run above |
| Firefox navigation subset | **81 passed** (`--grep navigation`) - the inherited figure is quoted as 80; the extra match is a title match, not a new or changed case |
| Default-production isolation | **executed and green** - `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all **404**, `/js/engine/index.mjs` **200**, engine asset published **unchanged** at 389 556 bytes `ab2cf4e5...57c2d` |
| Verification host ownership | runner-owned host on an isolated port (`PLAYGROUND_HOST_PORT`, default 5197); served bytes digest-identical to the on-disk published artifacts, checked before any browser work |

**Firefox full-suite honesty.** Three full Firefox runs were taken during this delivery: **195 passed / 13 failed** while a
`dotnet publish` was running concurrently; **197 passed / 11 failed** uncontended; and **196 passed / 12 failed** at the
delivered head. The varying case in all three is a page-load timeout under load, and it passes in isolation. **A green
navigation and composition subset is not a green full Firefox suite**, and that limitation stays disclosed. Browser suites in
this repository must still be run one at a time (TD-71 residual).

---

## 11. Artifact identities

| Artifact | Bytes | SHA-256 | Change |
|---|---|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **byte-identical** to the acceptance head. This is the proof that "no canonical engine changes" held, not an assertion that it did |
| `wwwroot/js/browser/index.mjs` | **229 887** | `32a152cb2adb6d488531256ad92089110d9b01eeb3087271144da7aaf317bff5` | **changed** from 225 108 / `0903b91d...8604` (**+4 779 bytes**). Confined to the shared browser editing layer the directive authorizes: the single-rebuild commit path, the attributed integrity gate, the follow-on discriminator, the ownership-before-keyboard gate, the dispatcher shape check, the native selection restoration and the allowance guard |
| `wwwroot/js/playground/index.mjs` | **52 840** | `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7` | **changed** from 52 536 / `f33b038d...1881` (**+304 bytes**). Four bounded scalar counters and the bounded trace on the development report - scalars and fixed tokens only. **No new sample, control or UI** |
| Verification harness | unchanged | - | no Razor markup, host binary or verification asset changed |

---

## 12. Inherited baseline reconciliation

| Measure | Inherited (directive §10) | At this head | Explanation |
|---|---|---|---|
| TypeScript unit tests | 2 807 across 113 files | **2 842 across 113 files** | **+35**: +17 in `browser/tests/composition.test.ts` (24 -> 41), +12 in `browser/tests/session.test.ts`, +6 in `browser/tests/bridge.test.ts`. `browser/tests/editing.test.ts` gained a rig capability (`restoreSelection`), not a case. No file added, none removed |
| .NET tests | 130 | **130** | unchanged - no C# changed |
| Pinned DJSON fixtures | 53 | **53** | unchanged (19 accept / 34 refuse) |
| Engine browser tests | 4 | **4** | unchanged |
| Live Blazor tests | 9 | **9** | unchanged |
| Chromium Playground cases | 204 | **208** | **+4**: consecutive syllables, in-place projection mutation with recovery, foreign Escape, post-composition typing and navigation. The inherited case at `editing.spec.ts:1806` was rewritten in place, not added |
| Navigation-related cases, both engines | 80 | **81 on Firefox** (`--grep navigation`), 81 on Chromium | the inherited figure quoted 80; the additional match is a title match against the same case set. No navigation source changed and no navigation assertion changed |
| Full Firefox attempt | 193 passed / 11 failed | **196 passed / 12 failed** | the suite grew by 4, all 4 pass on Firefox; the 11 inherited `editing.spec.ts` failures are reproduced by title, and one run-varying page-load timeout is additionally recorded in §10 |

**Superseded unsupported-composition assertions, justified.** The inherited event shape for the terminal input
(`isComposing: false`) was measured to be wrong for Chromium and is corrected to the observed order; the inherited
same-text non-suppression case asserts a premise the F-P42b-02 finding disproves and is replaced by the keystroke form plus a
positive echo case. In both cases the replacement asserts **more**, not less: one commit, unchanged document on cancellation,
foreign events untouched, projection rebuilt from canonical state, native selection verified.
---

## 13. Manual native Korean IME acceptance - the product-owner gate

**This is the product-owner gate, and it is the only evidence that can satisfy product-owner usability acceptance.** No
automated test in this repository can produce it: no headless engine can be made to run an operating-system input method
editor. Green CI and the synthetic composition cases are regression coverage for this layer's event handling, and are
explicitly **not** offered as proof of operating-system IME support.

**Preparation.** Run the Playground host with development tooling (`dotnet run --project WebEditor/WebEditor.csproj
-p:WebEditorDevTooling=true`, or the published `dist-verification` output), open the Playground, and confirm the developer
panel shows editing enabled. Use the existing built-in samples - **no new sample is required, and none was added**:

| Sample | Used for |
|---|---|
| `empty` | a clean empty paragraph for a pure insertion |
| `navigation-verification` | Korean text, Korean mixed with Latin, differently formatted runs, wrapped and short paragraphs |
| `flow-structure` | composition inside a heading and inside a list item |

**The R1 procedure - continuous typing, which is the reported failure.** Select the Korean input method (Windows: the
Korean keyboard layout or `Alt+Shift+2`; macOS: the built-in Korean IME; Linux: the system Korean layout), place the caret,
and type each string **in one continuous run**: do not pause between syllables, do not reposition the caret between
compositions, do not paste, and do not dispatch synthetic events.

| # | String to type (verbatim from directive §3.3) | What must be true |
|---|---|---|
| 1 | `한글` | the first syllable appears complete, with its initial consonant intact |
| 2 | `안녕하세요` | every syllable appears; no initial consonant is lost on the second or later syllable |
| 3 | `한글이 becomes` typed continuously | the sentence the directive records, **한글이 becomes**, with no missing initial consonant on the second syllable, no duplicated character and no unexpected space |
| 4 | `한글과 English 123` | mixed Korean, Latin and digits in one run, caret never relocates |
| 5 | `대한민국` | the final syllable is not lost |
| 6 | Each string again in three contexts - an empty paragraph, an existing paragraph with the caret mid-text, and a noncollapsed selection selected before typing | insertion, insertion and replacement each commit exactly once, and the caret ends after the composed text |

**Reading the result.** The development report shows the composition counters and the bounded trace. For a clean run of one
syllable the trace ends `start, update, input-update, ..., end, commit` (or `..., input-update, end, commit` on the measured
Chromium order) with **no** `refuse`, `suppress`, `restart`, `recover` or `restore-fail` token, and `compositionStarts =
compositionCommits`. A `restart` token means a `compositionstart` arrived while this layer still held one; a `refuse` token
names the stage that refused; `compositionSelectionRestoreFailed` must be 0.

**If the failure persists**, the trace and counters are the artifact to send back: they are bounded, contain no composed text,
and identify the stage at which the next syllable's first keystroke was lost. **This record does not claim the procedure
succeeded.** Product-owner usability acceptance is pending.
---

## 14. Explicitly not done

| Not done | Why |
|---|---|
| No DJSON specification change | directive scope restriction; the 53 pinned fixtures are unchanged and re-verified |
| No canonical engine change | directive scope restriction, and proved by the engine asset's byte identity in §11 |
| No Korean-specific composition implementation | the directive forbids it. No Hangul decomposition or reconstruction, no keyboard mapping, no candidate algorithm, no romanization table. **Native IME remains solely responsible for composing text**; this layer only stops getting in its way |
| No weakening of projection integrity | the integrity gate is narrowed, not removed: it admits one attributed `characterData`-only deviation for one held composition at one generation pair, and every other request still refuses with `projectionStale` |
| No resource allowance increase | `maxCompositionTextUnits` default and ceiling unchanged; the fix was to apply the existing allowance on the path that skipped it |
| No regression of accepted P.4.2a-R1 navigation behaviour | no navigation source changed; the navigation subset is re-executed on both engines |
| No unrelated formatting interoperability work, no undo/redo, no broad refactoring | directive scope restrictions |
| No production editor integration change | the change is confined to the shared browser editing layer and the Playground development report |
| No general bidirectional or vertical-writing support | unauthorized |
| No second canonical selection authority | the dispatcher's shape checks read the single `SelectionController` selection; they do not create a parallel one |
| P.4.3, WE-M1.5, WE-M1.6 and later milestones | remain unauthorized |

---

## 15. Deviations and limitations

| # | Limitation | Effect |
|---|---|---|
| 1 | **Firefox's native composition ordering is unmeasured.** Chrome DevTools Protocol is Chromium-only, so the terminal-event order recorded in the contract is Chromium's, and the Firefox order is carried as a specification allowance the implementation must tolerate rather than a measured fact | The implementation handles both orders and the unit cases pin both, but the contract states plainly which is measured and which is allowed |
| 2 | **One rebuild is proven sufficient for the mechanism that was measured, not for a real Windows Korean IME.** No automation here can drive an operating-system IME, and the directive says so | The bounded trace and counters exist precisely so the product owner's trace can settle it; §13 is the procedure and acceptance is pending |
| 3 | **Whether a real browser can fire the next syllable's `compositionstart` before the previous `compositionend` is unknown.** The code does not assume it cannot: such an event is counted by `compositionRestarts` and traced `restart`, and the open session is superseded rather than silently dropped | If the product owner's trace shows `restart` tokens, that is the first thing the PL will want to know |
| 4 | **The full Firefox Playground suite is not green**, and was not green at the inherited baseline. 11 `editing.spec.ts` failures are inherited and reproduced by title; one additional page-load timeout is run-varying and passes in isolation | Recorded in §10 and §12; the composition and navigation subsets are green on Firefox |
| 5 | **Browser suites must be run one at a time.** A concurrent `dotnet publish` measurably induced page-load timeouts in a Firefox run during this delivery | TD-71 residual, re-observed and recorded in the technical-debt register |
| 6 | **Synthetic composition events are regression coverage, not IME proof.** The jsdom and served-browser cases dispatch synthetic events against real code paths | Stated in §8 and §13; the directive requires the distinction |

---

## 16. Documentation reconciliation

| Document | Change |
|---|---|
| `milestones/WE-M1.4-P.4.2b-R1-Directive.md` | the directive, preserved verbatim, committed with the implementation |
| `milestones/WE-M1.4-P.4.2b-CompositionContract.md` | **1.0 -> 1.1**, amended by this revision. Section 7 now records the measured Chromium order and states that no Firefox order is measured; the 1.0 claim that the terminal input carries `isComposing: false` is explicitly superseded. Section 8 states the single-rebuild rule and the attributed integrity gate. Section 9 records the dispatcher-side attestation. Section 10 records the ownership and focus rules and native selection restoration. Section 11 states the two distinct suppression tests and the keystroke-discriminated follow-on rule. Section 12 lists the five allowance paths. Section 13 records ownership-before-keyboard. Section 15 lists the four new counters and the bounded trace. Sections 16 and 17 update the verification claims and add three R1 limitations |
| `WE-M1.4-P.4.2b-Completion.md` | unchanged - the P.4.2b record stands as delivered; §12 names the only assertions this revision supersedes |
| `milestones/WE-M1.4-P-VerificationPlan.md` | **1.33 -> 1.34**, new section 23.9 for the R1 gates |
| `ROADMAP.md` | **1.53 -> 1.54**, a P.4.2b-R1 bullet after the P.4.2b bullet |
| `migration-log-v2.md` | **1.65 -> 1.66**, a WE-M1.4-P.4.2b-R1 entry |
| `WE-TECHNICAL-DEBT.md` | **1.60 -> 1.61**, section 43: no debt item introduced, closed or reopened; TD-71 stays open with its residuals re-observed, including the Firefox page-load flake documented here |

---

## 17. Governance

- **No acceptance is claimed.** This record states that the five corrective findings are implemented and verified by the evidence in §2 through §12. **Architectural acceptance is the Project Lead's to grant**, on review of this record and the amended contract. **Product-owner usability acceptance is the product owner's to grant**, by the procedure in §13.
- **The PL hypothesis was tested, not adopted.** The hypothesis named a mechanism; the probe measured that mechanism operating in the shipped artifact, and the fix removes it. §3.3 states what that does and does not prove.
- **No fundamental selection or projection architecture change was requested or made.** The accepted transient composition architecture is retained, as the directive permits, now that it can satisfy the single-rebuild requirement. The projection remains a presentation surface and never an authority; the canonical engine remains the only document authority; the accepted integrity gate remains in force for every non-composition request.
- **Scope was held.** No DJSON, engine, navigation, undo/redo, allowance or production-integration change; the engine asset's byte identity is the check that holds it.
- **Supersessions are recorded in place** - in the contract, in the tests' comment blocks and in §12 - rather than silently deleted.

---

## 18. Linux CI evidence

**Both commits were pushed in one push (`0210d71..8cd6abe`), so GitHub created a single run, at the delivered documentation head. That run builds and verifies the implementation source, so it is the CI evidence for both heads.**

| Head | Commit | Run | Engine job | Host job | Result |
|---|---|---|---|---|---|
| Implementation | `0563a9f34be8538f05c6d40f89af9f294d714002` | no separate run (same push) | — | — | covered by run 157 below |
| Delivered (documentation) | `8cd6abe292e32af68e65f184d622a09c21b147f1` | **157 (`50537218647`)** | `155936723303` | `155937163277` | **green, both jobs, attempt 1** |

**Run 157 timeline.** Started `2026-12-19T20:41:03Z`; the engine job completed `20:42:29Z` and the host job completed `20:50:36Z`, both `ubuntu-24.04`, both `success`, no re-run and no attempt 2.

**Engine job steps, all `success`:** strict TypeScript type check; editor engine build; upstream fixture provenance; **Vitest unit tests — `Tests 2842 passed`, `Test Files 113 passed`**; Chromium install; **Playwright browser smoke tests — `4 passed`**; **live Blazor host browser interop — `9 passed`**. The interop step logged the served engine asset as **389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — identical to the bundle built this run**, which is the CI-side confirmation that the canonical engine is unchanged.

**Host job steps, all `success`:** engine bundle published into the Blazor asset root; development-only browser and Playground artifacts published; .NET restore, host build with development tooling, publish, **.NET tests**, Chromium install, step 14 **"Playground browser integration tests" — `208 passed (6.3m)`**, and step 15 **"Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)" — `success`**, which **ran rather than being skipped**. The isolation step logged `the engine asset is published unchanged: 389556 bytes sha256 ab2cf4e5…`, then `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` each **not served (HTTP 404)** while `/js/engine/index.mjs` **is served (HTTP 200)**, closing with `the default production publication excludes the Playground, the browser layer and the verification harness, and preserves the accepted engine asset`.

**Comparison baseline.** Inherited run **156 (`50469193588`)** at the P.4.2b delivery head `0210d713c797fd50320466d6aaf3270321dab5a0` was green with **2 807** unit tests and **204** Playground cases. Run 157 is green with **2 842** unit tests and **208** Playground cases: **+35 unit tests and +4 browser cases, no inherited case removed**, and the same engine asset identity on both runs.

**What CI does and does not establish here.** CI establishes the deterministic layers: typecheck, unit and .NET suites, fixture provenance, engine smoke and live interop tests, the Chromium Playground suite, and production isolation. It does **not** exercise a real operating-system Korean IME, and it does not run the Firefox suite. **Product-owner native IME usability acceptance remains the §13 procedure's to satisfy, and architectural acceptance remains the Project Lead's to grant.**
