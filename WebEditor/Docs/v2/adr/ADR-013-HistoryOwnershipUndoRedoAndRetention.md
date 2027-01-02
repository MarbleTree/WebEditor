# ADR-013 — History ownership, undo/redo semantics and bounded retention

**Status:** **adopted at revision 1.3.** Revision 1.0 was delivered by WE-M1.5-CP0 as a proposed document awaiting
architectural review; the review approved the ownership, semantics and bounded-retention decisions, amended the entry
architecture and the allowance inventory, and authorized **WE-M1.5-A** for implementation. **WE-M1.5-A's own delivery is
separately submitted for architectural review**, so implementation completion and formal milestone acceptance remain
distinct; that review in turn authorized **WE-M1.5-A-R1**, whose corrections are recorded as Amendment 2 and whose final
targeted closure (C01–C04) is recorded as Amendment 3. Where a review amends this ADR, the amendment is recorded in the
amendments section — the ADR is amended, not replaced, following ADR-011's and ADR-012's precedent.
**Date:** 2026-12-28
**Revision:** 1.3 (1.0 was proposed by WE-M1.5-CP0; 1.1 records the WE-M1.5-A review's amendment of AD-H03 and AD-H10,
the deferral of AD-H04, and findings F01–F06, in §Amendments; 1.2 records the WE-M1.5-A-R1 review's amendment of AD-H10
and AD-H06 and its new rules on activation identity, admission and explicit group closure; 1.3 records the WE-M1.5-A-R1
final targeted closure's mandatory activation guard, deep selection ownership, constraint inheritance on restoration and
universal zero-net group finalisation)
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

### Amendment 1 — WE-M1.5-A: bounded immutable snapshot history is the initial implementation

**Date:** 2026-12-26 · **Revision:** 1.1 · **Authority:** the WE-M1.5-A directive, received against the committed CP0
head `390158691f22ae4197310f85dd4efe06a47f04d2` with authorization **approved for implementation**.

**What the review decided.** The comparison in `milestones/WE-M1.5-Architecture.md` §3–§5 stands, and so does its
reasoning: the hybrid's worst case is the exact design's behaviour, and the exact design's worst case is never its own.
The review nevertheless did **not** adopt the hybrid as the first thing to build. It adopted the exact design —
**bounded immutable snapshot history** — as the initial WE-M1.5 implementation, on the ground that the hybrid's
economy depends entirely on a certification predicate that had not yet been written, measured or falsified, while the
snapshot design's correctness is a property of the accepted ADR-009 snapshot ownership and needs no new proof. Building
the exact design first also produces the measurement that the hybrid needs in order to be worth building at all.

**AD-H03 — amended.** The two-entry-kind design is not the initial implementation. What WE-M1.5-A retains instead is
one entry kind: a record naming the **before** and **after** engine-owned snapshots of one accepted transaction, plus the
**before** and **after** logical selections where the session held them. Undo restores the before state, redo restores
the after state. The snapshots are the engine's own published snapshots and are **reused, not copied**, to make a record;
a snapshot shared by two adjacent boundaries is charged **once**. The hybrid is preserved as a **documented future
alternative** — `milestones/WE-M1.5-Architecture.md` §3.3 and §6 remain the record of what would be built and why — and
is not implemented in parallel: no inverse record, no certification verdict, no replay chain and no checkpoint escalation
exists at WE-M1.5-A, and none is added to the public surface.

**AD-H04 — deferred, not withdrawn.** The certification verdict is not published at WE-M1.5-A, because nothing consumes
it until the hybrid path exists. The decision is kept in force for that future path and is explicitly **not** disproved:
the reason it is deferred is that its consumer is deferred.

**AD-H10 — amended.** The five-allowance inventory is replaced, for the initial implementation, by three named
resource allowances applied across the undo branch, the redo branch and any retained pending group, counting unique
snapshots:

| Allowance | Default | Ceiling |
|---|---|---|
| `maxHistoryUndoGroups` | 50 | 200 |
| `maxHistoryRetainedNodes` | 32 768 | 131 072 |
| `maxHistoryRetainedPayloadBytes` | 8 MiB | 32 MiB |

`maxHistoryInversePayload` and `maxHistoryDerivedChain` belong to the hybrid path and are **not introduced** at WE-M1.5-A;
`maxHistoryCheckpoints` and `maxHistoryCheckpointNodes` are superseded by the two whole-history bounds above. The
governing-bound rule survives in a new form: at the primary workload the **node** allowance binds first (see
`milestones/WE-M1.5-A-Completion.md` §7), which is the opposite of what §7 of the architecture document predicted for
the hybrid. These are **deterministic resource limits on the history layer's own published accounting**, not guarantees
of JavaScript heap consumption, and the amendment says so rather than implying otherwise. When a limit is reached the
oldest entries are retired, unreachable snapshots are released, and the truncation is reported; an otherwise valid
**forward** edit is never refused because retention is unavailable, and no artificial document size limit is introduced.

**Unchanged by this amendment.** AD-H01 (the canonical model is the only document source), AD-H02 (one history per
session, owned by it, no engine singleton), AD-H05, AD-H06 (atomicity), AD-H07 (entries record gestures; the session
decides grouping), AD-H08 (selection is stored, not reconstructed), AD-H09 (redo invalidation), AD-H11 (load, replace,
export, dispose), AD-H12 (session independence) and AD-H13 (what is not decided) stand exactly as written. AD-H02 is
now **enforced structurally** rather than by convention: a history is an explicitly owned instance created through
`createHistory`, and a stale activation claim is refused instead of being served.

**Findings F01–F06.** The review's findings are incorporated as follows. The review's own wording is not reproduced in
this repository, so each finding below is stated as the requirement delta it imposes on the CP0 proposal, and is labelled
as such wherever it is cited.

| Finding | Requirement delta |
|---|---|
| **F01** | The initial implementation is bounded immutable snapshot history; the hybrid is a documented alternative, and its machinery is not built at A. |
| **F02** | An entry is before/after snapshots plus before/after logical selections, reusing engine-owned snapshots and charging a shared adjacent snapshot once. |
| **F03** | History is an explicitly owned instance — no global stack, no engine singleton — with an ownership-safe restoration seam that mints a fresh activation and rejects stale identity claims rather than serving them. |
| **F04** | The allowance inventory is the three named bounds above, applied across undo, redo and the pending group; limits retire and report, they never veto a forward edit, and no document size limit is introduced. |
| **F05** | Grouping is a bounded policy with an inactivity interval and a maximum group length, testable deterministically because the elapsed interval is supplied by the caller and the engine reads no clock; browser grouping is defined but not implemented at A. |
| **F06** | Verification is twelve deterministic engine-level properties plus reproducible memory measurements at 30 000 and 60 000 characters in both the sparse and the heavily formatted shape. |

**What the amendment does not decide.** TD-73 remains open and unresolved at WE-M1.5-A. The amendment keeps it resolvable
rather than obstructing it: history is defined over **transaction results and published mappings**, an entry names
snapshots rather than mandating a copy, and the seam where a future incremental or hybrid engine would reduce cost is
exactly the seam the committed measurement now prices (`tools/measure-m1-5-snapshot-retention.mjs`). **TD-72, TD-73 and
TD-74 remain open and unchanged.**

### Amendment 2 — WE-M1.5-A-R1: the retention invariant, activation identity and admission are closed

**Date:** 2026-12-27 · **Revision:** 1.2 · **Authority:** the WE-M1.5-A-R1 directive, received against the WE-M1.5-A
delivery with authorization **authorized** for a targeted correction checkpoint — explicitly *not* a redesign.

**What the review decided.** The Amendment 1 architecture stands: bounded immutable snapshot history, engine-owned
snapshots reused rather than copied, three named allowances, hybrid deferred. What the review found is that the *invariants*
around that architecture were not enforced at the boundaries where a caller can reach them. Four of them were, and are now
part of the contract rather than properties of a well-behaved caller.

**AD-H10 — amended again, on charging rather than on the numbers.** The three allowances and their defaults and ceilings are
unchanged. What changed is *what is in scope for them*:

* All three allowances are enforced across the undo branch, the redo branch **and any retained pending group**, and the
  figure published after every operation is the figure for the state that operation actually leaves behind — not the state
  before it.
* A snapshot is charged **once** however many retained boundaries name it, and that includes the **active** snapshot whenever
  a retained group's boundary refers to it. An active-only document that no retained history refers to is charged **not at
  all**, which is what keeps the allowances from becoming an artificial document size limit (F04's prohibition, restated as
  an accounting rule rather than an intention).
* A retained snapshot whose canonical write is **refused** is counted in `unmeasurableSnapshots` and leaves the history
  over budget. A failed measurement is never treated as zero cost, because a zero-cost reading would let the largest and
  least measurable states pass the budget silently.
* Truncation is observable on every operation that hit it, including the operations that succeeded anyway.

**AD-H06 — amended: restoration is atomic *and* it re-owns.** Undo and redo still refuse atomically with nothing moved.
Amendment 1's restoration seam was additionally found to be insufficient on its own, and the rule is now:

* Every successful undo or redo **publishes a fresh engine-owned snapshot identity**. The historical snapshots are never
  mutated, and their identities and canonical text are exactly what they were before the restoration ran.
* An activation record therefore carries **two identities**: `snapshotId`, the active snapshot the session now holds, and
  `stateId`, the historical state the restoration reproduced. They are deliberately different, and a stale snapshot-qualified
  address against a superseded identity is rejected rather than served.
* Historical selections are **re-qualified against the freshly published snapshot** by container coordinate, and the
  re-qualified selection is proved against that snapshot before it is published. This is coordinate re-qualification, **not**
  a position mapping: no forward or inverse position mapping is fabricated for history restoration, exactly as Amendment 1
  required.
* Published activation records, group records, entries and stored selections are **frozen**, so a caller cannot mutate the
  history chain through a record it was handed.

**A new rule on admission (H-60).** Amendment 1 said selections are stored rather than reconstructed (AD-H08). It did not say
what happens to a selection that is *not* valid. WE-M1.5-A-R1 closes that: a supplied before or after selection is proved
against the snapshot it is claimed to belong to **at record time**, and an invalid one is **never stored** — the entry is
recorded with that side absent, one warning diagnostic is published per rejected side, and the result names each side's
admission as `stored`, `absent` or `rejected`. Absent and invalid are reported **differently**. The forward edit is never
vetoed by an admission failure, and an admission failure never desynchronises the history chain from the edit that was
accepted. The same proof applies to the transaction result itself: its status must be in the accepted vocabulary, its
command count must be consistent with that status, and its mapping must satisfy the existing `isOwnedMapping` ownership
API — so a hand-built or stale transaction result is refused rather than trusted.

**A new rule on group closure (H-61).** Grouping was Amendment 1's caller's decision (AD-H07); the *boundary* was implicit.
There is now an explicit `closeGroup()` operation that mutates no document, records no entry and moves no branch, and that
is the trigger for removing a group whose before and after states are **canonically equal** — undoing such a group could not
have changed the document, so it is not offered. The removal is reported as `zeroNetGroupsRemoved`, separately from
`retiredGroups`, because it is not pressure from a limit. Relatedly, an undo or redo whose target text already equals the
active text reports `no-change` rather than claiming a restoration it did not perform.

**Unchanged by this amendment.** AD-H01, AD-H02, AD-H03 as amended by Amendment 1 (one entry kind, snapshots reused not
copied), AD-H04 (still deferred, still not disproved), AD-H05, AD-H07, AD-H08, AD-H09, AD-H11, AD-H12 and AD-H13 stand as
written. The hybrid remains a documented future alternative and is still not implemented: no inverse record, no
certification verdict, no replay chain and no checkpoint escalation exists at WE-M1.5-A-R1.

**What the amendment does not decide.** TD-73 remains open. The R1 correction *raises* the cost of a restoration, because
each one now publishes a fresh snapshot; the committed R1 measurement prices that explicitly (the restoration scenario shows
the retained charge unchanged across 20 restorations, which is the point: restorations do not accumulate retained state,
they accumulate live-but-unretained state). **TD-72, TD-73 and TD-74 remain open and unchanged.**

### Amendment 3 — WE-M1.5-A-R1 final targeted closure: the guard, the selection, the constraints and the boundary are enforced

**Date:** 2026-12-28 · **Revision:** 1.3 · **Authority:** the WE-M1.5-A-R1 final closure directive, received against the
R1 delivery head `d2dda8ce7c279d0a9a63a1dec289cdfe0e7a0938` and scoped to four corrections inside the same checkpoint.

**What the closure decided.** Amendment 2's architecture stands unchanged. Four of its rules were still enforced only for a
cooperative caller, and the closure makes them properties of the layer. No new decision id is introduced: the closure amends
AD-H06 (atomicity and the guard seam), AD-H08 (selection storage), AD-H09 (branch rule at boundaries) and AD-H10 (retention
accounting at finalisation), and adds H-62…H-65 to the contract.

**The activation guard is now mandatory (H-62).** Amendment 2 required a guard to be *honoured when supplied*; that left
`undo(null)` legal and made cross-session confusion a caller discipline rather than an engine rule. `recordTransaction`,
`undo` and `redo` now each require a guard naming the activation the caller believes is current, evaluated **before** any
transaction is read or any branch is touched. The three failure shapes are reported differently on purpose: a missing, null
or malformed guard is `invalid` with code `history-invalid` (a programming defect, not a session state); a guard this history
issued but the session has superseded is `refused` with code `activation-stale`; a guard issued by another history is
`refused` with code `session-mismatch`. The identity format makes stale and cross-session decidable without consulting any
registry. `activate()` remains the only guard-free seam, because it is the operation that establishes the guard; initialization
through it is unchanged.

**Selection ownership is deep, not shallow (H-63).** Amendment 2 froze the stored selection record, which still left the
caller holding the address inside it. A retained selection is now **rebuilt** through the engine's own address construction
mechanism — qualified address, path array, each path step, offsets and affinity — after the supplied qualifier has been
proved to belong to the snapshot it names. A caller mutating anything it previously supplied cannot corrupt the chain. The
proof is done with the existing ownership probe, so no public snapshot method is added for the history layer's convenience.

**Restoration inherits constraints (H-64).** A restoration now carries the historical target's effective model, wire and
diagnostic allowances into the re-load and into the freshly published snapshot, reusing the engine's existing constraint-
ownership APIs. Restoring a state that was produced under tightened allowances leaves the session bound by those allowances:
a subsequent transaction that exceeds one is refused exactly as it would have been before the restoration. Canonical
equivalence and a fresh snapshot identity are verified inside the same operation, so the constraint inheritance cannot be
achieved by silently relaxing a limit.

**Zero-net finalisation is universal (H-65), superseding part of Amendment 2.** Amendment 2 made `closeGroup()` *the* trigger
for removing a canonically equal group. That left automatic boundaries — a policy break, the inactivity interval, the maximum
group length — able to publish a zero-net group, which an undo could then park in the redo branch and which would consume a
user-visible undo step that undid nothing. Every finalisation now drops such a group: automatic boundaries, explicit closes and
both restoration paths. `no-change` therefore survives as a defensive backstop rather than the primary mechanism, redo
invalidation is preserved when a real forward edit occurs, and a dropped group releases exactly the snapshots it owned — no
other snapshot's charge changes, which the committed measurement confirms.

**Unchanged by this amendment.** AD-H01, AD-H02, AD-H03 as amended by Amendment 1, AD-H04 (still deferred, still not
disproved), AD-H05, AD-H07, AD-H11, AD-H12 and AD-H13 stand as written. The three allowances and their figures are untouched,
as is the charging scope Amendment 2 established. The hybrid remains a documented future alternative and is still not
implemented, and no new module-level export is introduced.

**What the amendment does not decide.** TD-73 remains open; the closure adds canonical printing at group boundaries and at
restoration, which the committed measurement prices rather than hides. **TD-72, TD-73 and TD-74 remain open and unchanged.**

## WE-M1.6 clarification (applied at the CP0 final acceptance, 2026-12-31)

**Applied, not proposed.** The acceptance of WE-M1.6-CP0, WE-M1.6-CP0-R1 and the targeted closure (closure revision
`5d178d985b3e07e0f5bbade5698e38fc126e92f9`, reviewed HEAD `f118173f20e8fd644a3a4a67f2cb7b75c2a6e92d`, Linux CI run **215**
`53211928043`) records the following clarification against this ADR, per **AD-C16-13** and ADR-014 **AD-E11**:

- **Disposal is exactly-once.** Each browser-owned resource — session, selection controller, editing host, formatting and
  clipboard controllers, command target, composition record, observers, listeners, transfer buffers and the per-instance engine
  root claim — is released **once** through a browser-layer release latch, and the root claim is released **in the same commit**
  as an accepted session `dispose()`.
- **A declined disposal is not completed cleanup.** Where the accepted session declines (`dispose()` returning `false` while an
  update is in flight), the result reports `Completed = false` with the outstanding ownership named, and ownership stays explicit.
- **API shape.** `IAsyncDisposable.DisposeAsync()` returns a bare `ValueTask`; the **typed** close result is returned by the
  explicitly named `CloseAsync()`. A `ValueTask<EditorDisposeResult>` overload is **not** adopted.
- **Nothing in the accepted history architecture changes.** Undo/redo grouping, retention allowances, charging scope and the
  accepted availability observer are untouched, and **TD-72, TD-73 and TD-74 remain open and unchanged**.
