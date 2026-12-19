# WE-M1.4-P.4.2a-R1 — Priority 1: Preferred Horizontal Caret Position Correction — completion record

**Status:** **implemented, verified and formally accepted.** The reported defect is reproduced by a failing regression test,
the root cause is established with measured evidence, the preferred-position lifecycle is corrected in the shared browser
editing layer, and the complete inherited regression baseline is satisfied. The product owner manually verified the
reported scenario and accepted this priority on **2026-12-16**; the Project Lead formally accepted the whole
**WE-M1.4-P.4.2a-R1** corrective delivery on **2026-12-18** (see
`milestones/WE-M1.4-P.4.2a-R1-Acceptance.md`). **This record closes Priority 1. The remaining WE-M1.4-P.4.2a-R1
architectural findings were open when this record was written and are closed by the Priority 2 and final-correction
records; product-owner usability verification of the wider P.4.2a capability set remains a separate gate and is pending.**

**Date:** 2026-12-16
**Revision:** 1.1 (**1.0** is the Priority 1 delivery record; **1.1** records the Project Lead's formal acceptance of the
corrective milestone)
**Directive:** WE-M1.4-P.4.2a-R1, revision 1.0, Priority 1, authority Project Lead / Architect.
**Baseline:** the P.4.2a delivery head **`6bd6fb913c3f4c5ccaf5d3c5f56b4d49f9b45ed0`**, green on Linux CI run **135
(`49870666720`)**.
**Contract amended:** `milestones/WE-M1.4-P.4.2a-NavigationContract.md` **1.0 → 1.1** (§7.2's lifecycle table and a new
§7.5), and `milestones/WE-M1.4-P-InteractionContract.md` **1.16 → 1.17** (new §27.8).

## 1. Commit identities

| Role | Commit | Note |
|---|---|---|
| Baseline | `6bd6fb913c3f4c5ccaf5d3c5f56b4d49f9b45ed0` | The P.4.2a delivery head named by the directive; Linux CI run **135 (`49870666720`)** successful |
| Priority 1 implementation head | `2cc13c68add35eeb5fc882ee1db292b30ae7a816` | The shared browser layer correction, the 14 unit and 9 real-browser regression cases, and the `navigation-verification` sample fixture — **6 files**, no documentation |
| Priority 1 delivery head | `28707a2b6dd1c87036b23c8b1344029fb966dda1` | The documentation reconciliation listed in §13, carrying this record; green on Linux CI run **137 (`49955933173`)**, recorded in §15 |
| CI-evidence head | `72974a0b067f0fa0e7320ad05068a4a5e43cd25e` | Evidence only — records run 137 and names the delivery head; green on Linux CI run **138 (`49958469016`)** |
| Delivered head | `24fa5104be13d889d821b61327feae25060c8500` | Evidence only — records run 138 on the CI-evidence head; no product source, contract, allowance, bound, test asset or assertion changed, and its own run is not transcribed |

No file outside `WebEditor/EditorEngine/**` and `WebEditor/Docs/v2/**` changed. `WebEditor/wwwroot/**` is git-ignored;
the served artifacts are published by `npm run publish:playground` and their identities are recorded in §9.

## 2. Finding disposition

| Finding | Disposition |
|---|---|
| **F-P42a-02** — the preferred horizontal caret position established by the first vertical navigation sequence continues to govern later sequences, and a descent onto a narrower line appears not to reach that line's end | **Resolved by this milestone.** Both reported symptoms share one root-cause chain, established in §3 and corrected in §4. Covered by the 8-step product-owner fixture in the unit model and in real browsers, and by the manual procedure in §11 |
| The remaining P.4.2a-R1 architectural findings | **Open.** They are not enumerated by the Priority 1 directive, are not investigated here, and are not claimed in either direction. Priority 1 explicitly stops before them |

## 3. WP0 — investigation and root cause

The four named modules were read in full — `browser/src/navigation.ts`, `browser/src/selection.ts`, `browser/src/session.ts`
and `browser/src/intents.ts` — together with the restoration-token qualification in `onSelectionChange`, the
`captureOnce` / `establishCaret` path, the native selection restoration path and the coordinate bridge's caret re-read. A
failing regression test was written against the product-owner 11 / 9 / 15 fixture **before** any implementation change, and
it failed at the baseline head both in the unit model and in a real browser.

**The mechanism that carries the aim.** `VisualNavigator.preferredXFor` returns the stored value whenever
`stored !== null && verticalSequenceActive && the snapshot and projection generations match && |stored.rootLeft − origin.left|
≤ GEOMETRY_TOLERANCE && |stored.rootWidth − origin.width| ≤ GEOMETRY_TOLERANCE`. `verticalSequenceActive` is set by
`moveVertically` and cleared **only** by `releasePreferred()`, which clears the aim, the sequence flag and the caret-line
record together.

**Cause 1 — the sequence is never ended.** `releasePreferred()` was reached for every *intent this layer dispatches*
(Home/End, word, document boundary, canonical mutation, document replacement, projection replacement, layout change,
ownership loss, disposal) and for the navigator's own visual intents, which release inside `moveVertically` and
`moveWithinLine`. It was **not** reached for a caret the user moved by a means this layer did not dispatch:

- a mouse click or drag, or any other script's selection write, which arrives as a native `selectionchange` with **no
  restoration token in force** — the token-null branch of `onSelectionChange` recaptures the selection and returns;
- a logical **Left / Right** move, which is served by `SelectionController.moveEndpoint` and never enters the navigator at
  all.

So after the first vertical sequence, `verticalSequenceActive` stayed true for the rest of the session's life, and every
later Up/Down took the carry branch with the original aim. That is the product owner's second symptom, and it also explains
the first: with the aim pinned at column 5, a descent onto the 9-character line lands at offset 5 rather than at that
line's end, which *looks like* a shorter-line defect.

**Cause 2 — an over-strict release, visible only in a real browser.** Correcting cause 1 by comparing the retained selection
with each fresh capture exposed a second defect the unit model could not show. Chromium's own caret and this layer's own
write disagree about **affinity** at the same caret. Measured on the R1 fixture with temporary instrumentation (removed
before delivery):

```
DIAG-RELEASE  {"before":{"offset":9,"affinity":"downstream",…},"after":{"offset":9,"affinity":"upstream",…}}
DIAG-AIM      {"stored":null,"active":false,"caretLeft":403.171875}
```

The navigator publishes the caret it chose with the affinity its hit test asked for (`downstream`); reading the browser's
caret back at that same boundary through the coordinate bridge answers `upstream`. A comparison that includes affinity
therefore reports "the caret moved" on the **second key of every vertical sequence**, ends the sequence, and re-establishes
the aim from the caret hint's stored x — which `rememberCaretLine` stores as `found.x`, the aim **clamped into the target
line**, i.e. the shorter line's endpoint. The aim is then genuinely replaced by the short line's end, which is the first
symptom the product owner reported, through a different mechanism from cause 1.

**The two symptoms share one chain:** a missing release leaves a stale aim in force; an over-strict release retakes the
aim from clamped geometry. Neither is "a missing `releasePreferred()` call" alone, as the directive warned.

## 4. WP1 — the corrected preferred-position lifecycle

Two comparison predicates, deliberately distinct, live in `browser/src/selection.ts`:

| Predicate | Compares | Used by | Why |
|---|---|---|---|
| `sameEndpoints` (exported) | offset, **affinity**, `container.snapshotId` and every `path[i].{container,index}` | `session.ts`'s `sameSelection`, which validates the selection a request claims | The accepted InteractionContract §22.6 requires coordinates to be compared **exactly**; a request claiming a different coordinate is not this layer's selection. The session's own local `samePosition` is deleted and delegates here, so one exact predicate serves both |
| `sameCaretEndpoints` (module-private) | `container.snapshotId`, each path step and offset — **affinity deliberately excluded** | `SelectionController.captureOnce`, deciding "did the caret move?" | Affinity says which side of a boundary the bridge placed the caret on, and one caret can legitimately be reported with either value. Treating that alone as a movement ends a valid sequence (cause 2). Container and offset are the caret's identity for navigation — the same identity the navigator's own caret-line record is keyed by |

Two release points were added:

1. **`captureOnce()`** — after a capture builds its `CanonicalSelection`, if a selection was already retained and
   `sameCaretEndpoints` says the caret is elsewhere, `navigator.releasePreferred()` runs **before** the new selection is
   stored. This is the synchronous, event-independent invalidation directive §4.3 asks for: a click, a drag, another
   script's write or an external selection change all reach it, because all of them are observed as a capture naming a
   caret elsewhere. A capture that finds the caret where it already was is **not** a movement — that is the recapture
   `establishCaret()` performs on every owned navigation key, and the re-read of a duplicated, delayed or coalesced
   `selectionchange` for a write this controller already tokened — so it may not reset a sequence in force.
2. **`navigate()`** — a `logicalMoveEstablished` flag is set on the logical Left/Right branch, and after
   `publishNavigation()` succeeds the controller calls `navigator.releasePreferred()`. A logical grapheme move is a
   horizontal caret movement established **synchronously here**, so the sequence is terminated at once rather than left to
   the `selectionchange` the write causes, which arrives as a self event and must not be reinterpreted as a user-driven
   movement. The visual, word and boundary intents already release inside the navigator itself.

No change was made to `navigation.ts`: `preferredXFor`, `caretOnLine`, `rememberCaretLine` and `releasePreferred` were
correct as written, and the defect was entirely in *when* they were called.

## 5. WP2 — shorter-line behaviour

With the lifecycle corrected, the shorter-line requirement is met by the accepted P.4.2a mechanism and is now verified
rather than assumed. On the 11 / 9 / 15 fixture with the aim taken at column 10:

| Step | Destination | Stored aim afterwards |
|---|---|---|
| Down from line 1 (11 chars) at column 10 onto line 2 (9 chars) | offset **9**, that line's end — the aim is clamped *into* line 2 for that one probe only | **10**, untouched |
| Down from line 2 onto line 3 (15 chars) | offset **10** — the original aim, recovered | **10** |

The clamping is browser-local hit-test aim arithmetic inside `caretOnLine`. No canonical coordinate is clamped, fabricated
or normalized, and the destination is still produced by the coordinate bridge and accepted or refused by the engine. Unit
cases N-R1-03 and N-R1-04 pin the two rows; real-browser R1-1 measures the same pair in rendered pixels rather than
character offsets, with the pixel tolerance derived from the measured character width of the fixture.

## 6. WP3 — native selection event qualification

The accepted P.3 ownership and restoration-token architecture is unchanged. The distinction the directive asks for is
drawn by **caret identity**, not by event timing:

| Event | Behaviour |
|---|---|
| The navigator's own restoration, re-reported later by a delayed, duplicated or coalesced `selectionchange` | token-qualified as before; the capture names the same caret, so `sameCaretEndpoints` is true and the sequence and its aim are **preserved** |
| A new user-driven caret movement (click, drag, another script's write) | the capture names a different caret, so the sequence is ended and the aim is re-established from the new caret's own measured box on the next vertical key |
| An external selection change with **no** restoration token in force | the same as above — this is the branch that previously returned without releasing |
| A stale event associated with a superseded projection | refused by the unchanged generation and ownership checks, before any capture or release happens |

No delay, debounce, timer or timing-dependent workaround was introduced, and no competing selection authority: the
browser's `Selection` is still only ever written by the selection controller, after validation.

**Documented caveat.** A caret that differs from the retained one **only** in affinity at a hard break is treated as the
same caret for navigation purposes. It is the same canonical position, so the only effect is that the vertical sequence
continues; the dispatcher's exact comparison is untouched and still refuses such a request.

## 7. WP4 — regression tests

### 7.1 Unit (`browser/tests/navigation.test.ts`, +14 cases, 60 → 74)

The product-owner table is asserted step by step with zero-based caret offsets, the preferred position expressed in
character positions for the monospaced model only:

| Step | Action | Expected line | Expected offset | Preferred position |
|---|---|---:|---:|---|
| 1 | Establish caret | 3 | 5 | not established |
| 2 | Up | 2 | 5 | 5 |
| 3 | Up | 1 | 5 | 5 |
| 4 | Manually reposition | 1 | 10 | invalidated |
| 5 | Down | 2 | 9 | 10 |
| 6 | Down | 3 | 10 | 10 |
| 7 | Up | 2 | 9 | 10 |
| 8 | Up | 1 | 10 | 10 |

Plus the mandatory cases, named as the directive numbers them:

| ID | Unit case |
|---|---|
| N-R1-01 | a mouse repositioning between two vertical sequences retakes the aim |
| N-R1-02 | a Left/Right repositioning between two vertical sequences retakes the aim |
| N-R1-03 | a vertical move onto a line narrower than the aim lands at that line's end |
| N-R1-04 | the aim is recovered on the next line wide enough for it |
| N-R1-05 | three independent vertical sequences each carry their own aim |
| N-R1-06 | a vertical key pressed straight after a repositioning uses the new caret |
| N-R1-07 | an external selection change with no restoration token in force retakes the aim |
| N-R1-08 | delayed, duplicated and coalesced self events do not reset the sequence in force |
| N-R1-09 | End followed by a vertical move uses the caret End established |
| N-R1-10 | word navigation followed by a vertical move uses the caret it left |
| N-R1-11 | Shift-modified vertical navigation carries and retakes the aim like its unshifted form |
| N-R1-12 | *real browser only* (proportional fonts) — see §7.2 case R1-4 |
| N-R1-13 | soft-wrapped lines inside one paragraph behave like separate ones |
| N-R1-14 | the aim is carried across paragraph boundaries |

### 7.2 Real browser (`e2e/playground/navigation.spec.ts`, +9 cases, 41 → 50)

A second describe block drives the served Playground with actual `KeyboardEvent`s and actual mouse input, and reads the
real native selection. It injects a monospace rule for the stage so the 11 / 9 / 15 fixture has predictable geometry, and
**refuses to run** unless the measured fixture really renders as three lines of the intended widths — a guard, not an
assumption.

| Case | Scenario |
|---|---|
| R1-1 | a manual repositioning establishes a new preferred horizontal caret position — the product-owner sequence, in pixels |
| R1-2 | three independent vertical sequences each carry their own horizontal position |
| R1-3 | logical Left and Right moves between two vertical sequences retake the aim |
| R1-4 | a repositioning between sequences is honoured with **proportional** fonts (N-R1-12) |
| R1-5 | a mouse drag between two vertical sequences retakes the aim |
| R1-6 | End and Ctrl+Right between sequences retake the aim |
| R1-7 | Shift-modified vertical navigation carries and retakes the aim |
| R1-8 | a repositioning between sequences is honoured across soft-wrapped lines |
| R1-9 | the aim is carried across paragraph boundaries |

**Expected destinations are independently established.** Each case measures the rendered line structure character by
character with its own one-character `Range` and takes its expected caret from that measurement, not from the navigator's
own line enumeration; the fixture's character width is measured and the pixel tolerances are derived from it rather than
written as magic numbers. Every case asserts the navigation-only invariants: canonical serialized bytes, snapshot identity
and generation, projection identity and generation, authored DOM content, and the **transaction invocation count**.

**Boundary tolerance, stated honestly.** At an exact character boundary Chromium's `caretPositionFromPoint` resolves the
boundary on the left, while the hand-authored unit model resolves it on the right. Every aim taken from a caret in a
monospace fixture is exactly such a boundary, so the browser cases accept **±1 character** at the destination and derive
the pixel tolerance from the measured character width. This costs no sensitivity: the defect is 4–5 characters wide, and
the shorter-line row (offset 9 against an aim of 10) is asserted exactly.

## 8. Verification

| Gate | Result |
|---|---|
| Strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| TypeScript unit tests | **2 732 passed** across **112 files** |
| Navigation unit file | **74 passed** |
| .NET tests | **130 passed**, 0 failed (see §12 for the `--no-build` environment caveat) |
| Pinned upstream fixtures | **53 verified** (19 accept, 34 refuse), provenance unchanged |
| Engine browser tests | **4 passed** |
| Live Blazor integration tests | **9 passed** |
| Playground browser suite, Chromium | **194 passed** |
| Navigation suite, Chromium | **50 passed** |
| Navigation suite, Firefox | **50 passed** |
| Playground browser suite, Firefox | 13–15 failures in `editing.spec.ts`, `layout.spec.ts` and `playground.spec.ts` — **proven pre-existing at the baseline head** (§12, E-R1-03) |
| Default-production isolation | exit **0** — `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP **404** while `/js/engine/index.mjs` is served **200** |
| Served artifact identity | the bytes served by the development host are identical to the on-disk published artifacts, re-checked by SHA-256 at this head |

## 9. Artifact identities

| Artifact | Bytes | SHA-256 | Change and justification |
|---|---:|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **byte-identical** to the accepted baseline, as the directive requires. This is the proof that no canonical behaviour moved |
| `wwwroot/js/browser/index.mjs` | **197 645** | `b2607755d370618ccd116283a57bc13b20c5521b6919c606eada9e1d839d1f89` | **changed** from 197 016 / `226b4fcd…f7a` (**+629 bytes**). The two comparison predicates and the two release points in `selection.ts`, and `session.ts`'s delegation to the shared exact predicate — all inside the shared browser editing layer, which the directive authorizes |
| `wwwroot/js/playground/index.mjs` | **51 936** | `7bc5cb942b2acfb94b617bb8475baf5102933dcd2d1b177c289055c728f4528c` | **changed** from 51 673 / `3818a3d8…025a` (**+263 bytes**). Confined to the three `navigation-verification` sample paragraphs that make the defect reproducible by hand (§11) |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

## 10. Inherited baseline reconciliation

| Suite | Inherited | Now | Explanation |
|---|---:|---:|---|
| TypeScript unit tests | 2 718 | **2 732** | +14 in `browser/tests/navigation.test.ts`. The sample-shape case in `playground/tests/samples.test.ts` was **extended**, not added, so neither the file count nor the case count moved |
| TypeScript test files | 112 | **112** | unchanged — no new test file |
| .NET tests | 130 | **130** | unchanged — no C# changed |
| Pinned upstream fixtures | 53 | **53** | unchanged |
| Engine browser tests | 4 | **4** | unchanged |
| Live Blazor integration tests | 9 | **9** | unchanged |
| Playground browser tests | 185 | **194** | +9 R1 cases in `e2e/playground/navigation.spec.ts` |

No inherited assertion was removed or weakened. The only inherited test edited is `playground/tests/samples.test.ts`,
whose existing "the navigation sample carries every shape the manual verification instructions name" case gains three
pinned widths (`[11, 9, 15]`) for the new sample paragraphs.

## 11. Manual product-owner verification

**Sample:** the built-in **`navigation-verification`** sample, selectable in the Playground's existing sample dropdown.
It now ends with three single-line paragraphs — `ABCDEFGHIJK`, `ABCDEFGHI`, `ABCDEFGHIJKLMNO` — which are the product
owner's fixture verbatim, so the reported sequence can be re-created without typing anything.

**Steps for this defect:**

1. Click into the **third** of those three paragraphs, between `E` and `F` (caret offset 5), and press **Up** twice. The
   caret should sit at offset 5 in the first line.
2. **Click** into the first line between `J` and `K` (caret offset 10). This is the manual repositioning the report
   describes.
3. Press **Down**. The caret must land at the **end** of the second line — after `I`, offset 9 — not back at offset 5.
4. Press **Down** again. The caret must land at offset 10 in the third line — after `J` — the aim the click established,
   recovered from a line that was too short for it.
5. Press **Up** twice. The caret must be at offset 9 in the second line and then offset 10 in the first.
6. Repeat steps 1–5 after pressing **Left** or **Right** once, and again after **End** or **Ctrl + Right**: each of those
   must retake the aim from the caret it left, not from the previous sequence.
7. Repeat steps 3–4 with **Shift + Down**: the selection must extend to the same destinations with the anchor held.
8. Repeat steps 1–5 in the long wrapped paragraph at the top of the sample, and again with the window narrowed and
   widened: the aim must follow the rendered geometry, not a character count.
9. After any of these, **type a character**. It must appear exactly where the navigation established the caret, and the
   document's saved bytes must be unchanged by the navigation itself.

## 12. Explicitly not done, deviations and environment constraints

**Not done:** no canonical engine change, no DJSON schema or specification change, no new document mutation command,
no competing native-browser editing authority, no fabricated canonical position, no widened resource allowance, no change
to the production v1 editor, no removal or weakening of an inherited assertion, no unrelated editor feature or
architectural redesign. The remaining P.4.2a-R1 findings, P.4.2b, and every subsequent milestone are **not started**.

| Item | Statement |
|---|---|
| D-R1-01 | The two comparison predicates are a deliberate split, not a relaxation: the dispatcher keeps the exact comparison InteractionContract §22.6 requires, and only the navigator's "did the caret move?" question ignores affinity. The consequence — a caret differing only in affinity at a hard break continues a vertical sequence — is stated in §6 and is the same canonical position either way |
| D-R1-02 | The browser cases accept ±1 character at a destination because Chromium and the unit model resolve an exact character boundary on opposite sides. The tolerance is derived from the fixture's measured character width, and the load-bearing shorter-line row is asserted exactly |
| D-R1-03 | The `navigation-verification` sample gained three paragraphs rather than becoming a new sample, because the directive asks to update the existing sample. Its dropdown description is unchanged, so the P.4.2a record's quotation of it stays accurate |
| L-R1-01 | **macOS behaviour remains unverified**, as in P.4.2a. No macOS environment was executed and no macOS claim is made |
| L-R1-02 | **Browser coverage is Chromium and Firefox on Windows**, plus Linux CI. R1-12 (proportional fonts) is verified in the browser only; the unit model is monospaced by construction |
| E-R1-01 | The .NET suite was run with `--no-build`: a host process belonging to another session (`WebEditor.exe`, PID 26360) holds a lock on `WebEditor/bin/Debug/net10.0/WebEditor.exe` and cannot be stopped. No C# changed in this milestone, so the existing build is the correct input; 130 is the same figure CI produces from a fresh build. This is P.4.2a's **E-P42a-01**, unchanged |
| E-R1-02 | The browser suites ran against the development host already listening on **port 5190**, which serves the freshly published artifacts from disk — verified by SHA-256 against the on-disk bytes before any browser work. A host this session could start was not possible: the same `WebEditor/bin` lock makes `dotnet run` fail with MSB3027/MSB3021. `tools/run-blazor-interop.mjs` was therefore not used (it spawns `--profile http`, which binds 5190 and would collide); the Blazor Playwright config was run directly with `BLAZOR_INTEROP_URL=http://localhost:5190` against that host, which serves `/engine-interop` and the verification harness. The hazard belongs to **TD-71** |
| E-R1-03 | **The Firefox Playground suite is flaky at the baseline head.** A full Firefox run at this head fails 13–15 cases in `editing.spec.ts`, `layout.spec.ts` and `playground.spec.ts` (drag mismatches, `NetworkError when attempting to fetch resource`, Juggler internal errors, timeouts), with a different failure set between runs. Proven pre-existing: the working tree was stashed, the baseline artifact rebuilt (its digest matched the recorded `226b4fcd…f7a`) and `editing.spec.ts` on Firefox failed with the **identical 11 cases** at `6bd6fb91…`. The navigation suite itself is green on Firefox (50/50). P.4.2a's "185 Playground browser tests" figure is therefore the **Chromium** figure, and this record states the Chromium figure for the same reason. No assertion was relaxed for these cases, and no new debt item is opened for them; they are recorded as an environment and coverage limitation of local Firefox runs |

## 13. Documentation reconciliation

| Document | Revision | What changed |
|---|---|---|
| `WE-M1.4-P.4.2a-R1-Priority1-Completion.md` | created, 1.0 | this record |
| `milestones/WE-M1.4-P.4.2a-NavigationContract.md` | 1.0 → 1.1 | §7.2's lifecycle table gains the rows this milestone makes normative (an external caret movement with no token in force, an immediate vertical key after a horizontal move, delayed self events), and a new **§7.5** states the caret-identity versus endpoint-identity rule and its caveat |
| `milestones/WE-M1.4-P-InteractionContract.md` | 1.16 → 1.17 | new **§27.8** records the two comparison predicates normatively: exact comparison for request validation, caret identity for navigation-state invalidation, and that neither may be used for the other's question |
| `milestones/WE-M1.4-P-VerificationPlan.md` | 1.23 → 1.24 | new **§21** with the Priority 1 gate table, the corrected inheritable figures (2 732 / 112 / 194), the artifact identities and the Firefox coverage limitation, plus **§21.5** carrying the run 137 CI evidence |
| `WE-FUNCTIONAL-PARITY.md` | 1.1 → 1.2 | the vertical-navigation row's remaining gap is closed: the preferred horizontal position is re-established per sequence rather than persisting per session |
| `WE-TECHNICAL-DEBT.md` | 1.51 → 1.52 | a new **§36** records that this corrective opens **no** debt item, extends **TD-71**'s evidence with the Blazor interop runner's fixed host profile and the host-lock observation, and reopens nothing |
| `ROADMAP.md` | 1.45 → 1.46 → 1.47 | revision 1.46 records that P.4.2a's Priority 1 corrective is implemented and verified and that P.4.2a-R1 remains open; revision 1.47 adds only the run 137 CI evidence |
| `migration-log-v2.md` | 1.53 → 1.56 | the WE-M1.4-P.4.2a-R1 Priority 1 entry appended at 1.54, its Linux CI bullet filled in at 1.55 and the CI-evidence head's own green run recorded at 1.56 |

## 14. Governance and stop condition

Priority 1 meets every condition the directive states: the original product-owner scenario now passes in the unit model
and in a real browser on both engines; the root cause is established with measured evidence rather than assumed; the
preferred-position lifecycle is corrected without a canonical engine change, without a competing editing authority and
without a timing workaround; the shorter-line behaviour is verified; the canonical engine is byte-identical; no inherited
assertion was weakened; the complete inherited regression baseline is satisfied; and the Firefox suite's failures are
proved pre-existing rather than absorbed.

**Priority 1 is delivered. P.4.2a-R1 is not architecturally accepted, and the remaining R1 findings stay open.**
**P.4.2b, the DJSON formatting interoperability workstream, P.4.3, WE-M1.5, WE-M1.6 and M2 remain unauthorized.**
**Product-owner usability verification of this correction, using §11, is the gate on Priority 1 acceptance.** No
architectural guidance was requested: the correction stays inside the accepted P.3 and P.4.2a contracts, changes no
canonical rule and widens no allowance.

## 15. Linux CI evidence

**Run 137 (`49955933173`)** on the delivery head **`28707a2b6dd1c87036b23c8b1344029fb966dda1`** — workflow **WE-M1
toolchain verification**, `master` push, attempt 1, `ubuntu-24.04`, started **2026-12-17T02:03:10Z**, completed
**2026-12-17T02:11:43Z**, conclusion **success**. Both jobs are green end to end:

| Job | Window | Steps |
|---|---|---|
| `engine` | 02:03:13 → **02:04:41** | Checkout, pinned Node toolchain, `npm ci`, **TypeScript strict type check**, engine build, **upstream fixture provenance**, **Vitest unit tests** (02:03:31 → 02:03:57), Chromium install, **Playwright browser smoke tests**, **live Blazor host browser interop test** — all success; the failure-diagnostics upload is skipped because nothing failed |
| `host` | 02:04:43 → **02:11:43** | Engine bundle published into the Blazor asset root, development-only browser and Playground artifacts published, .NET restore, **build with the development tooling enabled**, publish with the generated engine asset verified present, **.NET tests** (02:05:32 → 02:05:55), **Playground browser integration tests** (02:06:03 → **02:11:38**) and **Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** (→ **02:11:41**) — all success |

Two points of this milestone's evidence are visible in the CI log itself. The isolation step re-confirms the canonical
engine artifact unchanged on the runner: `the engine asset is published unchanged: 389556 bytes sha256
ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`. And because the **Default-production isolation**
step *ran* rather than being skipped, **TD-67 remains closed** on this head's own evidence rather than on an inherited
result.

The CI-evidence commit that added this section is itself evidence-only; **run 138 (`49958469016`)** on that head **`72974a0b067f0fa0e7320ad05068a4a5e43cd25e`** is also **success** (started 2026-12-17T02:20:40Z, completed **02:30:24Z**, attempt 1, `ubuntu-24.04`), and the delivered head **`24fa5104be13d889d821b61327feae25060c8500`** records that run without touching any product source, so the repository head carries green CI; the delivered head's own run is not transcribed, following the P.4.1,
P.4.1-R1 and P.4.2a precedent. The run's UTC timestamps fall on 2026-12-17 while the local delivery date is 2026-12-16
(`Get-Date` reports 2026-12-16 18:03 local, 2026-12-17 02:03 UTC); the record keeps the 2026-12-16 date used throughout
the P.4 arc and quotes the runner's UTC timestamps verbatim.

**Priority 1 is delivered with green CI on the delivery head. Product-owner re-verification using §11 was the
acceptance gate, and the remaining P.4.2a-R1 findings were open when this record was written.** The product owner
manually verified the reported scenario and accepted Priority 1 on **2026-12-16**; **F-P42a-01**, **F-P42a-03**,
**F-P42a-04** and **F-P42a-05** are closed by the Priority 2 and final-correction records
(`WE-M1.4-P.4.2a-R1-Priority2-Completion.md`), and the Project Lead formally accepted **WE-M1.4-P.4.2a** and the whole
**WE-M1.4-P.4.2a-R1** corrective delivery on **2026-12-18** at acceptance head
**`51a8d064aa3973e963f5fd93b6e06badc06f2c9b`**, verified by Linux CI run **152 (`50411384013`)**; see
`milestones/WE-M1.4-P.4.2a-R1-Acceptance.md`. Acceptance authorises no further milestone: **P.4.2b**, the DJSON
formatting interoperability milestone, **P.4.3**, **M1.5**, **M1.6** and **M2** remain unauthorized.
