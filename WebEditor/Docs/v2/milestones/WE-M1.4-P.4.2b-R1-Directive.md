# WE-M1.4-P.4.2b-R1 — IME Functional Correction and Architectural Closure

**Revision:** 1.1  
**Status:** Authorized for implementation  
**Baseline:** `0210d713c797fd50320466d6aaf3270321dab5a0`  
**Baseline CI:** Run 156 (`50469193588`), green.

---

## 1. Objective

Correct the product-owner-reported Korean IME input failure and resolve all outstanding P.4.2b architectural findings.

This directive supersedes all previous P.4.2b-R1 corrective instructions.

## 2. Finding inventory and implementation priority

| Finding | Description | Severity | Priority |
|---|---|---|---|
| F-P42b-05 | Continuous Korean composition loses characters | Critical | 1 |
| F-P42b-02 | Terminal-event authority and duplicate insertion | High | 1 |
| F-P42b-01 | Composition ownership and focus lifecycle | High | 2 |
| F-P42b-04 | Composition transaction attestation and restoration | High | 2 |
| F-P42b-03 | Composition resource-bound bypass | Medium | 3 |

F-P42b-05 and F-P42b-02 must be investigated together because they may share a root cause.

## 3. Priority 1 — Native IME functional correctness

### 3.1 F-P42b-05 — Product-owner-reported failure

The product owner attempted to type the following Korean sentence continuously using the native Windows Korean keyboard:

**한글이 becomes**

Observed behavior:

- The first syllable generally appears correctly.
- Subsequent syllables lose initial consonants or otherwise fail to compose correctly.
- Continuous Korean input does not work reliably.

This is a failure of the primary P.4.2b usability requirement.

### 3.2 Root-cause investigation

Investigate:

- Native composition event sequencing across consecutive Hangul syllables.
- `compositionstart`, `compositionupdate`, `compositionend`, `beforeinput` and `input`.
- Editable DOM node identity during composition.
- Projection recovery before canonical commit.
- Projection rendering after canonical commit.
- Native focus and selection restoration.
- Whether the first keystroke of the next syllable arrives during termination of the preceding composition.

**PL hypothesis:** Rebuilding the editable DOM during composition termination may interrupt the native IME as it begins composing the next syllable.

This hypothesis must be confirmed through evidence, not assumed.

If the implementation environment cannot execute a real Windows Korean IME, provide a bounded development-only event diagnostic and request product-owner assistance to obtain the necessary trace.

### 3.3 Required functional behavior

Support continuous native Korean typing with:

- No missing consonants or vowels.
- No duplicated characters.
- No unexpected spaces.
- No caret relocation.
- No requirement to pause between syllables.
- No requirement to reposition the caret between compositions.

Required test strings:

- 한글
- 안녕하세요
- 한글이 becomes
- 한글과 English 123
- 대한민국

Support the same input in empty paragraphs, existing paragraphs and replacement selections.

Do not implement Korean-specific character reconstruction, keyboard mapping or Hangul composition algorithms. Native IME remains responsible for composing text.

## 4. Priority 1 — F-P42b-02: Terminal-event authority

The current documentation describes composition-related follow-on `insertText` events, while the duplicate-terminal regression tests primarily exercise `insertCompositionText`.

Reconcile the actual browser behavior, documentation and implementation.

Required:

1. Support relevant terminal-event ordering variations.
2. Handle composition-related `insertText` and `insertCompositionText` correctly.
3. Prevent duplicate canonical insertion.
4. Prevent unaccounted native DOM mutation after projection recovery.
5. Do not rely solely on retired DOM target identity to suppress follow-on events.
6. Distinguish follow-on events from genuinely new input.
7. Preserve consecutive identical compositions.

A successful composition must publish exactly one canonical insertion or replacement transaction.

Do not suppress a new input simply because its text matches previously committed text.

Regression tests must include actual temporary DOM mutation and projection recovery, not merely dispatching synthetic composition events.

## 5. Priority 2 — F-P42b-01: Ownership and focus lifecycle

Implement deterministic composition termination or ownership transfer handling for:

- Focus loss.
- Pointer repositioning inside or outside the editor.
- Another editor becoming active.
- Document or projection replacement.
- Editing mode withdrawal.
- Session detachment and disposal.

Validate event ownership before composition-related keyboard handling.

Foreign input controls and other editor instances must not have their events canceled or redirected by this editor.

Escape must:

- Cancel an owned active composition appropriately.
- Preserve its accepted behavior outside an active composition.
- Never cancel a foreign control's event.

A terminated composition must not block subsequent ordinary editing or navigation.

## 6. Priority 2 — F-P42b-04: Composition transaction authority

Strengthen the session-side composition attestation.

Bind composition authority to:

- Session identity.
- Composition identity.
- Original validated canonical selection.
- Snapshot generation.
- Projection generation, including authorized recovery requalification.

At the transaction dispatcher, independently verify:

- Exactly one permitted composition command.
- `insertText` for the captured collapsed selection.
- `replaceSelection` for the captured noncollapsed selection.
- Correct command target and selection.
- Valid composition ownership and generations.
- Single-use authorization.

Reject unauthorized command kinds, mismatched targets, stale requests and replayed authorization before invoking the canonical engine.

Do not establish a second canonical selection authority.

### Cancellation and restoration

After cancellation or refusal:

- Recover the projection where necessary.
- Preserve the original canonical document.
- Restore and independently verify the appropriate native selection when the editor still owns the interaction.
- Do not steal focus from a foreign control.
- Release composition and obsolete navigation state.
- Resume ordinary editing.

Canonical selection requalification alone is not proof of successful native selection restoration.

## 7. Priority 3 — F-P42b-03: Resource accounting

The late composition initialization path currently retains `event.data` without applying the normal `maxCompositionTextUnits` check.

Enforce the reviewed allowance before retaining composition text on every path:

- Initial composition data.
- Late composition initialization.
- Composition updates.
- Terminal composition data.
- Retained duplicate-suppression state.

Exhaustion must produce a typed refusal without partial publication or silent truncation.

Add tests for exact-limit behavior and immediately beyond-limit behavior, particularly for the late initialization path.

Do not increase existing allowances.

## 8. Mandatory regression coverage

In addition to the inherited P.4.2b and P.4.2a-R1 verification requirements, add focused coverage for:

- Continuous multi-syllable Korean composition.
- Consecutive identical compositions.
- Transition from one composition to the next without pointer repositioning.
- Duplicate terminal input events.
- Composition-related follow-on `insertText`.
- Temporary native DOM mutation and recovery.
- Focus loss and pointer repositioning during composition.
- Foreign Escape key events.
- Multiple editor instances.
- Native selection restoration after cancellation.
- Unauthorized composition transaction commands.
- Stale and replayed composition authorization.
- Late-start resource exhaustion.
- Ordinary typing and navigation immediately following composition.

Distinguish synthetic, browser-driven and real operating-system IME verification in the completion report.

## 9. Scope restrictions

- No DJSON specification changes.
- No canonical engine changes.
- No Korean-specific composition implementation.
- No weakening of projection integrity.
- No resource allowance increases.
- No regression of accepted P.4.2a-R1 navigation behavior.
- No unrelated formatting interoperability work.
- No undo/redo implementation.
- No broad refactoring without PL authorization.

P.4.3, WE-M1.5, WE-M1.6 and subsequent milestones remain unauthorized.

## 10. Verification and delivery

Preserve the inherited verification baseline:

- 2,807 TypeScript tests across 113 files.
- 130 .NET tests.
- 53 DJSON conformance fixtures.
- 204 Chromium Playground cases.
- 4 engine browser tests.
- 9 live Blazor integration tests.
- 80 navigation-related cases on Chromium and Firefox.

Execute the complete Chromium suite and Firefox composition/navigation coverage.

Attempt the full Firefox suite and distinguish inherited failures from regressions.

Verify:

- Canonical engine byte identity.
- Served-artifact identity.
- Verification host ownership.
- Production isolation.
- All five corrective findings.
- Green Linux CI on the delivered head.

Deliver:

1. `WE-M1.4-P.4.2b-R1-Directive.md`
2. `WE-M1.4-P.4.2b-R1-Completion.md`
3. Root-cause evidence for the Korean input failure.
4. Updated composition contract and verification plan.
5. Updated roadmap, migration log and technical-debt register.
6. Manual native Korean IME verification instructions.

Commit, push and submit for PL review.

## 11. Acceptance gates

**Architectural acceptance:** All five corrective findings are resolved and verified.

**Product-owner usability acceptance:** The product owner successfully types "한글이 becomes" continuously using the actual Windows Korean IME.

Green CI and synthetic composition tests alone do not satisfy native IME usability acceptance.

Do not declare architectural or product-owner acceptance on behalf of the PL or product owner.
