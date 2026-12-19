# WE-M1.4-P.4.2b — IME and Composition Input

**Revision:** 1.0  
**Status:** Authorized for implementation  
**Baseline:** `9212353ea426c64042385f069d699b54839b62ca`  
**Inherited CI baseline:** Run 153 (`50420269514`)  
**Predecessor:** WE-M1.4-P.4.2a and R1 — architecturally accepted.

---

## 1. Objective

Implement reliable native IME composition in the WebEditor shared browser editing layer, with Korean input as the primary product-owner acceptance scenario.

Preserve the canonical engine, DJSON specification, projection ownership, selection restoration and transaction guarantees.

## 2. WP1 — Root-cause analysis and architecture

Inspect:

- `browser/src/editing.ts`
- `browser/src/intents.ts`
- `browser/src/selection.ts`
- `browser/src/session.ts`
- Projection integrity and ownership mechanisms.
- Existing interaction and navigation contracts.

Identify the current composition refusal paths and document the actual composition event sequences supported by Chromium and Firefox.

Select a bounded composition presentation mechanism. Prefer an isolated native composition surface where practical. Any alternative transient composition region must have an explicit ownership boundary and an integrity recovery policy.

Do not assume focus can be transferred after composition has already started without interrupting native IME behavior.

Do not globally disable projection integrity checking.

If implementation requires fundamental changes to the accepted selection or projection architecture, request PL guidance before proceeding.

## 3. WP2 — Composition lifecycle

Implement one active composition session per editor session.

The composition state must retain only:

- Session identity and composition identity.
- Validated original canonical selection.
- Snapshot and projection generations.
- Bounded temporary composition data.
- Necessary transient presentation state.

Support:

- `compositionstart`
- `compositionupdate`
- `compositionend`
- Relevant `beforeinput` and `input` events.
- Browser-specific ordering of composition-related events.

Validate target ownership before entering or modifying composition state. Foreign controls and other editor instances must not affect the active editor's composition lifecycle.

Intermediate composition updates must not dispatch canonical transactions.

Do not import arbitrary projected DOM content into the canonical document.

## 4. WP3 — Commit and cancellation

A successful composition commit must:

1. Validate session ownership and generations.
2. Validate the captured canonical selection.
3. Obtain final committed text from the qualified composition input path.
4. Execute exactly one canonical transaction using existing primitives.
5. Use `insertText` for a collapsed selection.
6. Use `replaceSelection` for a noncollapsed selection.
7. Restore and verify the resulting canonical selection.
8. Invalidate stale navigation state and release composition resources.

Implement bounded duplicate suppression for terminal composition events and follow-on input events.

Do not suppress a genuinely new input merely because its text equals the previous committed text.

Cancellation, an empty canceled composition, invalid selection, stale generations or transaction refusal must not publish partial content or accidentally delete the original selection.

## 5. WP4 — Navigation and editing integration

During active composition, IME-owned keys must not independently trigger editor navigation or mutation.

Address:

- Arrow keys used for IME candidate navigation.
- Backspace and Delete during composition.
- Enter used to confirm a candidate.
- Escape used to cancel composition.
- Modifier keys and language switching.
- Conflicts with clipboard and formatting commands.

Ordinary editor commands must resume correctly after composition terminates.

Preserve the entire accepted P.4.2a-R1 navigation behavior.

Do not introduce a second independent canonical selection authority.

## 6. WP5 — Lifecycle and resource safety

Define deterministic composition termination or refusal behavior for:

- Focus loss and pointer repositioning.
- Document replacement or loading.
- Projection replacement or unexpected mutation.
- Editing mode disabled.
- Conflicting canonical transactions.
- Session disposal or detachment.
- Another editor becoming active.

No stale composition may commit into a replacement document.

Bound retained text, event ownership state, temporary DOM resources and any geometry operations. Report typed exhaustion rather than silently truncating input.

Avoid unbounded timers, event histories, retries and retained DOM references.

## 7. WP6 — Unicode correctness

Reuse the canonical engine's existing coordinate, validation and mutation facilities.

Verify:

- Korean Hangul and mixed Korean/English.
- Japanese and Chinese composition.
- Combining characters.
- Supplementary Unicode characters and emoji.
- Insertion and replacement adjacent to formatted runs.
- Composition within supported headings, paragraphs and list items.

Do not introduce browser-local grapheme segmentation or unconditional Unicode normalization that changes authored text.

Use existing text validation, formatting inheritance and transaction semantics.

## 8. Diagnostics

Provide bounded development-only diagnostics for:

- Composition state.
- Starts, updates, commits, cancellations and refusals.
- Suppressed duplicate events.
- Ownership and generation failures.
- Resource exhaustion and recovery outcomes.

Do not retain unrestricted input text or event histories in diagnostic records.

## 9. Mandatory regression coverage

Include deterministic unit tests, real-browser integration tests and manual native IME verification.

Required cases:

1. Multiple updates followed by one committed insertion.
2. Composition replacing selected text.
3. Cancellation with no document change.
4. Empty cancellation over a noncollapsed selection.
5. Consecutive identical composed strings.
6. Duplicate terminal and follow-on input events.
7. Relevant Chromium and Firefox event-order variations.
8. IME-owned Backspace, Enter, Escape and arrow keys.
9. Stale snapshot and projection generations.
10. Foreign editor and foreign input events.
11. Document replacement and session disposal during composition.
12. Non-cancelable composition-related input.
13. Resource exhaustion without partial publication.
14. Transaction refusal and projection recovery.
15. Ordinary typing and navigation immediately after composition.

Explicitly supersede inherited tests whose required behavior was refusal of all valid composition. Preserve their original safety guarantees in replacement tests.

Synthetic composition events are useful for deterministic regression coverage but must not be reported as proof of actual operating-system IME support.

## 10. Scope restrictions

- No DJSON schema changes.
- No canonical engine changes without separate PL authorization.
- No arbitrary native HTML import.
- No undo/redo implementation.
- No general bidirectional or vertical-writing support.
- No broad navigation refactoring.
- No production editor integration changes beyond the existing authorized boundary.
- No unrelated formatting interoperability or performance work.

WE-M1.4-P.4.3, WE-M1.5, WE-M1.6 and subsequent milestones remain unauthorized.

## 11. Verification and delivery

Preserve the inherited baseline:

- 2,783 TypeScript tests across 112 files.
- 130 .NET tests.
- 53 pinned DJSON fixtures.
- 4 engine browser tests.
- 9 live Blazor tests.
- 202 Chromium Playground cases.
- 80 navigation-related cases on both Chromium and Firefox.

Reconcile test counts and explicitly justify any superseded unsupported-composition assertions.

Execute the complete Chromium Playground suite and composition/navigation coverage on Firefox. Attempt the full Firefox suite and distinguish inherited failures from regressions.

Reverify canonical engine identity, served-artifact identity, verification host ownership and production isolation.

Deliver:

- `WE-M1.4-P.4.2b-Directive.md`
- Composition interaction contract.
- Updated verification plan.
- `WE-M1.4-P.4.2b-Completion.md`
- Updated roadmap, migration log and technical-debt register.
- Manual native IME acceptance instructions.

Commit, push and confirm Linux CI green. Submit for PL architectural review and product-owner native IME verification.

Do not declare architectural acceptance on behalf of the PL.
