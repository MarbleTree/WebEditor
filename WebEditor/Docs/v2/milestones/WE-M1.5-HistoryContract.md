# WE-M1.5 — History, undo and redo: contract

**Status:** **proposed at 1.0; reconciled at 1.1 against the delivered WE-M1.5-A checkpoint; reconciled at 1.2 against
the WE-M1.5-A-R1 correction; reconciled at 1.3 against the WE-M1.5-A-R1 final targeted closure; reconciled at 1.4 against
the delivered WE-M1.5-B browser session integration; reconciled at 1.5 against the WE-M1.5-B-R1 integration closure; reconciled
at 1.6 against the WE-M1.5-B-R1 final consistency closure; reconciled at
1.7 against the delivered WE-M1.5-C keyboard and toolbar integration.** §§0–16
are the contract WE-M1.5-CP0 proposed, unchanged, and remain the rules WE-M1.5 is required to satisfy. §17 records which
rules WE-M1.5-A satisfies as written, which it satisfies in a different form, and which it deliberately does not reach. §18
records what WE-M1.5-A-R1 closed, and the two new rules (H-60, H-61) the correction adds to the contract itself. §19 records
what the final targeted closure (C01–C04) closed inside the same checkpoint, and adds H-62…H-65. **§20 records the rules the
browser session integration adds (H-66…H-71) — the contract's engine-side rules were already accepted; these are the
session-side obligations that make them observable to a user. §21 records the four rules the integration closure adds
(H-72…H-75), reconciles H-71 with the approved post-adoption projection-failure posture, and at §21.4 records the four rules
(H-76…H-79) the final consistency closure adds inside the same checkpoint. **§22 records the seven rules the keyboard and
toolbar integration adds (H-80…H-86) — the gestures, the controls and the state a control may show — and closes the recovery
lifecycle at its final point. **§23 records the two rules the targeted architectural consistency correction adds (H-87, H-88)
— a recovery must present the editing host it authorizes, and event ownership must precede every history rung — without
re-opening the accepted architecture.**
**Date:** 2026-12-29
**Revision:** 1.8 (1.0 was the WE-M1.5-CP0 proposal; 1.1 appends §17, the reconciliation against WE-M1.5-A, and marks
the disposition at §2.1 and §13; 1.2 appends §18, the reconciliation against WE-M1.5-A-R1, and adds H-60 and H-61; 1.3
appends §19, the reconciliation against the WE-M1.5-A-R1 final targeted closure, and adds H-62, H-63, H-64 and H-65; 1.4
appends §20, the reconciliation against the WE-M1.5-B browser session integration, and adds H-66 through H-71; 1.5 appends
§21, the reconciliation against WE-M1.5-B-R1, and adds H-72 through H-75; 1.6 extends §21 with the final consistency closure's
rules H-76 through H-79; 1.7 appends §22, the reconciliation against the WE-M1.5-C keyboard and toolbar integration, and
adds H-80 through H-86; 1.8 appends §23, the reconciliation against the WE-M1.5-C-R1 targeted architectural consistency
correction, and adds H-87 and H-88)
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

> **Disposition (revision 1.1):** the two-kind table below is what CP0 proposed. WE-M1.5-A implements **one** entry kind
> — before/after snapshots plus before/after logical selections — and §17.1 records the amended form.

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

> **Disposition (revision 1.1):** the five allowances below are what CP0 proposed. WE-M1.5-A introduces **three** —
> `maxHistoryUndoGroups`, `maxHistoryRetainedNodes`, `maxHistoryRetainedPayloadBytes` — and §17.4 records the inventory.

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

## 17. Amendment — how WE-M1.5-A implements this contract

**Revision 1.1, 2026-12-26, on the WE-M1.5-A directive received against head `390158691f22ae4197310f85dd4efe06a47f04d2`
with authorization approved for implementation.** §§0–16 are the CP0 contract exactly as proposed and are not rewritten.
This section records which rules WE-M1.5-A satisfies as written, which it satisfies in a different form, and which it
deliberately does not reach — because a contract that a delivered checkpoint is said to satisfy must be reconciled
against what was actually built, not read as though it were.

### 17.1 Entry semantics (§2.1) — amended to one entry kind

The two-kind table is replaced for the initial implementation. WE-M1.5-A retains **one** kind:

| Field | Content |
|---|---|
| before snapshot | The engine-owned snapshot the accepted transaction started from, **reused, not copied**. |
| after snapshot | The engine-owned snapshot the accepted transaction published, **reused, not copied**. |
| before selection | The session's logical selection as it held it before the transaction, in the before snapshot's coordinate space, or none. |
| after selection | The session's logical selection as it held it after the transaction, in the after snapshot's coordinate space, or none. |

Undo restores the before state, redo the after state. A snapshot shared by two adjacent boundaries is charged once, and
the states **inside** a coalesced group are not retained at all, because a group exposes only its two reachable boundaries.
**A selection may not be placed in a snapshot it was not captured against**: `SnapshotAddress` is snapshot-qualified, so
before selections are validated against the before state and after selections against the after state. A selection from
the wrong coordinate space is reported as invalid and refuses the restoration atomically — it is never silently remapped,
and no forward or inverse position mapping is fabricated to repair it.

### 17.2 Certification (§3, H-11…H-14) — deferred with its consumer

No certification verdict and no inverse record exists at WE-M1.5-A, because the only design that consumes them — the
hybrid — is a documented future alternative. The rules are neither withdrawn nor disproved. What was built instead is the
guarantee the verdict was meant to deliver, obtained structurally: restoration reuses an engine-owned snapshot that was
validated when it was created, so byte-exactness is a property of the retained state rather than of a proved inverse.

### 17.3 Retention (§9) — amended bounds, same policy

| Rule | Disposition at WE-M1.5-A |
|---|---|
| **H-40** (reviewed allowance class, tighten-only) | Satisfied. Three allowances, ceilings enforced at construction: an override above a ceiling is **refused**, not clamped. |
| **H-41** (two dimensions because two record kinds) | **Amended.** The dimensions are now **groups, structural nodes and canonical payload** of one history, not per-record-kind budgets. The node bound remains the governing one, and the committed measurement confirms it binds first on formatted content. |
| **H-42** (oldest-first, observable eviction; `history.retired` past the truncation) | Satisfied in a refined form. Retirement shortens the branch and sets `truncated`; reaching the trimmed end reports an **empty branch**, and only a chain that cannot reach the current state at all reports the severed anchor. The distinct "the beginning was trimmed" signal is carried by the published `truncated` flag rather than by a separate refusal code — a deviation from Q-N02's provisional answer, recorded here for the review. |
| **H-43** (a state too large for the budget truncates and reports) | Satisfied. The condition is reported as `history.entryOversized` with the chain severed at the newest point, rather than as `checkpoint-infeasible`. |
| **H-43b** (a budget never refuses the forward transaction) | Satisfied, and tested: the forward edit is applied and adopted even when its record cannot be retained. |
| **H-44** (retention reported, not assumed) | Satisfied through `retention()`: undo and redo group counts, entries, unique snapshots, retained nodes, retained payload bytes, retired groups, oversized entries and truncation. |
| **H-45** (no inherited buffer) | Satisfied structurally: a history is created by `createHistory` and owns its own branches; nothing is module-level. |

### 17.4 Allowance inventory (§13) — three allowances replace five

| Allowance | Default | Ceiling | Bounds |
|---|---|---|---|
| `maxHistoryUndoGroups` | 50 | 200 | Groups in the undo branch, and in the redo branch, and any retained pending group. |
| `maxHistoryRetainedNodes` | 32 768 | 131 072 | Structural nodes across the **unique** snapshots the history retains. |
| `maxHistoryRetainedPayloadBytes` | 8 MiB | 32 MiB | Canonical payload bytes across the same unique snapshots. |

`maxHistoryInversePayload` and `maxHistoryDerivedChain` are **not introduced** — they bound the hybrid path.
`maxHistoryEntries` is superseded by `maxHistoryUndoGroups`, and `maxHistoryCheckpoints` / `maxHistoryCheckpointNodes`
by the two whole-history bounds. **No existing allowance is widened, retired or bypassed**, as §13 states.

### 17.5 Vocabulary and outcome shape — the deviation the review must look at

H-08 proposed that undo and redo return the accepted transaction result shape (`applied` / `no-change` / `refused`).
WE-M1.5-A does **not** do this, and the reason is recorded rather than glossed: an undo is not a transaction. It publishes
no mapping, it cannot be no-change in the transactional sense, and reusing `applied` would make a restoration indistinguishable
from a mutation in exactly the place the product has to distinguish them. The delivered surface is:

| Status | Meaning |
|---|---|
| `restored` | A state was adopted; a fresh activation and the restored selection are published. |
| `no-entry` | The branch is empty — at the beginning, or at the trimmed end. |
| `unavailable` | The chain is severed: the branch cannot reach the current state at all. |
| `refused` | A guard failed — stale activation, disposed history, invalid options. |
| `invalid` | The stored selection cannot be validated against the state to be restored; nothing changed (H-46 atomicity). |
| `mismatch` | The history does not own the state it was handed. |
| `disposed` | The history is disposed. |

Codes delivered: `history.entryOversized`, `history.anchorUnavailable`, `history.originStale`, `history.selectionInvalid`,
`history.disposed`, `history.transactionInvalid`, `history.groupInvalid`, `settings.invalid`, `validation.settingsInvalid`,
and the accepted `validation.snapshotUnowned` for foreign state (AD-H02's own wording, rather than a new
`history.sessionMismatch`). Codes proposed here and **not** delivered: `history.noUndo`, `history.retired`,
`history.envelopeInvalid`. The `no-change` undo outcome in §2.2's last row is **not** implemented at A: a zero-net coalesced
run restores its boundary states and reports `restored`. **This is the largest surface difference between this contract and
the delivered checkpoint, and it is the item the review should read first.**

### 17.6 Rules satisfied as written

H-01…H-05 (ownership, lifecycle, disposal), H-06 (an entry only for an accepted transaction that changed the document,
created from the result, frozen), H-07 (ordering is structural, never temporal — realized as two ordered branch arrays
rather than a cursor between entries, with the same observable semantics), H-09 (the restored state is an owned snapshot
validated when created; ownership is re-proved on adoption), H-10 (a restoration invalidates the projection like a forward
transaction does — the history publishes the state and the session rebuilds), H-15…H-39's boundary rules for format,
paste, split and merge, H-46…H-50 (atomicity: nothing is mutated until the restoration is known to be safe), H-51…H-55
(load, replacement, export, disposal), and H-56…H-59 (session independence) are satisfied and covered by engine-level
tests at `tests/m15-a-*.test.ts`.

### 17.7 Governance of this amendment

This section reconciles; it does not accept. `adr/ADR-013` §Amendments carries the normative form of the same decision.
**TD-72, TD-73 and TD-74 remain open and unchanged.**

## 18. Reconciliation against WE-M1.5-A-R1

WE-M1.5-A-R1 is a targeted correction checkpoint, not a redesign: §§0–16 stand, and §17's dispositions stand except where
this section supersedes them. Two rules the CP0 proposal did not state are added to the contract, because the correction
found that the architecture was sound and the *boundaries around it* were not enforced.

### 18.1 New rules

**H-60 (normative): supplied metadata is admitted or refused at the boundary, never stored unverified.** A transaction result
handed to a history must be one the engine published — its status in the accepted vocabulary, its command count consistent
with that status, its mapping satisfying the existing `isOwnedMapping` ownership API, its snapshot owned. A before or after
selection must be resolvable **against the snapshot it is claimed to belong to**: the before selection against the result's
before state, the after selection against the result's after state. An invalid selection is refused at that moment, is
**never stored**, and is reported per side as `stored`, `absent` or `rejected` — absent and invalid are reported differently,
because a caller that supplies nothing and a caller that supplies nonsense are different defects. A refusal never vetoes the
forward edit (H-43b again), never poisons the chain, and never desynchronises the history from the edit that was accepted.

**H-61 (normative): a group boundary is an operation, and a group that changed nothing net is not offered.** Closing a
group mutates no document, records no entry and moves no branch. A group whose before and after states are **canonically
equal** is removed at closure, because undoing it could not change the document; the removal is reported separately from
limit-driven retirement. Symmetrically, an undo or redo whose target text already equals the active text reports **`no-
change`** rather than claiming a restoration it did not perform, and publishes no snapshot, no activation and no selection.

### 18.2 Retention (§9, §13) — the numbers stand, the scope is closed

| Rule | Disposition at WE-M1.5-A-R1 |
|---|---|
| **H-41** (three dimensions) | Unchanged: groups, structural nodes, canonical payload; same defaults and ceilings as §17.4. |
| **H-42** (oldest-first, observable eviction) | Satisfied more strictly. Enforcement runs after **every** operation and publishes the figures for the state that operation leaves behind; `truncated` is reported on the operations that hit a limit even when they succeeded. |
| **H-43** (a state too large for the budget) | Satisfied, and a new sub-rule added: a retained snapshot whose canonical write is **refused** is counted in `unmeasurableSnapshots` and leaves the history over budget. A failed measurement is never zero cost. |
| **H-44** (retention reported, not assumed) | Extended: `retention()` now also publishes `unmeasurableSnapshots` and `zeroNetGroupsRemoved`. |
| **Charging scope** | **Amended.** A snapshot is charged once however many retained boundaries name it, **including the active snapshot** when a retained group names it. A document no retained history refers to is charged not at all — which is what keeps F04's "no artificial document size limit" true as an accounting rule rather than an intention. |

### 18.3 Restoration (§5, §10) — §17.5's largest gap, partly closed

§17.5 recorded that the `no-change` undo outcome in §2.2's last row was not implemented at A. **WE-M1.5-A-R1 closes it**:
a restoration that would reproduce text the session already holds reports `no-change` with nothing published, and a zero-net
group is removed rather than offered. The vocabulary therefore gains `no-change`, `closed` and `no-group` as statuses and
`history.restoreFailed` as a code, alongside the §17.5 list.

Restoration additionally now **re-owns** what it publishes:

* every successful undo or redo publishes a **fresh engine-owned snapshot identity**; historical snapshots are never
  mutated, and their identities and canonical text are exactly what they were before the restoration ran;
* an activation record carries `snapshotId` (what the session holds) and `stateId` (the historical state reproduced), and
  they are deliberately different — a stale snapshot-qualified address against a superseded identity is rejected, not served;
* a stored selection is **re-qualified against the fresh snapshot by container coordinate** and proved against it before
  publication. This is coordinate re-qualification, not a position mapping: no forward or inverse mapping is fabricated,
  as §5 and ADR-013 both require;
* activation records, group records, entries and stored selections are **frozen**, so a caller cannot reach into the chain
  through a record it was handed.

### 18.4 What §17 leaves in force

The entry architecture (one entry kind, engine-owned snapshots reused not copied), the three allowances, the ownership
model (an explicitly owned instance, no singleton), the boundary rules for format, paste, split and merge, the atomicity
rules, the load/replace/export/dispose rules and the session-independence rules are unchanged. The hybrid remains a
documented future alternative: no inverse record, certification verdict, replay chain or checkpoint escalation exists at
WE-M1.5-A-R1, and none is added to the public surface.

### 18.5 Governance of this amendment

This section reconciles; it does not accept. `adr/ADR-013` Amendment 2 carries the normative form of the same decision, and
`milestones/WE-M1.5-A-R1-Completion.md` records the delivered surface and its interpretation. **TD-72, TD-73 and TD-74
remain open and unchanged.**

## 19. Reconciliation against the WE-M1.5-A-R1 final targeted closure

The closure is the last work inside the same checkpoint, not a new checkpoint: §§0–16 stand, §17's dispositions stand, and
§18 stands **except where this section supersedes it**. Four properties the R1 correction left as caller conventions are
now properties of the layer, and four rules are added.

### 19.1 New rules

**H-62 (normative): an activation guard is mandatory on every history operation that is not the activation itself.**
`recordTransaction`, `undo` and `redo` each require a guard naming the activation the caller believes is current. A missing,
null or malformed guard is **`invalid`** with code `history-invalid` — it is a programming defect, not a state of the session,
and it is reported differently from a guard that simply no longer matches. A guard that belongs to this history but names an
activation the session has since superseded is **`refused`** with code `activation-stale`; a guard belonging to another
history is **`refused`** with code `session-mismatch`. `activate()` is the only guard-free seam, because it is the operation
that establishes the guard. A guard is evaluated **before** any transaction is read or any branch is touched, so a refused
call cannot leave a half-recorded group behind. §18.1's "guards remain optional but are enforced when supplied" is **superseded**
by this rule.

**H-63 (normative): retained selection data is owned deeply, not shallowly.** Freezing the selection record alone would leave
the caller holding the address inside it. Every retained selection is therefore **rebuilt** through the engine's own address
construction mechanism — the snapshot-qualified address, its path array, each path step, the offsets and the affinity are all
re-created and frozen — after the supplied qualifier has been proved to belong to the snapshot it is claimed to belong to. A
caller that mutates an address, a path array or a path step it previously supplied cannot corrupt what the history stored.

**H-64 (normative): a restoration inherits the constraints of the state it restores.** The effective model, wire and
diagnostic constraints of the historical target are carried into the re-load and into the freshly published snapshot, using
the engine's existing constraint-ownership APIs. A session that restored a state produced under tightened allowances is still
bound by them: a transaction that exceeds a restored allowance is refused exactly as it was before the restoration ran.
Canonical equivalence and a fresh snapshot identity are both verified as part of the same operation.

**H-65 (normative): a zero-net group is removed whenever a group is finalised, not only when a caller closes one explicitly.**
The automatic boundaries the grouping policy creates — a policy break, an inactivity interval, a maximum group length — and
the restoration paths all finalise the open group, and finalisation drops a group whose before and after states are canonically
equal. The consequences are that a zero-net group can never be parked in the redo branch by an undo, can never consume a user-
visible undo step, and that `no-change` (§18.1, H-61) survives as a **defensive backstop** rather than the primary mechanism.
Redo invalidation and reference accounting are unaffected: a dropped group releases exactly the snapshots it owned, and no
other snapshot's charge changes. §18.1's "`closeGroup()` is the only trigger for zero-net removal" is **superseded** by this
rule.

### 19.2 What the closure deliberately did not change

The entry architecture, the three allowances and their figures, the charging scope §18.2 amended, the fresh-identity and
coordinate re-qualification rules of §18.3, and the boundary rules for format, paste, split and merge are untouched. The
committed retention measurement confirms it: the deterministic rows — retained snapshot counts and canonical byte charges at
30 000 and 60 000 characters in sparse and heavily formatted shapes — are **identical** before and after the closure, with
only elapsed-time and heap-delta jitter and the bundle identity differing. No new module-level export is introduced, and the
published engine surface changes only in that the guard parameter became required.

### 19.3 Governance of this amendment

This section reconciles; it does not accept. `adr/ADR-013` Amendment 3 carries the normative form of the same decision, and
`milestones/WE-M1.5-A-R1-Completion.md` §9 records the delivered closure and its interpretation. **TD-72, TD-73 and TD-74
remain open and unchanged.**

---

## 20. What WE-M1.5-B adds to the contract: the session side

WE-M1.5-A and its closure made the history engine correct as an isolated, DOM-independent layer. WE-M1.5-B is the checkpoint
that makes it reachable from an editing session, and a contract is only real where a user can observe it. The rules below are
**additive**: none of §§0–19 is weakened, and the engine-side rules are quoted here only where the session has to honour them
rather than merely avoid breaking them.

### 20.1 The new rules

**H-66 (normative): an editing session owns exactly one history instance, and that instance's lifetime is the session's.**
The instance is created with the session, activated when the session establishes its document, cleared when a different
document replaces it, and disposed with the session; independent sessions are isolated, and an operation on a disposed session
reports that session's own disposition rather than throwing or reaching a live history. A host may **tighten** the approved
retention allowances for its sessions; a figure outside the approved range is **refused, never clamped**. No global stack,
engine singleton or session-external registry is permitted at this layer either.

**H-67 (normative): history recording happens inside the accepted transaction dispatcher, at its outcome sites, and never
between the dispatcher and the caller.** An applied transaction is recorded with its before and after logical selections and
the activation guard the session believes is current; the active snapshot identity and the history activation advance
**together**, so the session never holds a snapshot the history does not know about, or the reverse. A **refused**, **no-change**
or projection-failed outcome records no entry and leaves both the undo and the redo branch exactly as it was, and the refusal
carries an explicit not-recorded history outcome so that "this edit never reached the engine" is an observable fact rather than
an inference. Recording beside the dispatcher — in a command wrapper, a UI handler or the projection path — is prohibited, because
it would create a second account of what happened.

**H-68 (normative): retention pressure can never change the outcome of an edit.** Whether a transaction applied is decided by
the accepted transaction engine alone. History retirement, truncation and zero-net removal are reported through the history
summary; they are never reported through the edit's outcome, and an edit is never refused because history could not be
retained. This is the session-side half of §18.2's rule, and it is the property a naive integration breaks first.

**H-69 (normative): coalescing changes only a gesture's history representation, never its application.** Every keystroke
applies immediately and independently, with its own transaction, its own budget and its own projection; only the history entry
is coalesced. Continuous typing forms a `typing` group and continuous Backspace or Delete a `deletion` group; formatting, paste,
cut, paragraph split and paragraph merge open **independent** groups; caret movement and mouse selection **close** the open
without creating one; loading a document resets history. A **refused** navigation does not close a group it did not perform —
closing a boundary the user never crossed is itself a state change. The approved **64**-operation and **1 500 ms** limits and
the **4 096 / 60 000 ms** ceilings are the ones the session inherits unless a host tightens them.

**H-70 (normative): session undo and redo drive the engine history API and rebuild the projection from the canonical model.**
The engine-owned snapshot the history returned, the historical logical selection and its affinity, and the fresh activation
identity the history issued are installed as one update, and the rendered projection is then rebuilt **from the canonical
model** — the DOM is never consulted as a document source, which is **H-C01** applied at the layer where it is easiest to
violate. **Unavailable history**, **refusal** and **no-entry** are three distinct reported outcomes, and **no native browser
undo history is used**: the code that refuses an attempt to drive native undo remains distinct from the codes describing this
layer's own history operations, so an empty branch is never confused with a request that was never allowed.

**H-71 (normative): a restoration that cannot complete leaves the session exactly as it was.** Canonical document state,
active snapshot identity, history activation, logical selection, rendered projection and undo/redo availability form **one**
update at this layer. The verification obligation is therefore the stronger one: after a refused restoration, the canonical text,
the caret, the projection and the history summary are each asserted **unchanged** — not that a rollback ran. A partial restoration
that leaves the session's projection and its model disagreeing is a defect regardless of which of the six is stale.

### 20.2 What this checkpoint deliberately did not change

The entry architecture, the three allowances and their figures, the charging scope §18.2 amended, the fresh-identity and
coordinate re-qualification rules of §18.3, the mandatory guard of H-62 and the deep selection ownership of H-63 are untouched
— **no file under `src/` was modified**, and the published engine artifact is byte-for-byte what the closure head published.
Two session-side choices are recorded rather than smoothed over: a **cut** is grouped as `single` rather than `deletion`, which
changes what one undo step covers and is recorded in `milestones/WE-M1.5-B-Completion.md` §4; and a restoration whose **projection
step** fails follows §3.3's posture rather than rolling the model back, recorded in §6 of the same file. No new engine export
is introduced; the four new browser-layer type re-exports are this layer's own records.

### 20.3 Governance of this amendment

This section reconciles; it does not accept **WE-M1.5-B**, which is submitted for architectural review. It does record that
**WE-M1.5-A** and **WE-M1.5-A-R1 including its final targeted closure** are **formally accepted** at head
`0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2`, on the authority of `milestones/WE-M1.5-A-Acceptance.md`, which this delivery
creates rather than deferring to a documentation-only checkpoint. **TD-72, TD-73 and TD-74 remain open and unchanged.**

## 21. What WE-M1.5-B-R1 adds: the boundary, the authorization and the chain

**Revision 1.5, 2026-12-28, on the WE-M1.5-B-R1 directive received against the WE-M1.5-B delivery head
`1a804b37b5bed11607c2c42a109c8cd7e0c05f2e`.** §20 stands and is not weakened. The four rules below are the places where
§20's obligation was true of the layer that wrote it and not yet true of the layer a user actually touches: a boundary the
session closed only when its own probe asked, an undo path that bypassed the session's own editing rules, a selection
reported as restored without the page being asked, and a history chain that could be broken silently.

### 21.1 The new rules

**H-72 (normative): a history group boundary is decided by the layer that sees the native interaction, and by one predicate
for both interaction paths.** The selection controller is the only layer that receives a native `keydown` or a native
`selectionchange`; a session that owns a history closes the open group on that report, and the probe-driven path reports
through the same seam rather than through a second rule. The predicate is the same in both: a navigation counts when it
returned *moved*, and a capture counts when its endpoints actually differ. Nothing closes a group for an interaction that
moved nothing — a self-generated or duplicated selection event, a re-read of a capture already taken, a refused navigation,
a navigation that resolved to a boundary no-change result. Coalescing an entry into a running group carries one further
obligation: the transaction must start from the caret the previous entry ended at. The grouping interval and the group kind
say nothing about where the caret is, and a group spanning two carets is a claim about the user's activity that the user
never made.

**H-73 (normative): undo and redo are editing operations, and take the session's editing authorization unchanged.** A
restoration changes the document, so it is subject to the same rules as a dispatched transaction, in the same order:

| Session state | Undo / redo |
|---|---|
| Editing enabled | **allowed**, subject to history availability. |
| Editing disabled | **refused** (`editingDisabled`). |
| Editing suspended | **refused** (`projectionFailed`, the code the accepted dispatcher already uses for that state). |
| Active IME composition | **refused** (`compositionActive`); the composition is left in flight. |
| Disposed | **refused** (`sessionDisposed`), without reaching a live history. |
| No document established | **unavailable** (`historyNoEntry`) — a different answer, not a refusal. |

A **refused** restoration leaves the canonical state, the selection, the history activation and **both** branches exactly as
they were. The distinction between `refused` and `unavailable` is normative: reporting a disabled editor as having an empty
history tells the host something it did not observe.

**H-74 (normative): a restored selection is verified, or it is reported as not restored.** The historical logical selection
and its affinity are adopted, and the native readback's verdict is **consumed and reported**: where the page could not be
proved to hold the coordinate, the outcome reports the selection **unavailable** with `selectionRestoreUnverified` rather
than claiming it is preserved, and a selection this layer cannot prove is **cleared explicitly** rather than left pointing
into a projection that no longer exists. Where the adoption path already wrote and verified the coordinate, no second native
write is issued — a write the readback did not earn is a second claim about a page state this layer has already tested.
Focus ownership and cross-session isolation are unchanged by a restoration.

**H-75 (normative): a history chain this session cannot account for is a reported fault, never a silent continuation.** The
canonical snapshot identity and the history activation advance together, and a session update is **one** sequence: a host
callback that dispatches a transaction or drives an undo while that sequence is half-applied is **refused** rather than
allowed to become a second owner of it. Where the recording seam fails in a way that is not a typed answer the history gave
— an unexpected throw — the session withdraws the activation guard so no later transaction can splice a gap into a chain
this layer cannot name, publishes the fault on the outcome and in the history summary, and reports every later restoration
against that chain as **unavailable**. Retention pressure still never discards an accepted forward edit.

### 21.2 Reconciling H-71 with the approved post-adoption posture

H-71 says a restoration that cannot complete leaves the session exactly as it was. The accepted dispatcher's posture for a
transaction whose **projection** step fails after the canonical state was adopted is the opposite: the canonical result
stands, the outcome reports `canonicalAdvanced: true` with `projectionFailed: true`, and editing enters the safe non-editable
state. Both are kept, because they govern different failure points, and the boundary between them is now explicit:

* **Up to and including the engine's decision** — authorization refusal, no entry, unavailable branch, a chain this session
  cannot trust — **nothing is adopted**, so H-71's guarantee is the strong one: canonical state, selection, projection,
  activation and both branches are each asserted unchanged.
* **After the engine adopted the state**, the only remaining failure is this layer's render. There is no inverse for an
  adoption the accepted layer already performed, and fabricating one is forbidden, so the approved posture applies: the
  canonical result stands, the failure is reported, and the session is verified to be in the **safe suspended state** —
  non-editable, with **no** selection published and the activation guard still valid, so a recovered projection can resume
  without a repair this layer invented.

A partial restoration that leaves the projection and the model disagreeing **without** that safe state is still the defect
H-71 named. What R1 adds is the requirement to *verify* the safe state rather than assert it.

### 21.3 Governance of this amendment

This section reconciles; it does not accept **WE-M1.5-B-R1**, which is submitted for architectural review, and it does not
re-open **WE-M1.5-B**, whose review produced this closure. No file under `src/` was modified by R1 and the published engine
artifact is byte-for-byte what the WE-M1.5-B head published, so no engine-side rule in §§0–20 moved. **TD-72, TD-73 and
TD-74 remain open and unchanged.**

### 21.4 What the final consistency closure adds

**Revision 1.6, 2026-12-28, on the WE-M1.5-B-R1 Final Consistency Closure received against the R1 delivery head
`2f0df724ffa2b396eb919eb102d3369488540cd9`.** §§21.1–21.3 stand and are not weakened. The review that produced this closure
approved **H-72, H-73 and H-74** as delivered and found **H-75** true of the mechanism but not yet of its lifecycle: the fault
was reported, but the chain behind it still behaved as though it were trustworthy. The four rules below close that, and they
stay inside WE-M1.5-B-R1 — no new checkpoint is opened.

**H-76 (normative): a history-recording refusal this layer cannot account for is a fault with a lifecycle, not only an
exception.** Where the recording seam answers a transaction this layer already applied with anything other than the accepted
engine's ordinary non-recording answers (`no-change`, `not-applied`) or its approved unretainable entry
(`history.entryOversized`), the chain is broken at a point this layer cannot name. The activation guard is withdrawn, the caret
and group continuity go with it, and the broken seam is **not asked again** while the fault stands — a session keeps editing
without extending a chain it cannot describe. The canonical edit already adopted is preserved, and no inverse is fabricated.
The fault is cleared only by a document this session successfully establishes **and** whose activation it verifies; a replacement
it cannot establish preserves the existing fault.

**H-77 (normative): history availability reporting states the actual fault state, and a faulted chain offers no branch.** The
history summary publishes availability and fault together, so a host cannot read an activation as usable while the chain behind
it is broken. Undo and redo against a faulted chain are **unavailable** naming the fault — the operation is not disallowed, it
is impossible — which keeps the distinction **H-73** established between a refusal and an unavailability.

**H-78 (normative): the session update boundary covers every public operation that could invalidate an in-progress update.**
Document replacement, re-projection, the editing host, disposal and the painter's own replacement are refused while an update
is incomplete, and the operations that establish an update **own** the guard, so a host callback cannot replace the document or
release the session underneath the handover it is still performing. Authorized internal projection and recovery run **under**
the flag rather than through the guarded entry points, so recovery is not blocked by a flag the session holds for itself. A
failure inside the sequence must not leave the guard permanently active: the next request is refused for the state the session
is actually in, not for a reentrancy that has already ended.

**H-79 (normative): the safe suspended state is enforced on the displayed surface, not only reported by the session.** Where
this layer cannot present the projection that matches the canonical state, the editing attribute is taken off the root the page
is still showing, the published selection is **cleared explicitly**, the coordinate authority measured against the superseded
surface is released, and the activation for the canonical state is preserved so the chain still describes what is in force.
Recovery re-projects the canonical state and lifts only a suspension this layer's own projection failure established — a host
or composition that deliberately suspended editing is not overruled by the session's recovery — and it restores no obsolete
history state, re-runs no edit and moves no activation.

**Governance of this amendment.** These rules are the closure's, not the review's acceptance of them: **WE-M1.5-B-R1** and
its closure remain submitted for architectural review. No file under `src/` was modified, the published engine bundle is
byte-identical to what the WE-M1.5-B head published, and **TD-72, TD-73 and TD-74 remain open and unchanged**.

---

## 22. What the keyboard and toolbar integration adds

**Revision 1.7, 2026-12-29, on the WE-M1.5-C delivery, staged on the WE-M1.5-B-R1 final consistency closure head
`a043dc8d7d8014180fb09cea5cb2207e50b1d892`.** §§0–21 stand and are not weakened. WE-M1.5-C adds no history *engine* rule:
the engine-side obligations of §§0–16 and the session-side obligations of §§17–21 are the ones it consumes. What it adds
are the rules that make those obligations **reachable by a person** — the gestures, the controls, and the state a control
is allowed to show. The recovery lifecycle WE-M1.5-B-R1 left open at its final point is closed here (WP0) and recorded as
H-84; the remaining rules are new obligations of the affordance layer.

**H-80 (normative): undo and redo are intents of the owning editing host, and the browser's own document history is never
allowed to mutate the projection.** Inside the controlled editing host, Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z — and Command+Z and
Command+Shift+Z on macOS — are recognized as history gestures and routed to the session's own `undo` and `redo`, the same
two operations every other caller uses. The gesture is cancelled inside the editing context, so no native document-history
mutation reaches the projection; a recognized history gesture with no accepted representation (an Alt combination, for
instance) is still owned, still cancelled and still diagnosed, never silently allowed. Outside the owning editor — another
control, another editor instance, the page itself — the same keys are left completely untouched: not cancelled, not counted,
not claimed. Editing authorization and the active-composition protections are evaluated before the history branch, so a
restoration cannot be smuggled in during a composition or while the host is off.

**H-81 (normative): one user gesture is one dispatch, however many events the browser produces for it.** A keydown and the
`beforeinput`/`input` pair a browser delivers for the same gesture are recognized as one intent through the session's bounded
generation-qualified slot, keyed on the gesture, the snapshot generation and the projection generation; the follow-on pair is
suppressed and the suppression is **reported**, not silent. A restoration that ran twice for one keystroke would move the
document past the group the user asked to leave, and the second answer would be indistinguishable from a history with more
groups than the session has.

**H-82 (normative): a control's state comes from the session's own history-and-authorization read, and from nothing else.**
The host may ask whether this session would attempt a restoration right now — the branch's trustworthiness and the
authorization ladder as one answer, with the group counts beside them — and writes its control from that. The host keeps **no
second undo/redo stack**, reads no stack length of its own, and re-publishes the state on every occasion the directive lists:
a successful transaction, an undo or redo, a new document established, a document replaced, a truncation, a history-recording
fault, an editing-authorization change in either direction, a projection failure and a recovery, a composition lifecycle
change, and disposal. A no-entry, no-change or refused operation is never reported as a successful restoration: the answer
names its status and code, and the control follows the answer rather than the group count.

**H-83 (normative): a session that would refuse a restoration does not offer one.** The four states are distinguished in the
answer the control reads — a branch this session cannot trust is **unavailable** naming the fault (H-77); no document in force
or no entry in the branch is **unavailable** naming no-entry; editing off, projection suspension and an in-flight composition
each **refuse** naming which. The control is disabled in all of them, and the refusal behind the disabled state is observable:
the shortcut aimed at the same editor is answered by the session and declines, with the document unmoved.

**H-84 (normative): the suspension lifecycle is closed at its final point — a recovery attempt that fails changes nothing,
and one that succeeds changes every surface at once.** Enabling the editing host is a recovery *attempt*: the projection
suspension is not cleared before the replacement projection has actually been built, so an attempt that fails leaves the
session suspended, the displayed DOM non-editable, and the restoration still refused for the state the session is really in.
An attempt that succeeds synchronizes the four things that must agree — session editing authorization, the actual editability
of the displayed DOM, the coordinate authority, and the history activation — and lifts only a suspension this layer's own
projection failure established: a host or composition that deliberately suspended editing is not overruled. The accepted
canonical document and both history branches are preserved across the whole sequence; no edit is re-run, no obsolete state
is adopted, and no activation is moved. Undo and redo after a successful recovery are verified to work in both directions.

**H-85 (normative): the Playground's Undo and Redo controls are ordinary toolbar controls, not a second history surface.**
They sit together near the beginning of the existing editing toolbar, carry icons and accessible names, and their tooltips
name the keyboard shortcuts they share; no separate history panel is introduced for ordinary editing. Both controls drive
the same two session operations the shortcuts do, and a real press of one preserves editor focus and the historical selection
restoration that follows it — the control that has focus must not become the target of the next shortcut.

**H-86 (normative): history is per session, and the ownership gate decides which session a gesture belongs to.** Two sessions
staged in one page keep independent branches: a restoration in one moves nothing in the other, and each control reports only
its own session's answer. A history event aimed at a node this editor does not own is a foreign event — counted as an
ownership refusal and left to its owner — which is the same gate H-80's "outside the owning editor" clause enforces, seen
from the other side.

**Governance of this amendment.** These rules are WE-M1.5-C's own claim, not an acceptance of it: **WE-M1.5-C is submitted
for architectural review** and does not declare itself accepted, and it does not re-open **WE-M1.5-B** or **WE-M1.5-B-R1**,
whose review produced the recovery posture H-84 closes. The history engine, its limits, its grouping policy and the DJSON
schema are untouched; there is no inverse history, no hybrid history and no persistent history. **TD-72, TD-73 and TD-74
remain open and unchanged**, default-production isolation is preserved (the Playground and its controls remain development-only
surface), and full performance and retention verification remains **WE-M1.5-D**.

---

## 23. What the targeted architectural consistency correction adds

**Revision 1.8, 2026-12-29, on the WE-M1.5-C-R1 correction, staged on the conditionally accepted WE-M1.5-C delivery head
`967fe9ebee29607d4b8f696d83e5cf04c13259b4`.** §§0–22 stand and are not weakened, and nothing in the accepted undo/redo
architecture, toolbar integration, history authority or browser verification is re-opened. The review found two points where
the affordance layer did not hold an invariant it had already established elsewhere. Both are ordering, and both are recorded
here as contract rules because the invariant is the contract's, not the implementation's.

**H-87 (normative): a recovery must present the editing host it authorizes.** Clearing a projection suspension and making
the displayed DOM editable are one act, not two: the editing attribute is established on the replacement root **before** the
projection observer is attached to it, so the root the page ends up showing is editable at the moment it is published, and the
attribute transition is never itself recorded as an unexpected native mutation of the projection. A reconstruction or a
presentation that fails re-enters the safe state — the session suspended, the displayed DOM non-editable, the restoration still
refused for the state the session is really in — and the availability the control reads is published for the completed outcome
either way. Automatic projection recovery never implicitly lifts a suspension the host or a composition established, and a
session explicitly placed in the read-only state stays read-only through recovery. Canonical snapshot identity and history
activation are unchanged by recovery, and the explicit enabling correction accepted at WE-M1.5-B-R1 (H-84) is preserved: this
rule closes the same invariant on the **automatic** path, which H-84 had not reached.

**H-88 (normative): event ownership precedes every history rung, without exception.** Before a history keydown is cancelled,
diagnosed, refused or dispatched, the editing host establishes whether the event belongs to it. Owned supported shortcuts are
dispatched through the session's own history authority; owned unsupported shortcuts are cancelled and diagnosed; and foreign
events — aimed at another control or at a **different editor instance** — are left completely untouched: no history operation
is dispatched, no history-intent refusal is produced, no other editor's history is modified, and the event is not cancelled.
The composition and duplicate-event protections are unchanged, and the ownership gate inside the dispatch path is retained as
defence in depth rather than relied on as the only gate.

**Governance of this amendment.** These rules close two review findings — **F-C01** (P1) and **F-C02** (P2) — inside the
already-accepted shape; they are not a redesign and they do not claim acceptance. **WE-M1.5-C-R1 is submitted for architectural
review**, formal acceptance of WE-M1.5-C remains the reviewer's to record, and product-owner manual acceptance has to be re-run
against this head. No file under `WebEditor/EditorEngine/src/` was modified and the published engine bundle is **byte-for-byte
unchanged**; **TD-72, TD-73 and TD-74 remain open and unchanged**, default-production isolation is preserved, and full
performance and retention verification remains **WE-M1.5-D**.
