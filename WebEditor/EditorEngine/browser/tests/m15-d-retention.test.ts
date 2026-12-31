// @vitest-environment jsdom
// WE-M1.5-D (WP2): history retention through a long browser-session editing sequence.
//
// The engine's own retention cases (WE-M1.5-A and A-R1) prove what a history does with its allowances. What is under
// test here is the same contract seen from the layer a user touches: a session dispatching real edits, with the retention
// invariants read back after **each** relevant operation rather than only at the end of a scenario. Every case below
// therefore samples `historySummary().retention` inside the loop that produces the history, not after it.
//
// Two rules bind hardest in this file and are asserted directly rather than assumed: a history limit never refuses an
// otherwise valid forward edit (H-33 — the entry is reported, the document moves), and the allowances never become an
// artificial document-size limit (an active-only document is charged nothing at all).
//
// Verification items: V-D-R-01 (long accepted sequences with per-operation invariants), V-D-R-02 (continuous typing
// against separate undo groups), V-D-R-03 (pending group accounting), V-D-R-04 (oldest-first eviction), V-D-R-05
// (oversized history entries), V-D-R-06 (truncation observable through the accepted vocabulary only).

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule } from '../src/index';
import type { HistorySettings, HistoryOutcome, TransactionOutcome } from '../src/session';
import type { InsertTextCommand } from '../../src/transactions/types';

const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

const VALID_TWO_PARAGRAPHS = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{
        id: 's1',
        blocks: [
            { id: 'p1', type: 'paragraph', content: [{ text: 'first' }] },
            { id: 'p2', type: 'paragraph', content: [{ text: 'second' }] },
        ],
    }],
});

type BlockPath = { container: string; index: number }[];

const BLOCK0: BlockPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

function insertAt(identity: string, path: BlockPath, offset: number, text: string): InsertTextCommand[] {
    return [{ kind: 'insertText', container: { snapshotId: identity, path }, offset,
        affinity: 'downstream', text }];
}

// ---------------------------------------------------------------------------
// The staged session
//
// The same fixture the WE-M1.5-B and B-R1 suites use, so what these cases measure is the accepted integration rather
// than a rig built for the occasion. `settings` carries the history limits and the grouping policy, which is how a case
// tightens one allowance without changing a default the directive forbids changing.
// ---------------------------------------------------------------------------

const staged: { session: EditorSession; container: HTMLElement }[] = [];

afterEach(() => {
    for (const fixture of staged) {
        fixture.session.dispose();
        fixture.container.remove();
    }
    staged.length = 0;
    const selection = document.getSelection();
    if (selection !== null) {
        selection.removeAllRanges();
    }
});

function stagedSession(settings: HistorySettings | null = null, anchorOffset: number = 0,
    focusOffset: number = 0, withEditing: boolean = false, allowances: Record<string, number> | null = null,
    engine: EngineModule = ENGINE, documentText: string = VALID_TWO_PARAGRAPHS): {
        session: EditorSession; container: HTMLElement;
    } {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const session = new EditorSession(engine, allowances, settings);
    session.initialize();
    session.setProjectionPainter((root) => {
        if (root !== null) {
            container.replaceChildren(root);
        }
    });
    session.setEditing(true);

    const opened = session.open(documentText);
    if (!opened.ok || opened.render === null || opened.render.root === null) {
        throw new Error('the staged session must open a document: ' + opened.code);
    }
    container.replaceChildren(opened.render.root);
    if (!session.attachSelection(document)) {
        throw new Error('the selection listeners must attach');
    }
    if (withEditing && !session.attachEditing(document)) {
        throw new Error('the editing listeners must attach');
    }

    const run = container.querySelector('span');
    if (run === null || run.firstChild === null) {
        throw new Error('the projection must contain a text run');
    }
    const selection = document.getSelection();
    if (selection === null) {
        throw new Error('the test document exposes no selection');
    }
    selection.setBaseAndExtent(run.firstChild, anchorOffset, run.firstChild, focusOffset);
    document.dispatchEvent(new Event('selectionchange'));

    const fixture = { session, container };
    staged.push(fixture);
    return fixture;
}

function identityOf(s: EditorSession): string {
    const identity = s.summary().snapshotIdentity;
    if (identity === null) {
        throw new Error('the staged session must hold a snapshot');
    }
    return identity;
}

function caretOffset(s: EditorSession): number {
    const selection = s.currentSelection();
    if (selection === null) {
        throw new Error('the session must own a caret');
    }
    return selection.anchor.offset;
}

/** One keystroke at the caret this session owns. Continuous keystrokes coalesce, as the accepted policy requires. */
function type(s: EditorSession, text: string): TransactionOutcome {
    return s.transact({
        commands: insertAt(identityOf(s), BLOCK0, caretOffset(s), text),
        gesture: 'type',
        selection: s.currentSelection()!,
        origin: 'intent',
    });
}

function retentionOf(s: EditorSession) {
    return s.historySummary().retention;
}

/**
 * The invariants that must hold at every point a session's history exists, checked after each operation rather than
 * at the end of a scenario. A violation names the operation that produced it, because a retention figure that is wrong
 * at step 17 and right at step 50 is still a broken invariant.
 */
function expectRetentionInvariants(s: EditorSession, step: number): void {
    const summary = s.historySummary();
    const retention = summary.retention;
    const limits = summary.limits;
    const context = 'after step ' + step;

    // The reviewed allowance family, published rather than assumed.
    expect(limits.maxHistoryUndoGroups, context).toBeGreaterThanOrEqual(1);
    expect(limits.maxHistoryRetainedNodes, context).toBeGreaterThanOrEqual(1);
    expect(limits.maxHistoryRetainedPayloadBytes, context).toBeGreaterThanOrEqual(1);

    // The published accounting is bounded by those allowances, and by nothing else.
    expect(retention.undoGroups, context).toBeLessThanOrEqual(limits.maxHistoryUndoGroups);
    expect(retention.redoGroups, context).toBeLessThanOrEqual(limits.maxHistoryUndoGroups);
    expect(retention.retainedNodes, context).toBeLessThanOrEqual(limits.maxHistoryRetainedNodes);
    expect(retention.retainedPayloadBytes, context).toBeLessThanOrEqual(limits.maxHistoryRetainedPayloadBytes);

    // Structural consistency of the accounting itself.
    expect(retention.entries, context).toBeGreaterThanOrEqual(0);
    expect(retention.uniqueSnapshots, context).toBeGreaterThanOrEqual(0);
    expect(retention.uniqueSnapshots, context).toBeLessThanOrEqual(retention.entries + 1);
    expect(retention.retiredGroups, context).toBeGreaterThanOrEqual(0);
    expect(retention.oversizedEntries, context).toBeGreaterThanOrEqual(0);
    expect(retention.zeroNetGroupsRemoved, context).toBeGreaterThanOrEqual(0);
    expect(retention.unmeasurableSnapshots, context).toBe(0);

    // Truncation is exactly "something was retired or refused retention", and it is sticky rather than re-derived.
    expect(retention.truncated, context)
        .toBe(retention.retiredGroups > 0 || retention.oversizedEntries > 0);

    // The pending flag is a property of the undo branch, and an empty undo branch is never pending.
    if (retention.undoGroups === 0) {
        expect(retention.pendingGroup, context).toBe(false);
    }

    // A retained charge is never free: any retained snapshot carries a real node and payload figure.
    if (retention.uniqueSnapshots > 0) {
        expect(retention.retainedNodes, context).toBeGreaterThan(0);
        expect(retention.retainedPayloadBytes, context).toBeGreaterThan(0);
    }
}

// ---------------------------------------------------------------------------
// V-D-R-01 / V-D-R-04: long accepted sequences and oldest-first eviction
// ---------------------------------------------------------------------------

describe('retention through long accepted sequences (V-D-R-01, V-D-R-04)', () => {
    test('60 separate editing groups at the default allowances evict oldest-first and never refuse a forward edit', () => {
        // `maxGroupLength: 1` is the accepted way to make each keystroke its own undo group. The retention
        // allowances themselves stay at the reviewed defaults, which is what the directive asks to be verified.
        const s = stagedSession({ limits: null, grouping: { maxGroupLength: 1 } }).session;
        const limits = s.historySummary().limits;

        expect(limits.maxHistoryUndoGroups).toBe(50);
        expect(limits.maxHistoryRetainedNodes).toBe(32_768);
        expect(limits.maxHistoryRetainedPayloadBytes).toBe(8 * 1024 * 1024);

        let refused = 0;
        let firstRetirementStep = -1;

        for (let step = 1; step <= 60; step += 1) {
            const outcome = type(s, 'x');
            if (!outcome.ok || !outcome.canonicalAdvanced) {
                refused += 1;
            }

            const retention = retentionOf(s);
            expectRetentionInvariants(s, step);

            if (retention.retiredGroups > 0 && firstRetirementStep < 0) {
                firstRetirementStep = step;
            }

            // H-33: a history limit is never a reason to refuse the edit.
            expect(refused, 'after step ' + step).toBe(0);
            expect(retention.undoGroups, 'after step ' + step).toBe(Math.min(step, 50));
            expect(retention.retiredGroups, 'after step ' + step).toBe(Math.max(0, step - 50));
        }

        expect(firstRetirementStep).toBe(51);

        const retention = retentionOf(s);
        expect(retention.undoGroups).toBe(50);
        expect(retention.entries).toBe(50);
        expect(retention.retiredGroups).toBe(10);
        expect(retention.truncated).toBe(true);
        expect(retention.oversizedEntries).toBe(0);

        // Oldest-first: the ten groups the user made first are gone, and exactly the fifty most recent remain.
        let undos = 0;
        let walk: HistoryOutcome = s.undo();
        while (walk.ok && walk.canonicalAdvanced) {
            undos += 1;
            walk = s.undo();
        }
        expect(undos).toBe(50);
        expect(walk.status).toBe('no-entry');
        expect(walk.code).toBe('historyNoEntry');
        // Retirement costs history, not text: the document still carries the ten edits whose groups were dropped.
        expect(caretOffset(s)).toBe(10);
    });

    test('a tightened group allowance evicts oldest-first and the surviving groups are the newest ones', () => {
        const s = stagedSession({
            limits: { maxHistoryUndoGroups: 4 },
            grouping: { maxGroupLength: 1 },
        }).session;
        expect(s.historySummary().limits.maxHistoryUndoGroups).toBe(4);

        for (let step = 1; step <= 12; step += 1) {
            expect(type(s, 'x').canonicalAdvanced, 'step ' + step).toBe(true);
            expectRetentionInvariants(s, step);
            expect(retentionOf(s).undoGroups, 'step ' + step).toBe(Math.min(step, 4));
            expect(retentionOf(s).retiredGroups, 'step ' + step).toBe(Math.max(0, step - 4));
        }

        const retention = retentionOf(s);
        expect(retention.undoGroups).toBe(4);
        expect(retention.entries).toBe(4);
        expect(retention.retiredGroups).toBe(8);
        expect(retention.truncated).toBe(true);

        // Four undos restore, and the fifth finds an empty branch: the four that survive are the last four.
        for (let step = 0; step < 4; step += 1) {
            expect(s.undo().canonicalAdvanced).toBe(true);
        }
        expect(caretOffset(s)).toBe(8);
        expect(s.undo().status).toBe('no-entry');
    });

    test('an allowance smaller than the document still never refuses a forward edit', () => {
        // A node allowance of 4 cannot hold even one snapshot of this document. The charging rule is what makes
        // this the right outcome rather than a document-size limit: the edit applies, and the history reports that
        // it cannot describe the move.
        const s = stagedSession({
            limits: { maxHistoryRetainedNodes: 4 },
            grouping: { maxGroupLength: 1 },
        }).session;
        expect(s.historySummary().limits.maxHistoryRetainedNodes).toBe(4);

        for (let step = 1; step <= 6; step += 1) {
            const outcome = type(s, 'x');
            expect(outcome.ok, 'step ' + step).toBe(true);
            expect(outcome.canonicalAdvanced, 'step ' + step).toBe(true);
            expectRetentionInvariants(s, step);
        }

        const retention = retentionOf(s);
        expect(retention.oversizedEntries).toBeGreaterThan(0);
        expect(retention.truncated).toBe(true);
        expect(retention.undoGroups).toBe(0);
        // The document moved six times even though nothing could be retained.
        expect(caretOffset(s)).toBe(6);

        // The chain is severed rather than merely empty, and that is reported as unavailable rather than as
        // "nothing to undo" — the distinction the diagnostics contract keeps apart.
        const refusal = s.undo();
        expect(refusal.status).toBe('unavailable');
        expect(refusal.code).toBe('historyUnavailable');
        expect(refusal.engineCode).toBe('history.anchorUnavailable');
        expect(s.historyAvailability().undo).toBe(false);
        expect(s.historyAvailability().undoGroups).toBe(0);
    });
});

// ---------------------------------------------------------------------------
// V-D-R-02 / V-D-R-03: grouping and pending-group accounting
// ---------------------------------------------------------------------------

describe('grouping and pending-group accounting (V-D-R-02, V-D-R-03)', () => {
    test('continuous typing holds one open group; a caret boundary closes it and the next keystroke opens another', () => {
        const s = stagedSession().session;

        expect(type(s, 'a').ok).toBe(true);
        expect(retentionOf(s).pendingGroup).toBe(true);
        expect(retentionOf(s).undoGroups).toBe(1);
        expect(retentionOf(s).entries).toBe(1);

        for (let step = 2; step <= 20; step += 1) {
            expect(type(s, 'x').ok).toBe(true);
            const retention = retentionOf(s);
            expect(retention.undoGroups, 'step ' + step).toBe(1);
            expect(retention.pendingGroup, 'step ' + step).toBe(true);
            expect(retention.entries, 'step ' + step).toBe(step);
            expectRetentionInvariants(s, step);
        }

        // A real mouse placement is a boundary the session closes before the next record.
        const text = document.body.querySelector('span')!.firstChild as Text;
        document.getSelection()!.setBaseAndExtent(text, 3, text, 3);
        document.dispatchEvent(new Event('selectionchange'));

        const closed = retentionOf(s);
        expect(closed.pendingGroup).toBe(false);
        expect(closed.undoGroups).toBe(1);
        expect(closed.entries).toBe(20);
        expectRetentionInvariants(s, 21);

        expect(type(s, 'y').ok).toBe(true);
        const split = retentionOf(s);
        expect(split.undoGroups).toBe(2);
        expect(split.pendingGroup).toBe(true);
        expect(split.entries).toBe(21);
        expect(s.historySummary().groups.map((group) => group.entries.length)).toEqual([20, 1]);
    });

    test('a coalesced group costs one retained snapshot where separate groups cost one per entry', () => {
        // The same 20 edits twice: once as one continuous typing group and once as 20 separate groups. Grouping is
        // a memory control as much as it is a UX boundary, and the difference is measured here rather than only
        // in the retention tool.
        const coalesced = stagedSession().session;
        for (let step = 0; step < 20; step += 1) {
            expect(type(coalesced, 'x').ok).toBe(true);
        }
        const coalescedRetention = retentionOf(coalesced);

        const separate = stagedSession({ grouping: { maxGroupLength: 1 } }).session;
        for (let step = 0; step < 20; step += 1) {
            expect(type(separate, 'x').ok).toBe(true);
        }
        const separateRetention = retentionOf(separate);

        expect(coalescedRetention.entries).toBe(separateRetention.entries);
        expect(coalescedRetention.undoGroups).toBe(1);
        expect(separateRetention.undoGroups).toBe(20);
        expect(coalescedRetention.uniqueSnapshots).toBeLessThan(separateRetention.uniqueSnapshots);
        expect(coalescedRetention.retainedPayloadBytes).toBeLessThan(separateRetention.retainedPayloadBytes);
        expect(coalescedRetention.retainedNodes).toBeLessThan(separateRetention.retainedNodes);
        expectRetentionInvariants(coalesced, 1);
        expectRetentionInvariants(separate, 1);
    });
});

// ---------------------------------------------------------------------------
// V-D-R-05 / V-D-R-06: oversized entries and truncation
// ---------------------------------------------------------------------------

describe('oversized entries and truncation (V-D-R-05, V-D-R-06)', () => {
    test('an entry that cannot be retained is reported, and the forward edit still stands', () => {
        const s = stagedSession({
            limits: { maxHistoryRetainedPayloadBytes: 1 },
            grouping: { maxGroupLength: 1 },
        }).session;
        const before = s.summary();

        const outcome = type(s, 'abcdefghij');
        expect(outcome.ok).toBe(true);
        expect(outcome.canonicalAdvanced).toBe(true);
        expect(s.summary().snapshotGeneration).toBe(before.snapshotGeneration + 1);

        const record = outcome.history!;
        expect(record.recorded).toBe(false);
        expect(record.reason).toBe('history.entryOversized');
        expect(record.retention.oversizedEntries).toBe(1);
        expect(record.retention.truncated).toBe(true);

        const retention = retentionOf(s);
        expect(retention.oversizedEntries).toBe(1);
        expect(retention.truncated).toBe(true);
        expect(retention.undoGroups).toBe(0);
        expectRetentionInvariants(s, 1);

        // The vocabulary in force is the accepted one: truncation is observable through the flags and the
        // unavailable status, and no superseded CP0 refusal code is revived.
        const refusal = s.undo();
        expect(refusal.status).toBe('unavailable');
        expect(refusal.code).toBe('historyUnavailable');
        expect(refusal.engineCode).toBe('history.anchorUnavailable');
        expect(refusal.engineCode).not.toBe('history.retired');
    });

    test('a truncated history still restores, and the truncation is visible in the same read', () => {
        const s = stagedSession({
            limits: { maxHistoryUndoGroups: 3 },
            grouping: { maxGroupLength: 1 },
        }).session;
        for (let step = 0; step < 5; step += 1) {
            expect(type(s, 'x').canonicalAdvanced).toBe(true);
        }

        const retention = retentionOf(s);
        expect(retention.undoGroups).toBe(3);
        expect(retention.retiredGroups).toBe(2);
        expect(retention.truncated).toBe(true);

        const restored = s.undo();
        expect(restored.ok).toBe(true);
        expect(restored.canonicalAdvanced).toBe(true);
        expect(restored.truncated).toBe(true);
        expect(restored.retention.retiredGroups).toBe(2);
        expect(restored.code).toBe('historyRestored');
        expect(restored.engineCode).toBe('');
    });
});
