# WE-M1.4-P.3 — Ownership Lifecycle Closure

Baseline: `a3607f363e33acedec725147451161e0ff639239`

Linux CI run 118 (`49417388343`) has been independently confirmed successful.

The latest projection-integrity correction, null-canonical-selection refusal, document-replacement invalidation mechanism and documentation corrections are accepted.

Preserve all delivered corrections.

## 1. F-P3-07 — Non-consuming toolbar inspection

Source: `browser/src/formatting.ts`

`toolbarSummary()` calls `selectionForRequest()`, which calls `currentTarget()`. The latter consumes `targetInvalidated`.

Consequently, reading toolbar state can consume invalidation evidence before the intended formatting request arrives.

Separate observational target inspection from request-time target consumption.

Requirements:

- Toolbar-state inspection must not consume invalidation evidence.
- Repeated toolbar-state inspection must not authorize a stale request.
- The invalidated formatting request must be refused.
- A subsequent independent request must remain usable.
- Retained targets must be invalidated by unrelated selection changes, including changes within the same snapshot and projection generation.
- Expected toolbar focus transitions must not invalidate the intended command target.
- Preserve bounded state.

Add a regression that captures selection A, invalidates its target, establishes selection B, reads toolbar state repeatedly, and invokes the original formatting request.

Neither selection may be modified.

Also verify unrelated same-generation selection changes.

## 2. F-P3-08 — Current native selection at dispatch

Sources: `browser/src/session.ts` and `browser/src/selection.ts`

The new null-canonical-selection check is accepted.

However, `SelectionOwner.currentSelection()` returns retained generation-qualified state without synchronously validating the browser's current native selection.

Confirm or correct the ordinary-intent dispatch path so that a retained canonical selection cannot authorize a transaction after the native selection has been removed, moved outside the editor or changed to another selection before the corresponding selectionchange event is delivered.

Use existing ownership and exact coordinate-resolution capabilities.

Preserve the independently attested toolbar command-target exception.

Add focused regression evidence using the engine invocation counter. Invalid ordinary requests must execute zero canonical transactions.

## 3. Verification and closure

Preserve:

- 2,647 TypeScript unit tests.
- 130 .NET tests.
- 53 upstream fixtures.
- 4 engine browser tests.
- 9 live Blazor integration tests.
- 111 Playground browser tests.

Preserve the exact canonical engine artifact identity.

Run complete verification and Linux CI.

Update the completion record with source-level evidence for these two properties.

Preserve this complete instruction in the repository.

No new milestone, feature expansion, canonical engine changes or P.4 implementation is authorized.

Submit for final architectural closure.
