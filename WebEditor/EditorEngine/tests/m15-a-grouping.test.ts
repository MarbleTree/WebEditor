// WE-M1.5-A (WP5): the bounded grouping policy. WE-M1.5-A defines and evaluates the policy; the browser session
// that supplies each transaction's kind and the elapsed duration arrives with WE-M1.5-C. The engine never reads a
// clock of its own, so every decision here is a pure function of the policy, the previous accepted transaction
// and a caller-supplied duration - which is what makes it testable without a timer (AD-10).
//
// Grouping moves the undo boundary only. Each accepted transaction has already been applied when it is recorded.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { createHistory } from '../src/history/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    HISTORY_STATUS,
    GROUP_KIND,
    CONTINUABLE_GROUP_KINDS,
    GROUPING_DECISION,
    GROUPING_REASON,
    History,
} from '../src/history/types';
import {
    GROUPING_CEILINGS,
    GROUPING_DEFAULTS,
    GROUPING_LIMIT_KEYS,
    evaluateGrouping,
    normalizeGroupingPolicy,
    GroupingPolicy,
} from '../src/history/grouping';

const policy: GroupingPolicy = { maxGroupLength: GROUPING_DEFAULTS.maxGroupLength, inactivityIntervalMs: GROUPING_DEFAULTS.inactivityIntervalMs };

// --------------------------------------------------------------------------- the policy's own numbers

describe('the grouping policy is bounded and its numbers are recorded as proposed', () => {
    test('the policy has exactly two keys', () => {
        expect(GROUPING_LIMIT_KEYS).toEqual(['maxGroupLength', 'inactivityIntervalMs']);
    });

    test('the defaults are 64 transactions and a 1500 ms inactivity interval', () => {
        expect(GROUPING_DEFAULTS).toEqual({ maxGroupLength: 64, inactivityIntervalMs: 1500 });
    });

    test('the ceilings are 4096 and 60000', () => {
        expect(GROUPING_CEILINGS).toEqual({ maxGroupLength: 4096, inactivityIntervalMs: 60000 });
    });

    test('only typing and deletion may continue a group', () => {
        expect(CONTINUABLE_GROUP_KINDS).toEqual([GROUP_KIND.typing, GROUP_KIND.deletion]);
    });

    test('an out-of-ceiling or malformed policy is refused, not clamped', () => {
        expect(normalizeGroupingPolicy(null).ok).toBe(true);
        expect(normalizeGroupingPolicy({ maxGroupLength: 4097, inactivityIntervalMs: null }).ok).toBe(false);
        expect(normalizeGroupingPolicy({ maxGroupLength: 0, inactivityIntervalMs: null }).ok).toBe(false);
        expect(normalizeGroupingPolicy({ maxGroupLength: 1.5, inactivityIntervalMs: null }).ok).toBe(false);
        expect(normalizeGroupingPolicy({ unrelated: 4 }).ok).toBe(false);
        expect(normalizeGroupingPolicy({ maxGroupLength: null, inactivityIntervalMs: null }).policy).toEqual(GROUPING_DEFAULTS);
    });

    test('a history refuses construction on a malformed grouping policy', () => {
        const made = createHistory({ limits: null, grouping: { maxGroupLength: 99_999, inactivityIntervalMs: null }, maxDiagnostics: 8 });
        expect(made.ok).toBe(false);
        expect(made.history).toBe(null);
        expect(made.diagnostics[0].code).toBe('validation.settingsInvalid');
    });
});

// --------------------------------------------------------------------------- placement decisions

describe('the placement decision is decided in a fixed order and named', () => {
    test('the first accepted transaction opens a group', () => {
        const placed = evaluateGrouping(policy, null, { kind: GROUP_KIND.typing }, null);
        expect(placed.decision).toBe(GROUPING_DECISION.newGroup);
        expect(placed.reason).toBe(GROUPING_REASON.first);
        expect(placed.groupLength).toBe(1);
    });

    test('a kind that cannot coalesce opens a new group however short the gap', () => {
        for (const kind of [GROUP_KIND.formatting, GROUP_KIND.paste, GROUP_KIND.split, GROUP_KIND.merge, GROUP_KIND.navigation, GROUP_KIND.selection, GROUP_KIND.single]) {
            const placed = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: 3 }, { kind }, 0);
            expect(placed.decision).toBe(GROUPING_DECISION.newGroup);
            expect(placed.reason).toBe(GROUPING_REASON.kindNotContinuable);
            expect(placed.kind).toBe(kind);
        }
    });

    test('a change of continuable kind opens a new group', () => {
        const placed = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: 3 }, { kind: GROUP_KIND.deletion }, 10);
        expect(placed.decision).toBe(GROUPING_DECISION.newGroup);
        expect(placed.reason).toBe(GROUPING_REASON.kindChanged);
    });

    test('typing continues typing', () => {
        const placed = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: 3 }, { kind: GROUP_KIND.typing }, 10);
        expect(placed.decision).toBe(GROUPING_DECISION.continue);
        expect(placed.reason).toBe(GROUPING_REASON.kindContinues);
        expect(placed.groupLength).toBe(4);
    });

    test('the inactivity interval is the point past which a boundary forms, not the point at which one does', () => {
        const at = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: 3 }, { kind: GROUP_KIND.typing }, GROUPING_DEFAULTS.inactivityIntervalMs);
        const past = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: 3 }, { kind: GROUP_KIND.typing }, GROUPING_DEFAULTS.inactivityIntervalMs + 1);
        expect(at.decision).toBe(GROUPING_DECISION.continue);
        expect(past.decision).toBe(GROUPING_DECISION.newGroup);
        expect(past.reason).toBe(GROUPING_REASON.inactive);
    });

    test('no supplied duration means the interval rule is not evaluated', () => {
        const placed = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: 3 }, { kind: GROUP_KIND.typing }, null);
        expect(placed.decision).toBe(GROUPING_DECISION.continue);
    });

    test('a full group opens a new one rather than growing past the bound', () => {
        const full = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: GROUPING_DEFAULTS.maxGroupLength }, { kind: GROUP_KIND.typing }, 5);
        const room = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: GROUPING_DEFAULTS.maxGroupLength - 1 }, { kind: GROUP_KIND.typing }, 5);
        expect(full.decision).toBe(GROUPING_DECISION.newGroup);
        expect(full.reason).toBe(GROUPING_REASON.groupFull);
        expect(room.decision).toBe(GROUPING_DECISION.continue);
    });

    test('a malformed duration is refused rather than ignored', () => {
        for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
            const placed = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: 3 }, { kind: GROUP_KIND.typing }, bad);
            expect(placed.decision).toBe(GROUPING_DECISION.refused);
            expect(placed.reason).toBe(GROUPING_REASON.intervalInvalid);
            expect(placed.diagnostics.length).toBe(1);
        }
    });

    test('an unrecognised kind is refused, because no boundary can be named for it', () => {
        for (const bad of ['typing-two', '', 'TYPING', 7, null]) {
            const placed = evaluateGrouping(policy, { kind: GROUP_KIND.typing, groupLength: 1 }, { kind: bad as unknown as string }, 5);
            expect(placed.decision).toBe(GROUPING_DECISION.refused);
            expect(placed.reason).toBe('kind-unknown');
            expect(placed.diagnostics[0].code).toBe('history.groupInvalid');
        }
    });

    test('the same inputs give the same decision, with no clock involved', () => {
        const first = evaluateGrouping(policy, { kind: GROUP_KIND.deletion, groupLength: 12 }, { kind: GROUP_KIND.deletion }, 1499);
        const second = evaluateGrouping(policy, { kind: GROUP_KIND.deletion, groupLength: 12 }, { kind: GROUP_KIND.deletion }, 1499);
        expect(second).toEqual(first);
    });
});

// --------------------------------------------------------------------------- boundaries in a real history

// WE-M1.5-A-R1 (C01): the activation guard is now required by `recordTransaction`, `undo` and `redo`, so every
// call in this suite names the activation its history currently holds. `rec` supplies that guard for a caller that
// has no guard of its own to assert; the tests that deliberately send a stale or foreign guard keep their own
// value and are left calling the operation directly.
import { HistoryRecordOptions } from '../src/history/types';

function guardOf(history: History) {
    const activation = history.currentActivation();
    return { expectedActivation: activation === null ? null : activation.identity };
}

function rec(history: History, transaction: unknown, options: HistoryRecordOptions | null) {
    const guard = guardOf(history).expectedActivation;
    const supplied = options === null ? null : options.expectedActivation;
    const withGuard = options === null
        ? { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: guard }
        : { ...options, expectedActivation: supplied === null || supplied === undefined ? guard : supplied };
    return history.recordTransaction(transaction, withGuard);
}

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const source = wrap('{"id":"p1","type":"paragraph","content":[{"text":"alpha"}]},{"id":"p2","type":"paragraph","content":[{"text":"beta"}]}');

function own(): Snapshot {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted) {
        throw new Error('the fixture must load: ' + JSON.stringify(loaded.diagnostics));
    }

    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function typed(snapshot: Snapshot, offset: number, text: string): unknown {
    return { kind: 'insertText', container: addressIn(snapshot, 'p1'), offset, affinity: 'downstream', text };
}

function grouped(group: string | null, elapsedMs: number | null): { beforeSelection: null; afterSelection: null; group: string | null; elapsedMs: number | null; expectedActivation: null } {
    return { beforeSelection: null, afterSelection: null, group, elapsedMs, expectedActivation: null };
}

function openedWith(overrides: { maxGroupLength?: number | null; inactivityIntervalMs?: number | null } | null): History {
    const made = createHistory(overrides === null ? null : { limits: null, grouping: overrides, maxDiagnostics: 8 });

    if (!made.ok || made.history === null) {
        throw new Error('the history must be constructible: ' + JSON.stringify(made.diagnostics));
    }

    return made.history;
}

/** Apply one insert against the state this history holds and record it under the kind the session attributes. */
function type(history: History, origin: Snapshot, offset: number, text: string, group: string | null, elapsedMs: number | null): Snapshot {
    expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

    const transaction = applyTransaction(origin, [typed(origin, offset, text)], null);
    if (transaction.snapshot === null) {
        throw new Error('the edit must apply: ' + transaction.status);
    }

    const recorded = rec(history, transaction, grouped(group, elapsedMs));
    expect(recorded.recorded).toBe(true);
    return transaction.snapshot;
}

describe('a group is one undo boundary over transactions already applied', () => {
    test('continuous typing is undone as a single step', () => {
        const history = openedWith(null);
        const origin = own();
        let current = type(history, origin, 0, 'a', GROUP_KIND.typing, null);
        current = type(history, current, 1, 'b', GROUP_KIND.typing, 40);
        current = type(history, current, 2, 'c', GROUP_KIND.typing, 40);

        expect(history.retention().undoGroups).toBe(1);
        expect(history.retention().entries).toBe(3);
        expect(history.groups()[0].entries.length).toBe(3);

        // One undo returns the document to the state before the first keystroke of the run, not one keystroke back.
        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(undone.snapshot as Snapshot)).toBe(canonicalOf(origin));
        expect(history.retention().undoGroups).toBe(0);
        expect(history.retention().redoGroups).toBe(1);
    });

    test('a formatting transaction after typing opens its own boundary', () => {
        const history = openedWith(null);
        const origin = own();
        const afterTyping = type(history, origin, 0, 'a', GROUP_KIND.typing, null);
        const afterFormatting = type(history, afterTyping, 1, 'b', GROUP_KIND.formatting, 40);

        expect(history.retention().undoGroups).toBe(2);

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(undone.snapshot as Snapshot)).toBe(canonicalOf(afterTyping));
        expect(canonicalOf(undone.snapshot as Snapshot)).not.toBe(canonicalOf(afterFormatting));
    });

    test('navigation never coalesces the typing on either side of it', () => {
        const history = openedWith(null);
        const origin = own();
        let current = type(history, origin, 0, 'a', GROUP_KIND.typing, null);
        // The command is incidental: what decides the boundary is the kind the session attributes to the
        // transaction, and navigation is a kind that can never continue a group.
        current = type(history, current, 1, ' ', GROUP_KIND.navigation, 10);
        current = type(history, current, 1, 'b', GROUP_KIND.typing, 10);

        expect(history.retention().undoGroups).toBe(3);
    });

    test('an inactivity gap the session reports splits the run', () => {
        const history = openedWith(null);
        const origin = own();
        let current = type(history, origin, 0, 'a', GROUP_KIND.typing, null);
        current = type(history, current, 1, 'b', GROUP_KIND.typing, 1500);
        current = type(history, current, 2, 'c', GROUP_KIND.typing, 1501);

        expect(history.retention().undoGroups).toBe(2);
        expect(history.groups()[1].entries.length).toBe(1);
        expect(history.groups()[0].entries.length).toBe(2);
    });

    test('a full group closes rather than growing past the bound', () => {
        const history = openedWith({ maxGroupLength: 3, inactivityIntervalMs: null });
        const origin = own();
        let current = type(history, origin, 0, 'a', GROUP_KIND.typing, 5);
        current = type(history, current, 1, 'b', GROUP_KIND.typing, 5);
        current = type(history, current, 2, 'c', GROUP_KIND.typing, 5);
        current = type(history, current, 3, 'd', GROUP_KIND.typing, 5);
        current = type(history, current, 4, 'e', GROUP_KIND.typing, 5);

        expect(history.retention().undoGroups).toBe(2);
        expect(history.groups()[0].entries.length).toBe(3);
        expect(history.groups()[1].entries.length).toBe(2);
    });

    test('an unrecognised kind records nothing and leaves the history untouched', () => {
        const history = openedWith(null);
        const origin = own();
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const transaction = applyTransaction(origin, [typed(origin, 0, 'a')], null);
        const recorded = rec(history, transaction, grouped('typing-not-a-kind', null));
        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe('history.groupInvalid');
        expect(recorded.diagnostics[0].code).toBe('history.groupInvalid');
        expect(history.retention().undoGroups).toBe(0);
        expect(history.retention().entries).toBe(0);
    });

    test('deletion continues deletion but not typing', () => {
        const history = openedWith(null);
        const origin = own();
        let current = type(history, origin, 0, 'a', GROUP_KIND.typing, null);
        current = type(history, current, 1, 'b', GROUP_KIND.deletion, 30);

        expect(history.retention().undoGroups).toBe(2);
        expect(history.groups()[1].kind).toBe(GROUP_KIND.deletion);
    });
});

function canonicalOf(snapshot: Snapshot): string {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(printed.diagnostics));
    }

    return printed.text;
}

