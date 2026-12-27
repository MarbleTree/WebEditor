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
// What restoration is. Restoration is a snapshot adoption, not a transaction: it cannot be refused by a
// transaction budget, and it never executes an inverse. The adopted state is given a fresh activation identity,
// so a caller still holding an activation from before the adoption is told its view is stale rather than being
// quietly served the new state. A stored selection is validated against the snapshot it is being restored into
// (WE-M1.3-R1's `getSelectionRange`), and a selection that fails validation refuses the whole restoration with
// nothing changed - a caller never receives a document restored with a caret it cannot trust (AD-H06).
import { Finding, SEVERITY_ERROR, SEVERITY_WARNING } from '../validation/diagnostics';
import { Snapshot, isOwnedSnapshot } from '../snapshot/snapshot';
import { SnapshotAddress, isSnapshotAddress } from '../traversal/types';
import { DocumentSelection, SELECTION_STATUS } from '../selection/types';
import { getSelectionRange } from '../selection/selection';
import {
    HISTORY_STATUS, HISTORY_CODE, GROUPING_DECISION, GROUP_KIND, SELECTION_RESOLUTION,
    HistoryEntryRecord, HistoryGroupSummary, HistoryActivation, HistoryRetention,
    HistoryRestoreResult, HistoryRecordResult, HistoryDisposeResult,
    HistoryRecordOptions, HistoryGuardOptions, History,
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
}

/** A snapshot this history holds a reference to, with its measured cost. */
interface RetainedSnapshot {
    snapshot: Snapshot;
    nodes: number;
    payloadBytes: number;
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

        this.#adopt(snapshot);
        return this.#restoreResult(snapshot, null, SELECTION_RESOLUTION.absent, null);
    }

    // --------------------------------------------------------------------------- recording

    /**
     * Record one accepted transaction result. The forward edit is never refused because of retention: by the
     * time this is called the engine has already committed the edit, and a history that cannot keep up reports
     * that rather than undoing work the user did (WP4).
     */
    recordTransaction(transaction: unknown, options: HistoryRecordOptions | null): HistoryRecordResult {
        if (this.#disposed) {
            return this.#recordRefusal(HISTORY_CODE.disposed, 'this history has been disposed, so it records nothing.');
        }

        const captured = this.#captureTransaction(transaction);
        if (captured === null) {
            return this.#recordRefusal(HISTORY_CODE.transactionInvalid, 'a history records the result an engine transaction published; the supplied value is not such a result, so its before and after states cannot be named.');
        }

        if (options !== null && options !== undefined && options.expectedActivation !== null && options.expectedActivation !== undefined) {
            const current = this.#active === null ? null : this.#active.activation.identity;
            if (typeof options.expectedActivation !== 'string' || options.expectedActivation !== current) {
                return this.#recordRefusal(HISTORY_CODE.activationStale, 'the activation this caller supplied is not the activation this history currently holds, so the transaction it describes was not applied to the state this history believes is current.');
            }
        }

        if (captured.status !== 'applied') {
            // A refused or no-change transaction leaves both branches exactly as they were (WP3). This is an
            // expected outcome rather than a fault, so it carries no diagnostic.
            return this.#recordOutcome(false, captured.status === 'no-change' ? 'no-change' : 'not-applied', '');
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
        if (typeof status !== 'string' || !Number.isSafeInteger(commandsApplied)) {
            return null;
        }

        if (snapshot !== null && snapshot !== undefined && !isOwnedSnapshot(snapshot)) {
            return null;
        }

        if (status !== 'applied') {
            // A transaction that changed nothing, or that was refused, publishes no snapshot and no mapping. Its
            // outcome is still worth naming to the caller, so it is captured with empty state identities rather
            // than being rejected as a malformed result.
            return { status, snapshot: null, originSnapshotId: '', resultSnapshotId: '', commandsApplied: commandsApplied as number };
        }

        if (!isOwnedSnapshot(snapshot) || mapping === null || typeof mapping !== 'object') {
            return null;
        }

        const mappingRecord = mapping as Record<string, unknown>;
        const originSnapshotId = mappingRecord.originSnapshotId;
        const resultSnapshotId = mappingRecord.resultSnapshotId;
        if (typeof originSnapshotId !== 'string' || typeof resultSnapshotId !== 'string') {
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
        const beforeSelection = this.#captureSelection(options === null ? null : options.beforeSelection, dropped);
        const afterSelection = this.#captureSelection(options === null ? null : options.afterSelection, dropped);
        const entry: HistoryEntry = {
            beforeSnapshotId: captured.originSnapshotId,
            afterSnapshotId: after.identity,
            beforeSelection,
            afterSelection,
            commandsApplied: captured.commandsApplied,
            transactionStatus: 'applied',
        };

        const openGroup = this.#openGroup;
        const group: HistoryGroup = openGroup !== null && placement.continues
            ? openGroup
            : { kind: placement.kind, entries: [], boundaryBeforeId: captured.originSnapshotId, boundaryAfterId: after.identity };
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

        if (this.#retireToFit()) {
            this.#adopt(after);
            return {
                recorded: true,
                reason: '',
                groupKind: group.kind,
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
        this.#adopt(after);
        return {
            recorded: false,
            reason: HISTORY_CODE.entryOversized,
            groupKind: group.kind,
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

        const guard = this.#guard(options);
        if (guard !== null) {
            return guard;
        }

        if (this.#active === null) {
            return this.#refuse(HISTORY_STATUS.refused, HISTORY_CODE.originStale, 'no state has been activated in this history, so there is nothing to undo.');
        }

        if (this.#undoGroups.length === 0) {
            if (this.#anchorUnavailable) {
                return this.#refuse(HISTORY_STATUS.unavailable, HISTORY_CODE.anchorUnavailable, 'the undo branch was severed by retention, so the state this edit started from is no longer retained and cannot be restored.');
            }

            return this.#noEntry();
        }

        const group = this.#undoGroups[this.#undoGroups.length - 1];
        const target = this.#retained.get(group.boundaryBeforeId);
        if (target === undefined) {
            return this.#refuse(HISTORY_STATUS.unavailable, HISTORY_CODE.anchorUnavailable, 'the state this undo group would restore is no longer retained, so it cannot be adopted.');
        }

        const selection = group.entries[0].beforeSelection;
        const resolution = this.#validateSelection(target.snapshot, selection);
        if (resolution === 'invalid') {
            return this.#refuse(HISTORY_STATUS.refused, HISTORY_CODE.selectionInvalid, 'the selection stored in this undo group does not resolve against the state it would restore, so the document would come back with a caret that cannot be placed; the restoration is refused rather than half-applied.');
        }

        this.#undoGroups.pop();
        this.#redoGroups.push(group);
        this.#openGroup = null;
        while (this.#redoGroups.length > this.#limits.maxHistoryUndoGroups) {
            this.#retireOldestRedoGroup();
        }

        this.#adopt(target.snapshot);
        return this.#restoreResult(target.snapshot, selection, resolution, this.#summarize(group, 'redo'));
    }

    /** Redo the newest redo group, with the same atomicity and the same validation against the restored target. */
    redo(options: HistoryGuardOptions | null): HistoryRestoreResult {
        if (this.#disposed) {
            return this.#refuse(HISTORY_STATUS.disposed, HISTORY_CODE.disposed, 'this history has been disposed, so it holds no state to redo.');
        }

        const guard = this.#guard(options);
        if (guard !== null) {
            return guard;
        }

        if (this.#active === null) {
            return this.#refuse(HISTORY_STATUS.refused, HISTORY_CODE.originStale, 'no state has been activated in this history, so there is nothing to redo.');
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
        if (resolution === 'invalid') {
            return this.#refuse(HISTORY_STATUS.refused, HISTORY_CODE.selectionInvalid, 'the selection stored in this redo group does not resolve against the state it would return to, so the restoration is refused rather than half-applied.');
        }

        this.#redoGroups.pop();
        this.#undoGroups.push(group);
        this.#openGroup = null;
        while (this.#undoGroups.length > this.#limits.maxHistoryUndoGroups) {
            this.#retireOldestUndoGroup();
        }

        this.#adopt(target.snapshot);
        return this.#restoreResult(target.snapshot, selection, resolution, this.#summarize(group, 'undo'));
    }

    // --------------------------------------------------------------------------- retention

    /**
     * The published accounting. The budgets bound what a history retains *in addition to* the document the
     * session already holds, so the currently active snapshot is not charged: charging it would make the largest
     * document a history can describe depend on its own size, which would be an artificial document limit
     * (WP4). The moment a snapshot stops being active it is charged like any other retained state.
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
            retainedNodes: measured.nodes,
            retainedPayloadBytes: measured.payloadBytes,
            retiredGroups: this.#retiredGroups,
            oversizedEntries: this.#oversizedEntries,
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

    /** Compare-and-set on the activation the caller believes is current. */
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
     * Mint a fresh activation for the state now held. The engine's snapshot identity is immutable and is never
     * rewritten: what is fresh is the history's own claim about which state it holds, which is what a caller
     * compares against. A stale claim is refused rather than quietly served.
     */
    #adopt(snapshot: Snapshot): void {
        this.#sequence += 1;
        this.#active = {
            snapshot,
            activation: {
                identity: 'activation:' + this.#identity + ':' + this.#sequence.toString(36),
                snapshotId: snapshot.identity,
                sequence: this.#sequence,
            },
        };
    }

    /** Take a reference to a snapshot, measuring its cost the first time it is retained. */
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
            payloadBytes: utf8ByteLength(canonical.ok ? canonical.text : ''),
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

    #measure(): { uniqueSnapshots: number; nodes: number; payloadBytes: number } {
        const activeId = this.#active === null ? '' : this.#active.snapshot.identity;
        let uniqueSnapshots = 0;
        let nodes = 0;
        let payloadBytes = 0;
        for (const entry of this.#retained.values()) {
            if (entry.snapshot.identity === activeId) {
                continue;
            }

            uniqueSnapshots += 1;
            nodes += entry.nodes;
            payloadBytes += entry.payloadBytes;
        }

        return { uniqueSnapshots, nodes, payloadBytes };
    }

    /** True when the retained state is inside both resource budgets. */
    #fits(): boolean {
        const measured = this.#measure();
        return measured.nodes <= this.#limits.maxHistoryRetainedNodes
            && measured.payloadBytes <= this.#limits.maxHistoryRetainedPayloadBytes;
    }

    /**
     * Make the branch fit. The group-count budget is applied first, then the node and payload budgets, each time
     * retiring the oldest undo group - the states furthest from what the user is working on. The newest group is
     * never retired by this loop: if it alone cannot fit, the entry is unretainable instead.
     */
    #retireToFit(): boolean {
        while (this.#undoGroups.length > this.#limits.maxHistoryUndoGroups) {
            this.#retireOldestUndoGroup();
        }

        while (this.#undoGroups.length > 1 && !this.#fits()) {
            this.#retireOldestUndoGroup();
        }

        return this.#fits();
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
     * rewrite what history holds; the container address inside them is already frozen by the engine. A record
     * that is not a well-formed selection is dropped and reported rather than being stored and failing later.
     */
    #captureSelection(candidate: unknown, dropped: Finding[]): DocumentSelection | null {
        if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) {
            return null;
        }

        const record = candidate as Record<string, unknown>;
        const anchor = this.#captureEndpoint(record.anchor, dropped);
        const focus = this.#captureEndpoint(record.focus, dropped);
        if (anchor === null || focus === null) {
            return null;
        }

        return Object.freeze({ anchor, focus });
    }

    #captureEndpoint(candidate: unknown, dropped: Finding[]): { container: SnapshotAddress; offset: number; affinity: string } | null {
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

        return Object.freeze({ container: record.container as SnapshotAddress, offset: record.offset as number, affinity: record.affinity as string });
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
            truncated: diagnostics.length > this.#maxDiagnostics,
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
            truncated: false,
        };
    }

    #recordRefusal(code: string, message: string): HistoryRecordResult {
        return {
            recorded: false,
            reason: code,
            groupKind: '',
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
            truncated: this.#truncated,
            retention: this.retention(),
            diagnostics: [],
        };
    }

    #bound(findings: Finding[]): Finding[] {
        return findings.length > this.#maxDiagnostics ? findings.slice(0, this.#maxDiagnostics) : findings;
    }
}
