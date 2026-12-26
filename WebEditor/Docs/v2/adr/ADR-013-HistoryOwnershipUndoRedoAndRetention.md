# ADR-013 — History ownership, undo/redo semantics and bounded retention

**Status:** **proposed.** Delivered by WE-M1.5-CP0 for architectural review. This ADR records the decision the
repository would adopt if the review accepts it; it is **not accepted**, and it authorizes no implementation. Where the
review amends it, the amendment is recorded in an amendments section — the ADR is amended, not replaced, following
ADR-011's and ADR-012's precedent.
**Date:** 2026-12-26
**Supersedes:** nothing. It **fills the boundary ADR-011 AD-11 left open** and consumes ADR-009's snapshot ownership,
ADR-010's positions and selections, ADR-011's transaction and mapping semantics and ADR-012's AD-P01/AD-P07 unchanged.
**Authority:** the accepted WE-M1.4 foundation at head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`; the accepted Playground
foundation through **WE-M1.4-P.4.3** and **WE-M1.4-P.4.3-R1**, formally accepted at
`milestones/WE-M1.4-P.4.3-Acceptance.md`. Companion documents: `milestones/WE-M1.5-Architecture.md` (the comparison and
the cost model), `milestones/WE-M1.5-HistoryContract.md` (the normative rules H-00…H-59).

## Context

WE-M1.4 published mutation with no memory of itself. `applyTransaction` is pure: it returns a fresh owned result snapshot
and a published forward mapping, and refuses atomically on any budget or precondition failure. **AD-11** states that no
history stack, undo/redo command, inverse transaction, persistent command log, replay service, persistent transaction id or
history coalescing exists, and that **WE-M1.5 defines those against this foundation**. The engine carries a `DEFERRED`
placeholder at `src/history/index.ts` naming this milestone and describing it as *"Undo and redo over transaction
records."*

Three accepted measurements decide the shape of any honest answer:

- **ADR-009 measured ≈35 MB retained for a 12 000-node snapshot** — roughly **2.9 KB per structural model node**. Snapshot
  retention scales with **node count**, not character count, so a run/mark-heavy 60 000-character document (6 003 nodes in
  the accepted performance baseline) costs about **17 MB** per snapshot while a sparse 60 000-character document (102 nodes)
  costs about **0.3 MB**.
- **TD-42 and the P.4.3-R1 stage matrix** show a transaction pays whole-document acquisition: P-3 median **13.1 ms** at
  100 960 characters across 400 blocks, against **0.7 ms** at 523 characters.
- The accepted contracts **do not define an inverse**, do not promise byte-identical compensating restoration, and do not
  promise that executing one will succeed. Marks append, a merge does not blend runs, `splitBlock` requires a caller-authored
  id the engine will not invent, and the model can contain atomic or opaque inline occurrences no command can create.

The product owner's primary workload is **10–20 US Letter page equivalents, ≈30 000–60 000 characters**, with capability
beyond 50 pages desirable. A 200-entry snapshot-per-keystroke history costs **≈41–71 MB** on sparse prose at that size and
**≈3.5 GB** on the run/mark-heavy shape. A pure inverse-record history costs tens of kilobytes and cannot promise the
restore.

## Decision

### AD-H01 — The canonical model remains the only document source for history

No history record may be created from, corrected by, or validated against DOM inspection, `innerHTML`, native selection
ranges, rendered geometry or the projection's current state. Undo restores the canonical model and *then* rebuilds the
projection. **This is AD-P01 restated for a new capability, not an extension of it**: WE-M1.5 does not give the projection
a second, authoritative role.

### AD-H02 — One history per editor session, owned by that session

The session creates the history when it establishes an editable document and disposes it with the session. The engine
exports record types, the certification verdict and the undo/redo primitives, and **retains no stack, no buffer and no
session knowledge**. Ownership is proved on every operation; a foreign session refuses `history.sessionMismatch` and a
foreign snapshot refuses the accepted `validation.snapshotUnowned`. AD-11's boundary is kept, not widened.

### AD-H03 — Hybrid snapshot-anchored transaction history

Two entry kinds, and only two. A **checkpoint entry** retains an owned snapshot plus the logical selection; undo to it is
a snapshot adoption that cannot refuse on budget grounds. A **transaction entry** retains the forward commands, the
published forward mapping, a **certified** inverse record and the logical selection; undo to it replays the certified
inverse against the entry's anchor checkpoint. An entry is a transaction entry **only if** the certification verdict is
positive and the chain stays within the reviewed bound; otherwise it escalates to a checkpoint entry.

The three candidates were compared in `milestones/WE-M1.5-Architecture.md` §3–§5. Full snapshot history is exact and
unbounded; forward-plus-inverse history is cheap and cannot be certified; the hybrid is exact **by construction** and
bounded **by allowance**, and its fallback path is the snapshot design — so its worst case is the exact design's behaviour,
and the exact design's worst case is never its own.

### AD-H04 — The certification verdict is engine-published and conservative by rule

The engine publishes, per transaction, whether a retained inverse record is guaranteed to restore the origin model
**byte-identically**, together with that record when the answer is yes. The verdict is negative when the transaction
touched an atomic or opaque inline occurrence; when a structural change retired an identity that cannot be re-created
within the payload bound; when the prior mark and run state cannot be captured within the bound; or when byte-identity
cannot be proved. **Uncertainty is a negative verdict.** The history layer consumes the verdict and never derives one, so
ADR-011's rule that the internal replay machinery is not public surface stays intact.

### AD-H05 — Undo and redo return the accepted transaction result shape

Statuses `applied`, `no-change` and `refused`; a published mapping; no new outcome shape. The refusal vocabulary is
extended by `history.*` codes only: `history.noUndo`, `history.retired`, `history.anchorUnavailable`,
`history.selectionInvalid`, `history.disposed`, `history.sessionMismatch`, `history.envelopeInvalid`, `history.noRedo`.
`history.retired` (the beginning was trimmed) is deliberately distinct from `history.noUndo` (there is a beginning and the
user is at it), because the product treats them differently.

### AD-H06 — Undo and redo are atomic

If any part of an undo or redo fails, the session's document, selection, projection, cursor, entry sequence and diagnostics
are exactly as they were. The mechanism is ADR-011's accepted transaction atomicity, not a new one: a chain replay runs as
one transaction, and a checkpoint adoption is a single reference swap performed **after** the restored model and its
selection have both been validated. A failure never corrupts the history and never leaves a restored model paired with a
stale selection.

### AD-H07 — Entries record gestures, and the session decides grouping

The session owns coalescing: continuous `insertText` at the caret, and continuous `deleteSelection` at the caret, form one
group producing one entry. **Formatting, paste, block split and block merge each close any open group and produce their
own entry.** Navigation, selection change and caret placement produce no entry and close any open group. A multi-command
transaction is one entry. Coalesced runs are bounded by the **existing** `maxCommands` ceiling (4 096); no new allowance
covers them.

### AD-H08 — Selection is stored, not reconstructed

Every entry carries the session's logical selection as an owned frozen record captured at acceptance. Undo restores
**that entry's own selection**; it does not map a selection backwards through an inverse. The restored selection is
validated against the restored model before the projection is rebuilt, and a selection that fails validation is a
`history.selectionInvalid` refusal — never a relocation, a clamp, a collapse of a range into a caret, or a caret at
document start. Native browser selection is a consequence of restoration, never an input to it.

### AD-H09 — Redo invalidation follows the standard branch rule

A new **accepted, document-changing** edit at a cursor that is not at the newest entry retires the redo side, releasing its
records and any snapshots they retained. A refused transaction, a `no-change` transaction, a navigation and a selection
change do **not** discard redo. Undo of a coalesced run whose net effect was zero is a legal `no-change` outcome and does
not move the cursor.

### AD-H10 — Retention is a new reviewed allowance class, bounded in two dimensions

| Allowance | Default | Ceiling |
|---|---|---|
| `maxHistoryEntries` | 200 | 1 000 |
| `maxHistoryInversePayload` | 65 536 | 262 144 |
| `maxHistoryDerivedChain` | 32 | 256 |
| `maxHistoryCheckpoints` | 4 | 32 |
| `maxHistoryCheckpointNodes` | 16 384 | 131 072 |

The **node budget is the governing bound**, because ADR-009 measured retention scaling with model node count. A
development host may tighten any allowance; no host may loosen one. Eviction is oldest-first and **observable**: when
retiring an entry would orphan entries whose anchor no longer exists, those are retired too and the history truncates.
Undo beyond a truncation refuses `history.retired`; it never silently restores a shallower state. **A history budget never
refuses the user's forward edit** — the document change is always kept, and only the memory of it is limited.

### AD-H11 — Loading, replacement, export and disposal

A document load establishes a baseline checkpoint and an empty entry sequence. A document **replacement retires the
history and starts a new one**; a replacement is never an undoable entry, because undoing it would restore a document the
session no longer owns. Export reads the current model and records nothing. Disposal releases every entry, checkpoint and
selection, is terminal and idempotent, and afterwards the history retains nothing and refuses `history.disposed`.

### AD-H12 — Sessions are independent, and history never crosses a session boundary

Two sessions on one page own separate histories with separate allowances, budgets, cursors and disposals. Nothing is
shared: no module-level stack, no shared entry array, no shared checkpoint pool. Snapshot independence (ADR-009's owned
deep copies) means one session's checkpoint is not a window into another's model. Transferring a document between sessions
is a load (AD-H11), never a history operation.

### AD-H13 — What this decision deliberately does not decide

Persistent history, on-disk journals, history across reloads, collaborative or concurrent history, CRDT-style transforms
and merge of divergent histories, undo of paragraph alignment authoring (deferred to M2), and any production integration.
**TD-73's resolution is not decided here and must not be obstructed by it**: history is defined over transaction results
and published mappings, no entry kind mandates a whole-document copy on the ordinary path, and the checkpoint seam is
where a future incremental engine would reduce cost. **TD-72, TD-73 and TD-74 remain open and unchanged.**

## Consequences

**For the product.** One undo press returns one gesture, restores the exact prior document and the exact caret or selection
the user had, or does nothing at all and says so. A long session's memory is bounded and inspectable rather than
proportional to how long the user has been typing.

**For the codebase.** A new engine layer at `src/history/` replacing the `DEFERRED` stub; a published certification verdict
alongside the existing mapping; five new allowances in the reviewed inventory; session integration in the browser layer;
Playground affordance and diagnostics. The accepted WE-M1.4 and WE-M1.4-P suites must pass **unmodified** at every
checkpoint.

**For the accepted contracts.** None of them changes. AD-11 is filled rather than revised; AD-P01 and AD-P07 are obeyed
rather than widened; the command vocabulary, the mapping semantics and the snapshot ownership rules are consumed exactly as
published.

**The risk this decision accepts.** The certification predicate may be **too conservative**, in which case most entries
escalate and the hybrid degenerates into snapshot-per-entry — exact, and expensive. That risk is measured rather than
assumed: `WE-M1.5-VerificationPlan.md` **V-B-06** requires the entry-kind mix to be reported, and **V-B-07** requires the
retention figure at the primary workload in both shapes. A bad mix is a finding for **WE-M1.5-R1**, not something to
smooth over.

**The risk this decision refuses to accept.** An undo that restores a *semantically equivalent* document, an undo that
relocates the caret, an undo that can fail because of a budget, or a history that grows with the length of the session.

## Amendments

**None.** This ADR is proposed at revision 1.0 by WE-M1.5-CP0 and is awaiting architectural review.
