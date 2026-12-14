# WE-M1.4-P.3 — Final Architectural Correction Directive

Revision: 1.1
Baseline: `e8875046adb70060407c9b8beaa3a291a38ec530`
Baseline CI: Run 115 (`49243684039`), successful
Status: Authorized

## 1. Governance

Preserve this complete directive verbatim in:

`WebEditor/Docs/v2/milestones/WE-M1.4-P.3-Review-Directive.md`

This directive is self-contained and supersedes the outstanding correction requirements from the previous P.3 architectural review.

F-P3-01 through F-P3-05 and F-P3-10 are closed.

The corrections delivered in commit `95ef68fe3ccff1373700226d0bd6e8cf029e8abc` are accepted and must be preserved.

Four findings remain outstanding. Implement them according to the exact requirements below, rather than inferring requirements from their identifiers.

## 2. F-P3-06 — Secondary event ownership

### Finding

In the original `editing.ts` implementation, the secondary-event branch of `runIntent()` cancels events and may initiate projection recovery before establishing current event ownership.

### Required behavior

Before canceling a secondary event, consuming the intent slot or initiating projection recovery, establish that the event belongs to the current editor interaction.

Consider:

- Current session and projection availability.
- Event-target ownership.
- Focus ownership.
- Native selection ownership.
- Applicable snapshot and projection generations.
- The authoritative editing intent.

Foreign events must remain unaffected.

An editor-targeted event with an invalid or straddling selection must not authorize a canonical mutation. Cancel unauthorized editor-owned mutation where appropriate.

Delayed secondary events after focus leaves the editor must not initiate unrelated projection recovery or consume a current intent slot.

Use the existing bounded shared intent-ownership mechanism. Do not introduce independent unbounded event histories.

This finding is about ownership correctness, not merely relocating the primary/secondary authority table.

### Required verification

- Secondary event from an unrelated editable control.
- Secondary event after focus leaves the editor.
- Editor-targeted event with a straddling selection.
- Legitimate duplicate secondary event after an accepted primary intent.
- Unexpected editor-owned native mutation recovery.
- No duplicate canonical dispatch.

## 3. F-P3-07 — Stale formatting command targets

### Accepted correction

Preserve the newly implemented release of retained command targets after formatting refusal.

### Remaining finding

The formatting request path must distinguish an absent command target from a stale or invalid command target.

A stale target must not fall back to another current selection.

### Required behavior

Represent the following outcomes distinctly:

1. No retained command target.
2. Valid retained command target.
3. Stale or invalid retained command target.

When no target was captured for the request, a valid active canonical selection may be used.

When a captured target is stale or invalid, refuse that request. Do not format a different active selection.

Revalidate:

- Snapshot generation.
- Projection generation.
- Applicable projection integrity.
- Exact canonical selection coordinates.
- Command-target ownership and lifecycle.

Release targets after completion, refusal, cancellation, unrelated selection changes, document replacement and disposal.

An invalidated request must remain distinguishable from an ordinary request with no captured target. Preserve only bounded state needed for this distinction.

### Required verification

Capture selection A, invalidate its command target, establish a different valid selection B, and invoke the original formatting request.

Verify:

- Typed refusal.
- No canonical transaction execution.
- Neither selection A nor selection B is modified.
- No stale target remains usable.
- A subsequent independent formatting request can operate normally.

Preserve all previously added target-release tests.

## 4. F-P3-08 — Central transaction validation

### Accepted correction

Preserve the command-scoped collapsed-selection formatting backstop.

### Remaining finding

The session-level transaction dispatcher must enforce the complete current-selection and editing-authorization contract before invoking `applyTransaction()`.

### Required behavior

Validate at the central dispatch boundary:

- Session availability and lifecycle.
- Current editing authorization.
- Current canonical snapshot availability.
- Current projection availability and integrity.
- Supplied selection snapshot generation.
- Supplied selection projection generation.
- Exact canonical selection validity.
- Applicable command ownership.

Ordinary editing requests require current editor ownership.

Explicit toolbar command targets may operate without an active native selection only through their approved, independently revalidated command-target path.

Do not weaken this distinction.

Do not silently normalize or relocate invalid coordinates.

Do not rely exclusively on individual controller checks.

If existing internal request types do not carry sufficient ownership evidence, extend the browser-local internal request contract. Do not modify the canonical engine.

### Required verification

Prove that the following requests cannot reach `applyTransaction()`:

- Stale snapshot generation.
- Stale projection generation.
- Invalid canonical selection.
- Invalidated projection.
- Editing disabled or suspended.
- Unauthorized command target.

Also verify that valid caret insertion, deletion, paragraph editing and noncollapsed formatting continue to work.

Use an engine invocation counter or equivalent direct evidence that rejected requests do not execute canonical transactions.

## 5. F-P3-09 — Payload-bearing formatting semantics

### Finding

The generic formatting toggle path determines removal from whether the selected text already contains the requested mark kind.

This is suitable for ordinary toggle marks, but not for explicit payload-bearing formatting requests.

### Required behavior

Separate explicit apply/update/remove semantics from ordinary toggle semantics.

For `color`, `highlight` and `link`:

- Apply with a valid payload must set the requested value.
- Apply with a different valid payload must replace the existing value.
- Applying the same value may produce a canonical no-change result.
- Explicit removal must clear the requested mark kind.
- Missing or invalid required payloads must produce a typed refusal.
- Mixed formatting must not prevent an explicit valid value from being applied.
- Unrelated marks and metadata must remain unchanged.

Use existing canonical `setMarks` and `clearMarks` capabilities.

Do not change the canonical mark schema.

Ordinary bold, italic, underline, strikethrough, superscript and subscript controls retain their approved toggle behavior.

Native browser formatting input remains unsupported. This finding does not authorize native `formatText*` or `insertLink` mutation paths.

### Required real-browser verification

- Apply red text, then change it to blue.
- Apply yellow highlighting, then change it to green.
- Apply a hyperlink, then replace its URL.
- Explicitly remove each payload-bearing mark.
- Apply a value to a mixed-format selection.
- Preserve unrelated marks and metadata.
- Verify visible rendering and canonical exported values.
- Verify hyperlinks remain inert in the editor.

## 6. Regression and verification requirements

Preserve the current baseline:

- 2,616 TypeScript unit tests across 110 files.
- 130 .NET tests.
- 53 pinned upstream fixtures.
- 4 engine browser tests.
- 9 live Blazor integration tests.
- 103 Playground browser tests.

Add focused unit and real-browser regression coverage for the four remaining findings.

Do not weaken inherited canonical-content expectations.

Preserve the accepted CI caret-placement harness corrections.

The canonical engine must remain exactly:

Bytes: `389556`

SHA-256:
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`

Run complete local verification and successful Linux CI.

Verify shared browser-module runtime identity and default-production isolation.

## 7. Documentation and completion

Update the P.3 completion record with a separate disposition for each remaining finding.

For every finding, identify:

- Original requirement.
- Confirmed root cause.
- Source correction.
- Regression tests.
- Verification evidence.
- Remaining limitations, if any.

Reconcile the relevant interaction contract, verification plan, roadmap, migration log and technical-debt register.

Preserve the complete directive in the repository.

Submit the committed and pushed delivery for architectural review.

Do not open a separate correction milestone.

No canonical engine changes, new formatting capabilities, rich-text clipboard, history, incremental rendering redesign or P.4 implementation are authorized.

P.3 formal acceptance remains pending until these findings are resolved and reviewed.
