# WE-M1.5-C — Keyboard and toolbar integration: completion record

**Directive:** WE-M1.5-C — Keyboard and Toolbar Integration, five work packages **WP0–WP4**, conditionally authorized on the
closure of the final point of the **WE-M1.5-B-R1** recovery lifecycle and delivered inside this one checkpoint.
**Baseline:** `a043dc8d7d8014180fb09cea5cb2207e50b1d892` — the **WE-M1.5-B-R1 final consistency closure head**. The directive
is explicit that this is a user-facing integration of the **accepted** history engine: no engine redesign, no inverse or
hybrid history, no persistent history, no DJSON schema change, no IME change, no unrelated toolbar redesign, and no
incremental projection optimization. Full performance and retention verification remains **WE-M1.5-D**.
**Date:** 2026-12-29
**Status:** implemented and verified locally, including real-Chromium verification of all sixteen named workflows against the
served Playground; **submitted for architectural review, with acceptance not claimed by this record.**

---

## 1. What this checkpoint is

WE-M1.5-B-R1 made the session own a history and made it refuse to lie about one. What a person could actually *do* to it was
still nothing: the engine had branches, the session had `undo()` and `redo()`, and no gesture and no control reached them.
This checkpoint puts the affordance in place, and it first closes the one lifecycle point the previous checkpoint left open —
the moment a recovery of a suspended projection **fails**.

| WP | What was actually true before | What this checkpoint does |
|---|---|---|
| **WP0** — recovery-state closure | `setEditing(true)` cleared `editingSuspended` **before** trying to rebuild the projection, so a refused reconstruction left a session reporting an editable host behind a surface this layer had stopped presenting. | Enabling the host is a recovery *attempt*: the suspension is lifted only after the replacement projection is built, a failed attempt retires the displayed editing attribute, and the origin of the suspension decides whether automatic recovery may lift it at all. |
| **WP1** — undo/redo intents | The keydown row and the `historyUndo`/`historyRedo` rows were owned by `history` and **refused**; a history gesture inside the editor was diagnosed, not routed. | The same rows are now **supported** and route to the session's own `undo`/`redo`, cancelled inside the editing context, one dispatch per gesture, foreign events untouched. |
| **WP2** — toolbar | The Playground toolbar carried two always-disabled "Future" placeholders with no command. | Undo and Redo are real controls, together near the beginning of the existing toolbar, driving the same two session operations the shortcuts do. |
| **WP3** — availability | The session reported a `HistorySummary`; nothing consumed it, and no layer could answer "would this session restore right now?". | `historyAvailability()` answers it as one read, and the host writes its two controls from that read on every occasion the directive lists. |
| **WP4** — verification | The inherited suites proved the engine and the session, never the affordance. | **16** real-Chromium workflows over the served Playground, **11** browser-layer intent cases, and **3** new C03 regression cases. |

**WP0 is not a separate checkpoint.** The directive authorizes it as the closure condition for this one and asks that its
evidence be submitted **with** this delivery for final architectural acceptance of **WE-M1.5-B-R1**. It is recorded here at
§2 and in the contract as rule **H-84**.

| Area | Shape |
|---|---|
| History engine | **unchanged** — no file under `WebEditor/EditorEngine/src/` was modified; the published bundle is **byte-identical** and the isolation gate is re-run, not re-pinned. |
| Session integration | **extended** — `browser/src/session.ts` carries the recovery closure, the availability read and the observer; `browser/src/editing.ts` and `browser/src/intents.ts` carry the intent. |
| Playground host | **extended** — `playground/src/host.ts` and `playground/src/index.ts` bind the two controls and project one history outcome into a bounded record. |
| Blazor page | **extended** — `Components/PlaygroundPanel.razor` carries the two controls in place of the placeholders. |
| Transaction architecture, DJSON schema, IME, retention policy | **unchanged**. |

---

## 2. WP0 — the final recovery-state closure

### 2.1 The defect, stated precisely

`suspendEditing()` enters the safe state: it terminates any composition, clears the published selection, releases the
coordinate authority, re-projects, and takes the editing attribute off the root the page is still showing. `setEditing(true)`
was supposed to be the way back out of it — and it did the way back **in the wrong order**:

```
this.editing = true;
this.editingSuspended = false;   // ← before the projection is rebuilt
…
const outcome = this.renderer.render(this.snapshot);
if (outcome === null || !outcome.ok) { … return false; }
```

A session whose projection allowance was still insufficient therefore reported `editing: true`, `editingSuspended: false` and
an **editable** DOM behind a projection this layer had already declared untrustworthy — the exact posture C03 was closed to
prevent, re-opened by the recovery path. The boolean `projectionSuspension` could not express the other half either: it said
*how the session got in* the state but not *who may take it out*, so an automatic recovery could overrule a host that had
deliberately suspended editing.

### 2.2 The correction

* **Origin, not a flag.** `SuspensionOrigin = 'projection' | 'host'` replaces `projectionSuspension`. `suspendEditing(reason,
  origin = 'host')` records the origin **once** — the early return for an already-suspended session means a nested
  projection-fault suspension cannot rewrite a host's origin into a liftable one.
* **A recovery attempt is not a recovery.** `setEditingLocked(true)` sets `editing = true` and nothing else. The suspension is
  lifted **after** `renderer.render()` has actually produced a replacement projection, and before `applyEditingHost` writes the
  attribute — that ordering is forced by the projection observer, which watches the published root *including its own
  attributes*, so an attribute write after `bridge.attach()` would be recorded as an unexpected native change and invalidate
  the very generation the session is about to dispatch against.
* **A failed attempt leaves the session where it was.** When the reconstruction is refused **while suspended**, the displayed
  surface is withdrawn from editing through `retireDisplayedEditing()` and the call returns `false`; when the session was
  *not* suspended, a refused render leaves the previous projection in force exactly as it was and nothing is retired.
* **A painter that throws is a recovery that did not happen.** The `paintProjection` failure branch re-enters the safe state
  with `suspendEditing('the projection painter failed', 'projection')` and retires the freshly painted surface as well,
  because `suspendEditing` builds its own replacement and may not be able to present that either.
* **Automatic recovery lifts only what this layer established.** `recoverProjection()` — the path a composition commit and
  the dispatcher use — lifts the suspension only when `suspensionOrigin === 'projection'`. `setEditing(true)` is the host's
  **own** authorization act, so it lifts a suspension of either origin; that asymmetry is deliberate and is pinned by a case
  (see §8).
* **Success synchronizes four things at once:** session editing authorization, the actual editability of the displayed DOM
  (`applyEditingHost` on the new root), coordinate authority (`selection.requalifyForProjection()`), and history activation
  (untouched — recovery re-renders the snapshot this session holds and never rewinds the history). The accepted canonical
  document and both history branches stand across the whole sequence; no edit is re-run and no activation is moved.

### 2.3 Regression evidence

`browser/tests/m15-b-r1-consistency.test.ts` — the **C03** group grows from **2** cases to **5**, and the directive's named
extension is the first of the three new ones:

| New case | What it pins |
|---|---|
| *A recovery this session cannot project leaves it suspended and the displayed DOM non-editable* | The recovery is attempted **while the projection allowance is still insufficient** — the mark that split the run is still there, so the reconstruction is genuinely refused. Session state and **actual DOM editability** are both asserted, and the restoration stays refused for the state the session is really in. |
| *Recovery after repeated failed attempts re-synchronizes the session and the history still restores* | Failed attempts are idempotent and leave nothing half-applied; the successful attempt re-synchronizes authorization, DOM editability and coordinate authority; **undo and redo then both work**, in both directions, over the branches that survived the whole sequence. |
| *A suspension the host established is not lifted by this layer's own projection recovery* | `recoverProjection()` against a host-origin suspension leaves the session suspended and the surface non-editable — the directive's "do not override unrelated host-established suspension". |

The fault is still injected at the boundary that produces it: a tightened `maxProjectedNodes` against a real mark that splits
a run, with the genuine history result behind it. Nothing is faked at the history seam.

---

## 3. WP1 — undo and redo as editor-owned intents

### 3.1 The intent table changes, its owner does not

`intents.ts` keeps the `history` owner for both the keydown row and the `historyUndo`/`historyRedo` `beforeinput` rows —
which is what already kept the editing and navigation handlers from ever claiming a history gesture — and changes their
**support** from `refused` to `supported`:

| Gesture | Direction | Notes |
|---|---|---|
| Ctrl+Z | undo | The platform modifier opens the family, so no platform branch exists in this layer. |
| Ctrl+Y | redo | Redo with or without Shift. |
| Ctrl+Shift+Z | redo | The one place the table reads `shiftKey`: Shift changes *which* gesture the key carries, so Ctrl+Shift+Z is never read as a modified undo. |
| Command+Z / Command+Shift+Z | undo / redo | Same rows, macOS `metaKey`; the unit case asserts both directions with no platform branch. |
| Alt + any of them | owned, **refused** | Composition-adjacent, matching the navigation family's answer for the same modifier: cancelled and diagnosed, never dispatched. |
| Bare `z` / `y` with no platform modifier | not a history key | Ordinary typing. |

The `beforeinput` rows stay **secondary** for the gesture: `keydown` is the primary authority. A history `beforeinput` that
arrives with **no editor-owned intent behind it at this generation** is cancelled and counted as a native-history refusal
(`historyRefusals`, `refused`, published as `historyUnsupported`) rather than dispatched — which is what keeps the browser's
own document history from ever mutating the projection (contract §3.8 / AD-P07, as amended by H-80).

### 3.2 One route, one dispatch

`EditingHost.runHistoryIntent(gesture, event)` is the whole keyboard path, and it goes through one seam into the session:

```
historyRestore: (direction) => direction === 'redo' ? this.redo() : this.undo(),
```

* **The gate first, and only one gate.** `nodeOwnership(event.target) === 'foreign'` returns before anything else happens —
  no cancel, no counter other than `ownershipRefusals`, no session call. A history key aimed at another control or another
  editor instance still works the way the browser says it should (WP1, and e2e case 12).
* **No caret is resolved.** A restoration does not act at the caret, and requiring a resolved caret would refuse an undo whose
  stored selection this restoration exists to put back.
* **Cancel before restore.** `preventDefault()` runs before the session is asked, so the native document-history mutation
  never reaches the projection.
* **The authorization ladder is not bypassed.** `session.undo()`/`redo()` walk the same rungs every other caller walks —
  disposal, no document in force, editing off, projection suspension, in-flight composition, history fault — and the
  composition and authorization gates are evaluated before the history branch, so a restoration cannot be smuggled in.
* **Duplicate suppression is reported, not silent.** `recordSlot(gesture, outcome)` writes the bounded generation-qualified
  slot, so the `beforeinput`/`input` pair the browser fires after this keydown recognizes itself as a duplicate of an
  intent already dispatched: `duplicatesSuppressed` increments and the published verdict is `reentrant`. An orphan history
  event is refused instead. The new counter `historyIntents` distinguishes *an intent this layer ran* from *a native event
  this layer refused*.

### 3.3 What stays untouched

Unrelated keyboard events outside the owning editor; the composition lifecycle (an active composition owns the keyboard, so a
history key cannot reach the session at all — unit case 9); the editing-off posture (a history gesture while editing is locked
is left to the browser — unit case 11); and every navigation, editing and clipboard row in the intent table.

---

## 4. WP2 — the Playground toolbar

`Components/PlaygroundPanel.razor` replaces the two always-disabled "Future" placeholders P.3 used to close the toolbar with
two real controls, in a **`History` group placed first**, ahead of the `Basic` formatting group:

| Attribute | Value |
|---|---|
| `id` | `we-playground-undo`, `we-playground-redo` — the ids the browser layer binds by. |
| `data-role` | `playground-history` on both, so the layout gate can find the pair without naming them. |
| `data-command` | `undo`, `redo` — the same command vocabulary the rest of the toolbar uses. |
| `title` | `Undo the last edit (Ctrl+Z, or Command+Z on macOS)` / `Redo the last undone edit (Ctrl+Y or Ctrl+Shift+Z, or Command+Shift+Z on macOS)` — the tooltip states the shortcuts the build actually accepts. |
| `aria-label` | `Undo`, `Redo`. |
| Glyph | `&#x21BA;` (U+21BA counterclockwise arrow) and `&#x21BB;` (U+21BB clockwise arrow). |
| `@onclick` | `UndoAsync` / `RedoAsync`, which call `RunAsync("undo" \| "redo", null)` — the existing command path, so a press captures the command target, keeps editor focus and releases the target exactly as every other toolbar control does. |

The CSS rule that styled the placeholders becomes `.we-playground-history[disabled]`, and the group follows the existing
layout and styling. **No separate history panel is introduced.** The Razor carries **no** `disabled` attribute binding for
these two controls: the browser layer writes `disabled` from the session's read, and a Blazor re-render after a command would
otherwise put back an attribute the session had just taken away.

Both buttons call `host.undo()` / `host.redo()`, which are thin projections of `session.undo()` / `session.redo()` — the
identical operations the keyboard path reaches through `historyRestore`. There is no second path and no second stack.

---

## 5. WP3 — availability and state synchronization

### 5.1 The session's read

```
historyAvailability(): { disposed, historyAvailable, authorized, undoGroups, redoGroups, undo, redo, reason }
```

The two halves are read separately because they answer different questions and a control has to tell them apart:
`historyAvailable` is the branch's own trustworthiness (no fault, an activation for a state to restore, session alive), and
`authorized` is the same ladder `restore` walks before it consults the engine (document in force, editing on, not suspended,
no composition in flight). `undo`/`redo` are both halves **and** a non-zero group count. That distinction is what keeps
"nothing to undo" separate from "undo is not available to this session right now", and `reason` names which of the seven
refusals stands.

### 5.2 The occasions

`setHistoryObserver()` registers the host's writer; `notifyHistory()` is called at every occasion the directive lists —
a successful transaction, an undo or a redo, a new document established, a document replaced, a history truncation, a
history-recording fault, an editing-authorization change in either direction, a projection failure, a projection recovery
(**every** return path, including the two failure paths), a composition start or end, `suspendEditing`, and `dispose()`.

### 5.3 The host's write

`bindHistoryControls()` finds the two buttons by id, registers the observer and publishes the current availability once.
`applyHistoryAvailability()` writes **`disabled` and nothing else** — a control the session would refuse behind is disabled
rather than left to report a refusal after a press, which makes the button's state the same answer the shortcut would give.
`historyOutcome()` projects one `HistoryOutcome` into the bounded `HistoryReport` the page reads, carrying `status`, `code`,
`engineCode`, `canonicalAdvanced`, `selectionStatus`, `projectionFailed`, the group and entry counts, the truncation flag,
both generations, and the availability read beside them — then fits it to the response budget like every other report.

**No no-entry, no-change or refused operation is reported as a successful restoration:** `ok` is the session's own verdict,
`status`/`code` name the refusal, and the control follows the answer rather than a group count it did not earn.

---

## 6. WP4 — verification

### 6.1 The sixteen real-Chromium workflows

`e2e/playground/history.spec.ts` — **16 cases** against the served Playground, one per directive item, each asserting the
exported **DJSON** as the canonical proof with the browser's own selection read only as supplementary evidence:

| # | Case | Directive item |
|---|---|---|
| 1 | *the toolbar Undo and Redo controls restore the document* | Toolbar Undo and Redo. |
| 2 | *the keyboard shortcuts restore the document, in both directions* | Keyboard Undo and Redo. |
| 3 | *continuous typing is one undo group* | One group per typing burst. |
| 4 | *a caret movement separates undo groups* | Caret movement as a group boundary. |
| 5 | *a formatting command is restored* | Formatting restoration. |
| 6 | *a paragraph split and a paragraph merge are both restored* | Structural restoration in both directions. |
| 7 | *a cut and a paste are both restored* | Clipboard restoration. |
| 8 | *a new edit invalidates the redo branch* | Redo invalidation. |
| 9 | *a restoration puts the caret, the selection and its direction back* | Caret, selection and affinity restoration. |
| 10 | *the controls are disabled exactly when the session would refuse* | Disabled-button state. |
| 11 | *a document replacement resets the history* | Replacement resetting history. |
| 12 | *a history shortcut outside the owning editor is left alone* | Shortcuts outside the editor. |
| 13 | *a duplicate history event does not run the intent twice* | Keyboard/beforeinput suppression. |
| 14 | *Undo and Redo stay refused while a composition is in flight* | Authorization during composition. |
| 15 | *a projection fault and a history fault both withdraw the restoration* | History fault and projection suspension. |
| 16 | *two sessions keep independent histories* | Two-session independence. |

Case 9 is the one that needs the browser's Range, not the DJSON: a **backward** drag (anchor at offset 3, focus at offset 0)
is followed by a bold command and a **toolbar Undo**, and the assertion is `selectionStatus: 'restored'` with the backward
range back on the page and the caret half at offset 2. Direction is a property of the browser's Range that an exported
document cannot show, and `selectionStatus: 'restored'` is published on the toolbar path, which is why the case presses the
button rather than Ctrl+Z.

### 6.2 The browser-layer evidence

* `browser/tests/m15-c-history-intents.test.ts` — **11 deterministic cases**: Ctrl+Z dispatch and cancellation; Ctrl+Y and
  Ctrl+Shift+Z as redo with Shift not read as a modified undo; the macOS Command equivalents with no platform branch; bare
  `z`/`y` staying ordinary typing; an Alt combination owned, cancelled and refused; a history key aimed at another control
  left completely untouched; the `beforeinput`/`input` pair behind one keydown not executing the intent twice; an orphan
  history `beforeinput` still refused; an active composition owning the keyboard; a refused restoration reported as refused
  rather than as a restoration; and a history gesture while editing is locked being left to the browser.
* `browser/tests/m15-b-r1-consistency.test.ts` — **15 cases** (the C03 group's three new ones at §2.3).
* `WebEditor.Tests/PlaygroundTests.cs` — `undo` and `redo` added to the pinned command-name set, and four assertions that the
  two controls carry `data-role="playground-history"`, the right `data-command` and the right ids.

### 6.3 The inherited evidence, re-executed at this head

| Evidence | Result |
|---|---|
| TypeScript unit suite | **127 files / 3 167 cases pass** — the closure head's **126 / 3 153** plus **11** in one new file and **3** in the C03 group. Every inherited WE-M1.4, WE-M1.4-P, WE-M1.5-B and WE-M1.5-B-R1 assertion passes **unmodified**. |
| Strict typecheck | exit **0**. |
| Chromium Playground suite | **249 cases pass** (the inherited **233** plus the **16** history cases), including the three native-boundary cases and the previously recorded load-flaky R1 F05 navigation case, which passed at **24.3 s** inside its 30 s allowance. |
| .NET host tests | **130 pass** with `-p:WebEditorDevTooling=true`. |
| Default-production isolation | re-run end to end, exit **0**: the Playground route, the browser artifact, the Playground artifact and the verification harness are neither published nor served (HTTP **404** on each), and the served engine asset is byte-identical to the pinned build. |

---

## 7. Artifact identities

| Artifact | Identity |
|---|---|
| Canonical engine bundle | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-for-byte unchanged**; no file under `WebEditor/EditorEngine/src/` was modified, so `tools/verify-production-isolation.mjs` was **re-run rather than re-pinned**. |
| Shared browser artifact | **260 021 bytes** `bec3770a66d7b921596d8305114c4e4d386e7d37746590ef454b0332a2594da7` — **+3 070 bytes** over the identity recorded at the WE-M1.5-B-R1 closure head (**256 951 bytes** `1ac16389…`). Development-only; never published in a default production publication. |
| Playground artifact | **57 332 bytes** `ca4637a153ab973202b108847879b6eabaf7189d40e41cf4e43bb2398999d065`, measured from the publication this head runs its Chromium suite against. No identity for this artifact was recorded in the log at an earlier head, so no delta is claimed. |
| Served-asset proof | the isolation gate reports the served engine asset identical to the build, and the Playground suite runs against the artifact this head publishes rather than a cached copy. |

---

## 8. Recorded deviations and decisions, not smoothed over

* **`setEditing(true)` lifts a suspension of either origin; `recoverProjection()` lifts only a `'projection'` one.** The
  directive's "do not override unrelated host-established suspension" is about this layer's **automatic** recovery overruling
  a host. `setEditing(true)` *is* the host speaking, so lifting is what it is for. The asymmetry is pinned by a case rather
  than left as an accident of two code paths.
* **Two inherited Playground cases were superseded, and both were restated positively rather than deleted.**
  `layout.spec.ts` pinned two always-disabled "Future" controls with no `data-command` and a label reading "not available" —
  the deliberate gap WP2 closes; the case now asserts the pair carries `undo`/`redo`, accessible names, tooltips naming both
  the Ctrl and the Command shortcuts, and that they start **disabled** with nothing in force to restore, and a new ordering
  assertion pins `['History', history, history, 'Basic']` as the toolbar's first four nodes. `editing.spec.ts` asserted
  `historyRefusals >= 2` for a `beforeinput` undo **and** a Ctrl+Z; WP1 made the editor's own gesture a dispatch, so the
  surviving half is now `historyRefusals: 1, historyIntents: 0` for the orphan native event plus `ownershipRefusals >= 2` for
  the keys aimed outside this projection.
* **The first draft of `history.spec.ts` had 15 cases, not 16.** WP4 item 9 was only incidentally covered by the shared
  selection helper. It was found while reconciling the documentation against the suite, and a dedicated case was added rather
  than the gap being described away.
* **The glyphs were wrong and were corrected after rendering them.** The first pair, U+21CC (⇌) and U+21CF (⇏), are a right
  double arrow and a "does not follow" mark — not undo/redo affordances. They are now U+21BA (↺) and U+21BB (↻). No test pins
  the glyph text, so the correction is recorded here rather than proved by an assertion.
* **`disabled` is written by the browser layer only.** A Blazor `disabled` binding would be re-applied on the next render of
  the component and silently re-enable a control the session had refused. This is a deliberate departure from how the other
  toolbar controls' state is carried.
* **The "Future" placeholder pair was removed rather than kept alongside the real controls.** Its only purpose was to pin
  the gap; leaving it would have put two dead buttons next to two live ones.
* **The load-flaky inherited case is still load-flaky.** R1 F05 passed in this sequential run at **24.3 s** against a **30 s**
  navigation timeout. It is recorded as harness contention under parallel workers against a single host, not silenced, not
  re-timed and not absorbed into this checkpoint's evidence.
* **No new status or code was published.** `historyUnsupported`, `reentrant`, `projectionFailed` and `historyRestored` were
  all already in `codes.ts`; `history.recordingFault` remains a browser-layer reason string from the R1 closure.
* **`historyAvailability` splits `historyAvailable` from `authorized`** rather than returning one boolean, because a control
  that cannot distinguish "no entry" from "not permitted" would be reporting a state the session did not earn.

---

## 9. Exclusions honoured

No history engine redesign and no file under `WebEditor/EditorEngine/src/`; no inverse or hybrid transaction history; no
persistent history; no DJSON schema change; no IME implementation change; no unrelated toolbar redesign; no incremental
projection optimization; no long-paragraph navigation correction; no deferred performance work. **TD-72, TD-73 and TD-74
remain open and unchanged** and `WE-TECHNICAL-DEBT.md` was **not edited**. Default-production isolation is preserved: the
Playground, its controls and the browser layer remain development-only surface. Full performance and retention verification
remains **WE-M1.5-D**.

---

## 10. Governance and reconciliation

| Document | Disposition |
|---|---|
| `milestones/WE-M1.5-C-Completion.md` | **new** — this record. |
| `milestones/WE-M1.5-HistoryContract.md` | **1.6 → 1.7** — §22 adds the seven rules this integration adds, **H-80…H-86**, with the recovery closure recorded as **H-84**. |
| `milestones/WE-M1.5-VerificationPlan.md` | **1.6 → 1.7** — §17 records the sixteen Chromium workflows as **V-C-01…V-C-16**, the eleven intent cases, the three C03 cases and the gate table. |
| `milestones/WE-M1.5-ImplementationPlan.md` | **1.6 → 1.7** — §15 records the criteria **AC-C-01…AC-C-06**, what changed and the decisions it made. |
| `ROADMAP.md` | **1.71 → 1.72** — WE-M1.5-C recorded as delivered and submitted for review. |
| `migration-log-v2.md` | **1.85 → 1.86** — the WE-M1.5-C entry appended; no earlier entry edited. |
| `WE-TECHNICAL-DEBT.md` | **not edited.** |

**Three pre-existing untracked scratch files under `WebEditor/EditorEngine/tools/`** (`probe-p43r1.mjs`, `probe-p43r1c.mjs`,
`probe-p43r1d.mjs`) are left exactly as found and are **not** part of this delivery.

---

## 11. Linux CI at the delivered head

**Linux CI run 195 (`52594719665`) is green on the first attempt at the delivered head `8b11051b32c04baad2fa5d405d34b619356d1495`**
on `ubuntu-24.04` with Node pinned to **26**: the `engine` job succeeds through strict typecheck, the engine build, fixture
provenance, the **Vitest unit suite including the 11 new intent cases**, the Playwright smoke tests and the live Blazor
interop test; the `host` job succeeds through the **.NET tests**, the **Playground browser integration tests including the
sixteen new workflows** — with the inherited load-flaky case (R1 F05) passing inside its 30 s allowance under the parallel
workers, which is what the local sequential run could not establish — and **Default-production isolation**, which re-executes
the pinned-engine gate on the runner.

No performance threshold and no machine-dependent figure was added to CI, and **no further CI transcription cycle is
initiated by the reconciliation commit below.**

---

## 12. Manual acceptance checklist for the product owner

Open the Playground (`/playground` on a development build) with a document in force and editing on.

1. **Find the controls.** Undo (↺) and Redo (↻) are the **first** pair in the toolbar, under the `History` group label,
   before the formatting buttons. Hover either one: the tooltip names the shortcuts.
2. **They start honest.** With nothing typed yet, both buttons are **disabled** — not clickable-and-refusing.
3. **Type a word, press Undo.** The whole word goes back as **one** step. Keep typing: it is still one group.
4. **Click in the text, then type, then Undo.** The click separated the groups, so only the text typed after it goes back.
5. **Press Redo.** The text comes back, with its formatting.
6. **Undo a format.** Select a word, press **Bold**, press Undo: the bold is gone. Press Redo: it is back, and the selection
   is back **in the same direction** you dragged it.
7. **Undo a split.** Press **Enter** in the middle of a paragraph, then Undo: one paragraph again. Then Redo: split again.
8. **Undo a paste and a cut.** Cut a range, paste it back, Undo twice: the document returns to where it was.
9. **Break the redo branch.** Undo, then type something new: Redo is now **disabled** and stays disabled.
10. **Try the keyboard.** Ctrl+Z undoes, Ctrl+Y and Ctrl+Shift+Z redo. On macOS, Command+Z and Command+Shift+Z do the same.
	Alt+Ctrl+Z does nothing at all.
11. **Try the keyboard outside the editor.** Click the page chrome or another control and press Ctrl+Z: the browser's own
	behaviour is untouched, and the Playground's document does not move.
12. **Watch the buttons during an IME composition.** Start a composition (an IME or a scripted one) and look at the buttons:
	both are disabled until the composition commits.
13. **Replace the document.** Open or paste a different document through the developer panel: both buttons go disabled, and
	the previous document's history is gone.
14. **Nothing double-fires.** One Ctrl+Z moves the document back exactly one group, never two.
15. **Two Playgrounds on one page** (developer build): undo in one leaves the other's document and buttons alone.
