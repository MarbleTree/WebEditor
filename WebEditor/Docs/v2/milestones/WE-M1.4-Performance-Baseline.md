# WE-M1.4 Performance Baseline

**Status:** measured at the WE-M1.4.1 checkpoint; re-measured for the text mutation primitives at WE-M1.4.2 (see §11);
re-measured for the structural mutation primitives at WE-M1.4.3 (see §15); re-measured with bounded-enumeration instrumentation
for the WE-M1.4.3-R1 corrective patch (see §16); re-measured with five-figure enumeration work and isolated phase attribution
for the WE-M1.4.3-R1 architectural closure (see §16.7); measured for the mark mutation primitives at WE-M1.4.4 with exact
charges and isolated phase attribution (see §17); re-measured with bounded planning-work counters and normalization-materialization
evidence for the WE-M1.4.4-R1 corrective patch (see §18); measured for atomic multi-command execution at WE-M1.4.5 with
cumulative charges, correction-stage counts and early/late refusal pricing (see §19); re-measured for the WE-M1.4.5-R1
corrective hardening with stage-replay charges, occurrence-provenance audits, intermediate shape boundaries and no-change
planning charges (see §20); **consolidated for the complete WE-M1.4 transaction engine at WE-M1.4.6 in one measured pass over
the shipped production bundle, with applied and refused transactions distinguished, elapsed rows separated from phase proxies
and the CP0-A counting boundaries taken through public allowances only (see §21)**
**Date:** 2026-12-08 (WE-M1.4.6 consolidated measurements; WE-M1.4.5-R1 measurements 2026-12-07; the WE-M1.4.5 multi-command
rows in §19 were recorded at the 2026-12-07 WE-M1.4.5 head, the WE-M1.4.4-R1 mark-mutation rows in §18 at the 2026-12-06
WE-M1.4.4-R1 head, WE-M1.4.4 mark-mutation measurements 2026-12-07, WE-M1.4.3-R1 structural measurements 2026-12-06; §16.7
re-measured at the closure)
**Engine build:** WE-M1.4.6 integration and verification | published bundle: 389,556 bytes (WE-M1.4.5-R1 was 388,157, WE-M1.4.5
382,396) | node 26.14.0 (§16.7, §17, §19, §20, §21) / 24.22.1 (§16) | unicode 17.0 | Intl.Segmenter: true

```text
WE-M1.4.1 transaction and mapping baseline
node v26.14.0 · bundle 301974 bytes
```

Re-measurement command: `node tools/measure-m1-4-transactions.mjs` from `WebEditor/EditorEngine`, against the
**published** `dist/webeditor-engine.esm.js` bundle (not the TypeScript sources). The mark-mutation rows in §17 come from
`node tools/measure-m1-4-4-mark-mutations.mjs`, run the same way against the published bundle; the multi-command rows in §19
come from `node tools/measure-m1-4-5-multi-command.mjs`, run the same way against the same published bundle; the corrective
hardening rows in §20 come from `node tools/measure-m1-4-5-r1.mjs`, run the same way against the published bundle.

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
lower — that expectation is **not** claimed as a measurement here.

## 11. WE-M1.4.2 text-mutation measurements

Measured on the same machine and runtime as the tables above: Windows, node v26.14.0, `unicode` 17.0, `Intl.Segmenter`
available, against the **published** `dist/webeditor-engine.esm.js` bundle (322,910 bytes, sha-256
`a095eb9e6c59e16154bbc557acef87fda36a00cdc662ab886f1a915121a7cb5e`), not the TypeScript sources.
Re-measurement command: `node tools/measure-m1-4-2-text-mutations.mjs` from `WebEditor/EditorEngine`.

**Methodology.** One process per shape. A *cold* row is the first transaction in that process, so it carries first-touch
cost; every *warm* row repeats the same operation in a loop and reports milliseconds per operation. Run counts scale
down with shape size (the two largest shapes run 10 iterations of the whole-transaction rows and 100/50 of the mapping
rows instead of 200/2000/1000) so the whole table stays inside a bounded wall-clock budget. Phases are separated where
the phase can be reached without a mutation primitive; rows marked *proxy* measure the surrounding work rather than the
primitive itself and are labelled as such. All numbers are as measured, not averaged across runs.

### 11.1 Shapes measured

| Shape | Serialized bytes | Structural nodes |
|---|---:|---:|
| small ordinary | 589 | 6 |
| long paragraph | 20,174 | 4 |
| many runs | 111,942 | 6,003 |
| grapheme heavy | 31,962 | 1,803 |
| wide | 48,409 | 802 |
| deep | 3,606 | 64 |
| heading | 637 | 6 |

The `heading` shape is new at this checkpoint: it is the smallest authorized container previously unmeasured inside the
text-mutation path, and it separates container-kind dispatch cost from document size.

### 11.2 Cold single-operation latency (1 op each)

| Shape | `insertText` | `deleteSelection` | `replaceSelection` |
|---|---:|---:|---:|
| small ordinary | 17.42 ms | 3.77 ms | 2.23 ms |
| long paragraph | 3.38 ms | 3.17 ms | 3.20 ms |
| many runs | 128.46 ms | 107.48 ms | 100.72 ms |
| grapheme heavy | 20.46 ms | 43.44 ms | 33.10 ms |
| wide | 27.20 ms | 29.14 ms | 27.13 ms |
| deep | 3.59 ms | 7.02 ms | 3.82 ms |
| heading | 0.71 ms | 0.60 ms | 0.85 ms |

### 11.3 Warm phase breakdown (ms per operation)

| Phase | small ordinary | long paragraph | many runs | grapheme heavy | wide | deep | heading |
|---|---:|---:|---:|---:|---:|---:|---:|
| Command normalization and validation (refused record) | 0.0036 | 0.0011 | 0.0023 | 0.0029 | 0.0030 | 0.0019 | 0.0024 |
| Working-copy construction (proxy: unsupported-container refusal) | 0.0008 | 0.0004 | 0.0032 | 0.0065 | 0.0015 | 0.0724 | 0.0003 |
| Mutation planning and accounting (proxy: affected-occurrence budget refusal) | 0.3466 | 1.9313 | 50.82 | 15.69 | 14.29 | 1.8044 | 0.2123 |
| Mutation execution to no-change (proxy: empty inserted text) | 0.2787 | 2.3053 | 46.22 | 12.83 | 13.68 | 1.8137 | 0.2225 |
| Canonical validation and snapshot construction (proxy: origin model) | 0.2764 | 1.4476 | 69.44 | 18.07 | 17.09 | 2.1886 | 0.1897 |
| Mapping construction (identity mapping, no-change transaction) | 0.0037 | 0.0033 | 0.0029 | 0.0025 | 0.0010 | 0.0009 | 0.0026 |

Run counts: normalization and mapping construction 2,000 iterations at every shape; working copy, planning, execution
and validation 200 iterations, reduced to 10 at `many runs` and `grapheme heavy`.

### 11.4 Total transaction latency (warm, ms per operation)

| Shape | `insertText` | `deleteSelection` | `replaceSelection` |
|---|---:|---:|---:|
| small ordinary | 0.375 | 0.384 | 0.439 |
| long paragraph | 2.719 | 2.635 | 2.476 |
| many runs | 109.60 | 101.97 | 102.57 |
| grapheme heavy | 12.30 | 27.97 | 33.65 |
| wide | 28.78 | 28.52 | 28.53 |
| deep | 3.739 | 3.730 | 3.607 |
| heading | 0.381 | 0.315 | 0.315 |

Run counts: 200 transactions per shape, reduced to 10 at `many runs` and `grapheme heavy`.

### 11.5 Repeated mapping (ms per operation)

| Shape | position mapping | selection mapping |
|---|---:|---:|
| small ordinary | 0.499 | 0.485 |
| long paragraph | 6.778 | 6.888 |
| many runs | 125.25 | 127.43 |
| grapheme heavy | 12.78 | 35.80 |
| wide | 32.48 | 32.54 |
| deep | 5.838 | 6.735 |
| heading | 0.477 | 0.575 |

Run counts: 2,000 position mappings and 1,000 selection mappings per shape, reduced to 100 and 50 at `many runs` and
`grapheme heavy`. Repeated mapping of one published mapping is **not** a substitute for one mapping of many positions:
`mapPosition` re-validates the mapped caret against the result snapshot, so its cost scales with the result document.

### 11.6 Budget refusal bands (ms per operation)

| Shape | inserted-text refusal | affected-occurrence refusal | result-node refusal |
|---|---:|---:|---:|
| small ordinary | 0.0079 | 0.1451 | 0.1755 |
| long paragraph | 0.0069 | 1.937 | 2.356 |
| many runs | 0.0086 | 45.06 | 46.17 |
| grapheme heavy | 0.0090 | 13.53 | 14.45 |
| wide | 0.0112 | 14.16 | 14.37 |
| deep | 0.0190 | 1.756 | 1.708 |
| heading | 0.0025 | 0.1561 | 0.1813 |

The inserted-text band stays flat (2,000 iterations at every shape) because that allowance is charged while the command
list walks, before any copy exists. The affected-occurrence and result-node bands scale with the document: the first is
charged during planning, which must index the container's inline occurrences, and the second is charged by the accepted
snapshot publication path, which has already constructed the result. Both refuse without publishing a snapshot or a
mapping, which is the invariant the suite asserts; neither is claimed to be constant-time.

### 11.7 Memory

The tool reports heap deltas between samples, not peaks, so the figures are noisy and negative values appear when the
collector reclaimed memory between samples. Observed deltas across this run ranged from −63,350 kB to +43,016 kB; the
largest positive delta was at the `wide` shape during `insertText` total latency. Per-operation retained growth for a
changed transaction is bounded by the result document, which the `maxResultNodes` allowance bounds directly.

### 11.8 Observations

* Total latency is dominated by canonical validation and snapshot construction, not by mutation planning: at `many runs`
  the whole transaction costs 109.6 ms while planning alone costs 50.8 ms and validation-plus-publication 69.4 ms.
* Full-copy transaction latency is **not** suitable for interactive editing at the larger shapes measured here. A 6,003-node
  document costs about 110 ms per single-command text transaction, and an 802-node `wide` document about 29 ms, which is
  above the budget for keystroke-rate editing. This is documented as a limitation, not answered: no incremental validation,
  structural sharing or alternative snapshot architecture was introduced at this checkpoint, per the directive.
* `grapheme heavy` costs more for deletion and replacement than for insertion (27.97 ms and 33.65 ms against 12.30 ms)
  because deletion and replacement re-segment the result container to recompute grapheme boundaries, while an insertion
  extends it.
* No structural sharing, incremental validation, caching or memoization was added to improve any row.

## 12. WE-M1.4.2 bundle growth

The published engine bundle grew from **306,267 bytes** (WE-M1.4.1-R1) to **322,910 bytes** (+16,643 bytes, +5.4%)
for the text mutation planning, resource accounting, mutation execution, local text-run normalization, step replay and
the measurement tool's published surface. Gzip size 70.07 kB, 50 modules. The WE-M1.4.2 tests are not part of the bundle.

## 13. WE-M1.4.2-R1 targeted measurements (normalization window and empty edits)

The corrective patch changes no architecture, so the §11 bands remain the reference for total transaction latency. What
WE-M1.4.2-R1 must demonstrate is two narrower claims: that local normalization is bounded by the **affected window** and
not by the length of a run chain, and that a logically empty edit performs no working-copy work. The tool
`EditorEngine/tools/measure-m1-4-2-r1-normalization.mjs` (291 lines) measures exactly those claims and nothing else.

Methodology is the §11 methodology unchanged: same runtime (Node v26.14.0 on Windows 11), same published bundle
(**325,855 bytes**, gzip 70.77 kB, 50 modules), one cold sample then warm iterations, heap figures are deltas between
samples and therefore noisy. Two synthetic shapes were built for this purpose, both a single paragraph holding 4,000
text runs — 180,162 canonical bytes / 8,003 structural nodes for the equivalent-metadata chain, 184,162 bytes / 8,003
nodes for the alternating-formatting chain.

| Shape | cold insert | warm insert | warm delete | warm replace | budget refusal | empty edit |
|---|---:|---:|---:|---:|---:|---:|
| equivalent run chain (4,000 runs) | 78.86 ms | 40.08 ms | 40.89 ms | 44.83 ms | 19.41 ms | 0.0062–0.0087 ms |
| distinct run chain (4,000 runs) | 48.62 ms | 43.23 ms | 43.55 ms | 42.46 ms | 19.77 ms | 0.0052–0.0091 ms |

**Normalization locality.** Inserting into the middle run of the equivalent chain absorbs exactly **2** runs (4,000 →
3,998): the inserted run merges with its two immediate neighbours and nothing further. The distinct-formatting chain
absorbs **0** runs, because no merge is permitted. In both cases the affected-occurrence charge is **6** — the target
occurrence, the two immediate neighbours and three created occurrences — and allowance 5 refuses while allowance 6 applies,
so the window cannot be bypassed by merging. A 4,000-run chain costs the same per operation as the 6,003-node `many runs`
shape measured at §11 (≈40–45 ms). **No statistical-equivalence claim is made from that comparison:** the two shapes have
different node counts and different canonical byte sizes, they were measured in separate runs, and no phase timing was
isolated. The locality evidence is the structural evidence, not the timings — the equivalent chain absorbs exactly **2**
runs and the distinct chain absorbs **0**, so the number of runs rebuilt does not grow with the chain length; the exact
affected-occurrence charge (**6**) is independent of the 4,000-run chain length, and allowance 5 refuses while allowance
6 applies. The remaining per-operation cost is the working-copy acquisition and canonical validation of the whole
container, which the accepted architecture already charges against `maxWorkingCopyNodes` and `maxResultNodes`.

**Empty-edit short circuit.** Every empty-edit form (`insertText` with empty text at container start, inside a run and at
container end; collapsed `deleteSelection`; collapsed `replaceSelection` with empty text) answers `no-change` with the
origin snapshot identity preserved, at **0.0052–0.0091 ms** per operation against **40–44 ms** for a changed transaction
on the same shape — roughly 5,000× cheaper, which is the measurement evidence that no working copy is acquired and no
run is rebuilt. A malformed, foreign or interior-grapheme endpoint still refuses in the validation step and pays the
normal validation cost.

**Budget-refusal cost.** Refusing one occurrence beyond the exact charge costs 19.4–19.8 ms at these shapes: planning
walks the container's inline occurrences before it can prove the over-budget condition, so the refusal is proportional to
the container, not to the whole document, and it publishes no snapshot and no mapping.

**Memory.** Heap deltas between samples ranged from −90,330 kB to +117,178 kB across this run; the collector reclaims
between samples, so negative values appear and no peak is implied. Retained growth for a changed transaction stays bounded
by the result document, which `maxResultNodes` bounds directly; an empty edit retains nothing beyond the origin snapshot.

### 13.1 Bundle growth at WE-M1.4.2-R1

The published engine bundle grew from **322,910 bytes** (WE-M1.4.2) to **325,855 bytes** (+2,945 bytes, +0.91%) for the
corrective metadata-preservation helpers, the bounded normalization window, the empty-edit predicate and the inherited
model-limit threading. Gzip size 70.77 kB, 50 modules. The WE-M1.4.2-R1 tests and the measurement tool are not part of
the bundle.

## 14. WE-M1.4.2-R1 closure-patch measurements

The closure patch adds the protected-metadata guards, the caret proof for empty edits, the effective-constraint accessor
and the zero-length occurrence invariant. The architecture is unchanged, so §11 remains the reference for total
transaction latency and §13 remains the reference for the normalization window and empty edits.

### 14.1 What was actually measured

`EditorEngine/tools/measure-m1-4-2-r1-normalization.mjs` was re-run unchanged against the closure-patch bundle. It
measures **total transaction latency only** — one cold sample, then warm iterations, on the published bundle. It does not
measure isolated phases and it does not measure short run chains. Runtime Node v26.14.0 on Windows 11; bundle **328,734
bytes** (gzip 71.40 kB, 50 modules).

| Shape | cold insert | warm insert | warm delete | warm replace | budget refusal | empty edit |
|---|---:|---:|---:|---:|---:|---:|
| equivalent run chain (4,000 runs, 180,162 B / 8,003 nodes) | 76.75 ms | 38.72 ms | 39.13 ms | 38.93 ms | 18.83 ms | 0.0075–0.0136 ms |
| distinct run chain (4,000 runs, 184,162 B / 8,003 nodes) | 49.94 ms | 39.85 ms | 39.95 ms | 40.36 ms | 19.32 ms | 0.0066–0.0335 ms |

Structural counts, which are the deterministic part of the evidence: the equivalent chain absorbs **2** runs (4,000 →
3,998) and the distinct chain absorbs **0**; the exact affected-occurrence charge is **6** in both shapes (allowance 5
refuses, allowance 6 applies). These counts are identical to the §13 run, which is the closure patch's evidence that the
protected-metadata guards, the caret proof and the invariant changed no work plan for ordinary runs.

### 14.2 Cost categories (no isolated phase timings are claimed)

Only the total-latency figures above are measurements. The following categories describe where the accepted architecture
spends work; none of them is separately timed and no figure is attributed to any of them:

* **Bounded normalization-window work** — the affected-window walk, the affected-occurrence charge and the bounded merge
  fold. Bounded by `maxAffectedOccurrences` (default 1,024, ceiling 65,536); independent of container run count once the
  charge is proved, and the refusal path proves the over-budget condition before allocating result run structures.
* **Complete container reconstruction** — rebuilding the target container's inline occurrence array for a changed result,
  including the preserved zero-length occurrences. Proportional to the container.
* **Working-copy acquisition** — the authorized private canonical working copy of the whole document, charged against
  `maxWorkingCopyNodes`. Skipped for a valid no-change once ownership, command shape, target and caret-safe endpoints are
  established (§13 empty-edit short circuit, tightened by the CP02 caret proof).
* **Canonical validation** — the accepted validation pass over the changed model, charged against `maxResultNodes` and the
  effective diagnostic allowance. This is the path that enforces the inherited effective constraints (CP03) and the
  warning-safety invariant (CP04).
* **Total transaction latency** — the only timed quantity, reported above.

### 14.3 Bundle growth at the closure patch

The published engine bundle grew from **325,855 bytes** (WE-M1.4.2-R1 corrective) to **328,734 bytes** (+2,879 bytes,
+0.88%) for the protected-metadata guards, the caret proof, the effective-constraint accessor and the zero-length
occurrence invariant. Gzip size 71.40 kB, 50 modules. The WE-M1.4.2-R1 tests and the measurement tool are not part of
the bundle.

## 15. WE-M1.4.3 targeted structural measurements

Tool: `tools/measure-m1-4-3-structural-mutations.mjs` (new for this checkpoint), run from `WebEditor/EditorEngine` against
the **published** `dist/webeditor-engine.esm.js` bundle. Environment: Windows 11, **node v24.22.1**, bundle **346,044 bytes**.
Node version note: the WE-M1.4.2 and WE-M1.4.2-R1 rows above were taken with node v26.14.0; the node available on this
session's PATH is v24.22.1, so the WE-M1.4.3 rows are **not directly comparable** with the earlier rows and are reported
as their own environment. Total latency and isolated phase timings are reported separately, as required.

### 15.1 Shapes measured

| Shape | Source bytes | Structural nodes | Notes |
|---|---|---|---|
| small paragraph | 338 | 8 | one section, two paragraphs, plain text runs |
| wide sibling run (2,000 paragraphs) | 153,899 | 4,002 | the address-correction and affected-occurrence pressure case |
| run-heavy paragraph (1,200 runs) | 36,325 | 1,205 | one paragraph carrying 1,200 ordinary text runs |
| deeply nested parents (12 levels) | 2,688 | 62 | alternating `group` and `listItem` wrappers down to a leaf paragraph pair |

### 15.2 Total transaction latency (warm, ms per operation)

| Shape | `splitBlock` | `mergeBlocks` | correction-refusal path |
|---|---|---|---|
| small (8 nodes) | **0.8274** | **0.6429** | 0.5474 |
| wide (4,002 nodes, widened allowances) | **162.7388** | **162.7184** | 66.1785 |
| run-heavy (1,205 nodes, widened allowances) | **19.5972** | **19.726** | 0.0051 |
| deeply nested (62 nodes) | **4.0581** | **3.3037** | 1.5928 |

Cold first operation on each shape is reported separately in the tool output; on the small shape the cold split is the
first measured row and the warm rows above are the 100-op steady state.

### 15.3 Isolated phase timings (wide shape, ms per operation)

Taken through the public API around the structural transaction so the total is decomposable:

| Phase | ms/op (wide) | ms/op (run-heavy) | ms/op (deep) |
|---|---|---|---|
| origin load + snapshot creation (for contrast) | 107.4914 | 14.4691 | 2.0605 |
| canonical validation of the result model | 17.0901 | 2.1685 | 0.3124 |
| result snapshot publication | 74.6163 | 8.5404 | 1.3779 |
| canonical serialization of the result | 0.0001 | 0 | 0.0001 |
| `mapPosition` through the published split mapping | 0.028 | 0.0043 | 0.0028 |

The wide shape's 162.7 ms/op total is therefore dominated by result snapshot publication (74.6 ms) plus canonical
validation (17.1 ms) plus the working-copy acquisition and structural planning/execution remainder; the mapping consumption
itself is 0.028 ms/op, i.e. mapping cost is **not** the structural bottleneck at this size.

### 15.4 Structural growth and correction counts

| Shape | split node growth | merge node growth | split corrections | merge corrections |
|---|---|---|---|---|
| small | 8 → 10 | 8 → 7 | 2 | 1 |
| wide | 4,002 → 4,004 | 4,002 → 4,001 | 1,999 | 1,998 |
| run-heavy | 1,205 → 1,207 | 1,205 → 1,204 | 1 | 0 |
| deeply nested | 62 → 64 | 62 → 61 | 12 | 11 |

### 15.5 Address-correction budget pricing (binary search over the allowance)

| Shape | exact charge applied | one beyond the charge | outcome |
|---|---|---|---|
| small | 2 | 1 | applied / refused `transaction.budgetExceeded` |
| wide | 1,999 | 1,998 | applied / refused `transaction.budgetExceeded` |
| run-heavy | 1 | 0 | applied / `invalid` `validation.settingsInvalid` (zero is a configuration fault, not a budget refusal) |
| deeply nested | 12 | 11 | applied / refused `transaction.budgetExceeded` |

### 15.6 Default-allowance refusals

Under the **default** transaction allowances both structural commands refuse on the wide shape (affected occurrences
1,999 > 1,024) and on the run-heavy shape (1,202 > 1,024) with `transaction.budgetExceeded`; the wide shape additionally
needs `maxAddressCorrections` ≥ 1,999 and `maxAffectedOccurrences` widened (the tool uses 8,192 and 65,536). The refusal
path itself costs 66.2 ms/op on the wide shape, i.e. refusal is not free — it still pays origin load and snapshot cost —
but it allocates no correction records and no result structure.

### 15.7 Bundle growth at WE-M1.4.3

The published engine bundle grew from **328,929 bytes** (WE-M1.4.3-CP0 head) to **346,044 bytes** (+17,115 bytes, +5.20%)
for the new `src/transactions/structuralMutation.ts` module, the structural dispatch and publication in `execution.ts`, and
the structural step/correction replay in `mapping.ts`. Gzip 75,135 bytes, brotli 61,100 bytes, 50 modules. The published
asset `WebEditor/wwwroot/js/engine/index.mjs` is byte-identical to the bundle (SHA-256
`7033aa89d1222e7ede5a7693f5282beef5631da96820bea040ceada5c8d5b658`), and the .NET publish output carries the same size.

### 15.8 What these numbers do and do not support

They support: structural mutation is O(affected container + shifted siblings) with the correction enumeration priced before
allocation; small and deeply nested documents complete structural edits in single-digit milliseconds; the wide shape's cost
is dominated by snapshot publication, not by mapping. They do not support: any claim about browser performance, any claim
about statistical equivalence between node versions (v24.22.1 here versus v26.14.0 earlier), any claim that the default
allowances are sized for wide documents (they refuse, TD-52/TD-53 record the consequence), or any incremental/incremental
validation claim — the result is validated whole.

## 16. WE-M1.4.3-R1 re-measurement (corrective hardening)

Re-measurement command: `node tools/measure-m1-4-3-structural-mutations.mjs` from `WebEditor/EditorEngine` against the
WE-M1.4.3-R1 bundle (**348,038 bytes**, node v24.22.1). The tool gained an F02 section that reports the number of ID-bearing
occurrences the bounded preflight actually visited, read back out of the refusal reason, so bounded enumeration is evidenced
directly rather than inferred from timing.

### 16.1 Shapes (unchanged from §15, plus the F02 subtree shapes)

| Shape | Source bytes | Structural nodes | Notes |
|---|---|---|---|
| small paragraph | 338 | 8 | one section, two paragraphs, plain text runs |
| wide sibling run (2,000 paragraphs) | 153,899 | 4,002 | the address-correction and affected-occurrence pressure case |
| run-heavy paragraph (1,200 runs) | 36,325 | 1,205 | one paragraph carrying 1,200 ordinary text runs |
| deeply nested parents (12 levels) | 2,688 | 62 | alternating `group` and `listItem` wrappers down to a leaf paragraph pair |
| single large following subtree (table, 200 rows × 3 cells) | 67,315 | 2,008 | one oversized subtree after the split point |
| deeply nested parents (F02 variant, 12 levels) | 2,052 | 46 | applied at every probed allowance |

### 16.2 Total transaction latency (warm, ms per operation)

| Shape | `splitBlock` | `mergeBlocks` | correction-refusal path |
|---|---|---|---|
| small (8 nodes) | **0.2272** | **0.1399** | 0.0686 |
| wide (4,002 nodes, widened allowances) | **45.5515** | **45.1875** | 19.5279 |
| run-heavy (1,205 nodes, widened allowances) | **5.8735** | **5.8441** | 0.0016 |
| deeply nested (62 nodes) | **1.0593** | **1.0619** | 0.4257 |

The §15 totals (0.8274 / 0.6429 / 162.7388 / 162.7184 / 19.5972 / 19.726 / 4.0581 / 3.3037) are not comparable to these:
§15 was taken on node v26.14.0 and this run is node v24.22.1, so the wide shape reads 45.6 ms/op here against 162.7 ms/op
there. Within this run the ratios are what matter, and the corrective patch did not change any growth or correction count
(§15.4 counts reproduce exactly: 8 → 10 / 8 → 7, 4,002 → 4,004 / 4,002 → 4,001, 1,205 → 1,207 / 1,205 → 1,204,
62 → 64 / 62 → 61; corrections 2 / 1, 1,999 / 1,998, 1 / 0, 12 / 11).

### 16.3 Isolated phase timings (wide shape, ms per operation)

| Phase | ms/op (wide) | ms/op (run-heavy) | ms/op (deep) |
|---|---|---|---|
| origin load + snapshot creation (for contrast) | 30.4332 | 4.3564 | 0.6013 |
| canonical validation of the result model | 5.3595 | 0.6985 | 0.1011 |
| result snapshot publication | 21.977 | 2.9654 | 0.4658 |
| canonical serialization of the result | 0 | 0 | 0 |
| `mapPosition` through the published split mapping | 0.0022 | 0.0012 | 0.0011 |

Total latency and isolated phases are reported separately and deliberately: the wide shape's 45.55 ms/op total is the whole
transaction (origin load, working-copy acquisition, planning, correction preflight, result construction, canonical validation,
publication), while the phases above are measured through the public API around it and do not sum to the total because the
working-copy acquisition and structural planning/execution remainder is not separately instrumented. Mapping consumption
remains ~0.002 ms/op, so mapping is still not the structural bottleneck.

### 16.4 Bounded-enumeration instrumentation (F02)

| Shape | allowance 1 | allowance 8 | allowance 64 | allowance 1,024 |
|---|---|---|---|---|
| wide sibling run (4,002 nodes) | refused, visited 2 | refused, visited 9 | refused, visited 65 | refused, visited 1,025 |
| single large subtree (table 200 × 3, 2,008 nodes) | refused, visited 2 | refused, visited 9 | refused, visited 65 | refused, visited 1,025 |
| deeply nested (46 nodes) | applied | applied | applied | applied |

`visited = allowance + 1` in every refusing case: the preflight walks iteratively and stops at the first ID-bearing
occurrence that would exceed the allowance, so the **processed occurrence count** is proportional to the allowance, never to
the size of the oversized subtree. The refusal reason carries the visited count, which is direct evidence for that one figure
— timing alone is not sufficient. Corroborating timings on the wide shape: refusal at allowance 1 costs **19.5223 ms/op** and
refusal at allowance 1,024 costs **19.7378 ms/op**, a 1.1 % spread despite a 1,023-occurrence difference in enumerated work;
on the 2,008-node table subtree the same pair costs **8.3174 ms/op** and **8.3585 ms/op** (0.5 %). Both refusal paths allocate
no structural path and no correction record, and publish no result and no mapping.

**Correction (WE-M1.4.3-R1 closure).** The paragraph above was originally written as though the visited count proved the
enumeration bound in full. It does not: it bounds processed occurrences only, and at this revision the scan pushed every child
of a collection onto its traversal stack eagerly, so neither the child entries inspected nor the temporary traversal frames
were bounded by the allowance. The closure patch replaced that expansion with collection-index cursor frames and reports five
work figures — processed occurrences, child entries inspected, traversal frames created, peak pending traversal frames and
correction records materialised — in the refusal reason. The bounded figures are recorded in §16.7.

### 16.5 Bundle growth at WE-M1.4.3-R1

The published engine bundle grew from **346,044 bytes** (WE-M1.4.3 head) to **348,038 bytes** (+1,994 bytes, +0.58 %) for
the positive relocation authorization, the iterative remaining-budget-aware correction preflight, and the result-node
prediction in `src/transactions/structuralMutation.ts`. The published asset `WebEditor/wwwroot/js/engine/index.mjs` is
byte-identical to the bundle (SHA-256 `ecd475dd03517a9fa5ab70576968d1b7f46bbca41570222fdd8f31e1bd84a7a7`) and the .NET
publish output carries the same asset.

### 16.6 What these numbers do and do not support

They support: the corrective patch did not change structural growth, correction counts or mapping cost; the correction
preflight's processed occurrence count is bounded by the allowance rather than by the oversized subtree; and refusal on a
wide document allocates no structural path and no correction record and publishes no result and no mapping. They do not support:
any claim about browser performance, any cross-node-version comparison (§15 versus §16 totals), any claim that the default
allowances are sized for wide documents, any incremental validation claim — the result is still validated whole — and, as
originally worded here, any claim that the visited count bounds child enumeration or temporary traversal allocation (§16.4
above is corrected on exactly that point, and §16.7 measures the figures that do bound them). The §16 refusal timings were also
first read as attributing the residual refusal latency to enumeration; the isolated rows in §16.7 show the working copy
dominating that path instead.

### 16.7 WE-M1.4.3-R1 architectural closure re-measurement (CP01 / CP02 / CP03)

Re-measured on node v26.14.0 against the closure bundle (**351,000 bytes**, +2,962 bytes / +0.85 % over the 348,038-byte
R1 bundle, SHA-256 `3605ef49f233ca90b0e8adacb39886b6bf85f34215bda9654c3188e942c7f548`, byte-identical to the published
Blazor asset and to the .NET publish output). Totals are not comparable with §16.1's node v24.22.1 rows; the same node
version is comparable, and on it the wide shape's applying split moved from 162.7388 ms/op (§15) to 189.1382 ms/op here,
which is the closure patch's gate-domain result-node prediction plus run-to-run variance, reported rather than smoothed over.

| Shape | split ms/op | merge ms/op |
|---|---|---|
| small paragraph (338 B) | 0.8192 | 0.7021 |
| wide sibling run, 2,000 paragraphs (153,899 B) | 189.1382 | 188.0103 |
| run-heavy paragraph, 1,200 runs (36,325 B) | 23.6750 | 23.1160 |
| deeply nested parents, 12 levels (2,688 B) | 3.9803 | 3.6887 |

Wide-shape phases through the public API: origin load and snapshot creation **119.8017 ms/op**, canonical validation of the
result model **19.5269 ms/op**, result snapshot publication **85.6414 ms/op**, `mapPosition` through the published mapping
**0.0089 ms/op**.

**CP01 work record** (the five figures the refusal reason now reports, measured on the widest shapes):

| Shape | nodes | corrections needed | widest collection | allowance 1 | allowance 8 | allowance 64 | allowance 1,024 |
|---|---|---|---|---|---|---|---|---|
| wide sibling run | 4,002 | 1,999 | 2,000 | visited 2 / children 0 / frames 2 / **peak pending 1** | 9 / 0 / 9 / 1 | 65 / 0 / 65 / 1 | 1,025 / 0 / 1,025 / 1 |
| single large subtree (table 200 × 3) | 2,008 | 1,401 | 200 | 2 / 1 / 2 / **2** | 9 / 8 / 9 / 4 | 65 / 64 / 65 / 4 | 1,025 / 1,024 / 1,025 / 4 |

Correction records materialised during a refusal are **0** in every row, and the peak pending traversal frames stay at 1 for
the flat shape and 2–4 for the nested one — the direct evidence that neither child enumeration nor temporary traversal
allocation scales with the oversized subtree.

**Isolated refusal attribution** (replaces the §16.4 reading):

| Shape | refusal at allowance 1 | refusal at allowance 1,024 | working-copy acquisition alone | refusal before any working copy |
|---|---|---|---|---|
| wide sibling run (4,002 nodes) | 85.0015 | 85.1816 | 71.0512 | 0.0419 |
| single large subtree (2,008 nodes) | 37.3797 | 37.2421 | 29.6433 | 0.0398 |
| deeply nested (46 nodes, 1 correction needed) | 2.4123 (applies) | 2.6349 (applies) | 0.8384 | 0.0767 |

On the wide shape 71.05 of the 85.00 ms/op is working-copy acquisition, so everything after the copy — semantic validation,
planning, the gate-domain prediction and the bounded enumeration — is about 13.95 ms/op; the 0.18 ms/op (0.2 %) difference
between allowance 1 and allowance 1,024 isolates enumeration work from the rest; and a refusal raised before any copy is
taken costs 0.04 ms/op. Allowance 0 is rejected as `validation.settingsInvalid` at ~0.01 ms/op, before any work at all.

## 17. WE-M1.4.4 targeted mark-mutation measurements

Measured with the new tool `tools/measure-m1-4-4-mark-mutations.mjs` on node v26.14.0 against the WE-M1.4.4 bundle (**364,772
bytes**, +13,772 bytes / +3.92 % over the 351,000-byte WE-M1.4.3-R1 bundle, SHA-256
`e0533f2431a3f521f41bd584e52cf49c62a85c99585efdd3a54d0e0c57344f2f`, byte-identical to the published `wwwroot/js/engine/index.mjs`
asset and to the asset the live Blazor host serves). Exit code 0.

### 17.1 Shapes measured

| Shape | source bytes | structural nodes | default allowances | widened allowances |
|---|---|---|---|---|
| small document, one 6-code-point run | 251 | 6 | `setMarks` applies | applies; `clearMarks` of the just-set mark answers `no-change` / 0 applied; 1 mapping step |
| long run, 1,200 code points, one run | 1,445 | 6 | applies | applies |
| many-run paragraph, 1,200 runs | 36,309 | 1,205 | **refused** / 0 applied · `transaction.budgetExceeded` | applies |
| run-heavy partial formatting, 200 runs, interior selection | 6,109 | 205 | applies | applies |
| nested mark value, `color` with a `ColorValue` record | 251 | 6 | applies | applies |
| bounded normalization chain, 600 equivalent runs one marked | 18,053 | 607 | applies | applies |

The many-run refusal at default allowances is the expected consequence of the accepted `maxAffectedOccurrences` ceiling of
1,024: a selection over 1,200 runs charges more than the ceiling can allow, so the command refuses rather than materializing
the oversized result. It applies once the allowance is widened within its ceiling.

### 17.2 Total transaction latency (warm, ms per operation)

| Shape | `setMarks` ms/op | `clearMarks` ms/op |
|---|---|---|
| small document (251 B) | 0.2660 | 0.0977 |
| long run, 1,200 code points (1,445 B) | 0.1873 | 0.0773 |
| many-run paragraph, 1,200 runs (36,309 B) | 5.2901 | 2.4474 |
| run-heavy partial formatting, 200 runs (6,109 B) | 0.9847 | 0.4132 |
| nested mark value with `ColorValue` (251 B) | 0.1068 | 0.0512 |
| bounded normalization chain, 600 runs (18,053 B) | 3.1141 | 1.2490 |

`clearMarks` is consistently cheaper than `setMarks` on the same shape because it copies the surviving mark records instead of
building new ones, and the clearing of an already-absent mark short-circuits to `no-change` before any reconstruction.

### 17.3 Isolated phase timings (ms per operation, separated from the totals above)

| Shape | working-copy acquisition alone (canonical print + accepted re-read) | collapsed-selection refusal before any copy | affected-occurrence refusal at allowance 1 | result-node refusal at allowance 1 | no-change `clearMarks` of an absent mark |
|---|---|---|---|---|---|
| small document | 0.0516 | 0.0086 | 0.0571 | 0.0604 | 0.0389 |
| long run, 1,200 code points | 0.0573 | 0.0046 | 0.0672 | 0.0728 | 0.0621 |
| many-run paragraph, 1,200 runs | 2.3331 | 0.0050 | 2.3196 | 3.7182 | 2.3894 |
| run-heavy partial formatting, 200 runs | 0.3985 | 0.0027 | 0.4072 | 0.5725 | 0.4077 |
| nested mark value | 0.0273 | 0.0056 | 0.0606 | 0.0403 | 0.0330 |
| bounded normalization chain, 600 runs | 1.1948 | 0.0044 | 1.2058 | 1.4643 | 1.1676 |

On the many-run shape the applying `setMarks` total is 5.2901 ms/op while working-copy acquisition alone is 2.3331 ms/op, so
about 2.96 ms/op is **everything else in the transaction lifecycle** — selection validation and coordinate resolution, planning,
the shape-gate prediction, reconstruction, local normalization, mapping construction, snapshot construction and the final
canonical validation gate. That difference is not attributable to any single named phase, and no phase decomposition of it was
measured here (the same disclaimer is stated in §18.4, where it was corrected).
The collapsed-selection refusal costs 0.0050 ms/op on the same 36 KB document, which is the preflight bound working: it is refused
before a copy is taken, so its cost does not scale with the document. The allowance-1 refusals sit at or near the acquisition
cost, and the result-node refusal is the most expensive of them (3.7182 ms/op on the many-run shape) because the prediction
walks the affected subtree in the gate's accounting domain.

Two rows in this section are corrected by §18. The bounded-normalization-chain shape was addressed at offsets 600..602, which
did not cover the marked run, so its "applies" outcome and its 3.1141 / 1.2490 ms/op totals marked previously unmarked runs and
its clear answered `no-change` — neither exercised the equivalent-run merge the shape was meant to measure; §18.1 measures the
same shape at the corrected offsets 1090..1092. And the many-run result-node requirement of 336 was the WE-M1.4.4 pre-normalization
materialization bound, not the final result-node count; §18.2 records the exact post-normalization figure of 81.

### 17.4 Exact resource charges (boundary probed one unit below)

| Shape | affected-occurrence charge | result-node requirement |
|---|---|---|
| bare mark over one run | 4 | 10 |
| colour mark over one run (nested `ColorValue`) | 4 | **11** |
| theme colour mark (nested `ColorValue` with a tint) | 4 | **11** |
| `link` mark with title and target (no nested record) | 4 | 10 |
| whole-run colour over an already-marked run | 2 | 10 |
| long-run partition, 1,200 code points | 4 | 10 |
| many-run selection, 200 runs | 259 | 336 (superseded by 81 in §18.2) |

Every row refuses at one unit below its own figure with `transaction.budgetExceeded`, and the refusal reason names the figure
("the command would read or reconstruct 259 inline occurrences … more than the 258 the affected-occurrence allowance permits";
"the mark command is predicted to require 336 model nodes, more than the 335 the result model may hold"). The colour rows are
the direct evidence of the WE-M1.4.3-R1 entry correction: a nested `ColorValue` costs one additional model node, which a
`1 + marks.length` count would have missed, while a `link` mark — which carries no nested model record — stays at 10.

A run of 1,200 code points costs the same 4 occurrences as a run of 6 code points, so the occurrence charge measures
**occurrences**, not text length; the 200-run selection charges 259 because the window, the reconstructed runs and the
normalization neighbours are all counted.

### 17.5 What these numbers do and do not support

Supported: mark mutation is dominated by the accepted working-copy acquisition (canonical print plus re-read), not by mark
logic; predictable refusals are raised before result allocation and the collapsed-selection refusal is independent of document
size; the occurrence charge is bounded by occurrence count rather than text length; and the nested mark-value node accounting
matches the binding canonical gate, since the predicted figure and the gate's own figure refuse at the same boundary.

Not supported and not claimed: no claim is made about browser-side latency, selection rendering or UI responsiveness — these
measure the engine through its public API on synthetic documents; the heap deltas reported by the tool are noisy (several are
negative because the garbage collector ran inside the sample) and are recorded, not interpreted; and totals from this section
are comparable only with other node v26.14.0 rows in this document. In addition, the §17.2 and §17.3 chain rows addressed unmarked
runs and so did not exercise normalization, and the §17.4 many-run node figure is a pre-normalization upper bound; both are superseded
by §18.

## 18. WE-M1.4.4-R1 re-measurement: bounded planning work and normalization materialization

Measured with the same tool, `tools/measure-m1-4-4-mark-mutations.mjs`, extended for R1 with the M06 planning-work rows and the
M07 normalization-materialization rows, on node v26.14.0 against the WE-M1.4.4-R1 bundle (**367,650 bytes**, +2,878 bytes / +0.79
% over the 364,772-byte WE-M1.4.4 bundle, SHA-256
`f078e0ddb3627b965d3e78329aa6f8a675b34803a0512a42a5d2200b320b07b5`, byte-identical to the published `wwwroot/js/engine/index.mjs`
asset and to the asset the live Blazor host serves). Exit code 0.

### 18.1 Totals and isolated acquisition, with the chain shape corrected

| Shape | `setMarks` ms/op | `clearMarks` ms/op | working-copy acquisition alone ms/op |
|---|---|---|---|
| small document (251 B) | 0.2637 | 0.1317 | 0.0600 |
| long run, 1,200 code points (1,445 B) | 0.1861 | 0.0664 | 0.0572 |
| many-run paragraph, 1,200 runs (36,309 B) | 5.2043 | 2.3893 | 2.2494 |
| run-heavy partial formatting, 200 runs (6,109 B) | 1.0189 | 0.4077 | 0.3894 |
| nested mark value with `ColorValue` (251 B) | 0.1084 | 0.0478 | 0.0261 |
| bounded normalization chain, 600 runs (18,053 B), selection 1090..1092 | 1.2462 (no-change) | 3.0081 (applied) | 1.0778 |

The chain row now addresses the marked run, so `setMarks` of the already-set mark answers `no-change` and `clearMarks` is the
operation that reconstructs and normalizes: 3.0081 ms/op against an acquisition cost of 1.0778 ms/op. The other rows agree with
§17.2 and §17.3 within run-to-run noise, which is the expected result for a patch that changes planning order and materialization
rather than the accepted full working-copy architecture.

### 18.2 Exact resource charges after the R1 planning and prediction changes

| Shape | affected-occurrence charge (with its work breakdown) | result-node requirement |
|---|---|---|
| bare mark over one run | 4 — 1 inspected, 0 entries, 3 planned runs, 1 collection, 0 candidates | 10 |
| colour mark over one run (nested `ColorValue`) | 4 | **11** |
| theme colour mark (nested `ColorValue` with a tint) | 4 | **11** |
| `link` mark with title and target (no nested record) | 4 | 10 |
| whole-run colour over an already-marked run | 2 — 1 inspected, 0 entries, 1 planned run, 1 collection, 0 candidates | 10 |
| long-run partition, 1,200 code points | 4 | 10 |
| many-run selection, 200 runs | 259 — 128 inspected, 128 entries, 130 planned runs, 128 collections, 1 candidate | **81** |

Every row refuses at one unit below its own figure with `transaction.budgetExceeded`, and the refusal names the figure. The
many-run result-node requirement falls from the 336 recorded in §17.4 to **81** because the prediction now counts the result region
after local normalization, which merges the equivalent reconstructed runs; the affected-occurrence charge is unchanged at 259, since
the work the planner actually performs did not decrease. The colour rows remain the direct evidence of the WE-M1.4.3-R1 entry
correction: a nested `ColorValue` costs one additional model node, while a `link` mark — which carries no nested model record —
stays at 10.

### 18.3 M06 bounded planning work

Timing alone cannot show that planning work is bounded, so the refusal reason now reports the work actually performed. Three shapes
inside one 600-run container (605 structural nodes):

| Selection | smallest applying affected-occurrence allowance | work reported one unit below | published |
|---|---|---|---|
| two runs at the end of the container | 5 | 2 inspected, 2 entries, 2 planned runs, 2 collections, 1 candidate | nothing |
| twelve interior runs | 26 | 12 inspected, 12 entries, 12 planned runs, 12 collections, 2 candidates | nothing |
| the whole container | 1,200 | 600 inspected, 599 entries, 600 planned runs, 600 collections, 0 candidates | nothing |

The first row is the F02 evidence: a selection at the end of a 600-run container inspects **2** origin occurrences, not 600, because
the affected-window boundaries are found by binary search over the container's prefix index. The second shows the charge tracking the
selection (12 runs → 12 of each counter, plus 2 normalization neighbours). The third shows the whole-container case charging every
occurrence once, with the entry count one lower because the last run needs no boundary entry. Each refusal states that planning stops
at that point, so no result run, no normalized collection and no result node is allocated, and each reports `published: nothing`.

### 18.4 M07 normalization materialization

| Chain | runs before → after | text preserved exactly | utf16 units before → after |
|---|---|---|---|
| equivalent chain, 300 runs one marked, cleared (selection 1090..1092) | 601 → 599 | true | 2,182 → 2,182 |
| distinct-metadata chain, 200 runs alternating marks, one cleared (selection 290..294) | 200 → 200 | true | 690 → 690 |

The first row shows normalization firing (two runs merged) while the logical text is preserved byte-for-byte; the second shows the
metadata-equivalence barrier holding, so an alternating-mark chain is not merged and no run is lost. The materialization evidence is
structural, not timing: `normalizeLocalRuns` collects each merge group's text fragments and builds the merged run **once**, so the
merged text is not re-concatenated per pair as the removed `mergeTextRuns` did. For completeness the chain was also timed:

| Measurement | ms/op |
|---|---|
| `clearMarks` over a 601-run chain (total transaction latency) | 3.3943 |
| working-copy acquisition alone over the same chain | 1.1956 |

These two rows are **not a phase decomposition of one another**: the total also covers selection, planning, node prediction,
reconstruction, local normalization, mapping and the final canonical gate, so the difference between them is that whole set of phases
and not a single named one. No quadratic or linear string-materialization claim is made from these timings; the materialization
behaviour is established by the run-count and exact-text rows above.

## 19. WE-M1.4.5 targeted multi-command measurements

```text
WE-M1.4.5 multi-command measurements
node v26.14.0 · bundle 382396 bytes
tool: tools/measure-m1-4-5-multi-command.mjs (Q01-Q08)
```

The point of this pass is the comparison the single-command sections cannot make: the **same** commands executed as one
multi-command transaction versus executed as separate single-command transactions. Each shape is measured with default
allowances first (to show what the published defaults actually permit) and then with widened allowances, so the timing rows
always describe a transaction that applied.

### 19.1 Shapes measured

| Shape | Source bytes | Structural nodes | Commands | Default allowances | Widened allowances |
|---|---|---|---|---|---|
| small mixed transaction (text + mark + text) | 397 | 10 | 3 | applied / 3 applied | applied / 3 applied · steps 3 · corrections 0 |
| long text container (1,200 code points, two interior edits) | 1,445 | 6 | 3 | applied / 3 applied | applied / 3 applied · steps 3 · corrections 0 |
| many-run document (600 runs, three disjoint formatting commands) | 18,109 | 605 | 3 | applied / 3 applied | applied / 3 applied · steps 3 · corrections 0 |
| wide structural document (600 paragraphs, three splits at increasing offsets) | 45,556 | 1,204 | 3 | **refused / 0 applied · `transaction.budgetExceeded`** | applied / 3 applied · steps 3 · corrections 590 |
| deeply nested parents (12 levels, split then format then split) | 2,129 | 48 | 3 | applied / 3 applied | applied / 3 applied · steps 3 · corrections 2 |

The wide-structural row is the important default-allowance result: the binding allowance there is `maxAddressCorrections`, and it
is exhausted **cumulatively** rather than per command. The default is 1,024; the first two split correction stages consume 990 of
it, so the third split is refused with "the split would correct more structural addresses than the 34 the transaction may publish;
bounded enumeration stopped after visiting 35 ID-bearing occurrences, one past the allowance … materialized 0 correction records".
Widening that one allowance is enough for the transaction to apply, and it then publishes **590** composed correction records — fewer
than the ~990 the stages were charged for, because the published list is the composed net effect while the charge counts each stage's
enumeration work again. The timing rows below for that shape therefore use widened allowances, and the refusal is itself the enforced
behaviour.

### 19.2 Total transaction latency, multi-command versus the same commands separately (warm, ms per operation)

| Shape | One multi-command transaction | Same commands as separate transactions |
|---|---|---|
| small mixed transaction | 0.6769 | 0.9635 |
| long text container | 0.6426 | 0.9509 |
| many-run document (600 runs) | 8.5686 | 12.2471 |
| wide structural document (600 paragraphs, widened) | 24.6168 | 47.1466 |
| deeply nested parents (12 levels) | 2.0532 | 3.1326 |

Every shape is cheaper as one transaction, and the saving grows with the document: the wide structural shape costs about
**half** as much composed as split, because the separate route pays for a working copy, a canonical validation and a snapshot
construction per command instead of once. This is the measurable benefit the milestone exists to deliver.

### 19.3 Observable cost proxies (explicitly not a phase decomposition)

| Shape | Working-copy proxy | Current-state derivation proxy | Final-validation proxy | Snapshot-construction proxy |
|---|---|---|---|---|
| small mixed transaction | 0.0679 | 0.0253 | 0.0188 | 0.0611 |
| long text container | 0.0838 | 0.0138 | 0.0315 | 0.0370 |
| many-run document | 1.1626 | 0.0337 | 0.3045 | 1.3041 |
| wide structural document | 4.7307 | 0.0253 | 1.3359 | 5.4646 |
| deeply nested parents | 0.2476 | 0.1159 | 0.0924 | 0.2722 |

Each proxy is the **nearest observable public operation** for that phase — canonical print plus accepted re-read for working-copy
acquisition, `findById` + `getSelectionRange` + `resolvePosition` per command for current-state derivation, `validateDocument`
over the result model for final validation, `createSnapshot` over the result model for snapshot construction. The public surface
exposes **no per-phase hook**, so these rows are not a decomposition of the totals above and must not be subtracted from them;
the total additionally covers command normalization, origin validation, mapping composition, publication and the canonical gate
together. What the proxies do support is the *shape* comparison: current-state derivation stays flat (0.0138–0.1159 ms/op) across
every shape, while working-copy acquisition and snapshot construction scale with the model (1.1626 / 1.3041 ms/op at 605 nodes,
4.7307 / 5.4646 ms/op at 1,204 nodes), which is where the single-working-copy design pays its cost.

### 19.4 Repeated mapping over one composed mapping (Q06)

| Consumption | ms/op |
|---|---|
| `mapPosition` × 1000 over one composed mapping (3 steps, 1 correction) | 3.4975 |
| `mapSelection` × 1000 over the same mapping | 9.8773 |

A caller maps many positions against one composed mapping rather than re-running the transaction, so ordered composition is priced
once and consumed repeatedly.

### 19.5 Correction stages and refusal position (Q04, Q07)

| Case | Outcome |
|---|---|
| four commands with three structural stages | applied / 4 applied · steps 4 · address corrections 4 |
| early refusal (protected target, command 1) | refused / 0 applied · `transaction.resultInvalid` |
| late refusal (cumulative allowance tripping at command 4) | refused / 0 applied · `transaction.budgetExceeded` |

| Case | ops | ms/op |
|---|---|---|
| early refusal, before the working copy exists | 200 | 0.1357 |
| late refusal, three commands executed then the allowance trips | 200 | 0.4077 |
| all four commands applied | 200 | 0.4493 |

A refusal that a primitive can predict costs about **a third** of the applied transaction, because it stops before the working
copy is acquired; a refusal that only the cumulative allowance can detect pays for the commands that ran before it. Both publish
nothing, which is the atomicity requirement, and the difference is the cost of the work that legitimately happened first.

## 20. WE-M1.4.5-R1 re-measurement: stage replay, provenance, intermediate bounds and actual charges

```text
WE-M1.4.5-R1 mapping and safety measurements
node v26.14.0 · bundle 388157 bytes
tool: tools/measure-m1-4-5-r1.mjs (R01-R08)
```

This pass prices the *corrections* rather than the milestone's headline benefit. Every row is taken against the published
bundle, and the counters are the engine's own charge values read back through the transaction's reported usage — not estimates.

### 20.1 Multiple structural rebounds and correction stages (R01)

| Case | Outcome |
|---|---|
| four commands, two structural stages, stage-local rebound | applied / 4 applied · steps 4 · net address corrections 4 |
| stage correction charge (smallest applying `maxAddressCorrections`) | 8 |
| structural-change charge | 8 · mapping-step charge 4 |

| Consumption | ops | ms/op | heap delta over the batch |
|---|---|---|---|
| multi-stage transaction total (widened allowances) | 100 | 0.7475 | +2 133 kB |
| the same commands as separate single-command transactions | 100 | 1.0718 | +24 533 kB |

The stage charge (8) exceeds the published net correction count (4), which is the F03 requirement: each stage's enumeration
work is charged again even though the published list is the composed net effect. Rebound protection is now confined to the stage
that performed it, so the second stage's corrections are applied rather than suppressed — the shape that previously lost them.

### 20.2 Public repeated mapping over the composed multi-stage mapping (R02)

| Consumption | ops | ms/op |
|---|---|---|
| `mapPosition` × 1000 over the composed mapping | 20 | 3.8312 |
| `mapSelection` × 1000 over the composed mapping | 20 | 10.6158 |

Mapping ownership is reported as origin snapshot / result snapshot, engine-owned `true`: the composed mapping stays bound to the
exact two snapshots it was published over, and the stage-relative replay records behind it are engine-owned and immutable.

### 20.3 Net correction composition and occurrence provenance (R03)

| Case | Outcome | stage charge | provenance audit |
|---|---|---|---|
| split-created tail shifted by a later split | applied / 4 applied · net corrections 4 | 8 | 4 entries name the same authored occurrence in both snapshots · 0 name no occurrence in one snapshot · 0 name different occurrences |
| split, then a merge retires a previously corrected occurrence | applied / 3 applied · net corrections 3 | 9 | 3 · 0 · 0 |
| nested descendants shifted by a structural command | applied / 2 applied · net corrections 5 | 5 | 5 · 0 · 0 |

Each published entry was resolved in **both** snapshots and compared by node identity, so the audit proves origin provenance
rather than path-key membership: no created occurrence is published as if it had an origin address, and no retired occurrence
survives as a net origin-to-result correction.

### 20.4 Intermediate canonical shape accounting (R04)

| Case | Outcome |
|---|---|
| shape (structural walk domain) | 8 structures |
| colour pair (adds nested `ColorValue` records) | applied / 2 applied · steps 2 |
| smallest applying `maxWorkingCopyNodes` (canonical model-node domain) | **12** |
| one node below that boundary | refused / 0 applied · `validation.limit-exceeded` |
| bold pair boundary (no nested value records) | 11 |

The two counting domains are separated by measurement, not by prose: the same document is **10** structures in the walk domain
and **12** canonical model nodes once nested mark-value records are counted, so a walk-only bound would have accepted an
intermediate model the accepted canonical gate rejects. The refusal message states both numbers and names the domain that binds.

| Consumption | ops | ms/op |
|---|---|---|
| colour pair at the applying working-copy allowance | 100 | 0.3032 |
| colour pair one node below the allowance (refused before the next command runs) | 100 | 0.1339 |

### 20.5 Repeated no-change planning work (R05)

| Case | Charge |
|---|---|
| three no-change mark commands over a three-run window | cumulative affected-occurrence charge **9** · no-change / 0 applied · origin snapshot kept |
| twenty no-change commands over the same window | **60** |
| mapping-step boundary for the same list | 1 (the public allowance floor — no step is published, so this is a floor rather than a charge) |

| Consumption | ops | ms/op |
|---|---|---|
| three no-change mark commands (planning work, no canonical change) | 200 | 0.1151 |
| three applied mark commands over the same window | 200 | 0.3123 |

A no-change command pays a third of the applied command's cost and a **third of the allowance charge per command** (3 of 9), which
is the F05-A requirement: the inspection work actually happened, so it is charged, while `commandsApplied` and the published step
list stay at zero.

### 20.6 Predictable mapping-step refusal before materialization (R06)

| Case | Outcome |
|---|---|
| second command proved to change content, allowance spent | refused / 0 applied · `transaction.budgetExceeded` · "…would publish one mapping step, but the transaction has already spent the whole mapping-step allowance; the command refuses before rebuilding any run, so no result is materialized and nothing is published." |
| same list with an allowance of two | applied / 2 applied · steps 2 |
| no-change second command with the allowance spent | applied / 1 applied · steps 1 (a no-change command is never refused for budget reasons) |

| Consumption | ops | ms/op |
|---|---|---|
| proved-changing command refused once the allowance is spent | 200 | 0.2004 |
| the same list when both commands may run | 200 | 0.2487 |

The refusal is cheaper than the applied transaction by roughly the run-rebuild it skipped, which is the F05-B requirement stated
as a measurement.

### 20.7 Early versus late refusal (R07)

| Case | Outcome | ops | ms/op |
|---|---|---|---|
| early refusal (protected target, command 1) | refused / 0 applied · `transaction.resultInvalid` · publishes nothing | 200 | 0.1239 |
| late refusal (three commands executed, cumulative allowance trips) | refused / 0 applied · `transaction.budgetExceeded` · publishes nothing | 200 | 0.4012 |
| all four commands applied | applied / 4 applied | 200 | 0.5213 |

### 20.8 Small, wide and deeply nested mixed transactions (R08)

Actual charges, read back from the engine:

| Shape | source bytes | structural nodes | outcome | charges |
|---|---|---|---|---|
| small mixed transaction (text + mark + split) | 470 | 12 | applied / 3 applied · steps 3 · net corrections 2 | affected 13 · structural 5 · steps 3 · corrections 2 · workingCopyNodes 16 |
| wide document (600 paragraphs, three splits and a format) | 45 556 | 1 204 | applied / 4 applied · steps 4 · net corrections 590 | affected 19 · structural 10 · steps 4 · corrections **1 190** · workingCopyNodes 1 211 |
| many-run document (600 runs, three formatting commands) | 18 109 | 605 | applied / 3 applied · steps 3 · net corrections 0 | affected 15 · structural 3 · steps 3 · corrections 1 · workingCopyNodes 608 |
| deeply nested parents (12 levels, split then format then split) | 2 129 | 48 | applied / 3 applied · steps 3 · net corrections 2 | affected 14 · structural 7 · steps 3 · corrections 2 · workingCopyNodes 61 |

The wide row is the clearest provenance result: **1 190** correction-enumeration charges compose down to **590** published net
records, and `workingCopyNodes` (1 211) is a size bound on the largest intermediate model, not a sum of intermediate sizes.

Phase proxies (explicitly **not** a decomposition of the totals above — the public surface exposes no per-phase hook, so each row
is the nearest observable public operation):

| Shape | transaction total | working-copy proxy | current-state derivation proxy | final-validation proxy | snapshot-construction proxy |
|---|---|---|---|---|---|
| small mixed transaction | 0.3748 | 0.0578 | 0.0206 | 0.0270 | 0.0665 |
| wide document (600 paragraphs) | 33.2259 | 5.2587 | 0.0164 | 1.4619 | 5.8069 |
| many-run document (600 runs) | 8.5314 | 1.3761 | 0.0207 | 0.3543 | 1.3989 |
| deeply nested parents (12 levels) | 2.0533 | 0.2964 | 0.1118 | 0.0738 | 0.3207 |

Current-state derivation stays flat (0.0164–0.1118 ms/op) across every shape, so the stage-relative replay records R1 added cost
no measurable per-command work; working-copy acquisition and snapshot construction continue to dominate and scale with the model.

### 20.9 Bundle growth

| Milestone | Published bundle |
|---|---|
| WE-M1.4.5 | 382 396 bytes |
| WE-M1.4.5-R1 | **388 157 bytes** (gzip 83 832, sha256 `398b032027f2c317e9f4ca7e2750e25cf3c95d90f33fd986f19efc68a79103a6`) |

The delta is **+5 761 bytes (+1.51 %)** for the stage-relative replay records, the occurrence ledger, the intermediate shape gate
and the preflight refusals. The published Blazor asset `wwwroot/js/engine/index.mjs` is byte-identical to the built bundle.

### 20.10 Limitations the rows above do not remove

The working-copy bound is still the conservative origin-node allowance plus one (TD-42); the final-result node prediction stays a
lower bound (TD-62); the intermediate shape gate runs when the working view is rebuilt, so an oversized intermediate model is
materialized once before it is refused (TD-65); and a command still cannot name a container this transaction created.

### 19.6 Cumulative charges (Q08, smallest applying allowance over the whole list)

| Command set | commands | inserted code points | affected occurrences | structural changes | mapping steps | address corrections |
|---|---|---|---|---|---|---|
| three text insertions | 3 | 9 | 12 | 3 | 3 | 1 |
| three formatting commands, one run each | 3 | 1 | 12 | 3 | 3 | 1 |
| repeated work on one occurrence (set then clear `bold`) | 2 | 1 | 5 | 1 | 1 | 1 |
| three structural splits | 3 | 1 | 15 | 9 | 3 | 9 |

These are the transaction-wide totals, not per-command maxima: three formatting commands pay **12** affected occurrences because
each command's own planning work is charged, and set-then-clear on a single occurrence pays **5**, which is the direct evidence that
repeated work on the same occurrence is charged again. The split row shows the other cumulative effect — three splits publish
**9** correction records and pay for all of them, so `maxAddressCorrections` is the binding allowance for structural lists.
`maxInsertedCodePoints` of 1 in the last two rows is the smallest applying value for a list that inserts nothing, not a charge.

### 19.7 What these numbers do and do not support

Supported: one transaction is cheaper than the same commands run separately, and the advantage grows with document size;
current-state derivation is flat in shape while working-copy and snapshot costs scale with the model; predictable refusals are
substantially cheaper than applied transactions; the eight allowances are charged cumulatively and the counts above are the exact
figures the implementation reports. Not supported: any phase decomposition of the totals (no per-phase hook is exported, so §19.3
rows are proxies only); any claim that the working-copy allowance is a sum of intermediate model sizes (it is a size constraint,
bounded at every point in the list); any throughput claim for cross-container editing, which stays refused; and any claim that
removes the TD-64 correction-stage staleness limitation for a split tail path a later command shifts.

## 21. WE-M1.4.6 consolidated baseline (WP5)

This section consolidates the WE-M1.4.6 measurement pass into one place, so the complete transaction engine has a single
baseline rather than six milestone-scoped ones. It adds no new capability and no optimization: every row below is a measurement
of the code the milestone shipped.

### 21.1 Provenance and method

| Input | Value |
|---|---|
| Measured bundle | `dist/webeditor-engine.esm.js`, 389 556 bytes, sha256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| Published Blazor asset | `WebEditor/wwwroot/js/engine/index.mjs`, byte-identical to the bundle |
| Runtime | node v26.14.0, Windows, Unicode 17.0, `Intl.Segmenter` available |
| Tool | `EditorEngine/tools/measure-m1-4-6-consolidated.mjs`, run against the built bundle (not the TypeScript sources) |
| Warmup | 20 iterations discarded for the 200- and 100-iteration rows, 10 for the 50-iteration rows, 5 for the 25-iteration rows |
| Iterations | 2 000 / 1 000 for repeated mapping, 200 for single commands and refusals, 100 for the container and run rows, 50 for mixed transactions, 25 for the wide-document rows |

Two runs of this tool on the same bundle differed by a factor of about 3.5 on the wide-document rows (62.83 ms/op while other
work was running against 17.88 ms/op on an unloaded machine). The figures below are the unloaded run, and they are single-run
figures: they support order-of-magnitude and scaling statements, not statistical claims.

### 21.2 Shape inventory

| Shape | Source bytes | Canonical bytes | Structural nodes |
|---|---|---|---|
| Small ordinary (3 paragraphs, one marked) | 368 | 368 | 9 |
| Long text container (one 20 000-unit run) | 20 191 | 20 191 | 4 |
| Many inline runs (600 runs in one paragraph) | 18 055 | 18 055 | 603 |
| Wide document (600 sibling paragraphs) | 45 499 | 45 499 | 1 202 |
| Deeply nested parents (12 levels) | 2 129 | 2 129 | 48 |

The long-container shape has four structural nodes and a 20 000-unit run, and the deep shape has 48 structural nodes with a
30-step leaf address, so structural node count is not a proxy for either text volume or address depth.

### 21.3 One applied command per shape (elapsed)

| Shape | Command | Outcome | ms/op | Published net corrections |
|---|---|---|---|---|
| Small ordinary | `insertText` | applied / 1 applied | 0.3373 | 0 |
| Long text container | `insertText` | applied / 1 applied | 2.1932 | 0 |
| Many inline runs | `setMarks` | applied / 1 applied | 4.694 | 0 |
| Wide document | `splitBlock` at the first sibling | applied / 1 applied | 17.8823 | 599 |
| Deeply nested | `splitBlock` at the leaf | applied / 1 applied | 1.3 | 2 |

The wide-document row is the expensive one at 17.88 ms/op for a single command, and it is the only row above that publishes
corrections for every sibling after the split point. The deep row costs less than a tenth of that despite a 30-step address,
because it publishes corrections for two structures rather than 599.

### 21.4 Long containers, run-heavy documents and correction publication

| Row | Outcome | ms/op | Charge read back |
|---|---|---|---|
| `insertText` at the midpoint of a 20 000-unit run | applied / 1 applied | 2.3993 | affected occurrences 4 |
| `deleteSelection` over 200 units of that run | applied / 1 applied | 2.0534 | affected occurrences 4 |
| `replaceSelection` over 200 units of that run | applied / 1 applied | 2.7346 | affected occurrences 4 |
| `setMarks` over a three-run window (600-run document) | applied / 1 applied | 5.5425 | affected occurrences 17 for the three-command list below |
| `clearMarks` over the same window | no-change / 0 applied | 3.0977 | — |
| Three `setMarks` commands, disjoint windows | applied / 3 applied | 8.5069 | affected occurrences 17 |
| `splitBlock` at the first sibling (600 siblings) | applied / 1 applied | 17.7496 | address corrections 599 |
| Three `splitBlock` commands plus a `setMarks` | applied / 4 applied | 37.6461 | structural 10, corrections 1 794, working-copy nodes 1 209 |

A 20 000-unit container costs about 2.4 ms/op to edit because the allowance that binds is the touched-occurrence count (4), not
the container length. The three-splits-plus-format row pays 1 794 address corrections cumulatively while publishing only 599
net records, which is the direct evidence for TD-52: the charge is the per-stage enumeration, and the published mapping is the
net of it.

### 21.5 Mixed multi-command transactions, with phase proxies

| Transaction | Outcome | ms/op | Charges read back |
|---|---|---|---|
| Small mixed (split, then text insert, then mark) | applied / 3 applied | 0.3606 | affected 12, structural 5, steps 3, corrections 1, working-copy nodes 12 |
| Nested mixed (split inside a nested parent, then text, then mark) | applied / 3 applied | 3.0651 | affected 13, structural 5, steps 3, corrections 2, working-copy nodes 61 |

Phase proxies for the same two transactions, measured as the nearest observable public operation. These are explicitly **not**
a decomposition of the totals above — no per-phase hook is exported, and the proxies do not sum to the totals:

| Proxy | Small ms/op | Nested ms/op |
|---|---|---|
| Working-copy construction (canonical print + accepted re-read) | 0.0415 | 0.3072 |
| Current-state derivation (`findById` + `getSelectionRange` + `resolvePosition` per command) | 0.0153 | 0.171 |
| Final canonical validation (`validateDocument` over the result model) | 0.0142 | 0.0837 |
| Result snapshot construction (`createSnapshot` over the result model) | 0.042 | 0.366 |

### 21.6 Repeated public position and selection mapping over one composed mapping

| Shape | `mapPosition` ms/op (2 000 ops) | `mapSelection` ms/op (1 000 ops) |
|---|---|---|
| Small ordinary | 0.0054 | 0.0183 |
| Long text container | 0.0053 | 0.0154 |
| Many inline runs | 0.0048 | 0.0164 |
| Wide document (299 corrections published) | 0.0038 | 0.0302 |
| Deeply nested (30-step address) | 0.1112 | 0.2599 |

Repeated mapping stays flat against document width — the wide row is the cheapest of all — and scales with address depth, which
is why the deep row is roughly twenty times the wide row. This is the cost a caller pays per caret move, so it is the row that
matters most for interactive use.

### 21.7 Refusals and no-change planning (applied versus refused, distinguished)

| Row | Outcome | ms/op |
|---|---|---|
| Early refusal, command 1 invalid | invalid / 0 applied · `selection.offsetInvalid` | 0.0079 |
| Late refusal, three commands, cumulative allowance trips | refused / 0 applied · `transaction.budgetExceeded` | 0.0079 |
| The same three commands applied | applied / 3 applied | 0.4256 |
| Three no-change mark commands | no-change / 0 applied | 0.1341 |
| Three applied mark commands | applied / 2 applied | 0.303 |

Both refusals publish nothing and cost about 2 % of the applied transaction, so an early or late refusal is genuinely cheap.
The no-change list is charged (affected occurrences 3) and costs under half the applied list, which is the planning work the
milestone accepts.

### 21.8 CP0-A counting boundaries (public allowance probing only)

The public bundle exports neither `countShapeNodes`, `MODEL_NODE_CEILING` nor `createWorkingView`, so these rows are taken by
bisecting the public `maxWorkingCopyNodes` allowance — the smallest allowance at which the whole command list applies is the
charge the implementation paid.

| Domain | Fixture | Charge read back | Exactly at the allowance | One node below |
|---|---|---|---|---|
| Canonical model nodes (two colour-marked paragraphs, 13 model nodes, 10 structures) | origin state | 13 | applied / 1 applied | refused · `validation.limit-exceeded`, copy-gate wording, publishes nothing, origin kept |
| Preserved payload nodes (8-item payload array, 7 model nodes, 10 payload nodes) | origin state | 10 | applied / 2 applied | refused · `validation.limit-exceeded`, payload-specific wording naming the payload path |
| Intermediate peak (plain paragraphs, 7 model nodes, peak 11, structural walk sees 9) | grow then shrink | 11 | applied / 2 applied | refused · working-view wording |

The intermediate rows are the CP0-A evidence. At an allowance of 10 the refusal names the peak exactly — "11 canonical model
nodes and 0 preserved payload nodes against an allowance of 10, where the structural walk alone visited only 9 structures" —
which is the distinguishing clause that separates an exact count at the allowance from a count that ran past it. The same
refusal is produced at an allowance of 9, above the 9-structure walk, so the gate does not depend on the structural walk
having already tripped. A shrinking second command cannot conceal the peak: the transaction refuses before executing it,
publishes nothing, and leaves the origin intact. The final-result allowance is independent — with the working copy left
generous, a result allowance of 12 refuses and 13 applies.

The capped-count sentence ("the figure above is a lower bound and the model is larger still") does **not** appear in any row
above, and that is expected: it requires the count to stop at its own internal boundary, which the public bundle fixes at
`MODEL_NODE_CEILING`. That path is exercised by the 24 CP0-A unit tests, which lower the internal boundary directly rather
than allocating a 100-million-node document.

| Gate row | Outcome | ms/op |
|---|---|---|
| Working-copy gate at the charge | applied / 1 applied | 0.2114 |
| Working-copy gate one node below the charge | refused / 0 applied | 0.0483 |
| Capped-count refusal before the next command (allowance 9) | refused / 0 applied | 0.1361 |
| Intermediate peak refusal with a shrinking second command | refused / 0 applied | 0.1108 |

### 21.9 Bundle growth

| Milestone | Published bundle |
|---|---|
| WE-M1.4.5-R1 | 388 157 bytes |
| WE-M1.4.6 | **389 556 bytes** (sha256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`) |

The delta is **+1 399 bytes (+0.36 %)**, and it decomposes exactly: the WE-M1.4.5-R1 closure patch contributed +680 (388 157 →
388 837), CP0-A's counting-distinguishability signals contributed +690 (388 837 → 389 527), and this milestone's document-ordering
correction to the published correction sort contributed the remaining **+29 bytes** (389 527 → 389 556). No new capability,
command kind or public record shape is included in that growth. The published Blazor asset is byte-identical to the built bundle.

### 21.10 What these rows do and do not support

Supported: the wide-document correction path dominates single-command cost and scales with the number of structures after the
edit point; repeated public mapping is flat in width and scales with address depth; refusals are far cheaper than applied
transactions; no-change planning is charged but cheaper than the applied equivalent; the CP0-A gate distinguishes an exact
count at the allowance from a count past it, charges an intermediate peak a later command would shrink away, and keeps the
final-result allowance independent. Not supported: any phase decomposition of the totals (the §21.5 rows are proxies only);
any statistical claim (single runs, machine variance of about 3.5× under contention); any throughput claim for cross-container
editing, which stays refused; and any statement that the counting boundary is a wider resource allowance — the public model
allowance is unchanged.

Retained and not optimized in this milestone: TD-42 (the private working copy is still acquired by print and re-read, and its
allowance is still the conservative origin-node allowance plus one), TD-52 (compact structural address mapping is still not
implemented, which is why 1 794 charged corrections publish as 599 net records), TD-62 (the mark result-node prediction still
prices nodes rather than run length), TD-63 (planning work is still reported only in refusal prose, not through a public
measurement surface), TD-65 (a bounded temporary materialization still happens before refusal), and TD-66 (the stage replay
records a published mapping retains still grow with the number of commands rather than staying constant).
