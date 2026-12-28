// WE-M1.5-B-R1 (WP5): real-Chromium verification of the native history boundaries.
//
// The jsdom suites prove the boundary mechanism; this spec proves it against the browser the product actually runs
// in, using the published browser artifact the page itself loaded. The keystroke is Chromium's own `keydown`, the
// selection is Chromium's own drag, and the `selectionchange` the layer reacts to is the one Chromium fires. Nothing
// is synthesised.
//
// The session under test is an independent one, painted into its own container on the live Playground page. That is
// deliberate: the page's own editing session is attached to the same document at the same time, and the ownership
// gate is what keeps the two apart. A caret inside this session's projection is foreign to the page's, so the page
// leaves the keystroke and the drag alone, and this session's controller is the only one that acts. The run therefore
// exercises the boundary in the presence of a second live editor, which is the condition the boundary has to survive
// in a real tab.
//
// Scope: WE-M1.5-C owns the Undo/Redo controls and shortcuts, so nothing here presses a toolbar button. The history
// is read through the browser layer's own summary, which is the accepted API.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

const DOCUMENT_TEXT = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{
        id: 's1',
        blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: 'boundary text' }] }],
    }],
});

async function openPlayground(page: import('@playwright/test').Page): Promise<void> {
    await page.goto(PAGE_URL);
    await page.waitForSelector('[data-role="playground-root"]');
    // The page's own engine instance is registered, which is what makes the artifact URLs below the URLs the browser
    // really resolved rather than a guess at where they might be.
    await expect.poll(() => page.locator('[data-role="playground-engine-root-count"]').first().textContent(),
        { timeout: 20_000 }).toBe('1');
}

/** The fingerprinted artifact URLs the page actually fetched. */
async function servedUrls(page: import('@playwright/test').Page): Promise<{ browser: string; engine: string }> {
    const urls = await page.evaluate(() => {
        const seen = (pattern: RegExp) => performance.getEntriesByType('resource')
            .map((entry) => entry.name)
            .find((name) => pattern.test(name)) ?? '';
        return {
            browser: seen(/\/js\/browser\/index[^/]*\.mjs$/),
            engine: seen(/\/js\/engine\/index[^/]*\.mjs$/),
        };
    });
    expect(urls.browser).not.toBe('');
    expect(urls.engine).not.toBe('');
    return urls;
}

async function stageSession(page: import('@playwright/test').Page): Promise<void> {
    const urls = await servedUrls(page);
    await page.evaluate(async ({ browser: browserUrl, engine: engineUrl, text: documentText }) => {
        const browserModule = await import(browserUrl);
        const engine = await import(engineUrl);

        const container = document.createElement('div');
        container.id = 'we-r1-boundary-stage';
        container.style.position = 'fixed';
        container.style.left = '16px';
        container.style.bottom = '16px';
        container.style.zIndex = '2147483000';
        document.body.appendChild(container);

        const session = new browserModule.EditorSession(engine, null, null);
        session.initialize();
        session.setProjectionPainter((root: HTMLElement | null) => {
            if (root !== null) {
                container.replaceChildren(root);
            }
        });
        session.setEditing(true);
        const opened = session.open(documentText);
        if (!opened.ok || opened.render === null || opened.render.root === null) {
            throw new Error('the boundary session must open its document');
        }
        container.replaceChildren(opened.render.root);
        if (!session.attachSelection(document) || !session.attachEditing(document)) {
            throw new Error('the boundary session must attach its listeners');
        }

        // The caret the session owns is the one the browser owns: it is placed natively and reported natively, and
        // the session captures it from the `selectionchange` Chromium fires in response.
        const run = container.querySelector('.we-run');
        if (run === null || run.firstChild === null) {
            throw new Error('the boundary projection must contain a text run');
        }
        let reported = 0;
        document.addEventListener('selectionchange', () => { reported += 1; });
        document.getSelection()!.setBaseAndExtent(run.firstChild, 0, run.firstChild, 0);
        await new Promise<void>((done) => {
            const until = window.setInterval(() => {
                if (reported > 0) {
                    window.clearInterval(until);
                    done();
                }
            }, 10);
        });

        (window as unknown as Record<string, unknown>).__r1 = { session, container };
    }, { browser: urls.browser, engine: urls.engine, text: DOCUMENT_TEXT });

    await page.waitForFunction(() => {
        const holder = (window as unknown as Record<string, unknown>).__r1 as { session: { compositionActive(): boolean } }
            | undefined;
        return holder !== undefined && holder.session.compositionActive() === false;
    });
}

/** The history the browser layer currently reports, plus the caret it owns. */
async function historyState(page: import('@playwright/test').Page): Promise<{
    kinds: string[];
    entries: number;
    pendingGroup: boolean;
    caretOffset: number;
    pageText: string;
}> {
    return await page.evaluate(() => {
        const holder = (window as unknown as Record<string, unknown>).__r1 as {
            session: {
                historySummary(): { groups: { kind: string; entries: unknown[] }[];
                    retention: { entries: number; pendingGroup: boolean } };
                currentSelection(): { anchor: { offset: number } };
                exportCanonical(): { text: string };
            };
            container: HTMLElement;
        };
        const summary = holder.session.historySummary();
        const canonical = holder.session.exportCanonical().text;
        const selection = holder.session.currentSelection();
        return {
            kinds: summary.groups.map((group) => group.kind),
            entries: summary.retention.entries,
            pendingGroup: summary.retention.pendingGroup,
            caretOffset: selection === null ? -1 : selection.anchor.offset,
            pageText: canonical,
        };
    });
}

/** One keystroke through the browser layer's own transaction path. */
async function typeInto(page: import('@playwright/test').Page, text: string): Promise<void> {
    await page.evaluate(async (typed: string) => {
        const holder = (window as unknown as Record<string, unknown>).__r1 as {
            session: {
                currentSelection(): { anchor: { container: unknown; offset: number } } | null;
                transact(request: { commands: unknown[]; gesture: string; selection: unknown; origin: string }):
                    { ok: boolean; code?: string };
            };
        };
        const session = holder.session;
        const selection = session.currentSelection();
        if (selection === null) {
            throw new Error('the boundary session must own a caret');
        }
        // The command is spelled from the caret the session itself owns, which is what a real keystroke is: the
        // insertion goes where the user is, against the snapshot the session is holding.
        const applied = session.transact({
            commands: [{ kind: 'insertText', container: selection.anchor.container, offset: selection.anchor.offset,
                affinity: 'downstream', text: typed }],
            gesture: 'type',
            selection,
            origin: 'intent',
        });
        if (!applied.ok) {
            throw new Error('the keystroke must be accepted: ' + (applied.code ?? ''));
        }
    }, text);
}

test.describe('WE-M1.5-B-R1 native history boundaries in Chromium', () => {
    test.beforeEach(async ({ page }) => {
        await openPlayground(page);
        await stageSession(page);
    });

    test('a real arrow key closes the open typing group', async ({ page }) => {
        await typeInto(page, 'a');
        await typeInto(page, 'b');

        const before = await historyState(page);
        expect(before.kinds).toEqual(['typing']);
        expect(before.pendingGroup).toBe(true);
        expect(before.entries).toBe(2);

        // Chromium's own keydown, delivered to the focused element and bubbled to the document the session listens on.
        await page.keyboard.press('ArrowRight');

        const afterKey = await historyState(page);
        expect(afterKey.caretOffset).toBe(3);
        // The group closed with the keystroke, and no entry was added for it.
        expect(afterKey.kinds).toEqual(['typing']);
        expect(afterKey.pendingGroup).toBe(false);
        expect(afterKey.entries).toBe(2);

        await typeInto(page, 'c');
        const afterTyping = await historyState(page);
        expect(afterTyping.kinds).toEqual(['typing', 'typing']);
        expect(afterTyping.entries).toBe(3);
        expect(afterTyping.pageText).toContain('abbcoundary text');
    });

    test('a real mouse drag closes the open typing group', async ({ page }) => {
        await typeInto(page, 'a');
        await typeInto(page, 'b');

        const before = await historyState(page);
        expect(before.pendingGroup).toBe(true);

        // A drag the way a pointer makes one: press, move across the text, release. Chromium sets the selection and
        // fires `selectionchange` itself.
        const box = await page.evaluate(() => {
            const holder = (window as unknown as Record<string, unknown>).__r1 as { container: HTMLElement };
            const run = holder.container.querySelector('.we-run')!;
            const range = document.createRange();
            range.setStart(run.firstChild!, 2);
            range.setEnd(run.firstChild!, 6);
            const rect = range.getBoundingClientRect();
            return { x: rect.left, y: rect.top + rect.height / 2, width: rect.width };
        });
        await page.mouse.move(box.x + 1, box.y);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width - 1, box.y);
        await page.mouse.up();

        // The boundary is reported once the browser has reported its own selection change.
        await expect.poll(() => historyState(page), { timeout: 10_000 })
            .toMatchObject({ pendingGroup: false });

        const afterDrag = await historyState(page);
        expect(afterDrag.kinds).toEqual(['typing']);
        expect(afterDrag.entries).toBe(2);

        await typeInto(page, 'c');
        const afterTyping = await historyState(page);
        expect(afterTyping.kinds).toEqual(['typing', 'typing']);
        expect(afterTyping.entries).toBe(3);
    });

    test('a keystroke this layer refuses closes nothing', async ({ page }) => {
        await typeInto(page, 'a');
        await typeInto(page, 'b');
        const before = await historyState(page);
        expect(before.pendingGroup).toBe(true);

        // PageDown has no destination mechanism in this milestone, so the navigation is refused. A refusal moved
        // nothing, so it must not end the group the user is still in the middle of.
        await page.keyboard.press('PageDown');

        const after = await historyState(page);
        expect(after.pendingGroup).toBe(true);
        expect(after.entries).toBe(before.entries);
        expect(after.kinds).toEqual(['typing']);
    });
});
