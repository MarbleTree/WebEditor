# WE-M1.4 Performance Baseline

**Status:** measured at the WE-M1.4.1 checkpoint
**Date:** 2026-12-06
**Engine build:** WE-M1.4.1 | published bundle: 301,974 bytes | node 26.14.0 | unicode 17.0 | Intl.Segmenter: true

```text
WE-M1.4.1 transaction and mapping baseline
node v26.14.0 · bundle 301974 bytes
```

Re-measurement command: `node tools/measure-m1-4-transactions.mjs` from `WebEditor/EditorEngine`, against the
**published** `dist/webeditor-engine.esm.js` bundle (not the TypeScript sources).

## 1. What is and is not measured here

WE-M1.4.1 authorizes the transaction and mapping **contracts**, ownership, budgets, identity mapping and the working-copy
lifecycle. It does not authorize mutation primitives, so every `applyTransaction` call that passes validation reaches the
documented `transaction.primitiveUnavailable` refusal. The measurements therefore cover, honestly:

| Phase | Measured at 1.4.1? |
|---|---|
| command validation and normalization | **yes**, fully |
| option normalization and budget establishment | **yes**, fully |
| working-copy construction (print + re-read) | **yes**, fully |
| mutation execution | **no** — the primitives arrive in WE-M1.4.2–1.4.4; the row measures the refusal boundary |
| final canonical validation | **no** — reached only once mutation exists |
| result snapshot construction | **no** — reached only once mutation exists |
| mapping construction (identity mapping) | **yes**, fully |
| repeated position mapping | **yes**, fully (identity replay plus both snapshot re-reads) |
| selection mapping | **yes**, fully (endpoint replay, re-derivation, caret re-validation) |
| total transaction latency | **yes**, as the validated-and-refused latency floor |

No phase is extrapolated. The rows labelled `mutation execution`, `canonical validation` and `result snapshot
construction` are absent from the tables rather than reported as zero.

## 2. Shapes

| shape | canonical bytes | structural nodes | shape content |
|---|---:|---:|---|
| small ordinary document | 589 | 6 | three paragraphs, one with a link mark |
| long text paragraph | 20,174 | 4 | one paragraph holding a single long text run |
| many formatted runs | 111,942 | 6,003 | 6,000 text-bearing containers, each carrying a mark |
| grapheme-heavy text | 31,962 | 1,803 | 1,800 text-bearing containers of combining and astral sequences |
| wide document | 48,409 | 802 | 800 sibling text-bearing containers under one parent |
| deeply nested document | 3,606 | 64 | 61 paragraphs nested six levels deep through `group` containers |

The deeply nested shape addresses its leaf paragraph through a 61-step structural path, which is why the mapping rows
for that shape are an order of magnitude above the others.

## 3. Warm measurements (ms per operation)

| phase | small ordinary | long paragraph | many runs | grapheme-heavy | wide | deeply nested |
|---|---:|---:|---:|---:|---:|---:|
| command validation (refused record) | 0.0011 | 0.0005 | 0.0005 | 0.0003 | 0.0004 | 0.0003 |
| option normalization (no-change) | 0.0015 | 0.0008 | 0.0007 | 0.0012 | 0.0008 | 0.0008 |
| working-copy construction (validated list) | 0.0832 | 0.5336 | 13.1298 | 4.0588 | 4.1692 | 0.4965 |
| mapping construction (identity) | 0.0010 | 0.0005 | 0.0006 | 0.0006 | 0.0005 | 0.0004 |
| repeated position mapping | 0.0042 | 0.0033 | 0.0054 | 0.0043 | 0.0030 | 0.2117 |
| selection mapping | 0.0100 | 0.0076 | 0.0132 | 0.0119 | 0.0091 | 0.4520 |
| total transaction latency (refused primitive) | 0.0496 | 0.5228 | 13.1756 | 3.9645 | 4.1580 | 0.4752 |

Repetitions: 2,000 for validation, normalization, mapping construction, position mapping and the budget refusals;
1,000 for selection mapping; 200 for working-copy construction and total latency.

## 4. Cold versus warm

| shape | cold working-copy construction | warm working-copy construction | ratio |
|---|---:|---:|---:|
| small ordinary | 8.76 ms | 0.0832 ms | 105.2 |
| long paragraph | 3.86 ms | 0.5336 ms | 7.2 |
| many runs | 31.34 ms | 13.1298 ms | 2.4 |
| grapheme-heavy | 7.42 ms | 4.0588 ms | 1.8 |
| wide | 6.69 ms | 4.1692 ms | 1.6 |
| deeply nested | 1.32 ms | 0.4965 ms | 2.7 |

Other cold measurements, one repetition each: command proof 0.0048–0.3083 ms across the shapes; a no-change transaction
plus identity mapping 0.0303–0.1156 ms. The one-time cost is the engine's first module evaluation and first shape
construction, not a per-transaction cost; the working-copy ratio is the only row where cold and warm differ by an order
of magnitude, and only for the smallest shape.

## 5. Budget refusals (allowance set to 1, counted before allocation)

| shape | refusal | ms/op |
|---|---|---:|
| small ordinary | command-list ceiling | 0.0025 |
| small ordinary | inserted-text ceiling | 0.0019 |
| small ordinary | working-copy node budget | 0.0026 |
| long paragraph | working-copy node budget | 0.0022 |
| many runs | working-copy node budget | 0.0020 |
| grapheme-heavy | working-copy node budget | 0.0026 |
| wide | working-copy node budget | 0.0021 |
| deeply nested | working-copy node budget | 0.1090 |

Every refusal returns before any working copy is built, so the cost is the budget comparison alone — 0.0019–0.0026 ms
regardless of document size. The deeply nested row is the exception because the working-copy pre-check calls
`structuralNodeCount()`, which walks the model; 0.109 ms is that walk, still far below the 1.32 ms cold / 0.4965 ms warm
construction it replaces.

## 6. Methodology and caveats

* Runtime: node v26.14.0, V8, Windows 11; Unicode 17.0; `Intl.Segmenter` available.
* Measurements are against the published ESM bundle, so they include minification and the module-loading boundary.
* Cold = first call after module evaluation, one repetition. Warm = after the shape has been read and its snapshot
  constructed, with the repetition counts above.
* **Heap figures are not usable as allocation evidence.** The harness reports `process.memoryUsage().heapUsed` deltas
  without forcing garbage collection, so the deltas range from −30 MB to +77 MB and appear with both signs across rows.
  They are reproduced here only to make the limitation explicit; no allocation-per-operation claim is drawn from them.
  Allocation evidence comes instead from the tests, which prove that a budget refusal returns before a working copy is
  built.
* The working-copy row is the print-and-re-read route: `snapshot.canonicalText()` followed by
  `loadDocument(text, { model: { maxNodes: maxWorkingCopyNodes } })`. It is the only route available to a layer that
  cannot reach a snapshot's private model (TD-42).
* `total transaction latency` for these shapes is a **refusal floor**: it is the cost of everything WE-M1.4.1 does
  before the mutation primitives exist. It is not a completed-edit latency and must not be quoted as one.

## 7. What the numbers do and do not support

* Working-copy construction dominates everything measured: 0.0832 ms for a 6-node document, 13.13 ms for 6,003 nodes,
  i.e. roughly 2.2 µs per structural node. Total latency tracks it within 0.05 ms.
* Position and selection mapping are independent of document size (3–13 µs) except for the address-path outlier: a 61-step
  path costs 0.2117 ms per position map and 0.452 ms per selection map, because each mapping re-reads the address on both
  snapshots. Structural address cost is linear in path depth, and deep nesting is therefore a real cost centre for
  mapping-heavy editing.
* **Full snapshot copying is not claimed to be suitable for interactive editing at every document size.** At 6,003 nodes
  the copy alone is 13.1 ms, which is above a 16.7 ms frame budget's comfortable margin once a real edit adds mutation,
  validation and snapshot construction on top. WE-M1.4.1 does not introduce structural sharing or incremental
  validation, and this document does not claim they are unnecessary — it records that the copy cost is linear and
  measured, and TD-42 registers the print/re-read overhead as debt to be retired by a later checkpoint.
* No structural sharing, incremental validation, caching or memoization was added to improve any row.

## 8. Clarification of the WE-M1.3-R1 selection refusal speedup ratios

The WE-M1.3-R1 addendum in `WE-M1.3-Performance-Baseline.md` reports refusal ratios of 1.3, 17.5, 5.0, 323.3, 0.1, 16.0
and 13.5 for seven shapes. Those ratios are **not** a speedup guarantee and were never meant to be read as one:

* The numerator is the full enumeration, whose cost scales with the records the shape would emit (7 spans → 0.4 ms;
  3,999 spans → 97.0 ms). The denominator is the refusal, whose cost is the preflight alone (story-index lookup plus
  binary searches) and stays in a 0.2–0.5 ms band regardless of size. A ratio of two quantities with different growth
  rates is expected to vary by two orders of magnitude across shapes.
* The `deeply nested containers` row is not a refusal at all: that range holds one fragment, fits the allowances, and
  reports `status: ok` with one allocated record, so its ratio (0.1) is inverted by construction. It was reported as
  measured rather than filtered out.
* The `long text runs` row at 1.3 is a near-tie because seven spans is already smaller than the preflight.
* The invariant evidence in that table is the `allocated records` column — six of seven shapes refuse with **zero**
  allocated records — and the refusal band staying flat while the full enumeration grows. The M13-F03 guarantee is
  "budget checked before allocation", and that is what those columns prove. The ratio column is a derived quantity only.

## 9. Bundle growth

The published engine bundle grew from **273,577 bytes** (WE-M1.3-R1 closure) to **301,974 bytes** (+28,397 bytes,
+10.4%) for the transaction and mapping contracts, validation, limits, mapping ownership and the identity-mapping path.
Gzip size 65.51 kB. The WE-M1.4.1 tests are not part of the bundle.

## 10. WE-M1.4.1-R1 bundle note

The corrective patch WE-M1.4.1-R1 grew the published bundle from **301,974 bytes** (WE-M1.4.1) to **306,267 bytes**
(+4,293 bytes, +1.4%) for null-safe record proof, normalized engine-owned settings records, engine-owned frozen addresses
and structural path steps in mapped output, bounded code-point measurement and diagnostic slicing. Gzip size 66.37 kB.
No phase timing in the tables above was re-measured at WE-M1.4.1-R1: the patch changes preflight work only — inserted-text
code-point measurement now stops once the remaining allowance is exceeded, so the over-budget band is expected to be flat or
lower — and that expectation is **not** claimed as a measurement here.
