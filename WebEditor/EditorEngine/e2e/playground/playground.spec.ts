// WE-M1.4-P.1 (WP5): permanent real-browser Playground verification.
//
// These specs drive the live Blazor page through the controls a developer uses - clicking the page's buttons and
// typing into its textarea - and read the page's own report, status strip and projected DOM. They do not call the
// Playground module directly, with one deliberate exception: the last spec imports the published browser artifact
// itself, which is what proves that artifact is usable on its own and shares the page's single engine instance.
//
// Expected outcomes are stated independently of the implementation: counts come from the page's own status strip,
// and security assertions are made element- and attribute-level rather than by substring, because escaped hostile
// text legitimately contains dangerous characters.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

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
        // The page builds one control per built-in sample from the module's own Samples listing, so the buttons the
        // developer sees are the evidence that the listing works.
        const names = await page.locator('[data-role="playground-command"][data-command="sample"]')
            .evaluateAll((buttons: HTMLElement[]) => buttons.map((button) => button.getAttribute('data-argument') ?? ''));
        expect(names).toEqual(['empty', 'flow-basic', 'flow-structure', 'unicode-boundaries', 'hostile-content']);

        for (const name of names) {
            const result = await clickCommand(page, 'sample', name);
            const outcome = result.outcome as Record<string, unknown>;
            expect(outcome.ok, `sample ${name}`).toBe(true);
            expect(outcome.code, `sample ${name}`).toBeNull();
        }
    });

    test('supported flow content is projected as flow, paragraphs and runs', async ({ page }) => {
        await clickCommand(page, 'sample', 'flow-basic');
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
        await clickCommand(page, 'sample', 'flow-basic');
        const empty = await page.evaluate((selector: string) => {
            const stage = document.querySelector(selector) as HTMLElement;
            let paragraphs = 0;
            let emptyParagraphs = 0;
            for (const element of Array.from(stage.querySelectorAll('.we-paragraph'))) {
                paragraphs += 1;
                if (element.children.length === 0 && element.textContent === '') {
                    emptyParagraphs += 1;
                }
            }
            return { paragraphs, emptyParagraphs };
        }, STAGE);
        expect(empty.emptyParagraphs).toBeGreaterThan(0);
        expect((await status(page)).placeholders).toBe('0');
    });

    test('nested containers are projected read-only with their own structure', async ({ page }) => {
        await clickCommand(page, 'sample', 'flow-structure');
        const counts = await stageCounts(page);
        for (const className of ['we-blockquote', 'we-group', 'we-list', 'we-table', 'we-list-item', 'we-table-row', 'we-table-cell']) {
            expect(counts.classes[className] ?? 0, className).toBeGreaterThan(0);
        }
        expect(counts.classes['we-readonly'] ?? 0).toBeGreaterThan(0);
        const values = await status(page);
        expect(Number(values.readOnlyProjections)).toBeGreaterThan(0);
    });

    test('unsupported and opaque content becomes a bounded placeholder', async ({ page }) => {
        await clickCommand(page, 'sample', 'flow-structure');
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
        await clickCommand(page, 'sample', 'flow-structure');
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
        await clickCommand(page, 'sample', 'flow-basic');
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
        await clickCommand(page, 'sample', 'flow-basic');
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
        await clickCommand(page, 'sample', 'hostile-content');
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
        await clickCommand(page, 'sample', 'hostile-content');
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
        await clickCommand(page, 'sample', 'flow-structure');
        await clickCommand(page, 'sample', 'hostile-content');
        await clickCommand(page, 'export');

        const foreign = seen.filter((url) => !url.startsWith('http://localhost:5190/') && !url.startsWith('blob:'));
        expect(foreign).toEqual([]);
        expect(seen.length).toBeGreaterThan(0);
    });

    test('a document too large to project is refused without truncating the session', async ({ page }) => {
        await clickCommand(page, 'sample', 'flow-basic');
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
        await clickCommand(page, 'sample', 'flow-basic');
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
        await clickCommand(page, 'sample', 'flow-basic');
        const afterSample = await status(page);

        expect(Number(afterSample.snapshotGeneration)).toBe(Number(afterNew.snapshotGeneration) + 1);
        expect(afterSample.snapshotIdentity).not.toBe(afterNew.snapshotIdentity);
        expect(afterSample.hasDocument).toBe('true');
    });

    test('re-projecting invalidates the previous projection without changing the snapshot', async ({ page }) => {
        await clickCommand(page, 'sample', 'flow-basic');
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
        await clickCommand(page, 'sample', 'flow-basic');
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
        await clickCommand(page, 'sample', 'flow-structure');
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
        expect(await page.evaluate(() => document.querySelectorAll('[contenteditable]').length)).toBe(0);
        expect(await page.evaluate(() => document.querySelectorAll('[data-role="playground-toolbar"]').length)).toBe(0);
    });

    test('the published browser artifact works on its own against the page engine instance', async ({ page }) => {
        // The page has a projection of its own, so the independent session below can be proved not to disturb it.
        await clickCommand(page, 'sample', 'flow-basic');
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
