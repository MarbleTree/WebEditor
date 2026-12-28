// @vitest-environment jsdom
// WE-M1.4-P.4.2a (WP1-WP9): the keyboard navigation contract, its bounded resources and its lifecycle.
//
// Two kinds of evidence live in this file, and they answer different questions.
//
// The first kind is the *intent table*: which key combination means which navigation gesture. That is pure and needs no
// page at all, so it is tested against the published table directly - the same table the real keyboard dispatcher and
// the Playground probe both consult, which is what makes a single authority checkable rather than assumed.
//
// The second kind drives the real session, the real renderer and the real coordinate bridge, and supplies the projection
// with a *hand-authored layout model* in place of a browser's. The model is written from the fixture text and nothing
// else: 10 px per character, 20 px per line, a 300 px content width, so 30 characters per visual line. Every expected
// destination below is a canonical code-point offset counted by hand from the same fixture, never a value read back from
// the implementation (directive §14.3: "Tests must not derive their expected destinations exclusively from the
// implementation under test"). The layout model is the controlled fixture the directive asks for; the real-browser
// coverage in `e2e/playground/navigation.spec.ts` is what shows the model matches what Chromium actually renders.
//
// What this file deliberately does *not* claim: that jsdom lays anything out. It does not, which is why the unpatched
// path refuses with `navigationCapabilityUnavailable` rather than inventing a caret - and why that refusal is itself
// tested.
//
// New tests are additive: nothing in this file replaces an inherited assertion.

import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule, BridgeAffinity } from '../src/index';
import { NAVIGATION_GESTURE, navigationGestureOf, keyIntentOf, INTENT_OWNER } from '../src/intents';
import { DEFAULT_ALLOWANCES } from '../src/limits';
import type { NavigationReport } from '../src/selection';
import { SnapshotAddress } from '../../src/traversal/types';
import type { DeleteSelectionCommand, InsertTextCommand } from '../../src/transactions/types';

// Transaction invocations are counted by wrapping the published engine, so "navigation is not mutation" is a measured
// fact about this layer rather than a reading of its source (directive §14.3).
let transactionInvocations = 0;

const ENGINE: EngineModule = {
    loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection,
    applyTransaction: (snapshot, commands, options) => {
        transactionInvocations += 1;
        return applyTransaction(snapshot, commands, options);
    },
    mapPosition, mapSelection,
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

// The fixture the layout model is authored against. `LONG` is 66 characters, so it occupies three visual lines: 30,
// 30 and 6. Its offsets at the soft-wrap boundaries are 30 and 60, which is what makes "end of the rendered line"
// distinguishable from "end of the paragraph" without a shadow of doubt.
const ALPHA = 'abcdefghijklmnopqrstuvwxyz';
const TAIL = 'ABCDEFGHIJKLMN';
const LONG = ALPHA + ALPHA + TAIL; // 26 + 26 + 14 = 66 characters
const WRAPPED = flowDocument([paragraph('p1', [run(LONG)])]);

// Three paragraphs: a wrapped one, a short one, another wrapped one. The short middle paragraph is 5 characters wide
// (50 px), which is narrower than the preferred horizontal position the vertical sequence starts from.
const SHORT = 'Short';
const THREE = flowDocument([
    paragraph('p1', [run(LONG)]),
    paragraph('p2', [run(SHORT)]),
    paragraph('p3', [run(LONG)]),
]);

// A document tall enough that its last visual line falls below the 768 px jsdom viewport, which is what makes the
// caret-visibility scroll observable rather than merely plausible. 23 copies of `LONG` is 1518 characters, so 51
// visual lines at 30 characters per line.
const TALL = LONG.repeat(23); // 23 * 66 = 1518 characters
const TALL_DOC = flowDocument([paragraph('p1', [run(TALL)])]);

const HELLO = flowDocument([paragraph('p1', [run('Hello')])]);

// An empty flow block followed by a short one: the empty block projects only the renderer's caret affordance, which is
// the box a vertical sequence has to aim at on its way in and out.
const EMPTY_THEN = flowDocument([paragraph('p1', []), paragraph('p2', [run('ab')])]);

// The word-navigation fixtures. `WORDS` is 19 UTF-16 units: `hello`(0-5) ` `(5-6) `world`(6-11) ` `(11-12)
// `foo`(12-15) ` `(15-16) `bar`(16-19). Every expected offset below is counted by hand from that spelling.
const WORDS_DOC = flowDocument([paragraph('p1', [run('hello world foo bar')])]);
// One word split across two formatting runs: the run boundary must not become a word boundary (directive §9).
const SPLIT_WORD = flowDocument([paragraph('p1', [run('ab', ['bold']), run('cd')])]);
// Punctuation and whitespace: `a`(0-1) `,`(1-2) ` `(2-3) `b`(3-4) `.`(4-5).
const PUNCT_DOC = flowDocument([paragraph('p1', [run('a, b.')])]);
// 'A' + U+1F60D (two UTF-16 units) + ' ' + 'B': offsets 0,1,3,4.
const EMOJI_DOC = flowDocument([paragraph('p1', [run('A\ud83d\ude0d B')])]);
// 'e' + U+0300 is one grapheme cluster spanning offsets 0-2, then 'x'(2-3), ' '(3-4), 'y'(4-5).
const COMBINING_DOC = flowDocument([paragraph('p1', [run('e\u0300x y')])]);
// Korean then a space then Japanese. The offsets are asserted; the *word* segmentation of CJK is the browser's own
// and locale-dependent, so only the invariants below are claimed (directive §9).
const CJK_DOC = flowDocument([paragraph('p1', [run('\uAC02\uAC02\uAC03 \u4E3C\u4E3D')])]);

// The P.4.2a-R1 product-owner fixture: three visual lines of 11, 9 and 15 characters, one paragraph each. Under the
// hand-authored 10px-per-character model the three lines are 110px, 90px and 150px wide, so the middle line is narrower
// than the horizontal position the sequence starts from and wider than nothing else in the fixture.
const R1_LINE1 = 'ABCDEFGHIJK'; // 11 characters
const R1_LINE2 = 'ABCDEFGHI'; // 9 characters
const R1_LINE3 = 'ABCDEFGHIJKLMNO'; // 15 characters
const R1_DOC = flowDocument([
    paragraph('p1', [run(R1_LINE1)]),
    paragraph('p2', [run(R1_LINE2)]),
    paragraph('p3', [run(R1_LINE3)]),
]);

// ------------------------------------------------------------------ the layout model

const CHAR_W = 10;
const LINE_H = 20;
/** The modelled content width. `relayout` changes it to model a viewport resize (directive §14.2 item 10). */
let rootWidth = 300;
let charsPerLine = rootWidth / CHAR_W; // 30

interface Cell { x: number; y: number; }

const cells = new Map<Text, Cell[]>();
const elementBoxes = new Map<Element, { left: number; top: number; right: number; bottom: number }>();
/** The caret affordance of an empty flow block, as a hit-testable site. */
const affordanceSites: { node: Element; left: number; top: number; right: number; bottom: number }[] = [];

/**
 * The projection's flow blocks, in document order. The renderer's published stylesheet names the three flow-block
 * classes (`.we-paragraph`, `.we-heading`, `.we-code`) and the section wrapper is not one of them, which is what lets
 * the model address blocks without reaching into the renderer's internals.
 */
const FLOW_BLOCK_SELECTOR = '.we-paragraph, .we-heading, .we-code';

function textDescendants(node: Node): Text[] {
    const out: Text[] = [];
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        if (child.nodeType === 3) {
            out.push(child as Text);
        } else if (child.nodeType === 1) {
            out.push(...textDescendants(child));
        }
    }
    return out;
}

function box(left: number, top: number, right: number, bottom: number): DOMRect {
    return {
        x: left, y: top, left, top, right, bottom,
        width: right - left, height: bottom - top,
    } as DOMRect;
}

/**
 * Lay the projection out by hand.
 *
 * Blocks stack vertically; characters inside a block flow left to right and wrap at the content width. A block with no
 * text still occupies one line, which is the affordance box the renderer publishes for logical offset zero.
 */
function layOut(root: HTMLElement): void {
    cells.clear();
    elementBoxes.clear();
    affordanceSites.length = 0;
    let y = 0;
    for (const block of Array.from(root.querySelectorAll(FLOW_BLOCK_SELECTOR))) {
        let col = 0;
        let line = 0;
        for (const text of textDescendants(block)) {
            const placed: Cell[] = [];
            for (let index = 0; index < text.data.length; index += 1) {
                placed.push({ x: col * CHAR_W, y: y + line * LINE_H });
                col += 1;
                if (col === charsPerLine) {
                    col = 0;
                    line += 1;
                }
            }
            cells.set(text, placed);
        }
        const own = textDescendants(block);
        const lines = own.length === 0 ? 1 : line + 1;
        elementBoxes.set(block, { left: 0, top: y, right: rootWidth, bottom: y + lines * LINE_H });
        if (own.length === 0) {
            // The renderer publishes one caret affordance for an empty block's logical offset zero. The model gives it a
            // box of its own so a caret there is measurable and hit-testable, as it is in a real browser.
            const only = Array.from(block.children);
            if (only.length === 1) {
                affordanceSites.push({ node: only[0], left: 0, top: y, right: CHAR_W, bottom: y + LINE_H });
            }
        }
        for (const text of own) {
            const placed = cells.get(text)!;
            if (placed.length === 0) {
                continue;
            }
            const parent = text.parentElement;
            if (parent !== null && !elementBoxes.has(parent)) {
                elementBoxes.set(parent, {
                    left: placed[0].x,
                    top: placed[0].y,
                    right: placed[placed.length - 1].x + CHAR_W,
                    bottom: placed[placed.length - 1].y + LINE_H,
                });
            }
        }
        y += lines * LINE_H;
    }
    elementBoxes.set(root, { left: 0, top: 0, right: rootWidth, bottom: y });
    for (const block of Array.from(root.querySelectorAll(FLOW_BLOCK_SELECTOR))) {
        for (const child of Array.from(block.children)) {
            if (!elementBoxes.has(child)) {
                // An affordance span in an empty paragraph: one line at the block's own origin.
                const own = elementBoxes.get(block)!;
                elementBoxes.set(child, {
                    left: own.left, top: own.top, right: own.left + CHAR_W, bottom: own.top + LINE_H,
                });
            }
        }
    }
}

const patchedElements: { node: Element; descriptor: PropertyDescriptor | undefined }[] = [];
let originalGetClientRects: PropertyDescriptor | undefined;
let originalGetBoundingClientRect: PropertyDescriptor | undefined;
let originalCaretPositionFromPoint: PropertyDescriptor | undefined;
let originalScrollTo: PropertyDescriptor | undefined;
let rootOwnerWindow: (Window & { scrollTo?: (o: { left: number; top: number; behavior?: string }) => void }) | null = null;

const scrolls: { left: number; top: number; behavior: string }[] = [];

/**
 * R1-FINAL (F-P42a-04): every box the layout model actually hands back, counted at the source. The production
 * layer's `geometryQueries` counter is only checkable against an independent reading of how many measurements really
 * happened, which is what lets a declined query be shown not to have been performed.
 */
let measuredQueries = 0;

function installLayout(root: HTMLElement): void {
    layOut(root);
    for (const element of Array.from(root.querySelectorAll('*')).concat([root])) {
        const found = elementBoxes.get(element);
        if (found === undefined) {
            continue;
        }
        const descriptor = Object.getOwnPropertyDescriptor(element, 'getBoundingClientRect');
        patchedElements.push({ node: element, descriptor });
        Object.defineProperty(element, 'getBoundingClientRect', {
            configurable: true,
            value: () => {
                measuredQueries += 1;
                return box(found.left, found.top, found.right, found.bottom);
            },
        });
    }

    originalGetClientRects = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', {
        configurable: true,
        value: function getClientRects(this: Range): DOMRect[] {
            measuredQueries += 1;
            if (this.collapsed) {
                if (this.startContainer.nodeType === 3) {
                    const placed = cells.get(this.startContainer as Text);
                    if (placed === undefined) {
                        return [];
                    }
                    const text = this.startContainer as Text;
                    const at = this.startOffset >= placed.length
                        ? { x: placed[placed.length - 1].x + CHAR_W, y: placed[placed.length - 1].y }
                        : placed[this.startOffset];
                    const rects: DOMRect[] = [box(at.x, at.y, at.x, at.y + LINE_H)];
                    // A caret sitting on a soft wrap is two boxes in a real browser: the trailing edge of the line above
                    // and the leading edge of the line below. The model reports both, which is what makes the production
                    // layer's affinity-matched choice, and the presentation hint it records from that choice, observable
                    // rather than merely plausible.
                    if (this.startOffset > 0 && this.startOffset < placed.length
                        && placed[this.startOffset].y !== placed[this.startOffset - 1].y) {
                        const above = placed[this.startOffset - 1];
                        rects.unshift(box(above.x + CHAR_W, above.y, above.x + CHAR_W, above.y + LINE_H));
                    }
                    return rects;
                }
                // A collapsed caret at an empty block's caret affordance reports that affordance's own box, which is
                // what a browser does for the inline caret bar the renderer publishes.
                for (const site of affordanceSites) {
                    if (this.startContainer === site.node) {
                        return [box(site.left, site.top, site.left, site.bottom)];
                    }
                }
                return [];
            }
            const rects: DOMRect[] = [];
            // A range whose endpoints sit inside one text node has that text node as its common ancestor, and a real
            // browser still reports the covered characters' box. The model has to answer that too, because the production
            // layer measures a caret's neighbouring character exactly this way.
            const sources = this.commonAncestorContainer.nodeType === 3
                ? [this.commonAncestorContainer as Text]
                : textDescendants(this.commonAncestorContainer);
            for (const text of sources) {
                const placed = cells.get(text);
                if (placed === undefined || placed.length === 0) {
                    continue;
                }
                const from = text === this.startContainer ? this.startOffset : 0;
                const to = text === this.endContainer ? this.endOffset : text.data.length;
                let segmentStart = -1;
                let segmentY = 0;
                for (let index = from; index < to; index += 1) {
                    const cell = placed[index];
                    if (segmentStart < 0 || cell.y !== segmentY) {
                        if (segmentStart >= 0) {
                            rects.push(box(placed[segmentStart].x, segmentY,
                                placed[index - 1].x + CHAR_W, segmentY + LINE_H));
                        }
                        segmentStart = index;
                        segmentY = cell.y;
                    }
                }
                if (segmentStart >= 0) {
                    rects.push(box(placed[segmentStart].x, segmentY,
                        placed[to - 1].x + CHAR_W, segmentY + LINE_H));
                }
            }
            return rects;
        },
    });

    originalGetBoundingClientRect = Object.getOwnPropertyDescriptor(Range.prototype, 'getBoundingClientRect');
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
        configurable: true,
        value: function getBoundingClientRect(this: Range): DOMRect {
            const rects = (this.getClientRects() as unknown as DOMRect[]);
            return rects.length > 0 ? rects[0] : box(0, 0, 0, 0);
        },
    });

    originalCaretPositionFromPoint = Object.getOwnPropertyDescriptor(Document.prototype, 'caretPositionFromPoint');
    Object.defineProperty(Document.prototype, 'caretPositionFromPoint', {
        configurable: true,
        value: function caretPositionFromPoint(this: Document, x: number, y: number): {
            offsetNode: Node; offset: number;
        } | null {
            for (const [text, placed] of cells) {
                for (let index = 0; index < placed.length; index += 1) {
                    const cell = placed[index];
                    if (x >= cell.x && x < cell.x + CHAR_W && y >= cell.y && y < cell.y + LINE_H) {
                        return { offsetNode: text, offset: x < cell.x + CHAR_W / 2 ? index : index + 1 };
                    }
                }
            }
            for (const site of affordanceSites) {
                if (x >= site.left && x < site.right && y >= site.top && y < site.bottom) {
                    return { offsetNode: site.node, offset: 0 };
                }
            }
            return null;
        },
    });

    const view = root.ownerDocument.defaultView!;
    rootOwnerWindow = view as Window & { scrollTo?: (o: { left: number; top: number; behavior?: string }) => void };
    originalScrollTo = Object.getOwnPropertyDescriptor(view, 'scrollTo');
    Object.defineProperty(view, 'scrollTo', {
        configurable: true,
        value: (options: { left: number; top: number; behavior?: string }) => {
            scrolls.push({ left: options.left, top: options.top, behavior: options.behavior ?? '' });
        },
    });
}

function removeLayout(): void {
    for (const entry of patchedElements) {
        if (entry.descriptor === undefined) {
            delete (entry.node as unknown as { getBoundingClientRect?: unknown }).getBoundingClientRect;
        } else {
            Object.defineProperty(entry.node, 'getBoundingClientRect', entry.descriptor);
        }
    }
    patchedElements.length = 0;
    if (originalGetClientRects !== undefined) {
        Object.defineProperty(Range.prototype, 'getClientRects', originalGetClientRects);
    }
    if (originalGetBoundingClientRect !== undefined) {
        Object.defineProperty(Range.prototype, 'getBoundingClientRect', originalGetBoundingClientRect);
    }
    if (originalCaretPositionFromPoint !== undefined) {
        Object.defineProperty(Document.prototype, 'caretPositionFromPoint', originalCaretPositionFromPoint);
    }
    if (originalScrollTo !== undefined) {
        Object.defineProperty(rootOwnerWindow!, 'scrollTo', originalScrollTo);
    } else if (rootOwnerWindow !== null) {
        Reflect.deleteProperty(rootOwnerWindow, 'scrollTo');
    }
    rootOwnerWindow = null;
    originalScrollTo = undefined;
    originalGetClientRects = undefined;
    originalGetBoundingClientRect = undefined;
    originalCaretPositionFromPoint = undefined;
}

// ------------------------------------------------------------------ staging

const live: EditorSession[] = [];
const staged: HTMLElement[] = [];

function paint(container: HTMLElement, root: HTMLElement | null): void {
    while (container.firstChild !== null) {
        container.removeChild(container.firstChild);
    }
    if (root !== null) {
        container.appendChild(root);
    }
}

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
 * Open one document through the real session, paint it, attach the selection listeners, and - when `withGeometry` is
 * requested - lay it out by hand.
 */
function stage(documentText: string, withGeometry: boolean, allowances?: Record<string, number>): {
    session: EditorSession;
    container: HTMLElement;
} {
    const container = document.createElement('div');
    document.body.appendChild(container);
    staged.push(container);

    const session = new EditorSession(ENGINE, allowances ?? null);
    live.push(session);
    session.initialize();
    session.setProjectionPainter((root) => { paint(container, root); });

    const opened = session.open(documentText);
    if (!opened.ok || opened.render === null || opened.render.root === null) {
        throw new Error('the fixture must open: ' + opened.code);
    }
    const root = opened.render.root;
    paint(container, root);
    if (!session.attachSelection(document)) {
        throw new Error('the selection listeners must attach');
    }
    if (withGeometry) {
        installLayout(root);
    }
    return { session, container };
}

function native(): Selection {
    const selection = document.getSelection();
    if (selection === null) {
        throw new Error('the test document exposes no selection');
    }
    return selection;
}

/**
 * Re-run the hand-authored layout over the projection currently on the page.
 *
 * A canonical mutation, a document replacement or an editing-mode change rebuilds the projection, so the elements the
 * model measured are gone with it. Re-laying out is what a browser does after a re-render or a viewport resize, and
 * it is also how the resize case is produced (directive §14.2 item 10).
 */
function relayout(session: EditorSession, width?: number): void {
    if (width !== undefined) {
        rootWidth = width;
        charsPerLine = rootWidth / CHAR_W;
    }
    const root = session.projectedRoot();
    if (root === null) {
        throw new Error('the session must hold a projection to lay out');
    }
    layOut(root);
    installLayout(root);
}

/** Put a collapsed caret at a DOM coordinate and let the session adopt it, exactly as a click would. */
function caretAt(session: EditorSession, node: Node, offset: number): void {
    native().setBaseAndExtent(node, offset, node, offset);
    expect(session.selectionCapture().ok).toBe(true);
}

/** Put a noncollapsed native selection on the page and let the session adopt it, as a drag would. */
function selectAt(session: EditorSession, node: Node, from: number, to: number): void {
    native().setBaseAndExtent(node, from, node, to);
    expect(session.selectionCapture().ok).toBe(true);
}

function navigation(session: EditorSession, key: string, shift: boolean, control = false): NavigationReport | null {
    session.selectionNavigate(key, shift, control);
    return session.selectionNavigation();
}

/** Count the layout measurements one operation actually performed, independently of its own counters. */
function measureGeometry<T>(operation: () => T): { result: T; performed: number } {
    const before = measuredQueries;
    const result = operation();
    return { result, performed: measuredQueries - before };
}

function addressOf(container: SnapshotAddress | null): string {
    return container === null ? '' : container.path.map((step) => step.container + '[' + step.index + ']').join('/');
}

/** One text insertion at a caret, in the shape the accepted engine takes. */
function insertAt(session: EditorSession, blockIndex: number, offset: number, text: string): InsertTextCommand[] {
    return [{ kind: 'insertText', container: containerOf(session, blockIndex), offset, affinity: 'downstream', text }];
}

/** One deletion over a logical range inside one block, in the shape the accepted engine takes. */
function deleteOver(session: EditorSession, blockIndex: number, from: number, to: number): DeleteSelectionCommand[] {
    const container = containerOf(session, blockIndex);
    return [{
        kind: 'deleteSelection',
        selection: {
            anchor: { container, offset: from, affinity: 'downstream' },
            focus: { container, offset: to, affinity: 'downstream' },
        },
    }];
}

/** The canonical caret the session currently holds, spelled out for the assertions below. */
function caret(session: EditorSession): {
    anchor: string; focus: string; anchorOffset: number; focusOffset: number;
    direction: string; collapsed: boolean;
} {
    const summary = session.selectionSummary();
    return {
        anchor: addressOf(summary.anchorContainer),
        focus: addressOf(summary.focusContainer),
        anchorOffset: summary.anchorOffset,
        focusOffset: summary.focusOffset,
        direction: summary.direction,
        collapsed: summary.collapsed,
    };
}

/**
 * Everything a navigation is forbidden to change, measured before and after it.
 *
 * `transactions` is counted by the wrapped engine, so it is an observation rather than a reading of the source. The
 * snapshot *identity* is compared, not merely its generation, so a navigation that quietly rebuilt a snapshot would
 * show up even if it kept the counter where it was (directive §14.3).
 */
function invariants(session: EditorSession): {
    bytes: string; identity: string; snapshotGeneration: number; projectionGeneration: number;
    dom: string; transactions: number;
} {
    const summary = session.summary();
    const root = session.projectedRoot();
    const exported = session.exportCanonical();
    return {
        bytes: exported.ok ? exported.text : '',
        identity: summary.snapshotIdentity ?? '',
        snapshotGeneration: summary.snapshotGeneration,
        projectionGeneration: summary.projectionGeneration,
        dom: root === null ? '' : root.outerHTML,
        transactions: transactionInvocations,
    };
}

// ------------------------------------------------------------------ WP1: keyboard intent classification

describe('P.4.2a WP1: the keyboard intent table', () => {
    test('every authorized key combination names exactly one navigation gesture', () => {
        // The directive's §1 table, read straight off the published function. `shift` is absent because Shift never
        // changes which gesture a key carries - only whether the caret or the focus endpoint moves.
        const cases: [string, boolean, string][] = [
            ['ArrowLeft', false, 'caretBackward'],
            ['ArrowRight', false, 'caretForward'],
            ['ArrowLeft', true, 'wordBackward'],
            ['ArrowRight', true, 'wordForward'],
            ['ArrowUp', false, 'lineBackward'],
            ['ArrowDown', false, 'lineForward'],
            ['ArrowUp', true, 'pageNavigation'],
            ['ArrowDown', true, 'pageNavigation'],
            ['Home', false, 'lineStart'],
            ['End', false, 'lineEnd'],
            ['Home', true, 'documentStart'],
            ['End', true, 'documentEnd'],
            ['PageUp', false, 'pageNavigation'],
            ['PageDown', false, 'pageNavigation'],
            ['PageUp', true, 'pageNavigation'],
            ['PageDown', true, 'pageNavigation'],
            ['Insert', false, 'unsupportedNavigation'],
            ['F5', false, 'unsupportedNavigation'],
        ];
        for (const [key, control, gesture] of cases) {
            expect(navigationGestureOf(key, control), key + (control ? '+Ctrl' : '')).toBe(gesture);
        }
    });

    test('the keydown handler and the navigation probe answer from one table', () => {
        // Directive §2.3: navigation must not be Playground-specific behaviour. The probe and the real handler agree
        // because they call the same function, and this is what proves it rather than asserting it.
        const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];
        for (const key of keys) {
            for (const control of [false, true]) {
                const event = new KeyboardEvent('keydown', { key, ctrlKey: control });
                const intent = keyIntentOf(event);
                expect(intent.owner, key).toBe(INTENT_OWNER.navigation);
                expect(intent.gesture, key).toBe(navigationGestureOf(key, control));
                const hasDestination = intent.gesture !== 'pageNavigation'
                    && intent.gesture !== 'unsupportedNavigation';
                expect(intent.support, key + (control ? '+Ctrl' : '')).toBe(
                    hasDestination ? 'supported' : 'refused');
            }
        }
    });

    test('Shift never changes the gesture, and Alt combinations carry none', () => {
        for (const key of ['ArrowUp', 'ArrowDown', 'Home', 'End', 'ArrowLeft', 'ArrowRight']) {
            const plain = keyIntentOf(new KeyboardEvent('keydown', { key }));
            const shifted = keyIntentOf(new KeyboardEvent('keydown', { key, shiftKey: true }));
            expect(shifted.gesture, key).toBe(plain.gesture);
        }
        for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) {
            const alt = keyIntentOf(new KeyboardEvent('keydown', { key, altKey: true }));
            expect(alt.gesture, key).toBe('unsupportedNavigation');
            expect(alt.support, key).toBe('refused');
        }
    });

    test('a platform modifier is one class, so the same gesture is named on either spelling', () => {
        // The accepted P.3 rationale is preserved: Ctrl and Meta are one modifier class, because which one carries
        // word navigation is platform-dependent. This is a statement about the *table*, not a claim that macOS
        // behaviour has been verified in a macOS browser - that claim is reserved for the completion record.
        for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
            const byCtrl = keyIntentOf(new KeyboardEvent('keydown', { key, ctrlKey: true }));
            const byMeta = keyIntentOf(new KeyboardEvent('keydown', { key, metaKey: true }));
            expect(byMeta.gesture, key).toBe(byCtrl.gesture);
        }
    });

    test('keys outside the navigation family are not navigation intents', () => {
        for (const key of ['a', 'Enter', 'Backspace', 'Delete', 'Tab']) {
            const intent = keyIntentOf(new KeyboardEvent('keydown', { key }));
            expect(intent.owner, key).not.toBe(INTENT_OWNER.navigation);
        }
    });
});

beforeEach(() => {
    // The layout model and the transaction counter are module state, and the model's width is what decides how many
    // characters fit on a line. A test that resizes the page (WP3 item 10) would otherwise re-shape every later
    // fixture's line breaks, so each test starts from the same 300px / 30-character page.
    transactionInvocations = 0;
    scrolls.length = 0;
    rootWidth = 300;
    charsPerLine = 30;
});

afterEach(() => {
    removeLayout();
    for (const session of live) {
        session.dispose();
    }
    live.length = 0;
    for (const container of staged) {
        container.remove();
    }
    staged.length = 0;
    native().removeAllRanges();
});

// ------------------------------------------------------------------ WP3: vertical navigation

describe('P.4.2a WP3: vertical navigation', () => {
    // Every destination below is a code-point offset counted by hand from the fixture text against the hand-authored
    // layout model: 30 characters per visual line, so the wrapped 66-character paragraph occupies offsets 0-29, 30-59
    // and 60-65 on its three lines.

    test('Down moves to the caret nearest the same horizontal position on the next visual line', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);
        const before = invariants(session);

        const report = navigation(session, 'ArrowDown', false);
        expect(report).not.toBeNull();
        expect(report!.status).toBe('moved');
        expect(report!.gesture).toBe('lineForward');
        expect(report!.sourceOffset).toBe(5);
        // Offset 5 sits at x=50 on line 0; line 1 spans x=0..300, so the nearest caret to x=50 is offset 35.
        expect(report!.destinationOffset).toBe(35);
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(50);
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 35, focusOffset: 35, direction: 'collapsed', collapsed: true,
        });
        // Directive §14.3: navigation is not mutation.
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    test('Up moves to the caret nearest the same horizontal position on the previous visual line', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);

        const report = navigation(session, 'ArrowUp', false);
        expect(report!.status).toBe('moved');
        expect(report!.gesture).toBe('lineBackward');
        expect(report!.destinationOffset).toBe(5);
        expect(report!.preferredX).toBe(50);
    });

    test('a vertical sequence carries one preferred position across every line it passes', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);

        let report = navigation(session, 'ArrowDown', false);
        expect(report!.destinationOffset).toBe(35);
        expect(report!.preferredEstablished).toBe(true);

        report = navigation(session, 'ArrowDown', false);
        // Line 2 is only 6 characters wide (x=0..60), so the aim is clamped to that line's own end. The *preferred*
        // position is still 50: a short line must not overwrite it (directive §6.1).
        expect(report!.destinationOffset).toBe(65);
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(50);

        report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('no-change');
        expect(report!.reason).toContain('no following eligible visual line');
        expect(caret(session).focusOffset).toBe(65);
    });

    test('the preferred horizontal position survives a shorter paragraph between two longer ones', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const firstText = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, firstText, 25);

        let report = navigation(session, 'ArrowDown', false);
        expect(report!.destinationOffset).toBe(55);
        expect(report!.preferredX).toBe(250);
        expect(report!.preferredEstablished).toBe(true);

        report = navigation(session, 'ArrowDown', false);
        // The third line of the first paragraph is 60 px wide, so the caret lands at its end rather than at x=250.
        expect(report!.destinationOffset).toBe(66);
        expect(report!.preferredX).toBe(250);
        expect(report!.preferredEstablished).toBe(false);

        report = navigation(session, 'ArrowDown', false);
        // The short middle paragraph is 50 px wide: the aim clamps to its end, and the preferred position is untouched.
        expect(report!.status).toBe('moved');
        expect(addressOf(report!.destinationContainer)).toBe('sections[0]/blocks[1]');
        expect(report!.destinationOffset).toBe(5);
        expect(report!.preferredX).toBe(250);
        expect(report!.blockSteps).toBe(1);

        report = navigation(session, 'ArrowDown', false);
        // Back into the third paragraph, at the preferred position rather than at the short line's end.
        expect(addressOf(report!.destinationContainer)).toBe('sections[0]/blocks[2]');
        expect(report!.destinationOffset).toBe(25);
        expect(report!.preferredX).toBe(250);
    });

    test('the first and last visual lines give a deterministic boundary no-change, never a wrap', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const firstText = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, firstText, 0);
        const nativeBefore = { node: native().focusNode, offset: native().focusOffset };
        const before = invariants(session);

        const up = navigation(session, 'ArrowUp', false);
        expect(up!.status).toBe('no-change');
        expect(up!.destinationContainer).toBeNull();
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 0, focusOffset: 0, direction: 'collapsed', collapsed: true,
        });
        // A key that moved nothing must not write the native selection, so no delayed `selectionchange` is provoked.
        expect(native().focusNode).toBe(nativeBefore.node);
        expect(native().focusOffset).toBe(nativeBefore.offset);
        expect(session.selectionCounters().navigationNoChanges).toBe(1);

        const lastText = at(root, [0, 2, 0, 0]) as Text;
        caretAt(session, lastText, 65);
        const down = navigation(session, 'ArrowDown', false);
        expect(down!.status).toBe('no-change');
        expect(caret(session).focusOffset).toBe(65);
        expect(invariants(session)).toEqual(before);
    });

    test('navigation into and out of an empty paragraph uses the renderer\'s caret affordance', () => {
        const { session } = stage(EMPTY_THEN, true);
        const root = session.projectedRoot()!;
        const affordance = at(root, [0, 0, 0]);
        const secondText = at(root, [0, 1, 0, 0]) as Text;

        caretAt(session, affordance, 0);
        expect(caret(session).focusOffset).toBe(0);
        expect(addressOf(session.selectionSummary().focusContainer)).toBe('sections[0]/blocks[0]');

        const down = navigation(session, 'ArrowDown', false);
        expect(down!.status).toBe('moved');
        expect(addressOf(down!.destinationContainer)).toBe('sections[0]/blocks[1]');
        // The caret's preferred position is the affordance's own left edge (x=0), so the next paragraph's start is
        // the nearest caret to it.
        expect(down!.destinationOffset).toBe(0);
        expect(down!.preferredX).toBe(0);

        const up = navigation(session, 'ArrowUp', false);
        expect(up!.status).toBe('moved');
        expect(addressOf(up!.destinationContainer)).toBe('sections[0]/blocks[0]');
        expect(up!.destinationOffset).toBe(0);
        expect(secondText.data).toBe('ab');
    });

    test('repeated vertical navigation in a long document stays inside the bounded resource line', () => {
        const { session } = stage(TALL_DOC, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);

        // 1518 characters at 30 per line is 51 visual lines. Stepping to the bottom of the document is 50 moves, and
        // each one is charged against the same allowances a short document uses.
        const lines = Math.ceil(TALL.length / charsPerLine);
        expect(lines).toBe(51);
        let offset = 5;
        for (let step = 0; step < lines - 1; step += 1) {
            const report = navigation(session, 'ArrowDown', false);
            expect(report!.status, 'step ' + step).toBe('moved');
            offset += 30;
            expect(report!.destinationOffset, 'step ' + step).toBe(offset);
            expect(report!.geometryQueries).toBeLessThanOrEqual(96);
            expect(report!.candidates).toBeLessThanOrEqual(48);
            expect(report!.bridgeConversions).toBeLessThanOrEqual(48);
        }
        expect(offset).toBe(5 + 30 * (lines - 1));
        expect(navigation(session, 'ArrowDown', false)!.status).toBe('no-change');
        expect(transactionInvocations).toBe(0);
    });
});

// ------------------------------------------------------------------ WP4: visual-line Home and End

describe('P.4.2a WP4: visual-line Home and End', () => {
    test('End stops at the rendered line\'s end rather than the paragraph\'s', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);

        const report = navigation(session, 'End', false);
        expect(report!.status).toBe('moved');
        expect(report!.gesture).toBe('lineEnd');
        // Offset 30 is the end of the first rendered line. The paragraph's own end is 66, so 30 cannot be a
        // paragraph-level answer.
        expect(report!.destinationOffset).toBe(30);
        expect(caret(session).focusOffset).toBe(30);
    });

    test('Home stops at the rendered line\'s start rather than the paragraph\'s', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);

        const report = navigation(session, 'Home', false);
        expect(report!.status).toBe('moved');
        expect(report!.gesture).toBe('lineStart');
        expect(report!.destinationOffset).toBe(30);
        expect(caret(session).focusOffset).toBe(30);
    });

    test('a soft-wrapped boundary keeps the two spellings distinguishable', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;

        // End of line 0 and Home of line 1 are the same logical offset. The canonical affinity - which this layer uses
        // and never redefines - is what distinguishes "the caret at the end of the line above" from "the caret at the
        // start of the line below", which is the presentation information directive §8.2 asks to be preserved.
        caretAt(session, text, 5);
        const end = navigation(session, 'End', false);
        expect(end!.destinationOffset).toBe(30);
        expect(end!.destinationAffinity).toBe('upstream');

        caretAt(session, text, 35);
        const home = navigation(session, 'Home', false);
        expect(home!.destinationOffset).toBe(30);
        expect(home!.destinationAffinity).toBe('downstream');
    });

    test('a caret this layer placed on a wrapped line stays on that line for the next key', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;

        // Offset 30 is both the end of line 0 and the start of line 1, and the browser hands the same canonical caret
        // back for either: an interior text offset is captured with the `downstream` affinity convention whatever line
        // the user was looking at. So the only thing that can answer "which line is this caret on" after a move is the
        // bounded presentation record this layer kept when it placed the caret (directive §8.2). Without it, End
        // followed by Home would answer that the caret already sits at the start of a line.
        caretAt(session, text, 5);
        const end = navigation(session, 'End', false);
        expect(end!.status).toBe('moved');
        expect(end!.destinationOffset).toBe(30);
        expect(end!.destinationAffinity).toBe('upstream');

        const home = navigation(session, 'Home', false);
        expect(home!.status, 'the caret was attributed to the line below the one it was placed on').toBe('moved');
        expect(home!.gesture).toBe('lineStart');
        expect(home!.destinationOffset).toBe(0);
        expect(caret(session).focusOffset).toBe(0);
    });

    test('a projection replacement releases the caret-line record', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);
        expect(navigation(session, 'End', false)!.destinationOffset).toBe(30);
        expect(navigation(session, 'Home', false)!.status).toBe('moved');

        // Taking the editing posture rebuilds the projection, which retires the record along with the geometry cache.
        // The caret the browser now reports is attributed to a line from geometry alone, and the two spellings of the
        // wrap are indistinguishable again - which is the documented limitation, not a silent guess.
        expect(session.setEditing(true)).toBe(true);
        relayout(session);
        const fresh = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, fresh, 30);
        const home = navigation(session, 'Home', false);
        expect(home!.status).toBe('no-change');
        expect(home!.reason).toContain('already at the start of its visual line');
    });

    test('Home and End at a line boundary move nothing', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        const home = navigation(session, 'Home', false);
        expect(home!.status).toBe('no-change');
        expect(home!.reason).toContain('already at the start of its visual line');
        expect(caret(session).focusOffset).toBe(0);
        expect(session.selectionCounters().navigationNoChanges).toBe(1);
    });

    test('Home and End on an empty paragraph move nothing', () => {
        const { session } = stage(EMPTY_THEN, true);
        const root = session.projectedRoot()!;
        caretAt(session, at(root, [0, 0, 0]), 0);

        expect(navigation(session, 'Home', false)!.status).toBe('no-change');
        expect(navigation(session, 'End', false)!.status).toBe('no-change');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 0, focusOffset: 0, direction: 'collapsed', collapsed: true,
        });
    });

    test('Shift + End and Shift + Home extend to the rendered line boundaries', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;

        // A forward selection over offsets 5..15, then Shift + End: the anchor stays, only the focus moves.
        selectAt(session, text, 5, 15);
        expect(caret(session).direction).toBe('forward');
        const extended = navigation(session, 'End', true);
        expect(extended!.status).toBe('moved');
        expect(extended!.destinationOffset).toBe(30);
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 5, focusOffset: 30, direction: 'forward', collapsed: false,
        });

        // A backward selection with anchor 35 and focus 25, then Shift + Home: the anchor stays at 35.
        selectAt(session, text, 35, 25);
        expect(caret(session).direction).toBe('backward');
        const backwards = navigation(session, 'Home', true);
        expect(backwards!.destinationOffset).toBe(0);
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 35, focusOffset: 0, direction: 'backward', collapsed: false,
        });
    });
});

// ------------------------------------------------------------------ WP5: word navigation

describe('P.4.2a WP5: word navigation', () => {
    test('Ctrl + Right skips whitespace and stops at the end of the next word', () => {
        const { session } = stage(WORDS_DOC, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        // hello(0-5) ' '(5-6) world(6-11) ' '(11-12) foo(12-15) ' '(15-16) bar(16-19)
        for (const expected of [5, 11, 15, 19]) {
            const report = navigation(session, 'ArrowRight', false, true);
            expect(report!.status).toBe('moved');
            expect(report!.gesture).toBe('wordForward');
            expect(report!.destinationOffset).toBe(expected);
        }
        const atEnd = navigation(session, 'ArrowRight', false, true);
        expect(atEnd!.status).toBe('no-change');
        expect(atEnd!.reason).toContain('end of the document story');
    });

    test('Ctrl + Right from inside a word goes to that word\'s end', () => {
        const { session } = stage(WORDS_DOC, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 2);
        expect(navigation(session, 'ArrowRight', false, true)!.destinationOffset).toBe(5);
    });

    test('Ctrl + Left stops at the start of the previous word', () => {
        const { session } = stage(WORDS_DOC, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 11);

        for (const expected of [6, 0]) {
            const report = navigation(session, 'ArrowLeft', false, true);
            expect(report!.status).toBe('moved');
            expect(report!.gesture).toBe('wordBackward');
            expect(report!.destinationOffset).toBe(expected);
        }
        expect(navigation(session, 'ArrowLeft', false, true)!.status).toBe('no-change');
    });

    test('a formatting-run boundary is not a word boundary', () => {
        const { session } = stage(SPLIT_WORD, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        // 'ab' is bold and 'cd' is not, but canonically they are one run of letters. The segmentation sees the
        // container's concatenated text, so the only word boundary is at 4 - not at the run boundary 2.
        const report = navigation(session, 'ArrowRight', false, true);
        expect(report!.destinationOffset).toBe(4);
        expect(report!.textCharsInspected).toBe(4);
    });

    test('punctuation and consecutive whitespace follow the published segmentation', () => {
        const { session } = stage(PUNCT_DOC, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        // 'a'(0-1) ','(1-2) ' '(2-3) 'b'(3-4) '.'(4-5): whitespace is stepped over, every other segment is a stop.
        for (const expected of [1, 2, 4, 5]) {
            expect(navigation(session, 'ArrowRight', false, true)!.destinationOffset).toBe(expected);
        }
    });

    test('a surrogate pair is one word and is never split', () => {
        const { session } = stage(EMOJI_DOC, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        // 'A' + U+1F60D + ' ' + 'B' is five UTF-16 units but four code points, and the canonical offsets below are
        // code points: A(0-1) U+1F60D(1-2) ' '(2-3) B(3-4). The segmentation works in UTF-16 and the bridge converts,
        // so a boundary the segmentation put between the two halves of the pair would be refused rather than adopted.
        expect(navigation(session, 'ArrowRight', false, true)!.destinationOffset).toBe(1);
        expect(navigation(session, 'ArrowRight', false, true)!.destinationOffset).toBe(2);
        expect(navigation(session, 'ArrowRight', false, true)!.destinationOffset).toBe(4);
    });

    test('a combining sequence is one unit and is never split', () => {
        const { session } = stage(COMBINING_DOC, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        // 'e' + U+0300 + 'x' is one grapheme cluster spanning offsets 0-3, then ' ' at 3-4 and 'y' at 4-5. The first
        // word boundary is therefore 3. Offset 1 would split the cluster from its combining mark, and the engine's
        // own caret rules are what make that a refusal rather than a destination the navigator might aim at.
        expect(navigation(session, 'ArrowRight', false, true)!.destinationOffset).toBe(3);
        expect(navigation(session, 'ArrowRight', false, true)!.destinationOffset).toBe(5);
    });

    test('Korean and Japanese text navigate to valid carets without splitting a character', () => {
        const { session } = stage(CJK_DOC, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);
        // '안녕hi' is 6 UTF-16 units and 6 code points. How many word stops ICU reports for Hangul and Kanji is
        // locale-dependent, so what is asserted is the invariant: every destination is a caret the bridge accepted,
        // offsets strictly increase, and the walk terminates at the document's end (directive §9: no locale-independent
        // claim is made).
        let offset = 0;
        let steps = 0;
        for (;;) {
            const report = navigation(session, 'ArrowRight', false, true);
            expect(report, 'step ' + steps).not.toBeNull();
            if (report!.status !== 'moved') {
                break;
            }
            expect(report!.destinationOffset, 'step ' + steps).toBeGreaterThan(offset);
            offset = report!.destinationOffset;
            steps += 1;
            expect(steps).toBeLessThanOrEqual(12);
        }
        expect(offset).toBe(6);
        expect(steps).toBeGreaterThan(0);
    });

    test('Ctrl + Shift extends and reduces a selection by words', () => {
        const { session } = stage(WORDS_DOC, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;

        selectAt(session, text, 0, 5);
        const extended = navigation(session, 'ArrowRight', true, true);
        expect(extended!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 0, focusOffset: 11, direction: 'forward', collapsed: false,
        });

        const reduced = navigation(session, 'ArrowLeft', true, true);
        expect(reduced!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 0, focusOffset: 6, direction: 'forward', collapsed: false,
        });
    });
});

// ------------------------------------------------------------------ WP6: document-boundary navigation

describe('P.4.2a WP6: document-boundary navigation', () => {
    test('Ctrl + End lands on the last caret the engine can establish', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const firstText = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, firstText, 5);

        const report = navigation(session, 'End', false, true);
        expect(report!.status).toBe('moved');
        expect(report!.gesture).toBe('documentEnd');
        expect(addressOf(report!.destinationContainer)).toBe('sections[0]/blocks[2]');
        expect(report!.destinationOffset).toBe(66);
        // The engine's own cursor is what proves this is the document's end; the DOM order only supplied a candidate.
        expect(report!.delegatedCalls).toBeGreaterThanOrEqual(1);
        expect(caret(session).focusOffset).toBe(66);
    });

    test('Ctrl + Home lands on the first caret the engine can establish', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const lastText = at(root, [0, 2, 0, 0]) as Text;
        caretAt(session, lastText, 25);

        const report = navigation(session, 'Home', false, true);
        expect(report!.status).toBe('moved');
        expect(report!.gesture).toBe('documentStart');
        expect(addressOf(report!.destinationContainer)).toBe('sections[0]/blocks[0]');
        expect(report!.destinationOffset).toBe(0);
    });

    test('Ctrl + Home and Ctrl + End at the document edge move nothing', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const firstText = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, firstText, 0);
        expect(navigation(session, 'Home', false, true)!.status).toBe('no-change');
        expect(navigation(session, 'End', false, true)!.destinationOffset).toBe(66);
        expect(navigation(session, 'End', false, true)!.status).toBe('no-change');
        expect(caret(session).focusOffset).toBe(66);
    });

    test('Ctrl + Shift + End and Ctrl + Shift + Home extend across paragraphs', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const firstText = at(root, [0, 0, 0, 0]) as Text;
        selectAt(session, firstText, 5, 15);

        const toEnd = navigation(session, 'End', true, true);
        expect(toEnd!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[2]',
            anchorOffset: 5, focusOffset: 66, direction: 'forward', collapsed: false,
        });

        const middleText = at(root, [0, 1, 0, 0]) as Text;
        caretAt(session, middleText, 3);
        const toStart = navigation(session, 'Home', true, true);
        expect(toStart!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[1]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 3, focusOffset: 0, direction: 'backward', collapsed: false,
        });
    });
});

// ------------------------------------------------------------------ WP7: selection semantics

describe('P.4.2a WP7: selection semantics and restoration', () => {
    test('an unshifted navigation on a forward selection collapses to the focus and moves in one step', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        selectAt(session, text, 5, 35);
        expect(caret(session).direction).toBe('forward');

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        // The reference endpoint is the focus (35), and the move is one line: 35 -> 65. Collapsing first and then
        // moving from the paragraph's start would have given a different destination.
        expect(report!.sourceOffset).toBe(35);
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 65, focusOffset: 65, direction: 'collapsed', collapsed: true,
        });
    });

    test('an unshifted navigation on a backward selection also collapses to the focus', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        selectAt(session, text, 35, 5);
        expect(caret(session).direction).toBe('backward');
        expect(caret(session).focusOffset).toBe(5);

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.sourceOffset).toBe(5);
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 35, focusOffset: 35, direction: 'collapsed', collapsed: true,
        });
    });

    test('Shift + Down extends a vertical selection and Shift + Up reduces it', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        selectAt(session, text, 5, 35);

        const extended = navigation(session, 'ArrowDown', true);
        expect(extended!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 5, focusOffset: 65, direction: 'forward', collapsed: false,
        });
        // The native selection is written base-first in anchor order, so the direction the user had is the direction
        // the browser is left with (directive §10.3).
        expect(native().anchorOffset).toBe(5);
        expect(native().focusOffset).toBe(65);

        const reduced = navigation(session, 'ArrowUp', true);
        expect(reduced!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 5, focusOffset: 35, direction: 'forward', collapsed: false,
        });

        // One more reduction takes the focus back onto the anchor, which collapses rather than reversing.
        expect(navigation(session, 'ArrowUp', true)!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 5, focusOffset: 5, direction: 'collapsed', collapsed: true,
        });
    });

    test('Shift navigation crosses the anchor and reverses the selection direction', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        selectAt(session, text, 35, 5);
        expect(caret(session).direction).toBe('backward');

        // Focus 5 moves down onto the anchor at 35, which collapses the selection rather than reversing it.
        const onto = navigation(session, 'ArrowDown', true);
        expect(onto!.status).toBe('moved');
        expect(caret(session).collapsed).toBe(true);
        expect(caret(session).focusOffset).toBe(35);

        // The next move takes the focus past the anchor, and the direction the engine publishes flips to forward.
        const past = navigation(session, 'ArrowDown', true);
        expect(past!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 35, focusOffset: 65, direction: 'forward', collapsed: false,
        });
        expect(native().anchorOffset).toBe(35);
        expect(native().focusOffset).toBe(65);
    });

    test('a vertical no-change leaves the native selection exactly where it was', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        selectAt(session, text, 5, 35);

        navigation(session, 'ArrowDown', false);
        navigation(session, 'ArrowDown', false);
        expect(caret(session).focusOffset).toBe(65);
        const anchor = native().anchorOffset;
        const focus = native().focusOffset;

        const atBottom = navigation(session, 'ArrowDown', false);
        expect(atBottom!.status).toBe('no-change');
        expect(native().anchorOffset).toBe(anchor);
        expect(native().focusOffset).toBe(focus);
        expect(caret(session).focusOffset).toBe(65);
    });
});

// ------------------------------------------------------------------ ownership, refusal and lifecycle

describe('P.4.2a ownership, refusal and lifecycle', () => {
    test('a caret outside the editor is left untouched', () => {
        const { session } = stage(HELLO, false);
        const outside = document.createElement('p');
        outside.textContent = 'not the editor';
        document.body.appendChild(outside);
        const text = outside.firstChild!;
        native().setBaseAndExtent(text, 2, text, 2);

        const report = navigation(session, 'ArrowDown', false);
        expect(report).toBeNull();
        const outcome = session.selectionNavigate('ArrowDown', false);
        expect(outcome.ok).toBe(false);
        expect(outcome.diagnostic!.code).toBe('selectionStale');
        expect(native().focusNode).toBe(text);
        expect(native().focusOffset).toBe(2);
        outside.remove();
    });

    test('a native selection that straddles the projection is refused', () => {
        const { session } = stage(HELLO, false);
        const inside = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        const outside = document.createElement('span');
        outside.textContent = 'outside';
        document.body.appendChild(outside);
        native().setBaseAndExtent(inside, 1, outside.firstChild!, 2);

        const outcome = session.selectionNavigate('ArrowDown', false);
        expect(outcome.ok).toBe(false);
        // The straddling pair is refused at the capture gate, before any navigation is attempted, so the code is the
        // capture's own: there is no selection inside the editor for the navigation to derive one from.
        expect(outcome.diagnostic!.code).toBe('selectionStale');
        expect(outcome.navigationStatus).toBe('refused');
        expect(navigation(session, 'ArrowDown', false)).toBeNull();
        outside.remove();
    });

    test('a projection changed outside this layer cannot authorize a navigation', () => {
        const { session } = stage(HELLO, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 2);
        const before = invariants(session);

        // The page changed in a way this layer did not author. The recovery that follows is the accepted P.3 path;
        // what matters here is that the tampering never became a navigation and never reached the document.
        text.nodeValue = 'Hello!';
        const outcome = session.selectionNavigate('ArrowDown', false);
        expect(outcome.ok).toBe(false);
        expect(outcome.navigationStatus).toBe('refused');
        expect(session.exportCanonical().text).toBe(before.bytes);
        expect(transactionInvocations).toBe(0);
    });

    test('an exhausted navigation allowance produces a bounded, typed refusal', () => {
        const { session } = stage(WRAPPED, true, { maxNavigationGeometryQueries: 1 });
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationBudgetExceeded');
        expect(report!.limit).toBe(1);
        // R1 (F-P42a-04): the allowance is charged *before* the query is issued. The projected root's box is the one
        // query the press was allowed, and the gate closes on the charge for the next one rather than after performing
        // it, so the reported count is the work actually done rather than the work that overshot.
        expect(report!.counted).toBe(1);
        expect(caret(session).focusOffset).toBe(5);
        expect(transactionInvocations).toBe(0);
    });

    test('an exhausted text-inspection allowance refuses word navigation rather than scanning the block', () => {
        const { session } = stage(WORDS_DOC, false, { maxNavigationTextChars: 4 });
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        const report = navigation(session, 'ArrowRight', false, true);
        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationBudgetExceeded');
        expect(report!.limit).toBe(4);
        // The charge is taken before the text is appended, so the count that hit the gate is the block's own length
        // rather than a partial scan.
        expect(report!.counted).toBe(19);
        expect(report!.textCharsInspected).toBe(19);
    });

    test('a geometry-less host refuses a visual-line destination rather than inventing one', () => {
        const { session } = stage(WRAPPED, false);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationCapabilityUnavailable');
        // Word and document-boundary navigation read no geometry at all, so the same host still answers them: the
        // capability refusal is scoped to the intents that actually need a layout, not applied to navigation as a whole.
        expect(navigation(session, 'ArrowRight', false, true)!.status).toBe('moved');
        expect(navigation(session, 'Home', false, true)!.destinationOffset).toBe(0);
    });

    test('replacing the document releases the preferred horizontal position', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        caretAt(session, at(root, [0, 0, 0, 0]) as Text, 25);
        expect(navigation(session, 'ArrowDown', false)!.preferredEstablished).toBe(true);

        expect(session.open(THREE).ok).toBe(true);
        const container = staged[staged.length - 1];
        paint(container, session.projectedRoot()!);
        relayout(session);
        caretAt(session, at(session.projectedRoot()!, [0, 0, 0, 0]) as Text, 25);

        const after = navigation(session, 'ArrowDown', false);
        expect(after!.preferredEstablished).toBe(true);
    });

    test('a canonical mutation releases the preferred horizontal position', () => {
        const { session } = stage(HELLO, true);
        expect(session.setEditing(true)).toBe(true);
        // Taking the editing posture rebuilds the projection, so the model has to measure the projection in force.
        relayout(session);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 2);
        expect(navigation(session, 'ArrowDown', false)!.status).toBe('no-change');

        const applied = session.transact({
            commands: insertAt(session, 0, 0, 'x'),
            gesture: 'type',
            selection: session.currentSelection()!,
            origin: 'intent',
        });
        expect(applied.ok).toBe(true);
        expect(transactionInvocations).toBe(1);
        expect(session.summary().snapshotGeneration).toBe(2);
        relayout(session);

        // The generations moved, so the old aim is obsolete even though the layout looks the same.
        caretAt(session, at(session.projectedRoot()!, [0, 0, 0, 0]) as Text, 2);
        expect(navigation(session, 'ArrowDown', false)!.preferredEstablished).toBe(true);
    });

    test('disposing the session releases navigation state', () => {
        const session = stage(HELLO, false).session;
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 2);
        expect(session.dispose()).toBe(true);
        const outcome = session.selectionNavigate('ArrowDown', false);
        expect(outcome.ok).toBe(false);
        expect(session.selectionNavigation()).toBeNull();
    });
});

// ------------------------------------------------------------------ R1 WP2: geometry cache ownership and release

describe('WE-M1.4-P.4.2a-R1 WP2: navigation geometry ownership and release (F-P42a-03)', () => {
    // Every case below populates the cache first, then inspects the navigator's published retention shape. Directive §5.4
    // asks for evidence that the references were *released*, which a "the stale entry was rejected" assertion does not give:
    // a generation check that merely declines to reuse an entry still keeps the projected element and its line records alive.
    // `navigationGeometry()` returns scalars only, so the observation is deterministic and never waits on a collector.

    /** Populate the one-entry line cache with the wrapped first paragraph's three visual lines. */
    function populate(session: EditorSession): void {
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);
        expect(navigation(session, 'ArrowDown', false)!.status).toBe('moved');
        expect(session.navigationGeometry().cacheEntry).toBe(true);
    }

    test('a warm sequence retains one entry and reuses it rather than clearing it each key', () => {
        const { session } = stage(THREE, true);
        expect(session.navigationGeometry().cacheEntry).toBe(false);
        populate(session);

        const retained = session.navigationGeometry();
        expect(retained.blockConnected).toBe(true);
        expect(retained.caretHintEntry).toBe(true);
        // `LONG` is 66 characters at 30 characters per line, so the block's own record is three lines. §5.3: the maximum
        // retained state is one block's line records, not a history of blocks.
        expect(retained.lineCount).toBe(3);

        const second = navigation(session, 'ArrowDown', false);
        expect(second!.status).toBe('moved');
        expect(second!.lineCacheHits).toBeGreaterThan(0);
        expect(session.navigationGeometry().lineCount).toBe(3);
        expect(session.navigationGeometry().blockConnected).toBe(true);
    });

    test('replacing the document releases the retained geometry', () => {
        const { session, container } = stage(THREE, true);
        populate(session);

        expect(session.open(HELLO).ok).toBe(true);
        paint(container, session.projectedRoot()!);
        relayout(session);

        const retained = session.navigationGeometry();
        expect(retained.cacheEntry).toBe(false);
        expect(retained.caretHintEntry).toBe(false);
        expect(retained.preferredEntry).toBe(false);
        expect(retained.lineCount).toBe(0);
    });

    test('replacing the document repeatedly does not accumulate line records', () => {
        const { session, container } = stage(THREE, true);
        for (let round = 0; round < 4; round += 1) {
            populate(session);
            expect(session.open(THREE).ok).toBe(true);
            paint(container, session.projectedRoot()!);
            relayout(session);
            // The count is the current block's own line count, never a running total across the rounds, and after each
            // replacement nothing at all is retained.
            expect(session.navigationGeometry().cacheEntry).toBe(false);
        }
        populate(session);
        expect(session.navigationGeometry().lineCount).toBe(3);
    });

    test('a projection replacement releases the geometry measured against the retired projection', () => {
        const { session } = stage(THREE, true);
        populate(session);
        const before = session.summary().projectionGeneration;

        // Taking the editing posture rebuilds the projection without changing the snapshot, which is the projection-
        // replacement boundary rather than the document-replacement one.
        expect(session.setEditing(true)).toBe(true);
        expect(session.summary().projectionGeneration).toBeGreaterThan(before);
        expect(session.navigationGeometry().cacheEntry).toBe(false);
    });

    test('an applied canonical mutation releases the obsolete geometry', () => {
        const { session } = stage(THREE, true);
        expect(session.setEditing(true)).toBe(true);
        relayout(session);
        populate(session);

        const applied = session.transact({
            commands: insertAt(session, 0, 0, 'x'),
            gesture: 'type',
            selection: session.currentSelection()!,
            origin: 'intent',
        });
        expect(applied.ok).toBe(true);
        expect(session.summary().snapshotGeneration).toBe(2);
        expect(session.navigationGeometry().cacheEntry).toBe(false);
        expect(session.navigationGeometry().caretHintEntry).toBe(false);
    });

    test('a layout invalidation releases the stale record before a new one is measured', () => {
        const { session } = stage(THREE, true);
        populate(session);
        expect(session.navigationGeometry().lineCount).toBe(3);

        // The modelled viewport narrows from 300px to 200px, so the same paragraph now occupies four visual lines and
        // every box the cache holds is wrong. The witness mismatch is itself a release, and the re-measured record replaces
        // it rather than extending it.
        relayout(session, 200);
        const after = navigation(session, 'ArrowDown', false);
        expect(after!.status).toBe('moved');
        expect(after!.lineCacheHits).toBe(0);
        expect(session.navigationGeometry().lineCount).toBe(4);
    });

    test('losing selection ownership releases the navigation-owned geometry', () => {
        const { session } = stage(THREE, true);
        populate(session);

        // The browser is left with no selection at all, so this layer no longer owns a caret and the geometry measured
        // for it is navigation-owned state with no owner.
        native().removeAllRanges();
        const captured = session.selectionCapture();
        expect(captured.ok).toBe(false);
        expect(session.navigationGeometry().cacheEntry).toBe(false);
        expect(session.navigationGeometry().caretHintEntry).toBe(false);
    });

    test('disposing the session after the cache is populated releases everything it retained', () => {
        const { session } = stage(THREE, true);
        populate(session);
        expect(session.navigationGeometry().cacheEntry).toBe(true);

        expect(session.dispose()).toBe(true);
        const retained = session.navigationGeometry();
        expect(retained.cacheEntry).toBe(false);
        expect(retained.caretHintEntry).toBe(false);
        expect(retained.preferredEntry).toBe(false);
        expect(retained.lineCount).toBe(0);
    });

    test('repeated disposal and repeated release leave the same released state', () => {
        const { session } = stage(THREE, true);
        populate(session);
        expect(session.dispose()).toBe(true);
        // A second disposal is refused, and it must not resurrect or half-release anything.
        expect(session.dispose()).toBe(false);
        expect(session.navigationGeometry().cacheEntry).toBe(false);

        const fresh = stage(THREE, true).session;
        populate(fresh);
        // Release is idempotent: the lifecycle boundaries fire in sequence, and a boundary that finds nothing retained
        // is not an error and does not disturb the released state.
        fresh.open(HELLO);
        fresh.setEditing(true);
        native().removeAllRanges();
        fresh.selectionCapture();
        expect(fresh.navigationGeometry().cacheEntry).toBe(false);
        expect(fresh.navigationGeometry().lineCount).toBe(0);
    });
});

// ------------------------------------------------------------------ WP8: scrolling and caret visibility

describe('P.4.2a WP8: scrolling and caret visibility', () => {
    test('a caret moved below the viewport scrolls the document, and the scroll is not animated', () => {
        const { session } = stage(TALL_DOC, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);

        // The modelled viewport is 768 px tall and each line is 20 px, so the caret leaves the screen around the
        // 38th line. The assertion is that a scroll happened, not which line it happened on.
        let scrolled = 0;
        for (let step = 0; step < 45; step += 1) {
            const report = navigation(session, 'ArrowDown', false);
            expect(report!.status, 'step ' + step).toBe('moved');
            if (report!.scrollStatus === 'scrolled') {
                scrolled += 1;
            }
        }
        expect(scrolled).toBeGreaterThan(0);
        const entry = scrolls[0];
        // `behavior: 'auto'` is explicit: the Playground's reboot sheet sets `scroll-behavior: smooth`, and an
        // animated scroll started by one keypress would still be in flight when the next one measures its caret.
        expect(entry.behavior).toBe('auto');
        expect(entry.top).toBeGreaterThan(0);
        // A vertical move inside a document narrower than the viewport must never cause a horizontal jump.
        expect(entry.left).toBe(0);
        expect(transactionInvocations).toBe(0);
    });

    test('a caret already on screen costs no scroll', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.scrollStatus).toBe('visible');
        expect(scrolls.length).toBe(0);
    });

    test('navigation follows the layout after the content width changes', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5);
        expect(navigation(session, 'ArrowDown', false)!.destinationOffset).toBe(35);

        // The content width narrows from 300 to 200, so twenty characters now fit a line. The destination is re-measured
        // from the new geometry rather than carried over from the old one.
        relayout(session, 200);
        caretAt(session, text, 5);
        const after = navigation(session, 'ArrowDown', false);
        expect(after!.status).toBe('moved');
        expect(after!.destinationOffset).toBe(25);
    });
});

// ------------------------------------------------------------------ editing integration

describe('P.4.2a editing integration', () => {
    test('typing immediately after a vertical move inserts at the destination', () => {
        const { session } = stage(THREE, true);
        expect(session.setEditing(true)).toBe(true);
        relayout(session);
        const root = session.projectedRoot()!;
        caretAt(session, at(root, [0, 0, 0, 0]) as Text, 25);

        const moved = navigation(session, 'ArrowDown', false);
        expect(moved!.status).toBe('moved');
        expect(moved!.destinationOffset).toBe(55);
        relayout(session);
        expect(caret(session).focusOffset).toBe(55);

        const applied = session.transact({
            commands: insertAt(session, 0, 55, 'Z'),
            gesture: 'type',
            selection: session.currentSelection()!,
            origin: 'intent',
        });
        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(transactionInvocations).toBe(1);

        const exported = session.exportCanonical();
        expect(exported.ok).toBe(true);
        expect(exported.text).toContain('Z');
    });

    test('deletion immediately after a word move deletes the range the keyboard selected', () => {
        const { session } = stage(WORDS_DOC, false);
        expect(session.setEditing(true)).toBe(true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        const extended = navigation(session, 'ArrowRight', true, true);
        expect(extended!.status).toBe('moved');
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[0]',
            anchorOffset: 0, focusOffset: 5, direction: 'forward', collapsed: false,
        });

        const applied = session.transact({
            commands: deleteOver(session, 0, 0, 5),
            gesture: 'delete-selection',
            selection: session.currentSelection()!,
            origin: 'intent',
        });
        expect(applied.ok).toBe(true);
        expect(transactionInvocations).toBe(1);
        const exported = session.exportCanonical();
        expect(exported.ok).toBe(true);
        expect(exported.text).toContain(' world foo bar');
        expect(exported.text).not.toContain('hello');
    });

    test('formatting applies to a selection created by Shift navigation', () => {
        const { session } = stage(WORDS_DOC, false);
        expect(session.setEditing(true)).toBe(true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        const extended = navigation(session, 'ArrowRight', true, true);
        expect(extended!.status).toBe('moved');
        expect(session.toolbarState().selection).toBe('available');

        const formatted = session.toggleMark('bold');
        expect(formatted.ok).toBe(true);
        expect(transactionInvocations).toBe(1);
        expect(session.formattingCounters().dispatches).toBe(1);
    });

    test('a navigation that moved the caret retires the retained toolbar command target', () => {
        const { session } = stage(WORDS_DOC, false);
        expect(session.setEditing(true)).toBe(true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        selectAt(session, text, 0, 5);
        expect(session.captureCommandTarget()).toBe(true);
        expect(session.toolbarState().selection).toBe('available');

        const moved = navigation(session, 'ArrowRight', false, true);
        expect(moved!.status).toBe('moved');
        // The toolbar now reads the selection the keyboard actually left behind, not the range the control captured
        // before the caret moved (directive §10.5: no stale formatting command target).
        expect(session.toolbarState().selection).toBe('collapsed');

        // A no-change retires nothing, because nothing moved. The selection is spelled backwards so the focus endpoint
        // is already at the document start and Ctrl+Left can report `no-change` without an intervening caret move - a
        // caret move would itself invalidate the retained target, which is a different accepted P.3 rule.
        selectAt(session, text, 5, 0);
        expect(session.captureCommandTarget()).toBe(true);
        expect(navigation(session, 'ArrowLeft', false, true)!.status).toBe('no-change');
        expect(session.toolbarState().selection).toBe('available');
    });

    test('a navigation key outside the editing context is left to the browser untouched', () => {
        const { session } = stage(THREE, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 25);
        const before = invariants(session);

        // The projection was never made an editing host, so this layer owns the caret but not the keystroke.
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))).toBe(true);
        expect(session.selectionNavigation()).toBeNull();
        expect(session.selectionCounters().navigations).toBe(0);
        expect(caret(session).focusOffset).toBe(25);
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    test('navigation is refused while the editing host has withdrawn, and the document is untouched', () => {
        const { session } = stage(THREE, true);
        expect(session.setEditing(true)).toBe(true);
        relayout(session);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 25);
        // `setEditing` reports whether the request succeeded; the withdrawal itself is read back through `isEditing`.
        expect(session.setEditing(false)).toBe(true);
        expect(session.isEditing()).toBe(false);

        // Directive §14.2 item 43. The accepted F-P3-02 scoping is kept literally by P.4.2a: outside the owned editing
        // context a navigation key is not claimed at all, so the browser keeps its own page behaviour and this layer
        // records nothing. The caret the editor still owns is where it was, and the document is untouched.
        const before = invariants(session);
        expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))).toBe(true);
        expect(session.selectionNavigation()).toBeNull();
        expect(session.selectionCounters().navigations).toBe(0);
        expect(caret(session).focusOffset).toBe(25);
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });
});

// ------------------------------------------------------------------ WP9: resource bounds and measured workloads

describe('P.4.2a WP9: bounded resource accounting and measured navigation workloads', () => {
    // Directive §12 asks for two different things, and this block keeps them apart.
    //
    // *Correctness gates* are the resource counts: they are deterministic, they are charged against the published
    // allowances, and the case below asserts that a single keypress costs the same amount of geometry work in a 5 000
    // character document as in a 137 character one. That is the property "no unrestricted full-document scan per keypress"
    // actually means, and it is testable without a stopwatch.
    //
    // *Measurements* are the timing columns. They are recorded for the completion record and deliberately not asserted
    // on, because §12 forbids machine-dependent timing as a correctness gate.
    const FIVE_K = LONG.repeat(75) + 'abcdefghij'.repeat(5); // 4 950 + 50 = 5 000 characters
    const TWENTY_K = LONG.repeat(303) + 'xy'; // 19 998 + 2 = 20 000 characters
    const RUNS_DOC = flowDocument([paragraph('p1', [
        run('alpha beta '), run('gamma delta ', ['bold']), run('epsilon zeta '),
        run('theta iota ', ['italic']), run('kappa lambda '),
    ])]); // 60 characters, five runs, two visual lines

    /** One measured navigation: the report the controller published, plus the wall time it took to produce. */
    function measure(session: EditorSession, key: string, shift: boolean, control: boolean): {
        report: NavigationReport; resolutionMs: number; totalMs: number;
    } {
        const totalStart = performance.now();
        session.selectionNavigate(key, shift, control);
        const resolutionEnd = performance.now();
        const report = session.selectionNavigation();
        if (report === null) {
            throw new Error('the probe must publish a navigation report');
        }
        return { report, resolutionMs: resolutionEnd - totalStart, totalMs: performance.now() - totalStart };
    }

    test('one keypress costs the same caret-discovery work whatever the document length', () => {
        // The gate. Geometry queries, hit tests, candidate caret destinations, bridge conversions and delegated engine
        // calls are document-independent: navigation discovers the lines around the current caret rather than scanning
        // the projection.
        //
        // One count does grow with the document, and the honest record matters more than a tidy one. `traversal` counts
        // the rects a single `getClientRects()` over the *current block* returns, which is one per rendered line of that
        // block: 3 for the 137-character document, 167 for 5 000 characters, 667 for 20 000. That is bounded by
        // `maxNavigationTraversal` with typed exhaustion, and the visual-line cache below absorbs it from the second
        // press in a block onwards.
        const short = stage(THREE, true);
        caretAt(short.session, at(short.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        const shortPress = navigation(short.session, 'ArrowDown', false)!;

        const big = stage(flowDocument([paragraph('p1', [run(FIVE_K)])]), true);
        caretAt(big.session, at(big.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        const bigPress = navigation(big.session, 'ArrowDown', false)!;

        expect(shortPress.status).toBe('moved');
        expect(bigPress.status).toBe('moved');
        expect(bigPress.geometryQueries).toBe(shortPress.geometryQueries);
        expect(bigPress.hitTests).toBe(shortPress.hitTests);
        expect(bigPress.candidates).toBe(shortPress.candidates);
        expect(bigPress.bridgeConversions).toBe(shortPress.bridgeConversions);
        expect(bigPress.delegatedCalls).toBe(shortPress.delegatedCalls);
        expect(bigPress.traversal).toBeGreaterThan(shortPress.traversal);

        // And every count sits inside the published allowance rather than merely matching each other.
        const allowances = big.session.presentationAllowances();
        expect(bigPress.geometryQueries).toBeLessThanOrEqual(allowances.maxNavigationGeometryQueries);
        expect(bigPress.candidates).toBeLessThanOrEqual(allowances.maxNavigationCandidates);
        expect(bigPress.traversal).toBeLessThanOrEqual(allowances.maxNavigationTraversal);
        expect(transactionInvocations).toBe(0);
    });

    test('the visual-line cache absorbs the per-block line enumeration, and a layout change invalidates it', () => {
        // Directive §12: "If caching is introduced, qualify it by the active snapshot and projection, invalidate it when
        // relevant layout changes occur, account for its retained entries and release obsolete DOM references." A second
        // press in the same block re-reads one witness box instead of enumerating the block's rendered lines again. A
        // viewport resize moves neither generation, so the witness box is the only thing that catches it - which is why
        // the cache is validated rather than merely keyed.
        const big = stage(flowDocument([paragraph('p1', [run(FIVE_K)])]), true);
        caretAt(big.session, at(big.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);

        const first = navigation(big.session, 'ArrowDown', false)!;
        const second = navigation(big.session, 'ArrowDown', false)!;
        expect(first.status).toBe('moved');
        expect(second.status).toBe('moved');
        expect(first.lineCacheHits).toBe(0);
        expect(first.traversal).toBeGreaterThan(0);
        expect(second.lineCacheHits).toBeGreaterThan(0);
        expect(second.traversal).toBe(0);
        expect(second.geometryQueries).toBeLessThan(first.geometryQueries);

        // A narrower content width re-wraps the paragraph without touching either generation.
        relayout(big.session, 200);
        const third = navigation(big.session, 'ArrowDown', false)!;
        expect(third.status).toBe('moved');
        expect(third.lineCacheHits).toBe(0);
        expect(third.traversal).toBeGreaterThan(0);

        // The cache holds plain numbers, so disposing the session cannot leave geometry or DOM references behind.
        big.session.dispose();
        expect(transactionInvocations).toBe(0);
    });

    test('word navigation charges text inspection against the published allowance', () => {
        // The word mechanism segments the *current block's* projected text, so §12's "keep text inspection within
        // documented resource limits" is a limit on `textCharsInspected` rather than on the paragraph. A block whose
        // text is larger than `maxNavigationTextChars` is refused before its text is assembled - the typed exhaustion
        // §12 requires - rather than silently truncated or segmented whole.
        const allowances = stage(WORDS_DOC, false).session.presentationAllowances();

        const short = stage(WORDS_DOC, false);
        caretAt(short.session, at(short.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 0);
        const shortPress = navigation(short.session, 'ArrowRight', false, true)!;
        expect(shortPress.status).toBe('moved');
        expect(shortPress.textCharsInspected).toBeLessThanOrEqual(allowances.maxNavigationTextChars);

        // A 5 000-character paragraph is inside the allowance, so it is segmented and moved.
        const five = stage(flowDocument([paragraph('p1', [run(FIVE_K)])]), false);
        caretAt(five.session, at(five.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 0);
        const fivePress = navigation(five.session, 'ArrowRight', false, true)!;
        expect(fivePress.status).toBe('moved');
        expect(fivePress.textCharsInspected).toBe(FIVE_K.length);
        expect(fivePress.textCharsInspected).toBeLessThanOrEqual(allowances.maxNavigationTextChars);

        // A 20 000-character paragraph is outside it. The refusal names the limit and the amount that would have been
        // charged, and no segmentation work happens at all.
        const twenty = stage(flowDocument([paragraph('p1', [run(TWENTY_K)])]), false);
        caretAt(twenty.session, at(twenty.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 0);
        const twentyPress = navigation(twenty.session, 'ArrowRight', false, true)!;
        expect(twentyPress.status).toBe('refused');
        expect(twentyPress.code).toBe('navigationBudgetExceeded');
        expect(twentyPress.limit).toBe(allowances.maxNavigationTextChars);
        expect(twentyPress.counted).toBe(TWENTY_K.length);
        expect(twentyPress.segments).toBe(0);
        expect(twentyPress.destinationContainer).toBeNull();
        expect(transactionInvocations).toBe(0);
    });

    test('the measured workload table for the completion record', () => {
        // Recorded, not asserted: §12 wants the numbers, and forbids using them as gates. Each row is one press of one
        // key against one fixture, read from the controller's own single-slot report.
        const rows: string[] = [];
        const header = [
            'workload', 'chars', 'key', 'status', 'geometryQueries', 'hitTests', 'candidates', 'lineSteps',
            'blockSteps', 'bridgeConversions', 'delegatedCalls', 'textChars', 'segments', 'traversal',
            'lineCacheHits', 'resolutionMs', 'totalMs',
        ];
        rows.push(header.join('\t'));

        const record = (label: string, chars: number, key: string, shift: boolean, control: boolean,
            session: EditorSession): void => {
            const measured = measure(session, key, shift, control);
            const report = measured.report;
            rows.push([
                label, String(chars), key, report.status, String(report.geometryQueries), String(report.hitTests),
                String(report.candidates), String(report.lineSteps), String(report.blockSteps),
                String(report.bridgeConversions), String(report.delegatedCalls), String(report.textCharsInspected),
                String(report.segments), String(report.traversal), String(report.lineCacheHits),
                measured.resolutionMs.toFixed(3), measured.totalMs.toFixed(3),
            ].join('\t'));
        };

        // Short paragraphs.
        const three = stage(THREE, true);
        caretAt(three.session, at(three.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        record('short paragraphs, Down', 137, 'ArrowDown', false, false, three.session);

        // 5 000-character wrapped content.
        const five = stage(flowDocument([paragraph('p1', [run(FIVE_K)])]), true);
        caretAt(five.session, at(five.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        record('5 000-character wrapped content, Down', FIVE_K.length, 'ArrowDown', false, false, five.session);

        // 20 000-character wrapped content.
        const twenty = stage(flowDocument([paragraph('p1', [run(TWENTY_K)])]), true);
        caretAt(twenty.session, at(twenty.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        record('20 000-character wrapped content, Down', TWENTY_K.length, 'ArrowDown', false, false, twenty.session);

        // Multiple formatted runs, crossing a run boundary.
        const runs = stage(RUNS_DOC, true);
        caretAt(runs.session, at(runs.session.projectedRoot()!, [0, 0, 1, 0]) as Text, 5);
        record('five formatted runs, Down across a run boundary', 60, 'ArrowDown', false, false, runs.session);

        // Repeated Up/Down navigation in a long document: the preferred position is carried, not re-established.
        const tall = stage(TALL_DOC, true);
        caretAt(tall.session, at(tall.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        for (let press = 0; press < 10; press += 1) {
            record('repeated Down ' + (press + 1), TALL.length, 'ArrowDown', false, false, tall.session);
        }

        // Repeated word navigation.
        const words = stage(WORDS_DOC, false);
        caretAt(words.session, at(words.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 0);
        for (let press = 0; press < 3; press += 1) {
            record('repeated Ctrl+Right ' + (press + 1), 19, 'ArrowRight', false, true, words.session);
        }

        // Repeated Shift selection extension.
        const extending = stage(THREE, true);
        caretAt(extending.session, at(extending.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        for (let press = 0; press < 3; press += 1) {
            record('repeated Shift+Down ' + (press + 1), 137, 'ArrowDown', true, false, extending.session);
        }

        // Navigation after a viewport resize.
        const resized = stage(WRAPPED, true);
        caretAt(resized.session, at(resized.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        relayout(resized.session, 200);
        caretAt(resized.session, at(resized.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        record('after a 300px to 200px resize, Down', 66, 'ArrowDown', false, false, resized.session);

        // Navigation-only workloads must not have touched the document at any point in the table.
        expect(transactionInvocations).toBe(0);
        process.stdout.write('\n[P.4.2a WP9 measured navigation workloads]\n' + rows.join('\n') + '\n');
    });

    test('the R1 reconciled workload table for the completion record', () => {
        // R1 directive §8.1: the P.4.2a table let a reader conflate line-box cache reuse with "no work at all". This
        // table separates the three things that were being mixed - line-box cache hits, line-box cache misses and
        // structural traversal steps - states the allowance each row was measured under, and adds the native write and
        // readback work R1-05 introduced. Recorded, not asserted: §12 forbids timing-dependent pass/fail gates.
        const rows: string[] = [];
        const header = [
            'workload', 'chars', 'key', 'status', 'geometryQueries', 'lineGroupComparisons', 'traversal', 'hitTests',
            'candidates', 'bridgeConversions', 'delegatedCalls', 'lineCacheHits', 'lineCacheMisses', 'nativeWrites',
            'nativeReadbacks', 'readbackMismatches', 'readbackLineChecks', 'readbackGeometryQueries',
            'allowGeometry', 'allowCandidates', 'allowTraversal',
            'allowGroup', 'resolutionMs', 'totalMs',
        ];
        rows.push(header.join('\t'));

        const record = (label: string, chars: number, key: string, shift: boolean, control: boolean,
            session: EditorSession): void => {
            const before = session.selectionCounters();
            const measured = measure(session, key, shift, control);
            const after = session.selectionCounters();
            const report = measured.report;
            rows.push([
                label, String(chars), key, report.status, String(report.geometryQueries),
                String(report.lineGroupComparisons), String(report.traversal), String(report.hitTests),
                String(report.candidates), String(report.bridgeConversions), String(report.delegatedCalls),
                String(report.lineCacheHits), String(report.lineCacheMisses),
                String(after.nativeWrites - before.nativeWrites),
                String(after.nativeReadbacks - before.nativeReadbacks),
                String(after.readbackMismatches - before.readbackMismatches),
                String(after.readbackLineChecks - before.readbackLineChecks),
                String(after.readbackGeometryQueries - before.readbackGeometryQueries),
                String(DEFAULT_ALLOWANCES.maxNavigationGeometryQueries),
                String(DEFAULT_ALLOWANCES.maxNavigationCandidates),
                String(DEFAULT_ALLOWANCES.maxNavigationTraversal),
                String(DEFAULT_ALLOWANCES.maxNavigationLineGroupComparisons),
                measured.resolutionMs.toFixed(3), measured.totalMs.toFixed(3),
            ].join('\t'));
        };

        // A short wrapped paragraph: 66 characters over three rendered lines.
        const short = stage(WRAPPED, true);
        caretAt(short.session, at(short.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 35);
        record('short wrapped paragraph, cold Down', 66, 'ArrowDown', false, false, short.session);
        record('short wrapped paragraph, warm Down', 66, 'ArrowDown', false, false, short.session);

        // Approximately 5 000 characters of wrapped content.
        const five = stage(flowDocument([paragraph('p1', [run(FIVE_K)])]), true);
        caretAt(five.session, at(five.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        record('5 000-character wrapped paragraph, cold Down', FIVE_K.length, 'ArrowDown', false, false,
            five.session);
        record('5 000-character wrapped paragraph, warm Down', FIVE_K.length, 'ArrowDown', false, false,
            five.session);

        // Approximately 20 000 characters of wrapped content.
        const twenty = stage(flowDocument([paragraph('p1', [run(TWENTY_K)])]), true);
        caretAt(twenty.session, at(twenty.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        record('20 000-character wrapped paragraph, cold Down', TWENTY_K.length, 'ArrowDown', false, false,
            twenty.session);
        record('20 000-character wrapped paragraph, warm Down', TWENTY_K.length, 'ArrowDown', false, false,
            twenty.session);

        // Repeated warm vertical navigation in one tall paragraph: the aim is carried and the line boxes are reused.
        const tall = stage(TALL_DOC, true);
        caretAt(tall.session, at(tall.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        for (let press = 0; press < 6; press += 1) {
            record('repeated warm Down ' + (press + 1), TALL.length, 'ArrowDown', false, false, tall.session);
        }

        // Shift-modified vertical navigation, which publishes a noncollapsed selection.
        const shifted = stage(THREE, true);
        caretAt(shifted.session, at(shifted.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        for (let press = 0; press < 3; press += 1) {
            record('Shift+Down ' + (press + 1), 137, 'ArrowDown', true, false, shifted.session);
        }

        // Word navigation, which reads no geometry at all.
        const words = stage(WORDS_DOC, false);
        caretAt(words.session, at(words.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 0);
        for (let press = 0; press < 3; press += 1) {
            record('Ctrl+Right ' + (press + 1), 19, 'ArrowRight', false, true, words.session);
        }

        // Layout invalidation followed by navigation: the cached witness stops matching, the entry is released and
        // re-measured, so the press after the invalidation is a miss rather than a hit.
        const invalidated = stage(WRAPPED, true);
        caretAt(invalidated.session, at(invalidated.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 35);
        record('before invalidation, Down', 66, 'ArrowDown', false, false, invalidated.session);
        relayout(invalidated.session, 200);
        caretAt(invalidated.session, at(invalidated.session.projectedRoot()!, [0, 0, 0, 0]) as Text, 5);
        record('after a 300px to 200px invalidation, Down', 66, 'ArrowDown', false, false,
            invalidated.session);

        expect(transactionInvocations).toBe(0);
        process.stdout.write('\n[P.4.2a-R1 reconciled navigation workloads]\n' + rows.join('\n') + '\n');
    });
});

// ------------------------------------------------------------------ P.4.2a-R1 priority 1

describe('P.4.2a-R1 priority 1: the preferred horizontal caret position lifecycle', () => {
    // F-P42a-02 is the product-owner report: the horizontal aim the first vertical sequence established kept governing
    // every later one, so a caret the user had deliberately repositioned was moved back to the old aim. The fixture is
    // the report's own: three visual lines of 11, 9 and 15 characters. Under the 10px model those lines are 110px,
    // 90px and 150px wide, so the middle line is narrower than the second sequence aims at and the last is wide enough
    // to recover it. Every offset below is counted by hand from the fixture text.

    /** Which paragraph the caret is on and how far along it, spelled out for the assertions below. */
    function caretLine(session: EditorSession): { block: number; offset: number; } {
        const summary = session.selectionSummary();
        const container = summary.focusContainer;
        return {
            block: container === null ? -1 : container.path[1].index,
            offset: summary.focusOffset,
        };
    }

    test('the product-owner sequence: a manual reposition establishes a new preferred position', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, at(root, [0, 2, 0, 0]) as Text, 5);
        const before = invariants(session);
        expect(caretLine(session)).toEqual({ block: 2, offset: 5 });

        // Step 2: Up, line 3 offset 5 -> line 2 offset 5. The aim is established at x=50.
        let report = navigation(session, 'ArrowUp', false);
        expect(report!.status).toBe('moved');
        expect(caretLine(session)).toEqual({ block: 1, offset: 5 });
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(50);

        // Step 3: Up, line 2 offset 5 -> line 1 offset 5, carrying the same aim.
        report = navigation(session, 'ArrowUp', false);
        expect(caretLine(session)).toEqual({ block: 0, offset: 5 });
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(50);

        // Step 4: the user repositions the caret by hand to line 1 offset 10.
        caretAt(session, at(root, [0, 0, 0, 0]) as Text, 10);
        expect(caretLine(session)).toEqual({ block: 0, offset: 10 });

        // Step 5: Down, line 1 offset 10 -> line 2 offset 9, which is that line's end. The aim is re-established at
        // x=100 rather than inherited from the sequence that ended at step 3.
        report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(caretLine(session)).toEqual({ block: 1, offset: 9 });
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(100);

        // Step 6: Down, line 2 offset 9 -> line 3 offset 10: the aim is recovered on a line wide enough for it,
        // not replaced by the short line's endpoint.
        report = navigation(session, 'ArrowDown', false);
        expect(caretLine(session)).toEqual({ block: 2, offset: 10 });
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(100);

        // Step 7: Up, line 3 offset 10 -> line 2 offset 9.
        report = navigation(session, 'ArrowUp', false);
        expect(caretLine(session)).toEqual({ block: 1, offset: 9 });

        // Step 8: Up, line 2 offset 9 -> line 1 offset 10.
        report = navigation(session, 'ArrowUp', false);
        expect(caretLine(session)).toEqual({ block: 0, offset: 10 });

        // Navigation-only throughout (directive §14.3, re-asserted for the R1 sequence).
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    // The rest of the directive's N-R1 table. N-R1-12 (proportional fonts) is deliberately absent: this file's layout
    // model is monospaced by construction, so a proportional line could only be faked here, and that row is covered
    // against a real renderer in `e2e/playground/navigation.spec.ts`.

    /** The projected text of one of the R1 fixture's three paragraphs. */
    function r1Text(root: HTMLElement, block: number): Text {
        return at(root, [0, block, 0, 0]) as Text;
    }

    test('N-R1-01: a mouse repositioning between two vertical sequences retakes the aim', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 5);
        expect(navigation(session, 'ArrowUp', false)!.status).toBe('moved');
        expect(navigation(session, 'ArrowUp', false)!.status).toBe('moved');
        expect(caretLine(session)).toEqual({ block: 0, offset: 5 });

        // A click at line 1 offset 2 - far left of the x=50 the first sequence was holding.
        caretAt(session, r1Text(root, 0), 2);
        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(20);
        expect(caretLine(session)).toEqual({ block: 1, offset: 2 });
        expect(navigation(session, 'ArrowDown', false)!.preferredX).toBe(20);
        expect(caretLine(session)).toEqual({ block: 2, offset: 2 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-02: a Left/Right repositioning between two vertical sequences retakes the aim', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 5);
        expect(navigation(session, 'ArrowUp', false)!.status).toBe('moved');
        expect(caretLine(session)).toEqual({ block: 1, offset: 5 });

        // Two logical grapheme moves. They are horizontal caret movements, so the sequence in force ends with them.
        expect(navigation(session, 'ArrowLeft', false)!.status).toBe('moved');
        expect(navigation(session, 'ArrowLeft', false)!.status).toBe('moved');
        expect(caretLine(session)).toEqual({ block: 1, offset: 3 });

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(30);
        expect(caretLine(session)).toEqual({ block: 2, offset: 3 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-03: a vertical move onto a line narrower than the aim lands at that line\'s end', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 12); // x=120, wider than the 90px line above
        const report = navigation(session, 'ArrowUp', false);
        expect(report!.status).toBe('moved');
        // Line 2 holds 9 characters, so offset 9 is its end. The aim itself stays at 120: only the browser-local hit
        // test is clamped, never a canonical coordinate.
        expect(caretLine(session)).toEqual({ block: 1, offset: 9 });
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(120);
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-04: the aim is recovered on the next line wide enough for it', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 12);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(120);
        expect(caretLine(session)).toEqual({ block: 1, offset: 9 });

        // Back down onto the 15-character line: the caret returns to offset 12 rather than to the short line's endpoint.
        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(120);
        expect(caretLine(session)).toEqual({ block: 2, offset: 12 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-05: three independent vertical sequences each carry their own aim', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;

        // Sequence A: x=50.
        caretAt(session, r1Text(root, 2), 5);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(50);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 0, offset: 5 });

        // Sequence B: x=140, which is wider than both lines above it, so both land at their ends.
        caretAt(session, r1Text(root, 2), 14);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(140);
        expect(caretLine(session)).toEqual({ block: 1, offset: 9 });
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(140);
        expect(caretLine(session)).toEqual({ block: 0, offset: 11 });

        // Sequence C: x=20 on the way back down.
        caretAt(session, r1Text(root, 0), 2);
        expect(navigation(session, 'ArrowDown', false)!.preferredX).toBe(20);
        expect(caretLine(session)).toEqual({ block: 1, offset: 2 });
        expect(navigation(session, 'ArrowDown', false)!.preferredX).toBe(20);
        expect(caretLine(session)).toEqual({ block: 2, offset: 2 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-06: a vertical key pressed straight after a repositioning uses the new caret', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 1);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(10);
        expect(caretLine(session)).toEqual({ block: 1, offset: 1 });

        // Nothing separates the repositioning from the key: the next call is the navigation itself.
        caretAt(session, r1Text(root, 0), 7);
        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(70);
        expect(caretLine(session)).toEqual({ block: 1, offset: 7 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-07: an external selection change with no restoration token in force retakes the aim', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 5);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 1, offset: 5 });

        // The write above owns a single-use restoration token; the event it caused consumes it, so the event below arrives
        // with no token at all - the branch that kept the stale aim.
        document.dispatchEvent(new Event('selectionchange'));
        const before = session.selectionCounters();
        native().setBaseAndExtent(r1Text(root, 0), 10, r1Text(root, 0), 10);
        document.dispatchEvent(new Event('selectionchange'));
        expect(session.selectionCounters().externalEvents).toBe(before.externalEvents + 1);
        expect(caretLine(session)).toEqual({ block: 0, offset: 10 });

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(100);
        expect(caretLine(session)).toEqual({ block: 1, offset: 9 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-08: delayed, duplicated and coalesced self events do not reset the sequence in force', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 5);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 1, offset: 5 });

        // The browser may deliver the event its own write caused late, more than once, or not at all. None of those
        // deliveries describes a caret the user moved, so the x=50 the sequence established must survive all of them.
        for (let index = 0; index < 4; index += 1) {
            document.dispatchEvent(new Event('selectionchange'));
        }
        expect(session.selectionCounters().selfEvents).toBe(1);

        const report = navigation(session, 'ArrowUp', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 0, offset: 5 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-09: End followed by a vertical move uses the caret End established', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 5);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 1, offset: 5 });

        // End on line 2, which is that paragraph's end: offset 9, x=90.
        expect(navigation(session, 'End', false)!.status).toBe('moved');
        expect(caretLine(session)).toEqual({ block: 1, offset: 9 });

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(true);
        // 89.5 rather than 90: the caret End established is recorded from the visual line it was chosen on - the line's
        // right edge less the geometry tolerance - because browsers disagree about which box a boundary caret reports.
        // What matters here is that the aim came from that caret, not from the x=50 the earlier sequence held.
        expect(report!.preferredX).toBe(89.5);
        expect(caretLine(session)).toEqual({ block: 2, offset: 9 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-10: word navigation followed by a vertical move uses the caret it left', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 5);
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 1, offset: 5 });

        // `ABCDEFGHI` is one word, so Ctrl+Left from offset 5 goes to that word's start: offset 0, x=0.
        expect(navigation(session, 'ArrowLeft', false, true)!.status).toBe('moved');
        expect(caretLine(session)).toEqual({ block: 1, offset: 0 });

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(0);
        expect(caretLine(session)).toEqual({ block: 2, offset: 0 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-11: Shift-modified vertical navigation carries and retakes the aim like its unshifted form', () => {
        const { session } = stage(R1_DOC, true);
        const root = session.projectedRoot()!;
        caretAt(session, r1Text(root, 2), 5);
        let report = navigation(session, 'ArrowUp', true);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(50);
        // The anchor stays where the user was; only the focus moves.
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[2]', focus: 'sections[0]/blocks[1]',
            anchorOffset: 5, focusOffset: 5, direction: 'backward', collapsed: false,
        });

        report = navigation(session, 'ArrowUp', true);
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 0, offset: 5 });

        // A drag-free mouse repositioning, then a shifted descent: the new caret owns the aim.
        caretAt(session, r1Text(root, 0), 10);
        report = navigation(session, 'ArrowDown', true);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(true);
        expect(report!.preferredX).toBe(100);
        expect(caretLine(session)).toEqual({ block: 1, offset: 9 });
        expect(caret(session)).toEqual({
            anchor: 'sections[0]/blocks[0]', focus: 'sections[0]/blocks[1]',
            anchorOffset: 10, focusOffset: 9, direction: 'forward', collapsed: false,
        });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-13: soft-wrapped lines inside one paragraph behave like separate ones', () => {
        const { session } = stage(WRAPPED, true);
        const root = session.projectedRoot()!;
        const text = at(root, [0, 0, 0, 0]) as Text;
        // `LONG` is 66 characters on a 30-character page: offsets 0-30, 30-60 and 60-66.
        caretAt(session, text, 62); // the third visual line, x=20
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(20);
        expect(caretLine(session)).toEqual({ block: 0, offset: 32 });
        expect(navigation(session, 'ArrowUp', false)!.preferredX).toBe(20);
        expect(caretLine(session)).toEqual({ block: 0, offset: 2 });

        // Reposition to offset 25 on the first line, x=250, then descend: the third line is only 60px wide, so the
        // caret lands at its end while the aim stays at 250.
        caretAt(session, text, 25);
        expect(navigation(session, 'ArrowDown', false)!.preferredX).toBe(250);
        expect(caretLine(session)).toEqual({ block: 0, offset: 55 });
        const report = navigation(session, 'ArrowDown', false);
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(250);
        expect(caretLine(session)).toEqual({ block: 0, offset: 66 });
        expect(transactionInvocations).toBe(0);
    });

    test('N-R1-14: the aim is carried across paragraph boundaries', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const first = at(root, [0, 0, 0, 0]) as Text;
        // p1 is 66 characters (three lines), p2 is `Short` (one 50px line), p3 is 66 characters again.
        caretAt(session, first, 35); // p1's second line, x=50
        expect(navigation(session, 'ArrowDown', false)!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 0, offset: 65 }); // p1's third line

        // Onto the short paragraph: the aim is clamped for the hit test only, and stays 50.
        let report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 1, offset: 5 });

        // And onto p3's first line, still aimed at x=50.
        report = navigation(session, 'ArrowDown', false);
        expect(report!.preferredEstablished).toBe(false);
        expect(report!.preferredX).toBe(50);
        expect(caretLine(session)).toEqual({ block: 2, offset: 5 });
        expect(transactionInvocations).toBe(0);
    });
});

// ------------------------------------------------------------------ R1 WP1: visual destination validation (F-P42a-01)

/**
 * Run one navigation while the browser's hit test answers with fixed DOM positions of the test's choosing, in order,
 * and then with the hand-authored model's own answer. Directive §4.1 is about a hit test that returns a *real* caret
 * that is nevertheless the wrong one; a real browser cannot be made to do that on demand, and the positions below are
 * all inside the projection, so the coordinate bridge accepts them and only destination membership can reject them.
 * The original model implementation is restored in `finally`, so the injection cannot leak into a later assertion.
 */
function withHitTestAnswers<T>(answers: { node: Node; offset: number }[], operation: () => T): T {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'caretPositionFromPoint');
    if (descriptor === undefined || typeof descriptor.value !== 'function') {
        throw new Error('the layout model must have installed a hit test first');
    }
    const model = descriptor.value as (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    let index = 0;
    Object.defineProperty(Document.prototype, 'caretPositionFromPoint', {
        configurable: true,
        value: (x: number, y: number) => {
            if (index < answers.length) {
                const answer = answers[index];
                index += 1;
                return { offsetNode: answer.node, offset: answer.offset };
            }
            return model(x, y);
        },
    });
    try {
        return operation();
    } finally {
        Object.defineProperty(Document.prototype, 'caretPositionFromPoint', descriptor);
    }
}

/**
 * Run one navigation in which a collapsed caret range reports no box at all, while the block-content ranges the line
 * grouping uses still report theirs. This is the deterministic form of "the current caret cannot be associated with a
 * source visual line" - a caret the browser will not measure - without removing the block's geometry along with it.
 */
function withoutCaretBoxes<T>(operation: () => T): T {
    const descriptor = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    if (descriptor === undefined || typeof descriptor.value !== 'function') {
        throw new Error('the layout model must have installed the rect model first');
    }
    const model = descriptor.value as (this: Range) => DOMRect[];
    Object.defineProperty(Range.prototype, 'getClientRects', {
        configurable: true,
        value: function getClientRects(this: Range): DOMRect[] {
            return this.collapsed ? [] : model.call(this);
        },
    });
    try {
        return operation();
    } finally {
        Object.defineProperty(Range.prototype, 'getClientRects', descriptor);
    }
}

/**
 * Make a collapsed caret range report only the box belonging to the line above.
 *
 * The model above reports a caret at a soft wrap twice, which is what Chromium does. Firefox publishes one rect and it
 * is the earlier line's, whatever the caret's canonical affinity is, so the production layer's membership proof cannot
 * rely on the caret's own box alone. This is the second half of the §8.2 convention's evidence, and the layer has to be
 * correct under both spellings.
 */
function oneRectCarets<T>(operation: () => T): T {
    const descriptor = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    if (descriptor === undefined || typeof descriptor.value !== 'function') {
        throw new Error('the layout model must have installed the rect model first');
    }
    const model = descriptor.value as (this: Range) => DOMRect[];
    Object.defineProperty(Range.prototype, 'getClientRects', {
        configurable: true,
        value: function getClientRects(this: Range): DOMRect[] {
            const rects = model.call(this);
            // The model puts the line-above spelling first, so keeping only that rect is the Firefox shape.
            return this.collapsed && rects.length > 1 ? [rects[0]] : rects;
        },
    });
    try {
        return operation();
    } finally {
        Object.defineProperty(Range.prototype, 'getClientRects', descriptor);
    }
}

describe('WE-M1.4-P.4.2a-R1 WP1: visual destination validation (F-P42a-01)', () => {
    test('a bridge-valid hit test returning the wrong visual line is never adopted', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35); // p1's second line, x=50
        const before = invariants(session);

        // Down asks for p1's third line (y 40..60). Every candidate the browser offers is offset 32: a real caret, inside
        // the same block, that the bridge accepts - and that sits on the line the user was already looking at.
        const answers = [{ node: text, offset: 32 }, { node: text, offset: 32 }, { node: text, offset: 32 },
            { node: text, offset: 32 }, { node: text, offset: 32 }];
        const report = withHitTestAnswers(answers, () => navigation(session, 'ArrowDown', false));

        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationLineUnavailable');
        expect(report!.reason).toContain('the target line itself contains');
        // Five probes, each converted once and then re-offered at the other affinity of the same DOM boundary: the
        // membership proof is what rejected them, and it ran independently of the point the hit test was aimed at.
        expect(report!.hitTests).toBe(5);
        expect(report!.candidates).toBe(10);
        // The caret is exactly where it was, and nothing was published or mutated.
        expect(caret(session).focusOffset).toBe(35);
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    test('a bridge-valid hit test returning a neighbouring block is rejected without measuring it', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const first = at(root, [0, 0, 0, 0]) as Text;
        const short = at(root, [0, 1, 0, 0]) as Text;
        caretAt(session, short, 2); // the short middle paragraph, x=20
        const before = invariants(session);

        // Down asks for p3's first line. The browser answers from p1, which is a different flow block and a different
        // paragraph of the story. The structural half of the membership proof rejects it before any geometry is read.
        const answers = [{ node: first, offset: 5 }, { node: first, offset: 5 }, { node: first, offset: 5 },
            { node: first, offset: 5 }, { node: first, offset: 5 }];
        const report = withHitTestAnswers(answers, () => navigation(session, 'ArrowDown', false));

        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationLineUnavailable');
        expect(report!.hitTests).toBe(5);
        expect(report!.candidates).toBe(5);
        // The five rejected candidates cost no caret measurement at all: the six queries below are the one that read the
        // projection root's own box, the two that measured p2's lines, the one that measured the source caret, and the
        // two that measured p3's lines.
        expect(report!.geometryQueries).toBe(6);
        expect(caret(session).focusOffset).toBe(2);
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    test('an invalid primary candidate falls back to a valid one on the same target line', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);

        // The first probe is answered with a caret on the wrong line; the model then answers the second probe honestly.
        // The fallback is accepted because it is on the target line, not because it is the browser's answer.
        const report = withHitTestAnswers([{ node: text, offset: 32 }],
            () => navigation(session, 'ArrowDown', false));

        expect(report!.status).toBe('moved');
        expect(report!.destinationOffset).toBe(60);
        expect(report!.hitTests).toBe(2);
        expect(report!.candidates).toBe(3);
        expect(caret(session).focusOffset).toBe(60);
        expect(transactionInvocations).toBe(0);
    });

    test('a destination outside the projection is never adopted as a caret', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);

        const outside = document.createElement('p');
        outside.textContent = 'elsewhere on the page';
        document.body.appendChild(outside);

        const answers = [{ node: outside.firstChild!, offset: 2 }, { node: outside.firstChild!, offset: 2 },
            { node: outside.firstChild!, offset: 2 }, { node: outside.firstChild!, offset: 2 },
            { node: outside.firstChild!, offset: 2 }];
        const report = withHitTestAnswers(answers, () => navigation(session, 'ArrowDown', false));

        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationLineUnavailable');
        // Each probe is refused by the bridge at both affinities, so the membership proof is never reached at all.
        expect(report!.hitTests).toBe(5);
        expect(report!.candidates).toBe(10);
        expect(caret(session).focusOffset).toBe(35);
        outside.remove();
    });

    test('a caret the browser will not measure is refused, not replaced by an arbitrary line', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);
        const before = invariants(session);

        // Directive §4.3: an unresolved source visual line must not be replaced with the first or last line available,
        // and the browser's own navigation must not be allowed to stand in for an owned editing intent.
        const down = withoutCaretBoxes(() => navigation(session, 'ArrowDown', false));
        expect(down!.status).toBe('refused');
        expect(down!.code).toBe('navigationSourceLineUnavailable');

        const home = withoutCaretBoxes(() => navigation(session, 'Home', false));
        expect(home!.status).toBe('refused');
        expect(home!.code).toBe('navigationSourceLineUnavailable');

        const end = withoutCaretBoxes(() => navigation(session, 'End', false));
        expect(end!.status).toBe('refused');
        expect(end!.code).toBe('navigationSourceLineUnavailable');

        // The existing selection is independently valid, so it is preserved rather than cleared or relocated.
        expect(caret(session).focusOffset).toBe(35);
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    test('Home and End that resolve to the wrong visual line are refused', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35); // p1's second line

        // End targets this line's right edge. Every candidate the browser offers is on the line above, so adopting any
        // of them would move the caret to a line the user was not looking at.
        const answers = [{ node: text, offset: 5 }, { node: text, offset: 5 }, { node: text, offset: 5 },
            { node: text, offset: 5 }];
        const report = withHitTestAnswers(answers, () => navigation(session, 'End', false));

        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationLineUnavailable');
        expect(report!.reason).toContain('at its end');
        expect(caret(session).focusOffset).toBe(35);
        expect(transactionInvocations).toBe(0);
    });

    test('a soft-wrapped boundary caret resolves to its own rendered line, not the paragraph edge', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;

        // Offset 30 is the wrap between the first and second rendered lines. The caret is captured with downstream affinity,
        // so it belongs to the second line, and End must stop at that line's end (offset 60) rather than the paragraph's
        // end (offset 66). The acceptance comes through the upstream spelling of the same DOM boundary, which is the
        // existing soft-wrap disambiguation rather than a new equivalence rule.
        caretAt(session, text, 30);
        const end = navigation(session, 'End', false);
        expect(end!.status).toBe('moved');
        expect(end!.destinationOffset).toBe(60);
        expect(caret(session).focusOffset).toBe(60);

        // Home on that same boundary caret is already there, so it is the third outcome rather than a move to offset 30.
        caretAt(session, text, 30);
        const home = navigation(session, 'Home', false);
        expect(home!.status).toBe('no-change');
        expect(caret(session).focusOffset).toBe(30);
        expect(transactionInvocations).toBe(0);
    });

    test('an empty paragraph and a short paragraph are both valid vertical destinations', () => {
        const { session } = stage(EMPTY_THEN, true);
        const root = session.projectedRoot()!;
        const short = at(root, [0, 1, 0, 0]) as Text;
        caretAt(session, short, 1);

        // Up into the empty paragraph: its only caret is the renderer's affordance, which is a real hit-testable box.
        const up = navigation(session, 'ArrowUp', false);
        expect(up!.status).toBe('moved');
        expect(addressOf(up!.destinationContainer)).toBe('sections[0]/blocks[0]');
        expect(up!.destinationOffset).toBe(0);

        // Down again onto the two-character line, aimed at the x the caret had.
        const down = navigation(session, 'ArrowDown', false);
        expect(down!.status).toBe('moved');
        expect(down!.destinationOffset).toBe(1);
        expect(transactionInvocations).toBe(0);
    });

    test('a vertical move onto a line shorter than the aim lands exactly at that line end', () => {
        const { session } = stage(THREE, true);
        const root = session.projectedRoot()!;
        const first = at(root, [0, 0, 0, 0]) as Text;
        caretAt(session, first, 65); // p1's third line, x=50

        // p2 is `Short`: one 50px line, exactly as wide as the aim. The endpoint assertion is exact, not tolerant.
        const onto = navigation(session, 'ArrowDown', false);
        expect(onto!.status).toBe('moved');
        expect(onto!.destinationOffset).toBe(5);
        expect(caret(session).focusOffset).toBe(5);

        // And off it again, onto p3's first line, still aimed at x=50.
        const off = navigation(session, 'ArrowDown', false);
        expect(off!.status).toBe('moved');
        expect(off!.destinationOffset).toBe(5);
        expect(transactionInvocations).toBe(0);
    });

    test('a browser that measures a wrapped caret only on the line above still gets the line below', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0); // line 0's start, x=0

        // Down asks for line 1. Its first caret is the wrapped boundary at offset 30, and this browser draws that caret
        // on line 0. Proving membership from the caret's own box would reject the correct answer, then accept the caret
        // at line 1's end - offset 60, which is really line 2's start - because that one is drawn on line 1. The character
        // the caret's affinity points at is what says which line the caret begins.
        const report = oneRectCarets(() => navigation(session, 'ArrowDown', false));
        expect(report!.status).toBe('moved');
        expect(report!.destinationOffset).toBe(30);
        expect(caret(session).focusOffset).toBe(30);
        expect(transactionInvocations).toBe(0);
    });

    test('a wrapped boundary caret is not adopted as the line above it under the downstream spelling', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 5); // inside line 0

        // End targets line 0's right edge, and the browser answers with offset 30 drawn on line 0. Offset 30's downstream
        // spelling belongs to line 1, so that spelling is refused; the same DOM boundary's upstream spelling, which does
        // belong to line 0, is what gets published - and the affinity it carries is the evidence of which half was taken.
        const report = oneRectCarets(() => navigation(session, 'End', false));
        expect(report!.status).toBe('moved');
        expect(report!.destinationOffset).toBe(30);
        expect(report!.destinationAffinity).toBe('upstream');
        expect(transactionInvocations).toBe(0);
    });

    // R1-FINAL (F-P42a-01): membership is only half of the proof. A Home or End candidate must also sit at the boundary
    // the gesture asked for, because the candidate list offers the *opposite* edge of the same line as a fallback.

    test('an End press is not satisfied by the caret at its own line start', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 62); // p1's third line, six characters wide
        const before = invariants(session);

        // The right-edge probe is answered from the line above, so membership rejects it. The second probe is aimed at
        // this line's *left* edge, and the browser answers honestly: offset 60 really is on this line. Membership alone
        // accepts it, and an End keypress then publishes a Home destination. The requested boundary is what refuses it,
        // and the two nudges after it are answered from the line above as well.
        const answers = [{ node: text, offset: 32 }, { node: text, offset: 60 },
            { node: text, offset: 32 }, { node: text, offset: 32 }];
        const report = withHitTestAnswers(answers, () => navigation(session, 'End', false));

        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationLineUnavailable');
        expect(report!.reason).toContain('at its end');
        expect(report!.hitTests).toBe(4);
        expect(report!.candidates).toBe(8);
        expect(caret(session).focusOffset).toBe(62);
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    test('a Home press is not satisfied by the caret at its own line end', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 62);
        const before = invariants(session);

        // The mirror of the case above: the left-edge probe is answered from the line above, and the second probe -
        // aimed at this line's right edge - is answered honestly with offset 65, a caret this line really contains.
        // Before the correction that caret was published as the destination for a Home press.
        const answers = [{ node: text, offset: 32 }, { node: text, offset: 65 },
            { node: text, offset: 32 }, { node: text, offset: 32 }];
        const report = withHitTestAnswers(answers, () => navigation(session, 'Home', false));

        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationLineUnavailable');
        expect(report!.reason).toContain('at its start');
        expect(report!.hitTests).toBe(4);
        expect(report!.candidates).toBe(8);
        expect(caret(session).focusOffset).toBe(62);
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    test('an End press skips the opposite boundary and still lands on the line end', () => {
        const { session } = stage(WRAPPED, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 62);

        // Only the first probe is forced, onto the line above. The left-edge fallback is the model's honest answer -
        // offset 60, on this line but at its start - and the correction must reject it and keep looking rather than
        // stop there or give up: the third probe finds this line's real end at offset 66.
        const report = withHitTestAnswers([{ node: text, offset: 32 }],
            () => navigation(session, 'End', false));
        expect(report!.status).toBe('moved');
        expect(report!.destinationOffset).toBe(66);
        expect(caret(session).focusOffset).toBe(66);
        expect(report!.hitTests).toBe(3);
        expect(transactionInvocations).toBe(0);
    });
});

// ------------------------------------------------------------------ R1 WP3: resource accounting and typed exhaustion (F-P42a-04)

describe('WE-M1.4-P.4.2a-R1 WP3: resource accounting and typed exhaustion (F-P42a-04)', () => {
    test('structural traversal exhaustion is never reported as a document boundary', () => {
        const { session } = stage(HELLO, true, { maxNavigationTraversal: 2 });
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 2);

        // p1 is the document's only paragraph, so Up is normally the deterministic boundary no-change. With the walk
        // out of the tree out of allowance, the honest answer is that the search stopped early - not that there was
        // nothing on that side.
        const report = navigation(session, 'ArrowUp', false);
        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationBudgetExceeded');
        expect(report!.reason).toContain('maxNavigationTraversal');
        expect(report!.limit).toBe(2);
        expect(report!.counted).toBe(2);
        expect(report!.traversal).toBe(2);
        expect(caret(session).focusOffset).toBe(2);
        expect(transactionInvocations).toBe(0);
    });

    test('the same press inside its allowance is the boundary no-change, not a refusal', () => {
        const { session } = stage(HELLO, true);
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 2);

        const report = navigation(session, 'ArrowUp', false);
        expect(report!.status).toBe('no-change');
        expect(report!.code).toBeNull();
        expect(caret(session).focusOffset).toBe(2);
    });

    test('word-traversal exhaustion is not reported as Intl.Segmenter being unavailable', () => {
        const { session } = stage(WORDS_DOC, false, { maxNavigationTraversal: 3 });
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 0);

        const report = navigation(session, 'ArrowRight', false, true);
        expect(report!.status).toBe('refused');
        // The browser has the capability; the bounded segment count ran out. Telling the host to supply a segmenter
        // would be a false diagnosis of a resource condition.
        expect(report!.code).toBe('navigationBudgetExceeded');
        expect(report!.code).not.toBe('navigationCapabilityUnavailable');
        expect(report!.reason).toContain('maxNavigationTraversal');
        expect(report!.limit).toBe(3);
        expect(report!.segments).toBe(3);
        expect(caret(session).focusOffset).toBe(0);
        expect(transactionInvocations).toBe(0);
    });

    test('candidate exhaustion is not disguised as ordinary line unavailability', () => {
        const { session } = stage(WRAPPED, true, { maxNavigationCandidates: 3 });
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);

        // Every probe is answered with a caret on the wrong line, so the search would keep going; the allowance stops it
        // and says so, rather than reporting that the target line has no caret at all.
        const answers = [{ node: text, offset: 32 }, { node: text, offset: 32 }, { node: text, offset: 32 },
            { node: text, offset: 32 }, { node: text, offset: 32 }];
        const report = withHitTestAnswers(answers, () => navigation(session, 'ArrowDown', false));

        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationBudgetExceeded');
        expect(report!.code).not.toBe('navigationLineUnavailable');
        expect(report!.reason).toContain('maxNavigationCandidates');
        expect(report!.limit).toBe(3);
        expect(report!.counted).toBe(3);
        expect(report!.candidates).toBe(3);
        // The gate closed before the third probe was issued, so no hit test was performed beyond the allowance.
        expect(report!.hitTests).toBe(2);
        expect(caret(session).focusOffset).toBe(35);
        expect(transactionInvocations).toBe(0);
    });

    test('visual-line grouping work is accounted for at and beyond its own limit', () => {
        // Immediately beyond the limit: the grouping pass is refused by name.
        const tight = stage(WRAPPED, true, { maxNavigationLineGroupComparisons: 1 });
        const tightText = at(tight.session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(tight.session, tightText, 35);
        const refused = navigation(tight.session, 'ArrowDown', false);
        expect(refused!.status).toBe('refused');
        expect(refused!.code).toBe('navigationBudgetExceeded');
        expect(refused!.reason).toContain('maxNavigationLineGroupComparisons');
        expect(refused!.limit).toBe(1);
        expect(refused!.counted).toBe(1);
        expect(refused!.lineGroupComparisons).toBe(1);
        expect(caret(tight.session).focusOffset).toBe(35);

        // Exactly at the limit: `LONG` groups three rendered rects with two overlap comparisons, so the same press fits.
        const exact = stage(WRAPPED, true, { maxNavigationLineGroupComparisons: 2 });
        const exactText = at(exact.session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(exact.session, exactText, 35);
        const moved = navigation(exact.session, 'ArrowDown', false);
        expect(moved!.status).toBe('moved');
        expect(moved!.lineGroupComparisons).toBe(2);
        expect(moved!.destinationOffset).toBe(65);
        expect(transactionInvocations).toBe(0);
    });

    test('a scroll query is charged before it is issued, and a skipped scroll is not a failed navigation', () => {
        const { session } = stage(WRAPPED, true, { maxNavigationScrollQueries: 1 });
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('moved');
        expect(report!.destinationOffset).toBe(65);
        expect(report!.scrollQueries).toBe(1);
        expect(report!.scrollStatus).toBe('visible');
        expect(scrolls.length).toBe(0);
        expect(caret(session).focusOffset).toBe(65);
    });

    test('a geometry allowance that closes mid-operation reports the charge that hit it', () => {
        const { session } = stage(WRAPPED, true, { maxNavigationGeometryQueries: 4 });
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);

        const report = navigation(session, 'ArrowDown', false);
        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationBudgetExceeded');
        expect(report!.reason).toContain('maxNavigationGeometryQueries');
        expect(report!.limit).toBe(4);
        // R1-FINAL (F-P42a-04) corrects what this case used to assert. The fifth charge was *declined*, so the fifth
        // measurement was never issued and neither counter may name it: both figures used to read 5, which reported a
        // query the host never asked for. The gate, the code, the reason and every other assertion here are unchanged.
        expect(report!.counted).toBe(4);
        expect(report!.geometryQueries).toBe(4);
        expect(report!.hitTests).toBe(1);
        expect(caret(session).focusOffset).toBe(35);
        expect(transactionInvocations).toBe(0);
    });

    test('a declined geometry query is not counted as performed work', () => {
        const { session } = stage(WRAPPED, true, { maxNavigationGeometryQueries: 1 });
        const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(session, text, 35);
        const before = invariants(session);

        const measured = measureGeometry(() => navigation(session, 'ArrowDown', false));
        const report = measured.result;
        expect(report!.status).toBe('refused');
        expect(report!.code).toBe('navigationBudgetExceeded');
        expect(report!.reason).toContain('maxNavigationGeometryQueries');
        expect(report!.limit).toBe(1);
        // The projection root's box was read; the block's lines were not. The counter and the layout model agree on
        // exactly one measurement, where the uncorrected gate reported two.
        expect(report!.counted).toBe(1);
        expect(report!.geometryQueries).toBe(1);
        expect(measured.performed).toBe(1);
        // A line measurement that was never performed is not a cache miss either.
        expect(report!.lineCacheMisses).toBe(0);
        expect(caret(session).focusOffset).toBe(35);
        expect(invariants(session)).toEqual(before);
        expect(transactionInvocations).toBe(0);
    });

    test('the geometry allowance passes at its exact limit and closes on the first declined query', () => {
        // The budget is derived from the work itself rather than written down, so the exact-limit half cannot drift
        // when the measurement sequence changes: the same press is replayed at the count it actually costs.
        const probe = stage(WRAPPED, true);
        const probeText = at(probe.session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(probe.session, probeText, 35);
        const warm = measureGeometry(() => navigation(probe.session, 'ArrowDown', false));
        expect(warm.result!.status).toBe('moved');
        // The layout model counts every box it hands back, and the caret-visibility probe measures one too. That probe
        // belongs to `maxNavigationScrollQueries` rather than the geometry allowance, so the two counters together are
        // what the model sees - and neither of them can name work the other did not perform.
        expect(warm.performed).toBe(warm.result!.geometryQueries + warm.result!.scrollQueries);
        const budget = warm.result!.geometryQueries;

        const exact = stage(WRAPPED, true, { maxNavigationGeometryQueries: budget });
        const exactText = at(exact.session.projectedRoot()!, [0, 0, 0, 0]) as Text;
        caretAt(exact.session, exactText, 35);
        const atLimit = measureGeometry(() => navigation(exact.session, 'ArrowDown', false));
        expect(atLimit.result!.status).toBe('moved');
        expect(atLimit.result!.destinationOffset).toBe(65);
        expect(atLimit.result!.geometryQueries).toBe(budget);
        expect(atLimit.performed).toBe(budget + atLimit.result!.scrollQueries);

        // Immediately beyond: the allowance is charged before the measurement, so the run stops at the allowance and
        // reports the work it did rather than the charge it declined. Three allowances are checked because the query
        // that gets declined differs - the block's witness at one, the source caret's own box at another - and each
        // must be an honest typed refusal rather than a boundary or a line-unavailability result.
        for (const allowance of [1, 2, 3]) {
            const tight = stage(WRAPPED, true, { maxNavigationGeometryQueries: allowance });
            const tightText = at(tight.session.projectedRoot()!, [0, 0, 0, 0]) as Text;
            caretAt(tight.session, tightText, 35);
            const before = invariants(tight.session);
            const refused = measureGeometry(() => navigation(tight.session, 'ArrowDown', false));
            expect(refused.result!.status, String(allowance)).toBe('refused');
            expect(refused.result!.code, String(allowance)).toBe('navigationBudgetExceeded');
            expect(refused.result!.reason, String(allowance)).toContain('maxNavigationGeometryQueries');
            expect(refused.result!.limit, String(allowance)).toBe(allowance);
            expect(refused.result!.counted, String(allowance)).toBe(allowance);
            expect(refused.result!.geometryQueries, String(allowance)).toBe(allowance);
            expect(refused.performed, String(allowance)).toBe(allowance);
            expect(caret(tight.session).focusOffset, String(allowance)).toBe(35);
            expect(invariants(tight.session), String(allowance)).toEqual(before);
        }
        expect(transactionInvocations).toBe(0);
    });

    test('no exhaustion path publishes a selection or mutates the document', () => {
        const cases: { key: string; gesture: string; answers: { node: Node; offset: number }[] }[] = [
            { key: 'maxNavigationTraversal', gesture: 'ArrowUp', answers: [] },
            { key: 'maxNavigationCandidates', gesture: 'ArrowDown',
                answers: [{ node: document.body, offset: 0 }] },
            { key: 'maxNavigationLineGroupComparisons', gesture: 'ArrowDown', answers: [] },
            { key: 'maxNavigationGeometryQueries', gesture: 'ArrowDown', answers: [] },
        ];
        for (const one of cases) {
            const allowances: Record<string, number> = {};
            allowances[one.key] = 1;
            const { session } = stage(WRAPPED, true, allowances);
            const text = at(session.projectedRoot()!, [0, 0, 0, 0]) as Text;
            caretAt(session, text, 35);
            const before = invariants(session);
            const caretBefore = caret(session);

            const report = withHitTestAnswers(one.answers.map(() => ({ node: text, offset: 32 })),
                () => navigation(session, one.gesture, false));
            expect(report!.status, one.key).toBe('refused');
            expect(report!.code, one.key).toBe('navigationBudgetExceeded');
            expect(report!.reason, one.key).toContain(one.key);
            expect(caret(session), one.key).toEqual(caretBefore);
            expect(invariants(session), one.key).toEqual(before);
        }
        expect(transactionInvocations).toBe(0);
    });
});
// @@CHUNK2@@
