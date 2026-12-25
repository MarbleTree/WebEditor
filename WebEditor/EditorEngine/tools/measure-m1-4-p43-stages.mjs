// WE-M1.4-P.4.3 (WP-P43-03): the seven-stage performance baseline.
//
// Directive §3 asks for the seven-stage measurement contract to be *executed*, not merely defined, and §5 asks for
// the methodology to be reproducible and its environment to be recorded. This tool is that execution: it drives the
// real served Playground in a real Chromium, runs a fixed matrix of document shapes against a fixed list of
// interactions, reads the seven-stage panel the developer reads, and prints and saves what it saw.
//
// What it deliberately does not do:
//
//   * It asserts nothing about duration. PF-4 in the Playground Verification Plan makes timing descriptive evidence
//     rather than a machine-dependent pass/fail signal, so a slow machine produces a slow report here, not a failure.
//     The only checks are structural: that a fixture loaded, that a command was accepted, that a panel came back.
//   * It does not fill in a stage the path never ran. The panel reports `measured: 0` with `notMeasured` naming the
//     interactions that skipped a stage, and this tool prints that as `not measured`. Navigation, selection, loading
//     and serialization dispatch no transaction, so their cells say so instead of showing zeros (F08's discipline).
//   * It does not claim any figure is user-visible latency. Every printed figure carries the panel's own disclaimer,
//     which the payload supplies, and the environment block states the clock resolution the figures came from.
//
// The host it measures against is owned exactly as the Playwright suite owns one: published artifacts, an isolated
// port, a refusal to borrow an occupied one, a digest proof of the served assets, and shutdown of only its own
// process tree (`tools/playground-host.mjs`, WP-P43-03).
//
// Usage: node tools/measure-m1-4-p43-stages.mjs
//   PLAYGROUND_BENCH_PORT      the port this run binds (default 5198)
//   PLAYGROUND_BENCH_WARMUP    discarded iterations per cell (default 3)
//   PLAYGROUND_BENCH_MEASURED  recorded iterations per cell (default 15)
//   PLAYGROUND_BENCH_OUT       where the machine-readable report is written
//   PLAYGROUND_BENCH_SHAPES    comma-separated shape ids, for a narrowed exploratory run; the recorded baseline uses
//                            every shape, and the report names the counts it actually used either way
import process from 'node:process';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { withPlaygroundHost } from './playground-host.mjs';

const engineRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const BENCH_PORT = Number(process.env.PLAYGROUND_BENCH_PORT ?? 5198);
const BENCH_URL = `http://127.0.0.1:${BENCH_PORT}`;
const WARMUP = Number(process.env.PLAYGROUND_BENCH_WARMUP ?? 3);
const MEASURED = Number(process.env.PLAYGROUND_BENCH_MEASURED ?? 15);
const OUT = process.env.PLAYGROUND_BENCH_OUT ?? join(engineRoot, 'bench', 'p43-stages.json');

const REPORT = '[data-role="playground-report"]';

// --------------------------------------------------------------------- fixtures

// A fixed word list and a fixed step: the same shape is produced on every run and every machine, which is what makes
// the fixtures reproducible rather than "about 5 000 characters" in prose only.
const WORDS = ['the', 'quick', 'brown', 'fox', 'jumps', 'over', 'lazy', 'dog', 'while', 'editors',
    'measure', 'stages', 'restore', 'selections', 'and', 'projections', 'across', 'documents', 'safely', 'now'];

function wordAt(index) {
    return WORDS[(index * 7 + 3) % WORDS.length];
}

/**
 * One canonical DJSON document, built to a target size and block count.
 *
 * @param targetChars Approximate character count of the document's text.
 * @param blockCount Paragraph count; 1 gives the long-paragraph shape the directive asks for alongside the multi-block
 *     one. The two shapes are not interchangeable for this layer: a single long paragraph exercises visual-line mapping
 *     and a wide projection index, while many blocks exercise block-level projection and multi-block selection.
 * @param markedRuns Every eighth paragraph carries a bold run and an italic run, so the fixture has the formatting
 *     complexity the directive asks to be recorded rather than being plain text throughout.
 */
function buildDocument(targetChars, blockCount) {
    const perBlock = Math.max(12, Math.floor(targetChars / blockCount));
    const blocks = [];
    let textChars = 0;
    for (let index = 0; index < blockCount; index += 1) {
        const words = [];
        let length = 0;
        let word = 0;
        while (length < perBlock) {
            const next = wordAt(index * 31 + word);
            words.push(next);
            length += next.length + 1;
            word += 1;
        }
        const content = [];
        if (index % 8 === 0 && words.length > 4) {
            // A marked run is a separate content item carrying `marks` (canonical DJSON v2), not an attribute of the
            // paragraph: this is the shape the accepted fixtures publish and the engine's writer round-trips.
            content.push({ text: words.slice(0, 2).join(' ') + ' ' });
            content.push({ text: words.slice(2, 4).join(' '), marks: ['bold'] });
            content.push({ text: ' ' + words.slice(4, 6).join(' '), marks: ['italic'] });
            content.push({ text: ' ' + words.slice(6).join(' ') });
        } else {
            content.push({ text: words.join(' ') });
        }
        for (const item of content) textChars += item.text.length;
        blocks.push({ id: 'p' + (index + 1), type: 'paragraph', content });
    }
    return {
        document: {
            schema: 'djson',
            version: 2,
            minor: 0,
            layoutMode: 'flow',
            features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks }],
        },
        textChars,
    };
}

/** The shapes the directive's §4 list names, in both of its structural variants. */
const SHAPES = [
    { id: 'small-multi', chars: 500, blocks: 8 },
    { id: 'medium-multi', chars: 5_000, blocks: 40 },
    { id: 'medium-long', chars: 5_000, blocks: 1 },
    { id: 'large-multi', chars: 20_000, blocks: 120 },
    { id: 'large-long', chars: 20_000, blocks: 1 },
    { id: 'extended-multi', chars: 100_000, blocks: 400 },
    { id: 'extended-long', chars: 100_000, blocks: 1 },
];

// ------------------------------------------------------------------ page driving

async function reportText(page) {
    return (await page.locator(REPORT).first().textContent()) ?? '';
}

/**
 * Press one of the page's controls and read the envelope it publishes.
 *
 * The wait is for the report cell to *change*, which is what makes the envelope read belong to this press rather than
 * to the previous one. The page publishes only its most recent report, so two identical payloads are
 * indistinguishable — the Playwright suite documents the same limitation — which is why a control that can publish
 * the same payload twice (reopening the same document) is pressed through `pressAndSettle` below instead.
 *
 * Pressed programmatically rather than with a pointer, exactly as the Playwright suite presses its command controls:
 * a real click would move Chromium's caret into the button. The formatting control's caret is established by real
 * shift-navigation first, so the command still dispatches against a selection the layer owns.
 */
async function clickCommand(page, command, argument, kind, tolerant = false) {
    const selector = argument === undefined
        ? `[data-command="${command}"]`
        : `[data-command="${command}"][data-argument="${argument}"]`;
    const before = await reportText(page);
    await page.evaluate((target) => {
        const button = document.querySelector(target);
        if (button === null) throw new Error(`no ${target} control on the page`);
        button.click();
    }, selector);
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
        const text = await reportText(page);
        if (text !== before && text !== '') {
            const parsed = JSON.parse(text);
            if (parsed.kind === kind) return parsed;
            // A palette envelope or another report can land between the press and the response; the Playwright
            // suite skips the same reports, and this run keeps waiting rather than reading the wrong envelope.
        }
        await new Promise((done) => setTimeout(done, 25));
    }
    // A control pressed twice with the same result publishes the same payload twice, and the page keeps only its most
    // recent report, so there is nothing to wait for. `tolerant` callers accept the unchanged cell in that case: the
    // envelope sitting in it *is* the envelope this press produced, and the stage samples this run reads come from
    // the session's collector rather than from the cell, so a repeated command is still counted.
    const unchanged = await reportText(page);
    if (tolerant) {
        try {
            const parsed = JSON.parse(unchanged);
            if (parsed.kind === kind) return parsed;
        } catch {
            // Not JSON yet: fall through to the failure below.
        }
    }
    throw new Error(`the page published no ${kind} envelope after the ${command} control`);
}

/**
 * Press a control whose payload may repeat, and settle on an observation of the page instead of on its report cell.
 *
 * Reopening the same document publishes the same outcome envelope twice, and the page keeps only its most recent
 * report, so there is nothing in the cell to wait for. The page's own status strip is observed instead: a document
 * load moves the projection generation, which is the page saying the load completed.
 */
async function statusValue(page, field) {
    return await page.evaluate((wanted) => {
        const cell = document.querySelector(`[data-role="playground-status-compact-value"][data-field="${wanted}"]`);
        return cell === null ? null : cell.textContent;
    }, field);
}

async function reloadThroughPageControl(page) {
    const before = await statusValue(page, 'projectionGeneration');
    await page.evaluate(() => {
        const button = document.querySelector('[data-command="openSupplied"]');
        if (button === null) throw new Error('no openSupplied control on the page');
        button.click();
    });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
        const now = await statusValue(page, 'projectionGeneration');
        if (now !== null && now !== before) return true;
        await new Promise((done) => setTimeout(done, 25));
    }
    throw new Error('the page did not reload the supplied document');
}

/**
 * Put a caret at a chosen point in the projection, with a real pointer.
 *
 * A Range over the unit at the boundary gives that unit's box, and one pixel inside its leading edge is unambiguously
 * before it; a zero-area box fails the run rather than falling back to a synthetic selection assignment. Same technique
 * the Playwright suite uses, so the caret this benchmark measures is the caret a person would have.
 */
async function caretPoint(page, offset) {
    const point = await page.evaluate((wanted) => {
        const root = document.querySelector('#we-playground-stage div.we-flow');
        if (root === null) return null;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        let remaining = wanted;
        while (node !== null && remaining >= node.data.length) {
            remaining -= node.data.length;
            node = walker.nextNode();
        }
        if (node === null) return null;
        const range = document.createRange();
        range.setStart(node, remaining);
        range.setEnd(node, Math.min(remaining + 1, node.data.length));
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return null;
        return { x: rect.left + 1, y: rect.top + rect.height / 2 };
    }, offset);
    if (point === null) throw new Error(`no caret point at offset ${offset}`);
    await page.mouse.click(point.x, point.y);
}

/** A selection over `count` graphemes, established the way a person makes one: Shift plus the navigation keys. */
async function selectForward(page, offset, count) {
    await caretPoint(page, offset);
    await page.keyboard.down('Shift');
    for (let step = 0; step < count; step += 1) {
        await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.up('Shift');
}

/**
 * A plain-text paste, dispatched as the browser's own clipboard event.
 *
 * The event is real (`ClipboardEvent` with a `DataTransfer`), which is the only way a clipboard payload can reach the
 * layer at all; the Playwright suite dispatches it the same way for the cases the OS clipboard cannot be made to hold.
 */
async function pasteText(page, text) {
    await page.evaluate((value) => {
        const transfer = new DataTransfer();
        transfer.setData('text/plain', value);
        document.dispatchEvent(new ClipboardEvent('paste', {
            clipboardData: transfer,
            bubbles: true,
            cancelable: true,
        }));
    }, text);
}

// ------------------------------------------------------------------- the matrix

/**
 * One measured interaction.
 *
 * @param prepare Puts the page into the state the interaction needs (a caret, a selection, a marked run). Runs once
 *     per cell, outside both the warm-up and the measured iterations.
 * @param run One repetition of the interaction.
 * @param transaction Whether this interaction dispatches a canonical transaction at all. Navigation, selection,
 *     loading and serialization do not, so their cells report the stage rows as never measured; the wall figure beside
 *     them is the only thing that can be observed for them, and it includes the automation round trip.
 */
const OPERATIONS = [
    { id: 'insertText', label: 'Text insertion at a caret', transaction: true,
        prepare: async (page) => { await caretPoint(page, 40); },
        run: async (page) => { await page.keyboard.type('x'); } },
    { id: 'backspace', label: 'Backspace deletion', transaction: true,
        prepare: async (page) => { await caretPoint(page, 60); },
        run: async (page) => { await page.keyboard.press('Backspace'); } },
    { id: 'deleteForward', label: 'Forward deletion', transaction: true,
        prepare: async (page) => { await caretPoint(page, 20); },
        run: async (page) => { await page.keyboard.press('Delete'); } },
    { id: 'splitParagraph', label: 'Paragraph split', transaction: true,
        prepare: async (page) => { await caretPoint(page, 60); },
        run: async (page) => { await page.keyboard.press('Enter'); } },
    // A merge is only reachable from a paragraph start, so each repetition re-creates the boundary it then removes.
    // The cell is labelled for what it measures: the pair, not the merge alone.
    { id: 'splitMergePair', label: 'Paragraph split and merge (paired)', transaction: true,
        prepare: async (page) => { await caretPoint(page, 60); },
        run: async (page) => {
            await page.keyboard.press('Enter');
            await page.keyboard.press('Backspace');
        } },
    { id: 'formatBold', label: 'Inline formatting (bold over a selection)', transaction: true,
        prepare: async (page) => { await selectForward(page, 10, 8); },
        run: async (page) => {
            await selectForward(page, 10, 8);
            await clickCommand(page, 'format', 'bold', 'format', true);
        } },
    // "Paragraph formatting" in the directive's §4 list maps to the paragraph-level operations this milestone owns:
    // split, merge and clear-formatting. Paragraph *alignment* authoring is not implemented (deferred to M2), and the
    // report says so rather than measuring something else and calling it alignment.
    { id: 'clearFormat', label: 'Clear formatting over a multi-run selection', transaction: true,
        prepare: async (page) => { await selectForward(page, 10, 8); },
        run: async (page) => {
            await selectForward(page, 10, 8);
            await clickCommand(page, 'clearFormat', undefined, 'format', true);
        } },
    { id: 'navigateHorizontal', label: 'Horizontal navigation (one grapheme)', transaction: false,
        prepare: async (page) => { await caretPoint(page, 0); },
        run: async (page) => { await page.keyboard.press('ArrowRight'); } },
    { id: 'navigateVertical', label: 'Vertical navigation (one visual line)', transaction: false,
        prepare: async (page) => { await caretPoint(page, 0); },
        run: async (page) => { await page.keyboard.press('ArrowDown'); } },
    { id: 'selectMultiBlock', label: 'Multi-block selection by Shift+navigation', transaction: false,
        prepare: async (page) => { await caretPoint(page, 0); },
        run: async (page) => {
            await page.keyboard.down('Shift');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowDown');
            await page.keyboard.up('Shift');
        } },
    { id: 'pastePlainText', label: 'Plain-text paste, each preceded by a separating keystroke', transaction: true,
        prepare: async (page) => { await caretPoint(page, 30); },
        // The session keeps one intent slot, and a clipboard dispatch whose gesture and generation pair match the
        // slot it just wrote is suppressed as the same browser gesture arriving twice (an accepted P.3 contract,
        // directive §8.3). Repeating the identical gesture at an unchanged pair is therefore not a second measurement
        // of the same work. A keystroke between pastes makes each repetition a distinct pair. The consequence is
        // stated in the label rather than hidden: this cell's window contains the separating keystroke as well as
        // the paste, so its figures describe the pair, and the panel's own count says how many transactions the
        // window actually held.
        run: async (page) => {
            await page.keyboard.type('x');
            await pasteText(page, 'pasted');
        } },
    { id: 'loadDocument', label: 'Document loading through the page control', transaction: false,
        prepare: async () => {},
        run: async (page) => { await reloadThroughPageControl(page); } },
    { id: 'serializeDocument', label: 'Canonical serialization through the page control', transaction: false,
        prepare: async () => {},
        run: async (page) => { await clickCommand(page, 'export', undefined, 'export'); } },
];

/** Median, 95th percentile and maximum over the recorded samples, by nearest rank (the same rule the collector uses). */
function describe(samples) {
    const sorted = [...samples].sort((a, b) => a - b);
    const rank = (percentile) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1))];
    return {
        count: sorted.length,
        median: rank(50),
        p95: rank(95),
        max: sorted[sorted.length - 1],
        min: sorted[0],
    };
}

/**
 * Measure one (shape, operation) cell.
 *
 * The document is re-opened through the page's own control before every cell, so each cell starts from the fixture
 * rather than from whatever the previous cell did to it. The warm-up iterations run first and are then dropped by the
 * page's window control, which is what keeps them out of the recorded figures (PF-1) without reloading the page.
 */
async function measureCell(page, operation) {
    // Each cell starts from the fixture again, through the page's own open control, so one cell's edits cannot leak
    // into the next cell's figures. A fixture this layer will not load, or a state this cell cannot establish, is
    // reported as skipped with what the page actually shows beside it — never measured as zero and never fatal to the
    // run, because the point of the matrix is to record what the layer does.
    try {
        await reloadThroughPageControl(page);
        await operation.prepare(page);
    } catch (failure) {
        const observed = await page.evaluate(() => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            return root === null ? 'the page published no projection root'
                : `${(root.textContent ?? '').length} character(s) projected`;
        });
        const diagnostics = await clickCommand(page, 'diagnostics', undefined, 'diagnostics', true).catch(() => null);
        const records = diagnostics?.diagnostics ?? [];
        const last = records.length === 0 ? null : records[records.length - 1];
        return {
            skipped: `${failure.message}; ${observed}`
                + (last === null ? '' : `; the page's last diagnostic: ${last.kind} ${last.code ?? ''} ${String(last.detail ?? '').slice(0, 160)}`),
        };
    }

    for (let attempt = 0; attempt < WARMUP; attempt += 1) {
        await operation.run(page);
    }

    // PF-1: the warm-up is discarded from the recorded figures. The window control empties the samples, so the
    // aggregates below come from the measured iterations only.
    if (process.env.PLAYGROUND_BENCH_DEBUG) {
        await clickCommand(page, 'diagnostics', undefined, 'diagnostics', true);
        const probe = await clickCommand(page, 'performance', undefined, 'performance', true);
        console.log(`      [debug] ${operation.id}: after warm-up total ${probe.performance.total}, `
            + `retained ${probe.performance.retained}, P-3 measured ${probe.performance.stages[2].measured}`);
    }
    const cleared = await clickCommand(page, 'performance-clear', undefined, 'performance-clear');
    if (cleared.performanceClear?.ok !== true) {
        throw new Error(`the window control refused: ${JSON.stringify(cleared).slice(0, 200)}`);
    }

    const wall = [];
    for (let attempt = 0; attempt < MEASURED; attempt += 1) {
        const started = Date.now();
        await operation.run(page);
        wall.push(Date.now() - started);
    }

    // The diagnostics read comes first for a reason: it puts a payload that differs from the previous cell's report
    // into the page's report cell, so the panel read below cannot be satisfied by a stale envelope left over from
    // the cell before. The records are also the page's own account of any refusal this cell made.
    const diagnostics = await clickCommand(page, 'diagnostics', undefined, 'diagnostics', true);
    const records = diagnostics.diagnostics ?? [];
    const published = await clickCommand(page, 'performance', undefined, 'performance');
    const cell = { panel: published.performance, wall: describe(wall) };
    // A transaction cell that recorded nothing is reported with the page's own reason beside it, rather than being
    // left as a row of zeros the reader has to explain. The diagnostics panel is the layer's own account of the
    // refusal, not a guess made here.
    if (operation.transaction && published.performance.total === 0) {
        cell.refusal = records.length === 0 ? 'no diagnostic record' : records[records.length - 1];
    }
    return cell;
}

// ----------------------------------------------------------------------- reporting

function formatRow(shape, operation, cell) {
    if (cell.skipped) return `  ${shape.id.padEnd(16)} ${operation.id.padEnd(18)} SKIPPED — ${cell.skipped}`;
    const panel = cell.panel;
    const lines = [
        `  ${shape.id.padEnd(16)} ${operation.id.padEnd(18)} interactions ${panel.total} `
        + `(retained ${panel.retained}, dropped ${panel.dropped}, basis ${panel.basis})`,
    ];
    for (const row of panel.stages) {
        lines.push(row.measured === 0
            ? `      ${row.stage} ${row.label}: not measured (${row.notMeasured} interaction(s) never reached it)`
            : `      ${row.stage} ${row.label}: median ${row.medianMs.toFixed(3)} ms, p95 ${row.p95Ms.toFixed(3)} ms, `
                + `max ${row.maxMs.toFixed(3)} ms over ${row.measured} measurement(s)`);
    }
    lines.push(`      wall per iteration (includes the automation round trip, not a stage): median ${cell.wall.median} ms, `
        + `p95 ${cell.wall.p95} ms, max ${cell.wall.max} ms`);
    if (cell.refusal) {
        lines.push('      the page\'s own diagnostic for this cell: '
            + `${cell.refusal.kind ?? ''} ${cell.refusal.code ?? ''} ${String(cell.refusal.detail ?? '').slice(0, 120)}`);
    }
    return lines.join('\n');
}

async function main(pageUrl) {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const userAgent = await page.evaluate(() => navigator.userAgent);

    const environment = {
        ranAt: new Date().toISOString(),
        userAgent,
        browserVersion: browser.version(),
        platform: `${os.platform()} ${os.release()} ${os.arch()}`,
        node: process.version,
        warmupIterations: WARMUP,
        measuredIterations: MEASURED,
        pageUrl,
    };

    console.log(`\nWE-M1.4-P.4.3 stage baseline\n`);
    console.log(`  environment: ${environment.platform}, ${userAgent}, node ${process.version}`);
    console.log(`  warm-up ${WARMUP} + measured ${MEASURED} iterations per cell; the warm-up is dropped by the page's`
        + ' window control before the recorded figures (PF-1).');
    console.log('  figures are stage durations inside the browser layer. They exclude browser paint, compositing and');
    console.log('  network, and exclude the host round trip around a command. Neither P-3 nor P-7 is user-visible latency.\n');

    const results = [];
    const selected = process.env.PLAYGROUND_BENCH_SHAPES
        ? SHAPES.filter((shape) => process.env.PLAYGROUND_BENCH_SHAPES.split(',').includes(shape.id))
        : SHAPES;
    if (selected.length === 0) {
        throw new Error(`PLAYGROUND_BENCH_SHAPES selected no shape; known ids are ${SHAPES.map((shape) => shape.id).join(', ')}`);
    }
    for (const shape of selected) {
        const built = buildDocument(shape.chars, shape.blocks);
        const text = JSON.stringify(built.document);
        await page.goto(pageUrl);
        // The developer panel is closed by default (P.4.1), so the benchmark opens it the way a developer does.
        await page.locator('[data-role="playground-devtools-toggle"]').first().click();
        await page.evaluate((value) => {
            const control = document.querySelector('#we-playground-open');
            if (control === null) throw new Error('no open control');
            control.value = value;
        }, text);

        const shapeResult = {
            ...shape,
            serializedChars: text.length,
            serializedBytes: Buffer.byteLength(text),
            textChars: built.textChars,
            markedParagraphs: Math.ceil(shape.blocks / 8),
            cells: [],
        };
        console.log(`\n${shape.id}: ${shape.blocks} block(s), ~${shape.chars} target characters, `
            + `${shapeResult.markedParagraphs} paragraph(s) carrying bold and italic runs`);

        for (const operation of OPERATIONS) {
            const cell = await measureCell(page, operation);
            const record = { shape: shape.id, operation: operation.id, label: operation.label, ...cell };
            shapeResult.cells.push(record);
            console.log(formatRow(shape, operation, cell));
        }
        results.push(shapeResult);
    }

    const panelSample = results[0].cells.find((cell) => cell.panel !== undefined)?.panel;
    console.log('\nThe disclaimer below is part of the published payload, not a caption added here:\n');
    console.log('  ' + (panelSample?.excludes ?? 'the panel published no disclaimer'));

    await browser.close();

    const report = { ...environment, artifactDigests: await digests(), shapes: results };
    await mkdir(dirname(OUT), { recursive: true });
    await writeFile(OUT, JSON.stringify(report, null, 2));
    console.log(`\nreport written to ${OUT}`);
    return 0;
}

/** The digests of the artifacts this run measured against, so the report names the bytes it describes. */
async function digests() {
    const found = [];
    for (const asset of ['js/engine/index.mjs', 'js/browser/index.mjs', 'js/playground/index.mjs']) {
        const path = join(engineRoot, '..', '..', 'WebEditor', 'wwwroot', ...asset.split('/'));
        const bytes = await readFile(path);
        found.push({ asset, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
    return found;
}

process.exitCode = await withPlaygroundHost({
    port: BENCH_PORT,
    url: BENCH_URL,
    label: 'p43-bench',
}, main);
