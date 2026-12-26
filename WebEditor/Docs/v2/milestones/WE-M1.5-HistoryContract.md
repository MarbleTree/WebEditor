# WE-M1.5 — History, undo and redo: contract

**Status:** **proposed.** This is the normative contract WE-M1.5 is required to satisfy. It is delivered by WE-M1.5-CP0
for architectural review and is **not accepted**; nothing in it is implementation authorization, and no behaviour described
here exists yet. Where this contract consumes an accepted rule it does so unchanged and names it; it amends no accepted
contract.
**Date:** 2026-12-26
**Revision:** 1.0
**Authority:** the accepted WE-M1.4 foundation at head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`. Governing decisions:
`adr/ADR-011` **AD-11** (the boundary this contract fills), `adr/ADR-012` **AD-P01** and **AD-P07**, `adr/ADR-009`
snapshot ownership, `adr/ADR-010` positions and selections, `milestones/WE-M1.4-P-Architecture.md` §3 and §11, and
`milestones/WE-M1.4-P-InteractionContract.md` §6, §7 and §22. The architecture this contract assumes is
`milestones/WE-M1.5-Architecture.md` §6; the two documents are read together, and this one is the one that binds.

## 0. Scope, and the one rule that outranks the rest

This contract defines: history ownership and lifecycle; undo and redo entry semantics; transaction grouping for continuous
typing; the history boundaries of format, paste, split and merge; restoration of logical selection and caret positions;
redo invalidation; refused and no-change handling; undo/redo atomicity; bounded retention and memory policy; document
loading, replacement, export and disposal; and multiple independent sessions.

**H-00 (normative, and the rule every other rule obeys): the DOM is never a document source for history.** No history
record may be created from, corrected by, or validated against DOM inspection, `innerHTML`, native selection ranges,
rendered geometry or the projection's current state. A history entry's content comes from an accepted transaction result
and the session's own logical selection, or it does not exist. Undo restores the canonical model and *then* rebuilds the
projection; it never reads the projection to decide what to restore. This restates **AD-P01** for a new capability rather
than extending it: the projection remains a derived output, and WE-M1.5 does not give it a second, authoritative role.

## 1. History ownership and lifecycle

| # | Rule | Statement |
|---|---|---|
| **H-01** | **One history per editor session, owned by that session.** A session creates its history at the moment it establishes an editable document, and the history's lifetime is exactly the session's. The history is not a global, not a module singleton, and not reachable from the engine. |
| **H-02** | **The engine holds no history.** `applyTransaction` remains pure and stateless with respect to history. The engine exports record types, the certification verdict (§3) and the undo/redo primitives; it retains no stack, no buffer and no session knowledge. This is **AD-11**'s boundary kept intact rather than quietly widened. |
| **H-03** | **Ownership is proved, not assumed.** Every history operation proves that the history belongs to the calling session and that the entry's snapshot is an engine-owned snapshot (H-C02). A history handed to a different session refuses with `history.sessionMismatch`; a foreign snapshot refuses with the accepted `validation.snapshotUnowned`. |
| **H-04** | **Disposal is terminal and idempotent.** `dispose()` releases the history's retained entries and checkpoints, clears them, and marks the history disposed. A disposed history refuses every operation with `history.disposed` and retains nothing. Repeated disposal changes nothing. After disposal, nothing the session held keeps a document copy alive. |
| **H-05** | **A history is created, not inherited.** A new session starts with an empty history plus the baseline checkpoint of the document it loaded. No session can observe, borrow or resume another session's history — see §12. |

## 2. Entry semantics

### 2.1 What an entry is

An entry is a record of an **accepted transaction**, not a record of a keystroke and not a record of a document. Two kinds
exist, and only two:

| Kind | Content | Undo target | Admission rule |
|---|---|---|---|
| **Checkpoint entry** | An engine-owned snapshot of the state *before* the transaction, plus the session's logical selection at acceptance. | Adopt the snapshot. | Admitted when the certification verdict is negative, when the chain bound would be exceeded, at a document-replacement boundary, or as the baseline. |
| **Transaction entry** | The transaction's forward commands, its published forward mapping, its **certified** inverse record, and the session's logical selection at acceptance. | Replay the certified inverse against the entry's anchor. | Admitted only when the certification verdict is positive and the chain stays within `maxHistoryDerivedChain`. |

| # | Rule | Statement |
|---|---|---|
| **H-06** | **An entry is appended only for an accepted transaction that changed the document.** The entry is created after the transaction result is known, from that result. It is never created speculatively and never revised afterwards: entries are frozen. |
| **H-07** | **Undo and redo are cursor operations over an ordered entry sequence.** The cursor sits between entries. Undo moves it one entry back and makes the state that entry describes current; redo moves it one forward. Ordering is structural (position in the sequence), never temporal — **H-C08**: no timestamp or counter participates in ordering or in canonical output. |
| **H-08** | **Undo and redo return the accepted transaction result shape**, with the accepted statuses `applied`, `no-change` and `refused`, plus a published mapping. Callers must not learn a new outcome shape from WE-M1.5. |
| **H-09** | **The result of an undo is a fresh, fully validated, owned snapshot** produced by the same validation path every other model goes through. A checkpoint adoption is exempt from *transaction* validation because the snapshot was validated when it was created — it is not exempt from ownership validation. |
| **H-10** | **Undo and redo publish a projection-invalidating result exactly like a forward transaction does.** The session rebuilds the projection from the restored model and restores the entry's selection. No partial DOM update is permitted. |

### 2.2 Undo and redo outcome rules

| Situation | Outcome | Code |
|---|---|---|
| Cursor is at the newest entry; nothing to undo. | `refused`, no state change. | `history.noUndo` |
| Cursor is at the oldest **retained** entry; nothing older exists. | `refused`, no state change. | `history.noUndo` |
| The state the user would be undoing into was **retired by retention** (§9). | `refused`, no state change. The affordance reports unavailability from the same state. | `history.retired` |
| The chain's anchor checkpoint was retired, so the chain cannot be replayed. | `refused`, no state change. | `history.anchorUnavailable` |
| The entry's selection does not validate against the restored model. | `refused`, no state change. **Never** a caret guess and never a caret at document start. | `history.selectionInvalid` |
| The history or its session is disposed. | `refused`, no state change. | `history.disposed` |
| The history does not belong to the calling session. | `refused`, no state change. | `history.sessionMismatch` |
| The caller's options record is invalid. | `refused`, no state change. | `history.envelopeInvalid` |
| Redo stack is empty (including after invalidation by a new edit). | `refused`, no state change. | `history.noRedo` |
| The restored model is byte-identical to the current model (reachable when a coalesced run's net effect was zero). | `no-change`, cursor does not move, redo stays available. | — |

## 3. The certification verdict (what makes an entry cheap or exact)

| # | Rule | Statement |
|---|---|---|
| **H-11** | The engine publishes, per transaction, a **certification verdict**: whether a retained inverse record for that transaction is guaranteed to restore the origin model **byte-identically**, together with the inverse record itself when the verdict is positive. The history layer consumes the verdict; it never derives one. |
| **H-12** | The verdict is **negative** whenever any of these holds: the transaction touched an atomic or opaque inline occurrence; a structural change retired an identity that cannot be re-created within the payload allowance; the prior mark and run state of the affected runs cannot be captured within `maxHistoryInversePayload`; or the inverse record cannot be proved to restore byte-identical canonical serialization. |
| **H-13** | **Uncertainty is a negative verdict.** The predicate is conservative by rule: an unverifiable case escalates to a checkpoint entry rather than risking an inexact restore. This converts a correctness question into a memory question the allowances in §9 already govern. |
| **H-14** | The verdict and the inverse record are **published records**, subject to the accepted prove-before-read rule (AD-12): proved at runtime, normalized into engine-owned frozen copies, never read from a caller-owned object. The engine's internal replay machinery remains non-public (**H-C04**). |

## 4. Transaction grouping for continuous typing

| # | Rule | Statement |
|---|---|---|
| **H-15** | **Grouping is a session decision, not an engine decision.** The engine sees commands; only the session knows that two keystrokes were one gesture. The session may submit a coalesced run as one transaction, which the accepted `maxCommands` ceiling (**4 096**) bounds. No new allowance is introduced for coalescing. |
| **H-16** | **A coalescing group is open or closed.** While open, a qualifying edit is appended to the group's pending command list and no entry exists yet. On close, the group is submitted as one transaction and produces **exactly one entry**. Undo of that entry returns the document to the state before the **whole** group, in one step. |
| **H-17** | **A group qualifies only for continuous text editing at the same caret.** Specifically: `insertText` following `insertText`, and `deleteSelection` following `deleteSelection`, where the caret is at the boundary the previous command left and no selection was published in between. A backspace-then-type sequence is **two** groups, because the command kind changed. |
| **H-18** | **A group closes on any of the events in §5**, on caret displacement by any means other than the group's own edits (navigation, click, selection change), on a refused or no-change transaction, on session disposal, and when the coalesced command list would exceed `maxCommands`. |
| **H-19** | **A refused transaction does not extend a group and does not close it silently.** The refusal is reported to the caller unchanged; the group's pending list is left as it was, so a later accepted edit is still grouped with the edits before the refusal. |
| **H-20** | **Coalescing must not change what the user sees.** The projection is updated per keystroke as it is today; grouping affects only the entry boundary and therefore only what one undo press returns. |

## 5. History boundaries: format, paste, split and merge

**H-21 (normative): a history boundary is where a gesture's *intent* changes, not where a command happens to end.** The
InteractionContract already publishes what each gesture is; the entry boundary follows it exactly.

| Gesture | Entry boundary | Why |
|---|---|---|
| **Continuous typing** | One entry per coalescing group (§4). | The user's undo unit is "the word I typed", not "the last character". |
| **Formatting (`setMarks` / `clearMarks`)** | **Always closes the open group and produces its own entry.** A format applied to a selection is never grouped with typing, and typing after a format starts a new group. | The intent changed from writing text to styling it. Grouping them would make one undo press remove a mark the user did not intend to remove. |
| **Paste / clipboard insertion** | **Its own entry, and it closes any open group.** A paste is a single `insertText` (or `replaceSelection`) transaction and is one undo unit regardless of size. | The user thinks of a paste as one act. It is also the only way content enters that the session did not type, so it must be independently reversible. |
| **Block split (`splitBlock`)** | **Its own entry, and it closes any open group.** Typing that caused the split is a separate entry from the split itself. | Split changes structure; undo of structure must be independently reachable. The entry must retain the **authored `newId`** the split created (**H-C05**) so undo can retire exactly that block. |
| **Block merge (`mergeBlocks`)** | **Its own entry, and it closes any open group.** The entry retains the **retired paragraph's authored id** so the inverse re-creates that id and not a new one. | See H-C05: an inverse that invents an id produces a different document. |
| **Selection change, navigation, caret move** | **No entry.** These are not mutations (InteractionContract §27.1: navigation is not mutation) and they close an open group. | An entry per arrow key would exhaust the retention window without ever being undoable in a way the user wants. |
| **Refused or no-change transaction** | **No entry** (§8). | — |

| # | Rule | Statement |
|---|---|---|
| **H-22** | **A multi-command transaction is one entry.** WE-M1.4.5 accepted atomic multi-command execution; the entry records the transaction, not its commands. Undo returns the state before all of them. |
| **H-23** | **Boundaries are defined by the session's published intents, which the InteractionContract already enumerates.** WE-M1.5 adds no new gesture and redefines none. Where the InteractionContract says an intent maps to one transaction, this contract says that transaction is one entry. |

## 6. Restoration of logical selection and caret positions

| # | Rule | Statement |
|---|---|---|
| **H-24** | **Every entry carries the session's logical selection as it stood at acceptance** — an owned, frozen pair of container-relative positions with their affinities, in the accepted `ADR-010` form. This is captured from the session, never read back from the DOM (**H-00**). |
| **H-25** | **Undo restores the entry's own selection; it does not map a selection backwards through an inverse.** This is the single most important consequence of the entry model: the caret the user had before the gesture is *stored*, not *reconstructed*, so run-boundary and structural changes cannot move it. |
| **H-26** | **The restored selection is validated against the restored model before the projection is rebuilt.** Positions are resolved through the accepted ownership-checked queries. A selection that does not validate is a `history.selectionInvalid` refusal with no state change — **never** a caret at document start, never a clamped position, never a silent collapse of a selection to a caret. |
| **H-27** | **A caret-only selection restores as a caret; a range restores as a range.** Undo does not convert one into the other. Affinity is preserved exactly as recorded. |
| **H-28** | **After restoration, the session publishes its selection through the same path a forward transaction uses** (InteractionContract §6 post-transaction selection policy). WE-M1.5 does not add a second selection publication path. |
| **H-29** | **Native selection is a consequence, not an input.** The browser's caret and selection are set *from* the restored logical selection during projection restoration, and the accepted readback verification applies. A readback mismatch is reported as it is today; it does not alter what history recorded. |

## 7. Redo invalidation following a new edit

| # | Rule | Statement |
|---|---|---|
| **H-30** | **A new accepted edit at a cursor that is not at the newest entry discards the redo side.** The entries ahead of the cursor are retired, the cursor becomes the newest position, and the new entry is appended. This is the standard branch rule, and it is observable: `history.noRedo` is the code a later redo attempt returns. |
| **H-31** | **Invalidation happens only for an edit that is accepted and changes the document.** A refused or no-change transaction does not discard redo (§8) — the user's failed keystroke must not destroy their ability to redo. |
| **H-32** | **Navigation, selection change and a refused gesture do not discard redo.** Only a document-changing accepted edit does. |
| **H-33** | **Retiring the redo side releases its records**, including any checkpoint snapshots it retained. Redo invalidation is a memory event, not only a logical one: the retired entries' snapshots become unreachable and are not kept "just in case". |
| **H-34** | **Redo re-applies the entry's own forward commands against the current state**, or adopts the entry's checkpoint when the entry is a checkpoint entry. Redo is subject to the same certification, atomicity and refusal rules as undo, and it restores the entry's selection as the *post*-gesture selection. |

## 8. Refused and no-change transaction handling

| # | Rule | Statement |
|---|---|---|
| **H-35** | **A refused transaction produces no entry.** The accepted refusal statuses (`refused`, `invalid`, `mismatch`) and their codes are returned to the caller unchanged. History is not consulted and not modified. |
| **H-36** | **A `no-change` transaction produces no entry and does not discard redo.** The accepted shape carries the origin snapshot identity and `commandsApplied: 0`; WE-M1.5 records nothing from it. A keystroke that changed nothing must not cost the user their undo or redo capability. |
| **H-37** | **A refusal inside an undo or redo operation is a refusal of the whole operation** (§10). It is not a partial restore, and it does not move the cursor. |
| **H-38** | **A refusal caused by retention is a distinct, reportable condition** (`history.retired`) from a refusal caused by there being nothing to undo (`history.noUndo`). The product may show an unavailable affordance for the first and no affordance at all for the second; it must not conflate them. |
| **H-39** | **No history operation may be reported as success when it changed nothing.** `no-change` is a legal undo outcome (§2.2, zero-net coalesced run) and is reported as such; it is never rendered as "undone". |

## 9. Bounded history retention and memory policy

| # | Rule | Statement |
|---|---|---|
| **H-40** | **History retention is a reviewed allowance class**, introduced in `WE-M1.5-Architecture.md` §6.4 and inventoried in §13 below. A development host may tighten any allowance; no host may loosen one. History may not be bounded by a constant buried in a module. |
| **H-41** | **Two dimensions are bounded, because two kinds of record exist.** The entry count is bounded by `maxHistoryEntries`; retained snapshot memory is bounded jointly by `maxHistoryCheckpoints` and `maxHistoryCheckpointNodes`. The node budget is the governing one, because ADR-009 measured snapshot retention scaling with **model node count** (≈35 MB at 12 000 nodes, ≈2.9 KB per node), not with character count. |
| **H-42** | **Eviction is oldest-first and is observable.** When the entry window is exceeded, the oldest entry is retired. When retiring it would leave entries whose anchor no longer exists, those entries are retired too, and the history is **truncated at that point**. Undo beyond the truncation refuses with `history.retired`; it never silently restores a shallower state. |
| **H-43** | **A checkpoint is admitted only while the total retained checkpoint nodes stay within `maxHistoryCheckpointNodes`.** If admitting one would exceed the budget, the oldest checkpoint is retired first. If the budget still cannot admit it — a single document whose node count exceeds the whole budget — the entry cannot be represented at all: the history **truncates at that point**, the entry is not recorded, older entries are retired, and the condition is reported through diagnostics as **checkpoint-infeasible**. **The history never exceeds its budget and never quietly grows.** |
| **H-43b** | **A history budget never refuses the forward transaction.** The document change the user made is always kept; only the history's ability to remember it is limited, and undo beyond the resulting truncation refuses with `history.retired` (Q-N04). |
| **H-44** | **Retained memory is reported, not assumed.** The session's diagnostics expose the history's entry count, checkpoint count, retained checkpoint node total and truncation state, so a long session's memory posture is inspectable the way the diagnostic ring and the performance inspector are. |
| **H-45** | **No history buffer may be inherited by accident** (**AD-P07**). The Playground's history is created by its session, bounded by its own allowances, and is not shared with, aliased to, or resumed from any other structure — including the diagnostic ring, the performance sample window and projection generations. |

## 10. Atomicity of undo and redo failure

| # | Rule | Statement |
|---|---|---|
| **H-46 (normative): undo and redo are all-or-nothing.** If any part of an undo or redo fails — a budget, a validation, an ownership check, a selection check — the session's document, selection, projection, cursor, entry sequence and diagnostics are exactly as they were before the attempt. There is no intermediate state a caller can observe. |
| **H-47** | **The mechanism is the accepted transaction atomicity, not a new one.** A chain replay runs as one transaction; a refusal leaves the origin snapshot identity intact (**H-C03**). A checkpoint adoption is a single reference swap performed after the restored model and its selection have both been validated, so there is no window in which the session holds a restored model and a stale selection. |
| **H-48** | **A failure must not corrupt the history.** A refused undo leaves the entry sequence, the cursor and every retained record intact, so the user can still undo in the other direction. Retention eviction is performed only after an operation is known to have succeeded. |
| **H-49** | **A failure is reported with the accepted status and a `history.*` code**, and the session publishes it through the same envelope a refused transaction uses. WE-M1.5 does not invent a second error channel. |
| **H-50** | **Undo and redo do not re-enter the DOM to check their own work.** Post-conditions are checked against the canonical model and the restored selection. The projection is rebuilt afterwards, and the accepted readback verification applies to the projection only. |

## 11. Document loading, replacement, export and disposal

| # | Rule | Statement |
|---|---|---|
| **H-51** | **Loading a document establishes a baseline checkpoint and an empty entry sequence.** The loaded document is the oldest state the history can reach. There is no undo into a previous document and no undo of the load itself. |
| **H-52** | **Replacing the document retires the history and starts a new one.** The InteractionContract's document-replacement path closes the current history: its entries and checkpoints are released, a new baseline checkpoint is established for the new document, and `history.noUndo` is the state until the first edit. A replacement is never recorded as an undoable entry, because undoing it would mean restoring a document the session no longer owns. |
| **H-53** | **Export does not touch history.** Serialization reads the current canonical model and records nothing. An export cannot fail because of history state, and cannot change it. |
| **H-54** | **Disposal releases everything.** §1 H-04. After `dispose()`, the history holds no entries, no checkpoints and no selections; a disposed session's transaction attempts keep their accepted refusal semantics and record nothing (the P.4.3-R1 F03 lifecycle rule continues to hold). |
| **H-55** | **A page navigation or document close is a disposal, not a replacement**, unless the InteractionContract says otherwise. WE-M1.5 does not decide this; it consumes whatever the accepted session lifecycle says and applies H-52 or H-54 accordingly. |

## 12. Multiple independent editor sessions

| # | Rule | Statement |
|---|---|---|
| **H-56** | **Sessions are independent, and so are their histories.** Two sessions on one page — the Playground plus a test host, or two test hosts — each own a history with its own allowances, entries, checkpoints and cursor. Nothing is shared: no module-level stack, no shared entry array, no shared checkpoint pool. |
| **H-57** | **An operation on one session cannot affect another's history**, including through snapshot sharing: snapshots are owned independent deep copies (**H-C02**), so a checkpoint retained by one session is not a window into another's model. |
| **H-58** | **Disposing one session does not disturb another's.** Retention budgets are per-session; one session's truncation is not another's. |
| **H-59** | **Cross-session document transfer is a load, not a history operation.** If one session's exported document is opened in another, H-51 applies to the receiving session: baseline checkpoint, empty entries. History never crosses a session boundary. |

## 13. Allowance inventory introduced by this contract

The five allowances proposed in `WE-M1.5-Architecture.md` §6.4 are the complete new class. They are listed here so the
review can see the surface it is accepting, in the same shape the presentation allowances are inventoried
(`maxPerformanceSamples`, default 200, ceiling 1 000, the 18th key of that inventory).

| Allowance | Default | Ceiling | Bounds |
|---|---|---|---|
| `maxHistoryEntries` | 200 | 1 000 | Retained entries per session history. |
| `maxHistoryInversePayload` | 65 536 | 262 144 | One entry's retained inverse record; a negative verdict escalates instead of exceeding it. |
| `maxHistoryDerivedChain` | 32 | 256 | Consecutive transaction entries chained to one checkpoint; bounds undo replay depth. |
| `maxHistoryCheckpoints` | 4 | 32 | Retained checkpoint entries per session history. |
| `maxHistoryCheckpointNodes` | 16 384 | 131 072 | Total model nodes across all retained checkpoints — the governing memory bound. |

**No existing allowance is widened, retired or bypassed.** `maxCommands` (4 096) bounds coalesced runs; the transaction
budgets bound chain replay; the selection enumeration ceilings are reused unchanged.

## 14. What this contract does not cover

Persistent history, on-disk journals, collaborative or concurrent history, transform-based merge of divergent histories,
history across page reloads, undo of paragraph alignment authoring (which does not exist yet — deferred to M2), undo of
IME composition (TD-72 remains open and untouched), and any production editor integration. **WE-M1.5 defines undo and
redo over transaction records for one session's document. Anything beyond that is a later milestone and is not
authorized here.**

## 15. Open questions for architectural review

| # | Question | This contract's provisional answer |
|---|---|---|
| **Q-N01** | Should `no-change` be reachable as an undo outcome at all, or should a zero-net coalesced run be recorded as no entry? | Keep `no-change` reachable (§2.2, H-39). Suppressing the entry would make the cursor disagree with the entry sequence. |
| **Q-N02** | Is `history.retired` a distinct code, or should it be `history.noUndo` with a diagnostic? | Distinct code. The product treats them differently: one is "you are at the beginning", the other is "the beginning was trimmed". |
| **Q-N03** | Should the certification verdict be part of `TransactionResult` or a separate published record? | Separate published record alongside the mapping, so WE-M1.4's accepted result shape is unchanged. |
| **Q-N04** | Should a checkpoint-infeasible condition truncate or refuse the *forward* transaction? | Never refuse the forward transaction. The document change the user made is kept; the history truncates and reports it (H-43). |
| **Q-N05** | Does a selection change close a coalescing group? | Yes (H-18, §5). A user who selects and then types is starting a new gesture. |
| **Q-N06** | Should redo restore the pre-gesture or post-gesture selection? | Post-gesture (H-34). Redo re-does the gesture, so the caret belongs where the gesture left it. |

## 16. Governance

**Proposed, not accepted.** This contract is delivered for review by WE-M1.5-CP0 and authorizes no implementation. It
changes no accepted contract, no accepted vocabulary entry, no accepted allowance and no accepted decision; it consumes
them unchanged and names each one it consumes. **WE-M1.5 implementation checkpoints are defined in
`WE-M1.5-ImplementationPlan.md` and are gated on the review of this contract and of
`WE-M1.5-Architecture.md`. WE-M1.6 and M2 remain unauthorized. TD-72, TD-73 and TD-74 remain open and unchanged.**
