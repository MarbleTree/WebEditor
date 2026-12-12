# WE-M1.4-P.2b — Completion report

**Milestone:** WE-M1.4-P.2b — Bidirectional DOM position bridge
**Revision:** 1.1
**Date:** 2026-12-10
**Status:** **complete** — the bidirectional coordinate bridge is implemented in the shared browser layer over renderer-issued
node provenance and one aggregate per-generation index, both conversion directions pass independently authored expected-value
tables, and the actual served and fingerprinted browser artifacts are verified. **Submitted for architectural review.**
**Superseded in part:** the **WE-M1.4-P.2b-R1** review reopened **C01** and **C02** for implementation correction, so the
C01 and C02 dispositions in §2 and the accounting descriptions in §§5 and 6 are the P.2b implementation's own claims **as
submitted**, and are corrected by `WE-M1.4-P.2b-R1-Completion.md`. **C03** and **C04** are accepted as delivered. Revision
1.1 adds that supersede note and corrects one factual statement about `moveCursor`; no other text in this report was altered.
**Repository baseline:** `e03ef2b808a353373afce75205a841b2390409a3`
**P.2a implementation:** `a53366390908e3919c596fc0368e9b6822adbb2c` — **architecturally accepted**
**Inherited verified CI:** run 88 (`48500980076`)
**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`

## 1. Disposition and entry gate

The architect **accepts WE-M1.4-P.2a** on the submitted implementation and verification evidence: the corrected Unicode
conversion mathematics, the sparse index representation, the private backing storage and the two approved presentation
allowances are accepted, and **no separate P.2a-R1 milestone is required**. The P.2 implementation plan **revision 1.1
remains the governing plan**, subject to the amendments recorded in its new §12. **WE-M1.4-P.2b is authorized.**
**P.2c requires subsequent authorization**; P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized.

| Gate item | Evidence |
|---|---|
| WE-M1.4 final architectural acceptance recorded | unchanged by P.2b; `WE-M1.4-Architecture.md`, `ROADMAP.md` and the migration log already record it |
| P.2a acceptance and P.2a-R1 not required | recorded in §1 of this report, `ROADMAP.md`, ADR-012 and the migration log; the P.2a report itself is unchanged apart from the C04 wording corrections |
| Accepted production engine unchanged | `WebEditor/wwwroot/js/engine/index.mjs` is **389,556 bytes**, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`; no file under `WebEditor/EditorEngine/src/**`, no engine command, no public engine API, no fixture and no canonical contract file appears in the P.2b diff |
| Pinned upstream contract unchanged | `MarbleTree/DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; `npm run fixtures:verify` re-verified all 53 fixtures against their recorded upstream hashes at P.2b head |
| Accepted verification baseline available | the P.2a baseline (2,425 TypeScript tests / 107 files, 36 Playground Playwright tests) was re-run in full at P.2b head, §11 |
| Clean tree at the stated baseline | `HEAD == origin/master == e03ef2b808a353373afce75205a841b2390409a3`, `git status --porcelain` empty before the first P.2b edit |

**Starting SHA:** `e03ef2b808a353373afce75205a841b2390409a3` — the P.2a documentation head, which is the repository baseline
the directive names. **Resulting implementation SHA:** `78891d67012dc4997c8c116fbdd650e8dc421941` — the bridge, the renderer
provenance, the session wiring, the probe control, all tests, the C04 corrections and the plan addendum (21 files, 3,921
insertions, 93 deletions). **Documentation commit:** the commit containing this report and the milestone records; a commit
cannot contain its own SHA, so it follows the implementation commit on `master`.

## 2. C01–C04 dispositions

| # | Requirement | Disposition |
|---|---|---|
| C01 | Aggregate index allowance across the whole projection | **Closed.** `bridge.ts` owns one aggregate budget per projection generation against `maxBridgeIndexEntries`, with the closed four-kind inventory in §5. Every retained entry kind is charged, capacity is reserved before each allocation, and aggregate overflow is discovered **before** the oversized allocation rather than after it. Verified at exact allowance and allowance-plus-one, and with multiple individually valid runs whose aggregate exceeds the allowance (§9, `bridge.test.ts` "projection-wide resource accounting") |
| C02 | Aggregate conversion-work allowance for one complete conversion | **Closed.** One continuous `maxConversionSteps` budget spans the provenance lookup, the ancestor walk to the projected root, the container and run lookups, the child-slot resolution and the offset map's binary-search comparisons; it is not restarted per stage. Canonical engine work is counted separately as `delegatedCalls` and is **not** charged. No claim is made that the allowance bounds engine work or wall-clock latency (§6) |
| C03 | Consume the session's owned, successfully resolved effective allowance record | **Closed.** The bridge resolves its allowances through the CP0 C01 mechanism (`limits.ts` `allowancesOf`) at construction, adopts the session's record by identity, and reports any allowance fault rather than substituting a default; each built map's `allowanceFaults()` are surfaced in `BridgeIndexSummary.faults`. A test asserts the bridge consumes the session's own fault-free record and that an externally supplied faulty record is reported, not silently repaired |
| C04 | Four documentation corrections | **Closed**, no Unicode algorithm redesign. (a) the typed-array freezing comment in `offsetMap.ts` now states that current JavaScript **rejects** `Object.freeze` on a non-empty `Int32Array` view (`"Cannot freeze array buffer views with elements"`), so unreachability — not freezing — is the immutability mechanism; (b) the P.2a report's "100,001-entry" wording is corrected to a ceiling-sized index of **100,000** elements; (c) the effective allowance inventory is corrected from nine keys to **ten** in both the P.2a report and the P.1-R1 addendum; (d) `constructionUnits` is described as **accounted text units across the construction passes**, an accounting figure over those passes rather than a census of character-read operations |

**Reopened by WE-M1.4-P.2b-R1 (2026-12-10).** The C01 and C02 dispositions above record what P.2b implemented and
verified **as submitted**; the R1 review found both incomplete and reopened them. C01's four-kind inventory did not account
for retained child-slot or cumulative-prefix entries and its run-record count covered text runs only, so it could not bound
every non-text occurrence; C02's budget was reported after the work rather than reserved before it, several DOM→logical paths
could return a successful coordinate whose charged work had already exceeded the allowance, the ancestor walk was not charged
at all, and its hop limit was a hard-coded 4,096 rather than the remaining allowance. **C03 and C04 are accepted as delivered**
and are not reopened. The corrected mechanisms are in `WE-M1.4-P.2b-R1-Completion.md` §§2–6.

## 3. Node provenance representation (AD-S01)

Provenance is **issued by the renderer during authorized rendering** and is never reconstructed from DOM content.

| Aspect | Representation |
|---|---|
| Storage | a per-projection-generation `WeakMap` keyed on the actual DOM node, so a node's provenance dies with the node and no superseded projection is retained in order to classify a stale one |
| Kind | `PROVENANCE_KIND` = `container` \| `run` \| `affordance` \| `presentation`; the first three are **addressable**, the fourth is a stamped non-addressable default |
| Binding fields | `containerKey` (canonical container identity), `containerAddress` (the engine's own `SnapshotAddress`), `inlineIndex` and `inlineType` (canonical occurrence / inline identity), `snapshotId`, `projectionGeneration`, plus `addressable`, `refusal` and `reason` for the refusal the kind carries |
| Ownership proof | the WeakMap hit itself. `data-we-role`, class names, element names, root containment and any caller-supplied record are **not** ownership proof, and none is read as such |
| Stale vs foreign | a second weak set (`wasEverStamped`) records that a node was once stamped by this session, which is what distinguishes `staleNode` (a node of a superseded projection of this session) from `outsideProjection` (a node this session never created) without retaining the superseded projection |
| Release | generation-scoped maps are dropped on projection replacement and on disposal; `renderer.handleOf()` refuses a disconnected root, and every returned node is re-proved owned and connected before it is handed to a caller |

The three refusal distinctions the interaction contract requires are preserved and are produced by real paths:
`outsideProjection` (foreign node, node injected into the projected root, disconnected current-generation node, read-only
or non-text-bearing projection), `staleNode` (superseded projection of this session), `staleGeneration` (a caller-supplied
generation handle that no longer matches), `snapshotStale` (a snapshot that is not the one the projection was built from)
and `sessionDisposed` (after disposal).

## 4. Projection index ownership and lifecycle

The index is built **eagerly for each committed projection generation** (Q-P2-03) and belongs to that generation alone.

| Event | Behaviour | Evidence |
|---|---|---|
| Successful projection | `attach(snapshot, outcome)` builds a new `ProjectionIndex` bound to that generation; its handles are the only ones valid | `bridge.test.ts` "a renderer-owned node in the projection in force is accepted" |
| Refused document replacement | the existing projection, index and every handle stay valid; nothing is torn down | "a refused document replacement preserves the projection, the index and every handle" |
| Successful same-snapshot refresh | the previous projection's handles and indexes are invalidated; the new generation's index is the only one in force | "a node from a superseded projection is stale, not merely foreign" |
| Successful unrelated replacement | the previous generation is released wholesale | "a successful unrelated replacement releases the previous generation's index" |
| Index construction refused | the read-only document stays viewable and coordinate conversion becomes **explicitly unavailable** — `BridgeIndexSummary.available === false` with the construction refusal's code, reason, counted entries and limit | "an index refusal leaves the read-only document viewable" |
| Repeated projection | retained index size stays constant; no accumulation | "repeated projection does not accumulate retained indexes" |
| Disposal | every generation-scoped resource is released; both directions then refuse `sessionDisposed` | "disposal releases every generation-scoped resource" |

An obsolete index is **never** used as a fallback for a new projection: `attach` builds or refuses, and `detach` clears.

## 5. Aggregate index accounting (C01)

One budget per projection generation, charged against `maxBridgeIndexEntries` (default 20,000, ceiling 100,000). The
inventory is **closed** — four kinds, no others:

| Entry kind | What it is | Charged by |
|---|---|---|
| `pair-index-element` | one 4-byte element of a run's surrogate-pair index | the P.2a offset map, which reports `surrogatePairCount` and `indexBytes` |
| `run-record` | one coordinate record per projected text-bearing run, holding its map and its logical span | `bridge.ts` `build` |
| `node-association` | one retained reference per addressable DOM node — exactly the renderer's `addressableNodes()` | `bridge.ts` `build` |
| `container-record` | one record per text-bearing flow container: its element, its caret affordance, its child-slot table and its cumulative-offset prefix — **one prefix element per occurrence plus one terminal element**, which is why it is charged only after that container's occurrences have already been charged as run records | `bridge.ts` `build` |

Reservation is per-allocation: a run's pair count is discovered by the bounded counting pass in `offsetMap.ts`
(`countSurrogatePairs(text, remaining)`), charged against the running remainder, and only then is that run's map built with
a gate no larger than what was reserved for it. Aggregate overflow therefore aborts **before** the oversized allocation
exists, and the whole index is refused atomically (RA-01/RA-02). `BridgeIndexSummary` reports `containers`, `runs`,
`addressableNodes`, `pairIndexEntries` and `entriesUsed` against `entryAllowance`, so a developer can see the accounting
without any index being serialized.

## 6. Conversion-work accounting (C02)

`maxConversionSteps` (default 4,096, ceiling 65,536) bounds **one complete coordinate conversion**. The bridge charges
one continuous budget across:

1. the provenance lookup on the supplied node;
2. the ancestor walk from that node to the projected root (each hop is a step);
3. the container lookup and, for a text coordinate, the run lookup;
4. child-slot / boundary resolution for element coordinates;
5. the offset map's binary-search comparisons in the chosen direction.

Refusal is `conversionBudgetExceeded` with the `steps` counted and the `limit` reached. Canonical engine work — the
`resolvePosition` call that proves existence and caret legality — is counted separately as `delegatedCalls` and is **not**
charged against `maxConversionSteps`. Constant-time operations (property reads, map hits by exact key) are not charged.
Browser-layer work that is neither a comparison nor an engine call (DOM node creation) does not occur in the bridge at all.
**The allowance bounds the browser layer's comparison work for one conversion. It does not bound all canonical engine
work, and it is not a wall-clock latency claim** (RA-04, directive C02).

## 7. Coordinate coverage: supported and refused

### 7.1 Accepted in both directions

| Coverage | DOM side | Logical side |
|---|---|---|
| ASCII and BMP text | text-node UTF-16 offset | code-point offset in the run's container |
| Supplementary characters, consecutive and separated | offsets before/after the pair | one logical unit for the pair |
| Combining marks, emoji ZWJ sequences, variation selectors | cluster-boundary offsets only | cluster-boundary code points only; interiors refused |
| Adjacent differently formatted runs | each run wrapper's child boundaries | equivalent boundaries resolved deterministically by the supplied affinity |
| Empty paragraphs | the caret affordance node | logical offset 0 |
| Line breaks and tabs | the atomic item offers no addressable interior | contribute logical units to the prefix |
| Nested supported text containers | nodes inside the nested container | the nested container's own `SnapshotAddress` |
| Element child boundaries | accepted only where they resolve unambiguously to one coordinate in one supported container | the container-relative offset from the cumulative prefix |

### 7.2 Refused, with the reason and never snapped

| Condition | Code | Machine reason |
|---|---|---|
| Offset inside a surrogate pair | `invalidPosition` | `the offset is inside a surrogate pair`, with `lowerBound`/`upperBound` = the pair's two addressable boundaries |
| Exact code-point coordinate inside a grapheme cluster | `positionUnmappable` | `the offset is inside a grapheme cluster and is not a caret`, with the cluster's `startOffset`/`endOffset` reported as bounds |
| Offset outside the node's own range, non-integer, negative, missing affinity, child index beyond the child count | `invalidPosition` | the specific invalidity, never clamped |
| Placeholder, unsupported or opaque inline content, atomic inline interior, zero-length authored run | `positionUnmappable` | `the node kind carries no coordinate` |
| Read-only structural projection's interior, non-text-bearing container | `outsideProjection` | the projection is not addressable |
| Foreign / injected / disconnected / superseded node, stale generation, stale snapshot, disposed session | `outsideProjection`, `staleNode`, `staleGeneration`, `snapshotStale`, `sessionDisposed` | distinct, per §3 |
| Aggregate index or conversion budget | `oversizeProjection` / `conversionBudgetExceeded` | counted entries or steps plus the limit |

## 8. Canonical caret validation

The published engine result that proves caret legality is **`resolvePosition(snapshot, { container, offset, affinity })`
→ `PositionContextResult`, whose `context.caret` is true only when the exact coordinate supplied is a caret boundary**.
This is the only authority used, in both directions, and it is consulted **before** any DOM node is produced in the
logical→DOM direction and **after** coordinate derivation in the DOM→logical direction.

`normalizePosition` is **never called** by the browser layer: it relocates a coordinate rather than reporting whether it
may be used, and adopting a relocated coordinate would be silent snapping. A successful coordinate construction is not
treated as caret proof — `context.caret !== true` is refused even when the coordinate exists. `moveCursor` is not used
either: it **computes** a new caret position and returns it, it does **not** mutate the canonical document, and the bridge
does not need it because the bridge must **answer whether a supplied coordinate is a caret**, which is what `resolvePosition`
reports and a cursor computation does not.

This refines InteractionContract **B-04**, whose wording said a mid-grapheme caret "is normalized by `normalizePosition`".
The contract text is not silently rewritten; the refinement is recorded in `milestones/WE-M1.4-P-InteractionContract.md`
§16 and here. No engine API change was needed, so no portion of the implementation had to be stopped for architectural
review. **WE-M1.4-P.2b-R1 §7 later resolved this the other way:** at R1 the normative text of B-04 **is** rewritten to require
exact caret validation through `resolvePosition` with refusal without relocation (contract revision 1.6), with the original
allowance preserved as the historical record in §16.1 and the change recorded in §17.

## 9. Independent expected-value evidence

`browser/tests/bridge.test.ts` (48 tests, 7 describe blocks) authors every expectation by hand; no expectation is
computed by a mirrored conversion. The canonical answers were established once, in a scratch probe against the real
published engine, and transcribed as literals — that probe was deleted and is not part of the suite.

| Direction | Independent evidence |
|---|---|
| DOM → logical | hand-authored tables giving the expected code-point offset, or the exact refusal with its bounds, for named DOM paths and UTF-16 offsets in the `FLOW_BASIC` projection: text-node offsets at ASCII, BMP, supplementary, combining, ZWJ and variation-selector boundaries; run-wrapper child boundaries; container child boundaries; affordance offset 0; every surrogate interior; every grapheme interior |
| Logical → DOM | hand-authored tables giving the expected **actual node identity** (by provenance kind and DOM path) and DOM offset for named canonical coordinates, including both affinities at each equivalent adjacent-run boundary, container boundaries around non-text inlines, and the far side of a supplementary pair |
| Round-trip | present as **supplementary only** (`session conversion round-trips through the engine's own coordinates`), never as the source of an expectation |

Ownership, lifecycle and accounting evidence is authored the same way: the expected code and reason for each of the
foreign / injected / disconnected / superseded / stale-handle / stale-snapshot cases; the exact aggregate inventory
(`containers + runs + addressableNodes + pairIndexEntries = entriesUsed`) asserted against a narrowed allowance at
exact-allowance and allowance-plus-one; a projection whose every run is individually valid but whose aggregate is not;
and a test that the refusal is discovered before any oversized allocation by asserting the counted-entry figure equals
what the counting pass needed.

## 10. Real-browser verification

`e2e/playground/playground.spec.ts` gained a describe block **"WE-M1.4-P.2b coordinate bridge in the served browser"**
with 10 tests, run by `npm run test:playground` against a real `dotnet run` host whose served assets are SHA-256-compared
to the artifacts on disk before Playwright starts.

| Test | What it proves in the served page |
|---|---|
| probe control and unparseable request | the control exists and a malformed request refuses with `invalidPosition` |
| DOM coordinates become canonical coordinates | independently authored DOM child-index paths and UTF-16 offsets produce independently authored canonical `sections/0` → block addresses and code-point offsets |
| empty paragraph affordance | the affordance carries a coordinate in both directions and the exported canonical text contains no caret content |
| affinity at equivalent boundaries | two spellings of the same boundary are returned deterministically by the supplied affinity |
| grapheme-interior caret | refused with its cluster bounds, not snapped, in the real projection |
| surrogate interior | refused, and the pair counts once in the logical scale |
| foreign nodes and unknown paths | refused with `outsideProjection` / `invalidPosition` in the browser, not just in Node |
| report shape and budget | the probe report is scalars only, inside the published interop budget, and repeated probes do not accumulate index entries |
| served artifacts carry the bridge | the fingerprinted browser artifact the page actually loaded contains the bridge, and the shared runtime identity probe still reports one module instance |
| round-trip equality | supplementary, both directions |

Expected values were authored from the DOM tree captured from the served projection and from the published engine's own
`resolvePosition` answers captured once in a temporary probe; the temporary probes were deleted and the authored literals
remain.

## 11. Test counts

| Suite | Baseline (P.2a) | P.2b |
|---|---:|---:|
| TypeScript unit (`npx vitest run`) | 2,425 across 107 files | **2,488 across 108 files** (+63: `browser/tests/bridge.test.ts` 48 new file, `playground/tests/host.test.ts` 51 → 64, `playground/tests/response-budget.test.ts` 14 → 16) |
| Playground Playwright | 36 | **46** (+10, §10) |
| Engine Playwright | 4 | 4 |
| Live Blazor interop | 9 | 9 |
| .NET (`dotnet test WebEditor.slnx -p:WebEditorDevTooling=true`) | 130 | **130** (no test removed; `PlaygroundTests.cs` extended its existing assertions to the probe control) |
| Pinned upstream fixtures | 53 (19 accept / 34 refuse) | 53, provenance verified |
| Canonical byte-stability / revision-family / multi-command / CP0-A counting-boundary | 64 / 68 / 77 / 24 | unchanged |

### Changed inherited assertions — four sites, each with a reason

1. **`browser/tests/renderer.test.ts`** — "an empty flow block projects an empty block" asserted `empty.children.length === 0`. The
   approved caret affordance (CC-12) now stands in that block for logical offset zero, so the test asserts one child carrying
   `class="we-caret"`, `data-we-role="caret-affordance"` and `aria-hidden="true"`, with that child itself empty and the block's
   `textContent` still the empty string. The intent — nothing invented reaches the page as content — is preserved, not relaxed.
2. **`browser/tests/renderer.test.ts`** — the closed node-ledger test asserted `caret-affordance === 0` for the `FLOW` fixture, which
   carried no empty block at the time it was written. It now asserts `caret-affordance === 1` (the fixture has exactly one empty
   flow block) and adds `placeholder-element === 0`, which is what keeps a measured zero distinguishable from a category that
   was never measured.
3. **`browser/tests/session.test.ts`** — two allowance fixtures narrowed `maxProjectedNodes` to **3** as the value a small
   document must fit under. The empty document's paragraph now also projects one caret affordance, so those fixtures use **4**; the
   refusal being proved is unchanged, since the document under test still exceeds the allowance. No ceiling, default or refusal
   semantics moved.
4. **`e2e/playground/playground.spec.ts`** — the inherited P.1 test "an empty paragraph is projected as an empty block, not
   omitted" measured `children.length === 0 && textContent === ''`. It now measures that every child is `aria-hidden` and that
   `textContent === ''`, which is the same claim about authored content with the presentation-only affordance allowed.

Two inherited **stubs** also changed, which is not an assertion change: the real-engine `EngineModule` literals in
`session.test.ts` and `limits.test.ts` gained `resolvePosition`, because the shared layer's published duck-check now requires
that member and a stub without it would be refused as an unusable engine module. No inherited test was deleted, skipped or
widened beyond the four sites above.

## 12. Artifact identities

| Artifact | Bytes | SHA-256 | Change |
|---|---:|---|---|
| Canonical engine `wwwroot/js/engine/index.mjs` | **389,556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged** — the accepted artifact |
| Shared browser layer `wwwroot/js/browser/index.mjs` | **63,450** | `c5bfea66979f769acac94fef8c4d526db57c92766700dba0ffca74cd8c958e25` | up from 36,340 (+27,110 B: the bridge, the provenance stamping and the session wiring) |
| Playground `wwwroot/js/playground/index.mjs` | **31,067** | `1041a40a10376ea6ab0d3b4d92aa6cd16cd249674f34e3d585ee2147a4a666f4` | up from 22,723 (+8,344 B: the probe control surface) |
| Verification harness `wwwroot/js/engine-interop/verification.mjs` | **14,568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

All three application assets are **gitignored and CI-regenerated** (`.gitignore` lines 379/384/385), so these identities are
the locally measured ones and the ones the CI host job regenerates and serves; they are not committed blobs. Blazor serves
content-hashed copies (`index.<fingerprint>.mjs`), so the served byte counts differ slightly from the on-disk counts
(63,448 and 31,039 characters) because of multi-byte characters — the served bytes are hash-identical to the files on disk.

## 13. Verification and CI

Observed locally at P.2b head, all exit code 0:

| Command | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | clean |
| `npx vitest run` | **2,488 passed / 108 files** |
| `npm run fixtures:verify` | 53 fixtures, provenance verified |
| `npm run build` | engine bundle unchanged |
| `npm run test:e2e` | 4 passed |
| `npm run test:blazor` | 9 passed |
| `npm run publish:playground` then `npm run test:playground` | **46 passed**; each served asset SHA-256-compared to disk before the run |
| `npm run test:production-isolation` | `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all **404**; `/js/engine/index.mjs` served |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed** |

**CI observed: workflow `WE-M1 toolchain verification` run 89 (`48673608674`) concluded `success` on `ubuntu-24.04` for `78891d67012dc4997c8c116fbdd650e8dc421941`** (created 2026-12-10T23:34:05Z, completed 2026-12-10T23:37:54Z, attempt 1).
In run 89 the `engine` job runs the strict TypeScript check, the engine build, upstream fixture provenance, the Vitest unit
suite, the Playwright browser smoke tests and the live Blazor host interop test; the `host` job publishes the engine, browser
and Playground artifacts, builds and publishes the development host, runs the .NET tests, runs the Playground browser integration
tests and runs the default-production isolation step. Every step in both jobs concluded `success`, and the browser-failure
diagnostics upload is `skipped`, which is this workflow's normal sign that no browser test failed.

## 14. Note on CI evidence

Run 89 was first recorded while it was still `in_progress`; its conclusion is transcribed above from the completed run, and the
documentation commit that records it does not transcribe its own run, by the convention used throughout this log. The
shared browser-module runtime identity probe and the production-isolation step are both inside the CI pipeline, so
"shared runtime identity preserved" and "default production isolation preserved" are CI-observed claims, not local-only
claims. The local Windows results in §13 and the Linux results in run 89 are reported separately and neither is presented as
a substitute for the other.

## 15. Remaining limitations and open architectural questions

| # | Limitation |
|---|---|
| L-P2b-01 | The bridge returns a **DOM position representation**; it does not own or restore the native browser `Selection`. No selection controller, no `selectionchange` listener, no pointer or keyboard handler and no `beforeinput` behaviour exists — those are P.2c |
| L-P2b-02 | Addressable coverage equals the approved rendering coverage matrix. Content outside it (unsupported blocks, opaque payloads, read-only structural interiors) is preserved canonically and refused coordinately; a click there is refused rather than mapped to the nearest supported point |
| L-P2b-03 | `maxConversionSteps` bounds browser-layer comparison work for one conversion. It does not bound canonical engine work, and no wall-clock or interaction-interval claim is made |
| L-P2b-04 | Aggregate index accounting charges the four retained entry kinds. It does not charge the transient per-container grouping used while building, which is bounded by `maxProjectedNodes` and released on refusal; a reviewer may prefer that this be charged too |
| L-P2b-05 | Caret legality is delegated to `resolvePosition`'s `context.caret`. The browser layer performs no grapheme segmentation and claims no grapheme correctness of its own; the engine's cluster boundaries are the accepted authority |
| L-P2b-06 | The empty-paragraph caret affordance is presentation-only and is distinguished from authored content by provenance kind and `aria-hidden`, but it is a DOM element a hostile script could imitate; the bridge refuses the imitation because it is unstamped, which is proven in tests but is not a general DOM-hardening claim |
| L-P2b-07 | The probe control is a developer verification surface behind the development-only route and asset tree. It reports scalars only; no DOM node, internal index or engine handle crosses Blazor interop |
| L-P2b-08 | InteractionContract **B-04**'s normalization wording still stands in the contract body; §16 records the refinement. A reviewer may prefer the contract sentence rewritten rather than annotated |

**Open questions for architectural review:** whether the four-kind inventory and its charging order is the accepted
aggregate definition (in particular whether `container-record` should charge its cumulative-offset prefix elements at all, given
they are plain number elements rather than the 4-byte elements of a pair-start index); whether `node-association` should be
charged at all, since
the renderer already charges projected nodes against `maxProjectedNodes`; whether the transient grouping in `build` should
be charged (L-P2b-04); whether `positionUnmappable` is the right code for a coordinate that exists canonically but is not a
legal caret, as opposed to a distinct code; and whether the probe control is the right developer verification surface for
P.2c to build on, or should be replaced by the selection inspector.

## 16. Exit gate

| # | Gate | Status |
|---|---|---|
| 1 | C01–C04 addressed | §2, §5, §6 |
| 2 | Both conversion directions implemented | `bridge.ts` `mapDomPosition`, `mapLogicalPosition` |
| 3 | Renderer-issued node provenance enforced | §3, enforced in both directions |
| 4 | Projection-wide resource accounting established | §5, one aggregate budget per generation |
| 5 | Grapheme-interior caret placement refused without snapping | §7.2, §8; asserted in Node and in the served browser |
| 6 | Independent expected-value tests pass in both directions | §9 |
| 7 | Actual published browser artifacts verified | §10, against served and fingerprinted assets |
| 8 | All inherited and new verification passes locally and on Linux CI | §13, run 89 |
| 9 | Shared runtime identity and production isolation remain verified | §13 |
| 10 | Canonical engine unchanged | §1, §12 |
| 11 | Implementation and documentation committed and pushed | implementation `78891d6…` pushed; documentation commit follows |

**WE-M1.4-P.2b is submitted for architectural review. WE-M1.4-P.2c was not started.** No persistent selection controller,
native selection restoration, `selectionchange` listener, pointer or keyboard handler, `beforeinput` handler, contenteditable
editing behaviour, clipboard or formatting integration, paragraph split or merge interaction, or undo/redo exists in this
milestone, and none is claimed.
