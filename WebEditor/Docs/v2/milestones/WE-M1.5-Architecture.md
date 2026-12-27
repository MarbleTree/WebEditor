# WE-M1.5 — History, undo and redo: architecture proposal

**Status:** **proposed at 1.0; amended at 1.1 by the WE-M1.5-A review; reconciled at 1.2 against the WE-M1.5-A-R1
correction.** §§0–10 are the WE-M1.5-CP0 planning delivery exactly as it was submitted, and remain the evidence for the
decision: nothing in them was rewritten. §11 records what the review decided — bounded immutable snapshot history as the
initial WE-M1.5 implementation, the hybrid preserved as a documented future alternative — and how each section should now
be read. §12 records what the correction changed about that architecture, which is the enforcement around it rather than
the choice itself.
**Date:** 2026-12-26
**Revision:** 1.2 (1.0 was the WE-M1.5-CP0 proposal; 1.1 appends §11, the WE-M1.5-A review's amendment, and marks the
disposition at §5; 1.2 appends §12, the WE-M1.5-A-R1 reconciliation)
**Authority:** the accepted WE-M1.4 foundation at head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`. Governing decisions this
proposal must obey and does not amend: `adr/ADR-009-SnapshotOwnershipAndIndexLifecycle.md`, `adr/ADR-010-LogicalPositionsAnd
Selections.md`, `adr/ADR-011-TransactionsAndPositionMapping.md` (including **AD-11**, the undo/redo boundary this milestone
exists to fill), `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md` (including **AD-P01** canonical authority and
**AD-P07** bounded retention), `milestones/WE-M1.4-P-Architecture.md` §3 and §11, and
`milestones/WE-M1.4-P-InteractionContract.md` §6, §7 and §22.
**Scope:** architecture and planning only. No undo/redo implementation, no engine or browser-layer source change, no DJSON
schema change, no IME correction, no performance optimization, no production integration and no persistent or collaborative
history is introduced by this checkpoint.

## 0. What this document is, and what it deliberately is not

This document does three things: it compares the three candidate history architectures against the accepted foundation,
recommends one with explicit justification, and prices the recommendation against the product owner's primary workload.
It is **not** a contract — the normative rules are in `WE-M1.5-HistoryContract.md` — and it is **not** an implementation
plan — that is `WE-M1.5-ImplementationPlan.md`. It is deliberately separate from both, because the recommendation has to be
reviewable on its own evidence before any rule or checkpoint is committed to.

The comparison is not abstract. Every claim below is anchored either to an accepted decision, to a committed measurement, or
to a named property of the accepted contracts. Where a figure is derived rather than measured, it says so.

## 1. The problem, stated against the foundation that already exists

WE-M1.4 published a mutation model with no memory of itself. `applyTransaction(snapshot, commands, options)` is pure: it
returns a **fresh, fully validated, owned result snapshot** plus a **published forward mapping** (`TransactionMapping`:
steps plus `AddressCorrection`s), and it refuses atomically when a budget or a precondition fails. **AD-11** states the
boundary explicitly: no history stack, undo/redo command, inverse transaction, persistent command log, replay service,
persistent transaction id or history coalescing exists, and **WE-M1.5 defines those against this foundation**. The engine
carries the corresponding placeholder — `src/history/index.ts` is a `DEFERRED` stub naming this milestone and describing it
as *"Undo and redo over transaction records."*

So the question is not "how do we store old documents". It is narrower and harder: **what has to be retained, and by whom,
so that a user pressing one key can be returned to a state the product can prove, at a cost the product can bound, without
turning the browser's DOM into the document.**

Two facts shape everything:

1. **Snapshots are expensive and transaction records are cheap.** A snapshot is an owned independent deep copy; ADR-009
   measured **≈35 MB retained for a 12 000-node snapshot** — roughly **2.9 KB per structural model node**. A transaction
   record is a handful of small frozen records: the accepted ceilings cap one transaction at **4 096 commands** and its
   mapping at **65 536 steps** and **65 536 address corrections**, and a keystroke-sized transaction uses a handful of each.
2. **The cheap record is not self-sufficient.** The accepted contracts do not promise that an inverse of a transaction
   reproduces the origin document byte-for-byte, and they do not promise that executing an inverse will succeed at all.
   Section 4.3 sets out exactly why.

A history architecture that ignores fact 1 costs memory the product cannot afford. One that ignores fact 2 promises an
undo that can silently fail to restore what the user typed.

## 2. Constraints inherited from accepted decisions (normative for this proposal)

These are not proposals. They are the constraints any WE-M1.5 architecture must satisfy, and each one eliminates part of
the design space.

| # | Constraint | Source | What it rules out |
|---|---|---|---|
| **H-C01** | The canonical model is the only authoritative document source. The DOM is a projection of it and is never read back as document state. | ADR-012 **AD-P01**; `WE-M1.4-P-Architecture.md` §5 | Any design that reconstructs a prior state from DOM inspection, `innerHTML`, selection ranges or rendered geometry. **History must never make the DOM an authoritative document source** — this is a requirement of the checkpoint, not an inference. |
| **H-C02** | A snapshot is an owned, independent, deep copy with opaque runtime identity; the ownership registry is a `WeakSet` and therefore **retains nothing**. | ADR-009 | Any design that assumes the engine keeps snapshots alive on the caller's behalf, and any design that derives identity from revision. Retention is a decision the history layer must make explicitly and pay for explicitly. |
| **H-C03** | A transaction is all-or-nothing. Refusals (`refused`, `invalid`, `mismatch`) leave the origin snapshot's identity intact; `no-change` returns the origin snapshot with `commandsApplied: 0`. | ADR-011 AD-04/AD-06/AD-08 | Any undo that can half-apply. Undo and redo must inherit this atomicity and must not invent a new partial-failure mode. |
| **H-C04** | The forward mapping is published per transaction; the engine's internal `StageReplay` is not public surface. | ADR-011 AD-07/AD-09; `src/transactions/types.ts` | Any design that reaches into the engine's internal replay machinery to reconstruct prior state. History may consume published records only. |
| **H-C05** | The command vocabulary is exactly seven kinds, and `splitBlock` requires a caller-authored `newId` the engine never invents. | ADR-011 AD-02; InteractionContract §7 | Any inverse that would need to *create* a block without an id. Undoing a merge must restore the retired paragraph's **authored** id, which means the id has to be retained or the undo is not equivalent. |
| **H-C06** | The model can contain content the seven commands cannot create — atomic and opaque inline occurrences carried in from DJSON. | ADR-011 AD-03/AD-05; the accepted occurrence enumeration ceilings | Any inverse-only architecture that assumes every model node is reachable by command. A `deleteSelection` over an opaque occurrence has no command inverse that reproduces it. |
| **H-C07** | Every new resource class is bounded by a reviewed allowance with a default and a ceiling; a development host may tighten one, no host may loosen one. | ADR-011 AD-12; the `maxPerformanceSamples` precedent (default 200, ceiling 1 000) | Any unbounded history. History retention must be a new reviewed allowance class, not a constant buried in a module. |
| **H-C08** | Canonical output is deterministic: no wall-clock time, random value or global counter reaches it. | ADR-011 AD-10 | Any design that uses timestamps or sequence counters as part of document state. History ordering must be structural, not temporal. |
| **H-C09** | Acquiring a transaction's working copy costs time proportional to the whole document (**TD-42**). | `WE-TECHNICAL-DEBT.md` TD-42; P.4.3-R1 stage matrix (P-3 median **13.1 ms** at 100 960 characters / 400 blocks) | Any assumption that an undo executed as a transaction is cheap. Executing an inverse pays the same acquisition cost as typing a character. |
| **H-C10** | The Playground must not inherit an accidental history buffer, and retention must be bounded by a reviewed allowance. | ADR-012 **AD-P07**; `WE-M1.4-P-Architecture.md` §8 | Any design in which a session's history is a side effect of something else (diagnostics, performance samples, projection generations). History is its own owned thing. |

## 3. The three candidate architectures

### 3.1 Approach A — full immutable snapshot history

Every accepted transaction result appends an entry retaining the result snapshot. Undo is a pointer move: adopt the
previous entry's snapshot. Redo adopts the next one.

This is the only approach whose restoration guarantee is unconditional. It needs no inverse record, no certification,
no chain, and no reasoning about what the seven commands can or cannot reproduce. It is also the only approach that
cannot fail to restore: adopting a snapshot is not an operation that can refuse.

Its cost is retention, and retention is unbounded in the dimension that matters. ADR-009's measured figure —
**≈35 MB for 12 000 nodes** — is the anchor. Retention scales with **structural node count**, not character count, so
the same 60 000 characters cost very different amounts depending on their shape (§7).

### 3.2 Approach B — forward and inverse transaction history

Each entry retains the forward commands and a derived inverse record. Undo executes the inverse as an ordinary
transaction; redo re-executes the forward commands. Snapshots are not retained at all.

This is the memory-cheap approach: a keystroke entry is a few hundred bytes at most, and the accepted ceilings already
bound what one transaction can hold. It is also the approach most people reach for, because the engine already publishes
a mapping and an inverse looks like its mirror image.

It has a correctness problem the accepted contracts do not let us argue away. Four separate gaps, in §4.3.

### 3.3 Approach C — hybrid snapshot-anchored transaction history

Entries are transactions, not documents — but the history is **anchored** at checkpoints that retain snapshots, and an
entry is allowed to stay inverse-only only when the engine can **certify** that its inverse restores byte-exactly. An
entry that cannot be certified, or that would extend a chain past the reviewed chain bound, escalates: the snapshot it
would have needed is retained instead, and undo to that point becomes a snapshot adoption rather than an execution.

The unit of retention is therefore *chosen per entry by a rule the engine can evaluate*, and the total is bounded by
allowances in both dimensions that matter: how many entries, and how many nodes' worth of checkpoint snapshots.

## 4. Comparison

### 4.1 Correctness

| Approach | Undo is guaranteed to restore the exact prior model? | Why |
|---|---|---|
| **A** | **Yes, unconditionally.** | The prior state is retained. Adoption cannot fail: the snapshot is already validated and owned. |
| **B** | **No.** | Four gaps (§4.3). An inverse can restore a *semantically equivalent* document that is not byte-identical, and an inverse can **refuse** — which under H-C03 means the undo does nothing and reports a refusal, leaving the user looking at a document they did not ask for. |
| **C** | **Yes, by construction.** | Every undo target is either a retained snapshot (exact by construction) or a chain of entries each individually certified exact. Certification is a precondition for staying inverse-only, never an assumption. |

### 4.2 Memory

| Approach | Retained cost | Bound |
|---|---|---|
| **A** | One snapshot per entry. | `entries × snapshotRetention(shape)`. At the primary workload this is **≈41 MB → ≈71 MB for a 200-entry window** on sparse prose, and **≈3.5 GB** on the run/mark-heavy 6 003-node shape (§7). Unbounded in practice. |
| **B** | One small record per entry. | `entries × inversePayload`, roughly **0.2–0.5 KB per keystroke** — the cheapest option by a wide margin. |
| **C** | Entries plus a bounded number of checkpoints. | `entries × inversePayload + checkpointNodeBudget × ≈2.9 KB/node`. At the reviewed defaults in §6.4 the expected cost at the primary workload is **≈0.1 MB of entries + ≈0.8–1.4 MB of checkpoints** on sparse prose, and **≈0.1–1 MB of entries + ≈35 MB of checkpoints** on the run-heavy shape — bounded, disclosed, and governed by allowances rather than by hope. The formal worst case is larger, and §7.3 states which allowance a host tightens to bound it. |

### 4.3 Why the inverse-only approach cannot be certified (the decisive section)

Each item below is a property of the **accepted** contracts, not a prediction.

1. **Byte-exactness of an inverse is not specified anywhere.** ADR-011 defines what a transaction does and what it
   publishes. It does not define an inverse, and it does not promise that applying a compensating command reproduces the
   origin serialization. The accepted run and mark behaviour makes this concrete: marks **append**, and a merge **does not
   blend runs** (recorded in the Amendment A4 workstream). A `setMarks` inverse that removes the marks it added can leave
   run boundaries the origin document did not have — a document that reads the same and serializes differently. Under
   AD-10 determinism, "serializes differently" is a different document.
2. **`mergeBlocks` inverse needs an id the engine will not invent.** H-C05: `splitBlock` requires a caller-authored
   `newId`. Undoing a merge means re-creating the retired paragraph, so the retired paragraph's authored id must be
   retained in the entry. That is fixable, but it is the first place where an "inverse" stops being a command and starts
   being a record the history layer must own, validate and bound.
3. **`setMarks` / `clearMarks` inverses need prior mark state per affected run**, and the affected set is bounded by
   `maxAffectedOccurrences` (ceiling 65 536). A mark-heavy selection can therefore produce an inverse record whose
   payload is proportional to the *document*, not to the gesture — reintroducing the cost B exists to avoid, in a
   dimension nobody budgeted for.
4. **Some content has no inverse at all.** H-C06: atomic and opaque inline occurrences exist in the model and cannot be
   produced by any of the seven commands. A deletion spanning one cannot be undone by command.
5. **And even a correct inverse can refuse.** H-C03 plus H-C09: an undo executed as a transaction re-pays the whole-document
   acquisition cost and re-enters every allowance. A refusal mid-undo is a legal outcome of the accepted contract — and
   under H-C03 the correct response is "nothing changed", which is a *correct* undo that still failed the user's intent.

Point 5 settles it. Approach B does not merely risk a slightly different document; it makes undo **conditional on
budget**, and it buys no time in exchange, because an undo executed as a transaction costs what a keystroke costs
(**13.1 ms** of P-3 at the largest measured shape, before the projection rebuild).

### 4.4 Selection and caret restoration

| Approach | Restoration quality |
|---|---|
| **A** | Exact **only if** the entry retains the selection; a snapshot adoption gives no position by itself, so the selection must be stored alongside it. Otherwise the caret must be re-derived. |
| **B** | Depends on mapping the selection backwards through the inverse, which inherits every gap in §4.3. A selection mapped through a run-boundary change can land on a position that no longer exists in the restored shape. |
| **C** | **Exact.** Each entry — transaction or checkpoint — carries the session's logical selection as an owned record captured at acceptance. Undo adopts the entry's own selection record; no backward mapping through an inverse is required. Positions are validated against the restored snapshot before the projection is rebuilt, and a selection that fails validation is a refusal, not a guess. |

This is the dimension the product owner will notice first: an undo that restores the text but drops the caret to the
document start, or loses a selection the user had, is experienced as a bug even when the document is correct.

### 4.5 Implementation complexity

| Approach | Complexity |
|---|---|
| **A** | **Lowest.** Retain, index, move a cursor. No derivation, no certification, no escalation. |
| **B** | **Medium, and the complexity is in the wrong place.** Inverse derivation per command kind, inverse validation, inverse budgeting, plus undo-failure handling the product has no honest answer for. |
| **C** | **Highest of the three, but the complexity is bounded and testable.** One derivation routine, one certification predicate, one escalation rule, one chain bound. The certification predicate is the risky part, and it is deliberately conservative: **when in doubt, escalate**, which turns a correctness question into a memory question the allowances already govern. |

C is more code than A and B. It is worth it because the extra code is the code that makes undo *provably* do the right
thing, and because the fallback path (escalate to a checkpoint) is Approach A — so C's worst case is A's behaviour, and
A's worst case is never C's.

### 4.6 Future extensibility

| Approach | Extensibility |
|---|---|
| **A** | Poor. Retention grows with document size, which is exactly the axis WE-M2 and the beyond-50-page objective push. A snapshot-per-entry design has to be replaced, not extended, when documents grow. |
| **B** | Good for collaborative editing and persistent logs — it is the shape a CRDT-style design wants. But it inherits the certification gaps, and WE-M1.6/M2 must not inherit an undo that cannot be trusted. |
| **C** | **Best.** The entry model is transaction-shaped, so it extends to coalescing, persistent logs, collaborative transforms and a bounded on-disk journal by adding record kinds, not by changing the architecture. The checkpoint mechanism is the seam that lets a future incremental engine (TD-42, TD-73) reduce acquisition cost without touching undo semantics. |

## 5. Recommendation

**Adopt Approach C — a hybrid, snapshot-anchored transaction history.**

> **Disposition (revision 1.1):** the review weighed this recommendation and did not adopt it as the first implementation.
> It adopted Approach A under the three bounds of AD-H10 §Amendments, and preserved C as a documented future alternative.
> Read §11 before acting on this section. The three claims below are still the claims the review was asked to weigh.

The justification, stated as the three claims the review is being asked to accept or reject:

1. **Correctness is not a trade-off here, and only A and C provide it.** Undo must restore the exact prior model or refuse
   without effect. B cannot promise the first and can fail the second for budget reasons. Since C's fallback is A, choosing
   C never risks a weaker guarantee than A — only a different cost.
2. **A's cost is unbounded on the axis the product is heading down.** A 200-entry window at the primary workload is
   **41–71 MB** on sparse prose and **≈3.4 GB** on a run/mark-heavy 60 000-character document (§7). No allowance makes that
   acceptable; the honest fix is to stop retaining a whole document per gesture, which is what C does.
3. **C's cost is bounded by reviewed allowances in both dimensions that matter**, and at the primary workload its memory is
   dominated by the cheap record kind. The expensive kind is admitted by a rule, not by default.

The recommendation is deliberately **not** "C with a large checkpoint budget". The default budget is small (§6.4), because
the whole point of the hybrid is that most entries do not need one.

## 6. The recommended architecture in outline

The normative form of this section is `WE-M1.5-HistoryContract.md`; this is the shape, not the rules.

### 6.1 Ownership

One **history** per editor session, created by the session, owned by the session, disposed with it. The engine provides
record types, the certification predicate and the undo/redo primitives; **it does not own a history and holds no history
stack** — that would violate H-C10 and re-open AD-11. A document load establishes a baseline checkpoint; document
replacement retires the history and starts a new one rather than appending a "load" entry.

### 6.2 Two entry kinds

| Kind | Retains | Undo to it | Cost |
|---|---|---|---|
| **Checkpoint entry** | An owned snapshot of the document state at that point, plus the logical selection. | Adopt the snapshot. Cannot refuse on budget grounds; the snapshot is already validated and owned. | `O(1)` restore, `snapshotRetention(shape)` memory. |
| **Transaction entry** | The accepted transaction's forward commands, its published forward mapping, a **certified** inverse record, and the logical selection. | Replay the certified inverse steps against the anchor checkpoint. | `O(chain)` restore, `inversePayload` memory. |

An entry is a transaction entry **only if** the certification predicate passes for it. Otherwise it is a checkpoint
entry. There is no third kind and no "probably inverse" state.

### 6.3 The certification predicate

Conservative by rule: an entry may stay inverse-only only when every one of the following holds, and **any uncertainty
escalates**.

- The transaction's outcome status is `applied` (a `no-change` outcome produces no entry at all — see the contract).
- No command in the transaction touched an atomic or opaque inline occurrence (H-C06).
- Every structural change preserves the identities it must: a merge's retired paragraph id is recorded and re-creatable
  (H-C05).
- The mark changes' prior state is fully captured within the payload allowance — including run boundaries, so the
  restored serialization is byte-identical, not merely equivalent (§4.3 item 1).
- The inverse record's payload is within `maxHistoryInversePayload`.
- The chain from this entry to its anchor checkpoint is within `maxHistoryDerivedChain`.

The predicate is engine-computed and published per transaction alongside the mapping, so the history layer never has to
guess what a transaction did — it consumes a published verdict. This keeps H-C04 intact: no internal replay machinery is
reached into.

### 6.4 Allowances (a new reviewed class, following the `maxPerformanceSamples` precedent)

| Allowance | Default | Ceiling | Rationale |
|---|---|---|---|
| `maxHistoryEntries` | 200 | 1 000 | The same reviewed window the diagnostic ring and the performance inspector use, for the same reason: a long session must keep a bounded recent window, not a per-keystroke record of a 100 000-character session. |
| `maxHistoryInversePayload` | 65 536 | 262 144 | Bounds one entry's retained inverse record in the same units the transaction ceilings use, so a mark-heavy gesture cannot smuggle a document-sized record past the budget (§4.3 item 3). |
| `maxHistoryDerivedChain` | 32 | 256 | Bounds how far an undo may replay before it must be served by a checkpoint, which bounds undo latency independently of document size. |
| `maxHistoryCheckpoints` | 4 | 32 | Bounds the count of retained snapshots. |
| `maxHistoryCheckpointNodes` | 16 384 | 131 072 | **The budget that actually governs memory**, expressed in model nodes because ADR-009 measured retention scaling with node count, not character count. A checkpoint is admitted only while the total retained checkpoint nodes stay within it; when they would not, the oldest checkpoint is retired and the history is **truncated at that point, observably** — undo beyond the truncation refuses with a `history.*` code rather than silently restoring a shallower state. |

A development host may tighten any of these; no host may loosen one. Coalesced typing runs are bounded by the **existing**
`maxCommands` ceiling (4 096) and are not given a new allowance.

## 7. Cost at the primary workload (WP4)

The product owner's primary target is **10–20 US Letter page equivalents, ≈30 000–60 000 characters**, with capability
beyond 50 pages desirable. Those are **planning objectives, not limits and not CI timing assertions** (plan **PF-4**,
finding **F08**: the absence of a timing failure establishes nothing about acceptability). The figures below are the
architecture's cost against those objectives, not a claim that the product is fast or slow.

### 7.1 The two shapes that matter

Retention scales with **structural node count**, not character count, so one character count gives two very different
answers. Both must be quoted with their shape — TD-73's own rule is that neither fixture represents the other.

| Shape | Text characters | Structural model nodes | Canonical bytes |
|---|---|---|---|
| Sparse prose, 30 000 characters | 30 000 | 52 | 33 610 |
| Sparse prose, 60 000 characters | 60 000 | 102 | 67 111 |
| Run/mark-heavy, 60 000 characters (`WE-M1.4-Performance-Baseline.md` "many formatted runs") | ≈60 000 | **6 003** | 111 942 |
| The ADR-009 anchor | — | **12 000** | — |

### 7.2 Retained memory per snapshot

| Basis | Figure | Status |
|---|---|---|
| ADR-009's committed measurement | **≈35 MB** for a **12 000-node** snapshot — **≈2.9 KB per node** | **Measured and committed.** This is the anchor the rest of this section derives from. |
| Derived at 6 003 nodes | **≈17 MB** per snapshot | Derived from the committed per-node factor. A run/mark-heavy 60 000-character document is therefore **~50× the retention of a sparse 60 000-character document**. |
| Derived at 102 nodes | **≈0.3 MB** per snapshot | Derived from the committed per-node factor. |
| Session-local corroboration | **0.205 MB** at 30 000 characters / 52 nodes; **0.357 MB** at 60 000 / 102; **0.602 MB** at 100 960 / 171 | **Measured in this planning session** against the canonical engine artifact (`--expose-gc`, Node v24) with a retention script that is **not committed**. It agrees with the derived figures to within the per-node factor. **WE-M1.5-A must reproduce these with a committed tool before any of them is used as acceptance evidence** — see `WE-M1.5-VerificationPlan.md` V-11. |

### 7.3 What each approach costs at the primary workload

| Approach | 200-entry window at 30 000 characters / 52 nodes | 200-entry window at 60 000 characters / 102 nodes | 200-entry window at the run-heavy 6 003-node shape |
|---|---|---|---|
| **A — snapshot per entry** | **≈41 MB** | **≈71 MB** | **≈3.5 GB** |
| **B — inverse records only** | ≈40–100 KB | ≈40–100 KB | ≈0.2–1 MB, and a mark-heavy gesture can push one entry's payload toward the document's size |
| **C — hybrid, at the §6.4 defaults** | **≈0.1 MB of entries + ≈0.8 MB of checkpoints** | **≈0.1 MB of entries + ≈1.4 MB of checkpoints** | **≈0.1–1 MB of entries + ≈35 MB of checkpoints** (the `maxHistoryCheckpointNodes` budget binds at 16 384 nodes, so only two 6 003-node checkpoints are admitted and the history truncates observably beyond them) |

The formal worst case for C is `maxHistoryEntries × maxHistoryInversePayload + maxHistoryCheckpointNodes × ≈2.9 KB/node`.
It is large, and that is what the allowances are *for*: a development host tightens `maxHistoryInversePayload` to make the
escalation path easy to reach, exactly as it tightens `maxPerformanceSamples` to make the drop path easy to reach. The
figures in the table above are the **expected** cost of ordinary typing at the primary workload, and they are dominated by
the checkpoint term — which is the point of the hybrid: **4 snapshots, not 200.**

### 7.4 Processing cost

| Operation | Cost | Basis |
|---|---|---|
| **Typing a character (forward path)** | Unchanged by this architecture. P-3 median **13.1 ms** and P-5 **15.4 ms** at 100 960 characters / 400 blocks; **1.8 ms** P-7 at 523 characters / 8 blocks. | Committed P.4.3-R1 stage matrix. History adds record construction and, at escalation points, one snapshot acquisition. |
| **Undo to a checkpoint entry** | Snapshot adoption plus the existing projection rebuild. No transaction execution, so **no P-3 cost and no allowance re-entry**. | By construction (H-C02: the snapshot is already validated and owned). |
| **Undo within a certified chain** | ≤ `maxHistoryDerivedChain` (default 32) inverse steps replayed against the anchor, then the same projection rebuild. | Bounded by the allowance, therefore **independent of document length** — the chain bound is what stops undo cost from scaling with the document. |
| **Checkpoint admission** | One snapshot acquisition. Session-local measurement put `createSnapshot` at **0.56 ms** at 30 000 characters and **1.41 ms** at 60 000; the derived cost is proportional to node count. | Session-local, not committed; V-11 applies. At the §6.4 defaults this happens at most 4 times per window, not once per keystroke. |
| **Redo** | Same shape as undo: forward commands re-executed against the anchor, or checkpoint adoption. | By construction. |

**What this architecture does not claim.** It does not reduce TD-73 and it does not touch it. The forward path's cost is
untouched; the *undo* path is made cheaper than a forward keystroke only in the checkpoint case, where no transaction runs.

## 8. Keeping TD-73 resolvable (an explicit design obligation)

TD-73's disposition defers its implementation resolution **until the WE-M1.5 history architecture has been established**.
That makes this checkpoint a dependency, and it means the recommendation must not foreclose the fix. The following are
therefore design obligations of Approach C, not preferences:

1. **History is defined over transaction results and published mappings, not over whole-document copies.** TD-73's fix
   changes how the engine produces a transaction result and how a projection is rebuilt after one. A history built on
   transaction records survives that change; a history built on document copies would have to be replaced by it.
2. **No entry kind may mandate a whole-document copy on the ordinary path.** Checkpoints are admitted by a rule and are
   bounded in count and node budget. If the incremental engine makes snapshot acquisition cheap, the same checkpoint
   mechanism admits *more* checkpoints without any change to undo semantics — the design gets better for free rather than
   needing to be revisited.
3. **The checkpoint seam is where an incremental engine plugs in.** Undo-to-checkpoint is already "adopt a validated
   model and rebuild the projection". Reducing projection cost (TD-73's P-5 term) is an optimization of that seam, and
   Approach C already routes undo through it.
4. **Nothing in the design may derive document state from the DOM** (H-C01). A future incremental projection makes DOM
   state even less trustworthy as a source than it is today, so this constraint is not merely current hygiene.
5. **The node-based checkpoint budget is expressed in the dimension retention scales with**, so a future change to
   representation that reduces per-node retention tightens the budget's effect rather than invalidating it.

**TD-72 and TD-73 are preserved unchanged by this checkpoint.** Neither is closed, re-scoped or reduced, and no
performance optimization is attempted here.

## 9. Open questions this proposal puts to architectural review

These are the questions the review must answer before WE-M1.5-A is authorized. They are deliberately narrow.

| # | Question | This proposal's provisional answer |
|---|---|---|
| **Q-H01** | Is the certification predicate acceptable as an **engine-published verdict**, or must it live in the history layer? | Engine-published, alongside the mapping, so the history layer consumes a verdict rather than re-deriving one (H-C04). |
| **Q-H02** | Is a **node-count** checkpoint budget the right unit, or should it be bytes? | Node count, because ADR-009 measured retention scaling with node count and because the snapshot already knows its node count. Bytes would require an estimate the layer cannot obtain honestly. |
| **Q-H03** | Should undo beyond a truncation point **refuse**, or should the affordance simply disappear? | Refuse with a `history.*` code, and let the affordance report unavailability from the same state — never silently restore a shallower state. |
| **Q-H04** | Is **5 entry kinds of allowance** (the §6.4 set) the right number, or should `maxHistoryCheckpoints` and `maxHistoryCheckpointNodes` collapse into one? | Keep both: count bounds pathological small-document churn, node budget bounds memory. The review may collapse them. |
| **Q-H05** | Does coalescing belong to the **engine** or the **session**? | The session. The engine sees commands; only the session knows that two keystrokes were one gesture. The engine's `maxCommands` ceiling bounds the coalesced run. |
| **Q-H06** | Should a `no-change` transaction produce a history entry? | No. It produces no entry and must not clear redo. See the contract. |
| **Q-H07** | How much of this is testable before any browser exists? | All of the record, certification, escalation, atomicity and retention rules are engine-level and deterministic. `WE-M1.5-VerificationPlan.md` is written so that WE-M1.5-A and -B close without a browser. |
| **Q-H08** | Does any part of this proposal touch the DJSON schema, IME handling or production integration? | No. It is explicitly excluded (§0 and the checkpoint directive), and nothing here requires a schema change. |

## 10. Governance

**This document proposes; it does not accept, authorize or implement.** It allocates no implementation authority and
changes no contract. The normative rules it implies are stated in `WE-M1.5-HistoryContract.md`, which is equally
**proposed**. `adr/ADR-013-HistoryOwnershipUndoRedoAndRetention.md` records the decision in the repository's ADR form
with **Status: proposed**, and is to be amended — not replaced — when the review arrives.

**WE-M1.4-P.4.3 and WE-M1.4-P.4.3-R1 are formally accepted and closed** by `milestones/WE-M1.4-P.4.3-Acceptance.md`
(revision 1.0, 2026-12-26), which closes findings **F01**, **F02** and **F03** and authorizes **WE-M1.5-CP0 at planning
scope only**. **WE-M1.5 implementation checkpoints A–D are defined in `WE-M1.5-ImplementationPlan.md` and are not
authorized by this checkpoint**: the review of this proposal is the gate on authorizing WE-M1.5-A. **WE-M1.6 and M2
remain unauthorized. TD-72 and TD-73 remain open, 🟠 MEDIUM, with their substance unchanged; TD-74 is registered as
deferred technical debt in `WE-TECHNICAL-DEBT.md` §49 and is not resolved here.**

## 11. Amendment — how the WE-M1.5-A review changed this proposal

**Revision 1.1, 2026-12-26, on the WE-M1.5-A directive received against head `390158691f22ae4197310f85dd4efe06a47f04d2`
with authorization approved for implementation.** §§0–10 are left exactly as proposed, because the comparison is the
evidence and evidence is not rewritten when a decision changes. This section records what the review decided and how
each part of the proposal should now be read.

### 11.1 The decision

The review adopted **Approach A — bounded immutable snapshot history — as the initial WE-M1.5 implementation**, and
preserved **Approach C — the hybrid — as a documented future alternative** rather than as the next checkpoint. The
reasoning is not a rejection of §5's argument. It is an ordering argument: the hybrid's economy is entirely a property of
a certification predicate that did not yet exist, had not been written, and had not been falsified, whereas the snapshot
design's correctness follows from accepted ADR-009 snapshot ownership and needs no new proof. Building A first also
produces the measurement C needs in order to be worth building.

### 11.2 How §§3–5 should now be read

The comparison and the decisive §4.3 argument (why an inverse-only design cannot be certified) stand unchanged and are
still the reason B is not on any path. §5's recommendation should be read as **the recommendation the review was asked
to weigh**, and claim 2 — that A's cost is unbounded — is now the risk the review **accepted under a bound** instead of
avoided. The bound is the node allowance, and §11.3 below is the measurement that shows what accepting it actually costs.

### 11.3 The measured cost at the primary workload

`tools/measure-m1-5-snapshot-retention.mjs` (committed at WE-M1.5-A) measures one history over 50 accepted typing
transactions against each of the four shapes the review named. The figures are the history layer's own published
accounting, not heap measurements.

| Shape | canonical bytes | structural nodes | undo groups kept at the defaults | retained payload | binding allowance |
|---|---|---|---|---|---|
| 30 000 sparse prose | 41 926 | 336 | 50 | 2 097 525 B (50.0×) | group allowance (50) |
| 30 000 formatted prose | 69 155 | 1 388 | 23 | 1 591 439 B (23.0×) | node allowance |
| 60 000 sparse prose | 83 843 | 670 | 48 | 4 025 688 B (48.0×) | node allowance |
| 60 000 formatted prose | 137 852 | 2 765 | 11 | 1 516 856 B (11.0×) | node allowance |

Three findings follow, and they are the substance the review asked for:

1. **The node allowance binds, not the payload allowance, and not the group count.** A 60 000-character heavily
   formatted document has 2 765 structural nodes, so 32 768 retained nodes is only **11** undo groups — where the 8 MiB
   payload budget would have allowed roughly 61 and the group allowance 50. The review's §7 prediction that a 200-entry
   window on run/mark-heavy content is unaffordable is confirmed; the adopted answer is that the allowance cuts the
   **undo window** on exactly that content. That is the honest price of choosing A first: on heavily formatted documents
   the user can undo about a dozen gestures, not fifty.
2. **Grouping is a memory control, not only a UX boundary.** The same 50 transactions coalesced into one typing group
   retain **one** unique snapshot and cost **1.00×** the document rather than 50×. A group exposes only two reachable
   states — undo reaches its before boundary, redo its after boundary — so the intermediate states inside a group are
   released as the group grows. This is the largest single lever in the whole design, and it is available at WE-M1.5-A.
3. **The heap rows price TD-73, not history.** Over the same 50 transactions the process `heapUsed` delta is 71 MB /
   111 MB / 141 MB / 278 MB across the four shapes, while the history accounting retains at most 50 snapshots. The
   difference is the cost of **publishing a whole new snapshot per transaction** — TD-73 — and it is now measured in the
   shape a future incremental or hybrid engine has to improve on. TD-73 is **not** resolved at WE-M1.5-A.

### 11.4 Dispositions of the §9 open questions

| Question | Disposition at WE-M1.5-A |
|---|---|
| **Q-H01** (where the certification verdict lives) | Not reached. The verdict has no consumer until the hybrid path exists, so it is deferred with its consumer (AD-H04 deferred, not withdrawn). |
| **Q-H02** (nodes or bytes) | **Both**, as whole-history bounds: `maxHistoryRetainedNodes` and `maxHistoryRetainedPayloadBytes`. The measurement above is what showed a byte bound alone is not sufficient on formatted content. |
| **Q-H03** (refuse or disappear past a truncation) | Refuse, as proposed. Implemented as three distinguishable states: an empty branch, a shortened branch, and a severed anchor. |
| **Q-H04** (five allowances or fewer) | **Collapsed to three** — groups, nodes, payload. The inverse-payload and derived-chain allowances belong to the hybrid path and are not introduced; the two checkpoint allowances are superseded by the whole-history bounds. |
| **Q-H05** (engine or session coalescing) | The session, as proposed. The engine supplies a bounded, deterministic **policy** the session applies; it reads no clock of its own. |
| **Q-H06** (does `no-change` produce an entry) | No, and it must not clear redo — as proposed, and now covered by an engine-level test. |
| **Q-H07** (how much is testable without a browser) | All of it at A: the twelve properties in `WE-M1.5-VerificationPlan.md` §4 are engine-level and deterministic, and 80 tests close them. |
| **Q-H08** (schema, IME, production integration) | No, as proposed. |

### 11.5 Governance of this amendment

This section amends the proposal; it does not accept it. `adr/ADR-013` §Amendments carries the normative form of the
same decision (AD-H03 amended, AD-H04 deferred, AD-H10 amended). The delivered implementation and its evidence are
recorded in `milestones/WE-M1.5-A-Completion.md`. **TD-72, TD-73 and TD-74 remain open and unchanged.**

## 12. Reconciliation — what WE-M1.5-A-R1 changes about the architecture

**Revision 1.2, 2026-12-27, on the WE-M1.5-A-R1 directive received against the WE-M1.5-A delivery with authorization
authorized.** §§0–11 stand unchanged, including the comparison in §§3–5 and its conclusion. The correction is not a
re-decision: bounded immutable snapshot history remains the initial implementation, the hybrid remains a documented
future alternative, and none of the cost analysis below is retracted. What the correction establishes is that three of
this document's claims were properties of a *well-behaved caller* rather than of the design, and they are now enforced
at the boundary.

| Claim in §§0–11 | How WE-M1.5-A-R1 puts it in force |
|---|---|
| "Snapshots are reused, not copied, and a shared adjacent snapshot is charged once." | Extended to the **active** snapshot: it is charged when a retained group's boundary names it, and charged not at all when nothing retained refers to it. This is what keeps the node and payload bounds from acting as a hidden document size limit. |
| "Limits retire the oldest entries and report the truncation; they never veto a forward edit." | Now true on **every** operation, including undo and redo and branch replacement, and reported for the state each operation leaves behind. A retained snapshot that cannot be measured is reported in `unmeasurableSnapshots` and leaves the history over budget rather than counting as free. |
| "Restoration is ownership-safe and rejects stale identity claims." | Strengthened: every successful restoration **mints a fresh active snapshot identity**, so an activation record separates the state reproduced (`stateId`) from the state held (`snapshotId`); historical snapshots are never mutated; stored selections are re-qualified against the fresh snapshot by container coordinate and proved before publication. No position mapping is fabricated, as §5 required. |
| "An entry records the session's logical selection where it held one." | Now admitted rather than accepted: a selection that does not resolve against the snapshot it is claimed to belong to is refused **at record time**, reported per side as `stored` / `absent` / `rejected`, and never stored — so invalid metadata cannot poison the chain or desynchronise it from the edit that was accepted. |
| "Grouping is the session's decision; the engine supplies a bounded policy." | The **boundary** is now an operation the session can call: `closeGroup()` changes no document and records no entry, and removes a group whose before and after states are canonically equal. An undo or redo that would reproduce text the session already holds reports `no-change` instead of claiming a restoration. |

### 12.1 What this does for the hybrid comparison

Nothing in §§3–5 is weakened, and the hybrid's case is unchanged: its economy still depends on a certification predicate
that has not been written, measured or falsified. The correction does make one cost figure in this document more honest
rather than less: because every restoration now publishes a fresh snapshot, the cost of *walking* history rises slightly,
and `verification/WE-M1.5-A-R1/snapshot-retention-r1.md` prices it (the retained charge is unchanged across 20 restorations;
the live-but-unretained work is what grows). A future hybrid or incremental design would reduce the **retained** figures
above, which is exactly the shape TD-73 has to improve — and remains unresolved.

### 12.2 Governance of this reconciliation

This section reconciles the proposal with the delivered correction; it accepts nothing. `adr/ADR-013` Amendment 2 carries
the normative form of the same decision, and `milestones/WE-M1.5-A-R1-Completion.md` records the delivered surface.
**TD-72, TD-73 and TD-74 remain open and unchanged.**
