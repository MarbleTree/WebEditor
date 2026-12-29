// WE-M1.4-P.4.1 (WP5, WP6): focused regression coverage for the reorganised Playground.
//
// The inherited suites prove that the editing behaviour behind the Playground did not change. This file proves the
// things P.4.1 actually changed: that the projected document lives inside the editing surface, that the surface is a
// real region rather than a zero-height block sitting in a control row, that the developer panel is closed by default
// and stays outside the projection, that the toolbars keep the accepted command-target lifecycle under a real pointer,
// and that the layout holds at narrower widths without a sideways scroll.
//
// Every claim about the document is made against the canonical DJSON the page exports, never against the DOM. The
// geometry claims are made against bounding boxes, because the reported defect was a placement defect and a placement
// defect is exactly something a bounding box can show. A missing element throws inside the page rather than being
// papered over, so a region that has gone absent fails its case instead of quietly measuring nothing.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

const REPORT = '[data-role="playground-report"]';
const ROOT_COUNT = '[data-role="playground-engine-root-count"]';
const FLOW_ROOT = '#we-playground-stage div.we-flow';
const DEV_BODY = '[data-role="playground-devtools-body"]';
const TOGGLE = '[data-role="playground-devtools-toggle"]';

async function reportText(page: import('@playwright/test').Page): Promise<string> {
    return (await page.locator(REPORT).first().textContent()) ?? '';
}

/**
 * Press one of the page's document or inspector controls and wait for the page to publish the result.
 *
 * Issued programmatically: a real click on one of these would move Chromium's caret into the button. The formatting
 * controls, where the directive demands a real pointer, use `pressToolbar` instead.
 *
 * The envelope `kind` the control produces is part of the wait, exactly as in the accepted `clickCommandAwaitingKind`
 * helper in `playground.spec.ts`. Waiting only for "the report changed" is not enough: while the clicked control's
 * envelope is in flight the page can re-publish the envelope an earlier control produced, and a caller that accepted
 * that envelope would then be asserting about the wrong control. The report text is compared as text, because the
 * page escapes its JSON differently from `JSON.stringify`, and the kind is read only at the top level, because an
 * outcome envelope carries nested records that have their own `kind` fields.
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
    await expect.poll(async () => awaitedKind(page, before, kind), { timeout: 20_000 }).toBe(kind);
    return JSON.parse(await reportText(page)) as never;
}

/** Press a toolbar control with a real mouse pointer (directive §7.4), waiting for its own envelope kind. */
async function pressToolbar(page: import('@playwright/test').Page, selector: string, kind: string):
    Promise<Record<string, unknown>> {
    const before = await reportText(page);
    await page.locator(selector).first().click();
    await expect.poll(async () => awaitedKind(page, before, kind), { timeout: 20_000 }).toBe(kind);
    return JSON.parse(await reportText(page)) as never;
}

/**
 * The report's top-level envelope kind, or the empty string when the report is not yet this control's answer: an
 * empty report means the page is still working, a report identical to the one seen before the click means the page
 * re-published an earlier control's envelope, and a report of another kind belongs to another control.
 */
async function awaitedKind(page: import('@playwright/test').Page, before: string, kind: string): Promise<string> {
    const text = await reportText(page);
    if (text === '' || text === before) return '';
    try {
        const value = JSON.parse(text) as { kind?: unknown };
        return typeof value.kind === 'string' ? value.kind : '';
    } catch {
        return '';
    }
}

/**
 * Give the page a canonical DJSON document by assigning the developer panel's import control.
 *
 * Assigned rather than typed, exactly as the inherited editing suite does: the browser layer reads this control
 * directly, and focusing it would move Chromium's caret into it.
 */
async function supplyDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    await page.evaluate((value: string) => {
        const control = document.querySelector('#we-playground-open');
        if (control === null) throw new Error('no open control');
        (control as HTMLTextAreaElement).value = value;
    }, text);
}

async function openDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    await supplyDocument(page, text);
    const envelope = await clickCommand(page, 'openSupplied', 'outcome');
    expect((envelope.outcome as Record<string, unknown>).ok, JSON.stringify(envelope)).toBe(true);
}

/** The canonical document behind an export envelope's download URL. */
async function exportedText(page: import('@playwright/test').Page): Promise<string> {
    const envelope = await clickCommand(page, 'export', 'export');
    expect(envelope.kind).toBe('export');
    const url = String(envelope.downloadUrl);
    expect(url).toMatch(/^blob:/);
    return page.evaluate((target: string) => fetch(target).then((r) => r.text()), url);
}

async function enableEditing(page: import('@playwright/test').Page): Promise<void> {
    const envelope = await clickCommand(page, 'editOn', 'outcome');
    expect((envelope.outcome as Record<string, unknown>).ok, JSON.stringify(envelope)).toBe(true);
    expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe('true');
}

async function openDeveloperTools(page: import('@playwright/test').Page): Promise<void> {
    await page.locator(TOGGLE).first().click();
    await expect(page.locator(DEV_BODY)).toBeVisible();
}

/**
 * A flow document with one marked run, one plain run and one empty paragraph.
 *
 * The same shape the inherited editing suite uses, because the things this file has to show - that a run of text
 * lands inside the surface, that an empty paragraph is still clickable, that a formatting press keeps the selection
 * the person made - all need a marked run, an unmarked run and an empty block.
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

interface Box { x: number; y: number; width: number; height: number }

/** The bounding box of one selector, or null when the selector matches nothing. */
async function boxOf(page: import('@playwright/test').Page, selector: string): Promise<Box | null> {
    return page.evaluate((target: string) => {
        const element = document.querySelector(target);
        if (element === null) return null;
        const box = element.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
    }, selector);
}

function contains(outer: Box | null, inner: Box | null): boolean {
    if (outer === null || inner === null) return false;
    return inner.x >= outer.x - 0.5
        && inner.y >= outer.y - 0.5
        && inner.x + inner.width <= outer.x + outer.width + 0.5
        && inner.y + inner.height <= outer.y + outer.height + 0.5;
}

/**
 * The kind a canonical mark entry names.
 *
 * DJSON writes a plain mark as a bare string and a payload mark as an object carrying `type`, which is why a formatting
 * claim has to read the kind rather than compare the entry.
 */
function markKindOf(mark: unknown): string {
    if (typeof mark === 'string') return mark;
    if (typeof mark === 'object' && mark !== null) {
        const type = (mark as Record<string, unknown>).type;
        if (typeof type === 'string') return type;
    }
    return '';
}

test.describe('WE-M1.4-P.4.1 Playground organisation', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
    });

    // ------------------------------------------------------------------------ region order

    test('the page presents the six regions in the order the directive gives them', async ({ page }) => {
        const regions = await page.evaluate(() => {
            const order = ['[data-role="playground-header"]', '[data-role="playground-doc-toolbar"]',
                '[data-role="playground-toolbar"]', '[data-role="playground-surface"]',
                '[data-role="playground-statusbar"]', '[data-role="playground-devtools"]'];
            return order.map((selector) => {
                const element = document.querySelector(selector);
                if (element === null) return { selector, present: false, top: -1, height: -1 };
                const box = element.getBoundingClientRect();
                return { selector, present: true, top: Math.round(box.top), height: Math.round(box.height) };
            });
        });

        for (const region of regions) {
            expect(region.present, region.selector).toBe(true);
            expect(region.height, region.selector).toBeGreaterThan(0);
        }
        const tops = regions.map((region) => region.top);
        expect(tops, JSON.stringify(regions)).toEqual([...tops].sort((a, b) => a - b));
    });

    test('the header is compact and carries the development-only indicator', async ({ page }) => {
        const header = await page.evaluate(() => {
            const element = document.querySelector('[data-role="playground-header"]');
            if (element === null) throw new Error('no header region on the page');
            const badge = element.querySelector('[data-role="playground-dev-badge"]');
            return {
                title: element.querySelector('[data-role="playground-title"]')?.textContent ?? '',
                badge: badge?.textContent ?? '',
                height: Math.round(element.getBoundingClientRect().height),
            };
        });
        expect(header.title).toContain('WebEditor v2 Playground');
        expect(header.badge.toLowerCase()).toContain('development only');
        // Compact: one line of heading, not the paragraphs of explanation the page used to open with.
        expect(header.height).toBeLessThan(64);
    });

    // ------------------------------------------------------------------------ projection containment

    test('the projected document appears inside the editing surface', async ({ page }) => {
        await openDeveloperTools(page);
        await openDocument(page, flowDocument());

        const surface = await boxOf(page, '[data-role="playground-surface"]');
        const stage = await boxOf(page, '#we-playground-stage');
        const flow = await boxOf(page, FLOW_ROOT);

        expect(surface, 'the surface region exists').not.toBeNull();
        expect(stage, 'the stage exists').not.toBeNull();
        expect(flow, 'the projection root exists inside the stage').not.toBeNull();
        expect(contains(surface, stage), 'the stage is inside the surface region').toBe(true);
        expect(contains(surface, flow), 'the projected document is inside the surface region').toBe(true);

        // The document's own text is inside the surface, which is the direct assertion against the reported defect.
        const textBox = await page.evaluate(() => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            if (root === null) throw new Error('no projection root');
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            const first = walker.nextNode();
            if (first === null) throw new Error('the projection carries no text');
            const range = document.createRange();
            range.selectNodeContents(first);
            const box = range.getBoundingClientRect();
            return { x: box.x, y: box.y, width: box.width, height: box.height, text: (first as Text).data };
        });
        expect(textBox.text, 'the projection projects the document text').toBe('alpha');
        expect(contains(surface, { x: textBox.x, y: textBox.y, width: textBox.width, height: textBox.height }),
            'the first run of the document is inside the surface').toBe(true);
    });

    test('the editing surface is a real region: distinct background, padding and a minimum height', async ({ page }) => {
        const measured = await page.evaluate(() => {
            const stage = document.querySelector('#we-playground-stage');
            const surface = document.querySelector('[data-role="playground-surface"]');
            if (stage === null || surface === null) throw new Error('the editing surface is missing');
            const stageStyle = getComputedStyle(stage);
            const surfaceStyle = getComputedStyle(surface);
            return {
                stageBackground: stageStyle.backgroundColor,
                stagePaddingTop: Number.parseInt(stageStyle.paddingTop, 10),
                stagePaddingLeft: Number.parseInt(stageStyle.paddingLeft, 10),
                stageHeight: Math.round(stage.getBoundingClientRect().height),
                surfaceBackground: surfaceStyle.backgroundColor,
                // No nested scroller: the surface and the stage must not scroll on their own.
                stageOverflow: stageStyle.overflowY,
                surfaceOverflow: surfaceStyle.overflowY,
            };
        });
        expect(measured.stageBackground).toBe('rgb(255, 255, 255)');
        expect(measured.surfaceBackground).not.toBe('rgb(255, 255, 255)');
        expect(measured.stagePaddingTop).toBeGreaterThanOrEqual(12);
        expect(measured.stagePaddingLeft).toBeGreaterThanOrEqual(12);
        expect(measured.stageHeight).toBeGreaterThanOrEqual(240);
        expect(measured.stageOverflow).toBe('visible');
        expect(measured.surfaceOverflow).toBe('visible');
    });

    test('the canonical JSON import control is not inside the editing surface', async ({ page }) => {
        await openDeveloperTools(page);
        const inside = await page.evaluate(() => {
            const surface = document.querySelector('[data-role="playground-surface"]');
            const body = document.querySelector('[data-role="playground-devtools-body"]');
            const toolbar = document.querySelector('[data-role="playground-doc-toolbar"]');
            if (surface === null || body === null || toolbar === null) throw new Error('the surface, the developer panel or the document toolbar is missing');
            const open = document.querySelector('#we-playground-open');
            const file = document.querySelector('#we-playground-file');
            const report = document.querySelector('[data-role="playground-report"]');
            if (open === null || file === null || report === null) throw new Error('an import control is missing');
            return {
                openInSurface: surface.contains(open),
                fileInSurface: surface.contains(file),
                reportInSurface: surface.contains(report),
                openInDevTools: body.contains(open),
                // WE-M1.4-P.4.1-R1 (WP1): the picker is a document command, so it belongs to the document toolbar - and
                // it is no longer a developer tool, which is what keeps it out of the surface as well.
                fileInDevTools: body.contains(file),
                fileInDocToolbar: toolbar.contains(file),
            };
        });
        expect(inside.openInSurface).toBe(false);
        expect(inside.fileInSurface).toBe(false);
        expect(inside.reportInSurface).toBe(false);
        expect(inside.openInDevTools).toBe(true);
        expect(inside.fileInDevTools).toBe(false);
        expect(inside.fileInDocToolbar).toBe(true);
    });

    // ------------------------------------------------------------------------ developer panel isolation

    test('the developer panel is closed by default and its controls are still in the document', async ({ page }) => {
        const state = await page.evaluate(() => {
            const body = document.querySelector('[data-role="playground-devtools-body"]');
            if (body === null) throw new Error('the developer panel body is missing');
            return {
                display: getComputedStyle(body).display,
                commands: document.querySelectorAll('[data-role="playground-command"]').length,
                inProjection: document.querySelectorAll('#we-playground-stage div.we-flow [data-role="playground-command"]').length,
            };
        });
        expect(state.display).toBe('none');
        expect(state.commands).toBeGreaterThan(0);
        expect(state.inProjection).toBe(0);
    });

    test('opening and closing the developer panel leaves the document and the projection untouched', async ({ page }) => {
        await openDeveloperTools(page);
        await openDocument(page, flowDocument());
        await enableEditing(page);
        const before = await exportedText(page);
        const beforeNodes = await page.evaluate(() => document.querySelectorAll('#we-playground-stage *').length);

        await page.locator(TOGGLE).first().click();
        await expect(page.locator(DEV_BODY)).toBeHidden();
        await page.locator(TOGGLE).first().click();
        await expect(page.locator(DEV_BODY)).toBeVisible();

        const afterNodes = await page.evaluate(() => document.querySelectorAll('#we-playground-stage *').length);
        expect(afterNodes, 'the projection was not rebuilt or emptied by the panel toggle').toBe(beforeNodes);
        expect(await exportedText(page), 'the canonical document is byte-identical across the toggle').toBe(before);

        // The controlled editing host is still the element the browser layer wrote into: the attribute the layer owns
        // survives the panel toggle rather than being re-authored or lost.
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe('true');
    });

    test('no developer or toolbar control is inside the document editing projection', async ({ page }) => {
        await openDeveloperTools(page);
        await openDocument(page, flowDocument());
        const counts = await page.evaluate(() => {
            const stage = document.querySelector('#we-playground-stage');
            if (stage === null) throw new Error('no stage');
            const controls = document.querySelectorAll('[data-role="playground-command"], [data-role="playground-toolbar"], [data-role="playground-doc-toolbar"]');
            let insideStage = 0;
            controls.forEach((control) => {
                if (stage.contains(control)) insideStage += 1;
            });
            return {
                insideStage,
                inFlow: document.querySelectorAll('#we-playground-stage div.we-flow [data-role], #we-playground-stage div.we-flow input, #we-playground-stage div.we-flow textarea, #we-playground-stage div.we-flow button').length,
            };
        });
        expect(counts.insideStage).toBe(0);
        expect(counts.inFlow).toBe(0);
    });

    test('clicking a developer control cannot mutate the document', async ({ page }) => {
        await openDeveloperTools(page);
        await openDocument(page, flowDocument());
        const before = await exportedText(page);

        const expectedKinds: Record<string, string> = {
            inspect: 'inspect',
            diagnostics: 'diagnostics',
            probe: 'probe',
            selection: 'selection',
            refresh: 'outcome',
            toolbar: 'toolbar',
            editing: 'editing',
            clipboard: 'clipboard',
            captureTarget: 'outcome',
        };
        for (const command of Object.keys(expectedKinds)) {
            const envelope = await clickCommand(page, command, expectedKinds[command]);
            const kind = typeof envelope.kind === 'string' ? envelope.kind : '';
            expect(kind, `the ${command} control answered`).not.toBe('export');
        }

        expect(await exportedText(page), 'no diagnostic control changed the canonical document').toBe(before);
    });

    // ------------------------------------------------------------------------ toolbar organisation

    test('the document toolbar holds the document management controls and the sample selector', async ({ page }) => {
        const bar = await page.evaluate(() => {
            const toolbar = document.querySelector('[data-role="playground-doc-toolbar"]');
            if (toolbar === null) throw new Error('no document toolbar');
            return {
                commands: Array.from(toolbar.querySelectorAll('[data-command]')).map((c) => c.getAttribute('data-command')),
                open: Array.from(toolbar.querySelectorAll('input[type="file"]')).map((c) => c.getAttribute('data-role')),
                samples: Array.from(toolbar.querySelectorAll('select[data-role="playground-sample-select"] option')).map((o) => o.getAttribute('value')),
                editModes: toolbar.querySelectorAll('[data-role="playground-edit-mode"]').length,
            };
        });
        // WE-M1.4-P.4.1-R1 (WP1 and WP3): the row is New, Open, Export and one sample dropdown. Open is the browser's
        // own picker rather than a button, so it carries no data-command of its own - the command it triggers is openFile,
        // which the browser layer issues itself once the picker has closed - and the editing controls have moved out of
        // this row into the developer panel (WP2), because the reusable editor must not offer an end-user Edit on/off
        // toggle.
        expect(bar.commands).toEqual(['new', 'export']);
        expect(bar.open).toEqual(['playground-file']);
        // The dropdown's first option is the neutral placeholder the page publishes for itself (F-P41R1-02); the six
        // built-in samples follow it, so the row still lists every sample the browser layer reports. P.4.2a adds
        // `navigation-verification`, which is an added sample rather than a change to any behaviour this row pins.
        expect(bar.samples).toEqual(['', 'empty', 'flow-basic', 'flow-structure', 'unicode-boundaries', 'hostile-content', 'navigation-verification']);
        expect(bar.editModes).toBe(0);

        const devTools = await page.evaluate(() => {
            const body = document.querySelector('[data-role="playground-devtools-body"]');
            if (body === null) throw new Error('no developer panel body');
            return {
                editModes: Array.from(body.querySelectorAll('[data-role="playground-edit-mode"]')).map((b) => b.getAttribute('data-command')),
                rawImport: body.querySelectorAll('[data-command="openSupplied"]').length,
                fileInputs: body.querySelectorAll('input[type="file"]').length,
            };
        });
        expect(devTools.editModes).toEqual(['editOn', 'editOff']);
        // Raw import stays a developer tool, and it is the only place a file control is no longer needed: the picker
        // belongs to the document toolbar now.
        expect(devTools.rawImport).toBe(1);
        expect(devTools.fileInputs).toBe(0);
    });

    test('the formatting toolbar groups the accepted controls and names each one accessibly', async ({ page }) => {
        const toolbar = await page.evaluate(() => {
            const bar = document.querySelector('[data-role="playground-toolbar"]');
            if (bar === null) throw new Error('no formatting toolbar');
            return {
                marks: Array.from(bar.querySelectorAll('[data-role="playground-format"]')).map((b) => b.getAttribute('data-argument')),
                accessible: Array.from(bar.querySelectorAll('button')).every((b) => b.getAttribute('aria-label') !== null && b.getAttribute('title') !== null),
                history: Array.from(bar.querySelectorAll('[data-role="playground-history"]')).map((b) => b.getAttribute('data-command')),
                states: Array.from(bar.querySelectorAll('[data-role="playground-state-chip"]')).map((c) => c.getAttribute('data-control')),
            };
        });
        expect(toolbar.marks).toEqual(['bold', 'italic', 'underline', 'strike', 'superscript', 'subscript']);
        expect(toolbar.accessible).toBe(true);
        // WE-M1.5-C WP2 supersedes the case that pinned two always-disabled "Future" controls in this toolbar. Undo and
        // Redo are now real controls carrying commands, and they are the first group in the toolbar rather than the last.
        expect(toolbar.history).toEqual(['undo', 'redo']);
        expect(toolbar.states).toEqual(['bold', 'italic', 'underline', 'strike', 'superscript', 'subscript', 'color', 'highlight', 'link', 'clear']);

        const order = await page.evaluate(() => {
            const bar = document.querySelector('[data-role="playground-toolbar"]');
            if (bar === null) throw new Error('no formatting toolbar');
            const names: string[] = [];
            bar.querySelectorAll('span.we-playground-group, button').forEach((node) => {
                if (node.tagName === 'BUTTON') {
                    names.push(node.getAttribute('data-role') ?? '');
                    return;
                }
                names.push((node.textContent ?? '').trim());
            });
            return names;
        });
        // Directive WP2: the two history controls sit together near the beginning of the toolbar, ahead of the basic
        // formatting group P.3 opened it with.
        expect(order.slice(0, 4)).toEqual(['History', 'playground-history', 'playground-history', 'Basic']);
    });

    // WE-M1.5-C WP2 supersedes the inherited case "undo and redo are shown as explicitly unavailable and carry no
    // command", which pinned P.3's deliberate gap: two always-disabled buttons with no `data-command` and a label saying
    // "not available". WE-M1.5-C closes that gap, so the guarantee the case carried - a person can always tell what the
    // controls will and will not do - is restated below as a positive assertion: the controls carry commands, they are
    // named accessibly, their tooltip states the shortcuts, and with nothing in force to restore they start out disabled
    // rather than clickable-and-refusing.
    test('the history controls carry commands, name their shortcuts, and start out disabled', async ({ page }) => {
        const history = await page.evaluate(() => Array.from(document.querySelectorAll('[data-role="playground-history"]')).map((b) => ({
            label: b.getAttribute('aria-label'),
            title: b.getAttribute('title'),
            command: b.getAttribute('data-command'),
            disabled: b.hasAttribute('disabled'),
        })));
        expect(history.map((control) => control.command)).toEqual(['undo', 'redo']);
        expect(history.map((control) => control.label)).toEqual(['Undo', 'Redo']);
        for (const control of history) {
            expect(control.disabled).toBe(true);
            expect(control.title).toMatch(/Ctrl\+Z|Ctrl\+Y|Ctrl\+Shift\+Z/);
            expect(control.title).toMatch(/Command/);
        }
    });

    // ------------------------------------------------------------------------ toolbar interaction

    test('a real pointer press on a formatting control keeps the selection the person made', async ({ page }) => {
        await openDeveloperTools(page);
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // A real drag inside the projected document, so the selection is the browser's own.
        const box = await page.locator(FLOW_ROOT).first().boundingBox();
        if (box === null) throw new Error('the projection root has no box');
        await page.mouse.move(box.x + 12, box.y + 10);
        await page.mouse.down();
        await page.mouse.move(box.x + 90, box.y + 10);
        await page.mouse.up();
        await page.waitForTimeout(200);

        const selected = await page.evaluate(() => document.getSelection()?.toString() ?? '');
        expect(selected.length).toBeGreaterThan(0);

        const applied = await pressToolbar(page, '[data-role="playground-format"][data-argument="italic"]', 'format');
        expect((applied.format as Record<string, unknown>).ok, JSON.stringify(applied)).toBe(true);

        const exported = JSON.parse(await exportedText(page)) as { sections: { blocks: { content?: { marks?: unknown[] }[] }[] }[] };
        const marks = exported.sections[0].blocks.flatMap((block) => block.content ?? []).flatMap((run) => run.marks ?? []);
        expect(marks.map(markKindOf).filter((kind) => kind === 'italic').length, `the italic mark is authored in the canonical document: ${JSON.stringify(marks)}`)
            .toBeGreaterThan(0);

        // The browser's own selection is still inside the projection after the press moved focus.
        const stillInside = await page.evaluate(() => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            if (root === null) throw new Error('no projection root');
            const selection = document.getSelection();
            if (selection === null || selection.anchorNode === null) return false;
            return root.contains(selection.anchorNode);
        });
        expect(stillInside).toBe(true);
    });

    test('the toolbar state readout reflects the canonical report, not the rendered appearance', async ({ page }) => {
        await openDeveloperTools(page);
        await openDocument(page, flowDocument());

        // With no selection at all, every range control has to answer `unavailable` - a DOM-derived readout would
        // instead show the bold run that is visibly on screen.
        const before = await page.evaluate(() => Array.from(document.querySelectorAll('[data-role="playground-state-chip"]'))
            .map((chip) => ({ control: chip.getAttribute('data-control'), state: chip.getAttribute('data-state') })));
        expect(before.every((row) => row.state === 'unavailable'), JSON.stringify(before)).toBe(true);

        await enableEditing(page);
        const box = await page.locator(FLOW_ROOT).first().boundingBox();
        if (box === null) throw new Error('the projection root has no box');
        await page.mouse.click(box.x + 12, box.y + 10);
        await page.waitForTimeout(300);
        // A collapsed caret is still not a range: the controls stay unavailable rather than guessing a state.
        const collapsed = await page.evaluate(() => Array.from(document.querySelectorAll('[data-role="playground-state-chip"]'))
            .map((chip) => chip.getAttribute('data-state')));
        expect(collapsed.every((state) => state === 'unavailable'), JSON.stringify(collapsed)).toBe(true);

        await page.mouse.move(box.x + 12, box.y + 10);
        await page.mouse.down();
        await page.mouse.move(box.x + 90, box.y + 10);
        await page.mouse.up();
        await page.waitForTimeout(500);
        // The readout is the browser layer's report, so it moves when the page issues a command - never from what the
        // projection happens to look like. `inspect` is a read that changes nothing, which is what makes it the right
        // control to refresh with.
        await clickCommand(page, 'inspect', 'inspect');
        const range = await page.evaluate(() => Array.from(document.querySelectorAll('[data-role="playground-state-chip"]'))
            .map((chip) => ({ control: chip.getAttribute('data-control'), state: chip.getAttribute('data-state') })));
        expect(range.some((row) => row.state === 'applied'), `the bold run inside the drag shows as applied: ${JSON.stringify(range)}`).toBe(true);
        expect(range.some((row) => row.state === 'not-applied'), `the unmarked part shows as not applied: ${JSON.stringify(range)}`).toBe(true);
    });

    // ------------------------------------------------------------------------ caret and focus placement

    test('a caret placed by a real click lands inside the editing surface', async ({ page }) => {
        await openDeveloperTools(page);
        await openDocument(page, flowDocument());
        await enableEditing(page);

        const caret = await page.evaluate(() => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            if (root === null) throw new Error('no projection root');
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            const first = walker.nextNode();
            if (first === null) throw new Error('the projection carries no text');
            const range = document.createRange();
            range.setStart(first, 1);
            range.setEnd(first, 2);
            const box = range.getBoundingClientRect();
            return { x: box.x + 1, y: box.y + box.height / 2 };
        });

        await page.mouse.click(caret.x, caret.y);
        await page.waitForTimeout(300);

        const focus = await page.evaluate(() => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            const surface = document.querySelector('[data-role="playground-surface"]');
            if (root === null || surface === null) throw new Error('no projection root or surface');
            const active = document.activeElement;
            const selection = document.getSelection();
            let caretInsideSurface = false;
            if (selection !== null && selection.anchorNode !== null) {
                const box = selection.getRangeAt(0).cloneRange().getBoundingClientRect();
                const surfaceBox = surface.getBoundingClientRect();
                caretInsideSurface = box.x >= surfaceBox.x && box.y >= surfaceBox.y
                    && box.x <= surfaceBox.x + surfaceBox.width && box.y <= surfaceBox.y + surfaceBox.height;
            }
            return { hostFocused: active !== null && (active === root || root.contains(active)), caretInsideSurface };
        });
        expect(focus.hostFocused, 'the click put the caret in the editing host, not in a control').toBe(true);
        expect(focus.caretInsideSurface).toBe(true);
    });

    test('an empty paragraph is still clickable inside the surface', async ({ page }) => {
        await openDeveloperTools(page);
        await openDocument(page, flowDocument());
        await enableEditing(page);

        const affordance = await page.evaluate(() => {
            const caret = document.querySelector('#we-playground-stage div.we-flow .we-caret');
            if (caret === null) return null;
            const box = caret.getBoundingClientRect();
            return { x: box.x + box.width / 2, y: box.y + box.height / 2, ariaHidden: caret.getAttribute('aria-hidden') };
        });
        expect(affordance, 'the empty paragraph carries the caret affordance').not.toBeNull();
        if (affordance === null) throw new Error('the empty paragraph carries no caret affordance');
        expect(affordance.ariaHidden).toBe('true');

        await page.mouse.click(affordance.x, affordance.y);
        await page.waitForTimeout(300);
        const focused = await page.evaluate(() => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            if (root === null) throw new Error('no projection root');
            const active = document.activeElement;
            return active !== null && (active === root || root.contains(active));
        });
        expect(focused, 'the empty paragraph affordance takes the caret').toBe(true);
    });

    // ------------------------------------------------------------------------ responsive layout

    for (const width of [1440, 1100, 720]) {
        test(`the layout holds at ${width}px without a sideways scroll`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await openDeveloperTools(page);
            await openDocument(page, flowDocument());

            const measured = await page.evaluate(() => {
                const surface = document.querySelector('[data-role="playground-surface"]')?.getBoundingClientRect();
                const stage = document.querySelector('#we-playground-stage')?.getBoundingClientRect();
                const flow = document.querySelector('#we-playground-stage div.we-flow')?.getBoundingClientRect();
                if (surface === undefined || stage === undefined || flow === undefined) throw new Error('the surface is missing');
                return {
                    viewport: window.innerWidth,
                    documentScrollWidth: document.documentElement.scrollWidth,
                    surfaceRight: surface.right,
                    stageRight: stage.right,
                    flowRight: flow.right,
                    stageLeft: stage.left,
                    stageHeight: stage.height,
                };
            });
            expect(measured.documentScrollWidth, 'nothing widens the page past the viewport').toBeLessThanOrEqual(measured.viewport);
            expect(measured.surfaceRight).toBeLessThanOrEqual(measured.viewport);
            expect(measured.stageRight).toBeLessThanOrEqual(measured.viewport);
            expect(measured.flowRight).toBeLessThanOrEqual(measured.stageRight);
            expect(measured.stageLeft).toBeGreaterThanOrEqual(0);
            expect(measured.stageHeight).toBeGreaterThanOrEqual(200);
        });
    }
});
