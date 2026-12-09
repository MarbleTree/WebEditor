# WebEditor v2 roadmap

Revision: 1.21 | Date: 2026-12-09 | Status: reconciled with ADR-007 (v2-only; no legacy compatibility obligations); WE-M1.4 sub-milestone states recorded below, including the WE-M1.4.3-R1 architectural closure with its entry correction, the WE-M1.4.4 mark mutation implementation, the WE-M1.4.4-R1 mark mutation corrective hardening **finally accepted and closed** through its mandatory entry corrections C01 and C02, the WE-M1.4.5-R1 mapping-composition and transaction-safety hardening together with its **closure patch (C01–C03)**, which is now **finally accepted and closed** at the **WE-M1.4.6 CP0** checkpoint with **verification closure recorded on the CP0 CI entry gate**, and the **WE-M1.4.6 integration and verification implementation (WP1–WP6)**, which is **architecturally accepted and verification closed** — **WE-M1.4 is therefore formally complete within its authorized scope**, with **WE-M1.4-P (Developer Playground) recorded as the approved intermediate roadmap direction between WE-M1.4 and WE-M1.5, its P.0 architecture-and-plan checkpoint authorized, delivered and architecturally accepted with amendments F01–F08 and dispositions Q-P01–Q-P09, and its P.1 Playground Foundation checkpoint implemented, verified and conditionally accepted at the WE-M1.4-P.1-R1 review, whose authorized corrections F01–F06 are implemented, verified and Linux CI green with TD-67 closed within its development-harness packaging scope, while P.2–P.4 remain proposed and not authorized (P.2 pending architectural review of R1)**, and WE-M1.5 and WE-M1.6 unauthorized

| ID | Focus | Engineering days | Dependency | Deliverables | Gate |
|---|---|---:|---|---|---|
| WE-M0 | Discovery and baseline | 2–3 | DP-M0 | Inventory, fixtures, baseline tests, ADR reconciliation | Owner approves M1 directive |
| WE-M1 | Editor foundation | 5–8 | DP-M1; DP-M2 for wire gate | Model, IDs, positions, transactions, history, renderer | Reversible edits; lossless supported round trip |
| WE-M2 | Core text editing | 5–10 | DP-M2 | Text operations, selection, marks, clipboard, IME | Unicode-safe editing and browser input tests |
| WE-M3 | Structured blocks | 7–12 | DP-M2–M3 | Lists, tables, images, nested containers | Valid structure, spans and references after edits |
| WE-M4 | Formatting and styles | 5–10 | Approved style and numbering contract | Direct formatting, named styles, inheritance | Computed styles and overrides agree with fixtures |
| WE-M5 | Flow integration | 4-7 | DP-M3-M6 | Host API, persistence, accessibility | Release A: verified flow editor |
| WE-M6 | Paged layout | 10–20 | DP-M7 | Pagination, sections, headers, print | Stable pagination without model corruption |
| WE-M7 | Advanced editing | 10–20 | DP-M8 | Review, notes, fields, frames, controls | Release B: scoped paged interoperability |
| WE-M8 | Fixed layout | 15–30 | DP-M9 | PDF geometry, annotation, positioned edits | Verified geometry and explicit fidelity limits |
| WE-M9 | Hardening and release | 5–10 | Cross-project | Performance, security, accessibility, API docs | Release C: scoped production readiness |

Estimates are planning ranges, not calendar commitments: flow release 28–50 engineering days; complete scoped roadmap 68–130. Re-estimate after M0. DP dependencies are capability gates, not a requirement to wait for entire milestones before local development. Use approved fixtures and mocks for parallel work; do not claim interoperability until actual integration passes. DP-M6 is the shared browser integration gate, not a prerequisite to starting WebEditor. DP-M2 wire validation is needed before M1 final wire-conformance acceptance; DP-M3 is "Canonical DJSON v2 Adoption", not a legacy migration project (ADR-007 and upstream governance 4.1).

## Submilestones

### WE-M0 — Discovery and baseline
- WE-M0.1: Repository inventory
- WE-M0.2: Contract and dependency reconciliation
- WE-M0.3: Baseline build and tests
- WE-M0.4: v1 fixtures and capability inventory
- WE-M0.5: ADR review and M1 directive

### WE-M1 — Editor foundation
- WE-M1.0: Tooling and infrastructure foundation (implemented 2026-11-29, see WE-M1.0-Completion.md)
- WE-M1.1: DJSON model and loader (implemented 2026-11-29, see WE-M1.1-Completion.md)
- WE-M1.2: Traversal, IDs and references (directive proposed, not authorized)
- WE-M1.3: Positions and selection
- WE-M1.4: Commands and transactions
  - WE-M1.4.1: Transaction and position-mapping foundation (implemented, see `WE-M1.4-Completion.md`)
  - WE-M1.4.1-R1: Corrective foundation patch and caller-data follow-up (implemented, see `WE-M1.4.1-R1-Completion.md`)
  - WE-M1.4.2: Text mutation primitives — `insertText`, `deleteSelection`, `replaceSelection` (implemented 2026-12-05, see `WE-M1.4.2-Completion.md`; architecture approved by the corrective review)
  - WE-M1.4.2-R1: Text mutation corrective hardening — metadata preservation, bounded normalization window, empty-edit short circuit, zero-length runs, inherited limits (implemented 2026-12-05, see `WE-M1.4.2-R1-Completion.md`; architecture approved by the corrective review)
  - WE-M1.4.2-R1 closure patch: protected text-run metadata, empty-edit caret proof, exact effective-constraint inheritance, warning safety (implemented 2026-12-05, see `WE-M1.4.2-R1-Completion.md` §14; **conditionally accepted** — accepted implementation baseline `6be9da4ab24a58e35970a4cfdb5b5e7fdc27d907`; no separate R2 milestone)
  - WE-M1.4.3-CP0: transaction foundation prerequisites — diagnostic allowance inheritance and warning-bearing mark protection (implemented 2026-12-06, see `WE-M1.4.2-R1-Completion.md` §15; **accepted**)
  - WE-M1.4.2-R1: **final architectural acceptance recorded 2026-12-06** (see `WE-M1.4.2-R1-Completion.md` §16), which authorizes WE-M1.4.3 implementation
  - WE-M1.4.3 structural mutation (`splitBlock`, `mergeBlocks`): **implemented 2026-12-06** (see `WE-M1.4.3-Completion.md`); the plan `milestones/WE-M1.4.3-StructuralPlan.md` is architecturally accepted with the directive's amendments recorded there
  - WE-M1.4.3-R1 structural mutation corrective hardening — explicit inline relocation authorization, bounded address-correction enumeration, complete resource accounting: **implemented 2026-12-07** (see `WE-M1.4.3-R1-Completion.md`); the architect approved the core structural architecture and F01 explicit inline relocation safety, and requested localized closure corrections, so WE-M1.4.3 is **not** described as finally accepted until the review of this patch is complete
   - WE-M1.4.3-R1 architectural closure patch — CP01 truly bounded address enumeration (cursor frames, five instrumented work figures, bounded traversal-frame allocation), CP02 final affected-occurrence accounting (origin and created/retired paragraph occurrences charged; early lower-bound check), CP03 exact result-node prediction in the canonical gate's accounting domain through the shared `countShapeNodes` helper: **implemented and verified 2026-12-07** (see `WE-M1.4.3-R1-Completion.md` §10 and `milestones/WE-M1.4.3-StructuralPlan.md` §23); **conditionally accepted** at the architectural review subject to one mandatory entry correction, which is now implemented and verified (`WE-M1.4.3-R1-Completion.md` §11, commit `a131166a93d02cf8298dd2e0721b5080388ca134`) — the split result-node prediction counts nested canonical mark-value records through the shared `countShapeNodes` helper; no separate R2 milestone was created
  - WE-M1.4.4 mark mutation (`setMarks`, `clearMarks`): **implemented and verified 2026-12-07** (see `WE-M1.4.4-Completion.md`, plan `milestones/WE-M1.4.4-MarkMutationPlan.md`) — non-collapsed selections inside one supported text-bearing container (`paragraph`, `heading`, `code`); the pinned mark kinds with 6 payload-validated and 19 bare kinds as originally implemented (the authorization scope was narrowed to 14 kinds by WE-M1.4.4-R1, see the next row); the accepted CP0 protection predicates reused unchanged; bounded local normalization; shape-gate result-node prediction including nested mark-value records; an identity-coordinate `mark` mapping step over a distinct owned snapshot. 1,713 TypeScript tests across 80 files, 122 .NET tests, 53 upstream fixtures, bundle 364,772 bytes; **awaiting architectural acceptance at the time of this row** — superseded by the WE-M1.4.4-R1 acceptance and by the **WE-M1.4 final acceptance 2026-12-08**, which closes the mark mutation surface without a separate acceptance record for WE-M1.4.4 itself
  - WE-M1.4.4-R1 mark mutation corrective hardening — valid clamped local partition coordinates (F01), bounded mark planning with instrumented work counters (F02), positive mark-mutation authorization over an explicit 14-kind vocabulary with 11 known kinds deferred (F03), exact post-normalization result-node prediction (F04), single-materialization local normalization and corrected performance attribution (F05): **implemented and verified 2026-12-06** (see `WE-M1.4.4-R1-Completion.md`, plan amendments `milestones/WE-M1.4.4-MarkMutationPlan.md` §13); WE-M1.4.3-R1 is **formally accepted and closed**, AD-M01–AD-M04 approved, and the transaction architecture is unchanged. 1,800 TypeScript tests across 84 files, 122 .NET tests, 53 upstream fixtures, bundle 367,650 bytes; **finally accepted and closed 2026-12-07** — the architect accepted F01–F05 conditionally, required the mandatory entry corrections C01 (shared revision-family protection across every mutation primitive, resolving TD-61) and C02 (documentation reconciliation), and both are implemented and verified (`WE-M1.4.4-R1-Completion.md` §13, commits `336e154` and `0490712`); no standalone WE-M1.4.4-R2 milestone exists. WE-M1.4.4 itself is still not described as finally accepted
   - WE-M1.4.5 atomic multi-command execution (`applyTransaction` over an ordered command list): **implemented and verified 2026-12-07** (see `WE-M1.4.5-Completion.md`, plan `WE-M1.4.5-MultiCommandPlan.md`) — one private canonical working copy for the whole transaction, origin-coordinate command ownership, transaction-local current-state resolution over the working model, ordered mapping composition that replays each actual transformation with its own address-correction stage (TD-55 resolved), cumulative transaction-wide accounting over the same eight allowances, all-or-nothing failure atomicity, and documented no-change versus content-restoring semantics. 1,955 TypeScript tests across 89 files, 122 .NET tests, 53 upstream fixtures, bundle 382,396 bytes; **awaiting architectural acceptance of WE-M1.4.5 at the time of this row** — accepted through the WE-M1.4.5-R1 hardening and its closure patch at the **WE-M1.4.6 CP0** checkpoint, and closed by the **WE-M1.4 final acceptance 2026-12-08**
   - WE-M1.4.5-R1 mapping composition and transaction safety hardening — stage-local structural rebound (F01), stage-relative mapping records with exact snapshot ownership (F02, TD-64 resolved), occurrence-provenance net address corrections (F03), complete canonical shape bounds on every intermediate working state (F04), and cumulative work accounting that charges what the transaction actually does with predictable mapping-step refusal before materialization (F05): **implemented and verified 2026-12-07** (see `WE-M1.4.5-R1-Completion.md`, plan `WE-M1.4.5-R1-MappingPlan.md`) — replay protection confined to the structural stage that performed the rebound, four documented coordinate spaces with no working-view or stage-relative record reachable through the public API, a transaction-local occurrence ledger so no created or retired container is published as an origin-to-result correction, the accepted shape gate plus the inherited per-run text-length constraint applied at every working-view rebuild, and no-change commands charged for the inspection work they perform. 2,014 TypeScript tests across 93 files, 122 .NET tests, 53 upstream fixtures, bundle 388,157 bytes; **awaiting architectural review of WE-M1.4.5-R1 at the time of this row** — **finally accepted and closed at the WE-M1.4.6 CP0 checkpoint** (see the closure-patch row below) and by the **WE-M1.4 final acceptance 2026-12-08**
   - WE-M1.4.5-R1 closure patch (C01, C02, C03) — untracked merge-target provenance, net-correction ordering and enumeration reconciliation, and the resource-bound and public mapping contract reconciliation: **implemented and verified 2026-12-08** (see `WE-M1.4.5-R1-Completion.md` §14) — a `merge` step keeps the origin-qualified `targetContainer` of a retired original paragraph the occurrence ledger had never enumerated, the published net `addressCorrections` list is ordered by origin document path, an already-tracked occurrence reached by a later correction group is marked enumerated, the intermediate counting domains and the counting-ceiling semantics are stated exactly, and the four coordinate spaces are made normative so a public step's execution-stage offset is never presented as a replayable offset in the snapshot its `container` names. 2,032 TypeScript tests across 94 files, 122 .NET tests, 53 upstream fixtures, bundle 388,837 bytes; the architect recorded **conditional architectural acceptance** of WE-M1.4.5-R1 at that review — the core architecture is approved and no standalone WE-M1.4.5-R2 is required, with final acceptance awaiting this closure review. The **WE-M1.4.6 CP0** checkpoint below records the architect's acceptance and **verification closure** of WE-M1.4.5-R1 and its closure patch on the CP0 CI entry gate, finally closed by the **WE-M1.4 final acceptance 2026-12-08**
   - WE-M1.4.6 CP0 — intermediate counting ceiling correction and the integration plan: **implemented and verified 2026-12-08** (see `WE-M1.4.6-CP0-Completion.md`, plan `WE-M1.4.6-IntegrationPlan.md`) — **authorized and delivered**. A bounded canonical count now reports whether it stopped early, and the counting allowance is kept one node above the allowance the figure is compared with, so an exact count at the working-copy allowance and a capped count are distinguishable at every allowance including one sitting exactly at `MODEL_NODE_CEILING`; an oversized intermediate model therefore refuses at the point the over-run occurs, before a later command can shrink it back inside the allowance, while a legitimate exactly-at-allowance model is still accepted. No allowance is widened, no public entry point, signature, allowance key, diagnostic code or record shape changes, and TD-65 stays open. 2,056 TypeScript tests across 95 files, 122 .NET tests, 53 upstream fixtures, 64 canonical byte-stability tests, 68 revision-family protection tests, bundle 389,527 bytes; implementation commit `5013ea58ee8e75cea4d5240c1569aaa3e67bc70b`. This CP0 also carries the architect's acceptance of WE-M1.4.5-R1 and its closure patch, which gives **TD-55** and **TD-64** their final closure
   - WE-M1.4.6 integration and verification implementation (WP1–WP6): **implemented, verified, architecturally accepted and verification closed 2026-12-08** (see `WE-M1.4.6-Completion.md` revision 1.6, plan `WE-M1.4.6-IntegrationPlan.md` revision 1.2) — **authorized on the CP0 CI entry gate, delivered, and accepted**. The gate was satisfied first: Linux CI run `48102963571` (run 66, head `855c1ea1650ba5614c60c6332e1b8e09dfc5a460`) concluded `success`, and WE-M1.4.5-R1 **verification closure** was recorded at that point (O04 keeps implementation completion, architectural acceptance and verification closure as three separate records). WP1 audits the exported transaction and mapping surface against `ENGINE_API.md` and ADR-011 with a permanent suite and finds no unnecessary public expansion; WP2 exercises all seven authorized commands individually and in mixed transactions against independently authored expected canonical content, logical text, formatting, authored identities, structural addresses, mappings and refusal codes (AD-I01); WP3 verifies the full mapping lifecycle from origin coordinates through ordered actual transformations to the final result and compares the published net-correction order with the actual canonical traversal order (AD-I02), which found a real discrepancy — the internal comparator ranked sibling containers by container name, so a block's nested `blocks` container sorted ahead of that same block's `content`, `items`, `columns` and `rows` containers, and it is corrected narrowly to the shared documented traversal-order comparator so published net corrections are ordered by canonical document order; WP4 drives the compiled production module through the real browser and the live Blazor host with independently specified expectations and proves served-asset identity (AD-I03); WP5 consolidates the performance record on the WE-M1.4.6 bundle with elapsed measurements and phase proxies labelled separately; WP6 reconciles the documentation set and closes the 14-item WE-M1.4 exit gate. 2,181 TypeScript tests across 99 files, 123 .NET tests, 53 upstream fixtures, 64 canonical byte-stability tests, 68 revision-family protection tests, 77 R1 regression tests, 24 CP0-A counting-boundary tests, 4 Playwright browser tests, 9 live Blazor interoperability tests, bundle 389,556 bytes; implementation commits `1af4cbf` (O01, O02), `abfd626` (WP2), `19b8ef7` (WP1), `d90e7f6` (WP3 and the ordering correction), `45e3190` (WP4), `fcbeafa` (WP5), `343e8d8` (O03 verification-harness cap), with the implementation head `2b336653d018e8cb6db165790d30393ec0432ce6` verified by CI run `48186839645` (run 67). No new command, document semantic, allowance, history, inverse mapping or public editing API is introduced.
   - WE-M1.4 **formally complete within its authorized scope**: **accepted 2026-12-08** (see `WE-M1.4.6-Completion.md` §13) — the architect accepts WP1–WP6, O01–O04, AD-I01–AD-I04, the shared canonical document-order comparator, the actual compiled-module and live Blazor transaction verification, and the consolidated resource and performance baseline, and requires no WE-M1.4.6-R1 corrective checkpoint. The accepted surface is the seven authorized commands, `applyTransaction`, `mapPosition`, `mapSelection` and their result contracts; the WE-M1.4 exit gate is closed on measured evidence.
   - WE-M1.4-P Developer Playground: **approved intermediate roadmap direction between WE-M1.4 and WE-M1.5**. **WE-M1.4-P.0 (architecture and plan) authorized, delivered, and architecturally accepted 2026-12-08** (see `WE-M1.4-P.0-Completion.md` revision 1.1, starting SHA `798422015df26cf2e85c176c18494de47a239fde`) — the review accepted ADR-012 and AD-P01–AD-P08, resolved Q-P01–Q-P09, and folded its corrections into the planning documents as **amendments F01–F08** rather than opening a corrective milestone, which is why those documents are at revision 1.2. **WE-M1.4-P.1 (Playground Foundation) authorized, implemented and verified 2026-12-08, Linux CI green on the implementation head `3778c49a8c7bf9a5c286b410b0fe1ce13911182b` (run 78, `48370042998`), and submitted for architectural review** (see `WE-M1.4-P.1-Completion.md` revision 1.0, starting SHA `73a121d7223e23ffb89bff5fbeba8d3a25efd1af`, `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md` revision 1.2, plans `milestones/WE-M1.4-P-{Architecture,InteractionContract,RenderingCoverage,ImplementationPlan,VerificationPlan}.md`) — WP1 development packaging and isolation through the `WebEditorDevTooling` opt-in (default `false`) removing the Playground pages, the browser and Playground artifacts and the WE-M1.4.6 verification harness from one `Content` list, proven at compilation, publication and routing level by `tools/verify-production-isolation.mjs`; WP2 a read-only browser-local `EditorSession` with separate snapshot and projection generations, validated replacement and idempotent disposal; WP3 the approved limited flow renderer with safe DOM construction, inert link affordances and safe placeholders; WP4 a development-only `/playground` Blazor host with New, Open, Samples, Export, inspector and diagnostics controls; WP5 77 new TypeScript unit tests, 22 real-browser Playground tests and 6 new .NET tests. The engine is **injected rather than imported**, so no second engine instance can exist by construction. 2,258 TypeScript tests across 103 files, 129 .NET tests, 4 Playwright engine tests, 9 live Blazor interoperability tests, 22 Playground browser tests, accepted engine bundle unchanged at 389,556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, browser artifact 25,560 bytes, Playground artifact 38,505 bytes, both development-only. **P.1 is read-only with respect to the document**: no interactive mutation, no DOM-to-logical selection bridge, no keyboard editing, no clipboard mutation, no formatting mutation, no paragraph split or merge interaction, no history, no new engine command or public engine API, and no DocumentPlatform or DJSON change. Nine deviations (D-P01-01–D-P01-09) are recorded for review, including the bounded export envelope adopted against a measured Blazor server-mode interop message-size cliff. **WE-M1.4-P.1-R1 (Playground Foundation corrections) authorized, implemented, verified and Linux CI green 2026-12-09** (see `WE-M1.4-P.1-R1-Completion.md` revision 1.0, starting SHA `54af742e02fbfa31967dc2088b997ecc74ea810f`, implementation head `e42c07654a6ccc667120605e85d517261a43be87`, CI run 81 `48426105504`) — that review **conditionally accepted P.1**, approving the fundamental architecture, development isolation, engine dependency injection, read-only rendering profile and verification strategy, and authorized **F01–F06 only**: F01 frozen default and owned immutable effective presentation allowances with explicit ceilings a caller may narrow but not bypass; F02 bounded traversal with charge-before-allocate, four distinct accounting domains and a self-verifying closed node ledger; F03 prepare-then-commit replacement that preserves snapshot identity, both generations, the projection root and every DOM handle on refusal; F04 a real browser-local file input with `File.size` checked before reading and no document-sized interop payload; F05 component and browser-host disposal with superseded hosts released, obsolete Blob URLs revoked and resurrection prevented; F06 a 64 KiB aggregate budget for diagnostic, inspection and export responses measured in actual JSON wire bytes, with canonical export text never trimmed. **TD-67 is closed** on the accepted packaging approach and the existing isolation evidence. 2,321 TypeScript tests across 104 files, 130 .NET tests, 4 Playwright engine tests, 9 live Blazor interoperability tests, 32 Playground browser tests, accepted engine bundle unchanged at 389,556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, browser artifact 32,719 bytes `5b0a0799b40a41d5767e9f2e26e57ef923709ec0b7b939f412be3187ddbd204d`, Playground artifact 51,326 bytes `ac196a1b83b7f5249d4876d125c3f5756f8eb3173ba687cc297bd8676f19946b`, all development-only. D-P01-07 is **superseded by F03**, D-P01-06 is accepted subject to F06, and D-P01-02 is temporarily accepted with shared browser-module integration promoted to a mandatory WE-M1.4-P.2 entry requirement. **WE-M1.4-P.2 (selection and interaction), P.3 (editing integration) and P.4 (inspection and evaluation) remain proposed and not authorized**, each subject to its own architectural review — **P.2 remains unauthorized pending architectural review of R1** — and WE-M1.5 and WE-M1.6 remain unauthorized.
- WE-M1.5: Undo/redo — **not authorized**
- WE-M1.6: Basic renderer and Blazor integration — **not authorized**

### WE-M2 — Core text editing
- WE-M2.1: Insert/delete/replace
- WE-M2.2: Split/merge paragraphs
- WE-M2.3: Cursor and cross-block selection
- WE-M2.4: Marks and links
- WE-M2.5: Clipboard, shortcuts and input
- WE-M2.6: Unicode, CJK, IME and bidi

### WE-M3 — Structured blocks
- WE-M3.1: Headings, quotes and code
- WE-M3.2: Nested/task lists
- WE-M3.3: Table grid and cells
- WE-M3.4: Table merge/split/resize
- WE-M3.5: Images and resources
- WE-M3.6: Nested containers and block movement

### WE-M4 — Formatting and styles
- WE-M4.1: Fonts, colors and marks
- WE-M4.2: Paragraph formatting
- WE-M4.3: Named styles
- WE-M4.4: Inheritance and overrides
- WE-M4.5: Table styles and numbering
- WE-M4.6: Toolbar and style management

### WE-M5 — Flow integration
- WE-M5.1: Reusable component API
- WE-M5.2: Host callbacks and resource providers
- WE-M5.3: Save/load and DP integration
- WE-M5.4: Search/replace and outline
- WE-M5.5: Accessibility and read-only
- WE-M5.6: End-to-end host integration (v1 migration withdrawn — ADR-007)
- WE-M5.7: Release candidate

### WE-M6 — Paged layout
- WE-M6.1: Layout abstraction
- WE-M6.2: Paper, margins and orientation
- WE-M6.3: Pagination and breaks
- WE-M6.4: Sections
- WE-M6.5: Headers, footers and page numbers
- WE-M6.6: Table pagination and paragraph rules
- WE-M6.7: Print preview and interoperability

### WE-M7 — Advanced editing
- WE-M7.1: Bookmarks
- WE-M7.2: Comments
- WE-M7.3: Tracked changes
- WE-M7.4: Accept/reject
- WE-M7.5: Notes
- WE-M7.6: Fields and TOC
- WE-M7.7: Floating objects and text boxes
- WE-M7.8: Controls and advanced inline

### WE-M8 — Fixed layout
- WE-M8.1: Fixed rendering
- WE-M8.2: Zoom/navigation/transforms
- WE-M8.3: Hit testing and selection
- WE-M8.4: Highlights/annotations/comments
- WE-M8.5: Positioned text editing
- WE-M8.6: Images and objects
- WE-M8.7: Page operations and DP integration
- WE-M8.8: Fidelity and security

### WE-M9 — Hardening and release
- WE-M9.1: Performance
- WE-M9.2: Incremental rendering and virtualization
- WE-M9.3: Browser compatibility
- WE-M9.4: Extension architecture
- WE-M9.5: Security and accessibility audits
- WE-M9.6: API documentation
- WE-M9.7: Regression suite
- WE-M9.8: Release

## Release policy
A: flow editing for RiverAtrium and other hosts; B: paged editing with verified scoped DOCX/ODT mappings; C: fixed-layout and hardening. No release promises arbitrary lossless conversion or complete PDF editing. Collaboration transport, macros, spreadsheets and presentations are outside this roadmap.

## Withdrawn planning (ADR-007, owner decision 2026-11-29)

DJSON v1 and WebEditor v1 were experimental and never released; WebEditor v2 and DJSON v2 are the first
official editor and format. Mandatory v1 compatibility, legacy migration, downgrade, dual-engine support and
v1 feature parity are therefore **withdrawn** from this roadmap and from every active planning document. Any
remaining mention of v1 in active documents is either historical evidence or an explicit refusal requirement
("unsupported inputs may be explicitly refused"), which is a v2 behavior. Each milestone requires directive, evidence, architecture review and owner acceptance. A later milestone never implicitly authorizes work.
