// WE-M1.5-C (WP4): real-Chromium verification of the Undo/Redo affordances.
//
// Directive section 6 lists sixteen workflows. Every one of them below is driven through the served, fingerprinted
// Playground the way a person drives it: a real mouse pointer for carets, drags and toolbar controls, and real
// keyboard events for typing, deletion, paragraph splitting and the history shortcuts themselves. Correctness is
// proved against the canonical DJSON the page's own export control hands back, never against the DOM; where a case
// also reads the browser's own Selection, that is a second and independent surface and never the sole proof.
//
// Synthetic events appear only where the browser cannot be made to produce the state at all, and each such case says
// so beside the dispatch: a duplicate `beforeinput`/`input` pair for a gesture this layer already dispatched (a real
// key produces exactly one pair, so suppression cannot otherwise be observed), an IME composition, an HTML-only
// clipboard payload, and the injected-module cases in the last group - a painter that throws and a history seam that
// refuses, which are the only way to open the projection-suspension and history-fault states at all.
//
// The button state a case asserts is the attribute the browser layer wrote from the session's own availability read
// (WP3). No case here reads a stack, a counter or a length that would let the Playground host be keeping its own
// history: the observable claim is always "the control is enabled" or "the control is disabled", and the canonical
// claim is always the exported document.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

const REPORT = '[data-role="playground-report"]';
const FLOW_ROOT = '#we-playground-stage div.we-flow';
const UNDO_BUTTON = '[data-role="playground-history"][data-command="undo"]';
const REDO_BUTTON = '[data-role="playground-history"][data-command="redo"]';

async function reportText(page: import('@playwright/test').Page): Promise<string> {
    return (await page.locator(REPORT).first().textContent()) ?? '';
}

/**
 * Wait for the page to publish the envelope its own control produced.
 *
 * "The report changed" is not sufficient on its own: while the panel builds its colour and hyperlink selects it
 * publishes a `palette` envelope of its own, and that envelope can land after a case's press. It is never a response
 * to a control, so it is skipped here rather than mistaken for one (the accepted specs solve the same race the same
 * way). The envelope `kind` is part of the wait, because an outcome envelope carries nested records with their own
 * `kind` fields and only the top-level one identifies the control that answered.
 */
async function awaitKind(page: import('@playwright/test').Page, before: string, kind: string): Promise<string> {
    await expect.poll(async () => {
        const text = await reportText(page);
        if (text === before || text === '') return '';
        try {
            const value = JSON.parse(text) as { kind?: unknown };
            return typeof value.kind === 'string' ? value.kind : '';
        } catch {
            return '';
        }
    }, { timeout: 20_000 }).toBe(kind);
    return await reportText(page);
}

/**
 * Press one of the page's document or inspector controls.
 *
 * Issued programmatically: a real click on one of these would move Chromium's caret into the button. The history
 * controls, where the directive demands a real pointer, use `pressHistory` instead.
 */
async function clickCommand(
    page: import('@playwright/test').Page,
    command: string,
    kind: string,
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
    const text = await awaitKind(page, before, kind);
    const envelope = JSON.parse(text) as Record<string, unknown>;
    // The envelope's own refusal code and detail are the useful failure message.
    expect(envelope.kind, text).toBe(kind);
    return envelope;
}

/**
 * The record a nested envelope carries under its own discriminator.
 *
 * The published entry spreads some records beside the discriminator (`export`, `inspect`) and nests others under it
 * (`outcome`, `editing`, `history`), which is why a case reads the whole envelope first and then unwraps the shape it
 * asked for rather than assuming one.
 */
function unwrap(envelope: Record<string, unknown>, kind: string): Record<string, unknown> {
    return envelope[kind] as Record<string, unknown>;
}

/** The controlled editing host's own report, which is where the intent counters live. */
async function editingReport(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    return unwrap(await clickCommand(page, 'editing', 'editing'), 'editing');
}

/**
 * Press a history control with a real mouse pointer (directive WP2).
 *
 * Playwright's actionability checks stay on, which is what makes this helper the observable half of WP3 as well: a
 * control the session has disabled fails the case rather than being clicked through, and a control it has enabled
 * really is clickable.
 */
async function pressHistory(page: import('@playwright/test').Page, selector: string):
    Promise<Record<string, unknown>> {
    const before = await reportText(page);
    await page.locator(selector).first().click();
    const text = await awaitKind(page, before, 'history');
    const envelope = JSON.parse(text) as Record<string, unknown>;
    expect(envelope.kind, text).toBe('history');
    return envelope.history as Record<string, unknown>;
}

function counterAt(record: Record<string, unknown>, field: string): number {
    return Number(record[field]);
}

/** The enabled state of the two history controls, as the browser sees it. */
async function buttonState(page: import('@playwright/test').Page): Promise<{ undo: boolean; redo: boolean }> {
    return page.evaluate(() => {
        const undo = document.querySelector('[data-role="playground-history"][data-command="undo"]');
        const redo = document.querySelector('[data-role="playground-history"][data-command="redo"]');
        if (undo === null || redo === null) throw new Error('no history controls in the page');
        return { undo: !undo.hasAttribute('disabled'), redo: !redo.hasAttribute('disabled') };
    });
}

async function openPlayground(page: import('@playwright/test').Page): Promise<void> {
    await page.goto(PAGE_URL);
    await page.waitForSelector('[data-role="playground-root"]');
    // The page's own engine instance is registered, which is what makes the artifact URLs the browser resolved rather
    // than a guess at where they might be.
    await expect.poll(() => page.locator('[data-role="playground-engine-root-count"]').first().textContent(),
        { timeout: 20_000 }).toBe('1');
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
    expect(unwrap(await clickCommand(page, 'openSupplied', 'outcome'), 'outcome')).toMatchObject({ ok: true });
}

/**
 * The lossless canonical document behind an export envelope's download URL.
 *
 * This is the correctness surface for every case below: the engine's own serialization of the snapshot the session
 * adopted, not a rendering of the DOM and not the DOM itself.
 */
async function exportedDocument(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    const envelope = await clickCommand(page, 'export', 'export');
    const url = String(envelope.downloadUrl);
    expect(url).toMatch(/^blob:/);
    const text = await page.evaluate((target: string) => fetch(target).then((r) => r.text()), url);
    return JSON.parse(text) as Record<string, unknown>;
}

interface Block { id: string; type: string; text: string; content: { text: string; marks: unknown[] }[] }

function blocksOf(doc: Record<string, unknown>): Block[] {
    const sections = (doc.sections ?? []) as Record<string, unknown>[];
    expect(sections.length).toBe(1);
    const blocks = ((sections[0].blocks ?? []) as Record<string, unknown>[]) as unknown as Block[];
    for (const block of blocks) {
        block.text = (block.content ?? []).reduce((all, item) => all + item.text, '');
    }
    return blocks;
}

function texts(doc: Record<string, unknown>): string[] {
    return blocksOf(doc).map((block) => block.text);
}

function markKinds(doc: Record<string, unknown>): string[] {
    const found: string[] = [];
    for (const block of blocksOf(doc)) {
        for (const item of block.content ?? []) {
            for (const mark of item.marks ?? []) {
                found.push(typeof mark === 'string' ? mark : String((mark as Record<string, unknown>).type ?? ''));
            }
        }
    }
    return found.sort();
}

function singleParagraph(text: string): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text }] }] }],
    });
}

function twoParagraphs(first: string, second: string): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{
            id: 's1',
            blocks: [
                { id: 'p1', type: 'paragraph', content: [{ text: first }] },
                { id: 'p2', type: 'paragraph', content: [{ text: second }] },
            ],
        }],
    });
}

// --------------------------------------------------------------------- pointing into the projection

/**
 * The pixel that puts a caret at an offset in the projection's own text.
 *
 * A Range over the unit *at* the boundary gives that unit's box, and one pixel inside its leading edge is unambiguously
 * before it. A zero-area target throws so a missing box fails the case instead of quietly falling back to a synthetic
 * selection assignment. Offsets count the projection's text nodes in document order, which is how a case names a place
 * in the second paragraph after a split without depending on the engine's block identities.
 *
 * The `edge` parameter is what makes a drag's far end reliable. A Range's leading edge can sit a little inside the
 * character it names, so a forward drag aims at the *trailing* edge of the last character it should cover instead: the
 * same logical boundary, read from the side that cannot resolve one character short.
 */
async function caretPoint(page: import('@playwright/test').Page, offset: number, edge: 'start' | 'end' = 'start'):
    Promise<{ x: number; y: number }> {
    return page.evaluate((spec: { offset: number; edge: string }) => {
        const root = document.querySelector('#we-playground-stage div.we-flow');
        if (root === null) throw new Error('no projection root');
        const found: Text[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let seen = walker.nextNode(); seen !== null; seen = walker.nextNode()) found.push(seen as Text);
        if (found.length === 0) throw new Error('the projection holds no text');
        let target: Text | null = null;
        let remaining = spec.offset;
        for (const text of found) {
            if (remaining < text.data.length) { target = text; break; }
            remaining -= text.data.length;
        }
        target = target ?? found[found.length - 1];
        const range = document.createRange();
        if (spec.edge === 'end' && remaining > 0) {
            range.setStart(target, remaining - 1);
            range.setEnd(target, remaining);
        } else {
            const at = remaining < target.data.length ? remaining : Math.max(0, target.data.length - 1);
            range.setStart(target, at);
            range.setEnd(target, Math.min(at + 1, target.data.length));
        }
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) throw new Error('the caret target has no box');
        const x = spec.edge === 'end' && remaining > 0 ? rect.right - 1 : rect.left + 1;
        return { x, y: rect.top + rect.height / 2 };
    }, { offset, edge });
}

/**
 * Let the page finish the work a pointer just started.
 *
 * The accepted specs use the page's own inspect control for this: a round trip through the host is what lets a pending
 * `selectionchange` land before the case drives the next gesture.
 */
async function settle(page: import('@playwright/test').Page): Promise<void> {
    await clickCommand(page, 'inspect', 'inspect');
}

/** Put the caret where a person clicks it, which is also what gives this editor its owned selection. */
async function clickCaret(page: import('@playwright/test').Page, offset: number): Promise<void> {
    const point = await caretPoint(page, offset);
    await page.mouse.click(point.x, point.y);
    await settle(page);
}

/** Drag a range the way a pointer makes one, forward from `from` to `to`. */
async function dragRange(page: import('@playwright/test').Page, from: number, to: number): Promise<void> {
    const start = await caretPoint(page, from, 'start');
    const end = await caretPoint(page, to, 'end');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    await settle(page);
}

/**
 * The browser's own selection, described without the bridge.
 *
 * Supplementary evidence only: the canonical proof is the exported document. This is here because the directive asks
 * caret, selection *and affinity* to be restored, and direction is a property of the browser's range that the exported
 * DJSON cannot show.
 */
async function nativeSelection(page: import('@playwright/test').Page): Promise<{
    present: boolean;
    collapsed: boolean;
    runsBackward: boolean;
    text: string;
    anchorOffset: number;
    focusOffset: number;
}> {
    return page.evaluate(() => {
        const root = document.querySelector('#we-playground-stage div.we-flow');
        const selection = document.getSelection();
        if (selection === null || selection.anchorNode === null || selection.focusNode === null) {
            return { present: false, collapsed: true, runsBackward: false, text: '', anchorOffset: -1, focusOffset: -1 };
        }
        const inside = root !== null && root.contains(selection.anchorNode) && root.contains(selection.focusNode);
        let runsBackward = false;
        if (!selection.isCollapsed) {
            const range = document.createRange();
            range.setStart(selection.focusNode, selection.focusOffset);
            range.setEnd(selection.anchorNode, selection.anchorOffset);
            runsBackward = range.startContainer === selection.focusNode
                && range.startOffset === selection.focusOffset;
        }
        return {
            present: inside,
            collapsed: selection.isCollapsed,
            runsBackward,
            text: selection.toString(),
            // The fixtures in this spec are single-paragraph, so the projection carries one text node and these offsets
            // are the caret's offset in the paragraph itself. A projection with several runs would need the offset map
            // rather than a raw offset, which is what the session's own selection report is for.
            anchorOffset: selection.anchorOffset,
            focusOffset: selection.focusOffset,
        };
    });
}

// ==========================================================================================
// Group 1 - the two affordances, and the group structure behind them
// ==========================================================================================

test.describe('WE-M1.5-C Undo and Redo in Chromium', () => {
    test.beforeEach(async ({ page }) => {
        await openPlayground(page);
    });

    // ------------------------------------------------------------------ WP4 case 1
    test('the toolbar Undo and Redo controls restore the document', async ({ page }) => {
        await openDocument(page, singleParagraph('plain'));
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe('true');
        // Nothing has been edited yet, so the session's availability read disables both controls before a person can
        // press either one.
        expect(await buttonState(page)).toEqual({ undo: false, redo: false });

        await clickCaret(page, 0);
        await page.keyboard.type('xy');
        expect(texts(await exportedDocument(page))).toEqual(['xyplain']);
        expect(await buttonState(page)).toEqual({ undo: true, redo: false });

        const undone = await pressHistory(page, UNDO_BUTTON);
        expect(undone, JSON.stringify(undone)).toMatchObject({
            ok: true, direction: 'undo', status: 'restored', canonicalAdvanced: true,
        });
        expect(texts(await exportedDocument(page))).toEqual(['plain']);
        expect(await buttonState(page)).toEqual({ undo: false, redo: true });

        const redone = await pressHistory(page, REDO_BUTTON);
        expect(redone, JSON.stringify(redone)).toMatchObject({
            ok: true, direction: 'redo', status: 'restored', canonicalAdvanced: true,
        });
        expect(texts(await exportedDocument(page))).toEqual(['xyplain']);
        expect(await buttonState(page)).toEqual({ undo: true, redo: false });
    });

    // ------------------------------------------------------------------ WP4 case 2
    test('the keyboard shortcuts restore the document, in both directions', async ({ page }) => {
        await openDocument(page, singleParagraph('plain'));
        await clickCaret(page, 0);
        await page.keyboard.type('xy');
        expect(texts(await exportedDocument(page))).toEqual(['xyplain']);

        // Focus is still inside the projection, which is what makes this keystroke the owning editor's.
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['plain']);

        await page.keyboard.press('Control+Shift+z');
        expect(texts(await exportedDocument(page))).toEqual(['xyplain']);

        const editing = await editingReport(page);
        expect(counterAt(editing, 'historyIntents'), JSON.stringify(editing)).toBe(2);
    });

    // ------------------------------------------------------------------ WP4 case 3
    test('continuous typing is one undo group', async ({ page }) => {
        await openDocument(page, singleParagraph('plain'));
        await clickCaret(page, 0);
        await page.keyboard.type('abc');
        expect(texts(await exportedDocument(page))).toEqual(['abcplain']);

        // One keystroke removes all three characters: the run coalesced into a single group, so one restoration
        // returns the whole run rather than one character at a time.
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['plain']);
    });

    // ------------------------------------------------------------------ WP4 case 4
    test('a caret movement separates undo groups', async ({ page }) => {
        await openDocument(page, singleParagraph('plain'));
        await clickCaret(page, 0);
        await page.keyboard.type('ab');
        // The pointer moves the caret somewhere else, which is a boundary: the run the user was in the middle of ends
        // here, and the next keystroke opens a new group.
        await clickCaret(page, 0);
        await page.keyboard.type('c');
        expect(texts(await exportedDocument(page))).toEqual(['cabplain']);

        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['abplain']);
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['plain']);

        await page.keyboard.press('Control+Shift+z');
        expect(texts(await exportedDocument(page))).toEqual(['abplain']);
        await page.keyboard.press('Control+Shift+z');
        expect(texts(await exportedDocument(page))).toEqual(['cabplain']);
    });
    // ==========================================================================================
    // Group 2 - the operations a person actually undoes
    // ==========================================================================================

    // ------------------------------------------------------------------ WP4 case 5
    test('a formatting command is restored', async ({ page }) => {
        await openDocument(page, singleParagraph('alpha'));
        await dragRange(page, 0, 3);
        expect(await nativeSelection(page)).toMatchObject({ present: true, collapsed: false, text: 'alp' });

        // A real pointer press, which is what moves focus into the button and discards the native selection.
        const before = await reportText(page);
        await page.locator('[data-role="playground-format"][data-argument="bold"]').first().click();
        await awaitKind(page, before, 'format');
        expect(markKinds(await exportedDocument(page))).toEqual(['bold']);

        // Back inside the editor, so the shortcut belongs to this session rather than to the button that has focus.
        await clickCaret(page, 0);
        await page.keyboard.press('Control+z');
        expect(markKinds(await exportedDocument(page))).toEqual([]);
        expect(texts(await exportedDocument(page))).toEqual(['alpha']);

        await page.keyboard.press('Control+Shift+z');
        expect(markKinds(await exportedDocument(page))).toEqual(['bold']);
    });

    // ------------------------------------------------------------------ WP4 case 6
    test('a paragraph split and a paragraph merge are both restored', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await clickCaret(page, 1);
        await page.keyboard.press('Enter');
        expect(texts(await exportedDocument(page))).toEqual(['a', 'bc']);

        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['abc']);
        await page.keyboard.press('Control+Shift+z');
        expect(texts(await exportedDocument(page))).toEqual(['a', 'bc']);

        // The merge: a caret at the start of the second paragraph and Backspace across the boundary.
        await clickCaret(page, 1);
        await page.keyboard.press('Backspace');
        expect(texts(await exportedDocument(page))).toEqual(['abc']);

        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['a', 'bc']);
    });

    // ------------------------------------------------------------------ WP4 case 7
    test('a cut and a paste are both restored', async ({ page }) => {
        await openDocument(page, singleParagraph('alpha'));
        await dragRange(page, 0, 2);
        // The range the pointer actually made, read from the browser's own Selection. This is the point of the drag
        // rather than an afterthought: a deletion is only evidence about a restoration if the range it consumed is
        // known.
        expect(await nativeSelection(page)).toMatchObject({ present: true, collapsed: false, text: 'al' });
        await page.keyboard.press('Delete');
        expect(texts(await exportedDocument(page))).toEqual(['pha']);

        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['alpha']);

        // A paste event cannot be produced by ordinary interaction with a headless browser, so it is dispatched
        // directly with a plain-text payload; the HTML channel is deliberately left empty (directive 8.4).
        const pasted = await page.evaluate(() => {
            const transfer = new DataTransfer();
            transfer.setData('text/plain', 'ZZ');
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            return !target.dispatchEvent(new ClipboardEvent('paste', {
                clipboardData: transfer, bubbles: true, cancelable: true,
            }));
        });
        expect(pasted, 'the paste event is owned and cancelled').toBe(true);
        expect(texts(await exportedDocument(page)).join('')).toContain('ZZ');

        await clickCaret(page, 0);
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page)).join('')).not.toContain('ZZ');
    });

    // ------------------------------------------------------------------ WP4 case 8
    test('a new edit invalidates the redo branch', async ({ page }) => {
        await openDocument(page, singleParagraph('plain'));
        await clickCaret(page, 0);
        await page.keyboard.type('ab');
        await page.keyboard.press('Control+z');
        expect(await buttonState(page)).toEqual({ undo: false, redo: true });

        // A fresh edit after the undo: the redo branch is the future this session abandoned, so it is retired and the
        // Redo control stops offering it.
        await page.keyboard.type('c');
        expect(texts(await exportedDocument(page))).toEqual(['cplain']);
        expect(await buttonState(page)).toEqual({ undo: true, redo: false });

        // The disabled state is only half the claim. A disabled button answers nothing at all - the browser swallows the
        // press - so the shortcut aimed at the same editor is what shows the refusal behind that state: the session is
        // asked, it declines, and nothing about the document moves.
        await expect(page.locator(REDO_BUTTON)).toBeDisabled();
        const before = await editingReport(page);
        await clickCaret(page, 0);
        await page.keyboard.press('Control+Shift+z');
        const after = await editingReport(page);
        expect(counterAt(after, 'historyIntents'), JSON.stringify(after))
            .toBe(counterAt(before, 'historyIntents') + 1);
        expect(counterAt(after, 'refused'), JSON.stringify(after))
            .toBe(counterAt(before, 'refused') + 1);
        expect(texts(await exportedDocument(page))).toEqual(['cplain']);
    });

    // ------------------------------------------------------------------ WP4 case 9
    test('a restoration puts the caret, the selection and its direction back', async ({ page }) => {
        await openDocument(page, singleParagraph('alpha'));
        // A backward drag, so the focus node sits before the anchor. Direction is a property of the browser's own range
        // that the exported DJSON cannot show, and the directive asks for it to come back rather than for the extent
        // alone to be right.
        const near = await caretPoint(page, 3, 'end');
        const far = await caretPoint(page, 0, 'start');
        await page.mouse.move(near.x, near.y);
        await page.mouse.down();
        await page.mouse.move(far.x, far.y);
        await page.mouse.up();
        await settle(page);
        expect(await nativeSelection(page)).toMatchObject({
            present: true, collapsed: false, runsBackward: true, text: 'alp', anchorOffset: 3, focusOffset: 0,
        });

        // A real press on the formatting control over that selection: the button takes focus, and the browser takes the
        // selection away with it, so what follows is a restoration of a selection that no longer exists on the page.
        const before = await reportText(page);
        await page.locator('[data-role="playground-format"][data-argument="bold"]').first().click();
        await awaitKind(page, before, 'format');
        expect(markKinds(await exportedDocument(page))).toEqual(['bold']);

        const undone = await pressHistory(page, UNDO_BUTTON);
        expect(undone, JSON.stringify(undone)).toMatchObject({
            ok: true, direction: 'undo', status: 'restored', canonicalAdvanced: true, selectionStatus: 'restored',
        });
        expect(markKinds(await exportedDocument(page))).toEqual([]);
        expect(await nativeSelection(page)).toMatchObject({
            present: true, collapsed: false, runsBackward: true, text: 'alp', anchorOffset: 3, focusOffset: 0,
        });

        // The caret half of the same requirement: a collapsed selection comes back where the person was, not at the
        // beginning of the paragraph.
        await clickCaret(page, 2);
        await page.keyboard.type('q');
        expect(texts(await exportedDocument(page))).toEqual(['alqpha']);
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['alpha']);
        expect(await nativeSelection(page)).toMatchObject({
            present: true, collapsed: true, anchorOffset: 2, focusOffset: 2,
        });
    });
    // ==========================================================================================
    // Group 3 - availability, authorization and event ownership
    // ==========================================================================================

    // ------------------------------------------------------------------ WP4 case 10
    test('the controls are disabled exactly when the session would refuse', async ({ page }) => {
        await openDocument(page, singleParagraph('plain'));
        // No entry: nothing to restore in either direction.
        expect(await buttonState(page)).toEqual({ undo: false, redo: false });
        await expect(page.locator(UNDO_BUTTON)).toBeDisabled();
        await expect(page.locator(REDO_BUTTON)).toBeDisabled();

        await clickCaret(page, 0);
        await page.keyboard.type('q');
        // One entry behind the user and none ahead: Undo offered, Redo not.
        expect(await buttonState(page)).toEqual({ undo: true, redo: false });
        await expect(page.locator(REDO_BUTTON)).toBeDisabled();

        await page.keyboard.press('Control+z');
        // The mirror image once the group has been undone.
        expect(await buttonState(page)).toEqual({ undo: false, redo: true });
        await expect(page.locator(UNDO_BUTTON)).toBeDisabled();

        // Editing off is an authorization change, not an empty history: the entry is still there and the control is
        // still not offered, because the session would refuse the restoration rather than perform it.
        expect(unwrap(await clickCommand(page, 'editOff', 'outcome'), 'outcome')).toMatchObject({ ok: true });
        expect(await buttonState(page)).toEqual({ undo: false, redo: false });
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe(null);

        expect(unwrap(await clickCommand(page, 'editOn', 'outcome'), 'outcome')).toMatchObject({ ok: true });
        expect(await buttonState(page)).toEqual({ undo: false, redo: true });
    });

    // ------------------------------------------------------------------ WP4 case 11
    test('a document replacement resets the history', async ({ page }) => {
        await openDocument(page, singleParagraph('first'));
        await clickCaret(page, 0);
        await page.keyboard.type('x');
        expect(texts(await exportedDocument(page))).toEqual(['xfirst']);
        expect(await buttonState(page)).toEqual({ undo: true, redo: false });

        // The replacement establishes a new document, so both branches are emptied rather than carried over.
        await supplyDocument(page, singleParagraph('second'));
        expect(unwrap(await clickCommand(page, 'openSupplied', 'outcome'), 'outcome')).toMatchObject({ ok: true });
        expect(texts(await exportedDocument(page))).toEqual(['second']);
        expect(await buttonState(page)).toEqual({ undo: false, redo: false });

        // The reset is proved behaviourally as well as by the control state: the first undo after the replacement can
        // only reach the state the replacement document was opened in, never the document it replaced.
        await clickCaret(page, 0);
        await page.keyboard.type('y');
        expect(texts(await exportedDocument(page))).toEqual(['ysecond']);
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['second']);
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['second']);
        expect(await buttonState(page)).toEqual({ undo: false, redo: true });
    });

    // ------------------------------------------------------------------ WP4 case 12
    test('a history shortcut outside the owning editor is left alone', async ({ page }) => {
        await openDocument(page, singleParagraph('plain'));
        await clickCaret(page, 0);
        await page.keyboard.type('xy');
        expect(texts(await exportedDocument(page))).toEqual(['xyplain']);

        const before = await editingReport(page);
        // A real press on a toolbar control moves Chromium's focus onto that control, which is the state a person is
        // in the moment they have just clicked something in the page rather than inside the document. WE-M1.5-C WP1
        // is explicit that the shortcut still belongs to the rest of the page: this layer does not cancel the event,
        // does not run a restoration, and records only that the event was not its own.
        await page.locator('[data-role="playground-state-chip"]').first().click().catch(() => undefined);
        // The envelope the press must produce is waited for from the state *before* the press, exactly as `pressHistory`
        // and the two real formatting presses above do it. Reading the slot after the click instead would let the press's
        // own envelope be mistaken for the starting state, which is a race in the wait rather than a property of the
        // page: the publication can land in the same tick the click returns.
        const beforePress = await reportText(page);
        await page.locator(UNDO_BUTTON).first().click();
        await awaitKind(page, beforePress, 'history');
        expect(texts(await exportedDocument(page))).toEqual(['plain']);

        // Now with focus on a control that carries no command of its own, so the keystroke has nothing to do with
        // editing at all.
        await page.locator('[data-role="playground-devtools-toggle"]').first().click();
        const historyKeys = counterAt(await editingReport(page), 'historyIntents');
        await page.keyboard.press('Control+z');
        await page.keyboard.press('Control+Shift+z');
        await page.keyboard.press('Control+y');

        const after = await editingReport(page);
        expect(counterAt(after, 'historyIntents'), JSON.stringify(after)).toBe(historyKeys);
        expect(counterAt(after, 'ownershipRefusals'), JSON.stringify(after))
            .toBeGreaterThanOrEqual(counterAt(before, 'ownershipRefusals') + 3);
        expect(texts(await exportedDocument(page))).toEqual(['plain']);
    });

    // ------------------------------------------------------------------ WP4 case 13
    test('a duplicate history event does not run the intent twice', async ({ page }) => {
        await openDocument(page, singleParagraph('plain'));
        await clickCaret(page, 0);
        await page.keyboard.type('abcd');
        expect(texts(await exportedDocument(page))).toEqual(['abcdplain']);

        const before = await editingReport(page);
        // One real keystroke, then the pair a browser would have produced for the same gesture. A real key produces
        // exactly one pair, so the duplicate is dispatched directly: this is the case that shows the second pair is
        // suppressed rather than becoming a second restoration.
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['plain']);

        const duplicated = await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            const before = target.dispatchEvent(new InputEvent('beforeinput', {
                inputType: 'historyUndo', bubbles: true, cancelable: true,
            }));
            const after = target.dispatchEvent(new InputEvent('input', {
                inputType: 'historyUndo', bubbles: true, cancelable: false,
            }));
            return { before, after };
        });
        // The `beforeinput` is cancelled, because a history gesture never reaches the browser's own document history.
        // The `input` is not cancelable under the Input Events specification, so it reports as uncancelled; what it did
        // was be recognised as the follow-on pair of a gesture already dispatched and suppressed, which is the half the
        // counters below show rather than the return value.
        expect(duplicated, 'the duplicate beforeinput is cancelled').toEqual({ before: false, after: true });

        const afterReport = await editingReport(page);
        expect(counterAt(afterReport, 'historyIntents'), JSON.stringify(afterReport))
            .toBe(counterAt(before, 'historyIntents') + 1);
        expect(counterAt(afterReport, 'duplicatesSuppressed'), JSON.stringify(afterReport))
            .toBeGreaterThanOrEqual(counterAt(before, 'duplicatesSuppressed') + 1);
        // The document moved exactly once: a second restoration would have gone past the beginning of the history and
        // reported a refusal, and a second restoration that succeeded would have moved the text again.
        expect(texts(await exportedDocument(page))).toEqual(['plain']);
        expect(counterAt(afterReport, 'restored'), JSON.stringify(afterReport))
            .toBe(counterAt(before, 'restored') + 1);
    });
    // ==========================================================================================
    // Group 4 - the states a control must never offer a restoration for
    // ==========================================================================================

    // ------------------------------------------------------------------ WP4 case 14
    test('Undo and Redo stay refused while a composition is in flight', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await clickCaret(page, 1);

        // Composition events cannot be produced by ordinary interaction with a headless browser, so they are dispatched
        // directly; every other case in this file comes from a real pointer or a real key. The caret this session owns
        // is what makes this a composition it serves rather than one it declines.
        await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true }));
            target.dispatchEvent(new CompositionEvent('compositionupdate', { data: '\uAC03', bubbles: true }));
        });
        // The composition this layer serves, read from its own report. The page publishes one envelope at a time, so
        // this is the single read the case takes before the keystrokes: a second identical read would be indistinguishable
        // from the first and the wait for a new envelope could never resolve.
        const before = await editingReport(page);
        expect(before, JSON.stringify(before)).toMatchObject({ compositionActive: true, compositionStarts: 1 });

        await page.keyboard.press('Control+z');
        await page.keyboard.press('Control+Shift+z');
        await page.keyboard.press('Control+y');

        const during = await editingReport(page);
        // A composition is the one moment the browser is writing into the projection, so a restoration is refused until
        // it commits. The keystrokes are suppressed rather than routed, and nothing about the document moved.
        expect(counterAt(during, 'historyIntents'), JSON.stringify(during))
            .toBe(counterAt(before, 'historyIntents'));
        expect(counterAt(during, 'compositionKeysSuppressed'), JSON.stringify(during))
            .toBeGreaterThanOrEqual(counterAt(before, 'compositionKeysSuppressed') + 3);
        expect(during.compositionActive, JSON.stringify(during)).toBe(true);
        expect(texts(await exportedDocument(page))).toEqual(['abc']);
        expect(await buttonState(page)).toEqual({ undo: false, redo: false });

        // The commit itself, and only then does the restoration become available.
        await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            target.dispatchEvent(new CompositionEvent('compositionend', { data: '\uAC03', bubbles: true }));
        });
        expect(texts(await exportedDocument(page))).toEqual(['a\uAC03bc']);
        expect(await buttonState(page)).toEqual({ undo: true, redo: false });

        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['abc']);
    });

    // ------------------------------------------------------------------ WP4 case 15
    test('a projection fault and a history fault both withdraw the restoration', async ({ page }) => {
        // Neither state can be produced by interacting with the page: a projection this layer cannot present needs a
        // presentation boundary that fails, and a history this layer cannot extend needs a recording seam that refuses.
        // Both are therefore injected into an independent session staged on the live page, which is the same technique
        // the accepted boundary spec uses for the states a browser will not produce on its own.
        const suspended = await page.evaluate(async () => {
            const seen = (pattern: RegExp) => performance.getEntriesByType('resource').map((e) => e.name)
                .find((name) => pattern.test(name)) ?? '';
            const browserModule = await import(seen(/\/js\/browser\/index[^/]*\.mjs$/));
            const engine = await import(seen(/\/js\/engine\/index[^/]*\.mjs$/));

            const container = document.createElement('div');
            container.id = 'we-m15c-suspend-stage';
            container.style.position = 'fixed';
            container.style.left = '16px';
            container.style.bottom = '16px';
            container.style.zIndex = '2147483000';
            document.body.appendChild(container);

            // The presentation boundary is the thing that fails, and it is the thing the host can put back: one flag
            // decides whether it throws, so the same session can be shown editing, then shown suspended, then shown
            // recovered. The flag is closed over rather than published on `window`, so nothing outside this case can
            // observe or depend on it.
            let failPaint = false;
            const session = new browserModule.EditorSession(engine, null, null);
            session.initialize();
            session.setProjectionPainter((root: HTMLElement | null) => {
                if (root !== null) {
                    if (failPaint) throw new Error('the injected painter refused');
                    container.replaceChildren(root);
                }
            });
            session.setEditing(true);
            const opened = session.open(JSON.stringify({
                schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
                sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: 'suspend text' }] }] }],
            }));
            if (!opened.ok || opened.render === null || opened.render.root === null) {
                throw new Error('the suspended session must open its document');
            }
            container.replaceChildren(opened.render.root);
            session.attachSelection(document);
            session.attachEditing(document);

            const run = container.querySelector('.we-run');
            if (run === null || run.firstChild === null) throw new Error('the projection must contain a text run');
            document.getSelection()!.setBaseAndExtent(run.firstChild, 0, run.firstChild, 0);
            // The caret the session owns arrives through the browser's own `selectionchange`, which Chromium delivers
            // after the task that set it, and the session's read of it is generation-qualified. It is therefore waited
            // for rather than assumed - the same wait the accepted boundary spec makes before reading a staged caret.
            let selection: { anchor: { container: unknown; offset: number } } | null = null;
            for (let attempt = 0; attempt < 100 && selection === null; attempt += 1) {
                await new Promise((tick) => window.setTimeout(tick, 10));
                selection = session.currentSelection();
            }
            if (selection === null) throw new Error('the suspended session must own a caret');

            // The edit that opens the fault: the canonical result applies and the presentation boundary fails, which is
            // exactly the moment directive §3.3 has the session enter the safe non-editable state. The session is still
            // editable when the keystroke is made, which is what makes this a projection fault rather than a refusal.
            failPaint = true;
            const typed = session.transact({
                commands: [{ kind: 'insertText', container: selection.anchor.container, offset: selection.anchor.offset,
                    affinity: 'downstream', text: 'q' }],
                gesture: 'type',
                selection,
                origin: 'intent',
            });

            const whileSuspended = {
                typedOk: typed.ok,
                projectionFailed: typed.projectionFailed,
                suspended: session.isEditingSuspended(),
                availability: session.historyAvailability(),
                undo: session.undo(),
                editable: container.querySelectorAll('[contenteditable]').length,
            };

            // A recovery attempt that fails must leave the session exactly where it was: still suspended, still not
            // editable on screen, and still refusing a restoration rather than performing one.
            const refusedRecovery = session.setEditing(true);
            const stillSuspended = {
                suspended: session.isEditingSuspended(),
                editable: container.querySelectorAll('[contenteditable]').length,
                undo: session.undo(),
            };

            // The way back: the presentation boundary works again, and the host re-authorises its own editing surface.
            failPaint = false;
            const recovered = session.setEditing(true);
            const afterRecovery = {
                recovered,
                suspended: session.isEditingSuspended(),
                availability: session.historyAvailability(),
                editable: container.querySelectorAll('[contenteditable]').length,
            };

            const undone = session.undo();
            const redone = session.redo();
            container.remove();
            return { whileSuspended, refusedRecovery, stillSuspended, afterRecovery, undone, redone };
        });

        // The canonical result stands and the history recorded the group, but the session is suspended, so it would
        // refuse a restoration rather than perform one - and the control follows that answer rather than the group count.
        expect(suspended.whileSuspended.typedOk).toBe(true);
        expect(suspended.whileSuspended.projectionFailed).toBe(true);
        expect(suspended.whileSuspended.suspended).toBe(true);
        expect(suspended.whileSuspended.availability.undoGroups).toBeGreaterThan(0);
        expect(suspended.whileSuspended.availability.authorized).toBe(false);
        expect(suspended.whileSuspended.availability.undo).toBe(false);
        expect(suspended.whileSuspended.availability.redo).toBe(false);
        expect(suspended.whileSuspended.undo).toMatchObject({
            ok: false, status: 'refused', code: 'projectionFailed', canonicalAdvanced: false,
        });
        expect(suspended.whileSuspended.editable).toBe(0);

        expect(suspended.refusedRecovery).toBe(false);
        expect(suspended.stillSuspended.suspended).toBe(true);
        expect(suspended.stillSuspended.editable).toBe(0);
        expect(suspended.stillSuspended.undo).toMatchObject({
            ok: false, status: 'refused', code: 'projectionFailed', canonicalAdvanced: false,
        });

        expect(suspended.afterRecovery.recovered).toBe(true);
        expect(suspended.afterRecovery.suspended).toBe(false);
        expect(suspended.afterRecovery.editable).toBe(1);
        expect(suspended.afterRecovery.availability.authorized).toBe(true);
        expect(suspended.afterRecovery.availability.undo).toBe(true);
        expect(suspended.undone).toMatchObject({ ok: true, status: 'restored', canonicalAdvanced: true });
        // And the branch the restoration came back from is still there, so the recovery did not retire it.
        expect(suspended.redone).toMatchObject({ ok: true, status: 'restored', canonicalAdvanced: true });

        // The history-fault half: a recording seam that refuses. The document still moved, so the session keeps editing,
        // but it will not present an undo history it cannot account for, and neither control offers one.
        const faulted = await page.evaluate(async () => {
            const seen = (pattern: RegExp) => performance.getEntriesByType('resource').map((e) => e.name)
                .find((name) => pattern.test(name)) ?? '';
            const browserModule = await import(seen(/\/js\/browser\/index[^/]*\.mjs$/));
            const engine = await import(seen(/\/js\/engine\/index[^/]*\.mjs$/));

            // The recording seam is the only thing that can break a history chain, so it is what this case injects. `createHistory`
            // hands back a result record with the history inside it, so the seam is the history itself rather than the record
            // around it. Every other history method is delegated to the real history, bound to it, so the fault is the one
            // thing that differs from an ordinary session rather than a wholesale fake.
            const faultingEngine = {
                ...engine,
                createHistory: (options: unknown) => {
                    const opened = engine.createHistory(options);
                    const real = opened.history as Record<string, unknown>;
                    return {
                        ...opened,
                        history: new Proxy(real, {
                            get: (target: Record<string, unknown>, property: string) => property === 'recordTransaction'
                                ? () => { throw new Error('the injected history seam refused'); }
                                : (() => {
                                    const value = Reflect.get(target, property);
                                    return typeof value === 'function' ? value.bind(target) : value;
                                })(),
                        }),
                    };
                },
            };

            const container = document.createElement('div');
            container.id = 'we-m15c-fault-stage';
            document.body.appendChild(container);
            const session = new browserModule.EditorSession(faultingEngine, null, null);
            session.initialize();
            session.setProjectionPainter((root: HTMLElement | null) => {
                if (root !== null) container.replaceChildren(root);
            });
            session.setEditing(true);
            const opened = session.open(JSON.stringify({
                schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
                sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: 'fault text' }] }] }],
            }));
            if (!opened.ok) throw new Error('the faulted session must open its document');
            container.replaceChildren(opened.render.root);
            session.attachSelection(document);
            session.attachEditing(document);

            const run = container.querySelector('.we-run');
            if (run === null || run.firstChild === null) throw new Error('the projection must contain a text run');
            document.getSelection()!.setBaseAndExtent(run.firstChild, 0, run.firstChild, 0);
            // The caret is waited for rather than assumed: the session captures it from the `selectionchange` Chromium
            // fires after the task that set it, and its read is generation-qualified.
            let selection: { anchor: { container: unknown; offset: number } } | null = null;
            for (let attempt = 0; attempt < 100 && selection === null; attempt += 1) {
                await new Promise((tick) => window.setTimeout(tick, 10));
                selection = session.currentSelection();
            }
            if (selection === null) throw new Error('the faulted session must own a caret');
            const typed = session.transact({
                commands: [{ kind: 'insertText', container: selection.anchor.container, offset: selection.anchor.offset,
                    affinity: 'downstream', text: 'q' }],
                gesture: 'type',
                selection,
                origin: 'intent',
            });
            const answer = {
                typedOk: typed.ok,
                recorded: typed.history.recorded,
                historyReason: typed.history.reason,
                availability: session.historyAvailability(),
                undo: session.undo(),
                redo: session.redo(),
            };
            container.remove();
            return answer;
        });

        expect(faulted.typedOk).toBe(true);
        expect(faulted.recorded, JSON.stringify(faulted)).toBe(false);
        expect(faulted.historyReason).toBe('history.recordingFault');
        expect(faulted.availability.historyAvailable).toBe(false);
        expect(faulted.availability.undo).toBe(false);
        expect(faulted.availability.redo).toBe(false);
        expect(faulted.availability.reason).toContain('could not extend its history');
        expect(faulted.undo).toMatchObject({ ok: false, status: 'unavailable', code: 'historyUnavailable' });
        expect(faulted.redo).toMatchObject({ ok: false, status: 'unavailable', code: 'historyUnavailable' });
    });

    // ------------------------------------------------------------------ WP4 case 16
    test('two sessions keep independent histories', async ({ page }) => {
        await openDocument(page, singleParagraph('page text'));
        await clickCaret(page, 0);
        await page.keyboard.type('A');
        expect(texts(await exportedDocument(page))).toEqual(['Apage text']);

        // A second, independent session staged on the same live page. It is the condition the ownership gate has to
        // survive in a real tab: two editors attached to one document, each with its own history.
        const second = await page.evaluate(async () => {
            const seen = (pattern: RegExp) => performance.getEntriesByType('resource').map((e) => e.name)
                .find((name) => pattern.test(name)) ?? '';
            const browserModule = await import(seen(/\/js\/browser\/index[^/]*\.mjs$/));
            const engine = await import(seen(/\/js\/engine\/index[^/]*\.mjs$/));

            const container = document.createElement('div');
            container.id = 'we-m15c-second-stage';
            container.style.position = 'fixed';
            container.style.left = '16px';
            container.style.bottom = '16px';
            container.style.zIndex = '2147483000';
            document.body.appendChild(container);

            const session = new browserModule.EditorSession(engine, null, null);
            session.initialize();
            session.setProjectionPainter((root: HTMLElement | null) => {
                if (root !== null) container.replaceChildren(root);
            });
            session.setEditing(true);
            const opened = session.open(JSON.stringify({
                schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
                sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: 'other text' }] }] }],
            }));
            if (!opened.ok) throw new Error('the second session must open its document');
            container.replaceChildren(opened.render.root);
            session.attachSelection(document);
            session.attachEditing(document);

            const run = container.querySelector('.we-run');
            if (run === null || run.firstChild === null) throw new Error('the second projection must hold a text run');
            document.getSelection()!.setBaseAndExtent(run.firstChild, 0, run.firstChild, 0);
            // The caret is waited for rather than assumed: the session captures it from the `selectionchange` Chromium
            // fires after the task that set it, and its read is generation-qualified.
            let selection: { anchor: { container: unknown; offset: number } } | null = null;
            for (let attempt = 0; attempt < 100 && selection === null; attempt += 1) {
                await new Promise((tick) => window.setTimeout(tick, 10));
                selection = session.currentSelection();
            }
            if (selection === null) throw new Error('the second session must own a caret');
            const typed = session.transact({
                commands: [{ kind: 'insertText', container: selection.anchor.container, offset: selection.anchor.offset,
                    affinity: 'downstream', text: 'B' }],
                gesture: 'type',
                selection,
                origin: 'intent',
            });
            if (!typed.ok) throw new Error('the second session must accept its edit');

            const answer = {
                before: session.exportCanonical().text,
                availability: session.historyAvailability(),
                undone: session.undo(),
                after: session.exportCanonical().text,
            };
            container.remove();
            return answer;
        });

        expect(second.before).toContain('Bother text');
        expect(second.availability).toMatchObject({ undo: true, redo: false });
        expect(second.undone).toMatchObject({ ok: true, status: 'restored' });
        expect(second.after).toContain('other text');
        expect(second.after).not.toContain('Bother');

        // The page's own document is exactly what the page's own session left it, and its Undo control is still offered:
        // the other session's restoration moved nothing here.
        expect(texts(await exportedDocument(page))).toEqual(['Apage text']);
        expect(await buttonState(page)).toEqual({ undo: true, redo: false });

        // And the other way round: the page's own undo cannot reach into the staged session's history either.
        await clickCaret(page, 0);
        await page.keyboard.press('Control+z');
        expect(texts(await exportedDocument(page))).toEqual(['page text']);
        expect(await buttonState(page)).toEqual({ undo: false, redo: true });
    });
});
