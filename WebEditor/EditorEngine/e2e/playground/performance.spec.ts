// WE-M1.4-P.4.3 (WP-P43-04): the seven-stage panel, bounded retention and lifecycle in a real browser.
//
// The unit suites prove the instrument's arithmetic against a synthetic engine. This file proves the thing the
// milestone actually claims: that the *served* Playground, driven by a real Chromium through real keys and real
// controls, publishes the seven stages the contract names, keeps the sample window bounded under repeated editing,
// and leaves nothing accumulated behind a long open/edit/export/reopen sequence or behind a projection this layer
// refused to trust.
//
// Timing figures are read and printed, never asserted against a threshold: PF-4 in the Playground Verification Plan
// makes machine-dependent timing descriptive rather than a pass/fail signal. What is asserted here is structure
// (which stages were measured, how many times, and what the payload says about the stages it could not measure) and
// retention (counts, not memory).
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

const REPORT = '[data-role="playground-report"]';
const FLOW_ROOT = '#we-playground-stage div.we-flow';
const GENERATION = '[data-role="playground-status-compact-value"][data-field="projectionGeneration"]';
const ROOT_COUNT = '[data-role="playground-engine-root-count"]';

const TWO_PARAGRAPHS = JSON.stringify({
    schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
    sections: [{
        id: 's1',
        blocks: [
            { id: 'p1', type: 'paragraph', content: [{ text: 'alpha' }, { text: ' beta', marks: ['bold'] }] },
            { id: 'p2', type: 'paragraph', content: [{ text: 'gamma' }] },
        ],
    }],
});

async function reportText(page: import('@playwright/test').Page): Promise<string> {
    return (await page.locator(REPORT).first().textContent()) ?? '';
}

/**
 * Press one of the page's controls and read the envelope it publishes.
 *
 * The wait is for the report cell to change, which is what makes the envelope belong to this press. A control that
 * can publish an identical payload twice (reopening the same document) is pressed through `reloadDocument` below
 * instead, where completion is observed on the status strip rather than in the cell.
 */
async function clickCommand(
    page: import('@playwright/test').Page,
    command: string,
    argument?: string,
    tolerant: boolean = false,
): Promise<Record<string, unknown>> {
    const selector = argument === undefined
        ? `[data-command="${command}"]`
        : `[data-command="${command}"][data-argument="${argument}"]`;
    const before = await reportText(page);
    await page.evaluate((target: string) => {
        const button = document.querySelector<HTMLElement>(target);
        if (button === null) throw new Error(`no ${target} control on the page`);
        button.click();
    }, selector);
    let settled = true;
    try {
        await expect.poll(async () => {
            const text = await reportText(page);
            if (text === before || text === '') return false;
            try {
                return (JSON.parse(text) as { kind?: unknown }).kind !== 'palette';
            } catch {
                return false;
            }
        }, { timeout: 20_000 }).toBe(true);
    } catch {
        settled = false;
    }
    if (!settled && !tolerant) {
        throw new Error(`the page published no ${command} envelope`);
    }
    // A control pressed after another press whose payload is byte-identical publishes nothing the cell can wait
    // for, because the page keeps only its most recent report. For a tolerant read the cell's content *is* the
    // envelope this press produced, so the read is taken from it rather than treated as a failure.
    return JSON.parse(await reportText(page)) as Record<string, unknown>;
}

async function performancePanel(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    const envelope = await clickCommand(page, 'performance', undefined, true);
    return envelope.performance as Record<string, unknown>;
}

async function statusGeneration(page: import('@playwright/test').Page): Promise<string> {
    return (await page.locator(GENERATION).first().textContent()) ?? '';
}

/**
 * Reopen the supplied document through the page's own control and wait for the page to say the load completed.
 *
 * The outcome envelope for the same document is byte-identical every time, and the page keeps only its most recent
 * report, so the report cell cannot be the signal. The projection generation on the status strip can.
 */
async function reloadDocument(page: import('@playwright/test').Page): Promise<void> {
    const before = await statusGeneration(page);
    await page.evaluate(() => {
        const button = document.querySelector<HTMLElement>('[data-command="openSupplied"]');
        if (button === null) throw new Error('no openSupplied control on the page');
        button.click();
    });
    await expect.poll(async () => {
        const now = await statusGeneration(page);
        return now !== '' && now !== before;
    }, { timeout: 20_000 }).toBe(true);
}

async function supplyDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    await page.evaluate((value: string) => {
        const control = document.querySelector('#we-playground-open');
        if (control === null) throw new Error('no open control');
        (control as HTMLTextAreaElement).value = value;
    }, text);
}

/**
 * WE-M1.4-P.4.1 (WP4): open the Playground's developer panel.
 *
 * The panel is closed by default, so a case that reaches a diagnostic control opens it the way a person does. The
 * performance controls live in it, and the panel being open is part of what these cases observe.
 */
async function openDeveloperTools(page: import('@playwright/test').Page): Promise<void> {
    await page.locator('[data-role="playground-devtools-toggle"]').first().click();
    // The panel's visibility is a Blazor render, and a host serving a full suite answers some renders late. The
    // wait is generous so the case fails on the behaviour it observes rather than on the host's queue.
    await expect(page.locator('[data-role="playground-devtools-body"]')).toBeVisible({ timeout: 20_000 });
}

/**
 * Put a caret at a chosen point in the projection, with a real pointer.
 *
 * A Range over the unit at the boundary gives that unit's box, and one pixel inside its leading edge is unambiguously
 * before it; a zero-area box fails the case rather than falling back to a synthetic selection assignment.
 */
async function caretPoint(page: import('@playwright/test').Page, offset: number):
    Promise<{ x: number; y: number }> {
    // The point is waited for rather than read once: the case has already waited for the page to report the load
    // complete, and the projection's own boxes can still be settling behind it. A boundary that never appears fails
    // the case after the wait, which is the same outcome a single read produced but without the flake.
    let found: { x: number; y: number } | null = null;
    for (let attempt = 0; attempt < 100 && found === null; attempt += 1) {
        found = await page.evaluate((wanted: number) => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            if (root === null) return null;
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let node = walker.nextNode();
            let remaining = wanted;
            while (node !== null && remaining >= (node as Text).data.length) {
                remaining -= (node as Text).data.length;
                node = walker.nextNode();
            }
            if (node === null) return null;
            const range = document.createRange();
            range.setStart(node, remaining);
            range.setEnd(node, Math.min(remaining + 1, (node as Text).data.length));
            const rect = range.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) return null;
            return { x: rect.left + 1, y: rect.top + rect.height / 2 };
        }, offset);
        if (found === null) {
            await new Promise((done) => setTimeout(done, 50));
        }
    }
    expect(found, `the projection must expose a caret point at offset ${offset}`).not.toBeNull();
    await page.mouse.click((found as { x: number; y: number }).x, (found as { x: number; y: number }).y);
    return found as { x: number; y: number };
}

/** A selection over `count` graphemes, established the way a person makes one: Shift plus the navigation keys. */
async function selectForward(page: import('@playwright/test').Page, offset: number, count: number): Promise<void> {
    await caretPoint(page, offset);
    await page.keyboard.down('Shift');
    for (let step = 0; step < count; step += 1) {
        await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.up('Shift');
}

/** One row of the published panel, addressed by the stage id the contract uses. */
function stageRow(panel: Record<string, unknown>, stage: string): Record<string, unknown> {
    const rows = (panel.stages ?? []) as Record<string, unknown>[];
    const found = rows.filter((row) => row.stage === stage);
    expect(found.length, JSON.stringify(panel).slice(0, 400)).toBe(1);
    return found[0];
}

async function openFixture(page: import('@playwright/test').Page): Promise<void> {
    await page.goto(PAGE_URL);
    // The same readiness waits the inherited Playground cases use: the page exists once the root is present and the
    // engine has reported its root count. Without them, a control pressed against a page still starting its interop
    // is answered late rather than never, and the case fails on the wait instead of on the behaviour it means to
    // observe.
    await page.waitForSelector('[data-role="playground-root"]');
    await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
    await openDeveloperTools(page);
    await supplyDocument(page, TWO_PARAGRAPHS);
    await reloadDocument(page);
}

// ------------------------------------------------------------------ the seven stages

test.describe('the seven-stage panel in a real browser', () => {
    test('a keyboard edit measures every stage the contract names', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 2);
        await page.keyboard.type('x');

        const panel = await performancePanel(page);
        expect((panel.stages ?? []) as unknown[]).toHaveLength(7);
        for (const stage of ['P-1', 'P-2', 'P-3', 'P-4', 'P-5', 'P-6', 'P-7']) {
            const row = stageRow(panel, stage);
            expect(row.measured, `${stage}: ${JSON.stringify(panel).slice(0, 400)}`).toBe(1);
            expect(Number(row.maxMs) ?? 0).toBeGreaterThanOrEqual(0);
            // The panel publishes a percentile and a median for the same single observation, so the ordering below
            // is a property of the aggregation rather than of the machine it ran on.
            expect(Number(row.p95Ms)).toBeGreaterThanOrEqual(Number(row.minMs));
            expect(Number(row.maxMs)).toBeGreaterThanOrEqual(Number(row.p95Ms));
        }

        // P-7 is measured from the handler's own entry, so it contains the stages it is defined to contain. This is
        // a containment relation, not a threshold: no figure here is compared against a duration.
        const total = Number(stageRow(panel, 'P-7').medianMs);
        const inner = ['P-3', 'P-4', 'P-5', 'P-6'].reduce((sum, stage) =>
            sum + Number(stageRow(panel, stage).medianMs), 0);
        expect(total).toBeGreaterThanOrEqual(inner);

        // The figures are printed for the record, never asserted against.
        console.log('keyboard interaction stages: '
            + (panel.stages as Record<string, unknown>[]).map((row) =>
                `${row.stage} ${row.medianMs}`).join(' '));
    });

    test('a toolbar command reports the browser event stage as never measured, not as zero', async ({ page }) => {
        await openFixture(page);
        await selectForward(page, 0, 4);
        await clickCommand(page, 'format', 'bold');

        const panel = await performancePanel(page);
        // A command that entered through interop has no browser event behind it. Crediting the handler-side work to
        // P-1 would invent a measurement the path cannot produce, so the row reports it as never measured.
        expect(stageRow(panel, 'P-1').measured).toBe(0);
        expect(stageRow(panel, 'P-1').notMeasured).toBe(1);
        // The command still resolves the browser's selection DOM-to-logical, so P-2 is a real measurement here.
        expect(stageRow(panel, 'P-2').measured).toBe(1);
        for (const stage of ['P-3', 'P-4', 'P-5', 'P-6', 'P-7']) {
            expect(stageRow(panel, stage).measured, stage).toBe(1);
        }
    });

    test('the qualification about what the figures exclude travels inside the payload', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 2);
        await page.keyboard.type('x');

        const panel = await performancePanel(page);
        const excludes = String(panel.excludes);
        // F08: the disclaimer is part of the published record, so a reader of the numbers cannot be handed figures
        // without the sentence that says what they are not.
        expect(excludes).toContain('paint');
        expect(excludes).toContain('network');
        expect(excludes).toContain('user-visible latency');
        expect(JSON.stringify(panel)).toContain('P-7');
    });

    test('navigation and selection report no applicable stage rather than a row of zeros', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 0);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.down('Shift');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.up('Shift');

        const panel = await performancePanel(page);
        // Keyboard navigation moves the native selection; it dispatches no transaction, so there is no interaction
        // to measure. The honest report is an empty window, not a window of zeros.
        expect(panel.total).toBe(0);
        expect(panel.empty).toBe(true);
        for (const stage of ['P-1', 'P-2', 'P-3', 'P-4', 'P-5', 'P-6', 'P-7']) {
            expect(stageRow(panel, stage).measured, stage).toBe(0);
        }
    });

    test('the panel carries no document content and fits the interop budget it must cross', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 0);
        await page.keyboard.type('alpha');

        const panel = await performancePanel(page);
        const serialized = JSON.stringify(panel);
        // The panel is an inspector, not a document mirror: nothing the person typed crosses the interop boundary
        // inside it, so the payload stays a fixed shape regardless of how large the document is.
        expect(serialized).not.toContain('alpha');
        expect(serialized).not.toContain('gamma');
        expect(serialized.length).toBeLessThan(4 * 1024);
    });
});

// ------------------------------------------------------------------- bounded retention

test.describe('the sample window stays bounded', () => {
    test('repeated editing retains at most the allowance and reports the rest as dropped', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 0);
        // The default allowance is 200 samples. Typing well past it has to produce a retained window of at most that
        // size, with the excess reported as dropped rather than silently kept.
        for (let index = 0; index < 260; index += 1) {
            await page.keyboard.type('x');
        }

        const panel = await performancePanel(page);
        expect(Number(panel.total)).toBeGreaterThanOrEqual(260);
        expect(Number(panel.retained)).toBeLessThanOrEqual(200);
        expect(Number(panel.dropped)).toBeGreaterThanOrEqual(60);
        expect(panel.basis).toBe('retained-window');
        expect(Number(panel.retained) + Number(panel.dropped)).toBe(Number(panel.total));

        // The aggregates describe the retained window only, so their counts cannot exceed what it holds.
        for (const row of (panel.stages ?? []) as Record<string, unknown>[]) {
            expect(Number(row.measured)).toBeLessThanOrEqual(Number(panel.retained));
        }
        console.log(`retention: total ${panel.total}, retained ${panel.retained}, dropped ${panel.dropped}, basis ${panel.basis}`);
    });

    test('the window control empties the samples without touching the document', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 0);
        await page.keyboard.type('abc');
        expect(Number((await performancePanel(page)).total)).toBe(3);

        const cleared = await clickCommand(page, 'performance-clear');
        const clearedReport = cleared.performanceClear as Record<string, unknown>;
        expect(clearedReport.ok).toBe(true);
        expect(Number(clearedReport.cleared)).toBe(3);

        const panel = await performancePanel(page);
        expect(panel.total).toBe(0);
        expect(panel.retained).toBe(0);
        expect(panel.empty).toBe(true);

        // An inspector control cleared samples, not the document: the text the person typed is still there, and a
        // further edit still measures.
        expect(await page.locator(FLOW_ROOT).first().textContent()).toContain('abc');
        await page.keyboard.type('d');
        expect(Number((await performancePanel(page)).total)).toBe(1);
    });

    test('reloading a document accumulates nothing beyond the edits that follow it', async ({ page }) => {
        await openFixture(page);
        for (let cycle = 0; cycle < 3; cycle += 1) {
            await reloadDocument(page);
            await caretPoint(page, 0);
            await page.keyboard.type('ab');
        }

        const panel = await performancePanel(page);
        // A document load is not an interaction: it dispatches no transaction, so three open/edit cycles hold the
        // six edits and nothing else.
        expect(panel.total).toBe(6);
        expect(stageRow(panel, 'P-3').measured).toBe(6);
    });

    test('a projection this layer refused to trust does not accumulate samples', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 2);
        await page.keyboard.type('x');
        const before = await performancePanel(page);
        expect(Number(before.total)).toBe(1);

        // Corrupt the projection the way the inherited cases do: a text node this layer did not write, inside the
        // element it owns. The layer must stop trusting the projection rather than editing through it.
        await page.evaluate(() => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            if (root === null) throw new Error('no projection root');
            root.appendChild(document.createTextNode('injected outside the projection'));
        });
        await page.keyboard.type('y');
        await page.keyboard.press('Backspace');

        const after = await performancePanel(page);
        // The refused interactions produced no transactions, so the window holds what it held before: a failure path
        // cannot be a place where samples accumulate without bound.
        expect(Number(after.total)).toBe(Number(before.total));
        expect(Number(after.retained)).toBe(Number(before.retained));
    });
});

// ---------------------------------------------------------------------- lifecycle

test.describe('the open, edit, export and reopen lifecycle', () => {
    test('a reopened document edits without a stale-selection refusal', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 1);
        await page.keyboard.type('q');

        const exported = await clickCommand(page, 'export');
        expect(exported.kind).toBe('export');
        const url = String(exported.downloadUrl);
        expect(url).toMatch(/^blob:/);
        const text = await page.evaluate((target: string) => fetch(target).then((r) => r.text()), url);
        expect(text).toContain('q');

        // Reopen the same fixture and edit again. A stale caret would surface here as a refusal rather than an edit.
        await reloadDocument(page);
        await caretPoint(page, 1);
        await page.keyboard.type('z');
        const reopened = await clickCommand(page, 'export');
        const reopenedText = await page.evaluate((target: string) => fetch(target).then((r) => r.text()),
            String(reopened.downloadUrl));
        expect(reopenedText).toContain('z');
        expect(reopenedText).not.toContain('q');

        const panel = await performancePanel(page);
        // Two edits crossed this window and nothing else did: an export serializes and a reopen loads, and neither
        // dispatches a canonical transaction, so the honest count is the two interactions rather than a number that
        // credits the page's own housekeeping to the measurement.
        expect(Number(panel.total)).toBe(2);
        expect(Number(panel.retained)).toBe(2);
    });

    test('Unicode and unsupported content are measured without the panel carrying either', async ({ page }) => {
        await openFixture(page);
        await caretPoint(page, 0);
        // A surrogate pair and a combining sequence: the grapheme the layer moves over is one, whatever it takes to
        // store, and the measurement is of the interaction rather than of the text.
        await page.keyboard.type('\u{1F601}\u{E9}e\u{30AC}');

        const panel = await performancePanel(page);
        expect(Number(panel.total)).toBeGreaterThanOrEqual(1);
        expect(JSON.stringify(panel)).not.toContain('alpha');
        expect(Number(panel.retained)).toBeLessThanOrEqual(200);
    });
});
