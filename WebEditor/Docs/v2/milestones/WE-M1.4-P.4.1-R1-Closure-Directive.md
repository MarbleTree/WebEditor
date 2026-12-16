# WE-M1.4-P.4.1-R1 — Final Closure Instruction

**Baseline:** `c5483d9d4950707110600b8e590d8925bf8b778e`

**Verified Linux CI:** Run 129 (`49662009296`), successful.

The principal R1 implementation and architectural direction are accepted.

Complete the following narrowly scoped closure items.

## F-P41R1-01 — File selection cleanup ownership

Inspect `PlaygroundHost.openFile()` and `releaseFileControl()`.

Ensure that completion or refusal of an obsolete asynchronous file-import attempt cannot clear a newer file selection or invalidate a newer import attempt.

Qualify cleanup by the owning attempt and file identity as appropriate.

Preserve existing file-size limits, lifecycle checks, atomic document replacement and repeated same-file opening.

Add a deterministic regression scenario covering overlapping file selections and obsolete attempt cleanup.

If existing command serialization prevents this sequence, provide source-level and regression evidence rather than assuming the race is impossible.

## F-P41R1-02 — Repeated sample selection

Ensure that a user can reload the same built-in sample consecutively, including after editing its contents.

Prefer a neutral "Choose sample..." placeholder and reset the selector after a completed sample-opening attempt.

Add a real-browser regression test that does not programmatically clear the selector on behalf of the user.

Preserve all five existing samples.

## Documentation

Correct the R1 completion report date and reconcile its CI evidence with run 129.

Record the disposition of both closure findings.

## Verification

Preserve the complete accepted R1 baseline:

- 2,653 TypeScript unit tests across 111 files.
- 130 .NET tests.
- 53 upstream fixtures.
- 4 engine browser tests.
- 9 live Blazor integration tests.
- 143 Playground browser tests.

Add the focused regression coverage described above.

Preserve the canonical engine and shared browser layer byte-for-byte.

Complete local verification and successful Linux CI.

No new milestone, canonical capability, architectural redesign or production integration is authorized.

Do not begin P.4.2a or subsequent milestones under this instruction.
