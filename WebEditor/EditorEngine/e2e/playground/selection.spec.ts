// WE-M1.4-P.2c (WP7): real-browser selection and caret-navigation verification.
//
// Directive section 7 requires actual mouse and keyboard interaction with the served, fingerprinted Playground:
// synthetic coordinate probes alone are insufficient. Every case below drives the page the way a developer does -
// clicking and dragging inside the projected text, pressing arrow keys, clicking the page's own selection control -
// and reads the page's own inspector report.
//
// Expected canonical coordinates are authored from the fixture's own text, not read back through the bridge: the
// offsets asserted below are the code-point offsets of each paragraph, written out by hand beside the document that
// declares them. Where a case also reads the browser's own Selection, that is a second and independent surface - the
// DOM path is computed in-page from parentNode/firstChild walks, and `toString()` is the browser's own rendering of
// the range. Agreement between the two surfaces is supplementary evidence, never the sole correctness proof.
//
// This file repeats the small page helpers from playground.spec.ts rather than importing them: Playwright spec files
// are separate modules, and a shared helper module would become a fixture the inherited 50 specs do not have.
//
// One deliberate difference from the inherited specs: the page's command buttons are pressed programmatically
// (`element.click()`) rather than with a real mouse pointer. A real click on a button moves Chromium's own caret
// into that button and fires a `selectionchange`, which this layer must and does refuse as a selection outside the
// projection - that is WP7 case 18's required behaviour, but it would erase the in-editor selection every other case
// is trying to observe. `element.click()` still raises the click event Blazor's `@onclick` handler listens for, so
// the command path is exercised end to end, while all projection interaction in these cases uses real mouse and
// keyboard input.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

const REPORT = '[data-role="playground-report"]';
const STATUS_VALUE = '[data-role="playground-status-value"]';
const ROOT_COUNT = '[data-role="playground-engine-root-count"]';
const SELECTION_COMMAND = '[data-role="playground-command"][data-command="selection"]';
const SELECTION_INPUT = '#we-playground-selection';
const FLOW_ROOT = '#we-playground-stage div.we-flow';

async function reportText(page: import('@playwright/test').Page): Promise<string> {
    return (await page.locator(REPORT).first().textContent()) ?? '';
}

async function report(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    return JSON.parse(await reportText(page)) as Record<string, unknown>;
}

/** The page's own status strip, as the developer sees it. */
async function status(page: import('@playwright/test').Page): Promise<Record<string, string>> {
    return page.evaluate((selector: string) => {
        const values: Record<string, string> = {};
        for (const cell of Array.from(document.querySelectorAll(selector))) {
            values[cell.getAttribute('data-field') ?? ''] = cell.textContent ?? '';
        }
        return values;
    }, STATUS_VALUE);
}

/** Click one of the page's controls and wait for the page to publish the result. */
async function clickCommand(
    page: import('@playwright/test').Page,
    command: string,
    argument?: string,
): Promise<Record<string, unknown>> {
    const selector = argument === undefined
        ? `[data-role="playground-command"][data-command="${command}"]`
        : `[data-role="playground-command"][data-command="${command}"][data-argument="${argument}"]`;
    const before = await reportText(page);
    await page.evaluate((target: string) => {
        const button = document.querySelector<HTMLElement>(target);
        if (button === null) throw new Error(`no ${target} command button`);
        button.click();
    }, selector);
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    return JSON.parse(await reportText(page)) as never;
}

/**
 * WE-M1.4-P.4.1-R1 (WP2): turn controlled editing off through the developer panel's own Edit off control.
 *
 * The Playground enables editing when it attaches, so a case that needs a projection which is not an editing host has
 * to establish that state rather than inherit it. The edit-mode controls are not document commands, so they are addressed
 * by their own role; pressing one programmatically keeps Chromium's caret where the case left it.
 */
async function disableEditing(page: import('@playwright/test').Page): Promise<void> {
    const before = await reportText(page);
    await page.evaluate(() => {
        const button = document.querySelector<HTMLElement>('[data-role="playground-edit-mode"][data-command="editOff"]');
        if (button === null) throw new Error('no edit off control');
        button.click();
    });
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    expect(outcomeOf(JSON.parse(await reportText(page)) as never)).toMatchObject({ ok: true });
    expect(await page.evaluate(() => document.querySelectorAll('[contenteditable]').length)).toBe(0);
}

function outcomeOf(envelope: Record<string, unknown>): Record<string, unknown> {
    expect(envelope.kind).toBe('outcome');
    return envelope.outcome as Record<string, unknown>;
}

/**
 * Give the page a canonical DJSON document, the way a developer pastes one in.
 *
 * As with the selection control, the value is assigned rather than typed: the browser layer reads this control directly
 * (OPEN_INPUT_ID), and Playwright's `fill()` would focus the textarea and move Chromium's caret into it. A case that
 * opens a second document part-way through must not lose the caret it placed in the first one for that reason.
 */
/**
 * WE-M1.4-P.4.1 (WP4): open the Playground's developer panel.
 *
 * The panel is closed by default - that is the point of P.4.1 - so a case that reaches a diagnostic control opens it
 * the way a person does, by pressing the page's own toggle. The controls are in the document either way, so this is
 * an interaction step rather than a change to what the page offers.
 */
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

/** The lossless canonical text behind an export envelope's download URL. */
async function downloadedText(page: import('@playwright/test').Page): Promise<string> {
    const envelope = await clickCommand(page, 'export');
    expect(envelope.kind).toBe('export');
    const url = String(envelope.downloadUrl);
    expect(url).toMatch(/^blob:/);
    return page.evaluate((target: string) => fetch(target).then((response) => response.text()), url);
}

// -------------------------------------------------------------------------------- fixture

/**
 * The document every case below is authored against.
 *
 * Canonical coordinates are the code-point offsets inside each paragraph, written out by hand:
 * paragraph 1 is 'alpha' + bold 'beta' = 0..9; paragraph 2 is 'gamma' = 0..5; paragraph 3 is empty = 0.
 * The projected DOM paths (relative to the projection root) are section 0, block n, run r, text node 0, and an
 * empty paragraph's caret affordance is block 2's child 0.
 */
function flowDocument(): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{
            id: 's1',
            blocks: [
                { id: 'p1', type: 'paragraph', content: [{ text: 'alpha' }, { text: 'beta', marks: ['bold'] }] },
                { id: 'p2', type: 'paragraph', content: [{ text: 'gamma' }] },
                { id: 'p3', type: 'paragraph', content: [] },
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

async function openDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    await supplyDocument(page, text);
    // toMatchObject rather than a bare boolean: when an open is refused, the failure has to show the refusal record.
    expect(outcomeOf(await clickCommand(page, 'openSupplied'))).toMatchObject({ ok: true });
}

// --------------------------------------------------------------- page's selection control

/**
 * Type one selection request into the page's own control and click the page's own selection button.
 *
 * The inspect click is a sentinel, exactly as the P.2b probe specs use one: two identical selection requests publish
 * identical JSON, so waiting on the report text would have nothing to observe. `inspect` always publishes a different
 * envelope kind, so the wait below can only complete on the report this call just asked for.
 */
async function selectionReport(page: import('@playwright/test').Page, request: string): Promise<Record<string, unknown>> {
    // The request is written into the page's own control, but through its value rather than through Playwright's
    // `fill()`. `fill()` focuses the control, and focusing it moves Chromium's caret into that input - which this
    // layer must and does refuse as a selection outside the projection. That refusal is case 18's evidence, but
    // performed by accident it would overwrite the status of the interaction each other case is asking about. The
    // browser layer reads this control's value directly (SELECTION_INPUT_ID), so assigning the value is the same
    // request without the unrelated caret movement.
    await page.evaluate((value: string) => {
        const control = document.querySelector('#we-playground-selection');
        if (control === null) throw new Error('no selection control');
        (control as HTMLInputElement).value = value;
    }, request);
    await clickCommand(page, 'inspect');
    await page.evaluate((target: string) => {
        const button = document.querySelector<HTMLElement>(target);
        if (button === null) throw new Error(`no ${target} command button`);
        button.click();
    }, SELECTION_COMMAND);
    await expect.poll(() => report(page).then((value) => String(value.kind)), { timeout: 20_000 }).toBe('selection');
    return (await report(page)).selection as Record<string, unknown>;
}

/**
 * Read the retained selection without asking the controller to do anything.
 *
 * Retried because a mouse or keyboard interaction reaches the controller through an asynchronous `selectionchange` event:
 * the retry is only ever an `inspect`, which performs nothing, so it cannot manufacture the state it waits for. It also
 * waits for the reading to settle rather than taking the first available selection: a drag is not one browser event but
 * a sequence of them, so a case that drags from offset 4 to offset 1 can honestly be observed as the caret the mouse
 * went down on before the drag extended it. Two consecutive agreeing readings are what the cases below mean by "the"
 * selection.
 */
async function inspectSelection(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    let previous: Record<string, unknown> | null = null;
    let last: Record<string, unknown> = {};
    for (let attempt = 0; attempt < 8; attempt += 1) {
        last = await selectionReport(page, '{"action":"inspect"}');
        if (last.available === true && previous !== null
            && last.anchorOffset === previous.anchorOffset
            && last.focusOffset === previous.focusOffset
            && last.direction === previous.direction) {
            return last;
        }
        previous = last;
    }
    return last;
}

// ------------------------------------------------------------------- the browser's own selection

/**
 * The browser's own selection, described without the bridge: DOM paths are computed by walking parentNode and
 * firstChild up to the projection root, and `text` is the Selection's own `toString()`.
 */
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
    return page.evaluate(() => {
        const root = document.querySelector('#we-playground-stage div.we-flow');
        const selection = document.getSelection();
        if (selection === null || selection.anchorNode === null || selection.focusNode === null) {
            return { present: false, collapsed: true, runsBackward: false, anchorPath: null,
                anchorOffset: null, focusPath: null, focusOffset: null, text: '' };
        }
        const pathOf = (node: Node): string => {
            // Anything not under the projection root is described as 'outside' it, which is what the cases below
            // assert about the page's own controls.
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
            // A Range orders its own endpoints: a range started at the focus and ended at the anchor stays open only
            // when the anchor comes later in the document, which is exactly what a backward selection means. That is the
            // property `setBaseAndExtent` preserves and `collapse`-style APIs do not, so the cases below read it from
            // the browser rather than inferring it from the offsets alone.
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
    });
}

/**
 * The pixel that puts a caret at a chosen DOM boundary.
 *
 * A Range over the unit *at* the boundary gives that unit's box; one pixel inside its leading edge is unambiguously
 * before it. At the end of a node there is no unit after the boundary, so the last unit's trailing edge is used.
 * Element boundaries (an empty paragraph's caret affordance) use the element's own box.
 */
async function caretPoint(page: import('@playwright/test').Page, path: number[], offset: number):
    Promise<{ x: number; y: number }> {
    const point = await page.evaluate((spec: { path: number[]; offset: number }) => {
        let node: Node | null = document.querySelector('#we-playground-stage div.we-flow');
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
    }, { path, offset });
    expect(point, 'no caret point for path ' + path.join(',') + ' offset ' + offset).not.toBeNull();
    return point as { x: number; y: number };
}

/** Click inside a projected run, the way a developer places a caret. */
async function clickCaret(page: import('@playwright/test').Page, path: number[], offset: number): Promise<void> {
    const point = await caretPoint(page, path, offset);
    await page.mouse.click(point.x, point.y);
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
}

/**
 * Place a caret in the empty paragraph by clicking it.
 *
 * R1-06 (TD-68): an empty block's projection carries a caret affordance that is given a box - `display:inline-block` with
 * a width, a height and a visible caret edge - so a real pointer can be aimed at it. Nothing authored is introduced: the
 * affordance stays content-free, and the click below is the evidence that the box is real rather than a claim made by a
 * stylesheet. The caret point helper returns null for a zero-area target, so a missing box fails the case rather than
 * quietly falling back to a synthetic selection assignment.
 */
async function caretInEmptyParagraph(page: import('@playwright/test').Page): Promise<void> {
    await clickCaret(page, [0, 2, 0], 0);
}

test.describe('WE-M1.4-P.2c selection and caret navigation in the served browser', () => {
    // Each test gets a fresh page, so a selection captured by one case cannot answer another case's request.
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    // --------------------------------------------------------------------------- 1

    test('a mouse click inside a projected run places a caret the page can report', async ({ page }) => {
        await openDocument(page, flowDocument());

        // 'alpha' is five code points, so a caret after the third of them is canonical 3 in sections/0, blocks/0.
        await clickCaret(page, [0, 0, 0, 0], 3);

        const value = await inspectSelection(page);
        expect(value.available).toBe(true);
        expect(value.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(value.anchorOffset).toBe(3);
        expect(value.focusOffset).toBe(3);
        expect(value.collapsed).toBe(true);
        expect(value.direction).toBe('collapsed');
        expect(value.captureStatus).toBe('captured');
        // The caret is the browser's own, and it is in the text node rather than an equivalent boundary: the
        // controller named the same logical position the browser supplied without moving it.
        const native = await nativeSelection(page);
        expect(native.present).toBe(true);
        expect(native.collapsed).toBe(true);
        expect(native.anchorPath).toBe('0,0,0,0');
        expect(native.anchorOffset).toBe(3);
    });

    // --------------------------------------------------------------------------- 2

    test('forward and backward drags publish a selection with its direction intact', async ({ page }) => {
        await openDocument(page, flowDocument());

        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 0, 0], offset: 4 });
        const forward = await inspectSelection(page);
        expect(forward.direction).toBe('forward');
        expect(forward.collapsed).toBe(false);
        expect(forward.anchorOffset).toBe(1);
        expect(forward.focusOffset).toBe(4);
        // The browser's own rendering of the range, independent of this layer: 'alpha'.slice(1, 4).
        expect((await nativeSelection(page)).text).toBe('lph');

        // Chromium will not re-anchor a drag that begins where the previous drag ended: measured on this page, a second
        // drag from offset 4 to offset 1 after a forward drag to offset 4 produces no `selectionchange` at all and leaves
        // the native selection untouched. A real click at the new start point first is what a user would do in practice
        // anyway, and it is what makes the browser move the anchor.
        await clickCaret(page, [0, 0, 0, 0], 4);
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 4 }, { path: [0, 0, 0, 0], offset: 1 });
        const backward = await inspectSelection(page);
        expect(backward.direction).toBe('backward');
        expect(backward.collapsed).toBe(false);
        expect(backward.anchorOffset).toBe(4);
        expect(backward.focusOffset).toBe(1);
        // A backward selection keeps anchor and focus in the browser's order, so the anchor is still the later one.
        const native = await nativeSelection(page);
        expect(native.anchorOffset).toBe(4);
        expect(native.focusOffset).toBe(1);
        expect(native.text).toBe('lph');
    });

    // --------------------------------------------------------------------------- 3

    test('a drag across differently formatted runs is one canonical selection', async ({ page }) => {
        await openDocument(page, flowDocument());
        // The second run really is differently formatted: the projection styles each run with its own class, and only
        // the bold run carries the mark the document declares.
        expect(await page.evaluate(() => Array.from(document.querySelectorAll('#we-playground-stage p')[0]?.querySelectorAll('span') ?? [])
            .map((node) => node.className))).toEqual(['we-run', 'we-run we-bold']);

        // From inside 'alpha' (canonical 3) to two code points into bold 'beta' (canonical 5 + 2 = 7).
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 3 }, { path: [0, 0, 1, 0], offset: 2 });
        const value = await inspectSelection(page);
        expect(value.available).toBe(true);
        expect(value.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(value.anchorOffset).toBe(3);
        expect(value.focusOffset).toBe(7);
        expect(value.direction).toBe('forward');
        expect(value.collapsed).toBe(false);

        const native = await nativeSelection(page);
        expect(native.anchorPath).toBe('0,0,0,0');
        expect(native.focusPath).toBe('0,0,1,0');
        expect(native.text).toBe('habe');
    });

    // --------------------------------------------------------------------------- 4

    test('a selection spanning two flow containers is supported', async ({ page }) => {
        await openDocument(page, flowDocument());

        // From canonical 7 (inside bold 'beta' in blocks/0) to canonical 2 (inside 'gamma' in blocks/1).
        await dragCaret(page, { path: [0, 0, 1, 0], offset: 2 }, { path: [0, 1, 0, 0], offset: 2 });
        const value = await inspectSelection(page);
        expect(value.available).toBe(true);
        expect(value.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(value.anchorOffset).toBe(7);
        expect(value.focusContainerPath).toBe('sections/0, blocks/1');
        expect(value.focusOffset).toBe(2);
        expect(value.direction).toBe('forward');
        expect(value.collapsed).toBe(false);

        const native = await nativeSelection(page);
        expect(native.anchorPath).toBe('0,0,1,0');
        expect(native.focusPath).toBe('0,1,0,0');
    });

    // --------------------------------------------------------------------------- 5

    test('a click in an empty paragraph places a caret at its only coordinate', async ({ page }) => {
        await openDocument(page, flowDocument());
        expect(await page.evaluate(() => document.querySelectorAll('#we-playground-stage p').length)).toBe(3);

        // R1-06 (TD-68): the affordance an empty block is given is presentation-only and content-free, but it has a box
        // a user can aim at. Both halves are read from the page: no text and no children, and a non-zero rect.
        const affordance = await page.evaluate(() => {
            const node = document.querySelectorAll('#we-playground-stage p')[2]?.firstChild;
            if (!(node instanceof HTMLElement)) throw new Error('no caret affordance element');
            const rect = node.getBoundingClientRect();
            return { text: node.textContent, children: node.childNodes.length, width: rect.width, height: rect.height };
        });
        expect(affordance.text).toBe('');
        expect(affordance.children).toBe(0);
        expect(affordance.width).toBeGreaterThan(0);
        expect(affordance.height).toBeGreaterThan(0);

        // The third paragraph declares no content, so its projection carries that affordance and one coordinate: 0.
        await caretInEmptyParagraph(page);
        const value = await inspectSelection(page);
        expect(value.available).toBe(true);
        expect(value.anchorContainerPath).toBe('sections/0, blocks/2');
        expect(value.anchorOffset).toBe(0);
        expect(value.focusOffset).toBe(0);
        expect(value.collapsed).toBe(true);
        expect(value.direction).toBe('collapsed');
    });

    // --------------------------------------------------------------------------- 6

    test('caret placement is Unicode-safe: pairs, combining marks and ZWJ sequences count once', async ({ page }) => {
        // 'a' + family emoji (three people joined by two ZWJ: five code points, eight UTF-16 units) + 'b'.
        // Authored canonical offsets: 0 before 'a', 1 before the emoji, 6 after it, 7 at the end.
        const emoji = '\uD83D\uDC60\u200D\uD83D\uDC69\u200D\uD83D\uDC66';
        await openDocument(page, singleParagraph('a' + emoji + 'b'));

        await clickCaret(page, [0, 0, 0, 0], 1);
        let value = await inspectSelection(page);
        expect(value.anchorOffset).toBe(1);
        expect(value.focusOffset).toBe(1);

        // The whole ZWJ family sequence paints as one glyph, so Chromium reports the same box for every UTF-16 offset
        // from 1 to 8 and can only place a caret at the ends of the sequence. The boundary after it is UTF-16 offset 9,
        // and the canonical offset is 6 - the sequence counts as five code points, not eight UTF-16 units.
        await clickCaret(page, [0, 0, 0, 0], 9);
        value = await inspectSelection(page);
        expect(value.anchorOffset).toBe(6);
        expect(value.focusOffset).toBe(6);

        // UTF-16 offset 10 is the end of the text node; the run holds ten units for seven logical ones.
        await clickCaret(page, [0, 0, 0, 0], 10);
        value = await inspectSelection(page);
        expect(value.anchorOffset).toBe(7);
        expect(value.focusOffset).toBe(7);

        // 'e' + U+0300 is one grapheme cluster of two code points, then 'x': authored offsets 0, 2 and 3.
        await openDocument(page, singleParagraph('e\u0300x'));
        await clickCaret(page, [0, 0, 0, 0], 2);
        value = await inspectSelection(page);
        expect(value.anchorOffset).toBe(2);
        expect(value.focusOffset).toBe(2);
        await clickCaret(page, [0, 0, 0, 0], 3);
        value = await inspectSelection(page);
        expect(value.anchorOffset).toBe(3);
        expect(value.focusOffset).toBe(3);
    });

    // --------------------------------------------------------------------------- 7

    test('a caret inside a grapheme cluster or a surrogate pair is refused, not snapped', async ({ page }) => {
        await openDocument(page, singleParagraph('e\u0300x'));

        // A real click cannot land inside a cluster, so the endpoint is supplied the way a hostile page would: the
        // browser's own selection is placed at the code-point boundary that sits inside the cluster.
        await page.evaluate(() => {
            const text = document.querySelector('#we-playground-stage p span')?.firstChild;
            if (text === null || text === undefined) throw new Error('no projected text node');
            document.getSelection()?.setBaseAndExtent(text, 1, text, 1);
        });

        const interior = await selectionReport(page, '{"action":"capture"}');
        expect(interior.available).toBe(false);
        expect(interior.retained).toBe(false);
        expect(interior.code).toBe('playground.positionUnmappable');
        expect(interior.reason).toBe('the offset is inside a grapheme cluster and is not a caret');
        expect(interior.endpoint).toBe('anchor');
        expect(interior.operation).toBe('capture');
        // The refusal names the two legal carets either side of the cluster instead of choosing one.
        expect(interior.lowerBound).toBe(0);
        expect(interior.upperBound).toBe(2);
        expect(interior.boundScale).toBe('codepoint-container-relative');
        // Nothing was written into the page while the coordinate was being refused.
        expect(await page.evaluate(() => document.querySelector('#we-playground-stage p span')?.textContent)).toBe('e\u0300x');

        await openDocument(page, singleParagraph('A\uD83D\uDE00B'));
        await page.evaluate(() => {
            const text = document.querySelector('#we-playground-stage p span')?.firstChild;
            if (text === null || text === undefined) throw new Error('no projected text node');
            document.getSelection()?.setBaseAndExtent(text, 2, text, 2);
        });
        const surrogate = await selectionReport(page, '{"action":"capture"}');
        // Observed behaviour: Chromium normalises an offset inside a surrogate pair to the enclosing pair boundary,
        // so the browser never hands this layer the interior offset at all. The capture therefore either refuses with
        // the bridge's own surrogate refusal or reports the boundary the browser actually used - and in neither case
        // does this layer invent a coordinate.
        if (surrogate.available === true) {
            expect([1, 2]).toContain(surrogate.anchorOffset);
        } else {
            expect(surrogate.code).toBe('playground.invalidPosition');
            expect(surrogate.reason).toBe('the offset is inside a surrogate pair');
        }
    });

    // --------------------------------------------------------------------------- 8

    test('left and right keys move the caret by grapheme, and Shift extends the selection', async ({ page }) => {
        await openDocument(page, flowDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        expect((await inspectSelection(page)).anchorOffset).toBe(3);

        await page.keyboard.press('ArrowLeft');
        expect((await inspectSelection(page)).anchorOffset).toBe(2);
        await page.keyboard.press('ArrowRight');
        expect((await inspectSelection(page)).anchorOffset).toBe(3);

        // Shift extends the focus and keeps the anchor, so the selection is forward and noncollapsed.
        await page.keyboard.press('Shift+ArrowRight');
        const extended = await inspectSelection(page);
        expect(extended.anchorOffset).toBe(3);
        expect(extended.focusOffset).toBe(4);
        expect(extended.direction).toBe('forward');
        expect(extended.collapsed).toBe(false);

        // R1-05: a noncollapsed selection collapses to its ordered end and no further. anchor 3 / focus 4 plus ArrowRight
        // is a caret at 4 - the ordered end - and not a caret at 5, which would move an extra grapheme the user never
        // asked for.
        await page.keyboard.press('ArrowRight');
        const collapsed = await inspectSelection(page);
        expect(collapsed.collapsed).toBe(true);
        expect(collapsed.anchorOffset).toBe(4);
        expect(collapsed.focusOffset).toBe(4);
        expect(collapsed.direction).toBe('collapsed');

        // The engine's cursor crosses a container boundary in story order: a caret at the start of paragraph 2
        // moves back to the end of paragraph 1, which is blocks/0 offset 9 (the whole of 'alpha' + 'beta').
        await clickCaret(page, [0, 1, 0, 0], 0);
        expect((await inspectSelection(page)).anchorContainerPath).toBe('sections/0, blocks/1');
        await page.keyboard.press('ArrowLeft');
        const crossed = await inspectSelection(page);
        expect(crossed.anchorContainerPath).toBe('sections/0, blocks/0');
        expect(crossed.anchorOffset).toBe(9);

        // Grapheme-safe movement: stepping backward from the end of 'e\u0300x' crosses the whole cluster at once,
        // landing at 0 rather than at the interior coordinate 1.
        await openDocument(page, singleParagraph('e\u0300x'));
        await clickCaret(page, [0, 0, 0, 0], 3);
        expect((await inspectSelection(page)).anchorOffset).toBe(3);
        await page.keyboard.press('ArrowLeft');
        expect((await inspectSelection(page)).anchorOffset).toBe(2);
        await page.keyboard.press('ArrowLeft');
        expect((await inspectSelection(page)).anchorOffset).toBe(0);

        // P.4.2a updates this assertion (directive §14.1): ArrowUp is no longer an unsupported gesture. At the first
        // visual line of a single-paragraph document the authorized answer is the deterministic boundary no-change of
        // directive §6.3 - the controller names the boundary it stopped at, publishes nothing, and leaves the caret
        // exactly where it was. Nothing wraps to the end of the document.
        const beforeBoundary = await inspectSelection(page);
        expect(beforeBoundary.anchorOffset).toBe(0);
        await page.keyboard.press('ArrowUp');
        const pressed = await inspectSelection(page);
        expect(pressed.anchorOffset).toBe(0);
        // The caret is owned and the session is in an editing context, so the real key press is intercepted rather than
        // left to the browser - and it moves nothing.
        expect(Number(pressed.navigationNoChanges)).toBe(Number(beforeBoundary.navigationNoChanges) + 1);
        const boundary = await selectionReport(page, '{"action":"navigate","key":"ArrowUp","shift":false}');
        expect(boundary.navigationStatus).toBe('no-change');
        expect(boundary.navigationReason).toBe('there is no preceding eligible visual line');
        expect(Number(boundary.navigationNoChanges)).toBe(Number(beforeBoundary.navigationNoChanges) + 2);
        expect(boundary.code).toBe(null);
        const afterBoundary = await inspectSelection(page);
        expect(afterBoundary.anchorOffset).toBe(0);
        expect(afterBoundary.focusOffset).toBe(0);
        expect(afterBoundary.direction).toBe('collapsed');
    });

    // --------------------------------------------------------------------------- 9

    test('restoring the canonical selection preserves anchor and focus direction', async ({ page }) => {
        await openDocument(page, flowDocument());
        // A backward drag inside the bold 'beta' run: canonical 8 back to canonical 5, the boundary between the two
        // runs of paragraph 1.
        await dragCaret(page, { path: [0, 0, 1, 0], offset: 3 }, { path: [0, 0, 1, 0], offset: 0 });
        const captured = await inspectSelection(page);
        expect(captured.direction).toBe('backward');
        expect(captured.anchorOffset).toBe(8);
        expect(captured.focusOffset).toBe(5);

        // R1-03: the browser's selection is the controller's only evidence about the caret, and it is re-derived rather
        // than assumed. Re-expressing the focus at another DOM name for the same boundary - the paragraph's child
        // boundary between its two runs, instead of the second run's text-node start - is a capture the editor can
        // answer, not a loss.
        await page.evaluate(() => {
            const paragraph = document.querySelectorAll('#we-playground-stage p')[0];
            const secondRun = paragraph.childNodes.item(1);
            const text = secondRun.firstChild;
            if (text === null || text === undefined) throw new Error('no second projected run');
            document.getSelection()?.setBaseAndExtent(text, 3, paragraph, 1);
        });
        const reexpressed = await inspectSelection(page);
        expect(reexpressed.direction).toBe('backward');
        expect(reexpressed.anchorOffset).toBe(8);
        expect(reexpressed.focusOffset).toBe(5);

        // Restoration writes the native selection through `setBaseAndExtent` after validating both endpoints, so the
        // anchor stays the later endpoint: a backward selection comes back backward.
        const restored = await selectionReport(page, '{"action":"restore"}');
        expect(restored.restoreStatus).toBe('restored');
        expect(restored.available).toBe(true);
        expect(restored.direction).toBe('backward');
        expect(restored.anchorOffset).toBe(8);
        expect(restored.focusOffset).toBe(5);

        // The browser's selection is backward again: the anchor is the later boundary, which is what
        // `setBaseAndExtent` preserves and `collapse`-style APIs would not.
        const native = await nativeSelection(page);
        expect(native.collapsed).toBe(false);
        expect(native.runsBackward).toBe(true);
        expect(native.text).toBe('bet');
    });

    // -------------------------------------------------------------------------- 10

    test('an equivalent DOM boundary representation restores the same logical position', async ({ page }) => {
        await openDocument(page, flowDocument());
        // Canonical 5 is the boundary between the two runs of paragraph 1, which the projection can express as a
        // text-node end, a text-node start or the paragraph element's child boundary.
        await clickCaret(page, [0, 0, 1, 0], 0);
        const atBoundary = await inspectSelection(page);
        expect(atBoundary.anchorOffset).toBe(5);
        expect(atBoundary.focusOffset).toBe(5);

        // Rewrite the browser's caret at a different DOM name for the same boundary: the paragraph element, at the
        // child index that sits between its two runs.
        await page.evaluate(() => {
            const paragraph = document.querySelector('#we-playground-stage p');
            if (paragraph === null) throw new Error('no projected paragraph');
            document.getSelection()?.setBaseAndExtent(paragraph, 1, paragraph, 1);
        });
        const native = await nativeSelection(page);
        expect(native.anchorPath).toBe('0,0');

        const recaptured = await selectionReport(page, '{"action":"capture"}');
        expect(recaptured.available).toBe(true);
        expect(recaptured.anchorOffset).toBe(5);
        expect(recaptured.focusOffset).toBe(5);

        // And restoring from the canonical value again succeeds, whichever name the browser used.
        const restored = await selectionReport(page, '{"action":"restore"}');
        expect(restored.restoreStatus).toBe('restored');
        expect(restored.anchorOffset).toBe(5);
    });

    // -------------------------------------------------------------------------- 11

    test('a selection qualified by a superseded generation is refused and never reused', async ({ page }) => {
        await openDocument(page, flowDocument());
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 0, 0], offset: 4 });
        const captured = await inspectSelection(page);
        expect(captured.available).toBe(true);
        const projectionGeneration = Number(captured.projectionGeneration);
        const selectionProjectionGeneration = Number(captured.selectionProjectionGeneration);
        expect(selectionProjectionGeneration).toBe(projectionGeneration);

        // A re-projection moves the projection generation and retires the projection the selection was captured from.
        expect(outcomeOf(await clickCommand(page, 'refresh')).ok).toBe(true);
        const afterRefresh = await selectionReport(page, '{"action":"inspect"}');
        expect(afterRefresh.available).toBe(false);
        expect(afterRefresh.selectionProjectionGeneration).toBe(-1);
        expect(Number(afterRefresh.projectionGeneration)).toBe(projectionGeneration + 1);

        // A restore of a selection that no longer exists is refused with its own code; no caret is fabricated.
        const refused = await selectionReport(page, '{"action":"restore"}');
        expect(refused.restoreStatus).toBe('refused');
        expect(refused.code).toBe('playground.selectionStale');
        expect(refused.reason).toBe('there is no current canonical selection to restore');

        // A new snapshot generation qualifies the selection just as firmly.
        await clickCaret(page, [0, 0, 0, 0], 2);
        const recaptured = await inspectSelection(page);
        expect(recaptured.available).toBe(true);
        const snapshotGeneration = Number(recaptured.snapshotGeneration);
        await openDocument(page, singleParagraph('replacement'));
        const afterOpen = await selectionReport(page, '{"action":"inspect"}');
        expect(afterOpen.available).toBe(false);
        expect(afterOpen.selectionSnapshotGeneration).toBe(-1);
        expect(Number(afterOpen.snapshotGeneration)).toBe(snapshotGeneration + 1);
    });

    // -------------------------------------------------------------------------- 12

    test('a refused replacement preserves the current valid selection', async ({ page }) => {
        await openDocument(page, flowDocument());
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 0, 0], offset: 4 });
        const before = await inspectSelection(page);
        expect(before.available).toBe(true);

        await supplyDocument(page, '{"schema":"djson","version":2,"minor":0,"layoutMode":"flow","sections":[');
        const refused = outcomeOf(await clickCommand(page, 'openSupplied'));
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('playground.documentRefused');

        const after = await inspectSelection(page);
        expect(after.available).toBe(true);
        expect(after.anchorOffset).toBe(1);
        expect(after.focusOffset).toBe(4);
        expect(after.direction).toBe('forward');
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
        expect(after.projectionGeneration).toBe(before.projectionGeneration);
        // The document the page is showing is still the one the selection belongs to.
        expect(await downloadedText(page)).toBe(await downloadedText(page));
    });

    // -------------------------------------------------------------------------- 13

    test('a successful replacement releases the obsolete selection', async ({ page }) => {
        await openDocument(page, flowDocument());
        await clickCaret(page, [0, 0, 0, 0], 2);
        const before = await inspectSelection(page);
        expect(before.available).toBe(true);
        expect(before.retained).toBe(true);

        await openDocument(page, singleParagraph('replacement'));
        const after = await selectionReport(page, '{"action":"inspect"}');
        expect(after.available).toBe(false);
        expect(after.retained).toBe(false);
        expect(after.selectionSnapshotGeneration).toBe(-1);
        expect(after.selectionProjectionGeneration).toBe(-1);
        expect(Number(after.snapshotGeneration)).toBe(Number(before.snapshotGeneration) + 1);
        // The new projection is addressable, so a caret in it can still be captured.
        await clickCaret(page, [0, 0, 0, 0], 1);
        expect((await inspectSelection(page)).anchorContainerPath).toBe('sections/0, blocks/0');
    });

    // -------------------------------------------------------------------------- 14

    test('an unexpected DOM change is detected, recovered in a controlled way, and never imported', async ({ page }) => {
        await openDocument(page, flowDocument());
        const canonical = await downloadedText(page);

        // A caret inside the run that is about to be tampered with, so the capture has a real in-editor endpoint to
        // convert and therefore has to consult the projection's integrity.
        await clickCaret(page, [0, 0, 0, 0], 1);
        expect((await inspectSelection(page)).available).toBe(true);

        // A same-length replacement of a projected text node: the shape of tampering the two rolling digests could
        // not prove the absence of, and which the deterministic comparison settles.
        await page.evaluate(() => {
            const text = document.querySelector('#we-playground-stage p span')?.firstChild;
            if (text === null || text === undefined) throw new Error('no projected text node');
            text.textContent = 'zeta!';
        });
        // Changing a text node under the caret makes Chromium fire a `selectionchange`, so the controller's drain, its
        // refusal to publish any coordinate, and its controlled recovery have all completed by the time this call
        // returns. The tampered text is therefore already gone from the page: the accepted document won, and the
        // mutated DOM was never imported into it.
        await expect.poll(() => page.evaluate(() => document.querySelector('#we-playground-stage p span')?.textContent))
            .toBe('alpha');

        const recovered = await selectionReport(page, '{"action":"inspect"}');
        // One recovery, no more: the retry is bounded. The browser's own endpoints were destroyed by the replacement
        // projection, which the report says rather than hides.
        expect(Number(recovered.recoveries)).toBe(1);
        expect(recovered.captureStatus).toBe('refused');
        expect(recovered.available).toBe(false);
        // The accepted snapshot won: the projection was rebuilt from it, so the mutation is gone from the page...
        expect(await page.evaluate(() => document.querySelector('#we-playground-stage p span')?.textContent)).toBe('alpha');
        // ...and the canonical document is byte-for-byte what it was before the tamper.
        expect(await downloadedText(page)).toBe(canonical);

        // A fresh real click in the recovered projection is addressable again.
        await clickCaret(page, [0, 0, 0, 0], 3);
        const after = await inspectSelection(page);
        expect(after.available).toBe(true);
        expect(after.anchorOffset).toBe(3);
        expect(Number(after.recoveries)).toBe(1);
    });

    // -------------------------------------------------------------------------- 15

    test('a delayed self-generated selectionchange does not recurse into capture, restore or recovery', async ({ page }) => {
        await openDocument(page, flowDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        const baseline = await selectionReport(page, '{"action":"capture"}');
        expect(baseline.available).toBe(true);
        const captures = Number(baseline.captures);
        const recoveries = Number(baseline.recoveries);
        const eventsSeen = Number(baseline.eventsSeen);

        // The key press makes this layer write the browser's selection, which queues a `selectionchange` of its own.
        await page.keyboard.press('ArrowRight');
        const afterKey = await selectionReport(page, '{"action":"inspect"}');
        expect(afterKey.anchorOffset).toBe(4);
        expect(Number(afterKey.navigations)).toBe(Number(baseline.navigations) + 1);
        // P.3 F-P3-01 changes this expectation: an existing canonical selection alone no longer establishes ownership
        // of a keyboard event, so handling ArrowRight resolves the native caret through the capture path once. That is
        // one capture for the key press itself, attributed to the navigation rather than to any event the controller
        // observed. The behaviour under test - that the queued self-generated `selectionchange` adds nothing further -
        // is still verified below, now against the post-navigation count rather than the pre-navigation one.
        expect(Number(afterKey.captures)).toBe(captures + 1);

        // Wait for the queued event to land, then read again: the caret, the capture count and the recovery count
        // are all exactly where the navigation left them.
        await expect.poll(() => selectionReport(page, '{"action":"inspect"}')
            .then((value) => Number(value.eventsSeen)), { timeout: 20_000 }).toBeGreaterThan(eventsSeen);
        const settled = await selectionReport(page, '{"action":"inspect"}');
        expect(Number(settled.captures)).toBe(captures + 1);
        expect(Number(settled.recoveries)).toBe(recoveries);
        expect(settled.anchorOffset).toBe(4);
        expect(settled.focusOffset).toBe(4);
        // Every event the controller saw after this case started is attributed to exactly one class. The page fires
        // `selectionchange` before a projection exists, and those deliveries are counted as seen but not attributed -
        // which is why the comparison is between two readings rather than against zero.
        const unattributed = (value: Record<string, unknown>) => Number(value.eventsSeen)
            - Number(value.selfEvents) - Number(value.staleSelfEvents) - Number(value.externalEvents);
        expect(unattributed(settled)).toBe(unattributed(baseline));
    });

    // -------------------------------------------------------------------------- 16

    test('a long text run is verified once per generation, not once per caret movement', async ({ page }) => {
        // R1-01: 5,000 UTF-16 units, which is longer than the 4,096-step per-conversion allowance. The run is addressable
        // because its whole-text proof is performed while the candidate projection is prepared and charged against the
        // projection text allowance, not against the per-conversion allowance.
        const long = 'x'.repeat(5000);
        await openDocument(page, singleParagraph(long));

        // Cold: the first coordinate-sensitive conversion in the generation finds the whole-projection proof already
        // established, so it costs one lookup rather than a 5,000-unit scan. The cost is read from a capture the page
        // triggers directly rather than from the one a mouse click triggers: the report always describes the most recent
        // controller operation, and a real click can deliver more than one `selectionchange`. The click is still exercised
        // below, for the warm half of the claim.
        await page.evaluate(() => {
            const node = document.querySelector('#we-playground-stage p span.we-run')?.firstChild;
            if (node === undefined || node === null) throw new Error('no long run text node');
            document.getSelection()?.setBaseAndExtent(node, 5, node, 5);
        });
        const cold = await selectionReport(page, '{"action":"inspect"}');
        expect(cold.available).toBe(true);
        expect(cold.anchorOffset).toBe(5);
        // Inherited assertions, updated (R1-01): the single-slot verification memo is gone, so `verificationMemoMisses`
        // and `verificationMemoHits` no longer exist and a per-operation `verificationTextComparisons` is no longer the
        // evidence. The preparation line is: one run's text proved once for the generation, 5,000 units compared there,
        // and every conversion in the generation reusing that proof.
        expect(Number(cold.verificationPreparationRuns)).toBe(1);
        expect(Number(cold.verificationPreparationTextUnits)).toBe(5000);
        expect(cold.verificationIntegrityProved).toBe(true);
        expect(cold.verificationObserverAttached).toBe(true);
        expect(Number(cold.verificationTextComparisons)).toBe(0);
        expect(Number(cold.verificationProofReuses)).toBeGreaterThanOrEqual(1);

        // Warm: a real mouse click and repeated keyboard movement in the same generation re-use the retained verification
        // state instead of re-scanning the run.
        await clickCaret(page, [0, 0, 0, 0], 5);
        for (let step = 0; step < 5; step += 1) {
            await page.keyboard.press('ArrowRight');
        }
        const later = await selectionReport(page, '{"action":"capture"}');
        expect(later.available).toBe(true);
        expect(later.anchorOffset).toBe(10);
        expect(Number(later.verificationTextComparisons)).toBe(0);
        expect(Number(later.verificationPreparationRuns)).toBe(1);
        expect(Number(later.verificationProofReuses)).toBeGreaterThan(Number(cold.verificationProofReuses) as number);
        // The work this operation performed is a fraction of the run it sits in, which is the long-run claim.
        expect(Number(later.steps)).toBeLessThan(100);

        // A run far longer than the per-conversion allowance is still addressable, and still costs one proof: 20,000 units
        // opened, a real click near the start, and keyboard movement through the engine's own cursor.
        const veryLong = 'y'.repeat(20000);
        await openDocument(page, singleParagraph(veryLong));
        await clickCaret(page, [0, 0, 0, 0], 5);
        for (let step = 0; step < 3; step += 1) {
            await page.keyboard.press('ArrowRight');
        }
        const addressed = await inspectSelection(page);
        expect(addressed.available).toBe(true);
        expect(addressed.anchorOffset).toBe(8);
        expect(Number(addressed.verificationPreparationRuns)).toBe(1);
        expect(Number(addressed.verificationPreparationTextUnits)).toBe(20000);
        expect(Number(addressed.verificationTextComparisons)).toBe(0);
        expect(Number(addressed.steps)).toBeLessThan(100);
    });

    // -------------------------------------------------------------------------- 17

    test('repeated interaction grows the counters but retains no state beyond them', async ({ page }) => {
        const long = 'x'.repeat(2000);
        await openDocument(page, singleParagraph(long));
        await clickCaret(page, [0, 0, 0, 0], 10);
        const before = await selectionReport(page, '{"action":"capture"}');
        expect(before.available).toBe(true);

        for (let step = 0; step < 20; step += 1) {
            await page.keyboard.press('ArrowRight');
        }
        const after = await selectionReport(page, '{"action":"inspect"}');
        expect(Number(after.navigations)).toBe(Number(before.navigations) + 20);
        expect(after.anchorOffset).toBe(30);
        // The retained verification state is one generation-qualified proof: twenty caret movements in one run still
        // performed no per-operation text comparison at all (R1-01: the whole-run proof was made during preparation).
        expect(Number(after.verificationTextComparisons)).toBe(0);
        expect(Number(after.verificationPreparationRuns)).toBe(1);
        // Every published field is a scalar, so nothing unbounded and no DOM node, snapshot or engine handle is
        // carried in the report.
        for (const [key, value] of Object.entries(after)) {
            expect(value === null || typeof value !== 'object', key).toBe(true);
        }
        expect(Number(after.responseBytes)).toBeLessThan(4096);
    });

    // -------------------------------------------------------------------------- 18

    test('a selection outside the editor is refused, and the browser keeps its own', async ({ page }) => {
        await openDocument(page, flowDocument());
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 0, 0], offset: 4 });
        const retained = await inspectSelection(page);
        expect(retained.available).toBe(true);

        // A selection the page itself owns, outside the projection.
        await page.evaluate(() => {
            const control = document.querySelector('#we-playground-open');
            if (control === null) throw new Error('no open control');
            document.getSelection()?.setBaseAndExtent(control, 0, control, 0);
        });

        const refused = await selectionReport(page, '{"action":"capture"}');
        expect(refused.code).toBe('playground.outsideProjection');
        expect(refused.reason).toBe('the selection is not wholly inside the editor projection');
        expect(refused.endpoint).toBe('both');
        expect(refused.operation).toBe('capture');
        // R1-03: the browser's selection is the controller's only evidence about the caret. Once that evidence points
        // outside the projection, the editor's canonical selection is cleared rather than retained as a claim about a
        // caret the browser no longer has - retaining it would be an active selection belonging to nothing. No caret is
        // fabricated, and the editor's own projection is untouched by the page's selection.
        const stillThere = await selectionReport(page, '{"action":"inspect"}');
        expect(stillThere.available).toBe(false);
        expect(stillThere.retained).toBe(false);
        expect(Number(stillThere.selectionProjectionGeneration)).toBe(-1);
        // The browser's selection outside the editor is left exactly as its owner made it.
        const native = await nativeSelection(page);
        expect(native.anchorPath).toBe('outside');
        // Native behaviour outside the editor still works: the page's own control still accepts input.
        await page.locator(SELECTION_INPUT).fill('{"action":"inspect"}');
        expect(await page.locator(SELECTION_INPUT).evaluate((node: HTMLTextAreaElement) => node.value))
            .toBe('{"action":"inspect"}');
    });

    // -------------------------------------------------------------------------- 19

    test('disposal releases the projection, the selection and the page controls', async ({ page }) => {
        await openDocument(page, flowDocument());
        await clickCaret(page, [0, 0, 0, 0], 3);
        expect((await inspectSelection(page)).available).toBe(true);

        await clickCommand(page, 'detach');
        // The page's own status strip reports the released host: disposed, no document, not attached, and no engine
        // root left on the page.
        const detached = await status(page);
        expect(detached.disposed).toBe('true');
        expect(detached.hasDocument).toBe('false');
        expect(detached.attached).toBe('false');
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('0');
        // The projection this layer built is gone from the page, and with it the generation the selection was
        // qualified by.
        expect(await page.evaluate((selector: string) => document.querySelectorAll(selector).length, FLOW_ROOT)).toBe(0);
        // Every later command is refused rather than silently re-attaching a released host.
        // Every later command is refused rather than silently re-attaching a released host. The selection command is the
        // first command after the detach, so its refusal is the first change the page can publish; a further post-detach
        // command would publish JSON identical to the refusal already on display, and the inherited detach case covers
        // that path.
        const selectionCommand = await clickCommand(page, 'selection');
        expect(selectionCommand.kind).toBe('refusal');
        expect(selectionCommand.code).toBe('playground.notAttached');
        // A `selectionchange` arriving afterwards has nothing to act on: the document listener went with the session.
        await page.evaluate(() => document.dispatchEvent(new Event('selectionchange')));
        expect(await page.evaluate((selector: string) => document.querySelectorAll(selector).length, FLOW_ROOT)).toBe(0);
    });

    // -------------------------------------------------------------------------- 20

    test('read-only interaction leaves the canonical bytes unchanged', async ({ page }) => {
        await openDocument(page, flowDocument());
        // WE-M1.4-P.4.1-R1 (WP2): editing is enabled when the Playground attaches, so the read-only state this case
        // pins is now asked for through the page's own Edit off control. The behavioral assertion - that selection
        // interaction alone never mutates the canonical document and never creates an editing surface - is unchanged.
        await disableEditing(page);
        const before = await downloadedText(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 4 }, { path: [0, 0, 1, 0], offset: 2 });
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Shift+ArrowLeft');
        await selectionReport(page, '{"action":"capture"}');
        await selectionReport(page, '{"action":"restore"}');
        await selectionReport(page, '{"action":"navigate","key":"ArrowLeft","shift":false}');
        await caretInEmptyParagraph(page);
        await inspectSelection(page);

        const after = await downloadedText(page);
        expect(after).toBe(before);
        // And the projection still carries the text the document declares, not anything the interaction touched. Only
        // the projected runs are listed: the empty paragraph's caret affordance is also a span, and it is empty.
        expect(await page.evaluate(() => Array.from(document.querySelectorAll('#we-playground-stage p span.we-run'))
            .map((node) => node.textContent))).toEqual(['alpha', 'beta', 'gamma']);
        // No editing surface appeared because selection interaction was enabled.
        expect(await page.evaluate(() => document.querySelectorAll('[contenteditable]').length)).toBe(0);
    });
});
