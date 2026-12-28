// WE-M1.5-A (AD-H01, AD-H03 as amended by the WE-M1.5 review): the vocabulary of the history layer.
//
// A history is an explicitly owned record of accepted transaction results. It never derives a document
// from anything but the snapshots the engine published, and it never makes the DOM a document source
// (AD-H01, H-C01). An entry names the engine's own before and after snapshots and the logical selection
// the session held on each side of them; the snapshots are the engine's existing immutable objects, so
// recording an entry copies nothing (WP2).
//
// Restoration is a snapshot adoption, not a transaction: it cannot refuse on a transaction budget, and it
// never executes an inverse. A restored state is given a fresh activation identity, and a selection stored
// in an entry is validated against the snapshot it is being restored into rather than mapped into it
// (WP3). Nothing in this layer produces a position mapping, and nothing in it consumes one.
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { LOOKUP_STATUS } from '../identity/types';
import { DocumentSelection } from '../selection/types';
import { Snapshot } from '../snapshot/snapshot';

/** The outcome vocabulary of a history operation. */
export const HISTORY_STATUS = {
    /** The state was adopted and the current activation replaced. */
    restored: 'restored',
    /**
     * WE-M1.5-A-R1 (WP4): the restoration would have changed no canonical content, so no state was adopted and
     * no success is reported. The group still moves between branches, so the branch structure stays truthful. WE-M1.5-A-R1
     * (C04) makes this the defensive backstop rather than the normal outcome: a group whose own boundaries are canonically
     * equal is dropped when the group is finalized, so it never reaches the point of being undone at all.
     */
    noChange: 'no-change',
    /** There was nothing to restore: the branch is empty and was never truncated. */
    noEntry: 'no-entry',
    /** A branch exists but its anchor was retired by retention, so the state is unreachable. */
    unavailable: 'unavailable',
    /** The operation was refused for a named reason and nothing changed (AD-H06 atomicity). */
    refused: LOOKUP_STATUS.refused,
    invalid: LOOKUP_STATUS.invalid,
    mismatch: LOOKUP_STATUS.mismatch,
    disposed: 'disposed',
    /** WE-M1.5-A-R1 (WP4): an open group was closed without mutating the document or recording an entry. */
    closed: 'closed',
    /** There was no open group to close. */
    noGroup: 'no-group',
};

/**
 * The typed refusal vocabulary. History-specific faults are named `history.*`; a fault that is really
 * a snapshot-ownership or settings fault keeps the accepted code the rest of the engine uses, so the
 * history layer never redefines what an unowned snapshot or a malformed allowance record means.
 */
export const HISTORY_CODE = {
    historyInvalid: 'history.historyInvalid',
    optionsInvalid: 'settings.invalid',
    settingsInvalid: 'validation.settingsInvalid',
    unowned: 'validation.snapshotUnowned',
    transactionInvalid: 'history.transactionInvalid',
    originStale: 'history.originStale',
    activationStale: 'history.activationStale',
    selectionInvalid: 'history.selectionInvalid',
    anchorUnavailable: 'history.anchorUnavailable',
    noUndo: 'history.noUndo',
    noRedo: 'history.noRedo',
    entryOversized: 'history.entryOversized',
    truncated: 'history.truncated',
    disposed: 'history.disposed',
    sessionMismatch: 'history.sessionMismatch',
    groupInvalid: 'history.groupInvalid',
    /** WE-M1.5-A-R1 (WP2): the state could not be re-published as a fresh engine-owned snapshot. */
    restoreFailed: 'history.restoreFailed',
};

/**
 * The grouping kinds the grouping policy can name. WE-M1.5-A defines the policy only: the browser session
 * that supplies these kinds arrives with WE-M1.5-C (WP5). `single` is the kind a transaction that cannot
 * coalesce with anything forms by itself.
 */
export const GROUP_KIND = {
    typing: 'typing',
    deletion: 'deletion',
    formatting: 'formatting',
    paste: 'paste',
    split: 'split',
    merge: 'merge',
    navigation: 'navigation',
    selection: 'selection',
    single: 'single',
};

/** The grouping kinds a group may continue. Every other kind establishes a new boundary (WP5). */
export const CONTINUABLE_GROUP_KINDS: string[] = [GROUP_KIND.typing, GROUP_KIND.deletion];

/** The decision the grouping policy returns for one accepted transaction. */
export const GROUPING_DECISION = {
    continue: 'continue',
    newGroup: 'new-group',
    refused: 'refused',
};

/** The reason a grouping decision was made. */
export const GROUPING_REASON = {
    first: 'first',
    kindContinues: 'kind-continues',
    kindChanged: 'kind-changed',
    inactive: 'inactive',
    groupFull: 'group-full',
    kindNotContinuable: 'kind-not-continuable',
    intervalInvalid: 'interval-invalid',
};

/**
 * One accepted transaction's record inside a group. The snapshot fields name the engine's own published
 * snapshots by identity; the objects themselves are retained by the group's boundary, not by every entry
 * (see the retention note in `history.ts`). A selection is stored exactly as the session supplied it, in
 * the coordinate space of the snapshot it belongs to, and is never rewritten.
 */
export interface HistoryEntryRecord {
    /** The snapshot identity this entry's transaction started from. */
    readonly beforeSnapshotId: string;
    /** The snapshot identity this entry's transaction published. */
    readonly afterSnapshotId: string;
    /** The logical selection held before the transaction, or null when the session held none. */
    readonly beforeSelection: DocumentSelection | null;
    /** The logical selection held after the transaction, or null when the session held none. */
    readonly afterSelection: DocumentSelection | null;
    /** How many commands the accepted transaction actually executed. */
    readonly commandsApplied: number;
    /** The transaction outcome the entry was recorded from: `applied` only. */
    readonly transactionStatus: string;
}

/** A public, frozen summary of one retained group. */
export interface HistoryGroupSummary {
    readonly kind: string;
    readonly entries: HistoryEntryRecord[];
    readonly boundary: 'undo' | 'redo' | 'pending';
}

/**
 * The activation record a history publishes for the state it currently holds. Its identity is fresh for
 * every adoption, including a document load, so a caller holding an activation from before an undo can be
 * told its view is stale rather than being quietly served the new state. The record is frozen by the layer
 * (WE-M1.5-A-R1 WP2), so a caller cannot rewrite what the history believes it holds.
 *
 * WE-M1.5-A-R1 (WP2): two identities are named, and they are deliberately not the same thing.
 *   * `snapshotId` is the identity of the engine snapshot the history has active. After a restoration this is
 *     the fresh snapshot the engine re-published, never the historical state's own object.
 *   * `stateId` is the identity of the historical state the activation stands for - the snapshot named by the
 *     entry or the loaded document. It is what an entry's `beforeSnapshotId` or `afterSnapshotId` matches.
 */
export interface HistoryActivation {
    readonly identity: string;
    readonly snapshotId: string;
    readonly stateId: string;
    readonly sequence: number;
}

/** The published retention accounting of one history (WP4). */
export interface HistoryRetention {
    /** Groups in the undo branch, including the open pending group. */
    undoGroups: number;
    /** Groups in the redo branch. */
    redoGroups: number;
    /** Whether the undo branch holds an open group still accepting coalesced transactions. */
    pendingGroup: boolean;
    /** Entries across both branches. */
    entries: number;
    /** Unique snapshots retained, counted once however many entries share them. */
    uniqueSnapshots: number;
    /**
     * WE-M1.5-A-R1 (WP1): how many retained snapshots could not be measured at all, because the engine's own
     * canonical writer refused them. A failed measurement is never charged as zero cost, and any unmeasurable
     * retained snapshot leaves the history over budget so the entry is reported rather than treated as free.
     */
    unmeasurableSnapshots: number;
    /** Sum of the structural node counts of those unique snapshots. */
    retainedNodes: number;
    /** Sum of the canonical payload byte counts of those unique snapshots. */
    retainedPayloadBytes: number;
    /** How many groups have been retired because a limit was reached. */
    retiredGroups: number;
    /** How many entries were never retainable at all. */
    oversizedEntries: number;
    /**
     * WE-M1.5-A-R1 (WP4): how many groups were removed because their before and after states are canonically
     * equal, so undoing them could not have changed the document. This is not retirement by a limit and is
     * reported separately from `retiredGroups`.
     */
    zeroNetGroupsRemoved: number;
    /** True when a limit has retired anything or an entry was refused retention. */
    truncated: boolean;
}

/** The result of `undo`, `redo` or `activate`. */
export interface HistoryRestoreResult {
    status: string;
    /** The fresh activation for the state now held, null on every non-restored outcome. */
    activation: HistoryActivation | null;
    /** The engine-owned snapshot now held, null on every non-restored outcome. */
    snapshot: Snapshot | null;
    /**
     * The selection now held. Null when the entry stored none, and null when the stored selection failed
     * validation against the restored snapshot - in that case the whole restoration is refused (AD-H06),
     * so a caller never receives a document restored with a caret it cannot trust.
     */
    selection: DocumentSelection | null;
    /** How the stored selection was resolved: `restored`, `absent` or `invalid`. */
    selectionStatus: string;
    /** The group that was adopted, as a frozen summary. */
    group: HistoryGroupSummary | null;
    diagnostics: Finding[];
    truncated: boolean;
}

/** The result of recording one accepted transaction. */
export interface HistoryRecordResult {
    /** Whether an entry was retained. False for `no-change`, for a refusal and for an oversized entry. */
    recorded: boolean;
    /** Why nothing was recorded, when `recorded` is false. Empty string when something was. */
    reason: string;
    /** The group the entry joined, or the kind of the new group it started. */
    groupKind: string;
    /**
     * WE-M1.5-A-R1 (WP3): how each supplied selection was admitted - `stored`, `absent` or `rejected`. An
     * absent selection (the session held none) and a rejected one (the session supplied something that does not
     * belong to the state it names) are different outcomes, and a rejected one is reported at record time rather
     * than being stored and failing at undo time.
     */
    beforeSelectionStatus: string;
    afterSelectionStatus: string;
    /** True when recording this entry retired older groups. */
    truncated: boolean;
    /** The published retention accounting after the record. */
    retention: HistoryRetention;
    diagnostics: Finding[];
}

/** The option record `createHistory` accepts. */
export interface HistoryOptions {
    limits: HistoryLimitOverrides | null;
    /** The bounded grouping policy this history applies (WP5). Null takes the proposed defaults. */
    grouping: HistoryGroupingOverrides | null;
    maxDiagnostics: number | null;
}

/** The grouping policy overrides, shaped so an unset key inherits rather than becoming zero. */
export interface HistoryGroupingOverrides {
    maxGroupLength: number | null;
    inactivityIntervalMs: number | null;
}

/** The allowance family the history layer introduces (WP4). */
export interface HistoryLimits {
    maxHistoryUndoGroups: number;
    maxHistoryRetainedNodes: number;
    maxHistoryRetainedPayloadBytes: number;
}

export interface HistoryLimitOverrides {
    maxHistoryUndoGroups: number | null;
    maxHistoryRetainedNodes: number | null;
    maxHistoryRetainedPayloadBytes: number | null;
}

/** The public surface of one history. The implementation behind it is module-private. */
export interface History {
    readonly identity: string;
    readonly limits: HistoryLimits;
    currentActivation(): HistoryActivation | null;
    recordTransaction(transaction: unknown, options: HistoryRecordOptions | null): HistoryRecordResult;
    undo(options: HistoryGuardOptions | null): HistoryRestoreResult;
    redo(options: HistoryGuardOptions | null): HistoryRestoreResult;
    activate(snapshot: Snapshot, options: HistoryGuardOptions | null): HistoryRestoreResult;
    /** WE-M1.5-A-R1 (WP4): the explicit group boundary. See `HistoryCloseResult` below. */
    closeGroup(): HistoryCloseResult;
    retention(): HistoryRetention;
    groups(): HistoryGroupSummary[];
    dispose(): HistoryDisposeResult;
}

/**
 * The result of `closeGroup` (WE-M1.5-A-R1, WP4). Closing a group ends the undo boundary the open group was
 * forming: it never mutates the document, never records an entry and never touches the redo branch. A group
 * whose before and after states are canonically equal is removed, because undoing it could not change the
 * document; a group that represents a real edit is kept and simply stops accepting further transactions.
 */
export interface HistoryCloseResult {
    status: string;
    /** Whether an open group was closed. */
    closed: boolean;
    /** Whether the closed group was removed as zero-net. */
    zeroNetGroupRemoved: boolean;
    /** How many entries the closed group held. */
    entries: number;
    /** The published retention accounting after the close. */
    retention: HistoryRetention;
    truncated: boolean;
    diagnostics: Finding[];
}

/** The record `recordTransaction` accepts: the selections the session held on each side of the transaction. */
export interface HistoryRecordOptions {
    beforeSelection: DocumentSelection | null;
    afterSelection: DocumentSelection | null;
    /** The grouping kind the session attributes to this transaction. Null means `single`. */
    group: string | null;
    /**
     * The elapsed time since the previous accepted transaction, in whole milliseconds, as the session measured
     * it. The engine never reads a clock of its own, so the grouping decision stays deterministic (AD-10).
     */
    elapsedMs: number | null;
    /**
     * The activation the caller believes is current. WE-M1.5-A-R1 (C01): required by `recordTransaction`; a record
     * the caller cannot prove was applied to the state this history holds would splice a gap into the undo chain.
     */
    expectedActivation: string | null;
}

/**
 * The guard `undo`, `redo` and `activate` accept. WE-M1.5-A-R1 (C01): required by `undo` and `redo`, which cannot
 * tell a caller who is current from one whose guard was dropped without it. `activate` keeps it optional because it
 * is the seam that establishes the first activation: before it runs there is no current activation to compare against.
 * A guard this history published but no longer holds is refused as stale; a guard another history published is refused
 * as a session mismatch; anything else is refused as a malformed guard.
 */
export interface HistoryGuardOptions {
    expectedActivation: string | null;
}

export interface HistoryDisposeResult {
    status: string;
    /** How many snapshots were released by disposal. */
    releasedSnapshots: number;
    diagnostics: Finding[];
}

/** The finding every refusal carries, so a caller sees why rather than an empty answer. */
export function refusalFinding(code: string, message: string): Finding {
    return { code, severity: SEVERITY_ERROR, message, path: null };
}

/** The three ways a restoration can resolve a stored selection. */
export const SELECTION_RESOLUTION = {
    restored: 'restored',
    absent: 'absent',
    invalid: 'invalid',
};

/**
 * The three ways a supplied selection can be admitted at record time (WE-M1.5-A-R1, WP3). `rejected` is
 * distinct from `absent`: the session supplied something, but it does not belong to the state the entry names,
 * so it is dropped and reported instead of being stored and poisoning the chain.
 */
export const SELECTION_ADMISSION = {
    stored: 'stored',
    absent: 'absent',
    rejected: 'rejected',
};
