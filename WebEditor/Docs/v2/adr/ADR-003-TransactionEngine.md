# ADR-003: TransactionEngine

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility.

## Proposed decision
Atomic reversible commands and history. See ARCHITECTURE.md for detailed constraints.

## Alternative
Direct DOM mutation. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
Memory and coalescing strategy need measurement. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.

## M0 evidence (WE-M0, 2026-11-28)
- Concrete v1 evidence: there is **no** command layer and **no** history in v1. Undo/redo is a toolbar button carrying `data-command="undo"` (`WebEditor/Components/WebEditor.razor:20`) routed through `toolbar.js:40 button.dataset.command` → `43 executeCommand` → `118` definition → `124 document.execCommand(command)`. A case-sensitive search for `undo` across all 22 tracked editor modules returns only that plumbing — no history array, no inverse-operation table, no coalescing. The ADR's "needs measurement" claim therefore cannot be measured against v1: nothing exists to measure.
- Browser reality check performed by M0: `document.execCommand` is deprecated and its `undo` behaviour is unspecified in the engines v1 targets; no browser harness exists in this repository (no `package.json`, no Vitest/Playwright), so whether v1 undo works at all is recorded as **unverified**, not as a pass.
- Alternatives actually available: (a) introduce a model-owned command/history layer (the ADR's proposal); (b) accept browser-native undo and drop reversibility — this contradicts DJSON r0.4 §21, which states "Undo restores previous identities".
- Compatibility impact: (a) is required for §21 compliance and for ADR-004's stable-identity promise, but it changes the shipping `wwwroot/js/editor` modules, which WE-M0 was not authorized to touch. Undo semantics across a v1→v2 migration are a behavioural change for existing users and need an explicit owner decision.
- Owner decision required: approve (a), and decide history depth and memory policy (the ADR cannot leave this unmeasured once WE-M1 ships it).

## Owner decision (WE-M1.0, 2026-11-29)

Approved (a). The v1-to-v2 undo behavioural concern in the evidence above is withdrawn by ADR-007 (no v1 users
exist). History depth and memory policy remain an open parameter to be fixed when WE-M1.5 ships, measured
against real documents; WE-M1.0 implements no history.
