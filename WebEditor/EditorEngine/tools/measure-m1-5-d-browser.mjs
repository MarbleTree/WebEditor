// WE-M1.5-D (WP4, WP5, WP6): the browser half of the D measurement — a live Chromium session against the served
// Playground, measuring what the page actually presents.
//
// This is the counterpart of `measure-m1-5-d-workloads.mjs`, and the two are deliberately apart. The engine tool measures
// the canonical engine's work and the history layer's work in a Node process; this tool measures the same workloads as
// they reach a person: document loading through the page's own open control, typing into the projection, the toolbar
// round trips, and restoration through the page's Undo and Redo controls. A figure here is a wall-clock duration that
// includes the Blazor round trip, the engine, the browser layer's projection and the DOM update. It is never read as an
// engine cost, and no engine row is read as a projection cost: where the instrumentation cannot split the two, the row
// says so beside the figure rather than pretending the split exists.
//
// The five workloads come from the shared fixture module, the same five the engine tool measures, and both tools record
// the fixture digest beside their figures so the two evidence files can be seen to describe the same bytes.
//
// Methodology, stated so the rows can be read honestly:
//   * Timings are wall-clock `performance.now()` deltas in the Node process driving the browser. They are evidence,
//     never thresholds: no row is compared against a duration and nothing here fails because a measurement was slow
//     (PF-4, F08). No machine-dependent performance threshold is introduced, in this tool or in CI.
//   * Percentiles use the accepted nearest-rank convention, `ceil(p / 100 * n)`; the sample count is printed beside
//     every distribution so a reader can discount a thin one.
//   * A stage whose predicate never reached its observable end within the guard is reported as such, and the duration
//     it consumed is still recorded. A stage that was never attempted is `not measured`, never zero.
//   * The predicate for a stage is an observable property of the served page — the projection's own text, the number of
//     paragraph elements in the projection, or the envelope the page published — never a counter kept by the host.
//   * Commands are dispatched programmatically for the same reason the accepted Playwright suite does it: a real pointer
//     on a toolbar button moves Chromium's caret into that button, and the typing stages need the caret in the
//     projection. The Undo and Redo controls are pressed with a real pointer, because a person's press is part of what
//     those stages claim.
//   * Heap figures are reported only if Chromium exposes them (`performance.memory`). They are coarse and quantized
//     where present, and where absent the row says `not measured`. The history layer's retained payload and node
//     accounting is a separate figure and is never presented as process or browser heap.
//   * The group walk stops just past the point where the first reviewed allowance must bind for that workload, derived
//     from the workload's own node count and recorded beside the row. Walking further would measure a branch the reviewed
//     budget has already retired, and for the 4 000-run shape that costs minutes per group for no evidence.
//   * The allowances are the reviewed ones and this run never changes them. They are read back into the evidence so the
//     figures below are visibly bounded by the reviewed numbers.
//
// Reproduction (the host lifecycle rules are the accepted TD-71 ones, taken from `playground-host.mjs`: this run publishes
// the artifacts it built, binds a port it owns, refuses an occupied port rather than borrowing or terminating another
// host, proves each served asset against the artifact on disk, and stops only the process tree it started):
//
//   npm run build
//   node tools/measure-m1-5-d-browser.mjs
//
//   PLAYGROUND_M15D_PORT      the port this run binds (default 5199; 5197 is the Playwright suite's, 5198 the P.4.3 bench's)
//   PLAYGROUND_HOST_ASSEMBLY  an already-compiled assembly to run instead of `dotnet run` (TD-71 escape hatch)
//   M15D_BROWSER_WARMUP / M15D_BROWSER_MEASURED  the sample counts
//   M15D_BROWSER_GROUPS       the group-walk cap (default 55, past the 50-group allowance; each step closes its own
//                             undo group with a caret navigation, and the walk stops earlier once the node allowance
//                             is approached, as the retention scenario records)
//   M15D_BROWSER_D_OUT        redirects the JSON
//
// The evidence goes to verification/WE-M1.5-D/browser.json with the matching .md rendering beside it, outside WebEditor/
// so the project compilation and production-isolation boundaries are untouched.
import { chromium } from 'playwright';
import { withPlaygroundHost } from './playground-host.mjs';

import { request } from 'node:http';
import * as os from 'node:os';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const { WORKLOADS, describeFixture } = await import('./m1-5-d-fixtures.mjs');

const BENCH_PORT = Number(process.env.PLAYGROUND_M15D_PORT ?? 5199);
const BENCH_URL = 'http://127.0.0.1:' + BENCH_PORT;

const WARMUP = Number(process.env.M15D_BROWSER_WARMUP ?? 3);
const SAMPLES = Number(process.env.M15D_BROWSER_MEASURED ?? 25);
const GROUPS = Number(process.env.M15D_BROWSER_GROUPS ?? 55);
const ONLY = process.env.M15D_BROWSER_ONLY === undefined
    ? null
    : process.env.M15D_BROWSER_ONLY.split(',').map((value) => value.trim());
const GUARD_MS = 30_000;

const REPORT = '[data-role="playground-report"]';
const STAGE = '#we-playground-stage div.we-flow';
const UNDO_BUTTON = '[data-role="playground-history"][data-command="undo"]';
const REDO_BUTTON = '[data-role="playground-history"][data-command="redo"]';

const ALLOWANCES = {
    defaults: { maxHistoryUndoGroups: 50, maxHistoryRetainedNodes: 32_768, maxHistoryRetainedPayloadBytes: 8 * 1024 * 1024 },
    ceilings: { maxHistoryUndoGroups: 200, maxHistoryRetainedNodes: 131_072, maxHistoryRetainedPayloadBytes: 32 * 1024 * 1024 },
};

const SERVED_ASSETS = ['js/engine/index.mjs', 'js/browser/index.mjs', 'js/playground/index.mjs'];

function get(url) {
    return new Promise((done) => {
        const req = request(url);
        req.on('error', () => done({ status: 0, body: '' }));
        req.on('response', (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk.toString()));
            res.on('end', () => done({ status: res.statusCode, body: chunks.join('') }));
        });
        req.method = 'GET';
        req.setTimeout(10_000, () => {
            req.destroy();
            done({ status: 0, body: '' });
        });
        req.end();
    });
}

// --------------------------------------------------------------------- the recording

const RECORDS = [];
let CURRENT = null;

function scenario(name) {
    CURRENT = { name, rows: [] };
    RECORDS.push(CURRENT);
    console.log('  ' + name);
}

function row(label, value) {
    console.log('    ' + label.padEnd(30) + ' | ' + value);
    CURRENT.rows.push({ label, value });
}

function percentile(sorted, p) {
    // The accepted nearest-rank convention: the sample at ceil(p / 100 * n), 1-based.
    const rank = Math.ceil((p / 100) * sorted.length);
    return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

function aggregate(samples) {
    if (samples.length === 0) {
        return null;
    }
    const sorted = [...samples].sort((first, second) => first - second);
    let sum = 0;
    for (const value of sorted) sum += value;
    return {
        samples: sorted.length,
        minMs: sorted[0],
        medianMs: percentile(sorted, 50),
        p95Ms: percentile(sorted, 95),
        maxMs: sorted[sorted.length - 1],
        sumMs: sum,
    };
}

function describeTiming(value) {
    if (value === null) {
        return 'not measured';
    }
    return value.samples + ' samples | median ' + value.medianMs.toFixed(2)
        + ' ms | p95 ' + value.p95Ms.toFixed(2)
        + ' ms | min ' + value.minMs.toFixed(2)
        + ' ms | max ' + value.maxMs.toFixed(2)
        + ' ms (evidence only, no threshold)';
}

function describeCell(cell) {
    let label = describeTiming(cell.value);
    if (cell.missed > 0) {
        label += ' | ' + cell.missed + ' sample(s) did not reach the observable end within '
            + Math.round(GUARD_MS / 1000) + ' s';
    }
    return label;
}

function withinAllowances(state) {
    return Number(state.undoGroups) <= ALLOWANCES.defaults.maxHistoryUndoGroups
        && Number(state.redoGroups) <= ALLOWANCES.defaults.maxHistoryUndoGroups
        && Number(state.retainedNodes) <= ALLOWANCES.defaults.maxHistoryRetainedNodes
        && Number(state.retainedPayloadBytes) <= ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes;
}

/**
 * Time a stage up to the point the served page shows the result.
 *
 * The span starts before the gesture and ends when the page's own observable state answers for it, which is what makes
 * the figure an end-to-end presentation cost rather than a stage cost inside one layer.
 */
async function timedUntil(page, action, until, warmup, count) {
    for (let index = 0; index < warmup; index += 1) {
        await action();
        await until();
    }
    const samples = [];
    let missed = 0;
    for (let index = 0; index < count; index += 1) {
        const startedAt = performance.now();
        await action();
        let reached = false;
        for (;;) {
            if (await until()) {
                reached = true;
                break;
            }
            if (performance.now() - startedAt > GUARD_MS) break;
            await new Promise((done) => setTimeout(done, 20));
        }
        samples.push(performance.now() - startedAt);
        if (!reached) missed += 1;
    }
    return { value: aggregate(samples), missed: missed };
}

// --------------------------------------------------------------------- driving the page

async function reportText(page) {
    return (await page.locator(REPORT).first().textContent()) ?? '';
}

/**
 * Count the report rewrites the page has made since this run armed its observer.
 *
 * The kind alone cannot order two consecutive commands that both publish the same kind. The retention walk reads the
 * history state after every group, and the previous group's envelope is still sitting in the report when the next press
 * is dispatched, so a kind-only wait would answer from that stale envelope and the walk would publish retention figures
 * one group behind the edit it believes it measured. The observer belongs to this tool, not to the product: nothing in
 * the Playground counts its own report writes, and the counter is one number rather than a log of envelopes, so it cannot
 * itself become the history buffer AD-P07 forbids.
 *
 * The body is observed rather than the report element because a Blazor fragment update can replace that element outright;
 * a record counts when its target is the live report element, a node inside it, or a node that now contains it.
 */
async function armReport(page) {
    await page.evaluate((selector) => {
        if (document.querySelector(selector) === null) throw new Error('no report element to observe');
        globalThis.__weEnvelopes = 0;
        globalThis.__weObserver = new MutationObserver((records) => {
            const report = document.querySelector(selector);
            if (report === null) return;
            for (const record of records) {
                const node = record.target;
                if (node === report || report.contains(node) || node.contains(report)) {
                    globalThis.__weEnvelopes += 1;
                    break;
                }
            }
        });
        globalThis.__weObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
    }, REPORT);
}

async function envelopeCount(page) {
    return page.evaluate(() => globalThis.__weEnvelopes ?? 0);
}

/**
 * Wait for the page to publish an envelope of the kind the control produces.
 *
 * The kind is part of the wait because the panel publishes `palette` envelopes of its own while it builds its colour and
 * hyperlink selects, and one of those is never a response to a control. Where the caller passes `previous`, the wait also
 * requires the report to hold something other than the bytes that were already there, which is what makes a same-kind
 * command sequence read its own answer rather than the previous one's. A caller that passes nothing is stating that the
 * command before it could not have published this kind, which is true of every single-shot stage below. The write count
 * is quoted in the failure text because it separates "the page never answered" from "the page answered with the same
 * bytes as before", which is the accepted reading of a report written as one string.
 */
async function awaitKind(page, kind, previous) {
    const deadline = performance.now() + GUARD_MS;
    for (;;) {
        const text = await reportText(page);
        try {
            if (JSON.parse(text).kind === kind && (previous === undefined || text !== previous)) return text;
        } catch {
            // The report may hold a partial write at the instant it is read; the next poll sees the settled one.
        }
        if (performance.now() > deadline) {
            throw new Error('the page did not publish a "' + kind + '" envelope within '
                + Math.round(GUARD_MS / 1000) + ' s (' + await envelopeCount(page)
                + ' report writes so far' + (previous === undefined ? '' : ', the last one byte-identical')
                + '); last report: ' + text.slice(0, 200));
        }
        await new Promise((done) => setTimeout(done, 20));
    }
}

async function clickCommand(page, command, kind, argument, after) {
    const selector = argument === undefined
        ? `[data-command="${command}"]`
        : `[data-command="${command}"][data-argument="${argument}"]`;
    await page.evaluate((target) => {
        const button = document.querySelector(target);
        if (button === null) throw new Error('no ' + target + ' command button');
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }, selector);
    return JSON.parse(await awaitKind(page, kind, after));
}

async function historyState(page, after) {
    const envelope = await clickCommand(page, 'history-state', 'history-state', undefined, after);
    return envelope.historyState;
}

/** The history-state envelope sitting in the report, if that is what the page last published. */
async function stateInReport(page) {
    const text = await reportText(page);
    try {
        const envelope = JSON.parse(text);
        return envelope.kind === 'history-state' ? envelope.historyState : null;
    } catch {
        return null;
    }
}

async function openDocument(page, source) {
    await page.evaluate((value) => {
        const control = document.querySelector('#we-playground-open');
        if (control === null) throw new Error('no open control');
        control.value = value;
    }, source);
    const envelope = await clickCommand(page, 'openSupplied', 'outcome');
    if (envelope.outcome.ok !== true) {
        throw new Error('the page refused the fixture: ' + JSON.stringify(envelope.outcome).slice(0, 400));
    }
    return envelope.outcome;
}

/**
 * Wait until the page has attached its Playground.
 *
 * Every command control carries disabled="@(_playground is null)", and a dispatched click on a disabled control does not
 * reach the page's command path at all, so a run that starts too early would measure nothing and report it as a slow
 * stage. The engine root count is the page's own visible proof that the attach completed.
 */
async function attachPlayground(page) {
    const deadline = performance.now() + GUARD_MS;
    for (;;) {
        const ready = await page.evaluate(() => {
            const button = document.querySelector('[data-command="openSupplied"]');
            const roots = document.querySelector('[data-role="playground-engine-root-count"]');
            return button !== null
                && button.disabled === false
                && roots !== null
                && roots.textContent === '1';
        });
        if (ready) return;
        if (performance.now() > deadline) {
            throw new Error('the page never attached its Playground within '
                + Math.round(GUARD_MS / 1000) + ' s');
        }
        await new Promise((done) => setTimeout(done, 50));
    }
}

async function projectionText(page) {
    return page.evaluate((selector) => {
        const root = document.querySelector(selector);
        return root === null ? '' : root.textContent;
    }, STAGE);
}

async function paragraphCount(page) {
    return page.evaluate((selector) => {
        const root = document.querySelector(selector);
        if (root === null) throw new Error('no projection root');
        return root.querySelectorAll('p.we-paragraph').length;
    }, STAGE);
}

async function buttonState(page) {
    return page.evaluate((selectors) => {
        const undo = document.querySelector(selectors.undo);
        const redo = document.querySelector(selectors.redo);
        if (undo === null || redo === null) throw new Error('no history controls in the page');
        return { undo: !undo.hasAttribute('disabled'), redo: !redo.hasAttribute('disabled') };
    }, { undo: UNDO_BUTTON, redo: REDO_BUTTON });
}

/**
 * The pixel that puts a caret at an offset in the projection's own text.
 *
 * Copied from the accepted history suite: a Range over the unit *at* the boundary gives that unit's box, and one pixel
 * inside its leading edge is unambiguously before it. A zero-area target throws so a missing box fails the run rather
 * than falling back to a synthetic selection assignment.
 */
async function caretPoint(page, at) {
    return page.evaluate(({ at: offset, stageSelector }) => {
        const root = document.querySelector(stageSelector);
        if (root === null) throw new Error('no projection root');
        const found = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let seen = walker.nextNode(); seen !== null; seen = walker.nextNode()) found.push(seen);
        if (found.length === 0) throw new Error('the projection holds no text');
        let target = null;
        let remaining = offset;
        for (const text of found) {
            if (remaining < text.data.length) {
                target = text;
                break;
            }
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
    }, { at, stageSelector: STAGE });
}

async function clickCaret(page, at) {
    const point = await caretPoint(page, at);
    await page.mouse.click(point.x, point.y);
}

/** Let the page finish the work a gesture just started, through its own round trip. */
async function settle(page) {
    await clickCommand(page, 'inspect', 'inspect');
}

/** A person's press of a history control, with Playwright's actionability checks left on. */
async function pressHistory(page, selector) {
    await page.locator(selector).first().click();
}

/** The same press, but only where the page itself offers the control. */
async function pressHistoryIfAvailable(page, which) {
    const availability = await buttonState(page);
    if (availability[which] !== true) return false;
    await pressHistory(page, which === 'undo' ? UNDO_BUTTON : REDO_BUTTON);
    return true;
}

/** Where the page's own focus sits, which is what decides where a keystroke goes. */
async function focusInfo(page) {
    return page.evaluate(() => {
        const active = document.activeElement;
        if (active === null) return 'none';
        return active.tagName + (active.id === '' ? '' : '#' + active.id)
            + (active.className === '' ? '' : '.' + String(active.className).split(' ')[0]);
    });
}

/** What the browser itself will say about its heap, where it is willing to say anything at all. */
async function heapObservation(page) {
    return page.evaluate(() => {
        const memory = typeof performance.memory === 'undefined' ? null : performance.memory;
        return memory === null
            ? null
            : {
                usedJSHeapSize: memory.usedJSHeapSize,
                totalJSHeapSize: memory.totalJSHeapSize,
                note: 'Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement',
            };
    });
}

// --------------------------------------------------------------------- the measurement itself

async function openPlaygroundPage(browser, pageUrl, pageErrors) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });
    await attachPlayground(page);
    await armReport(page);
    return page;
}

let SERVED = [];

async function servedAssets() {
    const rows = [];
    for (const asset of SERVED_ASSETS) {
        const response = await get(BENCH_URL + '/' + asset);
        if (response.status !== 200) {
            throw new Error('the served ' + asset + ' returned ' + response.status);
        }
        const bytes = Buffer.from(response.body, 'utf8');
        rows.push({
            asset: asset,
            bytes: bytes.length,
            sha256: createHash('sha256').update(bytes).digest('hex'),
        });
    }
    return rows;
}

async function measureWorkload(page, fixture) {
    const source = fixture.source;
    const identity = describeFixture(source);
    const digest = createHash('sha256').update(source).digest('hex');

    await scenario('workload ' + fixture.name + ' — loading and first projection');
    row('fixture', identity.characters + ' characters | ' + identity.paragraphs + ' paragraphs | '
        + identity.runs + ' runs | ' + identity.markedRuns + ' marked runs | '
        + Buffer.byteLength(source, 'utf8') + ' source bytes');
    row('fixture sha256', digest);
    let openOutcome = null;
    const opened = await timedUntil(
        page,
        async () => {
            openOutcome = await openDocument(page, source);
        },
        async () => (await projectionText(page)).length > 0,
        WARMUP,
        SAMPLES,
    );
    row('open through the page control', describeCell(opened));
    row('projection after the open', await paragraphCount(page) + ' paragraph element(s) | '
        + openOutcome.nodeCount + ' model node(s) | ' + openOutcome.projectedElements
        + ' projected element(s) | ' + (await projectionText(page)).length + ' characters of presented text');
    row('first history state', JSON.stringify(await historyState(page)));

    await scenario('workload ' + fixture.name + ' — editing and presentation');
    await clickCaret(page, 0);
    await settle(page);
    // One keystroke before any sampling. In the 4 000-run stress shape the browser layer refuses keyboard editing — the
    // page's own editing report counts the refusal — and a stage that sampled a gesture the page will never accept would
    // spend the whole guard on every sample and publish a distribution of guard timeouts as if it were a timing
    // distribution. The probe is a single sample; the keyboard stages below run only if the page accepted it, and each
    // stage that is skipped says why rather than reporting a zero.
    const probe = await timedUntil(
        page,
        async () => {
            await page.keyboard.type('q');
        },
        async () => (await projectionText(page)).includes('q'),
        0,
        1,
    );
    const editingReport = (await clickCommand(page, 'editing', 'editing')).editing;
    const keyboardAccepted = probe.missed === 0;
    row('page editing report after the probe keystroke', JSON.stringify(editingReport).slice(0, 420)
        + ' | the probe keystroke ' + (keyboardAccepted ? 'reached the layer' : 'was refused by the layer'));
    const typed = keyboardAccepted
        ? await timedUntil(
            page,
            async () => {
                await page.keyboard.type('z');
            },
            async () => (await projectionText(page)).includes('z'),
            1,
            SAMPLES,
        )
        : null;
    row('typing with history enabled', typed === null
        ? 'not measured (the page refused keyboard editing in this shape; see the editing report row)'
        : describeCell(typed) + ' | focus ' + await focusInfo(page));
    const boundary = keyboardAccepted
        ? await timedUntil(
            page,
            async () => {
                // The action carries its own wait for the published envelope, so the span below is the whole round trip:
                // keystroke, group close, and the page writing its report. The changed report is part of that wait because
                // the previous sample's history-state envelope is still on the page when this press is dispatched.
                await page.keyboard.type('e');
                await historyState(page, await reportText(page));
            },
            async () => true,
            0,
            SAMPLES,
        )
        : null;
    row('group boundary (type + close + publish)', boundary === null
        ? 'not measured (the page refused keyboard editing in this shape; see the editing report row)'
        : describeCell(boundary));
    let formatReport = null;
    let formatted = null;
    if (keyboardAccepted) {
        // A mark needs a selection, and the page's own way of making one is a person's way: shift and arrow.
        await clickCaret(page, 0);
        await settle(page);
        for (let step = 0; step < 5; step += 1) {
            await page.keyboard.press('Shift+ArrowRight');
        }
        formatted = await timedUntil(
            page,
            async () => {
                formatReport = (await clickCommand(page, 'format', 'format', 'italic')).format;
            },
            async () => true,
            0,
            1,
        );
    }
    row('formatting through the control', formatted === null
        ? 'not measured (the page refused keyboard editing in this shape, so no owned selection could be made for the mark)'
        : describeCell(formatted) + ' | the page reports '
            + JSON.stringify(formatReport).slice(0, 220) + ' | a mark leaves the projection text unchanged');
    const paragraphsBefore = await paragraphCount(page);
    let split = null;
    let merged = null;
    if (keyboardAccepted) {
        // The formatting stage above leaves a noncollapsed selection. A keystroke that is meant to split a paragraph is
        // given a caret to split it with, so the stage measures the split rather than the layer's answer to a selection.
        await page.keyboard.press('ArrowRight');
        split = await timedUntil(
            page,
            async () => {
                await page.keyboard.press('Enter');
            },
            async () => (await paragraphCount(page)) > paragraphsBefore,
            0,
            1,
        );
        merged = await timedUntil(
            page,
            async () => {
                await page.keyboard.press('Backspace');
            },
            async () => (await paragraphCount(page)) < paragraphsBefore + 1,
            0,
            1,
        );
    }
    row('paragraph split (Enter)', split === null
        ? 'not measured (the page refused keyboard editing in this shape; see the editing report row)'
        : describeCell(split) + ' | ' + paragraphsBefore + ' -> '
            + await paragraphCount(page) + ' paragraph element(s) | focus ' + await focusInfo(page));
    row('paragraph merge (Backspace)', merged === null
        ? 'not measured (the page refused keyboard editing in this shape; see the editing report row)'
        : describeCell(merged) + ' | ' + await paragraphCount(page) + ' paragraph element(s)');
    let undoCell = null;
    if ((await buttonState(page)).undo === true) {
        undoCell = await timedUntil(
            page,
            async () => {
                await pressHistory(page, UNDO_BUTTON);
            },
            async () => (await buttonState(page)).redo === true,
            0,
            1,
        );
    }
    row('undo through the toolbar control', undoCell === null
        ? 'not measured (the page disabled its own Undo control at this point)'
        : describeCell(undoCell));
    let redoCell = null;
    if ((await buttonState(page)).redo === true) {
        redoCell = await timedUntil(
            page,
            async () => {
                await pressHistory(page, REDO_BUTTON);
            },
            async () => (await buttonState(page)).undo === true,
            0,
            1,
        );
    }
    row('redo through the toolbar control', redoCell === null
        ? 'not measured (the page disabled its own Redo control at this point)'
        : describeCell(redoCell));

    await scenario('workload ' + fixture.name + ' — retention as the branch approaches its limits');
    // The toolbar presses above moved the focus into those buttons; keyboard input follows the focus.
    await clickCaret(page, 0);
    await settle(page);
    let binding = 'not reached';
    let atBinding = null;
    const states = [];
    let boundaries = 0;
    const maxGroups = ALLOWANCES.defaults.maxHistoryUndoGroups;
    const maxNodes = ALLOWANCES.defaults.maxHistoryRetainedNodes;
    const maxBytes = ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes;
    // Continuous typing coalesces into one undo group, which is the accepted grouping behaviour, so a walk that only
    // types measures one group's entries rather than the group allowance. Each step therefore closes its group with a
    // caret navigation — the accepted condition that ends a typing group (H-31, H-32) — and the walk counts the boundaries
    // the page itself confirmed instead of assuming the boundaries it intended.
    const approach = maxNodes * 0.9;
    let stopped = GROUPS + ' group(s) (the configured cap; the node allowance was not approached)';
    const refusedWalk = 'not measured (the page refused keyboard editing in this shape; see the editing report row)';
    if (keyboardAccepted) {
        const textBeforeWalk = await projectionText(page);
        for (let group = 1; group <= GROUPS; group += 1) {
            await page.keyboard.type('w');
            await page.keyboard.press('ArrowRight');
            const state = await historyState(page, await reportText(page));
            states.push(state);
            if (state.pendingGroup === false) boundaries += 1;
            if (binding === 'not reached'
                && (state.truncated === true || Number(state.retiredGroups) > 0 || !withinAllowances(state))) {
                binding = 'group ' + group + ': undoGroups ' + state.undoGroups + ' of the ' + maxGroups
                    + ' allowance | retiredGroups ' + state.retiredGroups + ' | truncated ' + state.truncated
                    + ' | retainedNodes ' + state.retainedNodes + ' of ' + maxNodes
                    + ' | retainedPayloadBytes ' + state.retainedPayloadBytes + ' of ' + maxBytes;
                atBinding = state;
            }
            if (Number(state.retainedNodes) >= approach) {
                stopped = group + ' group(s) | the retained branch reached ' + state.retainedNodes + ' of the '
                    + maxNodes + ' node allowance';
                break;
            }
        }
        const textAfterWalk = await projectionText(page);
        row('groups walked', stopped);
        row('boundaries the page confirmed', boundaries + ' of ' + states.length
            + ' step(s) closed a typing group (pendingGroup false)');
        row('first binding', binding);
        row('retention at the binding', atBinding === null ? 'not reached' : JSON.stringify(atBinding));
        row('retention after the walk', JSON.stringify(states[states.length - 1]));
        row('editing beyond the boundary', binding === 'not reached'
            ? 'not applicable (no allowance bound during this walk)'
            : (states.length - states.indexOf(atBinding)) + ' further group(s) accepted after the binding');
        row('forward edits accepted past the allowance', textAfterWalk.length === textBeforeWalk.length + states.length
            ? 'yes | all ' + states.length + ' typed character(s) landed; no allowance refused a valid forward edit'
            : 'no | the projection holds ' + textAfterWalk.length + ' characters against '
            + textBeforeWalk.length + ' + ' + states.length);
        row('within the reviewed allowances', states.every(withinAllowances) ? 'yes' : 'no (see the first binding row)');
    } else {
        stopped = refusedWalk;
        row('groups walked', refusedWalk);
        row('boundaries the page confirmed', refusedWalk);
        row('first binding', 'not reached (no undo group could be created in this shape)');
        row('retention at the binding', 'not reached');
        row('retention after the walk', 'not measured');
        row('editing beyond the boundary', refusedWalk);
        row('forward edits accepted past the allowance', refusedWalk);
        row('within the reviewed allowances', refusedWalk);
    }

    await scenario('workload ' + fixture.name + ' — restoration cycles, replacement and disposal');
    const beforeCycles = await historyState(page);
    let cycles = 0;
    for (let cycle = 0; cycle < 5; cycle += 1) {
        const availability = await buttonState(page);
        if (availability.undo !== true) break;
        await pressHistory(page, UNDO_BUTTON);
        await pressHistory(page, REDO_BUTTON);
        cycles += 1;
    }
    const afterCycles = await historyState(page);
    row('undo/redo cycles through the controls', cycles + ' cycle(s)');
    row('retention before the cycles', JSON.stringify(beforeCycles));
    row('retention after the cycles', JSON.stringify(afterCycles));
    row('restoration accumulated nothing', cycles === 0
        ? 'not measured (no restoration was available in this shape)'
        : beforeCycles.entries === afterCycles.entries
            && beforeCycles.retainedNodes === afterCycles.retainedNodes
            && beforeCycles.retainedPayloadBytes === afterCycles.retainedPayloadBytes
            ? 'yes'
            : 'no');
    const replacement = await timedUntil(
        page,
        async () => {
            await openDocument(page, WORKLOADS[0].source);
        },
        async () => (await projectionText(page)).length > 0,
        0,
        1,
    );
    row('replacing the document of a session that ' + (keyboardAccepted ? 'accepted edits' : 'refused every edit'), describeCell(replacement));
    row('retention after the replacement', JSON.stringify(await historyState(page)));
    // The detach control is the page's only way of ending a session, and this run has edited that session, so the
    // disposal row is about an edited session rather than a pristine one.
    let detachSummary = null;
    const disposal = await timedUntil(
        page,
        async () => {
            detachSummary = (await clickCommand(page, 'detach', 'summary')).summary;
        },
        async () => true,
        0,
        1,
    );
    row('disposal through the page detach control', describeCell(disposal) + ' | the page reports '
        + JSON.stringify(detachSummary).slice(0, 220));
    const historyDisabled = await page.evaluate(() => {
        const button = document.querySelector('[data-command="history-state"]');
        return button === null ? 'no control' : (button.disabled === true ? 'disabled' : 'still enabled');
    });
    const refusal = await clickCommand(page, 'history-state', 'refusal');
    row('history control after the disposal', historyDisabled + ' | the page answers the history control with '
        + JSON.stringify(refusal).slice(0, 260) + ' | no retention record is published for a disposed session');
    const heap = await heapObservation(page);
    row('heap observation', heap === null ? 'not measured (this Chromium exposes no heap figures)' : JSON.stringify(heap));

    return { name: fixture.name, identity: identity, digest: digest, walk: stopped,
        binding: binding, keyboardAccepted: keyboardAccepted };
}

async function main(pageUrl) {
    const browser = await chromium.launch();
    const pageErrors = [];
    let page = await openPlaygroundPage(browser, pageUrl, pageErrors);

    await scenario('environment and served assets');
    row('platform', os.platform() + ' ' + os.arch() + ' | node ' + process.version + ' | chromium '
        + browser.version());
    row('host', 'port ' + BENCH_PORT + ' | the served assets below are each proved against the artifact on disk');
    SERVED = await servedAssets();
    for (const asset of SERVED) {
        row(asset.asset, asset.bytes + ' bytes | sha256 ' + asset.sha256);
    }
    row('allowances', JSON.stringify(ALLOWANCES));
    row('samples', 'warmup ' + WARMUP + ' | measured ' + SAMPLES + ' | group walk ' + GROUPS
        + ' | guard ' + GUARD_MS + ' ms');

    const outcomes = [];
    const selected = ONLY === null
        ? WORKLOADS
        : WORKLOADS.filter((fixture, index) => ONLY.includes(fixture.name) || ONLY.includes(String(index)));
    row('workloads covered', selected.map((fixture) => fixture.name).join(' | '));
    try {
        for (const fixture of selected) {
            outcomes.push(await measureWorkload(page, fixture));
            // A fresh page per workload, so no workload's figures can be carrying another's history or projection.
            await page.close();
            page = await openPlaygroundPage(browser, pageUrl, pageErrors);
        }
    } catch (failure) {
        // The page's own uncaught errors are what explain a stage that never published anything, so they ride along.
        throw new Error(String(failure) + ' | page errors: ' + (pageErrors.length === 0 ? 'none' : pageErrors.join(' | ')));
    }

    await page.close();
    page = await openPlaygroundPage(browser, pageUrl, pageErrors);
    await scenario('a fresh session against the same served assets');
    row('history state', JSON.stringify(await historyState(page)));
    row('which shape this is', 'this session opened no document, so the state above is the no-activation shape (state '
        + 'unavailable, historyAvailable false) rather than a severed chain, an emptied branch or a disposed session');
    row('page errors', pageErrors.length === 0 ? 'none' : pageErrors.join(' | ').slice(0, 500));
    await page.close();
    await browser.close();
    return outcomes;
}

// --------------------------------------------------------------------- the evidence

const REPO_ROOT = new URL('../../../', import.meta.url);
const OUT_DIR = new URL('verification/WE-M1.5-D/', REPO_ROOT);
const OUT_FILE = process.env.M15D_BROWSER_D_OUT === undefined
    ? new URL('browser.json', OUT_DIR)
    : new URL(process.env.M15D_BROWSER_D_OUT, OUT_DIR);
const OUT_MD = new URL(OUT_FILE.href.replace(/\.json$/, '.md'));
const OUT_MANIFEST = new URL(OUT_FILE.href.replace(/\.json$/, '-manifest.json'));

function renderMarkdown() {
    const lines = [
        '# WE-M1.5-D — browser presentation and retention measurement',
        '',
        'A live Chromium session against the served Playground. Every figure is an end-to-end presentation cost: the Blazor',
        'round trip, the canonical engine, the browser layer\'s projection and the DOM update together. No row here is an',
        'engine cost, and the engine tool\'s rows are not presentation costs; where the instrumentation cannot split the',
        'layers, the row says so beside the figure rather than pretending the split exists.',
        '',
        'No row is compared against a duration and nothing in this run fails because a measurement was slow. No machine-',
        'dependent performance threshold is introduced here or in CI. Performance acceptability remains a separate',
        'architectural and product-owner judgement.',
        '',
        'Percentiles use the accepted nearest-rank convention, `ceil(p / 100 * n)`. The sample count is printed beside',
        'every distribution. A stage that was never attempted is `not measured`, never zero; a stage whose predicate never',
        'reached its observable end within the guard is reported as such and its duration is still recorded.',
        '',
        'Reproduction:',
        '',
        '```',
        'npm run build',
        'node tools/measure-m1-5-d-browser.mjs',
        '```',
        '',
        'The host lifecycle rules are the accepted TD-71 ones: this run publishes the artifacts it built, binds a port it',
        'owns, refuses an occupied port rather than borrowing or terminating another host, proves each served asset against',
        'the artifact on disk, and stops only the process tree it started.',
        '',
    ];
    for (const record of RECORDS) {
        lines.push('## ' + record.name, '');
        for (const entry of record.rows) {
            lines.push('- **' + entry.label + '**: ' + entry.value);
        }
        lines.push('');
    }
    lines.push('## Limitations');
    lines.push('');
    lines.push('- Timings are wall-clock durations on one machine on one day. They are evidence, not thresholds, and they',
    );
    lines.push('  carry no comparison against the accepted WE-M1.4-P.4.3 figures unless the methodology matches; the P.4.3',
    );
    lines.push('  bench measures the engine and browser layers inside one page with its own fixture, so the two are reported',
    );
    lines.push('  apart rather than merged.');
    lines.push('- The page publishes its report as one string, so a command that republishes an identical envelope writes',
    );
    lines.push('  nothing at all. The helpers below never issue two such commands in a row, and a wait is keyed to the kind',
    );
    lines.push('  of envelope the control produces rather than to a count of writes.');
    lines.push('- A dispatched click on a disabled control does not reach the page\'s command path, and the keyboard route',
    );
    lines.push('  publishes no envelope for a refused restoration: the page expresses that refusal by the disabled control.');
    lines.push('  The command-path refusal shape is asserted in the accepted TypeScript history-intent suite, not here.');
    lines.push('- Heap figures are reported only where Chromium exposes `performance.memory`, and are labelled as coarse',
    );
    lines.push('  observations. The history layer retained payload and node accounting is a separate figure and is never');
    lines.push('  presented as process or browser heap.');
    lines.push('');
    return lines.join('\n');
}

async function deliver() {
    const outcomes = await withPlaygroundHost(
        {
            port: BENCH_PORT,
            url: BENCH_URL,
            label: 'WE-M1.5-D browser presentation measurement',
            waitMs: 120_000,
            assembly: process.env.PLAYGROUND_HOST_ASSEMBLY,
        },
        async (pageUrl) => main(pageUrl),
    );

    await mkdir(OUT_DIR, { recursive: true });
    const payload = {
        schema: 'we-m1-5-d-browser',
        generatedAt: new Date().toISOString(),
        allowances: ALLOWANCES,
        samples: { warmup: WARMUP, measured: SAMPLES, groupWalkCap: GROUPS, guardMs: GUARD_MS },
        percentiles: 'nearest-rank ceil(p / 100 * n)',
        thresholds: 'none — no duration in this file is compared against a limit',
        servedAssets: SERVED,
        workloads: outcomes,
        records: RECORDS,
    };
    await writeFile(OUT_FILE, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    await writeFile(OUT_MD, renderMarkdown() + '\n', 'utf8');

    // The digests of the evidence files cannot live inside the files they name, so they are recorded beside them.
    async function digestOf(url) {
        const bytes = await readFile(url);
        return { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
    }

    const relative = (url) => url.href.slice(REPO_ROOT.href.length);
    const manifest = {
        schema: 'we-m1-5-d-browser-manifest',
        generatedAt: payload.generatedAt,
        measured: [relative(OUT_FILE), relative(OUT_MD)],
        evidence: {
            [relative(OUT_FILE)]: await digestOf(OUT_FILE),
            [relative(OUT_MD)]: await digestOf(OUT_MD),
        },
    };
    await writeFile(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

    console.log('\n[Evidence written]');
    console.log('  ' + OUT_FILE.href + ' (' + manifest.evidence[relative(OUT_FILE)].bytes
        + ' bytes, sha256 ' + manifest.evidence[relative(OUT_FILE)].sha256 + ')');
    console.log('  ' + OUT_MD.href + ' (' + manifest.evidence[relative(OUT_MD)].bytes
        + ' bytes, sha256 ' + manifest.evidence[relative(OUT_MD)].sha256 + ')');
    console.log('  ' + OUT_MANIFEST.href);
}

await deliver();

