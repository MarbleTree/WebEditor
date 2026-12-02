# Engine public API

Revision: 1.1 | Date: 2026-12-14 | Status: current for WE-M1.2-R1

Scope: the framework-independent engine surface published as `webeditor-engine.esm.js` and re-exported by `WebEditor/EditorEngine/src/index.ts`. Nothing in this surface touches the DOM, Blazor, `ArticleService` or `StorageService`, and no read ever falls back to a second document format. Canonical DJSON v2 is the only supported format (ADR-007).

Every operation is total: it returns a result object, never throws for malformed input, and never hands out a partially constructed document or snapshot. Revision 1.1 records the WE-M1.2-R1 contract corrections: explicit option validation, truthful diagnostic truncation, encapsulated snapshot construction, and snapshot-qualified addresses.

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

Selection, cursors, text offsets and grapheme navigation (WE-M1.3); `replaceNode` / `insertNode` / `removeNode` and any mutation primitive or index-mutation API (WE-M1.4); undo/redo and history (WE-M1.5); incremental indexing; persistent data structures; DOM or Blazor dependencies; production rendering; resource fetching; DJSON v1 compatibility.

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
