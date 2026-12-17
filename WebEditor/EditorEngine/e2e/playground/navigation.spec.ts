// WE-M1.4-P.4.2a (WP11): real-browser keyboard and visual-line navigation verification.
//
// Directive §14.2 requires actual keyboard events and native selection behaviour, so every case below presses a real
// key on the served, fingerprinted Playground and reads the result from two independent surfaces: the page's own
// selection inspector (canonical container path, offset, affinity, direction) and Chromium's own Selection object
// (DOM paths computed by walking parentNode/firstChild, plus the browser's own rendering of the range).
//
// The expected destinations are not read back through the mechanism under test. For the visual cases they are
// computed from the browser's own rendering of the fixture: each character of the target paragraph is measured with
// its own one-character Range, the characters are grouped into rendered lines by vertical overlap, and the expected
// caret is the character boundary in the neighbouring line nearest the previous caret's horizontal position. That
// measurement is authored beside the fixture and is a different method from the navigator's own block-range
// enumeration, so agreement between the two is evidence rather than a tautology. Where a case is about a canonical
// coordinate rather than about geometry, the expected offset is written out by hand next to the document that declares
// it.
//
// Font and viewport differences are accommodated the way §14.2 asks: the assertions are about the measured line
// structure of the fixture in this browser, and a case fails when the fixture does not actually wrap in the served
// page rather than quietly accepting any caret. Nothing below accepts an arbitrary destination.
//
// §14.3 also requires that navigation-only work leave the document alone. `documentState` captures the canonical
// serialization the page's own Inspect control produces, the engine revision and projection generation from the
// page's status strip, and the stage's own markup. Every navigation case asserts that record is unchanged. `revision`
// is the transaction-invocation-count gate expressed in the only counter the page publishes: it moves when and only
// when a canonical transaction is applied.
//
// As in selection.spec.ts, the page's command buttons are pressed programmatically (`element.click()`). A real click
// on a button moves Chromium's caret into that button and fires a `selectionchange` this layer must refuse, which
// would erase the in-editor selection each case is observing. All projection interaction uses real mouse and keyboard
// input.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

const REPORT = '[data-role="playground-report"]';
const COMPACT_STATUS = '[data-role="playground-status-compact-value"]';
const ROOT_COUNT = '[data-role="playground-engine-root-count"]';
const SELECTION_COMMAND = '[data-role="playground-command"][data-command="selection"]';
const SELECTION_INPUT = '#we-playground-selection';
const STAGE = '#we-playground-stage';
const FLOW_ROOT = '#we-playground-stage div.we-flow';

async function reportText(page: import('@playwright/test').Page): Promise<string> {
    return (await page.locator(REPORT).first().textContent()) ?? '';
}

async function report(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    return JSON.parse(await reportText(page)) as Record<string, unknown>;
}

function outcomeOf(envelope: Record<string, unknown>): Record<string, unknown> {
    expect(envelope.kind).toBe('outcome');
    return envelope.outcome as Record<string, unknown>;
}

/** The page's compact status strip, as the developer sees it. */
async function status(page: import('@playwright/test').Page): Promise<Record<string, string>> {
    return page.evaluate((selector: string) => {
        const values: Record<string, string> = {};
        for (const cell of Array.from(document.querySelectorAll(selector))) {
            values[cell.getAttribute('data-field') ?? ''] = cell.textContent ?? '';
        }
        return values;
    }, COMPACT_STATUS);
}

/** Click one of the page's controls and wait for the page to publish the result. */
async function clickCommand(
    page: import('@playwright/test').Page,
    command: string,
    argument?: string,
): Promise<Record<string, unknown>> {
    const selector = argument === undefined
        ? `[data-command="${command}"]`
        : `[data-command="${command}"][data-argument="${argument}"]`;
    const before = await reportText(page);
    await page.evaluate((target: string) => {
        const button = document.querySelector<HTMLElement>(target);
        if (button === null) throw new Error(`no ${target} command button`);
        button.click();
    }, selector);
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    return JSON.parse(await reportText(page)) as never;
}

async function clickRawCommand(page: import('@playwright/test').Page, command: string): Promise<void> {
    await page.evaluate((target: string) => {
        const button = document.querySelector<HTMLElement>(target);
        if (button === null) throw new Error(`no ${target} command button`);
        button.click();
    }, `[data-role="playground-command"][data-command="${command}"]`);
}

/**
 * Press a toolbar control with a real mouse pointer, as editing.spec.ts does.
 *
 * The pointer is the point: pressing a toolbar button is what captures the current selection as the command target
 * (the page listens for `mousedown` on the toolbar group), and a programmatic `click()` would skip that capture.
 */
async function pressToolbar(
    page: import('@playwright/test').Page,
    selector: string,
): Promise<Record<string, unknown>> {
    const before = await reportText(page);
    await page.locator(selector).first().click();
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    return JSON.parse(await reportText(page)) as never;
}

/** The toolbar button for one of the page's formatting controls. */
function formatButton(mark: string): string {
    return `[data-role="playground-format"][data-argument="${mark}"]`;
}

async function openDeveloperTools(page: import('@playwright/test').Page): Promise<void> {
    await page.locator('[data-role="playground-devtools-toggle"]').first().click();
    await expect(page.locator('[data-role="playground-devtools-body"]')).toBeVisible();
}

async function supplyDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    await page.evaluate((value: string) => {
        const control = document.querySelector('#we-playground-open');
        if (control === null) throw new Error('no open control');
        (control as HTMLTextAreaElement).value = value;
    }, text);
}

async function openDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    await supplyDocument(page, text);
    expect(outcomeOf(await clickCommand(page, 'openSupplied'))).toMatchObject({ ok: true });
}

// ------------------------------------------------------------------- §14.3 document invariants

/**
 * The document's identity, read only from the page's own surfaces.
 *
 * `canonical` is the Inspect control's own serialization of the canonical document; `revision` is the engine's
 * canonical revision counter; `projection` is the projection generation; `markup` is the stage's own subtree, which
 * is where an unauthorized DOM write would show up.
 */
async function documentState(page: import('@playwright/test').Page): Promise<{
    canonical: string;
    truncated: boolean;
    revision: string;
    projection: string;
    markup: string;
}> {
    await clickRawCommand(page, 'inspect');
    await expect.poll(() => report(page).then((value) => String(value.kind)), { timeout: 20_000 }).toBe('inspect');
    const inspected = await report(page);
    const strip = await status(page);
    const markup = await page.evaluate((selector: string) => {
        const stage = document.querySelector(selector);
        return stage === null ? '' : stage.innerHTML;
    }, STAGE);
    const inspectRecord = (inspected.inspect ?? {}) as Record<string, unknown>;
    return {
        canonical: String(inspectRecord.text ?? ''),
        truncated: inspectRecord.truncated === true,
        revision: strip.revision ?? '',
        projection: strip.projectionGeneration ?? '',
        markup,
    };
}

/** Assert that a navigation-only interaction left every part of the document exactly where it was. */
async function expectUnchanged(page: import('@playwright/test').Page,
    before: Awaited<ReturnType<typeof documentState>>): Promise<void> {
    const after = await documentState(page);
    expect(after.truncated, 'the fixture must be small enough for Inspect to show it whole').toBe(false);
    expect(after.canonical, 'the canonical serialization changed during navigation').toBe(before.canonical);
    expect(after.revision, 'a canonical transaction ran during navigation').toBe(before.revision);
    expect(after.projection, 'the projection was rebuilt during navigation').toBe(before.projection);
    expect(after.markup, 'the authored DOM content changed during navigation').toBe(before.markup);
}

// --------------------------------------------------------------- the page's selection inspector

async function selectionReport(page: import('@playwright/test').Page, request: string): Promise<Record<string, unknown>> {
    // Assigned through the control's value rather than typed: `fill()` focuses the control, and focusing it moves
    // Chromium's caret into that input, which this layer must and does refuse.
    await page.evaluate((args: { selector: string; value: string }) => {
        const control = document.querySelector(args.selector);
        if (control === null) throw new Error('no selection control');
        (control as HTMLInputElement).value = args.value;
    }, { selector: SELECTION_INPUT, value: request });
    // The report is synchronized on its own `kind` rather than on its text changing. A repeated inspect request
    // legitimately produces a byte-identical inspect envelope, so "the text changed" is not a usable signal here; the
    // inspect click is what retires the previous selection envelope, and the kind transition is what proves the
    // selection request answered.
    await clickRawCommand(page, 'inspect');
    await expect.poll(() => report(page).then((value) => String(value.kind)), { timeout: 20_000 }).toBe('inspect');
    await clickRawCommand(page, 'selection');
    await expect.poll(() => report(page).then((value) => String(value.kind)), { timeout: 20_000 }).toBe('selection');
    return (await report(page)).selection as Record<string, unknown>;
}

/**
 * Read the retained selection without asking the controller to do anything.
 *
 * Retried because a keyboard interaction reaches the controller through an asynchronous `selectionchange` event. The
 * retry is only ever an `inspect`, which performs nothing, so it cannot manufacture the state it waits for. Two
 * consecutive agreeing readings are what the cases below mean by "the" selection.
 */
async function inspectSelection(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    let previous: Record<string, unknown> | null = null;
    let last: Record<string, unknown> = {};
    for (let attempt = 0; attempt < 8; attempt += 1) {
        last = await selectionReport(page, '{"action":"inspect"}');
        if (last.available === true && previous !== null
            && last.anchorContainerPath === previous.anchorContainerPath
            && last.anchorOffset === previous.anchorOffset
            && last.focusOffset === previous.focusOffset
            && last.direction === previous.direction) {
            return last;
        }
        previous = last;
    }
    return last;
}

// ------------------------------------------------------------- the browser's own selection and geometry

async function nativeSelection(page: import('@playwright/test').Page): Promise<{
    present: boolean;
    collapsed: boolean;
    runsBackward: boolean;
    anchorPath: string | null;
    anchorOffset: number | null;
    focusPath: string | null;
    focusOffset: number | null;
    text: string;
}> {
    return page.evaluate((selector: string) => {
        const root = document.querySelector(selector);
        const selection = document.getSelection();
        if (selection === null || selection.anchorNode === null || selection.focusNode === null) {
            return { present: false, collapsed: true, runsBackward: false, anchorPath: null,
                anchorOffset: null, focusPath: null, focusOffset: null, text: '' };
        }
        const pathOf = (node: Node): string => {
            if (root === null || !root.contains(node)) return 'outside';
            const parts: string[] = [];
            let current: Node = node;
            while (current !== root) {
                const parent = current.parentNode;
                if (parent === null) return 'detached';
                let index = -1;
                let child = parent.firstChild;
                let position = 0;
                while (child !== null) {
                    if (child === current) { index = position; break; }
                    child = child.nextSibling;
                    position += 1;
                }
                if (index < 0) return 'outside';
                parts.unshift(String(index));
                current = parent;
            }
            return parts.join(',');
        };
        let runsBackward = false;
        if (!selection.isCollapsed) {
            const range = document.createRange();
            range.setStart(selection.focusNode, selection.focusOffset);
            range.setEnd(selection.anchorNode, selection.anchorOffset);
            runsBackward = range.startContainer === selection.focusNode
                && range.startOffset === selection.focusOffset;
        }
        return {
            present: true,
            collapsed: selection.isCollapsed,
            runsBackward,
            anchorPath: pathOf(selection.anchorNode),
            anchorOffset: selection.anchorOffset,
            focusPath: pathOf(selection.focusNode),
            focusOffset: selection.focusOffset,
            text: selection.toString(),
        };
    }, FLOW_ROOT);
}

/** The caret's own box, as Chromium renders it. */
async function caretRect(page: import('@playwright/test').Page): Promise<{ left: number; top: number; height: number }> {
    const measured = await page.evaluate(() => {
        const selection = document.getSelection();
        const describe = (node: Node | null): string => {
            if (node === null) return 'null';
            return node.nodeType + (node.nodeType === 3 ? ' "' + (node.textContent ?? '').slice(0, 12) + '"'
                : ' ' + (node as Element).tagName);
        };
        const notes: string[] = [];
        if (selection === null || selection.rangeCount === 0) {
            return { rect: null, notes: ['the native selection holds no range'] };
        }
        const range = selection.getRangeAt(0);
        notes.push('anchor ' + describe(range.startContainer) + ' at ' + range.startOffset
            + ', focus ' + describe(range.endContainer) + ' at ' + range.endOffset);
        // A caret is the edge of a character, so a collapsed range is measured from the character next to it: the
        // character before the caret, whose trailing edge is the caret's own horizontal position, or the character after
        // it when the caret sits at offset 0. Browsers disagree about what a collapsed range reports - Chromium gives a
        // caret-height box, Firefox gives the whole block - and the neighbouring character is what both agree on.
        const node = range.startContainer;
        const probe = document.createRange();
        if (range.collapsed && node.nodeType === 3) {
            if (range.startOffset > 0) {
                probe.setStart(node, range.startOffset - 1);
                probe.setEnd(node, range.startOffset);
                const previous = probe.getBoundingClientRect();
                if (previous.height !== 0) {
                    return { rect: { left: previous.right, top: previous.top, height: previous.height }, notes };
                }
            }
            if (range.startOffset < (node as Text).length) {
                probe.setStart(node, range.startOffset);
                probe.setEnd(node, range.startOffset + 1);
                const next = probe.getBoundingClientRect();
                if (next.height !== 0) {
                    return { rect: { left: next.left, top: next.top, height: next.height }, notes };
                }
            }
            notes.push('neither neighbouring character reports a box');
        }
        const box = range.getBoundingClientRect();
        if (box.height !== 0) return { rect: { left: box.left, top: box.top, height: box.height }, notes };
        // A caret the browser anchored on an element rather than a text node is measured from the child it sits next to,
        // which is what the production coordinate bridge descends into to find the canonical offset. Firefox anchors a
        // caret at a text node's end on the parent element, and the element's own client rect then spans every line of
        // the block, so the child has to be measured rather than the container.
        if (node.nodeType === 1) {
            notes.push('the caret is anchored on an element');
            const children = (node as Element).childNodes;
            const after = range.startOffset > 0;
            let neighbour: Node | null = after ? children[range.startOffset - 1] ?? null : children[range.startOffset]
                ?? null;
            for (let steps = 0; steps < 12 && neighbour !== null; steps += 1) {
                if (neighbour.nodeType === 3) break;
                const kids: NodeListOf<ChildNode> = (neighbour as Element).childNodes;
                if (kids.length === 0) {
                    neighbour = null;
                    break;
                }
                neighbour = after ? kids[kids.length - 1] : kids[0];
            }
            if (neighbour !== null && neighbour.nodeType === 3 && (neighbour as Text).length > 0) {
                const text = neighbour as Text;
                const at = after ? text.length - 1 : 0;
                probe.setStart(text, at);
                probe.setEnd(text, at + 1);
                const adjacent = probe.getBoundingClientRect();
                if (adjacent.height !== 0) {
                    return { rect: { left: after ? adjacent.right : adjacent.left, top: adjacent.top,
                        height: adjacent.height }, notes };
                }
            }
            const boxes = (node as Element).getClientRects();
            notes.push('the adjacent child reports no box; the element itself reports '
                + boxes.length + ' box(es)');
            for (const candidate of Array.from(boxes)) {
                if (candidate.height !== 0) {
                    return { rect: { left: candidate.left, top: candidate.top, height: candidate.height }, notes };
                }
            }
        } else {
            notes.push('the caret is anchored on node type ' + node.nodeType);
        }
        return { rect: null, notes };
    });
    console.log('WE-CARETRECT ' + JSON.stringify({ notes: measured.notes, rect: measured.rect }));
    expect(measured.rect, 'the caret has no rendered box: ' + measured.notes.join('; ')).not.toBeNull();
    return measured.rect as { left: number; top: number; height: number };
}

/**
 * The rendered line structure of one projected block, measured independently of the navigator.
 *
 * Every character of every text node under the block is measured with its own one-character Range, and the characters
 * are grouped into lines by vertical overlap. Each line then yields the caret boundaries it actually contains: for a
 * text node contributing characters i0..i1 to that line, the boundaries run from (left edge of i0, offset i0) to
 * (right edge of i1, offset i1 + 1). This is the browser's own geometry read one character at a time, which is a
 * different method from the navigator's single block-range enumeration, so it can serve as an oracle.
 */
async function visualLines(page: import('@playwright/test').Page, path: number[]): Promise<LineModel> {
    const model = await page.evaluate((spec: { path: number[]; selector: string }) => {
        const root = document.querySelector(spec.selector);
        let block: Node | null = root;
        for (const step of spec.path) {
            block = block === null ? null : block.childNodes.item(step);
        }
        if (block === null || root === null) return { lines: [] };
        const texts: Text[] = [];
        const walk = (node: Node): void => {
            for (let child = node.firstChild; child !== null; child = child.nextSibling) {
                if (child.nodeType === 3) texts.push(child as Text);
                else if (child.nodeType === 1) walk(child);
            }
        };
        walk(block);
        const pathOf = (node: Node): string => {
            const parts: string[] = [];
            let current: Node = node;
            while (current !== root) {
                const parent = current.parentNode as Node;
                let index = -1;
                let child = parent.firstChild;
                let position = 0;
                while (child !== null) {
                    if (child === current) { index = position; break; }
                    child = child.nextSibling;
                    position += 1;
                }
                parts.unshift(String(index));
                current = parent;
            }
            return parts.join(',');
        };
        const chars: CharBox[] = [];
        for (const text of texts) {
            const range = document.createRange();
            const nodePath = pathOf(text);
            for (let index = 0; index < text.data.length; index += 1) {
                range.setStart(text, index);
                range.setEnd(text, index + 1);
                const box = range.getBoundingClientRect();
                if (box.height === 0 && box.width === 0) continue;
                chars.push({ nodePath, index, left: box.left, right: box.right, top: box.top, bottom: box.bottom });
            }
        }
        const lines: RawLine[] = [];
        for (const char of chars) {
            let placed = false;
            for (const line of lines) {
                if (char.top < line.bottom - 1 && char.bottom > line.top + 1) {
                    line.top = Math.min(line.top, char.top);
                    line.bottom = Math.max(line.bottom, char.bottom);
                    line.chars.push(char);
                    placed = true;
                    break;
                }
            }
            if (!placed) lines.push({ top: char.top, bottom: char.bottom, chars: [char] });
        }
        lines.sort((a, b) => a.top - b.top);
        const out: LineBox[] = [];
        for (const line of lines) {
            line.chars.sort((a, b) => a.left - b.left);
            const boundaries: Boundary[] = [];
            for (const char of line.chars) {
                boundaries.push({ nodePath: char.nodePath, offset: char.index, x: char.left });
            }
            const last = line.chars[line.chars.length - 1];
            boundaries.push({ nodePath: last.nodePath, offset: last.index + 1, x: last.right });
            boundaries.sort((a, b) => a.x - b.x);
            out.push({ top: line.top, bottom: line.bottom, boundaries });
        }
        return { lines: out };
    }, { path, selector: FLOW_ROOT });
    return model as LineModel;
}

interface CharBox { nodePath: string; index: number; left: number; right: number; top: number; bottom: number; }
interface RawLine { top: number; bottom: number; chars: CharBox[]; }
interface Boundary { nodePath: string; offset: number; x: number; }
interface LineBox { top: number; bottom: number; boundaries: Boundary[]; }
interface LineModel { lines: LineBox[]; }

/** The boundary in a rendered line nearest `x`, which is what "keep the preferred horizontal position" means in pixels. */
function nearestBoundary(line: LineBox, x: number): Boundary {
    let best = line.boundaries[0];
    for (const boundary of line.boundaries) {
        if (Math.abs(boundary.x - x) < Math.abs(best.x - x)) best = boundary;
    }
    return best;
}

/** The index of the rendered line that holds the caret, disambiguated by the caret's own vertical position. */
function lineIndexFor(model: LineModel, caret: { top: number; height: number }): number {
    const middle = caret.top + caret.height / 2;
    for (let index = 0; index < model.lines.length; index += 1) {
        const line = model.lines[index];
        if (middle >= line.top - 1 && middle <= line.bottom + 1) return index;
    }
    return -1;
}

/**
 * A selection endpoint as a single comparable number.
 *
 * Offsets alone are meaningless across paragraphs, and how many rendered lines a paragraph happens to produce differs
 * between browsers, so the tests that talk about a selection growing or shrinking compare positions in document order
 * rather than raw offsets.
 */
function spanKey(containerPath: unknown, offset: unknown): number {
    const block = /blocks\/(\d+)/.exec(String(containerPath));
    return (block === null ? -1 : Number(block[1])) * 1_000_000 + Number(offset);
}

/**
 * The pixel that puts a caret at a chosen DOM boundary.
 *
 * A Range over the unit *at* the boundary gives that unit's box; one pixel inside its leading edge is unambiguously
 * before it. At the end of a node there is no unit after the boundary, so the last unit's trailing edge is used.
 */
async function caretPoint(page: import('@playwright/test').Page, path: number[], offset: number):
    Promise<{ x: number; y: number }> {
    const point = await page.evaluate((spec: { path: number[]; offset: number; selector: string }) => {
        let node: Node | null = document.querySelector(spec.selector);
        for (const step of spec.path) {
            node = node === null ? null : node.childNodes.item(step);
        }
        if (node === null) return null;
        const range = document.createRange();
        const isText = node.nodeType === 3;
        const length = isText ? (node as Text).data.length : node.childNodes.length;
        if (isText) {
            const start = spec.offset < length ? spec.offset : Math.max(0, length - 1);
            range.setStart(node, start);
            range.setEnd(node, Math.min(start + 1, length));
        } else if (length === 0) {
            range.selectNode(node);
        } else if (spec.offset < length) {
            range.selectNode(node.childNodes.item(spec.offset));
        } else {
            range.selectNode(node.childNodes.item(length - 1));
        }
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return null;
        const x = spec.offset < length ? rect.left + 1 : rect.right - 1;
        return { x, y: rect.top + rect.height / 2 };
    }, { path, offset, selector: FLOW_ROOT });
    expect(point, 'no caret point for path ' + path.join(',') + ' offset ' + offset).not.toBeNull();
    return point as { x: number; y: number };
}

/** Click inside a projected run, the way a developer places a caret. */
async function clickCaret(page: import('@playwright/test').Page, path: number[], offset: number): Promise<void> {
    const point = await caretPoint(page, path, offset);
    await page.mouse.click(point.x, point.y);
    await inspectSelection(page);
}

/** Drag from one projected boundary to another, forward or backward. */
async function dragCaret(page: import('@playwright/test').Page,
    from: { path: number[]; offset: number }, to: { path: number[]; offset: number }): Promise<void> {
    const start = await caretPoint(page, from.path, from.offset);
    const end = await caretPoint(page, to.path, to.offset);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    await inspectSelection(page);
}

/** Press a real key and let the page settle. */
async function press(page: import('@playwright/test').Page, key: string): Promise<void> {
    await page.keyboard.press(key);
    await inspectSelection(page);
}

// --------------------------------------------------------------------------- the fixture

/**
 * The document every case below is authored against.
 *
 * Canonical coordinates are code-point offsets inside each paragraph, written out by hand. Every character in this
 * fixture is inside the BMP, so a JavaScript string length is also its code-point count.
 *
 *   p1 - one long paragraph, `P1_TEXT`, 0..P1_TEXT.length, wraps onto several rendered lines
 *   p2 - 'alpha' + bold 'beta' = 0..9, with a formatting-run boundary at 5
 *   p3 - empty, its only caret is 0
 *   p4 - 'one ' + bold 'two ' + 'three' = 0..13, word boundaries at 0 3 4 7 8 13
 *   p5 - 'before' + hard break + 'after' = 0..12, the break occupying offset 6
 *
 * Projected DOM paths relative to the projection root are section 0, block n, run r, text node 0; p3's caret
 * affordance is block 2's child 0 and p5's break element is block 4's child 1.
 */
const LONG_SENTENCE = 'The quick brown fox jumps over the lazy dog, and then the same sentence repeats, ';
const P1_TEXT = LONG_SENTENCE + LONG_SENTENCE + 'which makes this paragraph long enough that it has to wrap onto several '
    + 'rendered lines inside the served Playground page, and that is exactly what the vertical cases below measure.';
const P2_TEXT = 'alphabeta';
const P4_TEXT = 'one two three';
const P5_TEXT = 'beforeafter';

function navigationDocument(): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{
            id: 's1',
            blocks: [
                { id: 'p1', type: 'paragraph', content: [{ text: P1_TEXT }] },
                { id: 'p2', type: 'paragraph', content: [{ text: 'alpha' }, { text: 'beta', marks: ['bold'] }] },
                { id: 'p3', type: 'paragraph', content: [] },
                { id: 'p4', type: 'paragraph', content: [
                    { text: 'one ' }, { text: 'two ', marks: ['bold'] }, { text: 'three' },
                ] },
                { id: 'p5', type: 'paragraph', content: [
                    { text: 'before' }, { type: 'lineBreak' }, { text: 'after' },
                ] },
            ],
        }],
    });
}

function singleParagraph(text: string): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text }] }] }],
    });
}

/** A three-paragraph document whose middle paragraph is much shorter than the other two. */
function shortMiddleDocument(): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{
            id: 's1',
            blocks: [
                { id: 'p1', type: 'paragraph', content: [{ text: 'The first paragraph is deliberately long so that it '
                    + 'wraps onto two rendered lines in the served page, and the caret starts well to the right.' }] },
                { id: 'p2', type: 'paragraph', content: [{ text: 'short' }] },
                { id: 'p3', type: 'paragraph', content: [{ text: 'The third paragraph is also long enough to carry a '
                    + 'caret under the horizontal position the first paragraph established, which is what this case '
                    + 'is about.' }] },
            ],
        }],
    });
}

test.describe('WE-M1.4-P.4.2a keyboard and visual-line navigation in the served browser', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    // ---------------------------------------------------------------- 14.2 items 1-10: vertical movement

    test('1. Down moves the caret to the next rendered line inside a wrapped paragraph', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        const start = await inspectSelection(page);
        expect(start.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(start.anchorOffset).toBe(3);
        const caret = await caretRect(page);

        // The fixture must actually wrap in this browser, or the case proves nothing about visual lines.
        const model = await visualLines(page, [0, 0]);
        expect(model.lines.length, 'p1 must wrap onto several rendered lines').toBeGreaterThanOrEqual(3);
        const index = lineIndexFor(model, caret);
        expect(index).toBeGreaterThanOrEqual(0);

        await press(page, 'ArrowDown');

        // The independent expectation: the boundary in the next rendered line nearest the caret's horizontal position.
        const expected = nearestBoundary(model.lines[index + 1], caret.left);
        const native = await nativeSelection(page);
        expect(native.present).toBe(true);
        expect(native.collapsed, 'vertical navigation must leave a collapsed caret').toBe(true);
        expect(native.anchorPath, 'the caret is not at the independently measured boundary').toBe(expected.nodePath);
        expect(native.anchorOffset).toBe(expected.offset);

        const moved = await inspectSelection(page);
        expect(moved.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(moved.direction).toBe('collapsed');
        expect(moved.captureStatus).toBe('captured');
        expect(moved.restoreStatus, 'the native selection was not restored').toBe('restored');
        expect(moved.navigations).toBe(1);

        await expectUnchanged(page, before);
    });

    test('2. Up returns the caret to the line it came from, carrying the preferred horizontal position', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        const model = await visualLines(page, [0, 0]);
        const startRect = await caretRect(page);
        const startLine = lineIndexFor(model, startRect);
        expect(startLine).toBeGreaterThanOrEqual(0);

        await press(page, 'ArrowDown');
        const downRect = await caretRect(page);
        expect(lineIndexFor(model, downRect)).toBe(startLine + 1);

        await press(page, 'ArrowUp');

        // Back on the original line, at the boundary nearest the original caret's horizontal position: the preferred
        // position survived the intermediate move rather than being replaced by the second line's endpoint.
        const expected = nearestBoundary(model.lines[startLine], startRect.left);
        const native = await nativeSelection(page);
        expect(native.collapsed).toBe(true);
        expect(native.anchorPath).toBe(expected.nodePath);
        expect(native.anchorOffset).toBe(expected.offset);
        expect((await inspectSelection(page)).navigations).toBe(2);
        await expectUnchanged(page, before);
    });

    test('3. Down crosses an ordinary paragraph boundary through the engine, not through visual proximity', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // The end of p2 ('alpha' + bold 'beta' = 9 code points) is a hand-authored canonical coordinate.
        await clickCaret(page, [0, 1, 1, 0], 4);
        expect((await inspectSelection(page)).anchorOffset).toBe(9);
        expect((await inspectSelection(page)).anchorContainerPath).toBe('sections/0, blocks/1');

        await press(page, 'ArrowDown');

        // p3 is empty, so the only destination inside it is its caret affordance at canonical 0.
        const moved = await inspectSelection(page);
        expect(moved.anchorContainerPath).toBe('sections/0, blocks/2');
        expect(moved.anchorOffset).toBe(0);
        expect(moved.collapsed).toBe(true);
        expect(moved.direction).toBe('collapsed');
        await expectUnchanged(page, before);
    });

    test('4. Down moves into and out of an empty paragraph', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 1, 1, 0], 4);
        await press(page, 'ArrowDown');
        expect((await inspectSelection(page)).anchorContainerPath).toBe('sections/0, blocks/2');

        // Out of it again: down into p4, whose first rendered line begins at canonical 0.
        await press(page, 'ArrowDown');
        const moved = await inspectSelection(page);
        expect(moved.anchorContainerPath).toBe('sections/0, blocks/3');
        expect(moved.collapsed).toBe(true);
        expect(moved.direction).toBe('collapsed');

        // And back up into the empty paragraph.
        await press(page, 'ArrowUp');
        expect((await inspectSelection(page)).anchorContainerPath).toBe('sections/0, blocks/2');
        await expectUnchanged(page, before);
    });

    test('5. the preferred horizontal position survives a shorter line between two long ones', async ({ page }) => {
        await openDocument(page, shortMiddleDocument());
        const before = await documentState(page);

        // A caret well to the right in p1's first rendered line.
        await clickCaret(page, [0, 0, 0, 0], 60);
        const firstLines = await visualLines(page, [0, 0]);
        expect(firstLines.lines.length).toBeGreaterThanOrEqual(2);
        const origin = await caretRect(page);
        const originX = origin.left;
        const originLine = lineIndexFor(firstLines, origin);
        expect(originLine, 'the starting caret is not inside a measured line').toBeGreaterThanOrEqual(0);

        await press(page, 'ArrowDown');
        const secondLineRect = await caretRect(page);
        expect(lineIndexFor(firstLines, secondLineRect),
            'the caret did not move down exactly one rendered line from line ' + originLine)
            .toBe(originLine + 1);

        // The short paragraph: the caret can only go as far as 'short' allows, and that must not become the new
        // preferred position.
        await press(page, 'ArrowDown');
        const inShort = await inspectSelection(page);
        expect(inShort.anchorContainerPath).toBe('sections/0, blocks/1');
        expect(inShort.anchorOffset).toBeLessThanOrEqual('short'.length);

        await press(page, 'ArrowDown');
        const inThird = await inspectSelection(page);
        expect(inThird.anchorContainerPath).toBe('sections/0, blocks/2');

        // The caret in p3 must be near the original horizontal position, not at p3's start. A naive implementation
        // that re-anchored to the short line's endpoint would land at the beginning of the paragraph.
        const thirdRect = await caretRect(page);
        const thirdLines = await visualLines(page, [0, 2]);
        const nearestToOrigin = nearestBoundary(thirdLines.lines[0], originX);
        expect(Math.abs(thirdRect.left - originX), 'the caret abandoned the preferred horizontal position')
            .toBeLessThanOrEqual(Math.abs(nearestToOrigin.x - originX) + 2);
        await expectUnchanged(page, before);
    });

    test('6. vertical movement across multiple formatted runs keeps one visual line', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // p4 is 'one ' + bold 'two ' + 'three' = 13 code points across three runs on one rendered line. A caret at
        // offset 5 sits inside the bold run; moving down from p2's line into p3 and up again must land on p4's single
        // line rather than treating each run as its own line.
        await clickCaret(page, [0, 3, 2, 0], 2);
        expect((await inspectSelection(page)).anchorOffset).toBe(10);

        await press(page, 'ArrowUp');
        const up = await inspectSelection(page);
        expect(up.anchorContainerPath).toBe('sections/0, blocks/2');
        expect(up.anchorOffset).toBe(0);

        await press(page, 'ArrowDown');
        const down = await inspectSelection(page);
        expect(down.anchorContainerPath).toBe('sections/0, blocks/3');
        // p4's rendered line is measured independently. The caret's own box must fall inside that one line's vertical
        // band and inside the horizontal span its three runs actually occupy; the canonical offset is deliberately not
        // compared with the measured DOM boundary offsets, which live in a different coordinate system.
        const p4Lines = await visualLines(page, [0, 3]);
        expect(p4Lines.lines.length, 'p4 must render as one visual line across its three runs').toBe(1);
        const caret = await caretRect(page);
        expect(lineIndexFor(p4Lines, caret)).toBe(0);
        const line = p4Lines.lines[0];
        expect(caret.left).toBeGreaterThanOrEqual(line.boundaries[0].x - 2);
        expect(caret.left).toBeLessThanOrEqual(line.boundaries[line.boundaries.length - 1].x + 2);
        await expectUnchanged(page, before);
    });

    test('7. vertical movement across an explicit line break', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // p5 is 'before' + hard break + 'after' = 12 code points, the break occupying offset 6. A caret inside 'before'
        // is at canonical 2; the hard break puts 'after' on the next rendered line.
        await clickCaret(page, [0, 4, 2, 0], 2);
        expect((await inspectSelection(page)).anchorOffset).toBe(9);

        await press(page, 'ArrowUp');
        const up = await inspectSelection(page);
        expect(up.anchorContainerPath).toBe('sections/0, blocks/4');
        expect(up.anchorOffset).toBeLessThanOrEqual(6);

        await press(page, 'ArrowDown');
        const down = await inspectSelection(page);
        expect(down.anchorContainerPath).toBe('sections/0, blocks/4');
        expect(down.anchorOffset).toBeGreaterThanOrEqual(7);
        await expectUnchanged(page, before);
    });

    test('8. the first and last visual lines give a deterministic boundary no-change result', async ({ page }) => {
        await openDocument(page, singleParagraph('one two three'));
        const before = await documentState(page);

        // The only rendered line of a one-paragraph document: Up and Down both have nowhere to go.
        await clickCaret(page, [0, 0, 0, 0], 4);
        const start = await inspectSelection(page);
        expect(start.anchorOffset).toBe(4);
        expect(start.navigations).toBe(0);

        await press(page, 'ArrowUp');
        const up = await inspectSelection(page);
        expect(up.anchorOffset, 'Up at the first visual line moved the caret').toBe(4);
        expect(up.navigations, 'a boundary no-change must not count as a navigation').toBe(0);
        expect(up.navigationNoChanges).toBe(1);

        await press(page, 'ArrowDown');
        const down = await inspectSelection(page);
        expect(down.anchorOffset).toBe(4);
        expect(down.navigationNoChanges).toBe(2);

        // Navigation does not wrap to the opposite end of the document.
        expect(down.direction).toBe('collapsed');
        await expectUnchanged(page, before);
    });

    test('9. repeated Down navigation in a long document stays bounded and reaches the end', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        const model = await visualLines(page, [0, 0]);
        const startLine = lineIndexFor(model, await caretRect(page));

        // One press per rendered line of p1, plus enough presses to walk the rest of the document. The caret must
        // advance one line per press while it is inside p1 and must never move backwards.
        let previousOffset = 3;
        for (let step = 0; step < model.lines.length - startLine - 1; step += 1) {
            await press(page, 'ArrowDown');
            const after = await inspectSelection(page);
            expect(after.anchorContainerPath).toBe('sections/0, blocks/0');
            expect(after.focusOffset).toBeGreaterThan(previousOffset);
            previousOffset = Number(after.focusOffset);
        }

        // The presses that leave p1 land in the following blocks rather than wrapping or refusing.
        await press(page, 'ArrowDown');
        const left = await inspectSelection(page);
        expect(left.anchorContainerPath).toBe('sections/0, blocks/1');
        expect((await inspectSelection(page)).navigations).toBe(model.lines.length - startLine);
        await expectUnchanged(page, before);
    });

    test('10. navigation after a viewport resize uses the new line structure', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        const wide = await visualLines(page, [0, 0]);
        const wideCount = wide.lines.length;

        // A narrower viewport re-wraps the same paragraph without changing either generation.
        await page.evaluate(() => {
            const stage = document.querySelector<HTMLElement>('#we-playground-stage');
            if (stage === null) throw new Error('no stage');
            stage.style.width = '320px';
        });
        await page.evaluate(() => document.body.offsetHeight);
        const narrow = await visualLines(page, [0, 0]);
        expect(narrow.lines.length, 'the narrower stage must re-wrap the paragraph')
            .toBeGreaterThan(wideCount);

        // The caret is re-established after the reflow, and Down uses the new lines.
        await clickCaret(page, [0, 0, 0, 0], 3);
        const caret = await caretRect(page);
        const index = lineIndexFor(narrow, caret);
        expect(index).toBeGreaterThanOrEqual(0);

        await press(page, 'ArrowDown');
        const expected = nearestBoundary(narrow.lines[index + 1], caret.left);
        const native = await nativeSelection(page);
        expect(native.anchorPath).toBe(expected.nodePath);
        expect(native.anchorOffset).toBe(expected.offset);
        expect(Number((await inspectSelection(page)).projectionGeneration))
            .toBe(Number((await status(page)).projectionGeneration));
        await expectUnchanged(page, before);
    });

    // ------------------------------------------------------ 14.2 items 11-16: selection extension

    test('11. Shift + Down extends the selection to the next visual line', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        await press(page, 'Shift+ArrowDown');

        const selection = await inspectSelection(page);
        expect(selection.collapsed).toBe(false);
        expect(selection.direction).toBe('forward');
        expect(selection.anchorOffset).toBe(3);
        expect(selection.focusOffset).toBeGreaterThan(3);

        // The native selection agrees, and runs forward.
        const native = await nativeSelection(page);
        expect(native.collapsed).toBe(false);
        expect(native.runsBackward).toBe(false);
        expect(native.text.length).toBeGreaterThan(0);
        await expectUnchanged(page, before);
    });

    test('12. Shift + Up extends the selection to the previous visual line', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // A caret on p1's second rendered line, then Shift + Up.
        await clickCaret(page, [0, 0, 0, 0], 3);
        await press(page, 'ArrowDown');
        const anchor = await inspectSelection(page);
        await press(page, 'Shift+ArrowUp');

        const selection = await inspectSelection(page);
        expect(selection.collapsed).toBe(false);
        expect(selection.direction).toBe('backward');
        expect(selection.anchorOffset).toBe(anchor.focusOffset);
        expect(selection.focusOffset).toBeLessThan(Number(anchor.focusOffset));

        const native = await nativeSelection(page);
        expect(native.runsBackward, 'the native selection lost its direction').toBe(true);
        await expectUnchanged(page, before);
    });

    test('13. vertical selection reduces when the focus comes back through the anchor', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        await press(page, 'Shift+ArrowDown');
        await press(page, 'Shift+ArrowDown');
        const extended = await inspectSelection(page);
        expect(extended.direction).toBe('forward');
        const extendedFocus = spanKey(extended.focusContainerPath, extended.focusOffset);
        const anchorKey = spanKey(extended.anchorContainerPath, extended.anchorOffset);

        // One Shift + Up press moves the focus back one visual line. The selection is shorter than it was but still
        // forward and still non-collapsed, which is what "reduce" means here: the anchor never moves.
        await press(page, 'Shift+ArrowUp');
        const reduced = await inspectSelection(page);
        expect(reduced.collapsed).toBe(false);
        expect(reduced.direction).toBe('forward');
        expect(reduced.anchorOffset).toBe(3);
        const reducedFocus = spanKey(reduced.focusContainerPath, reduced.focusOffset);
        expect(reducedFocus, 'the focus did not come back toward the anchor').toBeLessThan(extendedFocus);
        expect(reducedFocus, 'the focus came back past the anchor, which is the next case').toBeGreaterThan(anchorKey);
        await expectUnchanged(page, before);
    });

    test('14. crossing the anchor reverses the selection direction', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // The anchor must sit on a line that has a line above it, otherwise there is nothing to cross. p1 is the
        // document's first paragraph, so the caret is first moved down to p1's second rendered line and that becomes
        // the anchor.
        await clickCaret(page, [0, 0, 0, 0], 3);
        await press(page, 'ArrowDown');
        const anchor = await inspectSelection(page);
        await press(page, 'Shift+ArrowDown');
        await press(page, 'Shift+ArrowUp');

        // The focus has come back exactly onto the anchor, which collapses the selection while keeping the anchor.
        const collapsed = await inspectSelection(page);
        expect(collapsed.collapsed).toBe(true);
        expect(collapsed.anchorOffset).toBe(anchor.focusOffset);

        // One more press in the same direction extends the selection the other way, so the direction reverses.
        await press(page, 'Shift+ArrowUp');
        const selection = await inspectSelection(page);
        expect(selection.collapsed).toBe(false);
        expect(selection.direction).toBe('backward');
        expect(selection.anchorOffset).toBe(anchor.focusOffset);
        expect(spanKey(selection.focusContainerPath, selection.focusOffset),
            'the focus did not move ahead of the anchor').toBeLessThan(spanKey(selection.anchorContainerPath,
            selection.anchorOffset));

        const native = await nativeSelection(page);
        expect(native.runsBackward, 'the restored native selection does not run backward').toBe(true);
        await expectUnchanged(page, before);
    });

    test('15. navigation from an existing forward selection collapses at the focus first', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // A forward drag inside p1, then a plain Down. The caret reference is the focus, so the caret must not jump
        // back to the anchor.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 3 }, { path: [0, 0, 0, 0], offset: 12 });
        const forward = await inspectSelection(page);
        expect(forward.direction).toBe('forward');
        expect(forward.focusOffset).toBe(12);

        await press(page, 'ArrowDown');
        const after = await inspectSelection(page);
        expect(after.collapsed).toBe(true);
        expect(after.direction).toBe('collapsed');
        expect(Number(after.focusOffset)).toBeGreaterThan(12);
        await expectUnchanged(page, before);
    });

    test('16. navigation from an existing backward selection collapses at the focus first', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // A backward drag: down to offset 12, then up to offset 3, so the focus is the earlier endpoint.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 12 }, { path: [0, 0, 0, 0], offset: 3 });
        const backward = await inspectSelection(page);
        expect(backward.direction).toBe('backward');
        expect(backward.focusOffset).toBe(3);

        await press(page, 'ArrowDown');
        const after = await inspectSelection(page);
        expect(after.collapsed).toBe(true);
        expect(after.direction).toBe('collapsed');
        expect(Number(after.focusOffset)).toBeGreaterThan(3);
        await expectUnchanged(page, before);
    });

    // ------------------------------------------------- 14.2 items 17-22: visual-line Home and End

    // The fixture item 21 needs. `CJK_TEXT` has no whitespace at all, so every rendered line break inside it is a soft
    // wrap between two characters rather than a break at a space. That is what makes the end of one rendered line and
    // the start of the next the same canonical position. It is deliberately long: the number of code points a rendered
    // line can hold depends on the host's CJK font fallback, and the Linux Chromium runner fits roughly twice as many
    // characters per line as the Windows one, so 384 code points keep the guard below this paragraph wrapping onto at
    // least three rendered lines in every supported environment.
    const CJK_RUN = '日本語中文한자';
    const CJK_TEXT = CJK_RUN.repeat(48);

    function cjkParagraphDocument(): string {
        return JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: CJK_TEXT }] }] }],
        });
    }

    test('17. Home moves to the start of the current rendered line, not the paragraph', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // A caret on p1's first rendered line, then Down onto its second.
        await clickCaret(page, [0, 0, 0, 0], 3);
        const model = await visualLines(page, [0, 0]);
        await press(page, 'ArrowDown');
        const caret = await caretRect(page);
        const index = lineIndexFor(model, caret);
        expect(index).toBe(1);

        await press(page, 'Home');

        // The independent expectation: the leftmost caret boundary the browser actually rendered on that line.
        const expected = model.lines[index].boundaries[0];
        const native = await nativeSelection(page);
        expect(native.collapsed).toBe(true);
        expect(native.anchorPath, 'the caret is not at the measured line start').toBe(expected.nodePath);
        expect(native.anchorOffset).toBe(expected.offset);

        const moved = await inspectSelection(page);
        expect(moved.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(moved.anchorOffset).toBe(expected.offset);
        expect(Number(moved.anchorOffset), 'Home went to the paragraph start rather than the line start')
            .toBeGreaterThan(0);
        expect(moved.navigations).toBe(2);
        await expectUnchanged(page, before);
    });

    test('18. End moves to the end of the current rendered line, not the paragraph', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        const model = await visualLines(page, [0, 0]);
        const caret = await caretRect(page);
        const index = lineIndexFor(model, caret);
        expect(index).toBe(0);

        await press(page, 'End');

        const line = model.lines[index];
        const expected = line.boundaries[line.boundaries.length - 1];
        const native = await nativeSelection(page);
        expect(native.collapsed).toBe(true);
        expect(native.anchorPath, 'the caret is not at the measured line end').toBe(expected.nodePath);
        expect(native.anchorOffset).toBe(expected.offset);

        const moved = await inspectSelection(page);
        expect(moved.anchorOffset).toBe(expected.offset);
        expect(Number(moved.anchorOffset), 'End went to the paragraph end rather than the line end')
            .toBeLessThan(P1_TEXT.length);
        // A soft wrap is ambiguous, and the bridge's own vocabulary is what distinguishes this place from the start
        // of the next line (directive §7.4: no new canonical affinity semantics).
        expect(moved.focusAffinity).toBe('upstream');
        await expectUnchanged(page, before);
    });

    test('19. Shift + Home extends the selection to the start of the current rendered line', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        const model = await visualLines(page, [0, 0]);
        await press(page, 'ArrowDown');
        const caret = await caretRect(page);
        const index = lineIndexFor(model, caret);
        const anchor = await inspectSelection(page);

        await press(page, 'Shift+Home');

        const line = model.lines[index];
        const expected = line.boundaries[0];
        const selection = await inspectSelection(page);
        expect(selection.collapsed).toBe(false);
        expect(selection.direction).toBe('backward');
        expect(selection.anchorOffset).toBe(anchor.focusOffset);
        expect(selection.focusOffset).toBe(expected.offset);

        const native = await nativeSelection(page);
        expect(native.runsBackward, 'the restored native selection does not run backward').toBe(true);
        expect(native.text.length).toBeGreaterThan(0);
        await expectUnchanged(page, before);
    });

    test('20. Shift + End extends the selection to the end of the current rendered line', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        const model = await visualLines(page, [0, 0]);
        const caret = await caretRect(page);
        const index = lineIndexFor(model, caret);
        const anchor = await inspectSelection(page);

        await press(page, 'Shift+End');

        const line = model.lines[index];
        const expected = line.boundaries[line.boundaries.length - 1];
        const selection = await inspectSelection(page);
        expect(selection.collapsed).toBe(false);
        expect(selection.direction).toBe('forward');
        expect(selection.anchorOffset).toBe(anchor.focusOffset);
        expect(selection.focusOffset).toBe(expected.offset);

        const native = await nativeSelection(page);
        expect(native.runsBackward).toBe(false);
        expect(native.text, 'the native selection does not hold the extended range').toBe(P1_TEXT.slice(3, expected.offset));
        await expectUnchanged(page, before);
    });

    test('21. the two spellings of a soft wrap stay apart, and each one navigates its own line', async ({ page }) => {
        await openDocument(page, cjkParagraphDocument());
        const before = await documentState(page);

        // No whitespace at all, so every break inside the paragraph is a soft wrap between two characters. The browser
        // measures such a caret twice - at the end of the line above and at the start of the line below - and the
        // caret's own affinity is what says which of the two the user is looking at (directive §8.2).
        const model = await visualLines(page, [0, 0]);
        expect(model.lines.length, 'the CJK paragraph must wrap onto several rendered lines')
            .toBeGreaterThanOrEqual(3);
        const firstLineStart = model.lines[0].boundaries[0];
        const firstLineEnd = model.lines[0].boundaries[model.lines[0].boundaries.length - 1];
        const secondLineStart = model.lines[1].boundaries[0];
        const secondLineEnd = model.lines[1].boundaries[model.lines[1].boundaries.length - 1];
        expect(firstLineEnd.offset, 'the fixture must put the two spellings on one canonical position')
            .toBe(secondLineStart.offset);

        // Spelling one: End on the first rendered line leaves the caret at that line's end, the upstream spelling of
        // the shared position. Home from there returns to the *first* line's start, not to the second line's.
        await clickCaret(page, [0, 0, 0, 0], 0);
        await press(page, 'End');
        const upstream = await inspectSelection(page);
        expect(upstream.focusOffset).toBe(firstLineEnd.offset);
        expect(upstream.focusAffinity).toBe('upstream');
        await press(page, 'Home');
        const backOnFirst = await inspectSelection(page);
        expect(backOnFirst.focusOffset, 'Home moved an upstream caret off the first line')
            .toBe(firstLineStart.offset);

        // Spelling two: Down from the first line's start arrives at the same canonical position as the *start* of the
        // second line. Home there is a no-change rather than a jump back up, and End runs to the second line's end.
        await clickCaret(page, [0, 0, 0, 0], 0);
        await press(page, 'ArrowDown');
        const downstream = await inspectSelection(page);
        expect(downstream.focusOffset).toBe(secondLineStart.offset);
        await press(page, 'Home');
        const stillOnSecond = await inspectSelection(page);
        expect(stillOnSecond.focusOffset, 'Home moved a line-start caret onto the line above')
            .toBe(secondLineStart.offset);
        await press(page, 'End');
        const secondEnd = await inspectSelection(page);
        expect(secondEnd.focusOffset, 'End did not run to the second rendered line\'s end')
            .toBe(secondLineEnd.offset);
        await expectUnchanged(page, before);
    });

    test('22. Home and End in an empty paragraph move nothing', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // Reach the empty paragraph the way the vertical cases do, rather than clicking into it.
        await clickCaret(page, [0, 1, 1, 0], 4);
        await press(page, 'ArrowDown');
        const inEmpty = await inspectSelection(page);
        expect(inEmpty.anchorContainerPath).toBe('sections/0, blocks/2');
        expect(inEmpty.anchorOffset).toBe(0);
        expect(inEmpty.navigations).toBe(1);

        await press(page, 'Home');
        await press(page, 'End');

        const settled = await inspectSelection(page);
        expect(settled.anchorContainerPath).toBe('sections/0, blocks/2');
        expect(settled.anchorOffset, 'Home or End left the empty paragraph').toBe(0);
        expect(settled.direction).toBe('collapsed');
        expect(settled.navigations, 'Home or End in an empty paragraph moved the caret').toBe(1);
        // Either a boundary no-change or a typed refusal is acceptable and both are documented; what is not acceptable
        // is a move, and the two counters together account for both presses.
        expect(Number(settled.navigationNoChanges) + Number(settled.navigationRefusals)).toBe(2);
        await expectUnchanged(page, before);
    });

    // ------------------------------------------------ 14.2 items 23-30: word and document boundaries

    // Every offset asserted in this group is written out by hand beside the text that declares it. Canonical offsets
    // are code points, so the emoji and combining cases below are counted in code points even though their DOM text
    // nodes hold more UTF-16 units than that.
    const WORDS_SENTENCE = 'hello world foo bar';
    const PUNCT_SENTENCE = 'a, b.';
    const EMOJI_SENTENCE = 'A\ud83d\ude0d B';
    const COMBINING_SENTENCE = 'e\u0300x y';
    const CJK_MIXED_SENTENCE = '\uAC02\uAC02 hi \u4E3C\u4E3D \u4F39\u4F3A';

    test('23. Ctrl + Right and Ctrl + Left walk word boundaries', async ({ page }) => {
        await openDocument(page, singleParagraph(WORDS_SENTENCE));
        const before = await documentState(page);

        // hello(0-5) ' '(5-6) world(6-11) ' '(11-12) foo(12-15) ' '(15-16) bar(16-19). Whitespace is stepped over,
        // so the stops going right are the ends of the words.
        await clickCaret(page, [0, 0, 0, 0], 0);
        for (const expected of [5, 11, 15, 19]) {
            await press(page, 'Control+ArrowRight');
            const moved = await inspectSelection(page);
            expect(moved.collapsed).toBe(true);
            expect(moved.anchorContainerPath).toBe('sections/0, blocks/0');
            expect(moved.anchorOffset, 'Ctrl + Right did not reach the authored word end').toBe(expected);
        }

        // Past the last word there is nowhere to go, and that is a boundary result rather than a wrap or a refusal.
        await press(page, 'Control+ArrowRight');
        const atEnd = await inspectSelection(page);
        expect(atEnd.anchorOffset).toBe(19);
        expect(atEnd.navigations).toBe(4);
        expect(atEnd.navigationNoChanges).toBe(1);

        // Going left the stops are the starts of the words.
        for (const expected of [16, 12, 6, 0]) {
            await press(page, 'Control+ArrowLeft');
            expect((await inspectSelection(page)).anchorOffset).toBe(expected);
        }
        await press(page, 'Control+ArrowLeft');
        expect((await inspectSelection(page)).navigations).toBe(8);
        expect((await inspectSelection(page)).navigationNoChanges).toBe(2);
        await expectUnchanged(page, before);
    });

    test('24. a formatting-run boundary is not a word boundary', async ({ page }) => {
        await openDocument(page, JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{
                id: 's1',
                blocks: [{
                    id: 'p1', type: 'paragraph',
                    content: [{ text: 'ab', marks: ['bold'] }, { text: 'cd' }],
                }],
            }],
        }));
        const before = await documentState(page);

        // 'ab' is bold and 'cd' is not, so the projected paragraph is two runs; canonically it is one run of four
        // letters, and the only word boundary is at 4.
        await clickCaret(page, [0, 0, 0, 0], 0);
        await press(page, 'Control+ArrowRight');
        const moved = await inspectSelection(page);
        expect(moved.anchorOffset, 'the run boundary at 2 was treated as a word boundary').toBe(4);
        expect(moved.collapsed).toBe(true);

        await press(page, 'Control+ArrowLeft');
        expect((await inspectSelection(page)).anchorOffset).toBe(0);
        await expectUnchanged(page, before);
    });

    test('25. punctuation is a stop and consecutive whitespace is stepped over', async ({ page }) => {
        await openDocument(page, singleParagraph(PUNCT_SENTENCE));
        const before = await documentState(page);

        // 'a'(0-1) ','(1-2) ' '(2-3) 'b'(3-4) '.'(4-5).
        await clickCaret(page, [0, 0, 0, 0], 0);
        for (const expected of [1, 2, 4, 5]) {
            await press(page, 'Control+ArrowRight');
            expect((await inspectSelection(page)).anchorOffset).toBe(expected);
        }
        await expectUnchanged(page, before);
    });

    test('26. Korean, Japanese and Chinese text reach only carets the bridge accepts', async ({ page }) => {
        await openDocument(page, singleParagraph(CJK_MIXED_SENTENCE));
        const before = await documentState(page);

        // Hangul, Latin and two CJK words: 11 code points. How many stops Chromium's own segmentation reports for
        // Hangul and Kanji is locale-dependent, so what is claimed here is the invariant the directive allows: every
        // destination is a caret the bridge and the engine accepted, offsets strictly increase, and the walk ends at
        // the document's end rather than inside a character (§9: no locale-independent segmentation claim).
        await clickCaret(page, [0, 0, 0, 0], 0);
        let offset = 0;
        let steps = 0;
        while (offset < CJK_MIXED_SENTENCE.length) {
            await press(page, 'Control+ArrowRight');
            const report = await inspectSelection(page);
            expect(report.available, 'step ' + steps).toBe(true);
            expect(report.restoreStatus, 'step ' + steps).toBe('restored');
            steps += 1;
            expect(steps).toBeLessThanOrEqual(12);
            const next = Number(report.focusOffset);
            if (next <= offset) {
                // The walk stopped short of the end: that has to be an accounted boundary result, never a silent
                // refusal to move.
                expect(Number(report.navigationNoChanges) + Number(report.navigationRefusals), 'step ' + steps)
                    .toBe(steps);
                break;
            }
            offset = next;
        }
        expect(offset).toBe(11);
        expect(steps).toBeGreaterThan(0);
        await expectUnchanged(page, before);
    });

    test('27. a surrogate pair and a combining sequence are never split', async ({ page }) => {
        // 'A' + U+1F60D + ' ' + 'B' is five UTF-16 units in the projected text node but four code points canonically.
        await openDocument(page, singleParagraph(EMOJI_SENTENCE));
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 0);
        for (const expected of [1, 2, 4]) {
            await press(page, 'Control+ArrowRight');
            const moved = await inspectSelection(page);
            expect(moved.anchorOffset, 'the walk split the surrogate pair').toBe(expected);
            expect(moved.restoreStatus).toBe('restored');
        }
        await expectUnchanged(page, before);

        // 'e' + U+0300 is one grapheme cluster spanning offsets 0-3, then ' ' at 3-4 and 'y' at 4-5, so the first
        // boundary is 3 and offset 1 is not a destination at all.
        await openDocument(page, singleParagraph(COMBINING_SENTENCE));
        await clickCaret(page, [0, 0, 0, 0], 0);
        await press(page, 'Control+ArrowRight');
        expect((await inspectSelection(page)).anchorOffset, 'the walk split the combining sequence').toBe(3);
        await press(page, 'Control+ArrowRight');
        expect((await inspectSelection(page)).anchorOffset).toBe(5);
    });

    test('28. Ctrl + Shift extends and reduces a selection by words', async ({ page }) => {
        await openDocument(page, singleParagraph(WORDS_SENTENCE));
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 0);
        await press(page, 'Control+Shift+ArrowRight');
        const first = await inspectSelection(page);
        expect(first.collapsed).toBe(false);
        expect(first.direction).toBe('forward');
        expect(first.anchorOffset).toBe(0);
        expect(first.focusOffset).toBe(5);

        await press(page, 'Control+Shift+ArrowRight');
        expect((await inspectSelection(page)).focusOffset).toBe(11);

        // Reducing back through the last word leaves the anchor exactly where it was.
        await press(page, 'Control+Shift+ArrowLeft');
        const reduced = await inspectSelection(page);
        expect(reduced.anchorOffset).toBe(0);
        expect(reduced.focusOffset).toBe(6);
        expect(reduced.direction).toBe('forward');

        const native = await nativeSelection(page);
        expect(native.runsBackward).toBe(false);
        expect(native.text).toBe(WORDS_SENTENCE.slice(0, 6));
        await expectUnchanged(page, before);
    });

    test('29. Ctrl + Home and Ctrl + End use canonical story order, not DOM order', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        await press(page, 'Control+End');

        // The last eligible caret of the story is the end of p5, whose text is 'before' + hard break + 'after' = 12
        // code points. It is not the end of the last DOM text node of the last block that happens to have one.
        const atEnd = await inspectSelection(page);
        expect(atEnd.collapsed).toBe(true);
        expect(atEnd.anchorContainerPath).toBe('sections/0, blocks/4');
        expect(atEnd.anchorOffset).toBe(12);

        await press(page, 'Control+Home');
        const atStart = await inspectSelection(page);
        expect(atStart.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(atStart.anchorOffset).toBe(0);
        expect(atStart.navigations).toBe(2);
        await expectUnchanged(page, before);
    });

    test('30. Ctrl + Shift + Home and Ctrl + Shift + End extend to the document boundaries', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        await press(page, 'Control+Shift+End');

        const extended = await inspectSelection(page);
        expect(extended.collapsed).toBe(false);
        expect(extended.direction).toBe('forward');
        expect(extended.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(extended.anchorOffset).toBe(3);
        expect(extended.focusContainerPath).toBe('sections/0, blocks/4');
        expect(extended.focusOffset).toBe(12);

        // The focus crosses the anchor, so the direction reverses and the anchor does not move.
        await press(page, 'Control+Shift+Home');
        const reversed = await inspectSelection(page);
        expect(reversed.direction).toBe('backward');
        expect(reversed.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(reversed.anchorOffset).toBe(3);
        expect(reversed.focusContainerPath).toBe('sections/0, blocks/0');
        expect(reversed.focusOffset).toBe(0);

        const native = await nativeSelection(page);
        expect(native.runsBackward, 'the restored native selection does not run backward').toBe(true);
        await expectUnchanged(page, before);
    });

    // ------------------------------------------------- 14.2 items 31-44: ownership, refusal, lifecycle
    //
    // Three of the directive's 44 scenarios are deterministic lifecycle, resource and failure paths a real browser
    // cannot reach without racing it: 33 (a selection endpoint stamped by a superseded projection), 35 (a bounded
    // resource refusal) and 38 (session disposal releasing navigation state). Those are covered synthetically in
    // `browser/tests/navigation.test.ts`, where the generation, the allowance and the disposal can be driven exactly.
    // Everything else in this group is driven with real keyboard and pointer input against the served page.

    /** One read of the retained selection, for the cases that deliberately leave it where it was. */
    async function readSelection(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
        return selectionReport(page, '{"action":"inspect"}');
    }

    function envelopeOf(envelope: Record<string, unknown>, kind: string): Record<string, unknown> {
        // The envelope's own refusal code is the useful failure message.
        expect(envelope.kind, JSON.stringify(envelope)).toBe(kind);
        return envelope[kind] as Record<string, unknown>;
    }

    /** The canonical document the page's own Export control offers, parsed. */
    async function exportedDocument(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
        const envelope = await clickCommand(page, 'export');
        expect(envelope.kind).toBe('export');
        const url = String(envelope.downloadUrl);
        expect(url, JSON.stringify(envelope)).toMatch(/^blob:/);
        const text = await page.evaluate((target: string) => fetch(target).then((r) => r.text()), url);
        return JSON.parse(text) as Record<string, unknown>;
    }

    interface Block { id: string; type: string; content?: unknown[] }

    function blocksOf(exported: Record<string, unknown>): Block[] {
        const sections = (exported.sections ?? []) as { blocks?: unknown[] }[];
        const blocks: Block[] = [];
        for (const section of sections) {
            for (const block of section.blocks ?? []) blocks.push(block as Block);
        }
        return blocks;
    }

    /** Each block's canonical text, with a hard break spelled as a newline the way the export declares it. */
    function blockTexts(blocks: Block[]): string[] {
        return blocks.map((block) => {
            let text = '';
            for (const entry of block.content ?? []) {
                const record = entry as Record<string, unknown>;
                if (typeof record.text === 'string') text += record.text;
                else if (record.type === 'lineBreak') text += '\n';
                else if (record.type === 'tab') text += '\t';
            }
            return text;
        });
    }

    /** The concatenation of the runs of one block that the canonical document marks bold. */
    function boldRuns(block: Block | null): string {
        let bold = '';
        for (const entry of block?.content ?? []) {
            const record = entry as Record<string, unknown>;
            const marks = record.marks;
            const kinds = Array.isArray(marks)
                ? marks.map((mark) => typeof mark === 'string'
                    ? mark
                    : String((mark as Record<string, unknown>).type ?? ''))
                : [];
            if (kinds.includes('bold') && typeof record.text === 'string') bold += record.text;
        }
        return bold;
    }

    /** The concatenation of every run the canonical document marks bold, in one block. */
    function boldTextIn(exported: Record<string, unknown>, index: number): string {
        return boldRuns((blocksOf(exported)[index] as Block | undefined) ?? null);
    }

    /** The concatenation of every run the canonical document marks bold. */
    function boldText(exported: Record<string, unknown>): string {
        let bold = '';
        for (const block of blocksOf(exported)) bold += boldRuns(block);
        return bold;
    }

    const DOWN_REQUEST = '{"action":"navigate","key":"ArrowDown","shift":false,"control":false}';

    test('31. a navigation key the editor does not own is left to the browser', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        expect((await readSelection(page)).navigations).toBe(0);

        // Focus and caret move to a control the page owns, outside the projection.
        await page.evaluate(() => {
            const control = document.querySelector<HTMLElement>('#we-playground-open');
            if (control === null) throw new Error('no open control');
            control.focus();
        });
        await page.keyboard.press('ArrowDown');

        const after = await readSelection(page);
        expect(after.navigations, 'the editor claimed a key outside its projection').toBe(0);
        expect(after.code).toBe('playground.selectionOutsideProjection');
        expect(after.reason).toContain('not wholly inside the editor projection');
        expect((await nativeSelection(page)).anchorPath, 'the browser lost its own caret').toBe('outside');
        await expectUnchanged(page, before);
    });

    test('32. a straddling native selection is refused and cannot authorize navigation', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        expect((await readSelection(page)).navigations).toBe(0);

        // One endpoint inside the projection, one in a control the page owns. The straddle has to be observed while it
        // is still in force: a following key press lets the browser resolve the range its own way first, which is not
        // the state this case is about.
        await page.evaluate((selector: string) => {
            const root = document.querySelector(selector);
            const control = document.querySelector<HTMLElement>('#we-playground-open');
            if (root === null || control === null) throw new Error('no projection root or open control');
            const text = root.querySelector('span')?.firstChild ?? null;
            if (text === null) throw new Error('no projected text node');
            document.getSelection()?.setBaseAndExtent(text, 2, control, 0);
        }, FLOW_ROOT);

        const straddling = await nativeSelection(page);
        expect(straddling.anchorPath, 'the fixture did not put one endpoint inside the projection').not.toBe('outside');
        expect(straddling.focusPath, 'the fixture did not put the other endpoint outside it').toBe('outside');

        const refused = await readSelection(page);
        expect(refused.navigations, 'a straddling selection authorized navigation').toBe(0);
        // The capture path names its own refusal: the selection endpoints, not the retained canonical selection, are
        // what the straddle makes unusable.
        expect(refused.code, JSON.stringify(refused)).toBe('playground.outsideProjection');
        expect(refused.reason).toContain('straddles the projection boundary');
        expect(refused.retained, 'the straddling selection left a canonical selection in force').toBe(false);

        // The key that follows is answered by the browser, not by this layer: the active selection was retired by the
        // straddle, so nothing the keyboard does next may reach the document.
        await page.keyboard.press('ArrowDown');
        expect((await readSelection(page)).navigations).toBe(0);
        await expectUnchanged(page, before);
    });

    test('34. a projection the page changed underneath cannot authorize navigation', async ({ page }) => {
        await openDocument(page, singleParagraph('abcdef'));
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 2);
        expect((await readSelection(page)).navigations).toBe(0);

        // The projected text is rewritten with no input event, so the editing layer is never told about it.
        const mutated = await page.evaluate((selector: string) => {
            const root = document.querySelector(selector);
            const run = root?.querySelector('span');
            if (run === null || run === undefined) throw new Error('no projected run');
            const previous = run.textContent;
            run.textContent = previous + 'XYZ';
            return { previous, current: run.textContent };
        }, FLOW_ROOT);
        expect(mutated, 'the projection really was changed on the page')
            .toEqual({ previous: 'abcdef', current: 'abcdefXYZ' });

        await page.keyboard.press('ArrowDown');

        const after = await readSelection(page);
        expect(after.navigations, 'navigation ran over a projection the page had changed').toBe(0);
        expect(after.code, JSON.stringify(after)).not.toBeNull();

        // The canonical document is exactly what it was: the tampering was neither adopted nor edited into. The
        // stage's own markup is deliberately not compared here, because the tampering is the case being observed.
        const afterState = await documentState(page);
        expect(afterState.canonical).toBe(before.canonical);
        expect(afterState.revision).toBe(before.revision);
    });

    /** Twenty long paragraphs: tall enough that the caret has to travel further than the viewport can show. */
    function tallDocument(): string {
        const blocks: Block[] = [];
        for (let index = 0; index < 20; index += 1) {
            blocks.push({
                id: 'p' + String(index + 1), type: 'paragraph',
                content: [{ text: LONG_SENTENCE + LONG_SENTENCE + 'paragraph number ' + String(index + 1) }],
            });
        }
        return JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks }],
        });
    }

    test('36. replacing the document retires the navigation state the previous document established', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);

        // Two navigator-driven Down presses warm the visual-line cache for p1.
        const warm = await selectionReport(page, DOWN_REQUEST);
        expect(warm.navigationStatus).toBe('moved');
        expect(Number(warm.navigationLineCacheHits)).toBe(0);
        const warmAgain = await selectionReport(page, DOWN_REQUEST);
        expect(warmAgain.navigationStatus).toBe('moved');
        expect(Number(warmAgain.navigationLineCacheHits), 'the visual-line cache did not absorb the second press')
            .toBeGreaterThan(0);

        // A replacement document moves both generations, and nothing the navigator retained may survive it.
        await openDocument(page, singleParagraph(LONG_SENTENCE + LONG_SENTENCE + LONG_SENTENCE));
        await clickCaret(page, [0, 0, 0, 0], 0);

        const after = await selectionReport(page, DOWN_REQUEST);
        expect(after.navigationStatus).toBe('moved');
        expect(Number(after.navigationLineCacheHits), 'a geometry cache outlived the projection that qualified it')
            .toBe(0);
        expect(Number(after.snapshotGeneration)).toBeGreaterThan(Number(warmAgain.snapshotGeneration));
        expect(Number(after.projectionGeneration)).toBeGreaterThan(Number(warmAgain.projectionGeneration));
        expect(after.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(Number(after.focusOffset)).toBeGreaterThan(0);
    });

    test('37. re-projecting the same document retires the geometry the navigator cached', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);

        const warm = await selectionReport(page, DOWN_REQUEST);
        expect(warm.navigationStatus).toBe('moved');
        const warmAgain = await selectionReport(page, DOWN_REQUEST);
        expect(Number(warmAgain.navigationLineCacheHits), 'the cache did not absorb the second press')
            .toBeGreaterThan(0);

        // The page's own re-projection: the same canonical document, a new projection.
        expect(outcomeOf(await clickCommand(page, 'refresh')).ok).toBe(true);
        await clickCaret(page, [0, 0, 0, 0], 3);

        const after = await selectionReport(page, DOWN_REQUEST);
        expect(after.navigationStatus).toBe('moved');
        expect(Number(after.navigationLineCacheHits), 'the cache survived a projection replacement').toBe(0);
        expect(Number(after.projectionGeneration)).toBeGreaterThan(Number(warmAgain.projectionGeneration));
        expect(Number(after.snapshotGeneration)).toBe(Number(warmAgain.snapshotGeneration));
    });

    test('39. typing immediately after a vertical move lands where navigation established', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        await press(page, 'ArrowDown');

        const at = await inspectSelection(page);
        expect(at.collapsed).toBe(true);
        expect(at.anchorContainerPath).toBe('sections/0, blocks/0');
        const offset = Number(at.focusOffset);
        expect(offset).toBeGreaterThan(3);

        await page.keyboard.type('X');

        // The expected text is authored from the fixture and the caret the inspector reported, not read back from the
        // editing layer.
        const blocks = blocksOf(await exportedDocument(page));
        expect(blockTexts(blocks)[0]).toBe(P1_TEXT.slice(0, offset) + 'X' + P1_TEXT.slice(offset));
        expect(blocks.map((block) => block.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    });

    test('40. Backspace immediately after a word move deletes at the position navigation established', async ({ page }) => {
        await openDocument(page, singleParagraph('abcdef'));

        await clickCaret(page, [0, 0, 0, 0], 0);
        await press(page, 'Control+ArrowRight');
        const at = await inspectSelection(page);
        expect(at.collapsed).toBe(true);
        expect(at.anchorOffset).toBe(6);

        await page.keyboard.press('Backspace');
        expect(blockTexts(blocksOf(await exportedDocument(page)))).toEqual(['abcde']);
    });

    test('41. formatting applies to the selection the keyboard created', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        await press(page, 'Shift+ArrowDown');

        const selection = await inspectSelection(page);
        expect(selection.collapsed).toBe(false);
        expect(selection.direction).toBe('forward');
        const focus = Number(selection.focusOffset);
        expect(focus).toBeGreaterThan(3);

        // Pressed with a real pointer, the way editing.spec.ts does: the pointer press is what captures the keyboard
        // selection as the toolbar's command target before focus moves into the button.
        const applied = envelopeOf(await pressToolbar(page, formatButton('bold')), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, status: 'applied', commandsApplied: 1 });

        // The bold text is exactly the range the keyboard selected, and nothing else in that paragraph is bold. Other
        // paragraphs of the fixture carry their own pre-authored bold runs, which must be untouched.
        const exported = await exportedDocument(page);
        expect(boldTextIn(exported, 0), 'the keyboard selection was not formatted as selected').toBe(P1_TEXT.slice(3, focus));
        expect(boldTextIn(exported, 1), 'a pre-authored bold run elsewhere was disturbed').toBe('beta');
        expect(boldTextIn(exported, 3), 'a pre-authored bold run elsewhere was disturbed').toBe('two ');
    });

    test('42. repeated keyboard navigation keeps the active caret visible', async ({ page }) => {
        await openDocument(page, tallDocument());
        const before = await documentState(page);

        // The fixture has to be taller than the viewport, or the case would prove nothing about scrolling.
        const taller = await page.evaluate(() => document.body.scrollHeight > window.innerHeight + 200);
        expect(taller, 'the document must overflow the viewport for scrolling to be exercised').toBe(true);

        await clickCaret(page, [0, 0, 0, 0], 0);
        // The caret's position in the *document*, not the viewport: viewport coordinates move when the page scrolls,
        // which is exactly what this case is about.
        const startCaret = await caretRect(page);
        const startDocumentTop = startCaret.top + (await page.evaluate(() => window.scrollY));

        for (let step = 0; step < 40; step += 1) {
            await page.keyboard.press('ArrowDown');
        }

        const after = await readSelection(page);
        expect(Number(after.navigations)).toBeGreaterThan(0);

        // The caret's own box, in viewport coordinates, is inside the viewport: the page scrolled to the caret the
        // keyboard actually reached rather than leaving it below the fold or returning to an obsolete position.
        const caret = await caretRect(page);
        const viewport = await page.evaluate(() => ({ height: window.innerHeight, scrollY: window.scrollY }));
        expect(caret.top).toBeGreaterThanOrEqual(0);
        expect(caret.top).toBeLessThan(viewport.height);
        expect(viewport.scrollY).toBeGreaterThan(0);
        // And it is the caret the keyboard reached, not one left behind: its document-vertical position moved down by
        // more than a line's height. Which block that caret is in is not asserted, because a tall fixture may hold a
        // single paragraph whose own rendered lines already fill the story.
        expect(caret.top + viewport.scrollY).toBeGreaterThan(startDocumentTop + 40);
        await expectUnchanged(page, before);
    });

    test('43. a projection the host made non-editable is not claimed for keyboard navigation', async ({ page }) => {
        await openDocument(page, navigationDocument());

        expect(outcomeOf(await clickCommand(page, 'editOff')).ok).toBe(true);
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe(null);

        // The baseline is taken after the host switched editing off: that switch rebuilds the projection, which is the
        // host's own doing and not something the keyboard may be blamed for.
        const before = await documentState(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        expect((await readSelection(page)).navigations).toBe(0);

        await page.keyboard.press('ArrowDown');

        const after = await readSelection(page);
        // The key is left entirely to the browser: not navigated, and not even refused, because outside an editing
        // context this layer has no claim on the page's own Up and Down behaviour (F-P3-02, kept literally by P.4.2a).
        expect(after.navigations).toBe(0);
        expect(after.code, JSON.stringify(after)).toBe(null);
        await expectUnchanged(page, before);
    });

    test('44. navigation retires a retained toolbar command target rather than acting through it', async ({ page }) => {
        await openDocument(page, navigationDocument());
        const before = await documentState(page);

        // A selection the toolbar control captures as its command target.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 3 }, { path: [0, 0, 0, 0], offset: 12 });
        expect(outcomeOf(await clickCommand(page, 'captureTarget')).ok).toBe(true);
        expect(envelopeOf(await clickCommand(page, 'toolbar'), 'toolbar').selection).toBe('available');

        await press(page, 'ArrowDown');

        // Navigation changed the current canonical selection, so the target the toolbar captured is retired rather than
        // silently re-pointed at the new caret: no toolbar state can be read for a target that is no longer valid, and
        // the format request refuses through its own code instead of acting on the stale range (F-P3-07, directive §10.5).
        const toolbar = envelopeOf(await clickCommand(page, 'toolbar'), 'toolbar');
        expect(toolbar.selection, JSON.stringify(toolbar)).toBe('unavailable');
        expect(String(toolbar.detail), JSON.stringify(toolbar)).toContain('command target');

        const refused = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(refused, JSON.stringify(refused)).toMatchObject({
            ok: false,
            code: 'playground.selectionStale',
            commandsApplied: 0,
            canonicalAdvanced: false,
        });
        // Nothing was formatted: p1, where the keyboard moved the caret, still holds no bold run at all.
        expect(boldTextIn(await exportedDocument(page), 0)).toBe('');
        await expectUnchanged(page, before);
    });
});

// ------------------------------------------------------------------- P.4.2a-R1 priority 1 (F-P42a-02)
//
// The product-owner report was that the horizontal caret position the *first* vertical sequence established kept
// governing every later one, so a caret the developer had deliberately repositioned was moved back to the old aim -
// and, downstream of the same cause, a descent onto a line narrower than that aim appeared not to reach the line's
// end. The cases below drive that report with real mouse and keyboard input against the served page.
//
// The mandatory fixture is three paragraphs of 11, 9 and 15 characters. The Playground's own stylesheet names a
// proportional font, so the fixture is made deterministic by a monospace rule scoped to the stage's flow root; the
// fixture guard then *measures* that each paragraph really does render as one line of exactly its own character
// count, so a font that failed to apply fails the case rather than quietly loosening it. Where a case is about a
// proportional font instead, the expected destination comes from `visualLines` - the browser's own one-character
// measurement of the fixture - and is compared with the caret the keyboard produced.

const R1_LINE1 = 'ABCDEFGHIJK'; // 11 characters
const R1_LINE2 = 'ABCDEFGHI'; // 9 characters
const R1_LINE3 = 'ABCDEFGHIJKLMNO'; // 15 characters

function r1Document(): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{
            id: 's1',
            blocks: [
                { id: 'p1', type: 'paragraph', content: [{ text: R1_LINE1 }] },
                { id: 'p2', type: 'paragraph', content: [{ text: R1_LINE2 }] },
                { id: 'p3', type: 'paragraph', content: [{ text: R1_LINE3 }] },
            ],
        }],
    });
}

/**
 * Make the stage's flow text monospaced, so the fixture's paragraphs render as one line each of equal-width characters.
 *
 * The rule is scoped by the stage's id, which outranks the stylesheet's `.editor-container` class selector, and it
 * changes only the font: the document, the projection and the navigation mechanism are untouched.
 */
async function monospaceStage(page: import('@playwright/test').Page): Promise<void> {
    await page.addStyleTag({
        content: '#we-playground-stage div.we-flow { font-family: Consolas, "Courier New", monospace; }',
    });
}

/** The caret's paragraph and offset, from the page's own selection inspector. */
function caretOf(selection: Record<string, unknown>): { block: number; offset: number } {
    const block = /blocks\/(\d+)/.exec(String(selection.focusContainerPath));
    return { block: block === null ? -1 : Number(block[1]), offset: Number(selection.focusOffset) };
}

/** The caret's horizontal position, as the browser renders it. */
async function caretX(page: import('@playwright/test').Page): Promise<number> {
    return (await caretRect(page)).left;
}

/**
 * Assert where the caret landed, allowing one character.
 *
 * A caret asked of the browser at an exact character boundary is answered by the boundary on the left in Chromium and
 * by the one on the right in the hand-authored layout model of `browser/tests/navigation.test.ts`; both are within one
 * character of the aim. Every destination below is several characters away from the one a stale preferred position
 * would have produced, so the tolerance costs no sensitivity to the defect these cases are about.
 */
function expectCaretAt(actual: { block: number; offset: number }, block: number, offset: number,
    label: string): void {
    expect(actual.block, label + ' (wrong paragraph)').toBe(block);
    expect(Math.abs(actual.offset - offset), label).toBeLessThanOrEqual(1);
}

test.describe('WE-M1.4-P.4.2a-R1 priority 1: the preferred horizontal caret position in the served browser', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    /**
     * The fixture guard, and the width of one character in it.
     *
     * Each paragraph must render as exactly one visual line exposing one caret boundary per character edge; a font that
     * failed to apply fails here rather than quietly loosening the cases below.
     */
    async function expectR1Fixture(page: import('@playwright/test').Page): Promise<number> {
        const widths = [R1_LINE1, R1_LINE2, R1_LINE3];
        let step = 0;
        for (let block = 0; block < widths.length; block += 1) {
            const model = await visualLines(page, [0, block]);
            expect(model.lines.length, `paragraph ${block} must render as exactly one visual line`).toBe(1);
            expect(model.lines[0].boundaries.length,
                `paragraph ${block} must expose one caret boundary per character edge`).toBe(widths[block].length + 1);
            const measured = Math.abs(model.lines[0].boundaries[1].x - model.lines[0].boundaries[0].x);
            if (block === 0) step = measured;
            else expect(Math.abs(measured - step), 'the fixture is not monospaced').toBeLessThanOrEqual(0.5);
        }
        expect(step, 'one character of the fixture must have a measurable width').toBeGreaterThan(4);
        return step;
    }

    // The directive's mandatory product-owner sequence, step for step.
    test('R1-1. a manual repositioning establishes a new preferred horizontal caret position', async ({ page }) => {
        await monospaceStage(page);
        await openDocument(page, r1Document());
        const step = await expectR1Fixture(page);
        const before = await documentState(page);

        // Step 1: the caret at line 3, offset 5.
        await clickCaret(page, [0, 2, 0, 0], 5);
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 5, 'the starting caret');
        const aim = await caretX(page);

        // Steps 2 and 3: Up twice. The horizontal position the first Up established is carried across both moves.
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 5, 'the first Up');
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 0, 5, 'the second Up');
        expect(Math.abs((await caretX(page)) - aim), 'the sequence did not carry its horizontal position')
            .toBeLessThanOrEqual(step / 2);

        // Step 4: the developer repositions the caret by hand, with a real mouse, to line 1 offset 10.
        await clickCaret(page, [0, 0, 0, 0], 10);
        expectCaretAt(caretOf(await inspectSelection(page)), 0, 10, 'the repositioning');
        const repositioned = await caretX(page);
        expect(repositioned - aim, 'the repositioning did not move the caret horizontally').toBeGreaterThan(4 * step);

        // Step 5: Down. Line 2 holds 9 characters, so the aim falls outside it and the caret can only land at that
        // line's end: offset 9. The accepted build answered offset 5 here, which is the reported symptom.
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 9, 'the descent onto the shorter line');

        // Step 6: Down onto the 15-character line. The aim is recovered rather than replaced by the short line's
        // endpoint, so the caret returns to the horizontal position the repositioning established.
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 10, 'the recovery on the longer line');
        expect(Math.abs((await caretX(page)) - repositioned),
            'the aim was replaced by the shorter line\'s endpoint').toBeLessThanOrEqual(step / 2);

        // Steps 7 and 8: back up, landing on line 2's end and then on line 1 offset 10.
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 9, 'the ascent onto the shorter line');
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 0, 10, 'the ascent onto line 1');
        expect(Math.abs((await caretX(page)) - repositioned)).toBeLessThanOrEqual(step / 2);

        await expectUnchanged(page, before);
    });

    // N-R1-01 and N-R1-05: independent sequences, each with its own aim.
    test('R1-2. three independent vertical sequences each carry their own horizontal position', async ({ page }) => {
        await monospaceStage(page);
        await openDocument(page, r1Document());
        const step = await expectR1Fixture(page);
        const before = await documentState(page);

        // Sequence A aims at line 3 offset 5.
        await clickCaret(page, [0, 2, 0, 0], 5);
        const aimA = await caretX(page);
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 5, 'sequence A, first Up');
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 0, 5, 'sequence A, second Up');

        // Sequence B starts from line 3 offset 14, which is wider than both lines above it, so both land at their
        // ends: offset 9 on the 9-character line and offset 11 on the 11-character line.
        await clickCaret(page, [0, 2, 0, 0], 14);
        const aimB = await caretX(page);
        expect(aimB - aimA, 'the second sequence did not start from a wider horizontal position').toBeGreaterThan(4 * step);
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 9, 'sequence B, first Up');
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 0, 11, 'sequence B, second Up');

        // Sequence C starts from line 1 offset 2 on the way back down.
        await clickCaret(page, [0, 0, 0, 0], 2);
        const aimC = await caretX(page);
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 2, 'sequence C, first Down');
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 2, 'sequence C, second Down');
        expect(Math.abs((await caretX(page)) - aimC), 'the third sequence inherited an earlier sequence\'s aim')
            .toBeLessThanOrEqual(step / 2);

        await expectUnchanged(page, before);
    });

    // N-R1-02: logical Left/Right between sequences.
    test('R1-3. logical Left and Right moves between two vertical sequences retake the aim', async ({ page }) => {
        await monospaceStage(page);
        await openDocument(page, r1Document());
        const step = await expectR1Fixture(page);
        const before = await documentState(page);

        await clickCaret(page, [0, 2, 0, 0], 5);
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 5, 'the first sequence');

        // Two logical grapheme moves put the caret at line 2 offset 3.
        await press(page, 'ArrowLeft');
        await press(page, 'ArrowLeft');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 3, 'the logical moves');
        const aim = await caretX(page);

        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 3, 'the descent after a logical move');
        expect(Math.abs((await caretX(page)) - aim), 'the descent used the earlier sequence\'s aim')
            .toBeLessThanOrEqual(step / 2);

        await expectUnchanged(page, before);
    });

    // N-R1-12: the same lifecycle with the served page's proportional font, where the expected destination is
    // established by measuring the fixture's own characters rather than by counting them.
    test('R1-4. a repositioning between sequences is honoured with proportional fonts', async ({ page }) => {
        await openDocument(page, shortMiddleDocument());
        const before = await documentState(page);

        const firstLines = await visualLines(page, [0, 0]);
        expect(firstLines.lines.length, 'p1 must wrap for this case to mean anything').toBeGreaterThanOrEqual(2);

        // A caret well to the right in p1's first line, then a descent into the short middle paragraph.
        await clickCaret(page, [0, 0, 0, 0], 60);
        const origin = await caretX(page);
        await press(page, 'ArrowDown');
        await press(page, 'ArrowDown');
        expect((await inspectSelection(page)).focusContainerPath, 'the caret did not reach the short paragraph')
            .toBe('sections/0, blocks/1');

        // Reposition by mouse to the start of the short paragraph's own line, then descend into p3. The aim the
        // repositioning establishes is now at the left edge of 'short', far from the far-right aim the first
        // sequence had been carrying.
        const shortLines = await visualLines(page, [0, 1]);
        const shortStart = shortLines.lines[0].boundaries[0];
        await clickCaret(page, [0, 1, 0, 0], shortStart.offset);
        const repositioned = await caretX(page);
        expect(origin - repositioned, 'the repositioning did not move the caret to the left').toBeGreaterThan(40);

        await press(page, 'ArrowDown');
        const thirdLines = await visualLines(page, [0, 2]);
        const expected = nearestBoundary(thirdLines.lines[0], repositioned);
        const caret = await caretX(page);
        // One character of slack: at an exact character boundary the browser's hit test answers the boundary on the
        // left. The two aims this case is about are far more than one character apart.
        const slack = Math.abs(thirdLines.lines[0].boundaries[1].x - thirdLines.lines[0].boundaries[0].x);
        expect(Math.abs(caret - expected.x), 'the caret did not follow the repositioned horizontal position')
            .toBeLessThanOrEqual(Math.abs(expected.x - repositioned) + slack);
        expect(Math.abs(caret - origin), 'the caret kept the horizontal position the repositioning replaced')
            .toBeGreaterThan(40);

        await expectUnchanged(page, before);
    });

    // N-R1-07: a mouse-driven selection change, with no restoration token in force by the time it arrives.
    test('R1-5. a mouse drag between two vertical sequences retakes the aim', async ({ page }) => {
        await monospaceStage(page);
        await openDocument(page, r1Document());
        const step = await expectR1Fixture(page);
        const before = await documentState(page);

        await clickCaret(page, [0, 2, 0, 0], 5);
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 5, 'the first sequence');

        // A real drag across line 1. The selection is left noncollapsed, with its focus at offset 10, which is the
        // caret the next unshifted key collapses to and moves from.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 10 });
        const dragged = await inspectSelection(page);
        expect(dragged.collapsed, 'the drag did not leave a noncollapsed selection').toBe(false);
        expectCaretAt(caretOf(dragged), 0, 10, 'the drag\'s focus');

        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 9, 'the descent onto the shorter line');
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 10, 'the recovery after the drag');
        expect(Math.abs((await caretX(page)) - (await caretPoint(page, [0, 2, 0, 0], 10)).x),
            'the aim after the drag was not the drag\'s own caret').toBeLessThanOrEqual(step / 2);

        await expectUnchanged(page, before);
    });

    // N-R1-09 and N-R1-10: visual-line boundary and word navigation between sequences.
    test('R1-6. End and Ctrl+Right between sequences retake the aim', async ({ page }) => {
        await monospaceStage(page);
        await openDocument(page, r1Document());
        const step = await expectR1Fixture(page);
        const before = await documentState(page);

        await clickCaret(page, [0, 2, 0, 0], 5);
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 5, 'the first sequence');

        // End on line 2: that paragraph is one visual line, so the caret goes to its end, offset 9.
        await press(page, 'End');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 9, 'End on the short paragraph');
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 9, 'the descent after End');

        // Ctrl+Right from line 1 offset 2: `ABCDEFGHIJK` is one word, so the caret goes to offset 11. The descent
        // that follows must aim at that caret, not at the x=50 the first sequence held.
        await clickCaret(page, [0, 0, 0, 0], 2);
        await press(page, 'Control+ArrowRight');
        expectCaretAt(caretOf(await inspectSelection(page)), 0, 11, 'Ctrl+Right to the word boundary');
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 9, 'the descent onto the shorter line');
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 11, 'the recovery after word navigation');
        expect(Math.abs((await caretX(page)) - (await caretPoint(page, [0, 2, 0, 0], 11)).x),
            'the aim after word navigation was not that caret').toBeLessThanOrEqual(step / 2);

        await expectUnchanged(page, before);
    });

    // N-R1-11: the Shift-modified form carries and retakes the aim exactly like its unshifted form.
    test('R1-7. Shift-modified vertical navigation carries and retakes the aim', async ({ page }) => {
        await monospaceStage(page);
        await openDocument(page, r1Document());
        const step = await expectR1Fixture(page);
        const before = await documentState(page);

        await clickCaret(page, [0, 2, 0, 0], 5);
        await press(page, 'Shift+ArrowUp');
        let selection = await inspectSelection(page);
        expect(selection.collapsed, 'Shift+Up did not extend the selection').toBe(false);
        expectCaretAt(caretOf(selection), 1, 5, 'the first Shift+Up');
        await press(page, 'Shift+ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 0, 5, 'the second Shift+Up');

        // A mouse repositioning, then a shifted descent: the new caret owns the aim.
        await clickCaret(page, [0, 0, 0, 0], 10);
        await press(page, 'Shift+ArrowDown');
        selection = await inspectSelection(page);
        expect(selection.collapsed, 'Shift+Down did not extend the selection').toBe(false);
        expectCaretAt(caretOf(selection), 1, 9, 'the shifted descent onto the shorter line');
        await press(page, 'Shift+ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 10, 'the shifted recovery on the longer line');
        // The offsets carry the evidence here: a sequence that had kept the earlier aim would have answered offset 5
        // on the shorter line and offset 5 again on this one. The caret's own box is not measured, because a
        // Shift-modified selection is not collapsed and a noncollapsed range reports its whole bounding box rather
        // than the caret's edge.

        await expectUnchanged(page, before);
    });

    // N-R1-13: soft-wrapped lines inside one paragraph behave like separate ones.
    test('R1-8. a repositioning between sequences is honoured across soft-wrapped lines', async ({ page }) => {
        await openDocument(page, singleParagraph(P1_TEXT));
        const before = await documentState(page);

        const lines = await visualLines(page, [0, 0]);
        expect(lines.lines.length, 'the paragraph must wrap for this case to mean anything').toBeGreaterThanOrEqual(3);

        // A caret near the right end of the second rendered line, then up. The destination is the boundary of the
        // first line nearest that horizontal position, as the browser's own character measurement reports it.
        const second = lines.lines[1];
        const start = second.boundaries[second.boundaries.length - 4];
        await clickCaret(page, [0, 0, 0, 0], start.offset);
        const caretBox = await caretRect(page);
        expect(lineIndexFor(lines, caretBox), 'the starting caret is not on the second measured line').toBe(1);
        const aim = caretBox.left;

        await press(page, 'ArrowUp');
        const up = nearestBoundary(lines.lines[0], aim);
        expectCaretAt(caretOf(await inspectSelection(page)), 0, up.offset, 'the ascent nearest the aim');

        // Reposition to a boundary near the right end of the first line, then descend twice. The second descent
        // crosses into the third line, and its destination must come from the repositioning rather than from the
        // sequence that ended above it.
        const first = lines.lines[0];
        const repositionedBoundary = first.boundaries[first.boundaries.length - 3];
        await clickCaret(page, [0, 0, 0, 0], repositionedBoundary.offset);
        const repositioned = (await caretRect(page)).left;
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 0,
            nearestBoundary(lines.lines[1], repositioned).offset, 'the descent nearest the repositioning');
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 0,
            nearestBoundary(lines.lines[2], repositioned).offset, 'the second descent nearest the repositioning');

        await expectUnchanged(page, before);
    });

    // N-R1-14: the aim is carried across paragraph boundaries.
    test('R1-9. the aim is carried across paragraph boundaries', async ({ page }) => {
        await monospaceStage(page);
        await openDocument(page, r1Document());
        const step = await expectR1Fixture(page);
        const before = await documentState(page);

        // One sequence that crosses both paragraph boundaries without its aim being re-established on the way. The
        // starting caret is wider than both lines above it, so each ascent lands at that line's end while the aim
        // itself stays where the click put it.
        await clickCaret(page, [0, 2, 0, 0], 14);
        const aim = await caretX(page);
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 9, 'the first ascent');
        await press(page, 'ArrowUp');
        expectCaretAt(caretOf(await inspectSelection(page)), 0, 11, 'the second ascent');
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 1, 9, 'the first descent');
        await press(page, 'ArrowDown');
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 14, 'the second descent');
        expect(Math.abs((await caretX(page)) - aim), 'the aim was lost crossing a paragraph boundary')
            .toBeLessThanOrEqual(step / 2);

        await expectUnchanged(page, before);
    });
});

// --------------------------------------------------------------------- R1: destination membership, geometry release and
// --------------------------------------------------------------------- native publication verification in the served browser

const R1_DOWN = '{"action":"navigate","key":"ArrowDown","shift":false,"control":false}';
const R1_UP = '{"action":"navigate","key":"ArrowUp","shift":false,"control":false}';
const R1_SHIFT_DOWN = '{"action":"navigate","key":"ArrowDown","shift":true,"control":false}';

/**
 * Make the browser's own hit test answer every probe with one fixed projected caret.
 *
 * Directive §4.1 is about a hit test that returns a caret which is real and inside the projection - so the coordinate
 * bridge accepts it - but which is not on the line or in the block the navigation was asked for. A real browser cannot
 * be made to answer that way by accident, and overriding `Document.prototype.caretPositionFromPoint` for one interaction
 * is the deterministic way to observe what the editor does with such an answer. The original is restored afterwards.
 */
async function shadowHitTest(page: import('@playwright/test').Page, path: number[], offset: number): Promise<void> {
    await page.evaluate((spec: { path: number[]; offset: number }) => {
        let walked: Node | null = document.querySelector('#we-playground-stage div.we-flow');
        for (const step of spec.path) {
            walked = walked === null ? null : walked.childNodes.item(step);
        }
        if (walked === null) throw new Error('the shadowed hit test needs a projected node');
        const target: Node = walked;
        const holder = window as unknown as { weHitTestOriginal?: unknown };
        holder.weHitTestOriginal = (Document.prototype as unknown as Record<string, unknown>)
            .caretPositionFromPoint;
        (Document.prototype as unknown as Record<string, unknown>).caretPositionFromPoint = () => ({
            offsetNode: target,
            offset: spec.offset,
        });
    }, { path, offset });
}

async function restoreHitTest(page: import('@playwright/test').Page): Promise<void> {
    await page.evaluate(() => {
        const holder = window as unknown as { weHitTestOriginal?: unknown };
        if (holder.weHitTestOriginal !== undefined) {
            (Document.prototype as unknown as Record<string, unknown>).caretPositionFromPoint
                = holder.weHitTestOriginal;
        }
    });
}

/**
 * Make the native selection write fail in one of the three ways directive §7.1 names.
 *
 * `nothing` is a write that returns normally and changes nothing; `shifted` is a write that establishes endpoints two
 * DOM units away from the ones it was asked for; `throws` is a write that raises. All three are things a browser can
 * do, and none of them can be ruled out by validating the editor's own proposal first - only by reading the result
 * back. The original is restored afterwards.
 */
async function shadowNativeWrite(page: import('@playwright/test').Page,
    mode: 'nothing' | 'shifted' | 'throws'): Promise<void> {
    await page.evaluate((spec: { mode: string }) => {
        const proto = Selection.prototype as unknown as Record<string, unknown>;
        const holder = window as unknown as { weWriteOriginal?: unknown };
        holder.weWriteOriginal = proto.setBaseAndExtent;
        if (spec.mode === 'nothing') {
            proto.setBaseAndExtent = () => undefined;
        } else if (spec.mode === 'shifted') {
            const original = proto.setBaseAndExtent as (
                anchor: Node, anchorOffset: number, focus: Node, focusOffset: number) => void;
            proto.setBaseAndExtent = (anchor: Node, anchorOffset: number, focus: Node, focusOffset: number) => {
                // The shift has to stay inside the node the browser was asked to place the caret in, otherwise this
                // case would be observing a throwing write rather than a wrong one. The native operation also has to
                // be invoked with the live Selection as its receiver - a detached WebIDL method throws.
                const selection = window.getSelection();
                if (selection === null) return;
                const limit = focus.nodeType === 3 ? (focus as Text).length : (focus as Element).childNodes.length;
                const delta = focusOffset + 2 <= limit ? 2 : -1;
                original.call(selection, anchor, anchorOffset, focus, Math.max(0, focusOffset + delta));
            };
        } else {
            proto.setBaseAndExtent = () => {
                throw new Error('the served browser refused the write');
            };
        }
    }, { mode });
}

async function restoreNativeWrite(page: import('@playwright/test').Page): Promise<void> {
    await page.evaluate(() => {
        const holder = window as unknown as { weWriteOriginal?: unknown };
        if (holder.weWriteOriginal !== undefined) {
            (Selection.prototype as unknown as Record<string, unknown>).setBaseAndExtent = holder.weWriteOriginal;
        }
    });
}

test.describe('WE-M1.4-P.4.2a-R1 priority 2: destination membership, geometry release and native publication', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    // F-P42a-01: a bridge-valid hit test naming a different paragraph is not a destination.
    test('R2-1. a hit test answered from a neighbouring paragraph is refused', async ({ page }) => {
        await monospaceStage(page);
        await openDocument(page, r1Document());
        await clickCaret(page, [0, 2, 0, 0], 5);
        const before = await documentState(page);

        // Up from the third paragraph asks for the second one's line. The browser answers from the first paragraph,
        // which is a real caret inside the projection that the coordinate bridge accepts.
        await shadowHitTest(page, [0, 0, 0, 0], 5);
        const result = await selectionReport(page, R1_UP);
        await restoreHitTest(page);

        expect(result.navigationStatus).toBe('refused');
        expect(result.navigationCode).toBe('playground.navigationLineUnavailable');

        // The caret is where the user left it, and the document is exactly as it was.
        expectCaretAt(caretOf(await inspectSelection(page)), 2, 5, 'the caret after a refused ascent');
        await expectUnchanged(page, before);
    });

    // F-P42a-01: the same defect inside one wrapped paragraph, where the block check cannot catch it.
    test('R2-2. a hit test answered from the wrong rendered line is refused', async ({ page }) => {
        await openDocument(page, singleParagraph(P1_TEXT));
        const lines = await visualLines(page, [0, 0]);
        expect(lines.lines.length, 'the paragraph must wrap for this case to mean anything')
            .toBeGreaterThanOrEqual(3);

        const second = lines.lines[1];
        const boundary = second.boundaries[2];
        await clickCaret(page, [0, 0, 0, 0], boundary.offset);
        const before = await documentState(page);

        // Up asks for the first rendered line. Every probe is answered with the caret the user is already looking at,
        // which is in the same block and therefore passes the structural half of the membership proof on its own.
        await shadowHitTest(page, [0, 0, 0, 0], boundary.offset);
        const result = await selectionReport(page, R1_UP);
        await restoreHitTest(page);

        expect(result.navigationStatus).toBe('refused');
        expect(result.navigationCode).toBe('playground.navigationLineUnavailable');
        expectCaretAt(caretOf(await inspectSelection(page)), 0, boundary.offset, 'the caret after a refused ascent');
        await expectUnchanged(page, before);
    });

    // F-P42a-03: releasing the geometry the navigator retained, observed through the report's own counters.
    test('R2-3. replacing the document releases the geometry the navigator retained', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);

        const warm = await selectionReport(page, R1_DOWN);
        expect(warm.navigationStatus).toBe('moved');
        const warmAgain = await selectionReport(page, R1_DOWN);
        expect(warmAgain.navigationStatus).toBe('moved');
        expect(Number(warmAgain.navigationLineCacheHits), 'the warm press did not reuse the cached line boxes')
            .toBeGreaterThan(0);

        await openDocument(page, singleParagraph(P1_TEXT));
        await clickCaret(page, [0, 0, 0, 0], 0);

        const after = await selectionReport(page, R1_DOWN);
        expect(after.navigationStatus).toBe('moved');
        // Nothing survived the replacement: the press had to measure the new block rather than reuse the old one.
        expect(Number(after.navigationLineCacheHits), 'a geometry cache outlived the document that produced it')
            .toBe(0);
        expect(Number(after.navigationLineCacheMisses), 'the replacement did not force a fresh measurement')
            .toBeGreaterThan(0);
        expect(Number(after.snapshotGeneration)).toBeGreaterThan(Number(warmAgain.snapshotGeneration));
    });

    // F-P42a-05: a native write that does nothing must not be published as the editor's selection.
    test('R2-4. a native selection write that changes nothing is refused, not published', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        const before = await documentState(page);
        const caretBefore = caretOf(await inspectSelection(page));

        await shadowNativeWrite(page, 'nothing');
        const result = await selectionReport(page, R1_DOWN);
        await restoreNativeWrite(page);

        // R1 directive §7.5: a resolved candidate is not a published result. The navigator did resolve a destination,
        // and its own report says so - it is the publication that refused, and the selection that survives is the one
        // the user already had.
        expect(result.navigationStatus).toBe('moved');
        expect(result.ok).toBe(false);
        expect(result.code).toBe('playground.selectionRestoreUnverified');
        expect(String(result.reason)).toContain('readback:');
        expectCaretAt(caretOf(await inspectSelection(page)), caretBefore.block, caretBefore.offset,
            'the caret after a native write that did nothing');
        await expectUnchanged(page, before);
    });

    // F-P42a-05: a native write that lands somewhere else is a different caret, not the requested one.
    test('R2-5. a native selection write that establishes wrong endpoints is refused', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        const before = await documentState(page);

        await shadowNativeWrite(page, 'shifted');
        const result = await selectionReport(page, R1_DOWN);
        await restoreNativeWrite(page);

        // R1 directive §7.4: the write succeeded but established a different caret, so the previous canonical selection
        // is no longer independently valid and cannot be retained. The authoritative selection is cleared rather than
        // published, and §7.5's stage distinction puts the failure at the readback.
        expect(result.navigationStatus).toBe('moved');
        expect(result.ok).toBe(false);
        expect(result.code).toBe('playground.selectionStale');
        expect(String(result.reason)).toContain('readback:');
        // What must not happen is the unverified proposal becoming the authoritative selection. The caret the browser
        // ends up on is the one it actually established, not the destination the navigator had resolved.
        const after = await inspectSelection(page);
        expect(Number(after.focusOffset), 'the unverified proposed destination was published as the current selection')
            .not.toBe(Number(result.navigationDestinationOffset));
        await expectUnchanged(page, before);
    });

    // F-P42a-05 §7.6: a native write that raises is a typed failure, not a published selection.
    test('R2-8. a native selection write that throws is refused, not published', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        const before = await documentState(page);
        const caretBefore = caretOf(await inspectSelection(page));

        await shadowNativeWrite(page, 'throws');
        const result = await selectionReport(page, R1_DOWN);
        await restoreNativeWrite(page);

        // The write stage is what failed here, and the reason says so rather than blaming the readback.
        expect(result.ok).toBe(false);
        expect(result.code).toBe('playground.positionUnmappable');
        expect(String(result.reason)).toContain('write:');
        expectCaretAt(caretOf(await inspectSelection(page)), caretBefore.block, caretBefore.offset,
            'the caret after a native write that threw');
        await expectUnchanged(page, before);
    });

    // F-P42a-05 §7.4: a refused publication leaves the anchor a Shift-selection was built from.
    test('R2-6. a refused Shift extension leaves the anchor it was extending', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        const before = await documentState(page);
        const anchorBefore = await inspectSelection(page);

        await shadowNativeWrite(page, 'nothing');
        const result = await selectionReport(page, R1_SHIFT_DOWN);
        await restoreNativeWrite(page);

        expect(result.ok).toBe(false);
        expect(result.code).toBe('playground.selectionRestoreUnverified');
        const after = await inspectSelection(page);
        expect(after.available).toBe(true);
        expect(after.anchorContainerPath).toBe(anchorBefore.focusContainerPath);
        expect(Number(after.anchorOffset)).toBe(Number(anchorBefore.focusOffset));
        expect(after.collapsed, 'a refused extension cleared or moved the caret the anchor was taken from')
            .toBe(true);
        await expectUnchanged(page, before);
    });

    // F-P42a-05 §7.2: the published canonical selection is one the browser itself established.
    test('R2-7. a successful navigation leaves the browser\'s own caret at the published destination', async ({ page }) => {
        await openDocument(page, navigationDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        const before = await documentState(page);

        const result = await selectionReport(page, R1_DOWN);
        expect(result.navigationStatus).toBe('moved');

        const native = await nativeSelection(page);
        expect(native.present, 'the browser holds no selection after a successful navigation').toBe(true);
        expect(native.collapsed, 'a collapsed navigation left a noncollapsed native selection').toBe(true);
        expect(native.focusPath, 'the native caret is not inside the projection').not.toBe('outside');

        const canonical = await inspectSelection(page);
        expect(canonical.available).toBe(true);
        expect(Number(native.focusOffset), 'the native caret is not the caret the canonical selection claims')
            .toBe(Number(canonical.focusOffset));
        expect(Number(result.navigationDestinationOffset)).toBe(Number(canonical.focusOffset));
        await expectUnchanged(page, before);
    });
});
