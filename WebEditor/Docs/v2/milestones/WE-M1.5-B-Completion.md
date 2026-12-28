# WE-M1.5-B — Browser session history integration: completion record

**Directive:** WE-M1.5-B — Browser Session History Integration, six work packages **WP1–WP6**.
**Baseline:** `0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2` — the **WE-M1.5-A-R1 final targeted closure** head. This delivery
records that head's chain (**WE-M1.5-A**, **WE-M1.5-A-R1** and its final closure **C01–C04**) as **formally accepted
architecturally**; the acceptance authority is `milestones/WE-M1.5-A-Acceptance.md`, and no separate documentation-only
checkpoint was opened for it, as the directive requires.
**Date:** 2026-12-28
**Status:** implemented and verified locally; Linux CI confirmed green at the delivered head; **submitted for
architectural review, with acceptance not claimed by this record.**

---

## 1. What this checkpoint is

The accepted history engine already existed and was already accepted. This checkpoint gives the **browser editing session**
a history and gives the session's own dispatcher the job of keeping it current. It adds **no second document state owner**:
the engine still owns every snapshot, the history still owns only references to them, and the session still holds exactly
one `snapshot` field as the document in force. It changes **no accepted transaction architecture**: the dispatcher's
validation ladder, the `TransactionRequest` contract, the seven-stage measurement contract and the fixed `StageSpan`
vocabulary are untouched, and no new stage was introduced.

It is also **not** the Undo/Redo user interface. Keyboard shortcuts and toolbar controls belong to **WE-M1.5-C**; this
checkpoint stops at a callable session-level operation and an observable history summary.

| Area | Shape |
|---|---|
| Document state ownership | **unchanged** — `EditorSession.snapshot` remains the only document in force; history holds references only. |
| Transaction architecture | **unchanged** — recording is a consumer of the accepted `TransactionResult`, never a new dispatch path. |
| History engine | **unchanged** — no file under `src/history/` was modified, and the published engine bundle is **byte-identical**. |
| Session surface | **extended** — `undo()`, `redo()`, `historySummary()`, a `history` field on every dispatch outcome, and a third constructor parameter. |
| Native browser undo | **not used** — `historyUnsupported` (P.3 §10) remains the code for anything that tries to drive it. |

## 2. WP1 — session ownership and lifecycle

* **One history per editing session.** The constructor opens it through the engine's own `createHistory` and keeps it for
  the session's whole life. There is no global stack, no engine singleton and no way for two sessions to share one branch.
* **Initialization when a document is established.** `open()` activates the document's snapshot through `activate(snapshot,
  null)` — the only guard-free seam the accepted contract allows (H-62), because activation is the operation that establishes
  the guard. Activating a snapshot whose identity differs from the current one clears both branches, which is the accepted
  **document-load resets history** behaviour rather than a second mechanism for it.
* **Clearing on document replacement** follows from the same seam: a second `open()` over an existing session activates a
  different snapshot identity and both branches are discarded. No session-level "clear the history" call was added, because
  the accepted layer already owns that decision and a second one could disagree with it.
* **Disposal with the owning session.** `dispose()` disposes the history after the clipboard and nulls the session's cached
  activation and last-transaction stamp. A disposed session's `undo()`/`redo()` report `sessionDisposed` without touching
  the layer, and a disposed history reports zero retention and no groups.
* **Cross-session isolation** is proven at this layer: two sessions built from the same module hold different history
  identities, and an edit in one leaves the other's branch empty.
* **Hosts may tighten, never widen.** The third constructor parameter carries `limits` and `grouping` straight into the
  engine's own settings validation. This layer restates no ceiling and clamps nothing: an out-of-range allowance **refuses
  construction** with a `TypeError` naming the allowance, exactly as the accepted layer refuses a bad allowance record.

## 3. WP2 — transaction recording and activation synchronisation

Recording lives **inside the accepted dispatcher**, at every outcome site, and nowhere else.

| Dispatcher outcome | What the history is told |
|---|---|
| Applied transaction | `recordTransaction` with the result, the before and after logical selections, the grouping kind, the session-measured elapsed interval and the session's activation guard. |
| `no-change` transaction | `recordTransaction` with the same guard. The accepted layer records nothing and **keeps the redo branch available** (H-30). |
| Engine-refused transaction | `recordTransaction` with the refused result; nothing is recorded and both branches are preserved. |
| Projection failure | The transaction is reported as applied — the canonical state did advance — and the history record is published with the failure so the caller can see both facts. |
| Refusal this layer made before dispatch | No history call at all. The outcome carries a `not-dispatched` record whose retention snapshot is the current one, so the caller can still see the branch it did not move. |

* **The guard is supplied, not invented.** The session caches the activation identity it read back from the layer and passes
  that on every call. It re-reads the current activation **only** when the record was recorded or the layer reported the
  entry as oversized. A refusal never re-reads: silently repairing a desynchronised guard would hide the fault the refusal
  existed to expose.
* **Synchronisation of the active snapshot and the activation.** Both are updated from the same operation that adopted the
  state: `open()` and a successful restoration set the cached identity from the activation the layer published for the state
  now in force. The identity the *previous* state carried is therefore correctly refused as `history.activationStale`
  afterwards, which is what stops a stale restoration from being driven off an old guard.
* **Refused and no-change transactions do not invalidate redo.** Proven at this layer: an edit, an undo, a no-change
  keystroke, and the redo is still available and returns the same state.
* **Retention pressure never discards a valid forward edit.** Where an entry could not have been retained under the host's
  allowances, the transaction still reports `applied` with `canonicalAdvanced: true`, the page still shows the new document,
  and the outcome's `history` field reports `history.entryOversized` with `truncated: true`. The guard is re-read in that
  case, because the layer did adopt the result.
* **No stage was added.** Recording happens after `stages.endedAt` is closed for the transaction stage, so the accepted
  P-6/P-7 stage contract and the fixed stage vocabulary are unchanged and the performance window still measures the same
  seven stages.

## 4. WP3 — typing coalescence and gesture boundaries

The grouping kind is decided by one table in this layer, from the gesture and the command kind:

| User activity | Grouping kind | Behaviour |
|---|---|---|
| Continuous typing | `typing` | coalesced group |
| Continuous Backspace / Delete | `deletion` | coalesced deletion group |
| Caret movement | — | closes the open group, records no entry |
| Mouse selection | — | closes the open group, records no entry |
| Formatting | `formatting` | independent group |
| Paste | `paste` | independent group |
| Cut | `single` | independent group |
| Paragraph split / merge | `split` / `merge` | independent groups |
| Document load | — | history reset (WP1 seam) |

* **A cut is deliberately `single`, not `deletion`.** Its command is `deleteSelection`, but coalescing a cut into a running
  deletion group would fuse two activities the user did not perform as one. Anything this table does not name gets `single`,
  which is always a unit.
* **The interval is measured here, not read by the engine.** The session stamps the moment it last accepted a transaction
  on the same monotonic clock the stage spans use, and passes the elapsed whole milliseconds to the layer. The engine reads
  no clock of its own (AD-10), so grouping stays deterministic and testable without a timer.
* **A boundary is only closed by an interaction that succeeded.** `selectionCapture()` closes the group when the capture
  succeeded; `selectionNavigate()` closes it when the navigation actually moved. A refused navigation or a navigation that
  moved nowhere **does not close** a group it did not perform (H-19).
* **The approved limits are preserved, not restated.** `maxGroupLength` 64 and `inactivityIntervalMs` 1 500 remain the
  engine's defaults; a host may tighten either through the constructor, and an out-of-range value is refused.
* **Every keystroke still applies immediately.** A group is a record of what was already applied, never a batch that has
  yet to be. The coalescence tests assert the canonical text and the caret after *each* keystroke, not only after the group.
* **Zero-net group removal has no browser-layer trigger, and this is recorded rather than papered over.** The accepted
  closure (C04) removes canonically zero-net groups at every finalisation, but this layer's grouping table never places an
  insertion and a deletion in the same group, and the accepted transaction contract reports any transaction that changed
  nothing as `no-change` with `commandsApplied: 0` — which the history never records. A browser-layer group therefore
  cannot net zero. The regression suite asserts the reachable half: a no-change keystroke creates **no entry and no step**,
  so undo never spends a step on it, and `zeroNetGroupsRemoved` stays **0**. The engine-level property remains covered by
  `tests/m15-a-r1-closure.test.ts`.

## 5. WP4 — undo and redo dispatch

`undo()` and `redo()` are one private `restore(direction)` path. The engine decides whether a restoration is available and
performs the snapshot adoption; this method decides what "the session is now in the restored state" means, in one order.

* **The engine-owned snapshot is restored, not copied.** `result.snapshot` is the freshly published engine-owned state the
  accepted layer adopted; the session assigns it to its own `snapshot` field and increments the snapshot generation exactly
  as an applied transaction does.
* **The logical selection and its affinity are restored, not mapped.** The stored caret or range is adopted through the same
  post-transaction path an applied transaction uses, with the stored affinity, and the native selection is then re-established
  and verified. No forward or inverse position mapping is fabricated (H-25, H-28). Where the entry stored **no** selection the
  session publishes none rather than leaving the previous one pointing into a replaced projection; where the stored selection
  cannot be addressed in the new projection the session clears it and reports `selectionUnmappable` rather than guessing.
* **The activation identity is updated** from the activation the layer published for the restored state.
* **The projection is rebuilt from the canonical model** — `renderer.render(restored)`, the editing host and bridge re-attached,
  the host's paint called — never patched in place.
* **Outcomes are reported accurately.** `restored`, `no-entry`, `unavailable` (a branch severed by retention), `no-change` and
  `refused` each map to a distinct Playground code (`historyRestored`, `historyNoEntry`, `historyUnavailable`,
  `historyNoChange`, `historyRefused`), and the engine's own code and message are carried through unchanged. **An empty
  branch is a deterministic outcome, not a fault: the accepted layer supplies no finding for it, so `engineCode` and
  `detail` are empty and this layer invents no label beyond its own code.**
* **Superseded session state is retired.** A restoration invalidates the formatting target, drops the transient command target
  and withdraws any in-flight composition, for the same reason `open()` retires them across a document replacement: each was
  captured against a snapshot that no longer exists. It does **not** clear `editingSuspended` — suspension is a host decision
  this operation has no authority to reverse.
* **Native browser undo history is not used** anywhere on this path.

## 6. WP5 — session atomicity and projection synchronisation

The restoration runs in one order chosen so that a failure has no partial state behind it: the projection is **prepared
before** anything about the session changes, and once the projection is in hand the commit is a single sequence with no
failure point left in it — snapshot and generation, navigator caches, editing host and bridge, host paint, activation
identity, toolbar target and composition, and finally the selection.

| Consistency target | How it is held |
|---|---|
| Canonical document state | one assignment of the engine-owned restored snapshot, with the generation bump. |
| Active snapshot identity | the same assignment; the previous identity is then correctly refused as stale. |
| History activation | set from the activation the layer published for the restored state, in the same sequence. |
| Logical selection | adopted last, from the stored coordinates and affinity, then re-established natively. |
| Rendered projection | built before the commit and attached during it; the projection generation is reported from that build. |
| Undo and redo availability | read back from the layer's own retention on every outcome, never inferred here. |

**A refused restoration leaves the session exactly as it was** — branch, snapshot, both generations, projection and published
selection all unchanged (H-46). This is proven by asserting the canonical text, the caret, the group count and the retention
before and after a refused restoration.

**One case is deliberately not "rolled back", and the accepted posture is followed rather than a new one invented.** If the
engine adopted the state and this layer then cannot project it, the accepted layer's snapshot adoption has no inverse, so the
canonical result stands: the outcome reports `canonicalAdvanced: true` with `projectionFailed: true`, editing enters the
safe non-editable state, and the failure is published as a diagnostic. This is exactly the shape directive §3.3 requires of a
transaction, applied to a restoration; inventing a rollback would mean fabricating an inverse the accepted architecture
forbids.

## 7. WP6 — verification

`browser/tests/m15-b-session-history.test.ts` — **37 deterministic cases in six groups**, jsdom-backed, no timer dependence
in any assertion except the one inactivity case, which widens the interval to 1 000 ms and waits 1 200 ms so the boundary is
decided by the pause rather than by scheduling noise.

| Group | Cases | Covers |
|---|---|---|
| Session history ownership and lifecycle (WP1) | 5 | one history per session, host tightening, construction refusal, document replacement, disposal, isolation. |
| Transaction recording (WP2) | 6 | applied and no-change recording, guard supply, redo preserved across a no-change keystroke, the absence of a record for a transaction this layer never dispatched, oversized entry under retention pressure, group retirement under the undo allowance. |
| Grouping behaviour (WP3) | 11 | typing and both deletion coalescence, caret and mouse boundaries, refused navigation leaving the group open, formatting, paste, cut, split and merge independence, inactivity and group-length limits. |
| Undo and redo dispatch (WP4) | 8 | selection and affinity restoration, group-level undo, redo, formatting and structural history, empty-branch reporting, unavailable branch. |
| Branch truth and restoration atomicity (WP2, WP5) | 6 | redo invalidation on a forward edit, a zero-net keystroke costing no undo step, refused restoration atomicity, a retention-retired anchor reporting unavailable rather than no entry, retention read-back, and a restoration leaving the model, the projection, the selection and the branch in agreement. |
| Cross-session isolation (WP1) | 1 | two independent editing sessions. |

**Inherited suites.** The full TypeScript unit suite is green at **124 files / 3 122 cases** — the inherited **123 / 3 085**
plus the **37** new cases in one new file. Every previously accepted WE-M1.4 and WE-M1.4-P assertion passes **unmodified**.
Eleven existing test files were touched for one mechanical reason, recorded in §9 below.

## 8. Artifact identities

| Artifact | Identity |
|---|---|
| Canonical engine bundle | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-identical** to the WE-M1.5-A-R1 closure head. `tools/verify-production-isolation.mjs` was **not re-pinned**, because nothing it pins moved. |
| Shared browser artifact | **238 148 bytes** `9717b2e8c6487b962e03879d09d3924759f435176654b9a79dfa9db88ee211cc` → **246 545 bytes** `048161baa0c31097651c58867309a923c05bf274dd7ec6ec4f38effb412ae11a` (**+8 397 bytes** for the session integration and its published records). Development-only; never published in a default production publication. |
| Playground artifact | unchanged — no file under `playground/src/` was modified. |
| Default-production isolation | re-run end to end: the Playground route, the browser artifact, the Playground artifact and the verification harness are neither published nor served, the development routes return HTTP **404**, and the served engine asset is byte-identical to the build. |

## 9. Recorded deviations and decisions, not smoothed over

* **Eleven inherited test files changed, and no assertion did.** `createHistory` is now part of the published engine module
  surface, so every test-local `ENGINE` literal that stands in for that module had to carry it. The change is the harness
  matching the module shape; no WE-M1.4, WE-M1.4-P or WE-M1.5-A assertion, fixture or allowance was altered.
* **`HistorySettings` uses partial override records.** The engine's `HistoryLimitOverrides` / `HistoryGroupingOverrides`
  TypeScript interfaces list every key as present-but-nullable, while the accepted runtime resolves an unset key from the
  inherited family and refuses only unknown or out-of-range keys. A host that wants one allowance tightened should not have
  to restate three, so this layer's published settings record is `Partial<…>` over both families. The engine still decides
  what is valid.
* **`HistorySummary` carries `groups`.** The contract's `HistoryGroupSummary` has no `open` field — openness is
  `boundary === 'pending'` — and grouping is otherwise invisible at the browser layer. Publishing the layer's own group
  records (kinds, entry identities, boundary) is what lets the grouping properties be asserted here without exposing a
  retained snapshot.
* **Five new codes rather than one.** `historyUnsupported` (P.3 §10) stays exactly what it was: a request that tries to drive
  *native* browser undo. The five new codes (`historyRestored`, `historyNoEntry`, `historyUnavailable`, `historyRefused`,
  `historyNoChange`) describe this layer's own history operations. Merging them would have made a native-undo refusal
  indistinguishable from an empty branch.
* **A cut is grouped as `single`.** See §4. It is a deliberate divergence from the command kind, recorded because it changes
  what one undo step covers.
* **The projection-failure posture on restoration follows §3.3 rather than rolling back.** See §6.
* **No `browser/src/history.ts` was created.** The session imports the history types **type-only** from the engine layer and
  uses string literals for statuses and codes, exactly as it does for every other engine vocabulary. No engine runtime value
  crosses into the browser layer.

## 10. Exclusions honoured

No Undo/Redo toolbar button, keyboard shortcut or menu item. No hybrid or inverse-transaction history. No persistent or
collaborative history. No DJSON schema change. No IME correction (**TD-72** unchanged). No deferred performance optimization
(**TD-73** unchanged). No long-paragraph navigation correction (**TD-74** unchanged). **No file under `src/` (engine),
`src/history/`, `playground/src/` or `wwwroot/` was modified**, and no engine module was touched at all — which is why the
pinned engine identity did not move.

## 11. Governance and reconciliation

| Document | Disposition |
|---|---|
| `milestones/WE-M1.5-B-Completion.md` | **created** — this record. |
| `milestones/WE-M1.5-A-Acceptance.md` | **created** — the formal architectural acceptance of **WE-M1.5-A** and of **WE-M1.5-A-R1 including its final targeted closure**, against the accepted head `0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2`. No separate documentation-only checkpoint was opened. |
| `milestones/WE-M1.5-HistoryContract.md` | amended at **1.4** — §20 adds the browser-layer rules **H-66…H-71** and records which CP0 rules this checkpoint satisfies. |
| `milestones/WE-M1.5-ImplementationPlan.md` | amended at **1.4** — §12 records what WE-M1.5-B actually did against the plan and the decisions it added. |
| `milestones/WE-M1.5-VerificationPlan.md` | amended at **1.4** — §14 records the browser-layer evidence and the case-numbering deviation. |
| `ROADMAP.md` | **1.68 → 1.69** — WE-M1.5-A, A-R1 and its closure recorded as formally accepted; the WE-M1.5-B entry added; **B recorded as delivered and submitted for review**, C and D pending. |
| `migration-log-v2.md` | **1.82 → 1.83** — the WE-M1.5-B entry appended; no earlier entry edited. |
| `WE-TECHNICAL-DEBT.md` | **not edited.** TD-72, TD-73 and TD-74 remain open and unchanged. |

**Checkpoint sequence after this delivery:** CP0 Complete, **A Delivered and formally accepted**, **A-R1 Authorized including
its final closure, and formally accepted**, **B Delivered and submitted for architectural review**, **C keyboard and toolbar
integration Pending**, **D final verification and performance Pending**, **hybrid history Deferred**. **WE-M1.5-R1 remains
reserved and unallocated; WE-M1.6 and M2 remain unauthorized.**

**Delivery stops here for architectural review.**
