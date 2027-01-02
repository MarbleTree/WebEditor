# WE-M1.6-A-R1 — Directive Record

```
Document:     WE-M1.6-A-R1-Directive
Checkpoint:   WE-M1.6-A-R1
Milestone:    WE-M1.6 — Production Editor and Blazor Integration
Directive:    WE-M1.6-A-R1, revision 1.0
Revision:     1.0
Date:         2027-01-07
Status:       Received — delivered as WE-M1.6-A-R1-Completion
Authorization: Targeted corrective implementation against WE-M1.6-A (shared browser layer and verification evidence only)
```

---

## 1. Architectural review disposition

WE-M1.6-CP0, WE-M1.6-CP0-R1 and the targeted closure remain **formally accepted and closed**.

WE-M1.6-A is **conditionally accepted**, subject to correction of findings **F-A01 through F-A07**.

| Item | Value |
|---|---|
| Reviewed implementation revision | `94836671ae8ef44737a3716f89526397cc5a64a7` |
| Reviewed HEAD | `fd1060d7f7a4c6af316338897964092324297724` |
| Independently verified Linux CI | run **217**, `53247099926`, successful |
| TypeScript unit tests | 3 301 across 135 files |
| Chromium Playground tests | 254 |
| .NET tests | 130 |
| Engine browser smoke tests | 4 |
| Live Blazor interoperability tests | 19 |
| Strict TypeScript checking | passed |
| Default-production isolation | passed |
| Canonical engine artifact | 424 678 bytes, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` |

The **overall production adapter architecture**, the **shared browser implementation**, **production asset publication**
and **canonical engine preservation** are **approved**. This corrective checkpoint does not reopen them.

---

## 2. WE-M1.6-A-R1 authorization

**Only WE-M1.6-A-R1 is authorized.** Checkpoints **B**, **C** and **D** remain **unauthorized**.

The authorized scope is:

- Correction of the shared browser layer (`browser/src/**`) within the already-approved adapter architecture.
- Regression tests for each corrected finding.
- Extension of the existing live Blazor verification host and its .NET receiving side so the transport claims are
  measured rather than asserted.
- Reconciliation of the governance records that WE-M1.6-A touched.

The authorized scope is **not** a new architecture, a new component, a new host API or a new editor capability.

---

## 3. F-A01 — Replacement authorization and dirty-state protection

Correct `session.ts`, `transfer.ts` and `adapter.ts`.

Enforce the accepted **CP0-R1 C02 replacement contract** at the browser-local commit boundary:

- Require a matching **expected change token** when a document exists.
- Do **not** allow `null` or empty tokens to bypass replacement protection.
- Require **explicit, token-qualified discard authorization** for replacement of any **dirty** document.
- Protect both **unexported edits** and **exported-but-not-persisted** edits.
- Apply **identical protection** to **Load** and **New Document** through the **same session replacement boundary**.
- Distinguish **duplicate or no-op** replacement handling from **intentional discard authorization**.
- Preserve canonical state, selection, composition, history and generations **on refusal**.
- Preserve existing Playground behaviour **without exposing an unprotected production path**.

Add regression tests for **missing, stale and current tokens**; **dirty and clean** documents; **explicit discard**;
**exported-but-unsaved** documents; and a document **changed after the final transfer chunk**.

The public Blazor API remains **checkpoint B scope**.

---

## 4. F-A02 — Encoded transfer boundary enforcement

Correct `DocumentImport.accept()` so that incoming chunks are checked against the **actual applicable
serialized-message allowance**, including **escaping and envelope overhead**.

Do **not** compare raw UTF-8 text bytes with an **encoded-message capacity**.

Validate **transfer identities**, **digest representation**, **chunk index** and **payload shape**. Preserve **Unicode
correctness**.

Add **receiver-side negative tests** in which the **raw payload fits** but the **serialized message does not**.

Retain the **64 KiB default** and **4 KiB minimum** response allowances. **Do not widen** SignalR limits or any
accepted allowance.

---

## 5. F-A03 — Export completion and persistence integrity

Correct the export lifecycle.

- Bind each export to an **immutable canonical capture** and its **exact change token**.
- Verify **complete ordered chunk delivery** and **explicit receiver completion** before recording a successful export.
- Refuse **premature completion**, **missing chunks**, **invalid indices** and **integrity mismatches**.
- Provide **cancellation** and **bounded cleanup** for interrupted exports.
- **Never advance the exported token** merely because `exportEnd()` was invoked.
- Preserve **dirty state** after recovery-only export.
- Prevent a **recovery-only result** from being acknowledged as ordinary persistence.
- Preserve the separate supported acknowledgment for an **initially loaded document** that the host **independently
  knows is persisted**.
- **Never** allow an **older save acknowledgment** to clear a **newer dirty state**.

Correct tests that currently treat an export as complete **without retrieving its chunks**.

Full backend persistence orchestration remains **checkpoint B scope**.

---

## 6. F-A04 — Bounded receipts and terminal cleanup

Remove **unbounded operation identity retention** from `OperationLedger`.

Use the existing **monotonic identity namespace** or another **genuinely bounded mechanism** to distinguish
**retained**, **retired** and **unknown** identities.

Ensure **terminal outcomes cannot be silently rewritten**.

Every operation with a known terminal outcome must have its receipt finalized accordingly. **Resource retirement** and
**unknown outcomes** must be reported **honestly**.

Review **all import and export terminal paths**, including:

- Invalid declarations and unavailable budgets.
- Truncation and premature commit.
- Digest mismatch.
- Reordered, duplicate and oversized chunks.
- Cancellation.
- Disposal and resource retirement.

Prove that terminal paths **release retained buffers** and **active transfer ownership**.

Add a **stress regression** that substantially exceeds the configured receipt window and demonstrates **bounded total
retained identity state**.

---

## 7. F-A05 — Disposal and root ownership

Correct `ProductionEditor.dispose()`.

Do **not** mark the adapter permanently closed or release its engine root when **session disposal is refused**.

Preserve the accepted session ownership boundary and support a **subsequent valid disposal attempt**.

Verify:

- Reentrant disposal refusal.
- Successful retry.
- Attachment failure cleanup.
- **Exactly-once** root release.
- Timer, transfer and callback retirement.
- **Independent lifecycle ownership** of multiple instances.

Do **not** introduce the Razor Class Library in this correction.

---

## 8. F-A06 — Browser notification and connection safety

Correct the existing **browser-side notification and connection primitives**.

Support **asynchronous listener completion** and **rejected promises**. Enforce **at most one genuinely outstanding
callback**, **one bounded pending latest-state slot**, **bounded failure recovery** and **explicit synchronization**.

Ensure **maximum-delay delivery** does not leave **duplicate scheduled callbacks**.

While host communication is unavailable, **editing must remain suspended** regardless of a mode authorization request.

Resume only after **confirmed connection restoration** and **valid host authorization**. **Preserve read-only mode**.

Add **asynchronous callback, rejection, disconnect, reconnect and disposal-during-notification** tests.

The production Blazor lifecycle bridge and public component integration remain **checkpoint B responsibilities**.

---

## 9. F-A07 — Targeted evidence correction

Strengthen the verification evidence **without introducing checkpoint B deliverables**.

1. Verify **actual transport envelope sizes** in the live Blazor verification host at the **default** and **minimum**
   response allowances.
2. **Reconstruct exported document bytes on the .NET receiving side**, verify **order**, **byte count** and **digest**,
   and **re-import those received bytes**.
3. Exercise an actual **editing-driven growth case** that starts **within** the ordinary export boundary and **crosses
   it**.
4. Verify that the resulting **ordinary export refuses atomically** and browser-local recovery returns the **exact
   canonical bytes**.
5. Report **re-import support only when justified by all applicable boundaries**. An import **byte-count check alone is
   insufficient**.
6. Test that **recovery-only acknowledgment cannot clear dirty state**.
7. Test **browser-local recovery without dependence on an active host connection**.

Preserve the four required **30 000-** and **60 000-character sparse and formatted workload successes**.

**Reconcile any completion-record claims that exceed the actual evidence.**

---

## 10. Architectural constraints

- **No canonical engine source changes.**
- Preserve the canonical engine identity: **424 678 bytes**, SHA-256
  `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`.
- **Acquire and record the new shared browser artifact identity** from the reviewed generated output.
- **Preserve default-production isolation.**
- **No new editor features, toolbar, RCL component or production reference route.**
- **No DJSON v1 compatibility work.**
- **No IME correction, pagination or large-document optimization work.**
- **SEC-08 remains Open.**
- **TD-72, TD-73 and TD-74 remain unchanged.**

---

## 11. Required delivery

Produce:

- `WE-M1.6-A-R1-Directive.md`
- `WE-M1.6-A-R1-Completion.md`
- Finding-by-finding closure evidence for **F-A01–F-A07**.
- New regression test results.
- Actual transport measurement and canonical readback evidence.
- Artifact identities and production isolation evidence.
- Reconciled roadmap, migration log and affected architecture records.

**Retain all inherited regression gates.**

Commit, push and verify Linux CI at the delivered HEAD.

Submit **WE-M1.6-A-R1** for Project Lead architectural review.

**Do not declare final architectural acceptance** and **do not begin WE-M1.6-B**.
