# WE-M1.5-C-R1 — Targeted architectural consistency correction: completion record

**Directive:** WE-M1.5-C-R1 — Targeted Architectural Consistency Correction, two mandatory findings **F-C01** (P1) and
**F-C02** (P2) against the conditionally accepted **WE-M1.5-C** delivery.
**Reviewed HEAD:** `967fe9ebee29607d4b8f696d83e5cf04c13259b4` — the head whose Linux CI run `52597857093` (#196) the
architect independently verified.
**Date:** 2026-12-29
**Status:** both findings corrected and regression-tested, every inherited gate re-run green, the canonical engine bundle
confirmed byte-for-byte unchanged; **submitted for architectural review, with acceptance not claimed by this record.**

---

## 1. What this checkpoint is

WE-M1.5-C was accepted in its architecture — the history engine, the intent rows, the toolbar, the availability read and
the real-Chromium verification all stand. Two localised points inside that accepted shape did not hold the invariants the
rest of the layer already enforced. Neither is a design change; both are ordering.

| Finding | Priority | Where | What was wrong | What this checkpoint does |
|---|---|---|---|---|
| **F-C01** | P1 — mandatory | `browser/src/session.ts`, `recoverProjection()` | The editing-host attribute was applied to the replacement root **while the projection-origin suspension was still in force**, so the root was attached and painted **non-editable** and only afterwards became editable. | The suspension lift is moved **before** presentation, exactly as `setEditingLocked()` already does it; a failed reconstruction or a failed paint re-enters the suspended, non-editable state and publishes the availability the control reads. |
| **F-C02** | P2 — mandatory | `browser/src/editing.ts`, `onKeyDown()` | The unsupported history-shortcut branch cancelled, diagnosed and published **before establishing event ownership**, so a keystroke aimed at a foreign control — or at a **different editor** — could act on this editor. | The ownership gate is hoisted to the top of the history branch, ahead of both the supported and the unsupported rung. |

**This is a correction, not a feature.** No new history architecture, no canonical-engine change, no persistence, no
new editing feature, no projection optimization, no IME change, no WE-M1.5-D work. The accepted undo/redo architecture,
toolbar integration, history authority and browser integration are **not** re-opened.

---

## 2. F-C01 — automatic projection recovery consistency

### 2.1 The defect, stated precisely

`applyEditingHost(root)` writes the attribute from a single expression — `this.editing && !this.editingSuspended` — so
the order of the two statements decides what the page shows. The automatic path did it in the order that produces a lie:

```
applyEditingHost(outcome.root);   // suspension still in force → contenteditable="false"
bridge.attach(outcome.root);      // the non-editable root is now the displayed root
paintProjection(outcome.root);    // painted non-editable
…
if (this.editingSuspended && this.suspensionOrigin === 'projection') {
  this.editingSuspended = false;  // …and only now is the session "editable"
}
```

The session therefore reported editing authorization while the displayed projection stayed non-editable, and the
Playground control — which reads `historyAvailability()` — enabled itself against a surface that would not accept a
keystroke. The explicit `setEditing(true)` path fixed at WE-M1.5-B-R1 (rule **H-84**) already had the right order; the
automatic path had never been held to it.

### 2.2 The correction

The lift now precedes presentation, and the failure paths re-enter the safe state:

```
if (this.editingSuspended && this.suspensionOrigin === 'projection') {
  this.editingSuspended = false;
  this.suspensionOrigin = null;
  this.suspensionReason = null;
}

applyEditingHost(outcome.root);   // off-page root → contenteditable="true"
bridge.attach(outcome.root);
paintProjection(outcome.root);
if (outcome === null || !outcome.ok) {
  suspendEditing('the projection painter failed', 'projection');  // genuinely re-enters
  retireDisplayedEditing();
  notifyHistory();
  return false;
}
```

Why the order matters mechanically, not just aesthetically:

* **The attribute must be written off-page.** The projection observer watches the published root *including its own
  attributes*. Writing `contenteditable` after `bridge.attach()` would be recorded as an unexpected native mutation and
  invalidate the generation the recovery just established.
* **The painter-failure path must not be inert.** `suspendEditing()` ends with `retireDisplayedEditing()`, which is
  conditional on `!this.editingSuspended`. Lifting first is what makes the re-entry real: the session re-suspends, the
  root is re-projected, and the displayed root has the editing attribute taken off it.
* **`this.editing` is never touched by the lift.** A session explicitly put into the read-only state by the host keeps
  `editing === false`, so `applyEditingHost` still writes `contenteditable="false"` — recovery does not silently
  re-authorize a read-only session.
* **Origin still decides.** The lift is gated on `suspensionOrigin === 'projection'`, so a host-origin suspension
  (`setEditing(false)`) is never implicitly lifted by automatic recovery.
* **Snapshot identity and history activation are untouched.** The recovery still re-projects from `this.snapshot`;
  `historyActive` is not written by this path.
* **Availability reflects the outcome.** `notifyHistory()` is published on the render-failure path, on the paint-failure
  path and after a successful recovery, so the toolbar control re-reads the state rather than the state it had when the
  gesture began.

The accepted explicit `setEditing(true)` correction is preserved unchanged, and the finding is **not** resolved by
touching the attribute on an already observed projection.

### 2.3 How the automatic path is actually reached

`recoverProjection()` is private, and the editing host's own `recoverMutation()` cannot drive it while suspended
(`onBeforeInput` gates on `isEditing()` first). The deterministic route is the coordinate authority: a native mutation of
the **displayed** root followed by a selection change makes `selection.capture()` refuse with `projectionStale`, and that
refusal is the only caller of `recoverProjection()` (`browser/src/selection.ts`). The regression cases therefore drive
recovery through `mutateAndCapture()` — a native text mutation of the displayed root plus a `selectionchange` event —
and never substitute an explicit `setEditing(true)` call.

One fixture subtlety is worth recording because it is easy to get wrong: an injected painter must **place the root and
then throw**. A painter that throws without placing leaves the caret's node stamped by a superseded projection, and the
next capture is refused as `staleNode` — which does **not** trigger recovery. Placing-then-throwing keeps the in-force
projection displayed, so the next capture is `projectionStale` and recovery runs.

---

## 3. F-C02 — history shortcut event ownership

### 3.1 The defect, stated precisely

`onKeyDown()` splits history keydowns into a supported rung and an unsupported rung. The ownership gate lived inside
`runHistoryIntent()`, i.e. only on the supported rung. The unsupported rung acted first:

```
if (intent.support !== supported) {
  counters.historyRefusals += 1;
  refuseHistory('historyUnsupported', …);   // publishes to the observer
  event.preventDefault();                   // cancels someone else's keystroke
  return;
}
```

So `Alt+Ctrl+Z` aimed at a foreign control, or at a **second editor's** root, produced this editor's history-intent
diagnosis, this editor's observer publication and a cancelled event. Foreign events were not supposed to be this editor's
business at all.

### 3.2 The correction

The ownership gate is hoisted to the top of the history branch, so it precedes either rung:

```
if (intent.owner === INTENT_OWNER.history) {
  if (this.context.nodeOwnership(event.target) === 'foreign') {
	this.counters.ownershipRefusals += 1;
	return;
  }
  if (intent.support !== supported) { … refuse … }
  this.runIntent(intent);
  return;
}
```

* Owned supported shortcuts still dispatch through the session's own history authority.
* Owned unsupported shortcuts are still cancelled and diagnosed exactly as before.
* Foreign supported **and** unsupported shortcuts are untouched: no history operation is dispatched, no history-intent
  refusal is produced, no other editor's history is modified, and the event is not cancelled.
* The composition protections and the duplicate-event ledger are unchanged, and the gate inside `runHistoryIntent()` is
  retained as defence in depth rather than removed.

The counter semantics move with the gate: a foreign unsupported shortcut previously produced
`historyRefusals + 1` plus an observer publication, and now produces `ownershipRefusals + 1` alone. The existing
foreign-**supported** case (intent test at the WE-M1.5-C head) already expected `ownershipRefusals: 1, historyRefusals: 0`,
so the bump merely relocates — no inherited assertion was weakened.

---

## 4. Regression coverage added

### 4.1 `browser/tests/m15-c-r1-recovery.test.ts` — six cases, V-CR1-01…V-CR1-06

| ID | Case | What it pins |
|---|---|---|
| **V-CR1-01** | Successful automatic recovery from a projection-origin suspension | The session is authorized, the suspension is gone, and the **displayed** root carries `contenteditable="true"` — the attribute is established before the observer is attached. |
| **V-CR1-02** | Agreement between the four reads | `isEditing()`, `isEditingSuspended()`, the displayed `contenteditable` and `historyAvailability()` are consistent at the suspension, at the failed attempt and after recovery, with the availability observer's publications recorded at each step. |
| **V-CR1-03** | Ordinary editing and history restoration after recovery | A typed transaction and an undo both succeed through the recovered host, and the availability read reports the restored group. |
| **V-CR1-04** | Repeated failed automatic recovery, then success | Two refused attempts leave the session suspended and the displayed root non-editable; the third succeeds and everything agrees. |
| **V-CR1-05** | Host-origin suspension and explicit read-only are preserved | Automatic recovery leaves a `setEditing(false)` session suspended with the host-origin reason, and leaves an explicitly disabled session reporting `editing is disabled for this session`. |
| **V-CR1-06** | Projection observer integrity after recovery | The recovered generation survives, the observer is attached to the displayed root, and the editing-attribute transition introduces no unexpected projection mutation. |

### 4.2 `browser/tests/m15-c-history-intents.test.ts` — four cases, V-CR1-07…V-CR1-10

The rig gains a per-node ownership answer (`ownedRoot`) so a second `EditingHost` can coexist in one document, and
`afterEach` now disposes **every** attached host so a second editor cannot leak into a later case.

| ID | Case | What it pins |
|---|---|---|
| **V-CR1-07** | Foreign unsupported shortcut | `Alt+Ctrl+Z` on a foreign control produces `ownershipRefusals + 1` only — no history refusal, no observer publication, no `preventDefault()`. |
| **V-CR1-08** | Foreign supported shortcut | `Ctrl+Z` on a foreign control is untouched (the inherited expectation is preserved). |
| **V-CR1-09** | Another editor's root | A shortcut dispatched on the **other** editor's root does not dispatch this editor's history operation and does not modify this editor's history. |
| **V-CR1-10** | Owned shortcuts on both rungs | An owned `Ctrl+Z` still runs, and an owned `Alt+Ctrl+Z` is still cancelled and diagnosed. |

---

## 5. The new cases fail against the pre-correction code

Both fixes were proved by reverting the source file alone (`git stash push -- <file>`, re-run, `git stash pop`):

| Reverted file | Result |
|---|---|
| `browser/src/session.ts` | **4 of the 6** recovery cases fail — `expected null to be 'true'` on the displayed root's `contenteditable`, i.e. the exact symptom F-C01 describes. |
| `browser/src/editing.ts` | **2 of the 15** intent cases fail — the foreign unsupported shortcut and the other editor's root. The foreign **supported** case passes pre-correction, as expected: it is a preservation case, not a new defect. |

---

## 6. The inherited browser case that failed while the Chromium gate was re-run

Re-running `npm run test:playground` at the delivered head failed **`e2e/playground/history.spec.ts:633`** — WP4 case 12,
"a history shortcut outside the owning editor is left alone" — three times in a row: twice inside the full suite (247/249
and 248/249, alongside the known load-sensitive R1 case) and once in a quiet 21-test run (32 s) where every other case
finished in 1–5 s. The finding is in the **wait**, not in the page.

**Diagnosis.** The case presses the toolbar Undo control with a real pointer and then waits for the envelope that press
publishes as `awaitKind(page, await reportText(page), 'history')` — the baseline is read **after** the click. `awaitKind`
treats "the slot still holds the baseline" as no evidence, so when the press's own envelope lands in the same tick the click
returns, the baseline *is* that envelope and the wait can never be satisfied: the poll returns `''` for the whole 20 s budget.
An instrumented run of the same gestures showed the page behaving correctly throughout —

| Observation | Value |
|---|---|
| Buttons immediately after the press | `undo: false, redo: true` — the restoration ran and the availability read followed it |
| Report slot immediately after the press | still the previous `export` envelope, byte-identical to the baseline |
| Report slot 2 s later | `{"kind":"history","history":{"ok":true,"direction":"undo","status":"restored",…"canonicalAdvanced":true,"selectionStatus":"restored"}}` |

so the envelope is published and the document is restored; only the wait's baseline was taken too late. Case 12 was the **only**
place in the whole browser suite that baselined a wait after the action: `pressHistory()` (line 108) and the two real
formatting presses (lines 432 and 548) all read the slot before pressing.

**Correction.** Case 12 now baselines before the press, matching the pattern the rest of the suite already uses. Nothing else
changed: the awaited top-level `kind` is still `history`, the canonical assertion is still the exported document restored to
`['plain']`, the foreign-keystroke assertions that follow are untouched, and the 20 s budget is untouched.

**The corrected wait still bites.** Awaiting a different kind (`format`) at that same line fails with
`Expected: "format" / Received: "history"` — the poll reads the press's own envelope, so the case is live rather than vacuous.

| Run | Result |
|---|---|
| History group before the correction | 20 passed, **1 failed** — `history.spec.ts:633`, `Expected: "history" / Received: ""`, 21.0 s |
| History group after the correction | **21 passed** (32 s), case 12 back to 1.9 s |
| Full Chromium suite after the correction | **249 passed** (5.1 m), case 12 `ok` at 6.9 s under four-worker contention |

---

## 7. Verification gates at the delivered head

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | exit **0** |
| Unit / layer suites | `npm run test:unit` | **128 files / 3 177 cases passed** (was 127 / 3 167: +1 file, +10 cases) |
| Real-Chromium Playground | `npm run test:playground` | **249 passed** — all 16 `history.spec.ts` workflows `ok`, after the wait-ordering correction in §6 (the earlier run of this same suite reported 247/249 and 248/249 with case 12 failing on its own baseline) |
| .NET host | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed, 0 failed** |
| Production isolation | `npm run test:production-isolation` | exit **0**, every exclusion `ok`, engine asset reported unchanged |
| Linux CI | `WE-M1 toolchain verification` | see §8 |

No inherited assertion, admission policy or expectation was weakened to obtain these results; the only inherited
expectation touched is the counter relocation described in §3.2, and the only inherited *test* touched is the wait ordering
described in §6, which changes no expected value, no timeout and no admission policy.

---

## 8. Canonical engine isolation

No file under `WebEditor/EditorEngine/src/` was modified. The isolation gate was **re-run, not re-pinned**:

| Artifact | Identity |
|---|---|
| Canonical engine bundle | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-for-byte unchanged** from the identity recorded at the WE-M1.5-C head. |
| Shared browser artifact | **260 213 bytes** `6726fc2b7785c71daf4bf87c20437e3400df9b9c933bc04b384f0bd17d54475d` — **+192 bytes** over the WE-M1.5-C identity (**260 021 bytes** `bec3770a…`), which is the two ordering corrections. Development-only; never published in a default production publication. |
| Playground artifact | **57 332 bytes** `ca4637a153ab973202b108847879b6eabaf7189d40e41cf4e43bb2398999d065` — **unchanged**; the page bundles the browser layer by reference, so the correction reaches it through the browser artifact. |

---

## 9. Delivery record

| Item | Value |
|---|---|
| Reviewed HEAD | `967fe9ebee29607d4b8f696d83e5cf04c13259b4` |
| Implementation commit | `0e3c1397339f788c670090d508675ff55f543c89` — `browser/src/session.ts`, `browser/src/editing.ts`, `browser/tests/m15-c-history-intents.test.ts`, `browser/tests/m15-c-r1-recovery.test.ts` |
| Documentation commit | `e08b88836e712ef96e7f3915ada9e263a8303e6e` — this record plus the §23, §18, §16, ROADMAP and migration-log reconciliation. |
| Traceability commit | `7b32cb28c6b06d2ddb5a4b9412719788521231c3` — comment-only, tags the four F-C02 cases with **V-CR1-07…V-CR1-10**. |
| Verification-harness commit | `0a0e314f71a411e8b31204f79b961b7eb8d2124f` — `e2e/playground/history.spec.ts`, the §6 wait-ordering correction; no expected value, timeout or admission policy is touched. |
| Delivered HEAD | `944af27529a5be6a13b89a56bf9369b4a42396fa` — the documentation head that carries this record, which follows the verification-harness commit above. |
| Linux CI at the F-C01/F-C02 head | **run 198 (`52632026905`) green on the first attempt** at `7b32cb28c6b06d2ddb5a4b9412719788521231c3`, on `ubuntu-24.04` with Node pinned to **26** — the `engine` job green through strict typecheck, the engine build, fixture provenance, the Vitest unit suite including the 10 new cases, the Playwright smoke tests and the live Blazor interop test; the `host` job green through the .NET tests, the Playground browser integration tests, and Default-production isolation, which re-executes the pinned-engine gate on the runner. The documentation head's own run 197 (`52631952059`) is likewise green. |
| Linux CI at the delivered head | **run 200 (`52644604462`) green on the first attempt** at `944af27529a5be6a13b89a56bf9369b4a42396fa`, the head that carries the §6 wait-ordering correction. The `engine` job is green through strict typecheck, the engine build, fixture provenance, the Vitest unit suite including the 10 new cases, the Playwright smoke tests and the live Blazor interop test; the `host` job is green through the .NET tests, the **Playground browser integration tests — `249 passed (7.0 m)`**, which is case 12 passing on the runner after the correction — and Default-production isolation, which re-executes the pinned-engine gate on the runner and reports the engine asset published unchanged at **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`. |

No performance threshold and no machine-dependent figure was added to CI, and **no further CI transcription cycle is
initiated by this record.**

---

## 10. What this record does **not** claim

* **No architectural acceptance.** WE-M1.5-C-R1 is submitted for the architect's review of this head; the acceptance of
  WE-M1.5-C remains conditional on that review.
* **No product-owner manual acceptance.** The manual Undo/Redo checklist delivered with WE-M1.5-C has to be re-run against
  this head, in particular the two points this correction touches: Undo/Redo immediately after a projection recovery, and
  Undo/Redo shortcuts aimed at controls outside the editor.
* **No WE-M1.5-D work.** Performance and retention verification remains WE-M1.5-D and is not started here.
* **Deferred items unchanged:** TD-72, TD-73 and TD-74 are untouched.
