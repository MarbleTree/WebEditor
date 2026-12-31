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
//   * A stage is timed only for the samples the served page confirmed. R1 F-D01: a predicate that could already be
//     satisfied before the gesture, or that some unrelated change could satisfy, timed refusals, empty-history answers,
//     no-change answers and guard expiries as if they were the operation. Each stage now proves its own outcome from
//     the page's published evidence — the exact text change, the paragraph counts before and after, the operation's own
//     envelope — and only confirmed samples enter the distribution. Attempted, confirmed, other outcomes and excluded
//     guard expiries are counted beside it, and a stage that was never attempted is `not measured`, never zero.
//   * The proof for a stage is an observable property of the served page — the projection's own text, the number of
//     paragraph elements in the projection, or the envelope the page published — never a counter kept by the host.
//   * Commands are dispatched programmatically for the same reason the accepted Playwright suite does it: a real pointer
//     on a toolbar button moves Chromium's caret into that button, and the typing stages need the caret in the
//     projection. The Undo and Redo controls are pressed with a real pointer, because a person's press is part of what
//     those stages claim.
//   * Heap figures are reported only if Chromium exposes them (`performance.memory`). They are coarse and quantized
//     where present, and where absent the row says `not measured`. The history layer's retained payload and node
//     accounting is a separate figure and is never presented as process or browser heap.
//   * The group walk runs from a named fresh history baseline to the first allowance that actually binds for that
//     workload and PAST_GROUPS groups beyond it, checking all three allowances after every group. R1 F-D02: the reviewed
//     run stopped at 90 % of the node allowance, which cut the walk short for the shapes where a different allowance binds
//     first, so the rows below describe the branch as the reviewed budget actually leaves it. Where a shape cannot be
//     edited at all, the row names the gesture the page refused and the reason it published rather than claiming the
//     walk succeeded.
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
//   M15D_BROWSER_GROUPS       the group-walk cap (default: the 50-group allowance plus M15D_BROWSER_PAST; each step
//                             closes its own undo group with a caret navigation, and the walk stops once the first
//                             allowance has bound and PAST_GROUPS further groups have been accepted)
//   M15D_BROWSER_PAST         how far past the first binding allowance the walk continues (default 20)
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
const ONLY = process.env.M15D_BROWSER_ONLY === undefined
    ? null
    : process.env.M15D_BROWSER_ONLY.split(',').map((value) => value.trim());
const GUARD_MS = 30_000;
// A probe is one gesture, and the point of a probe is to find out whether the page accepts that gesture at all. It
// gets a shorter guard than a measured stage so a refused gesture in one of the heavier shapes costs seconds rather
// than half a minute.
const PROBE_GUARD_MS = 10_000;
const PAST_GROUPS = Number(process.env.M15D_BROWSER_PAST ?? 20);

const REPORT = '[data-role="playground-report"]';
const STAGE = '#we-playground-stage div.we-flow';
const UNDO_BUTTON = '[data-role="playground-history"][data-command="undo"]';
const REDO_BUTTON = '[data-role="playground-history"][data-command="redo"]';

const ALLOWANCES = {
    defaults: { maxHistoryUndoGroups: 50, maxHistoryRetainedNodes: 32_768, maxHistoryRetainedPayloadBytes: 8 * 1024 * 1024 },
    ceilings: { maxHistoryUndoGroups: 200, maxHistoryRetainedNodes: 131_072, maxHistoryRetainedPayloadBytes: 32 * 1024 * 1024 },
};

// The walk cap is derived from the reviewed allowance rather than a number that happens to sit near it: the walk has
// to be able to pass the group allowance, and PAST_GROUPS further groups is what shows a reader what the branch looks
// like past its boundary. Nothing here stops short of an allowance on purpose.
const WALK_CAP = Number(process.env.M15D_BROWSER_GROUPS
    ?? (ALLOWANCES.defaults.maxHistoryUndoGroups + PAST_GROUPS));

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

/** How a stage's cell reads: the distribution of the samples that were confirmed, and the counts of everything else. */
function describeCell(cell) {
    let label = describeTiming(cell.value);
    if (cell.attempted !== cell.confirmed) {
        label += ' | attempted ' + cell.attempted + ' | confirmed ' + cell.confirmed;
    }
    if (cell.outcomes.length > 0) {
        label += ' | other outcomes ' + cell.outcomes.join(', ');
    }
    if (cell.expired > 0) {
        label += ' | ' + cell.expired + ' sample(s) excluded from the distribution: no confirmation within '
            + Math.round(cell.guardMs / 1000) + ' s';
    }
    if (cell.warmupUnconfirmed > 0) {
        label += ' | warm-up ' + cell.warmupUnconfirmed + ' gesture(s) not confirmed';
    }
    if (cell.prepared > 0) {
        label += ' | ' + cell.prepared + ' sample(s) needing preparation outside the timed region';
    }
    if (cell.confirmed === 1) {
        label += ' | single successful sample, not a distribution';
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
 * Time a stage by the operation it names, counting only the samples the served page confirmed.
 *
 * R1 F-D01: the reviewed helper ended a sample as soon as *some* observable property of the page held, and several of
 * those properties were already true before the gesture was made - a character the typing stage had typed into the
 * same paragraph, a paragraph count a merge stage was comparing against itself, a Redo control the previous sample
 * had enabled. Refusals, empty-history answers, no-change answers and guard expiries were therefore timed as the
 * operation they name. The action now performs one gesture and `prove` says what the page's own published evidence
 * shows about that gesture: `null` while the page has not finished, `'ok'` when the evidence confirms the named
 * operation, or the settled reason it did not happen. Only confirmed durations enter the distribution; the other reasons
 * are tallied beside it, and a sample that never confirmed is excluded from the distribution rather than timed as a
 * guard. Warm-up gestures are held to the same proof, so a stage cannot start its measured samples from a state it
 * never reached, and `prepare` runs outside the timed span for the stages whose samples need a state the previous
 * sample consumed.
 */
async function timedStage(page, action, prove, warmup, count, guardMs = GUARD_MS, prepare = null) {
    let prepared = 0;
    let warmupUnconfirmed = 0;
    for (let index = 0; index < warmup; index += 1) {
        if (prepare !== null && await prepare()) prepared += 1;
        const startedAt = performance.now();
        await action();
        if (await proven(page, prove, startedAt, guardMs) !== 'ok') warmupUnconfirmed += 1;
    }
    const samples = [];
    const outcomes = new Map();
    let expired = 0;
    for (let index = 0; index < count; index += 1) {
        if (prepare !== null && await prepare()) prepared += 1;
        const startedAt = performance.now();
        await action();
        const proof = await proven(page, prove, startedAt, guardMs);
        if (proof === 'ok') {
            samples.push(performance.now() - startedAt);
        } else if (proof === 'guard-expired') {
            expired += 1;
        } else {
            outcomes.set(proof, (outcomes.get(proof) ?? 0) + 1);
        }
    }
    return {
        value: aggregate(samples),
        attempted: count,
        confirmed: samples.length,
        outcomes: [...outcomes].map(([reason, times]) => times + ' x ' + reason),
        expired,
        warmupUnconfirmed,
        prepared,
        guardMs,
    };
}

/** Poll a stage's proof until it settles or the guard runs out. */
async function proven(page, prove, startedAt, guardMs) {
    for (;;) {
        const proof = await prove();
        if (proof !== null) return proof;
        if (performance.now() - startedAt > guardMs) return 'guard-expired';
        await new Promise((done) => setTimeout(done, 20));
    }
}

/**
 * The exact single-character change a typing gesture is meant to make.
 *
 * "the projection contains 'z'" is not evidence: the character may already have been there, and a projection that
 * changed in some other way still answers yes. This proof requires the presented text to be the previous text with
 * exactly one copy of the intended character inserted at one position.
 */
function insertionProof(before, after, character) {
    if (after === before) {
        // Nothing has landed yet; the stage keeps waiting rather than answering for the gesture.
        return null;
    }
    if (after.length !== before.length + 1) {
        return 'changed-elsewise';
    }
    let head = 0;
    while (head < before.length && before[head] === after[head]) head += 1;
    let tail = 0;
    while (tail < before.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
    return after.slice(head, after.length - tail) === character ? 'ok' : 'changed-elsewise';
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

/**
 * Open a document through the page's own control, without deciding for the caller what a refusal means.
 *
 * The reviewed tool threw on a refused open, which is right for the fixture a workload starts from and wrong for a
 * measured stage: a stage that can be refused has to count the refusal beside its figures rather than end the run.
 */
async function openDocument(page, source) {
    await page.evaluate((value) => {
        const control = document.querySelector('#we-playground-open');
        if (control === null) throw new Error('no open control');
        control.value = value;
    }, source);
    const envelope = await clickCommand(page, 'openSupplied', 'outcome');
    return envelope.outcome;
}

/** A refused fixture is a failed run, so the workload says so plainly before it measures anything. */
async function requireOpen(page, source) {
    const outcome = await openDocument(page, source);
    if (outcome.ok !== true) {
        throw new Error('the page refused the fixture: ' + JSON.stringify(outcome).slice(0, 400));
    }
    return outcome;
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

/**
 * How many projected elements currently carry the italic mark.
 *
 * The browser layer renders an italic run as an element carrying `we-italic`, so this count is the page's own visible
 * answer that a formatting gesture changed what is presented. The canonical report alone is not enough here: a mark
 * leaves the projection's text unchanged, so the text cannot prove it either.
 */
async function italicCount(page) {
    return page.evaluate((selector) => {
        const root = document.querySelector(selector);
        return root === null ? 0 : root.querySelectorAll('.we-italic').length;
    }, STAGE);
}

/**
 * What the projection presents right now: its text, its paragraph count and its marked runs.
 *
 * The text alone cannot tell a split from its undo, because joining two paragraphs removes no character from a
 * concatenation of paragraph texts. The shape adds what the text cannot see, so a cycle that returns the document to
 * where it started can be recognised as doing so.
 */
async function projectionShape(page) {
    return JSON.stringify([
        await projectionText(page),
        await paragraphCount(page),
        await italicCount(page),
    ]);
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

/**
 * Press a history control with a real pointer and read the envelope that press published.
 *
 * The envelope is awaited rather than inferred from the control's disabled state: R1 F-D01 asks that a restoration be
 * confirmed by the outcome the page reports - its status, whether the canonical document advanced, and whether the
 * projection was written - and `history` is that outcome. Where the page published nothing at all within the guard,
 * the press is reported as such rather than counted as a restoration.
 */
async function pressHistoryAndWait(page, selector) {
    // A disabled history control never receives the click: the page's command path is not reached at all, and Playwright's
    // actionability check would spend its whole timeout on a control the page has deliberately switched off. The page's
    // own disabled state is reported as the outcome of the press rather than counted as a restoration or thrown.
    const disabled = await page.evaluate((target) => {
        const button = document.querySelector(target);
        return button === null ? 'no control' : button.disabled === true;
    }, selector);
    if (disabled !== false) {
        return {
            status: 'control-disabled',
            detail: 'the page keeps this control disabled, so a press cannot reach the command path',
            canonicalAdvanced: false,
            projectionFailed: false,
        };
    }
    const previous = await reportText(page);
    await pressHistory(page, selector);
    try {
        return JSON.parse(await awaitKind(page, 'history', previous)).history;
    } catch (failure) {
        return { status: 'no-envelope', detail: String(failure).slice(0, 160) };
    }
}

/** Whether the page's own history report says the press restored the document and presented it. */
function restoredProof(report) {
    if (report.status !== 'restored') return 'status ' + report.status;
    if (report.canonicalAdvanced !== true) return 'canonical-not-advanced';
    if (report.projectionFailed === true) return 'projection-not-written';
    return 'ok';
}

/**
 * The groups a session's branch has produced, as the published history state shows them.
 *
 * `undoGroups` is the branch's current depth and `retiredGroups` is the lifetime count of groups retention has
 * removed, so their sum grows by one for every group the page accepted whether or not retention kept it. That is what
 * separates "a group was created and retired" from "the history declined the record", and it is read from the state
 * the page publishes rather than from a counter this tool keeps.
 */
function groupTally(state) {
    return Number(state.undoGroups) + Number(state.retiredGroups);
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
    // The first open is not a measurement: a fixture the page refuses makes every row below meaningless, so it is
    // required outright. The stage then re-opens the same fixture, and its proof is the page's own snapshot generation
    // moving. A projection that is merely non-empty cannot be the proof, because it is already true before the gesture.
    await requireOpen(page, source);
    let openGeneration = 0;
    let openOutcome = null;
    const opened = await timedStage(
        page,
        async () => {
            openOutcome = await openDocument(page, source);
        },
        async () => {
            if (openOutcome.ok !== true) return 'refused: ' + openOutcome.code;
            if (openOutcome.snapshotGeneration <= openGeneration) return 'same-generation';
            if ((await projectionText(page)).length === 0) return 'projection-not-written';
            openGeneration = openOutcome.snapshotGeneration;
            return 'ok';
        },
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
    // R1 F-D01: the reviewed run probed one keystroke and concluded from that single gesture that the whole shape
    // could not be edited. Each keyboard family therefore gets its own probe, held to the same proof as the stages
    // below, and the page's own editing report is published beside it so the reason a gesture did not reach the layer
    // is in the evidence rather than inferred. A family whose probe was refused is reported as not measured rather
    // than sampled into a distribution of refusals; a family whose probe was accepted is sampled normally.
    const describeEditing = (editing) => 'gesture ' + editing.lastGesture + ' | command ' + editing.lastCommand
        + ' | owner ' + editing.lastOwner + ' | support ' + editing.lastSupport + ' | code ' + editing.lastCode
        + ' | status ' + editing.lastStatus + ' | detail ' + editing.detail
        + ' | events ' + editing.events + ' | dispatched ' + editing.dispatched + ' | refused ' + editing.refused
        + ' | ownershipRefusals ' + editing.ownershipRefusals + ' | historyRefusals ' + editing.historyRefusals;
    const describeProbe = (probe) => (probe.proof === 'ok' ? 'accepted' : 'refused (' + probe.proof + ')')
        + (probe.stale ? ' | the page published no editing envelope for this gesture, so the figures below are'
            + ' the previous probe\'s' : '')
        + ' | ' + describeEditing(probe.editing);
    let previousEditing = { events: 0, dispatched: 0, refused: 0 };
    const probeGesture = async (gesture, prove) => {
        const startedAt = performance.now();
        await gesture();
        const proof = await proven(page, prove, startedAt, PROBE_GUARD_MS);
        // The editing layer publishes its report envelope on its own round trip, which can lag the projection write
        // the proof above waits for. The inspect round trip below gives that publication a point to land at; the editing
        // control is then clicked, keyed to the bytes already in the report, so the answer read is the click's own
        // rather than the previous probe's. Reading the envelope sitting in the report without a key is the reviewed
        // tool's own version of F-D01: every probe row would otherwise carry the previous gesture's figures.
        await settle(page);
        const text = await reportText(page);
        const editing = (await clickCommand(page, 'editing', 'editing', undefined, text)).editing;
        const stale = editing.events === previousEditing.events
            && editing.dispatched === previousEditing.dispatched
            && editing.refused === previousEditing.refused;
        previousEditing = { events: editing.events, dispatched: editing.dispatched, refused: editing.refused };
        return { proof: proof, editing: editing, stale: stale };
    };
    let probeText = await projectionText(page);
    const typingProbe = await probeGesture(
        async () => { await page.keyboard.type('q'); },
        async () => {
            const after = await projectionText(page);
            const proof = insertionProof(probeText, after, 'q');
            if (proof === null) return null;
            probeText = after;
            return proof;
        });
    row('probe: typing a character', describeProbe(typingProbe));
    let probeParagraphs = await paragraphCount(page);
    const splitProbe = await probeGesture(
        async () => { await page.keyboard.press('Enter'); },
        async () => {
            const after = await paragraphCount(page);
            if (after === probeParagraphs) return null;
            const proof = after === probeParagraphs + 1 ? 'ok' : 'paragraphs-' + after;
            probeParagraphs = after;
            return proof;
        });
    row('probe: paragraph split (Enter)', describeProbe(splitProbe));
    const mergeProbe = await probeGesture(
        async () => { await page.keyboard.press('Backspace'); },
        async () => {
            const after = await paragraphCount(page);
            if (after === probeParagraphs) return null;
            const proof = after === probeParagraphs - 1 ? 'ok' : 'paragraphs-' + after;
            probeParagraphs = after;
            return proof;
        });
    row('probe: paragraph merge (Backspace)', describeProbe(mergeProbe));
    if (typingProbe.proof !== 'ok') {
        // R1 F-D01: the reviewed run concluded from one unsuccessful gesture that the whole shape could not be edited.
        // Each gesture's own published reason is therefore published beside the others, and what the refusal is about
        // is named: this shape opens and projects, so the refusal is the layer's coordinate index for the shape rather
        // than the document or the history layer. The engine tool measures the same fixture and reports the engine's
        // own codes there; resolving the underlying constraint (TD-74) is not authorised in this checkpoint.
        row('why this shape refuses the gestures', 'typing ' + typingProbe.editing.lastCode + ' ('
            + typingProbe.editing.detail + ') | split ' + splitProbe.editing.lastCode + ' ('
            + splitProbe.editing.detail + ') | merge ' + mergeProbe.editing.lastCode + ' ('
            + mergeProbe.editing.detail + ') | support ' + typingProbe.editing.lastSupport
            + ' | events ' + mergeProbe.editing.events + ', dispatched '
            + mergeProbe.editing.dispatched + ', refused ' + mergeProbe.editing.refused
            + ', ownershipRefusals ' + mergeProbe.editing.ownershipRefusals
            + ' | the document opened and projected ' + (await projectionText(page)).length
            + ' characters of presented text, so the refusal is the browser layer\'s coordinate index for this shape,'
            + ' not the document and not the history layer | the engine tool measures the same fixture and reports the'
            + ' engine\'s own refusal codes there | TD-74 remains open and is not resolved here');
    }
    const keyboardAccepted = typingProbe.proof === 'ok';
    let typingBefore = await projectionText(page);
    const typed = keyboardAccepted
        ? await timedStage(
            page,
            async () => { await page.keyboard.type('z'); },
            async () => {
                const after = await projectionText(page);
                const proof = insertionProof(typingBefore, after, 'z');
                if (proof === null) return null;
                typingBefore = after;
                return proof;
            },
            WARMUP,
            SAMPLES,
        )
        : null;
    row('typing with history enabled', typed === null
        ? 'not measured (the page refused the typing gesture in this shape; see the probe row above)'
        : describeCell(typed) + ' | focus ' + await focusInfo(page));
    let boundaryState = null;
    let boundaryProduced = groupTally(await historyState(page));
    const boundary = keyboardAccepted
        ? await timedStage(
            page,
            async () => {
                // The group is closed the way the accepted contract closes a typing group: a caret navigation. The
                // history-state read that follows is the page's own publication of the branch, and it is inside the
                // span because the round trip that writes it is part of what this stage names.
                await page.keyboard.type('e');
                await page.keyboard.press('ArrowRight');
                boundaryState = await historyState(page, await reportText(page));
            },
            async () => {
                if (boundaryState === null) return null;
                if (boundaryState.pendingGroup === true) return 'group-still-open';
                const produced = groupTally(boundaryState);
                if (produced <= boundaryProduced) return 'no-new-group';
                boundaryProduced = produced;
                return 'ok';
            },
            WARMUP,
            SAMPLES,
        )
        : null;
    row('group boundary (type + close + publish)', boundary === null
        ? 'not measured (the page refused the typing gesture in this shape; see the probe row above)'
        : describeCell(boundary));
    let formatReport = null;
    let formatted = null;
    const italicStart = await italicCount(page);
    let italicBefore = italicStart;
    if (keyboardAccepted) {
        // A mark needs a selection, and the page's own way of making one is a person's way: shift and arrow. The
        // proof is the canonical report's own action and observed state plus the projected italic element count,
        // because a mark leaves the projection's text unchanged and so cannot be proved from the text at all.
        await clickCaret(page, 0);
        await settle(page);
        for (let step = 0; step < 5; step += 1) {
            await page.keyboard.press('Shift+ArrowRight');
        }
        formatted = await timedStage(
            page,
            async () => {
                formatReport = (await clickCommand(page, 'format', 'format', 'italic')).format;
            },
            async () => {
                if (formatReport === null) return null;
                if (formatReport.ok !== true) return 'refused: ' + formatReport.code;
                if (formatReport.action !== 'setMarks') return 'action ' + formatReport.action;
                if (formatReport.state !== 'not-applied') return 'state ' + formatReport.state;
                if (formatReport.canonicalAdvanced !== true) return 'canonical-not-advanced';
                if (formatReport.projectionFailed === true) return 'projection-not-written';
                const marks = await italicCount(page);
                if (marks <= italicBefore) return 'no-mark-in-projection';
                italicBefore = marks;
                return 'ok';
            },
            0,
            1,
            PROBE_GUARD_MS,
        );
    }
    row('formatting through the control', formatted === null
        ? 'not measured (the page refused the typing gesture in this shape, so no owned selection could be made for the mark)'
        : describeCell(formatted) + ' | the page reports '
            + JSON.stringify(formatReport).slice(0, 220) + ' | a mark leaves the projection text unchanged, so the'
            + ' projected italic element count is the proof: ' + italicStart + ' -> ' + await italicCount(page));
    let split = null;
    let merged = null;
    let splitBefore = 0;
    let splitAfter = 0;
    let mergeBefore = 0;
    let mergeAfter = 0;
    if (splitProbe.proof === 'ok') {
        // The formatting stage above leaves a noncollapsed selection. A keystroke that is meant to split a paragraph is
        // given a caret to split it with, so the stage measures the split rather than the layer's answer to a selection.
        // The before count is taken inside the action, per sample, rather than once for the stage: the reviewed stage
        // compared against a count taken before the split stage ran, which the merge then satisfied by undoing its own
        // split.
        await page.keyboard.press('ArrowRight');
        split = await timedStage(
            page,
            async () => {
                splitBefore = await paragraphCount(page);
                await page.keyboard.press('Enter');
            },
            async () => {
                splitAfter = await paragraphCount(page);
                if (splitAfter === splitBefore) return null;
                return splitAfter === splitBefore + 1 ? 'ok' : 'paragraphs-' + splitAfter;
            },
            0,
            1,
        );
    }
    if (mergeProbe.proof === 'ok') {
        merged = await timedStage(
            page,
            async () => {
                mergeBefore = await paragraphCount(page);
                await page.keyboard.press('Backspace');
            },
            async () => {
                mergeAfter = await paragraphCount(page);
                if (mergeAfter === mergeBefore) return null;
                return mergeAfter === mergeBefore - 1 ? 'ok' : 'paragraphs-' + mergeAfter;
            },
            0,
            1,
        );
    }
    row('paragraph split (Enter)', split === null
        ? 'not measured (the page refused the Enter gesture in this shape; see the probe rows above)'
        : describeCell(split) + ' | ' + splitBefore + ' -> ' + splitAfter + ' paragraph element(s) | focus '
            + await focusInfo(page));
    row('paragraph merge (Backspace)', merged === null
        ? 'not measured (the page refused the Backspace gesture in this shape; see the probe rows above)'
        : describeCell(merged) + ' | ' + mergeBefore + ' -> ' + mergeAfter + ' paragraph element(s)');
    // Restoration is confirmed by the outcome the page reports for that press - status, whether the canonical document
    // advanced, whether the projection was written - and by the presented text actually changing. The reviewed stage
    // waited on the opposite control's enabled state, which the previous sample had already satisfied. Where the side
    // this direction reads from has run out, a group is moved onto it outside the timed span so the press measures the
    // restoration it names; that preparation is counted beside the figures rather than hidden.
    let historyReport = null;
    let restoreGenerations = [];
    const restoreProof = async () => {
        if (historyReport === null) return null;
        const proof = restoredProof(historyReport);
        if (proof !== 'ok') return proof;
        // R1 F-D01: the presented text cannot prove a restoration. Splitting, merging and marking a paragraph all leave
        // it unchanged, and the projection write can land a tick after the envelope is published, so a text comparison
        // answered "no-change" for restorations the page had actually made. The generations the host publishes with the
        // outcome are the readback: the canonical document advanced, and the projection was rewritten for that advance.
        const snapshot = Number(historyReport.snapshotGeneration);
        const projection = Number(historyReport.projectionGeneration);
        const previous = restoreGenerations.length === 0 ? null : restoreGenerations[restoreGenerations.length - 1];
        if (previous !== null && snapshot <= previous.snapshot) return 'same-snapshot-generation';
        if (previous !== null && projection <= previous.projection) return 'same-projection-generation';
        restoreGenerations.push({ snapshot: snapshot, projection: projection });
        return 'ok';
    };
    const restoreSpan = () => restoreGenerations.length === 0
        ? 'no confirmed restoration in this stage'
        : 'generations advanced for every confirmed restoration: snapshot '
            + restoreGenerations[0].snapshot + ' -> ' + restoreGenerations[restoreGenerations.length - 1].snapshot
            + ' | projection ' + restoreGenerations[0].projection + ' -> '
            + restoreGenerations[restoreGenerations.length - 1].projection;
    const undoCell = keyboardAccepted
        ? await timedStage(
            page,
            async () => {
                historyReport = await pressHistoryAndWait(page, UNDO_BUTTON);
            },
            restoreProof,
            WARMUP,
            SAMPLES,
            GUARD_MS,
            async () => {
                if (Number((await historyState(page)).undoGroups) > 0) return false;
                await page.keyboard.type('p');
                await page.keyboard.press('ArrowRight');
                return true;
            },
        )
        : null;
    row('undo through the toolbar control', undoCell === null
        ? 'not measured (the page refused the editing gestures in this shape, so the branch holds no entry to restore and'
            + ' the page keeps the control disabled; see the probe rows above)'
        : describeCell(undoCell) + ' | ' + restoreSpan());
    restoreGenerations = [];
    const redoCell = keyboardAccepted
        ? await timedStage(
            page,
            async () => {
                historyReport = await pressHistoryAndWait(page, REDO_BUTTON);
            },
            restoreProof,
            WARMUP,
            SAMPLES,
            GUARD_MS,
            async () => {
                if (Number((await historyState(page)).redoGroups) > 0) return false;
                // A redo entry is created the only way the page allows: by undoing a group. The press is awaited so
                // the preparation cannot leave an envelope in the report that the next sample would read as its own
                // answer.
                await pressHistoryAndWait(page, UNDO_BUTTON);
                return true;
            },
        )
        : null;
    row('redo through the toolbar control', redoCell === null
        ? 'not measured (the page refused the editing gestures in this shape, so no group could be created to undo and'
            + ' then redo; see the probe rows above)'
        : describeCell(redoCell) + ' | ' + restoreSpan());

    await scenario('workload ' + fixture.name + ' — retention to the first binding allowance and beyond');
    // R1 F-D02: the reviewed walk stopped at 90 % of the node allowance, which is not the boundary for the shapes where
    // a different allowance binds first, and it started from whatever branch the editing stages above had left behind.
    // This walk re-opens the fixture to get a named fresh baseline, walks to the first allowance that actually binds
    // for this workload, and then PAST_GROUPS groups beyond it, checking all three allowances after every group.
    // Nothing here stops short of an allowance on purpose.
    const maxGroups = ALLOWANCES.defaults.maxHistoryUndoGroups;
    const maxNodes = ALLOWANCES.defaults.maxHistoryRetainedNodes;
    const maxBytes = ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes;
    // Continuous typing coalesces into one undo group, which is the accepted grouping behaviour, so a walk that only
    // types measures one group's entries rather than the group allowance. Each step therefore closes its group with a
    // caret navigation — the accepted condition that ends a typing group (H-31, H-32) — and the walk counts the boundaries
    // the page itself confirmed instead of assuming the boundaries it intended.
    const refusedWalk = 'not measured (the page refused the typing gesture in this shape, so no undo group could be'
        + ' created; see the probe rows above)';
    if (!keyboardAccepted) {
        row('groups walked', refusedWalk);
        row('boundaries the page confirmed', refusedWalk);
        row('fresh baseline', refusedWalk);
        row('first binding', 'not reached (no undo group could be created in this shape)');
        row('retention at the binding', 'not reached');
        row('retention after the walk', 'not measured');
        row('groups accepted beyond the binding', refusedWalk);
        row('allowances after every group', refusedWalk);
        row('forward edits accepted past the allowance', refusedWalk);
        row('allowance reached vs record declined vs transaction refused', refusedWalk);
        row('undo and redo after the boundary', refusedWalk);
    } else {
        const reopened = await requireOpen(page, source);
        const baseline = await historyState(page);
        row('fresh baseline', 'the same fixture re-opened (snapshot generation ' + reopened.snapshotGeneration
            + ') | undoGroups ' + baseline.undoGroups + ' | redoGroups ' + baseline.redoGroups + ' | entries '
            + baseline.entries + ' | retainedNodes ' + baseline.retainedNodes + ' | retiredGroups '
            + baseline.retiredGroups + ' (lifetime) | truncated ' + baseline.truncated + ' (lifetime)'
            + ' | documentTruncated ' + baseline.documentTruncated + ' (this document)');
        row('baseline is an original empty history', baseline.undoGroups === 0 && baseline.entries === 0
            && baseline.documentTruncated === false
            ? 'yes | the replacement reports a history that has never been evicted, even though this session\'s lifetime'
                + ' chain has retired ' + baseline.retiredGroups + ' group(s)'
            : 'no | ' + JSON.stringify(baseline));
        await clickCaret(page, 0);
        await settle(page);
        const textBeforeWalk = await projectionText(page);
        const states = [];
        let boundaries = 0;
        let checked = 0;
        let outside = 0;
        let declinedRecords = 0;
        let produced = groupTally(baseline);
        let binding = 'not reached';
        let bindingGroup = 0;
        let atBinding = null;
        for (let group = 1; group <= WALK_CAP; group += 1) {
            await page.keyboard.type('w');
            await page.keyboard.press('ArrowRight');
            const state = await historyState(page, await reportText(page));
            states.push(state);
            checked += 1;
            if (state.pendingGroup === false) boundaries += 1;
            if (!withinAllowances(state)) outside += 1;
            const nowProduced = groupTally(state);
            if (nowProduced > produced) produced = nowProduced;
            else if (state.pendingGroup === false) declinedRecords += 1;
            // The binding is read against this document's own baseline. The lifetime counters keep counting across a
            // replacement, so a walk that compared them against zero would call the first group of a replaced document
            // a binding one.
            if (binding === 'not reached'
                && (state.documentTruncated === true
                    || Number(state.retiredGroups) > Number(baseline.retiredGroups)
                    || Number(state.oversizedEntries) > Number(baseline.oversizedEntries)
                    || !withinAllowances(state))) {
                binding = 'group ' + group + ': undoGroups ' + state.undoGroups + ' of the ' + maxGroups
                    + ' allowance | retainedNodes ' + state.retainedNodes + ' of ' + maxNodes
                    + ' | retainedPayloadBytes ' + state.retainedPayloadBytes + ' of ' + maxBytes
                    + ' | retiredGroups ' + state.retiredGroups + ' | oversizedEntries '
                    + state.oversizedEntries + ' | truncated ' + state.truncated + ' (lifetime)'
                    + ' | documentTruncated ' + state.documentTruncated + ' (this document)';
                bindingGroup = group;
                atBinding = state;
            }
            if (binding !== 'not reached' && group >= bindingGroup + PAST_GROUPS) break;
        }
        const textAfterWalk = await projectionText(page);
        const last = states[states.length - 1];
        row('groups walked', states.length + ' group(s) | cap ' + WALK_CAP + ' (the ' + maxGroups
            + '-group allowance plus ' + PAST_GROUPS + ' beyond the first binding) | '
            + (binding === 'not reached' ? 'no allowance bound within the cap'
                : 'the first allowance bound at group ' + bindingGroup));
        row('boundaries the page confirmed', boundaries + ' of ' + states.length
            + ' step(s) closed a typing group (pendingGroup false)');
        row('first binding', binding);
        row('retention at the binding', atBinding === null ? 'not reached' : JSON.stringify(atBinding));
        row('retention after the walk', JSON.stringify(last));
        row('groups accepted beyond the binding', binding === 'not reached'
            ? 'not applicable (no allowance bound within the cap)'
            : (states.length - bindingGroup) + ' further group(s) accepted after the binding');
        row('allowances after every group', checked + ' group(s) checked | ' + (checked - outside)
            + ' within the reviewed allowances | ' + outside + ' outside'
            + ' | published limits ' + last.maxHistoryUndoGroups + ' groups / ' + last.maxHistoryRetainedNodes
            + ' nodes / ' + last.maxHistoryRetainedPayloadBytes + ' payload bytes');
        row('forward edits accepted past the allowance', textAfterWalk.length === textBeforeWalk.length + states.length
            ? 'yes | all ' + states.length + ' typed character(s) landed; no allowance refused a valid forward edit'
            : 'no | the projection holds ' + textAfterWalk.length + ' characters against '
            + textBeforeWalk.length + ' + ' + states.length);
        row('allowance reached vs record declined vs transaction refused', 'reached | '
            + (binding === 'not reached' ? 'no allowance bound within ' + states.length + ' group(s)' : binding)
            + ' | history records declined | ' + (declinedRecords === 0
                ? 'none: every confirmed group grew the branch or was retired by an allowance'
                : declinedRecords + ' confirmed group(s) grew neither undoGroups nor retiredGroups')
            + ' | forward transactions refused | ' + (textAfterWalk.length === textBeforeWalk.length + states.length
                ? 'none: every typed character reached the projection'
                : 'see the forward edits row above'));
        // Undo and redo are pressed after the boundary rather than assumed: the reviewed budget is only useful if the
        // branch retention left something reachable, and the page's own report says whether the press restored it.
        const pastUndo = await pressHistoryAndWait(page, UNDO_BUTTON);
        const pastRedo = await pressHistoryAndWait(page, REDO_BUTTON);
        row('undo and redo after the boundary', 'undo ' + pastUndo.status + ' (canonical advanced '
            + pastUndo.canonicalAdvanced + ', projection failed ' + pastUndo.projectionFailed + ') | redo '
            + pastRedo.status + ' (canonical advanced ' + pastRedo.canonicalAdvanced + ', projection failed '
            + pastRedo.projectionFailed + ') | undoGroups ' + pastRedo.undoGroups + ' | redoGroups '
            + pastRedo.redoGroups);
    }

    await scenario('workload ' + fixture.name + ' — restoration cycles, replacement and disposal');
    const beforeCycles = await historyState(page);
    // R1 F-D01: the reviewed loop counted a cycle for a pair of button presses, so a disabled control or an empty
    // branch still produced a cycle. A cycle here counts only when both presses restored the document and the page
    // wrote the projection, and the reason it stopped is published beside the count.
    let cycles = 0;
    const cycleOutcomes = [];
    let returnedToStart = 0;
    let cycleGeneration = -1;
    for (let cycle = 0; cycle < 5; cycle += 1) {
        const shapeAtStart = await projectionShape(page);
        const undoReport = await pressHistoryAndWait(page, UNDO_BUTTON);
        const undoProof = restoredProof(undoReport);
        if (undoProof !== 'ok') {
            cycleOutcomes.push('cycle ' + (cycle + 1) + ' undo ' + undoProof);
            break;
        }
        const redoReport = await pressHistoryAndWait(page, REDO_BUTTON);
        const redoProof = restoredProof(redoReport);
        if (redoProof !== 'ok') {
            cycleOutcomes.push('cycle ' + (cycle + 1) + ' redo ' + redoProof);
            break;
        }
        // A cycle counts only when both presses advanced the document: the redo press has to write a snapshot after the
        // undo press wrote one, and the next cycle has to start from a later generation than the last cycle ended on.
        if (!(Number(undoReport.snapshotGeneration) < Number(redoReport.snapshotGeneration)
            && cycleGeneration < Number(redoReport.snapshotGeneration))) {
            cycleOutcomes.push('cycle ' + (cycle + 1) + ' presses reported restorations but did not advance the'
                + ' document generations');
            break;
        }
        cycleGeneration = Number(redoReport.snapshotGeneration);
        cycles += 1;
        if (await projectionShape(page) === shapeAtStart) returnedToStart += 1;
    }
    const afterCycles = await historyState(page);
    row('undo/redo cycles through the controls', cycles + ' confirmed cycle(s) of 5 attempted'
        + (cycleOutcomes.length === 0 ? '' : ' | stopped at ' + cycleOutcomes.join(', '))
        + ' | ' + returnedToStart + ' cycle(s) returned the projection to the shape it started from (text,'
        + ' paragraph count and marked runs)');
    row('retention before the cycles', JSON.stringify(beforeCycles));
    row('retention after the cycles', JSON.stringify(afterCycles));
    row('restoration accumulated nothing', cycles === 0
        ? 'not measured (no confirmed restoration was available in this shape)'
        : beforeCycles.entries === afterCycles.entries
            && beforeCycles.retainedNodes === afterCycles.retainedNodes
            && beforeCycles.retainedPayloadBytes === afterCycles.retainedPayloadBytes
            ? 'yes | ' + cycles + ' confirmed cycle(s) left entries, retained nodes and retained payload bytes'
                + ' exactly where they started'
            : 'no | entries ' + beforeCycles.entries + ' -> ' + afterCycles.entries + ' | retainedNodes '
                + beforeCycles.retainedNodes + ' -> ' + afterCycles.retainedNodes + ' | retainedPayloadBytes '
                + beforeCycles.retainedPayloadBytes + ' -> ' + afterCycles.retainedPayloadBytes);
    // The replacement is proved by the page's own snapshot generation moving and the projection being written again,
    // not by the projection merely being non-empty - it was already non-empty before the gesture.
    let replacementOutcome = null;
    let replacementGeneration = 0;
    const replacement = await timedStage(
        page,
        async () => {
            replacementOutcome = await openDocument(page, WORKLOADS[0].source);
        },
        async () => {
            if (replacementOutcome.ok !== true) return 'refused: ' + replacementOutcome.code;
            if (replacementOutcome.snapshotGeneration <= replacementGeneration) return 'same-generation';
            if ((await projectionText(page)).length === 0) return 'projection-not-written';
            replacementGeneration = replacementOutcome.snapshotGeneration;
            return 'ok';
        },
        0,
        1,
    );
    row('replacing the document of a session that ' + (keyboardAccepted ? 'accepted edits' : 'refused every edit'),
        describeCell(replacement));
    const afterReplacement = await historyState(page);
    row('retention after the replacement', JSON.stringify(afterReplacement));
    row('replacement reports an original empty history', afterReplacement.undoGroups === 0
        && afterReplacement.entries === 0 && afterReplacement.documentTruncated === false
        ? (afterReplacement.truncated === false && afterReplacement.retiredGroups === 0
            ? 'yes | nothing has been evicted in this session at all, so there is no lifetime truncation to distinguish'
                + ' the replacement from'
            : 'yes | this document has never been evicted, even though the session\'s lifetime chain reports truncated '
                + afterReplacement.truncated + ' and retiredGroups ' + afterReplacement.retiredGroups)
        : 'no | ' + JSON.stringify(afterReplacement));
    // The detach control is the page's only way of ending a session, and this run has edited that session, so the
    // disposal row is about an edited session rather than a pristine one. The proof is the summary the page publishes
    // for the disposal rather than `true`, which could not fail.
    let detachSummary = null;
    const disposal = await timedStage(
        page,
        async () => {
            detachSummary = (await clickCommand(page, 'detach', 'summary')).summary;
        },
        async () => detachSummary === null
            ? null
            : (detachSummary.disposed === true && detachSummary.attached === false
                ? 'ok'
                : 'not-disposed'),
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
    row('heap observation', heap === null
        ? 'not measured (this Chromium exposes no heap figures); the retained payload and node accounting above is'
            + ' the history layer\'s own bookkeeping and is not a browser heap measurement'
        : JSON.stringify(heap) + ' | an observation of the browser process, distinct from the history layer\'s'
            + ' retained payload and node accounting above');

    return { name: fixture.name, identity: identity, digest: digest, keyboardAccepted: keyboardAccepted };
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
    row('samples', 'warmup ' + WARMUP + ' | measured ' + SAMPLES + ' | group walk cap ' + WALK_CAP
        + ' (allowance ' + ALLOWANCES.defaults.maxHistoryUndoGroups + ' + ' + PAST_GROUPS
        + ' past the first binding) | stage guard ' + GUARD_MS + ' ms | probe guard '
        + PROBE_GUARD_MS + ' ms');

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
        'every distribution. A distribution is built only from samples whose operation was confirmed by its own outcome',
        'proof (R1 F-D01): attempted, confirmed, other-outcome and guard-expiry counts are reported separately, a stage',
        'that was never attempted is `not measured`, never zero, and a stage whose proof never held within the guard is',
        'reported as such with its durations excluded from the distribution.',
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
        samples: { warmup: WARMUP, measured: SAMPLES, groupWalkCap: WALK_CAP, pastBindingGroups: PAST_GROUPS,
            guardMs: GUARD_MS, probeGuardMs: PROBE_GUARD_MS },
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

