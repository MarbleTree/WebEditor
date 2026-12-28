// WE-M1.5-A (AD-H01, AD-H02, AD-H03, AD-H04, AD-H06 as amended by the WE-M1.5 review): the bounded snapshot
// history foundation.
//
// A history is an explicitly owned instance created by `createHistory`. There is no global stack, no engine
// singleton and no per-snapshot history: two editor sessions build two histories and neither can observe the
// other's branch (WP3, cross-session isolation).
//
// What an entry holds. An entry names the engine's own before and after snapshots by identity and keeps the
// logical selection the session held on each side of the transaction. The snapshots are the objects the engine
// already published from `applyTransaction`, so recording an entry copies no document state at all (WP2). The
// selections are stored exactly as supplied, in the coordinate space of the snapshot they belong to, and are
// never rewritten: nothing in this layer produces a position mapping, and nothing in it consumes one.
//
// Why retention collapses to group boundaries. Undo and redo operate on groups, so the only states a branch
// can reach are the *before* snapshot of a group's first entry and the *after* snapshot of its last entry.
// Intermediate states inside a group are unreachable by undo, so retaining them would spend the budgets on
// nothing. Each group therefore holds references to two snapshots, and a snapshot shared by an adjacent pair of
// groups is counted once (WP2, WP4).
//
// WE-M1.5-A-R1 (WP1) corrects what the accounting charges. Every snapshot referenced by retained history is counted
// once, including the active snapshot when a retained group references it; only an active document no retained group
// references is left out. A snapshot whose canonical payload cannot be measured is never charged as zero: it is
// published as unmeasurable and leaves the history over budget.
//
// What restoration is. Restoration is a snapshot adoption, not a transaction: it cannot be refused by a
// transaction budget, and it never executes an inverse. WE-M1.5-A-R1 (WP2, H-09) requires the adopted state to be
// a fresh, fully validated, engine-owned snapshot produced by the same validation path every other model goes
// through: the retained historical state is printed canonically, re-loaded and re-published, so the historical
// state's identity and the active snapshot's identity are never the same object. The historical identity is still
// what an entry names, and it is what the activation publishes as `stateId`; the fresh snapshot is what it publishes
// as `snapshotId`. A stored selection is proved against the historical state it was recorded with and then re-qualified
// with the fresh snapshot's own identity through the engine's `snapshotAddress` seam - a coordinate-space re-qualification
// of the same structural path, never a position mapping (WP3: nothing here fabricates forward or inverse mappings).
// A restoration that cannot be completed - a state that cannot be re-published, a selection that will not resolve -
// leaves the branch, the active state and the activation exactly as they were (AD-H06).
//
// WE-M1.5-A-R1 (C01) makes the activation guard mandatory on `recordTransaction`, `undo` and `redo`: a caller that
// sends no guard cannot be told apart from one whose guard was dropped, so the guard is required rather than honoured
// only when supplied. `activate` keeps the optional form because it is the seam that establishes the first activation.
// WE-M1.5-A-R1 (C04) applies the zero-net group decision at every group finalization - an automatic boundary, an
// explicit `closeGroup`, and the branch moves in `undo` and `redo` - so a group that changed nothing net can neither
// consume a user-visible undo step nor be parked in the redo branch.
import { Finding, SEVERITY_ERROR, SEVERITY_WARNING } from '../validation/diagnostics';
import { loadDocument, createSnapshot } from '../api';
import { Snapshot, isOwnedSnapshot, effectiveConstraintsOf } from '../snapshot/snapshot';
import { isOwnedMapping } from '../transactions/mapping';
import { TRANSACTION_STATUS } from '../transactions/types';
import { SnapshotAddress, isSnapshotAddress } from '../traversal/types';
import { LOOKUP_STATUS } from '../identity/types';
import { DocumentSelection, SELECTION_STATUS } from '../selection/types';
import { getSelectionRange } from '../selection/selection';
import {
    HISTORY_STATUS, HISTORY_CODE, GROUPING_DECISION, GROUP_KIND, SELECTION_RESOLUTION, SELECTION_ADMISSION,
    HistoryEntryRecord, HistoryGroupSummary, HistoryActivation, HistoryRetention,
    HistoryRestoreResult, HistoryRecordResult, HistoryDisposeResult, HistoryCloseResult,
    HistoryRecordOptions, HistoryGuardOptions, History,
    refusalFinding,
} from './types';
import { normalizeHistorySettings, HistoryLimits } from './limits';
import { evaluateGrouping, normalizeGroupingPolicy, GroupingPolicy } from './grouping';

/**
 * Authenticity is recorded at runtime, exactly as it is for a snapshot: a hand-built look-alike that skipped
 * the factory is refused by the query surface rather than answered with whatever state it happens to carry.
 */
const OWNED_HISTORIES = new WeakSet<object>();

export function isOwnedHistory(candidate: unknown): boolean {
    return candidate !== null && typeof candidate === 'object' && OWNED_HISTORIES.has(candidate);
}

/** The opaque identity prefix for one history. It is never derived from a revision or a document identity. */
let HISTORY_SEQUENCE = 0;

function nextHistoryToken(): string {
    HISTORY_SEQUENCE += 1;
    return 'history:' + HISTORY_SEQUENCE.toString(36) + ':' + Math.random().toString(36).slice(2, 10);
}

/** The UTF-8 byte length of a canonical payload, without depending on Node's Buffer (this code is browser-targeted). */
function utf8ByteLength(text: string): number {
    let bytes = 0;
    for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index);
        if (code < 0x80) {
            bytes += 1;
        } else if (code < 0x800) {
            bytes += 2;
        } else if (code < 0xd800 || code >= 0xe000) {
            bytes += 3;
        } else {
            // A surrogate pair is one four-byte sequence; skip its trailing half so it is not counted twice.
            bytes += 4;
            index += 1;
        }
    }

    return bytes;
}

/** One recorded transaction inside a group. */
interface HistoryEntry {
    beforeSnapshotId: string;
    afterSnapshotId: string;
    beforeSelection: DocumentSelection | null;
    afterSelection: DocumentSelection | null;
    commandsApplied: number;
    transactionStatus: string;
}

/** One undo group: the boundary snapshots its branch can reach, and the entries it holds. */
interface HistoryGroup {
    kind: string;
    entries: HistoryEntry[];
    boundaryBeforeId: string;
    boundaryAfterId: string;
    /**
     * WE-M1.5-A-R1 (C04): whether this group changed anything net, decided once when it stops accepting entries and
     * cached so the canonical writer is not run on the same pair of boundaries again. Null means the group is still
     * open, or the decision could not be made because a boundary could not be printed.
     */
    zeroNet: boolean | null;
}

/** A snapshot this history holds a reference to, with its measured cost. */
interface RetainedSnapshot {
    snapshot: Snapshot;
    nodes: number;
    payloadBytes: number;
    /**
     * True when the engine's canonical writer refused this snapshot, so its payload could not be measured. A
     * failed measurement is never charged as zero cost (WE-M1.5-A-R1 WP1): the record is published as unmeasurable
     * and keeps the history over budget until it is retired.
     */
    unmeasurable: boolean;
    refs: number;
}

/** The transaction result read once, with every proof run on the captured values (CP-04). */
interface CapturedTransaction {
    status: string;
    snapshot: Snapshot | null;
    originSnapshotId: string;
    resultSnapshotId: string;
    commandsApplied: number;
}

export interface HistoryResult {
    ok: boolean;
    history: History | null;
    diagnostics: Finding[];
}

/**
 * Create one history. The allowance record is proved before anything is read, and a malformed budget refuses
 * construction rather than silently adopting a default.
 */
export function createHistory(options: unknown): HistoryResult {
    const settings = normalizeHistorySettings(options);
    if (!settings.ok) {
        return { ok: false, history: null, diagnostics: settings.diagnostics };
    }

    const record = options !== null && typeof options === 'object' && !Array.isArray(options)
        ? (options as Record<string, unknown>)
        : null;
    const grouping = normalizeGroupingPolicy(record === null ? null : record.grouping);
    if (!grouping.ok) {
        return { ok: false, history: null, diagnostics: grouping.diagnostics };
    }

    const history = new OwnedHistory(settings.limits, grouping.policy, settings.maxDiagnostics);
    OWNED_HISTORIES.add(history);
    return { ok: true, history, diagnostics: [] };
}

class OwnedHistory implements History {
    #identity: string = 'history:unbound';
    #limits: HistoryLimits;
    #grouping: GroupingPolicy;
    #maxDiagnostics: number;

    #disposed = false;
    #sequence = 0;

    /** The state this history currently holds, with the activation that names it. Null until `activate`. */
    #active: { snapshot: Snapshot; activation: HistoryActivation } | null = null;

    /** The undo branch, oldest first. The last group is the one still accepting coalesced transactions. */
    #undoGroups: HistoryGroup[] = [];
    /** The redo branch, in the order groups were retired from undo; the last is the next to redo. */
    #redoGroups: HistoryGroup[] = [];

    /** The group the next accepted transaction joins, or null when it must start a new one. */
    #openGroup: HistoryGroup | null = null;

    /** The snapshots this history holds references to, keyed by engine identity, with their measured cost. */
    #retained: Map<string, RetainedSnapshot> = new Map();

    /** True when the undo branch was severed rather than emptied, so `undo` must not report a plain empty branch. */
    #anchorUnavailable = false;

    #retiredGroups = 0;
    #oversizedEntries = 0;
    #zeroNetGroupsRemoved = 0;
    #truncated = false;

    constructor(limits: HistoryLimits, grouping: GroupingPolicy, maxDiagnostics: number) {
        this.#limits = limits;
        this.#grouping = grouping;
        this.#maxDiagnostics = maxDiagnostics;
        this.#identity = nextHistoryToken();
    }

    get identity(): string {
        return this.#identity;
    }

    get limits(): HistoryLimits {
        return this.#limits;
    }

    currentActivation(): HistoryActivation | null {
        if (this.#disposed || this.#active === null) {
            return null;
        }

        return this.#active.activation;
    }

    // --------------------------------------------------------------------------- activation

    /**
     * Establish the state this history holds. This is the document-loading seam: activating a snapshot whose
     * identity differs from the current one clears both branches, because a history of another document cannot
     * describe this one (WP3). Activating the same identity refreshes the activation without discarding the
     * branch, which is what lets a session re-assert its current state after a non-editing operation.
     */
    activate(snapshot: Snapshot, options: HistoryGuardOptions | null): HistoryRestoreResult {
        if (this.#disposed) {
            return this.#refuse(HISTORY_STATUS.disposed, HISTORY_CODE.disposed, 'this history has been disposed, so it holds no state to activate.');
        }

        if (!isOwnedSnapshot(snapshot)) {
            return this.#refuse(HISTORY_STATUS.refused, HISTORY_CODE.unowned, 'a history can only hold a snapshot the engine published; the supplied value is not one, so it would make an unvalidated object the document source.');
        }

        const guard = this.#guard(options);
        if (guard !== null) {
            return guard;
        }

        if (this.#active !== null && this.#active.snapshot.identity !== snapshot.identity) {
            this.#clearBranches();
        }

        this.#adopt(snapshot, snapshot.identity);
        this.#enforceBudgets(false, false);
        return this.#restoreResult(snapshot, null, SELECTION_RESOLUTION.absent, null);
    }

    // --------------------------------------------------------------------------- recording

    /**
     * Record one accepted transaction result. The forward edit is never refused because of retention: by the
     * time this is called the engine has already committed the edit, and a history that cannot keep up reports
     * that rather than undoing work the user did (WP4).
     *
     * WE-M1.5-A-R1 (C01): the activation guard is required. Recording an entry the caller cannot prove was applied
     * to the state this history holds is what lets a stale caller splice a gap into the undo chain, so a missing,
     * null, malformed, stale or foreign guard refuses the record before the transaction is read.
     */
    recordTransaction(transaction: unknown, options: HistoryRecordOptions | null): HistoryRecordResult {
        if (this.#disposed) {
            return this.#recordRefusal(HISTORY_CODE.disposed, 'this history has been disposed, so it records nothing.');
        }

        const fault = this.#guardFault(options);
        if (fault !== null) {
            return this.#recordRefusal(fault.code, fault.message);
        }

        const captured = this.#captureTransaction(transaction);
        if (captured === null) {
            return this.#recordRefusal(HISTORY_CODE.transactionInvalid, 'a history records the result an engine transaction published; the supplied value is not such a result, so its before and after states cannot be named.');
        }

        if (captured.status !== TRANSACTION_STATUS.applied) {
            // A refused or no-change transaction leaves both branches exactly as they were (WP3). This is an
            // expected outcome rather than a fault, so it carries no diagnostic.
            return this.#recordOutcome(false, captured.status === TRANSACTION_STATUS.noChange ? 'no-change' : 'not-applied', '');
        }

        if (captured.snapshot === null) {
            return this.#recordRefusal(HISTORY_CODE.transactionInvalid, 'the transaction result reports that it applied its commands but published no snapshot, so the state it describes cannot be named.');
        }

        if (this.#active === null) {
            return this.#recordRefusal(HISTORY_CODE.originStale, 'no state has been activated in this history, so there is no before state for this transaction to have started from.');
        }

        if (captured.originSnapshotId !== this.#active.snapshot.identity) {
            return this.#recordRefusal(HISTORY_CODE.originStale, 'the transaction this caller describes started from a state other than the one this history holds, so recording it would splice a gap into the undo chain.');
        }

        if (captured.resultSnapshotId !== captured.snapshot.identity) {
            return this.#recordRefusal(HISTORY_CODE.transactionInvalid, 'the transaction result names a mapping whose result snapshot is not the snapshot it published, so the pair of states it describes cannot be trusted.');
        }

        const originSnapshot = this.#active.snapshot;

        const placement = this.#place(options);
        if (placement === null) {
            return this.#recordRefusal(HISTORY_CODE.groupInvalid, 'the grouping kind this caller supplied is not one the history contract names, so no undo boundary can be decided for this transaction.');
        }

        return this.#commit(captured, placement, options, originSnapshot);
    }

    /** Read the transaction result once, and prove its shape on the captured values. */
    #captureTransaction(candidate: unknown): CapturedTransaction | null {
        if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) {
            return null;
        }

        const record = candidate as Record<string, unknown>;
        const status = record.status;
        const snapshot = record.snapshot;
        const mapping = record.mapping;
        const commandsApplied = record.commandsApplied;
        if (typeof status !== 'string' || !Number.isSafeInteger(commandsApplied) || (commandsApplied as number) < 0) {
            return null;
        }

        // WE-M1.5-A-R1 (WP3): the status has to be one the transaction contract publishes. A status string the
        // engine never names is a fabricated result rather than an outcome this layer simply does not recognise.
        if (status !== TRANSACTION_STATUS.applied && status !== TRANSACTION_STATUS.noChange
            && status !== TRANSACTION_STATUS.refused && status !== TRANSACTION_STATUS.invalid
            && status !== TRANSACTION_STATUS.mismatch) {
            return null;
        }

        if (snapshot !== null && snapshot !== undefined && !isOwnedSnapshot(snapshot)) {
            return null;
        }

        if (status !== TRANSACTION_STATUS.applied) {
            // A transaction that changed nothing, or that was refused, publishes no new snapshot. Its
            // outcome is still worth naming to the caller, so it is captured with empty state identities rather
            // than being rejected as a malformed result.
            return { status, snapshot: null, originSnapshotId: '', resultSnapshotId: '', commandsApplied: commandsApplied as number };
        }

        // WE-M1.5-A-R1 (WP3): an applied result must carry a mapping the mapping layer actually published. A
        // hand-built record with the right field names is refused here, so history can never be made to describe
        // a pair of states the engine never established a transaction between.
        if (!isOwnedSnapshot(snapshot) || !isOwnedMapping(mapping)) {
            return null;
        }

        const mappingRecord = mapping as Record<string, unknown>;
        const originSnapshotId = mappingRecord.originSnapshotId;
        const resultSnapshotId = mappingRecord.resultSnapshotId;
        const mappingIdentity = mappingRecord.identity;
        if (typeof originSnapshotId !== 'string' || typeof resultSnapshotId !== 'string'
            || typeof mappingIdentity !== 'string' || mappingIdentity === '') {
            return null;
        }

        // `applied` with no command executed is not a shape the accepted transaction contract produces: a list
        // that executed nothing is reported as `no-change`, so a zero count under `applied` is a fabricated count.
        if ((commandsApplied as number) < 1) {
            return null;
        }

        return {
            status,
            snapshot: snapshot as Snapshot,
            originSnapshotId,
            resultSnapshotId,
            commandsApplied: commandsApplied as number,
        };
    }

    /** Decide which group this transaction lands in, using the bounded grouping policy. */
    #place(options: HistoryRecordOptions | null): { kind: string; continues: boolean } | null {
        const supplied = options === null || options === undefined || options.group === null || options.group === undefined
            ? GROUP_KIND.single
            : options.group;
        if (typeof supplied !== 'string') {
            return null;
        }

        const elapsedSupplied = options === null || options === undefined ? null : options.elapsedMs;
        const elapsed = elapsedSupplied === null || elapsedSupplied === undefined
            ? null
            : typeof elapsedSupplied === 'number' ? elapsedSupplied : Number.NaN;
        const previous = this.#openGroup === null
            ? null
            : { kind: this.#openGroup.kind, groupLength: this.#openGroup.entries.length };
        const decision = evaluateGrouping(this.#grouping, previous, { kind: supplied }, elapsed);
        if (decision.decision === GROUPING_DECISION.refused) {
            return null;
        }

        return { kind: supplied, continues: decision.decision === GROUPING_DECISION.continue };
    }

    /**
     * Append the entry to its group, then make the branch fit the budgets. Retiring the oldest groups is
     * preferred to refusing the record; when even the newest group cannot fit, the entry is reported as
     * unretainable and the chain is severed at the newest point rather than left describing states that cannot
     * be reached.
     */
    #commit(captured: CapturedTransaction, placement: { kind: string; continues: boolean }, options: HistoryRecordOptions | null, origin: Snapshot): HistoryRecordResult {
        // The caller proved this snapshot non-null before reaching here.
        const after = captured.snapshot as Snapshot;
        const dropped: Finding[] = [];

        // An accepted document-changing edit discards the redo branch. This is not conditioned on the grouping
        // context: a session may activate a state and then edit it, and the forward edit still makes the states
        // parked in the redo branch unreachable.
        if (this.#redoGroups.length > 0) {
            for (const abandoned of this.#redoGroups) {
                this.#release(abandoned.boundaryBeforeId);
                this.#release(abandoned.boundaryAfterId);
            }

            this.#redoGroups = [];
        }

        // WE-M1.5-A-R1 (WP3): each supplied selection is proved against the snapshot its side of the transaction
        // belongs to - the origin for the before selection, the published result for the after one - before it is
        // stored. A selection qualified with any other snapshot, or one that does not resolve, is dropped and
        // reported now rather than stored and failing at undo time, where it would poison the chain.
        const beforeSelection = this.#captureSelection(options === null ? null : options.beforeSelection, origin, dropped);
        const afterSelection = this.#captureSelection(options === null ? null : options.afterSelection, after, dropped);
        const entry: HistoryEntry = {
            beforeSnapshotId: captured.originSnapshotId,
            afterSnapshotId: after.identity,
            beforeSelection: beforeSelection.selection,
            afterSelection: afterSelection.selection,
            commandsApplied: captured.commandsApplied,
            transactionStatus: TRANSACTION_STATUS.applied,
        };

        const openGroup = this.#openGroup;

        // WE-M1.5-A-R1 (C04): an automatic boundary finalizes the group it ends, exactly as an explicit `closeGroup`
        // does. A group that changed nothing net is removed at that moment, so it can never sit in the undo branch
        // waiting to consume a step the user did not ask for, nor be moved into the redo branch by a later undo.
        if (openGroup !== null && !placement.continues) {
            this.#finalizeOpenGroup();
        }

        const group: HistoryGroup = openGroup !== null && placement.continues
            ? openGroup
            : { kind: placement.kind, entries: [], boundaryBeforeId: captured.originSnapshotId, boundaryAfterId: after.identity, zeroNet: null };
        const continues = group === openGroup;
        if (!continues) {
            this.#undoGroups.push(group);
            this.#openGroup = group;
        }

        const previousAfterId = continues ? group.boundaryAfterId : '';
        group.entries.push(entry);
        group.boundaryAfterId = after.identity;

        // A group only ever exposes two states: undo reaches its before boundary, redo reaches its after boundary.
        // When the group continues, its before boundary is unchanged and already held, and the state the previous
        // entry published has become an intermediate inside the group - reachable by neither operation - so that
        // reference is dropped as the new after boundary takes its place. Only a fresh group has to acquire the
        // state the caller came from.
        if (continues) {
            this.#release(previousAfterId);
        } else {
            this.#acquire(origin);
        }

        this.#acquire(after);

        if (this.#enforceBudgets(true, false)) {
            this.#adopt(after, after.identity);
            return {
                recorded: true,
                reason: '',
                groupKind: group.kind,
                beforeSelectionStatus: beforeSelection.admission,
                afterSelectionStatus: afterSelection.admission,
                truncated: this.#truncated,
                retention: this.retention(),
                diagnostics: this.#bound(dropped),
            };
        }

        // The entry cannot be retained at all. The forward edit still stands - the history follows the document -
        // but nothing can be undone past this point.
        this.#oversizedEntries += 1;
        this.#truncated = true;
        this.#sever();
        this.#adopt(after, after.identity);
        return {
            recorded: false,
            reason: HISTORY_CODE.entryOversized,
            groupKind: group.kind,
            beforeSelectionStatus: beforeSelection.admission,
            afterSelectionStatus: afterSelection.admission,
            truncated: true,
            retention: this.retention(),
            diagnostics: this.#bound(dropped.concat([{
                code: HISTORY_CODE.entryOversized,
                severity: SEVERITY_ERROR,
                message: 'the state this transaction published cannot be retained inside the history budgets even with every older group retired, so the undo branch is severed here rather than describing a state that cannot be restored.',
                path: null,
            }])),
        };
    }

    // --------------------------------------------------------------------------- restoration

    /**
     * Undo the newest undo group. Nothing is mutated until the restoration is known to be safe: the target
     * state must be retained and the group's stored selection must resolve against it, and a failure of either
     * leaves the branch, the active state and the activation exactly as they were (AD-H06 atomicity).
     */
    undo(options: HistoryGuardOptions | null): HistoryRestoreResult {
        if (this.#disposed) {
            return this.#refuse(HISTORY_STATUS.disposed, HISTORY_CODE.disposed, 'this history has been disposed, so it holds no state to undo.');
        }

        // WE-M1.5-A-R1 (C01): the guard is required, and it also answers the no-activation case, since a history
        // that has never activated a state has no current activation any guard could name.
        const fault = this.#guardFault(options);
        if (fault !== null) {
            return this.#refuse(fault.status, fault.code, fault.message);
        }

        if (this.#undoGroups.length === 0) {
            if (this.#anchorUnavailable) {
                return this.#refuse(HISTORY_STATUS.unavailable, HISTORY_CODE.anchorUnavailable, 'the undo branch was severed by retention, so the state this edit started from is no longer retained and cannot be restored.');
            }

            return this.#noEntry();
        }

        // WE-M1.5-A-R1 (C04): a group that changed nothing net is not a step the user can take, so undo skips past
        // it rather than spending the call on it. The decision is cached on the group and mutates nothing observable;
        // the groups themselves are dropped only once this undo is known to proceed, so a refusal still leaves the
        // branch exactly as it was (AD-H06).
        let skipped = 0;
        while (skipped < this.#undoGroups.length && this.#zeroNetGroup(this.#undoGroups[this.#undoGroups.length - 1 - skipped])) {
            skipped += 1;
        }

        if (skipped === this.#undoGroups.length) {
            for (let index = 0; index < skipped; index += 1) {
                this.#dropZeroNetGroup(this.#undoGroups[this.#undoGroups.length - 1]);
            }

            this.#enforceBudgets(false, true);
            return this.#noEntry();
        }

        const group = this.#undoGroups[this.#undoGroups.length - 1 - skipped];
        const target = this.#retained.get(group.boundaryBeforeId);
        if (target === undefined) {
            return this.#refuse(HISTORY_STATUS.unavailable, HISTORY_CODE.anchorUnavailable, 'the state this undo group would restore is no longer retained, so it cannot be adopted.');
        }

        const selection = group.entries[0].beforeSelection;
        const resolution = this.#validateSelection(target.snapshot, selection);
        if (resolution === SELECTION_RESOLUTION.invalid) {
            return this.#refuse(HISTORY_STATUS.refused, HISTORY_CODE.selectionInvalid, 'the selection stored in this undo group does not resolve against the state it would restore, so the document would come back with a caret that cannot be placed; the restoration is refused rather than half-applied.');
        }

        // WE-M1.5-A-R1 (WP2, H-09): the historical state is re-published as a fresh engine-owned snapshot through
        // the engine's own load-and-validate path, and the stored selection is re-qualified with that snapshot. A
        // failure of either leaves the branch, the active state and the activation exactly as they were.
        const prepared = this.#prepareRestoration(target.snapshot, selection);
        if (!prepared.ok) {
            return this.#refuse(HISTORY_STATUS.refused, prepared.code, prepared.message);
        }

        // The skipped groups are dropped now that the restoration is known to be safe, and the group being undone
        // is released from the open-group slot along with them.
        for (let index = 0; index < skipped; index += 1) {
            this.#dropZeroNetGroup(this.#undoGroups[this.#undoGroups.length - 1]);
        }

        this.#undoGroups.pop();
        this.#redoGroups.push(group);
        this.#openGroup = null;
        this.#enforceBudgets(false, true);

        if (prepared.unchanged) {
            // WE-M1.5-A-R1 (WP4): this group's before state is canonically the state already held, so undoing it
            // would change no content. The branch still moves, so the branch structure stays truthful, but no
            // restoration is reported and no state is adopted. WE-M1.5-A-R1 (C04) makes this the defensive backstop
            // rather than the normal outcome: a group whose boundaries are canonically equal is dropped by the skip
            // loop above instead of being moved into the redo branch to be reported as a no-change.
            return {
                status: HISTORY_STATUS.noChange,
                activation: null,
                snapshot: null,
                selection: null,
                selectionStatus: SELECTION_RESOLUTION.absent,
                group: this.#summarize(group, 'redo'),
                diagnostics: [],
                truncated: this.#truncated,
            };
        }

        this.#adopt(prepared.fresh as Snapshot, group.boundaryBeforeId);
        return this.#restoreResult(prepared.fresh as Snapshot, prepared.selection, prepared.resolution, this.#summarize(group, 'redo'));
    }

    /** Redo the newest redo group, with the same atomicity and the same validation against the restored target. */
    redo(options: HistoryGuardOptions | null): HistoryRestoreResult {
        if (this.#disposed) {
            return this.#refuse(HISTORY_STATUS.disposed, HISTORY_CODE.disposed, 'this history has been disposed, so it holds no state to redo.');
        }

        // WE-M1.5-A-R1 (C01): the guard is required, and answers the no-activation case as `undo` does.
        const fault = this.#guardFault(options);
        if (fault !== null) {
            return this.#refuse(fault.status, fault.code, fault.message);
        }

        if (this.#redoGroups.length === 0) {
            if (this.#anchorUnavailable) {
                return this.#refuse(HISTORY_STATUS.unavailable, HISTORY_CODE.anchorUnavailable, 'the redo branch was severed by retention, so the state this redo would return to is no longer retained.');
            }

            return this.#noEntry();
        }

        const group = this.#redoGroups[this.#redoGroups.length - 1];
        const target = this.#retained.get(group.boundaryAfterId);
        if (target === undefined) {
            return this.#refuse(HISTORY_STATUS.unavailable, HISTORY_CODE.anchorUnavailable, 'the state this redo group would return to is no longer retained, so it cannot be adopted.');
        }

        const selection = group.entries[group.entries.length - 1].afterSelection;
        const resolution = this.#validateSelection(target.snapshot, selection);
        if (resolution === SELECTION_RESOLUTION.invalid) {
            return this.#refuse(HISTORY_STATUS.refused, HISTORY_CODE.selectionInvalid, 'the selection stored in this redo group does not resolve against the state it would return to, so the restoration is refused rather than half-applied.');
        }

        const prepared = this.#prepareRestoration(target.snapshot, selection);
        if (!prepared.ok) {
            return this.#refuse(HISTORY_STATUS.refused, prepared.code, prepared.message);
        }

        // WE-M1.5-A-R1 (C04): this branch move ends the group that was still open on the undo side, so the zero-net
        // decision runs here too. A group that changed nothing net is dropped rather than left in the undo branch
        // waiting to consume a step the user did not ask for. No skip loop is needed on the redo side: a group only
        // reaches the redo branch through `undo`, which has already decided it is not zero-net.
        this.#finalizeOpenGroup();

        this.#redoGroups.pop();
        this.#undoGroups.push(group);
        this.#openGroup = null;
        this.#enforceBudgets(true, false);

        if (prepared.unchanged) {
            return {
                status: HISTORY_STATUS.noChange,
                activation: null,
                snapshot: null,
                selection: null,
                selectionStatus: SELECTION_RESOLUTION.absent,
                group: this.#summarize(group, 'undo'),
                diagnostics: [],
                truncated: this.#truncated,
            };
        }

        this.#adopt(prepared.fresh as Snapshot, group.boundaryAfterId);
        return this.#restoreResult(prepared.fresh as Snapshot, prepared.selection, prepared.resolution, this.#summarize(group, 'undo'));
    }

    // --------------------------------------------------------------------------- group boundaries

    /**
     * WE-M1.5-A-R1 (C04): decide once whether a group changed anything net, and cache the answer on the group so the
     * canonical writer is never run twice on the same pair of boundaries. Equivalence is the engine's own canonical
     * writer on the two boundary states - never a stored length, a revision number or a snapshot identity. A group
     * whose boundaries are canonically equal is not a step the user can observe, so it is removed rather than kept.
     * A boundary that cannot be printed leaves the answer undecided: the layer will not claim a change it cannot prove
     * either way, and the restoration path refuses that state on its own terms.
     */
    #zeroNetGroup(group: HistoryGroup): boolean {
        if (group.zeroNet !== null) {
            return group.zeroNet;
        }

        const before = this.#retained.get(group.boundaryBeforeId);
        const after = this.#retained.get(group.boundaryAfterId);
        if (before === undefined || after === undefined) {
            return false;
        }

        const beforeText = before.snapshot.canonicalText();
        const afterText = after.snapshot.canonicalText();
        if (!beforeText.ok || !afterText.ok) {
            return false;
        }

        group.zeroNet = beforeText.text === afterText.text;
        return group.zeroNet;
    }

    /** Remove a group that changed nothing net from the undo branch and release the references it held. */
    #dropZeroNetGroup(group: HistoryGroup): void {
        const index = this.#undoGroups.indexOf(group);
        if (index === -1) {
            return;
        }

        this.#undoGroups.splice(index, 1);
        if (this.#openGroup === group) {
            this.#openGroup = null;
        }

        this.#release(group.boundaryBeforeId);
        this.#release(group.boundaryAfterId);
        this.#zeroNetGroupsRemoved += 1;
    }

    /**
     * Finalize the group that is still open. Every path that ends a group runs the same decision, so a zero-net group
     * cannot survive to the undo branch or the redo branch merely because no caller called `closeGroup` (C04).
     */
    #finalizeOpenGroup(): boolean {
        const group = this.#openGroup;
        if (group === null) {
            return false;
        }

        this.#openGroup = null;
        if (!this.#zeroNetGroup(group)) {
            return false;
        }

        this.#dropZeroNetGroup(group);
        return true;
    }

    /**
     * Close the open group (WE-M1.5-A-R1, WP4). This is the explicit boundary mechanism the browser integration
     * (WE-M1.5-C) calls when it wants the next accepted transaction to start a new undo group. Closing does not
     * mutate the document, does not record an entry, and does not touch the redo branch, so a real forward edit
     * that was already recorded still invalidates redo.
     *
     * A group whose before and after states are canonically equal is removed rather than kept: undoing it could
     * not change the document, so retaining it would spend the budgets on a state the user cannot be returned to
     * in any meaningful sense. Equivalence is decided by the engine's own canonical writer, never by a stored
     * length or a revision number.
     */
    closeGroup(): HistoryCloseResult {
        if (this.#disposed) {
            return {
                status: HISTORY_STATUS.disposed,
                closed: false,
                zeroNetGroupRemoved: false,
                entries: 0,
                retention: this.retention(),
                truncated: this.#truncated,
                diagnostics: [refusalFinding(HISTORY_CODE.disposed, 'this history has been disposed, so there is no open group to close.')],
            };
        }

        const group = this.#openGroup;
        if (group === null) {
            return {
                status: HISTORY_STATUS.noGroup,
                closed: false,
                zeroNetGroupRemoved: false,
                entries: 0,
                retention: this.retention(),
                truncated: this.#truncated,
                diagnostics: [],
            };
        }

        this.#openGroup = null;

        let zeroNetGroupRemoved = false;
        if (this.#zeroNetGroup(group)) {
            this.#dropZeroNetGroup(group);
            zeroNetGroupRemoved = true;
        }

        this.#enforceBudgets(false, false);
        return {
            status: HISTORY_STATUS.closed,
            closed: true,
            zeroNetGroupRemoved,
            entries: group.entries.length,
            retention: this.retention(),
            truncated: this.#truncated,
            diagnostics: [],
        };
    }

    // --------------------------------------------------------------------------- retention

    /**
     * The published accounting. WE-M1.5-A-R1 (WP1) counts every snapshot referenced by retained history exactly
     * once, including the active snapshot when a retained group references it: the active state is the after
     * boundary of the newest group, so leaving it out under-charged the budgets by a whole document. A document that
     * is merely active, with no retained group referencing it, is still not charged - that would make the largest
     * document a history can describe depend on its own size, which would be an artificial document limit (WP4).
     */
    retention(): HistoryRetention {
        const measured = this.#measure();
        let entries = 0;
        for (const group of this.#undoGroups) {
            entries += group.entries.length;
        }

        for (const group of this.#redoGroups) {
            entries += group.entries.length;
        }

        return {
            undoGroups: this.#undoGroups.length,
            redoGroups: this.#redoGroups.length,
            pendingGroup: this.#openGroup !== null,
            entries,
            uniqueSnapshots: measured.uniqueSnapshots,
            unmeasurableSnapshots: measured.unmeasurable,
            retainedNodes: measured.nodes,
            retainedPayloadBytes: measured.payloadBytes,
            retiredGroups: this.#retiredGroups,
            oversizedEntries: this.#oversizedEntries,
            zeroNetGroupsRemoved: this.#zeroNetGroupsRemoved,
            truncated: this.#truncated,
        };
    }

    /** The retained groups, oldest undo group first, with the still-open group marked as pending. */
    groups(): HistoryGroupSummary[] {
        const summaries: HistoryGroupSummary[] = [];
        for (let index = 0; index < this.#undoGroups.length; index += 1) {
            const group = this.#undoGroups[index];
            summaries.push(this.#summarize(group, this.#openGroup === group ? 'pending' : 'undo'));
        }

        for (const group of this.#redoGroups) {
            summaries.push(this.#summarize(group, 'redo'));
        }

        return summaries;
    }

    // --------------------------------------------------------------------------- disposal

    /**
     * Release every reference this history holds. The snapshots themselves are immutable and may still be held
     * by their own callers; what disposal guarantees is that the history no longer keeps any of them reachable,
     * so nothing it retained survives on the heap on its account (WP3).
     */
    dispose(): HistoryDisposeResult {
        if (this.#disposed) {
            return { status: HISTORY_STATUS.disposed, releasedSnapshots: 0, diagnostics: [] };
        }

        const released = this.#retained.size;
        this.#clearBranches();
        this.#retained.clear();
        this.#active = null;
        this.#disposed = true;
        return { status: HISTORY_STATUS.disposed, releasedSnapshots: released, diagnostics: [] };
    }

    // --------------------------------------------------------------------------- internals

    /** Compare-and-set on the activation the caller believes is current, as `activate` accepts it (optional). */
    #guard(options: HistoryGuardOptions | null): HistoryRestoreResult | null {
        if (options === null || options === undefined || options.expectedActivation === null || options.expectedActivation === undefined) {
            return null;
        }

        const current = this.#active === null ? null : this.#active.activation.identity;
        if (typeof options.expectedActivation !== 'string' || options.expectedActivation !== current) {
            return this.#refuse(HISTORY_STATUS.refused, HISTORY_CODE.activationStale, 'the activation this caller supplied is not the activation this history currently holds, so the state it believes is current has already moved on.');
        }

        return null;
    }

    /**
     * WE-M1.5-A-R1 (C01): the mandatory form of the guard, required by `recordTransaction`, `undo` and `redo`.
     *
     * `activate` is the seam that establishes the first activation, so it keeps the optional compare-and-set above;
     * every other operation has a current activation to name or refuses. The faults are named apart rather than
     * collapsed into one refusal: a guard carrying this history's own identity prefix is stale (the caller is looking
     * at a state that has already moved on), a guard carrying another history's prefix is a cross-session mix-up,
     * and anything else is a guard this engine never published the shape of. Activation identities are minted as
     * `activation:<history identity>:<sequence>`, so that distinction is decidable from the string itself.
     */
    #guardFault(options: HistoryGuardOptions | null): { status: string; code: string; message: string } | null {
        if (this.#active === null) {
            return {
                status: HISTORY_STATUS.refused,
                code: HISTORY_CODE.originStale,
                message: 'no state has been activated in this history, so there is no current activation any guard could name and nothing is changed.',
            };
        }

        if (options === null || options === undefined) {
            return {
                status: HISTORY_STATUS.invalid,
                code: HISTORY_CODE.historyInvalid,
                message: 'this operation requires the activation its caller believes is current; with no guard at all the history cannot tell a caller who is current from one whose guard was dropped, so nothing is changed.',
            };
        }

        const supplied = options.expectedActivation;
        if (supplied === null || supplied === undefined) {
            return {
                status: HISTORY_STATUS.invalid,
                code: HISTORY_CODE.historyInvalid,
                message: 'the activation guard is required and was sent as no activation; a caller that cannot name the state it believes is current is refused rather than served a state it may have moved past.',
            };
        }

        if (typeof supplied !== 'string' || supplied === '') {
            return {
                status: HISTORY_STATUS.invalid,
                code: HISTORY_CODE.historyInvalid,
                message: 'the activation guard is not an activation identity this engine publishes the shape of, so it cannot be compared against the state this history holds.',
            };
        }

        const current = this.#active.activation.identity;
        if (supplied === current) {
            return null;
        }

        if (supplied.startsWith('activation:' + this.#identity + ':')) {
            return {
                status: HISTORY_STATUS.refused,
                code: HISTORY_CODE.activationStale,
                message: 'the activation this caller supplied was published by this history but is not the activation it currently holds, so the state it believes is current has already moved on.',
            };
        }

        if (supplied.startsWith('activation:')) {
            return {
                status: HISTORY_STATUS.refused,
                code: HISTORY_CODE.sessionMismatch,
                message: 'the activation this caller supplied was published by a different history, so this caller is holding another session\'s view of the current state; nothing is changed in this one.',
            };
        }

        return {
            status: HISTORY_STATUS.invalid,
            code: HISTORY_CODE.historyInvalid,
            message: 'the activation guard is not an activation identity this engine publishes the shape of, so it cannot be compared against the state this history holds.',
        };
    }

    /**
     * Mint a fresh activation for the state now held. The engine's snapshot identity is immutable and is never
     * rewritten: what is fresh is the history's own claim about which state it holds, which is what a caller
     * compares against. A stale claim is refused rather than quietly served.
     *
     * WE-M1.5-A-R1 (WP2): the record is frozen, so a caller cannot rewrite what this history believes it holds,
     * and it names two identities - the active engine snapshot and the historical state it stands for. After a
     * restoration those are different objects by construction.
     */
    #adopt(snapshot: Snapshot, stateId: string): void {
        this.#sequence += 1;
        this.#active = {
            snapshot,
            activation: Object.freeze({
                identity: 'activation:' + this.#identity + ':' + this.#sequence.toString(36),
                snapshotId: snapshot.identity,
                stateId,
                sequence: this.#sequence,
            }) as HistoryActivation,
        };
    }

    /**
     * Take a reference to a snapshot, measuring its cost the first time it is retained. WE-M1.5-A-R1 (WP1): a
     * snapshot the engine's canonical writer refuses is recorded as unmeasurable rather than as a zero-cost
     * state, because treating a failed measurement as free would let an unbounded document into the budgets.
     */
    #acquire(snapshot: Snapshot): void {
        const id = snapshot.identity;
        const existing = this.#retained.get(id);
        if (existing !== undefined) {
            existing.refs += 1;
            return;
        }

        const canonical = snapshot.canonicalText();
        this.#retained.set(id, {
            snapshot,
            nodes: snapshot.structuralNodeCount(),
            payloadBytes: canonical.ok ? utf8ByteLength(canonical.text) : 0,
            unmeasurable: !canonical.ok,
            refs: 1,
        });
    }

    /** Drop a reference, releasing the snapshot itself once nothing in any branch needs it. */
    #release(id: string): void {
        const existing = this.#retained.get(id);
        if (existing === undefined) {
            return;
        }

        existing.refs -= 1;
        if (existing.refs <= 0) {
            this.#retained.delete(id);
        }
    }

    /**
     * Sum what this history retains. Every entry in `#retained` is referenced by a retained group, so every one of
     * them is charged - including the active snapshot when a group references it (WE-M1.5-A-R1 WP1). A snapshot
     * that is active but referenced by no group is not in this map at all, which is how an active-only document
     * stays uncharged without a special case.
     */
    #measure(): { uniqueSnapshots: number; nodes: number; payloadBytes: number; unmeasurable: number } {
        let uniqueSnapshots = 0;
        let nodes = 0;
        let payloadBytes = 0;
        let unmeasurable = 0;
        for (const entry of this.#retained.values()) {
            uniqueSnapshots += 1;
            nodes += entry.nodes;
            payloadBytes += entry.payloadBytes;
            if (entry.unmeasurable) {
                unmeasurable += 1;
            }
        }

        return { uniqueSnapshots, nodes, payloadBytes, unmeasurable };
    }

    /**
     * True when the retained state is inside both resource budgets. An unmeasurable retained snapshot is always
     * over budget: the layer cannot prove it fits, so it says so instead of pretending it is free.
     */
    #fits(): boolean {
        const measured = this.#measure();
        return measured.unmeasurable === 0
            && measured.nodes <= this.#limits.maxHistoryRetainedNodes
            && measured.payloadBytes <= this.#limits.maxHistoryRetainedPayloadBytes;
    }

    /**
     * Make the retained state fit every allowance. WE-M1.5-A-R1 (WP1) applies the budgets across undo, redo and
     * any retained pending group, and is called after every operation so the published accounting always describes
     * a state that fits rather than one that merely fitted before the last branch move.
     *
     * The group-count allowance is applied to both branches first, then the node and payload allowances, each time
     * retiring the oldest group - the states furthest from what the user is working on. A group can be protected
     * from being the one that gets retired: the newest undo group while recording, so an entry too large to retain
     * is reported as unretainable instead of silently erasing the branch, and the group a restoration has just moved
     * so the operation the caller asked for is not undone by the budget that was meant to bound it.
     */
    #enforceBudgets(protectUndoNewest: boolean, protectRedoNewest: boolean): boolean {
        while (this.#undoGroups.length > this.#limits.maxHistoryUndoGroups) {
            this.#retireOldestUndoGroup();
        }

        while (this.#redoGroups.length > this.#limits.maxHistoryUndoGroups) {
            this.#retireOldestRedoGroup();
        }

        while (!this.#fits()) {
            if (this.#undoGroups.length > (protectUndoNewest ? 1 : 0)) {
                this.#retireOldestUndoGroup();
                continue;
            }

            if (this.#redoGroups.length > (protectRedoNewest ? 1 : 0)) {
                this.#retireOldestRedoGroup();
                continue;
            }

            return false;
        }

        return true;
    }

    #retireOldestUndoGroup(): void {
        if (this.#undoGroups.length === 0) {
            return;
        }

        const group = this.#undoGroups.shift() as HistoryGroup;
        this.#release(group.boundaryBeforeId);
        this.#release(group.boundaryAfterId);
        this.#retiredGroups += 1;
        this.#truncated = true;
    }

    #retireOldestRedoGroup(): void {
        if (this.#redoGroups.length === 0) {
            return;
        }

        const group = this.#redoGroups.shift() as HistoryGroup;
        this.#release(group.boundaryBeforeId);
        this.#release(group.boundaryAfterId);
        this.#retiredGroups += 1;
        this.#truncated = true;
    }

    /**
     * Sever the chain at its newest point. Every group in both branches is released, because a branch that
     * cannot reach the current state cannot be traversed at all: undo reports the anchor as unavailable rather
     * than pretending the branch is simply empty.
     */
    #sever(): void {
        this.#clearBranches();
        this.#anchorUnavailable = true;
    }

    /** Empty both branches and release every reference they held. Used by document replacement and disposal. */
    #clearBranches(): void {
        for (const group of this.#undoGroups) {
            this.#release(group.boundaryBeforeId);
            this.#release(group.boundaryAfterId);
        }

        for (const group of this.#redoGroups) {
            this.#release(group.boundaryBeforeId);
            this.#release(group.boundaryAfterId);
        }

        this.#undoGroups = [];
        this.#redoGroups = [];
        this.#openGroup = null;
        this.#anchorUnavailable = false;
    }

    /**
     * Store a selection exactly as the session supplied it, in the coordinate space of the snapshot it belongs
     * to. The two endpoints are copied into frozen records so a caller mutating its own selection object cannot
     * rewrite what history holds; the container address inside them is rebuilt as the engine's own frozen copy (C02),
     * because a caller-built address is not frozen and its steps are reachable through the stored endpoint.
     *
     * WE-M1.5-A-R1 (WP3): the record is proved against the snapshot its side of the transaction belongs to before
     * it is stored - the container must be qualified with that snapshot, and the endpoints must resolve in it. A
     * selection that fails is dropped and reported now, so invalid metadata can never be stored, poison the chain,
     * or leave the history silently desynchronised from a forward edit the user already made. An absent selection
     * and a rejected one are named differently.
     */
    #captureSelection(candidate: unknown, owner: Snapshot, dropped: Finding[]): { selection: DocumentSelection | null; admission: string } {
        if (candidate === null || candidate === undefined) {
            return { selection: null, admission: SELECTION_ADMISSION.absent };
        }

        if (typeof candidate !== 'object' || Array.isArray(candidate)) {
            dropped.push({
                code: HISTORY_CODE.selectionInvalid,
                severity: SEVERITY_WARNING,
                message: 'a selection must be a record naming an anchor and a focus endpoint; the supplied value is not one, so this selection is not retained and the restored state will carry no selection.',
                path: null,
            });
            return { selection: null, admission: SELECTION_ADMISSION.rejected };
        }

        const record = candidate as Record<string, unknown>;
        // One finding per rejected selection: the two endpoints' faults are collected locally and only the first
        // is published, so a caller sees the cause of a rejected caret once rather than twice.
        const faults: Finding[] = [];
        const anchor = this.#captureEndpoint(record.anchor, owner, faults);
        const focus = this.#captureEndpoint(record.focus, owner, faults);
        if (anchor === null || focus === null) {
            if (faults.length > 0) {
                dropped.push(faults[0]);
            }
            return { selection: null, admission: SELECTION_ADMISSION.rejected };
        }

        const stored = Object.freeze({ anchor, focus }) as unknown as DocumentSelection;
        if (getSelectionRange(owner, stored).status !== SELECTION_STATUS.ok) {
            dropped.push({
                code: HISTORY_CODE.selectionInvalid,
                severity: SEVERITY_WARNING,
                message: 'the supplied selection does not resolve inside the snapshot its side of the transaction belongs to, so it is not retained: history stores no caret it cannot place, and it will not guess one.',
                path: null,
            });
            return { selection: null, admission: SELECTION_ADMISSION.rejected };
        }

        return { selection: stored, admission: SELECTION_ADMISSION.stored };
    }

    #captureEndpoint(candidate: unknown, owner: Snapshot, dropped: Finding[]): { container: SnapshotAddress; offset: number; affinity: string } | null {
        if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) {
            dropped.push({
                code: HISTORY_CODE.selectionInvalid,
                severity: SEVERITY_WARNING,
                message: 'a selection endpoint must name a snapshot-qualified container, a code-point offset and an affinity; the supplied value is not one, so this selection is not retained and the restored state will carry no selection.',
                path: null,
            });
            return null;
        }

        const record = candidate as Record<string, unknown>;
        if (!isSnapshotAddress(record.container) || !Number.isSafeInteger(record.offset) || (record.offset as number) < 0 || typeof record.affinity !== 'string') {
            dropped.push({
                code: HISTORY_CODE.selectionInvalid,
                severity: SEVERITY_WARNING,
                message: 'a selection endpoint carries a container this engine did not publish, an offset that is not a whole code-point index, or an affinity that is not a string, so this selection is not retained.',
                path: null,
            });
            return null;
        }

        // WE-M1.5-A-R1 (WP5): a stale snapshot-qualified address is refused here, at the point it is supplied. The
        // engine's own address classification decides, so a qualifier copied from another snapshot is a mismatch
        // rather than something this layer infers from the path shape. Whether the address resolves inside its own
        // snapshot is the selection contract's question, answered just below by `getSelectionRange`.
        if (owner.resolveAddressQuery(record.container as SnapshotAddress, null).status === LOOKUP_STATUS.mismatch) {
            dropped.push({
                code: HISTORY_CODE.selectionInvalid,
                severity: SEVERITY_WARNING,
                message: 'the selection endpoint is qualified with a snapshot other than the one this side of the transaction belongs to, so it cannot be placed in it and is not retained.',
                path: null,
            });
            return null;
        }

        // WE-M1.5-A-R1 (C02): the endpoint is stored with the engine's own copy of the address, rebuilt through
        // `snapshotAddress` from the path just proved to belong to this snapshot. `isSnapshotAddress` proves the shape
        // of a caller-supplied address but cannot prove it frozen: a hand-built address carries a plain array of
        // plain steps, so storing the caller's object would let a later mutation of that array or of one of its steps
        // rewrite what history holds. The rebuild is a coordinate-space copy of the same path under the same qualifier
        // - the mismatch check above is what proves the qualifier is this snapshot's - so no offset is computed, adjusted
        // or guessed (WP3).
        return Object.freeze({ container: owner.snapshotAddress((record.container as SnapshotAddress).path), offset: record.offset as number, affinity: record.affinity as string });
    }

    /**
     * Prove a stored selection against the snapshot it is being restored into. This is the accepted selection
     * contract's own proof (`getSelectionRange`), so the history layer adds no second definition of what a
     * resolvable caret means - and it fabricates no forward or inverse position mapping to make a caret fit.
     */
    #validateSelection(snapshot: Snapshot, selection: DocumentSelection | null): string {
        if (selection === null) {
            return SELECTION_RESOLUTION.absent;
        }

        const range = getSelectionRange(snapshot, selection);
        return range.status === SELECTION_STATUS.ok ? SELECTION_RESOLUTION.restored : SELECTION_RESOLUTION.invalid;
    }

    /**
     * Re-publish a retained historical state as a fresh engine-owned snapshot (WE-M1.5-A-R1 WP2, H-09).
     *
     * The historical state is never adopted as the active state directly: it is printed with the engine's canonical
     * writer, re-loaded through `loadDocument` - the same validation path every other model goes through - and
     * published by `createSnapshot`, so the active state has its own identity and its own verified structure while
     * the historical snapshot stays untouched. The canonical text is also what decides whether the restoration would
     * change any content at all: a group whose target text equals the text already held is reported as a no-change
     * rather than a success (WP4).
     *
     * Nothing is mutated by this method. A caller that finds `ok` false must leave its branch exactly as it was.
     */
    #prepareRestoration(target: Snapshot, selection: DocumentSelection | null): {
        ok: boolean;
        unchanged: boolean;
        fresh: Snapshot | null;
        selection: DocumentSelection | null;
        resolution: string;
        code: string;
        message: string;
    } {
        const printed = target.canonicalText();
        if (!printed.ok) {
            return {
                ok: false,
                unchanged: false,
                fresh: null,
                selection: null,
                resolution: SELECTION_RESOLUTION.absent,
                code: HISTORY_CODE.restoreFailed,
                message: 'the state this restoration would return to cannot be printed canonically, so it cannot be re-published as a validated snapshot; the restoration is refused rather than adopting an unverified state.',
            };
        }

        const held = this.#active === null ? null : this.#active.snapshot.canonicalText();
        if (held !== null && held.ok && held.text === printed.text) {
            return {
                ok: true,
                unchanged: true,
                fresh: null,
                selection: null,
                resolution: SELECTION_RESOLUTION.absent,
                code: '',
                message: '',
            };
        }

        // WE-M1.5-A-R1 (C03): the budgets the historical state was published under are the budgets the fresh snapshot
        // is published under. They are read through the engine's own constraint accessor, which proves snapshot
        // ownership before a single allowance is read, and handed verbatim to both the loader and the snapshot builder.
        // Restoring under the approved defaults instead would silently widen a session's tightened model, wire and
        // diagnostic allowances, so the transaction the user runs next would be measured against limits its own state
        // was never published under. Within one branch every state inherits its predecessor's allowances, so the
        // target's own records are the right ones for the state being returned to.
        const constraints = effectiveConstraintsOf(target);
        if (constraints === null) {
            return {
                ok: false,
                unchanged: false,
                fresh: null,
                selection: null,
                resolution: SELECTION_RESOLUTION.absent,
                code: HISTORY_CODE.restoreFailed,
                message: 'the retained state carries no verifiable constraints, so it cannot be re-published under the allowances it was published under; the restoration is refused rather than widening them.',
            };
        }

        const loaded = loadDocument(printed.text, { wire: constraints.wire, model: constraints.model });
        if (!loaded.accepted || loaded.document === null) {
            return {
                ok: false,
                unchanged: false,
                fresh: null,
                selection: null,
                resolution: SELECTION_RESOLUTION.absent,
                code: HISTORY_CODE.restoreFailed,
                message: 'the canonical form of the state this restoration would return to is not accepted by the engine\'s own loader, so no validated snapshot can be published for it; the restoration is refused rather than half-applied.',
            };
        }

        const made = createSnapshot(loaded.document, {
            limits: constraints.model,
            wire: constraints.wire,
            maxDiagnostics: constraints.maxDiagnostics,
            revision: target.revision,
        });
        if (!made.ok || made.snapshot === null) {
            return {
                ok: false,
                unchanged: false,
                fresh: null,
                selection: null,
                resolution: SELECTION_RESOLUTION.absent,
                code: HISTORY_CODE.restoreFailed,
                message: 'the engine refused to publish the re-loaded state as a snapshot under the constraints the historical state carried, so the restoration is refused rather than adopting a state it could not verify.',
            };
        }

        // WE-M1.5-A-R1 (C03): the state that was asked for and the state that was published are proved to be the same
        // document by the engine's own canonical writer, and the published snapshot is proved to be a different engine
        // object from the historical state it stands for (H-09). Both are checked before anything is adopted, so a
        // restoration that would hand back the historical snapshot itself, or a document that is not the one retained,
        // is refused rather than reported as a success.
        const republished = made.snapshot.canonicalText();
        if (!republished.ok || republished.text !== printed.text) {
            return {
                ok: false,
                unchanged: false,
                fresh: null,
                selection: null,
                resolution: SELECTION_RESOLUTION.absent,
                code: HISTORY_CODE.restoreFailed,
                message: 'the snapshot the engine published for the restored state does not print canonically as the state this history retained, so the restoration is refused rather than adopting a document that is not the one asked for.',
            };
        }

        if (made.snapshot.identity === target.identity) {
            return {
                ok: false,
                unchanged: false,
                fresh: null,
                selection: null,
                resolution: SELECTION_RESOLUTION.absent,
                code: HISTORY_CODE.restoreFailed,
                message: 'the restored state would be published under the identity of the historical state itself, so the historical state and the active state would be one object; the restoration is refused rather than collapsing them.',
            };
        }

        let rebound: DocumentSelection | null = null;
        let resolution = SELECTION_RESOLUTION.absent;
        if (selection !== null) {
            const rebind = this.#rebindSelection(made.snapshot, selection);
            if (!rebind.ok) {
                return {
                    ok: false,
                    unchanged: false,
                    fresh: null,
                    selection: null,
                    resolution: SELECTION_RESOLUTION.invalid,
                    code: HISTORY_CODE.selectionInvalid,
                    message: 'the selection stored in this group cannot be re-qualified inside the snapshot the engine published for the restored state, so the document would come back with a caret that cannot be placed; the restoration is refused rather than half-applied.',
                };
            }

            rebound = rebind.selection;
            resolution = SELECTION_RESOLUTION.restored;
        }

        return { ok: true, unchanged: false, fresh: made.snapshot, selection: rebound, resolution, code: '', message: '' };
    }

    /**
     * Re-qualify a stored selection with the snapshot the engine has just published for the same content. The
     * structural path is unchanged - the canonical round-trip preserves it - and only the address qualifier moves,
     * through the engine's own `snapshotAddress` seam. This is a coordinate-space re-qualification, not a position
     * mapping: no offset is computed, adjusted or guessed (WP3).
     */
    #rebindSelection(fresh: Snapshot, selection: DocumentSelection): { ok: boolean; selection: DocumentSelection | null } {
        const anchor = selection.anchor as { container: SnapshotAddress; offset: number; affinity: string };
        const focus = selection.focus as { container: SnapshotAddress; offset: number; affinity: string };
        if (!isSnapshotAddress(anchor.container) || !isSnapshotAddress(focus.container)) {
            return { ok: false, selection: null };
        }

        const rebound = Object.freeze({
            anchor: Object.freeze({ container: fresh.snapshotAddress(anchor.container.path), offset: anchor.offset, affinity: anchor.affinity }),
            focus: Object.freeze({ container: fresh.snapshotAddress(focus.container.path), offset: focus.offset, affinity: focus.affinity }),
        }) as unknown as DocumentSelection;

        if (getSelectionRange(fresh, rebound).status !== SELECTION_STATUS.ok) {
            return { ok: false, selection: null };
        }

        return { ok: true, selection: rebound };
    }

    /** The public, frozen view of one retained group. */
    #summarize(group: HistoryGroup, boundary: 'undo' | 'redo' | 'pending'): HistoryGroupSummary {
        const entries: HistoryEntryRecord[] = [];
        for (const entry of group.entries) {
            entries.push(Object.freeze({
                beforeSnapshotId: entry.beforeSnapshotId,
                afterSnapshotId: entry.afterSnapshotId,
                beforeSelection: entry.beforeSelection,
                afterSelection: entry.afterSelection,
                commandsApplied: entry.commandsApplied,
                transactionStatus: entry.transactionStatus,
            }));
        }

        return Object.freeze({ kind: group.kind, boundary, entries });
    }

    #refuse(status: string, code: string, message: string): HistoryRestoreResult {
        const diagnostics = [{ code, severity: SEVERITY_ERROR, message, path: null }];
        return {
            status,
            activation: null,
            snapshot: null,
            selection: null,
            selectionStatus: SELECTION_RESOLUTION.absent,
            group: null,
            diagnostics: diagnostics.slice(0, this.#maxDiagnostics),
            truncated: this.#truncated || diagnostics.length > this.#maxDiagnostics,
        };
    }

    /** An empty branch is an outcome rather than a fault, so it carries no diagnostic. */
    #noEntry(): HistoryRestoreResult {
        return {
            status: HISTORY_STATUS.noEntry,
            activation: null,
            snapshot: null,
            selection: null,
            selectionStatus: SELECTION_RESOLUTION.absent,
            group: null,
            diagnostics: [],
            truncated: false,
        };
    }

    #restoreResult(snapshot: Snapshot, selection: DocumentSelection | null, resolution: string, group: HistoryGroupSummary | null): HistoryRestoreResult {
        const activation = this.#active === null ? null : this.#active.activation;
        return {
            status: HISTORY_STATUS.restored,
            activation,
            snapshot,
            selection,
            selectionStatus: resolution,
            group,
            diagnostics: [],
            // WE-M1.5-A-R1 (WP1): a restoration that had to retire anything says so. This used to be hard-coded
            // false, which hid truncation from exactly the caller most likely to need it.
            truncated: this.#truncated,
        };
    }

    #recordRefusal(code: string, message: string): HistoryRecordResult {
        return {
            recorded: false,
            reason: code,
            groupKind: '',
            beforeSelectionStatus: SELECTION_ADMISSION.absent,
            afterSelectionStatus: SELECTION_ADMISSION.absent,
            truncated: this.#truncated,
            retention: this.retention(),
            diagnostics: [{ code, severity: SEVERITY_ERROR, message, path: null }],
        };
    }

    #recordOutcome(recorded: boolean, reason: string, groupKind: string): HistoryRecordResult {
        return {
            recorded,
            reason,
            groupKind,
            beforeSelectionStatus: SELECTION_ADMISSION.absent,
            afterSelectionStatus: SELECTION_ADMISSION.absent,
            truncated: this.#truncated,
            retention: this.retention(),
            diagnostics: [],
        };
    }

    #bound(findings: Finding[]): Finding[] {
        return findings.length > this.#maxDiagnostics ? findings.slice(0, this.#maxDiagnostics) : findings;
    }
}
