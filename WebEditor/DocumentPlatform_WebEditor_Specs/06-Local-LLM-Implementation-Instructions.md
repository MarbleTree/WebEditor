# Local LLM Implementation Instructions — Shared Document Model

## Role
Work as a careful senior .NET engineer. Inspect first, distinguish evidence from assumptions, and do not rush into implementation.

## Constraints
- .NET 10 unless the solution explicitly requires otherwise.
- Preserve current PDF behavior and tests.
- Preserve ODF package foundation and safety/conformance behavior.
- DocumentPlatform must not reference WebEditor.
- No duplicate canonical model or cyclic project references.
- Avoid new dependencies without rationale and approval when architecture is affected.
- No silent content loss.
- Host persistence/auth/storage remain outside canonical model.

## Current assignment: M0 Discovery only
**Do not modify source code or implement.**

Inspect:
1. DocumentPlatform solution/project graph.
2. WebEditor structure.
3. DJSON v1 types.
4. Serialization/deserialization/version behavior.
5. Block and inline inventory.
6. Formatting model.
7. Images/resources/attachments.
8. Tables/lists/nesting.
9. Editor-only state serialized accidentally.
10. Tests and representative fixtures.
11. Conversion routes and ODT Stage 6 work.

## Required report
Create `DJSON-1.0-COMPATIBILITY-INVENTORY.md` with:
- Exact v1 envelope/version fields.
- Exact types and property names/types.
- Block/inline inventory.
- Formatting inventory.
- Table/list/resource structures.
- Serializer behavior/defaults.
- Fixture examples.
- Editor/host fields.
- Gaps and ambiguous semantics.
- Proposed canonical mapping.
- Compatibility risks/loss points.
- Project-reference recommendations based on actual graph.
- Revised roadmap/estimates.
- Questions for user decisions.

Update draft specs only when source evidence warrants it; mark facts vs proposals.

## Stop and ask for review before coding if
- v1 semantics conflict with proposal.
- Migration could lose content.
- Significant public API or project graph changes are needed.
- New dependency is needed.
- Breaking model decisions are required.
- ODT Stage 6 would be disrupted.

## Quality
Cite paths and symbols. Report only tests/builds actually executed. Keep a dated migration log. After discovery, summarize findings and wait for approval.
