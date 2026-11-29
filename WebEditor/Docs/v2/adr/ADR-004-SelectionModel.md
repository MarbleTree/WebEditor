# ADR-004: SelectionModel

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility.

## Proposed decision
Stable IDs and code-point positions, grapheme safe. See ARCHITECTURE.md for detailed constraints.

## Alternative
DOM offsets only. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
DOM mapping and IME complexity. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.

## M0 evidence (WE-M0, 2026-11-28)
- Concrete v1 evidence: selection is entirely DOM-based — `selection.js` builds `window.getSelection()` `Range` objects and walks DOM nodes; there are no code-point offsets and no grapheme or code-point handling anywhere in the editor modules. Worse, the IDs the ADR depends on are not stable: `serialization.js:637-642 nextBlockId()` mints `b${seq}` during the save-time projection, so every save renumbers blocks and any persisted anchor into a v1 document becomes invalid.
- Alternatives actually available: (a) model-position selection with a DOM↔model mapping (the ADR's proposal); (b) DOM offsets only (rejected by the ADR); (c) hybrid — keep DOM ranges for caret work and add model anchors for persistence.
- Compatibility impact: (a) satisfies r0.4 §21 (code-point offsets) and grapheme safety, but carries a mapping cost per keystroke and **cannot be applied to existing v1 documents while their IDs are regenerated**; the unstable-ID finding may invalidate "stable IDs" for v1 content as written, which is a finding for architecture review, not a decision M0 made.
- Owner decision required: approve (a) and accept the mapping cost, plus decide whether v1 block IDs are stabilized first (a production change outside WE-M0) or whether v2 selection is scoped to newly created v2 documents only.

## Owner decision (WE-M1.0, 2026-11-29)

Approved (a). The v1-ID question is withdrawn by ADR-007: v1 documents are not a product requirement, so no
v1 ID stabilization step is planned. The v2 stable-identity requirement (TD-09) remains and is implemented in
the v2 identity layer, not by changing v1. WE-M1.0 implements no selection.
