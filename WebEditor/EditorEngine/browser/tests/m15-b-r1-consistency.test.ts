// @vitest-environment jsdom
// WE-M1.5-B-R1 (final consistency closure): the cases for the three findings the F04 review left open.
//
// F01 (the native boundary), F02 (undo/redo authorization), F03 (selection restoration) and the first pass of F04
// (chain integrity, presentation failure, reentrancy) are already carried by `m15-b-r1-session-history.test.ts`;
// nothing here re-tests them. What is under test here is the residue the review named: a history that *answers* with a
// refusal rather than throwing, a session update that a host callback can interrupt from outside `transact`, and a
// projection failure that leaves a page still accepting input behind a session reporting the safe state.
//
// Each fault is injected at exactly one boundary and nothing else is replaced. The history faults are provoked with a
// typed refusal the accepted engine itself would produce (`history.groupInvalid`), not with a stubbed object, so the
// classification under test is this layer's. The presentation faults are provoked at the painter - the one place this
// layer hands control to the host inside an update - with the real history and the real renderer, which is what makes
// the history result behind them a coherent one.
//
// Verification items: V-CS-01 (typed recording refusal), V-CS-02 (undo availability after a fault), V-CS-03 (no
// re-entry into a broken seam), V-CS-04 (replacement clears a fault), V-CS-05 (refused replacement preserves it),
// V-CS-06 (nested replacement), V-CS-07 (nested disposal), V-CS-08 (painter throws during an edit), V-CS-09
// (painter throws during a restoration), V-CS-10 (guard released after a fault), V-CS-11 (displayed surface not
// editable while suspended), V-CS-12 (recovery without an obsolete history state), V-CS-13 (a recovery attempt that
// fails leaves the session suspended and the displayed DOM non-editable, WE-M1.5-C WP0), V-CS-14 (a recovery that
// succeeds after repeated failures synchronizes authorization, editability, coordinate authority and history
// activation, and undo/redo still run, WE-M1.5-C WP0), V-CS-15 (a suspension the host established is not lifted by
// this layer's own projection recovery, WE-M1.5-C WP0).

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule } from '../src/index';
import type { History } from '../../src/history/types';
import type { CanonicalSelection } from '../src/selection';
import type { InsertTextCommand } from '../../src/transactions/types';
import type { HistorySettings, HistoryOutcome, OpenOutcome, TransactionOutcome } from '../src/session';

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

// A document the loader refuses outright, so a replacement attempt can be seen to change nothing.
const REFUSED_DOCUMENT = '{"schema":"djson","version":2,';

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
// The same fixture the WE-M1.5-B and WE-M1.5-B-R1 suites use, so a case here reads as a continuation of those rather
// than as a second harness. The painter is re-registered by the presentation cases; re-registering it paints nothing,
// so the root the page is already showing stays exactly where it was.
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

/** The element the page is actually showing under the fixture's container. */
function displayedRoot(container: HTMLElement): HTMLElement {
    const root = container.firstElementChild;
    if (root === null) {
        throw new Error('the fixture must have a root on the page');
    }
    return root as HTMLElement;
}

/** Put the projection in force on the page and give the browser a caret inside it, as the fixture does on open. */
function placeAndCaret(session: EditorSession, container: HTMLElement, offset: number = 0): void {
    const root = session.projectedRoot();
    if (root === null) {
        throw new Error('the session must have a projection in force');
    }
    container.replaceChildren(root);
    const run = root.querySelector('span');
    if (run === null || run.firstChild === null) {
        throw new Error('the projection must contain a text run');
    }
    document.getSelection()!.setBaseAndExtent(run.firstChild, offset, run.firstChild, offset);
    document.dispatchEvent(new Event('selectionchange'));
}

/**
 * A history that answers the recording seam with a typed refusal on one call.
 *
 * Only that one method is replaced, and the refusal is one the accepted engine produces (`history.groupInvalid`), so
 * what is under test is this layer's classification of an answer rather than the engine's own fault handling. A single
 * numbered call is poisoned: the chain is intact before it and can be shown intact again afterwards. `tally` counts the
 * seam invocations, which is how the "the broken seam is not asked again" case is proved.
 */
function refusingEngine(refuseOn: number, tally: { calls: number },
    reason: string = 'history.groupInvalid'): EngineModule {
    return {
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
                recordTransaction: (transaction, record) => {
                    tally.calls += 1;
                    if (tally.calls === refuseOn) {
                        return {
                            recorded: false,
                            reason,
                            groupKind: '',
                            beforeSelectionStatus: 'absent',
                            afterSelectionStatus: 'absent',
                            truncated: false,
                            retention: real.retention(),
                            diagnostics: [{ code: reason, severity: 'error',
                                message: 'injected recording refusal', path: null }],
                        };
                    }
                    return real.recordTransaction(transaction, record);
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
}

// ---------------------------------------------------------------------------
// C01: the history fault lifecycle
// ---------------------------------------------------------------------------

describe('history fault lifecycle (C01)', () => {
    test('an applied edit the history refuses to describe is a consistency fault', () => {
        const tally = { calls: 0 };
        const s = stagedSession(null, 0, 0, false, null, refusingEngine(2, tally)).session;

        // The first record is the real engine's, so the session starts with a chain it can account for.
        const first = type(s, 'a');
        expect(first.ok).toBe(true);
        expect(first.history.recorded).toBe(true);
        expect(s.historySummary().fault).toBe('');
        expect(s.historySummary().available).toBe(true);
        expect(s.historySummary().activation).not.toBe(null);

        // The second edit applies and the history refuses to describe it. The document moved; that is not undone.
        const second = type(s, 'b');
        expect(second.ok).toBe(true);
        expect(second.status).toBe('applied');
        expect(second.canonicalAdvanced).toBe(true);
        expect(second.history.recorded).toBe(false);
        expect(second.history.reason).toBe('history.recordingFault');

        // The chain is named as broken rather than carried silently: the guard is withdrawn, and availability reports
        // the actual fault state.
        const summary = s.historySummary();
        expect(summary.fault).toContain('history.groupInvalid');
        expect(summary.available).toBe(false);
        expect(summary.activation).toBe(null);
        // The refusal did not splice an entry into the chain, and the group the first edit opened is still the only one.
        expect(summary.retention.entries).toBe(1);
        expect(groupKinds(s)).toEqual(['typing']);

        // The canonical edit the history failed to describe is preserved.
        expect(s.exportCanonical().text).toContain('abfirst');
    });

    test('undo that was available becomes unavailable once the chain is broken', () => {
        const tally = { calls: 0 };
        const s = stagedSession(null, 0, 0, false, null, refusingEngine(2, tally)).session;

        expect(type(s, 'a').ok).toBe(true);
        // Before the fault the session has one entry and a guard it can name, so a restoration is on offer.
        expect(s.historySummary().available).toBe(true);
        expect(s.historySummary().retention.entries).toBe(1);

        expect(type(s, 'b').history.recorded).toBe(false);
        // The generation the fault left behind; the two refused directions must not move it.
        const generation = s.summary().snapshotGeneration;

        const undone = s.undo();
        expect(undone.ok).toBe(false);
        expect(undone.status).toBe('unavailable');
        expect(undone.code).toBe('historyUnavailable');
        expect(undone.detail).toContain('history.groupInvalid');

        const redone = s.redo();
        expect(redone.ok).toBe(false);
        expect(redone.status).toBe('unavailable');

        // Neither direction touched the document: an unavailable restoration is not a partial one.
        expect(s.exportCanonical().text).toContain('abfirst');
        expect(s.summary().snapshotGeneration).toBe(generation);
    });

    test('continued editing keeps the document moving without extending a broken chain', () => {
        const tally = { calls: 0 };
        const s = stagedSession(null, 0, 0, false, null, refusingEngine(2, tally)).session;

        expect(type(s, 'a').ok).toBe(true);
        expect(type(s, 'b').history.reason).toBe('history.recordingFault');
        // The seam was asked twice: the record that established the fault is the last time anyone knocked on it.
        expect(tally.calls).toBe(2);

        // The user keeps typing. The document follows the user; the history is not asked a second time, and no entry
        // is spliced onto a chain this layer cannot name.
        expect(type(s, 'c').ok).toBe(true);
        expect(type(s, 'd').ok).toBe(true);
        expect(tally.calls).toBe(2);
        expect(s.exportCanonical().text).toContain('abcdfirst');
        expect(s.historySummary().retention.entries).toBe(1);
        expect(groupKinds(s)).toEqual(['typing']);
        expect(s.historySummary().fault).toContain('history.groupInvalid');
        expect(s.historySummary().available).toBe(false);
    });

    test('a document this session can establish clears the fault and the chain starts again', () => {
        const tally = { calls: 0 };
        const fixture = stagedSession(null, 0, 0, false, null, refusingEngine(2, tally));
        const s = fixture.session;

        expect(type(s, 'a').ok).toBe(true);
        expect(type(s, 'b').history.reason).toBe('history.recordingFault');
        expect(s.historySummary().available).toBe(false);

        const replaced = s.open(VALID_TWO_PARAGRAPHS);
        expect(replaced.ok).toBe(true);
        // A replacement hands the root to the caller, which puts it on the page; the caret goes back into it before
        // anything is typed, exactly as the fixture does on the first open.
        placeAndCaret(s, fixture.container);
        expect(s.historySummary().activation).not.toBe(null);
        expect(s.historySummary().fault).toBe('');
        expect(s.historySummary().available).toBe(true);
        expect(s.historySummary().retention.entries).toBe(0);

        // The recording seam is live again, and the new document's first edit is described by it.
        const callsBefore = tally.calls;
        expect(type(s, 'z').history.recorded).toBe(true);
        expect(tally.calls).toBe(callsBefore + 1);
        expect(s.historySummary().retention.entries).toBe(1);
        expect(s.undo().ok).toBe(true);
        expect(s.exportCanonical().text).toContain('first');
    });

    test('a replacement this session cannot establish preserves the existing fault', () => {
        const tally = { calls: 0 };
        const s = stagedSession(null, 0, 0, false, null, refusingEngine(2, tally)).session;

        expect(type(s, 'a').ok).toBe(true);
        expect(type(s, 'b').history.reason).toBe('history.recordingFault');
        const fault = s.historySummary().fault;
        const canonical = s.exportCanonical().text;
        const generation = s.summary().snapshotGeneration;

        const refused = s.open(REFUSED_DOCUMENT);
        expect(refused.ok).toBe(false);

        // Nothing about the session moved, and the fault is not silently repaired by a replacement that never happened.
        expect(s.historySummary().fault).toBe(fault);
        expect(s.historySummary().available).toBe(false);
        expect(s.historySummary().activation).toBe(null);
        expect(s.exportCanonical().text).toBe(canonical);
        expect(s.summary().snapshotGeneration).toBe(generation);
    });
});

// ---------------------------------------------------------------------------
// C02: the update and lifecycle boundary
// ---------------------------------------------------------------------------

describe('session update and lifecycle protection (C02)', () => {
    /**
     * A session whose painter can drive one public operation of its own, and one that can throw.
     *
     * The painter is the only place this layer hands control to the host inside an update, so it is where a host
     * callback can be made to run at all. `hostCall` is armed for exactly one paint.
     */
    function guardedSession(): {
        session: EditorSession; container: HTMLElement;
        state: { painting: boolean; throwing: boolean };
        nested: { open: OpenOutcome | null; dispose: boolean | null; transact: TransactionOutcome | null };
    } {
        const fixture = stagedSession();
        const container = fixture.container;
        const session = fixture.session;
        const state = { painting: false, throwing: false };
        const nested = { open: null as OpenOutcome | null, dispose: null as boolean | null,
            transact: null as TransactionOutcome | null };
        let outerIdentity = '';
        let outerSelection: CanonicalSelection | null = null;

        session.setProjectionPainter((root) => {
            if (state.throwing) {
                throw new Error('injected presentation failure');
            }
            if (root !== null) {
                container.replaceChildren(root);
            }
            if (state.painting) {
                state.painting = false;
                outerIdentity = identityOf(session);
                outerSelection = session.currentSelection();
                nested.open = session.open(VALID_TWO_PARAGRAPHS);
                nested.dispose = session.dispose();
                nested.transact = session.transact({
                    commands: insertAt(outerIdentity, BLOCK0, 0, 'z'),
                    gesture: 'type',
                    selection: outerSelection!,
                    origin: 'intent',
                });
            }
        });
        return { session, container, state, nested };
    }

    test('a painter that opens a document mid-update is refused, and the replacement never happens', () => {
        const g = guardedSession();
        g.state.painting = true;

        const applied = type(g.session, 'a');
        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');

        // The nested replacement ran while the snapshot, the projection, the selection and the history guard were
        // mid-handover, so it is refused with the code that names why rather than becoming a second owner of the update.
        expect(g.nested.open!.ok).toBe(false);
        expect(g.nested.open!.code).toBe('reentrant');
        // The disposal and the nested dispatch the same fixture attempted are refused for the same reason.
        expect(g.nested.dispose).toBe(false);
        expect(g.nested.transact!.ok).toBe(false);
        expect(g.nested.transact!.code).toBe('reentrant');

        // The session is still alive, still holding the document it opened, and the outer edit is the only change.
        expect(g.session.summary().disposed).toBe(false);
        expect(g.session.exportCanonical().text).toContain('afirst');
        expect(g.session.exportCanonical().text).not.toContain('z');
        expect(g.session.historySummary().retention.entries).toBe(1);
        expect(groupKinds(g.session)).toEqual(['typing']);

        // The guard was released by the outer update, so the session is not stuck.
        expect(type(g.session, 'b').ok).toBe(true);
        expect(g.session.exportCanonical().text).toContain('abfirst');
        expect(g.session.undo().ok).toBe(true);
    });

    test('a painter that disposes the session mid-update is declined, and the session disposes afterwards', () => {
        const g = guardedSession();
        g.state.painting = true;

        expect(type(g.session, 'a').ok).toBe(true);

        // Disposal releases every piece of state the update is in the middle of replacing, so it is declined while
        // the update is incomplete rather than leaving the outer update finishing over released collaborators.
        expect(g.nested.dispose).toBe(false);
        expect(g.session.summary().disposed).toBe(false);
        expect(g.session.historySummary().disposed).toBe(false);

        // The session is fully usable, and disposal works once the update that owns the paint has returned.
        expect(type(g.session, 'b').ok).toBe(true);
        expect(g.session.dispose()).toBe(true);
        expect(g.session.summary().disposed).toBe(true);
        expect(g.session.undo().status).toBe('refused');
        expect(g.session.undo().code).toBe('sessionDisposed');
    });

    test('a painter that throws during an applied edit leaves canonical state, activation and page agreeing', () => {
        const g = guardedSession();
        const identity = identityOf(g.session);
        const selection = g.session.currentSelection()!;
        const before = g.session.historySummary().retention.entries;
        g.state.throwing = true;

        const applied = type(g.session, 'a');
        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        // The failure is at presentation, and it is reported as one rather than swallowed.
        expect(applied.code).toBe('projectionFailed');
        expect(applied.projectionFailed).toBe(true);
        expect(applied.selectionStatus).toBe('unavailable');

        // No inverse transaction and no rollback mapping: the accepted edit stands, and the history describes it.
        expect(g.session.exportCanonical().text).toContain('afirst');
        expect(g.session.historySummary().retention.entries).toBe(before + 1);
        expect(g.session.historySummary().fault).toBe('');
        expect(g.session.historySummary().activation).not.toBe(null);

        // The session entered the safe state, and the page it is showing cannot contradict that. The renderer takes
        // the superseded root off the page as part of committing a new projection, and the host never put the new one
        // there, so the page shows no root at all; what this layer guarantees is that nothing on the page is still
        // editable while it reports the safe state.
        expect(g.container.querySelectorAll('[contenteditable]').length).toBe(0);
        expect(g.container.childElementCount).toBe(0);
        expect(g.session.projectedRoot()!.isConnected).toBe(false);
        expect(g.session.currentSelection()).toBe(null);
        expect(g.session.selectionSummary().available).toBe(false);
        expect(g.session.selectionSummary().captureStatus).toBe('none');
        // The coordinate authority measured against the superseded surface went with it.
        expect(g.session.navigationGeometry().preferredEntry).toBe(false);
        expect(g.session.navigationGeometry().cacheEntry).toBe(false);

        // Nothing may be dispatched against a projection this session could not present, and the refusal is not the
        // reentrancy one: the guard was released by the `finally` despite the throw. The request is spelled from the
        // caret captured before the fault, because the fault itself retires the session's own.
        const further = g.session.transact({
            commands: insertAt(identity, BLOCK0, 0, 'b'),
            gesture: 'type',
            selection,
            origin: 'intent',
        });
        expect(further.ok).toBe(false);
        expect(further.code).toBe('projectionFailed');
        expect(further.canonicalAdvanced).toBe(false);
        expect(g.session.exportCanonical().text).toContain('afirst');
    });

    test('a painter that throws during a restoration keeps the restored state and its activation', () => {
        const g = guardedSession();
        expect(type(g.session, 'x').ok).toBe(true);
        const identityBefore = g.session.historySummary().identity;

        g.state.throwing = true;
        const undone = g.session.undo();
        expect(undone.ok).toBe(true);
        expect(undone.status).toBe('restored');
        expect(undone.canonicalAdvanced).toBe(true);
        expect(undone.code).toBe('projectionFailed');
        expect(undone.selectionStatus).toBe('unavailable');

        // The engine adopted the state and this layer has no inverse for a snapshot adoption, so the restored state
        // stands canonically and the activation the history published for it is the guard now in force.
        expect(g.session.exportCanonical().text).toContain('first');
        expect(g.session.historySummary().identity).toBe(identityBefore);
        expect(g.session.historySummary().activation).not.toBe(null);
        expect(g.session.historySummary().fault).toBe('');
        expect(g.session.historySummary().retention.entries).toBe(1);

        // The displayed surface is not editable while the session reports the safe state, and a further restoration
        // is refused rather than run against a projection this session does not have.
        expect(g.session.isEditingSuspended()).toBe(true);
        expect(g.container.querySelectorAll('[contenteditable]').length).toBe(0);
        expect(g.session.currentSelection()).toBe(null);
        expect(g.session.redo().code).toBe('projectionFailed');
        expect(g.session.exportCanonical().text).toContain('first');
    });

    test('recovery after a presentation fault does not leave the session unable to edit', () => {
        const g = guardedSession();
        const identity = identityOf(g.session);
        const selection = g.session.currentSelection()!;
        g.state.throwing = true;
        expect(type(g.session, 'a').code).toBe('projectionFailed');
        expect(g.session.isEditingSuspended()).toBe(true);

        // The guard is not permanently active: the next request is refused because editing is suspended, not because
        // the session still believes it is mid-update.
        const suspended = g.session.transact({
            commands: insertAt(identity, BLOCK0, 0, 'b'),
            gesture: 'type',
            selection,
            origin: 'intent',
        });
        expect(suspended.code).toBe('projectionFailed');
        expect(suspended.code).not.toBe('reentrant');

        // The host puts a working painter back and asks for the editing host again. This is the authorized way back
        // from a projection failure: the canonical snapshot is re-projected, and no history state is rewound.
        g.state.throwing = false;
        expect(g.session.setEditing(true)).toBe(true);
        expect(g.session.isEditingSuspended()).toBe(false);
        expect(g.session.isEditing()).toBe(true);
        expect(g.session.exportCanonical().text).toContain('afirst');
        expect(pageText(g.container)).toContain('afirst');
        expect(displayedRoot(g.container).getAttribute('contenteditable')).toBe('true');

        // The fault retired the selection, so the user has to click into the document again before typing: the session
        // does not invent a caret for a surface it had stopped presenting.
        placeAndCaret(g.session, g.container);
        expect(g.session.currentSelection()).not.toBe(null);

        // Editing continues, and the history still describes the canonical state: one undo takes back the edit that
        // had been applied behind the failed projection. The caret is at the head of the block, so the keystroke lands
        // in front of the text the fault had already changed.
        expect(type(g.session, 'b').ok).toBe(true);
        expect(g.session.exportCanonical().text).toContain('bafirst');
        expect(g.session.undo().ok).toBe(true);
        expect(g.session.exportCanonical().text).toContain('afirst');
    });
});

// ---------------------------------------------------------------------------
// C03: projection failure safety at the presentation boundary
// ---------------------------------------------------------------------------

describe('projection failure safety (C03)', () => {
    test('a projection this session cannot build takes the editing attribute off the page it is still showing', () => {
        // The allowance is set to exactly what this document projects to, so the presentation boundary fails on the
        // next projection rather than on the open. Nothing in the engine is replaced: the history result behind the
        // failure is the genuine one for the mark the user applied, which is what the review asked this case to stop
        // faking at the history seam.
        const probe = stagedSession();
        const refresh = probe.session.render();
        if (refresh === null || !refresh.ok) {
            throw new Error('the probe session must be able to re-project its document');
        }
        const domNodes = refresh.domNodes;

        const container = document.createElement('div');
        document.body.appendChild(container);
        const session = new EditorSession(ENGINE, { maxProjectedNodes: domNodes }, null);
        staged.push({ session, container });

        session.initialize();
        session.setProjectionPainter((root) => {
            if (root !== null) {
                container.replaceChildren(root);
            }
        });
        expect(session.setEditing(true)).toBe(true);
        const opened = session.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        container.replaceChildren(opened.render!.root!);
        expect(session.attachSelection(document)).toBe(true);

        const run = container.querySelector('span');
        if (run === null || run.firstChild === null) {
            throw new Error('the projection must contain a text run');
        }
        // A range rather than a caret: the mark has to split a run, and a split run is a projection this session has
        // no room to build.
        document.getSelection()!.setBaseAndExtent(run.firstChild, 1, run.firstChild, 4);
        document.dispatchEvent(new Event('selectionchange'));
        expect(session.selectionSummary().collapsed).toBe(false);

        const activationBefore = session.historySummary().activation;
        const displayed = displayedRoot(container);
        expect(displayed.getAttribute('contenteditable')).toBe('true');

        const marked = session.toggleMark('bold');
        expect(marked.ok).toBe(true);
        const applied = marked.transaction!;
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(applied.code).toBe('projectionFailed');
        expect(applied.projectionFailed).toBe(true);
        // The history genuinely recorded the mark: the fault is the presentation boundary's, not the chain's.
        expect(applied.history.recorded).toBe(true);
        expect(applied.history.reason).toBe('');

        // The root the page is still showing is the one this session made editable, and it cannot keep accepting input
        // while `isEditingSuspended()` reports the safe state.
        expect(displayed.isConnected).toBe(true);
        expect(container.firstElementChild).toBe(displayed);
        expect(displayed.hasAttribute('contenteditable')).toBe(false);
        expect(container.querySelectorAll('[contenteditable]').length).toBe(0);

        // The session state agrees with the page: the canonical mark stands, the activation moved onto the state now
        // in force rather than staying behind it, and the selection and coordinate authority went with the projection
        // this layer stopped presenting.
        expect(session.isEditingSuspended()).toBe(true);
        expect(session.isEditing()).toBe(false);
        expect(session.exportCanonical().text).toContain('bold');
        expect(session.historySummary().fault).toBe('');
        expect(session.historySummary().retention.entries).toBe(1);
        expect(groupKinds(session)).toEqual(['formatting']);
        const activationAfter = session.historySummary().activation;
        expect(activationAfter).not.toBe(null);
        expect(activationAfter).not.toBe(activationBefore);
        expect(session.currentSelection()).toBe(null);
        expect(session.selectionSummary().retained).toBe(false);
        expect(session.navigationGeometry().preferredEntry).toBe(false);
    });

    test('recovery keeps the canonical state and the activation that names it', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const session = new EditorSession(ENGINE, null, null);
        staged.push({ session, container });

        session.initialize();
        session.setProjectionPainter((root) => {
            if (root !== null) {
                container.replaceChildren(root);
            }
        });
        expect(session.setEditing(true)).toBe(true);
        const opened = session.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        container.replaceChildren(opened.render!.root!);
        expect(session.attachSelection(document)).toBe(true);
        const run = container.querySelector('span');
        document.getSelection()!.setBaseAndExtent(run!.firstChild!, 0, run!.firstChild!, 0);
        document.dispatchEvent(new Event('selectionchange'));

        session.setProjectionPainter(() => {
            throw new Error('injected presentation failure at the presentation boundary');
        });
        expect(type(session, 'a').code).toBe('projectionFailed');

        const activation = session.historySummary().activation;
        const canonical = session.exportCanonical().text;
        expect(activation).not.toBe(null);
        expect(canonical).toContain('afirst');

        // The way back is one authorized editing-host request. Recovery does not restore an obsolete history
        // state, does not re-run the edit, and does not move the activation.
        session.setProjectionPainter((root) => {
            if (root !== null) {
                container.replaceChildren(root);
            }
        });
        expect(session.setEditing(true)).toBe(true);

        expect(session.exportCanonical().text).toBe(canonical);
        expect(session.historySummary().activation).toBe(activation);
        expect(session.historySummary().retention.entries).toBe(1);
        expect(session.isEditingSuspended()).toBe(false);
        expect(pageText(container)).toContain('afirst');
        expect(displayedRoot(container).getAttribute('contenteditable')).toBe('true');

        // The chain still describes the canonical state, so the undo that was on offer before the fault is still the
        // one that takes the edit back.
        expect(session.undo().ok).toBe(true);
        expect(session.exportCanonical().text).toContain('first');
        expect(pageText(container)).toContain('first');
    });

    // WE-M1.5-C WP0: the recovery half of the closure. The directive asks for an attempt at recovery while the
    // projection allowance is *still* insufficient - the exact condition the first C03 case above establishes - and for
    // the session to be found suspended with the displayed DOM non-editable afterwards. Before the closure the
    // editing-host switch cleared the suspension before it reconstructed anything, so a refused reconstruction both
    // reported an editable session and wrote `contenteditable` back onto the stale root it was showing.
    test('a recovery this session cannot project leaves it suspended and the displayed DOM non-editable', () => {
        // The allowance is pinned to the node count the *unmarked* document projects to, and it is frozen for the
        // session's lifetime (`limits.ts` resolves it once and the renderer rebuilds its budget from that one record),
        // so the presentation boundary stays insufficient across every later attempt. That is what makes this the
        // "allowance is still insufficient" case rather than a transient fault.
        const probe = stagedSession();
        const refresh = probe.session.render();
        if (refresh === null || !refresh.ok) {
            throw new Error('the probe session must be able to re-project its document');
        }
        const domNodes = refresh.domNodes;

        const container = document.createElement('div');
        document.body.appendChild(container);
        const session = new EditorSession(ENGINE, { maxProjectedNodes: domNodes }, null);
        staged.push({ session, container });

        session.initialize();
        session.setProjectionPainter((root) => {
            if (root !== null) {
                container.replaceChildren(root);
            }
        });
        expect(session.setEditing(true)).toBe(true);
        const opened = session.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        container.replaceChildren(opened.render!.root!);
        expect(session.attachSelection(document)).toBe(true);

        const run = container.querySelector('span');
        if (run === null || run.firstChild === null) {
            throw new Error('the projection must contain a text run');
        }
        document.getSelection()!.setBaseAndExtent(run.firstChild, 1, run.firstChild, 4);
        document.dispatchEvent(new Event('selectionchange'));

        const marked = session.toggleMark('bold');
        expect(marked.ok).toBe(true);
        expect(marked.transaction!.code).toBe('projectionFailed');
        expect(session.isEditingSuspended()).toBe(true);

        const activation = session.historySummary().activation;
        const canonical = session.exportCanonical().text;
        const retention = session.historySummary().retention;
        const displayed = displayedRoot(container);
        expect(displayed.hasAttribute('contenteditable')).toBe(false);

        // Repeated failed recovery. Each attempt is an authorized editing-host request, and each one is refused at the
        // presentation boundary; neither may lift the suspension, and neither may put the editing attribute back on the
        // root the page is still showing.
        for (let attempt = 0; attempt < 2; attempt += 1) {
            expect(session.setEditing(true)).toBe(false);
            expect(session.isEditingSuspended()).toBe(true);
            expect(session.isEditing()).toBe(false);
            expect(container.querySelectorAll('[contenteditable]').length).toBe(0);
            expect(container.firstElementChild).toBe(displayed);
            expect(displayed.isConnected).toBe(true);
            expect(displayed.hasAttribute('contenteditable')).toBe(false);
            // The accepted canonical document and the history branches are exactly as the fault left them: a refused
            // recovery re-runs nothing and rewinds nothing.
            expect(session.exportCanonical().text).toBe(canonical);
            expect(session.historySummary().activation).toBe(activation);
            expect(session.historySummary().retention).toEqual(retention);
            expect(session.historySummary().fault).toBe('');
            expect(groupKinds(session)).toEqual(['formatting']);
            // The selection and the coordinate authority went with the projection this layer stopped presenting, and a
            // refused recovery does not bring them back.
            expect(session.currentSelection()).toBe(null);
            expect(session.navigationGeometry().preferredEntry).toBe(false);
        }

        // A transaction dispatched in this state is still refused by the session's own suspension rung, so the page
        // cannot be led on by an edit this layer will not project.
        const refused = session.transact({
            commands: insertAt(identityOf(session), BLOCK0, 0, 'x'),
            gesture: 'type',
            selection: session.currentSelection(),
            origin: 'intent',
        });
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('projectionFailed');
        expect(container.querySelectorAll('[contenteditable]').length).toBe(0);
    });

    // WE-M1.5-C WP0: the other half of the directive's ask - repeated failed recovery, then a successful one, then
    // undo/redo on top of the recovered session. The fault is at the painter rather than the allowance because the
    // allowance is frozen per session, so a painter this layer can be shown repairing is the only recovery boundary
    // this suite can open and close inside one session.
    test('recovery after repeated failed attempts re-synchronizes the session and the history still restores', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const session = new EditorSession(ENGINE, null, null);
        staged.push({ session, container });

        const paint = (root: HTMLElement | null) => {
            if (root !== null) {
                container.replaceChildren(root);
            }
        };
        session.initialize();
        session.setProjectionPainter(paint);
        expect(session.setEditing(true)).toBe(true);
        const opened = session.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        container.replaceChildren(opened.render!.root!);
        expect(session.attachSelection(document)).toBe(true);
        const run = container.querySelector('span');
        document.getSelection()!.setBaseAndExtent(run!.firstChild!, 0, run!.firstChild!, 0);
        document.dispatchEvent(new Event('selectionchange'));

        session.setProjectionPainter(() => {
            throw new Error('injected presentation failure at the presentation boundary');
        });
        expect(type(session, 'a').code).toBe('projectionFailed');
        expect(session.isEditingSuspended()).toBe(true);
        expect(container.querySelectorAll('[contenteditable]').length).toBe(0);

        const activation = session.historySummary().activation;
        const canonical = session.exportCanonical().text;
        expect(activation).not.toBe(null);
        expect(canonical).toContain('afirst');

        // Repeated failed recovery at the presentation boundary. The reconstruction succeeds and is then refused by the
        // host, so the session must re-enter the safe state rather than stay lifted behind a projection nobody is showing.
        for (let attempt = 0; attempt < 2; attempt += 1) {
            expect(session.setEditing(true)).toBe(false);
            expect(session.isEditingSuspended()).toBe(true);
            expect(session.isEditing()).toBe(false);
            expect(container.querySelectorAll('[contenteditable]').length).toBe(0);
            expect(session.exportCanonical().text).toBe(canonical);
            expect(session.historySummary().activation).toBe(activation);
        }

        // The way back is one authorized editing-host request against a presentation boundary that now works. Recovery
        // re-projects the snapshot this session holds, so it restores neither an obsolete history state nor the edit the
        // fault had already applied.
        session.setProjectionPainter(paint);
        expect(session.setEditing(true)).toBe(true);

        // The four things the directive names are synchronized by that one request: the session's editing authorization,
        // the actual editability of the displayed DOM, the coordinate authority, and the history activation, which still
        // names the canonical state in force rather than one behind it.
        expect(session.isEditingSuspended()).toBe(false);
        expect(session.isEditing()).toBe(true);
        expect(displayedRoot(container).getAttribute('contenteditable')).toBe('true');
        expect(container.querySelectorAll('[contenteditable]').length).toBe(1);
        expect(pageText(container)).toContain('afirst');
        expect(session.exportCanonical().text).toBe(canonical);
        expect(session.historySummary().activation).toBe(activation);
        expect(session.historySummary().retention.entries).toBe(1);
        expect(groupKinds(session)).toEqual(['typing']);

        // Undo and redo both run on the recovered session, and each one leaves the displayed DOM and the canonical
        // document agreeing again.
        const undone = session.undo();
        expect(undone.ok).toBe(true);
        expect(undone.status).toBe('restored');
        expect(session.exportCanonical().text).toContain('first');
        expect(pageText(container)).toContain('first');
        expect(displayedRoot(container).getAttribute('contenteditable')).toBe('true');

        const redone = session.redo();
        expect(redone.ok).toBe(true);
        expect(redone.status).toBe('restored');
        expect(session.exportCanonical().text).toBe(canonical);
        expect(pageText(container)).toContain('afirst');
        expect(session.isEditingSuspended()).toBe(false);
        expect(displayedRoot(container).getAttribute('contenteditable')).toBe('true');
    });

    // WE-M1.5-C WP0: the other half of the closure. The suspension this layer reports has to say who established it, or
    // a recovery this layer runs for its own purposes silently turns a host's decision back on. The route below is the
    // one this layer owns: a stale capture is recovered by re-projecting the accepted snapshot, and that recovery is not
    // an editing request from anyone.
    test('a suspension the host established is not lifted by this layer\'s own projection recovery', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const session = new EditorSession(ENGINE, null, null);
        staged.push({ session, container });

        session.initialize();
        session.setProjectionPainter((root) => {
            if (root !== null) {
                container.replaceChildren(root);
            }
        });
        expect(session.setEditing(true)).toBe(true);
        const opened = session.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        container.replaceChildren(opened.render!.root!);
        expect(session.attachSelection(document)).toBe(true);
        const run = container.querySelector('span');
        document.getSelection()!.setBaseAndExtent(run!.firstChild!, 0, run!.firstChild!, 0);
        document.dispatchEvent(new Event('selectionchange'));
        expect(session.currentSelection()).not.toBe(null);

        // The host withdraws editing for its own reason. Nothing in this layer's projection is at fault, and the
        // suspension it enters is therefore not one a recovery inside this layer is allowed to end.
        session.suspendEditing('the host withdrew editing for its own reason');
        expect(session.isEditingSuspended()).toBe(true);
        expect(session.isEditing()).toBe(false);
        expect(container.querySelectorAll('[contenteditable]').length).toBe(0);

        // A mutation this layer did not dispatch makes the projection in force stale, so the next capture is refused and
        // recovered by re-projecting the accepted snapshot. The recovery succeeds - that is the point of the case.
        const displayed = displayedRoot(container);
        const span = displayed.querySelector('span');
        if (span === null || span.firstChild === null) {
            throw new Error('the suspended projection must still contain a text run');
        }
        span.firstChild.textContent = 'mutated outside this layer';
        document.getSelection()!.setBaseAndExtent(span.firstChild, 0, span.firstChild, 0);
        document.dispatchEvent(new Event('selectionchange'));

        // The projection was rebuilt and the canonical document is untouched, but the host's suspension is still in force
        // and the surface the page is showing is still not an editing host.
        expect(session.isEditingSuspended()).toBe(true);
        expect(session.isEditing()).toBe(false);
        expect(container.querySelectorAll('[contenteditable]').length).toBe(0);
        expect(displayedRoot(container).hasAttribute('contenteditable')).toBe(false);
        expect(session.exportCanonical().text).toContain('first');
        expect(pageText(container)).toContain('first');

        // The host can still end its own suspension, by asking for the editing host itself.
        expect(session.setEditing(true)).toBe(true);
        expect(session.isEditingSuspended()).toBe(false);
        expect(displayedRoot(container).getAttribute('contenteditable')).toBe('true');
    });
});
