# WE-M1.4-P.4.2b-R2 — Native IME Composition Commit Reliability

**Revision:** 1.0  
**Priority:** P0 — Functional Blocker  
**Authority:** Architecture / PL  
**Status:** Implementation Authorized

---

## 1. Background

WE-M1.4-P.4.2b-R1 has been delivered, pushed, and CI-verified. However, product-owner testing using the native Windows Korean IME has identified a critical functional regression.

Original defect:

- The initial consonant of subsequent Korean syllables disappeared during continuous typing.

Current defect after R1:

- Korean characters appear during active composition.
- A completed Korean syllable disappears when its composition completes.

Native IME acceptance has therefore failed.

Green Linux CI, synthetic composition tests, and Chromium CDP tests are not sufficient evidence of functional IME acceptance.

Do not proceed to the next WebEditor milestone.

## 2. Objective

Establish reliable native IME composition handling while preserving:

- Canonical document ownership.
- Canonical transaction integrity.
- Projection integrity.
- Selection ownership.
- Generation qualification.
- Exactly-once composition commits.
- Previously accepted keyboard navigation behavior.
- DJSON v2 compatibility.

Do not implement a Korean-specific workaround.

## 3. Phase A — Root Cause Investigation

Inspect the delivered R1 implementation before modifying production behavior.

Primary investigation targets:

- EditorEngine/browser/src/editing.ts
- EditorEngine/browser/src/session.ts
- EditorEngine/browser/src/bridge.ts
- Projection renderer and native selection restoration.
- Composition-related intent classification.

Investigate the complete lifecycle:

1. compositionstart
2. compositionupdate
3. beforeinput
4. input
5. Terminal composition event
6. Canonical transaction
7. Projection publication or recovery
8. Native selection restoration
9. Next composition

Do not assume that the native Windows Korean IME follows the previously observed Chromium CDP event sequence.

### 3.1 Required diagnostic evidence

Extend existing development-only composition diagnostics where necessary to capture:

- Event sequence and event type.
- Input event inputType and isComposing values.
- Event data length.
- Composition identity and lifecycle state.
- Canonical selection before and after the transaction.
- Snapshot and projection generations.
- Event target ownership and connectivity.
- Projection mutation types and affected region.
- Composition cancellation reason.
- Transaction status, refusal code, and detail.
- Projection recovery and publication counts.
- Native selection restoration outcome.
- Editing host identity before and after the commit.

Diagnostics must be bounded and disabled in production. Do not retain document text in diagnostic logs.

### 3.2 Required failure classification

Determine which of the following occurs:

**Case A — Commit never attempted**

The terminal event is missed, suppressed, misclassified, or treated as cancellation.

**Case B — Commit attempted but refused**

A canonical transaction is rejected, and projection recovery discards the transient composing text.

**Case C — Commit applied but not displayed**

The canonical snapshot contains the committed text, but projection publication or rendering fails to display it.

**Case D — Commit applied and subsequently lost**

A following transaction, native DOM mutation, or lifecycle transition removes previously committed text.

Compare the visible editor content against canonical DJSON readback immediately after composition termination.

### 3.3 Projection integrity investigation

Specifically investigate the existing composition mutation attribution condition:

- childList equals zero.
- attributes equals zero.
- characterData is greater than zero.

Determine whether valid native IME composition produces mutations outside this classification.

If so, establish whether those mutations can be safely attributed to the currently owned composition and its authorized editing region.

Do not globally permit structural mutations.

## 4. Phase B — Architectural Correction

Implement the correction based on the demonstrated root cause.

### 4.1 Composition lifecycle

A valid composition must:

- Capture its canonical insertion or replacement target.
- Maintain temporary native composition state.
- Resolve the correct terminal composition data.
- Dispatch exactly one canonical transaction upon successful completion.
- Publish the resulting canonical snapshot.
- Restore the correct caret position.
- Release composition resources.
- Permit the next composition without losing input.

An empty terminal event must not automatically be interpreted as successful text insertion or replaced with stale composition data. Determine its meaning from the actual lifecycle evidence.

Cancellation must preserve the original canonical document.

### 4.2 Native editing surface stability

Investigate whether replacing the active editing host during composition termination interferes with the native operating-system IME.

The native composition surface must remain sufficiently stable for uninterrupted multi-syllable input.

If reliable operation requires a fundamental change to the projection or composition-surface architecture, submit an architectural proposal to PL before implementing that redesign.

Do not introduce arbitrary delays, timers, or browser-specific timing workarounds.

### 4.3 Integrity requirements

The following are prohibited:

- Disabling projection integrity validation.
- Unconditionally accepting native DOM mutations.
- Importing the entire mutable DOM into canonical DJSON.
- Bypassing the canonical transaction dispatcher.
- Silently relocating invalid selections.
- Implementing Hangul-specific character reconstruction.
- Suppressing legitimate subsequent input.
- Weakening existing tests or acceptance criteria.

## 5. Phase C — Verification

### 5.1 Native Korean IME test matrix

Use real keyboard input, not pasted text or synthetic composition events.

| Test | Expected result |
|---|---|
| 한 followed by Space | Completed syllable remains |
| 한글 | Both syllables remain |
| 안녕하세요 | Every syllable remains |
| 한글이 becomes | Exact sentence is preserved |
| 대한민국 | No missing consonants or syllables |
| 가 /  na /  da /  ma /  la /  ba | Continuous composition succeeds |
| 한한한 | Repeated identical syllables succeed |
| 한글 English 123 | Mixed-language input succeeds |

Repeat relevant cases in:

- An empty paragraph.
- The middle of existing text.
- The end of existing text.
- A noncollapsed selection.
- Headings and list items.
- Wrapped visual lines.
- The actual Article page integration.

### 5.2 Editing lifecycle regression tests

Verify:

- Backspace during active composition.
- Backspace after composition commit.
- Composition cancellation.
- Consecutive compositions.
- IME language switching.
- Arrow navigation after composition.
- Selection replacement.
- Undo and redo, where supported.
- Save, reload, and DJSON readback equivalence.

### 5.3 Verification order

1. Establish the root cause.
2. Implement the targeted correction and regression tests.
3. Run targeted automated tests.
4. Provide a build for product-owner native IME testing.
5. Obtain successful native IME results.
6. Run the complete regression suite and Linux CI.
7. Submit the completion report for architectural acceptance.

Do not substitute additional synthetic tests for successful native IME verification.

## 6. Required Deliverables

- Documented root cause with diagnostic evidence.
- Targeted implementation correction.
- Regression tests reproducing the discovered failure mechanism.
- Native IME verification procedure and results.
- Evidence of canonical DJSON readback equivalence.
- Full regression and CI results.
- WE-M1.4-P.4.2b-R2 completion report.

## 7. Acceptance Gate

R2 is complete only when the product owner confirms successful native Korean IME input in the actual WebEditor.

The exact sentence "한글이 becomes" must be entered continuously, displayed correctly, preserved in canonical DJSON, and retained after save and reload.

Implementation delivery, CI verification, native functional acceptance, and architectural acceptance must be recorded separately.

Do not advance to the next milestone until PL issues formal acceptance.
