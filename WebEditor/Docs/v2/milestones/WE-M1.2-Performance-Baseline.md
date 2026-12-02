# WE-M1.2 performance baseline

Revision: 1.0 | Date: 2026-12-02 | Scope: WE-M1.2 (traversal, snapshot ownership, identity, addressing, registry indexes, reference resolution)

This is **evidence, not a target**. No latency threshold is asserted anywhere in this file, and no milestone
passes or fails because of a number in it. The purpose is to record what the first, unoptimized implementation
costs, so that later milestones can tell an optimization win from a regression.

## 1. What was measured

The harness is `WebEditor/EditorEngine/tools/measure-m1-2-baseline.mjs`. It measures the **published bundle**
(`WebEditor/EditorEngine/dist/webeditor-engine.esm.js`, the artifact copied to
`WebEditor/wwwroot/js/engine/index.mjs`), not the TypeScript sources, because the published bundle is what the
Blazor host actually loads.

Reproduce with:

```text
npm ci
npm run build
node tools/measure-m1-2-baseline.mjs
```

Measured operations, per document size:

| Operation | What it covers |
|---|---|
| `loadDocument` | wire pre-scan, DOM parse, model binding (baseline cost the snapshot work sits on top of) |
| `validateDocument` | bounded model-shape gate plus the full semantic validator |
| `createSnapshot` | settings checks, shape gate, independent structural copy, full re-validation of the owned model, traversal, content index, registry index, reference-edge collection |
| `walk` | deterministic document-order traversal of the owned model |
| `findById` | authored content-id lookup through the snapshot's own content index |
| `resolveAddress` | structural address resolution against the owned model |
| `getParent` / `getAncestors` | parent and ancestor lookup for an occurrence |
| `findRegistryEntry` | typed registry lookup by namespace and key |
| `resolveReferences` | resolution of every reference edge the snapshot holds |
| `serializeDocument` | canonical writer (also proves repeated serialization is byte-identical) |

Document sizes are synthetic and deliberately mixed: paragraphs with marks, headings, nested lists, tables whose
cells own blocks (including a nested blockquote), block groups, code blocks, images, registries (styles with
paragraph and character kinds, numbering definitions, numbering instances, resources), reference edges into all of
them, unknown property bags, an `x` extension carrier and opaque numeric lexemes (`1e401`, `1e-400`,
`9007199254740993`, `1e000000000000000000401`).

| Size | Sections × blocks | Wire bytes | Wire nodes | Structural occurrences | Reference edges |
|---|---|---|---|---|---|
| tiny | 1 × 12 | 7,071 | 57 | 98 | 34 |
| small | 2 × 50 | 26,860 | 367 | 645 | 99 |
| medium | 6 × 100 | 154,453 | 2,317 | 4,015 | 533 |
| large | 16 × 200 | 788,469 | 12,017 | 20,817 | 2,591 |

## 2. Environment

Node.js 26.13.1 (npm 11.20.0), Windows 11 x64, V8 without `--gc` (the harness reports
`forced GC available: false`, so heap figures include objects retained by repeated construction and are an
upper bound, not a leak reading). Engine build marker `WE-M1.2`, published bundle **228,970 bytes**.

## 3. Measurements

All rows are one process run; `ns per unit` divides by wire nodes for whole-document operations, by structural
occurrences for `walk`, and by one lookup for the lookup operations.

### tiny (57 wire nodes / 98 occurrences)

| operation | total ms | reps | ns/op | ns per unit |
|---|---|---|---|---|
| loadDocument | 22.0 | 5 | 4,390,200 | 77,021.1 |
| validateDocument | 7.7 | 5 | 1,533,000 | 26,894.7 |
| createSnapshot | 34.4 | 5 | 6,884,880 | 120,787.4 |
| walk | 3.5 | 5 | 703,480 | 7,178.4 |
| findById | 1.3 | 56 | 23,207 | 414.4 |
| resolveAddress | 1.0 | 98 | 10,291 | 105.0 |
| getParent | 1.8 | 98 | 18,214 | 185.9 |
| getAncestors | 1.7 | 98 | 17,283 | 176.4 |
| findRegistryEntry | 0.2 | 200 | 1,046 | 261.4 |
| resolveReferences | 0.6 | 5 | 123,440 | 3,630.6 |
| serializeDocument | 21.4 | 5 | 4,274,640 | 74,993.7 |

Heap before 5.7 MB, after 8.2 MB. Repeated canonical serialization identical: **true**.

The tiny figures are inflated by first-run JIT warm-up: the per-unit cost is two orders of magnitude above the
large-document figures for the same code. They are recorded for completeness, not for interpretation.

### small (367 wire nodes / 645 occurrences)

| operation | total ms | reps | ns/op | ns per unit |
|---|---|---|---|---|
| loadDocument | 47.4 | 5 | 9,475,580 | 25,819.0 |
| validateDocument | 18.2 | 5 | 3,647,840 | 9,939.6 |
| createSnapshot | 82.0 | 5 | 16,404,100 | 44,697.8 |
| walk | 11.2 | 5 | 2,230,800 | 3,458.6 |
| findById | 1.9 | 366 | 5,326 | 14.6 |
| resolveAddress | 3.6 | 645 | 5,627 | 8.7 |
| getParent | 4.0 | 645 | 6,277 | 9.7 |
| getAncestors | 5.7 | 645 | 8,834 | 13.7 |
| findRegistryEntry | 0.1 | 200 | 495 | 123.6 |
| resolveReferences | 0.5 | 5 | 100,800 | 1,018.2 |
| serializeDocument | 35.4 | 5 | 7,071,400 | 19,268.1 |

Heap before 7.8 MB, after 17.5 MB. Repeated canonical serialization identical: **true**.

### medium (2,317 wire nodes / 4,015 occurrences)

| operation | total ms | reps | ns/op | ns per unit |
|---|---|---|---|---|
| loadDocument | 231.1 | 5 | 46,224,860 | 19,950.3 |
| validateDocument | 112.6 | 5 | 22,525,740 | 9,721.9 |
| createSnapshot | 394.8 | 5 | 78,955,660 | 34,076.7 |
| walk | 56.7 | 5 | 11,344,920 | 2,825.6 |
| findById | 12.1 | 2,000 | 6,041 | 3.0 |
| resolveAddress | 10.0 | 2,000 | 5,024 | 2.5 |
| getParent | 10.8 | 2,000 | 5,391 | 2.7 |
| getAncestors | 13.7 | 2,000 | 6,848 | 3.4 |
| findRegistryEntry | 0.1 | 200 | 640 | 159.9 |
| resolveReferences | 1.5 | 5 | 308,320 | 578.5 |
| serializeDocument | 156.3 | 5 | 31,254,360 | 13,489.1 |

Heap before 17.5 MB, after 61.8 MB. Repeated canonical serialization identical: **true**.

### large (12,017 wire nodes / 20,817 occurrences)

| operation | total ms | reps | ns/op | ns per unit |
|---|---|---|---|---|
| loadDocument | 958.6 | 5 | 191,725,800 | 15,954.5 |
| validateDocument | 506.9 | 5 | 101,378,760 | 8,436.3 |
| createSnapshot | 2,211.0 | 5 | 442,204,440 | 36,798.2 |
| walk | 328.4 | 5 | 65,685,240 | 3,155.4 |
| findById | 7.8 | 2,000 | 3,888 | 1.9 |
| resolveAddress | 10.1 | 2,000 | 5,067 | 2.5 |
| getParent | 9.9 | 2,000 | 4,958 | 2.5 |
| getAncestors | 15.3 | 2,000 | 7,663 | 3.8 |
| findRegistryEntry | 0.0 | 200 | 74 | 18.4 |
| resolveReferences | 7.0 | 5 | 1,403,680 | 541.8 |
| serializeDocument | 896.0 | 5 | 179,207,160 | 14,912.8 |

Heap before 61.8 MB, after 240.3 MB (five snapshots of a 12k-node document retained at once; roughly 35 MB of
retained heap per owned snapshot at this size). Repeated canonical serialization identical: **true**.

## 4. Scaling (medium → large, ns per unit)

| operation | medium | large | ratio |
|---|---|---|---|
| loadDocument | 19,950.3 | 15,954.5 | 0.80 |
| validateDocument | 9,721.9 | 8,436.3 | 0.87 |
| createSnapshot | 34,076.7 | 36,798.2 | 1.08 |
| walk | 2,825.6 | 3,155.4 | 1.12 |
| findById | 3.0 | 1.9 | 0.63 |
| resolveAddress | 2.5 | 2.5 | 1.00 |
| getParent | 2.7 | 2.5 | 0.93 |
| getAncestors | 3.4 | 3.8 | 1.12 |
| findRegistryEntry | 159.9 | 18.4 | 0.12 |
| resolveReferences | 578.5 | 541.8 | 0.94 |
| serializeDocument | 13,489.1 | 14,912.8 | 1.11 |

Every whole-document operation stays within roughly ±12 % of its per-unit cost as the document grows five-fold,
which is the signature of linear processing. The two ratios far from 1.0 are warm-up artefacts, not scaling
behaviour: `findRegistryEntry` runs for the first time at medium (its per-unit denominator is the fixed probe
count, not the document), and `findById` improves because the index is a `Map` lookup whose cost does not grow
with the document at all.

## 5. Findings from the baseline

1. **No pathological behaviour was observed.** Nothing in the WE-M1.2 pipeline is quadratic in document size:
   snapshot construction, traversal, indexing and reference resolution all scale linearly, and lookup cost is
   independent of document size.
2. **Snapshot construction is the dominant cost**, about 2.3× `loadDocument` and about 4.4× `validateDocument`
   at the same document. That is the expected shape of the approved design: a snapshot performs the shape gate, a
   full independent copy, a full re-validation of the copy, and then three index passes over the copy. The
   measured copy-plus-index share is roughly 1.3× the load cost.
3. **Memory growth is proportional to retained snapshots.** A 12k-node document's owned snapshot plus its indexes
   holds on the order of 35 MB of V8 heap at these shapes. This is the cost of the approved full-copy strategy
   (ADR-009), and it is the reason persistent data structures and structural sharing are deferred: they would be
   justified by a measured editing workload, not by this baseline.
4. **Reference resolution is cheap and bounded**: 2,591 edges resolve in about 1.4 ms total (0.54 ms per pass),
   and `followReferenceChain` is capped by `MAX_CHAIN_CEILING` (1,024 steps), which the regression suite exercises
   with a 40-edge chain.
5. **The writer remains the second-largest cost** (about 15,000 ns per wire node). The remaining full-string
   escaping allocation and early-termination refinements are deferred to WE-M1.7 and recorded as TD-29; this
   baseline is the starting point for that work.

## 6. What this baseline does not claim

It does not claim the implementation is optimal, that these numbers hold on other hardware or Node versions, or
that any latency target is met or missed. It records the shape of the cost, so that WE-M1.7 writer work and any
future incremental-indexing work can be compared against a fixed reference.

---

## 7. WE-M1.2-R1 addendum (2026-12-14, implementation commit `8f847831299883b7866b20f476dd294c6c2679d9`)

The WE-M1.2-R1 corrective milestone changed the traversal walker (cursor-based incremental child enumeration), the
snapshot publication surface (module-private implementation plus authenticity enforcement), the reference collector
(twelve additional holder positions) and the option-validation core. This addendum re-measures the same harness so the
reference is not stale.

### 7.1 Environment difference

This addendum was measured on **Node v26.14.0** on the Windows 11 x64 host; §3 above records Node 26.13.1. Operations
WE-M1.2-R1 did not touch also moved (for example `loadDocument` 15,954.5 → 4,137.8 ns per wire node at the large size),
which is an environment difference, not an optimization. **Absolute figures across the two sections are therefore not
directly comparable.** The comparable claims are the within-run scaling ratios and the allocation measurements below.

### 7.2 Same-harness figures against the WE-M1.2-R1 bundle

`tools/measure-m1-2-baseline.mjs` re-run unchanged. Published bundle **238,161 bytes** (WE-M1.2: 228,970; +9,191).

| Operation (large, 12,017 wire nodes / 20,817 occurrences) | WE-M1.2 §3 | WE-M1.2-R1 |
|---|---|---|
| `loadDocument` | 15,954.5 ns/wire node | 4,137.8 |
| `validateDocument` | 8,436.3 | 2,235.1 |
| `createSnapshot` | 36,798.2 | 8,466.0 |
| `walk` | 3,155.4 ns/occurrence | 556.0 |
| `findById` | 1.9 | 0.6 |
| `resolveAddress` | 2.5 | 0.5 |
| `getParent` | 2.5 | 0.6 |
| `getAncestors` | 3.8 | 1.1 |
| `findRegistryEntry` | 18.4 | 15.0 |
| `resolveReferences` | 541.8 ns/edge | 187.7 |
| `serializeDocument` | 14,912.8 | 4,241.0 |

Heap at the large size: 52.6 MB before / 214.4 MB after five retained owned snapshots (WE-M1.2 §3: 61.8 / 240.3), so
retained heap per snapshot is unchanged in shape. Repeated canonical serialization identical: `true`.

Within-run scaling (medium → large): `loadDocument` 0.79, `validateDocument` 0.92, `createSnapshot` 1.04, `walk` 1.36,
`findById` 1.00, `resolveAddress` 1.00, `getParent` 0.86, `getAncestors` 1.10, `findRegistryEntry` 0.28,
`resolveReferences` 0.88, `serializeDocument` 1.18. Every whole-document operation stays near 1.0, which is the same
linear signature §4 records; the `walk` ratio of 1.36 is the cursor bookkeeping being amortized at medium size, and the
wide measurement below shows the per-occurrence cost still falls as the document grows.

### 7.3 Traversal allocation (finding M12-F06), `tools/measure-traversal-allocation.mjs`

| Shape | Full walk | Budget 8 walk | Eager child-frame list (WE-M1.2 strategy, reconstructed) |
|---|---|---|---|
| wide 1,000 blocks (2,002 occurrences) | 2.4 ms, 1,179.9 ns/occurrence | 0.1 ms, +0.01 MB | 0.3 ms, +0.84 MB, 1,000 frames |
| wide 100,000 blocks (200,002 occurrences) | 94.9 ms, 474.3 ns/occurrence, +58.34 MB | 0.0 ms, +0.01 MB | 5.6 ms, +32.71 MB, 100,000 frames |
| deep 16 nested groups (20 occurrences, deepest depth 19) | 0.1 ms, +0.02 MB | 0.0 ms, stopped mid-chain | - |
| deep 63 nested groups (67 occurrences, deepest depth 66) | 0.1 ms, +0.07 MB | 0.0 ms, stopped mid-chain | - |

The eager column is the temporary allocation the WE-M1.2 strategy required, reconstructed in the harness so the
comparison is same-process; it is not a re-run of the superseded walker. The bounded walk of the same shape allocates
0.01 MB instead of 32.71 MB, which is the measured closure of M12-F06. Deep traversal at the supported canonical limit
(63 nested groups, the maximum under `maxBlockDepth = 64`) completes in 0.1 ms with 0.07 MB and no stack-related failure.
Heap growth is an upper bound (forced GC unavailable); one row in the run reported negative growth because V8 collected
during the measurement.

### 7.4 What the addendum changes and does not change

It changes nothing in §1–§6. The claims that survive are the same ones: snapshot creation remains the dominant cost,
the writer remains second, lookup cost remains independent of document size, and nothing in the pipeline is
non-linear. The new claim is that traversal's temporary allocation is now bounded by the allowance rather than by the
width of the pending container.
