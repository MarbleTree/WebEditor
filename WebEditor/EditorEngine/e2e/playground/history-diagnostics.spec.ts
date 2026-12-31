// WE-M1.5-D (WP3): real-Chromium verification of the published history state.
//
// V-D-01 asks for the availability states to be reported *distinctly from the page's own published state*, and V-D-02
// asks that the history diagnostics be bounded by the reviewed allowances and be unable to become a history of their
// own. Both are therefore proved against the envelope the served page writes into its own report element when a person
// clicks the "History state" control - the same gated command path the Undo and Redo controls use, and the same
// fingerprinted Playground the accepted WE-M1.5-C suite drives.
//
// Nothing here reads a stack, a counter or a length kept by the host: every figure is one the session published, and
// the canonical claim is still the exported document. What this suite adds over the accepted history suite is the
// retention accounting, which is why the allowances themselves are asserted beside the figures they bound.
//
// Where a state cannot be produced by a page control at all, the case says so. A severed chain needs a history seam
// that refuses, which is the accepted injected-module workflow in `history.spec.ts` rather than a second copy here;
// the page's own half of "disposed" is the post-detach contract, because a detached Playground releases its host and
// refuses rather than resurrecting it.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

const REPORT = '[data-role="playground-report"]';
const STATUS_VALUE = '[data-role="playground-status-value"]';
const UNDO_BUTTON = '[data-role="playground-history"][data-command="undo"]';
const REDO_BUTTON = '[data-role="playground-history"][data-command="redo"]';
const STAGE = '#we-playground-stage div.we-flow';

// The reviewed allowances (WP2). These are the defaults, and this suite is not permitted to change them; reading them
// back from the page is what lets the bounds below be stated as the reviewed figures rather than as numbers this file
// invented.
const MAX_HISTORY_UNDO_GROUPS = 50;
const MAX_HISTORY_RETAINED_NODES = 32_768;
const MAX_HISTORY_RETAINED_PAYLOAD_BYTES = 8 * 1024 * 1024;

async function reportText(page: import('@playwright/test').Page): Promise<string> {
    return (await page.locator(REPORT).first().textContent()) ?? '';
}

/**
 * How many times the page has rewritten its own report element.
 *
 * This is the part of the wait the accepted specs could get away without: a command that republishes an identical
 * envelope leaves the report text unchanged, so "the text changed" cannot prove a round trip completed. The observer
 * belongs to this spec, not to the product: nothing in the Playground counts mutations for its own sake, and the counter
 * is a single number rather than a log of envelopes.
 *
 * The count advances only when the published envelope actually differs, because the page writes the report as one string
 * and an unchanged string produces no DOM mutation at all. That is why the helpers below are arranged so two consecutive
 * commands never publish the same kind of envelope with the same content: a caret-only gesture is followed by the history
 * state (whose `pendingGroup` flag necessarily changed), and a keystroke is followed by the inspector (whose text
 * necessarily changed). Where a case needs to prove the *document* moved, it reads the exported document rather than
 * trusting an envelope arrival.
 */
async function armReport(page: import('@playwright/test').Page): Promise<void> {
    await page.evaluate((selector: string) => {
        if (document.querySelector(selector) === null) throw new Error('no report element to observe');
        const state = globalThis as { __weEnvelopes?: number; __weObserver?: MutationObserver };
        state.__weEnvelopes = 0;
        // Kept on the page as well as observing, so the observer itself is never collected mid-case. The body is
        // observed rather than the report element because a Blazor fragment update can replace that element outright:
        // the filter then accepts a record when its target is the live report element, a node inside it, or a node
        // that now contains it, which covers both a rewritten text node and a rebuilt element.
        state.__weObserver = new MutationObserver((records: MutationRecord[]) => {
            const report = document.querySelector(selector);
            if (report === null) return;
            for (const record of records) {
                const node = record.target;
                if (node === report || report.contains(node) || node.contains(report)) {
                    state.__weEnvelopes = (state.__weEnvelopes ?? 0) + 1;
                    break;
                }
            }
        });
        state.__weObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
    }, REPORT);
}

async function envelopeCount(page: import('@playwright/test').Page): Promise<number> {
    return page.evaluate(() => (globalThis as { __weEnvelopes?: number }).__weEnvelopes ?? 0);
}

/**
 * Wait for the page to publish a new envelope, and for that envelope to be the one the control produced.
 *
 * The envelope `kind` is part of the wait for the same reason the accepted history specs wait on it: while the panel
 * builds its colour and hyperlink selects it publishes a `palette` envelope of its own, which is never a response to a
 * control and must not be mistaken for one. The mutation count is part of it for the reason above.
 */
async function awaitKind(page: import('@playwright/test').Page, kind: string): Promise<string> {
    // The predicate waits for the report to hold an envelope of the kind the control produces. It does not require a
    // new mutation: the page writes the report as one string, so a command that republishes an identical envelope
    // writes nothing at all, and the text already on the page is that same answer. What makes the kind a sound
    // ordering signal rather than a stale one is that the helpers below never issue two commands in a row whose
    // envelopes would be identical - a caret-only gesture is read through the history state, whose `pendingGroup`
    // flag necessarily changed, and a keystroke is read through the inspector, whose text necessarily changed. The
    // mutation count is reported in the failure text because it distinguishes "the page never answered" from
    // "the page answered with the same bytes as before".
    await expect.poll(async () => {
        const text = await reportText(page);
        if (text === '') return 'the report element is empty (' + (await envelopeCount(page)) + ' mutations so far)';
        try {
            const value = JSON.parse(text) as { kind?: unknown };
            if (value.kind === kind) return kind;
            return 'published kind ' + JSON.stringify(value.kind) + ' | ' + text.slice(0, 120);
        } catch {
            return 'unparsable report | ' + text.slice(0, 120);
        }
    }, { timeout: 20_000 }).toBe(kind);
    return await reportText(page);
}

/**
 * Read the envelope the page published in answer to a gesture that was not a toolbar press - a keystroke, a paste, a
 * shortcut. The wait is the same kind-based one, for the same reasons.
 */
async function awaitEnvelope(page: import('@playwright/test').Page, kind: string):
    Promise<{ envelope: Record<string, unknown>; text: string }> {
    const text = await awaitKind(page, kind);
    const envelope = JSON.parse(text) as Record<string, unknown>;
    expect(envelope.kind, text).toBe(kind);
    return { envelope, text };
}

/**
 * Press one of the page's document or inspector controls.
 *
 * Issued programmatically for the same reason the accepted specs do it: a real click on one of these would move
 * Chromium's caret into the button. The history controls, where a real pointer is part of the claim, use `pressHistory`.
 */
async function clickCommand(page: import('@playwright/test').Page, command: string,
    kind: string, argument?: string): Promise<{ envelope: Record<string, unknown>; text: string }> {
    const selector = argument === undefined
        ? `[data-command="${command}"]`
        : `[data-command="${command}"][data-argument="${argument}"]`;
    await page.evaluate((target: string) => {
        const button = document.querySelector<HTMLElement>(target);
        if (button === null) throw new Error(`no ${target} command button`);
        // Dispatched rather than `button.click()`: the user agent suppresses the click event of a disabled control, and
        // a case that asks what the command path does when a press reaches it anyway (a stale render, a keyboard route)
        // has to get past that suppression. The event bubbles, which is how the page's own handler sees it.
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }, selector);
    return await awaitEnvelope(page, kind);
}

function unwrap(envelope: Record<string, unknown>, kind: string): Record<string, unknown> {
    return envelope[kind] as Record<string, unknown>;
}

/** The status strip the page renders from the host's own summary. */
async function status(page: import('@playwright/test').Page): Promise<Record<string, string>> {
    return page.evaluate((selector: string) => {
        const values: Record<string, string> = {};
        for (const cell of Array.from(document.querySelectorAll(selector))) {
            values[cell.getAttribute('data-field') ?? ''] = cell.textContent ?? '';
        }
        return values;
    }, STATUS_VALUE);
}

/**
 * The page's own published history state.
 *
 * The whole envelope text is kept alongside the record because V-D-02 is a claim about the size of what the page
 * publishes, not only about the fields inside it.
 */
async function historyState(page: import('@playwright/test').Page): Promise<{
    record: Record<string, unknown>;
    envelopeText: string;
}> {
    const published = await clickCommand(page, 'history-state', 'history-state');
    return { record: unwrap(published.envelope, 'historyState'), envelopeText: published.text };
}

function numberAt(record: Record<string, unknown>, field: string): number {
    return Number(record[field]);
}

/** The enabled state of the two history controls, as the browser sees it. */
async function buttonState(page: import('@playwright/test').Page): Promise<{ undo: boolean; redo: boolean }> {
    return page.evaluate((selectors: { undo: string; redo: string }) => {
        const undo = document.querySelector(selectors.undo);
        const redo = document.querySelector(selectors.redo);
        if (undo === null || redo === null) throw new Error('no history controls in the page');
        return { undo: !undo.hasAttribute('disabled'), redo: !redo.hasAttribute('disabled') };
    }, { undo: UNDO_BUTTON, redo: REDO_BUTTON });
}

/**
 * Press a history control with a real mouse pointer.
 *
 * Playwright's actionability checks stay on, so a control the session has disabled fails the case instead of being
 * clicked through - which is the same observable half of the availability claim the accepted suite makes.
 */
async function pressHistory(page: import('@playwright/test').Page, selector: string, timeoutMs = 20_000):
    Promise<Record<string, unknown> | null> {
    try {
        await page.locator(selector).first().click({ timeout: timeoutMs });
    } catch {
        // A disabled control is the expected answer where a case asks for it; the caller decides.
        return null;
    }
    const text = await awaitKind(page, 'history');
    const envelope = JSON.parse(text) as Record<string, unknown>;
    expect(envelope.kind, text).toBe('history');
    return envelope.history as Record<string, unknown>;
}

/**
 * Undo once, declining when the page has already disabled the control.
 *
 * The disabled state is the page's own answer, so a walk back through the branch stops where the page says it stops
 * rather than waiting out an unclickable control.
 */
async function undoWhileAvailable(page: import('@playwright/test').Page, limit: number): Promise<number> {
    let presses = 0;
    for (let guard = 0; guard < limit; guard += 1) {
        if (!(await buttonState(page)).undo) break;
        await pressHistory(page, UNDO_BUTTON);
        presses += 1;
    }
    return presses;
}

async function openPlayground(page: import('@playwright/test').Page): Promise<void> {
    await page.goto(PAGE_URL);
    await page.waitForSelector('[data-role="playground-root"]');
    await armReport(page);
    await expect.poll(() => page.locator('[data-role="playground-engine-root-count"]').first().textContent(),
        { timeout: 20_000 }).toBe('1');
}

async function openDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    await page.evaluate((value: string) => {
        const control = document.querySelector('#we-playground-open');
        if (control === null) throw new Error('no open control');
        (control as HTMLTextAreaElement).value = value;
    }, text);
    expect(unwrap((await clickCommand(page, 'openSupplied', 'outcome')).envelope, 'outcome')).toMatchObject({ ok: true });
}

function singleParagraph(text: string): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text }] }] }],
    });
}

// The fixture paragraph is deliberately long. A caret placed at offset 0 of a short paragraph reaches the end of the
// line almost immediately, after which the arrow keys stop moving it and the typing coalesces back into one group -
// which would silently reduce "fifty-one separate undo groups" to "a handful of them". 420 characters give the caret
// room to keep advancing for the whole run.
const PARAGRAPH = 'plain paragraph text '.repeat(20);

/**
 * The pixel that puts a caret at an offset in the projection's own text.
 *
 * Copied from the accepted history suite: a Range over the unit *at* the boundary gives that unit's box, and one pixel
 * inside its leading edge is unambiguously before it. A zero-area target throws so a missing box fails the case rather
 * than falling back to a synthetic selection assignment.
 */
async function caretPoint(page: import('@playwright/test').Page, offset: number): Promise<{ x: number; y: number }> {
    return page.evaluate(({ at, stageSelector }: { at: number; stageSelector: string }) => {
        const root = document.querySelector(stageSelector);
        if (root === null) throw new Error('no projection root');
        const found: Text[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let seen = walker.nextNode(); seen !== null; seen = walker.nextNode()) found.push(seen as Text);
        if (found.length === 0) throw new Error('the projection holds no text');
        let target: Text | null = null;
        let remaining = at;
        for (const text of found) {
            if (remaining < text.data.length) { target = text; break; }
            remaining -= text.data.length;
        }
        target = target ?? found[found.length - 1];
        const range = document.createRange();
        const place = remaining < target.data.length ? remaining : Math.max(0, target.data.length - 1);
        range.setStart(target, place);
        range.setEnd(target, Math.min(place + 1, target.data.length));
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) throw new Error('the caret target has no box');
        return { x: rect.left + 1, y: rect.top + rect.height / 2 };
    }, { at: offset, stageSelector: STAGE });
}

/**
 * Let the page finish the work a gesture just started.
 *
 * A round trip through the host is what lets the `selectionchange` Chromium fired after the gesture land before the
 * next one, exactly as the accepted specs use it after a pointer move.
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

async function typeOne(page: import('@playwright/test').Page, char: string): Promise<void> {
    await page.keyboard.type(char);
    await settle(page);
}

/**
 * Type one character, then move the caret, which is what makes the next character a separate undo group.
 *
 * The order is the point: a caret movement closes the group it *interrupts*, so the movement has to come after the keystroke
 * whose group it closes. The movement is a real caret click rather than an arrow key because the accepted rule (H-19) is
 * that only a movement which actually moved closes anything, and a click at an offset ahead of the caret always moves it.
 *
 * The boundary is proved by the published group count, not by the open-group flag. That flag is written by a
 * `selectionchange` this layer did not author, so it can land on either side of a command round trip; the count cannot
 * flatter the case, because a caret movement that failed to close the group would leave the next keystroke coalesced into
 * it and the count would not grow. This is the same observation the accepted history suite makes when it undoes a run in
 * two presses instead of one.
 */
async function newGroup(page: import('@playwright/test').Page, offset: number, char: string, groups: number): Promise<void> {
    await typeOne(page, char);
    await clickCaret(page, offset);
    const state = await historyState(page);
    expect(numberAt(state.record, 'undoGroups'),
        `the caret movement before this keystroke separated it into undo group ${groups} | ${JSON.stringify(state.record)}`)
        .toBe(groups);
}

/** The canonical text behind the page's own export control, which is the correctness surface for every case above. */
async function exportedText(page: import('@playwright/test').Page): Promise<string> {
    const envelope = (await clickCommand(page, 'export', 'export')).envelope;
    const url = String(envelope.downloadUrl);
    expect(url).toMatch(/^blob:/);
    const text = await page.evaluate((target: string) => fetch(target).then((r) => r.text()), url);
    const doc = JSON.parse(text) as Record<string, unknown>;
    const sections = (doc.sections ?? []) as Record<string, unknown>[];
    const blocks = ((sections[0].blocks ?? []) as Record<string, unknown>[]);
    return blocks.map((block) => (block.content as { text: string }[] ?? [])
        .reduce((all, item) => all + item.text, ''))
        .join('');
}

test.describe('WE-M1.5-D V-D-01: the page reports the history states distinctly', () => {
    // The bulk of the first case is fifty-one group boundaries and a walk back through the retained branch, so it needs
    // more of the test budget than the accepted history workflows do. The timeout is raised for the case, not the suite.
    test('an empty history at the beginning, an available history, and an empty history after truncation are three different published states', async ({ page }) => {
        test.setTimeout(240_000);
        await openPlayground(page);
        await openDocument(page, singleParagraph(PARAGRAPH));
        await clickCaret(page, 0);

        // 1. Nothing has been edited: the undo branch is empty because there is a beginning, not because anything was
        //    retired.
        const fresh = await historyState(page);
        expect(fresh.record.state).toBe('at-beginning');
        expect(fresh.record.undoGroups).toBe(0);
        expect(fresh.record.redoGroups).toBe(0);
        expect(fresh.record.truncated).toBe(false);
        expect(fresh.record.retiredGroups).toBe(0);
        expect(fresh.record.entries).toBe(0);
        expect(fresh.record.undoAvailable).toBe(false);
        expect(fresh.record.redoAvailable).toBe(false);
        expect(await buttonState(page)).toEqual({ undo: false, redo: false });

        // 2. One keystroke makes the history available, and the retention figures stop being all zero.
        await typeOne(page, 'a');
        const typed = await historyState(page);
        expect(typed.record.state).toBe('available');
        expect(typed.record.undoGroups).toBe(1);
        expect(typed.record.pendingGroup).toBe(true);
        expect(numberAt(typed.record, 'entries')).toBeGreaterThan(0);
        expect(numberAt(typed.record, 'retainedPayloadBytes')).toBeGreaterThan(0);
        expect(numberAt(typed.record, 'retainedNodes')).toBeGreaterThan(0);
        expect(await exportedText(page), 'the keystroke really is in the document').toBe('a' + PARAGRAPH);

        // 3. Undoing it empties the undo branch again, and this is where the two "empty" states separate: the redo
        //    branch still holds the group, and nothing was retired.
        const undone = await pressHistory(page, UNDO_BUTTON);
        expect(undone).toMatchObject({ ok: true, status: 'restored', canonicalAdvanced: true });
        const backAtStart = await historyState(page);
        expect(backAtStart.record.state).toBe('at-beginning');
        expect(backAtStart.record.undoGroups).toBe(0);
        expect(backAtStart.record.redoGroups).toBe(1);
        expect(backAtStart.record.truncated).toBe(false);
        expect(backAtStart.record.retiredGroups).toBe(0);
        expect(await exportedText(page), 'the undo really removed the character').toBe(PARAGRAPH);

        // 4. Redo puts it back, so the branch the case is about is still intact before the retention half begins.
        const redone = await pressHistory(page, REDO_BUTTON);
        expect(redone).toMatchObject({ ok: true, status: 'restored', canonicalAdvanced: true });
        expect(await exportedText(page)).toBe('a' + PARAGRAPH);

        // 5. Fifty-one separate groups, one more than the reviewed allowance. The oldest-first retirement is what the
         //    page has to report, and it has to report it without refusing any of the edits that caused it.
        // `newGroup` types a character and then moves the caret with a real pointer click: the last pointer pressed was a
        // toolbar control, keyboard input follows the focus, and without that restoration the keystrokes below would land
        // on the button instead of the editor and the branch would never grow. The offset advances by three per group
        // because the keystroke advances the caret by one and the click is kept two ahead of it, which keeps every click
        // a movement rather than a no-op.
        // The expected count is capped at the allowance: the walk deliberately runs past it, and past that point a new
        // group is what retires the oldest, so the published count holds at 50 rather than growing.
        for (let group = 0; group < 51; group += 1) {
            await newGroup(page, 4 + group * 3, 'q', Math.min(group + 2, MAX_HISTORY_UNDO_GROUPS));
        }
        const pressured = await historyState(page);
        expect(numberAt(pressured.record, 'undoGroups'), JSON.stringify(pressured.record)).toBeLessThanOrEqual(MAX_HISTORY_UNDO_GROUPS);
        expect(numberAt(pressured.record, 'retiredGroups')).toBeGreaterThan(0);
        expect(pressured.record.truncated).toBe(true);
        expect(numberAt(pressured.record, 'retainedNodes')).toBeLessThanOrEqual(MAX_HISTORY_RETAINED_NODES);
        expect(numberAt(pressured.record, 'retainedPayloadBytes')).toBeLessThanOrEqual(MAX_HISTORY_RETAINED_PAYLOAD_BYTES);
        // The forward edits were never refused for the history's sake: every character is in the document. The character
        // is chosen because it appears nowhere in the fixture, so the count below counts the keystrokes and nothing else.
        expect((await exportedText(page)).split('q').length - 1).toBe(51);

        // 6. Undo back through the retained branch. The last reachable state is a truncated one, so the empty undo
        //    branch here is a different published state from the empty branch at the original beginning.
        const walked = await undoWhileAvailable(page, MAX_HISTORY_UNDO_GROUPS + 4);
        expect(walked).toBeGreaterThan(0);
        const trimmed = await historyState(page);
        expect(trimmed.record.state).toBe('trimmed');
        expect(trimmed.record.undoGroups).toBe(0);
        expect(trimmed.record.truncated).toBe(true);
        expect(numberAt(trimmed.record, 'retiredGroups')).toBeGreaterThan(0);
        expect(numberAt(trimmed.record, 'redoGroups')).toBeGreaterThan(0);
        expect(trimmed.record.undoAvailable).toBe(false);
        expect(trimmed.record.redoAvailable).toBe(true);
        expect(await buttonState(page), 'the page offers the direction that still exists').toEqual({ undo: false, redo: true });
        // And the document it stopped at is not the document it started from, which is the observable difference between
        // "trimmed" and "at-beginning" that no counter has to be trusted for.
        expect(await exportedText(page)).not.toBe(PARAGRAPH);
    });

    test('a press that restores nothing is never published as a restoration', async ({ page }) => {
        await openPlayground(page);
        await openDocument(page, singleParagraph(PARAGRAPH));
        await clickCaret(page, 0);

        await typeOne(page, 'q');
        const before = await historyState(page);
        expect(before.record.state).toBe('available');

        // Back to the beginning first, so the undo branch is genuinely empty rather than merely unauthorised or unretired.
        const first = await pressHistory(page, UNDO_BUTTON);
        expect(first).toMatchObject({ ok: true, status: 'restored', canonicalAdvanced: true });
        const atStart = await historyState(page);
        expect(atStart.record.state).toBe('at-beginning');
        expect(atStart.record.undoAvailable).toBe(false);
        expect(await buttonState(page), 'the page disables the direction that has no entry')
            .toEqual({ undo: false, redo: true });

        // The press that has nothing to undo. The page gives a person no way to make one: the control is disabled, and a
        // synthetic click on a disabled control is not a route into the command path either. The route that does exist is
        // the owning editor's Ctrl+Z, which reaches the history whether or not the toolbar control is offering it - and
        // what the page does with a restoration it cannot perform is publish nothing at all: after the keystroke the report
        // still holds the answer the inspect control gave. The refusal is therefore expressed by the page rather than
        // narrated by it - the control stays disabled, the document does not move, and the state the session publishes
        // when it is asked still names the beginning with exactly the same counters. The command path's own refusal shape,
        // with `canonicalAdvanced: false`, is the accepted WE-M1.5-C contract and is asserted in the browser session suite
        // (`m15-c-history-intents.test.ts`), where the seam can be driven directly; this case is the page's half.
        await clickCaret(page, 0);
        await page.keyboard.press('Control+z');

        const after = await historyState(page);
        expect(after.record.state, 'the press did not move the branch').toBe('at-beginning');
        expect(after.record.undoAvailable).toBe(false);
        expect(after.record.redoAvailable).toBe(true);
        expect(after.record.entries).toBe(atStart.record.entries);
        expect(after.record.undoGroups).toBe(atStart.record.undoGroups);
        expect(after.record.retiredGroups).toBe(atStart.record.retiredGroups);
        expect(after.record.truncated).toBe(atStart.record.truncated);
        expect(await buttonState(page), 'the direction with no entry is still not offered')
            .toEqual({ undo: false, redo: true });
        expect(await exportedText(page)).toBe(PARAGRAPH);
    });

    test('a restoration the session will not authorise right now is reported apart from an empty history', async ({ page }) => {
        await openPlayground(page);
        await openDocument(page, singleParagraph(PARAGRAPH));
        await clickCaret(page, 0);

        await typeOne(page, 'z');
        expect((await historyState(page)).record.state).toBe('available');

        // The page's own editing control takes the authorisation away. The history is still fully retained - the counters
        // do not move - but neither direction is offered, which is a third shape of "you cannot undo right now".
        expect(unwrap((await clickCommand(page, 'editOff', 'outcome')).envelope, 'outcome')).toMatchObject({ ok: true });
        const refused = await historyState(page);
        expect(refused.record.state).toBe('refused');
        expect(refused.record.authorized).toBe(false);
        expect(refused.record.historyAvailable).toBe(true);
        expect(refused.record.undoGroups).toBe(1);
        expect(refused.record.undoAvailable).toBe(false);
        expect(refused.record.redoAvailable).toBe(false);
        expect(refused.record.reason).not.toBe('');
        expect(await buttonState(page), 'the page disables both controls').toEqual({ undo: false, redo: false });

        const pressed = await pressHistory(page, UNDO_BUTTON, 1_500);
        expect(pressed, 'a disabled control is not clickable, so the page cannot drive a restoration through it').toBe(null);

        // Turning editing back on restores the same state, with the same counters: nothing was retired while it was
        // unauthorised.
        expect(unwrap((await clickCommand(page, 'editOn', 'outcome')).envelope, 'outcome')).toMatchObject({ ok: true });
        const restored = await historyState(page);
        expect(restored.record.state).toBe('available');
        expect(restored.record.undoGroups).toBe(1);
        expect(restored.record.entries).toBe(refused.record.entries);
        expect(restored.record.truncated).toBe(false);
        expect(await buttonState(page)).toEqual({ undo: true, redo: false });
    });

    test('a released Playground reports its final state and refuses to drive the history again', async ({ page }) => {
        await openPlayground(page);
        await openDocument(page, singleParagraph(PARAGRAPH));
        await clickCaret(page, 0);

        await typeOne(page, 'k');
        expect((await historyState(page)).record.state).toBe('available');

        // The page's own detach control. This is the only way a Playground session is disposed from the page, and the
        // accepted post-detach contract is that the module releases the host rather than keeping it alive behind a
        // reference nobody can reach, so the page's published disposed state is the final summary it cached.
        const detached = unwrap((await clickCommand(page, 'detach', 'summary')).envelope, 'summary');
        expect(detached.disposed).toBe(true);
        expect(detached.attached).toBe(false);
        expect(detached.hasDocument).toBe(false);
        const values = await status(page);
        expect(values.disposed).toBe('true');
        expect(values.attached).toBe('false');

        // The page's fourth shape: not "nothing to undo", not "trimmed", not "unauthorised" - the session itself has
        // ended. No retention record is published for it, and the control is refused rather than silently re-attaching
        // a host.
        const afterDetach = (await clickCommand(page, 'history-state', 'refusal')).envelope;
        expect(afterDetach).toMatchObject({ kind: 'refusal', code: 'playground.notAttached' });
        expect(afterDetach.historyState).toBe(undefined);
    });
});

test.describe('WE-M1.5-D V-D-02: the history diagnostics are bounded', () => {
    test('the published state is a fixed set of scalars, inside the reviewed allowances, at every history size', async ({ page }) => {
        test.setTimeout(240_000);
        await openPlayground(page);
        await openDocument(page, singleParagraph(PARAGRAPH));
        await clickCaret(page, 0);

        const samples: { record: Record<string, unknown>; envelopeText: string }[] = [];
        samples.push(await historyState(page));

        // Grow the history to the point where retention is binding, reading the state at each stage. Each step types a
        // character and then moves the caret, so the step is a separate undo group; the caret offset advances by three per
        // group because the keystroke advances the caret by one and the click is kept two ahead of it. The expected count
        // is capped at the allowance, which the walk deliberately runs past.
        for (let group = 0; group < 51; group += 1) {
            await newGroup(page, 4 + group * 3, 'y', Math.min(group + 1, MAX_HISTORY_UNDO_GROUPS));
            if (group === 4 || group === 49 || group === 50) samples.push(await historyState(page));
        }
        // And shrink it again by restoring, which is the direction in which a diagnostics surface could most plausibly
        // start accumulating something.
        expect(await undoWhileAvailable(page, MAX_HISTORY_UNDO_GROUPS + 4)).toBeGreaterThan(0);
        samples.push(await historyState(page));

        // 1. Every field is a scalar. A record, an array or a node handle anywhere in the report is the diagnostics
        //    surface starting to hold the history itself, which AC-D-2 forbids.
        const keys = new Set<string>();
        for (const sample of samples) {
            for (const [key, value] of Object.entries(sample.record)) {
                keys.add(key);
                expect(typeof value, `${key} in ${JSON.stringify(sample.record)}`).not.toBe('object');
                expect(typeof value, `${key} in ${JSON.stringify(sample.record)}`).not.toBe('function');
            }
            expect(sample.record.groups, 'the retained groups themselves stay inside the session').toBe(undefined);
            expect(sample.record.entries, 'entries is a count, never a list').not.toBeInstanceOf(Array);
        }
        // The key set is the same at every size, so nothing is added as the history grows.
        for (const sample of samples) {
            expect(Object.keys(sample.record).sort(), JSON.stringify(sample.record)).toEqual([...keys].sort());
        }

        // 2. The allowances the report publishes are the reviewed ones, and every figure it publishes is inside them.
        for (const sample of samples) {
            expect(sample.record.maxHistoryUndoGroups).toBe(MAX_HISTORY_UNDO_GROUPS);
            expect(sample.record.maxHistoryRetainedNodes).toBe(MAX_HISTORY_RETAINED_NODES);
            expect(sample.record.maxHistoryRetainedPayloadBytes).toBe(MAX_HISTORY_RETAINED_PAYLOAD_BYTES);
            expect(numberAt(sample.record, 'undoGroups')).toBeLessThanOrEqual(MAX_HISTORY_UNDO_GROUPS);
            expect(numberAt(sample.record, 'redoGroups')).toBeLessThanOrEqual(MAX_HISTORY_UNDO_GROUPS);
            expect(numberAt(sample.record, 'retainedNodes')).toBeLessThanOrEqual(MAX_HISTORY_RETAINED_NODES);
            expect(numberAt(sample.record, 'retainedPayloadBytes')).toBeLessThanOrEqual(MAX_HISTORY_RETAINED_PAYLOAD_BYTES);
            expect(numberAt(sample.record, 'retainedPayloadBytes')).toBeGreaterThanOrEqual(0);
            expect(numberAt(sample.record, 'responseBytes')).toBeGreaterThan(0);
        }

        // 3. The envelope the page writes is bounded. Because every field is a scalar, the only thing that can make the
        //    text longer is the digits of the numbers themselves, so the spread between the smallest and the largest
        //    sample is bounded by the digit widths of the numeric fields rather than by anything the history holds.
        const lengths = samples.map((sample) => sample.envelopeText.length);
        const spread = Math.max(...lengths) - Math.min(...lengths);
        const numericFields = Object.keys(samples[0].record)
            .filter((key) => typeof samples[0].record[key] === 'number');
        expect(spread).toBeLessThanOrEqual(numericFields.length * 18);
        for (const length of lengths) {
            expect(length).toBeLessThan(4 * 1024);
        }

        // 4. The report carries no document content. A retention summary that quoted the text it retained would be a
        //    history wearing the name of a diagnostic.
        for (const sample of samples) {
            expect(sample.envelopeText, JSON.stringify(sample.record)).not.toContain('plain paragraph text');
            expect(sample.envelopeText).not.toContain('yyy');
        }
    });
});
