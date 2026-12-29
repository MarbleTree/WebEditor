# WE-M1.5-B-R1 — Browser session integration closure: completion record

**Directive:** WE-M1.5-B-R1 — Browser Session Integration Closure, five work packages **WP1–WP5**, closing the four findings
the **WE-M1.5-B** architectural review raised, together with the **Final Consistency Closure** authorized against this
delivery, which closes the three residual **F04** items **C01–C03** inside the same checkpoint at §12.
**Baseline:** `1a804b37b5bed11607c2c42a109c8cd7e0c05f2e` — the **WE-M1.5-B delivery head**. The directive is explicit that
this is a focused browser integration correction: the accepted history engine is not redesigned, and no engine file moves.
The consistency closure is baselined at **`2f0df724ffa2b396eb919eb102d3369488540cd9`**, the head this record's own CI evidence
was written at, and is explicit that **F01, F02 and F03 are architecturally approved and were not reopened**.
**Date:** 2026-12-28
**Status:** implemented and verified locally, including real-Chromium verification of the native event boundaries; the
delivered head's Linux CI evidence is recorded at §11 below and the closure's at §12; **submitted for architectural
review, with acceptance not claimed by this record.**

---

## 1. What this checkpoint is

WE-M1.5-B made the session own a history and made the dispatcher keep it current. The review found four places where the
rule was true of the layer that wrote it and not yet true of the layer a user actually touches. Each is closed where it was
observed, not by adding a mechanism beside it.

| Finding | What was actually true before | What closes it |
|---|---|---|
| **F-B-01** — the native event boundary | A group closed when the **session's own probe** moved the caret. A real `keydown` or a real mouse selection reached the selection controller and stopped there. | The controller reports the boundary; the session closes the group. One predicate decides it for both paths. |
| **F-B-02** — history mutation authorization | `undo()` and `redo()` reached the history engine without passing the session's editing rules. | The same authorization ladder the dispatcher uses, in the same order, with `refused` and `unavailable` kept distinct. |
| **F-B-03** — selection restoration verification | A restoration could report a selection **preserved** without the page being asked, and wrote the native selection a second time after the adoption path had already proved it. | The adoption path's readback verdict is the answer; an unproven coordinate is reported **unavailable** and the published selection is cleared explicitly. |
| **F-B-04** — session consistency and failure handling | A host callback could dispatch inside an in-progress update; a throw out of the recording seam was swallowed; the projection-failure posture on restoration was asserted but not verified. | A reentrancy flag around both update sequences; a fault guard that withdraws the activation; the safe suspended state asserted in a case. |

| Area | Shape |
|---|---|
| History engine | **unchanged** — no file under `src/` was modified; the published engine bundle is **byte-identical**. |
| Transaction architecture | **unchanged** — the dispatcher's ladder, the `TransactionRequest` contract and the seven-stage measurement contract are untouched. |
| IME implementation | **unchanged** — the directive forbids it, and the composition refusal needed no change to composition itself. |
| Browser layer | **corrected** — `browser/src/selection.ts` gains the boundary seam; `browser/src/session.ts` carries the rest. |
| User interface | **unchanged** — no Undo/Redo toolbar control and no keyboard shortcut; those remain **WE-M1.5-C**. |

**The four findings had no identifiers in the repository.** The review's findings exist only as the directive's work packages,
so this record numbers them **F-B-01…F-B-04** in WP order and says so here rather than implying the review published that
numbering.

**F-B-04 was itself found to have three residual parts.** The architectural review of this delivery reported that the fault
guard, the reentrancy policy and the safe suspended state each existed as a mechanism but not yet as a lifecycle, and named
them **C01–C03**. They are closed inside this checkpoint rather than in a new one, at **§12**.

## 2. WP1 — the native event boundary

The selection controller is the only layer that receives a native `keydown` or a native `selectionchange`. The session is
the only layer that owns a history group. So the controller reports the boundary and the session closes the group — through
one seam, `SelectionContext.caretBoundary(kind)`, which is **optional** so a host that owns no history is unaffected.

| Interaction | Before | After |
|---|---|---|
| Real arrow key that moved the caret | navigated; the group stayed open | closes the group |
| Real mouse selection that moved the caret | captured; the group stayed open | closes the group |
| Probe-driven navigation | closed the group | closes the group, **through the same seam** |
| Self-generated or duplicated `selectionchange` | captured | interrupts nothing |
| Repeated unchanged capture | closed the group | interrupts nothing |
| Refused navigation, or a navigation that resolved to a boundary no-change result | closed the group in the probe path | interrupts nothing |

* **One predicate, not two rules.** `navigationMoved(outcome)` is `ok && navigationStatus === 'moved'`, and `captureAtBoundary()`
  answers whether a capture's endpoints actually differ. The keyboard path and the probe path both decide the boundary from
  those, which is what stops them drifting into two rules that can disagree about the same user gesture.
* **A capture that found the caret where it already was is not a movement.** That distinction is what separates a browser-authored
  caret change from the re-read of a write this controller already tokened. Without it, a host that re-asserts the same selection
  would shred a continuous typing group into single-entry groups.
* **Coalescing also requires caret continuity.** The grouping interval and the group kind say nothing about *where* the caret
  is — they would happily coalesce a typing burst at the start of a paragraph with one at the end of it. Before an entry joins
  a running group, this layer compares the caret the transaction acted on with the caret the previous applied transaction left,
  by structural location and offset. Snapshot identity is deliberately excluded: consecutive transactions name consecutive
  snapshots of one document, so it differs by construction and cannot be part of the comparison.
* **The backstop is independent of the notification.** A caret that moved somewhere else interrupts the group even on an
  interaction path that never reported a boundary, which keeps the rule from depending on every caller remembering to report.
* **The approved intervals and limits are preserved** — `maxGroupLength` 64 and `inactivityIntervalMs` 1 500 — and every
  keystroke still applies immediately; only its history representation is coalesced.

### The one inherited behaviour this closure had to preserve

The boundary seam **does not retire a toolbar command target**. The accepted layer leaves a retained target in place across a
keyboard navigation and lets it go stale by generation, which is what makes the next formatting request refuse through its
own code (**F-P3-07**). Retiring it from the shared seam turned a *stale* report into an *absent* one and broke the inherited
Chromium case `navigation.spec.ts` **44. navigation retires a retained toolbar command target rather than acting through it**
— observed as `toolbar.selection: "collapsed"` where the accepted suite requires `"unavailable"`. The probe path releases its
target where the accepted code always has, **beside** the boundary call rather than inside it. This is recorded because the
obvious-looking unification of the two paths was wrong, and the test that said so is inherited, not new.

## 3. WP2 — history mutation authorization

Undo and redo change the document, so they are editing operations and take the session's editing rules. `restore()` now runs
one ladder, in the order the accepted dispatcher's ladder runs:

| Rung | Outcome |
|---|---|
| Disposed | **refused**, `sessionDisposed` — the session's own disposition, without reaching a live history. |
| An update already in progress | **refused**, `reentrant` (WP4, placed here because it is an authorization fact about this session). |
| The history chain is broken | **unavailable**, `historyUnavailable`, naming the fault. |
| No document in force, or no activation | **unavailable**, `historyNoEntry`. |
| Editing disabled | **refused**, `editingDisabled`. |
| Editing suspended | **refused**, `projectionFailed` — the code the accepted dispatcher already uses for that state, not a new one. |
| A composition in flight | **refused**, `compositionActive`; the composition is left in flight. |
| Otherwise | allowed, subject to the engine's own availability. |

* **The order is not arbitrary.** A disposed session has no state to speak of; a session with no document has a history but
  nothing in force to restore, which is `unavailable` rather than a refusal; and only then does it matter whether the host
  currently allows edits at all.
* **`refused` and `unavailable` are different answers to different questions.** `refused` means this session would not perform
  the operation; `unavailable` means it would have, but there is nothing to restore. Reporting a disabled editor as having an
  empty history tells the host something it did not observe. WE-M1.5-B already kept an empty branch distinct from a native-undo
  refusal; R1 keeps the *authorization* answer distinct from both.
* **A refused operation preserves everything** — canonical state, selection, history activation and **both** branches — and
  the case asserts the caret, the snapshot identity and the projection rather than asserting that a rollback ran.
* **The IME implementation was not modified.** The rule needed is about what undo and redo do while a composition is in flight,
  and the existing `compositionRecord` is already the record the dispatcher checks.

## 4. WP3 — selection restoration verification

| Requirement | What the code does |
|---|---|
| Preserve the historical logical selection and affinity | Unchanged from B: the stored caret or range is adopted with its stored affinity. |
| Consume and report the native readback | `adopt()` already mapped both endpoints, wrote them and proved them; its verdict is now the **only** answer this layer reports. |
| Never report a stale selection as preserved | Where the write could not be proved, the outcome reports `selectionStatus: 'unavailable'` with code `selectionRestoreUnverified` and a diagnostic. The previous `adopted.ok ? 'restored' : 'preserved'` reported *preserved* for a coordinate the page had just been shown not to hold. |
| Clear unavailable selection state explicitly | The projection-failure path calls `selection.clearSelection()`. Reporting `unavailable` while the controller still published the previous selection would be a report this session could not honour. |
| Avoid duplicate native selection writes | The trailing `restoreAndVerifyNativeSelection()` after adoption was removed. A case counts **exactly one** native write and **one** readback per restoration. |
| Preserve focus ownership and cross-session isolation | Untouched by the correction, and asserted: a restoration in one session leaves the other session and its history untouched. |

**The restored caret is proved from the page, not from the session's own record.** One case reads the document's live selection
after a restoration, which is the only way to distinguish "this layer retained the right caret" from "the page shows it".

## 5. WP4 — session consistency and failure handling

| Consistency obligation | How it is held |
|---|---|
| Canonical snapshot and history activation synchronized | Both advance from the same operation that adopted the state, as in B; a broken chain **withdraws** the activation so the two cannot disagree about which state the history describes. |
| No nested or reentrant mutation while an update is incomplete | `sessionUpdating` wraps **both** update sequences — `dispatchTransaction` and the restoration — and a nested dispatch or undo/redo is refused with the code that names it. The flag is cleared by a `finally`, so a fault inside the commit sequence cannot leave the session permanently unable to edit. |
| Unexpected history-recording failures made explicit | A throw out of `recordTransaction` is not a typed answer the history gave — it is the chain broken at a point this layer cannot name, and the canonical state has already been adopted by the time the record is attempted. The session records the fault, withdraws the guard, clears the caret and group continuity, publishes a diagnostic, and reports the outcome with reason `history.recordingFault`. |
| Never silently continue with a desynchronized chain | With the guard withdrawn, every later record refuses through the accepted origin rule instead of splicing a gap, and every later restoration reports **unavailable** naming the fault. `HistorySummary.fault` keeps it readable for as long as the session lives. |
| Accepted forward edits preserved under retention pressure | Unchanged from B, and re-asserted: the edit applies, the newest state survives, and the chain stays fault-free. |
| The safe suspended state verified after a projection failure | A case serves a **real** oversized snapshot under a tightened `maxProjectedNodes` and asserts `projectionFailed`, `isEditingSuspended()`, `currentSelection() === null`, and an activation guard still valid enough to resume from. |

**No fabricated inverse transaction and no rollback mapping.** Where the engine adopted a state this layer then cannot project,
the canonical result stands and the session enters the safe non-editable state — the accepted post-adoption posture, now
*verified* rather than asserted.

### Reconciling the contract with that posture

`WE-M1.5-HistoryContract.md` **H-71** says a restoration that cannot complete leaves the session exactly as it was, and the
approved post-adoption posture says the opposite for a projection failure. Both are kept, because they govern different
failure points, and the contract now states the boundary explicitly at **§21.2**: up to and including the engine's decision
nothing is adopted, so H-71's guarantee is the strong one; **after** the engine adopted, the only remaining failure is this
layer's render, there is no inverse for an adoption the accepted layer already performed, and the approved posture applies with
the safe state verified. The code was not changed to match the document; the document was amended to state the rule the
accepted architecture already enforces.

## 6. WP5 — verification

### 6.1 Deterministic browser-layer regression

`browser/tests/m15-b-r1-session-history.test.ts` — **19 deterministic cases in four groups**, jsdom-backed, same harness shape
as the WE-M1.5-B suite: no engine module import, a test-local `ENGINE` literal, and every assertion through the session's
published records.

| Group | Cases | Covers |
|---|---|---|
| Native caret boundaries (WP1) | 5 | Real `keydown` arrow boundary producing two undo groups; a refused navigation changing nothing; a real `selectionchange` mouse boundary; self-generated and repeated unchanged events preserving coalescence; a caret discontinuity with no notification still refusing to coalesce. |
| History mutation authorization (WP2) | 6 | Refusal with editing disabled, with editing suspended, and during composition; **unavailable** with no document; disposition named on a disposed session; a refused restoration leaving caret, snapshot and projection. |
| Selection restoration verification (WP3) | 3 | A declined native write reported unavailable rather than preserved; exactly one native write and one readback per restoration; the restored caret proved from the page's own selection. |
| Session consistency and failure handling (WP4) | 5 | An unexpected recording fault reported and the guard withdrawn; a projection failure leaving the verified safe suspended state; reentrant dispatch, undo and redo refused with recovery; retention pressure preserving the forward edit and leaving the chain fault-free; cross-session isolation after a restoration. |

The directive's nine named cases map onto these without gaps: **(1)** typing → native arrow → typing, **(2)** typing → native
mouse selection → typing and **(3)** self-generated events preserving coalescence are the first group's first, third and fourth
cases; **(4)** and **(5)** are the second group's first two; **(6)** is the third group's first; **(7)** and **(8)** are the
fourth group's first two; and **(9)** is the fourth group's third.

**Faults are injected through published seams, not private state.** The history is an interface, so a delegating object literal
can fail its `recordTransaction`; a projection failure is served by a **real** oversized snapshot under a tightened
`maxProjectedNodes`, which the renderer refuses before it walks anything; and a native write failure is a page whose
`setBaseAndExtent` declines to establish the coordinate. Nothing in the suite reaches into a private field, and no case
depends on a timer.

### 6.2 Real Chromium verification of the native event boundaries

`e2e/playground/browser-history-boundary.spec.ts` — **3 cases in real Chromium**, against the artifact the Playground host
actually serves, with the module URLs discovered from the page's own resource timing rather than assumed. Each drives an
**independent** `EditorSession` staged beside the page's own session and interrupts it with `page.keyboard.press()` and a
real mouse drag:

| Case | What it pins |
|---|---|
| A real arrow key closes the open typing group | Chromium's own `keydown` reaches the session through the controller, closes the group, records nothing, and the next typed character opens a second group. |
| A real mouse drag closes the open typing group | A drag Chromium resolves into a `selectionchange` is a boundary, and the caret the session retained is the one the drag left. |
| A keystroke this layer refuses closes nothing | `PageDown` where there is nothing below the caret is refused, and the open group, the entry count and the caret are untouched. |

The Playground host exposes **no undo or redo command** — that is **WE-M1.5-C** — so the spec imports the served browser
artifact and reads `historySummary()` from its own session rather than driving a control that does not exist. The page's own
session owns the Playground caret and leaves this projection alone, so only the staged session's controller acts on the
keystroke; the boundary outcome itself is what demonstrates that.

## 7. Artifact identities

| Artifact | Identity |
|---|---|
| Canonical engine bundle | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-identical** to the WE-M1.5-B head. `tools/verify-production-isolation.mjs` was **not re-pinned**, because nothing it pins moved. |
| Shared browser artifact | **246 545 bytes** `048161baa0c31097651c58867309a923c05bf274dd7ec6ec4f38effb412ae11a` → **250 624 bytes** `a24abfa318f229a1dd3d941a0830cdac90adeb0545cb4ead0a8797f8d6aaa1d0` (**+4 079 bytes** for the boundary seam and the four corrections). Development-only; never published in a default production publication. |
| Playground artifact | unchanged — no file under `playground/src/` was modified. |
| Default-production isolation | re-run end to end: the Playground route, the browser artifact, the Playground artifact and the verification harness are neither published nor served, the development routes return HTTP **404**, and the served engine asset is byte-identical to the build. |

## 8. Recorded deviations and decisions, not smoothed over

* **The shared boundary seam deliberately does *not* unify command-target retirement.** See §2's closing subsection. The
  unification was tried, it broke an inherited Chromium case, and the accepted asymmetry — the probe path releases its target,
  the keyboard path lets a retained target go stale by generation — is what the delivered code preserves.
* **`history.recordingFault` is a browser-layer reason string, not a Playground code.** It appears on the dispatch outcome's
  `history` field and in `HistorySummary.fault`. No `codes.ts` entry was added: every status and code this layer reports was
  already published.
* **The suspended state reports `projectionFailed`, not `editingDisabled`.** The accepted dispatcher already maps a suspended
  session to that code, and a history refusal naming a different one for the same state would be a second vocabulary.
* **`'cleared'` is effectively unreachable at this layer for a restored before-selection**, and the suite does not assert it:
  undo of the first transaction reports `restored`, because the caret captured when that transaction ran is stored as its
  before-selection. The explicit-clear requirement is exercised where it is reachable — the projection-failure path.
* **Two sessions cannot both type on one page.** Native selection is document-wide, so staging a second session retires the
  first session's owned caret. The isolation cases are therefore written one-sided, which is the property that matters.
* **No `browser/src/history.ts` was created**, and no engine runtime value crosses into the browser layer: the history types
  stay type-only imports and statuses and codes stay string literals, exactly as WE-M1.5-B left them.
* **The four review findings had no identifiers in the repository**, so this record's **F-B-01…F-B-04** are its own numbering
  in WP order, stated as such at §1.
* **One inherited Playground case is load-flaky under parallel workers.** In a full **233**-case run on seven workers against a
  single host, `playground.spec.ts` **"navigating away and back leaves one host, one root and one projection (R1 F05)"** exceeded
  its 30 s navigation timeout once, with the host log showing multi-second HTTP request failures under the contention. The case
  passes in isolation and in the re-run, and it is recorded as harness contention rather than silenced, retried or re-timed.

## 9. Exclusions honoured

No Undo/Redo toolbar button, keyboard shortcut or menu item. No hybrid or inverse-transaction history. No persistent or
collaborative history. No DJSON schema change. No IME correction (**TD-72** unchanged). No deferred performance optimization
(**TD-73** unchanged). No long-paragraph navigation correction (**TD-74** unchanged). **No file under `src/` (engine),
`src/history/`, `playground/src/` or `wwwroot/` was modified**, and no engine module was touched at all — which is why the
pinned engine identity did not move.

## 10. Governance and reconciliation

| Document | Disposition |
|---|---|
| `milestones/WE-M1.5-B-R1-Completion.md` | **created** — this record. |
| `milestones/WE-M1.5-HistoryContract.md` | **1.4 → 1.5** — §21 adds the session-side rules **H-72…H-75** and reconciles **H-71** with the approved post-adoption projection-failure posture at §21.2. |
| `milestones/WE-M1.5-VerificationPlan.md` | **1.4 → 1.5** — §15 records the 19 deterministic cases, the 3 real-Chromium cases, the gate table and the artifact identities. |
| `milestones/WE-M1.5-ImplementationPlan.md` | **1.4 → 1.5** — §13 records the closure's criteria **AC-B-R1-1…AC-B-R1-6**, what changed, and the decisions it made and refused. |
| `ROADMAP.md` | **1.69 → 1.70** — WE-M1.5-B recorded with its closure delivered and submitted for review. |
| `migration-log-v2.md` | **1.83 → 1.84** — the WE-M1.5-B-R1 entry appended and the status chain extended; the header had lagged at **1.82** while the chain already reached **1.83** with the WE-M1.5-B entry, and this delivery restores the header to the chain's current figure. No earlier entry is edited. |
| `WE-TECHNICAL-DEBT.md` | **not edited.** TD-72, TD-73 and TD-74 remain open and unchanged. |

**The figures in that table are this record's own at the R1 delivery.** The consistency closure authorized against it
reconciles the same documents again, and its dispositions are recorded at **§12.7** rather than by rewriting the table above.

**Checkpoint sequence after this delivery:** CP0 Complete, **A Delivered and formally accepted**, **A-R1 Authorized including
its final closure, and formally accepted**, **B Delivered with its closure delivered, both submitted for architectural
review**, **C keyboard and toolbar integration Pending**, **D final verification and performance Pending**, **hybrid history
Deferred**. **WE-M1.5-R1 remains reserved and unallocated; WE-M1.6 and M2 remain unauthorized.**

## 11. Linux CI at the delivered head

The implementation head **`f27fc9e7156ad8048d91e379e4561aabf67b2815`** is green on the `we-m1-toolchain` workflow, **run 191
(`52388689109`)**, on `ubuntu-24.04` with Node pinned to **26**, on the **first attempt**:

| Job | Steps | Window |
|---|---|---|
| `engine` | **success** — `npm ci`, strict typecheck, engine build, upstream fixture provenance, **Vitest unit tests** (the 125 files / 3 141 cases including the 19 new ones), Chromium install, Playwright browser smoke tests, live Blazor host interop. | 21:24:33 → 21:26:12 |
| `host` | **success** — engine and development artifact publication, .NET restore/build/publish, **.NET tests**, **Playground browser integration tests** (the 233-case suite including the three new boundary cases) and **Default-production isolation**, which therefore re-executes the pinned-engine gate on the runner rather than inheriting it. | 21:26:14 → 21:34:51 |

No step failed, no step was retried, and the failure-diagnostics upload step is **skipped** because there was nothing to upload. The
documentation head's own run is confirmed green **out-of-band** per the established convention, and **no further CI transcription
cycle is initiated**.

**Delivery stops here for architectural review.**

---

## 12. The F04 consistency closure (C01–C03)

**Directive:** WE-M1.5-B-R1 — Final Consistency Closure. **Baseline:** `2f0df724ffa2b396eb919eb102d3369488540cd9`. **No new
architectural checkpoint** — this section is the closure, and it stays inside WE-M1.5-B-R1.

R1 made the fault guard, the reentrancy flag and the safe suspended state exist. The review found that each of the three was
still a *mechanism* rather than a *lifecycle*: a chain this layer could not extend still offered its branches; the reentrancy
policy stopped at the two update sequences it happened to wrap; and the session reported a safe state on a surface the user
could still type into. The only implementation file this closure changed is **`browser/src/session.ts`**.

### 12.1 C01 — the history fault becomes a lifecycle

| Obligation | How it is held |
|---|---|
| A typed recording refusal after an applied transaction is a consistency fault, not only a thrown exception | `recordHistory` classifies the *answer*. The accepted engine's ordinary non-recording answers (`no-change`, `not-applied`) and its approved unretainable entry (`history.entryOversized`) are ordinary; any other refusal of a transaction this layer already applied sets `historyFault`. A throw out of the seam remains a fault too, as R1 left it. |
| The invalid activation is withdrawn | The fault clears `historyActivation` along with the caret and group continuity that would otherwise keep coalescing onto a chain that no longer describes the canonical state. |
| Undo and redo against an outdated chain are prevented | The authorization ladder reports them **unavailable** — `historyUnavailable`, naming the fault — rather than `refused`: the operation is not disallowed, it is impossible. `HistorySummary.available` is now a published field that reports the actual fault state. |
| The already accepted canonical edit is preserved | The fault is raised *after* the state was adopted, and no inverse is fabricated. The case pins the text and the snapshot generation across the refused undo and redo. |
| The broken seam is not asked again | While a fault stands, `recordHistory` short-circuits before `closeGroup` or `recordTransaction`. The case counts seam invocations rather than trusting the report. |
| The fault clears when a new document is established and its activation verified | `openLocked` clears `historyFault` only on the branch that activated the new document and proved the guard. A replacement this session cannot establish preserves the existing fault. |
| Oversized-entry and retention-pressure behaviour preserved | Unchanged: an oversized entry is an approved unretainable entry, not a fault, and retention pressure keeps the newest state and leaves the chain fault-free. |

### 12.2 C02 — the update boundary covers the operations that can invalidate an update

| Public operation | Guard |
|---|---|
| `open` (and `newEmpty` through it) | Refused with `reentrant` mid-update; otherwise **owns** the guard around the whole document handover. |
| `render` | Refused mid-update; otherwise owns the guard around the re-projection. |
| `setEditing` | Refused mid-update; otherwise owns the guard around the editing-host handover. |
| `dispose` | Declined mid-update — releasing state the update is in the middle of replacing is the worst case, not an edge case; otherwise owns the guard. |
| `setProjectionPainter` | Refused mid-update, **check-only**: changing the painter is not itself an update, so it must not take the guard. |
| `transact`, `undo`, `redo` | Unchanged from R1. |

Authorized internal work — `openLocked`, `renderLocked`, `recoverProjection`, the session's own re-projections — runs through
the unguarded implementations, so recovery is not blocked by a flag the session legitimately holds for itself.

A throwing painter is now contained at one place, **`paintProjection`**, which wraps every hand-off of a root to the host,
records a `projectionFailed` diagnostic and returns a verdict instead of unwinding through the caller. Two consequences the
closure asked for follow from it: the caller can take the safe state instead of the update half-finishing, and the guard is
released by the `finally` **despite** the throw, so the next request is refused because editing is suspended
(`projectionFailed`) rather than because the session still believes it is mid-update (`reentrant`).

`restoreLocked` publishes the activation **before** it attaches and paints, so the canonical state and the guard that names it
cannot disagree even when the paint is the part that fails. No inverse transaction and no rollback mapping appears anywhere
in the closure.

### 12.3 C03 — the safe state is enforced on the surface, not only reported by the session

`suspendEditing` now does what the state it announces requires: it terminates any in-flight composition, **clears the published
selection explicitly**, releases the caret hint, the preferred coordinate and the retained line geometry (they were measured
against a surface this layer is stopping presenting), re-projects, and retires the editing attribute from the root the page is
still showing.

**`retireDisplayedEditing`** is the single place that does the last of those, and it knows about two roots because the renderer
and the host can disagree about which one is on the page: the projection currently in force, and the root this session last
published (`publishedRoot`, set only where a root is actually handed over — on open and on a successful paint).

Recovery is the authorized way back: `setEditing(true)` re-projects the canonical snapshot and paints it. A suspension
established by a projection failure is **liftable** by that recovery; one established by the host or by composition is not,
which is why the session distinguishes them (`projectionSuspension`) instead of clearing `editingSuspended` on any successful
paint. The case pins the activation identity across the fault and the recovery, shows the page editable again afterwards, and
shows the undo that was on offer before the fault still taking the edit back — recovery restores no obsolete history state and
re-runs no edit.

### 12.4 Regression coverage

`browser/tests/m15-b-r1-consistency.test.ts` — **12 deterministic cases in three groups**, jsdom-backed, same harness shape as
the two suites before it: no engine module import, a test-local `ENGINE` literal, and every assertion through the session's
published records.

| Group | Cases | Covers |
|---|---|---|
| History fault lifecycle (C01) | 5 | An applied edit followed by a typed history refusal; previously available undo becoming unavailable; continued canonical editing without extending a broken chain; a successful document replacement restoring normal history operation; a failed document replacement preserving the existing fault. |
| Session update and lifecycle protection (C02) | 5 | A painter callback attempting document replacement; a painter callback attempting session disposal; a painter callback throwing during an applied edit; a painter callback throwing during a restoration; successful recovery without leaving the reentrancy guard permanently active. |
| Projection failure safety (C03) | 2 | The displayed DOM surface cannot remain editable while the session reports editing suspended, with session state **and** actual DOM editability verified; recovery that does not require restoring an obsolete history state. |

The directive's named cases map onto these without gaps: C01's five are the first group's five, C02's five are the second
group's five, and C03's requirements are the third group's two. The inherited suites are untouched and still green: **126 files
/ 3 153 cases** locally, of which the WE-M1.4 and WE-M1.5 browser suites account for the previously delivered **3 141**.

**Faults are injected at the boundary that produces them.** The history refusal is a delegating history object that answers **one
numbered** `recordTransaction` call with a refusal the accepted engine itself produces (`history.groupInvalid`) — every other
method delegates, so the chain is shown intact before the poisoning and intact again after it. The projection failure the C03
group verifies on the page is a **renderer refusal**: the allowance is set to exactly what the document projects to, and the
mark the user applies splits a run, which is a projection this session has no room to build. Nothing in the engine is replaced,
and the history result behind the failure is the genuine one for that mark — which is what the closure asked this case to stop
faking at the history seam.

### 12.5 Artifact identities and isolation

| Artifact | Identity |
|---|---|
| Canonical engine bundle | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-identical**, re-verified by the isolation gate at this head. No file under `src/` was modified and `tools/verify-production-isolation.mjs` was **not re-pinned**. |
| Shared browser artifact | **256 951 bytes** `1ac16389f173baae02f68946d5d081a398f49c4bdaa3b79b13a3d5824368c024`, measured from a fresh `npm run build:browser` at this head — **+6 327 bytes** over the identity recorded at the R1 delivery head (**250 624 bytes** `a24abfa3…`). Development-only; never published in a default production publication. |
| Playground artifact | unchanged — no file under `playground/src/` was modified. |
| Default-production isolation | re-run end to end at this head: the Playground route, the browser artifact, the Playground artifact and the verification harness are neither published nor served (HTTP **404** on each), and the served engine asset is byte-identical to the pinned build. |

### 12.6 Recorded deviations and decisions, not smoothed over

* **The renderer takes the superseded root off the page as part of committing a projection** (`releasePreviousRoot`, at commit).
  So when a host painter throws, the container is left showing **no** root rather than a stale editable one. The C02 cases
  therefore assert what is actually true and what actually matters: nothing on the page carries an editing attribute, the
  projection in force is not connected, and the session reports the safe state. The "displayed root stays editable" shape is a
  **renderer refusal**, which is what C03 verifies.
* **A projection-established suspension is liftable by recovery; a host- or composition-established one is not.** Clearing
  `editingSuspended` on any successful paint would let the session's own recovery overrule a host that deliberately suspended
  editing.
* **Stripping the editing attribute from an observed root produces a mutation record**, which makes the superseded generation's
  integrity check fail. That is accepted rather than papered over: the suspension rung refuses before integrity is consulted,
  and recovery replaces the generation and its observer.
* **`history.recordingFault` remains a browser-layer reason string**, with no `codes.ts` entry added — every status and code
  this layer reports was already published.
* **The fault classification enumerates the accepted engine's ordinary non-recording answers** rather than treating any unrecorded
  transaction as a fault, so oversized entries and retention pressure keep their approved behaviour.
* **The caret is not invented after a fault.** The fault retires the selection, and the recovery case re-places it from the page
  before typing: a session that stopped presenting a surface has no business claiming a caret inside it.
* **The browser artifact measured on disk before this closure was 250 614 bytes** `921557a4…`, ten bytes below the identity
  recorded at the R1 delivery head. The difference is the build's own output at the moment each was measured, not a source
  difference; nothing pins the browser artifact, and the figure above is a fresh build at this head.

### 12.7 Governance and reconciliation

| Document | Disposition |
|---|---|
| `milestones/WE-M1.5-B-R1-Completion.md` | **extended** — this §12, inside the existing checkpoint as the directive requires. |
| `milestones/WE-M1.5-HistoryContract.md` | **1.5 → 1.6** — §21 adds the session-side rules **H-76…H-79**: fault classification and withdrawal, availability reporting, restoration against a faulted chain, and the presentation rule for a projection this layer cannot build. |
| `milestones/WE-M1.5-VerificationPlan.md` | **1.5 → 1.6** — §16 records the 12 consistency cases, the injection seams and the gate table. |
| `milestones/WE-M1.5-ImplementationPlan.md` | **1.5 → 1.6** — §14 records the closure's criteria, what changed and the decisions it made and refused. |
| `ROADMAP.md` | **1.70 → 1.71** — the closure recorded as delivered and submitted for review. |
| `migration-log-v2.md` | **1.84 → 1.85** — the closure entry appended; no earlier entry edited. |
| `WE-TECHNICAL-DEBT.md` | **not edited.** TD-72, TD-73 and TD-74 remain open and unchanged. |

**Exclusions honoured by the closure:** no history engine redesign, no new architectural checkpoint, no Undo/Redo toolbar or
keyboard binding, no inverse or hybrid history, no DJSON schema change, no IME change, and no deferred technical debt resolved.

### 12.8 Linux CI at the delivered head

The closure head **`c926fd85d0cb843d1df7b4cc436a3cae912365b5`** is green on the `we-m1-toolchain` workflow, **run 193
(`52441606560`)**, on `ubuntu-24.04` with Node pinned to **26**, on the **first attempt**:

| Job | Steps | Window (UTC) |
|---|---|---|
| `engine` | **success** — `npm ci`, strict typecheck, engine build, upstream fixture provenance, **Vitest unit tests** (the 126 files / 3 153 cases including the 12 new consistency cases), Chromium install, Playwright browser smoke tests, live Blazor host interop. | 03:31:27 → 03:32:53 |
| `host` | **success** — engine and development artifact publication, .NET restore/build/publish, **.NET tests**, **Playground browser integration tests** (the 233-case suite including the three boundary cases) and **Default-production isolation**, which therefore re-executes the pinned-engine gate on the runner rather than inheriting it. | 03:32:55 → 03:41:24 |

No step failed and no step was retried; the engine job's failure-diagnostics upload step is **skipped** because there was
nothing to upload. The documentation head's own run is confirmed green **out-of-band** per the established convention, and
**no further CI transcription cycle is initiated**.

**Delivery stops here for architectural review. WE-M1.5-C remains gated on acceptance of this closure.**

