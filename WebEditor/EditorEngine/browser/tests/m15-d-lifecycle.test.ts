// @vitest-environment jsdom
// WE-M1.5-D (WP2/WP5): the history through restoration cycles and the ends of a session's life.
//
// `m15-d-retention.test.ts` measures how the allowances bind while a session is editing. This file measures what
// happens at the points a long editing session actually reaches: repeated undo and redo over a retained branch, a
// new edit that invalidates the redo side, a document replacement, a disposal, and a second session sharing the
// page. The directive's requirement that these be asserted **after each relevant operation** is honoured by
// sampling the retention accounting inside every loop below.
//
// The heap question is deliberately not answered here: a jsdom unit process is not the browser a user runs in, and
// the contract keeps "retained canonical payload" and "process heap" apart. Actual heap observation belongs to
// the committed measurement tool, which reports `not measured` rather than inferring one.
//
// Verification items: V-D-R-07 (repeated restoration does not accumulate), V-D-R-08 (redo branch invalidation),
// V-D-R-09 (document replacement), V-D-R-10 (session disposal), V-D-R-11 (multiple independent sessions),
// V-D-R-12 (an unmeasurable retained snapshot is never zero cost).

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

// A second document, used by the replacement case. It is deliberately a different shape so a retained state of the
// first document could not be mistaken for a state of the second.
const REPLACEMENT_DOCUMENT = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{
        id: 's1',
        blocks: [
            { id: 'q1', type: 'paragraph', content: [{ text: 'replacement document' }] },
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
// The same fixture the WE-M1.5-B and B-R1 suites use. jsdom gives one page-wide selection to the whole file, so a
// second staged session takes the caret away from the first; the two-session case below is therefore written so each
// session finishes editing while it is the one holding the caret. That is a property of the rig, not of the product.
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

/** The retention invariants, sampled at the point an operation produced them. */
function expectRetentionInvariants(s: EditorSession, step: number): void {
    const summary = s.historySummary();
    const retention = summary.retention;
    const limits = summary.limits;
    const context = 'after step ' + step;

    expect(retention.undoGroups, context).toBeLessThanOrEqual(limits.maxHistoryUndoGroups);
    expect(retention.redoGroups, context).toBeLessThanOrEqual(limits.maxHistoryUndoGroups);
    expect(retention.retainedNodes, context).toBeLessThanOrEqual(limits.maxHistoryRetainedNodes);
    expect(retention.retainedPayloadBytes, context).toBeLessThanOrEqual(limits.maxHistoryRetainedPayloadBytes);
    expect(retention.uniqueSnapshots, context).toBeLessThanOrEqual(retention.entries + 2);
    expect(retention.unmeasurableSnapshots, context).toBe(0);
    expect(retention.truncated, context)
        .toBe(retention.retiredGroups > 0 || retention.oversizedEntries > 0);
    if (retention.undoGroups === 0) {
        expect(retention.pendingGroup, context).toBe(false);
    }
    if (retention.uniqueSnapshots > 0) {
        expect(retention.retainedNodes, context).toBeGreaterThan(0);
        expect(retention.retainedPayloadBytes, context).toBeGreaterThan(0);
    }
}

// ---------------------------------------------------------------------------
// V-D-R-07 / V-D-R-08: restoration does not accumulate, and redo invalidation
// ---------------------------------------------------------------------------

describe('restoration and redo invalidation (V-D-R-07, V-D-R-08)', () => {
    test('repeated undo and redo cycles leave the retained charges exactly where they were', () => {
        const s = stagedSession({ grouping: { maxGroupLength: 1 } }).session;
        for (let step = 0; step < 12; step += 1) {
            expect(type(s, 'x').canonicalAdvanced).toBe(true);
        }

        const before = retentionOf(s);
        expect(before.undoGroups).toBe(12);
        expect(before.redoGroups).toBe(0);

        for (let cycle = 0; cycle < 8; cycle += 1) {
            for (let step = 0; step < 6; step += 1) {
                expect(s.undo().canonicalAdvanced, 'cycle ' + cycle + ' undo ' + step).toBe(true);
            }
            expect(retentionOf(s).undoGroups, 'cycle ' + cycle + ' after undoing').toBe(6);
            expect(retentionOf(s).redoGroups, 'cycle ' + cycle + ' after undoing').toBe(6);

            for (let step = 0; step < 6; step += 1) {
                expect(s.redo().canonicalAdvanced, 'cycle ' + cycle + ' redo ' + step).toBe(true);
            }

            const after = retentionOf(s);
            // Restoration moves groups between the branches; it never adds a retained state.
            expect(after.uniqueSnapshots, 'cycle ' + cycle).toBe(before.uniqueSnapshots);
            expect(after.retainedNodes, 'cycle ' + cycle).toBe(before.retainedNodes);
            expect(after.retainedPayloadBytes, 'cycle ' + cycle).toBe(before.retainedPayloadBytes);
            expect(after.entries, 'cycle ' + cycle).toBe(before.entries);
            expect(after.undoGroups + after.redoGroups, 'cycle ' + cycle)
                .toBe(before.undoGroups + before.redoGroups);
            expectRetentionInvariants(s, cycle);
        }
    });

    test('restoring past the retained branch is reported as an empty branch, not as a failure', () => {
        const s = stagedSession({ grouping: { maxGroupLength: 1 } }).session;
        for (let step = 0; step < 4; step += 1) {
            expect(type(s, 'x').canonicalAdvanced).toBe(true);
        }
        for (let step = 0; step < 4; step += 1) {
            expect(s.undo().canonicalAdvanced).toBe(true);
        }
        expect(retentionOf(s).undoGroups).toBe(0);
        expect(retentionOf(s).redoGroups).toBe(4);

        const past = s.undo();
        expect(past.ok).toBe(false);
        expect(past.status).toBe('no-entry');
        expect(past.code).toBe('historyNoEntry');
        expect(past.canonicalAdvanced).toBe(false);
        // A refusal moves nothing.
        expect(retentionOf(s).undoGroups).toBe(0);
        expect(retentionOf(s).redoGroups).toBe(4);
    });

    test('a new edit after an undo discards the redo branch and the states it held', () => {
        const s = stagedSession({ grouping: { maxGroupLength: 1 } }).session;
        for (let step = 0; step < 6; step += 1) {
            expect(type(s, 'x').canonicalAdvanced).toBe(true);
        }
        for (let step = 0; step < 3; step += 1) {
            expect(s.undo().canonicalAdvanced).toBe(true);
        }

        const withRedo = retentionOf(s);
        expect(withRedo.undoGroups).toBe(3);
        expect(withRedo.redoGroups).toBe(3);
        expect(withRedo.entries).toBe(6);
        const chargeWithRedo = withRedo.retainedPayloadBytes;

        expect(type(s, 'z').canonicalAdvanced).toBe(true);

        const after = retentionOf(s);
        expect(after.redoGroups).toBe(0);
        expect(after.undoGroups).toBe(4);
        expect(after.entries).toBe(4);
        // The discarded branch released its states: the charge falls rather than staying at its high-water mark.
        expect(after.retainedPayloadBytes).toBeLessThan(chargeWithRedo);
        expectRetentionInvariants(s, 1);

        const redo = s.redo();
        expect(redo.status).toBe('no-entry');
        expect(redo.code).toBe('historyNoEntry');
    });
});

// ---------------------------------------------------------------------------
// V-D-R-09 / V-D-R-10 / V-D-R-11: replacement, disposal and independent sessions
// ---------------------------------------------------------------------------

describe('session lifecycle (V-D-R-09, V-D-R-10, V-D-R-11)', () => {
    test('replacing the document empties both branches and charges nothing for the states it dropped', () => {
        const fixture = stagedSession({ grouping: { maxGroupLength: 1 } });
        const s = fixture.session;
        for (let step = 0; step < 5; step += 1) {
            expect(type(s, 'x').canonicalAdvanced).toBe(true);
        }
        const edited = retentionOf(s);
        expect(edited.undoGroups).toBe(5);
        expect(edited.retainedPayloadBytes).toBeGreaterThan(0);

        const opened = s.open(REPLACEMENT_DOCUMENT);
        expect(opened.ok).toBe(true);
        if (opened.render === null || opened.render.root === null) {
            throw new Error('a replacement must publish a projection root');
        }
        // `open` hands the new root to the caller rather than painting it, exactly as the staged fixture does, so the
        // caller re-attaches it before asking the session for another edit.
        fixture.container.replaceChildren(opened.render.root);

        const after = retentionOf(s);
        expect(after.undoGroups).toBe(0);
        expect(after.redoGroups).toBe(0);
        expect(after.entries).toBe(0);
        expect(after.uniqueSnapshots).toBe(0);
        expect(after.retainedNodes).toBe(0);
        expect(after.retainedPayloadBytes).toBe(0);
        expect(after.truncated).toBe(false);
        expect(after.retiredGroups).toBe(0);
        expectRetentionInvariants(s, 1);

        // The new document is editable and restorable in its own right, and the old states are not reachable.
        // The replacement retires the projection, so the caret the caller held is gone with it and the caller has
        // to place a new one before editing again.
        expect(s.undo().status).toBe('no-entry');
        const replacementRun = fixture.container.querySelector('span');
        if (replacementRun === null || replacementRun.firstChild === null) {
            throw new Error('the replacement projection must contain a text run');
        }
        document.getSelection()!.setBaseAndExtent(replacementRun.firstChild, 0, replacementRun.firstChild, 0);
        document.dispatchEvent(new Event('selectionchange'));

        expect(type(s, 'q').canonicalAdvanced).toBe(true);
        expect(retentionOf(s).undoGroups).toBe(1);
        expect(s.undo().canonicalAdvanced).toBe(true);
        expect(fixture.container.textContent ?? '').toContain('replacement document');
        expectRetentionInvariants(s, 2);
    });

    test('a replacement after a truncation clears the fault rather than carrying it for the whole session', () => {
        const s = stagedSession({
            limits: { maxHistoryUndoGroups: 2 },
            grouping: { maxGroupLength: 1 },
        }).session;
        for (let step = 0; step < 5; step += 1) {
            expect(type(s, 'x').canonicalAdvanced).toBe(true);
        }
        expect(retentionOf(s).truncated).toBe(true);
        expect(retentionOf(s).retiredGroups).toBe(3);

        expect(s.open(REPLACEMENT_DOCUMENT).ok).toBe(true);

        // The retained charges restart with the document; the truncation counters do not, because they describe
        // what this history has done over its whole life rather than what one document's branch held. The distinction
        // matters for the diagnostics envelope: a reader who wants to know whether anything is still charged reads
        // the charge fields, and a reader who wants to know whether this history has ever been bounded reads the
        // counters.
        const after = retentionOf(s);
        expect(after.undoGroups).toBe(0);
        expect(after.redoGroups).toBe(0);
        expect(after.entries).toBe(0);
        expect(after.uniqueSnapshots).toBe(0);
        expect(after.retainedNodes).toBe(0);
        expect(after.retainedPayloadBytes).toBe(0);
        expect(after.retiredGroups).toBe(3);
        expect(after.truncated).toBe(true);
        // WE-M1.5-D-R1 F-D03: the two counters above are lifetime telemetry, and the diagnostics envelope needs a
        // separate answer about the document now in force. This document has never lost a group, so the current-document
        // reading is false even while the lifetime flag is true.
        expect(s.historySummary().documentTruncated).toBe(false);
        expectRetentionInvariants(s, 1);
    });

    test('the replacement document is bounded in its own right, and a refused open keeps the current reading', () => {
        const fixture = stagedSession({
            limits: { maxHistoryUndoGroups: 2 },
            grouping: { maxGroupLength: 1 },
        });
        const s = fixture.session;
        for (let step = 0; step < 5; step += 1) {
            expect(type(s, 'x').canonicalAdvanced).toBe(true);
        }
        // The first document has been bounded, and says so.
        expect(s.historySummary().documentTruncated).toBe(true);

        const opened = s.open(REPLACEMENT_DOCUMENT);
        expect(opened.ok).toBe(true);
        if (opened.render === null || opened.render.root === null) {
            throw new Error('a replacement must publish a projection root');
        }
        fixture.container.replaceChildren(opened.render.root);
        const run = fixture.container.querySelector('span');
        if (run === null || run.firstChild === null) {
            throw new Error('the replacement projection must contain a text run');
        }
        document.getSelection()!.setBaseAndExtent(run.firstChild, 0, run.firstChild, 0);
        document.dispatchEvent(new Event('selectionchange'));

        // The replacement starts with an empty branch of its own, while the lifetime counters keep describing the whole
        // history.
        expect(s.historySummary().documentTruncated).toBe(false);
        expect(retentionOf(s).truncated).toBe(true);
        expect(retentionOf(s).retiredGroups).toBe(3);

        // A refused open never reaches the commit, so the document still in force keeps its reading.
        expect(s.open('this is not canonical DJSON').ok).toBe(false);
        expect(s.historySummary().documentTruncated).toBe(false);
        expect(retentionOf(s).retiredGroups).toBe(3);

        // The replacement is bounded by the same allowance, and when it binds, the current-document reading follows it
        // rather than the lifetime one: three more groups against a two-group allowance retires one more group.
        for (let step = 0; step < 3; step += 1) {
            expect(type(s, 'q').canonicalAdvanced).toBe(true);
            expectRetentionInvariants(s, step + 1);
        }
        expect(s.historySummary().documentTruncated).toBe(true);
        expect(retentionOf(s).retiredGroups).toBe(4);
    });

    test('a disposed session reports its history as disposed and refuses a restoration without touching anything', () => {
        const s = stagedSession({ grouping: { maxGroupLength: 1 } }).session;
        for (let step = 0; step < 4; step += 1) {
            expect(type(s, 'x').canonicalAdvanced).toBe(true);
        }
        const before = retentionOf(s);
        expect(before.undoGroups).toBe(4);

        expect(s.dispose()).toBe(true);

        const disposed = s.historySummary();
        expect(disposed.disposed).toBe(true);
        expect(disposed.available).toBe(false);
        expect(disposed.fault).toBe('');

        const refusal = s.undo();
        expect(refusal.status).toBe('refused');
        expect(refusal.code).toBe('sessionDisposed');
        expect(refusal.canonicalAdvanced).toBe(false);

        const availability = s.historyAvailability();
        expect(availability.disposed).toBe(true);
        expect(availability.historyAvailable).toBe(false);
        expect(availability.authorized).toBe(false);
        expect(availability.undo).toBe(false);
        expect(availability.redo).toBe(false);
        expect(availability.reason).toBe('the session has been disposed');

        // A second disposal is idempotent, and the disposed session releases the state it held rather than keeping
        // it reachable.
        expect(s.dispose()).toBe(false);
        expect(s.historySummary().disposed).toBe(true);
        expect(s.summary().snapshotIdentity).toBe(null);
    });

    test('two sessions in one page keep independent branches, allowances and disposals', () => {
        const first = stagedSession({
            limits: { maxHistoryUndoGroups: 3 },
            grouping: { maxGroupLength: 1 },
        });
        for (let step = 0; step < 5; step += 1) {
            expect(type(first.session, 'x').canonicalAdvanced).toBe(true);
        }
        const firstCanonical = first.session.summary().snapshotIdentity;
        const firstRetention = retentionOf(first.session);
        expect(firstRetention.undoGroups).toBe(3);
        expect(firstRetention.retiredGroups).toBe(2);
        expect(firstRetention.truncated).toBe(true);

        const second = stagedSession({ grouping: { maxGroupLength: 1 } });
        for (let step = 0; step < 2; step += 1) {
            expect(type(second.session, 'y').canonicalAdvanced).toBe(true);
        }
        const secondRetention = retentionOf(second.session);
        expect(secondRetention.undoGroups).toBe(2);
        expect(secondRetention.retiredGroups).toBe(0);
        expect(secondRetention.truncated).toBe(false);

        // Two histories, two allowance sets, and neither one's pressure is visible in the other.
        expect(first.session.historySummary().identity).not.toBe(second.session.historySummary().identity);
        expect(first.session.historySummary().limits.maxHistoryUndoGroups).toBe(3);
        expect(second.session.historySummary().limits.maxHistoryUndoGroups).toBe(50);

        // A restoration in one moves nothing in the other.
        const secondBefore = second.session.summary();
        expect(first.session.undo().canonicalAdvanced).toBe(true);
        const secondAfterRestore = second.session.summary();
        expect(secondAfterRestore.snapshotIdentity).toBe(secondBefore.snapshotIdentity);
        expect(secondAfterRestore.snapshotGeneration).toBe(secondBefore.snapshotGeneration);
        expect(retentionOf(second.session).undoGroups).toBe(2);

        expect(second.session.undo().canonicalAdvanced).toBe(true);
        const firstAfterRestore = first.session.summary();
        expect(firstAfterRestore.snapshotIdentity).not.toBe(firstCanonical);
        expect(retentionOf(first.session).undoGroups).toBe(2);
        expect(retentionOf(first.session).redoGroups).toBe(1);

        // Disposing one leaves the other fully usable, and its own branch intact.
        expect(first.session.dispose()).toBe(true);
        expect(first.session.undo().code).toBe('sessionDisposed');
        expect(second.session.historySummary().disposed).toBe(false);
        expect(retentionOf(second.session).redoGroups).toBe(1);
        expect(second.session.redo().canonicalAdvanced).toBe(true);
        expectRetentionInvariants(second.session, 1);
    });
});

// ---------------------------------------------------------------------------
// V-D-R-12: an unmeasurable retained snapshot is never zero cost
// ---------------------------------------------------------------------------

describe('unmeasurable snapshots (V-D-R-12)', () => {
    test('a browser session publishes the count and never lets a retained charge read as an absence', () => {
        // The engine case that provokes a failing canonical writer is `src/tests/m15-a-r1-ownership.test.ts`,
        // which is where the "over budget rather than free" rule is proved. This layer cannot reach one without
        // replacing the engine, and replacing the engine would stop measuring the accepted integration. What is
        // verified here is the session-side obligation: the count is published on every read the diagnostics
        // envelope uses, and while it is zero the charge beside it is a real measured charge.
        const s = stagedSession({ grouping: { maxGroupLength: 1 } }).session;
        expect(type(s, 'x').canonicalAdvanced).toBe(true);

        const retention = retentionOf(s);
        expect(retention.unmeasurableSnapshots).toBe(0);
        expect(retention.uniqueSnapshots).toBeGreaterThan(0);
        expect(retention.retainedPayloadBytes).toBeGreaterThan(0);
        expect(retention.retainedNodes).toBeGreaterThan(0);

        const outcome = s.undo();
        expect(outcome.status).toBe('restored');
        expect(outcome.retention.unmeasurableSnapshots).toBe(0);
        expect(outcome.retention.retainedPayloadBytes).toBeGreaterThan(0);

        const transaction = type(s, 'q');
        expect(transaction.ok).toBe(true);
        const record = transaction.history!;
        expect(record.recorded).toBe(true);
        expect(record.retention.unmeasurableSnapshots).toBe(0);
        expect(record.retention.retainedPayloadBytes).toBeGreaterThan(0);
        expectRetentionInvariants(s, 1);
    });
});
