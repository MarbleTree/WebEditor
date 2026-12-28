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
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule, BridgeAffinity, InteractionOutcome } from '../src/index';
import { SnapshotAddress } from '../../src/traversal/types';

const ENGINE: EngineModule = {
    loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory,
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
function stage(documentText: string, allowances?: Record<string, number>): { session: EditorSession; container: HTMLElement } {
    const container = document.createElement('div');
    document.body.appendChild(container);
    staged.push(container);

    const session = new EditorSession(ENGINE, allowances ?? null);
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

/**
 * Run one controller operation while the browser itself refuses the selection write. The own property shadows the
 * prototype method only for the duration of the call, so the injection cannot leak into a later assertion; this is the
 * R1-04 case where `setBaseAndExtent` throws after both endpoints were validated.
 */
function withRejectedWrite(operation: () => InteractionOutcome): InteractionOutcome {
    const selection = native();
    (selection as unknown as { setBaseAndExtent: () => never }).setBaseAndExtent = () => {
        throw new DOMException('the browser rejected the endpoints', 'IndexSizeError');
    };
    try {
        return operation();
    } finally {
        delete (selection as unknown as { setBaseAndExtent: unknown }).setBaseAndExtent;
    }
}

/**
 * R1-FINAL (F-P42a-05): a hand-authored caret-box model, installed only by the cases that ask whether two caret
 * boundaries sit on the same visual line. The readback asks the navigation layer for the box of each caret, and jsdom
 * reports none - its `Range` has no `getClientRects` at all - so without this the question could only ever come back
 * unanswered. `cells` says which line each character of the fixture sits on, which is the only fact the paired cases
 * below differ in. The query counter is independent of the production layer's, which is what lets a declined charge be
 * shown not to have been performed.
 */
const CHAR_W = 10;
const LINE_H = 20;
let caretCells: Map<Text, { x: number; y: number }[]> | null = null;
let measuredGeometry = 0;
let originalRects: PropertyDescriptor | undefined;

function rectOf(left: number, top: number, right: number, bottom: number): DOMRect {
    return {
        x: left, y: top, left, top, right, bottom,
        width: right - left, height: bottom - top,
    } as DOMRect;
}

function layOut(cells: Map<Text, { x: number; y: number }[]>): void {
    caretCells = cells;
    measuredGeometry = 0;
    originalRects = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', {
        configurable: true,
        value: function getClientRects(this: Range): DOMRect[] {
            measuredGeometry += 1;
            if (!this.collapsed || this.startContainer.nodeType !== 3 || caretCells === null) {
                return [];
            }
            const placed = caretCells.get(this.startContainer as Text);
            if (placed === undefined || placed.length === 0) {
                return [];
            }
            const at = this.startOffset >= placed.length
                ? { x: placed[placed.length - 1].x + CHAR_W, y: placed[placed.length - 1].y }
                : placed[this.startOffset];
            const rects: DOMRect[] = [rectOf(at.x, at.y, at.x, at.y + LINE_H)];
            // A caret sitting on a soft wrap is two boxes in a real browser: the trailing edge of the line above and
            // the leading edge of the line below. The model reports both, so the production layer's affinity-matched
            // choice of one of them is observable rather than assumed.
            if (this.startOffset > 0 && this.startOffset < placed.length
                && placed[this.startOffset].y !== placed[this.startOffset - 1].y) {
                const above = placed[this.startOffset - 1];
                rects.unshift(rectOf(above.x + CHAR_W, above.y, above.x + CHAR_W, above.y + LINE_H));
            }
            return rects;
        },
    });
}

function removeLayout(): void {
    caretCells = null;
    if (originalRects !== undefined) {
        Object.defineProperty(Range.prototype, 'getClientRects', originalRects);
    } else {
        // jsdom has no caret-box API to restore, and leaving the patch behind would silently give every later test in
        // this file a layout it never asked for.
        delete (Range.prototype as unknown as { getClientRects?: unknown }).getClientRects;
    }
    originalRects = undefined;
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
    removeLayout();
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
        // Inherited assertion, updated (R1-03): a native endpoint the bridge cannot map invalidates the active selection
        // rather than leaving the previous caret active. The refusal published no partial selection, and no unmappable
        // selection is retained as active state.
        expect(session.selectionSummary().available).toBe(false);
        expect(session.selectionSummary().anchorOffset).toBe(0);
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
        // with the only affinity that is legal for it. R1-05: an interior endpoint takes the downstream default, and affinity
        // is never derived from the selection's direction, so a backward drag's interior anchor is downstream too.
        const cases: [number, number, string, string][] = [
            [0, 0, 'downstream', 'a caret at the container start'],
            [5, 5, 'upstream', 'a caret at the container end'],
            [1, 4, 'downstream', 'a forward drag'],
            [4, 1, 'downstream', 'a backward drag'],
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
        // Inherited assertion, updated (R1-04): the stale token is discarded, which releases the retired projection's
        // references, and the current native selection is then evaluated. The event is still never treated as a write of
        // this generation, so nothing restores or recovers.
        expect(after.staleSelfEvents).toBe(before.staleSelfEvents + 1);
        // The evaluation the stale token is followed by is a capture of the browser's current selection, and the browser is
        // still holding an endpoint in the retired projection, so that capture is refused rather than published.
        expect(after.captures).toBe(before.captures);
        expect(after.captureRefusals).toBe(before.captureRefusals + 1);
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
        // Inherited assertion, updated (R1-05): Right collapses a noncollapsed selection onto its ordered end and stops
        // there; it does not move an additional grapheme after collapsing.
        expect(forward.selection!.collapsed).toBe(true);
        expect(forward.selection!.anchor.offset).toBe(4);

        native().setBaseAndExtent(text, 1, text, 4);
        expect(session.selectionCapture().ok).toBe(true);
        const backward = session.selectionNavigate('ArrowLeft', false);
        expect(backward.ok).toBe(true);
        expect(backward.selection!.anchor.offset).toBe(1);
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

        // P.4.2a supersedes this assertion for ArrowUp/ArrowDown/Home/End: they are authorized navigation intents now, so
        // the probe answers them instead of declaring them unsupported. The keys with no destination mechanism at all are
        // kept here, unchanged, because that is what the assertion is about: a key whose movement semantics no milestone
        // has established.
        for (const key of ['PageUp', 'PageDown']) {
            const refused = session.selectionNavigate(key, false);
            expect(refused.ok).toBe(false);
            expect(refused.diagnostic!.code).toBe('navigationUnsupported');
        }

        // The newly authorized intents are refused here for a different, typed reason. This synthetic host exposes no
        // layout geometry at all, so the navigator cannot prove a visual-line destination and says so rather than
        // inventing one (directive §2.1: no fabricated canonical coordinates).
        for (const key of ['ArrowUp', 'ArrowDown', 'Home', 'End']) {
            const refused = session.selectionNavigate(key, false);
            expect(refused.ok).toBe(false);
            expect(refused.diagnostic!.code).toBe('navigationCapabilityUnavailable');
            expect(refused.navigationStatus).toBe('refused');
        }
        expect(session.selectionSummary().anchorOffset).toBe(2);
        expect(native().anchorOffset).toBe(2);

        // A real keydown is cancelable, so these dispatches report whether this layer called preventDefault. The page
        // keeps its native behaviour for a key this milestone has not established...
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }))).toBe(true);
        // ...and it does not for a key this layer owns, whether the navigation lands or is refused.
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }))).toBe(false);
        expect(session.selectionSummary().code).toBe(null);
    });

    // P.3 F-P3-02 supersedes the previous paragraph for one period only: while the projection is a controlled editing
    // host, an unsupported navigation key is owned, cancelled and diagnosed rather than left to the browser. The
    // inherited assertion above is kept because it stages a read-only projection, which is not the editing context.
    test('an unsupported navigation key is owned and cancelled inside the editing context', () => {
        const { session } = stage(HELLO);
        const before = session.exportCanonical().text;
        expect(session.setEditing(true)).toBe(true);
        expect(session.attachEditing(document)).toBe(true);
        // The projection itself is the editing host, and it is the only thing that became editable.
        expect(session.projectedRoot()!.getAttribute('contenteditable')).toBe('true');

        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        for (const key of ['PageUp', 'PageDown']) {
            // Cancelled rather than ignored: letting the browser move a caret this layer owns is the desync F-P3-02
            // refuses, and no visual-line or page-boundary approximation is introduced in its place. Page Up/Down stays
            // unauthorized under P.4.2a (directive §17), so this is the same posture the assertion has always described.
            expect(document.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))).toBe(false);
        }

        expect(session.selectionCounters().unsupportedNavigation).toBe(2);
        expect(session.selectionSummary().code).toBe('navigationUnsupported');

        // P.4.2a: the keys this milestone gives destinations to are cancelled on exactly the same ownership grounds -
        // the editing context keeps its native behaviour out of a caret it owns - but they are answered rather than
        // declared unsupported. This synthetic host exposes no layout geometry, so the navigator proves no destination
        // and returns a typed capability refusal; the refusal is counted separately from an unsupported-navigation
        // cancellation, which is the distinction directive §10 asks the diagnostics to preserve.
        for (const key of ['ArrowUp', 'ArrowDown', 'Home', 'End']) {
            expect(document.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))).toBe(false);
        }

        expect(session.selectionCounters().unsupportedNavigation).toBe(2);
        expect(session.selectionCounters().navigationRefusals).toBe(4);
        expect(session.selectionSummary().code).toBe('navigationCapabilityUnavailable');
        // Neither caret moved, and the document did not change.
        expect(session.selectionSummary().anchorOffset).toBe(2);
        expect(native().anchorOffset).toBe(2);
        expect(session.exportCanonical().text).toBe(before);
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
        // P.3 adds two bounded scalars to this record (ownershipRefusals, unsupportedNavigation), so the pinned shape
        // count moves 11 -> 13. Both are plain counters: neither retains a node, a snapshot, an index or a handle, so
        // the property this test exists to protect - that repeated interaction retains nothing but scalars - is unchanged.
        // P.4.2a adds one bounded scalar to the inventory: `navigationNoChanges`, the count of navigation keypresses that
        // reached a deterministic document-boundary no-change result (directive §6.3) instead of moving or refusing.
        // WE-M1.4-P.4.2a-R1 adds three more for the native publication path (F-P42a-05): `nativeWrites`, `nativeReadbacks`
        // and `readbackMismatches`. R1-FINAL adds two more for the visual-line readback comparison: `readbackLineChecks`
        // and `readbackGeometryQueries`. All five are plain counters, so the property this test exists to protect - that
        // repeated interaction retains nothing but scalars - is unchanged; only the pinned shape count moves 14 -> 19.
        // WE-M1.4-P.4.2b adds one more, `compositionSuppressed`: the events this controller declined to act on because a
        // composition session owned the caret. It is a plain counter and holds no text, node or event, so the protected
        // property is again unchanged and only the count moves 19 -> 20. Read-only interaction never composes, so it is
        // 0 here exactly as every other interaction-only counter is.
        expect(Object.keys(counters).length).toBe(20);
        expect(counters.compositionSuppressed).toBe(0);
        expect(counters.ownershipRefusals).toBe(0);
        expect(counters.unsupportedNavigation).toBe(0);
        // Read-only interaction: the canonical bytes never moved.
        expect(session.exportCanonical().text).toBe(before);
    });
});

// ------------------------------------------------------------------ R1 interaction foundation corrections

describe('WE-M1.4-P.2c-R1 selection ownership, event ownership and affinity corrections', () => {
    // ------------------------------------------------------------- R1-03 ownership

    test('a refused navigation clears a selection whose native representation no longer matches', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 0, text, 0);
        expect(session.selectionCapture().ok).toBe(true);

        // The browser moved its own caret; no event is dispatched, so the controller has not re-read it and still holds
        // the caret at offset 0.
        native().setBaseAndExtent(text, 2, text, 2);

        const refused = session.selectionNavigate('ArrowLeft', false);
        expect(refused.ok).toBe(false);
        expect(refused.diagnostic!.code).toBe('positionUnmappable');
        // R1-03: the previous selection survives a refused navigation only while its native representation and generation
        // remain valid. The browser is no longer showing it, so it is cleared rather than published as active state.
        expect(session.selectionSummary().available).toBe(false);
        expect(session.selectionSummary().retained).toBe(false);
        expect(session.selectionCounters().navigations).toBe(0);
        expect(session.selectionCounters().navigationRefusals).toBe(1);
    });

    test('a controlled recovery revalidates the selection instead of carrying it over', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        const canonical = session.exportCanonical().text;

        text.nodeValue = 'Hello!';
        const refused = session.selectionCapture();
        expect(refused.ok).toBe(false);
        expect(session.selectionCounters().recoveries).toBe(1);
        // The retained selection was revalidated against the recovered projection, and the browser is no longer holding
        // it there, so what is published is that no selection is available - not the retired projection's caret.
        expect(session.selectionSummary().available).toBe(false);
        expect(session.exportCanonical().text).toBe(canonical);

        // The same logical coordinate is addressable again, and the selection is re-established from the browser's current
        // state rather than from anything this layer kept.
        const recovered = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(recovered, 2, recovered, 2);
        const recaptured = session.selectionCapture();
        expect(recaptured.ok).toBe(true);
        expect(recaptured.selection!.anchor.offset).toBe(2);
        expect(recaptured.selection!.projectionGeneration).toBe(session.summary().projectionGeneration);
    });

    // ------------------------------------------------------------- R1-04 event ownership

    test('a mismatching token is cleared before the external selection is reconciled', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);
        const before = session.selectionCounters();

        // The browser moved the caret somewhere else, so the token this controller wrote does not describe what the page
        // now shows.
        native().setBaseAndExtent(text, 3, text, 3);
        document.dispatchEvent(new Event('selectionchange'));

        const after = session.selectionCounters();
        expect(after.selfEvents).toBe(before.selfEvents);
        expect(after.externalEvents).toBe(before.externalEvents + 1);
        expect(after.captures).toBe(before.captures + 1);
        expect(after.recoveries).toBe(0);
        expect(session.selectionSummary().anchorOffset).toBe(3);

        // The token was released rather than left behind: the next event is classified on its own merits.
        document.dispatchEvent(new Event('selectionchange'));
        expect(session.selectionCounters().externalEvents).toBe(after.externalEvents + 1);
    });

    test('a rejected restoration keeps the previous selection only while it is still valid', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);
        const before = session.selectionCounters();

        const refused = withRejectedWrite(() => session.selectionRestore());

        expect(refused.ok).toBe(false);
        // The resulting native selection was verified before any canonical state was published: the write never landed,
        // and the previous selection is still exactly what the browser is showing, so it is retained.
        expect(refused.diagnostic!.code).toBe('positionUnmappable');
        expect(refused.diagnostic!.reason).toContain('retained');
        expect(session.selectionSummary().available).toBe(true);
        expect(session.selectionSummary().anchorOffset).toBe(2);
        expect(native().anchorOffset).toBe(2);
        expect(session.selectionCounters().restores).toBe(before.restores);
        expect(session.selectionCounters().restoreRefusals).toBe(before.restoreRefusals + 1);
    });

    test('a rejected restoration with nothing valid left publishes selection unavailable', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);

        // The browser has since moved the caret, so the previous selection is no longer what the page shows.
        native().setBaseAndExtent(text, 3, text, 3);

        const refused = withRejectedWrite(() => session.selectionRestore());

        expect(refused.ok).toBe(false);
        expect(refused.diagnostic!.code).toBe('selectionStale');
        expect(refused.diagnostic!.operation).toBe('restore');
        expect(refused.diagnostic!.reason).toContain('selection unavailable');
        expect(session.selectionSummary().available).toBe(false);
        expect(session.selectionSummary().retained).toBe(false);
        // No fabricated selection was published, and the browser was left with the caret it already had.
        expect(native().anchorOffset).toBe(3);
    });

    test('duplicated and coalesced self events stay harmless', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);
        const canonical = session.exportCanonical().text;
        const before = session.selectionCounters();

        // A browser may deliver one, several or none of the events its own write caused, and may deliver them late.
        for (let index = 0; index < 5; index += 1) {
            document.dispatchEvent(new Event('selectionchange'));
        }

        const after = session.selectionCounters();
        expect(after.selfEvents).toBe(before.selfEvents + 1);
        // The rest are re-read from the live DOM. Re-reading the same caret is idempotent: it cannot restore, recover
        // or move anything, so a burst of events costs no growth in retained state.
        expect(after.recoveries).toBe(0);
        expect(after.restores).toBe(before.restores);
        expect(after.captures).toBe(before.captures + 4);
        expect(session.selectionSummary().anchorOffset).toBe(2);
        expect(session.selectionSummary().focusOffset).toBe(2);
        expect(native().anchorOffset).toBe(2);
        expect(session.exportCanonical().text).toBe(canonical);
    });

    // ------------------------------------------------------------- R1-05 affinity and keyboard

    test('equivalent native representations give one canonical position and affinity', () => {
        const { session } = stage(HELLO);
        const root = session.projectedRoot()!;
        const paragraphElement = at(root, [0, 0]);
        const runElement = at(root, [0, 0, 0]);
        const text = at(root, [0, 0, 0, 0]);

        // The same caret at the end of the only run, spelled three ways the browser may spell it, and the same caret at
        // the start of the paragraph spelled two ways. R1-05: affinity comes from the boundary, never from the gesture.
        const cases: [Node, number, Node, number, number, string][] = [
            [text, 5, runElement, 1, 5, 'upstream'],
            [text, 5, paragraphElement, 1, 5, 'upstream'],
            [text, 0, paragraphElement, 0, 0, 'downstream'],
            [text, 0, runElement, 0, 0, 'downstream'],
        ];
        for (const [first, firstOffset, second, secondOffset, offset, affinity] of cases) {
            native().setBaseAndExtent(first, firstOffset, first, firstOffset);
            const byText = session.selectionCapture();
            if (!byText.ok) {
                throw new Error('a text-node caret must capture: ' + byText.diagnostic!.code + ' ' + byText.diagnostic!.reason);
            }
            native().setBaseAndExtent(second, secondOffset, second, secondOffset);
            const byElement = session.selectionCapture();
            if (!byElement.ok) {
                throw new Error('an element-boundary caret must capture: ' + byElement.diagnostic!.code + ' '
                    + byElement.diagnostic!.reason);
            }
            for (const captured of [byText, byElement]) {
                expect(captured.selection!.anchor.offset).toBe(offset);
                expect(captured.selection!.anchor.affinity).toBe(affinity);
            }
        }
    });

    test('Shift plus ArrowRight moves the focus endpoint and keeps the anchor', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 1, text, 3);
        expect(session.selectionCapture().ok).toBe(true);

        const extended = session.selectionNavigate('ArrowRight', true);
        expect(extended.ok).toBe(true);
        expect(extended.selection!.anchor.offset).toBe(1);
        expect(extended.selection!.focus.offset).toBe(4);
        expect(extended.selection!.direction).toBe('forward');
        expect(extended.selection!.collapsed).toBe(false);
        expect(native().anchorOffset).toBe(1);
        expect(native().focusOffset).toBe(4);

        const reduced = session.selectionNavigate('ArrowLeft', true);
        expect(reduced.ok).toBe(true);
        expect(reduced.selection!.anchor.offset).toBe(1);
        expect(reduced.selection!.focus.offset).toBe(3);
        expect(native().focusOffset).toBe(3);
    });

    test('a key press is not intercepted while the caret belongs to something else', () => {
        const { session } = stage(HELLO);
        const outside = document.createElement('p');
        outside.textContent = 'elsewhere on the page';
        document.body.appendChild(outside);
        native().setBaseAndExtent(outside.firstChild!, 0, outside.firstChild!, 0);
        const before = session.selectionCounters();

        // R1-05: editor ownership is verified before a keyboard event is intercepted. The page keeps its own behaviour,
        // so the dispatch is not cancelled and no navigation is attempted.
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }))).toBe(true);
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }))).toBe(true);

        const after = session.selectionCounters();
        expect(after.navigations).toBe(before.navigations);
        expect(after.navigationRefusals).toBe(before.navigationRefusals);
        expect(session.selectionSummary().available).toBe(false);
        expect(native().anchorNode).toBe(outside.firstChild!);
        outside.remove();
    });
});

// ------------------------------------------------------------------ WE-M1.4-P.4.2a-R1 WP4 native publication verification

describe('WE-M1.4-P.4.2a-R1 WP4: native selection restoration and publication (F-P42a-05)', () => {
    /**
     * Run one controller operation with the browser's own `setBaseAndExtent` replaced. This is the only deterministic way
     * to observe the three things a real browser can do with a write whose endpoints were already validated: throw, silently
     * do nothing, or establish endpoints other than the ones it was given. `apply` reaches the real method through the
     * prototype so a shadow can still perform a genuine write, and the own property is removed again in `finally`, so the
     * injection cannot leak into a later assertion - the technique the inherited R1-04 tests already use for a throwing
     * write.
     */
    function withShadowedWrite(write: (selection: Selection,
        apply: (anchorNode: Node, anchorOffset: number, focusNode: Node, focusOffset: number) => void) => void,
        operation: () => InteractionOutcome): InteractionOutcome {
        const selection = native();
        const real = (selection as unknown as {
            setBaseAndExtent: (anchorNode: Node, anchorOffset: number, focusNode: Node, focusOffset: number) => void;
        }).setBaseAndExtent;
        const apply = (anchorNode: Node, anchorOffset: number, focusNode: Node, focusOffset: number): void => {
            real.call(selection, anchorNode, anchorOffset, focusNode, focusOffset);
        };
        (selection as unknown as { setBaseAndExtent: unknown }).setBaseAndExtent =
            () => { write(selection, apply); };
        try {
            return operation();
        } finally {
            delete (selection as unknown as { setBaseAndExtent: unknown }).setBaseAndExtent;
        }
    }

    /** The three things a publication must never do, measured before and after it. */
    function untouched(session: EditorSession): { bytes: string; dom: string; projectionGeneration: number } {
        const exported = session.exportCanonical();
        const root = session.projectedRoot();
        return {
            bytes: exported.ok ? exported.text : '',
            dom: root === null ? '' : root.outerHTML,
            projectionGeneration: session.selectionSummary().projectionGeneration,
        };
    }

    test('a successful restoration is proved by an independent readback before it is published', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        // The browser's selection is gone; the canonical selection is still retained against the current generations.
        native().removeAllRanges();
        expect(native().anchorNode).toBe(null);

        const restored = session.selectionRestore();
        expect(restored.ok).toBe(true);

        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('published');
        expect(summary.restoreStatus).toBe('restored');
        expect(summary.counters.nativeWrites).toBe(1);
        expect(summary.counters.nativeReadbacks).toBe(1);
        expect(summary.counters.readbackMismatches).toBe(0);
        expect(native().anchorOffset).toBe(2);
        expect(native().focusOffset).toBe(2);
    });

    test('a native write that throws is a write-stage failure, and nothing is published from it', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        const before = untouched(session);

        const refused = withShadowedWrite(() => {
            throw new DOMException('the browser rejected the endpoints', 'IndexSizeError');
        }, () => session.selectionRestore());

        expect(refused.ok).toBe(false);
        expect(refused.diagnostic!.code).toBe('positionUnmappable');
        // §7.5: the reason names the stage that failed, so a write the browser refused is distinguishable from a write
        // the browser accepted and a readback that then disproved it.
        expect(refused.diagnostic!.reason).toContain('write:');
        expect(refused.diagnostic!.reason).toContain('retained');

        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('restore-failed');
        expect(summary.restoreStatus).toBe('refused');
        expect(summary.counters.nativeWrites).toBe(1);
        expect(summary.counters.nativeReadbacks).toBe(0);
        expect(summary.counters.readbackMismatches).toBe(0);
        // The previous selection is still exactly what the browser is showing, so it survives independently (§7.4).
        expect(summary.available).toBe(true);
        expect(summary.anchorOffset).toBe(2);
        expect(untouched(session)).toEqual(before);
    });

    test('a native write that silently does nothing is caught by the readback, not published', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        const before = untouched(session);

        // The browser accepts the call and changes nothing. The proposed caret is offset 3; the caret in force is still
        // offset 2, so the readback - and only the readback - can tell the difference.
        const refused = withShadowedWrite(() => undefined,
            () => session.selectionNavigate('ArrowRight', false));

        expect(refused.ok).toBe(false);
        expect(refused.navigationStatus).toBe('refused');
        expect(refused.diagnostic!.code).toBe('selectionRestoreUnverified');
        expect(refused.diagnostic!.reason).toContain('readback:');

        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('restore-failed');
        expect(summary.counters.nativeWrites).toBe(1);
        expect(summary.counters.nativeReadbacks).toBe(1);
        expect(summary.counters.readbackMismatches).toBe(1);
        expect(summary.counters.navigations).toBe(0);
        expect(summary.counters.navigationRefusals).toBe(1);
        // The unverified proposal was never published: the caret is where it was, and it is still independently valid.
        expect(summary.available).toBe(true);
        expect(session.currentSelection()!.focus.offset).toBe(2);
        expect(native().focusOffset).toBe(2);
        expect(untouched(session)).toEqual(before);
    });

    test('a native write that establishes other endpoints is refused and clears the selection', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        const refused = withShadowedWrite((sel, apply) => { apply(text, 0, text, 0); },
            () => session.selectionRestore());

        expect(refused.ok).toBe(false);
        expect(refused.diagnostic!.code).toBe('selectionStale');
        expect(refused.diagnostic!.reason).toContain('readback:');
        expect(refused.diagnostic!.reason).toContain('selection unavailable');

        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('restore-failed');
        expect(summary.counters.readbackMismatches).toBe(1);
        // The browser is no longer showing the retained selection, so it is not independently valid and is cleared rather
        // than left published as authoritative state.
        expect(summary.available).toBe(false);
        expect(session.currentSelection()).toBe(null);
        expect(native().anchorOffset).toBe(0);
    });

    test('a native write that reverses the selection direction is refused', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 1, text, 3);
        expect(session.selectionCapture().ok).toBe(true);

        // Shift+Right asks for anchor 1 / focus 4. The browser wrote the same pair the other way round, which is a
        // different selection: the comparison is positional, so an endpoint swap cannot verify.
        const refused = withShadowedWrite((sel, apply) => { apply(text, 4, text, 1); },
            () => session.selectionNavigate('ArrowRight', true));

        expect(refused.ok).toBe(false);
        expect(refused.navigationStatus).toBe('refused');
        expect(session.selectionSummary().counters.readbackMismatches).toBe(1);
        expect(session.selectionSummary().publicationStage).toBe('restore-failed');
        expect(session.currentSelection()).toBe(null);
    });

    test('an equivalent DOM representation and a legitimate affinity difference both verify', () => {
        const { session } = stage(ADJACENT);
        const root = session.projectedRoot()!;
        const paragraphElement = at(root, [0, 0]);
        const firstText = at(root, [0, 0, 0, 0]);
        native().setBaseAndExtent(firstText, 2, firstText, 2);
        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.anchor.offset).toBe(2);
        // The end of a nonempty container is upstream (R1-05), so the caret the user had is spelled with upstream affinity.
        expect(captured.selection!.anchor.affinity).toBe('upstream');

        native().removeAllRanges();

        // The browser writes the same caret at the paragraph's interior boundary instead of inside the run. `affinityFor`
        // names that boundary downstream, so the read-back position carries a different affinity from the retained one while
        // naming the same container and the same offset. Container and offset are the caret's identity, so this verifies
        // (§7.3); the published affinity stays the one the proposal carried, because verification does not re-derive it.
        const verified = withShadowedWrite((sel, apply) => { apply(paragraphElement, 1, paragraphElement, 1); },
            () => session.selectionRestore());

        expect(verified.ok).toBe(true);
        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('published');
        expect(summary.counters.readbackMismatches).toBe(0);
        expect(summary.anchorOffset).toBe(2);
        expect(summary.focusOffset).toBe(2);
        expect(summary.anchorAffinity).toBe('upstream');
        expect(native().anchorNode).toBe(paragraphElement);
        expect(native().anchorOffset).toBe(1);
    });

    test('a different block at the same offset is not accepted as equivalent', () => {
        const { session } = stage(TWO);
        const root = session.projectedRoot()!;
        const first = at(root, [0, 0, 0, 0]);
        const second = at(root, [0, 1, 0, 0]);
        native().setBaseAndExtent(first, 0, first, 0);
        expect(session.selectionCapture().ok).toBe(true);

        // Both endpoints are offset 0 and both are inside the projection; only the container differs. Offset alone is
        // never treated as a caret identity, so a genuinely different position cannot verify as the intended one.
        const refused = withShadowedWrite((sel, apply) => { apply(second, 0, second, 0); },
            () => session.selectionRestore());

        expect(refused.ok).toBe(false);
        expect(session.selectionSummary().counters.readbackMismatches).toBe(1);
        expect(session.currentSelection()).toBe(null);
    });

    // R1-FINAL (F-P42a-05) §7.3: where the equivalence policy stops. One canonical caret at a line break has two DOM
    // spellings, and the bridge gives both of them the same container and the same offset - so container-and-offset
    // equivalence alone also accepts a caret the browser put on the *other* side of the break. What decides the question
    // is the rendered line each caret sits on, measured through the navigation layer's own bounded probe; the two cases
    // below are the same fixture and the same DOM rewrite, differing only in the layout the host reports.

    test('a caret the browser established on the other side of a wrap is refused by the readback', () => {
        const { session } = stage(ADJACENT);
        const root = session.projectedRoot()!;
        const firstText = at(root, [0, 0, 0, 0]) as Text;
        const secondText = at(root, [0, 0, 1, 0]) as Text;
        // The paragraph is modelled as wrapping between its two runs: "ab" ends the first line, "cd" starts the second.
        layOut(new Map<Text, { x: number; y: number }[]>([
            [firstText, [{ x: 0, y: 0 }, { x: CHAR_W, y: 0 }]],
            [secondText, [{ x: 0, y: LINE_H }, { x: CHAR_W, y: LINE_H }]],
        ]));

        native().setBaseAndExtent(firstText, 2, firstText, 2);
        const captured = session.selectionCapture();
        expect(captured.ok).toBe(true);
        expect(captured.selection!.anchor.offset).toBe(2);
        expect(captured.selection!.anchor.affinity).toBe('upstream');
        const before = untouched(session);

        // The caret this layer wrote ends the first run; the caret the browser is showing starts the second one. Both
        // convert to `p1` at offset 2, so the endpoint comparison passes - and the host's own boxes say what the DOM
        // cannot: the first caret is on the line above, the second on the line below. That is a demonstrably different
        // destination, so the readback is refused and nothing is published.
        const refused = withShadowedWrite((sel, apply) => { apply(secondText, 0, secondText, 0); },
            () => session.selectionRestore());

        expect(refused.ok).toBe(false);
        expect(refused.diagnostic!.code).toBe('selectionStale');
        expect(refused.diagnostic!.reason).toContain('readback:');
        expect(refused.diagnostic!.reason).toContain('other side of a line break');
        // A visual refusal carries no allowance: the limit stays null so a host can tell this apart from exhaustion.
        expect(refused.diagnostic!.limit).toBe(null);

        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('restore-failed');
        expect(summary.counters.nativeWrites).toBe(1);
        expect(summary.counters.nativeReadbacks).toBe(1);
        expect(summary.counters.readbackMismatches).toBe(1);
        expect(summary.counters.readbackLineChecks).toBe(1);
        // Two caret boxes and no more: the probe measures the two boundaries rather than enumerating the block's lines,
        // so the cost of the decision does not grow with the paragraph. The layout model agrees that exactly two
        // measurements were issued.
        expect(summary.counters.readbackGeometryQueries).toBe(2);
        expect(measuredGeometry).toBe(2);
        // The browser is no longer showing the retained caret, so nothing valid remains: the selection is cleared rather
        // than the unverified proposal being published, and the document is untouched.
        expect(summary.available).toBe(false);
        expect(session.currentSelection()).toBe(null);
        expect(untouched(session)).toEqual(before);
        removeLayout();
    });

    test('the same caret spelled at a formatting-run boundary inside one line still verifies', () => {
        const { session } = stage(ADJACENT);
        const root = session.projectedRoot()!;
        const firstText = at(root, [0, 0, 0, 0]) as Text;
        const secondText = at(root, [0, 0, 1, 0]) as Text;
        // The same fixture and the same rewrite as the case above, laid out on one line: the two runs sit side by side
        // and no break exists between them. Different adjacent characters prove nothing about lines, which is exactly
        // what the first correction to this policy got wrong - a browser is free to normalise a caret from one run's
        // end to the next run's start, and the caret the user is looking at has not moved.
        layOut(new Map<Text, { x: number; y: number }[]>([
            [firstText, [{ x: 0, y: 0 }, { x: CHAR_W, y: 0 }]],
            [secondText, [{ x: 2 * CHAR_W, y: 0 }, { x: 3 * CHAR_W, y: 0 }]],
        ]));

        native().setBaseAndExtent(firstText, 2, firstText, 2);
        expect(session.selectionCapture().ok).toBe(true);

        const verified = withShadowedWrite((sel, apply) => { apply(secondText, 0, secondText, 0); },
            () => session.selectionRestore());

        expect(verified.ok).toBe(true);
        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('published');
        expect(summary.counters.readbackMismatches).toBe(0);
        // Both endpoints of this collapsed caret are checked, so the decision is made twice and costs four boxes.
        expect(summary.counters.readbackLineChecks).toBe(2);
        expect(summary.counters.readbackGeometryQueries).toBe(4);
        expect(measuredGeometry).toBe(4);
        expect(summary.anchorOffset).toBe(2);
        expect(summary.focusOffset).toBe(2);
        // The published affinity stays the one the proposal carried: verification does not re-derive it.
        expect(summary.anchorAffinity).toBe('upstream');
        expect(native().anchorNode).toBe(secondText);
        removeLayout();
    });

    test('a host that reports no caret box cannot be shown to be wrong, and the caret verifies', () => {
        const { session } = stage(ADJACENT);
        const root = session.projectedRoot()!;
        const firstText = at(root, [0, 0, 0, 0]) as Text;
        const secondText = at(root, [0, 0, 1, 0]) as Text;
        native().setBaseAndExtent(firstText, 2, firstText, 2);
        expect(session.selectionCapture().ok).toBe(true);

        // No layout is installed: jsdom's `Range` has no caret-box API at all. The absence of a measurement is not
        // evidence that two carets sit apart, and the accepted P.3 restoration contract does not depend on one, so the
        // boundary the browser spelled at the next run still verifies.
        const verified = withShadowedWrite((sel, apply) => { apply(secondText, 0, secondText, 0); },
            () => session.selectionRestore());
        expect(verified.ok).toBe(true);
        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('published');
        expect(summary.counters.readbackMismatches).toBe(0);
        expect(summary.counters.readbackLineChecks).toBe(0);
        removeLayout();
    });

    test('the visual-line probe passes at its exact allowance and closes on the first declined query', () => {
        // The wrapped layout is authored by hand rather than derived, so the exact-limit half cannot drift when the
        // measurement sequence changes: the same publication is replayed against the allowance it actually costs.
        const wrapped = (session: EditorSession): { firstText: Text; secondText: Text } => {
            const root = session.projectedRoot()!;
            const firstText = at(root, [0, 0, 0, 0]) as Text;
            const secondText = at(root, [0, 0, 1, 0]) as Text;
            layOut(new Map<Text, { x: number; y: number }[]>([
                [firstText, [{ x: 0, y: 0 }, { x: CHAR_W, y: 0 }]],
                [secondText, [{ x: 0, y: LINE_H }, { x: CHAR_W, y: LINE_H }]],
            ]));
            native().setBaseAndExtent(firstText, 2, firstText, 2);
            expect(session.selectionCapture().ok).toBe(true);
            return { firstText, secondText };
        };

        // At the allowance: both boxes are charged and performed, and the answer is a visual one.
        const atLimit = stage(ADJACENT, { maxNavigationGeometryQueries: 2 });
        const atLimitCaret = wrapped(atLimit.session);
        const decided = withShadowedWrite((sel, apply) => { apply(atLimitCaret.secondText, 0, atLimitCaret.secondText, 0); },
            () => atLimit.session.selectionRestore());
        expect(decided.ok).toBe(false);
        expect(decided.diagnostic!.code).toBe('selectionStale');
        expect(decided.diagnostic!.reason).toContain('other side of a line break');
        expect(decided.diagnostic!.limit).toBe(null);
        expect(atLimit.session.selectionSummary().counters.readbackGeometryQueries).toBe(2);
        expect(measuredGeometry).toBe(2);
        removeLayout();

        // Immediately beyond: the second charge is declined, so the second measurement is never issued. The refusal
        // names the allowance rather than the caret, and counts only the work that was performed.
        const tight = stage(ADJACENT, { maxNavigationGeometryQueries: 1 });
        const tightCaret = wrapped(tight.session);
        const before = untouched(tight.session);
        const exhausted = withShadowedWrite((sel, apply) => { apply(tightCaret.secondText, 0, tightCaret.secondText, 0); },
            () => tight.session.selectionRestore());
        expect(exhausted.ok).toBe(false);
        expect(exhausted.diagnostic!.code).toBe('navigationBudgetExceeded');
        expect(exhausted.diagnostic!.reason).toContain('maxNavigationGeometryQueries');
        expect(exhausted.diagnostic!.limit).toBe(1);
        expect(exhausted.diagnostic!.counted).toBe(1);
        const summary = tight.session.selectionSummary();
        expect(summary.publicationStage).toBe('restore-failed');
        expect(summary.counters.readbackGeometryQueries).toBe(1);
        // The layer's counter and the independent layout model agree on one measurement: a declined charge is not
        // performed work, and it is not reported as a visual mismatch either.
        expect(measuredGeometry).toBe(1);
        expect(summary.counters.readbackLineChecks).toBe(0);
        // No publication, no document change. The caret the browser is showing is not the retained one, so nothing
        // independently valid survives the failed verification and the authoritative selection is cleared rather than
        // the unverified proposal being published.
        expect(tight.session.currentSelection()).toBe(null);
        expect(summary.available).toBe(false);
        expect(untouched(tight.session)).toEqual(before);
        removeLayout();
    });

    test('an element-edge spelling and the same text boundary both still verify', () => {
        // The paragraph's own edge: the caret this layer wrote is inside the first run, and the browser spelled it at
        // the container boundary instead. An element boundary names a child position rather than a character, so there
        // is no character evidence to compare and the accepted equivalence stands.
        const first = stage(ADJACENT);
        const firstRoot = first.session.projectedRoot()!;
        const firstParagraph = at(firstRoot, [0, 0]);
        const firstRunText = at(firstRoot, [0, 0, 0, 0]);
        native().setBaseAndExtent(firstRunText, 0, firstRunText, 0);
        expect(first.session.selectionCapture().ok).toBe(true);
        const atEdge = withShadowedWrite((sel, apply) => { apply(firstParagraph, 0, firstParagraph, 0); },
            () => first.session.selectionRestore());
        expect(atEdge.ok).toBe(true);
        expect(first.session.selectionSummary().publicationStage).toBe('published');
        expect(first.session.selectionSummary().counters.readbackMismatches).toBe(0);

        // The same DOM boundary the write was given, which is what a browser that reports a wrapped caret with the other
        // affinity still produces. Affinity is never grounds for refusal on its own.
        const second = stage(ADJACENT);
        const secondRoot = second.session.projectedRoot()!;
        const secondRunText = at(secondRoot, [0, 0, 0, 0]);
        native().setBaseAndExtent(secondRunText, 2, secondRunText, 2);
        expect(second.session.selectionCapture().ok).toBe(true);
        const sameBoundary = withShadowedWrite((sel, apply) => { apply(secondRunText, 2, secondRunText, 2); },
            () => second.session.selectionRestore());
        expect(sameBoundary.ok).toBe(true);
        expect(second.session.selectionSummary().publicationStage).toBe('published');
        expect(second.session.selectionSummary().counters.readbackMismatches).toBe(0);
    });

    test('a read-back endpoint outside the projection is refused by the ownership gate', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        const outside = document.createElement('p');
        outside.textContent = 'elsewhere on the page';
        document.body.appendChild(outside);

        const refused = withShadowedWrite((sel, apply) => {
            apply(outside.firstChild!, 1, outside.firstChild!, 1);
        }, () => session.selectionRestore());

        expect(refused.ok).toBe(false);
        const summary = session.selectionSummary();
        expect(summary.publicationStage).toBe('restore-failed');
        expect(refused.diagnostic!.reason).toContain('not inside the projection');
        expect(summary.counters.nativeReadbacks).toBe(1);
        // The bridge was never asked to convert an endpoint it does not own, but the readback still failed and is counted.
        expect(summary.counters.readbackMismatches).toBe(1);
        expect(summary.available).toBe(false);
        outside.remove();
    });

    test('a refused publication leaves the document, the projection and the transaction count untouched', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);

        const before = untouched(session);
        const summaryBefore = session.selectionSummary();
        const restoresBefore = summaryBefore.counters.restores;
        const navigationsBefore = summaryBefore.counters.navigations;

        for (const _attempt of [0, 1, 2]) {
            expect(withShadowedWrite(() => undefined,
                () => session.selectionNavigate('ArrowRight', false)).ok).toBe(false);
        }

        const after = session.selectionSummary();
        // §7.4: no unbounded restoration retries - each attempt is one write and one readback, and nothing accumulates.
        expect(after.counters.nativeWrites).toBe(3);
        expect(after.counters.nativeReadbacks).toBe(3);
        expect(after.counters.readbackMismatches).toBe(3);
        expect(after.counters.restores).toBe(restoresBefore);
        expect(after.counters.navigations).toBe(navigationsBefore);
        expect(untouched(session)).toEqual(before);
    });

    test('a delayed self-generated event after a published navigation neither recaptures nor recovers', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 2, text, 2);
        expect(session.selectionCapture().ok).toBe(true);
        expect(session.selectionRestore().ok).toBe(true);

        const before = session.selectionCounters();
        const publishedStage = session.selectionSummary().publicationStage;

        // The write this controller made may deliver its event late, and the browser may deliver it more than once.
        for (let index = 0; index < 3; index += 1) {
            document.dispatchEvent(new Event('selectionchange'));
        }

        const after = session.selectionCounters();
        expect(after.selfEvents).toBe(before.selfEvents + 1);
        // The token covers the write this controller made; the events after it are re-read from the live DOM, and re-reading
        // the same caret is idempotent - it cannot restore, recover or move anything.
        expect(after.captures).toBe(before.captures + 2);
        expect(after.restores).toBe(before.restores);
        expect(after.recoveries).toBe(0);
        expect(session.selectionSummary().publicationStage).toBe(publishedStage);
        expect(session.selectionSummary().focusOffset).toBe(2);
    });

    test('a refused Shift navigation keeps the anchor the user had', () => {
        const { session } = stage(HELLO);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 1, text, 3);
        expect(session.selectionCapture().ok).toBe(true);

        const refused = withShadowedWrite(() => undefined, () => session.selectionNavigate('ArrowRight', true));
        expect(refused.ok).toBe(false);

        const summary = session.selectionSummary();
        expect(summary.available).toBe(true);
        expect(summary.anchorOffset).toBe(1);
        expect(summary.focusOffset).toBe(3);
        expect(summary.direction).toBe('forward');
        expect(summary.collapsed).toBe(false);
        expect(native().anchorOffset).toBe(1);
        expect(native().focusOffset).toBe(3);
    });

    test('typing, deletion and formatting act on the caret a verified navigation established', () => {
        const { session } = stage(HELLO);
        expect(session.setEditing(true)).toBe(true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]);
        native().setBaseAndExtent(text, 0, text, 0);
        expect(session.selectionCapture().ok).toBe(true);

        const moved = session.selectionNavigate('ArrowRight', false);
        expect(moved.ok).toBe(true);
        expect(session.selectionSummary().publicationStage).toBe('published');
        expect(session.currentSelection()!.focus.offset).toBe(1);
        expect(native().focusOffset).toBe(1);

        // Typing at the caret the navigation just verified.
        const typed = session.transact({
            commands: [{ kind: 'insertText', container: containerOf(session, 0), offset: 1,
                affinity: 'downstream', text: 'Z' }],
            gesture: 'type',
            selection: session.currentSelection()!,
            origin: 'intent',
        });
        expect(typed.ok).toBe(true);
        expect(typed.status).toBe('applied');
        expect(session.selectionSummary().publicationStage).toBe('published');
        expect(session.currentSelection()!.focus.offset).toBe(2);
        let exported = session.exportCanonical();
        expect(exported.ok).toBe(true);
        expect(exported.text).toContain('HZello');

        // Deletion over the range the caret now selects.
        const deleted = session.transact({
            commands: [{ kind: 'deleteSelection', selection: {
                anchor: { container: containerOf(session, 0), offset: 1, affinity: 'downstream' },
                focus: { container: containerOf(session, 0), offset: 2, affinity: 'downstream' },
            } }],
            gesture: 'delete-selection',
            selection: session.currentSelection()!,
            origin: 'intent',
        });
        expect(deleted.ok).toBe(true);
        exported = session.exportCanonical();
        expect(exported.ok).toBe(true);
        expect(exported.text).toContain('Hello');
        expect(exported.text).not.toContain('Z');

        // Formatting over a selection a Shift navigation made from that caret.
        expect(session.selectionNavigate('ArrowRight', true).ok).toBe(true);
        expect(session.selectionSummary().collapsed).toBe(false);
        const marked = session.toggleMark('bold');
        expect(marked.ok).toBe(true);
        exported = session.exportCanonical();
        expect(exported.ok).toBe(true);
        expect(exported.text).toContain('bold');
        expect(session.selectionSummary().publicationStage).toBe('published');
        expect(session.selectionSummary().collapsed).toBe(false);
    });
});
