// WE-M1.4-P.1 (WP5) and WE-M1.4-P.2-CP0: permanent real-browser Playground verification.
//
// These specs drive the live Blazor page through the controls a developer uses - clicking the page's buttons and
// typing into its textarea - and read the page's own report, status strip and projected DOM. They do not call the
// Playground module directly, with two deliberate exceptions: the last P.1 spec imports the published browser artifact
// itself, which is what proves that artifact is usable on its own and shares the page's single engine instance, and
// the WE-M1.4-P.2-CP0 specs import the published Playground and browser artifacts by the URLs the page actually
// resolved, because attachment ownership and module identity are only observable from the module itself.
//
// Expected outcomes are stated independently of the implementation: counts come from the page's own status strip,
// and security assertions are made element- and attribute-level rather than by substring, because escaped hostile
// text legitimately contains dangerous characters.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

/**
 * A rule that exists only in the standalone browser layer's published artifact.
 *
 * Minification keeps the renderer's stylesheet text verbatim, so this string identifies which artifact carries which
 * payload - the evidence behind the shared-module claim in WE-M1.4-P.2-CP0.
 */
const BROWSER_RULE = '.we-placeholder{font-family:ui-monospace,monospace';

const STAGE = '#we-playground-stage';
const REPORT = '[data-role="playground-report"]';
const STATUS_VALUE = '[data-role="playground-status-value"]';
const ROOT_COUNT = '[data-role="playground-engine-root-count"]';
const OPEN_COMMAND = '[data-role="playground-command"][data-command="openSupplied"]';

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

/** Click one of the page's document controls and wait for the page to publish the result. */
async function clickCommand(
    page: import('@playwright/test').Page,
    command: string,
    argument?: string,
): Promise<{ kind: string; outcome?: Record<string, unknown>; summary?: Record<string, unknown> } & Record<string, unknown>> {
    const selector = argument === undefined
        ? `[data-role="playground-command"][data-command="${command}"]`
        : `[data-role="playground-command"][data-command="${command}"][data-argument="${argument}"]`;
    const before = await reportText(page);
    await page.locator(selector).first().click();
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    return JSON.parse(await reportText(page)) as never;
}

/**
 * Click a control whose envelope the page may publish only after commands clicked earlier have landed, and wait for
 * that control's own envelope rather than for any change. The page publishes command results in click order, so the
 * envelope waited for here is the last one the page will publish. Only the report's top-level `kind` is read: an
 * outcome envelope can carry nested records that have their own `kind` fields.
 */
async function clickCommandAwaitingKind(
    page: import('@playwright/test').Page,
    command: string,
    kind: string,
    argument?: string,
): Promise<{ kind: string; outcome?: Record<string, unknown>; summary?: Record<string, unknown> } & Record<string, unknown>> {
    const selector = argument === undefined
        ? `[data-role="playground-command"][data-command="${command}"]`
        : `[data-role="playground-command"][data-command="${command}"][data-argument="${argument}"]`;
    await page.locator(selector).first().click();
    await expect.poll(() => {
        const text = reportText(page);
        return text.then((value) => {
            try {
                const parsed = JSON.parse(value) as { kind?: unknown };
                return typeof parsed.kind === 'string' ? parsed.kind : '';
            } catch {
                return '';
            }
        });
    }, { timeout: 20_000 }).toBe(kind);
    return JSON.parse(await reportText(page)) as never;
}

/**
 * WE-M1.4-P.4.1-R1 (WP3): choose a sample from the page's sample dropdown.
 *
 * The row of per-sample buttons is gone, so this is the way a developer now loads a sample: pick the option, and the
 * page's own change handler issues the open command. The chosen name never travels through C# - the browser layer reads
 * the selector's value - so the helper deliberately passes nothing but the option to select. It does not clear the
 * selector first: once an opening attempt completes the page returns the dropdown to its placeholder, which is what makes
 * a second pick of the sample already in force a change the browser reports on its own (R1 F-P41R1-02).
 */
async function loadSample(
    page: import('@playwright/test').Page,
    name: string,
): Promise<{ kind: string; outcome?: Record<string, unknown>; summary?: Record<string, unknown> } & Record<string, unknown>> {
    const before = await reportText(page);
    await page.locator('#we-playground-sample').selectOption(name);
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    return JSON.parse(await reportText(page)) as never;
}

/** Choose a sample and require the page to report that it opened. */
async function sampleOk(page: import('@playwright/test').Page, name: string): Promise<void> {
    const result = await loadSample(page, name);
    expect(result.kind).toBe('outcome');
    expect((result.outcome as Record<string, unknown>).ok).toBe(true);
}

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

/**
 * Open the developer panel only when it is closed, so a case can reach a control in it without risking the toggle
 * closing a panel an earlier step already opened.
 */
async function ensureDeveloperTools(page: import('@playwright/test').Page): Promise<void> {
    const panel = page.locator('[data-role="playground-devtools"]').first();
    const panelClass = (await panel.getAttribute('class')) ?? '';
    if (panelClass.includes('we-devtools-closed')) {
        await page.locator('[data-role="playground-devtools-toggle"]').first().click();
    }
    await expect(page.locator('[data-role="playground-devtools-body"]')).toBeVisible();
}

/**
 * WE-M1.4-P.4.1-R1 (WP2): put the page back into the read-only state the Playground used to start in.
 *
 * Editing is now enabled when the Playground attaches, so a case that needs a projection which is not an editing host
 * has to say so, through the developer panel's own Edit off control. The behavioral assertion is unchanged - only the
 * state it depends on is established rather than assumed.
 */
async function disableEditing(page: import('@playwright/test').Page): Promise<void> {
    await ensureDeveloperTools(page);
    const before = await reportText(page);
    await page.locator('[data-role="playground-edit-mode"][data-command="editOff"]').first().click();
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    const envelope = JSON.parse(await reportText(page)) as { outcome?: Record<string, unknown> };
    expect(envelope.outcome?.ok).toBe(true);
    expect(await page.evaluate(() => document.querySelectorAll('#we-playground-stage [contenteditable]').length)).toBe(0);
}

/** Type canonical DJSON into the page's open control, the way a developer pastes it in. */
async function supplyDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    // The Playground reads this element itself, so there is no server round trip to wait for: filling it is enough.
    await page.locator('#we-playground-open').fill(text);
}

/**
 * The lossless canonical text behind an export envelope's download URL.
 *
 * The export envelope itself is bounded on purpose: a Blazor server-mode message carrying a whole large document
 * disconnects the page's WebSocket, so the text stays in the browser and only a blob URL crosses into C#. Fetching
 * the blob in the page is how a developer's saved file is verified.
 */
async function downloadText(page: import('@playwright/test').Page, envelope: Record<string, unknown>): Promise<string> {
    expect(envelope.kind).toBe('export');
    const url = String(envelope.downloadUrl);
    expect(url).toMatch(/^blob:/);
    return page.evaluate((target: string) => fetch(target).then((response) => response.text()), url);
}

/** Click the page's export control and read the file it offers. */
async function downloadedText(page: import('@playwright/test').Page): Promise<string> {
    return downloadText(page, await clickCommand(page, 'export'));
}

/** Counters the page publishes for the current projection. */
async function stageCounts(page: import('@playwright/test').Page): Promise<{ classes: Record<string, number>; elements: number; attributes: Record<string, number> }> {
    return page.evaluate((selector: string) => {
        const stage = document.querySelector(selector) as HTMLElement | null;
        if (stage === null) {
            return { classes: {}, elements: 0, attributes: {} };
        }
        const classes: Record<string, number> = {};
        const attributes: Record<string, number> = {};
        const all = [stage, ...Array.from(stage.querySelectorAll('*'))];
        for (const element of all) {
            for (const name of Array.from(element.classList)) {
                classes[name] = (classes[name] ?? 0) + 1;
            }
            for (const attribute of Array.from(element.attributes)) {
                attributes[attribute.name] = (attributes[attribute.name] ?? 0) + 1;
            }
        }
        return { classes, attributes, elements: all.length };
    }, STAGE);
}

/** Element tag names inside the stage, which is how hostile content is detected without substring guessing. */
async function stageTags(page: import('@playwright/test').Page): Promise<Record<string, number>> {
    return page.evaluate((selector: string) => {
        const stage = document.querySelector(selector);
        const tags: Record<string, number> = {};
        if (stage === null) {
            return tags;
        }
        for (const element of Array.from(stage.querySelectorAll('*'))) {
            tags[element.tagName.toLowerCase()] = (tags[element.tagName.toLowerCase()] ?? 0) + 1;
        }
        return tags;
    }, STAGE);
}

test.describe('WE-M1.4-P.1 Playground foundation', () => {
    // Each test gets a fresh page, so session replacement and disposal cannot leak between cases.
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        // The page attaches on first render; the root count only reaches 1 once the Playground module has imported
        // the engine URL the page handed it.
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    test('the development route serves the Playground and does not refuse it', async ({ page }) => {
        const response = await page.goto(PAGE_URL);
        expect(response?.status()).toBe(200);
        await expect(page.locator('[data-role="playground-root"]')).toHaveCount(1);
        await expect(page.locator('[data-role="playground-refusal"]')).toHaveCount(0);
        await expect(page.locator('[data-role="playground-stage"]')).toHaveCount(1);
        // P.1 has no editing affordance: no toolbar, no contenteditable, no keyboard surface.
        await expect(page.locator('[contenteditable]')).toHaveCount(0);
        await expect(page.locator('[data-role="playground-command"]')).not.toHaveCount(0);
    });

    test('the page and the Playground hold one engine module instance', async ({ page }) => {
        // The Playground registered its root inside its own import of the engine URL. The page reads the count back
        // through its own import, so 1 is only possible when both hold the same module object.
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');
        const values = await status(page);
        expect(values.engineRootRegistered).toBe('true');
        expect(values.attached).toBe('true');
    });

    test('New creates a valid empty document', async ({ page }) => {
        const result = await clickCommand(page, 'new');
        expect(result.kind).toBe('outcome');
        const outcome = result.outcome as Record<string, unknown>;
        expect(outcome.ok).toBe(true);
        expect(outcome.detail).toBe('created a valid empty document');
        expect(outcome.code).toBeNull();

        const values = await status(page);
        expect(values.hasDocument).toBe('true');
        expect(values.snapshotIdentity).toMatch(/^snapshot:/);
        expect(values.snapshotGeneration).toBe('1');
        expect(values.structuralNodes).not.toBe('0');

        const tags = await stageTags(page);
        expect(tags.div).toBeGreaterThan(0);
        // A valid empty document is one section with one empty paragraph, so exactly one block element appears.
        expect(tags.p).toBe(1);
        expect((await status(page)).placeholders).toBe('0');
    });

    test('every built-in sample loads through the canonical boundary', async ({ page }) => {
        // WE-M1.4-P.4.1-R1 (WP3): the page builds one option per built-in sample inside its sample dropdown rather than
        // one button per sample, so the options the developer sees are the evidence that the listing works. The first
        // option is the neutral placeholder the page shows when no sample choice is pending (F-P41R1-02).
        const names = await page.locator('#we-playground-sample option')
            .evaluateAll((options: HTMLOptionElement[]) => options.map((option) => option.getAttribute('value') ?? ''));
        // P.4.2a adds the `navigation-verification` sample; the list is an inventory, so it grows by that one name and
        // every sample in it is still loaded and opened below.
        expect(names).toEqual(['', 'empty', 'flow-basic', 'flow-structure', 'unicode-boundaries', 'hostile-content', 'navigation-verification']);

        for (const name of names.filter((option) => option !== '')) {
            const result = await loadSample(page, name);
            const outcome = result.outcome as Record<string, unknown>;
            expect(outcome.ok, `sample ${name}`).toBe(true);
            expect(outcome.code, `sample ${name}`).toBeNull();
        }
    });

    test('supported flow content is projected as flow, paragraphs and runs', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const counts = await stageCounts(page);
        expect(counts.classes['we-flow']).toBe(1);
        expect(counts.classes['we-paragraph'] ?? 0).toBeGreaterThan(1);
        expect(counts.classes['we-run'] ?? 0).toBeGreaterThan(0);
        expect(counts.classes['we-tab']).toBe(1);
        expect(counts.classes['we-break']).toBe(1);
        // Only the renderer's own tags appear.
        const tags = await stageTags(page);
        expect(tags.div).toBeGreaterThan(0);
        expect(tags.p).toBeGreaterThan(0);
        expect(tags.span).toBeGreaterThan(0);
    });

    test('an empty paragraph is projected as an empty block, not omitted', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        // WE-M1.4-P.2b: an empty paragraph now carries the caret affordance, which is presentation-only and aria-hidden.
        // The claim this case makes is unchanged - the block is present and holds no authored content - so the measure
        // allows the affordance and still rejects any paragraph carrying authored text.
        const empty = await page.evaluate((selector: string) => {
            const stage = document.querySelector(selector) as HTMLElement;
            let paragraphs = 0;
            let emptyParagraphs = 0;
            for (const element of Array.from(stage.querySelectorAll('.we-paragraph'))) {
                paragraphs += 1;
                const presentationOnly = Array.from(element.children)
                    .every((child) => child.getAttribute('aria-hidden') === 'true');
                if (presentationOnly && element.textContent === '') {
                    emptyParagraphs += 1;
                }
            }
            return { paragraphs, emptyParagraphs };
        }, STAGE);
        expect(empty.emptyParagraphs).toBeGreaterThan(0);
        expect((await status(page)).placeholders).toBe('0');
    });

    test('nested containers are projected read-only with their own structure', async ({ page }) => {
        await loadSample(page, 'flow-structure');
        const counts = await stageCounts(page);
        for (const className of ['we-blockquote', 'we-group', 'we-list', 'we-table', 'we-list-item', 'we-table-row', 'we-table-cell']) {
            expect(counts.classes[className] ?? 0, className).toBeGreaterThan(0);
        }
        expect(counts.classes['we-readonly'] ?? 0).toBeGreaterThan(0);
        const values = await status(page);
        expect(Number(values.readOnlyProjections)).toBeGreaterThan(0);
    });

    test('unsupported and opaque content becomes a bounded placeholder', async ({ page }) => {
        await loadSample(page, 'flow-structure');
        const counts = await stageCounts(page);
        expect(counts.classes['we-placeholder'] ?? 0).toBeGreaterThan(0);
        const labels = await page.evaluate((selector: string) => {
            const stage = document.querySelector(selector) as HTMLElement;
            return Array.from(stage.querySelectorAll('.we-placeholder')).map((element) => (element.textContent ?? '').length);
        }, STAGE);
        // Allowance F07.4: every placeholder label is inside the renderer's own label allowance.
        for (const length of labels) {
            expect(length).toBeLessThanOrEqual(64);
        }
        expect(Number((await status(page)).placeholders)).toBe(labels.length);
    });

    test('export and re-open are canonically byte-stable', async ({ page }) => {
        await loadSample(page, 'flow-structure');
        const first = await clickCommand(page, 'export');
        expect(first.kind).toBe('export');
        expect(first.ok).toBe(true);
        const canonical = await downloadText(page, first);
        expect(canonical.length).toBeGreaterThan(100);
        // The envelope's scalars describe the same text the download carries: a UTF-8 byte count, a UTF-16 character
        // count, and no preview cut for a document this size.
        expect(Number(first.bytes)).toBe(new TextEncoder().encode(canonical).length);
        expect(Number(first.chars)).toBe(canonical.length);
        // The preview is a bounded prefix of the same text, never a cut of the document behind it.
        expect(String(first.preview)).toBe(canonical.slice(0, 512));
        expect(Number(first.previewChars)).toBe(Math.min(canonical.length, 512));
        expect(first.name).toBe('document.djson');
        // The page's report stays small no matter how large the document is, which is what keeps the host's JS
        // interop message inside a size the transport can carry.
        expect((await reportText(page)).length).toBeLessThan(4096);
        // The download control is part of the page's contract: a blob URL, the fixed file name and the byte count.
        const anchor = await page.locator('[data-role="playground-download"]').first().evaluate((element: Element) => ({
            href: (element as HTMLElement).getAttribute('href') ?? '',
            download: (element as HTMLElement).getAttribute('download') ?? '',
            text: element.textContent ?? '',
        }));
        expect(anchor.href).toMatch(/^blob:/);
        expect(anchor.download).toBe('document.djson');
        expect(anchor.text).toContain(String(first.bytes));

        const identityBefore = (await status(page)).snapshotIdentity;
        await supplyDocument(page, canonical);
        const reopened = await clickCommand(page, 'openSupplied');
        expect((reopened.outcome as Record<string, unknown>).ok).toBe(true);

        const second = await clickCommand(page, 'export');
        expect(Number(second.bytes)).toBe(Number(first.bytes));
        expect(await downloadText(page, second)).toBe(canonical);
        expect((await status(page)).snapshotIdentity).not.toBe(identityBefore);
    });

    test('an invalid document is refused with the boundary classification', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const identityBefore = (await status(page)).snapshotIdentity;

        await supplyDocument(page, '{"schema":"djson","version":2,"minor":0,"layoutMode":"flow","sections":[');
        const result = await clickCommand(page, 'openSupplied');
        const outcome = result.outcome as Record<string, unknown>;
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('playground.documentRefused');
        expect((outcome.findings as unknown[]).length).toBeGreaterThan(0);
        expect(outcome.classification).not.toBe('');

        // The current document survives the refusal unchanged.
        const values = await status(page);
        expect(values.snapshotIdentity).toBe(identityBefore);
        expect(values.hasDocument).toBe('true');
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
    });

    test('an oversized import is refused before it is parsed', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const identityBefore = (await status(page)).snapshotIdentity;

        // Allowance F07.1: 2 MiB. The gate is a byte-length check, so this costs no parse.
        await supplyDocument(page, '{"a":"' + 'x'.repeat(2 * 1024 * 1024) + '"}');
        const result = await clickCommand(page, 'openSupplied');
        const outcome = result.outcome as Record<string, unknown>;
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('playground.oversizeImport');
        expect(String(outcome.detail)).toContain('import allowance');

        expect((await status(page)).snapshotIdentity).toBe(identityBefore);
    });

    test('authored markup cannot create elements, attributes or navigation', async ({ page }) => {
        await loadSample(page, 'hostile-content');
        const tags = await stageTags(page);
        for (const forbidden of ['a', 'script', 'iframe', 'img', 'button', 'input', 'form', 'svg']) {
            expect(tags[forbidden] ?? 0, forbidden).toBe(0);
        }
        const attributes = (await stageCounts(page)).attributes;
        for (const forbidden of ['href', 'src', 'srcdoc', 'style', 'onclick', 'onload', 'formaction']) {
            expect(attributes[forbidden] ?? 0, forbidden).toBe(0);
        }
        // The hostile text is still present, as text.
        expect(await page.evaluate((selector: string) => (document.querySelector(selector) as HTMLElement).textContent.includes('<script>alert(1)</script>'), STAGE)).toBe(true);
    });

    test('link marks become inert affordances with no navigation target', async ({ page }) => {
        // The hostile-content sample is the one that carries link marks: relative, https and mailto.
        await loadSample(page, 'hostile-content');
        const affordances = await page.evaluate((selector: string) => {
            const stage = document.querySelector(selector) as HTMLElement;
            const marked = Array.from(stage.querySelectorAll('[data-we-link]'));
            return {
                count: marked.length,
                withHref: marked.filter((element) => element.hasAttribute('href')).length,
                recognized: marked.filter((element) => element.getAttribute('data-we-link') === 'recognized').length,
                unrecognized: marked.filter((element) => element.getAttribute('data-we-link') === 'unrecognized').length,
            };
        }, STAGE);
        expect(affordances.count).toBe(3);
        expect(affordances.withHref).toBe(0);
        // The presentation layer recognizes a # fragment and an explicit https: value; mailto: is shown as plain text
        // with a deferred affordance, and none of the three can navigate.
        expect(affordances.recognized).toBe(2);
        expect(affordances.unrecognized).toBe(1);
        expect((await status(page)).linkAffordances).toBe(String(affordances.count));
        // Amendment F06: nothing in the projected document can navigate. The assertion is scoped to the stage the
        // Playground owns - the host's own page chrome legitimately contains anchors, and those are not authored content.
        expect(await page.evaluate((selector: string) => {
            const stage = document.querySelector(selector) as HTMLElement;
            return { anchors: stage.querySelectorAll('a').length, withHref: stage.querySelectorAll('a[href]').length };
        }, STAGE)).toEqual({ anchors: 0, withHref: 0 });
    });

    test('opening a document that references resources loads none of them', async ({ page }) => {
        const seen: string[] = [];
        page.on('request', (request) => seen.push(request.url()));
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await loadSample(page, 'flow-structure');
        await loadSample(page, 'hostile-content');
        await clickCommand(page, 'export');

        // The origin the page was served from, rather than a hard-coded port: the suite is pointed at the host through
        // PLAYGROUND_URL, and what this case rejects is any request outside the host that served the page.
        const origin = new URL(PAGE_URL).origin;
        const foreign = seen.filter((url) => !url.startsWith(`${origin}/`) && !url.startsWith('blob:'));
        expect(foreign).toEqual([]);
        expect(seen.length).toBeGreaterThan(0);
    });

    test('a document too large to project is refused without truncating the session', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const identityBefore = (await status(page)).snapshotIdentity;

        // Allowance F07.2: 20,000 projected nodes. 21,000 empty paragraphs exceed it while staying inside the
        // import allowance, so the refusal happens at the presentation boundary rather than inside the engine.
        const blocks = Array.from({ length: 21_000 }, (_, index) => ({ id: 'p' + index, type: 'paragraph', content: [] }));
        await supplyDocument(page, JSON.stringify({
            schema: 'djson',
            version: 2,
            minor: 0,
            layoutMode: 'flow',
            features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks }],
        }));
        const result = await clickCommand(page, 'openSupplied');
        const outcome = result.outcome as Record<string, unknown>;
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('playground.oversizeProjection');

        const values = await status(page);
        expect(values.snapshotIdentity).toBe(identityBefore);
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
    });

    test('the inspector reports overflow instead of hiding it', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const smallEnvelope = await clickCommand(page, 'inspect');
        const small = smallEnvelope.inspect as Record<string, unknown>;
        expect(smallEnvelope.kind).toBe('inspect');
        expect(small.ok).toBe(true);
        expect(small.truncated).toBe(false);
        expect(small.code).toBeNull();

        // Allowance F07.5: 64 KiB of display. 6,000 text paragraphs exceed it while staying inside the node
        // allowance, so the document is projectable but not fully displayable.
        const blocks = Array.from({ length: 6_000 }, (_, index) => ({
            id: 'p' + index,
            type: 'paragraph',
            content: [{ text: 'the quick brown fox jumps over the lazy dog ' + index }],
        }));
        await supplyDocument(page, JSON.stringify({
            schema: 'djson',
            version: 2,
            minor: 0,
            layoutMode: 'flow',
            features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks }],
        }));
        expect((await clickCommand(page, 'openSupplied')).outcome as Record<string, unknown>).toMatchObject({ ok: true });

        const largeEnvelope = await clickCommand(page, 'inspect');
        const large = largeEnvelope.inspect as Record<string, unknown>;
        expect(large.ok).toBe(false);
        expect(large.code).toBe('playground.inspectorOverflow');
        expect(large.truncated).toBe(true);
        expect(Number(large.shownChars)).toBeLessThanOrEqual(64 * 1024);
        expect(Number(large.totalChars)).toBeGreaterThan(Number(large.shownChars));
        // The canonical document is untouched by the display limit. The export envelope is bounded, so the lossless
        // text is read back from the download the browser layer offered.
        const exported = await clickCommand(page, 'export');
        expect(exported.kind).toBe('export');
        expect(Number(exported.chars)).toBe(Number(large.totalChars));
        expect(exported.previewTruncated).toBe(true);
        expect(await downloadText(page, exported)).toHaveLength(Number(large.totalChars));
    });

    test('loading a document replaces the session state and moves the snapshot generation', async ({ page }) => {
        await clickCommand(page, 'new');
        const afterNew = await status(page);
        await loadSample(page, 'flow-basic');
        const afterSample = await status(page);

        expect(Number(afterSample.snapshotGeneration)).toBe(Number(afterNew.snapshotGeneration) + 1);
        expect(afterSample.snapshotIdentity).not.toBe(afterNew.snapshotIdentity);
        expect(afterSample.hasDocument).toBe('true');
    });

    test('re-projecting invalidates the previous projection without changing the snapshot', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const before = await status(page);
        const oldRoot = await page.evaluateHandle((selector: string) => document.querySelector(selector)!.firstElementChild as Element, STAGE);

        const result = await clickCommand(page, 'refresh');
        const outcome = result.outcome as Record<string, unknown>;
        expect(outcome.ok).toBe(true);
        expect(outcome.detail).toBe('re-projected the current document');

        const after = await status(page);
        expect(Number(after.projectionGeneration)).toBe(Number(before.projectionGeneration) + 1);
        expect(after.snapshotIdentity).toBe(before.snapshotIdentity);
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);

        // Amendment F05: the handle from the superseded projection is no longer part of the page.
        expect(await page.evaluate((element: Element) => element.isConnected, oldRoot)).toBe(false);
        expect(await page.evaluate((selector: string) => (document.querySelector(selector) as HTMLElement).children.length, STAGE)).toBe(1);
    });

    test('detach is idempotent and releases the engine root', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');

        const first = await clickCommand(page, 'detach');
        expect(first.kind).toBe('summary');
        const values = await status(page);
        expect(values.disposed).toBe('true');
        expect(values.hasDocument).toBe('false');
        expect(values.attached).toBe('false');
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('0');

        // A second detach is refused by the entry rather than throwing, and the root count stays at 0.
        const second = await clickCommand(page, 'detach');
        expect(second.kind).toBe('refusal');
        expect(second.code).toBe('playground.notAttached');
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('0');
        expect((await stageCounts(page)).elements).toBe(1);
    });

    test('diagnostic retention stays inside the allowance', async ({ page }) => {
        // Every refusal below records exactly one diagnostic, and the tail is bounded (allowance F07.6), so the count
        // tracks the attempts without growing past the allowance. The status strip's record count is what proves each
        // round trip completed: consecutive identical refusals publish a byte-identical report, so the report alone
        // cannot be used as the change signal here.
        const records = async () => Number((await status(page)).diagnosticRecords);
        const before = await records();
        expect(before, 'attaching the Playground records one diagnostic').toBeGreaterThan(0);

        for (let attempt = 0; attempt < 12; attempt += 1) {
            await supplyDocument(page, 'not json at all ' + attempt);
            await page.locator(OPEN_COMMAND).first().click();
            await expect.poll(records, { timeout: 20_000 }).toBe(before + attempt + 1);
        }

        const values = await status(page);
        expect(Number(values.diagnosticRecords)).toBe(before + 12);
        expect(Number(values.diagnosticRecords)).toBeLessThanOrEqual(200);
        expect(values.latestDiagnostic).toBe('open');

        // The Diagnostics control lists the bounded tail without changing it.
        const listed = await clickCommand(page, 'diagnostics');
        expect(Array.isArray(listed.diagnostics)).toBe(true);
        expect((listed.diagnostics as unknown[]).length).toBeLessThanOrEqual(200);
    });

    test('no control can change the canonical document', async ({ page }) => {
        await loadSample(page, 'flow-structure');
        const canonical = await downloadedText(page);
        expect(canonical.length).toBeGreaterThan(0);

        for (const command of ['new', 'refresh', 'inspect', 'diagnostics']) {
            await clickCommand(page, command);
        }
        // Re-open the original and confirm the page still exports exactly what it exported before.
        await supplyDocument(page, canonical);
        await clickCommand(page, 'openSupplied');
        expect(await downloadedText(page)).toBe(canonical);

        // And there is no editing surface anywhere on the page.
        //
        // INHERITED ASSERTION CHANGED (WE-M1.4-P.3 WP5): the second half of this pair used to be
        // `document.querySelectorAll('[data-role="playground-toolbar"]').length === 0`, which encoded the P.1 fact that
        // the Playground had no formatting controls at all. P.3 requires a practical editing toolbar in the same
        // Playground, so that assertion now contradicts the milestone it is inherited by. What the assertion was actually
        // protecting - that nothing on the page can mutate the canonical document without going through the engine - is
        // kept in the stronger form below: the projection is still not a controlled editing host, and the toolbar is
        // present but inert until a selection and a command exist. The document export is unchanged either way.
        //
        // WE-M1.4-P.4.1-R1 (WP2) changes the state this half of the pair depends on rather than the assertion: the
        // Playground now enables editing when it attaches, so the case turns editing off through the developer panel's
        // own control first. The point being pinned - a projection that is not an editing host cannot be made into one
        // by a diagnostic control - is unchanged.
        await disableEditing(page);
        expect(await page.evaluate(() => document.querySelectorAll('[contenteditable]').length)).toBe(0);
        const toolbarControls = await page.evaluate(() =>
            document.querySelectorAll('[data-role="playground-toolbar"]').length);
        expect(toolbarControls).toBeGreaterThan(0);
        // The toolbar sits outside the projection root, so a control is never a projected document node and can never
        // be mistaken for document content (directive §7.1: visually separate from normal document editing).
        expect(await page.evaluate(() =>
            document.querySelectorAll('#we-playground-stage div.we-flow [data-role="playground-toolbar"]').length)).toBe(0);
    });

    test('the published browser artifact works on its own against the page engine instance', async ({ page }) => {
        // The page has a projection of its own, so the independent session below can be proved not to disturb it.
        await loadSample(page, 'flow-basic');
        const engineUrl = await page.evaluate(() => document.querySelector('[data-role="playground-root"]')?.getAttribute('data-engine-module-url') ?? '');
        // The page resolves the fingerprinted asset URL to an absolute one before handing it to the module.
        expect(engineUrl).toMatch(/\/js\/engine\/index\./);

        const probe = await page.evaluate(async (urls: { browser: string; engine: string }) => {
            const browserModule = await import(urls.browser);
            const engine = await import(urls.engine);
            // One instance: the Playground's root is already registered in this very module object.
            const alreadyRegistered = engine.registeredRootCount();
            const session = new browserModule.EditorSession(engine);
            session.initialize();
            const opened = session.open(JSON.stringify({
                schema: 'djson',
                version: 2,
                minor: 0,
                layoutMode: 'flow',
                features: ['styles', 'sections'],
                sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: 'standalone browser layer' }] }] }],
            }));
            const rendered = session.render();
            const counts = {
                alreadyRegistered,
                openOk: opened.ok,
                renderOk: rendered?.ok ?? false,
                runs: rendered === null || rendered.root === null ? 0 : rendered.root.querySelectorAll('.we-run').length,
                text: rendered === null || rendered.root === null ? '' : (rendered.root.textContent ?? ''),
                projectionId: rendered?.projectionId ?? 0,
                runsAfterDispose: 0,
            };
            session.dispose();
            counts.runsAfterDispose = rendered === null || rendered.root === null ? 0 : rendered.root.querySelectorAll('.we-run').length;
            return counts;
        }, {
            browser: new URL('/js/browser/index.mjs', page.url()).href,
            engine: new URL(engineUrl, page.url()).href,
        });

        expect(probe.alreadyRegistered).toBe(1);
        expect(probe.openOk).toBe(true);
        expect(probe.renderOk).toBe(true);
        expect(probe.runs).toBe(1);
        expect(probe.text).toBe('standalone browser layer');
        expect(probe.projectionId).toBeGreaterThan(0);
        // The page's own projection is untouched by an independent session.
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.4-P.1-R1 (F04, F05, F06) and WE-M1.4-P.4.1-R1 (WP1): the browser's own file picker as the page's Open
// command, the host lifecycle, and the aggregate response budget on a live page.
//
// F04 is driven through the native control: Playwright hands the page a File the same way the OS picker does, so
// File.size is real, the change event is real, and no file contents travel through C# in either direction. P.4.1-R1
// makes that control the document toolbar's Open command itself, so the suite drives the whole workflow a person
// follows: press Open, the picker opens, a file is chosen, and the document opens without a second click.
//
// F05 is driven through the published entry's own attach contract, because a Blazor page only ever attaches one
// container with one engine URL: reattaching elsewhere is the only way to see whether the host it replaces was
// actually released rather than merely dropped.
// ---------------------------------------------------------------------------

const FILE_INPUT = '#we-playground-file';

/**
 * Press the page's Open control, choose a file in the picker it opens, and read the envelope the page publishes.
 *
 * The click is the browser-local user activation the native picker needs, and Playwright's filechooser event is how
 * the suite answers that picker the way a person would. The page's own change handler then issues the open command,
 * so what is waited for here is the page's report of the open rather than a result the suite asked for.
 */
async function openThroughPicker(
    page: import('@playwright/test').Page,
    name: string,
    buffer: Buffer,
): Promise<{ kind: string; outcome?: Record<string, unknown>; summary?: Record<string, unknown> } & Record<string, unknown>> {
    const before = await reportText(page);
    const chooserRequest = page.waitForEvent('filechooser');
    await page.locator(FILE_INPUT).first().click();
    const chooser = await chooserRequest;
    expect(await chooser.element().evaluate((node: Element) => node.getAttribute('id') ?? '')).toBe('we-playground-file');
    await chooser.setFiles([{ name, mimeType: 'application/json', buffer }]);
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    return JSON.parse(await reportText(page)) as never;
}

/** Press the page's Open control and dismiss the picker without choosing anything. */
async function cancelPicker(page: import('@playwright/test').Page): Promise<void> {
    const chooserRequest = page.waitForEvent('filechooser');
    await page.locator(FILE_INPUT).first().click();
    // The picker is answered by dismissal: setFiles is never called, which is what a person pressing Escape does.
    await chooserRequest;
}

/** How many files the page's Open control still holds. */
async function chosenFileCount(page: import('@playwright/test').Page): Promise<number> {
    return page.evaluate(() => {
        const control = document.querySelector('#we-playground-file') as HTMLInputElement | null;
        return control === null || control.files === null ? -1 : control.files.length;
    });
}

/** A document whose findings list is long enough that the per-record payload cap has to do real work. */
function manyBadBlocks(count: number): string {
    const blocks: string[] = [];
    for (let index = 0; index < count; index += 1) {
        blocks.push('{"id":"b' + index + '","type":"unknown' + index + '","content":[]}');
    }
    return '{"schema":"djson","version":2,"minor":0,"layoutMode":"flow","features":["styles","sections"],'
        + '"sections":[{"id":"s1","blocks":[' + blocks.join(',') + ']}]}';
}

test.describe('WE-M1.4-P.1-R1 Playground corrections', () => {
    // Each test gets a fresh page, so a replaced host cannot leak into the next case.
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    test('the document toolbar opens the browser picker instead of offering a second button (P.4.1-R1 WP1)', async ({ page }) => {
        await expect(page.locator(FILE_INPUT)).toHaveCount(1);
        await expect(page.locator(FILE_INPUT)).toHaveAttribute('type', 'file');
        await expect(page.locator(FILE_INPUT)).toHaveAttribute('data-role', 'playground-file');
        // The picker is the document toolbar's Open control, where a person looking for a document command will find
        // it, and there is no separate openFile button left behind.
        await expect(page.locator('[data-role="playground-doc-toolbar"] input[type="file"][data-role="playground-file"]')).toHaveCount(1);
        await expect(page.locator('[data-role="playground-command"][data-command="openFile"]')).toHaveCount(0);
        // Raw import stays available, inside developer tools and named for what it does.
        await expect(page.locator('#we-playground-open')).toHaveCount(1);
        await expect(page.locator('[data-role="playground-devtools-body"] [data-command="openSupplied"]')).toHaveCount(1);
        // And the samples are one dropdown rather than a row of buttons.
        await expect(page.locator('#we-playground-sample')).toHaveCount(1);
        await expect(page.locator('[data-role="playground-command"][data-command="sample"]')).toHaveCount(0);
    });

    test('a selected file opens through the canonical boundary (R1 F04)', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const canonical = await downloadedText(page);
        const before = await status(page);

        const result = await openThroughPicker(page, 'local-copy.djson', Buffer.from(canonical, 'utf8'));
        expect(result.kind).toBe('outcome');
        const outcome = result.outcome as Record<string, unknown>;
        expect(outcome.ok).toBe(true);
        expect(outcome.detail).toBe('opened the selected file');
        expect(outcome.code).toBeNull();

        const after = await status(page);
        expect(after.hasDocument).toBe('true');
        expect(Number(after.snapshotGeneration)).toBe(Number(before.snapshotGeneration) + 1);
        expect(after.snapshotIdentity).not.toBe(before.snapshotIdentity);
        // The document now in force is the file the browser handed over, byte for byte.
        expect(await downloadedText(page)).toBe(canonical);
        // And what crossed into C# was scalars plus a bounded findings list, never the document.
        expect(Number(outcome.responseBytes)).toBeLessThanOrEqual(64 * 1024);
        // The picker's selection is spent once the attempt completes. A file input reports a change only when its value
        // differs, so a control left holding the file that was just opened would make a second pick of that file a silent
        // no-op for a real person; the suite cannot observe that directly (Playwright always dispatches the change),
        // which is why the cleared control is what is pinned here.
        expect(await chosenFileCount(page)).toBe(0);
    });

    test('an invalid file is refused and the document in force is unchanged (R1 F04)', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const before = await status(page);
        const canonical = await downloadedText(page);

        const result = await openThroughPicker(page, 'broken.djson', Buffer.from('not json at all', 'utf8'));
        const outcome = result.outcome as Record<string, unknown>;
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('playground.documentRefused');
        expect(outcome.classification).not.toBe('accepted');

        const after = await status(page);
        expect(after.snapshotIdentity).toBe(before.snapshotIdentity);
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
        expect(after.hasDocument).toBe('true');
        // A refused open paints nothing: the projection the developer was looking at is still the one on the page.
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
        expect(await downloadedText(page)).toBe(canonical);
    });

    test('an oversized file is refused on its size before its contents are read (R1 F04)', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const before = await status(page);

        // The import allowance is 2 MiB. This file is larger, so the size check must refuse it without a decode,
        // which is why the report quotes both numbers rather than a parse error.
        const huge = Buffer.from('x'.repeat(2 * 1024 * 1024 + 4096), 'utf8');
        const result = await openThroughPicker(page, 'huge.djson', huge);

        const outcome = result.outcome as Record<string, unknown>;
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('playground.oversizeImport');
        expect(String(outcome.detail)).toContain('the file was not read');
        expect(String(outcome.detail)).toContain('import allowance of 2097152');

        const after = await status(page);
        expect(after.snapshotIdentity).toBe(before.snapshotIdentity);
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
    });

    test('canceling the picker leaves the current document and session state alone (P.4.1-R1 WP1)', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const before = await status(page);
        const reportBefore = await reportText(page);

        await cancelPicker(page);

        // Dismissing the picker is not a document action at all: the page publishes nothing, and the document the person
        // was editing is still the one on the page.
        expect(await reportText(page)).toBe(reportBefore);
        const after = await status(page);
        expect(after.snapshotIdentity).toBe(before.snapshotIdentity);
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
        expect(after.hasDocument).toBe('true');
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
        expect(await chosenFileCount(page)).toBe(0);
    });

    test('choosing the same file again opens it again (P.4.1-R1 WP1)', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const canonical = await downloadedText(page);

        const first = await openThroughPicker(page, 'same-file.djson', Buffer.from(canonical, 'utf8'));
        expect((first.outcome as Record<string, unknown>).ok).toBe(true);
        const afterFirst = await status(page);

        const second = await openThroughPicker(page, 'same-file.djson', Buffer.from(canonical, 'utf8'));
        expect((second.outcome as Record<string, unknown>).ok).toBe(true);
        const afterSecond = await status(page);
        expect(Number(afterSecond.snapshotGeneration)).toBe(Number(afterFirst.snapshotGeneration) + 1);
        expect(await downloadedText(page)).toBe(canonical);
    });

    // The app root this test navigates away to is the article editor's own page, whose handler blocks on outbound
    // article-service calls. In a sandbox without that service the request alone costs 23-26 s, which leaves this
    // test within a fraction of a second of the default 30 s cap even at the reviewed baseline. What the test
    // asserts is host, root and projection counts, not wall time, so it gets its own cap instead of a weaker wait.
    test('navigating away and back leaves one host, one root and one projection (R1 F05)', async ({ page }) => {
        // The app root this test navigates away to is the article editor's own page, whose handler blocks on outbound
        // article-service calls. In a sandbox without that service the request alone costs 23-26 s, which leaves this
        // test within a fraction of a second of the default 30 s cap even at the reviewed baseline. What the test
        // asserts is host, root and projection counts, not wall time, so it gets its own cap instead of a weaker wait.
        test.setTimeout(90_000);

        await loadSample(page, 'flow-basic');
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);

        await page.goto(new URL('/', page.url()).href);
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');

        // The returned page is a fresh document: nothing the previous Playground held survives into it, and the new
        // page attaches exactly one host to its own stage.
        expect(await page.locator('[data-role="playground-stage"]').count()).toBe(1);
        expect((await stageCounts(page)).elements).toBe(1);

        const result = await loadSample(page, 'flow-basic');
        expect((result.outcome as Record<string, unknown>).ok).toBe(true);
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');
    });

    test('reattaching to another container and another engine URL releases the host it replaces (R1 F05)', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const engineUrl = await page.evaluate(() =>
            document.querySelector('[data-role="playground-root"]')?.getAttribute('data-engine-module-url') ?? '');
        expect(engineUrl).toMatch(/\/js\/engine\/index\.[a-z0-9]+\.mjs$/);

        // The engine is also served at its plain path, which the server resolves to the same fingerprinted file, so
        // that URL alone is not a second module. A query string is: the browser keys its module map on the full URL,
        // which is what makes "the old host released its root" observable rather than inferred. The Playground module
        // itself is imported by URL only to reach the published entry; the page's own controls drive the same module
        // instance, because the browser has already cached it under the URL the page loaded.
        const otherEngineUrl = new URL('/js/engine/index.mjs?probe=1', page.url()).href;
        expect(otherEngineUrl).not.toBe(engineUrl);

        // The page imported the fingerprinted Playground URL; importing that same URL again returns the module object
        // the page already holds, which is the only way to drive the module-level attach contract.
        const playgroundUrl = await page.evaluate(() => {
            const entries = performance.getEntriesByType('resource').map((entry) => entry.name);
            const matches = entries.filter((url) => /\/js\/playground\/index[^/]*\.mjs$/.test(url));
            return matches.length > 0 ? matches[matches.length - 1] : '';
        });
        expect(playgroundUrl).not.toBe('');

        const probe = await page.evaluate(async (urls: { playground: string; pageEngine: string; otherEngine: string }) => {
            const playground = await import(urls.playground);
            const pageEngine = await import(urls.pageEngine);
            const otherEngine = await import(urls.otherEngine);
            const before = { pageEngine: pageEngine.registeredRootCount(), otherEngine: otherEngine.registeredRootCount() };

            const other = document.createElement('div');
            other.id = 'we-playground-alt-stage';
            other.setAttribute('data-role', 'playground-stage');
            document.body.appendChild(other);

            // CP0 C02: the published entry now takes an attachment token from its caller, because a disposal has to be
            // able to invalidate an attachment that is still importing its engine module. The probe supplies one per
            // attachment, which is what the Blazor component does with its own per-instance token.
            const reattached = await playground.wePlaygroundAttach(urls.otherEngine, 'we-playground-alt-stage', 'r1-alt-attachment');
            // A freshly attached host projects nothing until it is given a document, so the new stage is opened once
            // before its children are counted. What is being proved is that the projection belongs to the new host's
            // stage and that the stage the replaced host owned was emptied.
            const openedNow = await playground.wePlaygroundCommand(urls.otherEngine, 'new', null, 'r1-alt-attachment');
            const replaced = {
                attachedNow: reattached.attachedNow,
                openedOk: (openedNow as { outcome?: { ok?: boolean } }).outcome?.ok === true,
                pageEngine: pageEngine.registeredRootCount(),
                otherEngine: otherEngine.registeredRootCount(),
                oldStageChildren: document.querySelector('#we-playground-stage')?.children.length ?? -1,
                newStageChildren: other.children.length,
            };

            // Put the page back the way it was, so its own controls keep working afterwards. The page's own component
            // holds a different token, which is fine: only `detach` is owned by the token, and the commands the page
            // clicks are owned by the engine URL the host was attached with.
            const restored = await playground.wePlaygroundAttach(urls.pageEngine, 'we-playground-stage', 'r1-page-attachment');
            other.remove();
            return {
                before,
                replaced,
                restoredAttachedNow: restored.attachedNow,
                restoredPageEngine: pageEngine.registeredRootCount(),
                restoredOtherEngine: otherEngine.registeredRootCount(),
            };
        }, { playground: playgroundUrl, pageEngine: engineUrl, otherEngine: otherEngineUrl });

        expect(probe.before).toEqual({ pageEngine: 1, otherEngine: 0 });
        // The replaced host is disposed rather than dropped: its root is gone from the engine it was built on and its
        // projection is off the page, while the new host has claimed one root in the engine it was just handed and
        // projects into the container it was given.
        expect(probe.replaced.attachedNow).toBe(true);
        expect(probe.replaced.openedOk).toBe(true);
        expect(probe.replaced.pageEngine).toBe(0);
        expect(probe.replaced.otherEngine).toBe(1);
        expect(probe.replaced.oldStageChildren).toBe(0);
        expect(probe.replaced.newStageChildren).toBeGreaterThan(0);
        expect(probe.restoredAttachedNow).toBe(true);
        expect(probe.restoredPageEngine).toBe(1);
        expect(probe.restoredOtherEngine).toBe(0);

        // The page recovered: its own controls drive the host now attached to its own stage. A different sample is
        // used so the report is observably new - the restored host starts at generation 1, which would otherwise
        // reproduce the report this test opened with byte for byte.
        await loadSample(page, 'flow-structure');
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');
    });

    test('a detached Playground revokes the export URL it offered (R1 F05)', async ({ page }) => {
        await loadSample(page, 'flow-basic');
        const exported = await clickCommand(page, 'export');
        const url = String(exported.downloadUrl);
        expect(url).toMatch(/^blob:/);
        expect(await page.evaluate((target: string) => fetch(target).then((response) => response.ok), url)).toBe(true);

        await clickCommand(page, 'detach');
        expect(await page.evaluate((target: string) =>
            fetch(target).then(() => 'readable').catch(() => 'revoked'), url)).toBe('revoked');
    });

    test('the diagnostic window fills to its record allowance with every field capped (R1 F06)', async ({ page }) => {
        // Enough refusals to pass the record allowance (200), each one carrying a findings list long enough that the
        // per-record payload cap has to do real work. This is the case the aggregate budget must survive without the
        // page losing its connection: many records, each individually capped.
        test.setTimeout(240_000);

        const records = async () => Number((await status(page)).diagnosticRecords);
        const before = await records();
        const badDocument = manyBadBlocks(300);
        const attempts = 200 - before + 8;

        for (let attempt = 0; attempt < attempts; attempt += 1) {
            await supplyDocument(page, badDocument);
            await page.locator(OPEN_COMMAND).first().click();
        }
        // One refusal of a different kind at the end, so the window's tail can be identified rather than assumed.
        await supplyDocument(page, 'not json at all final');
        await page.locator(OPEN_COMMAND).first().click();
        // The store stops at the allowance rather than growing with the session.
        await expect.poll(records, { timeout: 60_000 }).toBe(200);

        // The record count saturates at the allowance before the last of the clicks above has published its report, so
        // the diagnostics control is clicked while earlier command chains are still landing. Waiting for *any* report
        // change can therefore observe one of those queued open envelopes (kind `outcome`) instead of the diagnostics
        // envelope. The page publishes command results in click order, so this waits for the diagnostics envelope itself.
        const listed = await clickCommandAwaitingKind(page, 'diagnostics', 'diagnostics');
        expect(listed.kind).toBe('diagnostics');
        const published = (listed.diagnostics ?? []) as Record<string, unknown>[];
        expect(Number(listed.diagnosticsTotal)).toBe(before + attempts + 1);
        expect(Number(listed.diagnosticsDropped)).toBe(before + attempts + 1 - 200);
        // The record allowance keeps a window of 200, and the response budget keeps that window inside one message:
        // the published tail is shorter than the window, and the difference is reported rather than hidden.
        expect(Number(listed.diagnosticsRetained)).toBeLessThan(200);
        expect(Number(listed.diagnosticsRetained)).toBeGreaterThan(0);
        expect(Number(listed.diagnosticsOmitted)).toBe(200 - Number(listed.diagnosticsRetained));
        expect(Number(listed.diagnosticsRetained) + Number(listed.diagnosticsOmitted))
            .toBe(Number(listed.diagnosticsTotal) - Number(listed.diagnosticsDropped));
        expect(published.length).toBe(Number(listed.diagnosticsRetained));
        // The budget was used, not abandoned: the response is inside it but close enough to it that the cap is doing
        // real work rather than dropping records early for some other reason.
        expect(Number(listed.diagnosticsBytes)).toBeLessThanOrEqual(64 * 1024);
        expect(Number(listed.diagnosticsBytes)).toBeGreaterThan(32 * 1024);
        // No single record may be unbounded text: the 300-block findings list is capped inside its record, which is
        // why the longest published detail sits at the payload allowance rather than below it.
        const details = published.map((record) => String(record.detail));
        const longest = Math.max(...details.map((detail) => detail.length));
        expect(longest).toBeLessThanOrEqual(512);
        expect(longest).toBeGreaterThan(400);
        // The tail the developer sees is the most recent activity, kept in chronological order.
        expect(details[details.length - 1]).toContain('classification syntax:');

        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');
    });

    test('an inspector view is bounded in serialized bytes, not only characters (R1 F06)', async ({ page }) => {
        // The character allowance is the right bound for what a developer reads and the wrong one for what the transport
        // carries: the interop encoder turns every non-ASCII code unit into a six-byte escape. This document sits inside
        // every character allowance - it is fully displayable - while its view is several times the byte budget, which
        // is the shape of message that disconnects the page's WebSocket.
        test.setTimeout(180_000);

        const paragraph = '中'.repeat(3_000);
        const blocks = Array.from({ length: 10 }, (unused, index) =>
            '{"id":"p' + index + '","type":"paragraph","content":[{"text":"' + paragraph + '"}]}').join(',');
        const heavy = '{"schema":"djson","version":2,"minor":0,"layoutMode":"flow","features":["styles","sections"],'
            + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';

        await supplyDocument(page, heavy);
        const opened = (await clickCommand(page, 'openSupplied')).outcome as Record<string, unknown>;
        expect(opened.ok).toBe(true);

        const inspected = await clickCommand(page, 'inspect');
        expect(inspected.kind).toBe('inspect');
        const view = inspected.inspect as Record<string, unknown>;
        expect(view.ok).toBe(true);
        // The view the page receives is inside the aggregate budget even though the document is inside every character
        // allowance, and the characters the budget left out are counted rather than silently dropped.
        expect(Number(view.responseBytes)).toBeLessThanOrEqual(64 * 1024);
        expect(Number(view.charsOmitted)).toBeGreaterThan(0);
        expect(view.truncated).toBe(true);
        expect(Number(view.shownChars)).toBe(String(view.text).length);
        expect(Number(view.totalChars)).toBeGreaterThan(Number(view.shownChars));
        // The reported size is an upper bound on the record as published, counters included.
        expect(JSON.stringify(view).length).toBeLessThanOrEqual(Number(view.responseBytes));

        // The canonical document is untouched by the response bound: what was refused is a message, not the text. The
        // download stays whole, which is why the export never offers a truncated file.
        const exported = await clickCommand(page, 'export');
        expect(exported.kind).toBe('export');
        expect(Number(exported.chars)).toBeGreaterThan(30_000);
        expect(exported.ok).toBe(true);
        expect(await downloadText(page, exported)).toHaveLength(Number(exported.chars));
        expect(Number(exported.responseBytes)).toBeLessThanOrEqual(64 * 1024);

        // The diagnostic window keeps its own invariants under the same budget: the counters add up over the records the
        // record allowance still holds, the published array is exactly what the byte budget retained, and the whole
        // response is inside the budget.
        const listed = await clickCommand(page, 'diagnostics');
        expect(listed.kind).toBe('diagnostics');
        const published = (listed.diagnostics ?? []) as Record<string, unknown>[];
        expect(Number(listed.diagnosticsBytes)).toBeLessThanOrEqual(64 * 1024);
        expect(Number(listed.diagnosticsRetained) + Number(listed.diagnosticsOmitted))
            .toBe(Number(listed.diagnosticsTotal) - Number(listed.diagnosticsDropped));
        expect(published.length).toBe(Number(listed.diagnosticsRetained));

        // Still responsive: the WebSocket survived a response that was deliberately capped rather than allowed to grow.
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');
        const after = await loadSample(page, 'flow-basic');
        expect((after.outcome as Record<string, unknown>).ok).toBe(true);
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
    });

    test.describe('WE-M1.4-P.2-CP0 closure', () => {
        // Each test gets a fresh page, so an attachment started by one case cannot leak into the next.
        test.beforeEach(async ({ page }) => {
            await page.goto(PAGE_URL);
            await page.waitForSelector('[data-role="playground-root"]');
            await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
            await openDeveloperTools(page);
        });

        // The fingerprinted URLs the page actually fetched. These are the module identities the browser resolved
        // through Blazor's import map, so they are what a shared-module claim has to be measured against.
        async function moduleUrls(page: import('@playwright/test').Page): Promise<{ playground: string; browser: string; engine: string }> {
            const urls = await page.evaluate(() => {
                const seen = (pattern: RegExp) => performance.getEntriesByType('resource')
                    .map((entry) => entry.name)
                    .find((name) => pattern.test(name)) ?? '';
                return {
                    playground: seen(/\/js\/playground\/index[^/]*\.mjs$/),
                    browser: seen(/\/js\/browser\/index[^/]*\.mjs$/),
                    engine: document.querySelector('[data-role="playground-root"]')?.getAttribute('data-engine-module-url') ?? '',
                };
            });
            expect(urls.playground).not.toBe('');
            expect(urls.browser).not.toBe('');
            expect(urls.engine).not.toBe('');
            return urls;
        }

        // The page's controls answer with an envelope; the ok flag lives on the outcome inside it.
        async function runOk(page: import('@playwright/test').Page, command: string, argument?: string): Promise<void> {
            const result = await clickCommand(page, command, argument);
            expect(result.kind).toBe('outcome');
            expect((result.outcome as Record<string, unknown>).ok).toBe(true);
        }

        // CP0 C02: an attachment token is what identifies an attachment attempt, so a disposal that lands while
        // the engine module is still being imported has something to invalidate. The page's own host is detached
        // first, which leaves no published host for the pending attachment to be confused with; the attach is then
        // started and left unawaited while the disposal is issued against it.
        test('a disposal during engine import leaves no host, no root and no projection', async ({ page }) => {
            await sampleOk(page, 'flow-basic');
            expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');

            const urls = await moduleUrls(page);

            // The component's own disposal, so nothing is published when the pending attachment starts.
            expect((await clickCommand(page, 'detach')).kind).toBe('summary');

            const outcome = await page.evaluate(async ({ urls, id, token }) => {
                const playground = await import(urls.playground);
                const engine = await import(urls.engine);
                const stage = document.createElement('div');
                stage.id = id;
                document.body.appendChild(stage);
                // The attach suspends at its dynamic import; the disposal is issued against the attempt it started.
                const attempt = playground.wePlaygroundAttach(urls.engine, id, token);
                const disposal = await playground.wePlaygroundCommand(urls.engine, 'detach', null, token);
                const attached = await attempt;
                return {
                    disposal,
                    attached,
                    roots: engine.registeredRootCount(),
                    stageChildren: stage.childElementCount,
                    pageStageChildren: document.querySelector('#we-playground-stage')?.childElementCount ?? -1,
                };
            }, { urls, id: 'we-playground-c02-pending', token: 'c02-pending' });

            expect(outcome.disposal.kind).toBe('summary');
            expect(outcome.attached.attachedNow).toBe(false);
            expect(outcome.attached.error).toContain('superseded');
            expect(outcome.roots).toBe(0);
            expect(outcome.stageChildren).toBe(0);
            expect(outcome.pageStageChildren).toBe(0);

            // The refusal is scoped to the superseded attempt: a fresh attachment still works, and the module is
            // not left in a state where nothing can be published.
            const recovered = await page.evaluate(async ({ urls, id, token }) => {
                const playground = await import(urls.playground);
                const engine = await import(urls.engine);
                const attached = await playground.wePlaygroundAttach(urls.engine, id, token);
                const released = await playground.wePlaygroundCommand(urls.engine, 'detach', null, token);
                return { attached, released, roots: engine.registeredRootCount() };
            }, { urls, id: 'we-playground-c02-pending', token: 'c02-recover' });

            expect(recovered.attached.attachedNow).toBe(true);
            expect(recovered.released.kind).toBe('summary');
            expect(recovered.roots).toBe(0);
        });

        // CP0 C02: container identity, not container ID. The element the caller named is gone by the time the
        // engine import resolves, so publishing a host for it would project into a detached node.
        test('a same-ID container replacement during attachment is refused', async ({ page }) => {
            await sampleOk(page, 'flow-basic');

            const urls = await moduleUrls(page);
            const attached = await page.evaluate(async ({ urls, id }) => {
                const playground = await import(urls.playground);
                const engine = await import(urls.engine);
                const stage = document.createElement('div');
                stage.id = id;
                document.body.appendChild(stage);
                const attempt = playground.wePlaygroundAttach(urls.engine, id, 'c02-sameid');
                // Synchronous surgery lands before the suspended import resolves: the ID is still in the page,
                // but the element the caller named is no longer the element in the page.
                const original = document.getElementById(id) as HTMLElement;
                original.replaceWith(original.cloneNode(true));
                const result = await attempt;
                return {
                    result,
                    roots: engine.registeredRootCount(),
                    stageChildren: stage.childElementCount,
                };
            }, { urls, id: 'we-playground-c02-sameid' });

            expect(attached.result.attachedNow).toBe(false);
            expect(attached.result.error).toContain('no longer in the page');
            // The refused attachment released nothing: the page's own host is untouched, still owns its root,
            // and still answers its own controls.
            expect(attached.roots).toBe(1);
            expect(attached.stageChildren).toBe(0);
            await sampleOk(page, 'flow-basic');
            expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');
        });

        // CP0 C02: an obsolete component's delayed disposal must not release a newer component's host.
        test('a delayed obsolete disposal cannot release a newer attachment', async ({ page }) => {
            const urls = await moduleUrls(page);

            const probe = await page.evaluate(async ({ urls }) => {
                const playground = await import(urls.playground);
                const engine = await import(urls.engine);
                const oldStage = document.createElement('div');
                oldStage.id = 'we-playground-c02-old';
                document.body.appendChild(oldStage);
                const newStage = document.createElement('div');
                newStage.id = 'we-playground-c02-new';
                document.body.appendChild(newStage);
                const first = await playground.wePlaygroundAttach(urls.engine, 'we-playground-c02-old', 'c02-obsolete');
                const second = await playground.wePlaygroundAttach(urls.engine, 'we-playground-c02-new', 'c02-newer');
                // A freshly attached host projects nothing until it is given a document, so the newer attachment is
                // opened once before its projection is used as evidence that it is still in force.
                const opened = await playground.wePlaygroundCommand(urls.engine, 'new', null, 'c02-newer');
                const obsolete = await playground.wePlaygroundCommand(urls.engine, 'detach', null, 'c02-obsolete');
                const afterObsolete = {
                    roots: engine.registeredRootCount(),
                    newStageChildren: newStage.childElementCount,
                };
                // A second delayed disposal from the same obsolete component is refused the same way.
                const obsoleteAgain = await playground.wePlaygroundCommand(urls.engine, 'detach', null, 'c02-obsolete');
                const current = await playground.wePlaygroundCommand(urls.engine, 'detach', null, 'c02-newer');
                const afterCurrent = {
                    roots: engine.registeredRootCount(),
                    newStageChildren: newStage.childElementCount,
                };
                // With nothing live and nothing in flight, a further disposal is the accepted refusal rather than a
                // second release: it must not throw, and it must not dispose the newer attachment's state again.
                const again = await playground.wePlaygroundCommand(urls.engine, 'detach', null, 'c02-newer');
                oldStage.remove();
                newStage.remove();
                return { first, second, opened, obsolete, obsoleteAgain, current, again, afterObsolete, afterCurrent };
            }, { urls });

            expect(probe.first.attachedNow).toBe(true);
            expect(probe.second.attachedNow).toBe(true);
            expect((probe.opened.outcome as Record<string, unknown>).ok).toBe(true);
            expect(probe.obsolete.kind).toBe('refusal');
            expect(probe.obsolete.code).toBe('playground.staleGeneration');
            expect(probe.afterObsolete.roots).toBe(1);
            expect(probe.afterObsolete.newStageChildren).toBeGreaterThan(0);
            expect(probe.obsoleteAgain.kind).toBe('refusal');
            expect(probe.current.kind).toBe('summary');
            expect(probe.afterCurrent.roots).toBe(0);
            expect(probe.afterCurrent.newStageChildren).toBe(0);
            expect(probe.again.kind).toBe('refusal');
        });

        // CP0-WP2: the Playground artifact imports the shared browser module instead of embedding a copy of it,
        // so the page has exactly one browser infrastructure instance. Patching the prototype of the module the
        // browser resolved for the shared specifier has to change what the Playground's own render produces; an
        // embedded copy would be unaffected by the patch.
        test('the Playground and the standalone browser layer share one module instance', async ({ page }) => {
            await sampleOk(page, 'flow-basic');

            const urls = await moduleUrls(page);
            const patched = await page.evaluate(async ({ browserUrl }) => {
                const browser = await import(browserUrl);
                const original = browser.EditorSession.prototype.render;
                let calls = 0;
                browser.EditorSession.prototype.render = function (this: unknown) {
                    calls += 1;
                    const outcome = original.call(this);
                    if (outcome !== null) {
                        outcome.root.setAttribute('data-we-cp0-identity', 'shared');
                    }
                    return outcome;
                };
                return { originalName: original.name, calls };
            }, { browserUrl: urls.browser });
            expect(patched.originalName).toBe('render');

            // The page's own refresh control re-renders through the Playground's session, which reaches the
            // patched prototype only if the Playground is using the module the browser already resolved.
            const refreshed = await clickCommand(page, 'refresh');
            expect(refreshed.kind).toBe('outcome');
            expect((refreshed.outcome as Record<string, unknown>).ok).toBe(true);
            await expect(page.locator('#we-playground-stage [data-we-cp0-identity]')).toHaveCount(1);

            // The served artifacts agree: the Playground imports the shared specifier, and the browser layer's
            // own payload is not duplicated inside it.
            // The renderer's own stylesheet rule, present only in the browser layer's artifact. Minification keeps it
            // verbatim, so it identifies which artifact carries which payload.
            const artifacts = await page.evaluate(async ({ playgroundUrl, browserUrl, rule }) => {
                const text = async (url: string) => (await fetch(url, { cache: 'reload' })).text();
                const playground = await text(playgroundUrl);
                const browser = await text(browserUrl);
                return {
                    playgroundImportsShared: /from\s+["']\.\.\/browser\/index\.mjs["']/.test(playground),
                    playgroundImportCount: (playground.match(/from\s+["']\.\.\/browser\/index\.mjs["']/g) ?? []).length,
                    playgroundCarriesBrowserPayload: playground.includes(rule),
                    browserCarriesOwnPayload: browser.includes(rule),
                };
            }, { playgroundUrl: urls.playground, browserUrl: urls.browser, rule: BROWSER_RULE });

            expect(artifacts.playgroundImportsShared).toBe(true);
            expect(artifacts.playgroundImportCount).toBe(1);
            expect(artifacts.playgroundCarriesBrowserPayload).toBe(false);
            expect(artifacts.browserCarriesOwnPayload).toBe(true);

            // One engine instance and one root for the whole page, before and after the shared-module probe.
            expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');
            await sampleOk(page, 'flow-basic');
            expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('1');
        });
    });
});

test.describe('WE-M1.4-P.2b coordinate bridge in the served browser', () => {
    // Each test gets a fresh page, so a projection built by one case cannot answer another case's probe.
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    async function runOk(page: import('@playwright/test').Page, command: string, argument?: string): Promise<void> {
        const result = await clickCommand(page, command, argument);
        expect(result.kind).toBe('outcome');
        expect((result.outcome as Record<string, unknown>).ok).toBe(true);
    }

    // The fingerprinted URLs the page actually fetched. The artifact assertions below are made against what the browser
    // really loaded, which is the only thing a claim about "the served browser artifact" can mean.
    async function servedUrls(page: import('@playwright/test').Page): Promise<{ playground: string; browser: string }> {
        const urls = await page.evaluate(() => {
            const seen = (pattern: RegExp) => performance.getEntriesByType('resource')
                .map((entry) => entry.name)
                .find((name) => pattern.test(name)) ?? '';
            return {
                playground: seen(/\/js\/playground\/index[^/]*\.mjs$/),
                browser: seen(/\/js\/browser\/index[^/]*\.mjs$/),
            };
        });
        expect(urls.playground).not.toBe('');
        expect(urls.browser).not.toBe('');
        return urls;
    }

    /**
     * Type one coordinate into the page's probe control and click the page's probe button.
     *
     * The inspect click is a sentinel, not part of the behaviour under test: two identical probe requests publish
     * identical JSON, so the page's report area would not change and the wait would have nothing to observe.
     */
    async function probeReport(page: import('@playwright/test').Page, request: string): Promise<Record<string, unknown>> {
        await page.locator('#we-playground-probe').fill(request);
        await clickCommand(page, 'inspect');
        await page.locator('[data-role="playground-command"][data-command="probe"]').first().click();
        await expect.poll(() => report(page).then((value) => String(value.kind)), { timeout: 20_000 }).toBe('probe');
        return await report(page);
    }

    function probeOf(envelope: Record<string, unknown>): Record<string, unknown> {
        expect(envelope.kind).toBe('probe');
        return envelope.probe as Record<string, unknown>;
    }

    // A one-block flow document carrying exactly the text under test, so the coordinate being probed is a fact about
    // this document rather than about the sample set.
    function singleParagraph(text: string): string {
        return JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text }] }] }],
        });
    }

    test('the page offers a coordinate probe, and a request it cannot parse is refused', async ({ page }) => {
        await sampleOk(page, 'flow-basic');
        await expect(page.locator('[data-role="playground-command"][data-command="probe"]')).toHaveCount(1);
        await expect(page.locator('#we-playground-probe')).toHaveCount(1);
        // A probe control is not an editing surface: nothing on the page becomes contenteditable because one exists.
        // WE-M1.4-P.4.1-R1 (WP2): the Playground enables editing when it attaches, so the case turns editing off first
        // and then makes the assertion, which is still about the probe control rather than about the page's default.
        await disableEditing(page);
        expect(await page.evaluate(() => document.querySelectorAll('[contenteditable]').length)).toBe(0);

        const empty = probeOf(await probeReport(page, ''));
        expect(empty.ok).toBe(false);
        expect(empty.code).toBe('playground.invalidPosition');
        expect(empty.reason).toBe('no probe request was entered');
        expect(empty.direction).toBe(null);

        const malformed = probeOf(await probeReport(page, 'not json'));
        expect(malformed.reason).toBe('the probe request is not JSON');

        // Affinity is required at the bridge boundary: the layer does not choose a default side of a boundary.
        const noAffinity = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":1}'));
        expect(noAffinity.reason).toBe('the probe affinity must be upstream or downstream');
        expect(noAffinity.ok).toBe(false);
    });

    test('DOM coordinates in the served projection become canonical coordinates', async ({ page }) => {
        await sampleOk(page, 'flow-basic');

        // "The quick brown fox" is the first run of the first paragraph: root > section > p > span > text.
        const ascii = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":5,"affinity":"downstream"}'));
        expect(ascii.ok).toBe(true);
        expect(ascii.containerPath).toBe('sections/0, blocks/0');
        expect(ascii.logicalOffset).toBe(5);
        expect(ascii.domPath).toEqual([0, 0, 0, 0]);
        expect(ascii.domOffset).toBe(5);
        expect(ascii.nodeKind).toBe('run');
        expect(ascii.nodeAddressable).toBe(true);
        expect(ascii.caret).toBe(true);
        expect(ascii.indexAvailable).toBe(true);
        expect(Number(ascii.steps)).toBeGreaterThan(0);
        expect(Number(ascii.delegatedCalls)).toBeGreaterThanOrEqual(1);

        // The bold run starts at canonical 20 because the line break contributes one logical unit of its own, and the
        // fox run ends at 19. These are the two spellings of one boundary, kept apart by affinity rather than snapped
        // together.
        const boldStart = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,2,0],"offset":0,"affinity":"downstream"}'));
        expect(boldStart.logicalOffset).toBe(20);
        const foxEnd = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":19,"affinity":"upstream"}'));
        expect(foxEnd.logicalOffset).toBe(19);

        // The fourth paragraph's last run starts at 23 (6+6+1+5+1+3+1), and the third paragraph's second text run
        // starts at 11 because the tab is one logical unit: three code points into it is canonical 14.
        const deferredStart = probeOf(await probeReport(page, '{"direction":"dom","path":[0,3,7,0],"offset":0,"affinity":"downstream"}'));
        expect(deferredStart.logicalOffset).toBe(23);
        expect(deferredStart.nodeKind).toBe('run');
        const tabbed = probeOf(await probeReport(page, '{"direction":"dom","path":[0,2,2,0],"offset":3,"affinity":"downstream"}'));
        expect(tabbed.containerPath).toBe('sections/0, blocks/2');
        expect(tabbed.logicalOffset).toBe(14);

        // A line break is owned by the projection and has no addressable interior, so it is refused rather than
        // resolved to one of the boundaries beside it.
        const lineBreak = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,1],"offset":0,"affinity":"downstream"}'));
        expect(lineBreak.ok).toBe(false);
        expect(lineBreak.code).toBe('playground.positionUnmappable');
        expect(lineBreak.logicalOffset).toBe(null);
    });

    test('the empty paragraph affordance carries a coordinate both ways and never enters the export', async ({ page }) => {
        await sampleOk(page, 'flow-basic');

        const affordance = probeOf(await probeReport(page, '{"direction":"dom","path":[0,1,0],"offset":0,"affinity":"downstream"}'));
        expect(affordance.ok).toBe(true);
        expect(affordance.containerPath).toBe('sections/0, blocks/1');
        expect(affordance.logicalOffset).toBe(0);
        expect(affordance.nodeKind).toBe('affordance');
        expect(affordance.nodeAddressable).toBe(true);
        expect(affordance.atContainerStart).toBe(true);
        expect(affordance.atContainerEnd).toBe(true);

        const back = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/1"],"offset":0,"affinity":"upstream"}'));
        expect(back.ok).toBe(true);
        expect(back.domPath).toEqual([0, 1, 0]);
        expect(back.domOffset).toBe(0);
        expect(back.nodeKind).toBe('affordance');

        // The affordance is presentation-only: it is in the served DOM and absent from the canonical document the page
        // offers for download.
        await expect(page.locator('#we-playground-stage [data-we-role="caret-affordance"]')).toHaveCount(1);
        const canonicalText = await downloadedText(page);
        const canonical = JSON.parse(canonicalText) as {
            sections: { id: string; blocks: { id: string; type?: string; content?: unknown[] }[] }[];
        };
        const p2 = canonical.sections[0].blocks.find((block) => block.id === 'p2');
        expect(p2?.type).toBe('paragraph');
        expect(p2?.content ?? []).toEqual([]);
        // The affordance's own vocabulary appears nowhere in the canonical document the page offers.
        expect(canonicalText).not.toContain('caret');

        // An offset beyond the empty paragraph's length is refused; it is not clamped to the affordance.
        const beyond = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/1"],"offset":1,"affinity":"downstream"}'));
        expect(beyond.ok).toBe(false);
        expect(beyond.logicalOffset).toBe(null);
    });

    test('affinity decides which of two equivalent boundary spellings is returned', async ({ page }) => {
        await sampleOk(page, 'flow-basic');

        // Canonical 6 in the fourth paragraph is the boundary between "plain " and "italic".
        const down = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/3"],"offset":6,"affinity":"downstream"}'));
        expect(down.ok).toBe(true);
        expect(down.domPath).toEqual([0, 3, 1, 0]);
        expect(down.domOffset).toBe(0);
        const up = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/3"],"offset":6,"affinity":"upstream"}'));
        expect(up.ok).toBe(true);
        expect(up.domPath).toEqual([0, 3, 0, 0]);
        expect(up.domOffset).toBe(6);

        // Beside an atomic inline item there is no text node to place a caret in, so the boundary is the paragraph
        // element with a child index - and the two affinities still name different sides of the break.
        const beforeBreak = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":19,"affinity":"downstream"}'));
        expect(beforeBreak.domPath).toEqual([0, 0]);
        expect(beforeBreak.domOffset).toBe(1);
        expect(beforeBreak.nodeKind).toBe('container');
        const afterBreak = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":20,"affinity":"upstream"}'));
        expect(afterBreak.domPath).toEqual([0, 0]);
        expect(afterBreak.domOffset).toBe(2);

        // The container's own end: downstream names the child boundary after the last child, upstream names the end of
        // the last text run. Both report the container end the engine reported.
        const endDown = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":43,"affinity":"downstream"}'));
        expect(endDown.domPath).toEqual([0, 0]);
        expect(endDown.domOffset).toBe(3);
        expect(endDown.atContainerEnd).toBe(true);
        const endUp = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":43,"affinity":"upstream"}'));
        expect(endUp.domPath).toEqual([0, 0, 2, 0]);
        expect(endUp.domOffset).toBe(23);
        expect(endUp.atContainerEnd).toBe(true);
    });

    test('a caret inside a grapheme cluster is refused with its bounds instead of snapped', async ({ page }) => {
        await supplyDocument(page, singleParagraph('e\u0300x'));
        await runOk(page, 'openSupplied');

        // "e" plus a combining mark is one grapheme cluster, so canonical 1 is a real coordinate and not a caret.
        const interior = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":1,"affinity":"downstream"}'));
        expect(interior.ok).toBe(false);
        expect(interior.code).toBe('playground.positionUnmappable');
        expect(interior.reason).toBe('the offset is inside a grapheme cluster and is not a caret');
        expect(interior.lowerBound).toBe(0);
        expect(interior.upperBound).toBe(2);
        // R1 F04: the bounds are the engine's answer, so they are named in the engine's own coordinate space.
        expect(interior.boundScale).toBe('codepoint-container-relative');
        expect(interior.logicalOffset).toBe(null);
        expect(interior.domPath).toBe(null);

        // The two legal carets around the cluster do resolve, and they are exactly the bounds the refusal reported.
        const lower = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":0,"affinity":"downstream"}'));
        expect(lower.ok).toBe(true);
        expect(lower.domPath).toEqual([0, 0, 0, 0]);
        expect(lower.domOffset).toBe(0);
        const upper = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":2,"affinity":"downstream"}'));
        expect(upper.ok).toBe(true);
        expect(upper.domOffset).toBe(2);

        // Nothing was written into the page while the coordinate was being refused.
        expect(await page.locator('#we-playground-stage p span').first().textContent()).toBe('e\u0300x');
    });

    test('a DOM offset inside a surrogate pair is refused, and the pair counts once', async ({ page }) => {
        await supplyDocument(page, singleParagraph('A\uD83D\uDE00B'));
        await runOk(page, 'openSupplied');

        // The text node holds four UTF-16 code units for three logical units, so offset 2 is the low surrogate: it is
        // not a boundary at all, in either scale.
        const interior = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":2,"affinity":"downstream"}'));
        expect(interior.ok).toBe(false);
        expect(interior.code).toBe('playground.invalidPosition');
        expect(interior.reason).toBe('the offset is inside a surrogate pair');
        expect(interior.domOffset).toBe(null);
        expect(interior.logicalOffset).toBe(null);
        // R1 F04: these bounds are run-relative UTF-16 coordinates, not the canonical offsets either side of them.
        expect(interior.lowerBound).toBe(1);
        expect(interior.upperBound).toBe(3);
        expect(interior.boundScale).toBe('utf16-run-relative');

        // Either side of the pair is a coordinate, and the pair contributes one to the canonical offset.
        const before = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":1,"affinity":"downstream"}'));
        expect(before.ok).toBe(true);
        expect(before.logicalOffset).toBe(1);
        const after = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":3,"affinity":"downstream"}'));
        expect(after.ok).toBe(true);
        expect(after.logicalOffset).toBe(2);
    });

    test('nodes the projection did not create, and paths it does not have, are refused', async ({ page }) => {
        await sampleOk(page, 'flow-basic');
        const canonical = await downloadedText(page);

        // A node injected inside the active root is inside the DOM and outside the projection. Root containment is
        // not ownership, and the injected node carries the same attributes a real run carries.
        await page.evaluate(() => {
            const section = document.querySelector('#we-playground-stage div.we-flow div.we-section');
            const injected = document.createElement('span');
            injected.setAttribute('data-we-role', 'run');
            injected.textContent = 'injected';
            section?.appendChild(injected);
        });

        const foreign = probeOf(await probeReport(page, '{"direction":"dom","path":[0,4],"offset":0,"affinity":"downstream"}'));
        expect(foreign.ok).toBe(false);
        expect(foreign.code).toBe('playground.outsideProjection');
        expect(foreign.reason).toBe('the node is not one this projection created');
        expect(foreign.logicalOffset).toBe(null);

        // A path with no node behind it is a different refusal from a node that is not owned.
        const missing = probeOf(await probeReport(page, '{"direction":"dom","path":[0,9],"offset":0,"affinity":"downstream"}'));
        expect(missing.ok).toBe(false);
        expect(missing.reason).toBe('the request path does not name a node of the projection in force');

        // The document in force is untouched by what was injected into its presentation.
        expect(await downloadedText(page)).toBe(canonical);
    });

    test('the probe report is scalars only, inside the published budget, and does not accumulate index entries', async ({ page }) => {
        await sampleOk(page, 'flow-basic');

        const envelope = await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":5,"affinity":"downstream"}');
        expect(Object.keys(envelope)).toEqual(['kind', 'probe']);
        const probe = probeOf(envelope);
        expect(Number(probe.responseBytes)).toBeGreaterThan(0);
        expect(Number(probe.responseBytes)).toBeLessThanOrEqual(64 * 1024);

        // Nothing about the DOM tree, the coordinate index or an engine handle crosses into the report the page shows.
        const text = await reportText(page);
        for (const forbidden of ['outerHTML', 'nodeValue', 'childNodes', 'snapshot:', 'provenance']) {
            expect(text).not.toContain(forbidden);
        }

        // The index belongs to the projection, not to the number of probes: two refreshes rebuild it, and the retained
        // inventory is the same size afterwards.
        const first = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":5,"affinity":"downstream"}'));
        await runOk(page, 'refresh');
        await runOk(page, 'refresh');
        const after = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":5,"affinity":"downstream"}'));
        expect(after.indexAvailable).toBe(true);
        expect(after.indexEntriesUsed).toBe(first.indexEntriesUsed);
        expect(after.indexContainers).toBe(first.indexContainers);
        expect(after.indexRuns).toBe(first.indexRuns);
        expect(Number(after.indexEntriesUsed)).toBeLessThanOrEqual(Number(after.indexEntryAllowance));
        expect(Number(after.indexEntryAllowance)).toBeGreaterThan(0);
    });

    // WE-M1.4-P.2b-R1 F03: the projection-integrity checks exercised against the projection the page really rendered.
    // Each tampering is made with DOM APIs from the page itself, which is how a browser extension, a stray contenteditable
    // or a misbehaving script would damage a projection - and none of them changes the canonical document.
    test('an owned text node moved into another owned wrapper is refused in both directions', async ({ page }) => {
        await sampleOk(page, 'flow-basic');
        const before = await downloadedText(page);

        // The first run's text node is moved into the bold run's wrapper. Afterwards the node is still stamped by this
        // projection, both wrappers are still owned, and the paragraph's child count is unchanged: the three facts
        // provenance and a child count would have accepted.
        await page.evaluate(() => {
            const paragraph = document.querySelector('#we-playground-stage div.we-flow div.we-section p');
            const moved = paragraph?.childNodes[0].firstChild as Text;
            paragraph?.childNodes[2].appendChild(moved);
        });
        expect(await page.evaluate(() => {
            const paragraph = document.querySelector('#we-playground-stage div.we-flow div.we-section p');
            return { first: paragraph?.childNodes[0].childNodes.length ?? -1, bold: paragraph?.childNodes[2].childNodes.length ?? -1 };
        })).toEqual({ first: 0, bold: 2 });

        // The moved node is at a new path, and it is still owned: only its position disagrees with the index.
        const forward = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,2,1],"offset":5,"affinity":"downstream"}'));
        expect(forward.ok).toBe(false);
        expect(forward.code).toBe('playground.projectionStale');
        expect(forward.reason).toBe('the projected run no longer sits where the index recorded it: run-text-parent-diverged');
        expect(forward.logicalOffset).toBe(null);

        const back = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":0,"affinity":"downstream"}'));
        expect(back.ok).toBe(false);
        expect(back.code).toBe('playground.projectionStale');
        expect(back.reason).toBe('the projected run no longer sits where the index recorded it: run-text-parent-diverged');
        expect(back.domPath).toBe(null);

        // Nothing was repaired, and nothing canonical moved.
        expect(await page.evaluate(() => {
            const paragraph = document.querySelector('#we-playground-stage div.we-flow div.we-section p');
            return paragraph?.childNodes[0].childNodes.length ?? -1;
        })).toBe(0);
        expect(await downloadedText(page)).toBe(before);
    });

    test('a same-length text replacement inside the projection is refused, not trusted', async ({ page }) => {
        await sampleOk(page, 'flow-basic');
        const before = await downloadedText(page);

        // Every structural fact the index holds still holds: same node, same parent, same length. Only the characters
        // differ, which is the case a length comparison cannot see.
        const replaced = await page.evaluate(() => {
            const text = document.querySelector('#we-playground-stage div.we-flow div.we-section p span')?.firstChild as Text;
            const length = text.data.length;
            text.data = 'X'.repeat(length);
            return { length, data: text.data };
        });
        expect(replaced.data).toBe('X'.repeat(replaced.length));

        // R1-02 supersedes the reason this case used to assert. The generation's own observer is attached from the
        // moment the projection is published, and the bridge drains its pending records before any coordinate work,
        // so the tampering is caught as a sticky generation invalidation before a single character is compared: the
        // refusal is the mutation itself rather than the text mismatch it would have caused. The deterministic
        // comparison of the projected text against the canonical text is still the second line of defence, and the
        // bridge suite is where it is proven on its own - see the same-length mutation cases there.
        const forward = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":5,"affinity":"downstream"}'));
        expect(forward.ok).toBe(false);
        expect(forward.code).toBe('playground.projectionStale');
        expect(forward.reason).toBe('the projection changed after this generation was published: projection-mutation-detected');

        // The invalidation is sticky: the generation stays refused for the rest of its life, in this direction too.
        const back = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":5,"affinity":"downstream"}'));
        expect(back.code).toBe('playground.projectionStale');
        expect(back.reason).toBe('the projection changed after this generation was published: projection-mutation-detected');

        // The page still shows the tampering - the bridge refuses to use it, it does not silently restore it - and the
        // canonical document the page offers for download is exactly what it was before.
        expect(await page.locator('#we-playground-stage p span').first().textContent()).toBe('X'.repeat(replaced.length));
        expect(await downloadedText(page)).toBe(before);
    });

    test('a projected node removed from the page is refused rather than answered', async ({ page }) => {
        await sampleOk(page, 'flow-basic');
        const before = await downloadedText(page);

        await page.evaluate(() => {
            const paragraph = document.querySelector('#we-playground-stage div.we-flow div.we-section p');
            paragraph?.removeChild(paragraph?.childNodes[0]);
        });
        // The paragraph had three projected children (run, line break, bold run); the first one is now gone from the page.
        expect(await page.evaluate(() => {
            const paragraph = document.querySelector('#we-playground-stage div.we-flow div.we-section p');
            return paragraph?.childNodes.length ?? -1;
        })).toBe(2);

        // The container boundary that used to sit in front of that child is now a boundary whose current DOM representation
        // disagrees with the indexed occurrence.
        const boundary = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0],"offset":0,"affinity":"downstream"}'));
        expect(boundary.ok).toBe(false);
        expect(boundary.code).toBe('playground.projectionStale');
        expect(boundary.reason).toBe('the projected container no longer matches its child-slot table');

        const back = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":0,"affinity":"downstream"}'));
        expect(back.code).toBe('playground.projectionStale');
        expect(back.reason).toBe('the projected container no longer matches its child-slot table');
        expect(await downloadedText(page)).toBe(before);
    });

    test('the bounds a refusal reports carry their own scale', async ({ page }) => {
        await supplyDocument(page, singleParagraph('A\uD83D\uDE00B'));
        await runOk(page, 'openSupplied');

        // A surrogate-interior bound is a UTF-16 coordinate inside one text run.
        const pair = probeOf(await probeReport(page, '{"direction":"dom","path":[0,0,0,0],"offset":2,"affinity":"downstream"}'));
        expect(pair.code).toBe('playground.invalidPosition');
        expect(pair.lowerBound).toBe(1);
        expect(pair.upperBound).toBe(3);
        expect(pair.boundScale).toBe('utf16-run-relative');

        await supplyDocument(page, singleParagraph('e\u0300x'));
        await runOk(page, 'openSupplied');

        // A grapheme-interior bound is a code-point coordinate inside one canonical container. The two refusals are not
        // comparable, and the report says so.
        const cluster = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":1,"affinity":"downstream"}'));
        expect(cluster.code).toBe('playground.positionUnmappable');
        expect(cluster.lowerBound).toBe(0);
        expect(cluster.upperBound).toBe(2);
        expect(cluster.boundScale).toBe('codepoint-container-relative');
        expect(cluster.boundScale).not.toBe(pair.boundScale);
    });

    test('the served artifacts carry the bridge, and the page loaded the fingerprinted ones', async ({ page }) => {
        await sampleOk(page, 'flow-basic');
        const urls = await servedUrls(page);
        // Blazor serves content-hashed copies, so the URL the browser resolved is not the published file name.
        expect(urls.browser).not.toContain('index.mjs');
        expect(urls.playground).not.toContain('index.mjs');

        const markers = await page.evaluate(async ({ browserUrl, playgroundUrl }) => {
            const text = async (url: string) => (await fetch(url, { cache: 'reload' })).text();
            const browser = await text(browserUrl);
            const playground = await text(playgroundUrl);
            const bridgeOnly = 'the offset is inside a surrogate pair';
            const probeOnly = 'no probe request was entered';
            return {
                browserCarriesBridge: browser.includes(bridgeOnly),
                playgroundCarriesBridge: playground.includes(bridgeOnly),
                playgroundCarriesProbe: playground.includes(probeOnly),
                browserCarriesProbe: browser.includes(probeOnly),
            };
        }, { browserUrl: urls.browser, playgroundUrl: urls.playground });

        // The bridge code is in the browser artifact the page loaded, and it is not duplicated inside the Playground
        // artifact - the Playground reaches it through the shared module (D-P01-02 stays resolved).
        expect(markers.browserCarriesBridge).toBe(true);
        expect(markers.playgroundCarriesBridge).toBe(false);
        expect(markers.playgroundCarriesProbe).toBe(true);
        expect(markers.browserCarriesProbe).toBe(false);
    });

    test('round-trip equality holds in both directions (supplementary to the authored expectations above)', async ({ page }) => {
        await sampleOk(page, 'flow-basic');

        const out = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/0"],"offset":20,"affinity":"downstream"}'));
        expect(out.ok).toBe(true);
        const domPath = out.domPath as number[];
        const domOffset = out.domOffset as number;
        const back = probeOf(await probeReport(page, JSON.stringify({
            direction: 'dom',
            path: domPath,
            offset: domOffset,
            affinity: 'downstream',
        })));
        expect(back.containerPath).toBe('sections/0, blocks/0');
        expect(back.logicalOffset).toBe(20);

        // And the other way round: "under" spans canonical 13-18, so two code points into it is 15.
        const there = probeOf(await probeReport(page, '{"direction":"dom","path":[0,3,3,0],"offset":2,"affinity":"upstream"}'));
        expect(there.ok).toBe(true);
        expect(there.logicalOffset).toBe(15);
        const again = probeOf(await probeReport(page, '{"direction":"logical","path":["sections/0","blocks/3"],"offset":15,"affinity":"upstream"}'));
        expect(again.ok).toBe(true);
        expect(again.domPath).toEqual([0, 3, 3, 0]);
        expect(again.domOffset).toBe(2);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.4-P.4.1-R1 (WP1 and WP3): the document toolbar's own controls.
//
// The Open button and the row of sample buttons are gone. What replaces them is a picker that is itself the Open
// command and a dropdown that carries every sample, so the cases below drive the page the way the product owner
// described trying to use it: press Open, pick a file, and press a sample name. Raw import is checked where the
// directive left it - inside developer tools, next to the textarea it belongs to.
// ---------------------------------------------------------------------------

const SAMPLE_SELECT = '#we-playground-sample';

/** A one-paragraph document with the given text, for the raw-import cases. */
function paragraphDocument(text: string): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{
            id: 's1',
            blocks: [{ id: 'p1', type: 'paragraph', content: [{ text }] }],
        }],
    });
}

test.describe('WE-M1.4-P.4.1-R1 document management toolbar', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
    });

    test('pasted DJSON still opens through the developer panel action (WP1 raw import)', async ({ page }) => {
        await ensureDeveloperTools(page);
        // The raw import path keeps an explicit name beside the textarea, so a developer who pastes a document is not
        // left guessing which control adopts it - the ambiguous "Open" the document toolbar used to show is gone.
        await expect(page.locator('[data-role="playground-devtools-body"] [data-command="openSupplied"]'))
            .toHaveText('Open pasted DJSON');
        await expect(page.locator('[data-role="playground-devtools-body"] label[for="we-playground-open"]'))
            .toContainText('Canonical DJSON to open');

        await supplyDocument(page, paragraphDocument('pasted in'));
        const envelope = await clickCommand(page, 'openSupplied');
        expect(envelope.kind).toBe('outcome');
        expect((envelope.outcome as Record<string, unknown>).ok, JSON.stringify(envelope)).toBe(true);

        const canonical = await downloadedText(page);
        expect(canonical).toContain('pasted in');
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
    });

    test('every sample document is reachable through the sample selector (WP3)', async ({ page }) => {
        const options = await page.evaluate((selector: string) => Array.from(document.querySelectorAll(selector + ' option'))
            .map((option) => option.getAttribute('value') ?? ''), SAMPLE_SELECT);
        // The first entry is the neutral placeholder the dropdown shows when no sample is in force; the samples follow
        // it in the order the page publishes them. P.4.2a adds `navigation-verification` to that published order.
        expect(options).toEqual(['', 'empty', 'flow-basic', 'flow-structure', 'unicode-boundaries', 'hostile-content', 'navigation-verification']);

        for (const name of options.filter((option) => option !== '')) {
            const envelope = await loadSample(page, name);
            expect((envelope.outcome as Record<string, unknown>).ok, name + ': ' + JSON.stringify(envelope)).toBe(true);
            // The opening attempt is over, so the dropdown has returned to its placeholder rather than sitting on the
            // sample just opened: that is what lets the user choose the same sample again (R1 F-P41R1-02).
            const shown = await page.evaluate((selector: string) => (document.querySelector(selector) as HTMLSelectElement | null)?.value ?? '', SAMPLE_SELECT);
            expect(shown, name).toBe('');
            expect((await stageCounts(page)).classes['we-flow'], name).toBe(1);
            expect(await downloadedText(page), name).toContain('"djson"');
        }

        // The empty sample is still a document rather than a cleared page: it opens, exports and projects one empty
        // paragraph, which is what the product owner needs in order to type into a new document at all.
        await sampleOk(page, 'empty');
        const canonical = JSON.parse(await downloadedText(page)) as { sections: { blocks: { type: string; content?: unknown[] }[] }[] };
        expect(canonical.sections[0].blocks.map((block) => block.type)).toEqual(['paragraph']);
        expect(canonical.sections[0].blocks[0].content).toBeUndefined();
        expect((await stageCounts(page)).classes['we-flow']).toBe(1);
    });

    test('no document, sample or developer control sits inside the projection (WP1/WP2/WP3 isolation)', async ({ page }) => {
        await ensureDeveloperTools(page);
        await sampleOk(page, 'flow-basic');

        const counts = await page.evaluate(() => {
            const stage = document.querySelector('#we-playground-stage');
            if (stage === null) throw new Error('no stage');
            return {
                controls: document.querySelectorAll('[data-role="playground-command"]').length,
                editModes: document.querySelectorAll('[data-role="playground-edit-mode"]').length,
                sampleOptions: document.querySelectorAll('#we-playground-sample option').length,
                insideStage: stage.querySelectorAll('[data-role="playground-command"], [data-role="playground-edit-mode"], [data-role="playground-sample-select"], input[type="file"], textarea').length,
            };
        });
        // The controls the R1 toolbar and developer panel add are all outside the projected document, so none of them can
        // be mistaken for document content or become a command target.
        expect(counts.controls).toBeGreaterThan(0);
        expect(counts.editModes).toBe(2);
        // P.4.2a adds the 'navigation-verification' sample, so the dropdown now carries its neutral placeholder plus
        // seven samples. The count is still an exact one, which is the point of the case: no control option is ever
        // rendered inside the projection.
        expect(counts.sampleOptions).toBe(7);
        expect(counts.insideStage).toBe(0);
    });
});
