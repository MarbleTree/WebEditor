# WE-SECURITY-REGISTER — WebEditor v2 security register

Revision: 1.23 | Date: 2026-12-08 | Scope: WebEditor v2 (WE-M1.0, WE-M1.1 and later)
Authority for shared document semantics: `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`
(see `WebEditor/Docs/GOVERNANCE.md`).
Revision 1.2 records the boundary strengthening delivered by WE-M1.1-R1 (SEC-08 engine half, SEC-11).
Revision 1.3 records the boundary strengthening delivered by WE-M1.2 (SEC-08 engine half: bounded snapshot copying and the model-shape entry gate).
Revision 1.4 records the boundary strengthening delivered by WE-M1.2-R1 (SEC-11 extended from the limit families to every public option surface, SEC-08 engine half extended to snapshot encapsulation).
Revision 1.5 records the boundary strengthening delivered by WE-M1.3 (SEC-11 extended to the nine new position and selection entry points, SEC-08 engine half extended to the selection layer's snapshot-bound derived index and inline-content read).
Revision 1.6 records the boundary strengthening delivered by WE-M1.3-R1 (SEC-11 extended to the three selection enumeration allowances and the structural address parser, SEC-08 engine half extended to the corrected `moveCursor` ownership path and the collision-free structural identity key).
Revision 1.7 records the boundary strengthening delivered by WE-M1.4.1 (SEC-11 extended to the new transaction option family and its eight allowances, SEC-08 engine half extended to the transaction working copy and to transaction-mapping ownership).
Revision 1.8 records the corrective boundary strengthening delivered by WE-M1.4.1-R1 (SEC-11 extended to null-safe runtime record validation and to settings normalization-before-use; SEC-08 engine half extended to deep ownership of mapped and published records and to bounded temporary work while normalizing malformed commands).
Revision 1.9 records the corrective follow-up boundary strengthening (SEC-11 extended to single-capture normalization of caller data, so the value that is proved is the value that is copied, and every read of caller state is contained so a faulting accessor or Proxy trap answers a typed refusal; SEC-08 engine half extended so mapped and normalized records are built from that capture and no caller-owned object is frozen).
Revision 1.10 records the boundary strengthening delivered by WE-M1.4.2 (SEC-11 extended to the five allowances the text mutation primitives activate, each proved with the same rule and charged before the allocation it bounds; SEC-08 engine half extended so the text primitives publish only engine-owned result structures, keep the private canonical working copy unreachable, and refuse an over-budget text mutation before the result is allocated).
Revision 1.11 records the corrective boundary strengthening delivered by WE-M1.4.2-R1 (SEC-11 extended to the corrected `maxAffectedOccurrences` default and to the neighbour charge that makes the normalization window unbypassable; SEC-08 engine half extended so text-run normalization is confined to an explicit charged window instead of scaling with a run chain, so a logically empty edit allocates nothing, and so the result snapshot inherits the origin's applicable model limits instead of global defaults).
Revision 1.12 records the WE-M1.4.2-R1 architectural closure patch (SEC-11 extended to the effective snapshot constraints read at working-copy acquisition and result construction, which may be narrowed but never widened; SEC-08 engine half extended so protected text runs cannot be silently invalidated, so an empty edit is committed only after an explicit caret proof, and so a result whose tolerated canonical violations grew is refused before publication).
Revision 1.13 records the WE-M1.4.3-CP0 transaction foundation prerequisites (SEC-08 engine half extended so the result snapshot's diagnostic allowance is narrowed by the origin's, and so a warning-bearing mark set cannot be duplicated or partitioned).
Revision 1.14 records the boundary strengthening delivered by WE-M1.4.3 structural mutation (SEC-11 extended to the structural address-correction allowance, which is priced by enumeration before any correction record is allocated; SEC-08 engine half extended so structural commands allocate nothing before their charges are taken, keep every relocated inline occurrence whole, and refuse protected, unsupported-attachment and unsupported-metadata cases before any result structure exists).
Revision 1.15 records the corrective boundary strengthening delivered by WE-M1.4.3-R1 (SEC-11 extended so structural address-correction enumeration is remaining-budget-aware and stops one ID-bearing occurrence past the allowance without allocating a path or correction record, and so predictable result-node growth is predicted before the corresponding result structures are allocated; SEC-08 engine half extended so whole-occurrence inline relocation requires positive semantic authorization rather than a negative kind filter).
Revision 1.16 records the WE-M1.4.3-R1 architectural closure patch (SEC-11 extended so the bounded address enumeration also bounds child entries inspected and pending traversal frames, not only processed occurrences, and so the result-node prediction is made in the same accounting domain as the binding canonical gate through a shared internal helper rather than a second counting definition; SEC-08 engine half extended so the finalized affected-occurrence charge covers the retained origin paragraph as well as the created or retired one, and so an oversized inline collection is refused before any occurrence scan).
Revision 1.17 records the boundary strengthening delivered by WE-M1.4.4 mark mutation (SEC-11 extended so a mark request list is proved before use, with every kind, payload and duplicate refused before any mark is copied and the list bounded by the accepted `maxMarkRequests` ceiling; SEC-08 engine half extended so the mark module publishes nothing, protected text runs cannot be partitioned or silently invalidated by a formatting command, and result-node growth including nested mark-value records is predicted before the allocation it bounds).
Revision 1.18 records the corrective boundary strengthening delivered by WE-M1.4.4-R1 (SEC-11 extended so mark mutation's authorization vocabulary is an explicit positive list rather than the canonical recognition vocabulary, and so mark planning work — window location, replacement-plan entries and normalization candidates — is bounded and reported by counters that stop at the allowance; SEC-08 engine half extended so local partition coordinates cannot leave a run's span, so an over-budget mark plan allocates nothing, and so merged text is materialized once instead of scaling with a run chain).
Revision 1.19 records the boundary strengthening delivered by WE-M1.4.5 atomic multi-command execution (SEC-08 engine half extended so a command list acquires at most one private canonical working copy for the whole transaction, so the transaction-local working view derived over it is never published and is rebuilt whenever canonical content changes rather than being consumed stale, and so a failure at any command boundary discards the working copy and publishes neither a snapshot nor a mapping; SEC-11 extended so the eight allowances are charged cumulatively across the whole command list instead of per command, and so the working-copy and result allowances remain size constraints that bound every intermediate model rather than sums of intermediate sizes). The WE-M1.4.4-R1 entry corrections (C01) are recorded under revision 1.18's finding: the shared protection predicate now covers the revision-family mark kinds in every mutation primitive.
Revision 1.20 records the corrective boundary strengthening delivered by WE-M1.4.5-R1 (SEC-12 added and resolved: replay protection against a structural command's own correction is stage-local, so a position rebounded by one command is corrected by later commands instead of keeping stale protection that would let a later command silently mutate unrelated content, and every published address correction is proven to refer to a genuine surviving origin occurrence; SEC-08 engine half extended so every intermediate working state is bounded by the complete canonical shape gate and the inherited per-run text-length constraint rather than by the structural walk alone; SEC-11 extended so no-change commands pay the inspection work they actually perform, and so a completed plan that will change canonical content refuses a spent mapping-step allowance before the result is materialized).
Revision 1.21 records the **WE-M1.4.5-R1 closure patch** (C01, C02, C03). SEC-12's integrity half is strengthened again rather than newly opened: the occurrence ledger that decides which addresses may be published is populated lazily, so an original paragraph no earlier command moved was absent from it, and a `merge` step retiring that paragraph published **no** `targetContainer` — a legitimate origin-qualified address for genuinely retired content was omitted, including in an ordinary single-command merge. Retirement now establishes provenance before retiring, so the retired paragraph's origin address is published whenever the paragraph is a genuine origin occurrence and stays `null` for content created inside the transaction. No new finding is opened and no boundary weakened: the defect omitted an address a caller could rely on, it never published a fabricated one, and no command could act on a wrong container as a result. SEC-08's counting domain is additionally stated exactly (see `WE-TECHNICAL-DEBT.md` §24): the intermediate gate charges the complete canonical model-node counter **and** the preserved payload-node counter against the working-copy allowance, and the one inconclusive corner — a working-copy allowance sitting exactly at `MODEL_NODE_CEILING`, where a truncated tally equals rather than exceeds the allowance — was reported there as being resolved by the mandatory final canonical validation, which still refuses with `transaction.budgetExceeded` and publishes nothing. **That reasoning did not hold, and revision 1.22 corrects it.**
Revision 1.22 records the **WE-M1.4.6 CP0** checkpoint. The inconclusive corner revision 1.21 reported is **closed in code** (see `WE-TECHNICAL-DEBT.md` §25): `countShapeNodes` now reports whether each counter stopped early, and the counting allowance is kept one above the allowance the figure is compared with, so an exact count at the allowance and a capped count are distinguishable at every allowance including one exactly at `MODEL_NODE_CEILING`. This matters for SEC-08 because a later command can shrink an oversized intermediate model back inside the allowance before publication, so deferring detection to the final canonical validation could let an oversized intermediate state be consumed by a further command; the over-run is now refused at the point it occurs, and a refusal whose count stopped early says so rather than presenting a capped figure as exact. **No new finding is opened and no boundary is weakened:** no allowance is widened, the counting allowance is raised only through a raise-only helper that cannot lower a real allowance, legitimate exactly-at-allowance models are still accepted, and the upstream DJSON specification is untouched.
Revision 1.23 records the **WE-M1.4.6 integration and verification milestone** (WP1–WP6). **No new finding is opened, no boundary is weakened and no allowance is widened**: the milestone adds no production capability, and the only production change it makes is the document-ordering correction AD-I02 required (see `WE-TECHNICAL-DEBT.md` §26 and `milestones/WE-M1.4-PositionMappingContract.md` §22), which re-orders an already-published list and cannot therefore open or close a boundary. What the milestone contributes to this register is **evidence**: WP1 proves the exported transaction and mapping surface is exactly the audited surface, so no unauthorized history, inverse, collaboration or repair entry point exists for a caller to reach (`tests/m14-6-public-api-audit.test.ts`, 57 tests); WP3 proves the mapping integrity SEC-12 protects over a four-stage transaction and pins the published correction ordering to canonical document order (`tests/m14-6-mapping-integration.test.ts`, 32 tests); WP2 proves the protection and atomicity refusals still fire in mixed transactions against independently specified expectations (`tests/m14-6-integrated-commands.test.ts`, 21 tests); O02 proves that no consumer of a bounded count can read a capped figure as a complete one in a resource-safety decision (`tests/m14-6-o02-counting-consumers.test.ts`, 15 tests); and WP4 proves the asset the live Blazor host serves is byte-identical to the bundle the same run built, so the hardened engine is the engine the host actually runs.


Security requirements apply to WebEditor v2. Obsolete v1 behavior is not hardened; findings are carried forward
only where the same boundary exists in v2. No finding below may be closed by weakening an existing test.

| ID | Finding | Severity | Affected components | Status | Proposed resolution milestone | Verification requirements |
|---|---|---|---|---|---|---|
| SEC-01 | Image proxy is unauthenticated: `/storage/images/{id:guid}` forwards to StorageService without authorization, exposing every image by GUID | 🔴 HIGH | `WebEditor/Program.cs:58-91`, `WebEditor/Services/StorageServiceClient.cs` | Open | WE-M5.2 (host callbacks and resource providers) | Authorization check on the route; negative test that an unauthorized/foreign-tenant GUID is refused; no GUID enumeration |
| SEC-02 | Raw HTML injection: `InitialHtml` is injected as raw HTML into the page, bypassing the sanitizer | 🔴 HIGH | `WebEditor/Components/Pages/WebEditor.razor:211`, `WebEditor/Services/DocumentHtmlRenderer.cs` | Open | WE-M1.1 (strict loading + validation boundary) | Renderer sanitizes or refuses authored HTML; bUnit test asserts `<script>`/event-handler payloads do not reach the DOM |
| SEC-03 | Unsafe URL handling: `HtmlSafety.SanitizeLinkUrl` accepts protocol-relative (`//host`) and backslash (`\evil.com`) URLs | 🟠 MEDIUM | `WebEditor/Services/HtmlSafety.cs`, `WebEditor/wwwroot/js/editor/html-sanitizer.js`; `EditorEngine/src/validation/validator.ts` | Partially resolved at WE-M1.1 (engine link-scheme validation green) | WE-M1.1 (engine) / WE-M1.6 (renderer) | Table-driven tests: `//x`, `\x`, `javascript:`, `data:` refused; only allow-listed schemes accepted |
| SEC-04 | Duplicate JSON members accepted: System.Text.Json permits duplicate keys, but DJSON §15.4 requires rejection | 🟠 MEDIUM | `WebEditor/Services/DocumentJson.cs`; `EditorEngine/src/serialization/wire.ts` | **Resolved for v2 at WE-M1.1** (v1 C# path still open) | WE-M1.1 (delivered) | Strict loader rejects duplicate members; upstream `refuse-*` fixture with duplicate members must be refused |
| SEC-05 | Invalid Unicode accepted: unpaired surrogates are not rejected | 🟠 MEDIUM | `WebEditor/Services/DocumentJson.cs`; `EditorEngine/src/serialization/wire.ts` | **Resolved for v2 at WE-M1.1** (v1 C# path still open) | WE-M1.1 (delivered) | Validation rejects unpaired surrogates and invalid escapes; upstream fixture refused with diagnostic |
| SEC-06 | Unknown-content loss: unknown fields and block types are silently dropped on load/save | 🟠 MEDIUM | `WebEditor/Services/DocumentJson.cs`; `EditorEngine/src/model` (unknown-property preservation) | **Resolved for v2 at WE-M1.1** (v1 C# path still open) | WE-M1.1 (delivered) | Round-trip test preserves unknown members byte-for-byte in canonical output; no silent drop |
| SEC-07 | Resource lifecycle: orphaned StorageService objects; no dispose path for images/uploads | 🟡 LOW | `WebEditor/Program.cs` (upload route), `StorageServiceClient.cs` | Open | WE-M5.2 (host callbacks and resource providers) | Lifecycle test: upload then delete leaves no orphan; dispose endpoint exercised |
| SEC-08 | Document transport and limits: SignalR frame limit 512 KiB vs `DotNetSyncMaxBytes` 256 KiB; no document-size limit enforced end-to-end | 🔴 HIGH | `WebEditor/Program.cs`, `WebEditor/wwwroot/js/editor/dotnet-sync.js`, `EditorEngine/src/interop` | Open (engine half resolved at WE-M1.1 and strengthened at WE-M1.1-R1 and WE-M1.2: encoded input size is bounded before allocation, the output limit is enforced while output is generated rather than after, invalid limit configuration is refused instead of silently defaulted, and snapshot copying refuses at `limits.maxNodes` and at a depth bound derived from the approved nesting limits instead of recursing unbounded; extended at WE-M1.3 to the selection layer's snapshot-bound derived index and inline-content read; extended at WE-M1.3-R1 to the corrected `moveCursor` ownership path and the collision-free structural identity key; extended at WE-M1.4.1 so a transaction's private working copy is acquired only after every budget check, is never published, and cannot escape as a result; and transaction mappings are reachable only through a module-private construction token recorded in a `WeakSet`, so a fabricated mapping record refuses before any derived state is read; extended at WE-M1.4.1-R1 so mapped positions, mapped selections, published steps, address corrections and nested mark values hold engine-owned frozen copies of caller addresses and structural path steps instead of the caller's own records, and so the internal publication path refuses an unproven snapshot rather than publishing a mapping over it; extended at the WE-M1.4.1-R1 corrective follow-up so those engine-owned copies are built from the single capture the proof used — never from a second read of a caller record — and no caller-owned object is frozen, so caller records stay writable and unmodified while every engine-owned normalized value is immutable; extended at WE-M1.4.2 so the text mutation primitives allocate their result only after every affected-occurrence, structural-change and result-node charge has been taken, keep the private canonical working copy local to the call and never publishable, and publish only engine-owned frozen result structures; extended at WE-M1.4.2-R1 so text-run normalization is confined to an explicit charged window that cannot absorb an unlimited run chain, so a logically empty text edit acquires no working copy and allocates nothing, and so the result snapshot is constructed under the origin's applicable model limits rather than global defaults; extended at WE-M1.4.5 so a command list acquires **at most one** private canonical working copy for the whole transaction and that copy stays unreachable, so the transaction-local working view over it (`src/transactions/workingState.ts`) is a derived index over the same authoritative model that is never published, cannot escape through the public API and is rebuilt whenever a command changes canonical content so no stale origin-derived resolution is consumed, and so a failure at any command boundary discards the working copy and publishes neither a result snapshot nor a usable mapping; extended at WE-M1.4.5-R1 so the bound on that working copy is the complete canonical shape gate over the working document plus the inherited per-run text-length constraint, rather than the structural walk alone, so an intermediate model that exceeds the working-copy allowance refuses even when a later command would have shrunk it, and so no working-view or stage-relative replay record is reachable through the published mapping; and extended at WE-M1.4.6 CP0 so a bounded count states whether it stopped early and the counting allowance is kept one above the allowance the figure is compared with, so an intermediate model that exceeds the working-copy allowance is refused at the point of the over-run even when that allowance sits exactly at `MODEL_NODE_CEILING`, even when the over-run is in the preserved payload-node counter rather than the model-node counter, and even when a later command would have shrunk the model back inside the allowance, while a model exactly at the allowance is still accepted) | WE-M5.3 (save/load and DP integration) | Single authoritative limit constant; oversize document refused with a diagnostic; both transports tested at the boundary |
| SEC-09 | `"AllowedHosts": "*"` ships in the tracked default configuration | 🟡 LOW | `WebEditor/appsettings.json:18` | Open | WE-M5.3 (save/load and DP integration) | Host allow-list configured; test asserts a disallowed `Host` header is refused |
| SEC-10 | Fixture provenance drift: vendored upstream fixtures must stay pinned to an upstream revision | 🟡 LOW | `WebEditor/EditorEngine/fixtures/upstream/`, `tools/fetch-upstream-fixtures.mjs` | **Guardrail active at WE-M1.1** (conformance runner re-verifies provenance before every run); re-verified at WE-M1.1-R1 against the same revision | WE-M1.1 (delivered) | `npm run fixtures:verify` must pass in CI; hash mismatch fails the build |
| SEC-11 | Limit configuration was coerced silently: `wireLimitsOf()` replaced zero, negative, fractional and non-finite values with approved defaults, so a caller-supplied limit could be dropped without the caller learning, weakening the size/depth/diagnostic guards | 🟡 MEDIUM | `WebEditor/EditorEngine/src/validation/limits.ts`, `src/api.ts`, `tools/verify-upstream-fixtures.mjs` | **Resolved at WE-M1.1-R1 for the limit families and extended at WE-M1.2-R1 to every public option surface (M12-F01):** omitted options take the approved default; any other supplied value must be an integer within its approved ceiling, otherwise the operation refuses with `settings.invalid` / `validation.settingsInvalid` before document processing and returns no output. WE-M1.2-R1 additionally refuses non-plain option records, arrays, off-prototype objects and unknown option keys, covers `SnapshotOptions` and `WalkOptions`, and always reports a configuration fault at the approved default diagnostic budget so an invalid `maxDiagnostics` cannot suppress the fault it caused; extended at WE-M1.3 to the nine position and selection entry points; extended at WE-M1.3-R1 to the three selection enumeration allowances and the structural address parser; extended at WE-M1.4.1 to the transaction option family, whose eight allowances are each proved before use (omitted means the approved default, a supplied value must be an integer within its own ceiling, unknown keys are refused) and whose counts are charged before any record or working copy is allocated; extended at WE-M1.4.1-R1 so every runtime record check rejects `null` before consulting a prototype (malformed caller data answers a typed refusal rather than an unexpected exception), so nested option records are shape-proved before any allowance is read out of them, and so mark-request normalization and diagnostic accumulation are bounded by internal ceilings; extended at the WE-M1.4.1-R1 corrective follow-up so each supported field of a caller record is read **exactly once** into an engine-owned capture that both the value proof and the defensive copy consume (a getter, an accessor or a Proxy trap can therefore no longer answer one value to the proof and a different value to the copy), so nested color values cannot differ between validation and copying, and so a faulting accessor or Proxy trap over a command record, a nested allowance record, a structural address, a position endpoint or the command list itself answers a typed refusal instead of escaping as an exception; extended at WE-M1.4.2 so the five allowances the text mutation primitives activate (`maxResultNodes`, `maxAffectedOccurrences`, `maxStructuralChanges`, `maxMappingSteps`, `maxAddressCorrections`) are proved under the same integer-within-ceiling rule, refuse `validation.settingsInvalid` when misconfigured, and are charged before the allocation they bound rather than after it; extended at WE-M1.4.2-R1 so the `maxAffectedOccurrences` default is the contract's 1 024 rather than the ceiling, and so the immediate-neighbour charge for normalization is taken during planning and cannot be bypassed by merging; extended at WE-M1.4.5 so the eight allowances are charged **cumulatively across the whole command list** and are never reset per command, repeated work on the same occurrence is charged again when the transaction performs it again, and `maxWorkingCopyNodes` and `maxResultNodes` stay size constraints that bound every intermediate model rather than sums of intermediate model sizes, so an oversized intermediate model refuses even when a later command would shrink it; extended at WE-M1.4.5-R1 so the cumulative charges describe the work actually performed — a no-change command still pays the affected-window inspection it carried out, and correction-enumeration work is charged in full even when its net published list is smaller — and so a command whose completed plan will change canonical content refuses a spent mapping-step allowance before the result is materialized, while a no-change command is never refused for that reason) | WE-M1.1-R1 (delivered), extended at WE-M1.2-R1 | Boundary tests for every limit at 0, negative, fractional, `NaN`, ±infinity, above ceiling and wrong type; partial overrides still honoured; configuration faults carry a distinct diagnostic code from document faults; `tests/r1-option-validation.test.ts` (41 tests) |
| SEC-12 | Silent mis-targeting through stale replay state: a position rebounded into another container by one structural command kept its "do not correct me" protection across later commands, so a subsequent command whose origin position legitimately mapped into the created container could be applied to a different paragraph that also accepted the offset, mutating unrelated content instead of refusing; and a net address correction could name a container created inside the transaction as if it had been an origin occurrence | 🟠 HIGH | `WebEditor/EditorEngine/src/transactions/mapping.ts`, `src/transactions/execution.ts` | **Resolved at WE-M1.4.5-R1** (closure patch C01 strengthens the same ledger) | WE-M1.4.5-R1 (delivered) | Rebound protection is confined to the structural stage that performed it, replay is proven equivalent to the engine's own resolution at every stage boundary, and every published correction is filtered on a transaction-local occurrence ledger that records origin provenance, creation and retirement; the closure patch closes the ledger's lazy-population gap, so a merge that retires an original paragraph no earlier command moved still publishes that paragraph's origin-qualified `targetContainer`, while content created inside the transaction keeps a `null` origin address; WE-M1.4.6 WP3 additionally proves the same integrity over a four-stage transaction and pins the published correction ordering to canonical document order. `tests/m14-5-r1-rebound.test.ts` (13 tests, including the case where the wrongly targeted paragraph accepts the offset), `tests/m14-5-r1-records.test.ts` (17 tests), `tests/m14-5-r1-closure.test.ts` (18 tests, 11 of them merge-target provenance: single-command merge of two never-enumerated originals, merge after text-only commands, merge after an unrelated structural command, a previously shifted and enumerated target, exclusion of retired targets from the surviving net list, no working-view token leakage, and failure atomicity) and `tests/m14-6-mapping-integration.test.ts` (32 tests: four-stage rebounds, created and retired provenance, net-correction ownership and ordering, selection affinity, mapping immutability, and fabricated, JSON-revived, foreign-snapshot and result-side mapping refusal) |

## Notes

- Severity is assigned for WebEditor v2 risk, not for the retired v1 prototype.
- SEC-04, SEC-05 and SEC-06 are contract requirements inherited from the DJSON specification; the normative
  wording lives upstream and is not restated here beyond the disposition.
- WE-M1.0 adds no new security exposure: the new engine module exports only `ping()` and `LAYERS`, and the
  interop page imports a same-origin fingerprinted asset. Verified by `WebEditor.Tests/EngineInteropTests.cs`
  and `EditorEngine/e2e/blazor/interop.spec.ts`.
- WE-M1.1 adds no new security exposure either: the engine still performs no network, filesystem or process access,
  unknown content is carried as already-tokenised data and never evaluated, and object members live in `Map`s so
  `__proto__`/`constructor`/`prototype` cannot reach a prototype chain. The published bundle grew to 186,538 bytes
  and remains same-origin and fingerprinted. Verified by `tests/strict-reader.test.ts`, `tests/canonical-writer.test.ts`
  and the live Blazor interop test.
- SEC-01, SEC-07, SEC-08 and SEC-09 are host-integration concerns; WE-M1.1 deliberately did not touch transport,
  authorization or lifecycle, and removing a resource reference must not delete a shared StorageService object
  (finding M10-F07).
- WE-M1.1-R1 adds no new security exposure. It strengthens the engine boundary: the reader bounds UTF-8 encoded size
  before allocating an encoded buffer, the writer stops and refuses while the output exceeds its limit instead of
  returning partial JSON, the validator stops at its diagnostic budget instead of collecting unbounded diagnostics,
  non-serializable in-memory shapes (cycles, non-plain objects) are refused without stack exhaustion, and invalid
  limit configuration is refused as a caller fault rather than coerced. The engine still performs no network,
  filesystem or process access, and unknown content is still carried as already-tokenised data that is never evaluated.
  The published bundle is 193,876 bytes, same-origin and fingerprinted. Verified by
  `tests/resource-limits.test.ts`, `tests/limit-configuration.test.ts`, `tests/diagnostic-truncation.test.ts`,
  `tests/canonical-envelope.test.ts`, `tests/model-equivalence.test.ts` and the live Blazor interop test.
- WE-M1.2 adds no new security exposure. The snapshot layer performs no network, filesystem or process access; it
  resolves resource references to canonical descriptors only, never fetches `mark.href`, never touches `StorageService`
  and never decodes embedded resources. Unknown content and extension payloads remain opaque data that is never
  evaluated, and the snapshot's deep copy refuses unsupported runtime object types, cycles (`validation.cycleDetected`)
  and over-budget graphs before allocation rather than after. No snapshot id, revision, structural address or index
  appears in canonical DJSON output. The published bundle is 228,970 bytes, same-origin and fingerprinted. Verified by
  `tests/snapshot-ownership.test.ts`, `tests/traversal.test.ts`, `tests/identity-addressing.test.ts`,
  `tests/registry-references.test.ts`, `tests/model-shape.test.ts`, `tests/preservation.test.ts` and the live Blazor
  interop test.
- WE-M1.2-R1 adds no new security exposure. The corrective milestone changes no transport, authorization, lifecycle or
  host surface: the engine still performs no network, filesystem or process access, still resolves resource references
  to canonical descriptors only, never fetches `mark.href`, never touches `StorageService` and never decodes embedded
  resources. It strengthens the engine boundary in three ways. (1) Every public option surface refuses invalid
  configuration instead of coercing it, so a caller cannot widen a resource guard through a malformed value
  (SEC-11 extension). (2) A published snapshot cannot be forged: the concrete implementation is module-private and
  every public query refuses an object the validated factory did not publish, so a caller-built look-alike cannot
  present another document's indexes (query diagnostic `validation.snapshotUnowned`). (3) Handed-out query results,
  traversal nodes and resolved node wrappers are frozen, so a write into public state cannot corrupt an index.
  The reference inventory grew to cover the contract-defined holders inside a registry entry; it inferred no semantics
  for opaque payloads and introduced no upstream change. The published bundle is **238,161 bytes** (from 228,970 at
  WE-M1.2), same-origin and fingerprinted, served with SHA-256 `3cf04cc977a0e8c9a494ea0bac0f19907c062b5e105881f3373baec17b59ecfe`
  verified identical to the bundle built in the same run. Verified by
  `tests/r1-option-validation.test.ts`, `tests/r1-diagnostic-truncation.test.ts`,
  `tests/r1-snapshot-authenticity.test.ts`, `tests/r1-address-ownership.test.ts`,
  `tests/r1-reference-coverage.test.ts`, `tests/r1-traversal-allocation.test.ts`, the migrated WE-M1.2 suites and the
  live Blazor interop test.
- WE-M1.3 adds no new security exposure. The selection layer performs no network, filesystem or process access, reads no
  browser DOM, and derives only positions, selections and story spans from an already-owned snapshot. It strengthens two
  existing boundaries without widening either. (1) **SEC-11:** all nine new public entry points (`createPosition`,
  `resolvePosition`, `comparePositions`, `normalizePosition`, `moveCursor`, `createSelection`, `getSelectionRange`,
  `collapseSelection`, `selectRange`) prove their option record before reading any allowance from it, refuse unknown
  option keys, non-plain records, arrays and off-prototype objects with `selection.optionsInvalid`, and bound their own
  work (`MAX_CURSOR_STEPS = 65536` for movement, `maxFragments` for enumeration) so a caller cannot widen a guard by
  supplying a malformed value. The residual nested option-record limitation is recorded as TD-34, not closed here.
  (2) **SEC-08 engine half:** the story index is a module-private `WeakMap` keyed by snapshot identity, so it cannot be
  enumerated, retained past a snapshot's lifetime, or attached to a foreign snapshot; the single new read capability
  `Snapshot.inlineContentOf(address)` is ownership-checked and returns frozen derived records with snapshot-qualified
  addresses, so no mutable canonical object is handed out and a caller-built look-alike still refuses with
  `validation.snapshotUnowned`. Positions, selections, fragments and boundaries are never serialized into DJSON and
  canonical serialization is unchanged. The engine still never fetches `mark.href`, never touches `StorageService` and
  never decodes embedded or opaque content, which stays opaque data that is never evaluated. The published bundle is
  **270,667 bytes** (from 239,386 at WE-M1.2-R1), same-origin and fingerprinted, served with SHA-256
  `319530620f942734e9c7dad926349171c97f8fd31479ea452e646548666a5cab` verified identical to the bundle built in the same
  run. Verified by `tests/position-ownership.test.ts`, `tests/position-resolution.test.ts`,
  `tests/grapheme-unicode.test.ts`, `tests/cursor-movement.test.ts`, `tests/selection-ranges.test.ts`,
  `tests/story-order.test.ts`, `tests/selection-canonical-stability.test.ts`, `tests/snapshot-ownership.test.ts`,
  `tests/r1-address-ownership.test.ts` and the live Blazor interop test.
- WE-M1.3-R1 adds no new security exposure and closes no new vulnerability; it strengthens three existing boundaries
  without widening any. (1) **SEC-11 (limit and option surfaces):** `selectRange` now proves three allowance records
  (`maxFragments`, `maxSpans`, `maxBoundaries`) before any enumeration begins, rejects values outside 1 … 65536, and
  treats an **omitted** allowance as the ceiling rather than as unbounded, so a caller cannot obtain an enumeration
  whose allocation grows with the document. All three record counts are derived before a single record is allocated,
  so budget exhaustion consumes a bounded amount of work and allocates nothing. (2) **SEC-11 (address parsing):**
  `structuralPathKey()` rejects unknown container names and any index that is not a nonnegative safe integer before a
  lookup is attempted, so a malformed address cannot borrow an unrelated story entry; the previous ambiguity in the
  `addressText()` rendering (M13-F02) was an identity-collision hazard that made one occurrence answer for another. (3)
  **SEC-08 (state hand-out):** the exported `moveCursor()` wrapper now classifies its origin position through the shared
  `locate()` path, so a foreign-snapshot position refuses with `snapshot-mismatch` **before** the target snapshot's
  caret table is consulted - the confirmed discrepancy in WE-M1.3 where a foreign position could reach the movement
  implementation. The story index remains a module-private `WeakMap` keyed by snapshot identity, `Snapshot.inlineContentOf`
  still returns only frozen derived records, and no mutable canonical object is handed out. Positions, selections,
  fragments and boundary records are still never serialized into DJSON and canonical serialization is unchanged.
  The published bundle is **273,043 bytes** (270,667 at WE-M1.3), same-origin and fingerprinted, served with SHA-256
  `0a4d61b031000975346be5ec9f5f81515ab11b5daa5cbfe224ffe120c0f590c4` verified identical to the bundle built in the same
  run. Verified by `tests/m13-r1-caret-ordering.test.ts`, `tests/m13-r1-address-integrity.test.ts`,
  `tests/m13-r1-api-audit.test.ts`, `tests/m13-r1-grapheme-conformance.test.ts`,
  `tests/m13-r1-selection-budgets.test.ts`, `e2e/engine/selection-runtime.spec.ts`, `tests/position-ownership.test.ts`,
     `tests/snapshot-ownership.test.ts`, `tests/r1-address-ownership.test.ts`, `tests/selection-canonical-stability.test.ts`
     and the live Blazor interop test.
  - WE-M1.4.1 adds no new security exposure and closes no new vulnerability; it strengthens three existing boundaries
    without widening any. (1) **SEC-11 (transaction option family):** `applyTransaction` proves its option record before
    reading any allowance — the record must be a plain record (prototype `Object.prototype` or `null`), unknown keys are
    refused rather than ignored, and each of the eight allowances (`maxCommands`, `maxInsertedCodePoints`,
    `maxAffectedOccurrences`, `maxStructuralChanges`, `maxMappingSteps`, `maxAddressCorrections`,
    `maxWorkingCopyNodes`, `maxResultNodes`) must be an integer within its own ceiling or the transaction refuses with
    `settings.invalid` before a single command record is read. A malformed option record can therefore neither widen a
    restriction nor suppress the fault it caused. The new family does not reproduce TD-34's validation-before-use defect
    at the transaction entry point. (2) **SEC-11 (command and budget ordering):** command records are normalized and their
    inserted-text and command-count budgets are charged **before** the command list is copied and before any working copy
    exists, and the working-copy node pre-check runs before `canonicalText()` is ever called, so an over-budget
    transaction allocates nothing — measured at 0.0019–0.0026 ms per refusal regardless of document size. (3) **SEC-08
    (state hand-out and encapsulation):** the transaction layer never reaches a snapshot's canonical model — it acquires a
    private canonical working copy through the published `canonicalText()`/`loadDocument` route and refuses if that copy
    cannot be built within budget; the working copy is local to the call, is never returned, and cannot be published as a
    result. Transaction mappings are created only through the module-private `publishMapping` path, recorded in a `WeakSet`
    keyed by the published object, and bound to the exact origin and result snapshot objects in a `WeakMap`; `isOwnedMapping`
    is the runtime proof, so a hand-built look-alike refuses with `transaction.mappingInvalid` and a mapping paired with a
    foreign origin snapshot refuses with `transaction.mappingForeign`, both before any derived state is read. Mapping state,
    positions, selections and steps remain derived editor state that is never serialized into DJSON, and canonical
    serialization is unchanged. The published bundle is **301,974 bytes** (273,577 at the WE-M1.3-R1 closure), same-origin
    and fingerprinted. Verified by    `tests/m14-1-transaction-lifecycle.test.ts` (69 tests),
    `tests/m14-1-mapping-contract.test.ts` (33 tests), `tests/module-loading.test.ts`, `tests/snapshot-ownership.test.ts`,
    `tests/position-ownership.test.ts` and `tests/m13-r1-api-audit.test.ts`, which stay green unchanged.
- WE-M1.4.1-R1 adds no new security exposure and closes no new vulnerability; it corrects six foundation defects inside
  the already-accepted transaction architecture without widening any boundary. (1) **SEC-11 (runtime record validation):**
  every runtime record check in the transaction and mapping layers rejects `null` before calling
  `Object.getPrototypeOf`, so a null command, a null command-list element, a null selection, a null endpoint, a null mark
  request or a null nested mark value answers a typed refusal (`transaction.commandInvalid`,
  `transaction.selectionInvalid`, `transaction.markInvalid`, …) instead of throwing an unexpected exception through a
  total API. Accessor-bearing records, arrays, class instances and other non-data objects are accepted only under the
  documented record policy (prototype `Object.prototype` or `null`), which is stated where it is applied. (2) **SEC-11
  (normalization before use):** `normalizeTransactionSettings` proves the outer record, then the nested `limits` and
  `wire` shapes, then the field values, and only then copies the accepted values into engine-owned frozen records;
  `applyTransaction` consumes only those, so a caller-owned accessor is read at most once and a record whose shape failed
  is never read for its values. (3) **SEC-08 (deep ownership):** no caller-reachable record is published inside a
  mapping — addresses, structural path steps, step and correction records and nested mark values are copied into engine-owned
  frozen records, and freezing a caller record in place is not accepted as a substitute for copying it. (4) **SEC-08
  (bounded temporary work):** the inserted-text allowance is charged while the command list walks and stops as soon as the
  allowance is passed, so an oversized string is refused on budget without scanning its whole input, and mark-request
  normalization accumulates at most `MAX_MARK_REQUESTS_CEILING` (1024) requests per command. The engine still performs no
  network, filesystem or process access, no transaction or mapping state is serialized into DJSON, and canonical
  serialization is unchanged. The published bundle is **306,264 bytes** (301,974 at the WE-M1.4.1 head), same-origin and
  fingerprinted, served with SHA-256 `9a7ca4d245b9f3af621ff15a179a8acd441a2520e2e3043510e1d84e7ed2d5c0` verified identical
  to the bundle built in the same run. Verified by the six new suites `tests/m14-1-r1-null-validation.test.ts`,
  `tests/m14-1-r1-settings-normalization.test.ts`, `tests/m14-1-r1-deep-ownership.test.ts`,
  `tests/m14-1-r1-selection-normalization.test.ts`, `tests/m14-1-r1-resource-budget.test.ts`,
  `tests/m14-1-r1-empty-lifecycle.test.ts` (87 new tests) on top of the unchanged 872 inherited tests, plus
  `tests/m14-1-transaction-lifecycle.test.ts`, `tests/m14-1-mapping-contract.test.ts`,
  `tests/module-loading.test.ts`, `tests/snapshot-ownership.test.ts`, `tests/position-ownership.test.ts` and
  `tests/m13-r1-api-audit.test.ts`, which stay green unchanged.
  - WE-M1.4.2 adds no new security exposure and closes no new vulnerability; it strengthens two existing boundaries
    without widening any. (1) **SEC-11 (allowances activated by mutation):** the five allowances the text primitives
    need — `maxResultNodes`, `maxAffectedOccurrences`, `maxStructuralChanges`, `maxMappingSteps`, `maxAddressCorrections`
    — were proved but unused at WE-M1.4.1 and are now charged. Each keeps its documented unit and ceiling, a
    misconfigured value still refuses `validation.settingsInvalid` before any document work, and each charge is taken
    during mutation planning **before** the result structure it bounds is allocated, so an over-budget text mutation
    publishes no snapshot and no mapping. The implementation default of `maxAffectedOccurrences` was corrected from
    65 536 to the contract's 1 024, which **narrows** the allowance rather than widening it. (2) **SEC-08 (state hand-out
    and encapsulation):** the text primitives read and write only the private canonical working copy acquired through
    the accepted route; that copy stays local to the call, is never returned, and cannot be published as a result — only
    a snapshot built by the accepted canonical validation and construction path is published. Mapped positions, mapped
    selections, published steps and corrections remain engine-owned frozen copies, and no caller-owned object is frozen.
    No transaction or mapping state is serialized into DJSON, canonical serialization is unchanged, and the engine still
    performs no network, filesystem or process access. The published bundle is **322,910 bytes** (306,267 at the
    WE-M1.4.1-R1 head), same-origin and fingerprinted, served with SHA-256
    `a095eb9e6c59e16154bbc557acef87fda36a00cdc662ab886f1a915121a7cb5e` verified identical to the bundle built in the same
    run and identical in `dist/`, `WebEditor/wwwroot/js/engine/` and the `dotnet publish` output. Verified by the seven
    new suites `tests/m14-2-text-insertion.test.ts`, `tests/m14-2-text-deletion.test.ts`,
    `tests/m14-2-text-replacement.test.ts`, `tests/m14-2-unicode-text-mutation.test.ts`,
    `tests/m14-2-position-mapping.test.ts`, `tests/m14-2-atomicity.test.ts`,
    `tests/m14-2-resource-budgets.test.ts` (161 new tests) on top of the 1,001 inherited tests, plus
    `tests/m14-1-transaction-lifecycle.test.ts`, `tests/m14-1-mapping-contract.test.ts`,
    `tests/fixtures-conformance.test.ts`, `tests/module-loading.test.ts`, `tests/snapshot-ownership.test.ts`,
    `tests/position-ownership.test.ts` and `tests/m13-r1-api-audit.test.ts`, which stay green apart from the 26 assertions
    that encoded the former `transaction.primitiveUnavailable` boundary and are itemized in `WE-M1.4.2-Completion.md` §9.1.
  - WE-M1.4.2-R1 closure patch adds no new security exposure and closes no new vulnerability; it strengthens the same two
    boundaries without widening any. (1) **SEC-11 (effective snapshot constraints):** the transaction reads the origin
    snapshot's effective `ModelLimits`, `WireLimits` and `maxDiagnostics` through the engine-owned `effectiveConstraintsOf`
    accessor, which hands back frozen defensive copies rather than the snapshot's own records, so a caller cannot mutate an
    inherited allowance after the proof. The allowances are applied at both the private working-copy acquisition and the
    result snapshot construction, and a transaction option may only narrow an applicable allowance — an attempt to exceed an
    inherited allowance refuses rather than widening it. The combined `depthBound` is no longer re-inverted into a depth
    family, so no allowance is silently re-widened through a lossy representation. (2) **SEC-08 (state hand-out and
    encapsulation):** a text run carrying its own canonical `x` or unknown payload, or a mark payload carrying either, is
    protected: it cannot be modified, split, removed or merged, and the whole transaction refuses `transaction.resultInvalid`
    before any result structure is allocated, so an unknown payload can never be carried along text the engine rewrote.
    A logically empty edit is committed only after an explicit caret proof, so no `no-change` result is published over an
    endpoint that is not a valid caret. After text-run normalization the engine proves the target container's zero-length
    text-run count is unchanged and refuses `transaction.resultInvalid` otherwise, so a successful mutation cannot introduce
    or worsen a tolerated canonical violation; the accepted snapshot construction path additionally refuses a truncated
    validation, so diagnostic truncation cannot be mistaken for warning safety. No result snapshot and no mapping is
    published on any of these refusals, no transaction or mapping state is serialized into DJSON, canonical serialization is
    unchanged, and the engine still performs no network, filesystem or process access. The published bundle is **328,734
    bytes** (325,855 at the WE-M1.4.2-R1 corrective head), same-origin and fingerprinted, served with SHA-256
    `97d59246ac2976baa17b67b617a8a3d35b81801b29f0886f60f1813432abf1cf` verified identical to the bundle built in the same
    run. Verified by the new suites `tests/m14-2-r1-protected-metadata.test.ts` (13), `tests/m14-2-r1-empty-edits.test.ts`
    (28), `tests/m14-2-r1-effective-constraints.test.ts` (17), `tests/m14-2-r1-warning-safety.test.ts` (13) and the three
    individually justified expectation updates in `tests/m14-2-r1-metadata-preservation.test.ts` (14), on top of the
    unchanged 1,236 tests at the corrective head, plus `tests/fixtures-conformance.test.ts`,
    `tests/selection-canonical-stability.test.ts`, `tests/module-loading.test.ts`, `tests/snapshot-ownership.test.ts`,
    `tests/position-ownership.test.ts` and `tests/m13-r1-api-audit.test.ts`, which stay green.

    **WE-M1.4.3-CP0 (transaction foundation prerequisites).** No new security exposure and no new vulnerability. SEC-08 is
    extended to the CP0 path: the result snapshot's **diagnostic allowance** is now narrowed by the origin snapshot's own
    allowance, so a transaction cannot widen a document's diagnostic capacity and the bound composes across successive
    transactions; a validation whose findings exceed the effective allowance truncates and refuses, so a diagnostic bound can
    never be mistaken for a warning-safety proof. SEC-11 is unchanged in shape (no new option, allowance or public entry
    point) and the caller-facing reporting budget `maxFindings` is untouched. The semantic-protection rule is extended so a
    text run whose **mark set** contains an unknown mark type, an `ext:` mark type (well formed or malformed) or a
    simultaneous `color` + `highlight` pair is protected: such an occurrence cannot be split, modified, removed or merged,
    and the whole transaction refuses `transaction.resultInvalid` before any result structure is allocated, so a warning
    -bearing mark set can never be duplicated or partitioned. An unsafe neighbour is never selected for formatting
    inheritance, and insertion at an adjacent valid boundary remains supported because the protected occurrence itself stays
    unchanged. No mark value is invented, no mark is edited, canonical serialization is unchanged, no transaction or mapping
    state is serialized into DJSON, and the engine still performs no network, filesystem or process access. The published
    bundle is **328,929 bytes** (328,734 at the closure head), same-origin and fingerprinted, served with SHA-256
    `97a269522478965f7ee2c046e188ea5d6d1c55a296d40eacc0f7d466967373a6` verified identical to the bundle built in the same
    run. Verified by the new suites `tests/m14-3-cp0-diagnostic-inheritance.test.ts` (13) and
    `tests/m14-3-cp0-warning-bearing-marks.test.ts` (20), on top of the unchanged 1,287 tests at the closure head, plus
    `tests/fixtures-conformance.test.ts`, `tests/canonical-writer.test.ts`, `tests/selection-canonical-stability.test.ts`,
    `tests/module-loading.test.ts`, `tests/snapshot-ownership.test.ts`, `tests/position-ownership.test.ts` and
    `tests/m13-r1-api-audit.test.ts`, which stay green.

    **WE-M1.4.3 (structural mutation: `splitBlock`, `mergeBlocks`).** No new security exposure and no new vulnerability.
    SEC-08 is extended to the structural path: a structural command takes every charge (affected occurrences, structural
    changes, address corrections) **before** any result structure is allocated, and the address-correction enumeration is
    priced by counting ID-bearing subtrees before a single correction record exists, so an over-budget correction set never
    allocates. The private canonical working copy stays local to the call and is never published; only engine-owned frozen
    result structures reach the caller. Every relocated inline occurrence moves **whole**, so its own payload, marks, identity
    and extension carrier survive unchanged and no inline record is manufactured. A structural command refuses
    `transaction.resultInvalid` for a paragraph carrying an unsupported semantic attachment (block `x`/`unknown` bags,
    numbering and list attachments, `format.numbering`, `tableFormat`, `image`, child collections), for an `opaque` or `ext:`-prefixed
    inline occurrence whose contextual semantics the pinned contract does not establish, for a paragraph whose understood metadata
    cannot be proved equivalent across a merge, and for a text run straddling a split boundary that is protected or carries a
    warning-bearing mark set — in every case with no result snapshot, no mapping and a byte-identical origin. SEC-11 is extended
    in kind only: `maxAddressCorrections` now bounds a real correction enumeration (it was 0 for the three text commands) under
    the same integer-within-ceiling rule, and no new option, allowance or public entry point was added; the public surface stays
    `applyTransaction`, `isOwnedMapping`, `mapPosition`, `mapSelection`. The exported validator mark vocabulary `KNOWN_MARK_TYPES`
    became runtime-immutable (`Object.freeze`), so the transaction layer's protection predicate cannot be silently widened at
    runtime. No reference is rewritten or relocated, no mark value is invented, no mark is edited, canonical serialization is
    unchanged, no transaction or mapping state is serialized into DJSON, and the engine still performs no network, filesystem or
    process access. The published bundle is **346,044 bytes** (328,929 at the CP0 head, 328,734 at the closure head), same-origin
    and fingerprinted, served with SHA-256 `7033aa89d1222e7ede5a7693f5282beef5631da96820bea040ceada5c8d5b658` verified identical to
    the bundle built in the same run. Verified by the new suites `tests/m14-3-split-block.test.ts` (47),
    `tests/m14-3-merge-blocks.test.ts` (25), `tests/m14-3-structural-mapping.test.ts` (25),
    `tests/m14-3-structural-address-correction.test.ts` (20), `tests/m14-3-reference-safety.test.ts` (15) and
    `tests/m14-3-structural-atomicity.test.ts` (36), on top of the unchanged 1,320 tests at the CP0 head, plus
    `tests/fixtures-conformance.test.ts`, `tests/canonical-writer.test.ts`, `tests/selection-canonical-stability.test.ts`,
    `tests/module-loading.test.ts`, `tests/snapshot-ownership.test.ts`, `tests/position-ownership.test.ts` and
    `tests/m13-r1-api-audit.test.ts`, which stay green.

    **WE-M1.4.3-R1 (structural mutation corrective hardening, together with its CP01/CP02/CP03 architectural closure).** No
    new security exposure and no new vulnerability; the work strengthens three existing boundaries inside the same public
    surface (`applyTransaction`, `isOwnedMapping`, `mapPosition`, `mapSelection`). SEC-08 gains a positive inline relocation
    authorization: the former negative filter (refuse `opaque` and `ext:` kinds) is replaced by an explicit authorization
    derived from the pinned canonical model and validator, so only `text`, `lineBreak` and `tab` occurrences with
    established semantic safety move whole, and every other canonically accepted kind — `image` (whose non-empty
    `resourceId` always creates a paragraph-level reference edge), `noteRef`, the reserved kinds, unknown non-extension
    kinds, and known kinds carrying an extension or unknown carrier — refuses `transaction.resultInvalid` before any tail
    or survivor collection is materialized. Protected and warning-bearing text runs stay unchanged in the original paragraph.
    SEC-11 gains three bounded-resource strengthenings. Structural address-correction preflight is remaining-budget-aware
    and iterative, and after CP01 it advances one child at a time through cursor frames instead of pushing a whole sibling
    collection, so processed occurrences (allowance + 1), child entries inspected, traversal frames created and peak pending
    traversal frames are each bounded and reported in the refusal reason, with no structural path and no correction record
    allocated — the prior recursive count enumerated an oversized subtree in full before its caller consulted the allowance,
    and the first iterative version still expanded child frames eagerly, which a visited count could not detect. Affected-occurrence
    accounting charges every occurrence both commands read or re-host plus both paragraph records they touch (`content.length
    + createdRuns + 2` for a split, `firstBlock.content.length + secondBlock.content.length + 2` for a merge), and a split
    checks its lower bound before scanning the occurrence partition, so an oversized inline collection is refused without
    scanning. Predictable result-node growth is predicted before allocation in the same accounting domain as the binding
    canonical gate, reusing that gate's own walk through the shared internal `countShapeNodes` helper in
    `src/validation/model-shape.ts`, so no divergent node-counting definition exists and the upstream validator is unchanged;
    the canonical gate still enforces the allowance over the whole result tree as the authoritative backstop. No new option,
allowance, command kind, diagnostic code or public entry point was added; canonical serialization is unchanged; no
reference is rewritten or relocated; no mark value is invented or edited; the engine still performs no network, filesystem
or process access.

- **WE-M1.4.4 mark mutation (revision 1.17).** The two authorized mark commands introduce no new attack surface and no new
SEC-xx finding: they add no command kind, no allowance, no option, no diagnostic code, no public entry point and no registry
write path. The boundary strengthening is recorded against SEC-08 and SEC-11. **SEC-11:** the mark request list is proved
before use — every kind must sit inside the authorized mutation vocabulary (**corrected at WE-M1.4.4-R1: 14 kinds, not the pinned
25-kind recognition vocabulary**), the 6 payload-validated kinds are proved against their
pinned payload rules and the bare kinds must carry no payload attribute, a duplicated kind and an over-length list refuse
`transaction.markInvalid` before any mark is copied, and the list stays bounded by the accepted `maxMarkRequests` ceiling, so
a malformed or oversized mark request cannot accumulate an unbounded temporary record set. The affected-occurrence, structural-change
and result-node charges are taken from the plan before the allocation they bound, exactly as for the text and structural
primitives. **SEC-08:** `src/transactions/markMutation.ts` publishes nothing — it returns either a refusal or a record of what
ran, the private canonical working copy stays unreachable, and only engine-owned frozen result structures and an owned mapping
reach the caller. Mark mutation cannot author an extension mark, a new style, font or registry definition, or an opaque payload,
because a mark request carries no extension carrier; unknown and extension mark payloads are never propagated, and unsupported
semantic attachments are never discarded. Protected text runs (their own `x`/`unknown` payload, a mark payload bag, an unknown or
`ext:` mark type, or a simultaneous `color` + `highlight` pair) may only be kept whole and untouched, so a mark command cannot
partition, duplicate or silently invalidate them; a command that would change such a run refuses `transaction.resultInvalid`. A
selection containing atomic, opaque or other non-text occurrences leaves them verbatim and unmarked rather than interpreting them.
Local normalization is confined to runs this command created or reconstructed, requires full-record equivalence including every
mark subtree, and treats protected, opaque, atomic and zero-length occurrences as barriers, so it cannot absorb an unbounded run
chain. Result-node growth is predicted through the shared `countShapeNodes` gate walk — including nested canonical mark-value
records such as `ColorValue`, which is the WE-M1.4.3-R1 entry correction — using the same resolved allowance the final canonical
gate enforces, so prediction and gate cannot drift apart and no divergent counting definition exists. Verified by the suites
`tests/m14-4-entry-nested-mark-nodes.test.ts` (16), `tests/m14-4-mark-formatting.test.ts` (45), `tests/m14-4-mark-protection.test.ts`
(21), `tests/m14-4-mark-mapping.test.ts` (23) and `tests/m14-4-mark-budget.test.ts` (31) on top of the unchanged 1,577 inherited
tests — **1,713 tests across 80 files, 0 failures** — with strict `tsc` clean, the 53 pinned upstream fixtures re-verified against
`78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, and the published bundle at **364,772 bytes** served with SHA-256
`e0533f2431a3f521f41bd584e52cf49c62a85c99585efdd3a54d0e0c57344f2f` verified identical to the bundle built in the same run, to the
`wwwroot/js/engine/index.mjs` asset and to the asset the live Blazor host serves.

- **WE-M1.4.4-R1 mark mutation corrective hardening (revision 1.18).** No new SEC-xx finding: the corrective revision adds no
command kind, no allowance, no option, no diagnostic code, no public entry point and no registry write path. The strengthening is
recorded against SEC-08 and SEC-11. **SEC-11 (positive authorization vocabulary):** canonical *recognition* of a mark kind no
longer implies permission to mutate it. The mark commands act on an explicit 14-kind authorized list; the 11 deferred known kinds
(`font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`, `deletion`,
`formatChange`) refuse `transaction.markInvalid` for both commands in request proof, before any protection, partition or copy logic
runs, so a caller cannot reach a mark family whose partitioning, merging or contextual semantics the engine has not established. A
request naming a deferred kind publishes nothing: no snapshot, no mapping, no step. **SEC-08 (bounded planning work):** the affected
window is located by binary search over the container's prefix index, its lower bound is refused **before any replacement-plan
entry exists**, and origin occurrences, planned runs and normalization candidates are charged incrementally with an immediate stop.
The engine reports the work it performed — origin occurrences inspected, replacement-plan entries created, planned reconstructed
runs, mark-set materialization evidence, normalization candidates — and measurement shows **2 of 600 occurrences inspected under
an allowance of 5**, so the temporary allocation is bounded by the allowance rather than by the document. **SEC-08 (coordinate
integrity):** local partition coordinates are clamped into each source run's span, so a multi-run selection can no longer produce a
negative or out-of-range slice and the container's logical text is preserved exactly, which is what keeps the identity-coordinate
mapping sound. **SEC-08 (normalization materialization):** each merge group's text fragments are collected and the merged run is
materialized **once**, replacing a pairwise fold that re-materialized the accumulated text at every step; the window bounds and every
protected, atomic, opaque and zero-length barrier are preserved, and no global normalization pass exists. **SEC-08 (prediction basis
/ canonical-gate agreement):** the predicted result-node count is measured after local normalization through the shared
`countShapeNodes` gate walk, so prediction and the binding gate agree on the same quantity and no conservative pre-normalization
refusal silently narrows an inherited allowance more than the recorded limitation (TD-62) states. Verified by the suites
`tests/m14-4-r1-partition.test.ts` (15), `tests/m14-4-r1-authorization.test.ts` (48), `tests/m14-4-r1-planning.test.ts` (12) and
`tests/m14-4-r1-nodes-normalization.test.ts` (12) on top of the unchanged 1,713 tests — **1,800 tests across 84 files, 0 failures**
— with strict `tsc` clean, the 53 pinned upstream fixtures re-verified against `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, and the
published bundle at **367,650 bytes** served with SHA-256 `f078e0ddb3627b965d3e78329aa6f8a675b34803a0512a42a5d2200b320b07b5` verified
identical to the bundle built in the same run, to the `wwwroot/js/engine/index.mjs` asset and to the asset the live Blazor host
serves.
    The published bundle is **351,000 bytes** (348,038 at the WE-M1.4.3-R1 head before the closure patch, 346,044 at the
    WE-M1.4.3 head, 328,929 at the CP0 head), same-origin and fingerprinted, served with SHA-256
    `3605ef49f233ca90b0e8adacb39886b6bf85f34215bda9654c3188e942c7f548` verified identical to the bundle built in the same
    run and to the asset in the .NET publish output. Verified by the suites
    `tests/m14-3-r1-inline-relocation.test.ts` (26), `tests/m14-3-r1-address-enumeration.test.ts` (21),
    `tests/m14-3-r1-resource-accounting.test.ts` (24) and `tests/m14-3-r1-cp03-node-prediction.test.ts` (18), on top of the
    unchanged 1,488 tests at the WE-M1.4.3 head — **1,577 tests across 75 files, 0 failures** — with the inherited assertions
    that encoded the superseded charges updated individually with recorded justification, plus
    `tests/fixtures-conformance.test.ts`, `tests/canonical-writer.test.ts`, `tests/selection-canonical-stability.test.ts`,
    `tests/module-loading.test.ts`, `tests/snapshot-ownership.test.ts`, `tests/position-ownership.test.ts` and
    `tests/m13-r1-api-audit.test.ts`, which stay green.

- **WE-M1.4.5 atomic multi-command execution (revision 1.19).** No new SEC-xx finding: the milestone adds no command kind, no
allowance, no option, no diagnostic code, no public entry point and no registry write path — it executes the already-authorized
seven command kinds as a list instead of one at a time. The strengthening is recorded against SEC-08 and SEC-11. **SEC-08 (one
private working copy):** a command list acquires **at most one** private canonical working copy for the whole transaction, and that
copy stays local to the call and unreachable; only a snapshot built by the accepted canonical validation and construction path is
ever published. **SEC-08 (no stale derived state):** because the origin snapshot's story, selection and index facilities describe
the origin and not the mutated working model, the transaction derives a transaction-local **working view** over the private copy
that supplies current structural address resolution, logical inline offsets, grapheme and caret validity, text-container
classification, identity and reference safety and the effective model constraints. It is a derived index over the same authoritative
model — no second authoritative document representation exists — it is never published, cannot escape through the public API, and
is rebuilt whenever a command changes canonical content, so a later command can never resolve against superseded origin-derived
information. **SEC-08 (failure atomicity at every boundary):** a failure in the first, a middle or the final command aborts the
whole transaction: the working copy is discarded, no result snapshot and no usable mapping are published, the origin snapshot and
its canonical bytes are untouched, and the applicable typed refusal is returned; the mandatory final canonical validation still
runs, and a later command cannot silently repair an intermediate semantic violation an individual primitive is required to refuse.
**SEC-08 (protected content at every boundary):** the WE-M1.4.4-R1 C01 correction put one protection predicate in
`src/transactions/protection.ts`, so the revision family (`comment`, `insertion`, `deletion`, `formatChange`) is protected against
modification, partition, removal, merge, inheritance into newly inserted text and relocation by **every** mutation primitive, and
that policy is re-evaluated at each command boundary rather than only once per transaction. **SEC-11 (cumulative accounting):** the
eight allowances are transaction-wide and are not reset per command, so a list pays once per unit of work actually performed, and
repeated work on the same occurrence is charged again; `maxWorkingCopyNodes` and `maxResultNodes` remain size constraints that
bound every intermediate model, so an oversized intermediate model refuses even when a later command would reduce it. No new
allowance key was introduced. **SEC-11 (address ownership):** every public command coordinate belongs to the exact origin snapshot
and is validated against it; an origin address is never reinterpreted as a working-copy address, and a command may not supply a
fabricated address for a container this transaction created — such a request refuses `transaction.containerUnresolved`. Cross-container
deletion, replacement and formatting remain refused, and a mapped selection that becomes cross-container refuses
`transaction.crossContainerUnsupported`. No transaction or mapping state is serialized into DJSON, canonical serialization is
unchanged, and the engine still performs no network, filesystem or process access. Verified by the suites
`tests/m14-5-composition.test.ts` (22), `tests/m14-5-mapping.test.ts` (20), `tests/m14-5-atomicity.test.ts` (31) and
`tests/m14-5-no-change.test.ts` (12) on top of the unchanged 1,800 tests at the WE-M1.4.4-R1 head plus the 68 C01 tests —
**1,955 tests across 89 files, 0 failures** — with strict `tsc` clean, the 53 pinned upstream fixtures re-verified against
`78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, and the published bundle at **382,396 bytes** served with SHA-256
`7147608ab938df4ea7d080fd35eef55dad25b0a94d691ae1d09b12045678744f` verified identical to the bundle built in the same run, to the
`wwwroot/js/engine/index.mjs` asset and to the asset the live Blazor host serves.
- WE-M1.4.6 is an **integration and verification** milestone: it opens no new finding, weakens no boundary, widens no
  allowance and adds no public entry point. WP1's export audit proves the shipped surface is exactly the audited surface —
  the 35 root exports and 5 transaction-layer exports are pinned literally, and no export name reaches undo, redo, history,
  inverse, collaboration or repair — so there is no unauthorized capability for a caller to reach. The one production change
  the milestone makes is the document-ordering correction AD-I02 required: the published net `addressCorrections` list is
  sorted by canonical document order rather than by container name, which re-orders an already-published list and cannot
  publish an address the occurrence ledger had not already proven. The engine still performs no network, filesystem or process
  access, still publishes no working-view or stage-relative replay record, and canonical serialization is unchanged. The
  published bundle is **389,556 bytes** with SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`,
  verified identical to the `wwwroot/js/engine/index.mjs` asset and to the asset the live Blazor host served in the same run
  (`e2e/engine/transaction-runtime.spec.ts` and `tools/run-blazor-interop.mjs`). One verification asset is now published
  alongside the engine, `wwwroot/js/engine-interop/verification.mjs` (14,568 bytes, SHA-256
  `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153`): it is a **test harness served from the host's own
  asset root**, so the live interoperability cases exercise the compiled module without a second copy of the engine, and it
  holds no engine state of its own — every engine-owned object stays inside the engine module and only JSON-safe report
  fields cross the boundary. It is recorded here so a reader does not mistake a published asset for production capability.
