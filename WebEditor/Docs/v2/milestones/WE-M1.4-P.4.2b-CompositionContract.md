# WE-M1.4-P.4.2b — Composition Contract

**Status:** **revision 1.0 — normative contract for WE-M1.4-P.4.2b, delivered with the implementation on 2026-12-18. It is
submitted for Project Lead architectural review and is not itself a claim of acceptance.**
**Directive:** `milestones/WE-M1.4-P.4.2b-Directive.md` (revision 1.0, baseline `9212353ea426c64042385f069d699b54839b62ca`, inherited CI run 153 `50420269514`).
**Amends:** `milestones/WE-M1.4-P-InteractionContract.md` §22.3 and the P.3 event-authority rows for the four `*CompositionText` inputTypes, which recorded `owner: editing / support: refused`; and the P.3 composition refusal handlers in `browser/src/editing.ts`. It does **not** amend any P.3 canonical, ownership, transaction, clipboard, integrity or lifecycle clause, and it does not amend `WE-M1.4-P.4.2a-NavigationContract.md` — the accepted navigation behaviour is preserved unchanged outside a composition context.
**Authority:** the accepted P.3 interaction contract, ADR-012 and the P.4.2a-R1 navigation contract remain in force. This contract adds a composition layer *inside* them. It introduces no new canonical authority, no new selection authority and no new transaction path.

---

## 1. What this contract does and does not decide

It decides, normatively:

- which browser events belong to a composition, and which of them this layer may act on;
- what a composition session is, what it may retain, and when it is released;
- how a composition reaches the document — through exactly one canonical transaction built from existing primitives;
- what happens on cancellation, on refusal, on exhaustion, and on every lifecycle event that can occur mid-composition;
- how the two terminal events of one composition are recognised as one act;
- which keys a composition owns, and what ordinary editing does the moment it ends;
- what resource work one composition may perform, and what typed exhaustion means.

It does **not** decide anything about canonical content. A composition produces a **candidate canonical command** and nothing else. Writing that command into the document, mapping the resulting coordinates and restoring the resulting selection remains the accepted `EditorSession.transact` path and the accepted `SelectionController` job.

## 2. Canonical authority

| Rule | Mechanism that enforces it |
|---|---|
| The canonical snapshot is the sole content authority. | The committed text is the terminal composition event's own `data`. No projected node, range, text node or `innerHTML` is ever read. |
| No arbitrary native HTML import. | One command per composition: `insertText` or `replaceSelection`, both carrying a plain `text` string. There is no HTML path. |
| The canonical engine is unchanged. | `wwwroot/js/engine/index.mjs` remains `389556` bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`. No engine call is added beyond `applyTransaction` through the existing dispatcher. |
| DJSON is unchanged. | No schema, serializer or fixture file is touched. |
| One canonical selection authority. | The composition captures the `CanonicalSelection` the accepted caret-ownership gate published, and the commit re-reads `SelectionController.currentSelection()`. No second selection is derived, and no native selection is re-derived as an authority (see §9). |
| One transaction path. | `EditorSession.transact` is the only route. Composition adds a third `TransactionRequest.origin` value, `composition`, validated against the session's own single-slot record. |
| Projection integrity is not weakened. | `bridge.projectionIntegrity()` is still consulted for every transaction, including a composition commit. The composition satisfies the check by re-projecting first; it never exempts a region from it. |

## 3. Root cause of the inherited refusal (WP1)

P.3 refused every composition because of one interaction:

1. `CoordinateBridge` observes mutations on the published projection root. Any queued record sets sticky `mutationDetected` and invalidates the generation.
2. `EditorSession.transact()` calls `this.bridge.projectionIntegrity()` and refuses with `projectionStale` when a record is present.
3. A native IME necessarily writes its composing text **into the contenteditable projection**.

So the first `insertCompositionText` makes the projection suspect, and the commit that follows is refused by the accepted integrity gate. P.3's answer was to cancel `compositionstart` and never reach that state. That is safe and it is also the limitation this milestone exists to remove.

**The gate is not the obstacle it appeared to be.** `bridge.attach()` releases the observer and explicitly clears `mutationDetected`. `EditorSession.recoverProjection()` — `renderer.render(snapshot)`, `applyEditingHost`, `bridge.attach`, `painter`, `selection.requalifyForProjection()` — therefore restores integrity completely, from the accepted snapshot rather than from the DOM. The honest way to satisfy the check is to **replace the projection before dispatching**, not to weaken the check. That is the mechanism this contract selects.

## 4. Presentation mechanism (WP1)

| Mechanism | Selected? | Reason |
|---|---|---|
| Isolated native composition surface (a separate contenteditable the IME composes into, with focus moved to it) | **no** | The directive forbids assuming focus can be transferred after composition has already started, and a composition cannot be predicted — it begins on the first keystroke of the first candidate, before this layer knows an IME is engaged. A surface that has to move focus on every keystroke to be ready is not a bounded mechanism; moving focus mid-composition interrupts native IME behaviour. |
| Transient composition region inside the existing projection | **yes** | The browser composes inside the projected block that already owns the caret. Nothing moves, nothing is created, and the region is bounded by the projection generation it belongs to. |
| `contenteditable="false"` guard around the caret | no | Would end the composition. |
| Reading the composing text back out of the DOM | no | Forbidden by §2 — the projection is never an authority. |

`COMPOSITION_PRESENTATION` names the selected mechanism (`region`) so the choice is inspectable rather than implicit.

**The two things the directive requires of a transient region:**

- **Ownership boundary.** No DOM reference is retained anywhere in composition state. Every composition event must name a node this session owns (`renderer.provenanceOf(node) !== null`) before it may read or modify composition state at all, and the session itself is qualified by the projection generation its region belongs to. An event naming a node from a superseded generation is foreign *by construction*, because those nodes have been retired.
- **Integrity recovery policy.** A controlled re-projection at termination. The browser really did write into the projection; the recovery replaces the projection from the accepted snapshot, and the commit is dispatched against the recovered projection. Nothing is imported, because the committed text is the terminal event's own `data` — discarding the region's DOM loses nothing the canonical document needed.

## 5. Composition state (WP2)

One active composition session per editor session, held by `EditingHost`. It retains exactly:

| Field | Purpose |
|---|---|
| `id` | Composition identity, allocated monotonically by this host and checked by the session's record. |
| `snapshotGeneration`, `projectionGeneration` | The generations the composition started against. |
| `selection` | The validated `CanonicalSelection` the caret-ownership gate published at start. |
| `text` | Bounded temporary composition data, capped by `maxCompositionTextUnits`. |
| `presentation` | The transient-region marker; carries no node reference. |
| `cancelled` | Idempotence flag for termination. |

Plus, on the session side, one `compositionRecord` — `{ id, snapshotGeneration, projectionGeneration }` — written by `beginComposition` and consumed exactly once by the dispatcher. Plus one `CompositionTerminalRecord` and one `compositionCancelledAt` window, each bounded to a single generation pair.

Nothing else is retained: no timer, no event history, no node, no range, no geometry, no retry state.

## 6. Event and intent ownership (WP2)

`INTENT_OWNER.composition` is a new owner value. The four composition inputTypes are reclassified from the P.3 rows:

| `inputType` | P.3 | P.4.2b |
|---|---|---|
| `insertCompositionText` | `editing` / refused | `composition` / supported |
| `deleteCompositionText` | `editing` / refused | `composition` / supported |
| `deleteCompositionTextBackward` | `editing` / refused | `composition` / supported |
| `deleteCompositionTextForward` | `editing` / refused | `composition` / supported |
| `insertText` with empty `data` while `isComposing` | `editing` / supported | reattributed to `composition`, still classified `composition` |
| `Escape` | no owner | `composition` / supported, acted on only while a session is active |

"Supported" here is a statement about **ownership**, not about dispatch: an intermediate update dispatches no canonical transaction (WP2 §3.4). The single dispatch a composition makes is built from the terminal event's own data.

**Routing is by classification, not by owner.** The owner vocabulary also attributes the data-less `insertText` a browser fires mid-composition, and that one is not a composition act this layer can commit. `intent.classification === INPUT_CLASSIFICATION.composition` selects the composition path; any *other* editing event arriving while a session is active is left completely alone.

**Composition `beforeinput` events are deliberately not cancelled.** The browser has to render the composing text, because that rendering is what the operating system's candidate window is positioned against. The resulting suspect projection generation is what §4's recovery policy pays for at termination. Conversely, a **refused** composition event *is* cancelled (only `compositionstart` is cancelable under the Composition Events specification) and its projection recovered — this is the P.3 guarantee, preserved.

## 7. Browser event sequences (WP2, measured)

| Browser | Sequence |
|---|---|
| Chromium | `compositionstart` → (`beforeinput`/`input` `insertCompositionText` `isComposing: true` → `compositionupdate`)× → terminal `insertCompositionText` with `isComposing: false` → `compositionend` |
| Firefox | Same events, but `compositionend` may be delivered **before** the terminal non-composing input, and `compositionupdate` may be coalesced. |

Two consequences are normative:

1. **Termination is idempotent.** Both terminal events run the same `finishComposition`. Whichever arrives first commits; the other is a suppression.
2. **`compositionupdate.data` is the *current* uncommitted string, not an increment.** The specification words the attribute as "data added since the last update", but Chromium and Firefox both report the whole composing string, and the two readings cannot be told apart from the event alone. Replacing rather than appending is correct for both and cannot double the retained text — which is what makes the allowance in §12 meaningful. The committed text still comes only from the terminal event.

## 8. Commit procedure (WP3)

The directive's eight steps map one-to-one onto `finishComposition`:

| # | Directive step | Mechanism |
|---|---|---|
| 1 | Validate session ownership and generations | `compositionRecord` identity and generations checked in `transact`; the host re-checks `currentSelection()` generations first. |
| 2 | Validate the captured canonical selection | `sameEndpoints(recovered, composition.selection)` after recovery, then `sameSelection(current, pre)` in the dispatcher. |
| 3 | Obtain final text from the qualified composition input path | the terminal event's own `data`, length-checked against `maxCompositionTextUnits`. |
| 4 | Exactly one canonical transaction using existing primitives | one `transact` call, one command. |
| 5 | `insertText` for a collapsed selection | `compositionCommands` over a caret. |
| 6 | `replaceSelection` for a noncollapsed selection | `compositionCommands` over a selection — never a deletion plus an insertion. |
| 7 | Restore and verify the resulting canonical selection | the accepted post-transaction restoration path, with `selectionStatus: 'restored'` asserted. |
| 8 | Invalidate stale navigation state and release composition resources | `releaseComposition` → `endComposition()` + `setCompositionContext(false)`; the navigation layer's state is invalidated by the accepted projection-generation qualification. |

**Order inside the procedure is load-bearing.** Duplicate suppression runs first, so the second terminal event is a count and nothing else. Then the allowance, then the empty-text rule, then the generation check, then recovery, then re-qualification, then command construction, then dispatch. Every step short of the transaction can only *terminate* the composition — none of them can publish partial content.

**Recovery happens before the transaction, not after it.** Recovery bumps the projection generation, so the selection handed to the transaction is the one the controller republishes *after* recovery, not the object captured at start. The engine — not this layer — decides that mapping, through `requalifyForProjection()`.

**The final release does not recover again.** A second recovery would replace the projection the terminal record was just qualified against and defeat duplicate suppression. `releaseComposition(reason, recover = false)` on the commit path is therefore deliberate.

## 9. Selection authority during a commit

A composition commit is the one request **not** re-derived against the native selection. This is not a skipped check that could have been satisfied:

- the commit re-projected first, so the browser's caret sits on nodes that generation has already retired;
- the native caret inside a composition points into composing text that is not in the canonical document at all, and is deliberately not an authority anywhere on this path.

What stands in its place is positive attestation, all of it inside the session:

1. the session's own `compositionRecord`, whose identity must match the request's and whose generations must match the session's, consumed exactly once;
2. `sameSelection(this.selection.currentSelection(), pre)` — the same comparison an ordinary intent makes, against the single `SelectionController` authority;
3. the host's prior `sameEndpoints` check against the captured selection.

A request claiming `origin: 'composition'` for a composition this session never began is refused with `compositionCommitRefused`. A second commit for the one it did begin is refused, because the record was consumed.

## 10. Cancellation and refusal (WP3, WP5)

| Situation | Outcome |
|---|---|
| `Escape` while a session is active | `cancelComposition('Escape')`, keydown cancelled, projection recovered, nothing published. |
| Terminal event with empty `data` over a noncollapsed selection | cancellation, not a zero-length replacement — the original selection is **not** deleted. |
| Stale snapshot or projection generation | `compositionCommitRefused`, composition cancelled, projection recovered, nothing published. |
| Canonical transaction refuses | `compositionRefusals` and `refused` counted; the projection was already recovered before dispatch, so the document is left exactly as it was. |
| Retained text exceeds the allowance | `compositionExhaustions`, typed exhaustion, composition terminated — never truncated. |
| `compositionstart` while one is open | the older session is terminated without publishing; exactly one is ever held. |
| Refused `compositionstart` | cancelled when cancelable, projection recovered — the P.3 guarantee. |
| Orphan `compositionupdate` / terminal event with no session | cancelled when cancelable, projection recovered, `compositionRefusals` counted — unless it matches the bounded terminal or cancellation window, in which case it is a suppression. |
| Event at a node this session does not own | left completely untouched: no cancel, no counter, no recovery. The page behaves as it would with no editor on it. |
| Document replacement, editing disabled, suspension, detach, disposal | `withdrawComposition` or `cancelComposition`; the session's record is released at the same moment, so no stale composition can commit into a replacement document. |

`withdrawComposition` terminates **without** recovering the projection, because its callers replace the projection themselves immediately afterwards. `cancelComposition` recovers, because its callers keep the surface. For a withdrawal the cancellation window intentionally does not match, so a stray follow-on event falls through to the orphan refusal — which is correct, since the document was replaced.

## 11. Duplicate suppression (WP3)

`isDuplicateComposition(id, text)` requires **all** of:

- the recorded composition identity equals the arriving session's identity, or the arriving event has no session at all (`id === null`) — precisely the follow-on case;
- the recorded text equals the arriving text;
- the recorded generation pair equals the generations currently in force.

Identity is load-bearing. A commit leaves the current generation pair equal to the pair the terminal record stored, so text plus generations alone would suppress a genuinely new composition with the same text — mandatory case 5, two consecutive identical composed strings, must commit twice. The generation pair keeps the window bounded to one act, so a later keystroke is never mistaken for a follow-on.

`compositionCancelledAt` is the matching bounded window for cancellations, recorded *after* recovery so it captures the post-recovery generation pair, and cleared whenever a new session opens.

**In a real browser the ownership boundary usually fires first.** After the pre-commit recovery, the follow-on event names a retired node and is declined as foreign before the terminal record is consulted. The terminal record is what declines it when the node survives — the path the unit-level duplicate case exercises. Both are correct; the guarantee that holds either way is *exactly one commit*.

## 12. Resource bounds (WP5)

| Resource | Bound | Exhaustion behaviour |
|---|---|---|
| Retained composing text | `maxCompositionTextUnits`, default `1 024` UTF-16 code units, approved ceiling `16 384` | typed exhaustion: `compositionBudgetExceeded`, `compositionExhaustions += 1`, composition terminated. Never truncated. |
| Composition sessions held | one per editor session, on both the host and the session side | a second `compositionstart` terminates the older one. |
| Terminal / cancellation windows | one record each, qualified by a single generation pair | a mismatch is a new act, not a suppression. |
| DOM resources | none created, none retained | n/a |
| Geometry operations | none | n/a |
| Timers, retries, event histories | none | n/a |

The allowance is a new entry in the pinned `PRESENTATION_ALLOWANCE_KEYS` inventory (16 → 17 keys) and is resolved by the existing reviewed-allowance resolver, so a development host may tighten it and no host may loosen it past the ceiling.

## 13. Keyboard and navigation integration (WP4)

The composition gate sits in `onKeyDown` **ahead of** intent dispatch, so an editor-owned key cannot cancel or dispatch a canonical transaction on the composition's behalf.

| Key | During composition | After composition |
|---|---|---|
| Arrow keys | assigned to `navigation` by the intent table, so they never reach the editing gate; the selection controller already suppresses them in a composition context (`compositionSuppressed`) | unchanged accepted P.4.2a-R1 navigation |
| Backspace / Delete | owned by editing, suppressed by the gate (`compositionKeysSuppressed`); the browser's own `deleteCompositionText*` events are owned by the composition | unchanged accepted editing |
| Enter | suppressed by the gate; a candidate confirmation is the terminal composition event, not a `splitBlock` | unchanged accepted editing |
| Escape | cancels the composition and is cancelled itself | carries no intent when no session is active — the P.3 behaviour contract §3.3 is preserved |
| Modifiers / language switching | no owner, left alone | unchanged |
| Clipboard / formatting commands | refused at the dispatcher: `transact` refuses any non-composition request while `compositionRecord !== null` (`compositionActive`) | unchanged accepted behaviour |

`SelectionController.setCompositionContext(true)` makes the composition — not the browser's caret inside the composing text — the owner of the selection for the duration. `onSelectionChange` and `onKeyDown` in the controller return early with `compositionSuppressed += 1` while that context is set, so no second selection authority is created and no navigation state is written from composing text. It is cleared on every termination path, including `release()`.

Ordinary typing and navigation resume the moment the composition terminates; this is asserted in both the unit suite and the served-browser case that types `Q` immediately after an Escape cancellation.

## 14. Unicode policy (WP6)

- No browser-local grapheme segmentation and no unconditional Unicode normalization anywhere in this layer. The committed string is exactly the terminal event's `data`.
- Coordinate validity, text validation, mark inheritance and position mapping are the canonical engine's existing facilities, reached through the accepted `transact` path.
- Supplementary characters and emoji are carried as UTF-16 `data` and validated by the engine; the allowance counts UTF-16 code units, which is a retention bound, not a text-content bound.
- Composition adjacent to formatted runs inherits marks through the accepted transaction semantics; no formatting is applied by this layer.
- Composition inside supported headings, paragraphs and list items is the same path — the caret-ownership gate already refuses endpoints the projection does not expose.

## 15. Diagnostics (directive §8)

Bounded, development-only, scalar-only. No field retains text, an event or a DOM reference.

**Codes** (`PLAYGROUND_CODES`, appended): `compositionActive`, `compositionCommitted`, `compositionOwnershipLost`, `compositionBudgetExceeded`, `compositionCommitRefused`, `compositionCancelled`. `compositionUnsupported` is retained for orphan and unresolvable-caret events, which is where the P.3 safety guarantee still lives.

**Editing counters** (appended to `EditingCounters`): `compositionStarts`, `compositionUpdates`, `compositionCommits`, `compositionCancellations`, `compositionKeysSuppressed`, `compositionEventsSuppressed`, `compositionExhaustions`. `compositionRefusals` keeps its P.3 meaning.

**Selection counters** (appended to `SelectionCounters`): `compositionSuppressed` (19 → 20 counters).

**Playground `EditingReport`** surfaces `compositionActive` plus the seven editing counters, so the served-browser cases read the same scalars the unit tests assert. The enlarged envelope was re-measured against `MIN_INTEROP_RESPONSE_BYTES` (`response-budget.test.ts`, 16 cases, green).

Diagnostic detail strings name lengths and reasons; they never quote the composed text.

## 16. Verification claims and their limits

- **Unit suite** (`browser/tests/composition.test.ts`, 24 cases) exercises all fifteen mandatory cases deterministically, including both browser orderings, exhaustion, transaction refusal, document replacement and disposal.
- **Served-browser suite** (`e2e/playground/editing.spec.ts`, 3 cases) runs the composition cases against the real served
  artifact on **both Chromium and Firefox**, with identical expectations on each. The composition events there are **synthetic**
  — headless engines cannot be made to run an operating-system IME — so they are regression evidence for this layer's event
  handling and are explicitly **not** offered as proof of native IME support.
- **Native IME support** is claimed only against the manual acceptance procedure in `WE-M1.4-P.4.2b-Completion.md` §Manual verification, which a person carries out with a real Korean input method.
- The inherited Playground case that asserted refusal of all valid composition is superseded, and the supersession is recorded in place rather than silently applied. Its safety guarantees — an unservable event is cancelled and its projection recovered, nothing reaches the document except through one canonical transaction, the projection is never read back, and native history stays refused — are preserved as positive assertions in the replacement cases.

## 17. Open limitations recorded, not resolved

1. A composition commit is the only request not re-derived against the native selection. The attestation is the session record plus the controller's current selection; it is strong, but it is a different shape of evidence and the Project Lead should review it as such.
2. The transient region means the projection is legitimately suspect between the first composing event and termination. Recovery is complete and comes from the accepted snapshot, but a crash between those two points would leave the surface showing composing text.
3. `compositionupdate.data` is read as the current string. If a future browser reports the increment instead, the retained text under-reports rather than doubles; the commit is unaffected because it uses the terminal event.
4. Firefox coverage of the composition cases is a local run in this delivery; the accepted CI baseline runs Chromium for the Playground suite. The distinction is recorded in the completion report rather than papered over.
5. Bidirectional and vertical-writing composition is out of scope (directive §10) and is not claimed.
