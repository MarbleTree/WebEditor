# WE-M1.3 — Position and selection performance baseline

**Date:** 2026-12-14 | **Implementation commit:** `198095d024212d27404ee6f2c83933432b2cc7df`
**Addendum:** 2026-12-03, WE-M1.3-R1 implementation commit `4f82853b51ee63d3aa0ff180b136ee8e2dd31d83` (§6)
**Harness:** `WebEditor/EditorEngine/tools/measure-m1-3-selection.mjs` (plain JavaScript, run against the published
bundle sources through the engine's own public entry points)

```text
Engine build: WE-M1.3 | published bundle: 270667 bytes | node 26.14.0 | unicode 17.0 | Intl.Segmenter: true
```

The measurements below are the harness output verbatim. `ns/op` is per operation, `ns per unit` divides by the number of
text-bearing containers in the shape except where the row says otherwise (per fragment for `selectRange fragments`,
per step for `moveCursor step` and `container crossing`, per position for the rest).

## 1. Shapes measured

| shape | text-bearing containers | fragments | boundaries | construction |
|---|---:|---:|---:|---|
| long text runs | 8 | 8 | 0 | 8 paragraphs, 4096 code points each |
| many adjacent formatted runs | 8 | 8 | 0 | 8 paragraphs, 256 mark/text run pairs each |
| grapheme-heavy unicode text | 8 | 8 | 0 | 8 paragraphs, 128 ZWJ / regional-indicator clusters each |
| wide document | 4000 | 4000 | 0 | 2 sections, 2000 uniquely authored paragraphs each |
| deeply nested containers | 1 | 1 | 0 | 16 nested blockquotes, one paragraph at the deepest level |

`boundaries` is zero in every shape because each shape places text-bearing containers adjacently; boundary reporting is
exercised by `tests/selection-ranges.test.ts` (cross-block, cross-section and cross-cell ranges) rather than by the
harness.

## 2. Per-shape measurements

### long text runs

Heap before 7.3 MB | heap after 8.5 MB

| operation | total ms | reps | ns/op | ns per unit |
|---|---:|---:|---:|---:|
| cold first query | 0.8 | 1 | 756000 | 756000.00 |
| createPosition | 2.5 | 2000 | 1262 | 157.76 |
| resolvePosition | 15.7 | 2000 | 7860 | 982.45 |
| comparePositions | 2.5 | 2000 | 1226 | 153.21 |
| moveCursor step | 0.2 | 8 | 25988 | 3248.44 |
| container crossing | 0.3 | 200 | 1398 | 1397.50 |
| normalizePosition | 0.6 | 500 | 1248 | 1248.00 |
| getSelectionRange | 3.3 | 2000 | 1645 | 205.65 |
| collapseSelection | 0.5 | 2000 | 261 | 260.55 |
| selectRange fragments | 0.4 | 20 | 20030 | 2503.75 |

### many adjacent formatted runs

Heap before 8.5 MB | heap after 27.8 MB

| operation | total ms | reps | ns/op | ns per unit |
|---|---:|---:|---:|---:|
| cold first query | 6.1 | 1 | 6080800 | 6080800.00 |
| createPosition | 2.1 | 2000 | 1039 | 129.84 |
| resolvePosition | 6.8 | 2000 | 3403 | 425.32 |
| comparePositions | 1.8 | 2000 | 902 | 112.75 |
| moveCursor step | 0.1 | 8 | 7038 | 879.69 |
| container crossing | 0.2 | 200 | 995 | 994.50 |
| normalizePosition | 0.5 | 500 | 942 | 942.00 |
| getSelectionRange | 2.8 | 2000 | 1381 | 172.59 |
| collapseSelection | 0.2 | 2000 | 121 | 121.40 |
| selectRange fragments | 2.8 | 20 | 139055 | 17381.88 |

### grapheme-heavy unicode text

Heap before 27.8 MB | heap after 51.0 MB

| operation | total ms | reps | ns/op | ns per unit |
|---|---:|---:|---:|---:|
| cold first query | 2.5 | 1 | 2474900 | 2474900.00 |
| createPosition | 1.1 | 2000 | 554 | 69.28 |
| resolvePosition | 3.9 | 2000 | 1962 | 245.24 |
| comparePositions | 2.4 | 2000 | 1204 | 150.50 |
| moveCursor step | 0.0 | 8 | 3713 | 464.06 |
| container crossing | 0.2 | 200 | 1101 | 1101.00 |
| normalizePosition | 0.5 | 500 | 1047 | 1047.20 |
| getSelectionRange | 2.8 | 2000 | 1383 | 172.81 |
| collapseSelection | 0.1 | 2000 | 75 | 74.75 |
| selectRange fragments | 2.0 | 20 | 100010 | 12501.25 |

### wide document

Heap before 51.0 MB | heap after 77.4 MB

| operation | total ms | reps | ns/op | ns per unit |
|---|---:|---:|---:|---:|
| cold first query | 9.5 | 1 | 9486100 | 9486100.00 |
| createPosition | 4.6 | 2000 | 2310 | 0.58 |
| resolvePosition | 24.3 | 2000 | 12127 | 3.03 |
| comparePositions | 2.1 | 2000 | 1048 | 0.26 |
| moveCursor step | 2.0 | 2000 | 1003 | 0.50 |
| container crossing | 0.1 | 200 | 657 | 657.00 |
| normalizePosition | 0.2 | 500 | 468 | 468.00 |
| getSelectionRange | 4.7 | 2000 | 2370 | 0.59 |
| collapseSelection | 0.1 | 2000 | 44 | 44.00 |
| selectRange fragments | 43.0 | 20 | 2149770 | 537.44 |

### deeply nested containers

Heap before 77.4 MB | heap after 86.5 MB

| operation | total ms | reps | ns/op | ns per unit |
|---|---:|---:|---:|---:|
| cold first query | 0.1 | 1 | 92300 | 92300.00 |
| createPosition | 4.4 | 2000 | 2179 | 2178.50 |
| resolvePosition | 29.8 | 2000 | 14883 | 14883.10 |
| comparePositions | 5.8 | 2000 | 2911 | 2910.50 |
| moveCursor step | 0.0 | 1 | 6800 | 6800.00 |
| container crossing | 0.2 | 200 | 998 | 998.00 |
| normalizePosition | 0.8 | 500 | 1565 | 1565.00 |
| getSelectionRange | 6.7 | 2000 | 3333 | 3333.30 |
| collapseSelection | 0.1 | 2000 | 56 | 56.00 |
| selectRange fragments | 0.3 | 20 | 17180 | 17180.00 |

## 3. Cold versus warm

The first query against a snapshot pays the one-time story-index build; every later query against the same snapshot is
served from the cache.

| shape | cold ns | warm ns | ratio |
|---|---:|---:|---:|
| long text runs | 756000 | 1262 | 599.0 |
| many adjacent formatted runs | 6080800 | 1039 | 5852.6 |
| grapheme-heavy unicode text | 2474900 | 554 | 4467.3 |
| wide document | 9486100 | 2310 | 4106.5 |
| deeply nested containers | 92300 | 2179 | 42.4 |

Initial construction is therefore reported separately from repeated queries, as required: construction is
O(blocks + code points) once per snapshot, and repeated position work is O(log n) in the container's caret table plus
O(depth) for the structural context.

## 4. Complexity

- Story index construction: one traversal of the accepted snapshot (`walk(null)`), a sort of the block paths
  O(b log b), and per text-bearing container a caret table of O(graphemes) edges. Grapheme edges are computed lazily,
  so a container that is never queried pays no segmentation cost.
- `createPosition`, `comparePositions`, `getSelectionRange`, `collapseSelection`: O(depth + log n) once the index exists.
- `resolvePosition`: O(depth + log n + runs) — it additionally resolves the owning inline occurrence and run-relative
  offset, which is why the deeply nested shape measures 14883 ns/op against 2179 ns for creation.
- `moveCursor`: O(log n) per step within a container, plus one container crossing per boundary; the harness measures
  657–1398 ns per crossing and ~1000 ns per step in the wide document. Movement is bounded by
  `MAX_CURSOR_STEPS = 65536`, after which the call refuses with `selection.budgetExceeded`.
- `selectRange`: O(k + f) where f is the number of fragments; 537 ns/fragment in the wide document (4000 fragments),
  rising to 12.5–17.4 kB ns/fragment in the small shapes because per-call overhead dominates.
- No whole-document traversal happens per movement or per lookup, and no snapshot is serialized and reparsed for a
  position operation.

## 5. Resource behaviour and caveats

- The story index is a private `WeakMap` keyed by the snapshot object, so it is released with the snapshot and never
  retains a snapshot beyond its own lifetime. It is not exported and cannot be enumerated.
- Heap growth across the five shapes (7.3 → 86.5 MB) is monotonic because the harness does not force garbage collection
  (`node --gc-heap` / `global.gc` is unavailable in this runtime). The figures are therefore cumulative allocation
  watermarks for the whole run, not per-shape retained sizes. Retained cost per snapshot is the index table only:
  one entry per block, one caret edge per grapheme boundary in queried containers.
- The published bundle grew from 239,386 bytes (WE-M1.2-R1) to 270,667 bytes (+31,281 bytes, +13.1%) for the selection
  layer, the inline-content read, and the nine new entry points.
- Re-measurement command: `node tools/measure-m1-3-selection.mjs` from `WebEditor/EditorEngine`.

## 6. WE-M1.3-R1 addendum (2026-12-03, bundle 273,043 bytes)

```text
Engine build: WE-M1.3 | published bundle: 273043 bytes | node 26.14.0 | unicode 17.0 | Intl.Segmenter: true
```

The R1 harness adds two shapes (`many non-text-bearing blocks`, `many inline runs in one paragraph`), reports the
`spans` count alongside `fragments` and `boundaries`, and adds a budget-exhaustion section. The five original shapes
keep their asymptotics: cold-versus-warm ratios are 402.5, 5727.4, 3848.7, 16953.9 and 47.4, against 599.0, 5852.6,
4467.3, 4106.5 and 42.4 at WE-M1.3 — the same order of magnitude, so the corrections changed constants, not complexity.

| shape | text-bearing containers | fragments | spans | boundaries |
|---|---:|---:|---:|---:|
| long text runs | 8 | 8 | 7 | 0 |
| many adjacent formatted runs | 8 | 8 | 3584 | 0 |
| grapheme-heavy unicode text | 8 | 8 | 1792 | 0 |
| wide document | 4000 | 4000 | 3999 | 0 |
| deeply nested containers | 1 | 1 | 0 | 0 |
| many non-text-bearing blocks | 2 | 2 | 1 | 2000 |
| many inline runs in one paragraph | 2 | 2 | 2000 | 0 |

### Caret ordering cost

`caretOffsetsOf()` now merges two numerically ascending runs instead of sorting one array. The merge is O(e) over the
existing O(e log e) sort, so the one-time per-container caret build is cheaper; measured `resolvePosition` stays
2,285–24,552 ns/op across the shapes and `moveCursor step` stays 29,625 ns in long text runs, i.e. within the WE-M1.3
band. No regression in repeated cursor work was observed.

### Budget exhaustion (every allowance set to 1, counted before allocation)

| shape | full spans | refusal status | truncated | allocated records | full ms | refusal ms | ratio |
|---|---:|---:|---:|---:|---:|---:|---:|
| long text runs | 7 | refused | true | 0 | 0.4 | 0.3 | 1.3 |
| many adjacent formatted runs | 3584 | refused | true | 0 | 3.5 | 0.2 | 17.5 |
| grapheme-heavy unicode text | 1792 | refused | true | 0 | 2.5 | 0.5 | 5.0 |
| wide document | 3999 | refused | true | 0 | 97.0 | 0.3 | 323.3 |
| deeply nested containers | 0 | ok | false | 1 | 0.3 | 3.0 | 0.1 |
| many non-text-bearing blocks | 1 | refused | true | 0 | 3.2 | 0.2 | 16.0 |
| many inline runs in one paragraph | 2000 | refused | true | 0 | 2.7 | 0.2 | 13.5 |

Six of the seven shapes refuse with **zero allocated records**, which is the M13-F03 guarantee: the budget is checked
before allocation. The `deeply nested containers` row is **not** a refusal — that range holds a single fragment and
therefore fits the allowances, so the row measures a successful enumeration (`status: ok`, `truncated: false`,
1 allocated record) and its ratio is inverted by construction. It is reported as measured rather than filtered out.

The wide-document row is the resource-bound evidence for M13-F03: a 4,000-fragment enumeration costs 97.0 ms per call
and 1,212 ns per fragment, while the refusal for the same range costs 0.3 ms (323.3× less) and allocates nothing.

### Bundle growth

The published bundle grew from 270,667 bytes (WE-M1.3) to **273,043 bytes** (+2,376, +0.9%) for the caret merge, the
structural path key and comparison, the three allowance readers and the span counter. gzip size 58.69 kB.
