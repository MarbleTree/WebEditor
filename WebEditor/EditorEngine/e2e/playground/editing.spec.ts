// WE-M1.4-P.3 (WP7): real-browser interactive editing, formatting and clipboard verification.
//
// Directive section 10.2 lists 33 required workflows. They are required *scenarios*, not a mandatory one-test-per-
// scenario count, and every one of them below is driven through the served, fingerprinted Playground the way a person
// would drive it: a real mouse pointer for carets, drags and toolbar controls, and real keyboard events for typing,
// deletion, paragraph splitting, navigation and clipboard shortcuts. Synthetic events appear only where the browser
// cannot be made to produce the state at all - IME composition, an HTML-only clipboard payload, a duplicate `beforeinput`
// for an intent already dispatched, an injected DOM mutation - and each such case says so beside the dispatch.
//
// Correctness is proved against canonical content, never against the DOM. The document is read back through the page's
// own export control, which hands over the lossless DJSON text behind an object URL, and the expected text, marks and
// structural identities beside each case are authored by hand from the fixture that declares them. Where a case also
// reads the browser's own Selection, that is a second and independent surface and never the sole proof.
//
// Two differences from the inherited specs are deliberate and both come from WP5:
//
//   * Formatting controls are pressed with a real mouse pointer (`locator.click()`), as directive §7.4 requires. A real
//     click on a button moves Chromium's caret into that button and fires a `selectionchange`, which this layer must and
//     does refuse as a selection outside the projection. That is exactly why the toolbar captures an explicitly owned
//     command target on `mousedown`, before focus moves (directive §7.2), and why these cases can assert both the
//     formatting result and the ownership refusal in the same breath.
//   * The command buttons are addressed by `data-command` alone rather than by `data-role="playground-command"`, because
//     the P.3 toolbar buttons carry their own roles - that separation is what keeps document editing visibly apart from
//     the diagnostic controls (directive §7.1).
//
// The timing fields the reports publish are read and printed, never asserted against a threshold: directive §10.4 forbids
// machine-dependent timing assertions.
import { test, expect } from '@playwright/test';

const PAGE_URL = process.env.PLAYGROUND_URL ?? 'http://localhost:5190/playground';

const REPORT = '[data-role="playground-report"]';
const STATUS_VALUE = '[data-role="playground-status-value"]';
const ROOT_COUNT = '[data-role="playground-engine-root-count"]';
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

/**
 * Wait for the page to publish the envelope produced by a control the case pressed.
 *
 * "The report changed" is not sufficient on its own: while the panel is building its colour and hyperlink selects it
 * publishes a `palette` envelope of its own, and that envelope can land after the case's first press. It is never a
 * response to a control, so it is skipped here rather than being mistaken for one (the inherited specs solve the same
 * race with `clickCommandAwaitingKind`). No case in this file presses the palette control, so the filter cannot hide
 * a real response.
 */
async function awaitReportChange(page: import('@playwright/test').Page, before: string): Promise<string> {
    let latest = before;
    await expect.poll(async () => {
        const text = await reportText(page);
        latest = text;
        if (text === before) return false;
        try {
            return (JSON.parse(text) as { kind?: unknown }).kind !== 'palette';
        } catch {
            return false;
        }
    }, { timeout: 20_000 }).toBe(true);
    return latest;
}

/**
 * Click one of the page's controls and wait for the page to publish the result.
 *
 * Addressed by `data-command` alone, which covers both the inherited diagnostic controls and the P.3 toolbar. Every
 * command names one button except `format` and `color`, which are always given an argument here.
 *
 * Pressed programmatically rather than with a pointer: these are the document and inspector commands, and a real click
 * on any of them would move Chromium's caret into the button and erase the in-editor caret the case is observing. The
 * formatting controls, where directive §7.4 demands a real pointer, use `pressToolbar` below instead.
 */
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
    return JSON.parse(await awaitReportChange(page, before)) as never;
}

/**
 * Press the same control several times in a row, then wait for the page's latest report.
 *
 * The page publishes only its most recent envelope, so a case that wants to show a control is safe to press repeatedly
 * cannot wait between presses: two identical reports are indistinguishable and the wait would never resolve. The presses
 * are issued together instead, and the case inspects the report the last one produced - if any earlier press had
 * consumed the state the case is watching for, the report after it would describe something else.
 */
async function clickCommandTimes(
    page: import('@playwright/test').Page,
    command: string,
    times: number,
): Promise<Record<string, unknown>> {
    const before = await reportText(page);
    await page.evaluate((press: { target: string; times: number }) => {
        const button = document.querySelector<HTMLElement>(press.target);
        if (button === null) throw new Error(`no ${press.target} command button`);
        for (let index = 0; index < press.times; index += 1) button.click();
    }, { target: `[data-command="${command}"]`, times });
    return JSON.parse(await awaitReportChange(page, before)) as never;
}

/**
 * Press a toolbar control with a real mouse pointer (directive §7.4).
 *
 * The pointer click is the point of the assertion: it is what makes focus move, `selectionchange` fire and the
 * in-editor native selection be discarded, so the case can show that the formatting still landed on the selection the
 * person had. Playwright's actionability checks stay on - a control that is covered, disabled or zero-sized fails the
 * case rather than being clicked through.
 */
async function pressToolbar(
    page: import('@playwright/test').Page,
    selector: string,
): Promise<Record<string, unknown>> {
    const before = await reportText(page);
    await page.locator(selector).first().click();
    return JSON.parse(await awaitReportChange(page, before)) as never;
}

function envelopeOf(envelope: Record<string, unknown>, kind: string): Record<string, unknown> {
    // The envelope's own refusal code and detail are the useful failure message, so they go in the assertion label
    // rather than leaving the case with only `expected refusal, received outcome`.
    expect(envelope.kind, JSON.stringify(envelope)).toBe(kind);
    return envelope[kind] as Record<string, unknown>;
}

/**
 * Give the page a canonical DJSON document, the way a developer pastes one in.
 *
 * Assigned rather than typed, exactly as the inherited specs do: the browser layer reads this control directly, and
 * Playwright's `fill()` would focus the textarea and move Chromium's caret into it.
 */
/**
 * WE-M1.4-P.4.1 (WP4): open the Playground's developer panel.
 *
 * The panel is closed by default - that is the point of P.4.1 - so a case that reaches a diagnostic control opens it
 * the way a person does, by pressing the page's own toggle. The controls are in the document either way, so this is
 * an interaction step rather than a change to what the page offers. It happens before any selection exists, so the
 * pointer click that opens it cannot disturb a caret or a range a case is about to establish.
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

async function openDocument(page: import('@playwright/test').Page, text: string): Promise<void> {
    await supplyDocument(page, text);
    expect(envelopeOf(await clickCommand(page, 'openSupplied'), 'outcome')).toMatchObject({ ok: true });
}

/**
 * Choose one of the built-in samples from the page's dropdown, the way a developer does (WE-M1.4-P.4.1-R1 WP3).
 *
 * The helper writes nothing into the select but the option to pick. It deliberately does not clear the selector first:
 * once an opening attempt completes the page returns the dropdown to its placeholder, so even a repeat of the sample
 * already in force is a change the browser reports on its own.
 */
async function chooseSample(page: import('@playwright/test').Page, name: string): Promise<Record<string, unknown>> {
    const before = await reportText(page);
    await page.locator('#we-playground-sample').selectOption(name);
    return JSON.parse(await awaitReportChange(page, before)) as never;
}

/**
 * Turn controlled editing on (directive §3.1).
 *
 * WE-M1.4-P.4.1-R1 (WP2) enables editing when the Playground attaches, so this is no longer a step every editing case
 * needs; it stays here because it is still the page's own Edit on control, and because the published root carrying
 * `contenteditable="true"` is the visible half of the controlled-editing contract and is asserted rather than assumed.
 * A case that calls it is therefore also showing that re-authorising an already editable session is accepted.
 */
async function enableEditing(page: import('@playwright/test').Page): Promise<void> {
    expect(envelopeOf(await clickCommand(page, 'editOn'), 'outcome')).toMatchObject({ ok: true });
    expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe('true');
}

/**
 * WE-M1.4-P.4.1-R1 (WP2): put the page back into a read-only state through its own Edit off control.
 *
 * Editing is now enabled when the Playground attaches, so a case that needs a projection which is not an editing host
 * has to establish that state instead of assuming it. The behavioral assertion is unchanged - only the state it depends
 * on is now set up explicitly, through the developer panel control the directive moved these controls into.
 */
async function disableEditing(page: import('@playwright/test').Page): Promise<void> {
    expect(envelopeOf(await clickCommand(page, 'editOff'), 'outcome')).toMatchObject({ ok: true });
    expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe(null);
}

/**
 * The lossless canonical document behind an export envelope's download URL.
 *
 * This is the correctness surface for every case below: it is the engine's own serialization of the snapshot the session
 * adopted, not a rendering of the DOM and not the DOM itself.
 */
async function exportedDocument(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    const envelope = await clickCommand(page, 'export');
    expect(envelope.kind).toBe('export');
    const url = String(envelope.downloadUrl);
    expect(url).toMatch(/^blob:/);
    const text = await page.evaluate((target: string) => fetch(target).then((r) => r.text()), url);
    return JSON.parse(text) as Record<string, unknown>;
}

interface Paragraph { id: string; type: string; text: string; content: { text: string; marks: unknown[] }[] }

/**
 * The kind a canonical mark entry names.
 *
 * DJSON writes a plain mark as a bare string and a payload mark as an object carrying `type` (a colour adds `value`,
 * a hyperlink adds `href`), which is why the run typing is `unknown[]` rather than `string[]`: a formatting case that
 * asserted on `string[]` would silently miss every colour, highlight and hyperlink it applied.
 */
function markKindOf(mark: unknown): string {
    return typeof mark === 'string' ? mark : String((mark as Record<string, unknown>)?.type ?? '');
}

/**
 * The exported document flattened to the things the directive asks to be verified: block identity, block type, the
 * paragraph's own text, and each run's text with its mark kinds.
 *
 * Paragraph text is asserted rather than run arrays wherever a case does not care how the engine segmented the run,
 * because run segmentation is the engine's business; the marks and the identities are not.
 */
function paragraphs(doc: Record<string, unknown>): Paragraph[] {
    const sections = (doc.sections ?? []) as Record<string, unknown>[];
    expect(sections.length).toBe(1);
    const blocks = ((sections[0].blocks ?? []) as Record<string, unknown>[]) as unknown as Paragraph[];
    for (const block of blocks) {
        block.text = (block.content ?? []).reduce((all, item) => all + item.text, '');
    }
    return blocks;
}

function texts(paragraphsValue: Paragraph[]): string[] {
    return paragraphsValue.map((block) => block.text);
}

/** Every marked run in the document, with the mark kinds it carries. */
function markedRuns(paragraphsValue: Paragraph[]): { text: string; kinds: string[] }[] {
    const found: { text: string; kinds: string[] }[] = [];
    for (const block of paragraphsValue) {
        for (const item of block.content ?? []) {
            const marks = item.marks ?? [];
            if (marks.length > 0) found.push({ text: item.text, kinds: marks.map(markKindOf) });
        }
    }
    return found;
}

/** The payload of the one mark of a given kind, so a colour or href can be asserted rather than inferred. */
function markOf(paragraphsValue: Paragraph[], kind: string): Record<string, unknown> | null {
    for (const block of paragraphsValue) {
        for (const item of block.content ?? []) {
            for (const mark of item.marks ?? []) {
                if (markKindOf(mark) === kind) return typeof mark === 'string' ? {} : (mark as Record<string, unknown>);
            }
        }
    }
    return null;
}

// ------------------------------------------------------------------- the browser's own selection

/**
 * The browser's own selection, described without the bridge.
 *
 * Supplementary evidence only: the canonical proof is the exported document. This is here because the directive asks
 * selection *direction* to be preserved, and direction is a property of the browser's range that the exported DJSON
 * cannot show.
 */
async function nativeSelection(page: import('@playwright/test').Page): Promise<{
    present: boolean;
    collapsed: boolean;
    runsBackward: boolean;
    text: string;
}> {
    return page.evaluate(() => {
        const root = document.querySelector('#we-playground-stage div.we-flow');
        const selection = document.getSelection();
        if (selection === null || selection.anchorNode === null || selection.focusNode === null) {
            return { present: false, collapsed: true, runsBackward: false, text: '' };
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
        };
    });
}

// --------------------------------------------------------------------- caret pointing

/**
 * The pixel that puts a caret at a chosen DOM boundary.
 *
 * Identical in behaviour to the inherited P.2c helper: a Range over the unit *at* the boundary gives that unit's box,
 * one pixel inside its leading edge is unambiguously before it, and a zero-area target returns null so a missing box
 * fails the case instead of quietly falling back to a synthetic selection assignment. A path that ends at a block is
 * resolved through the text that block projects, which keeps an offset stable across a mark command that splits the
 * block into several runs.
 */
async function caretPoint(page: import('@playwright/test').Page, path: number[], offset: number):
    Promise<{ x: number; y: number; edgeX: number; textIndex: number; textOffset: number; anchorId: string | null }> {
    const point = await page.evaluate((spec: { path: number[]; offset: number }) => {
        let node: Node | null = document.querySelector('#we-playground-stage div.we-flow');
        for (const step of spec.path) {
            node = node === null ? null : node.childNodes.item(step);
        }
        if (node === null) return null;
        const range = document.createRange();
        let length = 0;
        let target: Text | null = null;
        let textOffset = 0;
        if (node.nodeType === 3) {
            length = (node as Text).data.length;
            target = node as Text;
            textOffset = Math.min(spec.offset, length);
            const start = spec.offset < length ? spec.offset : Math.max(0, length - 1);
            range.setStart(node, start);
            range.setEnd(node, Math.min(start + 1, length));
        } else {
            // A path that ends at a block is resolved through the text that block projects, so the same offset means
            // the same place in the paragraph before and after a mark command splits it into several runs.
            const texts: Text[] = [];
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            for (let seen = walker.nextNode(); seen !== null; seen = walker.nextNode()) texts.push(seen as Text);
            for (const text of texts) length += text.data.length;
            if (length === 0) {
                if (node.childNodes.length === 0) {
                    range.selectNode(node);
                } else if (spec.offset < node.childNodes.length) {
                    range.selectNode(node.childNodes.item(spec.offset));
                } else {
                    range.selectNode(node.childNodes.item(node.childNodes.length - 1));
                }
            } else {
                let remaining = spec.offset < length ? spec.offset : length - 1;
                let chosen = texts[texts.length - 1];
                for (const text of texts) {
                    if (remaining < text.data.length) { chosen = text; break; }
                    remaining -= text.data.length;
                }
                target = chosen;
                textOffset = spec.offset < length ? remaining : chosen.data.length;
                range.setStart(chosen, remaining);
                range.setEnd(chosen, remaining + 1);
            }
        }
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return null;
        // Where this boundary sits in the projection's own text, so a drag can be checked against the browser's reading
        // of it rather than against a coordinate the harness assigned behind the layer's back.
        let textIndex = -1;
        if (target !== null && length > 0) {
            const root = document.querySelector('#we-playground-stage div.we-flow')!;
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let seen = 0;
            for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
                if (n === target) { textIndex = seen; break; }
                seen += 1;
            }
        }
        // Which projected element the aim sits in, identified by the canonical id the renderer stamped on it. A boundary
        // with no text of its own has no text index to confirm against, so this is what pins such an aim to its block.
        let anchorId: string | null = null;
        const stage = document.querySelector('#we-playground-stage div.we-flow')!;
        for (let el: Element | null = node.nodeType === 1 ? node as Element : node.parentElement;
            el !== null && el !== stage; el = el.parentElement) {
            const stamped = el.getAttribute('data-we-id');
            if (stamped !== null) {
                anchorId = stamped;
                break;
            }
        }
        // The collapsed rectangle sits exactly on the boundary; the unit box is what a click aims at.
        let edgeX = rect.left;
        if (target !== null && length > 0) {
            const edge = document.createRange();
            edge.setStart(target, textOffset);
            edge.setEnd(target, textOffset);
            const edgeRect = edge.getBoundingClientRect();
            if (!(edgeRect.width === 0 && edgeRect.height === 0)) {
                edgeX = edgeRect.left;
            }
        }
        const x = spec.offset < length ? rect.left + 1 : rect.right - 1;
        return { x, y: rect.top + rect.height / 2, edgeX, textIndex, textOffset, anchorId };
    }, { path, offset });
    expect(point, 'no caret point for path ' + path.join(',') + ' offset ' + offset).not.toBeNull();
    return point as {
        x: number; y: number; edgeX: number; textIndex: number; textOffset: number; anchorId: string | null,
    };
}

/**
 * Click inside a projected run, the way a developer places a caret.
 *
 * A paragraph long enough to wrap to more lines than the viewport shows puts its later boundaries below the fold,
 * where a mouse click has no hit target at all. Scrolling the page is what a real user does before aiming, so the
 * boundary is re-read in the scrolled coordinates rather than clicking a pixel the browser would never report.
 *
 * The click is then confirmed against the browser's own caret rather than assumed. Font metrics differ between
 * platforms, so a wrapped paragraph's last line sits at a different place on Linux than on Windows, and a click that
 * misses the text leaves no caret at all - which would otherwise show up only as a document that never changed. A
 * miss is retried with a nudged aim, and a persistent miss is reported with what the browser actually resolved.
 */
async function clickCaret(page: import('@playwright/test').Page, path: number[], offset: number): Promise<void> {
    let last: string | null = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
        const point = await caretPoint(page, path, offset);
        const inView = await page.evaluate((candidate: { x: number; y: number }) => {
            if (candidate.y >= 8 && candidate.y < window.innerHeight - 8
                && candidate.x >= 8 && candidate.x < window.innerWidth - 8) {
                return true;
            }
            // Two things have to be right before a scroll can bring a boundary into view. The measured position is
            // relative to the scroll already in force, so it becomes a document position before it becomes a scroll
            // offset; and the app's Bootstrap reboot sheet sets `scroll-behavior: smooth` on the root element, which
            // makes a scroll request animate rather than land. The harness owns the viewport rather than the page's
            // presentation, so it asks for an instant scroll and re-reads the boundary from settled coordinates - a
            // mid-animation reading would put the click on a line the browser has not finished moving.
            document.documentElement.style.scrollBehavior = 'auto';
            const documentY = candidate.y + window.scrollY;
            const limit = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            window.scrollTo(0, Math.min(limit, Math.max(0, Math.round(documentY - window.innerHeight / 2))));
            return false;
        }, { x: point.x, y: point.y });
        if (!inView) {
            continue;
        }
        const nudge = attempt % 3 === 0 ? 0 : (attempt % 3 === 1 ? -1 : 1);
        await page.mouse.click(point.x + nudge, point.y);
        const caret = await nativeCaret(page);
        // A boundary that carries text is confirmed at that boundary, whether the browser addressed the text node itself
        // or the element boundary that sits at the same place in the paragraph's text. A boundary with no text at all -
        // an empty paragraph, a zero-length run - has no text node to address, so what is confirmed there is that the
        // browser put its caret on an element inside the block the aim belongs to.
        const confirmed = caret !== null
            && (point.textIndex < 0
                ? caret.atElement && (point.anchorId === null || caret.anchorId === point.anchorId)
                : caret.textIndex === point.textIndex && caret.offset === point.textOffset);
        if (confirmed) {
            return;
        }
        last = caret === null
            ? 'no caret inside the projection at aim ' + (point.x + nudge) + ',' + point.y
            : JSON.stringify(caret) + ' at aim ' + (point.x + nudge) + ',' + point.y;
    }
    expect(last, 'a click could not place a caret at path '
        + path.join(',') + ' offset ' + offset + ' (last: ' + last + ')').toBeNull();
}

/**
 * The browser's own caret, addressed by projection text-node index and offset.
 *
 * Chromium does not always address a caret inside a text node: a click at the end of a run, or between two runs, is
 * reported at the enclosing element's child boundary. That is the same place in the paragraph's text but not the same
 * DOM position, so the element boundary is resolved to the projected text it sits next to - otherwise a caret the browser
 * did place is mistaken for a caret it did not.
 */
async function nativeCaret(page: import('@playwright/test').Page):
    Promise<{ textIndex: number; offset: number; atElement: boolean; anchorId: string | null } | null> {
    return await page.evaluate(() => {
        const root = document.querySelector('#we-playground-stage div.we-flow');
        const selection = document.getSelection();
        if (selection === null || selection.anchorNode === null) {
            return null;
        }
        if (root === null || (!root.contains(selection.anchorNode))) {
            return null;
        }
        const leaves: Text[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) leaves.push(n as Text);
        const atElement = selection.anchorNode.nodeType === 1;
        let anchorId: string | null = null;
        for (let el: Element | null = atElement
            ? selection.anchorNode as Element
            : selection.anchorNode.parentElement;
            el !== null && el !== root; el = el.parentElement) {
            const stamped = el.getAttribute('data-we-id');
            if (stamped !== null) {
                anchorId = stamped;
                break;
            }
        }
        if (!atElement) {
            for (let i = 0; i < leaves.length; i += 1) {
                if (leaves[i] === selection.anchorNode) {
                    return { textIndex: i, offset: selection.anchorOffset, atElement, anchorId };
                }
            }
            return null;
        }
        const caret = document.createRange();
        caret.setStart(selection.anchorNode,
            Math.min(selection.anchorOffset, selection.anchorNode.childNodes.length));
        let lastBefore = -1;
        let firstAtOrAfter = -1;
        for (let i = 0; i < leaves.length; i += 1) {
            if (caret.comparePoint(leaves[i], 0) < 0) {
                lastBefore = i;
            } else if (firstAtOrAfter === -1) {
                firstAtOrAfter = i;
            }
        }
        if (lastBefore !== -1) {
            return { textIndex: lastBefore, offset: leaves[lastBefore].data.length, atElement, anchorId };
        }
        if (firstAtOrAfter !== -1) {
            return { textIndex: firstAtOrAfter, offset: 0, atElement, anchorId };
        }
        // A caret inside a projection that projects no text at all - an empty paragraph in a document with no other
        // text - has no text boundary to report, so what is known about it is that it is on an element inside the
        // editor.
        return { textIndex: -1, offset: 0, atElement, anchorId };
    });
}

/** The browser's own selection endpoints, addressed by projection text-node index and offset. */
async function nativeEndpoints(page: import('@playwright/test').Page):
    Promise<{ anchor: { textIndex: number; offset: number }; focus: { textIndex: number; offset: number } } | null> {
    return await page.evaluate(() => {
        const root = document.querySelector('#we-playground-stage div.we-flow');
        const selection = document.getSelection();
        if (selection === null || selection.anchorNode === null || selection.focusNode === null) {
            return null;
        }
        const index = (node: Node): number => {
            const walker = document.createTreeWalker(root!, NodeFilter.SHOW_TEXT);
            let seen = 0;
            for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
                if (n === node) return seen;
                seen += 1;
            }
            return -1;
        };
        return {
            anchor: { textIndex: index(selection.anchorNode), offset: selection.anchorOffset },
            focus: { textIndex: index(selection.focusNode), offset: selection.focusOffset },
        };
    });
}

/**
 * Drag from one projected boundary to another, forward or backward.
 *
 * A drag is not a click: Chromium resolves a drag point that falls inside a glyph to the boundary *after* that glyph,
 * which is why aiming at the unit box produced a range one unit wide at each end. The boundary pixel is aimed at first
 * and then nudged, and the browser's own endpoints are read back so the range is confirmed rather than assumed - a
 * mismatch is reported rather than quietly editing a different range than the scenario describes.
 */
async function dragCaret(page: import('@playwright/test').Page,
    from: { path: number[]; offset: number }, to: { path: number[]; offset: number }): Promise<void> {
    const start = await caretPoint(page, from.path, from.offset);
    const end = await caretPoint(page, to.path, to.offset);
    if (start.textIndex < 0 || end.textIndex < 0) {
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(end.x, end.y);
        await page.mouse.up();
        return;
    }
    let matched = false;
    let last: string | null = null;
    for (const nudge of [0, -1, 1, -0.5, 0.5]) {
        await page.mouse.move(start.edgeX + nudge, start.y);
        await page.mouse.down();
        await page.mouse.move(end.edgeX + nudge, end.y);
        await page.mouse.up();
        const actual = await nativeEndpoints(page);
        if (actual !== null
            && actual.anchor.textIndex === start.textIndex && actual.anchor.offset === start.textOffset
            && actual.focus.textIndex === end.textIndex && actual.focus.offset === end.textOffset) {
            matched = true;
            break;
        }
        last = actual === null ? 'no native selection' : JSON.stringify({
            anchor: actual.anchor, focus: actual.focus,
            aim: { start: start.edgeX + nudge, end: end.edgeX + nudge },
        });
    }
    expect(matched, 'the drag did not produce the selection the scenario describes at path '
        + from.path.join(',') + ' ' + from.offset + ' -> ' + to.path.join(',') + ' ' + to.offset
        + ' (last: ' + last + ')').toBe(true);
}

/**
 * Wait for the layer's own reading of the interaction to settle.
 *
 * A drag is not one browser event but a sequence of them, and the controller reaches its canonical selection through
 * an asynchronous `selectionchange`. `inspect` performs nothing, so retrying it can only observe, never manufacture.
 */
async function settle(page: import('@playwright/test').Page): Promise<void> {
    await clickCommand(page, 'inspect');
}

// --------------------------------------------------------------------- clipboard fixtures

/**
 * Record what the layer writes to a copy or cut event.
 *
 * Headless Chromium's OS clipboard is not a fixture the assertions can depend on, and the directive allows synthetic
 * events for browser states ordinary interaction cannot reliably produce. What is under test is the controller's
 * reading of the event and the payload it writes back, so a `copy` listener registered after the controller's own
 * (same target and phase, therefore running second) can read the formats straight off the event's `DataTransfer`.
 */
async function captureClipboard(page: import('@playwright/test').Page): Promise<void> {
    await page.evaluate(() => {
        const store = window as unknown as { [key: string]: unknown };
        store.__weClipboard = [];
        // All three clipboard kinds: the layer registers its own listener first, so by the time this one runs the
        // payload a copy or a cut produced is already in the event's data transfer and can be read back.
        for (const kind of ['copy', 'cut', 'paste'] as const) {
            document.addEventListener(kind, (event: ClipboardEvent) => {
                const transfer = event.clipboardData;
                const record: Record<string, string> = { kind };
                if (null !== transfer) {
                    record.text = transfer.getData('text/plain');
                    record.html = transfer.getData('text/html');
                }
                (store.__weClipboard as unknown[]).push(record);
            });
        }
    });
}

async function clipboardPayload(page: import('@playwright/test').Page): Promise<{ text: string; html: string }[]> {
    const payload = await page.evaluate(() => {
        const store = window as unknown as { [key: string]: unknown };
        return null == store.__weClipboard ? [] : store.__weClipboard;
    });
    return payload as { text: string; html: string }[];
}

/**
 * Dispatch a clipboard event carrying the formats under test, reporting whether the layer cancelled it.
 *
 * `text/plain`, `text/html` and an image type are the three the policy distinguishes. The event is dispatched on
 * `document`, which is where the controller listens, and cancelable so a refusal is observable as a cancelled event.
 */
async function clipboardEvent(page: import('@playwright/test').Page,
    kind: 'copy' | 'cut' | 'paste', formats: { text?: string; html?: string; image?: boolean }): Promise<boolean> {
    return await page.evaluate(
        (plan: { kind: string; text?: string; html?: string; image?: boolean }) => {
            const transfer = new DataTransfer();
            if (undefined !== plan.text) {
                transfer.setData('text/plain', plan.text);
            }
            if (undefined !== plan.html) {
                transfer.setData('text/html', plan.html);
            }
            if (true === plan.image) {
                transfer.items.add(new File(['not-really-a-png'], 'note.png', { type: 'image/png' }));
            }
            return !document.dispatchEvent(new ClipboardEvent(plan.kind, {
                clipboardData: transfer, bubbles: true, cancelable: true,
            }));
        },
        { kind, ...formats },
    );
}

// ---------------------------------------------------------------------------- fixtures

/**
 * The document most cases below are authored against.
 *
 * Canonical coordinates are the code-point offsets inside each paragraph, written out by hand: paragraph 1 is
 * 'alpha' + bold 'beta' = 0..9; paragraph 2 is 'gamma' = 0..5; paragraph 3 is empty = 0. Projected paths are relative
 * to the projection root: section 0, block n, run r, text node 0. The empty paragraph's caret affordance is block 2's
 * child 0, so `[0, 2, 0]` is the point that puts a caret in it.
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

/** One paragraph holding one unmarked run of `text`. */
function singleParagraph(text: string): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text }] }] }],
    });
}

/** Two compatible paragraphs, so a merge across their boundary is expected to be accepted. */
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

// ------------------------------------------------------------------- performance observations

/**
 * Print the phase timings one applied command reported (directive §10.4).
 *
 * Printed, never asserted against a threshold: §10.4 forbids machine-dependent timing assertions, and these figures
 * are what the completion record quotes as representative elapsed observations rather than what the suite gates on.
 */
function reportTimings(label: string, record: Record<string, unknown>): void {
    const fields = ['dispatchMs', 'transactionMs', 'mappingMs', 'projectionMs', 'restorationMs', 'totalMs'];
    const parts: string[] = [];
    for (const field of fields) {
        parts.push(`${field}=${String(record[field])}`);
    }
    parts.push(`commandsApplied=${String(record.commandsApplied)}`, `mappingSteps=${String(record.mappingSteps)}`);
    console.log(`P.3 timing ${label}: ${parts.join(' ')}`);
}

// ------------------------------------------------------------------- toolbar addressing

/**
 * The toolbar button for one of the six payload-free formatting controls.
 *
 * The page loops over its own mark list to build these, so addressing them by role plus argument is how a person
 * reaches them; a control for a mark kind outside that list does not exist to click (directive §6.5, §6.6).
 */
function formatButton(mark: string): string {
    return `[data-role="playground-format"][data-argument="${mark}"]`;
}

const COLOR_APPLY = '[data-role="playground-color-apply"]';
const LINK_APPLY = '[data-role="playground-link-apply"]';
const CLEAR_FORMAT = '[data-role="playground-clear-format"]';

/**
 * Choose a palette colour in the page's own select control.
 *
 * Assigned rather than passed as a command argument, exactly as the open, probe and selection controls work: a colour
 * is document content and a `@bind` would put a server round trip in front of a formatting command. The empty string is
 * the control's removal option, not an absent value.
 */
async function chooseColour(page: import('@playwright/test').Page, which: 'color' | 'highlight', hex: string):
    Promise<void> {
    await page.evaluate((spec: { which: string; hex: string }) => {
        const id = spec.which === 'color' ? 'we-playground-color' : 'we-playground-highlight';
        const control = document.getElementById(id);
        if (control === null) throw new Error(`no ${id} control on the page`);
        (control as HTMLSelectElement).value = spec.hex;
    }, { which, hex });
}

/** Put a hyperlink value into the page's own link control. */
async function setLinkControl(page: import('@playwright/test').Page, href: string): Promise<void> {
    await page.evaluate((value: string) => {
        const control = document.getElementById('we-playground-link');
        if (control === null) throw new Error('no link control on the page');
        (control as HTMLInputElement).value = value;
    }, href);
}

/**
 * The runs carrying every one of the given mark kinds cover exactly the given text.
 *
 * Asserted per run rather than per paragraph because the engine decides where run boundaries fall; what must hold is
 * that no part of the intended text missed the mark and no part outside it picked the mark up. The covered text is
 * explicit because a paragraph can legitimately hold other runs - a fixture's own bold run is not expected to gain
 * the marks this case applied to its neighbour.
 */
function expectMarks(block: Paragraph, kinds: string[], covered?: string): void {
    const items = (block.content ?? []).filter((item) => item.text.length > 0);
    expect(items.reduce((all, item) => all + item.text, ''), 'the items must still cover the paragraph').toBe(block.text);
    // An unmarked run omits `marks` entirely in the exported DJSON, exactly as `markedRuns` and `markOf` already assume.
    const marked = items.filter((item) => kinds.every((kind) => (item.marks ?? []).map(markKindOf).includes(kind)));
    expect(marked.map((item) => item.text).join(''), `the runs carrying ${kinds.join('+')}`)
        .toBe(covered ?? block.text);
}

/**
 * The computed foreground and background of one projected element, read independently.
 *
 * WE-M1.4-A4 (Amendment A4) makes `color` and `highlight` independent canonical marks, and the directive requires the
 * browser evidence to name the exact expected value of each property rather than merely showing that the two differ:
 * a renderer that painted a foreground into a background would still pass a "the values differ" assertion. The
 * flow container's own computed pair is the baseline an unmarked run inherits, so a removal can be proved against an
 * exact value rather than a guess.
 */
async function computedColours(page: import('@playwright/test').Page, selector: string): Promise<{ color: string; background: string }> {
    return page.evaluate((target: string) => {
        const element = document.querySelector(target) as HTMLElement | null;
        if (element === null) {
            throw new Error(`no element matches ${target}`);
        }
        const style = window.getComputedStyle(element);
        return { color: style.color, background: style.backgroundColor };
    }, selector);
}

/** One row of the toolbar state report. */
function reportRow(report: Record<string, unknown>, control: string):
    { control: string; enabled: boolean; state: string } {
    const rows = (report.controls ?? []) as { control: string; enabled: boolean; state: string }[];
    const row = rows.find((entry) => entry.control === control);
    expect(row, `the toolbar report has no ${control} row`).toBeDefined();
    return row as { control: string; enabled: boolean; state: string };
}

test.describe('WE-M1.4-P.3 interactive editing, formatting and clipboard in the served browser', () => {
    // Each test gets a fresh page, so a caret, selection or command target captured by one case cannot answer another
    // case's request, and the engine root count starts where the inherited specs left it.
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    // ----------------------------------------------------------------------- 10.2 case 1
    test('a real click and real typing modify canonical document content', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // A caret three code points into 'alpha', placed with a real pointer, then one real keystroke. The caret is
        // inside an unmarked run, so the engine's affinity rules leave the inserted character unmarked too.
        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.type('X');

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['alpXhabeta', 'gamma', '']);
        // The bold run is untouched by an insertion that never touched it, and the structural identities are the
        // fixture's own.
        expect(markedRuns(blocks)).toEqual([{ text: 'beta', kinds: ['bold'] }]);
        expect(blocks.map((block) => block.id)).toEqual(['p1', 'p2', 'p3']);

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing).toMatchObject({ enabled: true, dispatched: 1, refused: 0, lastGesture: 'insertText' });
        reportTimings('type-into-short-paragraph', editing);
    });

    // ----------------------------------------------------------------------- 10.2 case 2
    test('typing into an empty paragraph puts text where the caret affordance was', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // R1-06 (TD-68) resolved that an empty paragraph is clickable, navigable and editable with no authored placeholder.
        // The click below is the evidence the caret affordance has a real box; the typing is the evidence it is editable.
        await clickCaret(page, [0, 2, 0], 0);
        await page.keyboard.type('Z');

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', 'Z']);
        // Nothing placeholder-like reached the canonical document: the exported text for the paragraph is exactly the
        // character typed, and the affordance itself never appears in the export.
        expect(JSON.stringify(await exportedDocument(page))).not.toMatch(/placeholder|&#8203;|\u2003|\uFEFF/);
    });

    // ----------------------------------------------------------------------- 10.2 case 3
    test('typing over a forward selection replaces the range', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // 'alphabeta' with offsets 1..4 selected is 'lph'; replacing it with one character gives 'aQabeta'.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 0, 0], offset: 4 });
        expect((await nativeSelection(page)).text).toBe('lph');
        await page.keyboard.type('Q');

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['aQabeta', 'gamma', '']);

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        // A noncollapsed insertion goes through replaceSelection, not deleteSelection followed by insertText (contract
        // C-05), so exactly one command was applied. The gesture stays `insertText` because that is what the browser
        // reported; `lastCommand` is the canonical command the layer turned it into.
        expect(editing).toMatchObject({ dispatched: 1, lastGesture: 'insertText', lastCommand: 'replaceSelection', lastStatus: 'applied' });
    });

    // ----------------------------------------------------------------------- 10.2 case 4
    test('typing over a backward selection replaces the same range', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // The pointer goes from offset 4 back to offset 1, so the browser's range runs backward. The replacement result
        // must not depend on the direction the drag happened to travel in.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 4 }, { path: [0, 0, 0, 0], offset: 1 });
        const before = await nativeSelection(page);
        expect(before.text).toBe('lph');
        expect(before.runsBackward).toBe(true);
        await page.keyboard.type('Q');

        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['aQabeta', 'gamma', '']);
    });

    // ----------------------------------------------------------------------- 10.2 case 5
    test('Backspace and Delete remove one grapheme on either side of a caret', async ({ page }) => {
        await openDocument(page, singleParagraph('abcdef'));
        await enableEditing(page);

        // Backspace at offset 3 removes 'c'; Delete at the resulting offset 2 removes 'd'. The expected text after each
        // keystroke is authored by hand rather than read back from the previous step.
        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.press('Backspace');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['abdef']);

        await clickCaret(page, [0, 0, 0, 0], 2);
        await page.keyboard.press('Delete');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['abef']);

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing).toMatchObject({ dispatched: 2, lastCommand: 'deleteSelection' });
        reportTimings('repeated-deletion-short-paragraph', editing);
    });

    // ----------------------------------------------------------------------- 10.2 case 6
    test('deletion is grapheme-safe across a supplementary character and a combining mark', async ({ page }) => {
        // 'a' + U+1F6E7 (steam train, a surrogate pair) + 'e' + U+0301 (combining acute accent) + 'z'. That is six
        // UTF-16 units and six code points but only four graphemes, and the caret points below are DOM offsets the
        // bridge maps to canonical positions: offset 3 is the boundary between the emoji and the base of the
        // combining sequence, so both keystrokes start from the same visible place.
        const text = 'a\ud83d\uded7e\u0301z';
        await openDocument(page, singleParagraph(text));
        await enableEditing(page);

        // Backspace at that boundary must remove the whole emoji and leave no lone surrogate behind.
        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.press('Backspace');
        let blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['ae\u0301z']);
        const exported = JSON.stringify(await exportedDocument(page));
        expect(exported, 'a deletion must not leave a lone surrogate in the export').not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);

        // Delete at the same boundary must remove 'e' plus its combining mark as one grapheme, not the base alone.
        await openDocument(page, singleParagraph(text));
        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.press('Delete');
        // Delete at the same boundary must remove 'e' plus its combining mark as one grapheme, not the base alone: a
        // base-only deletion would leave a stray combining mark behind, and the emoji on the other side is untouched.
        blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['a\ud83d\uded7z']);
    });

    // ----------------------------------------------------------------------- 10.2 case 7
    test('Enter splits a paragraph and keeps the original block identity', async ({ page }) => {
        await openDocument(page, singleParagraph('abcdef'));
        await enableEditing(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.press('Enter');

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['abc', 'def']);
        // The accepted engine contract preserves the original block identity for the head; the tail carries the
        // session-authored identity, which is deterministic and bounded rather than random or timestamp-derived
        // (directive §5.1, Q-P06's approved resolution).
        expect(blocks[0].id).toBe('p1');
        expect(blocks[1].id).toBe('we-p3-1');

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing).toMatchObject({ lastCommand: 'splitBlock', idsAuthored: 1, lastStatus: 'applied' });
        reportTimings('paragraph split', editing);
    });

    // ----------------------------------------------------------------------- 10.2 case 8
    test('Enter at the end of a paragraph creates an empty tail paragraph that can be typed into', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.press('Enter');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['abc', '']);

        // The empty tail is navigable and editable with no authored placeholder: the caret affordance is presentation-only,
        // so the export above contains an empty content array rather than a space or a zero-width character.
        await clickCaret(page, [0, 1, 0], 0);
        await page.keyboard.type('tail');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['abc', 'tail']);
    });

    // ----------------------------------------------------------------------- 10.2 case 9
    test('Backspace at the start of a paragraph merges it with the previous one', async ({ page }) => {
        await openDocument(page, twoParagraphs('abc', 'def'));
        await enableEditing(page);

        await clickCaret(page, [0, 1, 0, 0], 0);
        await page.keyboard.press('Backspace');

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['abcdef']);
        expect(blocks.map((block) => block.id)).toEqual(['p1']);

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing).toMatchObject({ lastGesture: 'backspace', lastCommand: 'mergeBlocks', lastStatus: 'applied' });
        reportTimings('paragraph merge', editing);
    });

    // ---------------------------------------------------------------------- 10.2 case 10
    test('Delete at the end of a paragraph merges it with the next one', async ({ page }) => {
        await openDocument(page, twoParagraphs('abc', 'def'));
        await enableEditing(page);

        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.press('Delete');

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['abcdef']);
        expect(blocks.map((block) => block.id)).toEqual(['p1']);

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing).toMatchObject({ lastGesture: 'delete', lastCommand: 'mergeBlocks', lastStatus: 'applied' });
    });

    // ---------------------------------------------------------------------- 10.2 case 11
    test('a real toolbar click applies bold over a dragged selection', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // Paragraph 2 is 'gamma' at code points 0..5, projected at [0, 1, 0, 0].
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);

        const applied = envelopeOf(await pressToolbar(page, formatButton('bold')), 'format');
        expect(applied).toMatchObject({
            ok: true,
            mark: 'bold',
            action: 'setMarks',
            state: 'not-applied',
            status: 'applied',
            commandsApplied: 1,
            canonicalAdvanced: true,
        });
        reportTimings('bold apply', applied);

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', '']);
        expectMarks(blocks[1], ['bold']);
        // The bold already authored on 'beta' is a different run and is untouched by this command.
        expect(markedRuns(blocks)).toHaveLength(2);
    });

    // ---------------------------------------------------------------------- 10.2 case 12
    test('a real toolbar click removes bold from the selected text', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // The bold run is paragraph 1's second run, projected at [0, 0, 1, 0].
        await dragCaret(page, { path: [0, 0, 1, 0], offset: 0 }, { path: [0, 0, 1, 0], offset: 4 });
        await settle(page);

        const removed = envelopeOf(await pressToolbar(page, formatButton('bold')), 'format');
        // The toggle decision is the whole point of the case: an all-bold selection means the same control removes
        // rather than applies (directive §6.2), and it must be derived from the snapshot, never from rendered CSS.
        expect(removed).toMatchObject({
            ok: true,
            mark: 'bold',
            action: 'clearMarks',
            state: 'applied',
            status: 'applied',
            commandsApplied: 1,
        });

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', '']);
        expect(markedRuns(blocks)).toEqual([]);
    });

    // ---------------------------------------------------------------------- 10.2 case 13
    test('italic, underline and strikethrough apply over a selection and leave other marks alone', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        for (const mark of ['italic', 'underline', 'strike']) {
            await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 5 });
            await settle(page);
            const applied = envelopeOf(await pressToolbar(page, formatButton(mark)), 'format');
            expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, action: 'setMarks', status: 'applied' });
        }

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', '']);
        expectMarks(blocks[0], ['italic', 'underline', 'strike'], 'alpha');

        // 'beta' keeps exactly the mark it was authored with: applying three marks to 'alpha' must not have widened
        // them onto its neighbour (directive §6.2's "preserve unrelated marks").
        const beta = (blocks[0].content ?? []).find((item) => item.text === 'beta');
        expect(beta, 'the bold run is still its own run').not.toBeUndefined();
        expect((beta as { text: string; marks: unknown[] }).marks.map(markKindOf)).toEqual(['bold']);
    });

    // ---------------------------------------------------------------------- 10.2 case 14
    test('superscript and subscript apply to different parts of one paragraph', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // The paragraph is pointed at through its own text rather than through one projected run: the first command
        // splits it, so the run that carried offset 0 no longer carries offset 5.
        await dragCaret(page, { path: [0, 1], offset: 0 }, { path: [0, 1], offset: 3 });
        await settle(page);
        const first = envelopeOf(await pressToolbar(page, formatButton('superscript')), 'format');
        expect(first, JSON.stringify(first)).toMatchObject({ ok: true, status: 'applied' });

        // The toolbar click moved focus and discarded the native selection, so the next range is established the way
        // a person would establish it: a click, then a drag. The click lands away from the drag's start point, because
        // a click followed by a mousedown at the same coordinates is a double click, and Chromium then selects a word
        // or starts a text-drag operation instead of beginning a new range.
        await clickCaret(page, [0, 1], 0);
        await dragCaret(page, { path: [0, 1], offset: 3 }, { path: [0, 1], offset: 5 });
        await settle(page);
        const range = await nativeSelection(page);
        expect(range, JSON.stringify(range)).toMatchObject({ present: true, collapsed: false, text: 'ma' });
        const second = envelopeOf(await pressToolbar(page, formatButton('subscript')), 'format');
        expect(second, JSON.stringify(second)).toMatchObject({ ok: true, status: 'applied' });

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', '']);
        // Run segmentation is the engine's business; what is asserted is which text carries which vertical shift.
        const items = (blocks[1].content ?? []).filter((item) => item.text.length > 0);
        expect(items.map((item) => item.text).join('')).toBe('gamma');
        expect(items.filter((item) => item.marks.map(markKindOf).includes('superscript')).map((item) => item.text).join(''))
            .toBe('gam');
        expect(items.filter((item) => item.marks.map(markKindOf).includes('subscript')).map((item) => item.text).join(''))
            .toBe('ma');
    });

    // ---------------------------------------------------------------------- 10.2 case 15
    test('a palette text colour is applied, visibly rendered, and removed', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // The colour comes from the page's own select rather than from an interop argument, so the value the developer
        // can see is the value the command uses, and the palette the page offers is the palette this build's renderer
        // is verified to display (directive §6.3).
        await chooseColour(page, 'color', 'ff0000');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);

        const applied = envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, mark: 'color', action: 'setMarks', status: 'applied' });

        let blocks = paragraphs(await exportedDocument(page));
        const colorMark = markOf(blocks, 'color');
        expect(colorMark, 'the colour is authored in the canonical document').not.toBeNull();
        expect(JSON.stringify(colorMark)).toContain('ff0000');
        // §6.3 forbids claiming a colour that is merely stored: the projected run must carry the renderer's own class,
        // and that class is the one this build's stylesheet gives this palette value.
        expect(await page.locator(FLOW_ROOT + ' .we-accentRed').allTextContents()).toEqual(['gamma']);

        // The same control with the palette's removal option clears the mark and the visible styling with it.
        await chooseColour(page, 'color', '');
        await clickCaret(page, [0, 1, 0, 0], 2);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        const removed = envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format');
        expect(removed, JSON.stringify(removed)).toMatchObject({ ok: true, action: 'clearMarks', status: 'applied' });

        blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', '']);
        expect(markOf(blocks, 'color')).toBeNull();
        expect(await page.locator(FLOW_ROOT + ' .we-accentRed').count()).toBe(0);
    });

    // ---------------------------------------------------------------------- 10.2 case 16
    test('a palette highlight is applied, visibly rendered, and removed', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        await chooseColour(page, 'highlight', 'ffff00');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);

        const applied = envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="highlight"]'), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, mark: 'highlight', action: 'setMarks', status: 'applied' });

        let blocks = paragraphs(await exportedDocument(page));
        const highlightMark = markOf(blocks, 'highlight');
        expect(highlightMark, 'the highlight is authored in the canonical document').not.toBeNull();
        expect(JSON.stringify(highlightMark)).toContain('ffff00');
        expect(await page.locator(FLOW_ROOT + ' .we-highlightYellow').allTextContents()).toEqual(['gamma']);

        await chooseColour(page, 'highlight', '');
        await clickCaret(page, [0, 1, 0, 0], 2);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        const removed = envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="highlight"]'), 'format');
        expect(removed, JSON.stringify(removed)).toMatchObject({ ok: true, action: 'clearMarks', status: 'applied' });

        blocks = paragraphs(await exportedDocument(page));
        expect(markOf(blocks, 'highlight')).toBeNull();
        expect(await page.locator(FLOW_ROOT + ' .we-highlightYellow').count()).toBe(0);
    });

    // ---------------------------------------------------------------- WE-M1.4-A4 (DocumentPlatform Amendment A4, DJSON r0.4.1)
    //
    // Amendment A4 declares the canonical `color` and `highlight` marks independent, so one run may carry both at once
    // and neither may overwrite, suppress or substitute the other. The directive requires the browser assertions to
    // compare the exact expected computed foreground and background values independently: proving only that the two
    // values differ would still pass a renderer that painted the foreground into the background, which is precisely the
    // defect A4 corrects (`ffff00` used to resolve to the yellow *background* token).
    test('a foreground colour and a highlight render independently on the same run', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // The exact value an unmarked run carries, captured before anything is applied, so the removal assertion below
        // compares against a measured value rather than an assumed one.
        const base = await computedColours(page, FLOW_ROOT);

        await chooseColour(page, 'color', 'ff0000');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format'))
            .toMatchObject({ ok: true, mark: 'color', action: 'setMarks', status: 'applied' });

        // The same selection with the highlight control. Under the superseded r0.4 contract this second command was
        // refused; under Amendment A4 it is an ordinary mark application that must leave the foreground untouched.
        await chooseColour(page, 'highlight', 'ffff00');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="highlight"]'), 'format'))
            .toMatchObject({ ok: true, mark: 'highlight', action: 'setMarks', status: 'applied' });

        let blocks = paragraphs(await exportedDocument(page));
        expectMarks(blocks[1], ['color', 'highlight'], 'gamma');
        expect(JSON.stringify(markOf(blocks, 'color'))).toContain('ff0000');
        expect(JSON.stringify(markOf(blocks, 'highlight'))).toContain('ffff00');

        // Both renderer classes are on the one projected run, and each computed property holds its own authored value.
        expect(await page.locator(FLOW_ROOT + ' .we-accentRed').allTextContents()).toEqual(['gamma']);
        expect(await page.locator(FLOW_ROOT + ' .we-highlightYellow').allTextContents()).toEqual(['gamma']);
        expect(await computedColours(page, FLOW_ROOT + ' .we-accentRed'))
            .toEqual({ color: 'rgb(255, 0, 0)', background: 'rgb(255, 255, 0)' });

        // Clearing the foreground leaves the highlight exactly as it was.
        await chooseColour(page, 'color', '');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format'))
            .toMatchObject({ ok: true, action: 'clearMarks', status: 'applied' });

        blocks = paragraphs(await exportedDocument(page));
        expect(markOf(blocks, 'color')).toBeNull();
        expect(JSON.stringify(markOf(blocks, 'highlight'))).toContain('ffff00');
        expect(await page.locator(FLOW_ROOT + ' .we-accentRed').count()).toBe(0);
        expect(await computedColours(page, FLOW_ROOT + ' .we-highlightYellow'))
            .toEqual({ color: base.color, background: 'rgb(255, 255, 0)' });
    });

    test('an imported yellow foreground renders as text colour, never as a yellow background', async ({ page }) => {
        // The value is deliberately absent from the foreground toolbar palette, so it can only arrive by import. Before
        // A4 the renderer resolved `ffff00` through the colour table to `we-highlightYellow`, a background rule, and
        // painted yellow text with a yellow background.
        await openDocument(page, JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{
                id: 's1',
                blocks: [{
                    id: 'p1',
                    type: 'paragraph',
                    content: [{ text: 'amber', marks: [{ type: 'color', value: '#ffff00' }] }],
                }],
            }],
        }));
        await enableEditing(page);

        expect(await page.locator(FLOW_ROOT + ' .we-colorYellow').allTextContents()).toEqual(['amber']);
        expect(await page.locator(FLOW_ROOT + ' .we-highlightYellow').count()).toBe(0);
        expect(await computedColours(page, FLOW_ROOT + ' .we-colorYellow'))
            .toEqual({ color: 'rgb(255, 255, 0)', background: 'rgba(0, 0, 0, 0)' });
    });

    test('identical foreground and highlight values are both represented and both rendered', async ({ page }) => {
        await openDocument(page, JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{
                id: 's1',
                blocks: [{
                    id: 'p1',
                    type: 'paragraph',
                    content: [{ text: 'same', marks: [{ type: 'color', value: '#ffff00' }, { type: 'highlight', value: '#ffff00' }] }],
                }],
            }],
        }));
        await enableEditing(page);

        const blocks = paragraphs(await exportedDocument(page));
        expectMarks(blocks[0], ['color', 'highlight'], 'same');
        expect(await computedColours(page, FLOW_ROOT + ' .we-colorYellow'))
            .toEqual({ color: 'rgb(255, 255, 0)', background: 'rgb(255, 255, 0)' });
    });

    test('an unsupported foreground is reported as a limitation while the highlight still renders', async ({ page }) => {
        // §6.3: a colour the renderer cannot display stays in the canonical document, uses the existing unmapped
        // affordance, is never silently substituted, and never blocks the independently supported highlight.
        await openDocument(page, JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{
                id: 's1',
                blocks: [{
                    id: 'p1',
                    type: 'paragraph',
                    content: [{ text: 'partial', marks: [{ type: 'color', value: '#123456' }, { type: 'highlight', value: '#ffff00' }] }],
                }],
            }],
        }));
        await enableEditing(page);

        const base = await computedColours(page, FLOW_ROOT);
        const blocks = paragraphs(await exportedDocument(page));
        expectMarks(blocks[0], ['color', 'highlight'], 'partial');
        expect(JSON.stringify(markOf(blocks, 'color')), 'the unsupported colour is preserved canonically').toContain('123456');

        expect(await page.locator(FLOW_ROOT + ' [data-we-color="unmapped"]').allTextContents()).toEqual(['partial']);
        expect(await page.locator(FLOW_ROOT + ' .we-highlightYellow').allTextContents()).toEqual(['partial']);
        expect(await computedColours(page, FLOW_ROOT + ' .we-highlightYellow'))
            .toEqual({ color: base.color, background: 'rgb(255, 255, 0)' });
    });

    test('an unsupported highlight is reported as a limitation while the foreground still renders', async ({ page }) => {
        await openDocument(page, JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{
                id: 's1',
                blocks: [{
                    id: 'p1',
                    type: 'paragraph',
                    content: [{ text: 'partial', marks: [{ type: 'color', value: '#ff0000' }, { type: 'highlight', value: '#123456' }] }],
                }],
            }],
        }));
        await enableEditing(page);

        const blocks = paragraphs(await exportedDocument(page));
        expectMarks(blocks[0], ['color', 'highlight'], 'partial');
        expect(JSON.stringify(markOf(blocks, 'highlight')), 'the unsupported highlight is preserved canonically').toContain('123456');

        expect(await page.locator(FLOW_ROOT + ' [data-we-highlight="unmapped"]').allTextContents()).toEqual(['partial']);
        expect(await page.locator(FLOW_ROOT + ' .we-accentRed').allTextContents()).toEqual(['partial']);
        expect(await computedColours(page, FLOW_ROOT + ' .we-accentRed'))
            .toEqual({ color: 'rgb(255, 0, 0)', background: 'rgba(0, 0, 0, 0)' });
    });

    // ---------------------------------------------------------------------- 10.2 case 17
    test('a safe hyperlink is applied and removed without ever becoming navigable', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        await setLinkControl(page, 'https://example.com/safe');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);

        const applied = envelopeOf(await pressToolbar(page, LINK_APPLY), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, mark: 'link', action: 'setMarks', status: 'applied' });

        let blocks = paragraphs(await exportedDocument(page));
        const linkMark = markOf(blocks, 'link');
        expect(linkMark, 'the hyperlink is authored in the canonical document').not.toBeNull();
        expect(JSON.stringify(linkMark)).toContain('https://example.com/safe');
        // Amendment F06 still holds inside P.3: the affordance is visual and inert, so editing a link cannot navigate.
        expect(await page.locator(FLOW_ROOT + ' .we-link-inert').allTextContents()).toEqual(['gamma']);
        expect(await page.locator(FLOW_ROOT + ' a').count()).toBe(0);
        expect(await page.locator(FLOW_ROOT + ' [href]').count()).toBe(0);

        // The same control with an empty field removes the mark.
        await setLinkControl(page, '');
        await clickCaret(page, [0, 1, 0, 0], 2);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        const removed = envelopeOf(await pressToolbar(page, LINK_APPLY), 'format');
        expect(removed, JSON.stringify(removed)).toMatchObject({ ok: true, action: 'clearMarks', status: 'applied' });

        blocks = paragraphs(await exportedDocument(page));
        expect(markOf(blocks, 'link')).toBeNull();
        expect(await page.locator(FLOW_ROOT + ' .we-link-inert').count()).toBe(0);
    });

    // ---------------------------------------------------------------------- F-P3-09 case 1
    test('a second colour replaces the first instead of toggling it away', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        await chooseColour(page, 'color', 'ff0000');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format'))
            .toMatchObject({ ok: true, mark: 'color', action: 'setMarks', status: 'applied' });

        // The same range, a different palette value. The generic toggle read 'gamma' as already coloured and removed the
        // colour instead of changing it; an explicit payload is a value, so this has to be a second setMarks (F-P3-09).
        await chooseColour(page, 'color', '0000ff');
        await clickCaret(page, [0, 1, 0, 0], 2);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        const replaced = envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format');
        expect(replaced, JSON.stringify(replaced)).toMatchObject({ ok: true, action: 'setMarks' });

        let blocks = paragraphs(await exportedDocument(page));
        let colorMark = markOf(blocks, 'color');
        expect(JSON.stringify(colorMark), 'the canonical colour is the second value').toContain('0000ff');
        expect(JSON.stringify(colorMark)).not.toContain('ff0000');
        expect(await page.locator(FLOW_ROOT + ' .we-accentBlue').allTextContents()).toEqual(['gamma']);
        expect(await page.locator(FLOW_ROOT + ' .we-accentRed').count()).toBe(0);

        // The value already there applied again is the engine's canonical no-change, never a removal.
        await clickCaret(page, [0, 1, 0, 0], 2);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        const repeated = envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format');
        expect(repeated, JSON.stringify(repeated)).toMatchObject({ ok: true, action: 'setMarks' });
        expect(['applied', 'no-change'], JSON.stringify(repeated)).toContain(repeated.status);

        blocks = paragraphs(await exportedDocument(page));
        colorMark = markOf(blocks, 'color');
        expect(JSON.stringify(colorMark)).toContain('0000ff');
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', '']);
    });

    // ---------------------------------------------------------------------- F-P3-09 case 2
    test('a second highlight replaces the first instead of toggling it away', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        await chooseColour(page, 'highlight', 'ffff00');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="highlight"]'), 'format'))
            .toMatchObject({ ok: true, mark: 'highlight', action: 'setMarks', status: 'applied' });

        await chooseColour(page, 'highlight', '90e0a0');
        await clickCaret(page, [0, 1, 0, 0], 2);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        const replaced = envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="highlight"]'), 'format');
        expect(replaced, JSON.stringify(replaced)).toMatchObject({ ok: true, mark: 'highlight', action: 'setMarks' });

        const blocks = paragraphs(await exportedDocument(page));
        const highlightMark = markOf(blocks, 'highlight');
        expect(JSON.stringify(highlightMark), 'the canonical highlight is the second value').toContain('90e0a0');
        expect(JSON.stringify(highlightMark)).not.toContain('ffff00');
        expect(await page.locator(FLOW_ROOT + ' .we-highlightGreen').allTextContents()).toEqual(['gamma']);
        expect(await page.locator(FLOW_ROOT + ' .we-highlightYellow').count()).toBe(0);
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', '']);
    });

    // ---------------------------------------------------------------------- F-P3-09 case 3
    test('a second hyperlink replaces the first and the affordance stays inert', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        await setLinkControl(page, 'https://example.com/first');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, LINK_APPLY), 'format'))
            .toMatchObject({ ok: true, mark: 'link', action: 'setMarks', status: 'applied' });

        await setLinkControl(page, 'https://example.com/second');
        await clickCaret(page, [0, 1, 0, 0], 2);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        const replaced = envelopeOf(await pressToolbar(page, LINK_APPLY), 'format');
        expect(replaced, JSON.stringify(replaced)).toMatchObject({ ok: true, mark: 'link', action: 'setMarks' });

        const blocks = paragraphs(await exportedDocument(page));
        const linkMark = markOf(blocks, 'link');
        expect(JSON.stringify(linkMark), 'the canonical href is the second value').toContain('https://example.com/second');
        expect(JSON.stringify(linkMark)).not.toContain('first');
        // Amendment F06 still holds across a replacement: the affordance is visual, and no amount of editing makes the
        // editor navigable.
        expect(await page.locator(FLOW_ROOT + ' .we-link-inert').allTextContents()).toEqual(['gamma']);
        expect(await page.locator(FLOW_ROOT + ' a').count()).toBe(0);
        expect(await page.locator(FLOW_ROOT + ' [href]').count()).toBe(0);
    });

    // ---------------------------------------------------------------------- F-P3-09 case 4
    test('an explicit payload applies across a mixed selection and leaves other marks alone', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // 'lpha' is unmarked and 'be' is bold, so the range is mixed for every ordinary control. F-P3-09 says a value is
        // not a toggle: the mixed state must not block it, and it must not disturb the marks that made the range mixed.
        await chooseColour(page, 'color', 'ff0000');
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 1, 0], offset: 2 });
        await settle(page);
        const applied = envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, mark: 'color', action: 'setMarks' });

        const blocks = paragraphs(await exportedDocument(page));
        expectMarks(blocks[0], ['color'], 'lphabe');
        expectMarks(blocks[0], ['bold'], 'beta');
        expect(texts(blocks)).toEqual(['alphabeta', 'gamma', '']);
        // The command touched marks only: the block identity, its type and the paragraph's text are as authored.
        expect(blocks[0].id).toBe('p1');
        expect(blocks[0].type).toBe('paragraph');
        // Joined rather than one element per run: how the renderer segments the coloured range is its own business,
        // that the whole range carries the visible colour is not.
        expect((await page.locator(FLOW_ROOT + ' .we-accentRed').allTextContents()).join(''))
            .toBe('lphabe');
    });

    // ---------------------------------------------------------------------- F-P3-09 case 5
    test('an invalid payload is refused with a typed code and authors nothing', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // The link field is a free-text input, so a hostile value reaches the request path rather than being filtered
        // by the control. F-P3-09 requires a typed refusal for an invalid required payload, not a silent no-op and not
        // an authored mark the renderer would then have to be trusted to keep inert.
        await setLinkControl(page, 'javascript:alert(1)');
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        const before = JSON.stringify(await exportedDocument(page));

        const refused = envelopeOf(await pressToolbar(page, LINK_APPLY), 'format');
        expect(refused, JSON.stringify(refused)).toMatchObject({
            ok: false,
            mark: 'link',
            code: 'playground.markUnsupported',
            commandsApplied: 0,
            canonicalAdvanced: false,
        });
        expect(JSON.stringify(await exportedDocument(page)), 'a refused payload must not change the document')
            .toBe(before);
        expect(markOf(paragraphs(await exportedDocument(page)), 'link')).toBeNull();
        expect(await page.locator(FLOW_ROOT + ' .we-link-inert').count()).toBe(0);

        // The control is not left broken: a later request with a valid payload at the same selection applies normally, which
        // is the same recovery F-P3-07 requires of a stale target.
        await setLinkControl(page, 'https://example.com/after');
        await clickCaret(page, [0, 1, 0, 0], 2);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, LINK_APPLY), 'format'))
            .toMatchObject({ ok: true, mark: 'link', action: 'setMarks', status: 'applied' });
        expect(JSON.stringify(markOf(paragraphs(await exportedDocument(page)), 'link')))
            .toContain('https://example.com/after');
    });

    // ---------------------------------------------------------------------- F-P3-09 case 6
    test('clearing removes each payload-bearing mark rather than re-applying it', async ({ page }) => {
        // F-P3-09 makes removal an explicit act for the three payload kinds: the observed state must not decide it, so a
        // range that already carries a value has to lose that value. The Playground reaches removal through its one
        // clear-formatting control, which now emits `clearMarks` for these kinds whatever the range holds.
        // The three kinds are placed on three different runs so the clear control is proved per run. Under Amendment A4
        // (DJSON r0.4.1, adopted by WE-M1.4-A4) a `color` and `highlight` pair on one run is legal and is covered by its
        // own case below; this case deliberately keeps the runs separate so each removal is attributable on its own.
        await openDocument(page, JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{
                id: 's1',
                blocks: [{
                    id: 'p1',
                    type: 'paragraph',
                    content: [{ text: 'one' }, { text: 'two', marks: ['bold'] }, { text: 'three' }],
                }],
            }],
        }));
        await enableEditing(page);

        await chooseColour(page, 'color', 'ff0000');
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 3 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="color"]'), 'format'))
            .toMatchObject({ ok: true, mark: 'color', action: 'setMarks', status: 'applied' });

        await chooseColour(page, 'highlight', 'ffff00');
        await clickCaret(page, [0, 0, 0, 0], 1);
        await dragCaret(page, { path: [0, 0, 2, 0], offset: 0 }, { path: [0, 0, 2, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, COLOR_APPLY + '[data-argument="highlight"]'), 'format'))
            .toMatchObject({ ok: true, mark: 'highlight', action: 'setMarks', status: 'applied' });

        // A highlight and a link share one run here, which is the state the clear control has to remove in one act.
        await setLinkControl(page, 'https://example.com/first');
        await clickCaret(page, [0, 0, 0, 0], 1);
        await dragCaret(page, { path: [0, 0, 2, 0], offset: 0 }, { path: [0, 0, 2, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, LINK_APPLY), 'format'))
            .toMatchObject({ ok: true, mark: 'link', action: 'setMarks', status: 'applied' });

        let blocks = paragraphs(await exportedDocument(page));
        expectMarks(blocks[0], ['color'], 'one');
        expectMarks(blocks[0], ['highlight', 'link'], 'three');
        expectMarks(blocks[0], ['bold'], 'two');
        expect((await page.locator(FLOW_ROOT + ' .we-accentRed').allTextContents()).join('')).toBe('one');
        expect((await page.locator(FLOW_ROOT + ' .we-highlightYellow').allTextContents()).join('')).toBe('three');
        expect((await page.locator(FLOW_ROOT + ' .we-link-inert').allTextContents()).join('')).toBe('three');

        // The colour run, then the clear control. Removal is explicit, so the value goes rather than being re-applied.
        await clickCaret(page, [0, 0, 0, 0], 1);
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 3 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, CLEAR_FORMAT), 'format'))
            .toMatchObject({ ok: true, mark: 'format', action: 'clearMarks', status: 'applied' });

        // The highlighted linked run, and the clear control again.
        await clickCaret(page, [0, 0, 0, 0], 1);
        await dragCaret(page, { path: [0, 0, 2, 0], offset: 0 }, { path: [0, 0, 2, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, CLEAR_FORMAT), 'format'))
            .toMatchObject({ ok: true, mark: 'format', action: 'clearMarks', status: 'applied' });

        blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['onetwothree']);
        // The bold run the case never selected is the only marked run left: the clear removed the three payload kinds it
        // was pointed at and nothing else.
        expect(markedRuns(blocks)).toEqual([{ text: 'two', kinds: ['bold'] }]);
        expect(blocks[0].id).toBe('p1');
        expect(blocks[0].type).toBe('paragraph');
        expect(await page.locator(FLOW_ROOT + ' .we-accentRed').count()).toBe(0);
        expect(await page.locator(FLOW_ROOT + ' .we-highlightYellow').count()).toBe(0);
        expect(await page.locator(FLOW_ROOT + ' .we-link-inert').count()).toBe(0);
        expect(await page.locator(FLOW_ROOT + ' a').count()).toBe(0);
    });

    // ---------------------------------------------------------------------- 10.2 case 18
    test('clear formatting removes the exposed marks and preserves everything else', async ({ page }) => {
        // The fixture carries a `code` mark: authorized canonical vocabulary, but not one of the nine P.3 controls.
        // Directive §6.4 says exactly this - the control clears the exposed kinds and nothing else.
        await openDocument(page, JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{
                id: 's1',
                blocks: [{
                    id: 'p1',
                    type: 'paragraph',
                    content: [{ text: 'plain', marks: ['code'] }, { text: 'loud', marks: ['bold', 'italic'] }],
                }],
            }],
        }));
        await enableEditing(page);

        await dragCaret(page, { path: [0, 0, 1, 0], offset: 0 }, { path: [0, 0, 1, 0], offset: 4 });
        await settle(page);

        const cleared = envelopeOf(await pressToolbar(page, CLEAR_FORMAT), 'format');
        expect(cleared).toMatchObject({ ok: true, mark: 'format', action: 'clearMarks', status: 'applied' });

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['plainloud']);
        expect(markedRuns(blocks)).toEqual([{ text: 'plain', kinds: ['code'] }]);
        // The block identity, the block type and the paragraph's own text are untouched by a mark command.
        expect(blocks[0].id).toBe('p1');
        expect(blocks[0].type).toBe('paragraph');
    });

    // ---------------------------------------------------------------------- 10.2 case 19
    test('the toolbar reports applied, not-applied and mixed states from canonical content', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // A selection straddling unmarked 'alpha' and bold 'beta' is the mixed case for bold and the not-applied
        // case for italic.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 3 }, { path: [0, 0, 1, 0], offset: 2 });
        await settle(page);

        const report = envelopeOf(await clickCommand(page, 'toolbar'), 'toolbar');
        expect(report).toMatchObject({ ok: true, selection: 'available' });
        expect(reportRow(report, 'bold')).toEqual({ control: 'bold', enabled: true, state: 'mixed' });
        expect(reportRow(report, 'italic')).toEqual({ control: 'italic', enabled: true, state: 'not-applied' });
        expect(reportRow(report, 'clear')).toEqual({ control: 'clear', enabled: true, state: 'applied' });
        // One row per exposed control plus the clear control, so the report cannot grow with the document (§7.3).
        const controls = report.controls as { control: string }[];
        expect(controls.map((entry) => entry.control)).toEqual([
            'bold', 'italic', 'underline', 'strike', 'superscript', 'subscript', 'color', 'highlight', 'link', 'clear',
        ]);

        // A wholly bold selection is `applied`, which is what makes the toggle choose removal. The caret is first
        // collapsed at a point away from the new range so the browser begins a fresh selection.
        await clickCaret(page, [0, 0, 0, 0], 0);
        await dragCaret(page, { path: [0, 0, 1, 0], offset: 0 }, { path: [0, 0, 1, 0], offset: 4 });
        await settle(page);
        expect(reportRow(envelopeOf(await clickCommand(page, 'toolbar'), 'toolbar'), 'bold'))
            .toEqual({ control: 'bold', enabled: true, state: 'applied' });
    });

    // ---------------------------------------------------------------------- 10.2 case 20
    test('formatting is refused for a collapsed selection and for a stale command target', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // A caret, not a range: the control must refuse with a typed code and the document must not change.
        await clickCaret(page, [0, 0, 0, 0], 2);
        await settle(page);
        const before = JSON.stringify(await exportedDocument(page));

        const refused = envelopeOf(await pressToolbar(page, formatButton('bold')), 'format');
        expect(refused).toMatchObject({
            ok: false,
            mark: 'bold',
            code: 'playground.intentUnsupported',
            status: '',
            commandsApplied: 0,
            canonicalAdvanced: false,
        });
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);

        // A stale target: capture one, then replace the document so both generations move, and the retained target
        // must be rejected rather than used (directive §7.2).
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await clickCommand(page, 'captureTarget'), 'outcome')).toMatchObject({ ok: true });
        await openDocument(page, singleParagraph('replacement'));
        const stale = envelopeOf(await pressToolbar(page, formatButton('bold')), 'format');
        expect(stale).toMatchObject({ ok: false, code: 'playground.selectionStale' });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['replacement']);
    });

    // ---------------------------------------------------------------------- 10.2 case 21
    test('copying a selection puts canonical plain text on the clipboard', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);
        await captureClipboard(page);

        // 'lphabe' is code points 1..5 of paragraph 1's first run 'alpha' followed by 0..2 of its second run 'beta',
        // so the range crosses a run boundary inside one paragraph.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 1, 0], offset: 2 });
        await settle(page);
        await page.keyboard.press('Control+c');

        const clipboard = envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard');
        expect(clipboard, JSON.stringify(clipboard)).toMatchObject({
            ok: true, action: 'copy', handled: true, characters: 6, lines: 0, code: null,
        });
        // The payload is the canonical extraction, not `innerHTML` and not the DOM selection's own text: the run
        // boundary in the middle of the range leaves no separator behind.
        expect(await clipboardPayload(page)).toEqual([{ kind: 'copy', text: 'lphabe', html: '' }]);
        // A copy changes nothing in the document.
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['alphabeta', 'gamma', '']);
    });

    // ---------------------------------------------------------------------- 10.2 case 22
    test('cutting writes the clipboard before it deletes the selection', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);
        await captureClipboard(page);

        await dragCaret(page, { path: [0, 1, 0, 0], offset: 1 }, { path: [0, 1, 0, 0], offset: 4 });
        await settle(page);
        await page.keyboard.press('Control+x');

        const clipboard = envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard');
        expect(clipboard, JSON.stringify(clipboard)).toMatchObject({
            ok: true, action: 'cut', handled: true, characters: 3, lines: 0, status: 'applied',
        });
        expect(await clipboardPayload(page)).toEqual([{ kind: 'cut', text: 'amm', html: '' }]);
        // The document half of the cut: the selected range is gone through one canonical deleteSelection.
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['alphabeta', 'ga', '']);
    });

    // ---------------------------------------------------------------------- 10.2 case 23
    test('a single-line plain-text paste inserts at a collapsed caret', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);
        await clickCaret(page, [0, 1, 0, 0], 2);
        await settle(page);
        await clipboardEvent(page, 'paste', { text: 'P1' });

        const clipboard = envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard');
        expect(clipboard, JSON.stringify(clipboard)).toMatchObject({ ok: true, action: 'paste', handled: true, characters: 2, lines: 0 });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['alphabeta', 'gaP1mma', '']);
        // A collapsed paste is one `insertText` through the one transaction path (directive 8.3).
        expect(clipboard).toMatchObject({ command: 'insertText', status: 'applied', canonicalAdvanced: true });
    });

    // ---------------------------------------------------------------------- 10.2 case 24
    test('a paste over a selected range replaces it rather than deleting and inserting', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        await clipboardEvent(page, 'paste', { text: 'R' });

        expect(envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard')).toMatchObject({
            ok: true, action: 'paste', characters: 1,
        });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['alphabeta', 'R', '']);
        // Contract C-05: replacement is one `replaceSelection`, not a delete followed by an insert, so exactly one
        // command is applied and the selection mapping is done once.
        expect(envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard')).toMatchObject({
            command: 'replaceSelection', dispatches: 1, status: 'applied',
        });
    });

    // ---------------------------------------------------------------------- 10.2 case 25
    test('a clipboard payload with both HTML and plain text uses the plain text', async ({ page }) => {
        await openDocument(page, singleParagraph('ab'));
        await enableEditing(page);

        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);
        // A synthetic payload: no ordinary user interaction can put a chosen HTML/plain pair on the clipboard of a
        // headless browser, and directive 8.4 is a policy about the payload, so the payload is supplied directly.
        const notConsumed = await page.evaluate(() => {
            const transfer = new DataTransfer();
            transfer.setData('text/html', '<p><b>html</b></p>');
            transfer.setData('text/plain', 'plain');
            return !document.dispatchEvent(new ClipboardEvent('paste', {
                clipboardData: transfer, bubbles: true, cancelable: true,
            }));
        });
        expect(notConsumed, 'the paste event is owned and cancelled').toBe(true);

        expect(envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard')).toMatchObject({
            ok: true, action: 'paste', characters: 5, lines: 0,
        });
        // The HTML is ignored entirely: nothing is parsed and nothing injected (directive 8.4).
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['aplainb']);
        expect(await page.locator(FLOW_ROOT + ' b').count()).toBe(0);
    });

    // ---------------------------------------------------------------------- 10.2 case 26
    test('unsupported clipboard content is refused with a typed code', async ({ page }) => {
        await openDocument(page, singleParagraph('ab'));
        await enableEditing(page);
        // A caret the layer can own: without one, every paste below is refused for the ownership reason rather than
        // for the clipboard format this sub-case is about.
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);
        const before = JSON.stringify(await exportedDocument(page));

        // HTML without plain text: refused rather than parsed.
        expect(await clipboardEvent(page, 'paste', { html: '<p>only html</p>' })).toBe(true);
        const htmlOnly = envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard');
        expect(htmlOnly, JSON.stringify(htmlOnly)).toMatchObject({
            ok: false, action: 'paste', code: 'playground.clipboardFormatUnsupported',
        });

        // Multiline text: refused, never flattened and never truncated.
        expect(await clipboardEvent(page, 'paste', { text: 'one\ntwo' })).toBe(true);
        expect(envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard')).toMatchObject({
            ok: false, action: 'paste', code: 'playground.clipboardMultilineUnsupported',
        });

        // An image payload: refused.
        expect(await clipboardEvent(page, 'paste', { image: true })).toBe(true);
        expect(envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard')).toMatchObject({
            ok: false, action: 'paste', code: 'playground.clipboardFormatUnsupported',
        });

        // Empty text is a no-change, even over a selection, and nothing in the document moves.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 2 });
        await settle(page);
        expect(await clipboardEvent(page, 'paste', { text: '' })).toBe(true);
        expect(envelopeOf(await clickCommand(page, 'clipboard'), 'clipboard')).toMatchObject({
            ok: true, action: 'paste', characters: 0,
        });
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);
    });

    // ---------------------------------------------------------------------- 10.2 case 27
    // WE-M1.4-P.4.2b supersedes the inherited form of this case, which asserted that every valid composition is refused.
    // That behaviour is exactly what this milestone exists to replace, and directive §9 requires the supersession to be
    // explicit while preserving the safety guarantees the refusal carried. They are preserved below as positive
    // assertions rather than dropped: an event this layer cannot serve is still cancelled and its projection recovered
    // rather than trusted, nothing composed reaches the document except through one canonical transaction, and the
    // projection is never read back as an authority.
    //
    // WE-M1.5-C supersedes the last sentence of that comment - "native history is untouched by this milestone and stays
    // refused" - for the editor's own gesture only, and the half that survives is kept as a positive assertion below
    // rather than dropped: a native history event with no editor-owned intent behind it at this generation is still
    // cancelled and still counted as a history refusal, and a history key aimed outside this projection is still not
    // intercepted at all. What WE-M1.5-C actually does with a Ctrl+Z inside the editor is the subject of
    // `history.spec.ts`.
    test('a composition this layer cannot serve is refused, and a native history event stays refused', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        const before = JSON.stringify(await exportedDocument(page));

        // Composition events cannot be produced by ordinary interaction with a headless browser, so they are dispatched
        // directly; every other case in this file comes from a real pointer or a real key (directive 9.1). Only
        // `compositionstart` is cancelable under the Composition Events specification, and it is the one this layer
        // cancels: declining to serve a composition means not letting the browser write into a projection this editor
        // owns and will not account for. The inherited case marked all three cancelable, which is not what a browser
        // sends; the shape here is the spec shape.
        //
        // The first sequence belongs to a node outside this projection. The directive requires a foreign control to leave
        // the active editor's composition lifecycle alone, so this layer does not touch those events at all - the page
        // behaves exactly as it would with no editor on it - and no composition session is opened.
        const foreign = await page.evaluate(() => {
            const target = document.getElementById('we-playground-stage')!;
            return {
                start: target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true })),
                update: target.dispatchEvent(new CompositionEvent('compositionupdate', { data: '\uAC03', bubbles: true })),
                end: target.dispatchEvent(new CompositionEvent('compositionend', { data: '\uAC03', bubbles: true })),
            };
        });
        expect(foreign).toEqual({ start: true, update: true, end: true });

        let editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            compositionStarts: 0, compositionCommits: 0, dispatched: 0, compositionRefusals: 0,
        });

        // The second sequence is a composition this layer cannot serve: the target is inside this projection, but the
        // caret is outside it, so there is no validated canonical selection to commit into. The P.3 guarantee is kept
        // in full - the cancelable event is cancelled and the projection is recovered from the accepted snapshot rather
        // than trusted. Cancelling `compositionstart` also ends the browser's own composition, so a real browser stops
        // sending the two later events; they are dispatched anyway, and the recovery has already retired the node they
        // name, which is the ownership boundary declining them rather than the composition counters.
        const refused = await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            return {
                start: target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true })),
                update: target.dispatchEvent(new CompositionEvent('compositionupdate', { data: '\uAC03', bubbles: true })),
                end: target.dispatchEvent(new CompositionEvent('compositionend', { data: '\uAC03', bubbles: true })),
            };
        });
        expect(refused).toEqual({ start: false, update: true, end: true });

        editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        // No composition session was opened and no canonical transaction stands behind any of it.
        expect(editing, JSON.stringify(editing)).toMatchObject({
            compositionRefusals: 1, ownershipRefusals: 1, dispatched: 0, compositionStarts: 0, compositionCommits: 0,
        });

        // Native undo through the beforeinput path. WE-M1.5-C made the history `inputType` supported for the editor's own
        // gesture, so this assertion is no longer about a refused inputType: it is about a native history event arriving
        // with no editor-owned intent behind it at this generation. That is still refused, and still cancelled, so the
        // browser's document history cannot mutate the projection.
        expect(await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            return target.dispatchEvent(new InputEvent('beforeinput', {
                inputType: 'historyUndo', bubbles: true, cancelable: true,
            }));
        })).toBe(false);

        // A Ctrl+Z aimed at whatever the page happens to have focused, which is not this projection. WE-M1.5-C WP1 is
        // explicit that unrelated keyboard events outside the owning editor are not intercepted, so the shortcut still
        // works in the rest of the page: the event is not cancelled, no history operation runs, and the only thing this
        // layer records is that the event was not its own.
        await page.keyboard.press('Control+z');

        editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            historyRefusals: 1,
            historyIntents: 0,
        });
        expect(editing.ownershipRefusals).toBeGreaterThanOrEqual(2);
        // Nothing composed and nothing undone reached the document, and the projection was recovered rather than read.
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('abc');
    });

    // ---------------------------------------------------------------------- 10.2 case 27a (WE-M1.4-P.4.2b)
    test('a composition over a caret commits exactly one insertion', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);

        // WE-M1.4-P.4.2b-R1 F-P42b-02 supersedes the inherited event shape, which put `isComposing: false` on the terminal
        // input. That is not what Chromium sends. The order below is the one measured against this live editor page over
        // Chrome DevTools Protocol: `compositionupdate` with the final text, then the terminal `beforeinput`/`input` pair
        // still carrying `isComposing: true`, and only then `compositionend`. The events are still synthetic - headless
        // Chromium cannot be made to run an operating-system IME - and they are not offered as evidence of native IME
        // support. That evidence is the manual acceptance procedure in the completion report.
        const served = await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            const composing = (type: string, data: string, isComposing: boolean) => {
                const event = new InputEvent(type, {
                    inputType: 'insertCompositionText', data, bubbles: true, cancelable: true,
                });
                Object.defineProperty(event, 'isComposing', { value: isComposing });
                return target.dispatchEvent(event);
            };
            return {
                start: target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true })),
                update: target.dispatchEvent(new CompositionEvent('compositionupdate', { data: '\uAC03', bubbles: true })),
                progress: composing('beforeinput', '\uAC03', true),
                terminal: composing('input', '\uAC03', true),
                end: target.dispatchEvent(new CompositionEvent('compositionend', { data: '\uAC03', bubbles: true })),
            };
        });
        // Nothing in the sequence is cancelled: the browser has to be allowed to render the composing text, because that
        // is what positions the operating system's candidate window. The integrity cost of that is paid at termination,
        // by re-projecting the accepted snapshot before the commit rather than by exempting the region from the check.
        expect(served).toEqual({ start: true, update: true, progress: true, terminal: true, end: true });

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            // On the measured order neither terminal input is the commit: both carry `isComposing: true`, so both are
            // progress reports on the retained text, and `compositionend` is the single commit. Nothing in the sequence
            // needs suppressing, which is the F-P42b-02 reconciliation - the duplicate window exists for the other order,
            // not for this one.
            compositionStarts: 1, compositionUpdates: 3, compositionCommits: 1, dispatched: 1,
            compositionEventsSuppressed: 0,
            lastGesture: 'insertText', lastCommand: 'insertText', lastStatus: 'applied',
        });

        // Exactly one canonical transaction, and the composed character landed where the caret was.
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['a\uAC03bc']);
    });

    // ---------------------------------------------------------------------- 10.2 case 27b (WE-M1.4-P.4.2b)
    test('a composition over a selection replaces it, and Escape cancels without changing the document', async ({ page }) => {
        await openDocument(page, singleParagraph('abcdef'));
        await enableEditing(page);
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 0, 0], offset: 3 });
        await settle(page);
        expect((await nativeSelection(page)).text).toBe('bc');

        await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true }));
            target.dispatchEvent(new CompositionEvent('compositionend', { data: '\uAC03', bubbles: true }));
        });

        let editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        // A noncollapsed composition goes through `replaceSelection`, never a deletion plus an insertion (contract C-05).
        expect(editing, JSON.stringify(editing)).toMatchObject({
            compositionStarts: 1, compositionCommits: 1, dispatched: 1, lastCommand: 'replaceSelection',
        });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['a\uAC03def']);

        // A second composition, cancelled with a real Escape keystroke. The directive requires that cancellation publish
        // nothing and, over a selection, not consume it.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 1 }, { path: [0, 0, 0, 0], offset: 3 });
        await settle(page);
        const before = JSON.stringify(await exportedDocument(page));

        await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true }));
            target.dispatchEvent(new CompositionEvent('compositionupdate', { data: '\uAC03', bubbles: true }));
        });
        await page.keyboard.press('Escape');
        // The terminal event a browser may still deliver after an Escape must not turn the cancellation into a commit.
        await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            target.dispatchEvent(new CompositionEvent('compositionend', { data: '\uAC03', bubbles: true }));
        });

        editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            compositionStarts: 2, compositionCommits: 1, compositionCancellations: 1, dispatched: 1,
        });
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('a\uAC03def');

        // WP4: ordinary typing and navigation resume the moment the composition terminates.
        await clickCaret(page, [0, 0, 0, 0], 2);
        await settle(page);
        await page.keyboard.type('Q');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['a\uAC03Qdef']);
    });

    // ---------------------------------------------------------------------- 10.2 case 27c (WE-M1.4-P.4.2b-R1 F-P42b-05)
    test('two syllables composed back to back commit twice without the caret moving', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);

        // F-P42b-05 is the product-owner-reported failure: continuous Korean input loses the first letter of each
        // syllable after the first. The shape that reproduces the suspicion is a second composition opened immediately
        // after the first terminated, with no pointer interaction in between, because that is exactly the moment the
        // previous commit is replacing the editing host the operating system's IME is about to write into.
        //
        // These are still synthetic events and are not offered as proof of native IME support; they pin the layer's
        // behaviour at the syllable boundary so a real trace can be compared against it.
        const served = await page.evaluate(() => {
            const syllable = (text: string) => {
                // The node has to be re-read for each syllable. A commit replaces the projection, so a reference held
                // across a commit names a retired node, and an event dispatched at a retired node is foreign by the
                // ownership gate - which is the F-P42b-05 hazard in miniature, and why keeping the IME's editing host
                // alive across the commit is what the single rebuild protects.
                const target = document.querySelector('#we-playground-stage div.we-flow')!;
                const composing = (type: string, isComposing: boolean) => {
                    const event = new InputEvent(type, {
                        inputType: 'insertCompositionText', data: text, bubbles: true, cancelable: true,
                    });
                    Object.defineProperty(event, 'isComposing', { value: isComposing });
                    return target.dispatchEvent(event);
                };
                return {
                    start: target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true })),
                    update: target.dispatchEvent(new CompositionEvent('compositionupdate', { data: text, bubbles: true })),
                    progress: composing('beforeinput', true),
                    terminal: composing('input', true),
                    end: target.dispatchEvent(new CompositionEvent('compositionend', { data: text, bubbles: true })),
                };
            };
            return { first: syllable('\uAC03'), second: syllable('\uAC74') };
        });
        for (const syllable of [served.first, served.second]) {
            expect(syllable).toEqual({ start: true, update: true, progress: true, terminal: true, end: true });
        }

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            // Two compositions, two canonical transactions, and no overlap: the second `compositionstart` did not
            // supersede an open session, which is the path that would discard a syllable.
            compositionStarts: 2, compositionCommits: 2, dispatched: 2, compositionRestarts: 0, compositionRefusals: 0,
            // Each syllable's terminal input pair is a progress report and each `compositionend` is its commit, so
            // neither syllable is suppressed and neither is committed twice.
            compositionUpdates: 6, compositionEventsSuppressed: 0,
        });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['a\uAC03\uAC74bc']);

        // No caret relocation and no requirement to reposition between compositions: the caret sits inside the projection
        // immediately after the second syllable, which is where the second commit left it. The offset is measured as the
        // text the projection contains before the caret, so it does not depend on which text node the caret landed in.
        const caret = await page.evaluate(() => {
            const flow = document.querySelector('#we-playground-stage div.we-flow')!;
            const selection = document.getSelection();
            if (selection === null || selection.anchorNode === null || selection.rangeCount === 0
                || !flow.contains(selection.anchorNode)) {
                return null;
            }
            const range = document.createRange();
            range.selectNodeContents(flow);
            range.setEnd(selection.anchorNode, selection.anchorOffset);
            return { collapsed: selection.isCollapsed, chars: range.toString().length, text: flow.textContent };
        });
        expect(caret).toEqual({ collapsed: true, chars: 3, text: 'a\uAC03\uAC74bc' });
    });

    // ---------------------------------------------------------------------- 10.2 case 27d (WE-M1.4-P.4.2b-R1 F-P42b-02)
    test('a composition the browser wrote into the projection in place commits once and leaves the projection canonical', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);

        // F-P42b-02 requires the regression to include an actual temporary DOM mutation rather than only synthetic
        // events. Measured against this live page over Chrome DevTools Protocol, Chromium composes by changing the
        // projected *text* node's data in place - `characterData` only, no node added or removed - and leaves the caret
        // after the composing text. The write is performed here directly, in the middle of the composition, so the
        // projection is genuinely suspect when the terminal event arrives.
        const wrote = await page.evaluate(() => {
            const flow = document.querySelector('#we-playground-stage div.we-flow')!;
            let node: Node = flow;
            while (node.firstChild !== null) {
                node = node.firstChild;
            }
            const target = flow;
            target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true }));
            node.textContent = 'a\uAC03bc';
            const selection = document.getSelection();
            if (selection !== null) {
                selection.setBaseAndExtent(node, 3, node, 3);
            }
            target.dispatchEvent(new CompositionEvent('compositionupdate', { data: '\uAC03', bubbles: true }));
            const end = target.dispatchEvent(new CompositionEvent('compositionend', { data: '\uAC03', bubbles: true }));
            const live = document.querySelector('#we-playground-stage div.we-flow')!;
            return {
                end,
                text: live.textContent,
                // The commit re-projects the accepted snapshot, so the node the browser wrote into is retired rather
                // than trusted: the projection is rebuilt from canonical state, not patched. The comparison is made
                // against the live projection, because the detached subtree the mutation happened in is untouched either
                // way and would prove nothing.
                replaced: live.firstChild !== flow.firstChild,
            };
        });
        expect(wrote.end).toBe(true);
        expect(wrote.replaced).toBe(true);

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            compositionStarts: 1, compositionCommits: 1, dispatched: 1, compositionRefusals: 0,
            // The browser's in-place write is attributed to the composition in flight, so the integrity check is
            // satisfied by that attribution rather than skipped; the commit's own re-projection is the recovery.
            lastStatus: 'applied',
        });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['a\uAC03bc']);
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('a\uAC03bc');

        // And the composition-related follow-on pair a browser emits after the commit cannot insert a second time.
        const followOn = await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            const before = target.textContent;
            const pair = ['beforeinput', 'input'].map((type) => {
                const event = new InputEvent(type, { inputType: 'insertText', data: '\uAC03', bubbles: true, cancelable: true });
                return target.dispatchEvent(event);
            });
            return { pair, before, after: target.textContent };
        });
        // The `beforeinput` echo is cancelled; no keystroke preceded it, so it is the echo rather than a new act.
        expect(followOn.pair[0]).toBe(false);
        expect(followOn.before).toBe(followOn.after);

        const afterFollowOn = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(afterFollowOn, JSON.stringify(afterFollowOn)).toMatchObject({
            compositionCommits: 1, dispatched: 1,
            // Both halves of the echo pair are declined: cancelling the `beforeinput` is what a real browser needs so
            // the native write does not stand, and the `input` that a harness still sends is declined by the same
            // keystroke evidence rather than by the node the commit replaced.
            compositionEventsSuppressed: 2,
        });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['a\uAC03bc']);
    });

    // ---------------------------------------------------------------------- 10.2 case 27e (WE-M1.4-P.4.2b-R1 F-P42b-01)
    test('Escape cancels this editor\'s composition and never a foreign control\'s event', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);

        await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true }));
            target.dispatchEvent(new CompositionEvent('compositionupdate', { data: '\uAC03', bubbles: true }));
        });
        let editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({ compositionStarts: 1, compositionActive: true });

        // A key event aimed at a node this editor does not own belongs to another control or another editor instance.
        // The directive requires that this editor neither cancel it nor redirect it, so the page behaves exactly as it
        // would with no editor on it.
        const foreign = await page.evaluate(() => {
            const stage = document.getElementById('we-playground-stage')!;
            const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
            stage.dispatchEvent(event);
            return { prevented: event.defaultPrevented };
        });
        expect(foreign).toEqual({ prevented: false });

        editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            compositionCancellations: 0, compositionKeysSuppressed: 0, compositionActive: true,
        });

        // The editor's own Escape does act on the composition, and cancels it without publishing anything.
        await page.keyboard.press('Escape');
        editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            compositionCancellations: 1, compositionCommits: 0, dispatched: 0, compositionActive: false,
        });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['abc']);
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('abc');

        // A terminated composition must not block ordinary editing or navigation. The envelope is read first so the
        // interaction state behind the document is visible rather than inferred from it.
        await page.keyboard.type('Q');
        editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            enabled: true, dispatched: 1, compositionCancellations: 1, lastCommand: 'insertText', lastStatus: 'applied',
        });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['aQbc']);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.type('Z');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['aZQbc']);
    });

    // ---------------------------------------------------------------------- 10.2 case 27f (WE-M1.4-P.4.2b-R1 F-P42b-05)
    test('ordinary typing and arrow navigation work immediately after a composition commits', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);

        await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, cancelable: true }));
            target.dispatchEvent(new CompositionEvent('compositionend', { data: '\uAC03', bubbles: true }));
        });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['a\uAC03bc']);

        // Real keystrokes and a real arrow key, with no repositioning and no settle between them and the composition.
        // The arrow key moves the caret the composition left behind, so the second character lands before the first.
        await page.keyboard.type('X');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.type('Y');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['a\uAC03YXbc']);

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing, JSON.stringify(editing)).toMatchObject({
            compositionCommits: 1, dispatched: 3, compositionKeysSuppressed: 0, compositionRefusals: 0,
        });
    });

    // ---------------------------------------------------------------------- 10.2 case 28
    test('an unexpected DOM mutation is recovered from the accepted snapshot', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);

        // The caret is placed first so the projection has a live in-editor endpoint, exactly as in the inherited
        // P.2c tamper case. Editing being enabled must not have suspended the projection's protection (directive 9.3).
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);

        // A non-cancelable `input` the session never dispatched, arriving over a projection whose text a rogue script
        // has already changed. `input` is the authority for an unexpected native mutation (directive 2.2), and it is
        // never a dispatch path, so the layer recovers rather than adopting anything.
        const mutated = await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            const run = target.querySelector('span')!;
            const before = run.textContent;
            run.textContent = 'abcXYZ';
            const settled = run.textContent === 'abcXYZ';
            target.dispatchEvent(new InputEvent('input', {
                inputType: 'insertText', data: 'XYZ', bubbles: true, cancelable: false,
            }));
            return { before, settled };
        });
        expect(mutated, 'the projection really was mutated before the event was dispatched').toEqual({
            before: 'abc', settled: true,
        });

        // Recovery is a re-projection from the accepted snapshot, so the tampered text is gone rather than kept.
        await expect.poll(() => page.locator(FLOW_ROOT).first().textContent(), { timeout: 20_000 }).toBe('abc');

        expect(envelopeOf(await clickCommand(page, 'editing'), 'editing')).toMatchObject({
            mutationsRecovered: 1,
            lastCode: 'playground.domMutationRecovered',
            dispatched: 0,
        });

        // The projection is back to what the snapshot says, and the snapshot never changed: DOM content was never
        // adopted in either direction.
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['abc']);
    });

    // ---------------------------------------------------------------------- 10.2 case 29
    test('events outside the editor are left entirely alone', async ({ page }) => {
        await openDocument(page, flowDocument());
        // WE-M1.4-P.4.1-R1 (WP2): editing is on by default now, so the read-only state this case is about has to be
        // asked for rather than inherited. With it off, the page owns no keyboard, navigation or clipboard intent at all
        // (directive 2.2).
        await disableEditing(page);
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe(null);

        const untouched = await page.evaluate(() => {
            const outside = document.querySelector('[data-role="playground-report"]')!;
            return {
                key: outside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })),
                text: outside.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', bubbles: true, cancelable: true })),
                copy: document.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true })),
            };
        });
        expect(untouched).toEqual({ key: true, text: true, copy: true });

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        expect(editing).toMatchObject({ enabled: false, events: 0, dispatched: 0, cancelled: 0 });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['alphabeta', 'gamma', '']);
    });

    // ---------------------------------------------------------------------- 10.2 case 30
    test('a secondary event for an intent already dispatched cannot mutate twice', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);

        await clickCaret(page, [0, 0, 0, 0], 1);
        await page.keyboard.press('Backspace');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['bc']);

        // The two events a browser fires after the keydown that already owned this intent. `beforeinput` is secondary
        // for deletion, and `input` is never a dispatch path at all, so neither may mutate the document a second time
        // (directive 9.4). A second primary `insertText` beforeinput would be indistinguishable from a new keystroke,
        // which is why the duplicate here is expressed through the events that are genuinely secondary.
        const suppressed = await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            return {
                before: target.dispatchEvent(new InputEvent('beforeinput', {
                    inputType: 'deleteContentBackward', bubbles: true, cancelable: true,
                })),
                after: target.dispatchEvent(new InputEvent('input', {
                    inputType: 'deleteContentBackward', bubbles: true, cancelable: false,
                })),
            };
        });
        // The cancelable one is cancelled; the non-cancelable one cannot be, and is answered by suppression instead.
        expect(suppressed, 'both follow-on events are owned by the layer').toEqual({ before: false, after: true });

        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['bc']);
        expect(envelopeOf(await clickCommand(page, 'editing'), 'editing')).toMatchObject({
            dispatched: 1, duplicatesSuppressed: 2,
        });
    });

    // ---------------------------------------------------------------------- 10.2 case 31
    test('repeated editing in a long paragraph stays correct and the report stays bounded', async ({ page }) => {
        const long = 'x'.repeat(5_000);
        await openDocument(page, singleParagraph(long));
        await enableEditing(page);

        // The caret point is the last unit's box, so this is a place a real user can aim at rather than a coordinate
        // assigned behind the layer's back.
        await clickCaret(page, [0, 0, 0, 0], 5_000);
        await page.keyboard.type('tail');
        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual([long + 'tail']);

        await clickCaret(page, [0, 0, 0, 0], 5_004);
        await page.keyboard.press('Backspace');
        const afterDelete = paragraphs(await exportedDocument(page));
        expect(texts(afterDelete)).toEqual([long + 'tai']);

        const editing = envelopeOf(await clickCommand(page, 'editing'), 'editing');
        reportTimings('5,000-unit paragraph', editing);
        // Four typed characters and one Backspace are five separate intents, each dispatched once: the point of the case
        // is that the counters stay scalar rather than growing with the paragraph (directive 10.5).
        expect(editing).toMatchObject({ dispatched: 5, lastGesture: 'backspace', lastCommand: 'deleteSelection' });
        // The published record cannot grow with the document: the counters are scalars and the last-intent block is one
        // record rather than a history (directive 10.5).
        expect((await reportText(page)).length).toBeLessThan(4_000);

        // A 20,000-unit paragraph, observed once: the point of the case is that the same path still produces the right
        // canonical result at a size where a full re-projection would be visible to a person.
        const veryLong = 'y'.repeat(20_000);
        await openDocument(page, singleParagraph(veryLong));
        await clickCaret(page, [0, 0, 0, 0], 20_000);
        await page.keyboard.type('end');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual([veryLong + 'end']);
        reportTimings('20,000-unit paragraph', envelopeOf(await clickCommand(page, 'editing'), 'editing'));
    });

    // ---------------------------------------------------------------------- 10.2 case 32
    test('an edited document exports as DJSON and re-imports to the same content', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // Edit through three different paths so the exported text carries a typing insertion, a toolbar mark and the
        // fixture's own authored mark.
        await clickCaret(page, [0, 1, 0, 0], 0);
        await page.keyboard.type('Q');
        await dragCaret(page, { path: [0, 0, 1, 0], offset: 0 }, { path: [0, 0, 1, 0], offset: 4 });
        await settle(page);
        expect(envelopeOf(await pressToolbar(page, formatButton('italic')), 'format')).toMatchObject({
            ok: true, status: 'applied',
        });

        const edited = await exportedDocument(page);
        expect(texts(paragraphs(edited))).toEqual(['alphabeta', 'Qgamma', '']);
        expect(markedRuns(paragraphs(edited))).toEqual([
            { text: 'beta', kinds: ['bold', 'italic'] },
        ]);

        // Re-import the exported text through the page's own open control, then read the canonical document back out
        // again: the round trip must preserve text, marks and block identities.
        await supplyDocument(page, JSON.stringify(edited));
        expect(envelopeOf(await clickCommand(page, 'openSupplied'), 'outcome')).toMatchObject({ ok: true });
        const reimported = await exportedDocument(page);
        expect(texts(paragraphs(reimported))).toEqual(['alphabeta', 'Qgamma', '']);
        expect(markedRuns(paragraphs(reimported))).toEqual([{ text: 'beta', kinds: ['bold', 'italic'] }]);
        expect(paragraphs(reimported).map((block) => block.id)).toEqual(paragraphs(edited).map((block) => block.id));
    });

    // ---------------------------------------------------------------------- 10.2 case 33
    test('detaching the session releases the editing, formatting and clipboard layers', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 2);
        await settle(page);
        // A retained command target and an attached clipboard listener both have to go with the session.
        expect(envelopeOf(await clickCommand(page, 'captureTarget'), 'outcome')).toMatchObject({ ok: true });
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe('true');

        const detached = await clickCommand(page, 'detach');
        expect(detached.kind).toBe('summary');
        const values = await status(page);
        expect(values.disposed).toBe('true');
        expect(values.editing).toBe('false');
        expect(await page.locator(ROOT_COUNT).first().textContent()).toBe('0');
        // The projection is off the page, so there is no editing host and no observed subtree left behind.
        expect(await page.locator(FLOW_ROOT).count()).toBe(0);

        // A later detach is answered by the entry rather than reaching a disposed session, which is the same refusal
        // every other control gets once the host is gone.
        expect(await clickCommand(page, 'detach')).toMatchObject({ kind: 'refusal', code: 'playground.notAttached' });
    });

    // ---------------------------------------------------------------------- F-P3-07 review confirmation
    //
    // Directive 7.2 asks that an invalidated request stay distinguishable from an ordinary request that captured no
    // target. A document replacement retires the target a control captured, so the request that control next makes must
    // be refused rather than re-pointed at whatever selection the replacement document happens to have. The request is
    // made through the command button rather than `pressToolbar`, because a real toolbar press captures a fresh target
    // on `mousedown` - correct for a new press, and it would hide the retired target behind it.
    test('a document replacement cannot re-point an invalidated toolbar request at the new selection', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // Selection A in the first document, retained as this control's command target.
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await clickCommand(page, 'captureTarget'), 'outcome')).toMatchObject({ ok: true });

        // A replacement document: both generations move and the retained target is retired with the old snapshot.
        await openDocument(page, singleParagraph('second'));

        // Selection B, established after the replacement. This is the selection an ordinary request would have used.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 6 });
        await settle(page);
        const before = JSON.stringify(await exportedDocument(page));

        const refused = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(refused, JSON.stringify(refused)).toMatchObject({
            ok: false,
            mark: 'bold',
            code: 'playground.selectionStale',
            commandsApplied: 0,
            canonicalAdvanced: false,
        });
        // Neither selection A (gone with its document) nor selection B is modified.
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);

        // The next independent request is ordinary again and formats the selection now in force.
        const applied = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, status: 'applied', commandsApplied: 1 });
        expect(markedRuns(paragraphs(await exportedDocument(page)))).toEqual([{ text: 'second', kinds: ['bold'] }]);
    });

    // ---------------------------------------------------------------------- F-P3-08 review confirmation
    //
    // Directive 7.5 requires the central dispatcher itself to prove the projection is still the one in force before
    // `applyTransaction`. The projection is tampered with here without any input event, so the editing layer is never
    // told about it and cannot recover first. The request travels through the command target, which is a canonical range
    // needing no DOM resolution, so nothing before the dispatcher consults the projection. The engine must not be reached,
    // and the tampered projection must still be recoverable rather than read.
    test('a projection the page changed underneath is refused before the engine is reached', async ({ page }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);

        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 2 });
        await settle(page);
        expect(envelopeOf(await clickCommand(page, 'captureTarget'), 'outcome')).toMatchObject({ ok: true });

        const mutated = await page.evaluate(() => {
            const target = document.querySelector('#we-playground-stage div.we-flow')!;
            const run = target.querySelector('span')!;
            const before = run.textContent;
            run.textContent = 'abcXYZ';
            return { before, after: run.textContent };
        });
        expect(mutated, 'the projection really was changed on the page').toEqual({ before: 'abc', after: 'abcXYZ' });

        const refused = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(refused, JSON.stringify(refused)).toMatchObject({
            ok: false,
            code: 'playground.projectionStale',
            commandsApplied: 0,
            canonicalAdvanced: false,
        });
        expect(String(refused.detail)).toContain('changed outside this session');
        // The canonical document is exactly what it was: nothing was adopted from the tampered projection, and nothing
        // was formatted into it.
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['abc']);
        expect(markedRuns(paragraphs(await exportedDocument(page)))).toEqual([]);

        // The tampered generation is not trusted by the request that follows either. This one is refused one stage earlier
        // - the command target was released with the refusal, so the selection has to be resolved from the DOM, and the
        // bridge refuses coordinates in a projection it has seen change - but it is refused, and the engine is still
        // untouched.
        const again = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(again, JSON.stringify(again)).toMatchObject({ ok: false, commandsApplied: 0, canonicalAdvanced: false });
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['abc']);

        // Recovery is a re-projection from the accepted snapshot, which is what the page's own editing control performs:
        // the tampered text is gone rather than kept, and a request over the recovered projection applies normally.
        expect(envelopeOf(await clickCommand(page, 'editOn'), 'outcome')).toMatchObject({ ok: true });
        await expect.poll(() => page.locator(FLOW_ROOT).first().textContent(), { timeout: 20_000 }).toBe('abc');
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 2 });
        await settle(page);
        const applied = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, status: 'applied', commandsApplied: 1 });
        expect(markedRuns(paragraphs(await exportedDocument(page)))).toEqual([{ text: 'ab', kinds: ['bold'] }]);
    });

    // ---------------------------------------------------------------------- F-P3-07 ownership lifecycle closure
    //
    // Directive 1 asks that reading the toolbar's state must never consume the evidence that a control's command target
    // was invalidated. The page redraws its toolbar whenever it likes, and before the correction the first such read
    // cleared the invalidation marker: the formatting request that followed then looked like an ordinary request that
    // captured no target, free to format whatever selection the replacement document happened to carry.
    test('reading the toolbar state cannot authorize an invalidated command target', async ({ page }) => {
        await openDocument(page, flowDocument());
        await enableEditing(page);

        // Selection A in the first document, retained as this control's command target.
        await dragCaret(page, { path: [0, 1, 0, 0], offset: 0 }, { path: [0, 1, 0, 0], offset: 5 });
        await settle(page);
        expect(envelopeOf(await clickCommand(page, 'captureTarget'), 'outcome')).toMatchObject({ ok: true });

        // A replacement document retires the retained target and records that it was invalidated.
        await openDocument(page, singleParagraph('second'));

        // Selection B, established after the replacement: what an ordinary request would have used.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 6 });
        await settle(page);

        // The page may redraw its toolbar as often as it likes. Every read reports the invalidation, and none of them
        // consumes it, so the request below is still the invalidated one.
        const report = envelopeOf(await clickCommandTimes(page, 'toolbar', 3), 'toolbar');
        expect(report.selection, JSON.stringify(report)).toBe('unavailable');
        expect(String(report.detail)).toContain('command target');

        const before = JSON.stringify(await exportedDocument(page));
        const refused = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(refused, JSON.stringify(refused)).toMatchObject({
            ok: false,
            code: 'playground.selectionStale',
            commandsApplied: 0,
            canonicalAdvanced: false,
        });
        // Neither selection A (gone with its document) nor selection B is modified.
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);

        // The request consumed the evidence, so the next independent request is ordinary again.
        const applied = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, status: 'applied', commandsApplied: 1 });
        expect(markedRuns(paragraphs(await exportedDocument(page)))).toEqual([{ text: 'second', kinds: ['bold'] }]);
    });

    // Directive 1 also requires a retained target to be invalidated by an unrelated selection change *within* the same
    // snapshot and projection generation - a drag elsewhere in a document that has not otherwise moved. The generation
    // pair still matches, so only an exact comparison with the selection this session currently owns can see it.
    test('an unrelated selection change in the same generation pair invalidates the retained target', async ({ page }) => {
        await openDocument(page, singleParagraph('abcdef'));
        await enableEditing(page);

        // Selection A over the first two characters, retained as this control's command target.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 2 });
        await settle(page);
        expect(envelopeOf(await clickCommand(page, 'captureTarget'), 'outcome')).toMatchObject({ ok: true });

        // The developer drags selection B elsewhere in the same document. No document replacement and no re-projection
        // happens between the two, which is the case the generation checks alone cannot distinguish.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 3 }, { path: [0, 0, 0, 0], offset: 6 });
        await settle(page);

        const report = envelopeOf(await clickCommand(page, 'toolbar'), 'toolbar');
        expect(report.selection, JSON.stringify(report)).toBe('unavailable');

        const before = JSON.stringify(await exportedDocument(page));
        const refused = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(refused, JSON.stringify(refused)).toMatchObject({
            ok: false,
            code: 'playground.selectionStale',
            commandsApplied: 0,
            canonicalAdvanced: false,
        });
        // Neither selection A nor selection B was formatted.
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);

        // The invalidated request is bounded to itself: the next independent request acts on the selection actually
        // in force.
        const applied = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, status: 'applied', commandsApplied: 1 });
        expect(markedRuns(paragraphs(await exportedDocument(page)))).toEqual([{ text: 'def', kinds: ['bold'] }]);
    });

    // Directive 1 also demands the converse: the focus transition a toolbar control is expected to make must not
    // invalidate the target it captured. A real pointer press captures on `mousedown`, then takes focus, and the
    // formatting still has to land on the selection the developer had.
    test('the expected toolbar focus transition keeps the intended command target', async ({ page }) => {
        await openDocument(page, singleParagraph('abcdef'));
        await enableEditing(page);

        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 2 });
        await settle(page);

        const applied = envelopeOf(await pressToolbar(page, formatButton('bold')), 'format');
        expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true, status: 'applied', commandsApplied: 1 });
        expect(markedRuns(paragraphs(await exportedDocument(page)))).toEqual([{ text: 'ab', kinds: ['bold'] }]);

        // The toolbar state after the press is the ordinary report again: no invalidation was recorded on the way.
        const report = envelopeOf(await clickCommand(page, 'toolbar'), 'toolbar');
        expect(report.detail, JSON.stringify(report)).toBe('');
    });
});

// ---------------------------------------------------------------------------
// WE-M1.4-P.4.1-R1 (WP2): the Playground enables editing when it attaches, and the Edit on/off controls move into
// developer tools.
//
// Nothing about authorization changes: the same session call the toolbar control used is the only thing that can put
// the projection into or out of the editing state, and a read-only Playground still refuses every mutation. What these
// cases pin is the default, the recovery through the developer control, and that a document replacement honours whichever
// editing state the developer explicitly selected.
// ---------------------------------------------------------------------------

const FILE_INPUT = '#we-playground-file';

/**
 * Open a document through the page's Open control, which is the browser's own file picker (R1 WP1).
 *
 * The press is a real pointer press because the native picker needs the browser-local user activation the page gets
 * from it, and Playwright's filechooser event is how the suite answers that picker the way a person would. The page's
 * own change handler then issues the open, so what is waited for is the page's report rather than a result asked for.
 */
async function openThroughPicker(
    page: import('@playwright/test').Page,
    text: string,
): Promise<Record<string, unknown>> {
    const before = await reportText(page);
    const chooserRequest = page.waitForEvent('filechooser');
    await page.locator(FILE_INPUT).first().click();
    const chooser = await chooserRequest;
    await chooser.setFiles([{ name: 'document.djson', mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') }]);
    await expect.poll(() => reportText(page), { timeout: 20_000 }).not.toBe(before);
    return JSON.parse(await reportText(page)) as never;
}

test.describe('WE-M1.4-P.4.1-R1 editing default (WP2)', () => {
    // A fresh page per case, and deliberately no developer panel press in beforeEach: the point of WP2 is that ordinary
    // editing needs no developer interaction at all.
    test.beforeEach(async ({ page }) => {
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
    });

    test('the Playground attaches as a controlled editing host without an Edit on press', async ({ page }) => {
        await openDocument(page, flowDocument());
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe('true');
        expect(envelopeOf(await clickCommand(page, 'editing'), 'editing')).toMatchObject({
            enabled: true,
            events: 0,
            dispatched: 0,
        });

        // The controls still exist - they are how a developer suspends editing - but they are developer tools now, not
        // document commands. A reusable production editor must not offer an end-user Edit on/off toggle (M1.6), and the
        // Playground keeps the authorization path rather than removing it.
        const placement = await page.evaluate(() => ({
            inDevTools: document.querySelector(
                '[data-role="playground-devtools-body"] [data-role="playground-edit-mode"][data-command="editOn"]') !== null
                && document.querySelector(
                    '[data-role="playground-devtools-body"] [data-role="playground-edit-mode"][data-command="editOff"]') !== null,
            inDocToolbar: document.querySelectorAll('[data-role="playground-doc-toolbar"] [data-role="playground-edit-mode"]').length,
        }));
        expect(placement).toEqual({ inDevTools: true, inDocToolbar: 0 });
    });

    test('ordinary typing works without pressing Edit on', async ({ page }) => {
        await openDocument(page, flowDocument());

        // A caret three code points into 'alpha' placed with a real pointer, then one real keystroke - the whole workflow
        // the product owner tried and found missing.
        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.type('X');

        const blocks = paragraphs(await exportedDocument(page));
        expect(texts(blocks)).toEqual(['alpXhabeta', 'gamma', '']);
        expect(markedRuns(blocks)).toEqual([{ text: 'beta', kinds: ['bold'] }]);
        expect(envelopeOf(await clickCommand(page, 'editing'), 'editing')).toMatchObject({
            enabled: true,
            dispatched: 1,
            refused: 0,
            lastGesture: 'insertText',
        });
    });

    test('the developer controls disable and re-enable editing around an unchanged document', async ({ page }) => {
        await openDocument(page, flowDocument());
        const before = JSON.stringify(await exportedDocument(page));

        await disableEditing(page);
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe(null);
        expect(envelopeOf(await clickCommand(page, 'editing'), 'editing')).toMatchObject({ enabled: false });

        await enableEditing(page);
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe('true');
        expect(envelopeOf(await clickCommand(page, 'editing'), 'editing')).toMatchObject({ enabled: true });

        // Suspension and recovery are an editing-state change, not a document change: the canonical bytes never moved.
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);
    });

    test('a read-only Playground still refuses every mutation', async ({ page }) => {
        await openDocument(page, flowDocument());
        await disableEditing(page);
        const before = JSON.stringify(await exportedDocument(page));

        // The developer still has a caret and can still select - read-only is not the same as inert - but no keystroke
        // may reach the canonical document while the projection is not an editing host.
        await clickCaret(page, [0, 0, 0, 0], 3);
        await page.keyboard.type('X');
        await page.keyboard.press('Backspace');
        await page.keyboard.press('Enter');

        expect(JSON.stringify(await exportedDocument(page))).toBe(before);
        // The projection still shows exactly what the document declares - 'alphabeta', 'gamma' and an empty paragraph -
        // with nothing inserted, deleted or split by the keystrokes above.
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('alphabetagamma');
        expect(envelopeOf(await clickCommand(page, 'editing'), 'editing')).toMatchObject({
            enabled: false,
            events: 0,
            dispatched: 0,
            cancelled: 0,
        });
    });

    test('a document replacement honours the explicitly selected editing mode', async ({ page }) => {
        await openDocument(page, flowDocument());
        await disableEditing(page);

        // Replacing the document while editing is off must not silently re-authorize the new projection.
        await openDocument(page, singleParagraph('replacement'));
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe(null);
        expect(envelopeOf(await clickCommand(page, 'editing'), 'editing')).toMatchObject({ enabled: false });

        // And replacing it while editing is on must not silently drop the editing host either.
        await enableEditing(page);
        await openDocument(page, singleParagraph('editable again'));
        expect(await page.locator(FLOW_ROOT).first().getAttribute('contenteditable')).toBe('true');
        expect(texts(paragraphs(await exportedDocument(page)))).toEqual(['editable again']);
    });

    test('opening a file through the picker retires the command target it captured (WP1 with the P.3 lifecycle)', async ({ page }) => {
        await openDocument(page, singleParagraph('abcdef'));

        // Selection A over the first two characters, retained as this control's command target. Editing is on by default
        // now, so no Edit on press is needed to make the target retainable.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 2 });
        await settle(page);
        expect(envelopeOf(await clickCommand(page, 'captureTarget'), 'outcome')).toMatchObject({ ok: true });

        // The new document arrives through the workflow R1 replaced the old buttons with: the browser's own picker.
        const opened = await openThroughPicker(page, singleParagraph('second'));
        expect(envelopeOf(opened, 'outcome')).toMatchObject({
            ok: true,
            detail: 'opened the selected file',
            code: null,
        });

        // Selection B, established after the replacement: what an ordinary request would have used.
        await dragCaret(page, { path: [0, 0, 0, 0], offset: 0 }, { path: [0, 0, 0, 0], offset: 6 });
        await settle(page);

        // The replacement retired selection A and recorded that fact, exactly as an open through the textarea does.
        const report = envelopeOf(await clickCommand(page, 'toolbar'), 'toolbar');
        expect(report.selection, JSON.stringify(report)).toBe('unavailable');
        expect(String(report.detail)).toContain('command target');

        const before = JSON.stringify(await exportedDocument(page));
        const refused = envelopeOf(await clickCommand(page, 'format', 'bold'), 'format');
        expect(refused, JSON.stringify(refused)).toMatchObject({
            ok: false,
            code: 'playground.selectionStale',
            commandsApplied: 0,
            canonicalAdvanced: false,
        });
        // Neither selection A (gone with its document) nor selection B is modified.
        expect(JSON.stringify(await exportedDocument(page))).toBe(before);
    });

    test('the same sample can be chosen again after editing its contents (WP3 with R1 F-P41R1-02)', async ({ page }) => {
        // A <select> reports a change only when its value differs, so a user who picks the same option twice would be
        // silently ignored unless the page returns the dropdown to its placeholder once an opening attempt completes. Nothing
        // below touches the selector on the user's behalf: the reset has to be the page's own doing, which is what lets
        // the product owner reload a sample they have been editing.
        // A <select> reports a change only when its value differs, so a user who picks the same option twice would be
        // silently ignored unless the page returns the dropdown to its placeholder once an opening attempt completes. Nothing
        // below touches the selector on the user's behalf: the reset has to be the page's own doing, which is what lets the
        // product owner reload a sample they have been editing.
        expect(envelopeOf(await chooseSample(page, 'flow-basic'), 'outcome')).toMatchObject({ ok: true });
        // The same sample chosen straight again, before anything else has happened: this is the repeated pick the closure
        // finding is about, and the page can act on it only because it retired its own choice.
        expect(envelopeOf(await chooseSample(page, 'flow-basic'), 'outcome')).toMatchObject({ ok: true });
        const pristine = JSON.stringify(await exportedDocument(page));
        expect(pristine).toContain('quick brown fox');

        // Edit the sample's contents with a real pointer caret and real keystrokes, so the document the second pick has
        // to replace is recognisably the edited one rather than the sample.
        await clickCaret(page, [0, 0, 0, 0], 0);
        await page.keyboard.type('edited by hand ');
        const edited = JSON.stringify(await exportedDocument(page));
        expect(edited).toContain('edited by hand');
        expect(edited).not.toBe(pristine);

        // The dropdown is showing its placeholder again, so choosing the same sample is a change the browser reports.
        expect(await page.evaluate(() => (document.querySelector('#we-playground-sample') as HTMLSelectElement | null)?.value ?? '')).toBe('');
        expect(envelopeOf(await chooseSample(page, 'flow-basic'), 'outcome')).toMatchObject({ ok: true });

        // The sample is reloaded whole: the hand edit is gone and the canonical document is the sample's own bytes again.
        const reopened = JSON.stringify(await exportedDocument(page));
        expect(reopened).not.toContain('edited by hand');
        expect(reopened).toBe(pristine);
    });
});

// ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// WE-M1.4-P.4.2b-R2 Phase C: Chromium's own composition pipeline, entered over Chrome DevTools Protocol.
//
// Every composition case above this line dispatches synthetic events, because a headless browser cannot be made to run
// an operating-system Korean keyboard. That is exactly why none of them could reproduce the failure the product owner
// reported: the R2 root cause is an *ordering* property of a real composition. A MutationObserver callback is delivered
// at a microtask checkpoint, and in a real browser that checkpoint falls between the composing `input` and the terminal
// `compositionend`, so by the time the transaction dispatcher asked what the browser had done to the projection the
// record queue was empty and the deviation's mutation kind was unrecoverable. Events dispatched inside one synchronous
// task never hit that ordering, which is why the synthetic cases passed while the product owner's typing did not.
//
// Chromium's composition pipeline can be entered directly: `Input.imeSetComposition` writes the composing buffer into
// the page's editable region and `Input.insertText` commits it. The cases below therefore exercise the same in-place
// text-node write, the same terminal event order, the same caret restoration and the same next-syllable handoff a native
// IME produces, with no synthetic event anywhere in them. They are Chromium-only, and they are still not the acceptance
// gate: directive §7 is explicit that R2 completes only when the product owner types the acceptance sentence on a real
// Windows Korean IME. A CDP-driven composition is stronger evidence than a synthetic one and is still not that.
// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════

interface CompositionRecord {
    type: string;
    inputType: string | null;
    data: string | null;
    composing: boolean | null;
    target: string;
}

interface CompositionWindow {
    events: CompositionRecord[];
}

// The syllables the directive's required strings are made of, as code points. Escapes are deliberate: this file is
// read on consoles and in diffs that mangle Hangul, and a mangled literal would silently change the string a case
// asserts. The completion report carries the strings themselves.
const SYL_HAN = '\uD55C'; // 한
const SYL_GUL = '\uAE00'; // 글
const SYL_I = '\uC774'; // 이
const SYL_KA = '\uACFC'; // 和 a final vowel, as in the directive's mixed-language string
const SYL_DA = '\uB300';
const SYL_RE = '\uBBFC';
const SYL_NA = '\uAD6D';
// The five syllables of the directive's greeting string, and the six of its continuous-syllable drill row.
const HELLO = ['\uC548', '\uB155', '\uD558', '\uC138', '\uC694'];
const DRILL = ['\uAC00', '\uAC01', '\uAC02', '\uAC03', '\uAC04', '\uAC05'];

/** One paragraph holding nothing at all, so the first composition has no text to be placed against. */
function emptyParagraphDocument(): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [] }] }],
    });
}

/** A heading, a paragraph and a list item, so a composition can be placed in each supported block kind. */
function structureDocument(): string {
    return JSON.stringify({
        schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
        sections: [{
            id: 's1',
            blocks: [
                { id: 'h1', type: 'heading', level: 2, content: [{ text: 'Head' }] },
                { id: 'p1', type: 'paragraph', content: [{ text: 'Body' }] },
                {
                    id: 'l1',
                    type: 'list',
                    ordered: false,
                    items: [
                        { id: 'li1', blocks: [{ id: 'pla', type: 'paragraph', content: [{ text: 'Item' }] }] },
                    ],
                },
            ],
        }],
    });
}

// ------------------------------------------------------------- the page's own composition events

/**
 * Record the page's own composition and input events, from the capture phase, without touching the layer.
 *
 * Armed after the caret is placed, so the drain that follows holds one composition and nothing else. `selectionchange`
 * is deliberately not recorded: it is noise for these assertions, and the caret itself is read separately below.
 */
async function armCompositionRecorder(page: import('@playwright/test').Page): Promise<void> {
    await page.evaluate(() => {
        (window as unknown as CompositionWindow).events = [];
        const push = (type: string) => (event: Event) => {
            const detail = event as (CompositionEvent & InputEvent);
            (window as unknown as CompositionWindow).events.push({
                type,
                inputType: detail.inputType ?? null,
                data: detail.data ?? null,
                composing: detail.isComposing ?? null,
                target: event.target === null ? '' : (event.target as Element).nodeName,
            });
        };
        for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input']) {
            document.addEventListener(type, push(type), true);
        }
    });
}

/** The events recorded since the last drain, taken rather than polled for: the caller reads the counters first. */
async function compositionEvents(page: import('@playwright/test').Page): Promise<CompositionRecord[]> {
    return page.evaluate(() => {
        const events = (window as unknown as CompositionWindow).events;
        const drained = events.slice();
        events.length = 0;
        return drained;
    });
}

/** The data of the most recent `compositionend` the page has reported, without draining the record. */
async function terminalCompositionData(page: import('@playwright/test').Page): Promise<string | null> {
    return page.evaluate(() => {
        const events = (window as unknown as CompositionWindow).events;
        for (let index = events.length - 1; index >= 0; index -= 1) {
            if (events[index].type === 'compositionend') return events[index].data;
        }
        return null;
    });
}

/**
 * Type one syllable the way a native IME types one.
 *
 * The buffer steps are what the operating system's candidate channel shows before it commits; `Input.insertText` is
 * Chromium's own commit path, so the terminal events carry the committed text rather than anything the harness chose.
 * The wait is on the page's own `compositionend`, never on a pause: a real browser delivers the terminal events
 * asynchronously, and a case that slept instead would pass against a browser that never delivered them at all.
 */
async function composeSyllable(
    ime: import('@playwright/test').CDPSession,
    page: import('@playwright/test').Page,
    buffer: string[],
    committed: string,
): Promise<void> {
    for (const step of buffer) {
        await ime.send('Input.imeSetComposition', {
            text: step, selectionStart: step.length, selectionEnd: step.length,
        });
    }
    await ime.send('Input.insertText', { text: committed });
    await expect.poll(() => terminalCompositionData(page), { timeout: 20_000 }).not.toBeNull();
}

/** Several syllables back to back, with no pointer interaction and no settle between them. */
async function composeRun(
    ime: import('@playwright/test').CDPSession,
    page: import('@playwright/test').Page,
    syllables: string[],
): Promise<void> {
    for (const syllable of syllables) {
        await composeSyllable(ime, page, ['k'], syllable);
    }
}

/** The editing envelope, which is where every composition counter in these cases comes from. */
async function compositionCounters(page: import('@playwright/test').Page): Promise<Record<string, unknown>> {
    return envelopeOf(await clickCommand(page, 'editing'), 'editing');
}

/** The single paragraph's canonical text, read through the page's own export control. */
async function paragraphText(page: import('@playwright/test').Page): Promise<string> {
    return texts(paragraphs(await exportedDocument(page)))[0];
}

/** Where the browser's own caret sits inside the projection, measured as the projection text before it. */
async function caretInProjection(page: import('@playwright/test').Page):
    Promise<{ collapsed: boolean; chars: number; text: string } | null> {
    return page.evaluate(() => {
        const flow = document.querySelector('#we-playground-stage div.we-flow');
        const selection = document.getSelection();
        if (flow === null || selection === null || selection.anchorNode === null || selection.rangeCount === 0
            || !flow.contains(selection.anchorNode)) {
            return null;
        }
        const range = document.createRange();
        range.selectNodeContents(flow);
        range.setEnd(selection.anchorNode, selection.anchorOffset);
        return { collapsed: selection.isCollapsed, chars: range.toString().length, text: flow.textContent ?? '' };
    });
}

test.describe('WE-M1.4-P.4.2b-R2 native composition over Chrome DevTools Protocol', () => {
    test.beforeEach(async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium',
            'the composition pipeline is entered over Chrome DevTools Protocol, which Chromium alone provides');
        // A fresh page per case, so no composition state, caret or recorder survives from one syllable run to another,
        // and the developer panel open because these cases use the page's own Edit on control.
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-role="playground-root"]');
        await expect.poll(() => page.locator(ROOT_COUNT).first().textContent(), { timeout: 20_000 }).toBe('1');
        await openDeveloperTools(page);
    });

    // ---------------------------------------------------------------------- R2 case 1: the root cause, end to end
    test('a composition the browser wrote into the projection in place commits, and the next syllable composes', async ({ page, context }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);
        await armCompositionRecorder(page);

        const ime = await context.newCDPSession(page);

        // 한 typed as the candidate buffer h, ha, han and then committed. Chromium writes each update into the projected
        // *text* node in place, which is a `characterData` deviation of the projection this session owns and published.
        await composeSyllable(ime, page, ['h', 'ha', 'han'], SYL_HAN);

        const first = await compositionCounters(page);
        expect(first, JSON.stringify(first)).toMatchObject({
            compositionStarts: 1, compositionCommits: 1, dispatched: 1,
            compositionRefusals: 0, compositionCommitRecoveries: 0, compositionCancellations: 0,
            lastStatus: 'applied', lastCommand: 'insertText',
        });

        const events = await compositionEvents(page);
        let terminal = '';
        for (const event of events) {
            if (event.type === 'compositionend') terminal = event.data ?? '';
        }

        // The order a real browser sends, which the synthetic cases above could not reproduce: the composition opens with
        // one `compositionstart`, every composing input carries `isComposing: true` and `insertCompositionText`, the
        // terminal `compositionend` arrives *after* the terminal input pair, and there is no separate non-composing
        // `insertText` for the same text anywhere in the sequence.
        expect(events[0].type, JSON.stringify(events)).toBe('compositionstart');
        expect(events[events.length - 1].type, JSON.stringify(events)).toBe('compositionend');
        expect(terminal).toBe(SYL_HAN);
        for (const event of events.slice(1, -1)) {
            expect(['compositionupdate', 'beforeinput', 'input'], JSON.stringify(event)).toContain(event.type);
        }
        for (const event of events) {
            if (event.type === 'beforeinput' || event.type === 'input') {
                expect(event.inputType, JSON.stringify(event)).toBe('insertCompositionText');
                expect(event.composing, JSON.stringify(event)).toBe(true);
            }
        }

        // The committed text is in the canonical document, and the visible projection agrees with it.
        expect(await paragraphText(page)).toBe('a' + SYL_HAN + 'bc');
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('a' + SYL_HAN + 'bc');

        // The second syllable, with no pointer interaction and no settle in between: this is the handoff the product
        // owner's failure was about. Measured against the uncorrected build, the terminal event was refused
        // (`projection-mutation-detected [origin=composition held=1 snap=match proj=match kinds=0/0/0]`), the recovery
        // replaced the editing host, the syllable visibly disappeared, and this second composition produced no events at
        // all. Here it opens a composition of its own and commits.
        await composeSyllable(ime, page, ['g'], SYL_GUL);
        const second = await compositionCounters(page);
        expect(second, JSON.stringify(second)).toMatchObject({
            compositionStarts: 2, compositionCommits: 2, dispatched: 2,
            compositionRefusals: 0, compositionCommitRecoveries: 0,
        });
        expect(await paragraphText(page)).toBe('a' + SYL_HAN + SYL_GUL + 'bc');
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('a' + SYL_HAN + SYL_GUL + 'bc');

        const secondEvents = await compositionEvents(page);
        expect(secondEvents[0].type, JSON.stringify(secondEvents)).toBe('compositionstart');

        // No caret relocation and no requirement to reposition between compositions: the caret sits inside the projection
        // immediately after the second commit, collapsed, after the composed text.
        expect(await caretInProjection(page)).toEqual({
            collapsed: true, chars: 3, text: 'a' + SYL_HAN + SYL_GUL + 'bc',
        });
    });

    // ---------------------------------------------------------------------- R2 case 2: the §5.1 matrix, typed continuously
    test('the directive Korean matrix types continuously through the native composition pipeline', async ({ page, context }) => {
        await openDocument(page, emptyParagraphDocument());
        await enableEditing(page);
        // The empty paragraph projects an empty span, which is where the caret affordance gives a click a box; the aim
        // names that span rather than the block, as the inherited empty-paragraph case does.
        await clickCaret(page, [0, 0, 0], 0);
        await settle(page);
        await armCompositionRecorder(page);

        const ime = await context.newCDPSession(page);
        let expected = '';

        // Row 1: 한 followed by a real Space. The completed syllable has to survive the keystroke that follows it.
        await composeSyllable(ime, page, ['h'], SYL_HAN);
        const firstRow = await compositionCounters(page);
        expect(firstRow, JSON.stringify(firstRow)).toMatchObject({
            compositionStarts: 1, compositionCommits: 1, dispatched: 1,
            compositionRefusals: 0, compositionCommitRecoveries: 0,
        });
        await page.keyboard.press(' ');
        expected += SYL_HAN + ' ';
        expect(await paragraphText(page)).toBe(expected);

        // Row 2: 漢 - two syllables, the second one the case the product owner reported.
        await composeRun(ime, page, [SYL_HAN, SYL_GUL]);
        expected += SYL_HAN + SYL_GUL;
        expect(await paragraphText(page)).toBe(expected);

        // Row 3: 漢 - five syllables with no pause between any of them.
        await composeRun(ime, page, HELLO);
        expected += HELLO.join('');
        expect(await paragraphText(page)).toBe(expected);

        // Row 4: the acceptance sentence, typed continuously: three composed syllables, a real Space, then real Latin.
        await composeRun(ime, page, [SYL_HAN, SYL_GUL, SYL_I]);
        await page.keyboard.type(' becomes');
        expected += SYL_HAN + SYL_GUL + SYL_I + ' becomes';
        expect(await paragraphText(page)).toBe(expected);

        // Row 5: 漢 - four syllables, the last of which the product owner reported losing.
        await composeRun(ime, page, [SYL_DA, SYL_HAN, SYL_RE, SYL_NA]);
        expected += SYL_DA + SYL_HAN + SYL_RE + SYL_NA;
        expect(await paragraphText(page)).toBe(expected);

        // Row 6: the continuous-syllable drill - six syllables of the same series, back to back.
        await composeRun(ime, page, DRILL);
        expected += DRILL.join('');
        expect(await paragraphText(page)).toBe(expected);

        // Row 7: 漢 - three compositions whose committed text is identical. Directive §4 forbids suppressing a new input
        // merely because its text equals the previous committed text, so all three have to land.
        await composeRun(ime, page, [SYL_HAN, SYL_HAN, SYL_HAN]);
        expected += SYL_HAN + SYL_HAN + SYL_HAN;
        expect(await paragraphText(page)).toBe(expected);

        // Row 8: 漢 and Latin and digits in one run, caret never relocating.
        await composeRun(ime, page, [SYL_HAN, SYL_GUL, SYL_KA]);
        await page.keyboard.type(' English 123');
        expected += SYL_HAN + SYL_GUL + SYL_KA + ' English 123';
        expect(await paragraphText(page)).toBe(expected);

        const counters = await compositionCounters(page);
        expect(counters, JSON.stringify(counters)).toMatchObject({
            // One commit per syllable - 27 of them - and nothing refused, cancelled, suppressed or recovered anywhere in
            // the run. `dispatched` is every canonical transaction the run made, so it also counts the 21 ordinary
            // keystrokes typed between the compositions (the Space after row 1, ' becomes', ' English 123').
            compositionCommits: 27,
            dispatched: 27 + 21,
            compositionRefusals: 0, compositionCancellations: 0,
            compositionCommitRecoveries: 0, compositionEventsSuppressed: 0,
            lastStatus: 'applied',
        });

        // The visible projection and the canonical document still agree after 27 compositions and the ordinary keystrokes
        // interleaved with them.
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe(expected);
    });

    // ---------------------------------------------------------------------- R2 case 3: placement
    test('a native composition places at a caret inside text, at the end of text, and over a selection', async ({ page, context }) => {
        await openDocument(page, singleParagraph('abcdef'));
        await enableEditing(page);
        await armCompositionRecorder(page);
        const ime = await context.newCDPSession(page);

        // Middle of existing text: the caret is placed with a real pointer, as everywhere else in this file.
        await clickCaret(page, [0], 3);
        await settle(page);
        await composeSyllable(ime, page, ['h'], SYL_HAN);
        expect(await paragraphText(page)).toBe('abc' + SYL_HAN + 'def');
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('abc' + SYL_HAN + 'def');

        // End of existing text, aimed at the block rather than at one run, because the commit above segmented it. The
        // composed syllable is one code point, so the paragraph is seven characters long at this point.
        await clickCaret(page, [0], 7);
        await settle(page);
        await composeSyllable(ime, page, ['g'], SYL_GUL);
        expect(await paragraphText(page)).toBe('abc' + SYL_HAN + 'def' + SYL_GUL);

        // Over a noncollapsed selection: the commit is one replacement, never a deletion plus an insertion (contract C-05).
        await dragCaret(page, { path: [0], offset: 3 }, { path: [0], offset: 7 });
        await settle(page);
        expect((await nativeSelection(page)).text).toBe(SYL_HAN + 'def');
        await composeSyllable(ime, page, ['k'], SYL_I);
        const counters = await compositionCounters(page);
        expect(counters, JSON.stringify(counters)).toMatchObject({
            compositionStarts: 3, compositionCommits: 3, dispatched: 3,
            lastCommand: 'replaceSelection', compositionRefusals: 0, compositionCommitRecoveries: 0,
        });
        expect(await paragraphText(page)).toBe('abc' + SYL_I + SYL_GUL);
        expect(await page.locator(FLOW_ROOT).first().textContent()).toBe('abc' + SYL_I + SYL_GUL);
    });

    // ---------------------------------------------------------------------- R2 case 4: block kinds and a wrapped line
    test('a native composition commits in a heading, a list item and a wrapped visual line', async ({ page, context }) => {
        await openDocument(page, structureDocument());
        await enableEditing(page);
        await armCompositionRecorder(page);
        const ime = await context.newCDPSession(page);

        // Heading, paragraph and list item, each aimed at the text run its own block projects: the flow's first child is
        // the section, and the list item's paragraph sits inside its `li`.
        await clickCaret(page, [0, 0, 0, 0], 0);
        await settle(page);
        await composeSyllable(ime, page, ['h'], SYL_HAN);
        await clickCaret(page, [0, 1, 0, 0], 4);
        await settle(page);
        await composeSyllable(ime, page, ['g'], SYL_GUL);
        await clickCaret(page, [0, 2, 0, 0, 0], 4);
        await settle(page);
        await composeSyllable(ime, page, ['k'], SYL_I);

        const blocks = paragraphs(await exportedDocument(page));
        expect(blocks.map((block) => [block.id, block.type, block.text])).toEqual([
            ['h1', 'heading', SYL_HAN + 'Head'],
            ['p1', 'paragraph', 'Body' + SYL_GUL],
            ['l1', 'list', ''],
        ]);
        // The list item's paragraph is nested, so it is read from the exported structure rather than through the
        // paragraph helper, which only flattens top-level blocks.
        const list = (blocks[2] as unknown as { items: { blocks: { content: { text: string }[] }[] }[] }).items;
        expect(list[0].blocks[0].content.map((run) => run.text).join('')).toBe('Item' + SYL_I);

        const counters = await compositionCounters(page);
        expect(counters, JSON.stringify(counters)).toMatchObject({
            compositionStarts: 3, compositionCommits: 3, dispatched: 3,
            compositionRefusals: 0, compositionCommitRecoveries: 0,
        });

        // A wrapped visual line: a paragraph long enough to wrap below the fold, with the caret placed on a later line
        // the way a person would after scrolling. `clickCaret` re-reads the boundary in scrolled coordinates.
        const long = 'The quick brown fox keeps repeating until the paragraph has to wrap to more than one line, '.repeat(4);
        await openDocument(page, singleParagraph(long));
        await enableEditing(page);
        await clickCaret(page, [0], long.length - 4);
        await settle(page);
        await composeSyllable(ime, page, ['h'], SYL_HAN);
        expect(await paragraphText(page)).toBe(
            long.slice(0, long.length - 4) + SYL_HAN + long.slice(long.length - 4));
        expect((await compositionCounters(page)).compositionCommitRecoveries).toBe(0);
    });

    // ---------------------------------------------------------------------- R2 case 5: keys around a native composition
    test('Backspace, Escape and arrow keys behave around a native composition', async ({ page, context }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);
        await armCompositionRecorder(page);

        const ime = await context.newCDPSession(page);

        // A composition opened and left mid-buffer, then a real Backspace. The IME owns that key while a composition is
        // in flight: it shortens its own candidate buffer, and it must not reach the canonical document.
        await ime.send('Input.imeSetComposition', { text: 'ha', selectionStart: 2, selectionEnd: 2 });
        await page.keyboard.press('Backspace');
        let counters = await compositionCounters(page);
        expect(counters, JSON.stringify(counters)).toMatchObject({ dispatched: 0, compositionStarts: 1 });
        // The canonical document is untouched, while the projection still shows the browser's own composing text: that
        // divergence is the state R2's attribution had to survive, and it is asserted rather than assumed.
        expect(await paragraphText(page)).toBe('abc');
        expect(await page.locator(FLOW_ROOT).first().textContent()).not.toBe('abc');

        // Whatever the browser did with the key, ordinary editing has to resume: the composition is committed and lands.
        await composeSyllable(ime, page, ['han'], SYL_HAN);
        counters = await compositionCounters(page);
        expect(counters, JSON.stringify(counters)).toMatchObject({ compositionCommits: 1, dispatched: 1 });
        expect(await paragraphText(page)).toBe('a' + SYL_HAN + 'bc');

        // Backspace *after* a composition commit is an ordinary editor deletion, not an IME key. The commit left the caret
        // immediately after the composed syllable, so this is the syllable that goes away.
        await page.keyboard.press('Backspace');
        expect(await paragraphText(page)).toBe('abc');
        counters = await compositionCounters(page);
        expect(counters, JSON.stringify(counters)).toMatchObject({ dispatched: 2, compositionCommits: 1 });

        // A composition cancelled with a real Escape publishes nothing and, over a selection, does not consume it.
        await openDocument(page, singleParagraph('abcdef'));
        await enableEditing(page);
        await dragCaret(page, { path: [0], offset: 1 }, { path: [0], offset: 3 });
        await settle(page);
        await ime.send('Input.imeSetComposition', { text: 'ha', selectionStart: 2, selectionEnd: 2 });
        await page.keyboard.press('Escape');
        counters = await compositionCounters(page);
        expect(counters, JSON.stringify(counters)).toMatchObject({
            compositionCancellations: 1, compositionCommits: 1, dispatched: 2,
        });
        expect(await paragraphText(page)).toBe('abcdef');
        expect((await nativeSelection(page)).text).toBe('bc');

        // Arrow navigation after a composition moves the caret the composition left behind, and the next keystroke lands
        // where the arrow says it should.
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);
        await composeSyllable(ime, page, ['h'], SYL_HAN);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.type('Q');
        expect(await paragraphText(page)).toBe('aQ' + SYL_HAN + 'bc');
        const final = await compositionCounters(page);
        expect(final, JSON.stringify(final)).toMatchObject({
            compositionRefusals: 0, compositionCommitRecoveries: 0, lastStatus: 'applied',
        });
    });

    // ---------------------------------------------------------------------- R2 case 6: canonical persistence
    test('a composition commit survives save, reload and DJSON readback equivalence', async ({ page, context }) => {
        await openDocument(page, singleParagraph('abc'));
        await enableEditing(page);
        await clickCaret(page, [0, 0, 0, 0], 1);
        await settle(page);
        await armCompositionRecorder(page);

        const ime = await context.newCDPSession(page);
        await composeRun(ime, page, [SYL_HAN, SYL_GUL]);
        expect(await paragraphText(page)).toBe('a' + SYL_HAN + SYL_GUL + 'bc');

        // The document the page exports is what a save would hand over. Reading it back through the page's own open
        // control has to produce the same canonical bytes, with the composed text in the same place.
        const saved = JSON.stringify(await exportedDocument(page));
        await openDocument(page, saved);
        const reloaded = JSON.stringify(await exportedDocument(page));
        expect(reloaded).toBe(saved);
        expect(await paragraphText(page)).toBe('a' + SYL_HAN + SYL_GUL + 'bc');

        // And the reloaded document still edits: the composition pipeline is not left in a state that blocks ordinary
        // typing after a replacement document arrives.
        await clickCaret(page, [0], 0);
        await settle(page);
        await composeSyllable(ime, page, ['h'], SYL_HAN);
        expect(await paragraphText(page)).toBe(SYL_HAN + 'a' + SYL_HAN + SYL_GUL + 'bc');
        expect((await compositionCounters(page)).compositionCommitRecoveries).toBe(0);
    });
});
