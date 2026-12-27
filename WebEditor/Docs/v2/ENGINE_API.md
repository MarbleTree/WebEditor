# Engine public API

Revision 1.21 | Date: 2026-12-26 | Status: current for WE-M1.4.5-R1 including its closure patch, the WE-M1.4.6 CP0 counting correction, the WE-M1.4.6 integration audit (mapping composition and transaction safety hardening over the WE-M1.4.5 command families: `insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks`), and the **WE-M1.4 final architectural acceptance** — the surface documented here is the accepted, frozen WE-M1.4 public API. **Superseded for the mark-set colour rule by revision 1.20 (WE-M1.4-A4, 2026-12-21)**, which adopts DocumentPlatform Amendment A4; the entry points, signatures and result shapes are unchanged by it.**

Scope: the framework-independent engine surface published as `webeditor-engine.esm.js` and re-exported by `WebEditor/EditorEngine/src/index.ts`. Nothing in this surface touches the DOM, Blazor, `ArticleService` or `StorageService`, and no read ever falls back to a second document format. Canonical DJSON v2 is the only supported format (ADR-007).

Every operation is total: it returns a result object, never throws for malformed input, and never hands out a partially constructed document or snapshot. Revision 1.1 records the WE-M1.2-R1 contract corrections: explicit option validation, truthful diagnostic truncation, encapsulated snapshot construction, and snapshot-qualified addresses. Revision 1.2 records the WE-M1.3 logical editing surface: positions, story identity, grapheme caret movement and cross-block selections.
Revision 1.3 records the WE-M1.3-R1 correctness hardening of that surface: numerically ordered caret boundaries, collision-free
structural address identity, three independently bounded selection enumerations, and the corrected `moveCursor` ownership
check. The nine entry points, their shapes and their statuses are unchanged.
Revision 1.4 records the WE-M1.4.1 transaction and position-mapping foundation: `applyTransaction`, `mapPosition`,
`mapSelection` and `isOwnedMapping` join the surface, the mutation primitives themselves remain deferred, and the
transaction layer depends on selection and snapshot infrastructure in one direction only.
Revision 1.5 records the WE-M1.4.1-R1 corrective hardening of that surface: null-safe runtime record proof, transaction
settings normalized into engine-owned frozen records before any allowance is consumed, engine-owned frozen addresses and
structural path steps in mapped output, collapsed-selection normalization against the result snapshot with full-position
change metadata, bounded preflight measurement and diagnostic slicing, and the empty-command no-change branch ahead of the
working-copy charge. The four transaction entry points, their shapes and their statuses are unchanged.
Revision 1.6 records the WE-M1.4.1-R1 corrective follow-up on the same surface: every supported field of a caller record is
read exactly once into an engine-owned capture that both the value proof and the defensive copy consume, so a getter,
an accessor or a Proxy trap can no longer answer one value to the proof and a different value to the copy; a faulting
accessor or Proxy trap over a command record, a nested allowance record, a structural address, a position endpoint or
the command list itself answers a typed refusal instead of escaping as an exception; and no caller-owned object is frozen.
Revision 1.7 records the WE-M1.4.2 text mutation primitives on the same surface: `applyTransaction` now executes
`insertText`, `deleteSelection` and `replaceSelection` as single-command transactions and answers `applied` with a new
validated snapshot plus a transaction-owned forward mapping; `mapPosition` and `mapSelection` replay insertion, deletion
and replacement steps. The entry points, their signatures and their result shapes are unchanged.
Revision 1.8 records the WE-M1.4.2-R1 corrective hardening of the same surface: existing text-run slices keep their semantic
fields and merges require equivalent complete metadata (an edit that would misinterpret opaque metadata refuses
`transaction.resultInvalid`), local text-run normalization is confined to an explicit charged window, a logically empty
single-command text edit short-circuits to `no-change` with the origin snapshot identity before any working copy is acquired,
tolerated zero-length text runs are preserved, and the result snapshot inherits the origin's applicable model limits instead
of global defaults. The four entry points, their signatures and their result shapes are unchanged.
Revision 1.9 records the WE-M1.4.3-CP0 transaction foundation prerequisites on the same surface: the result snapshot's
diagnostic allowance is narrowed by the origin snapshot's allowance so a transaction can never widen it, and the semantic
protection of a text run now also covers mark sets that the pinned validator turns into warnings (unknown mark types,
`ext:` mark types, and — as recorded at the time — simultaneous `color` + `highlight` pairs, a condition retired at revision
1.20 when Amendment A4 made the pair independent). No entry point, signature or result shape changes.
Revision 1.10 records the WE-M1.4.3 structural mutation primitives on the same surface: `applyTransaction` now also
executes `splitBlock` and `mergeBlocks` for paragraph blocks, `mapPosition` and `mapSelection` replay structural steps and
structural address corrections, and the exported validator mark vocabulary became runtime-immutable. No entry point,
signature or result shape changes.
Revision 1.11 records the WE-M1.4.3-R1 corrective hardening of the same surface: whole-occurrence inline relocation now
requires positive semantic authorization (`text`, `lineBreak` and `tab` only), structural address-correction enumeration
becomes remaining-budget-aware and stops one occurrence past the allowance, and affected-occurrence accounting includes
the created tail paragraph record while result-node growth is predicted before the corresponding result structures are
allocated. No entry point, signature or result shape changes.

Revision 1.13 records the WE-M1.4.4 mark mutation primitives on the same surface: `applyTransaction` now also executes
`setMarks` and `clearMarks` for a non-collapsed selection inside one supported text-bearing container, `mapPosition` and
`mapSelection` replay the new `mark` step kind as a coordinate identity, and the only remaining `transaction.primitiveUnavailable`
refusal is a validated command list holding more than one command. No entry point, signature or result shape changes.

Revision 1.14 records WE-M1.4.5 atomic multi-command execution on the same surface: `applyTransaction` now executes a
validated command list of **any length** in supplied order inside one transaction, over a single private canonical working
copy, publishing at most one committed result snapshot and one composed forward mapping whose address corrections are
interleaved with the steps they follow. No entry point, signature, result shape, allowance key or diagnostic code changed;
`transaction.primitiveUnavailable` is retired for command lists (the code remains defined and is no longer produced by this
path), and every public command coordinate still belongs to the origin snapshot. See §9.1 and §9.6.

Revision 1.15 records WE-M1.4.5-R1 mapping composition and transaction safety hardening. **No entry point, signature,
allowance key or diagnostic code changes, and one public record field widens:** `MappingStepRecord.container` becomes
`SnapshotAddress | null`, because a step whose container was both created and retired inside the same transaction has no
name in either published snapshot and publishing a plausible-but-unestablished address would claim an ownership the
transaction never established. Consequence for callers: code that reads `step.container.path` must now handle `null`
(`targetContainer` was already nullable, so this is the same convention). Every address a caller **can** read is now
qualified by the snapshot that actually names it — origin-qualified, result-qualified, or null — and the stage-relative
paths that ordered replay needs stay inside engine-owned frozen internal records. Mapping replay is also corrected so that
a structural relocation suppresses only that stage's own correction group, and the intermediate working model is now bounded
by the complete canonical model-node allowance rather than the narrower structural-walk count. See §9.2 and §9.5.

Revision 1.16 records the **WE-M1.4.5-R1 closure patch**. **No entry point, signature, allowance key, diagnostic code or public
record shape changes**, and one published list's ordering is reconciled with the already-accepted single-command behaviour:
the `TransactionResult.addressCorrections` list is published in **origin document order** (see §9.5). Two provenance
corrections land behind that same shape: a `merge` step's retired paragraph now always carries its origin-qualified
`targetContainer` when the retired paragraph is a genuine origin occurrence, even when no earlier command moved it, and
an occurrence the ledger already tracks is marked enumerated when a later command's correction group reaches it. The
four coordinate spaces a mapping touches are now stated explicitly rather than implied (see §9.5): a public step's
`startOffset`/`endOffset` are offsets in the **execution stage** the command ran in, and are **not** necessarily valid
offsets in the snapshot named by that step's `container`. Public step records are never directly replayable snapshot
positions. History, undo/redo and inverse mapping remain unauthorized.

Revision 1.17 records the **WE-M1.4.6 CP0** counting correction. **No entry point, signature, allowance key, diagnostic code
or public record shape changes**, and no public surface is added. What changes is what an intermediate refusal can be trusted to
say: the working-copy bound now distinguishes a model that measures **exactly** at the allowance from one whose count **stopped
early** at its own boundary, so an oversized intermediate model is refused at the point the over-run occurs even when the
allowance sits exactly at the internal counting ceiling, and a refusal whose count stopped early states that its reported figure
is a lower bound. Consequence for callers: none beyond the wording of one refusal message — the status, code and published shape
are unchanged, and a model exactly at the allowance is still accepted. See §9.4.

Revision 1.18 records the **WE-M1.4.6 integration and verification implementation (WP1–WP6)**. **No entry point, signature,
allowance key, diagnostic code or public record shape changes**, and no public surface is added: WP1 audits the exported
transaction and mapping surface against this document and ADR-011 and proves by test that the seven command kinds, the
option-normalization keys, the result statuses and the record fields are exactly what is documented here, with nothing
unnecessary exported. One published ordering is corrected narrowly (AD-I02): **origin document order** in §9.5 is now defined
as the **canonical traversal order of §4** — an occurrence precedes its own descendants, and a node's children are visited container
by container in the fixed order of the §4 table (`block`: `content`, `items`, `columns`, `rows`, nested `blocks`) — rather than the
container-**name** ordering the internal comparator previously applied. That ordering put a block's nested `blocks` container ahead of
the same block's `content`, `items`, `columns` and `rows` containers, so a correction to a block nested inside an extension block
published before a correction to that block's own inline content, list items or table rows. Consequence for callers: the
`addressCorrections` list can arrive in a different sequence than before when one transaction corrects occurrences in more than one
container of the same block; the set of records, their contents and their snapshot qualification are unchanged, and no correction
becomes published or withheld. See §9.5.

Revision 1.19 records the **WE-M1.4 final architectural acceptance** (2026-12-08). The architect accepted the WE-M1.4.6 integration
and verification milestone and declared **WE-M1.4 complete within its authorized scope**, so the surface described throughout this
document is now the **accepted public API of the completed WE-M1.4 transaction engine** rather than a surface still under review:
the seven authorized mutation commands, `applyTransaction` over an ordered command list, `mapPosition` and `mapSelection`, the
owned snapshot and mapping records, the transaction option-normalization keys, the applied / no-change / refusal result contracts,
the inherited allowance model and the diagnostic codes. **No entry point, signature, allowance key, diagnostic code or public record
shape changes in this closure, and no public surface is added or removed** — the acceptance is a governance record, and the engine
bundle is byte-identical to the one WP1 audited and WP4 exercised in the browser (389 556 bytes, SHA-256
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`). Forward compatibility note for later milestones: history,
undo/redo and inverse mapping are **not** part of this surface and their architecture is still an open WE-M1.5 decision, so callers
must not infer a reverse mapping from the published forward mapping. See `WE-M1.4.6-Completion.md` §13 and ADR-011.

Revision 1.20 records the **WE-M1.4-A4 DJSON formatting interoperability adoption** (2026-12-21). **No entry point, signature,
allowance key, diagnostic code or public record shape changes, and no public surface is added or removed.** The change is inside
the accepted surface: the pinned canonical validator no longer emits `validation.markConflict` for a simultaneous `color` +
`highlight` pair, because DocumentPlatform **Amendment A4** (specification revision **r0.4.1**) establishes that the two marks
set different properties and are independent; `markSetSemanticallySafe()` therefore no longer treats such a run as warning-bearing
and protected, and a `setMarks`/`clearMarks` command that creates the pair is accepted rather than refused. The wire format is
unchanged — `schema: "djson"`, `version: 2`, the `m1-flow` profile, the JSON schema shape and contents and the schema identifier
`urn:djson:schema:v2:r0.4:profile:m1-flow` are exactly as before, and no new schema or wire-format version is introduced. The
pinned fixture corpus moves from 53 to **60** fixtures (23 accept / 37 refuse) at DocumentPlatform revision
`c7fbb991b8acfafd642e355a09ce659c658a4041`. Duplicate marks, the subscript/superscript conflict error, mark payload validation,
unknown-mark and extension-name warnings, and protection for opaque payloads, unknown and extension mark types and the revision
family are unchanged. The engine bundle necessarily changes with the canonical validator: **389 325** bytes
`fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`, superseding the 1.19 identity above. See
`WE-M1.4-A4-Directive.md` and `WE-M1.4-A4-Completion.md`.

Revision 1.21 records the **WE-M1.5-A bounded snapshot history foundation** (2026-12-26). **This is the first WE-M1.5
addition to the engine surface, and it is unauthorized pending architectural review — `HISTORY_LAYER.status` remains
`DEFERRED` at milestone `WE-M1.5`, following the `TRANSACTIONS_LAYER` precedent of a functional layer whose authorization
is still open.** Four entry points are added: `createHistory(options)` returns an **explicitly owned** `History` instance
(**no global stack, no engine singleton**); `isOwnedHistory(value)` proves a value is one this engine created; and
`evaluateGrouping(policy, decision)` with `normalizeGroupingPolicy(overrides)` expose the deterministic grouping policy
that a later session integration must honour. On the instance: `recordTransaction(transaction, { beforeSelection,
afterSelection, groupKind })` records an accepted transaction against the engine's **own immutable before and after
snapshots** (no copy is made merely to record, and a shared adjacent snapshot is counted **once**); `undo()` restores the
before state and `redo()` the after state; `activate(snapshot)` establishes a **fresh active snapshot identity**; and
`retention()`, `groups()`, `currentActivation()`, `identity` and `limits` publish the observable state. **No existing entry
point, signature, allowance key, diagnostic code or public record shape changes**, and nothing under `browser/` or
`playground/` consumes any of it. Undo and redo publish a **history-specific status vocabulary** — `restored`, `no-entry`,
`unavailable`, `refused`, `invalid`, `mismatch`, `disposed` — rather than the accepted transaction `applied` / `no-change` /
`refused`, because a restoration publishes no mapping and must not be indistinguishable from a mutation; the codes include
`history.entryOversized`, `history.anchorUnavailable`, `history.originStale`, `history.selectionInvalid`, `history.disposed`,
`history.truncated` and the accepted `validation.snapshotUnowned`. Retention is bounded by three proposed allowances —
`maxHistoryUndoGroups` **50 / 200**, `maxHistoryRetainedNodes` **32 768 / 131 072**, `maxHistoryRetainedPayloadBytes`
**8 MiB / 32 MiB** — which retire the oldest entries and report truncation rather than refusing a valid forward edit.
**The published engine artifact necessarily changes with the added surface: 414 649 bytes** `a4a2c9549163cda856885a7edfae1efb0057019710a24e7501b5254d6207e9eb`, **from** 389 325
`fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` — a **+25 324 byte** published cost for the layer. `tools/verify-production-isolation.mjs` re-pins that identity, so
the default-production isolation gate continues to prove the served engine asset is exactly what the repository builds
while the Playground, the browser layer and the verification harness stay unpublished and unserved. See
`adr/ADR-013-HistoryOwnershipUndoRedoAndRetention.md` and `WE-M1.5-A-Completion.md`.

---

## 1. The three canonical operations

```ts
loadDocument(input: Uint8Array | string, options: LoadOptions | null): LoadResult
validateDocument(model: DocumentModel, options: ValidateOptions | null): ValidationResult
serializeDocument(model: DocumentModel, options: SerializeOptions | null): SerializeResult
```

| Result | Fields |
|---|---|
| `LoadResult` | `accepted: boolean`, `document: DocumentModel \| null`, `classification: string`, `diagnostics: Finding[]`, `truncated: boolean`, `unrepresentable: boolean`, `nodeCount: number` |
| `ValidationResult` | `valid: boolean`, `truncated: boolean`, `diagnostics: Finding[]`, `nodeCount: number` |
| `SerializeResult` | `ok: boolean`, `text: string`, `diagnostics: Finding[]`, `truncated: boolean` |

`options` carries the two limit families. **Option validation (WE-M1.2-R1, M12-F01)** is uniform across every public operation:

| Supplied value | Outcome |
|---|---|
| family omitted (`undefined`), absent property, or `null` where the family is declared nullable | the approved default is used |
| an integer within `1 … approved ceiling` | used as supplied |
| `0`, negative, fractional, `NaN`, `+Infinity`, `-Infinity`, above ceiling, a non-number type, an array, or a record whose prototype is neither `Object.prototype` nor `null` | the operation refuses with `settings.invalid` (wire family) or `validation.settingsInvalid` (model family, snapshot options, walk options) before any document input is touched |
| an unknown key inside an option record | refused, not ignored |

Ceilings: `maxEncodedBytes` 67,108,864; wire `maxNestingDepth` 256; `maxDiagnostics` 1024; model depth 10,000; model nodes 100,000,000; model payload bytes 1,048,576; snapshot `revision` 2,147,483,647; reference edges 1,000,000; reference chain 1,024. A malformed value can never widen a resource restriction, be silently truncated to one, or be replaced by a default.

Two ordering rules close the remaining gaps (WE-M1.2-R1, architectural review closure CP-04). First, the option **record** is proved before any allowance is read out of it, so a record that is not a record, or one carrying a key the family never defines, is refused without interrogating the allowances it names - a throwing accessor inside such a record never runs. Second, an omitted allowance is normalised the same way wherever it is read: an absent option record, an absent property, `null` where the property is declared nullable, and `undefined` all mean "use the approved default". A record whose prototype is `null` is accepted as a plain record of allowances, because it inherits no allowance either and so cannot smuggle a hidden one; rejecting it would refuse records callers legitimately build with `Object.setPrototypeOf`.

The walk budget has no separate ceiling of its own. Its effective ceiling is always the allowance the snapshot was built with: a supplied budget is accepted when it is a positive safe integer and is then clamped to `limits.maxNodes`, which the model family already bounds by `MODEL_NODE_CEILING` (100,000,000). A caller can therefore ask for a smaller walk but never for one wider than the snapshot was built to hold.

A configuration fault is always reported at the approved default diagnostic budget (64), so supplying an invalid `maxDiagnostics` cannot suppress the fault that the invalid value caused.

`Finding` is `{ code: string, severity: string, message: string, path: string | null }`. Diagnostic codes are the upstream DJSON v2 vocabulary; the engine does not invent competing codes.

`truncated` is true **only when a finding was actually dropped** (WE-M1.2-R1, M12-F02). Reaching the budget exactly is complete reporting and reports `truncated: false`. This holds on every refusal path, including the early returns in the wire pre-scan (syntax, duplicate member, invalid Unicode, non-finite number, limit exceeded, oversized, too deep, unsupported capability, migration required) and the canonical validation, snapshot-construction and writer refusal paths. Truncation never turns invalid content into accepted content: `accepted`/`valid`/`ok` stay false regardless of the diagnostic budget.

---

## 2. The snapshot layer (WE-M1.2)

A snapshot owns an independent canonical model. It is not a view of the caller's model (ADR-009).

```ts
createSnapshot(model: DocumentModel, options: SnapshotOptions | null): SnapshotResult
```

| Type | Fields |
|---|---|
| `SnapshotResult` | `ok: boolean`, `snapshot: Snapshot \| null`, `diagnostics: Finding[]`, `truncated: boolean` |
| `SnapshotOptions` | `limits: ModelLimitOverrides \| null`, `wire: WireLimitOverrides \| null`, `maxDiagnostics: number \| undefined \| null`, `revision: number \| null` |

`createSnapshot` bounded-validates the supplied model, deep-copies it, re-validates the copy, and builds the snapshot's indexes. If any step refuses, `ok` is false, `snapshot` is null, and no partially constructed snapshot escapes.

`SnapshotOptions.maxDiagnostics: null` now **refuses**; only `undefined` selects the default (an intentional correction, M12-F01). `revision: null` and `WalkOptions.maxNodes: null` keep the documented "use the default" sentinel.

**Snapshot construction is the only supported path (M12-F03).** `Snapshot` is a read-only interface implemented by a module-private class; the concrete instance is recorded in a `WeakSet` and every public query refuses an object that is not in that set with the query diagnostic `validation.snapshotUnowned`. A hand-built look-alike object is therefore refused at runtime, in JavaScript as well as in TypeScript.

### Snapshot methods

```ts
snapshot.getSnapshotId(): string          // opaque, unique per snapshot
snapshot.getRevision(): number            // session-local revision, default 1
snapshot.getLimits(): ModelLimits
snapshot.getWireLimits(): WireLimits
snapshot.getDepthBound(): number          // copy/traversal depth allowance
snapshot.getMaxDiagnostics(): number
snapshot.structuralNodeCount(): number
snapshot.canonicalText(): SerializeResult // canonical serialization of the owned model

snapshot.walk(options: WalkOptions | null): TraversalResult
snapshot.findById(id: string, foreign?: ContentIndexHandle | null): LookupResult
snapshot.resolveAddress(address: SnapshotAddress): LookupResult
snapshot.getParent(address: SnapshotAddress): LookupResult
snapshot.getAncestors(address: SnapshotAddress): AncestorResult
snapshot.getChildAddresses(address: SnapshotAddress): AddressList
snapshot.getSiblingAddresses(address: SnapshotAddress): AddressList
snapshot.findRegistryEntry(namespace: string, key: string, foreign?: RegistryIndexHandle | null): RegistryResult
snapshot.resolveReferences(): ReferenceResult
snapshot.referenceEdges(): ReferenceEdge[]
```

The directive's conceptual `walk(snapshot, options)` / `findById(snapshot, id)` shape is satisfied by this snapshot-owned query interface: the indexes are private to the snapshot, so they cannot be passed separately and cannot be substituted by a foreign index. The `foreign` parameter exists only so a caller can *demonstrate* rejection of another snapshot's handle; it never makes a foreign index usable.

Free functions for callers who hold a snapshot explicitly:

```ts
snapshotAddress(snapshot: Snapshot, path: StructuralPath): SnapshotAddress | null
isOwnedSnapshot(value: unknown): boolean
```

`snapshotAddress` qualifies a raw structural path with the snapshot's identity; it returns null for a snapshot the engine did not publish. `isOwnedSnapshot` is the runtime authenticity predicate the queries use.

### Result vocabularies

| Type | Fields | `status` values |
|---|---|---|
| `LookupResult` | `status`, `node: TraversalNode \| null`, `address: SnapshotAddress \| null` | `found`, `not-found`, `invalid`, `snapshot-mismatch` |
| `AncestorResult` | `status`, `ancestors: TraversalNode[]` | same vocabulary |
| `RegistryResult` | `status`, `entry: RegistryEntry \| null` | `found`, `notFound`, `invalid`, `snapshot-mismatch` |
| `TraversalResult` | `ok`, `nodes: TraversalNode[]`, `diagnostics: Finding[]`, `truncated` | — |
| `ReferenceResult` | `ok`, `resolutions: ReferenceResolution[]`, `unresolved`, `mismatched`, `diagnostics`, `truncated` | — |

`ReferenceResolution.status` is `resolved`, `unresolved` or `kind-mismatch`. Dangling references and kind mismatches reuse the upstream `validation.dangling-reference` and the existing kind-mismatch codes; there is no competing diagnostic.

### Types

```ts
TraversalNode {
  kind: 'document' | 'section' | 'block' | 'inline' | 'mark'
		| 'list-item' | 'table-row' | 'table-column' | 'table-cell',
  container: string | null,   // which collection this occurrence sits in
  childIndex: number,
  depth: number,
  address: SnapshotAddress,   // snapshot-qualified location
  parent: SnapshotAddress | null,
  contentId: string | null,   // authored id only; never generated
}

AddressStep { container: string, index: number }
StructuralPath = readonly AddressStep[]   // a shape location, no snapshot
SnapshotAddress { snapshotId: string, path: StructuralPath }   // a location in one snapshot
RegistryEntry { namespace: string, key: string, kind: string, address: RegistryAddress }
RegistryAddress { kind: 'registry', namespace: string, key: string }
ReferenceEdge { sourceKind, address, role, namespace, key, expectKind }
ReferenceChain { steps: ReferenceResolution[], cycle: boolean, truncated: boolean }
```

`RegistryIndexHandle` and `ContentIndexHandle` are opaque capability tokens (`{ token, namespaces, lookup, keys }` / `{ token, lookup, keys }`). They are the only way to name an index, and every lookup re-checks the token against the snapshot.

### Structural path versus snapshot-qualified address (M12-F04)

A `StructuralPath` describes a location **shape** inside a document structure: `sections[0].blocks[3] content[1]`. It
belongs to no snapshot and cannot be resolved by a public query. A `SnapshotAddress` pairs such a path with the
snapshot's opaque `snapshotId` and is the only thing a public location-consuming API accepts. `snapshotId` is never
derived from a revision, from document content, or from a path shape, so two independently created snapshots of
identical documents stay distinct.

`RegistryAddress`, `RegistryLocation` and `DocumentLocation` carry the same `snapshotId`, so registry and reference
answers are snapshot-qualified too. `addressText(path)` renders a `StructuralPath`; callers pass `node.address.path`.

---

## 3. Ownership rules (what the API guarantees)

1. **Input is never retained.** `createSnapshot` copies the model; mutating the caller's model afterwards cannot change the snapshot. This holds for metadata, settings, sections, blocks, inline content, marks, lists, tables, registry maps, unknown-property bags, extension carriers, opaque payloads and numeric lexemes.
1b. **A snapshot cannot be forged (WE-M1.2-R1).** `Snapshot` is a read-only interface over a module-private implementation; the validated factory is the only construction path, and every public query refuses an object the factory did not publish with `validation.snapshotUnowned`. The rule is enforced at runtime, not only at compile time (architectural review closure CP-01): the constructor demands a module-private construction token that no caller can present, so a JavaScript caller that reads the constructor off a published instance through its prototype (`snapshot.constructor`) still cannot publish anything, and the published instance itself is `Object.freeze`d, so a caller cannot shadow a query method or replace a property on the object the factory handed out. The WeakSet membership check is unchanged and still refuses hand-built look-alikes.
2. **No private state leaks, and handed-out state cannot be written into.** Query results are `TraversalNode` values and address arrays, never references into the snapshot's internal arrays, maps or model. `getChildAddresses`, `getSiblingAddresses` and `referenceEdges()` return fresh arrays, and the public result wrappers, traversal nodes and resolved node wrappers are `Object.freeze`d, so an attempt to write into a handed-out result throws in strict mode instead of corrupting an index. Registry entries are handed out as frozen defensive copies of the index record (architectural review closure CP-05), so a write into a handed-out entry cannot reach the record the snapshot looks up with; the entry's `RegistryAddress` payload stays a plain value because it is a location, not index state.
3. **Copy is bounded.** The copy refuses at `limits.maxNodes` and at a depth bound derived from the approved nesting limits (`(maxBlockDepth + maxListDepth + maxTableDepth) * 4 + 16`, 368 at defaults). Cycles in the runtime object graph are refused with `validation.cycleDetected`.
4. **Indexes and addresses belong to their snapshot.** A handle from snapshot A used against snapshot B returns `snapshot-mismatch`; so does an `AddressList` or lookup result whose `SnapshotAddress` names another snapshot. A raw `StructuralPath` passed where a `SnapshotAddress` is required returns `invalid`. An older snapshot stays valid alongside a newer one.

4b. **A structural path is a shape; a snapshot-qualified address is a location (WE-M1.2-R1, CP-02).** `snapshotAddress(snapshot, path)` copies the caller's array *and* each of the caller's steps before freezing them, so a caller-owned array and its caller-owned steps stay writable after qualification, while every step, array and address the engine hands back is frozen and independent. `AddressStep` declares its properties `readonly`, so the engine cannot write into a step either.

4c. **An address is validated before it is used (WE-M1.2-R1, CP-03).** `getParent`, `getAncestors`, `getChildAddresses` and `getSiblingAddresses` all prove the complete source address against the snapshot first, so direct resolution, parent, ancestor, child and sibling queries report the same status for the same address: `invalid` for a malformed path, `not-found` for an occurrence that does not exist, `snapshot-mismatch` for a foreign address, `found` otherwise. The document root keeps its documented answer: it resolves, has no enclosing occurrence, no ancestors and no siblings, and does have children.
5. **Identity is not revision.** Two independent snapshots may both be revision 1 and are still different snapshots; `getSnapshotId()` distinguishes them.
6. **Nothing derived is persisted.** Snapshot ids, revisions, structural addresses, indexes and reference edges never appear in canonical DJSON. `snapshot.canonicalText()` is byte-identical to `serializeDocument` of the source model.

---

## 4. Traversal contract

`walk` is iterative (no recursion depth limit from the JS stack), deterministic, and follows document order over the owned model only.

Child container order is fixed:

| Node | Containers visited, in order |
|---|---|
| `document` | `sections` |
| `section` | `blocks` |
| `block` | `content`, `items`, `columns`, `rows`, nested `blocks` |
| `inline` | `marks` |
| `list-item` | `blocks` |
| `table-row` | `cells` |
| `table-cell` | `blocks` |

Registry traversal is a separate typed operation (`findRegistryEntry`, `snapshot.registryIndexHandle().namespaces/keys`); registries are not structural children of the document. Reference edges are never followed by `walk`; they are enumerated by `referenceEdges()` and resolved by `resolveReferences()`.

**Reference roles (WE-M1.2-R1, M12-F05).** The inventory covers every contract-defined reference position, including holders *inside* a registry entry: `marks.styleId`, `marks.x.resourceId`, `conditions.<name>.marks.styleId`, `conditions.<name>.marks.x.resourceId`, `format.numbering.numberingId`, `levels[N].marks.styleId`, `levels[N].marks.x.resourceId`, `levels.x.resourceId`, `settings.x.resourceId`, plus the entry-level `basedOn`, `next`, `link`, `numberingId`, `font.substitute` and `x.resourceId`. A reference is recorded against the holder that carries it, as a `RegistryLocation` when it lives inside an entry. The full audit is `milestones/WE-M1.2-R1-Reference-Coverage.md`. Unknown content and extension payloads appear as opaque leaves; their internal properties are not interpreted as canonical nodes.

`walk` accepts `WalkOptions { maxNodes: number | undefined | null }`; `null` selects the snapshot's own allowance, and the effective allowance is `min(requested, limits.maxNodes)`. `truncated` is set when the walk stops early, and an over-budget walk additionally reports `validation.limit-exceeded`.
**Budgeting is incremental (WE-M1.2-R1, M12-F06).** Each frame carries a cursor into its container and yields one child at a time; the allowance is charged before the next frame is built, so a small budget against a wide document does not materialize the document's pending children first. Order is unchanged.

---

## 5. Reference resolution boundary

`resolveReferences()` returns one `ReferenceResolution` per reference edge already supported by the approved flow profile. It resolves resource references to their canonical descriptors only. It never downloads bytes, never fetches URLs (`mark.href` is not fetched), never touches `StorageService`, and never decodes embedded resources. Resource acquisition remains a host integration responsibility.

Style inheritance chains are followed with visited-state tracking through `followReferenceChain(edges, namespace, key, role, maxSteps)`, bounded by `MAX_CHAIN_CEILING = 1024`; a cycle is reported, not expanded.

---

## 6. Deliberately absent from this surface

Selection, cursors, text offsets and grapheme navigation are **delivered at WE-M1.3** and documented in §8. Still deliberately absent from this surface: `replaceNode` / `insertNode` / `removeNode` and any mutation primitive or index-mutation API (WE-M1.4); position rebasing across snapshots (WE-M1.4); incremental indexing; persistent data structures; DOM or Blazor dependencies; production rendering; resource fetching; DJSON v1 compatibility. **Undo/redo and history (WE-M1.5) were absent until WE-M1.5-A, which adds the owned bounded snapshot history surface described in the Revision 1.21 note above; that surface is unauthorized and its layer record remains `DEFERRED`, so no browser session, UI or keyboard binding may consume it, and inverse transactions, incremental projection and persistent or collaborative history remain absent.**

---

## 7. Minimal usage

```ts
import { loadDocument, createSnapshot } from './index';

const loaded = loadDocument(wireText, null);

if (!loaded.accepted || loaded.document === null) {
	// refusal: loaded.diagnostics explains why; loaded.document is null
}

const created = createSnapshot(loaded.document, null);

if (!created.ok || created.snapshot === null) {
	// refusal: created.diagnostics explains why; no partial snapshot exists
}

const snap = created.snapshot;
const hits = snap.walk(null);
const style = snap.findRegistryEntry('styles', 'Body', null);
const refs = snap.resolveReferences();
```

---

## 8. The logical editing surface (WE-M1.3)

Nine entry points, all read-only, all snapshot-scoped, none DOM-dependent. Positions and selections are immutable
values bound to the snapshot they were taken against; nothing here mutates a caller's object, the document, or the wire
format. Shapes are declared in `WebEditor/EditorEngine/src/selection/types.ts`; only the runtime vocabularies
(`SELECTION_STATUS`, `SELECTION_DIRECTION`, `COLLAPSE_TARGET`, `MOVE_DIRECTION`, `POSITION_AFFINITY`) are re-exported
from `src/api.ts`, exactly as the address, identity and reference layers already do for their own shapes.

```ts
createPosition(snapshot, options: PositionOptions | null): PositionResult
resolvePosition(snapshot, position: unknown): PositionContextResult
comparePositions(snapshot, first, second): PositionComparisonResult
normalizePosition(snapshot, position, options: NormalizeOptions | null): NormalizationResult
moveCursor(snapshot, position, direction: string, options: MoveOptions | null): PositionResult
createSelection(snapshot, anchor, focus): SelectionResult
getSelectionRange(snapshot, selection): RangeResult
collapseSelection(snapshot, selection, target: string, options: CollapseOptions | null): PositionResult
selectRange(snapshot, selection, options: SelectRangeOptions | null): SelectionContentResult
```

### 8.1 Position values

```ts
interface DocumentPosition {
    readonly container: SnapshotAddress; // snapshot-qualified; identity is inherited, never duplicated
    readonly offset: number;             // code-point offset, 0 through the container's logical length inclusive
    readonly affinity: string;           // 'upstream' | 'downstream'
}

interface DocumentSelection {
    readonly anchor: DocumentPosition;   // exactly as supplied, never reordered
    readonly focus: DocumentPosition;
}
```

A position names a **boundary** between logical units, not a character. Offsets are nonnegative safe integers; a
container of logical length N accepts 0…N. Only text-bearing containers take positions: `paragraph`, `heading` and
`code` in the pinned profile. A section, a list, a table, a row and a cell are containers, not text positions, and a
position into one refuses with `containerNotTextBearing`.

The container's structural path is proved, not printed: `structuralPathKey()` in `src/traversal/types.ts` is the
lookup identity (one `container:index;` segment per step, unknown container names and non-safe-integer or negative
indexes rejected), and membership is then confirmed with `structuralPathsEqual()`. `addressText()` is a diagnostic
display string only and is never an identity key, so `[{container:'sections',index:0},{container:'blocks',index:0}]`
and `[{container:'sections[0].blocks',index:0}]` cannot resolve to the same occurrence.

### 8.2 Logical lengths (AD-04)

| Inline category | Logical length |
|---|---:|
| `text` | Unicode code-point count |
| `lineBreak` | 1 |
| supported atomic non-text inline (`image`, `field`, `bookmark`, `tab`, ext: names) | 1 |
| opaque inline occurrence | 1 |
| formatting mark | 0 |

An atomic occurrence has a before boundary and an after boundary and no interior position. Opaque content stays opaque.
The full matrix over the pinned contract's inline and block kinds is in
`milestones/WE-M1.3-StoryAndInlineCoverage.md`.

### 8.3 Statuses and codes

`SELECTION_STATUS` reuses the existing lookup statuses — `ok`, `invalid`, `not-found`, `snapshot-mismatch`,
`refused` — plus one addition, `boundary`, for a caret that would leave the document. A foreign snapshot refuses with
`snapshot-mismatch` exactly as the rest of the engine does; no new identity status was invented. Ownership is proved
before anything is read, so a hand-built look-alike snapshot answers `validation.snapshotUnowned` and never answers
with derived state. Query faults are named `selection.*` so they stay apart from document diagnostics:
`selection.addressInvalid`, `selection.offsetInvalid`, `selection.affinityInvalid`,
`selection.containerUnresolved`, `selection.containerNotTextBearing`, `selection.cursorNotCaret`,
`selection.cursorBoundary`, `selection.segmenterUnavailable`, `selection.selectionInvalid`,
`selection.endpointMismatch`, `selection.budgetExceeded`; malformed option records use the existing
`settings.invalid`. Every option record is proved against its declared key list before any property is read, so a
throwing accessor inside a rejected record never runs.

### 8.4 Movement and normalization

`moveCursor` moves by extended grapheme clusters (UAX #29) through the native `Intl.Segmenter`. It classifies the
origin position through the same ownership path as every other entry point, so a foreign-snapshot position refuses with
`snapshot-mismatch` before any caret table is read. It accepts only a position already on a caret boundary; an interior
grapheme offset refuses with `selection.cursorNotCaret` rather than silently snapping, and `normalizePosition` is the
explicit way to snap (`{ direction }` omitted means the position's own affinity decides, and the result reports
`snappedDirection` so a caller can see which way an edge case went).
`{ steps }` is bounded by `MAX_CURSOR_STEPS = 65536`. Movement crosses container boundaries in story order and steps
over atomic occurrences as one unit. There is no visual left/right navigation, line wrapping, vertical movement or
layout-dependent navigation.

### 8.5 Selections

`createSelection` keeps anchor and focus exactly as supplied and reports `direction` (`forward` / `backward` /
`collapsed`) and `collapsed` separately. A selection is logically collapsed when its endpoints name the same boundary
even if their affinities differ. `getSelectionRange` returns the derived ordered `start`/`end` without rewriting the
endpoints. `collapseSelection` takes one of `anchor`, `focus`, `ordered-start`, `ordered-end` and preserves the
endpoint's affinity unless `CollapseOptions.affinity` says otherwise. `selectRange` returns ordered
`SelectionFragment`s — each carrying its own `address`, `blockType`, `contentId`, `storyIndex`, `ancestors`,
`startOffset`, `endOffset` and its `OccurrenceSpan`s — plus `boundaries` naming every non-text-bearing block the range
crossed, so a caller knows something was skipped rather than being silently flattened.

`SelectRangeOptions { maxFragments?, maxSpans?, maxBoundaries? }` bounds the three record classes the enumeration can
produce, each with its own ceiling (`MAX_SELECTION_FRAGMENTS`, `MAX_SELECTION_SPANS`, `MAX_SELECTION_BOUNDARIES`, all
65536). An omitted allowance is that ceiling, not an unbound; a supplied allowance must be a safe integer between 1 and
its ceiling. Every count is derived **before** any record is allocated — fragments from the story ordinals, boundaries
from the cumulative non-text prefix, spans from two binary searches per fragment — so an over-allowance range refuses
with status `refused`, `truncated: true`, empty `fragments` and `boundaries`, and a diagnostic naming the actual count
and the allowance. The enumeration stays all-or-nothing: a partial range is never returned.

### 8.6 Ownership and immutability

Every entry point checks `isOwnedSnapshot(snapshot)` first. Results are `Object.freeze`d before being handed out, and
no canonical object owned by the snapshot escapes: the inline-content read the layer needs
(`Snapshot.inlineContentOf`, implemented in `src/snapshot/inline-read.ts`) returns frozen derived records carrying
snapshot-qualified addresses. The story index is a private `WeakMap` keyed by the snapshot object, built once per
snapshot from the accepted traversal, never exposed, never serialized, and never a second document model.

### 8.7 Minimal usage

```ts
const at = createPosition(snap, { container: { path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }] } });
const moved = moveCursor(snap, at.position, 'forward', null);
const sel = createSelection(snap, at.position, moved.position);
const content = selectRange(snap, sel.selection, { maxFragments: 64 });
```

---

## 9. Transactions and position mapping (WE-M1.4.1–WE-M1.4.2-R1)

The transaction layer sits above selection and snapshot infrastructure and nothing below it depends on it: `transaction ->
selection -> snapshot/query infrastructure -> canonical model and validation`. Nothing in the layer touches the DOM,
browser input, rendering or Blazor (ADR-011).

```ts
applyTransaction(snapshot, commands: unknown, options: unknown): TransactionResult
mapPosition(mapping, position: unknown, options: unknown): MappedPositionResult
mapSelection(mapping, selection: unknown, options: unknown): MappedSelectionResult
isOwnedMapping(mapping: unknown): boolean
```

These four are the supported module boundary: `src/transactions/index.ts` re-exports nothing else, and `src/index.ts`
re-exports those four. `publishMapping`, `createIdentityMapping`, `applySteps` and the command/step/correction
constructors are internal to the transaction layer; they are imported by that layer's own tests only and are not part of
the engine's public surface.

### 9.1 Command vocabulary

Seven command kinds, each a closed record (`insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`,
`mergeBlocks`, `setMarks`, `clearMarks`). All seven are now implemented, and since WE-M1.4.5 a command list of **any length**
is executed in supplied order inside one transaction: `transaction.primitiveUnavailable` is no longer produced for a
multi-command list. Unknown kinds, unknown keys inside a command
record, malformed addresses,
positions, selections, mark requests and new identities are refused with a named `transaction.*` or reused engine code
before any working copy is built. Every public position and selection is expressed in the **origin** snapshot's
coordinate space; a command never reinterprets an origin address as a working-copy address. The supported kinds and
refusal conditions are tabulated in `milestones/WE-M1.4-CommandCoverage.md`.

### 9.1.1 Runtime input policy for caller records

A supplied record must be a plain data record: `null`, primitives, arrays and class instances are refused with a typed
code. Records whose prototype is `Object.prototype` **or** `null` are accepted, so a record created with
`Object.getPrototypeOf(x) === null` is data; a Proxy whose target is a plain object is accepted because its own prototype
is `Object.prototype`, and the engine reads only the supported fields, each **exactly once**, through a containment guard.
An accessor-bearing plain record is accepted as a data record, and a getter, an accessor or a Proxy trap that throws is
contained: the read is attempted inside a guard and a fault answers the typed refusal for that position
(`transaction.commandInvalid`, `transaction.addressInvalid`, `validation.settingsInvalid`,
`transaction.commandKindUnknown`, …) rather than an exception out of the entry point. The engine never re-reads a
supported field after the proof, so the value that is proved is the value that is copied, and no caller-owned object is
frozen — caller records stay writable and unmodified, while engine-owned normalized values are immutable.

### 9.2 Results

| `TransactionResult` | Fields |
|---|---|
| always | `status`, `transaction: TransactionResult \| null`, `mapping: TransactionMapping \| null`, `diagnostics: Finding[]`, `truncated: boolean` |
| statuses | `applied`, `no-change`, `refused`, `snapshot-mismatch` (the existing identity status, reused not invented) |
| `TransactionResult` | `originSnapshotId`, `resultSnapshotId`, `commandsApplied`, `steps: MappingStepRecord[]`, `addressCorrections: AddressCorrection[]`, `budget: TransactionBudgetUsed`. From WE-M1.4.5-R1 a step's `container` is `SnapshotAddress | null` (see the revision 1.15 note); `targetContainer` was already nullable |

`applied` carries a new validated snapshot and a usable mapping; `no-change` returns the **original snapshot identity**
with an identity mapping and `commandsApplied: 0`; `refused` publishes neither. A failed command or a failed final
validation aborts the whole transaction, so no partial snapshot, partial mapping or mutable working copy can escape.

### 9.3 Codes

Transaction-specific faults are named `transaction.*` and stay apart from upstream validation semantics:
`transaction.commandListInvalid`, `transaction.commandInvalid`, `transaction.commandKindUnknown`,
`transaction.addressForeign`, `transaction.budgetExceeded`, `transaction.workingCopyUnavailable`,
`transaction.crossContainerUnsupported`, `transaction.primitiveUnavailable`, `transaction.mappingInvalid`,
`transaction.mappingForeign`, `transaction.resultInvalid`. Reused engine codes keep their existing meaning:
`validation.snapshotUnowned`, `settings.invalid`, `validation.settingsInvalid`, `validation.limit-exceeded`,
`selection.addressInvalid`, `selection.offsetInvalid`, `selection.affinityInvalid`, `selection.containerUnresolved`,
`selection.containerNotTextBearing`, `selection.selectionInvalid`, `textInvalid`, `markInvalid`, `identityInvalid`.

### 9.4 Budgets

`TransactionOptions { limits?, wire?, maxDiagnostics?, revision? }` carries eight allowances — `maxCommands`,
`maxInsertedCodePoints`, `maxAffectedOccurrences`, `maxStructuralChanges`, `maxMappingSteps`,
`maxAddressCorrections`, `maxWorkingCopyNodes`, `maxResultNodes` — each proved before use (same rule as every other
option record) and each with its own ceiling. Unit, default, maximum, enforcement location, current enforcement status
and the checkpoint responsible for the deferred allowances are tabulated in `milestones/WE-M1.4-TransactionContract.md`
§6, which also states the unit and charging rule for the allowances WE-M1.4.2 activates. All eight allowances are now
enforced: `maxResultNodes` is charged by the accepted snapshot publication path, `maxAffectedOccurrences` and
`maxStructuralChanges` are charged during mutation planning before any result structure is allocated, `maxMappingSteps`
counts one step per executed text command, and `maxAddressCorrections` is 0 for the three text commands because a text
edit changes no container address. Settings are normalized before use: the outer record shape is proved, then the nested
`limits` and `wire` shapes,
then the field values, and only the accepted values are copied into engine-owned frozen records that the rest of the
lifecycle consumes — a malformed nested record is never read for its values. Counts are charged **before** allocation:
an over-budget command list is refused before the command records are copied, the inserted-text allowance is charged
while the list walks and stops as soon as the allowance is passed, and the working-copy node pre-check runs before
`canonicalText()` is ever called, so an oversized document never allocates a working copy. An **empty** command list is
committed as `no-change` before the working-copy pre-check, so an empty transaction never needs an allowance large
enough to duplicate its document. Selection budget refusal remains an expected transaction failure and the three
selection enumeration ceilings are never bypassed.

WE-M1.4.2-R1 refines two of these rules without changing any unit: `maxAffectedOccurrences` additionally charges the two
text runs immediately adjacent to an edited range whenever the command creates a new run, so the normalization window
cannot be bypassed (an insertion strictly inside a run therefore charges 6, and the boundary is pinned by regression tests);
and the result snapshot is constructed with the **origin's** applicable model limits. The closure patch replaces the
depth-family re-derivation with **exact effective-constraint inheritance**: the transaction reads the origin snapshot's
effective `ModelLimits`, `WireLimits` and `maxDiagnostics` through an engine-owned accessor and applies them to both the
private working-copy acquisition and the result snapshot construction, so the individual depth allowances, the text-run
code-point allowance, the inline-extension and resource payload allowances and the applicable wire allowances are all
inherited exactly. Transaction-specific options may narrow an applicable allowance; they never widen an inherited one.
`SnapshotLimitSummary` is unchanged and the accessor is not a new public entry point.

WE-M1.4.3-CP0 closes the one allowance that was not previously narrowed: the **result snapshot's diagnostic allowance**
is now `narrowedAllowance(origin.maxDiagnostics, settings.maxDiagnostics)`, so an omitted override inherits the origin's
value exactly, a smaller override narrows it, and a larger override is clamped to the origin's value instead of widening
it. The guarantee composes across successive transactions. The caller-facing reporting budget `maxFindings` is a
deliberately different quantity (TD-46's distinction) and is unchanged.

WE-M1.4.3 activates the structural allowances without changing any unit. `maxAffectedOccurrences` charges every inline
occurrence a structural command reads or re-hosts plus the reconstructed runs plus **both** paragraph records the command
touches: `splitBlock` charges `content.length + createdRuns + 2` where `createdRuns` is 2 when the boundary falls inside an
ordinary text run and 0 otherwise (WE-M1.4.3-R1 F03 adds the created tail paragraph record, and the R1 closure patch CP02
adds the retained original paragraph record), and `mergeBlocks` charges `firstBlock.content.length + secondBlock.content.length
+ 2` (the retained first and the retired second paragraph). Measured charges: empty-paragraph split 2, split inside one run 5,
boundary split of a three-run paragraph 5, merge of two empty paragraphs 2, merge of two single-run paragraphs 4. For a split
the lower bound `content.length + 2` is checked **before** any content scan, so an oversized inline collection is refused
without scanning. `maxStructuralChanges` charges 3 for both commands (the origin paragraph, the inserted or removed boundary
and the tail or survivor); it measures a different resource dimension from `maxAffectedOccurrences` and the two may overlap.
`maxMappingSteps` counts one step per executed structural command. `maxAddressCorrections` charges **every** materialized
correction including required descendant corrections, and the preflight enumeration is remaining-budget-aware (WE-M1.4.3-R1
F02, bounded by the R1 closure patch CP01): it walks with collection-index cursor frames so a child collection is never
expanded onto the traversal stack in bulk, stops as soon as the next ID-bearing occurrence would exceed the allowance, visits
allowance + 1 occurrences, inspects at most allowance + 1 child entries, keeps peak pending traversal frames at 1 for a flat
sibling run and 2–4 for a nested one, and allocates neither a structural path nor a correction record during preflight. The
refusal reason reports all five work figures. `maxInsertedCodePoints` and `maxMarkRequests` are 0 for structural commands.
`maxResultNodes` is enforced by the accepted snapshot walk bound over the whole result tree, so result-node growth is never
estimated from the number of created paragraphs alone (AD-S03); WE-M1.4.3-R1 adds a bounded preflight of the predictable
growth, and the R1 closure patch CP03 makes that prediction count in the **same accounting domain as the binding canonical
gate** — the shared `countShapeNodes` helper in `src/validation/model-shape.ts`, which counts `meta`, `settings`, the styles
catalog, `format`, `layout`, `indent`, `spacing`, length/colour value records and registry entries that `structuralNodeCount()`
does not — charged **before** the result structures are allocated, refusing `transaction.budgetExceeded` when the requirement
exceeds the allowance. Measured consequence: a 2,000-paragraph document refuses both structural commands under the default
`maxAffectedOccurrences` of 1,024 and needs widened allowances, which is recorded in
`milestones/WE-M1.4-Performance-Baseline.md` (§16.7 for the closure re-measurement).

WE-M1.4.5 makes the eight allowances **transaction-wide**: they are charged cumulatively across the whole command list and are
never reset per command, so a list of *n* commands pays *n* times for the work each command performs. Repeated work on the same
occurrence is charged again when the transaction performs that work again (formatting one occurrence and then clearing it charges
the occurrence twice). From WE-M1.4.5-R1 a command that performs chargeable planning work may not bypass the affected-occurrence
allowance by returning no-change — a no-change mark command charges the origin occurrences it actually inspected — and a
command whose completed plan proves a canonical change refuses a spent `maxMappingSteps` allowance inside its own primitive,
before materializing a result it could not publish, while a no-change command pays no mapping step at all. `maxMappingSteps` counts one step per executed command that actually changes canonical content, and
`maxAddressCorrections` pays for every correction the bounded enumeration must visit across **all** structural commands in the
list, which is why two splits publish 2 records but pay for 4. `maxWorkingCopyNodes` and `maxResultNodes` stay **size** constraints
rather than cumulative sums: the working-copy allowance bounds the intermediate model at every point in the list, so an oversized
intermediate model refuses even when a later command would shrink it, and the result allowance bounds only the final model. From
WE-M1.4.5-R1 the intermediate bound is measured in the **complete canonical model-node domain** through the accepted shape gate
(the structural walk remains only the cheap first bound, and it counts strictly fewer things), and the inherited per-run text-length
rule is enforced on every intermediate state as well. No new allowance key was introduced. From WE-M1.4.6 CP0 the count is also
**self-describing**: it reports whether either counter stopped early at its own boundary, and that boundary is kept one node above
the allowance the figure is compared with, so "exactly at the allowance" and "at least this large, count truncated" cannot be
confused at any allowance — including one sitting exactly at the internal counting ceiling — and a legitimate exactly-at-allowance
model is still accepted while an oversized one refuses before the next command can run against it.

### 9.5 Mapping

A `TransactionMapping` is immutable, module-private in construction, and bound to the exact origin and result snapshots.
`isOwnedMapping` is the runtime proof; a hand-built look-alike refuses with `transaction.mappingInvalid`, and a mapping
whose origin snapshot is not the one supplied refuses with `transaction.mappingForeign`. Mapping is derived from the
executed steps, never from comparing two documents. `mapPosition` recomputes caret validity against the **result**
snapshot and answers `unmappable` when a position has no valid destination rather than snapping elsewhere. `mapSelection`
maps a logically collapsed selection as one caret at focus affinity by default and re-derives a non-collapsed range
through the accepted selection contract; `normalize` is applied only when explicitly requested, and for a collapsed
selection normalization applies to the single caret against the result snapshot. Nothing a caller can reach is published
inside a mapping: addresses, structural path steps, step and correction records and nested mark values are engine-owned
frozen copies, and caller records stay writable and unmodified. `changed`, `anchorChanged` and `focusChanged` are
full-position comparisons (path, offset or affinity) taken after explicit normalization. From WE-M1.4.5-R1 the replay is
**stage-local** in two respects: a structural step that relocates a position suppresses only that stage's own correction
group, so a later command's address shifts still apply; and each published address is qualified by the snapshot that actually
names it, decided through the transaction's occurrence ledger, so a stage-relative path is never presented as an origin or
result address. The published `addressCorrections` list names only occurrences that were enumerated, have a genuine origin
address and were not retired by this transaction, and it is published in **origin document order** — the ordering the
accepted single-command behaviour already produced — rather than in the order the ledger first met them. That order is the
canonical traversal order of §4: an occurrence is visited before its own descendants, and a node's children are visited container
by container in the fixed order of the §4 table, each container in its authored order. Structural addresses are document paths;
registry, metadata and preserved payload paths are not structural addresses and are never published in this list.

**The four coordinate spaces, stated explicitly.** A mapping names four different things, and only the first and last are
public addresses:

| Space | What it is | Who may read it |
|---|---|---|
| Occurrence identity | a `SnapshotAddress` qualified by the snapshot that actually names the occurrence — the caller's origin snapshot, or the transaction's result snapshot | callers, through `step.container`, `step.targetContainer` and `AddressCorrection.origin`/`.result` |
| Execution-stage offsets | the `startOffset`/`endOffset`/`removedLength`/`insertedLength` a command actually used, measured in the state that existed **when that command ran** | callers, as `MappingStepRecord` fields — as a record of what ran, not as coordinates to reuse |
| Internal stage-relative replay coordinates | the pre- and post-transformation structural paths of one stage, held in the frozen engine-owned `StageReplay` | the engine only; never reachable through the public surface |
| Fully resolved public mapped positions | the position `mapPosition`/`mapSelection` return after replaying the whole sequence and re-reading the result snapshot | callers, as the mapping result |

A public step's execution-stage offset is **not** necessarily a valid offset in the snapshot identified by that step's
`container` address: in a multi-command transaction an earlier command can have changed the text those offsets were
measured against, while `container` names the occurrence in the origin or result snapshot. Public step records must not be
presented as directly replayable snapshot positions — to obtain a position in a published snapshot, call `mapPosition` or
`mapSelection`. See
`milestones/WE-M1.4-PositionMappingContract.md` §2, §6, §7, §10, §20 and §21.

WE-M1.4.3 adds the `split` and `merge` step kinds to the same replay surface. Split at `P` keeps offsets before `P` in the
original paragraph, moves offsets after `P` to the tail at offset − `P`, keeps `upstream` affinity at the original end and
moves `downstream` affinity to the tail start. Merge keeps the survivor's offsets and moves the retired paragraph's offsets
onto it increased by the survivor's pre-merge logical length. Positions in unrelated containers keep their logical offsets
and receive corrected structural addresses through the published `AddressCorrection` pairs. A valid mapped **cross-container**
selection is published rather than collapsed or refused. Caret validity is recomputed against the result snapshot, so a
merge that creates a grapheme cluster across the former paragraph boundary can legitimately map a caret to `caret: false`;
no mapped position is implicitly normalized or snapped.

WE-M1.4.4 adds the `mark` step kind to the same replay surface. A mark command changes no logical offset and no structural
address, so replaying a `mark` step is a **coordinate identity**: the position keeps its container, its offset and its affinity,
and caret validity is still recomputed against the result snapshot. The step is recorded so the mapping remains derived from
what executed rather than from a snapshot comparison, and so a later milestone can compose it with other steps. A changed
formatting result therefore has an identity-coordinate mapping bound to a distinct owned result snapshot, which is how it is
distinguished from a no-change transaction that returns the origin snapshot with `commandsApplied: 0`. That later milestone is
WE-M1.4.5, which composes the steps.

WE-M1.4.5 composes **all** step kinds and address corrections in execution order (TD-55). A multi-command transaction publishes
one mapping whose step list holds one entry per command that actually changed canonical content, and whose corrections are held
as per-command groups that the replay applies immediately after the step they follow — a structural address correction therefore
takes effect at its own point in the sequence, not as one global phase after every text and mark step. The primitive replay rules
are unchanged (insert shifts, delete collapses to the interval start, replace applies the accepted atomic mapping, split maps
offsets into the retained head or created tail by offset and affinity, merge maps the retired paragraph's offsets onto the survivor
using its pre-merge logical length, mark is a coordinate identity), and no mapping is derived from a before/after text diff or
inferred from canonical equality. The mapping remains bound to the exact origin snapshot and the exact published result snapshot;
there is no snapshot rebasing and no intermediate snapshot for a caller to map against. One accepted limitation is recorded as
TD-64: a split's created-tail path is expressed in the post-step coordinate space, so a later command that shifts that tail can leave
the recorded tail path stale relative to the final result.

### 9.6 What WE-M1.4.2 does not do

`applyTransaction` executed only `insertText`, `deleteSelection` and `replaceSelection`, and only as single-command
transactions: a multi-command list, a structural command (`splitBlock`, `mergeBlocks`, `moveBlock`, `wrapBlock`,
`unwrapBlock`) or a mark command (`setMarks`, `clearMarks`) refused as a whole at that milestone with
`transaction.primitiveUnavailable`, and no supported prefix of an unsupported list is ever executed. `mapPosition`
replays insertion, deletion and replacement steps and refuses `unmappable` (with `transaction.mappingForeign` on the
mapping entry point) for any step kind it cannot yet replay — no destination is guessed. Block splitting and merging
(WE-M1.4.3), mark application and removal (WE-M1.4.4), atomic multi-command execution (WE-M1.4.5), cross-container
deletion or replacement, table/list/section structural editing, opaque content mutation, registry authoring and pending
typing marks are out of this milestone. Undo/redo, history,
inverse transactions, persistent command logs, cross-container editing, table/list/section structural editing, opaque
content mutation, registry authoring and pending typing marks are out of this milestone.

WE-M1.4.2-R1 hardens the same three commands inside exactly this scope: it adds no command kind, no multi-command
execution, no structural or mark primitive, no cross-container edit and no new public entry point. The corrective changes
are the metadata-preservation, normalization-window, empty-edit short-circuit, zero-length-run and inherited-limit rules
recorded in `milestones/WE-M1.4-TransactionContract.md` §12, and the closure rules recorded in §13: a text run carrying
its own canonical `x` or unknown payload, or a mark payload carrying either, is protected and cannot be modified, split,
removed or merged (the transaction refuses `transaction.resultInvalid`); an empty edit is committed only after an explicit
caret proof for the endpoint; the origin's effective snapshot constraints are inherited exactly; and a successful mutation
cannot introduce or worsen a tolerated canonical violation.

WE-M1.4.3-CP0 stays inside exactly the same scope and adds no command, no structural or mark primitive and no public
entry point. It extends the protection rule so that a text run is protected when its mark set contains an unknown mark
type, an `ext:` mark type (well formed or malformed) or — as recorded at the time — a simultaneous `color` + `highlight`
pair, the conditions the pinned validator reports as `validation.markUnknown`, `validation.extensionNameInvalid` and
`validation.markConflict` (the third condition no longer holds from revision 1.20, where Amendment A4 makes the pair an
ordinary mark set), so a warning-bearing mark set can never be duplicated or partitioned by a text mutation. The predicate is exported
from the text-mutation module so the future structural and mark primitives reuse one policy instead of restating it.

WE-M1.4.3 implements the two structural commands on the same entry point: `applyTransaction` executes `splitBlock`
(paragraph blocks only, at a grapheme-safe container-relative logical offset, with an explicit `newId` for the tail) and
`mergeBlocks` (compatible adjacent paragraphs where the second address is the immediate next sibling of the first).
At that milestone the remaining `transaction.primitiveUnavailable` refusals were any multi-command list and the mark
commands `setMarks` and `clearMarks`, which WE-M1.4.4 implements. Still out of scope: heading or code splitting, automatic
list restructuring, table-row or table-cell structural editing, cross-parent merge, cross-container deletion or replacement,
cross-container mark mutation, multi-command execution,
history and undo/redo, Developer Playground and production UI integration, and any upstream `DocumentPlatform` or DJSON
specification change. Structural commands refuse for paragraph metadata they cannot preserve, for inline occurrences whose
whole-occurrence relocation is not semantically authorized (WE-M1.4.3-R1 F01 authorizes only `text`, `lineBreak` and `tab`;
this paragraph's single-command scope was later widened by WE-M1.4.5, which composes structural steps and address corrections
in execution order);
every other canonically accepted kind, including `image`, `noteRef`, the reserved kinds, `opaque` and `ext:`-prefixed kinds,
refuses), for protected or warning-bearing content straddling a split boundary, and for a result whose predictable node
growth exceeds `maxResultNodes`, all with `transaction.resultInvalid` or `transaction.budgetExceeded` and no result or mapping.
Structural mapping replay was approved for single-command transactions only at that milestone; ordered composition of structural
transformations and address corrections is delivered by WE-M1.4.5.

WE-M1.4.4 implements the two mark commands on the same entry point: `applyTransaction` executes `setMarks` and `clearMarks`
for a **non-collapsed** selection inside one supported text-bearing container (`paragraph`, `heading`, `code`). `setMarks`
replaces the whole mark record of each explicitly named kind — updated in place where the run already carries that kind,
appended in request order where it does not — and preserves every other mark verbatim; `clearMarks` removes the named kinds
by kind only and reconstructs nothing when the kind is absent. **Mutation authorization is an explicit vocabulary, not the
pinned `KNOWN_MARK_TYPES` collection (WE-M1.4.4-R1, F03/AD-M04):** the 14 authorized kinds are `bold`, `italic`, `underline`,
`strike`, `subscript`, `superscript`, `code`, `smallCaps`, `allCaps`, `hidden`, `color`, `highlight`, `link` and `style`. Of
those, the 6 payload-validated kinds (`underline`, `strike`, `link`, `color`, `highlight`, `style`) are proved against their
pinned payload rules and the 8 bare kinds refuse any payload attribute. The 11 deferred known kinds (`font`, `fontSize`,
`letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`, `deletion`, `formatChange`) are still
**readable** — an existing document carrying them loads, and their records are preserved by unrelated operations — but **both**
commands refuse a request naming one with `transaction.markInvalid`. `ext:`-prefixed and unknown kinds also refuse before any mark
is copied. Non-text occurrences inside the selection (atomic, opaque, `ext:`, `av:`) are preserved verbatim and receive no mark;
a text run protected by the accepted CP0 predicates (its own `x`/`unknown` payload, a mark payload bag, or an unknown or `ext:`
mark type — the simultaneous `color` + `highlight` pair named in the original wording is no longer a protected state from
revision 1.20) may only be kept whole and untouched, so a command that would change
its mark set refuses `transaction.resultInvalid`; a run carrying a revision-family mark is additionally a partition and merge
barrier for these commands. A collapsed mark command refuses `selection.selectionInvalid`, a cross-container selection refuses
`transaction.crossContainerUnsupported`, and a request that would create a canonical mark conflict or duplicate refuses
`transaction.markInvalid` rather than being repaired. Logical text offsets and structural addresses never change, so the published
mapping carries one `mark` step whose replay is a **coordinate identity** over a distinct owned result snapshot; a command with
no canonical effect returns the origin snapshot identity under the accepted no-change contract. Result-node growth, including
every nested canonical mark-value record such as a `ColorValue`, is predicted through the accepted shape gate before any result
structure is allocated. Still out of scope: cross-container formatting, pending typing marks, revision tracking or annotation
authoring, automatic registry creation or modification, multi-command execution, history and undo/redo, and UI integration (multi-command execution was delivered by WE-M1.4.5).

WE-M1.4.4-R1 hardens those two commands without changing their public contract. Local partition coordinates are clamped into
each source run's span, so a selection spanning several runs can never produce a negative or out-of-range slice and the
container's logical text is preserved exactly (including astral characters, combining sequences and ZWJ sequences). Planning is
bounded: the affected window is located by binary search over the container's prefix index, its lower bound is refused before any
replacement-plan entry exists, and origin occurrences, planned runs and normalization neighbours are charged incrementally with
an immediate stop, so a refusal under a small allowance inspects only the occurrences that allowance permits. The predicted
result-node count is measured **after** local normalization, so it is the canonical result-node figure rather than a pre-
normalization upper bound, and normalization materializes each merged run's text once instead of re-concatenating at every fold
step. No new command, allowance, code or entry point was added, and no deferred mark kind can be authored or removed through this
API. The WE-M1.4.4-R1 entry corrections (C01) also replaced the per-module protection predicates with one shared policy in
`src/transactions/protection.ts`, so the revision family (`comment`, `insertion`, `deletion`, `formatChange`) is now protected
against modification, partition, removal, merge, inheritance and relocation by every mutation primitive, not only by the mark
primitive.

WE-M1.4.5 executes a validated command list of any length as **one** transaction. The commands run in supplied order against
a single private canonical working copy, and each command's coordinates are resolved from the origin snapshot through the
actual transformations of the commands before it — an origin address is never reinterpreted as a working-copy address, and a
command may not name a container this transaction created. Because the origin snapshot's story and selection facilities describe
the origin, not the mutated working model, the transaction derives a transaction-local **working view** over the private copy
(`src/transactions/workingState.ts`) that provides current structural address resolution, logical inline offsets, grapheme and
caret validity, text-container classification, identity and reference safety, and the effective model constraints; it is a derived
index over the same authoritative model, is never published, and is rebuilt whenever a command changes canonical content. The
published mapping replays steps and address corrections in execution order, so a correction sits at its own point in the sequence
rather than in one global phase after all text and mark steps. The eight allowances are **cumulative across the transaction** and
are not reset per command; repeated work on the same occurrence is charged again, and the working-copy and result allowances remain
size constraints rather than sums of intermediate model sizes. Any command failure aborts the whole transaction: the working copy
is discarded, no result snapshot and no usable mapping are published, the origin bytes are untouched and the applicable typed refusal
is returned. A list that changes nothing returns the origin snapshot identity with an identity mapping; a list whose actual
transformations restore byte-identical canonical content is treated as **applied** and publishes an owned result snapshot and the
actual composed mapping. Cross-container deletion, replacement and formatting remain refused, and a mapped selection that becomes
cross-container refuses `transaction.crossContainerUnsupported`.

### 9.7 Minimal usage

```ts
const tx = applyTransaction(snap, [{ kind: 'insertText', container: at.container, offset: 3, text: 'hi\uD83D\uD83E\uD83D' }], null);
if (tx.status === 'no-change') {
  const at2 = mapPosition(tx.mapping, at.position, { affinity: 'downstream' });
}
```
