// @vitest-environment jsdom
// WE-M1.5-C-R1 F-C01: the automatic projection recovery path and the editing host it presents.
//
// `recoverProjection()` is the recovery this layer runs for itself - the selection layer reaches it when a capture finds
// the projection stale, and the composition and mutation paths reach it on their own behalf - and no host ever asked for
// it. WE-M1.5-C-R1 found that this path wrote the editing-host attribute while the suspension a projection fault had
// established was still in force, so `applyEditingHost` declined to write it, the non-editable root was attached and
// painted, and the suspension was lifted only afterwards: the session ended up reporting editing authorization over a
// displayed surface that was still refusing input. The cases below drive that path with a native mutation and a
// `selectionchange`, never with `setEditing(true)`, because the review asked for the automatic path to be exercised as
// itself.
//
// The fault is injected at the presentation boundary - the one place this layer hands control to the host inside an
// update, and the boundary the accepted C03 cases already use - with the real renderer and the real history behind it.
// The injected painter places the root and then fails, which is what leaves the projection in force on the page: that is
// the condition under which a later capture is refused as `projectionStale` and is therefore the condition under which
// this layer's own recovery runs. A painter this layer can be shown repairing is the only recovery boundary this suite
// can open and close inside one session, since the node allowance is resolved once and frozen for a session's lifetime.
//
// What each case is protecting:
//
// * A successful automatic recovery restores both halves of the authorization: the session's own report and the actual
//   editability of the root the page is showing.
// * `isEditing()`, `isEditingSuspended()`, the displayed `contenteditable` and the published history availability agree
//   with each other at both ends of the recovery.
// * Ordinary editing and both restoration directions run on the automatically recovered session.
// * Repeated automatic recoveries this layer cannot present leave the session suspended and the page non-editable, and
//   change nothing about the canonical document or the history branches.
// * A suspension the host established, and a session that was never an editing host at all, are not lifted by this
//   layer's recovery.
// * The editing attribute is written while the root is off-page, so the recovery introduces no unexpected projection
//   mutation and the observer attached to the recovered root is intact.
//
// Verification items: V-CR1-01…V-CR1-06.

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule } from '../src/index';
import type { HistoryAvailability, TransactionOutcome } from '../src/session';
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

/** One text insertion at a caret, in the shape the engine accepts. */
function insertAt(identity: string, path: BlockPath, offset: number, text: string): InsertTextCommand[] {
    return [{ kind: 'insertText', container: { snapshotId: identity, path }, offset,
        affinity: 'downstream', text }];
}

// ---------------------------------------------------------------------------
// The staged session
//
// The same fixture the WE-M1.5-B, WE-M1.5-B-R1 and WE-M1.5-C suites use, so a case here reads as a continuation of those
// rather than as a second harness. `withEditing` is exposed because one of the cases below needs a session that was never
// an editing host at all.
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

function stagedSession(withEditing: boolean = true): { session: EditorSession; container: HTMLElement } {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const session = new EditorSession(ENGINE, null, null);
    session.initialize();
    session.setProjectionPainter((root) => {
        if (root !== null) {
            container.replaceChildren(root);
        }
    });
    if (withEditing) {
        expect(session.setEditing(true)).toBe(true);
    }

    const opened = session.open(VALID_TWO_PARAGRAPHS);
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
    selection.setBaseAndExtent(run.firstChild, 0, run.firstChild, 0);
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

/** The element the page is actually showing under the fixture's container. */
function displayedRoot(container: HTMLElement): HTMLElement {
    const root = container.firstElementChild;
    if (root === null) {
        throw new Error('the fixture must have a root on the page');
    }
    return root as HTMLElement;
}

/** The text the page is showing under the fixture's container. */
function pageText(container: HTMLElement): string {
    return container.textContent ?? '';
}

/** The kinds of the retained groups, oldest first. */
function groupKinds(s: EditorSession): string[] {
    return s.historySummary().groups.map((group) => group.kind);
}

/** Give the browser a caret inside the projection this session is showing, as the fixture does on open. */
function caretIn(session: EditorSession, container: HTMLElement, offset: number = 0): void {
    const run = displayedRoot(container).querySelector('span');
    if (run === null || run.firstChild === null) {
        throw new Error('the displayed projection must contain a text run');
    }
    document.getSelection()!.setBaseAndExtent(run.firstChild, offset, run.firstChild, offset);
    document.dispatchEvent(new Event('selectionchange'));
    expect(session.currentSelection()).not.toBe(null);
}

/** One keystroke, dispatched from the caret this session currently owns. */
function type(s: EditorSession, text: string): TransactionOutcome {
    return s.transact({
        commands: insertAt(identityOf(s), BLOCK0, caretOffset(s), text),
        gesture: 'type',
        selection: s.currentSelection()!,
        origin: 'intent',
    });
}

/**
 * Change the text the page is showing by a means this layer never used, then let the browser report its caret.
 *
 * This is the driver of the automatic recovery: the mutation makes the projection in force stale, so the next capture is
 * refused as `projectionStale` and the selection layer performs exactly one controlled recovery and one retry. No editing
 * request is made, and no `setEditing` call stands in for one.
 */
function mutateAndCapture(container: HTMLElement): void {
    const run = displayedRoot(container).querySelector('span');
    if (run === null || run.firstChild === null) {
        throw new Error('the displayed projection must contain a text run');
    }
    run.firstChild.textContent = 'mutated outside this layer';
    document.getSelection()!.setBaseAndExtent(run.firstChild, 0, run.firstChild, 0);
    document.dispatchEvent(new Event('selectionchange'));
}

/** Install the failing boundary on a staged session: a presentation boundary that places the root and then fails. */
function failAtPresentation(container: HTMLElement): void {
    const session = sessionOf(container);
    session.setProjectionPainter((root) => {
        if (root !== null) {
            container.replaceChildren(root);
            throw new Error('injected presentation failure after the root was placed');
        }
    });
}

/** The session a container belongs to, for the helpers that are handed only the container. */
function sessionOf(container: HTMLElement): EditorSession {
    for (const fixture of staged) {
        if (fixture.container === container) {
            return fixture.session;
        }
    }
    throw new Error('the container must belong to a staged session');
}

/**
 * Put the session into a projection-origin suspension whose projection in force is the one the page is showing.
 *
 * The edit itself is applied and genuinely recorded by the history; only the presentation boundary refuses it, which is
 * why the fault is a projection fault and why the suspension it enters is a projection suspension.
 */
function suspendedAtPresentation(): { session: EditorSession; container: HTMLElement } {
    const fixture = stagedSession();
    failAtPresentation(fixture.container);
    const applied = type(fixture.session, 'a');
    expect(applied.code).toBe('projectionFailed');
    expect(applied.projectionFailed).toBe(true);
    expect(applied.ok).toBe(true);
    expect(fixture.session.isEditingSuspended()).toBe(true);
    expect(fixture.session.isEditing()).toBe(false);
    expect(displayedRoot(fixture.container).hasAttribute('contenteditable')).toBe(false);
    return fixture;
}

// ---------------------------------------------------------------------------
// F-C01: the automatic recovery path presents an editing host it has authorized
// ---------------------------------------------------------------------------

describe('automatic projection recovery (WE-M1.5-C-R1 F-C01)', () => {
    test('an automatic recovery from a projection-origin suspension presents an editable root', () => {
        const fixture = suspendedAtPresentation();
        const session = fixture.session;

        const activation = session.historySummary().activation;
        const canonical = session.exportCanonical().text;
        expect(activation).not.toBe(null);
        expect(canonical).toContain('afirst');

        // The presentation boundary is repaired. Nothing else is touched, and in particular no editing request is made:
        // the way back is this layer noticing the stale projection for itself.
        session.setProjectionPainter((root) => {
            if (root !== null) {
                fixture.container.replaceChildren(root);
            }
        });
        mutateAndCapture(fixture.container);

        // The recovery ran, and both halves of the authorization came back with it: the session's own report and the
        // editability of the root the page is showing. Before the correction the root was attached and painted while the
        // suspension was still in force, so the attribute was never written and the page kept refusing input.
        expect(session.isEditingSuspended()).toBe(false);
        expect(session.isEditing()).toBe(true);
        expect(displayedRoot(fixture.container).getAttribute('contenteditable')).toBe('true');
        expect(fixture.container.querySelectorAll('[contenteditable]').length).toBe(1);

        // The recovered projection is the accepted snapshot, not the mutated DOM and not an obsolete history state.
        expect(pageText(fixture.container)).toContain('afirst');
        expect(pageText(fixture.container)).not.toContain('mutated outside this layer');
        expect(session.exportCanonical().text).toBe(canonical);
        expect(session.historySummary().activation).toBe(activation);
        expect(session.historySummary().fault).toBe('');
        expect(groupKinds(session)).toEqual(['typing']);
    });

    test('the session reports and the displayed DOM agree at both ends of an automatic recovery', () => {
        const fixture = stagedSession();
        const session = fixture.session;

        // The host that owns the Undo/Redo controls sees every occasion, including the two this case is about.
        const seen: HistoryAvailability[] = [];
        session.setHistoryObserver((availability) => {
            seen.push(availability);
        });

        failAtPresentation(fixture.container);
        expect(type(session, 'a').code).toBe('projectionFailed');

        // Suspended: every report says the same thing, and the controls are told so rather than left offering a
        // restoration this session would refuse.
        const suspended = seen[seen.length - 1];
        expect(session.isEditingSuspended()).toBe(true);
        expect(session.isEditing()).toBe(false);
        expect(displayedRoot(fixture.container).hasAttribute('contenteditable')).toBe(false);
        expect(suspended.authorized).toBe(false);
        expect(suspended.undo).toBe(false);
        expect(suspended.reason).toBe('editing is suspended until the projection is recovered');

        session.setProjectionPainter((root) => {
            if (root !== null) {
                fixture.container.replaceChildren(root);
            }
        });
        mutateAndCapture(fixture.container);

        // Recovered: the four reports the directive names agree again, in the authorized direction.
        const recovered = seen[seen.length - 1];
        expect(session.isEditingSuspended()).toBe(false);
        expect(session.isEditing()).toBe(true);
        expect(displayedRoot(fixture.container).getAttribute('contenteditable')).toBe('true');
        expect(recovered.authorized).toBe(true);
        expect(recovered.historyAvailable).toBe(true);
        expect(recovered.undo).toBe(true);
        expect(recovered.reason).toBe('');
        expect(recovered.undoGroups).toBe(1);
        expect(seen.length).toBeGreaterThan(2);
    });

    test('ordinary editing and both restoration directions run on the automatically recovered session', () => {
        const fixture = suspendedAtPresentation();
        const session = fixture.session;

        session.setProjectionPainter((root) => {
            if (root !== null) {
                fixture.container.replaceChildren(root);
            }
        });
        mutateAndCapture(fixture.container);
        expect(session.isEditing()).toBe(true);
        expect(displayedRoot(fixture.container).getAttribute('contenteditable')).toBe('true');

        // A caret inside the recovered projection, then an ordinary keystroke: the recovered generation is one this
        // session can dispatch against, and it presents.
        caretIn(session, fixture.container, 0);
        const typed = type(session, 'b');
        expect(typed.ok).toBe(true);
        expect(typed.status).toBe('applied');
        expect(typed.projectionFailed).toBe(false);
        expect(pageText(fixture.container)).toContain('bafirst');
        expect(displayedRoot(fixture.container).getAttribute('contenteditable')).toBe('true');

        // Undo and redo both run on the recovered session, and each leaves the page and the canonical document agreeing.
        const undone = session.undo();
        expect(undone.ok).toBe(true);
        expect(undone.status).toBe('restored');
        expect(session.exportCanonical().text).toContain('afirst');
        expect(pageText(fixture.container)).toContain('afirst');
        expect(displayedRoot(fixture.container).getAttribute('contenteditable')).toBe('true');
        expect(session.isEditing()).toBe(true);

        const redone = session.redo();
        expect(redone.ok).toBe(true);
        expect(redone.status).toBe('restored');
        expect(session.exportCanonical().text).toContain('bafirst');
        expect(pageText(fixture.container)).toContain('bafirst');
        expect(session.isEditingSuspended()).toBe(false);
        expect(displayedRoot(fixture.container).getAttribute('contenteditable')).toBe('true');
    });

    test('repeated automatic recoveries this layer cannot present leave the session suspended and the page non-editable', () => {
        const fixture = suspendedAtPresentation();
        const session = fixture.session;

        const activation = session.historySummary().activation;
        const canonical = session.exportCanonical().text;
        const retention = session.historySummary().retention;

        // The boundary is still broken, so every automatic recovery this layer attempts is refused at the presentation
        // boundary. Each attempt must re-enter the safe state rather than leave the session lifted behind a projection
        // nobody is showing.
        for (let attempt = 0; attempt < 2; attempt += 1) {
            mutateAndCapture(fixture.container);
            expect(session.isEditingSuspended()).toBe(true);
            expect(session.isEditing()).toBe(false);
            expect(fixture.container.querySelectorAll('[contenteditable]').length).toBe(0);
            expect(displayedRoot(fixture.container).hasAttribute('contenteditable')).toBe(false);
            // The accepted canonical document and the history branches are exactly as the fault left them: a refused
            // recovery re-runs nothing and rewinds nothing.
            expect(session.exportCanonical().text).toBe(canonical);
            expect(session.historySummary().activation).toBe(activation);
            expect(session.historySummary().retention).toEqual(retention);
            expect(session.historySummary().fault).toBe('');
            expect(groupKinds(session)).toEqual(['typing']);
        }

        // The same session, the same driver, a boundary that now works: the recovery completes and the editing host is
        // presented with it.
        session.setProjectionPainter((root) => {
            if (root !== null) {
                fixture.container.replaceChildren(root);
            }
        });
        mutateAndCapture(fixture.container);

        expect(session.isEditingSuspended()).toBe(false);
        expect(session.isEditing()).toBe(true);
        expect(displayedRoot(fixture.container).getAttribute('contenteditable')).toBe('true');
        expect(pageText(fixture.container)).toContain('afirst');
        expect(session.exportCanonical().text).toBe(canonical);
        expect(session.historySummary().activation).toBe(activation);
        expect(session.historyAvailability().undo).toBe(true);
    });

    test('an automatic recovery lifts neither a host-origin suspension nor a read-only session', () => {
        const hostFixture = stagedSession();
        hostFixture.session.suspendEditing('the host withdrew editing for its own reason');
        expect(hostFixture.session.isEditingSuspended()).toBe(true);
        expect(hostFixture.session.isEditing()).toBe(false);
        expect(hostFixture.container.querySelectorAll('[contenteditable]').length).toBe(0);

        // Nothing in this layer's projection is at fault here, so the recovery that runs for itself is not entitled to
        // end the suspension the host asked for.
        mutateAndCapture(hostFixture.container);
        expect(hostFixture.session.isEditingSuspended()).toBe(true);
        expect(hostFixture.session.isEditing()).toBe(false);
        expect(displayedRoot(hostFixture.container).hasAttribute('contenteditable')).toBe(false);
        // The projection was nevertheless rebuilt from the accepted snapshot: the mutation is gone and the document is
        // untouched.
        expect(pageText(hostFixture.container)).toContain('first');
        expect(pageText(hostFixture.container)).not.toContain('mutated outside this layer');
        expect(hostFixture.session.historySummary().fault).toBe('');

        // The host can still end its own suspension, by asking for the editing host itself.
        expect(hostFixture.session.setEditing(true)).toBe(true);
        expect(hostFixture.session.isEditingSuspended()).toBe(false);
        expect(displayedRoot(hostFixture.container).getAttribute('contenteditable')).toBe('true');

        // A session that was never an editing host is not turned into one by a recovery.
        const readOnly = stagedSession(false);
        expect(readOnly.session.isEditing()).toBe(false);
        mutateAndCapture(readOnly.container);
        expect(readOnly.session.isEditing()).toBe(false);
        expect(readOnly.session.isEditingSuspended()).toBe(false);
        expect(readOnly.container.querySelectorAll('[contenteditable]').length).toBe(0);
        expect(pageText(readOnly.container)).toContain('first');
        expect(readOnly.session.historyAvailability().authorized).toBe(false);
        expect(readOnly.session.historyAvailability().reason).toBe('editing is disabled for this session');
    });

    test('the editing attribute is written off-page, so the recovered observer is intact', () => {
        const fixture = suspendedAtPresentation();
        const session = fixture.session;

        session.setProjectionPainter((root) => {
            if (root !== null) {
                fixture.container.replaceChildren(root);
            }
        });
        mutateAndCapture(fixture.container);
        expect(session.isEditing()).toBe(true);

        // The attribute was written on the root before the projection observer was attached to it, so the recovery
        // introduced no unexpected native change of its own: the generation the recovered session dispatches against is
        // still the one the page is showing, and an ordinary edit against it is applied and presented rather than refused
        // as a stale projection.
        caretIn(session, fixture.container, 0);
        const typed = type(session, 'c');
        expect(typed.ok).toBe(true);
        expect(typed.status).toBe('applied');
        expect(typed.projectionFailed).toBe(false);
        expect(typed.code).toBe(null);
        expect(pageText(fixture.container)).toContain('cafirst');
        expect(session.historySummary().fault).toBe('');

        // The observer is watching the recovered root: a change this layer did not dispatch is seen, and the next capture
        // recovers the projection from the accepted snapshot rather than adopting the DOM.
        mutateAndCapture(fixture.container);
        expect(pageText(fixture.container)).toContain('cafirst');
        expect(pageText(fixture.container)).not.toContain('mutated outside this layer');
        expect(session.exportCanonical().text).toContain('cafirst');
        expect(session.historySummary().fault).toBe('');
        expect(session.historyAvailability().undo).toBe(true);
    });
});
