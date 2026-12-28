// @vitest-environment jsdom
// WE-M1.5-B-R1 (WP5): the closure cases for the four WE-M1.5-B review findings.
//
// The accepted history engine and the WE-M1.5-B integration each have their own suites; what is under test here is the
// narrow set of behaviours the review found missing, and each case is written against the interaction a user actually
// performs rather than against the session method that happens to implement it. Where the finding was that a native
// boundary never reached the history, the test delivers a real `keydown` or a real `selectionchange` and asserts on the
// group the history then holds. Where the finding was that a session-level refusal was not authorized, the test drives
// `undo` and `redo` through every state in the directive's table and reads the session back afterwards.
//
// Three of these cases cannot be provoked through the product surface at all - a history seam that throws, a browser
// that refuses to write the caret it was given, a projection this layer cannot build from a state it has already adopted.
// Each is injected at exactly one boundary, at the same seam the published artifact uses, and nothing else about the
// engine or the browser is replaced.
//
// Verification items: V-CR-01 (native keyboard boundary), V-CR-02 (native mouse boundary), V-CR-03 (self events preserve
// coalescence), V-CR-04 (undo/redo authorization), V-CR-05 (composition refusal), V-CR-06 (native restoration failure),
// V-CR-07 (recording fault), V-CR-08 (projection failure after adoption), V-CR-09 (reentrant host callback).

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule } from '../src/index';
import { HISTORY_STATUS } from '../../src/history/types';
import type { History } from '../../src/history/types';
import type { CanonicalSelection } from '../src/selection';
import type { InsertTextCommand } from '../../src/transactions/types';
import type { HistorySettings, HistoryOutcome, TransactionOutcome } from '../src/session';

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

// A document deliberately larger than the projection allowance one case sets, so a restoration this layer has already
// adopted canonically is one it provably cannot present.
const MANY_PARAGRAPHS = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{
        id: 's1',
        blocks: Array.from({ length: 40 }, (_, index) => ({
            id: 'q' + index,
            type: 'paragraph',
            content: [{ text: 'paragraph ' + index }],
        })),
    }],
});

type BlockPath = { container: string; index: number }[];

const BLOCK0: BlockPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

/** One text insertion at a caret, in the shape the engine accepts. */
function insertAt(identity: string, path: BlockPath, offset: number, text: string): InsertTextCommand[] {
    return [{ kind: 'insertText', container: { snapshotId: identity, path }, offset,
        affinity: 'downstream', text }];
}

// ---------------------------------------------------------------------------
// The staged session
//
// The same fixture the WE-M1.5-B suite uses, because these cases are about what changes on top of that integration.
// `withEditing` additionally attaches the controlled editing listeners, which is what a real IME composition needs.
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

/** One keystroke, dispatched from the selection this session currently owns. */
function type(s: EditorSession, text: string): TransactionOutcome {
    return s.transact({
        commands: insertAt(identityOf(s), BLOCK0, caretOffset(s), text),
        gesture: 'type',
        selection: s.currentSelection()!,
        origin: 'intent',
    });
}

/** The text the page is showing under the session's projection. */
function pageText(container: HTMLElement): string {
    return container.textContent ?? '';
}

/** The kinds of the retained groups, oldest first. */
function groupKinds(s: EditorSession): string[] {
    return s.historySummary().groups.map((group) => group.kind);
}

/** One real arrow key, delivered the way a keyboard delivers one. */
function pressArrow(key: string): boolean {
    return document.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true }));
}

/** The text node the projection shows, for a native mouse placement. */
function textNode(container: HTMLElement): Text {
    const run = container.querySelector('span');
    if (run === null || run.firstChild === null) {
        throw new Error('the projection must contain a text run');
    }
    return run.firstChild as Text;
}

// ---------------------------------------------------------------------------
// V-CR-01 / V-CR-02 / V-CR-03: the native caret boundary (WP1)
// ---------------------------------------------------------------------------

describe('native caret boundaries (WP1)', () => {
    test('continuous typing interrupted by a real arrow key becomes two undo groups', () => {
        const fixture = stagedSession();
        const s = fixture.session;

        expect(type(s, 'a').ok).toBe(true);
        expect(type(s, 'b').ok).toBe(true);
        // One open group, still accepting coalesced entries.
        expect(groupKinds(s)).toEqual(['typing']);
        expect(s.historySummary().retention.pendingGroup).toBe(true);

        // The caret is at offset 2; the key moves it to 3. `false` is the handler's own answer that this layer owns
        // the keystroke and cancelled it, which is what stops the browser moving a caret this session accounts for.
        expect(pressArrow('ArrowRight')).toBe(false);
        expect(caretOffset(s)).toBe(3);

        // The boundary is visible before any further transaction is dispatched: the group is closed, and no entry was
        // added. This is the finding R1 closes - before the seam existed, a native arrow key never reached the session
        // at all, and the next keystroke joined a group the user had demonstrably interrupted.
        expect(groupKinds(s)).toEqual(['typing']);
        expect(s.historySummary().retention.pendingGroup).toBe(false);
        expect(s.historySummary().retention.entries).toBe(2);

        expect(type(s, 'c').ok).toBe(true);
        expect(groupKinds(s)).toEqual(['typing', 'typing']);
        expect(s.historySummary().groups[0].entries.length).toBe(2);
        expect(s.historySummary().groups[1].entries.length).toBe(1);

        // One undo takes back only the keystroke after the arrow key.
        expect(s.undo().ok).toBe(true);
        expect(pageText(fixture.container)).toContain('abfirst');
        expect(caretOffset(s)).toBe(3);

        expect(s.undo().ok).toBe(true);
        expect(pageText(fixture.container)).toContain('first');
        expect(caretOffset(s)).toBe(0);
    });

    test('a refused navigation adds no entry, changes no group and leaves the caret alone', () => {
        const s = stagedSession().session;
        expect(type(s, 'ab').ok).toBe(true);
        const before = s.historySummary().retention;

        // Up has a destination mechanism, but this synthetic host publishes no layout geometry, so the navigator proves
        // no destination and the navigation is refused. H-19: a refusal neither extends nor closes a group.
        expect(pressArrow('ArrowUp')).toBe(false);
        const after = s.historySummary().retention;
        expect(after.entries).toBe(before.entries);
        expect(after.undoGroups).toBe(before.undoGroups);
        expect(after.pendingGroup).toBe(before.pendingGroup);
        expect(after.pendingGroup).toBe(true);
        expect(caretOffset(s)).toBe(2);

        expect(type(s, 'c').ok).toBe(true);
        expect(groupKinds(s)).toEqual(['typing']);
        expect(s.historySummary().groups[0].entries.length).toBe(2);
    });

    test('a real mouse selection becomes a boundary, and the next keystroke starts a new group', () => {
        const fixture = stagedSession();
        const s = fixture.session;

        expect(type(s, 'a').ok).toBe(true);
        expect(type(s, 'b').ok).toBe(true);
        expect(s.historySummary().retention.pendingGroup).toBe(true);

        // A drag: the browser's caret is placed somewhere else and it reports the change. The endpoints differ from the
        // token this controller wrote, so the event is browser-authored rather than self-generated.
        const text = textNode(fixture.container);
        const native = document.getSelection()!;
        native.setBaseAndExtent(text, 5, text, 5);
        document.dispatchEvent(new Event('selectionchange'));

        expect(caretOffset(s)).toBe(5);
        // The boundary landed with the event, not with the next record.
        expect(s.historySummary().retention.pendingGroup).toBe(false);
        expect(s.historySummary().retention.entries).toBe(2);

        expect(type(s, 'c').ok).toBe(true);
        expect(groupKinds(s)).toEqual(['typing', 'typing']);
        expect(s.historySummary().groups[1].entries.length).toBe(1);
    });

    test('self-generated and repeated unchanged selection events preserve continuous coalescence', () => {
        const s = stagedSession().session;

        expect(type(s, 'a').ok).toBe(true);
        const selfBefore = s.selectionCounters().selfEvents;
        const externalBefore = s.selectionCounters().externalEvents;

        // The `selectionchange` this controller's own write caused, and then a duplicate delivery of it. The first is
        // recognised by the single-use token; the second arrives with no token and captures a caret that has not moved.
        document.dispatchEvent(new Event('selectionchange'));
        document.dispatchEvent(new Event('selectionchange'));

        expect(s.selectionCounters().selfEvents).toBe(selfBefore + 1);
        // The duplicate is counted as an external event, but it changed nothing, so it interrupted nothing.
        expect(s.selectionCounters().externalEvents).toBe(externalBefore + 1);
        expect(s.historySummary().retention.pendingGroup).toBe(true);

        expect(type(s, 'b').ok).toBe(true);
        expect(groupKinds(s)).toEqual(['typing']);
        expect(s.historySummary().groups[0].entries.length).toBe(2);
        expect(pageText(staged[staged.length - 1].container)).toContain('abfirst');
    });

    test('a caret that moved without a boundary notification still cannot coalesce', () => {
        const s = stagedSession().session;

        expect(type(s, 'a').ok).toBe(true);
        // The caret is placed elsewhere through the probe path this layer exposes. The dispatcher cannot be told where
        // the user is typing by anything except the selection it is handed, so the continuity check is what keeps the
        // entry from joining a group at a caret the user has left.
        const text = textNode(staged[staged.length - 1].container);
        document.getSelection()!.setBaseAndExtent(text, 4, text, 4);
        expect(s.selectionCapture().ok).toBe(true);

        expect(type(s, 'b').ok).toBe(true);
        expect(groupKinds(s)).toEqual(['typing', 'typing']);
        expect(s.historySummary().groups[0].entries.length).toBe(1);
        expect(s.historySummary().groups[1].entries.length).toBe(1);
    });
});

// ---------------------------------------------------------------------------
// V-CR-04 / V-CR-05: undo and redo are editing operations (WP2)
// ---------------------------------------------------------------------------

describe('history mutation authorization (WP2)', () => {
    test('undo and redo are refused while editing is disabled, and nothing moves', () => {
        const s = stagedSession().session;
        expect(type(s, 'x').ok).toBe(true);

        const before = s.historySummary();
        expect(before.retention.undoGroups).toBe(1);
        expect(before.retention.redoGroups).toBe(0);
        const canonical = s.exportCanonical().text;
        const caret = s.currentSelection()!;

        expect(s.setEditing(false)).toBe(true);
        expect(s.isEditing()).toBe(false);

        for (const attempt of [s.undo(), s.undo()]) {
            expect(attempt.ok).toBe(false);
            expect(attempt.code).toBe('editingDisabled');
            expect(attempt.status).toBe('refused');
            expect(attempt.canonicalAdvanced).toBe(false);
            expect(attempt.entries).toBe(0);
        }
        const redone = s.redo();
        expect(redone.ok).toBe(false);
        expect(redone.code).toBe('editingDisabled');
        expect(redone.status).toBe('refused');

        // Both branches, the guard, the canonical state and the selection are exactly as they were.
        expect(s.historySummary()).toEqual(before);
        expect(s.exportCanonical().text).toBe(canonical);
        expect(s.currentSelection()!.anchor.offset).toBe(caret.anchor.offset);
        expect(s.currentSelection()!.anchor.container.snapshotId).toBe(caret.anchor.container.snapshotId);
    });

    test('undo and redo are refused while editing is suspended, with the suspension named', () => {
        const s = stagedSession().session;
        expect(type(s, 'x').ok).toBe(true);
        const before = s.historySummary();

        s.suspendEditing('the projection build failed');
        expect(s.isEditingSuspended()).toBe(true);

        const undone = s.undo();
        expect(undone.ok).toBe(false);
        expect(undone.code).toBe('projectionFailed');
        expect(undone.status).toBe('refused');
        expect(s.redo().code).toBe('projectionFailed');
        expect(s.historySummary()).toEqual(before);
    });

    test('a session with no document reports unavailable history rather than a refusal', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const session = new EditorSession(ENGINE, null, null);
        staged.push({ session, container });
        session.initialize();

        const undone = session.undo();
        expect(undone.ok).toBe(false);
        expect(undone.status).toBe('unavailable');
        expect(undone.code).toBe('historyNoEntry');
        expect(undone.detail).toContain('no document');
    });

    test('a disposed session refuses undo as a refusal rather than an empty history', () => {
        const s = stagedSession().session;
        expect(type(s, 'x').ok).toBe(true);
        expect(s.dispose()).toBe(true);

        const undone = s.undo();
        expect(undone.ok).toBe(false);
        expect(undone.code).toBe('sessionDisposed');
        expect(undone.status).toBe('refused');
    });

    test('undo and redo are refused while a composition is in flight, and the composition survives', () => {
        const fixture = stagedSession(null, 0, 0, true);
        const s = fixture.session;
        expect(type(s, 'x').ok).toBe(true);
        const before = s.historySummary();

        // A real IME opening a composition on this editor's own projection.
        const root = s.projectedRoot();
        expect(root).not.toBe(null);
        expect(root!.dispatchEvent(new CompositionEvent('compositionstart', {
            data: '', bubbles: true, cancelable: true,
        }))).toBe(true);
        expect(s.compositionActive()).toBe(true);

        const undone = s.undo();
        expect(undone.ok).toBe(false);
        expect(undone.code).toBe('compositionActive');
        expect(undone.status).toBe('refused');
        expect(s.redo().code).toBe('compositionActive');

        // The composition is still the only thing allowed to reach the document, and the history is untouched.
        expect(s.compositionActive()).toBe(true);
        expect(s.historySummary()).toEqual(before);
        expect(pageText(fixture.container)).toContain('xfirst');
    });

    test('a refused restoration leaves the caret, the snapshot and the projection exactly as they were', () => {
        const fixture = stagedSession();
        const s = fixture.session;
        expect(type(s, 'abc').ok).toBe(true);

        s.setEditing(false);
        // `setEditing` re-projects on its own behalf, so the baseline for this assertion is taken after it: what must
        // not move is the state the refused restoration leaves, not the state from before the mode change.
        const identity = s.summary().snapshotIdentity;
        const projection = s.summary().projectionGeneration;
        const caret = caretOffset(s);

        expect(s.undo().ok).toBe(false);
        expect(s.redo().ok).toBe(false);

        expect(s.summary().snapshotIdentity).toBe(identity);
        expect(s.summary().projectionGeneration).toBe(projection);
        expect(pageText(fixture.container)).toContain('abcfirst');
        expect(caretOffset(s)).toBe(caret);
    });
});

// ---------------------------------------------------------------------------
// V-CR-06: the native selection write is consumed, not assumed (WP3)
// ---------------------------------------------------------------------------

describe('selection restoration verification (WP3)', () => {
    test('a native write the browser did not establish is reported unavailable, not preserved', () => {
        const s = stagedSession().session;
        expect(type(s, 'abc').ok).toBe(true);
        expect(caretOffset(s)).toBe(3);

        // The browser declines the write: `setBaseAndExtent` does nothing at all, so the independent readback finds the
        // caret where it was rather than the one the restored state names.
        const native = document.getSelection()!;
        const real = native.setBaseAndExtent.bind(native);
        Object.defineProperty(native, 'setBaseAndExtent', {
            configurable: true,
            value: () => { /* the browser refused the write */ },
        });
        const undone = s.undo();
        Object.defineProperty(native, 'setBaseAndExtent', { configurable: true, value: real });

        // The canonical restoration stands - a snapshot adoption in the accepted layer has no inverse - but the session
        // does not report a stale selection as the historical one it could not prove.
        expect(undone.ok).toBe(true);
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.canonicalAdvanced).toBe(true);
        expect(undone.selectionStatus).toBe('unavailable');
        expect(undone.code).toBe('selectionRestoreUnverified');

        const records = s.diagnosticsSummary().records
            .filter((record) => record.code === 'selectionRestoreUnverified');
        expect(records.length).toBeGreaterThan(0);
    });

    test('the adoption path writes the native selection once, and the restoration does not write it again', () => {
        const s = stagedSession().session;
        expect(type(s, 'abc').ok).toBe(true);

        const before = s.selectionCounters();
        const undone = s.undo();
        const after = s.selectionCounters();
        expect(undone.ok).toBe(true);
        expect(undone.selectionStatus).toBe('restored');

        // One write and one readback for the restoration. Before R1 the session wrote the selection a second time after
        // the adoption had already proved it, which is a native write the readback did not earn.
        expect(after.nativeWrites - before.nativeWrites).toBe(1);
        expect(after.nativeReadbacks - before.nativeReadbacks).toBe(1);
        expect(after.readbackMismatches - before.readbackMismatches).toBe(0);
        expect(caretOffset(s)).toBe(0);
    });

    test('the restored caret is the one the page is proved to show', () => {
        const s = stagedSession().session;
        expect(type(s, 'abc').ok).toBe(true);

        const undone = s.undo();
        expect(undone.ok).toBe(true);
        expect(undone.selectionStatus).toBe('restored');

        // The session reports `restored` because the adoption path wrote the pair and an independent readback confirmed
        // it. The page is the evidence, so it is read here rather than taken for granted.
        const native = document.getSelection()!;
        expect(native.anchorOffset).toBe(0);
        expect(native.focusOffset).toBe(0);
        expect(native.anchorNode).toBe(native.focusNode);
        expect(caretOffset(s)).toBe(0);
    });
});

// ---------------------------------------------------------------------------
// V-CR-07 / V-CR-08 / V-CR-09: chain integrity and one update at a time (WP4)
// ---------------------------------------------------------------------------

describe('session consistency and failure handling (WP4)', () => {
    test('a history this session could not extend is reported, and no later record splices a gap', () => {
        // One seam replaced: the recording call throws rather than answering. Everything else is the real engine.
        const faulty: EngineModule = {
            ...ENGINE,
            createHistory: (options: unknown) => {
                const created = ENGINE.createHistory(options);
                if (!created.ok || created.history === null) {
                    return created;
                }
                const real = created.history;
                const wrapped: History = {
                    get identity() { return real.identity; },
                    get limits() { return real.limits; },
                    currentActivation: () => real.currentActivation(),
                    recordTransaction: () => {
                        throw new Error('injected recording seam failure');
                    },
                    undo: (options) => real.undo(options),
                    redo: (options) => real.redo(options),
                    activate: (snapshot, options) => real.activate(snapshot, options),
                    closeGroup: () => real.closeGroup(),
                    retention: () => real.retention(),
                    groups: () => real.groups(),
                    dispose: () => real.dispose(),
                };
                return { ok: true, history: wrapped, diagnostics: created.diagnostics };
            },
        };

        const s = stagedSession(null, 0, 0, false, null, faulty).session;
        const applied = type(s, 'x');

        // The forward edit stands: the fault is the history's, not the document's.
        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(applied.history.recorded).toBe(false);
        expect(applied.history.reason).toBe('history.recordingFault');

        // The guard is withdrawn rather than silently re-read, so the fault is visible and the chain is not extended.
        const summary = s.historySummary();
        expect(summary.fault).toContain('injected recording seam failure');
        expect(summary.activation).toBe(null);
        expect(summary.retention.entries).toBe(0);
        expect(summary.groups.length).toBe(0);

        const second = type(s, 'y');
        expect(second.ok).toBe(true);
        expect(second.history.recorded).toBe(false);
        // The session names its own fault rather than re-entering the seam that threw. Independently, the guard it
        // withdrew is gone, so the accepted history would refuse the record as origin-stale whatever this layer did.
        expect(second.history.reason).toBe('history.recordingFault');
        expect(s.historySummary().fault).toContain('injected recording seam failure');
        expect(s.historySummary().activation).toBe(null);

        // Undo is therefore unavailable rather than serving a chain this layer cannot account for.
        const undone = s.undo();
        expect(undone.ok).toBe(false);
        expect(undone.status).toBe('unavailable');
        expect(undone.detail).toContain('injected recording seam failure');

        // The document itself is intact.
        expect(s.exportCanonical().text).toContain('xyfirst');
    });

    test('a restored state this session cannot project leaves the safe suspended state, with no selection published', () => {
        // A real snapshot of a document larger than this session's projection allowance, served as the state an undo
        // adopts. The engine is otherwise untouched.
        const loaded = loadDocument(MANY_PARAGRAPHS, null);
        expect(loaded.accepted).toBe(true);
        if (loaded.document === null) {
            throw new Error('the oversized document must load');
        }
        const published = createSnapshot(loaded.document, null);
        expect(published.ok).toBe(true);
        const oversized = published.snapshot!;
        const allowance = oversized.structuralNodeCount() - 1;

        const serving: EngineModule = {
            ...ENGINE,
            createHistory: (options: unknown) => {
                const created = ENGINE.createHistory(options);
                if (!created.ok || created.history === null) {
                    return created;
                }
                const real = created.history;
                const wrapped: History = {
                    get identity() { return real.identity; },
                    get limits() { return real.limits; },
                    currentActivation: () => real.currentActivation(),
                    recordTransaction: (transaction, record) => real.recordTransaction(transaction, record),
                    undo: (options) => {
                        const result = real.undo(options);
                        if (result.status !== 'restored') {
                            return result;
                        }
                        return { ...result, snapshot: oversized };
                    },
                    redo: (options) => real.redo(options),
                    activate: (snapshot, options) => real.activate(snapshot, options),
                    closeGroup: () => real.closeGroup(),
                    retention: () => real.retention(),
                    groups: () => real.groups(),
                    dispose: () => real.dispose(),
                };
                return { ok: true, history: wrapped, diagnostics: created.diagnostics };
            },
        };

        const s = stagedSession(null, 0, 0, false, { maxProjectedNodes: allowance }, serving).session;
        expect(type(s, 'x').ok).toBe(true);

        const undone = s.undo();
        expect(undone.ok).toBe(true);
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.code).toBe('projectionFailed');
        expect(undone.projectionFailed).toBe(true);
        // The accepted posture the contract names for a transaction: the canonical result stands, and editing stops
        // against a projection this session does not have.
        expect(undone.canonicalAdvanced).toBe(true);
        expect(s.isEditingSuspended()).toBe(true);
        expect(s.isEditing()).toBe(false);
        // WP3: the unavailable selection state is cleared rather than left published behind an unprojectable document.
        expect(undone.selectionStatus).toBe('unavailable');
        expect(s.currentSelection()).toBe(null);
        // The activation the history published still follows the state now in force, so a later restoration is not
        // driven off a stale guard.
        expect(s.historySummary().activation).not.toBe(null);
    });

    test('a host callback that dispatches mid-update is refused rather than becoming a second owner', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const session = new EditorSession(ENGINE, null, null);
        staged.push({ session, container });

        let nested: TransactionOutcome | null = null;
        let nestedUndo: HistoryOutcome | null = null;
        let nestedRedo: HistoryOutcome | null = null;
        let reenter = false;
        // The painter runs partway through the commit, before the post-command selection has been adopted, so the nested
        // request is spelled from the caret and the snapshot captured before the outer dispatch rather than read from
        // the session mid-handover. The reentrancy guard refuses it before either is consulted.
        let outerIdentity = '';
        let outerSelection: CanonicalSelection | null = null;

        session.initialize();
        session.setProjectionPainter((root) => {
            if (root !== null) {
                container.replaceChildren(root);
            }
            if (!reenter) {
                return;
            }
            reenter = false;
            nested = session.transact({
                commands: insertAt(outerIdentity, BLOCK0, 0, 'z'),
                gesture: 'type',
                selection: outerSelection!,
                origin: 'intent',
            });
            nestedUndo = session.undo();
            nestedRedo = session.redo();
        });
        session.setEditing(true);
        expect(session.open(VALID_TWO_PARAGRAPHS).ok).toBe(true);
        // `open` publishes the root through its own result rather than through the painter, exactly as the shared
        // fixture does, so the projection is on the page before the listeners are attached.
        const openedRoot = session.projectedRoot();
        if (openedRoot === null) {
            throw new Error('the session must have a projection in force');
        }
        container.replaceChildren(openedRoot);
        expect(session.attachSelection(document)).toBe(true);

        const run = container.querySelector('span');
        if (run === null || run.firstChild === null) {
            throw new Error('the projection must contain a text run');
        }
        document.getSelection()!.setBaseAndExtent(run.firstChild, 0, run.firstChild, 0);
        document.dispatchEvent(new Event('selectionchange'));
        outerIdentity = identityOf(session);
        outerSelection = session.currentSelection();
        expect(outerSelection).not.toBe(null);

        reenter = true;
        const applied = session.transact({
            commands: insertAt(identityOf(session), BLOCK0, 0, 'a'),
            gesture: 'type',
            selection: session.currentSelection()!,
            origin: 'intent',
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');

        // The nested calls ran inside the outer commit, where the snapshot, the projection, the selection and the
        // history guard are mid-handover. Each is refused with the code that names why.
        expect(nested!.ok).toBe(false);
        expect(nested!.status).toBe('not-dispatched');
        expect(nested!.code).toBe('reentrant');
        expect(nested!.canonicalAdvanced).toBe(false);
        expect(nestedUndo!.ok).toBe(false);
        expect(nestedUndo!.code).toBe('reentrant');
        expect(nestedRedo!.ok).toBe(false);
        expect(nestedRedo!.code).toBe('reentrant');

        // The outer update is the only one that took effect, and the history holds exactly one entry for it.
        expect(session.exportCanonical().text).toContain('afirst');
        expect(session.exportCanonical().text).not.toContain('z');
        expect(groupKinds(session)).toEqual(['typing']);
        expect(session.historySummary().retention.entries).toBe(1);

        // The flag is released by the outer update, so the session is not permanently unable to edit.
        reenter = false;
        expect(type(session, 'b').ok).toBe(true);
        expect(session.historySummary().retention.entries).toBe(2);
        expect(session.undo().ok).toBe(true);
    });

    test('retention pressure still preserves the accepted forward edit', () => {
        const s = stagedSession({ limits: { maxHistoryUndoGroups: 1, maxHistoryRetainedNodes: 1,
            maxHistoryRetainedPayloadBytes: 1 } }).session;
        const applied = type(s, 'x');
        expect(applied.ok).toBe(true);
        expect(applied.canonicalAdvanced).toBe(true);
        expect(applied.history.reason).toBe('history.entryOversized');
        expect(s.historySummary().fault).toBe('');
        expect(type(s, 'y').ok).toBe(true);
        expect(s.exportCanonical().text).toContain('xyfirst');
    });

    test('a restoration in one session leaves the other session and its history untouched', () => {
        const first = stagedSession();
        const a = first.session;
        expect(type(a, 'x').ok).toBe(true);

        // Staging the second session places the page caret in its own projection, which is what retires the first
        // session's owned caret - the two editors share one document, and neither may act on the other's caret.
        const second = stagedSession();
        const b = second.session;
        const bIdentity = b.historySummary().identity;
        const bCanonical = b.exportCanonical().text;
        expect(bIdentity).not.toBe(a.historySummary().identity);

        expect(a.undo().ok).toBe(true);

        // The second session's document, guard and branch are exactly what they were: the restoration acted on one
        // session's history and one session's projection, and nothing else.
        expect(b.exportCanonical().text).toBe(bCanonical);
        expect(b.historySummary().identity).toBe(bIdentity);
        expect(b.historySummary().retention.entries).toBe(0);
        expect(b.historySummary().activation).not.toBe(null);
        expect(pageText(second.container)).toContain('first');
        expect(pageText(first.container)).toContain('first');
    });
});
