// @vitest-environment jsdom
// WE-M1.4-P.2c (WP2, WP3, WP4, WP5): the canonical selection owner and its keyboard and browser endpoints.
//
// As in the bridge tests, every expected value below is authored independently of the implementation: the DOM paths are
// written from the projection's published node shapes, the UTF-16 offsets are counted by hand, and the canonical logical
// coordinates are the code-point offsets the accepted engine publishes for the same fixture. A round trip is supplementary
// evidence here too, never the sole correctness proof (directive section 3, WP7 item list).
//
// The engine, the renderer and the bridge are the real ones, reached through the same injection the published artifact
// uses, so a caret's legality, a cursor's grapheme step and a selection's direction are the engine's answers rather than
// this module's guesses.
//
// New tests are additive: nothing in this file replaces an inherited assertion.

import { describe, test, expect, afterEach } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, createPosition,
    normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection } from '../../src/index';
import { EditorSession, EngineModule, BridgeAffinity } from '../src/index';
import { SnapshotAddress } from '../../src/traversal/types';

const ENGINE: EngineModule = {
    loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    createPosition, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection,
};

function flowDocument(blocks: object[]): string {
    return JSON.stringify({
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks }],
    });
}

function paragraph(id: string, content: object[]): object {
    return { id, type: 'paragraph', content };
}

function run(text: string, marks?: string[]): object {
    return marks === undefined ? { text } : { text, marks };
}

// One plain run. DOM: root > div > span > "Hello".
const HELLO = flowDocument([paragraph('p1', [run('Hello')])]);

// Two runs, differently formatted. DOM: root > div > [span > "ab", span > "cd"].
const ADJACENT = flowDocument([paragraph('p1', [run('ab', ['bold']), run('cd')])]);

// Two flow containers. DOM: root > div > [span > "first", span > "second"].
const TWO = flowDocument([paragraph('p1', [run('first')]), paragraph('p2', [run('second')])]);

// "A" + U+1F60D + "B": four UTF-16 units, three code points.
const SURROGATE = flowDocument([paragraph('p1', [run('A\ud83d\ude0dB')])]);

// "e" + U+0300 + "x": three units, three code points, two grapheme clusters.
const COMBINING = flowDocument([paragraph('p1', [run('e\u0300x')])]);

// An empty flow block: DOM root > div > span(affordance), with no text content anywhere.
const EMPTY = flowDocument([paragraph('p1', [])]);

// Not a document this layer can accept: used to prove a refused replacement preserves the selection.
const INVALID = flowDocument([{ id: 'p1', type: 'not-a-block-type', content: [] }]);

const live: EditorSession[] = [];
const staged: HTMLElement[] = [];

/** The host's DOM insertion, mirrored exactly: the session never touches the page itself. */
function paint(container: HTMLElement, root: HTMLElement | null): void {
    while (container.firstChild !== null) {
        container.removeChild(container.firstChild);
    }
    if (root !== null) {
        container.appendChild(root);
    }
}

/** A DOM path written by hand: child indices down from the projected root. */
function at(root: Node, path: number[]): Node {
    let current: Node = root;
    for (const index of path) {
        const next: Node | undefined = current.childNodes[index];
        if (next === undefined) {
            throw new Error('the projection has no child at path index ' + index);
        }
        current = next;
    }
    return current;
}

const SECTION0 = [{ container: 'sections', index: 0 }];

/** The paragraph container as the engine addresses it, spelled out by hand. */
function containerOf(session: EditorSession, blockIndex: number): SnapshotAddress {
    const identity = session.summary().snapshotIdentity;
    if (identity === null) {
        throw new Error('the session must hold a document');
    }
    return {
        snapshotId: identity,
        path: [...SECTION0, { container: 'blocks', index: blockIndex }] as SnapshotAddress['path'],
    };
}

/**
 * Open one document through the real session, put its root on the page as the Playground host does, and attach the
 * selection listeners. The root has to be on the page: the bridge refuses coordinates in a projection that is not
 * connected, so a projection that was never painted is not the projection in force.
 */
function stage(documentText: string): { session: EditorSession; container: HTMLElement } {
    const container = document.createElement('div');
    document.body.appendChild(container);
    staged.push(container);

    const session = new EditorSession(ENGINE, null);
    live.push(session);
    session.initialize();
    session.setProjectionPainter((root) => { paint(container, root); });

    const opened = session.open(documentText);
    if (!opened.ok || opened.render === null) {
        throw new Error('the fixture must open: ' + opened.code);
    }
    paint(container, opened.render.root);
    if (!session.attachSelection(document)) {
        throw new Error('the selection listeners must attach');
    }
    return { session, container };
}

/** The browser's own selection, which is what a real click and drag would leave behind. */
function native(): Selection {
    const selection = document.getSelection();
    if (selection === null) {
        throw new Error('the test document exposes no selection');
    }
    return selection;
}

/**
 * Re-project the accepted snapshot and paint the new root into the same container, exactly as a controlled recovery
 * does. The container is the current root's parent, which is the stage's own container.
 */
function rebuild(session: EditorSession): void {
    const current = session.projectedRoot();
    const container = current === null ? null : current.parentElement;
    if (container === null) {
        throw new Error('the projected root must be on the page');
    }
    const outcome = session.render();
    if (outcome === null || !outcome.ok) {
        throw new Error('the projection must rebuild');
    }
    paint(container, outcome.root);
}

/**
 * Re-project without taking the old root off the page, which is the only way a browser can still be holding a
 * selection in a superseded projection's node: a browser that has its selection inside a node that is *removed* moves
 * that selection itself, and this layer never gets to see the dead endpoint. A stale endpoint is therefore a node that
 * is still on the page but belongs to a projection that is no longer in force.
 */
function reprojectAlongside(session: EditorSession): void {
    const retired = session.projectedRoot();
    const container = retired === null ? null : retired.parentElement;
    if (container === null) {
        throw new Error('the projected root must be on the page');
    }
    const outcome = session.render();
    if (outcome === null || !outcome.ok) {
        throw new Error('the projection must rebuild');
    }
    // A re-projection takes the previous root off the page, so put it back: this is the case where the page is
    // momentarily showing two projections, which is how a browser ends up holding a stale endpoint at all.
    if (retired !== null) {
        container.appendChild(retired);
    }
    if (outcome.root === null) {
        throw new Error('the re-projection must produce a root');
    }
    container.appendChild(outcome.root);
}

afterEach(() => {
    for (const session of live.splice(0)) {
        session.dispose();
    }
    for (const container of staged.splice(0)) {
        if (container.isConnected) {
            container.remove();
        }
    }
    native().removeAllRanges();
});

// ------------------------------------------------------------------ WP2 ownership

describe('WE-M1.4-P.2c WP2 canonical selection ownership', () => {
    test('a session with no projection reports no selection and refuses to fabricate one', () => {
        const session = new EditorSession(ENGINE, null);
        live.push(session);
        session.initialize();
        expect(session.attachSelection(document)).toBe(true);

        const summary = session.selectionSummary();
        expect(summary.available).toBe(false);
        expect(summary.retained).toBe(false);
        expect(summary.selectionSnapshotGeneration).toBe(-1);
        expect(summary.snapshotGeneration).toBe(0);
        expect(summary.projectionGeneration).toBe(0);

        const capture = session.selectionCapture();
        expect(capture.ok).toBe(false);
        expect(capture.diagnostic!.code).toBe('projectionStale');
        expect(capture.diagnostic!.operation).toBe('capture');
        expect(capture.diagnostic!.endpoint).toBe('both');
        expect(session.selectionRestore().diagnostic!.code).toBe('selectionStale');
        expect(session.selectionNavigate('ArrowRight', false).diagnostic!.code).toBe('selectionStale');
    });

    test('a captured caret is qualified by the snapshot and projection generations in force', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.collapsed).toBe(true);
        expect(captured.selection!.direction).toBe('collapsed');

        const summary = session.selectionSummary();
        expect(summary.available).toBe(true);
        expect(summary.snapshotGeneration).toBe(session.summary().snapshotGeneration);
        expect(summary.projectionGeneration).toBe(session.summary().projectionGeneration);
        expect(summary.selectionSnapshotGeneration).toBe(summary.snapshotGeneration);
        expect(summary.selectionProjectionGeneration).toBe(summary.projectionGeneration);
        expect(summary.captureStatus).toBe('captured');
        expect(summary.restoreStatus).toBe('none');
    });

    test('a refused replacement preserves the current valid selection', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 1, text, 4);
        expect(session.selectionCapture().ok).toBe(true);
        const before = session.selectionSummary();

        const refused = session.open(INVALID);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('documentRefused');

        const after = session.selectionSummary();
        expect(after.available).toBe(true);
        expect(after.anchorOffset).toBe(before.anchorOffset);
        expect(after.focusOffset).toBe(before.focusOffset);
        expect(after.selectionSnapshotGeneration).toBe(before.selectionSnapshotGeneration);
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
    });

    test('a successful replacement releases the obsolete selection', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 1, text, 4);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionSummary().retained).toBe(true);

        expect(session.open(TWO).ok).toBe(true);

        const summary = session.selectionSummary();
        expect(summary.retained).toBe(false);
        expect(summary.available).toBe(false);
        expect(summary.selectionSnapshotGeneration).toBe(-1);
        expect(summary.captureStatus).toBe('none');
        expect(summary.restoreStatus).toBe('none');
        // The generations moved, and the retained selection was released before the new generation was published, so
        // nothing in the controller can still name the superseded document.
        expect(summary.snapshotGeneration).toBe(2);
    });

    test('a projection rebuild releases the selection captured against the previous projection', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        rebuild(session);

        const summary = session.selectionSummary();
        expect(summary.projectionGeneration).toBe(2);
        expect(summary.retained).toBe(false);
        expect(summary.available).toBe(false);
        // A selection that belongs to a superseded projection cannot be restored even though the snapshot is current.
        expect(session.selectionRestore().diagnostic!.code).toBe('selectionStale');
    });

    test('disposal removes the listeners and the retained selection', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        const before = session.selectionCounters();

        expect(session.dispose()).toBe(true);
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))).toBe(true);
        document.dispatchEvent(new Event('selectionchange'));

        const after = session.selectionCounters();
        expect(after.eventsSeen).toBe(before.eventsSeen);
        expect(after.navigations).toBe(before.navigations);
        expect(after.captures).toBe(before.captures);
        expect(session.selectionSummary().available).toBe(false);
        expect(session.attachSelection(document)).toBe(false);
    });

    test('read-only interaction leaves the canonical bytes unchanged', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        const before = session.exportCanonical().text;

        native().setBaseAndExtent(text, 1, text, 4);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);
        expect(session.selectionNavigate('ArrowRight', false).ok).toBe(true);
        expect(session.selectionNavigate('ArrowLeft', true).ok).toBe(true);
        document.dispatchEvent(new Event('selectionchange'));

        expect(session.exportCanonical().text).toBe(before);
        expect(session.summary().snapshotIdentity).not.toBe(null);
    });
});

// ------------------------------------------------------------------ WP3 capture

describe('WE-M1.4-P.2c WP3 native selection capture', () => {
    test('a click caret inside a run becomes a collapsed canonical selection at the authored offset', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.anchor.container).toEqual(containerOf(session, 0));
        expect(captured.selection!.anchor.offset).toBe(2);
        expect(captured.selection!.focus.offset).toBe(2);
        expect(captured.selection!.collapsed).toBe(true);

        // A capture reads the browser; it never writes to it.
        expect(native().anchorNode).toBe(text);
        expect(native().anchorOffset).toBe(2);
        expect(native().focusOffset).toBe(2);
    });

    test('a forward drag captures forward without normalising the endpoints', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 1, text, 4);

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.direction).toBe('forward');
        expect(captured.selection!.collapsed).toBe(false);
        expect(captured.selection!.anchor.offset).toBe(1);
        expect(captured.selection!.focus.offset).toBe(4);
    });

    test('a backward drag captures backward rather than being reversed', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 4, text, 1);

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.direction).toBe('backward');
        expect(captured.selection!.anchor.offset).toBe(4);
        expect(captured.selection!.focus.offset).toBe(1);
    });

    test('a selection spanning differently formatted runs captures container-relative offsets', () => {
        const { session } = stage(ADJACENT);
        const first = at(session.projectedRoot()!, [0, 0, 0, 0]);
        const second = at(session.projectedRoot()!, [0, 0, 1, 0]);
        native().setBaseAndExtent(first, 1, second, 1);

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        // "ab" then "cd": one run's end is the next run's start, so the second endpoint is container offset 3.
        expect(captured.selection!.anchor.offset).toBe(1);
        expect(captured.selection!.focus.offset).toBe(3);
        expect(captured.selection!.anchor.container).toEqual(containerOf(session, 0));
        expect(captured.selection!.focus.container).toEqual(containerOf(session, 0));
        expect(captured.selection!.direction).toBe('forward');
    });

    test('a selection spanning two flow containers captures both container addresses', () => {
        const { session } = stage(TWO);
        const first = at(session.projectedRoot()!, [0, 0, 0, 0]);
        const second = at(session.projectedRoot()!, [0, 1, 0, 0]);
        native().setBaseAndExtent(first, 2, second, 1);

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.anchor.container).toEqual(containerOf(session, 0));
        expect(captured.selection!.anchor.offset).toBe(2);
        expect(captured.selection!.focus.container).toEqual(containerOf(session, 1));
        expect(captured.selection!.focus.offset).toBe(1);
        expect(captured.selection!.direction).toBe('forward');
    });

    test('a caret in an empty paragraph captures logical offset zero', () => {
        const { session } = stage(EMPTY);
        const affordance = at(session.projectedRoot()!, [0, 0, 0]);
        native().setBaseAndExtent(affordance, 0, affordance, 0);

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.anchor.offset).toBe(0);
        expect(captured.selection!.collapsed).toBe(true);
        expect(captured.selection!.anchor.container).toEqual(containerOf(session, 0));
    });

    test('a caret beside a supplementary character is accepted and its interior is refused', () => {
        const { session } = stage(SURROGATE);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);

        native().setBaseAndExtent(text, 3, text, 3);
        const boundary = session.selectionCapture();
        expect(boundary.ok).toBe(true);
        expect(boundary.selection!.anchor.offset).toBe(2);

        native().setBaseAndExtent(text, 2, text, 2);
        const interior = session.selectionCapture();
        expect(interior.ok).toBe(false);
        expect(interior.diagnostic!.code).toBe('invalidPosition');
        expect(interior.diagnostic!.endpoint).toBe('anchor');
        expect(interior.diagnostic!.boundScale).toBe('utf16-run-relative');
        expect(interior.diagnostic!.lowerBound).toBe(1);
        expect(interior.diagnostic!.upperBound).toBe(3);
        // The refusal is not a partial publication: the caret at offset 2 is still the current selection.
        expect(session.selectionSummary().anchorOffset).toBe(2);
    });

    test('a selection outside the editor is refused as a whole and left to the browser', () => {
        const { session } = stage(HELLO);
        const outside = document.createElement('p');
        outside.textContent = 'outside the editor';
        document.body.appendChild(outside);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);

        native().setBaseAndExtent(outside.firstChild!, 0, text, 1);
        const captured = session.selectionCapture();
        expect(captured.ok).toBe(false);
        expect(captured.diagnostic!.code).toBe('outsideProjection');
        expect(captured.diagnostic!.endpoint).toBe('both');
        expect(session.selectionSummary().available).toBe(false);

        // Native behaviour outside the editor is preserved: this layer neither moved nor cleared the browser's selection.
        expect(native().anchorNode).toBe(outside.firstChild!);
        expect(native().focusNode).toBe(text);

        outside.remove();
    });

    test('an endpoint from a superseded projection is refused without a recovery', () => {
        const { session } = stage(HELLO);
        const retired = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(retired, 2, retired, 2);
        expect(session.selectionCapture().ok).toBe(true);

        reprojectAlongside(session);
        native().setBaseAndExtent(retired, 2, retired, 2);

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(false);
        expect(captured.diagnostic!.code).toBe('staleNode');
        // Re-projecting cannot revive an endpoint the browser is holding in a retired projection, so no recovery is
        // attempted: a second projection would only put another dead set of coordinates on the page.
        expect(session.selectionCounters().recoveries).toBe(0);
    });

    test('a capture with no browser endpoints reports a stale selection rather than a caret at zero', () => {
        const { session } = stage(HELLO);
        native().removeAllRanges();

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(false);
        expect(captured.diagnostic!.code).toBe('selectionStale');
        expect(session.selectionSummary().available).toBe(false);
        expect(session.selectionSummary().captureStatus).toBe('refused');
    });

    test('the affinity policy names the boundary the browser used instead of relocating it', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);

        // Offset 0 has no upstream meaning and offset 5 has no downstream meaning; the policy names the same boundary
        // with the only affinity that is legal for it, and an interior boundary takes the browser's own intent.
        const cases: [number, number, string, string][] = [
            [0, 0, 'downstream', 'a caret at the container start'],
            [5, 5, 'upstream', 'a caret at the container end'],
            [1, 4, 'downstream', 'a forward drag'],
            [4, 1, 'upstream', 'a backward drag'],
        ];
        for (const [anchorOffset, focusOffset, expected, label] of cases) {
            native().setBaseAndExtent(text, anchorOffset, text, focusOffset);
            const captured = session.selectionCapture();
            if (!captured.ok) {
                throw new Error(label + ' must capture: ' + captured.diagnostic!.code + ' ' + captured.diagnostic!.reason);
            }
            expect(captured.selection!.anchor.affinity).toBe(expected);
        }
    });

    test('an affinity this layer does not define is refused rather than defaulted', () => {
        const { session } = stage(HELLO);
        // The cast is the point of the test: the vocabulary is compile-time only, so a host that sends a spelling from
        // somewhere else must still be refused at runtime rather than quietly treated as a default.
        const refused = session.mapLogicalPosition(containerOf(session, 0), 2, 'sideways' as BridgeAffinity);
        if (refused.ok) {
            throw new Error('an undefined affinity must never be resolved');
        }
        expect(refused.code).toBe('invalidPosition');
    });
});

// ------------------------------------------------------------------ WP4 restoration

describe('WE-M1.4-P.2c WP4 native selection restoration', () => {
    test('a captured caret restores to the projection in force', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        native().removeAllRanges();
        const restored = session.selectionRestore();
        expect(restored.ok).toBe(true);
        expect(native().anchorNode).toBe(text);
        expect(native().anchorOffset).toBe(2);
        expect(native().isCollapsed).toBe(true);
        expect(session.selectionSummary().restoreStatus).toBe('restored');
    });

    test('restoration preserves a backward selection', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 4, text, 1);
        expect(session.selectionCapture().ok).toBe(true);

        native().removeAllRanges();
        expect(session.selectionRestore().ok).toBe(true);
        expect(native().anchorNode).toBe(text);
        expect(native().anchorOffset).toBe(4);
        expect(native().focusOffset).toBe(1);
        expect(native().isCollapsed).toBe(false);
    });

    test('restoration does not require the DOM node the capture used', () => {
        const { session } = stage(EMPTY);
        const paragraphElement = at(session.projectedRoot()!, [0, 0]);
        const affordance = at(session.projectedRoot()!, [0, 0, 0]);

        // The browser put the caret on the container element; the projection's own caret affordance is an equivalent
        // representation of the same logical position, and that is what restoration writes.
        native().setBaseAndExtent(paragraphElement, 0, paragraphElement, 0);
        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.anchor.offset).toBe(0);

        native().removeAllRanges();
        expect(session.selectionRestore().ok).toBe(true);
        expect(native().anchorNode).toBe(affordance);
        expect(native().anchorNode).not.toBe(paragraphElement);
    });

    test('a restoration with no current selection leaves the browser selection alone', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 3, text, 3);

        const refused = session.selectionRestore();
        expect(refused.ok).toBe(false);
        expect(refused.diagnostic!.code).toBe('selectionStale');
        expect(refused.diagnostic!.operation).toBe('restore');
        expect(native().anchorOffset).toBe(3);
    });

    test('the controller\'s own write is attributed to it and not recaptured', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);
        const before = session.selectionCounters();

        document.dispatchEvent(new Event('selectionchange'));

        const after = session.selectionCounters();
        expect(after.eventsSeen).toBe(before.eventsSeen + 1);
        expect(after.selfEvents).toBe(before.selfEvents + 1);
        expect(after.captures).toBe(before.captures);
        expect(after.externalEvents).toBe(before.externalEvents);
        expect(after.recoveries).toBe(0);
    });

    test('a second delivery of the same event is treated as browser-authored', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);
        const before = session.selectionCounters();

        document.dispatchEvent(new Event('selectionchange'));
        document.dispatchEvent(new Event('selectionchange'));

        const after = session.selectionCounters();
        // The token is single-use, so a repeat delivery is not silently swallowed: it is re-read from the live DOM,
        // which is the conservative answer and still cannot recurse.
        expect(after.selfEvents).toBe(before.selfEvents + 1);
        expect(after.externalEvents).toBe(before.externalEvents + 1);
        expect(after.captures).toBe(before.captures + 1);
        expect(after.recoveries).toBe(0);
    });

    test('a delayed event from a superseded projection is counted and not acted on', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);
        const before = session.selectionCounters();

        rebuild(session);
        document.dispatchEvent(new Event('selectionchange'));

        const after = session.selectionCounters();
        expect(after.staleSelfEvents).toBe(before.staleSelfEvents + 1);
        expect(after.captures).toBe(before.captures);
        expect(after.externalEvents).toBe(before.externalEvents);
        expect(after.recoveries).toBe(0);

        // And the token is consumed: a later event is classified normally rather than attributed to the old write.
        document.dispatchEvent(new Event('selectionchange'));
        expect(session.selectionCounters().staleSelfEvents).toBe(after.staleSelfEvents);
    });

    test('an ordinary browser selection change captures without recovering the projection', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        const before = session.selectionCounters();

        native().setBaseAndExtent(text, 1, text, 3);
        document.dispatchEvent(new Event('selectionchange'));

        const after = session.selectionCounters();
        expect(after.externalEvents).toBe(before.externalEvents + 1);
        expect(after.captures).toBe(before.captures + 1);
        expect(after.recoveries).toBe(0);
        expect(session.selectionSummary().available).toBe(true);
        expect(session.selectionSummary().projectionGeneration).toBe(session.summary().projectionGeneration);
    });
});

// ------------------------------------------------------------------ WP5 navigation

describe('WE-M1.4-P.2c WP5 keyboard caret navigation', () => {
    test('ArrowRight from a caret moves one grapheme and writes the native caret', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        const moved = session.selectionNavigate('ArrowRight', false);
        expect(moved.ok).toBe(true);
        expect(moved.selection!.anchor.offset).toBe(3);
        expect(moved.selection!.focus.offset).toBe(3);
        expect(moved.selection!.collapsed).toBe(true);
        expect(native().anchorNode).toBe(text);
        expect(native().anchorOffset).toBe(3);
    });

    test('Shift plus ArrowLeft extends a caret backward', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 3, text, 3);
        expect(session.selectionCapture().ok).toBe(true);

        const extended = session.selectionNavigate('ArrowLeft', true);
        expect(extended.ok).toBe(true);
        expect(extended.selection!.anchor.offset).toBe(3);
        expect(extended.selection!.focus.offset).toBe(2);
        expect(extended.selection!.direction).toBe('backward');
        expect(extended.selection!.collapsed).toBe(false);
        expect(native().anchorOffset).toBe(3);
        expect(native().focusOffset).toBe(2);
    });

    test('a noncollapsed selection collapses deterministically before moving', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);

        native().setBaseAndExtent(text, 1, text, 4);
        expect(session.selectionCapture().ok).toBe(true);
        const forward = session.selectionNavigate('ArrowRight', false);
        expect(forward.ok).toBe(true);
        // The caret goes to the ordered end, then one unit forward: 4 then 5.
        expect(forward.selection!.collapsed).toBe(true);
        expect(forward.selection!.anchor.offset).toBe(5);

        native().setBaseAndExtent(text, 1, text, 4);
        expect(session.selectionCapture().ok).toBe(true);
        const backward = session.selectionNavigate('ArrowLeft', false);
        expect(backward.ok).toBe(true);
        expect(backward.selection!.anchor.offset).toBe(0);
    });

    test('movement is grapheme-safe across supplementary characters and combining marks', () => {
        const { session } = stage(SURROGATE);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 1, text, 1);
        expect(session.selectionCapture().ok).toBe(true);

        const overEmoji = session.selectionNavigate('ArrowRight', false);
        expect(overEmoji.ok).toBe(true);
        // "A" then U+1F60D: one step lands after the whole cluster, at code point 2, never inside the pair.
        expect(overEmoji.selection!.anchor.offset).toBe(2);

        const combining = stage(COMBINING);
        const marked = at(combining.session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(marked, 0, marked, 0);
        expect(combining.session.selectionCapture().ok).toBe(true);
        const overCluster = combining.session.selectionNavigate('ArrowRight', false);
        expect(overCluster.ok).toBe(true);
        // "e" + U+0300 is one cluster, so the caret jumps both units to code point 2.
        expect(overCluster.selection!.anchor.offset).toBe(2);
    });

    test('a move off the document is refused and leaves both selections untouched', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 0, text, 0);
        expect(session.selectionCapture().ok).toBe(true);

        const refused = session.selectionNavigate('ArrowLeft', false);
        expect(refused.ok).toBe(false);
        expect(refused.diagnostic!.code).toBe('positionUnmappable');
        expect(refused.diagnostic!.endpoint).toBe('focus');
        expect(refused.diagnostic!.reason).toContain('selection.cursorBoundary');

        expect(session.selectionSummary().anchorOffset).toBe(0);
        expect(native().anchorOffset).toBe(0);
        expect(session.selectionCounters().navigations).toBe(0);
        expect(session.selectionCounters().navigationRefusals).toBe(1);
    });

    test('unsupported keys are refused and left to the browser', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        for (const key of ['ArrowUp', 'ArrowDown', 'Home', 'End']) {
            const refused = session.selectionNavigate(key, false);
            expect(refused.ok).toBe(false);
            expect(refused.diagnostic!.code).toBe('navigationUnsupported');
        }

        // A real keydown is cancelable, so these dispatches report whether this layer called preventDefault. The page
        // keeps its native behaviour for a key this milestone has not established...
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }))).toBe(true);
        // ...and it does not for a key this layer owns, whether the navigation lands or is refused.
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }))).toBe(false);
        expect(session.selectionSummary().code).toBe(null);
    });

    test('a keydown for an unrelated key is ignored', () => {
        const { session } = stage(HELLO);
        const before = session.selectionCounters();
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', cancelable: true }))).toBe(true);
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))).toBe(true);
        const after = session.selectionCounters();
        expect(after.navigations).toBe(before.navigations);
        expect(after.navigationRefusals).toBe(before.navigationRefusals);
    });

    test('a key press with no current selection is honoured only inside the editor', () => {
        const { session } = stage(HELLO);
        native().removeAllRanges();
        const refused = session.selectionNavigate('ArrowRight', false);
        expect(refused.ok).toBe(false);
        expect(refused.diagnostic!.code).toBe('selectionStale');
        expect(session.selectionSummary().available).toBe(false);
    });
});

// ------------------------------------------------------------------ WP1/WP2 integrity

describe('WE-M1.4-P.2c WP1 projection integrity through interaction', () => {
    test('an unexpected DOM mutation causes one controlled recovery that preserves the snapshot', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        const before = session.exportCanonical().text;

        // The page changed in a way this layer did not author.
        text.nodeValue = 'Hello!';

        const captured = session.selectionCapture();
        expect(captured.ok).toBe(false);
        // One recovery, then an honest report. The recovery replaced the projection, and a browser whose selection sat
        // inside the removed nodes moves that selection itself, so what is left is an endpoint outside the editor. This
        // layer never imports the mutated DOM and never invents a caret to cover the fact up.
        expect(session.selectionCounters().recoveries).toBe(1);
        expect(captured.diagnostic!.code).toBe('outsideProjection');
        expect(captured.diagnostic!.endpoint).toBe('both');

        // The accepted snapshot is preserved and the mutated DOM was never imported into it.
        expect(session.exportCanonical().text).toBe(before);
        // The projection itself was repaired, so a canonical coordinate resolves again.
        const coordinate = session.mapLogicalPosition(containerOf(session, 0), 2, 'downstream');
        if (!coordinate.ok) {
            throw new Error('a recovered projection must address coordinates: ' + coordinate.code + ' ' + coordinate.reason);
        }
        expect(coordinate.node!.nodeValue).toBe('Hello');
    });

    test('repeated interaction retains no state beyond bounded scalars', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 1, text, 4);
        const before = session.exportCanonical().text;

        let first: string | null = null;
        for (let index = 0; index < 20; index += 1) {
            expect(session.selectionCapture().ok).toBe(true);
            expect(session.selectionRestore().ok).toBe(true);
            const summary = session.selectionSummary();
            for (const [key, value] of Object.entries(summary)) {
                // The only structured fields are the two container addresses and the counters. Neither grows, and
                // neither is a DOM node, a snapshot, an internal index or an engine handle: the host spells the
                // container out as text before anything crosses an interop boundary (WP6).
                if (key === 'anchorContainer' || key === 'focusContainer' || key === 'counters') {
                    continue;
                }
                expect(value === null || typeof value !== 'object').toBe(true);
            }
            const shape = Object.keys(summary).join(',');
            if (first === null) {
                first = shape;
            } else {
                expect(shape).toBe(first);
            }
        }

        const counters = session.selectionCounters();
        expect(counters.captures).toBe(20);
        expect(counters.restores).toBe(20);
        expect(counters.recoveries).toBe(0);
        expect(Object.keys(counters).length).toBe(11);
        // Read-only interaction: the canonical bytes never moved.
        expect(session.exportCanonical().text).toBe(before);
    });
});
