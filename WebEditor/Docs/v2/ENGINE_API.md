# Engine public API

Revision: 1.0 | Date: 2026-12-14 | Status: current for WE-M1.2

Scope: the framework-independent engine surface published as `webeditor-engine.esm.js` and re-exported by `WebEditor/EditorEngine/src/index.ts`. Nothing in this surface touches the DOM, Blazor, `ArticleService` or `StorageService`, and no read ever falls back to a second document format. Canonical DJSON v2 is the only supported format (ADR-007).

Every operation is total: it returns a result object, never throws for malformed input, and never hands out a partially constructed document or snapshot.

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

`options` carries the two limit families. Omitting a family keeps the approved default; supplying a value outside its approved ceiling is a configuration fault reported as `settings.invalid` (wire) or `validation.settingsInvalid` (model) before any document input is touched, never replaced by a default, and kept distinct from a document refusal.

`Finding` is `{ code: string, severity: string, message: string, path: string | null }`. Diagnostic codes are the upstream DJSON v2 vocabulary; the engine does not invent competing codes.

`truncated` is true when the configured diagnostic budget (`wire.maxDiagnostics`, default 64, ceiling 1024) could not retain every finding. Truncation never turns invalid content into accepted content: `accepted`/`valid`/`ok` stay false.

---

## 2. The snapshot layer (WE-M1.2)

A snapshot owns an independent canonical model. It is not a view of the caller's model (ADR-009).

```ts
createSnapshot(model: DocumentModel, options: SnapshotOptions | null): SnapshotResult
```

| Type | Fields |
|---|---|
| `SnapshotResult` | `ok: boolean`, `snapshot: Snapshot \| null`, `diagnostics: Finding[]`, `truncated: boolean` |
| `SnapshotOptions` | `limits: ModelLimitOverrides \| null`, `wire: WireLimitOverrides \| null`, `maxDiagnostics: number \| null`, `revision: number \| null` |

`createSnapshot` bounded-validates the supplied model, deep-copies it, re-validates the copy, and builds the snapshot's indexes. If any step refuses, `ok` is false, `snapshot` is null, and no partially constructed snapshot escapes.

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
snapshot.resolveAddress(address: StructuralAddress): LookupResult
snapshot.getParent(address: StructuralAddress): LookupResult
snapshot.getAncestors(address: StructuralAddress): AncestorResult
snapshot.getChildAddresses(address: StructuralAddress): AddressList
snapshot.getSiblingAddresses(address: StructuralAddress): AddressList
snapshot.findRegistryEntry(namespace: string, key: string, foreign?: RegistryIndexHandle | null): RegistryResult
snapshot.resolveReferences(): ReferenceResult
snapshot.referenceEdges(): ReferenceEdge[]
```

The directive's conceptual `walk(snapshot, options)` / `findById(snapshot, id)` shape is satisfied by this snapshot-owned query interface: the indexes are private to the snapshot, so they cannot be passed separately and cannot be substituted by a foreign index. The `foreign` parameter exists only so a caller can *demonstrate* rejection of another snapshot's handle; it never makes a foreign index usable.

### Result vocabularies

| Type | Fields | `status` values |
|---|---|---|
| `LookupResult` | `status`, `node: TraversalNode \| null`, `address: StructuralAddress \| null` | `found`, `notFound`, `invalid`, `snapshot-mismatch` |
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
  address: StructuralAddress, // full path from the document root
  parent: StructuralAddress | null,
  contentId: string | null,   // authored id only; never generated
}

AddressStep { container: string, index: number }
StructuralAddress = AddressStep[]
RegistryEntry { namespace: string, key: string, kind: string, address: RegistryAddress }
RegistryAddress { kind: 'registry', namespace: string, key: string }
ReferenceEdge { sourceKind, address, role, namespace, key, expectKind }
ReferenceChain { steps: ReferenceResolution[], cycle: boolean, truncated: boolean }
```

`RegistryIndexHandle` and `ContentIndexHandle` are opaque capability tokens (`{ token, namespaces, lookup, keys }` / `{ token, lookup, keys }`). They are the only way to name an index, and every lookup re-checks the token against the snapshot.

---

## 3. Ownership rules (what the API guarantees)

1. **Input is never retained.** `createSnapshot` copies the model; mutating the caller's model afterwards cannot change the snapshot. This holds for metadata, settings, sections, blocks, inline content, marks, lists, tables, registry maps, unknown-property bags, extension carriers, opaque payloads and numeric lexemes.
2. **No private state leaks.** Query results are `TraversalNode` values and address arrays, never references into the snapshot's internal arrays, maps or model. `getChildAddresses`, `getSiblingAddresses` and `referenceEdges()` return fresh arrays; mutating them cannot change the snapshot.
3. **Copy is bounded.** The copy refuses at `limits.maxNodes` and at a depth bound derived from the approved nesting limits (`(maxBlockDepth + maxListDepth + maxTableDepth) * 4 + 16`, 368 at defaults). Cycles in the runtime object graph are refused with `validation.cycleDetected`.
4. **Indexes belong to their snapshot.** A handle from snapshot A used against snapshot B returns `snapshot-mismatch`. An older snapshot stays valid alongside a newer one.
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

Registry traversal is a separate typed operation (`findRegistryEntry`, `snapshot.registryIndexHandle().namespaces/keys`); registries are not structural children of the document. Reference edges (`styleId`, `numberingId`, `numberingInstanceId`, `resourceId`, style `basedOn`/`next`/`link`, font `substitute`) are never followed by `walk`; they are enumerated by `referenceEdges()` and resolved by `resolveReferences()`. Unknown content and extension payloads appear as opaque leaves; their internal properties are not interpreted as canonical nodes.

`walk` accepts `WalkOptions { maxNodes: number | null }` and sets `truncated` when it stops early.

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
