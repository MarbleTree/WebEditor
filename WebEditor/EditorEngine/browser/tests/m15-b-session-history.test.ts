// @vitest-environment jsdom
// WE-M1.5-B (WP6): the browser session's history integration, proved at the session layer.
//
// The history engine itself is accepted and has its own suites (`tests/m15-a-*.test.ts`). What is under test here is
// the seam: that one editing session owns one history, that the session's dispatcher reports every transaction to it
// with the guard the session holds, that the session's grouping table produces the coalescence and the boundaries the
// directive names, that undo and redo put an engine state into force across the whole session at once, and that a
// restoration this layer declines leaves the session exactly as it was.
//
// The engine is the real one, reached through the same injection the published artifact uses, so a test here exercises
// the actual canonical boundary rather than a stand-in. Nothing in this file reaches into the history implementation:
// every claim is read from what the session publishes.
//
// Verification items: V-C-01 (typing/deletion coalescence), V-C-02 (explicit and automatic boundaries), V-C-03
// (undo/redo selection restoration), V-C-04 (formatting and structural units), V-C-05 (redo invalidation), V-C-06
// (zero-net group removal), V-C-07 (refused restoration atomicity), V-C-08 (document replacement and disposal),
// V-C-09 (two independent sessions), V-C-10 (retention pressure).

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule } from '../src/index';
import { HISTORY_STATUS } from '../../src/history/types';
import type { HistorySettings, HistoryOutcome, HistorySummary, TransactionHistoryRecord,
    TransactionOutcome } from '../src/session';
import type { InsertTextCommand, DeleteSelectionCommand, SplitBlockCommand, MergeBlocksCommand,
    SetMarksCommand } from '../../src/transactions/types';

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

const VALID_EMPTY = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [] }] }],
});

type BlockPath = { container: string; index: number }[];

const BLOCK0: BlockPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];
const BLOCK1: BlockPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 1 }];

/** One logical caret inside a block, in the shape the engine accepts. */
function caretIn(identity: string, path: BlockPath, offset: number) {
    return { container: { snapshotId: identity, path }, offset, affinity: 'downstream' };
}

/** One text insertion at a caret, in the shape the engine accepts. */
function insertAt(identity: string, path: BlockPath, offset: number, text: string): InsertTextCommand[] {
    return [{ kind: 'insertText', container: { snapshotId: identity, path }, offset, affinity: 'downstream', text }];
}

/** Backspace: the range behind the caret, removed. */
function backspaceAt(identity: string, path: BlockPath, offset: number): DeleteSelectionCommand[] {
    return [{ kind: 'deleteSelection',
        selection: { anchor: caretIn(identity, path, offset), focus: caretIn(identity, path, offset - 1) } }];
}

/** Delete: the range ahead of the caret, removed. */
function deleteForwardAt(identity: string, path: BlockPath, offset: number): DeleteSelectionCommand[] {
    return [{ kind: 'deleteSelection',
        selection: { anchor: caretIn(identity, path, offset), focus: caretIn(identity, path, offset + 1) } }];
}

/** A keystroke that changes nothing: an empty insertion at a caret, which the engine reports as `no-change`. */
function emptyInsertAt(identity: string, path: BlockPath, offset: number): InsertTextCommand[] {
    return [{ kind: 'insertText', container: { snapshotId: identity, path }, offset, affinity: 'downstream', text: '' }];
}

/** One paragraph split at a caret. */
function splitAt(identity: string, path: BlockPath, offset: number, newId: string): SplitBlockCommand[] {
    return [{ kind: 'splitBlock', container: { snapshotId: identity, path }, offset, affinity: 'downstream', newId }];
}

/** One paragraph merge of the first two paragraphs. */
function mergeFirstTwo(identity: string): MergeBlocksCommand[] {
    return [{ kind: 'mergeBlocks', first: { snapshotId: identity, path: BLOCK0 },
        second: { snapshotId: identity, path: BLOCK1 } }];
}

/** One mark command over a range, in the shape the engine accepts. */
function markCommands(identity: string, anchorOffset: number, focusOffset: number,
    markType: string = 'bold'): SetMarksCommand[] {
    return [{
        kind: 'setMarks',
        selection: { anchor: caretIn(identity, BLOCK0, anchorOffset), focus: caretIn(identity, BLOCK0, focusOffset) },
        marks: [{ type: markType, style: '', double: false, href: '', title: '', target: '', value: null,
            styleId: null, description: '' }],
    }];
}

// ---------------------------------------------------------------------------
// The staged session
//
// Every case here needs a session whose projection is on the page and whose selection listeners are attached, because
// the dispatcher refuses an `intent` whose selection the session does not own and whose caret the page does not show.
// The painter replaces rather than appends: an undo re-projects, and a container holding two roots would make every
// projection assertion ambiguous.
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
    focusOffset: number = 0): { session: EditorSession; container: HTMLElement } {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const session = new EditorSession(ENGINE, null, settings);
    session.initialize();
    session.setProjectionPainter((root) => {
        if (root !== null) {
            container.replaceChildren(root);
        }
    });
    session.setEditing(true);

    const opened = session.open(VALID_TWO_PARAGRAPHS);
    if (!opened.ok || opened.render === null || opened.render.root === null) {
        throw new Error('the staged session must open a document: ' + opened.code);
    }
    container.replaceChildren(opened.render.root);
    if (!session.attachSelection(document)) {
        throw new Error('the selection listeners must attach');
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
    // The session captures a canonical selection when the browser reports one, exactly as a real drag is followed
    // by a `selectionchange` delivery.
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

/** The caret the session currently owns, as the offset inside the block it names. */
function caretOffset(s: EditorSession): number {
    const selection = s.currentSelection();
    if (selection === null) {
        throw new Error('the session must own a caret');
    }
    return selection.anchor.offset;
}

/**
 * One keystroke, dispatched the way the editing layer dispatches one: from the selection this session currently owns,
 * at the caret the page currently shows. The offset is read from that selection rather than assumed, which is what
 * makes a run of these calls a run of continuous typing rather than a scripted sequence of positions.
 */
function type(s: EditorSession, text: string): TransactionOutcome {
    return s.transact({
        commands: insertAt(identityOf(s), BLOCK0, caretOffset(s), text),
        gesture: 'type',
        selection: s.currentSelection()!,
        origin: 'intent',
    });
}

function backspace(s: EditorSession): TransactionOutcome {
    return s.transact({
        commands: backspaceAt(identityOf(s), BLOCK0, caretOffset(s)),
        gesture: 'backspace',
        selection: s.currentSelection()!,
        origin: 'intent',
    });
}

function deleteForward(s: EditorSession): TransactionOutcome {
    return s.transact({
        commands: deleteForwardAt(identityOf(s), BLOCK0, caretOffset(s)),
        gesture: 'delete',
        selection: s.currentSelection()!,
        origin: 'intent',
    });
}

/** The canonical text the session holds, as the engine's own canonical writer produces it. */
function canonicalText(s: EditorSession): string {
    const exported = s.exportCanonical();
    if (!exported.ok) {
        throw new Error('the session must export its document: ' + exported.findings[0]?.code);
    }
    return exported.text;
}

/** The text the page is showing under the session's projection. */
function pageText(container: HTMLElement): string {
    return container.textContent ?? '';
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

// ---------------------------------------------------------------------------
// V-C-08 / WP1: one history per session, and nothing else
// ---------------------------------------------------------------------------

describe('session history ownership and lifecycle (WP1)', () => {
    test('establishing a document establishes the history that describes it', () => {
        const s = stagedSession().session;
        const summary = s.historySummary();

        expect(summary.disposed).toBe(false);
        expect(summary.identity).not.toBe('');
        // The document load is the first activation, so the guard the session holds is already in force before any
        // edit has been made.
        expect(summary.activation).not.toBe(null);
        expect((summary.activation as string).startsWith('activation:' + summary.identity + ':')).toBe(true);
        expect(summary.retention.undoGroups).toBe(0);
        expect(summary.retention.entries).toBe(0);
        expect(summary.retention.pendingGroup).toBe(false);
        expect(summary.groups.length).toBe(0);
    });

    test('the session takes the approved defaults when the host supplies no policy', () => {
        const limits = stagedSession().session.historySummary().limits;
        expect(limits.maxHistoryUndoGroups).toBe(50);
        expect(limits.maxHistoryRetainedNodes).toBe(32768);
        expect(limits.maxHistoryRetainedPayloadBytes).toBe(8388608);
    });

    test('a host may tighten the retention allowances without widening any of them', () => {
        const limits = stagedSession({ limits: { maxHistoryUndoGroups: 3, maxHistoryRetainedNodes: 64 } })
            .session.historySummary().limits;
        expect(limits.maxHistoryUndoGroups).toBe(3);
        expect(limits.maxHistoryRetainedNodes).toBe(64);
        // Unset keys inherit rather than becoming zero.
        expect(limits.maxHistoryRetainedPayloadBytes).toBe(8388608);
    });

    test('an allowance outside the approved ceiling refuses the session rather than being clamped', () => {
        // 200 is the ceiling the history layer publishes for `maxHistoryUndoGroups`, and 4096 for `maxGroupLength`;
        // a host cannot ask for more, and it cannot ask for zero either.
        expect(() => stagedSession({ limits: { maxHistoryUndoGroups: 5000 } })).toThrow(TypeError);
        expect(() => stagedSession({ limits: { maxHistoryUndoGroups: 0 } })).toThrow(TypeError);
        expect(() => stagedSession({ grouping: { maxGroupLength: 100000 } })).toThrow(TypeError);
    });

    test('disposing the session disposes its history, and a later undo says so', () => {
        const s = stagedSession().session;
        expect(type(s, 'x').ok).toBe(true);

        expect(s.dispose()).toBe(true);
        const summary = s.historySummary();
        expect(summary.disposed).toBe(true);
        expect(summary.activation).toBe(null);
        expect(summary.retention.entries).toBe(0);
        expect(summary.groups.length).toBe(0);

        const refused = s.undo();
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('sessionDisposed');
        expect(refused.canonicalAdvanced).toBe(false);
        expect(refused.entries).toBe(0);
        // Disposal is idempotent, and the second call still reports the same state rather than a second fault.
        expect(s.dispose()).toBe(false);
        expect(s.historySummary().disposed).toBe(true);
    });
});

// ---------------------------------------------------------------------------
// V-C-06 / WP2: what the dispatcher reports to the history
// ---------------------------------------------------------------------------

describe('transaction recording (WP2)', () => {
    test('an applied transaction records one entry carrying both selections', () => {
        const s = stagedSession().session;
        const before = identityOf(s);

        const applied = type(s, 'x');
        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');

        const record: TransactionHistoryRecord = applied.history;
        expect(record.recorded).toBe(true);
        expect(record.reason).toBe('');
        expect(record.groupKind).toBe('typing');
        expect(record.beforeSelectionStatus).toBe('stored');
        expect(record.afterSelectionStatus).toBe('stored');
        expect(record.truncated).toBe(false);
        expect(record.retention.entries).toBe(1);

        const groups = s.historySummary().groups;
        expect(groups.length).toBe(1);
        expect(groups[0].entries.length).toBe(1);
        // The entry names the two states the transaction moved between, so the history describes the document the
        // session actually had rather than a state it inferred.
        expect(groups[0].entries[0].beforeSnapshotId).toBe(before);
        expect(groups[0].entries[0].afterSnapshotId).toBe(identityOf(s));
        expect(groups[0].entries[0].commandsApplied).toBe(1);
        expect(groups[0].boundary).toBe('pending');
    });

    test('a refused transaction records nothing and leaves both branches exactly as they were', () => {
        const s = stagedSession().session;
        expect(type(s, 'x').ok).toBe(true);
        const before = s.historySummary();

        // A split whose new id collides with an existing block is refused by the canonical transaction layer.
        const refused = s.transact({
            commands: splitAt(identityOf(s), BLOCK0, 2, 'p2'),
            gesture: 'enter',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(refused.ok).toBe(false);
        expect(refused.status).toBe('refused');
        expect(refused.history.recorded).toBe(false);
        expect(refused.history.reason).toBe('not-applied');
        expect(refused.history.groupKind).toBe('');

        const after = s.historySummary();
        expect(after.retention).toEqual(before.retention);
        expect(after.activation).toBe(before.activation);
        expect(after.groups.length).toBe(1);
        expect(canonicalText(s)).toContain('xfirst');
    });

    test('a transaction this layer never dispatched reports the absence of a record, not a fault', () => {
        const s = stagedSession(null, 0, 0).session;
        const before = s.historySummary();

        // The dispatcher's own backstop refuses a formatting command over a collapsed selection before the engine is
        // reached, so there is no transaction to report.
        const refused = s.transact({
            commands: markCommands(identityOf(s), 0, 1),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('intentUnsupported');
        expect(refused.history.recorded).toBe(false);
        expect(refused.history.reason).toBe('not-dispatched');
        expect(refused.history.findings.length).toBe(0);
        expect(s.historySummary().retention).toEqual(before.retention);
    });

    test('a no-change transaction records nothing and does not invalidate a redo the user can still take', () => {
        const s = stagedSession().session;
        expect(type(s, 'x').ok).toBe(true);
        expect(s.undo().status).toBe(HISTORY_STATUS.restored);
        expect(s.historySummary().retention.redoGroups).toBe(1);

        const unchanged = s.transact({
            commands: emptyInsertAt(identityOf(s), BLOCK0, caretOffset(s)),
            gesture: 'type',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(unchanged.ok).toBe(true);
        expect(unchanged.status).toBe('no-change');
        expect(unchanged.history.recorded).toBe(false);
        expect(unchanged.history.reason).toBe('no-change');
        expect(unchanged.history.groupKind).toBe('');
        expect(s.historySummary().retention.redoGroups).toBe(1);

        const redone = s.redo();
        expect(redone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalText(s)).toContain('xfirst');
    });

    test('retention pressure reports the oversized entry without discarding the forward edit', () => {
        const fixture = stagedSession({ limits: { maxHistoryRetainedNodes: 1 } });
        const s = fixture.session;

        const applied = type(s, 'x');
        // The edit stands: the session holds the new document and the page shows it.
        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(canonicalText(s)).toContain('xfirst');
        expect(pageText(fixture.container)).toContain('xfirst');
        // What the history reports is that this entry could never have been retained.
        expect(applied.history.recorded).toBe(false);
        expect(applied.history.reason).toBe('history.entryOversized');
        expect(applied.history.retention.oversizedEntries).toBe(1);
        // The guard still follows the document, so the next transaction is not refused as origin-stale.
        expect(s.historySummary().activation).not.toBe(null);
        expect(type(s, 'y').status).toBe('applied');
        expect(canonicalText(s)).toContain('xyfirst');
    });

    test('retention pressure retires the oldest groups and keeps the newest forward edit', () => {
        // The grouping ceiling splits the typing into groups of two keystrokes; the undo ceiling is tighter still, so
        // the oldest groups retire while the newest forward edit stays reversible.
        const s = stagedSession({
            limits: { maxHistoryUndoGroups: 2 },
            grouping: { maxGroupLength: 2 },
        }).session;
        for (const ch of 'abcdefgh') {
            const typed = type(s, ch);
            expect(typed.ok).toBe(true);
            expect(typed.status).toBe('applied');
        }

        const summary = s.historySummary();
        expect(summary.retention.undoGroups).toBe(2);
        expect(summary.retention.retiredGroups).toBe(2);
        expect(summary.retention.entries).toBe(4);
        expect(summary.groups.length).toBe(2);
        expect(summary.groups[0].entries.length).toBe(2);

        expect(s.undo().ok).toBe(true);
        expect(s.undo().ok).toBe(true);
        // The undo branch is now empty: a deterministic outcome with no engine finding, reported as no entry.
        expect(s.undo().status).toBe(HISTORY_STATUS.noEntry);
        expect(s.undo().code).toBe('historyNoEntry');
        expect(s.redo().ok).toBe(true);
        expect(s.redo().ok).toBe(true);
        expect(s.redo().status).toBe(HISTORY_STATUS.noEntry);
        expect(s.redo().code).toBe('historyNoEntry');
    });
});

// ---------------------------------------------------------------------------
// V-C-01, V-C-02 / WP3: coalescence and boundaries
// ---------------------------------------------------------------------------

describe('grouping behaviour (WP3)', () => {
    test('continuous typing is one group, and every keystroke still applied immediately', () => {
        const s = stagedSession().session;
        for (const character of ['a', 'b', 'c']) {
            expect(type(s, character).ok).toBe(true);
        }

        const groups = s.historySummary().groups;
        expect(groups.length).toBe(1);
        expect(groups[0].kind).toBe('typing');
        expect(groups[0].entries.length).toBe(3);
        expect(groups[0].boundary).toBe('pending');
        // Only the history representation is coalesced: the document already carries all three characters.
        expect(canonicalText(s)).toContain('abcfirst');
    });

    test('continuous Backspace is one coalesced deletion group', () => {
        const s = stagedSession().session;
        expect(type(s, 'abc').ok).toBe(true);
        for (let i = 0; i < 3; i += 1) {
            expect(backspace(s).ok).toBe(true);
        }

        const groups = s.historySummary().groups;
        expect(groups.length).toBe(2);
        expect(groups[1].kind).toBe('deletion');
        expect(groups[1].entries.length).toBe(3);
        expect(canonicalText(s)).toContain('first');
    });

    test('continuous Delete is one coalesced deletion group', () => {
        const s = stagedSession().session;
        for (let i = 0; i < 3; i += 1) {
            expect(deleteForward(s).ok).toBe(true);
        }

        const groups = s.historySummary().groups;
        expect(groups.length).toBe(1);
        expect(groups[0].kind).toBe('deletion');
        expect(groups[0].entries.length).toBe(3);
    });

    test('a caret movement closes the group and adds no entry', () => {
        const s = stagedSession().session;
        expect(type(s, 'a').ok).toBe(true);
        expect(s.historySummary().retention.pendingGroup).toBe(true);

        const moved = s.selectionNavigate('ArrowRight', false);
        expect(moved.ok).toBe(true);
        expect(moved.navigationStatus).toBe('moved');

        const summary = s.historySummary();
        expect(summary.retention.pendingGroup).toBe(false);
        expect(summary.retention.entries).toBe(1);
        expect(summary.groups.length).toBe(1);
        expect(summary.groups[0].boundary).toBe('undo');

        // The next keystroke starts a group rather than joining the one the movement interrupted.
        expect(type(s, 'b').ok).toBe(true);
        expect(s.historySummary().groups.length).toBe(2);
    });

    test('a mouse selection closes the group and adds no entry', () => {
        const fixture = stagedSession();
        const s = fixture.session;
        expect(type(s, 'a').ok).toBe(true);

        const run = fixture.container.querySelector('span');
        const selection = document.getSelection();
        selection?.setBaseAndExtent(run!.firstChild!, 2, run!.firstChild!, 4);
        const captured = s.selectionCapture();
        expect(captured.ok).toBe(true);

        const summary = s.historySummary();
        expect(summary.retention.pendingGroup).toBe(false);
        expect(summary.retention.entries).toBe(1);
        expect(summary.groups[0].boundary).toBe('undo');
    });

    test('a caret movement that moved closes the group', () => {
        const s = stagedSession().session;
        expect(type(s, 'a').ok).toBe(true);
        expect(s.historySummary().retention.pendingGroup).toBe(true);

        expect(s.selectionNavigate('ArrowLeft', false).navigationStatus).toBe('moved');
        expect(s.historySummary().retention.pendingGroup).toBe(false);
        expect(s.historySummary().groups.length).toBe(1);
    });

    test('a navigation this session refuses leaves the open group untouched', () => {
        const s = stagedSession().session;
        expect(deleteForward(s).ok).toBe(true);
        expect(caretOffset(s)).toBe(0);
        expect(s.historySummary().retention.pendingGroup).toBe(true);

        // The caret is at the start of the document's first block: Left has nowhere to go, so the navigation is refused
        // rather than relocated, and a refusal must not close a group it did not perform (H-19).
        const nav = s.selectionNavigate('ArrowLeft', false);
        expect(nav.ok).toBe(false);
        expect(s.historySummary().retention.pendingGroup).toBe(true);
        expect(s.historySummary().retention.entries).toBe(1);
        expect(s.historySummary().groups.length).toBe(1);
    });

    test('a change of activity closes the group', () => {
        const s = stagedSession().session;
        expect(type(s, 'ab').ok).toBe(true);
        expect(backspace(s).ok).toBe(true);
        expect(type(s, 'c').ok).toBe(true);

        const groups = s.historySummary().groups;
        expect(groups.map((group) => group.kind)).toEqual(['typing', 'deletion', 'typing']);
        expect(groups.map((group) => group.entries.length)).toEqual([1, 1, 1]);
    });

    test('a cut is a unit even though its command is a deletion', () => {
        const s = stagedSession(null, 0, 3).session;
        expect(type(s, 'a').ok).toBe(true);

        const cut = s.transact({
            commands: [{ kind: 'deleteSelection',
                selection: { anchor: caretIn(identityOf(s), BLOCK0, 0), focus: caretIn(identityOf(s), BLOCK0, 1) } }],
            gesture: 'cut',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(cut.ok).toBe(true);
        expect(cut.history.groupKind).toBe('single');
        expect(s.historySummary().groups.map((group) => group.kind)).toEqual(['typing', 'single']);
    });

    test('inactivity closes the group', async () => {
        // The interval is wide enough that two keystrokes dispatched back to back always fall inside it, and the wait
        // past it is longer again, so the boundary is decided by the pause rather than by scheduling noise.
        const s = stagedSession({ grouping: { inactivityIntervalMs: 1000 } }).session;
        expect(type(s, 'a').ok).toBe(true);
        expect(type(s, 'b').ok).toBe(true);
        expect(s.historySummary().groups[0].entries.length).toBe(2);

        await sleep(1200);

        expect(type(s, 'c').ok).toBe(true);
        const groups = s.historySummary().groups;
        expect(groups.length).toBe(2);
        expect(groups.map((group) => group.entries.length)).toEqual([2, 1]);
    });

    test('the approved group length limit closes the group', () => {
        const s = stagedSession({ grouping: { maxGroupLength: 2 } }).session;
        for (const character of ['a', 'b', 'c', 'd', 'e']) {
            expect(type(s, character).ok).toBe(true);
        }
        expect(s.historySummary().groups.map((group) => group.entries.length)).toEqual([2, 2, 1]);
    });
});

// ---------------------------------------------------------------------------
// V-C-03, V-C-04 / WP4: undo and redo dispatch
// ---------------------------------------------------------------------------

describe('undo and redo dispatch (WP4)', () => {
    test('undo restores the state and the caret the group started from', () => {
        const s = stagedSession().session;
        expect(type(s, 'abc').ok).toBe(true);
        expect(canonicalText(s)).toContain('abcfirst');
        expect(caretOffset(s)).toBe(3);

        const undone = s.undo();
        expect(undone.ok).toBe(true);
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.direction).toBe('undo');
        expect(undone.code).toBe('historyRestored');
        expect(undone.canonicalAdvanced).toBe(true);
        expect(undone.projectionFailed).toBe(false);
        expect(undone.entries).toBe(1);
        expect(undone.selectionStatus).toBe('restored');
        expect(canonicalText(s)).toContain('first');
        expect(canonicalText(s)).not.toContain('abcfirst');
        expect(caretOffset(s)).toBe(0);
        expect(s.currentSelection()!.collapsed).toBe(true);
    });

    test('redo restores the state and the caret the group ended at', () => {
        const s = stagedSession().session;
        expect(type(s, 'abc').ok).toBe(true);

        expect(s.undo().ok).toBe(true);
        const redone = s.redo();
        expect(redone.ok).toBe(true);
        expect(redone.status).toBe(HISTORY_STATUS.restored);
        expect(redone.code).toBe('historyRestored');
        expect(canonicalText(s)).toContain('abcfirst');
        expect(caretOffset(s)).toBe(3);
    });

    test('undo restores a range selection with the affinity it was captured with', () => {
        const s = stagedSession(null, 1, 4).session;
        const applied = s.transact({
            commands: markCommands(identityOf(s), 1, 4),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(applied.ok).toBe(true);
        expect(applied.history.groupKind).toBe('formatting');

        const undone = s.undo();
        expect(undone.ok).toBe(true);
        expect(undone.selectionStatus).toBe('restored');
        const selection = s.currentSelection();
        expect(selection).not.toBe(null);
        expect(selection!.collapsed).toBe(false);
        expect(selection!.anchor.offset).toBe(1);
        expect(selection!.focus.offset).toBe(4);
        // The stored selection is the one the session held, affinity and all; nothing here maps or relocates it.
        const stored = undone.group!.entries[0].beforeSelection;
        expect(stored).not.toBe(null);
        expect(stored!.anchor.offset).toBe(1);
        expect(stored!.anchor.affinity).toBe(selection!.anchor.affinity);
    });

    test('an empty undo branch and an empty redo branch both report no entry', () => {
        const s = stagedSession().session;
        const noUndo = s.undo();
        expect(noUndo.ok).toBe(false);
        expect(noUndo.status).toBe(HISTORY_STATUS.noEntry);
        expect(noUndo.code).toBe('historyNoEntry');
        // An empty branch is a deterministic outcome rather than a fault, so the engine supplies no finding for it
        // and this layer invents no label beyond its own code.
        expect(noUndo.engineCode).toBe('');
        expect(noUndo.detail).toBe('');

        const noRedo = s.redo();
        expect(noRedo.ok).toBe(false);
        expect(noRedo.status).toBe(HISTORY_STATUS.noEntry);
        expect(noRedo.code).toBe('historyNoEntry');
        expect(noRedo.engineCode).toBe('');
    });

    test('a session with no document reports unavailable history rather than a fault', () => {
        const s = new EditorSession(ENGINE, null);
        s.initialize();
        const refused = s.undo();
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('historyNoEntry');
        expect(refused.detail).toContain('no document');
        expect(refused.canonicalAdvanced).toBe(false);
    });

    test('formatting is an independent group that undoes on its own', () => {
        const fixture = stagedSession(null, 1, 4);
        const s = fixture.session;
        const before = canonicalText(s);
        expect(type(s, 'x').ok).toBe(true);

        // A formatting command needs a noncollapsed selection, and typing leaves a caret, so the range is re-established
        // the way a user would drag one out before pressing the formatting control.
        const run = fixture.container.querySelector('span');
        const selection = document.getSelection();
        selection?.setBaseAndExtent(run!.firstChild!, 1, run!.firstChild!, 4);
        expect(s.selectionCapture().ok).toBe(true);

        const marked = s.transact({
            commands: markCommands(identityOf(s), 1, 4),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(marked.ok).toBe(true);
        const withMarks = canonicalText(s);
        expect(withMarks).not.toBe(before);

        expect(s.historySummary().groups.map((group) => group.kind)).toEqual(['typing', 'formatting']);
        expect(s.historySummary().groups[0].boundary).toBe('undo');

        // One undo takes the formatting off and leaves the typed character in place.
        expect(s.undo().ok).toBe(true);
        expect(canonicalText(s)).toContain('fxirst');
        expect(canonicalText(s)).not.toContain('bold');
        expect(s.undo().ok).toBe(true);
        expect(canonicalText(s)).toBe(before);
    });

    test('a paragraph split is an independent group', () => {
        const s = stagedSession().session;
        const before = canonicalText(s);
        const split = s.transact({
            commands: splitAt(identityOf(s), BLOCK0, 2, 'p1b'),
            gesture: 'enter',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(split.ok).toBe(true);
        expect(split.history.groupKind).toBe('split');
        expect(s.historySummary().groups.map((group) => group.kind)).toEqual(['split']);
        expect(canonicalText(s)).toContain('p1b');

        expect(s.undo().ok).toBe(true);
        expect(canonicalText(s)).toBe(before);
        expect(canonicalText(s)).not.toContain('p1b');
    });

    test('a paragraph merge is an independent group', () => {
        const s = stagedSession().session;
        const split = s.transact({
            commands: splitAt(identityOf(s), BLOCK0, 2, 'p1b'),
            gesture: 'enter',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(split.ok).toBe(true);
        const merged = s.transact({
            commands: mergeFirstTwo(identityOf(s)),
            gesture: 'delete',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(merged.ok).toBe(true);
        expect(merged.history.groupKind).toBe('merge');
        expect(s.historySummary().groups.map((group) => group.kind)).toEqual(['split', 'merge']);

        expect(s.undo().ok).toBe(true);
        expect(canonicalText(s)).toContain('p1b');
    });
});

// ---------------------------------------------------------------------------
// V-C-05, V-C-06, V-C-07, V-C-10 / WP2+WP5: branch truth and restoration atomicity
// ---------------------------------------------------------------------------

describe('branch truth and restoration atomicity (WP2, WP5)', () => {
    test('a forward edit discards the redo branch it would have superseded', () => {
        const s = stagedSession().session;
        expect(type(s, 'x').ok).toBe(true);
        expect(s.undo().ok).toBe(true);
        expect(s.historySummary().retention.redoGroups).toBe(1);

        expect(type(s, 'y').ok).toBe(true);
        expect(s.historySummary().retention.redoGroups).toBe(0);
        expect(canonicalText(s)).toContain('yfirst');

        const redone = s.redo();
        expect(redone.ok).toBe(false);
        expect(redone.status).toBe(HISTORY_STATUS.noEntry);
        expect(redone.engineCode).toBe('');
        // The forward edit stands, and the undo branch still describes it.
        expect(canonicalText(s)).toContain('yfirst');
        expect(s.undo().ok).toBe(true);
        expect(canonicalText(s)).toContain('first');
    });

    test('a keystroke that changed nothing costs the user no undo step', () => {
        const s = stagedSession().session;
        expect(type(s, 'a').ok).toBe(true);

        const unchanged = s.transact({
            commands: emptyInsertAt(identityOf(s), BLOCK0, caretOffset(s)),
            gesture: 'type',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(unchanged.status).toBe('no-change');
        expect(s.historySummary().retention.entries).toBe(1);
        expect(s.historySummary().groups.length).toBe(1);

        // One step takes the whole group out, and the next step finds nothing: the no-change keystroke never
        // established a step of its own. This is the browser-layer form of the accepted zero-net guarantee. The
        // engine's group-level drop (WE-M1.5-A-R1 C04) removes a group whose own boundaries are canonically equal,
        // and this session's grouping table never places an insertion and a deletion in one group, so no browser
        // gesture produces one: the counter stays at zero, which is what says the guarantee was not silently lost
        // here rather than silently skipped.
        expect(s.undo().status).toBe(HISTORY_STATUS.restored);
        expect(canonicalText(s)).toContain('first');
        expect(s.undo().status).toBe(HISTORY_STATUS.noEntry);
        expect(s.historySummary().retention.zeroNetGroupsRemoved).toBe(0);
    });

    test('a refused restoration leaves every part of the session as it was', () => {
        const fixture = stagedSession();
        const s = fixture.session;
        expect(type(s, 'abc').ok).toBe(true);

        const beforeSummary = s.summary();
        const beforeHistory = s.historySummary();
        const beforeCanonical = canonicalText(s);
        const beforePage = pageText(fixture.container);
        const beforeSelection = s.currentSelection();
        const beforeRoot = s.projectedRoot();

        // Nothing has been undone, so the redo branch is empty and the restoration is declined.
        const refused = s.redo();
        expect(refused.ok).toBe(false);
        expect(refused.status).toBe(HISTORY_STATUS.noEntry);
        expect(refused.canonicalAdvanced).toBe(false);
        expect(refused.selectionStatus).toBe('preserved');
        expect(refused.projectionFailed).toBe(false);

        expect(s.summary()).toEqual(beforeSummary);
        expect(s.historySummary().activation).toBe(beforeHistory.activation);
        expect(s.historySummary().retention).toEqual(beforeHistory.retention);
        expect(canonicalText(s)).toBe(beforeCanonical);
        expect(pageText(fixture.container)).toBe(beforePage);
        expect(s.projectedRoot()).toBe(beforeRoot);
        expect(s.currentSelection()).toEqual(beforeSelection);
        // The guard was not consumed by the refusal: the undo the session can still perform performs normally.
        expect(s.undo().status).toBe(HISTORY_STATUS.restored);
    });

    test('a branch whose anchor retention retired reports unavailable, not no entry', () => {
        const fixture = stagedSession({ limits: { maxHistoryRetainedNodes: 1 } });
        const s = fixture.session;
        expect(type(s, 'x').ok).toBe(true);

        const refused = s.undo();
        expect(refused.ok).toBe(false);
        expect(refused.status).toBe(HISTORY_STATUS.unavailable);
        expect(refused.code).toBe('historyUnavailable');
        expect(refused.engineCode).toBe('history.anchorUnavailable');
        expect(refused.canonicalAdvanced).toBe(false);
        // The forward edit is not rolled back by a history that could not retain it.
        expect(canonicalText(s)).toContain('xfirst');
        expect(pageText(fixture.container)).toContain('xfirst');
        expect(s.isEditingSuspended()).toBe(false);
    });

    test('retention pressure retires the oldest group without losing the newer ones', () => {
        const s = stagedSession({ limits: { maxHistoryUndoGroups: 2 } }).session;
        expect(type(s, 'a').ok).toBe(true);
        expect(backspace(s).ok).toBe(true);
        const third = type(s, 'b');
        expect(third.ok).toBe(true);
        expect(third.history.truncated).toBe(true);

        const summary = s.historySummary();
        expect(summary.retention.undoGroups).toBe(2);
        expect(summary.retention.retiredGroups).toBe(1);

        expect(s.undo().status).toBe(HISTORY_STATUS.restored);
        expect(s.undo().status).toBe(HISTORY_STATUS.restored);
        // The retired boundary is where the user's undo runs out; the session reports that rather than pretending
        // the document can be taken back further than the history retained.
        expect(s.undo().status).toBe(HISTORY_STATUS.noEntry);
        expect(s.isEditingSuspended()).toBe(false);
    });

    test('a restoration leaves the canonical model, the projection, the selection and the branch in agreement', () => {
        const fixture = stagedSession();
        const s = fixture.session;
        const container = fixture.container;
        expect(type(s, 'abc').ok).toBe(true);
        expect(pageText(container)).toContain('abcfirst');
        const rootBefore = s.projectedRoot();

        expect(s.undo().ok).toBe(true);
        const rootAfter = s.projectedRoot();
        // A restoration is a new projection generation, so the page holds a root rebuilt from the canonical model
        // rather than the one it held before.
        expect(rootAfter).not.toBe(rootBefore);
        expect(pageText(container)).toContain('first');
        expect(pageText(container)).not.toContain('abcfirst');
        expect(canonicalText(s)).toContain('first');
        expect(caretOffset(s)).toBe(0);
        expect(s.historySummary().retention.redoGroups).toBe(1);
        expect(s.historySummary().retention.undoGroups).toBe(0);
        expect(s.isEditing()).toBe(true);
        expect(s.isEditingSuspended()).toBe(false);

        // Redo puts the same agreement back the other way.
        expect(s.redo().ok).toBe(true);
        expect(pageText(container)).toContain('abcfirst');
        expect(canonicalText(s)).toContain('abcfirst');
        expect(caretOffset(s)).toBe(3);
        expect(s.historySummary().retention.undoGroups).toBe(1);
        expect(s.historySummary().retention.redoGroups).toBe(0);
    });
});

// ---------------------------------------------------------------------------
// V-C-09 / WP1: cross-session isolation
// ---------------------------------------------------------------------------

describe('cross-session isolation (WP1)', () => {
    test('two editing sessions hold two histories that cannot act on each other', () => {
        const first = stagedSession();
        const a = first.session;
        expect(type(a, 'x').ok).toBe(true);
        const aIdentity = a.historySummary().identity;
        const aCanonical = canonicalText(a);

        const b = stagedSession().session;
        const bIdentity = b.historySummary().identity;
        const bActivation = b.historySummary().activation;

        // Two histories, two identities, and each session's guard is minted from its own history rather than from a
        // shared one, which is what makes a guard from one refused by the other as a session mismatch (H-56, H-59).
        expect(bIdentity).not.toBe(aIdentity);
        expect(bActivation).not.toBe(null);
        expect((bActivation as string).startsWith('activation:' + aIdentity + ':')).toBe(false);
        expect((bActivation as string).startsWith('activation:' + bIdentity + ':')).toBe(true);

        // The second session has edited nothing, so it has nothing to undo, and undoing in the first session moves
        // only the first session's document.
        expect(b.undo().status).toBe(HISTORY_STATUS.noEntry);
        expect(a.undo().status).toBe(HISTORY_STATUS.restored);
        expect(canonicalText(a)).not.toBe(aCanonical);
        expect(canonicalText(a)).toContain('first');
        expect(canonicalText(a)).not.toContain('xfirst');
        expect(canonicalText(b)).toContain('first');
        expect(canonicalText(b)).not.toContain('xfirst');
        expect(pageText(first.container)).toContain('first');
    });
});
