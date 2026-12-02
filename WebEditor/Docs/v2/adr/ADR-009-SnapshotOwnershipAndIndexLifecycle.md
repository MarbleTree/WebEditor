# ADR-009: Snapshot ownership and derived-index lifecycle

- Status: Accepted (decided and implemented during WE-M1.2; owner authorization of WE-M1.2 is recorded in
  `WebEditor/Docs/v2/milestones/WE-M1.2-Directive.md` revision 3.0). Strengthened, not re-decided, during
  WE-M1.2-R1 (findings M12-F03 and M12-F04); the WE-M1.2-R1 record is
  `WebEditor/Docs/v2/milestones/WE-M1.2-R1-Directive.md` revision 1.0.
- Decides: how a document snapshot owns document content; how derived indexes (content-id index, structural
  addressing, registry index, reference-edge index) are bound to a snapshot; when indexes are rebuilt and when
  they are refused
- Supersedes: the open candidate list in `WE-M1.2-Directive.md` revision 2.0 §7 (mechanisms 1-4, "the choice is a
  decision for the WE-M1.2 architecture review"). It also closes the WE-M1.1-R1 finding disposition behind TD-27.
- Related: ADR-002 (canonical model as source of truth), ADR-007 (v2 only), ADR-008 (lossless JSON boundary),
  WE-M1.2 work packages A and B, findings R1-F01 and R1-F02

## 1. Problem

The canonical model in `WebEditor/EditorEngine/src/model/` is the single source of document content (ADR-002), and
nothing else may become a second representation. WE-M1.2 has to give the editor three things at once:

1. A **stable thing to read** while later milestones (selection, transactions, history) work on it.
2. **Derived indexes** over that thing — authored content ids, structural addresses, typed registry entries,
   reference edges — which must never reach the wire.
3. **Protection against caller mutation.** Callers of a snapshot hold plain JavaScript objects. Plain objects,
   arrays and `Map`s are mutable; `readonly` in TypeScript is compile-time only, `Object.freeze` does not freeze
   `Map` contents, and preserved unknown content plus `x` extension carriers are attacker-supplied plain values.

The pinned corpus proves the shapes that make this non-trivial: `accept-unknown-data` nests arbitrary objects and
arrays inside blocks, `accept-x-carriers` carries extension payloads, `accept-opaque-extreme-exponent` requires
numeric **lexemes** (`1e401`, `1e-400`, `9007199254740993`) to survive untouched, and
`accept-cross-registry-same-key` requires that a key in one registry never merges with the same key in another.

WE-M1.1-R1 also left a boundary gap: the old `rejectMalformedModel()` guard covered only the document, section and
block containers, so malformed shapes deeper in the graph reached validation code that assumes initialized objects
(TD-27). A snapshot pipeline that copies and indexes a model cannot start until that entry gate is whole, because
copying a malformed graph is exactly the moment where an unguarded property access becomes a `TypeError`.

## 2. Options considered

### 2.1 Ownership

| Option | Verdict |
|---|---|
| **Non-owning view of the caller's model** (snapshot keeps a reference; immutability by convention) | Rejected. A caller holding the model can change what the snapshot reports. No amount of `readonly` fixes an alias to a mutable `Map`. |
| **Recursive `Object.freeze` at snapshot creation** | Rejected as sufficient. `Object.freeze` does not freeze `Map` contents, so every registry, unknown bag and payload would need a separate frozen projection — and freezing mutates the caller's own objects, which is a visible side effect on the input. |
| **`Proxy` read-only accessor discipline** | Rejected as sufficient. Enforcement happens only on paths that go through the proxy; code that already holds an alias bypasses it entirely, and every accessor becomes a trap to maintain. |
| **Structural-equality re-check before each index use** | Rejected as ownership. It detects external mutation, it does not prevent it, and its cost is proportional to document size on every access. It remains available in the test tree (`tests/model-equivalence.ts`) as a *guard*, not a mechanism. |
| **`JSON.stringify` / `JSON.parse` cloning** | Rejected outright. It destroys numeric lexemes, drops `Map`s, and re-orders members — the exact corruption ADR-008 exists to prevent. |
| **Shallow spread cloning** | Rejected. Nested containers stay shared, so mutation below the first level still reaches the snapshot. |
| **Persistent data structures / structural sharing** | Deferred, not rejected as a concept. It is an optimization for repeated snapshots of one document, and no measured editing workload exists yet. Adopting it now would change the model shape every other module consumes. |
| **Owned independent deep copy, bounded, table-driven** | **Chosen.** |

### 2.2 Index lifecycle

| Option | Verdict |
|---|---|
| Indexes keyed by document revision, reusable across snapshots | Rejected. Two independent snapshots can both be revision 1; a revision is not an identity. Reuse by revision would answer a query with another document's data. |
| Index mutation APIs (patch an index in place) | Rejected for the whole of WE-M1.2. There is no mutation mechanism in this milestone (mutation is WE-M1.4), and an in-place patch would need a soundness argument that no incremental indexing has yet earned. |
| Full index construction per snapshot, indexes private and effectively immutable, rebuilt on every new snapshot | **Chosen.** |
| Incremental (delta) indexing | Deferred until a measured editing workload justifies it, as WE-M1.2 directive revision 2.0 already anticipated. |

## 3. Decision

**A document snapshot owns an independent canonical model instance.** It is not a view of a caller-owned model.

The construction pipeline is fixed and ordered, and no partially constructed snapshot can escape it:

1. **Bounded settings check.** Invalid limit configuration refuses as a caller fault
   (`validation.settingsInvalid`) before any document input is touched — the WE-M1.1-R1 rule, kept distinct from
   invalid document content.
2. **Bounded model-shape gate** (`src/validation/model-shape.ts`, `checkModelShape`). This closes R1-F01: the whole
   supported canonical model, including nested structures, is validated against a descriptor table before anything
   copies or indexes it. Required, nullable and omitted properties are distinguished; cycles are detected with an
   ancestor path plus close sentinels; malformed runtime values are refused with existing diagnostic codes rather
   than surfacing as `TypeError`/`RangeError`.
3. **Independent structural copy** (`src/snapshot/ownership.ts`, `copyCanonicalModel`). Iterative, table-driven off
   the same `SHAPE_ENTRIES` the gate uses, so the copy cannot drift from the accepted shape. It allocates fresh
   `{}`, `[]` and `Map` shells, preserves insertion order for ordered maps and arrays, preserves numeric lexemes
   verbatim, refuses unsupported runtime object types, refuses at `limits.maxNodes` **before** finishing the copy,
   and detects cycles with the same ancestor-path discipline.
4. **Full validation of the owned copy** (`validateDocument`), so the published snapshot is validated against the
   thing it actually holds, not against the caller's input.
5. **Snapshot-specific derived indexes**: one traversal pass (`walkStructure`) producing nodes plus their model
   values, then the content-id index, the registry index and the reference-edge collection.
6. **Publication through a read-only query surface** (`src/snapshot/snapshot.ts`, `Snapshot`).

**Snapshot identity is opaque and unique; revision is a separate, session-local number.** Identity is never derived
from revision, and revision is never used as identity. Every index handle carries the snapshot's own token, so a
handle from another snapshot is refused with an explicit `snapshot-mismatch` status rather than answered with the
wrong document's data. An older snapshot stays valid with its own indexes; being older is not a reason to refuse.

**Nothing derived is persisted.** Structural addresses, content-index entries, registry indexes and reference edges
live only in the snapshot. Canonical output is unchanged by indexing — verified by re-serializing a snapshot's
owned model and comparing bytes.

## 3.1 WE-M1.2-R1 strengthening of this decision

WE-M1.2-R1 does not change any decision above. It closes two gaps that the decision implied but did not enforce.

**Encapsulation (M12-F03).** "Publication through a read-only query surface" was enforced only by TypeScript
`interface` shape, which a JavaScript caller can bypass by building a look-alike object. WE-M1.2-R1 makes the
concrete implementation module-private (`class OwnedSnapshot`), publishes only `interface Snapshot`, and records each
published instance in a module-private `WeakSet`. Every public query - in `src/api.ts` and in the snapshot's own
methods - refuses an object the factory did not publish with the query diagnostic `validation.snapshotUnowned`. The
check is one hash lookup per query and is not a cloning mechanism; no additional deep copy was introduced.

**Construction capability (architectural review closure, CP-01).** Hiding the class is only half of the rule: a JavaScript
reader can take the constructor out of a published instance through its prototype (`snapshot.constructor`) and call it,
which would build an object that never went through the validated pipeline. The constructor therefore demands a
module-private construction token that no caller can present, and the published instance is `Object.freeze`d so a caller
cannot shadow a query method or replace a property on the object the factory handed out. The WeakSet membership check is
kept unchanged beside these two measures.

**Address qualification (M12-F04).** "Every index handle carries the snapshot's own token" was true of index handles but
not of structural addresses, which were bare `AddressStep[]`. WE-M1.2-R1 separates the two concepts the decision had
already assumed:

```typescript
type StructuralPath = readonly AddressStep[];              // a location shape, belongs to no snapshot

type SnapshotAddress = { snapshotId: string; path: StructuralPath };  // a location in one snapshot
```

`TraversalNode.address`/`parent`, lookup results, child and sibling lists, `RegistryAddress`, `RegistryLocation`,
`DocumentLocation` and reference edge addresses are `SnapshotAddress` values. Public location-consuming APIs accept
only `SnapshotAddress`; a raw path returns `invalid`, an address from another snapshot returns `snapshot-mismatch`, and
`snapshotAddress(snapshot, path)` is the exported qualifier for callers who hold a shape. Snapshot identity remains
opaque and is never derived from revision, content, or path shape, which is the sentence this ADR already stated and
which the R1 suite now enforces.

**Step ownership (architectural review closure, CP-02).** Qualification had frozen the caller's own step objects, which
contradicts the rule that a caller's model and paths stay untouched. `frozenAddress` now copies every step before freezing
the copy, and `AddressStep` declares its properties `readonly`. The caller's array and steps therefore remain writable when
they were originally writable, and every step, array and address the engine hands back is an independent frozen copy.

**Source validation (architectural review closure, CP-03).** `getParent` and `getSiblingAddresses` had dropped the last
step before resolving, so an address naming nothing still answered with the parent's collection. Every location-consuming
query now proves the complete source address first, so direct resolution, parent, ancestor, child and sibling queries
report the same status for the same address, and the document root keeps its documented answer.

**Result immutability (M12-F03, corrected at the architectural review closure).** Public query result wrappers, traversal
nodes and resolved node wrappers are `Object.freeze`d so a write into handed-out state throws rather than corrupting an
index. Registry entries are handed out as frozen defensive copies of the index record, so a write into a handed-out entry
cannot reach the record the snapshot looks up with; the entry's `RegistryAddress` payload stays a plain value because it is
a location rather than index state. TD-33 recorded the earlier representation, in which the internal index record itself was
handed out unfrozen; the closure patch resolves it in code, and `tests/snapshot-ownership.test.ts` accepts either outcome
because it counts only writes that silently succeed.

## 4. Why the copy is table-driven and iterative

The shape gate and the copy read the same descriptor table (`SHAPE_ENTRIES`, keyed by the 44 model kinds in
`SHAPE_SOURCE`). A new supported kind therefore cannot be accepted by one and missed by the other, which is the
drift risk a hand-written copy would carry. Iteration (explicit holder and payload worklists) rather than recursion
keeps stack depth independent of document depth, and the depth bound is derived from the approved model limits:

```text
depthBound = (maxBlockDepth + maxListDepth + maxTableDepth) * MODEL_DEPTH_FACTOR + 16
		   = (64 + 16 + 8) * 4 + 16 = 368 at the approved defaults
```

## 5. Consequences

**Positive**

- External aliases cannot change what a snapshot reports, at any depth, including registry `Map`s, unknown bags,
  extension carriers and opaque payloads. Verified by `tests/snapshot-ownership.test.ts`.
- Public query results cannot reach private state: traversal entries describe occurrences, addresses are frozen
 copies, registry entries are frozen defensive copies of the index record, and `referenceEdges()` hands out frozen
 defensive copies. Attempts to write into a public result throw in strict mode rather than corrupting an index. WE-M1.2-R1
 extends this to every public query wrapper, to traversal nodes, and to runtime refusal of objects the factory did not
 publish; the architectural review closure adds the construction capability token, a frozen published instance, and
 step-copying for structural addresses.
- Refusal is predictable and total: malformed or cyclic models, invalid configuration, and configured resource
  boundaries all refuse without publishing a partial snapshot.
- The snapshot's own canonical text is byte-stable, so indexing cannot have introduced editor state into DJSON.

**Costs, accepted knowingly**

- Snapshot construction costs roughly 2.3× `loadDocument` and 4.4× `validateDocument` at the same document
  (`WE-M1.2-Performance-Baseline.md`), and an owned snapshot of a 12k-node document retains on the order of 35 MB
  of V8 heap. This is the price of provable isolation with no incremental indexing, recorded as a baseline rather
  than optimized away.
- Full re-validation of the copy duplicates work the caller may already have done. Chosen deliberately: correctness
  over premature optimization, per the directive. A scoped re-validation contract would need a documented soundness
  argument before it may replace this.
- Snapshot lifetime is left to the garbage collector. No manual dispose, registry of live snapshots, or lifetime
  management is introduced; a snapshot and its indexes become unreachable together.

## 6. What this ADR does not decide

Selection and positions (WE-M1.3), mutation and transactions (WE-M1.4), undo/redo (WE-M1.5), incremental indexing,
persistent data structures, production rendering, DOM synchronization, resource acquisition (WE-M5.2/WE-M5.3), and
the writer allocation refinements deferred to WE-M1.7 (TD-29). None of those may be introduced under this decision.

## 7. Evidence

- `WebEditor/EditorEngine/tests/snapshot-ownership.test.ts` — mutation isolation for metadata and settings,
  sections and blocks, inline content and marks, lists and tables, registry `Map`s, unknown property bags,
  extension carriers, opaque payloads and numeric lexemes; attempts to mutate public results; malformed and cyclic
  refusal; snapshot creation at configured resource boundaries; failure without partial publication; two independent
  snapshots sharing revision 1 with distinct identities; foreign index and foreign address rejection; an older
  snapshot still valid with its own indexes; indexing cannot change canonical output.
- WE-M1.2-R1 suites - `tests/r1-snapshot-authenticity.test.ts` (forged snapshot objects refused at every public
  query, handed-out results refuse writes, snapshots independent) and `tests/r1-address-ownership.test.ts` (an address
  from snapshot A refused against snapshot B, independently created snapshots of identical content remain distinct,
  a raw structural path returns `invalid`, caller-provided address objects are not mutated). `tests/r1-option-validation.test.ts`
  and `tests/r1-diagnostic-truncation.test.ts` cover the option and truncation contracts this decision depends on.
- `WebEditor/EditorEngine/tests/traversal.test.ts`, `tests/identity-addressing.test.ts`,
  `tests/registry-references.test.ts` — traversal totality and order, parent/ancestor agreement, addressing,
  registry namespace separation, reference resolution kept separate from structural traversal, and no external
  fetching.
- `WebEditor/EditorEngine/tests/fixtures-conformance.test.ts` — all 53 pinned fixtures keep their expected outcome,
  and all 19 accepted fixtures additionally produce a valid snapshot with deterministic traversal, identity and
  reference behaviour, unchanged canonical serialization and byte-identical repeated serialization.
- `WebEditor/EditorEngine/tests/model-shape.test.ts` — the R1-F01 entry gate, including malformed root, section,
  block, inline, registry and extension structures.
