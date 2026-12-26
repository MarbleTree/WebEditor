// WE-M1.4-P.4.3-R1 (WP-P43-03, revision 1): the corrected seven-stage baseline.
//
// Directive §2 (F01) asks for the *evidence* the P.4.3 baseline published to be trustworthy, not merely present. The
// P.4.3 run published real figures from a real browser, but several of its cells did not measure what their labels said
// they measured, and its completion evidence accepted a report the page had already published. This tool is that run
// corrected. What it fixes, one bullet per requirement:
//
//   * Applied, no-change and refused outcomes are distinguished. Every cell names the outcome it expects, and the
//     outcome breakdown the collector publishes for that cell is checked against it. A cell whose window held a
//     `no-change` where an `applied` was expected is reported as a path mismatch, never published as a figure.
//   * Each measured operation has a valid, representative precondition, established immediately before the
//     measurement and outside the measured window. Formatting is measured against content the precondition puts
//     into the state the operation needs, so a repeated iteration cannot silently degrade into a no-op.
//   * Clear formatting is measured against formatted content: the precondition selects the fixture's own marked
//     run, whose offsets are derived from the content items the fixture was built from, so the operation has marks
//     to remove and the selection is provably over the run its label names.
//   * Paste is separated from the insertion that keeps it a distinct browser gesture, and paragraph split and
//     paragraph merge are separate cells.
//   * Every measured operation is verified to have exercised its intended path: the window is emptied immediately
//     before the operation and read immediately after it, so the figures below come from exactly the samples this
//     cell's operation produced, and the sample count and outcome are asserted rather than assumed.
//   * A transaction outcome is not the whole of that verification. Each affected cell also reads back the effect the
//     operation is supposed to have - on the document, through the page's own projection, or on the logical selection,
//     through the page's own selection inspector - after the measurement and outside the timed span. A merge must
//     remove a block without deleting a character, a navigation must move the caret the layer owns, a multi-block
//     selection must cross a block boundary, and a load or a serialization must produce the document it names.
//   * An operation a fixture cannot exercise is published as not applicable, with the reason beside it, rather than
//     measured as something else: a single-block document has no block boundary for a multi-block selection to cross.
//   * Command completion is established from a fresh publication, never from a report cell that may still be holding
//     the previous command's envelope.
//
// What it deliberately does not do:
//
//   * It asserts nothing about duration. PF-4 in the Playground Verification Plan makes timing descriptive evidence
//     rather than a machine-dependent pass/fail signal, so a slow machine produces a slow report here, not a failure.
//     The checks are structural: that a fixture loaded, that a command published a fresh envelope, that the window
//     held the samples this cell claims, and that those samples ended in the outcome this cell claims.
//   * It does not fill in a stage the path never ran, and it does not invent transaction stages for an interaction
//     that dispatches no transaction. Navigation, selection, loading and serialization publish wall time only, with
//     the automation and host overhead named beside it, and their own cells prove the absence of a transaction.
//   * It does not claim any figure is user-visible latency. Every published figure carries the panel's own disclaimer,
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
//   PLAYGROUND_BENCH_OUT       where the machine-readable report is written; the default is the versioned evidence
//                            artifact under verification/, which is committed rather than ignored, and a companion
//                            markdown rendering of the same figures is written beside it
//   PLAYGROUND_BENCH_SHAPES    comma-separated shape ids, for a narrowed exploratory run; the recorded baseline uses
//                            every shape, and the report names the counts it actually used either way
//   PLAYGROUND_BENCH_OPERATIONS comma-separated operation ids, for the same kind of narrowed run; the recorded baseline
//                            uses every operation, and the report names the set it actually used
//   PLAYGROUND_BENCH_PREVIOUS a previously published report to carry this run's unchanged cells from. Only the cells
//                            this run measures are replaced; every carried cell keeps its own figures and names the
//                            run that produced it, and the run refuses to carry anything at all unless the served
//                            artifact digests of the two runs are identical.
import process from 'node:process';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { withPlaygroundHost } from './playground-host.mjs';

const engineRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(engineRoot, '..', '..');

const BENCH_PORT = Number(process.env.PLAYGROUND_BENCH_PORT ?? 5198);
const BENCH_URL = `http://127.0.0.1:${BENCH_PORT}`;
const WARMUP = Number(process.env.PLAYGROUND_BENCH_WARMUP ?? 3);
const MEASURED = Number(process.env.PLAYGROUND_BENCH_MEASURED ?? 15);
const OUT = process.env.PLAYGROUND_BENCH_OUT
    ?? join(repoRoot, 'verification', 'WE-M1.4-P.4.3-R1', 'p43-stages-r1.json');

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
 *
 * The returned `geometry` is what makes the formatting cells measurable at all (F01): a cell that selects "somewhere
 * in the first paragraph" cannot say whether it landed on marked or unmarked text, and a bold control over an already
 * bold run is a no-change, not a formatting measurement. The offsets below are the fixture's own, derived from the
 * content items it just built, so the selection each cell makes is provably over the run its label names.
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

    const first = blocks[0].content;
    let block0Chars = 0;
    let markedOffset = -1;
    let markedChars = 0;
    for (const item of first) {
        const marked = Array.isArray(item.marks) && item.marks.length > 0;
        if (marked && markedOffset < 0) {
            markedOffset = block0Chars;
            markedChars = item.text.length;
        }
        block0Chars += item.text.length;
    }
    if (markedOffset < 0) {
        throw new Error('the fixture published no marked run in its first paragraph; the formatting cells need one');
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
        geometry: {
            // The projection renders the section's blocks in order and every content item as its own text run, so a
            // flat walk of the projected text nodes reaches these offsets.
            block0Chars,
            plainChars: first[0].text.length,
            // Four graphemes inside the fixture's first, unmarked content item: enough for a selection the bold
            // control can act on, short enough to stay clear of the marked run that follows it.
            plainSelection: Math.min(4, first[0].text.length),
            markedOffset,
            markedChars,
            // The fixture's own paragraph midpoint: a split here is inside a paragraph rather than at its edge, which
            // is the case the directive asks the split cell to measure.
            splitOffset: Math.floor(block0Chars / 2),
            // What the projection is expected to show once the fixture is loaded. The closure's outcome checks read the
            // page back rather than trusting the load, so they need the fixture's own block and character counts.
            blocks: blockCount,
            textChars,
        },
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
 * Watch the page's report cell for *publications*, so a read can be attributed to the command that produced it.
 *
 * The page keeps only its most recent report, so two identical payloads are indistinguishable in the cell, and a
 * wait that only compares the cell's text against what it saw before can be satisfied by the previous command's
 * envelope when a control republishes the same payload (F01: "Establish fresh command-completion evidence rather
 * than accepting a potentially stale report based solely on its kind"). The observer counts writes to the cell
 * instead, so "the page published something new" is an observation rather than an inference from a text difference.
 *
 * Reinstalled after every navigation: the watch lives in the page, and a navigation takes the page with it.
 */
async function installReportWatch(page) {
    await page.evaluate(() => {
        const cell = document.querySelector('[data-role="playground-report"]');
        if (cell === null) throw new Error('the page published no report cell to watch');
        const state = { publications: 0 };
        window.__reportWatch = state;
        const observer = new MutationObserver((records) => {
            state.publications += records.length;
        });
        observer.observe(cell, { childList: true, characterData: true, subtree: true });
        return true;
    });
}

async function publicationCount(page) {
    return await page.evaluate(() => (window.__reportWatch === undefined ? -1 : window.__reportWatch.publications));
}

/**
 * Press one of the page's controls and read the envelope *this* press published.
 *
 * Strict by construction: the press is bracketed by a publication count, and the envelope is only accepted once the
 * observer has seen a write and that write parses to the kind asked for. There is no mode in which an envelope already
 * sitting in the cell is accepted. A control this run expects to publish a fresh payload but publishes nothing new
 * fails the cell with that reason, and the reason is published beside the cell rather than being smoothed over.
 *
 * Pressed programmatically rather than with a pointer, exactly as the Playwright suite presses its command controls:
 * a real click would move Chromium's caret into the button. The formatting control's caret is established by real
 * shift-navigation first, so the command still dispatches against a selection the layer owns.
 */
async function clickCommand(page, command, argument, kind) {
    const selector = argument === undefined
        ? `[data-command="${command}"]`
        : `[data-command="${command}"][data-argument="${argument}"]`;
    const before = await publicationCount(page);
    if (before < 0) throw new Error('the report watch is not installed on this page');
    await page.evaluate((target) => {
        const button = document.querySelector(target);
        if (button === null) throw new Error(`no ${target} control on the page`);
        button.click();
    }, selector);
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
        if (await publicationCount(page) > before) {
            const text = await reportText(page);
            if (text !== '') {
                let parsed;
                try {
                    parsed = JSON.parse(text);
                } catch {
                    // The cell can be read mid-write; the next poll reads the settled value.
                    parsed = null;
                }
                if (parsed !== null && parsed.kind === kind) return parsed;
            }
        }
        // A palette envelope or another report can land between the press and the response; the Playwright
        // suite skips the same reports, and this run keeps waiting rather than reading the wrong envelope.
        await new Promise((done) => setTimeout(done, 25));
    }
    throw new Error(`the ${command} control published no fresh ${kind} envelope`);
}

async function statusValue(page, field) {
    return await page.evaluate((wanted) => {
        const cell = document.querySelector(`[data-role="playground-status-compact-value"][data-field="${wanted}"]`);
        return cell === null ? null : cell.textContent;
    }, field);
}

/**
 * Press a control whose payload may repeat, and settle on an observation of the page instead of on its report cell.
 *
 * Reopening the same document publishes the same outcome envelope twice, and the page keeps only its most recent
 * report, so there is nothing in the cell to wait for. The page's own status strip is observed instead: a document
 * load moves the projection generation, which is the page saying the load completed.
 */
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
 * Empty the collector's window and prove it is empty.
 *
 * This is the F01 discipline: the window is the thing the figures describe, so it is established by observation
 * (`total === 0` after the clear) rather than by trusting that the control ran.
 */
async function clearWindow(page) {
    const cleared = await clickCommand(page, 'performance-clear', undefined, 'performance-clear');
    if (cleared.performanceClear?.ok !== true) {
        throw new Error(`the window control refused: ${JSON.stringify(cleared).slice(0, 200)}`);
    }
    const probe = await clickCommand(page, 'performance', undefined, 'performance');
    if (probe.performance.total !== 0) {
        throw new Error(`the window control left ${probe.performance.total} sample(s) in the window`);
    }
}

/** Read the panel the developer reads. The window's contents are checked by the caller that claims them. */
async function readWindow(page) {
    return (await clickCommand(page, 'performance', undefined, 'performance')).performance;
}

/**
 * What the editing layer says it just did.
 *
 * A keystroke that reaches no transaction leaves an empty window, which is indistinguishable from a keystroke that
 * never arrived. The editing report's `last*` block is the single most recent intent, so it separates the two: no
 * intent at all, an intent that was refused before dispatch, or a dispatch whose outcome was not the one expected.
 */
async function editingDiagnosis(page) {
    const envelope = await clickCommand(page, 'editing', undefined, 'editing').catch(() => null);
    const editing = envelope?.editing;
    if (editing === undefined) return 'the editing report was not available';
    return `last gesture ${editing.lastGesture || 'none'}, dispatched ${editing.lastDispatched}, `
        + `status ${editing.lastStatus || 'none'}, code ${editing.lastCode ?? 'none'}, `
        + `detail ${String(editing.detail ?? '').slice(0, 120)}, counters dispatched ${editing.dispatched}, `
        + `refused ${editing.refused}, duplicates suppressed ${editing.duplicatesSuppressed}, `
        + `ownership refusals ${editing.ownershipRefusals}`;
}

/**
 * What the page is currently projecting: its block count and its projected character count.
 *
 * This is the projection the reader sees, read through the roles the renderer itself stamps (`data-we-role="block"`),
 * so the closure's outcome checks compare an operation's effect against the same surface the operation acted on. It
 * dispatches nothing, so it can sit beside a measurement without becoming part of it.
 */
async function projectionShape(page) {
    return await page.evaluate(() => {
        const flow = document.querySelector('#we-playground-stage div.we-flow');
        if (flow === null) return null;
        return {
            blocks: flow.querySelectorAll('[data-we-role="block"]').length,
            textChars: (flow.textContent ?? '').length,
        };
    });
}

/**
 * Wait until the projection on the page is the fixture the next precondition is about to act on.
 *
 * A document load reports itself complete by moving the projection generation, and the generation moves before the
 * rebuilt DOM is attached. On a 120-block fixture that gap is wide enough that a precondition can otherwise be
 * established against a projection that is not there yet, which the run reports as "no caret point" while the page is
 * merely still rendering. The wait reads the same projection the operation acts on, so the precondition is established
 * against the fixture rather than against a half-built document. It dispatches nothing, so it can sit beside a
 * measurement without becoming part of it.
 */
async function settleProjection(page, geometry) {
    const deadline = Date.now() + 20_000;
    for (;;) {
        const shape = await projectionShape(page);
        if (shape !== null && shape.blocks === geometry.blocks && shape.textChars === geometry.textChars) return true;
        if (Date.now() >= deadline) {
            throw new Error('the projection did not settle on the fixture\'s '
                + `${geometry.blocks} block(s) and ${geometry.textChars} character(s); it holds `
                + `${shape === null ? 'no flow root' : `${shape.blocks} block(s), ${shape.textChars} character(s)`}`);
        }
        await new Promise((done) => setTimeout(done, 25));
    }
}

// The payload the page's own open control is armed with for the shape currently being measured. It is kept here rather
// than passed down so the published report does not carry a copy of the document it describes.
let armedPayload = '';

/** Arm the page's open control. Assigned through `value`, never typed: focusing the control would move the caret. */
async function armOpenControl(page) {
    await page.evaluate((value) => {
        const control = document.querySelector('#we-playground-open');
        if (control === null) throw new Error('no open control');
        control.value = value;
    }, armedPayload);
}

/**
 * Re-open the fixture and prove the page holds it.
 *
 * `reloadThroughPageControl` proves a load by the projection generation moving, and the generation can move for a load
 * that produced nothing: when the page's session has been reset underneath the run - the diagnostics show a fresh
 * `session-initialize` with no document, and the open control's payload has gone with it - the click lands on an empty
 * control, the generation still moves, and every later cell of that shape would then measure a page that holds no
 * document at all. So the control is re-armed, the open is pressed, and the projection is waited for; the open is retried
 * rather than a cell being skipped because the page had quietly forgotten the fixture.
 */
async function openFixture(page, geometry) {
    let lastEvidence = '';
    for (let attempt = 1; attempt <= 3; attempt += 1) {
        await armOpenControl(page);
        const before = await statusValue(page, 'projectionGeneration');
        await page.evaluate(() => {
            const button = document.querySelector('[data-command="openSupplied"]');
            if (button === null) throw new Error('no openSupplied control on the page');
            button.click();
        });
        const deadline = Date.now() + 20_000;
        let generationMoved = false;
        while (Date.now() < deadline) {
            const now = await statusValue(page, 'projectionGeneration');
            if (now !== null && now !== before) generationMoved = true;
            if (generationMoved) {
                const shape = await projectionShape(page);
                if (shape !== null && shape.blocks === geometry.blocks && shape.textChars === geometry.textChars) {
                    return true;
                }
            }
            await new Promise((done) => setTimeout(done, 25));
        }
        const shape = await projectionShape(page);
        lastEvidence = `attempt ${attempt}: generation ${before} -> ${await statusValue(page, 'projectionGeneration')}, `
            + `projection holds ${shape === null ? 'no flow root' : `${shape.blocks} block(s), `
            + `${shape.textChars} character(s)}`}`;
    }
    throw new Error('the page did not open the fixture\'s '
        + `${geometry.blocks} block(s) and ${geometry.textChars} character(s) after 3 attempt(s); ${lastEvidence}`);
}

/**
 * The retained logical selection, read through the page's own selection inspector.
 *
 * P.2c WP6 gives the developer a control that performs nothing: the request `{"action":"inspect"}` asks the controller
 * for the selection its own mouse and keyboard left behind, and the record it publishes is scalars only - the two
 * canonical container paths, the two offsets, the direction and the collapse state. That is the existing readback for
 * "what the layer thinks the selection is", so the closure's navigation and multi-block checks use it rather than
 * inventing an inspection surface of their own.
 *
 * The press is bracketed by a sentinel exactly as the Playwright selection suite brackets it: two identical inspect
 * requests publish identical payloads, and the page writes nothing to its report cell when the payload does not change,
 * so a wait on the cell could otherwise be satisfied by the previous inspect. The canonical view the `inspect` control
 * publishes always differs from a selection record, so pressing it first puts a known kind in the cell, and the record
 * below can only be this press's.
 */
async function inspectSelection(page) {
    await page.evaluate(() => {
        const control = document.querySelector('#we-playground-selection');
        if (control === null) throw new Error('the page published no selection control');
        // Assigned through `value`, never through Playwright's fill(): focusing the control would move Chromium's
        // caret into it, and the layer would then refuse a selection outside the projection and overwrite the state
        // this read is asking about.
        control.value = '{"action":"inspect"}';
    });
    await clickCommand(page, 'inspect', undefined, 'inspect');
    await page.evaluate(() => {
        const button = document.querySelector('[data-command="selection"]');
        if (button === null) throw new Error('the page published no selection command');
        button.click();
    });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
        const text = await reportText(page);
        if (text !== '') {
            let parsed;
            try {
                parsed = JSON.parse(text);
            } catch {
                parsed = null;
            }
            if (parsed !== null && parsed.kind === 'selection') return parsed.selection;
        }
        await new Promise((done) => setTimeout(done, 25));
    }
    throw new Error('the selection inspector published no record');
}

/**
 * The selection once the page has settled on one.
 *
 * A keystroke reaches the controller through an asynchronous `selectionchange`, so the first reading after a navigation
 * can still be the position before it. Two consecutive agreeing readings are what this run means by "the" selection;
 * every attempt is an `inspect`, which performs nothing, so the retry can never manufacture the state it waits for.
 */
async function settledSelection(page) {
    let previous = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
        const record = await inspectSelection(page);
        if (previous !== null && record.available === true
            && record.anchorContainerPath === previous.anchorContainerPath
            && record.anchorOffset === previous.anchorOffset
            && record.focusContainerPath === previous.focusContainerPath
            && record.focusOffset === previous.focusOffset
            && record.direction === previous.direction) {
            return record;
        }
        previous = record;
    }
    return previous;
}

/** The block index inside a canonical container path spelled `sections/0, blocks/3`. */
function blockIndex(containerPath) {
    if (typeof containerPath !== 'string') return null;
    const steps = containerPath.split(', ');
    const last = steps[steps.length - 1];
    const index = Number(last.slice(last.indexOf('/') + 1));
    return Number.isFinite(index) ? index : null;
}

/** A retained selection, said the short way the report says it. */
function describeSelection(record) {
    if (record === null || record.available !== true) {
        return record === null ? 'no record' : `no retained selection (${record.code ?? 'none'})`;
    }
    return `${record.anchorContainerPath} @${record.anchorOffset} -> ${record.focusContainerPath} @${record.focusOffset}`
        + ` (${record.direction})`;
}

/**
 * The browser's own caret, read without the bridge.
 *
 * The selection inspector reports what the editing layer retained; this reports what Chromium itself holds. They
 * normally agree, and when a navigation cell fails the difference between them is the whole diagnosis: a caret the
 * browser never moved is a product finding, while a caret the browser moved and the layer did not is a readback one.
 */
async function nativeCaret(page) {
    return await page.evaluate(() => {
        const selection = document.getSelection();
        const flow = document.querySelector('#we-playground-stage div.we-flow');
        if (selection === null || selection.anchorNode === null) return null;
        return {
            insideProjection: flow !== null && flow.contains(selection.anchorNode),
            offset: selection.anchorOffset,
            collapsed: selection.isCollapsed,
        };
    });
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
        const locate = () => {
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
        };
        let found = locate();
        if (found === null) return null;
        // A single long paragraph's midpoint sits below the viewport, and a click outside the viewport is not a click
        // inside the projection: the browser resolves the caret somewhere else entirely and the layer refuses it as
        // `playground.selectionOutsideProjection`. The page is scrolled the way a person reading a long document
        // scrolls it, and the point is taken again in the scrolled frame so the pointer really lands on the boundary.
        const margin = 8;
        if (found.y < margin || found.y > window.innerHeight - margin) {
            const documentY = found.y + window.scrollY;
            window.scrollTo(0, Math.max(0, documentY - Math.floor(window.innerHeight / 2)));
            found = locate();
        }
        return found;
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
 * @param precede Establishes the precondition for one repetition, immediately before it is measured. Runs outside the
 *     measured window and outside the timed span, so it can neither add a sample to the figures nor inflate them. It
 *     runs after the fixture has been reloaded, so every repetition measures the same state rather than the state the
 *     previous repetition left behind (F01: a valid, representative precondition per measured operation).
 * @param measure The one operation this cell measures. This is the only thing inside the timed span.
 * @param transaction Whether this interaction dispatches a canonical transaction at all. Navigation, selection,
 *     loading and serialization do not, so their cells publish wall time only; the cell proves the absence by reading
 *     an empty window after the operation rather than asserting it in prose (F08's discipline).
 * @param expectedStatus The outcome the retained sample must end in. `applied`, `no-change` and a refusal are
 *     different measurements of different work (F01), so a cell states which one it means and is checked against it.
 * @param applicable Whether this fixture can exercise this operation at all. A cell that cannot is published as not
 *     applicable with the reason beside it, never measured as a different operation.
 * @param observe Reads the state the operation is about to act on, through the page's own projection or selection
 *     inspector. It runs after the precondition and outside the timed span, so it can neither add a sample to the
 *     figures nor inflate them.
 * @param verify Reads the state again after the measurement and compares the two. A transaction that ended in the
 *     expected outcome but did not do the work its label names - a merge that deleted a character instead of a
 *     boundary, a navigation that left the caret where it was - is reported as a mismatch, and the evidence a cell
 *     did publish is kept beside its figures.
 */
const OPERATIONS = [
    { id: 'insertText', label: 'Text insertion at a caret', transaction: true, expectedStatus: 'applied',
        precede: async (page, g) => { await caretPoint(page, 40); },
        measure: async (page, g) => { await page.keyboard.type('x'); } },
    { id: 'backspace', label: 'Backspace deletion', transaction: true, expectedStatus: 'applied',
        precede: async (page, g) => { await caretPoint(page, 60); },
        measure: async (page, g) => { await page.keyboard.press('Backspace'); } },
    { id: 'deleteForward', label: 'Forward deletion', transaction: true, expectedStatus: 'applied',
        precede: async (page, g) => { await caretPoint(page, 20); },
        measure: async (page, g) => { await page.keyboard.press('Delete'); } },
    // The split is measured on its own, at a caret the precondition puts at the fixture's own paragraph midpoint.
    { id: 'splitParagraph', label: 'Paragraph split at a caret inside a paragraph', transaction: true,
        expectedStatus: 'applied',
        precede: async (page, g) => { await caretPoint(page, g.splitOffset); },
        measure: async (page, g) => { await page.keyboard.press('Enter'); } },
    // A merge is only reachable from a paragraph start, so the precondition creates the boundary the measured keystroke
    // then removes. The split belongs to the precondition, not to the measurement: the window this cell publishes
    // holds the merge alone, which is what the P.4.3 run's paired cell could not say (F01).
    { id: 'mergeParagraph', label: 'Paragraph merge at a paragraph start', transaction: true, expectedStatus: 'applied',
        precede: async (page, g) => {
            await caretPoint(page, g.splitOffset);
            await page.keyboard.press('Enter');
            // The split puts the new paragraph's first character at the fixture's own split offset, so this caret is
            // at the paragraph start the measured Backspace removes. One offset further in would delete a character
            // instead of merging, which is a different operation and would be published as this one.
            await caretPoint(page, g.splitOffset);
        },
        measure: async (page, g) => { await page.keyboard.press('Backspace'); },
        // The outcome the label claims, read back rather than inferred from the outcome the collector published: the
        // boundary is gone and no character went with it.
        observe: async (page, g) => await projectionShape(page),
        verify: async (page, g, before, measured) => {
            const after = await projectionShape(page);
            if (before === null || after === null) {
                return { ok: false, evidence: 'the page projected no flow root to count blocks against' };
            }
            if (after.blocks !== before.blocks - 1) {
                return { ok: false, evidence: `the merge left ${after.blocks} block(s) where the precondition had `
                    + `${before.blocks}; the measured keystroke was expected to remove exactly one boundary` };
            }
            if (after.textChars !== before.textChars) {
                return { ok: false, evidence: `the merge changed the projected text from ${before.textChars} `
                    + `character(s) to ${after.textChars}; a merge that deletes or inserts characters is not the `
                    + `operation this cell labels` };
            }
            return { ok: true, evidence: `blocks ${before.blocks} -> ${after.blocks}, projected text unchanged `
                + `at ${after.textChars} character(s)` };
        } },
    // Bold over text the fixture leaves unmarked, re-established every iteration. The P.4.3 cell selected the fixture's
    // bold run instead, so its first iteration applied and every later one was a no-change published as if it were
    // the cost of formatting.
    { id: 'formatBold', label: 'Inline formatting (bold over an unmarked selection)', transaction: true,
        expectedStatus: 'applied',
        precede: async (page, g) => { await selectForward(page, 0, g.plainSelection); },
        measure: async (page, g) => { await clickCommand(page, 'format', 'bold', 'format'); } },
    // "Paragraph formatting" in the directive's §4 list maps to the paragraph-level operations this milestone owns:
    // split, merge and clear-formatting. Paragraph *alignment* authoring is not implemented (deferred to M2), and the
    // report says so rather than measuring something else and calling it alignment.
    // Clear formatting is measured against formatted content: the selection is the fixture's own bold run.
    { id: 'clearFormat', label: 'Clear formatting over the fixture marked run', transaction: true,
        expectedStatus: 'applied',
        precede: async (page, g) => { await selectForward(page, g.markedOffset, g.markedChars); },
        measure: async (page, g) => { await clickCommand(page, 'clearFormat', undefined, 'format'); } },
    { id: 'navigateHorizontal', label: 'Horizontal navigation (one grapheme)', transaction: false,
        precede: async (page, g) => { await caretPoint(page, 0); },
        measure: async (page, g) => { await page.keyboard.press('ArrowRight'); },
        // A wall figure over a caret that never moved would be a measurement of nothing, so the cell reads the logical
        // selection the layer retained on both sides of the keystroke.
        observe: async (page, g) => await settledSelection(page),
        verify: async (page, g, before, measured) => {
            const after = await settledSelection(page);
            if (before === null || before.available !== true) {
                return { ok: false, evidence: `the precondition caret was not a retained logical selection: `
                    + `${describeSelection(before)}` };
            }
            if (after.available !== true) {
                return { ok: false, evidence: `the navigation left no retained logical selection: ${describeSelection(after)}` };
            }
            if (after.collapsed !== true) {
                return { ok: false, evidence: `the navigation left a ${after.direction} selection where a caret was `
                    + `expected: ${describeSelection(after)}` };
            }
            if (after.anchorContainerPath !== before.anchorContainerPath) {
                return { ok: false, evidence: `one grapheme right changed the container from `
                    + `${before.anchorContainerPath} to ${after.anchorContainerPath}: ${describeSelection(after)}` };
            }
            if (after.focusOffset !== before.focusOffset + 1) {
                return { ok: false, evidence: `the caret went from offset ${before.focusOffset} to ${after.focusOffset}; `
                    + `one grapheme was expected: ${describeSelection(before)} -> ${describeSelection(after)}` };
            }
            return { ok: true, evidence: `logical caret ${before.anchorContainerPath} @${before.anchorOffset} -> `
                + `${after.anchorContainerPath} @${after.anchorOffset}` };
        } },
    { id: 'navigateVertical', label: 'Vertical navigation (one visual line)', transaction: false,
        precede: async (page, g) => { await caretPoint(page, 0); },
        measure: async (page, g) => { await page.keyboard.press('ArrowDown'); },
        observe: async (page, g) => await settledSelection(page),
        verify: async (page, g, before, measured) => {
            const after = await settledSelection(page);
            if (before === null || before.available !== true) {
                return { ok: false, evidence: `the precondition caret was not a retained logical selection: `
                    + `${describeSelection(before)}` };
            }
            if (after.available !== true) {
                return { ok: false, evidence: `the navigation left no retained logical selection: ${describeSelection(after)}` };
            }
            if (after.collapsed !== true) {
                return { ok: false, evidence: `the navigation left a ${after.direction} selection where a caret was `
                    + `expected: ${describeSelection(after)}` };
            }
            // Down one visual line in a flow document is later in document order: a later block, or a larger offset
            // inside the same one. Which of the two it is depends on the shape, so the check is on the order rather
            // than on a predicted offset this layer does not own.
            const beforeBlock = blockIndex(before.anchorContainerPath);
            const afterBlock = blockIndex(after.anchorContainerPath);
            if (beforeBlock === null || afterBlock === null) {
                return { ok: false, evidence: `the selection endpoints carried no block index to compare: `
                    + `${describeSelection(before)} -> ${describeSelection(after)}` };
            }
            // The browser's own caret is read as well as the layer's retained selection, because the two say different
            // things about a failure: this one says where Chromium itself put the caret, which decides whether an
            // unmoved caret is a property of the document or an artefact of reading only the layer.
            const native = await nativeCaret(page);
            const nativeText = native === null
                ? 'the browser published no selection'
                : `the browser's own caret sits at offset ${native.offset} within its own text node `
                + `(inside the projection: ${native.insideProjection})`;
            if (afterBlock < beforeBlock
                || (afterBlock === beforeBlock && after.focusOffset <= before.focusOffset)) {
                return { ok: false, evidence: `ArrowDown did not move the caret down: `
                    + `${describeSelection(before)} -> ${describeSelection(after)}; ${nativeText}` };
            }
            return { ok: true, evidence: `logical caret ${before.anchorContainerPath} @${before.anchorOffset} -> `
                + `${after.anchorContainerPath} @${after.anchorOffset}, later in document order; ${nativeText}` };
        } },
    { id: 'selectMultiBlock', label: 'Multi-block selection by Shift+navigation', transaction: false,
        // A single-block fixture has no second block, so there is no boundary this interaction could cross. Measuring
        // it anyway would publish a wall figure for an operation the shape cannot exercise.
        applicable: (g) => g.blocks > 1,
        // The caret goes at the last grapheme of the fixture's first paragraph, and the two navigations this cell
        // performs are the paragraph boundary itself. Extending from offset 0 with Shift+ArrowDown was tried and is
        // not the same operation: on a shape whose first paragraph wraps to more than one visual line, ArrowDown moves
        // the caret to the next *line* and leaves both endpoints inside block 0 - a single-block selection published
        // under this label. One ArrowRight was also tried: at a paragraph end it stops at that paragraph's own trailing
        // boundary, still inside block 0, so the second one is what reaches the next block.
        precede: async (page, g) => { await caretPoint(page, g.block0Chars - 1); },
        measure: async (page, g) => {
            await page.keyboard.down('Shift');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.up('Shift');
        },
        observe: async (page, g) => await settledSelection(page),
        verify: async (page, g, before, measured) => {
            const after = await settledSelection(page);
            if (after.available !== true) {
                return { ok: false, evidence: `the interaction left no retained logical selection: ${describeSelection(after)}` };
            }
            if (after.collapsed === true) {
                return { ok: false, evidence: `the interaction left a collapsed selection, so nothing was selected: `
                    + `${describeSelection(after)}` };
            }
            if (after.anchorContainerPath === after.focusContainerPath) {
                return { ok: false, evidence: `both endpoints sit in ${after.anchorContainerPath}, so the selection `
                    + `crosses no block boundary: ${describeSelection(after)}` };
            }
            return { ok: true, evidence: `selection crosses a block boundary: ${describeSelection(after)}` };
        } },
    // The session keeps one intent slot, and a clipboard dispatch whose gesture and generation pair match the slot it
    // just wrote is suppressed as the same browser gesture arriving twice (an accepted P.3 contract, directive §8.3).
    // A keystroke between pastes makes each repetition a distinct pair, so the paste really is dispatched again. F01
    // separates the two: that keystroke belongs to the precondition, so the window this cell publishes holds the
    // paste alone and the insertion is not silently folded into its figures.
    { id: 'pastePlainText', label: 'Plain-text paste (separating keystroke outside the window)', transaction: true,
        expectedStatus: 'applied',
        precede: async (page, g) => {
            await caretPoint(page, 30);
            await page.keyboard.type('x');
        },
        measure: async (page, g) => { await pasteText(page, 'pasted'); } },
    { id: 'loadDocument', label: 'Document loading through the page control', transaction: false,
        // The control this cell presses opens whatever the page's open control is holding, so the cell arms it first:
        // measuring an open of an empty control would time the page forgetting the document, not loading it.
        precede: async (page, g) => { await armOpenControl(page); },
        measure: async (page, g) => { await reloadThroughPageControl(page); },
        // The load's own completion signal is the projection generation moving; what it must have produced is the
        // fixture. Both are read, and the second is read from the projection rather than assumed from the first.
        observe: async (page, g) => await projectionShape(page),
        verify: async (page, g, before, measured) => {
            // The load's completion signal is the projection generation moving, and the rebuilt DOM can attach after it.
            // The wait sits outside the timed span, so it neither lengthens the load's figure nor hides a load that never
            // produced the fixture - the comparison below is what reports that.
            await settleProjection(page, g).catch(() => false);
            const after = await projectionShape(page);
            if (after === null) {
                return { ok: false, evidence: 'the page projected no flow root to compare the load against' };
            }
            if (after.blocks !== g.blocks) {
                return { ok: false, evidence: `the reload projected ${after.blocks} block(s), expected the fixture's `
                    + `${g.blocks}` };
            }
            if (after.textChars !== g.textChars) {
                return { ok: false, evidence: `the reload projected ${after.textChars} character(s), expected the `
                    + `fixture's ${g.textChars}` };
            }
            return { ok: true, evidence: `reloaded projection holds the fixture's ${after.blocks} block(s) and `
                + `${after.textChars} character(s)` };
        } },
    { id: 'serializeDocument', label: 'Canonical serialization through the page control', transaction: false,
        precede: async (page, g) => {},
        // The envelope this press published is the result, so it is kept rather than re-read: a second press would
        // measure a serialization the cell never claimed.
        measure: async (page, g) => await clickCommand(page, 'export', undefined, 'export'),
        verify: async (page, g, before, measured) => {
            if (measured === null || measured.kind !== 'export') {
                return { ok: false, evidence: `the press published no export envelope (${measured === null ? 'nothing'
                    : measured.kind})` };
            }
            if (measured.ok !== true) {
                return { ok: false, evidence: `the export envelope refused: ok ${measured.ok}, findings `
                    + `${JSON.stringify(measured.findings).slice(0, 160)}` };
            }
            if (!(measured.chars > 0) || measured.bytes < measured.chars) {
                return { ok: false, evidence: `the export reported ${measured.chars} character(s) and `
                    + `${measured.bytes} byte(s)` };
            }
            const projected = await projectionShape(page);
            if (projected !== null && measured.chars < projected.textChars) {
                return { ok: false, evidence: `the export carried ${measured.chars} character(s) but the loaded `
                    + `document projects ${projected.textChars}; it is not a serialization of this document` };
            }
            return { ok: true, evidence: `canonical export ok: ${measured.chars} character(s), ${measured.bytes} `
                + `byte(s), preview ${measured.previewChars} of them${measured.previewTruncated ? ' (truncated view, '
                + 'the document itself is not)' : ''}` };
        } },
];

// ------------------------------------------------------------- window priming

/**
 * Put a known, countable number of samples in the window, and prove they are there.
 *
 * Two formatting operations over the same two graphemes are net-zero for the document, so priming cannot change what a
 * later cell measures, and it dispatches exactly two transactions, so it cannot be mistaken for the operation under
 * test. It exists for two reasons. It gives the run a window whose size it can assert rather than infer, and it makes
 * consecutive window reads distinguishable: an empty window publishes an identical payload every time, so a run that
 * only ever read empty windows could not tell one read from another, which is exactly the stale-report failure F01
 * names.
 */
async function primeWindow(page) {
    await selectForward(page, 0, 2);
    await clickCommand(page, 'format', 'bold', 'format');
    await selectForward(page, 0, 2);
    await clickCommand(page, 'clearFormat', undefined, 'format');
}

async function pressWindowClear(page) {
    const cleared = await clickCommand(page, 'performance-clear', undefined, 'performance-clear');
    if (cleared.performanceClear?.ok !== true) {
        throw new Error(`the window control refused: ${JSON.stringify(cleared).slice(0, 200)}`);
    }
}

// ------------------------------------------------------------------ aggregation

/**
 * Nearest-rank percentile over a sorted window, and the aggregate the milestone asks a cell to publish.
 *
 * The method is the collector's own (`ceil(p/100 * n)`, one-based, clamped), restated here because these figures are
 * aggregated over one retained sample per iteration rather than over one window of many: the same rule has to produce
 * the same kind of row, or the two would not be comparable. A stage no iteration reached reports `measured: 0` with
 * `notMeasured` naming how many skipped it, never a duration of zero (F02's distinction).
 */
function aggregate(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const rank = (percentile) => sorted.length === 0
        ? 0
        : sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1))];
    let sum = 0;
    for (const value of sorted) sum += value;
    return {
        samples: sorted.length,
        minMs: sorted.length === 0 ? 0 : sorted[0],
        medianMs: rank(50),
        p95Ms: rank(95),
        maxMs: sorted.length === 0 ? 0 : sorted[sorted.length - 1],
        sumMs: sum,
    };
}

function describe(samples) {
    const stats = aggregate(samples);
    return { count: stats.samples, median: stats.medianMs, p95: stats.p95Ms, max: stats.maxMs, min: stats.minMs };
}

// --------------------------------------------------------------------- the cell

/**
 * Measure one (shape, operation) cell.
 *
 * The document is re-opened through the page's own control before every cell, and the open is proven by reading the
 * projection back, so each cell starts from the fixture rather than from whatever the previous cell did to it. Each
 * iteration then primes and empties the window, establishes its own precondition, and performs the one operation this
 * cell measures; the window is read immediately afterwards and must hold exactly that one sample, ending in exactly the
 * outcome the cell names. That is what makes the figures below attributable to the operation its label names rather than
 * to whatever the window happened to accumulate.
 */
async function measureCell(page, operation, geometry) {
    // A fixture this layer will not load, or a state this cell cannot establish, is reported as skipped with what the
    // page actually shows beside it - never measured as zero and never fatal to the run, because the point of the
    // matrix is to record what the layer does.
    if (operation.applicable !== undefined && !operation.applicable(geometry)) {
        // Not applicable is a different answer from skipped: nothing failed, the shape simply cannot exercise this
        // operation, and the cell says which part of the shape decides that.
        return { notApplicable: `${operation.label} needs more than one block; this fixture projects `
            + `${geometry.blocks} block(s) carrying ${geometry.textChars} character(s)` };
    }
    try {
        await openFixture(page, geometry);
        await operation.precede(page, geometry);
    } catch (failure) {
        const observed = await page.evaluate(() => {
            const root = document.querySelector('#we-playground-stage div.we-flow');
            return root === null ? 'the page published no projection root'
                : `${(root.textContent ?? '').length} character(s) projected`;
        });
        const diagnostics = await clickCommand(page, 'diagnostics', undefined, 'diagnostics').catch(() => null);
        const records = diagnostics?.diagnostics ?? [];
        const last = records.length === 0 ? null : records[records.length - 1];
        return {
            skipped: `${failure.message}; ${observed}`
                + (last === null ? '' : `; the page's last diagnostic: ${last.kind} ${last.code ?? ''} `
                    + `${String(last.detail ?? '').slice(0, 160)}`),
        };
    }

    for (let attempt = 0; attempt < WARMUP; attempt += 1) {
        await openFixture(page, geometry);
        await pressWindowClear(page);
        await primeWindow(page);
        await operation.precede(page, geometry);
        await pressWindowClear(page);
        await operation.measure(page, geometry);
    }

    // PF-1: the warm-up is discarded from the recorded figures. It is discarded by never being read, rather than by
    // emptying a window at the end, because every iteration already isolates its own window.
    if (process.env.PLAYGROUND_BENCH_DEBUG) {
        await pressWindowClear(page);
        await primeWindow(page);
        const probe = await readWindow(page);
        console.log(`      [debug] ${operation.id}: primed window holds ${probe.total} sample(s), `
            + `outcomes ${JSON.stringify(probe.outcomes)}`);
    }

    const stageValues = new Map();
    const stageLabels = new Map();
    const stageOrder = [];
    const residuals = [];
    const statuses = new Map();
    const wall = [];
    let verified = 0;
    let mismatch = null;
    let disclaimer = '';
    let clockMs = 0;
    let outcomeEvidence = '';
    let outcomeChecked = 0;

    for (let attempt = 0; attempt < MEASURED; attempt += 1) {
        // F01: the precondition belongs to the repetition, not to the cell. The fixture is reloaded first so every
        // iteration measures the same state the previous one started from, rather than the state the previous one
        // left behind. A split cell that accumulated a paragraph per iteration, or a deletion cell that shrank the
        // document by a character per iteration, would be measuring a different document each time. The open is then
        // proven by reading the projection back: the generation that signals a load moves before the DOM rebuilt from
        // it is attached, and can move for an open that produced nothing at all once the page's session has been reset
        // underneath the run, so a precondition is never established against a half-built document or no document.
        await openFixture(page, geometry);
        await pressWindowClear(page);
        await primeWindow(page);

        // The primed window is read so its size is an observation rather than an assumption, and so the read that
        // follows the measured operation is attributable to that operation: the two payloads differ by construction.
        const primed = await readWindow(page);
        if (primed.total !== 2 || primed.retained !== 2) {
            mismatch = `iteration ${attempt + 1}: the primed window held ${primed.total} sample(s) `
                + `(retained ${primed.retained}), expected exactly 2`;
            break;
        }

        await operation.precede(page, geometry);

        // The state the operation is about to act on, read through the page's own inspection interfaces. It sits
        // outside the timed span on purpose: it can neither add a sample to the window nor inflate the figure below.
        const before = operation.observe === undefined
            ? null
            : await operation.observe(page, geometry);

        await pressWindowClear(page);

        const started = Date.now();
        const measured = await operation.measure(page, geometry);
        wall.push(Date.now() - started);

        // The window is read immediately after the operation, so the sample below is this iteration's and nothing
        // else's. These checks are the F01 path verification: the operation ran, it ran exactly once, and it ended
        // the way this cell says it did.
        const panel = await readWindow(page);
        if (operation.transaction) {
            if (panel.total !== 1 || panel.retained !== 1) {
                mismatch = `iteration ${attempt + 1}: the window held ${panel.total} sample(s) `
                    + `(retained ${panel.retained}), expected exactly 1`;
                break;
            }
            if (panel.outcomes.length !== 1 || panel.outcomes[0].status !== operation.expectedStatus
                || panel.outcomes[0].samples !== 1) {
                mismatch = `iteration ${attempt + 1}: the retained sample ended in `
                    + `${JSON.stringify(panel.outcomes)}, expected ${operation.expectedStatus}`;
                break;
            }
            statuses.set(panel.outcomes[0].status, (statuses.get(panel.outcomes[0].status) ?? 0) + 1);
        } else if (panel.total !== 0) {
            mismatch = `iteration ${attempt + 1}: a non-transaction interaction recorded ${panel.total} sample(s), `
                + `expected none; outcomes ${JSON.stringify(panel.outcomes)}`;
            break;
        }

        if (operation.verify !== undefined) {
            // The outcome the label claims, read back after the measurement and outside the timed span. A sample that
            // ended in the expected status without doing the work the cell names is a mismatch, not a figure: the
            // collector can say a transaction applied without saying which boundary, character or caret it moved.
            const check = await operation.verify(page, geometry, before, measured);
            if (check.ok !== true) {
                mismatch = `iteration ${attempt + 1}: the operation did not produce its stated outcome - `
                    + `${check.evidence}`;
                break;
            }
            outcomeEvidence = check.evidence;
            outcomeChecked += 1;
        }

        for (const row of panel.stages) {
            if (!stageOrder.includes(row.stage)) {
                stageOrder.push(row.stage);
                stageLabels.set(row.stage, row.label);
            }
            if (row.measured === 0) continue;
            const values = stageValues.get(row.stage) ?? [];
            values.push(row.medianMs);
            stageValues.set(row.stage, values);
        }
        if (panel.containment.samples === 1) {
            residuals.push(panel.containment.medianMs);
        }
        disclaimer = panel.excludes;
        clockMs = panel.clockMs;
        verified += 1;
    }

    const cell = { wall: describe(wall), verified, iterations: MEASURED, disclaimer, clockMs };

    if (mismatch !== null) {
        // A cell that did not exercise its intended path is published as a mismatch, with what the page said beside
        // it, and its figures are withheld: a figure from the wrong path is worse than no figure. That includes the
        // wall figure, which is a duration around an operation this cell can no longer say it performed.
        delete cell.wall;
        const observed = await editingDiagnosis(page).catch(() => 'the editing report was not available');
        cell.pathMismatch = `${mismatch}; ${observed}`;
        return cell;
    }

    if (operation.verify !== undefined && outcomeChecked !== MEASURED) {
        // A cell that declares an outcome check and did not run it on every measured iteration is a mismatch, not a
        // cell with a missing field.
        cell.pathMismatch = `the outcome check ran on ${outcomeChecked} iteration(s), expected ${MEASURED}`;
        return cell;
    }
    if (outcomeChecked !== 0) {
        // The last read-back, published so the figure beside it can be read as "this operation did this", not merely
        // "this transaction applied". The count says how many iterations were checked, which is every one that ran.
        cell.outcomeCheck = { iterations: outcomeChecked, evidence: outcomeEvidence };
    }

    if (operation.transaction) {
        const stages = [];
        for (const stage of stageOrder) {
            const values = stageValues.get(stage) ?? [];
            stages.push({
                stage,
                label: stageLabels.get(stage),
                measured: values.length,
                notMeasured: MEASURED - values.length,
                ...aggregate(values),
            });
        }
        const outcomes = [];
        for (const entry of [...statuses.entries()]) outcomes.push({ status: entry[0], samples: entry[1] });
        outcomes.sort((a, b) => b.samples - a.samples
            || (a.status < b.status ? -1 : a.status > b.status ? 1 : 0));

        cell.stages = stages;
        cell.outcomes = outcomes;
        cell.containment = {
            method: 'per-sample P-7 minus (P-1 + P-2 + P-3 + P-4 + P-5 + P-6), one retained sample per iteration',
            samples: residuals.length,
            notMeasured: MEASURED - residuals.length,
            ...aggregate(residuals),
        };
    } else {
        // F01: no transaction stage is invented for an interaction that dispatches no transaction. The cell proves
        // the absence by reading an empty window after every iteration, and publishes only the wall figure - which
        // includes the automation round trip and, for a control press, the host round trip.
        cell.stageNote = 'this interaction dispatches no transaction, so no stage measurement exists for it; '
            + 'the window was read empty after every iteration';
    }
    return cell;
}

// ------------------------------------------------------------------- reporting

function formatDuration(row) {
    return row.measured === 0
        ? `not measured (${row.notMeasured} iteration(s) never reached it)`
        : `median ${row.medianMs.toFixed(3)} ms, p95 ${row.p95Ms.toFixed(3)} ms, max ${row.maxMs.toFixed(3)} ms `
            + `over ${row.samples} measurement(s)`;
}

function formatRow(shape, operation, cell) {
    if (cell.notApplicable) {
        return `  ${shape.id.padEnd(16)} ${operation.id.padEnd(18)} NOT APPLICABLE - ${cell.notApplicable}`;
    }
    if (cell.skipped) return `  ${shape.id.padEnd(16)} ${operation.id.padEnd(18)} SKIPPED - ${cell.skipped}`;
    if (cell.pathMismatch) {
        return `  ${shape.id.padEnd(16)} ${operation.id.padEnd(18)} PATH MISMATCH - ${cell.pathMismatch}\n`
            + '      figures withheld: a figure from a path this cell did not verify is worse than no figure';
    }
    const lines = [
        `  ${shape.id.padEnd(16)} ${operation.id.padEnd(18)} ${cell.verified}/${cell.iterations} `
        + `iteration(s) verified${operation.transaction ? '' : ' (no transaction: wall time only)'}`,
    ];
    if (cell.outcomes) {
        lines.push('      outcomes: ' + cell.outcomes.map((row) => `${row.status} x${row.samples}`).join(', '));
    }
    if (cell.outcomeCheck) {
        lines.push(`      outcome check: ${cell.outcomeCheck.iterations}/${cell.iterations} iteration(s) - `
            + `${cell.outcomeCheck.evidence}`);
    }
    for (const row of cell.stages ?? []) {
        lines.push(`      ${row.stage} ${row.label}: ${formatDuration(row)}`);
    }
    if (cell.containment) {
        lines.push(`      ${cell.containment.method}: median ${cell.containment.medianMs.toFixed(3)} ms, p95 `
            + `${cell.containment.p95Ms.toFixed(3)} ms, max ${cell.containment.maxMs.toFixed(3)} ms over `
            + `${cell.containment.samples} sample(s), ${cell.containment.notMeasured} excluded`);
    }
    if (cell.containmentNote) lines.push(`      ${cell.containmentNote}`);
    if (cell.stageNote) lines.push(`      ${cell.stageNote}`);
    lines.push('      wall per iteration: median ' + `${cell.wall.median} ms, p95 ${cell.wall.p95} ms, max `
        + `${cell.wall.max} ms over ${cell.wall.count} iteration(s); this figure includes the Playwright automation `
        + 'round trip and, for a control press, the host round trip. It is not a stage and not user-visible latency.');
    return lines.join('\n');
}

/** The markdown rendering of the same figures the JSON carries, so the artifact cannot drift from its own data. */
function renderMarkdown(report) {
    const lines = [];
    const push = (text) => lines.push(text);

    push('# WE-M1.4-P.4.3-R1 stage baseline - measured evidence');
    push('');
    push(`Generated \`${report.generatedAt}\` by \`${report.reproduction.command}\` from \`${report.reproduction.workingDirectory}\`.`);
    push('');
    push(`Supersedes: **${report.supersedes.milestone}** (${report.supersedes.document}, reviewed head \`${report.supersedes.reviewedHead}\`). `
        + 'That document is retained unchanged as the historical record of what the P.4.3 run measured; this is the '
        + 'corrected baseline.');
    push('');
    push('## Environment');
    push('');
    push('| Item | Value |');
    push('|---|---|');
    push(`| Platform | \`${report.environment.platform}\` |`);
    push(`| Browser | \`${report.environment.userAgent}\` (Chromium \`${report.environment.browserVersion}\`) |`);
    push(`| Node | \`${report.environment.node}\`, Playwright \`${report.environment.playwrightVersion}\` |`);
    push(`| Clock resolution | \`${report.environment.clockMs}\` ms |`);
    push(`| Iterations per cell | warm-up ${report.environment.warmupIterations}, measured ${report.environment.measuredIterations} |`);
    push(`| Shapes measured | ${report.shapes.length} (${report.shapes.map((s) => s.id).join(', ')}) |`);
    push('');
    push('## Reproduction');
    push('');
    push('```');
    push(report.reproduction.command);
    push('```');
    push('');
    push('| Knob | Effective value |');
    push('|---|---|');
    for (const entry of Object.entries(report.reproduction.configuration)) {
        push(`| \`${entry[0]}\` | \`${entry[1]}\` |`);
    }
    push('');
    push('## Artifact identities');
    push('');
    push('| Asset | Bytes | SHA-256 |');
    push('|---|---|---|');
    for (const asset of report.artifactDigests) {
        push(`| \`${asset.asset}\` | ${asset.bytes} | \`${asset.sha256}\` |`);
    }
    push('');
    push('## Methodology');
    push('');
    for (const note of report.methodology) push(`* ${note}`);
    push('');

    if (report.coverage) {
        push('## Evidence coverage');
        push('');
        push('| Item | Value |');
        push('|---|---|');
        push(`| Cells published | ${report.coverage.cells} |`);
        push(`| Attempted by this run | ${report.coverage.measuredByThisRun} |`);
        push(`| Carried from the earlier run | ${report.coverage.carriedFromPreviousRun} |`);
        push(`| Publishing figures | ${report.coverage.publishingFigures} |`);
        push(`| Carrying seven-stage figures | ${report.coverage.withStageFigures} |`);
        push(`| Not applicable to the shape | ${report.coverage.notApplicable} |`);
        push(`| Skipped | ${report.coverage.skipped} |`);
        push(`| Path mismatches | ${report.coverage.pathMismatch} |`);
        push(`| Outcome read-backs published | ${report.coverage.outcomeChecked} |`);
        push('');
        if (report.provenance) {
            push(`**${report.coverage.carriedFromPreviousRun}** cell(s) were not re-measured by this run. They are carried from the run `
                + `generated \`${report.provenance.carriedFrom}\`, whose served artifact digests this run verified are `
                + `byte-identical to the ones it served itself (\`${report.provenance.digestCheck}\`); a cell carried across `
                + `different bytes would not be evidence about this build. Each carried cell is marked `
                + `"provenance": "carried" in the JSON, so the two kinds of figure are never read as one sample set.`);
            push('');
        }
    }

    for (const shape of report.shapes) {
        push(`## ${shape.id}`);
        push('');
        push(`${shape.blocks} block(s), ${shape.textChars} text character(s), ${shape.serializedBytes} serialized byte(s), `
            + `${shape.markedParagraphs} paragraph(s) carrying bold and italic runs.`);
        push('');
        push('| Operation | Iterations verified | Outcome | '
            + 'P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Residual | Wall |');
        push('|---|---|---|---|---|---|---|---|---|---|---|---|');
        for (const cell of shape.cells) {
            const operation = report.operations.find((op) => op.id === cell.operation);
            if (cell.notApplicable) {
                // The shape cannot exercise this operation at all, so the cell carries no figure rather than a zero.
                push(`| ${cell.operation} | NOT APPLICABLE | ${cell.notApplicable} | | | | | | | | | | | |`);
                continue;
            }
            if (cell.skipped) {
                push(`| ${cell.operation} | SKIPPED - ${cell.skipped} | | | | | | | | | | | |`);
                continue;
            }
            if (cell.pathMismatch) {
                push(`| ${cell.operation} | ${cell.verified}/${cell.iterations} | **PATH MISMATCH - `
                    + `${cell.pathMismatch}** (figures withheld) | | | | | | | | | | |`);
                continue;
            }
            const byStage = new Map((cell.stages ?? []).map((row) => [row.stage, row]));
            // F02: a stage no iteration reached is never rendered as a duration of zero.
            const stageCell = (stage) => !byStage.has(stage) || byStage.get(stage).measured === 0
                ? 'never measured'
                : `${byStage.get(stage).medianMs.toFixed(2)} / ${byStage.get(stage).p95Ms.toFixed(2)} / `
                    + `${byStage.get(stage).maxMs.toFixed(2)} (${byStage.get(stage).measured})`;
            const outcomes = (cell.outcomes ?? []).map((row) => `${row.status} x${row.samples}`).join(', ') || 'none';
            // The outcome the collector published says the transaction applied; the read-back says what it did.
            const outcomeText = cell.outcomeCheck
                ? `${outcomes} — read back: ${cell.outcomeCheck.evidence} (${cell.outcomeCheck.iterations}/${cell.iterations} iteration(s))`
                : outcomes;
            const residual = !cell.containment || cell.containment.samples === 0
                ? 'never measured'
                : `${cell.containment.medianMs.toFixed(2)} / ${cell.containment.p95Ms.toFixed(2)} / `
                    + `${cell.containment.maxMs.toFixed(2)} (${cell.containment.samples})`;
            if (cell.containment && cell.containment.samples === 0) {
                cell.containmentNote = 'no iteration produced a complete set of seven stage figures, so no residual exists';
            }
            push(`| ${operation?.label ?? cell.operation} | ${cell.verified}/${cell.iterations} | ${outcomeText} | `
                + `${stageCell('P-1')} | ${stageCell('P-2')} | ${stageCell('P-3')} | ${stageCell('P-4')} | `
                + `${stageCell('P-5')} | ${stageCell('P-6')} | ${stageCell('P-7')} | ${residual} | `
                + `${cell.wall.median} / ${cell.wall.p95} / ${cell.wall.max} |`);
        }
        push('');
        push('Every duration above is `median / p95 / max` in milliseconds, with the number of iterations that reached '
            + 'it in parentheses. The wall column is the automation round trip around the operation, not a stage.');
        push('');
    }

    push('## What the figures do not include');
    push('');
    push('The disclaimer below is part of the published payload, not a caption added here:');
    push('');
    push(`> ${report.panelDisclaimer}`);
    push('');
    return lines.join('\n');
}

/**
 * Rebuild the whole matrix, taking this run's figures where it has them and the earlier run's everywhere else.
 *
 * F01's closure asks for the affected cells to be re-measured and the unaffected evidence preserved. Re-measuring
 * everything would discard figures that were already verified against the same bytes; carrying everything would publish
 * a matrix in which the new outcome checks never ran. This assembles the second: the matrix is complete, and every cell
 * says which run produced it. A cell the earlier run published for an operation this run no longer knows is dropped
 * rather than carried, because a figure with no operation to describe is not evidence.
 */
async function assembleMatrix(measuredCells, previous) {
    const shapesOut = [];
    for (const shape of SHAPES) {
        const built = buildDocument(shape.chars, shape.blocks);
        const text = JSON.stringify(built.document);
        const priorShape = (previous.shapes ?? []).find((entry) => entry.id === shape.id);
        const cells = [];
        for (const operation of OPERATIONS) {
            const own = measuredCells.get(`${shape.id}/${operation.id}`);
            if (own !== undefined) {
                cells.push({ ...own, provenance: 'measured' });
                continue;
            }
            const carried = (priorShape?.cells ?? []).find((entry) => entry.operation === operation.id);
            if (carried === undefined) continue;
            // The carried cell keeps its own figures and its own iteration count; it is not blended with this run's.
            cells.push({ ...carried, provenance: 'carried' });
        }
        shapesOut.push({
            ...shape,
            serializedChars: text.length,
            serializedBytes: Buffer.byteLength(text),
            textChars: built.textChars,
            markedParagraphs: Math.ceil(shape.blocks / 8),
            geometry: built.geometry,
            cells,
        });
    }
    return shapesOut;
}

async function main(pageUrl) {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const userAgent = await page.evaluate(() => navigator.userAgent);
    // An unhandled exception in the page is the difference between a cell that measured nothing and a cell that could
    // not run at all, so it is named in the log rather than left to be inferred. Console messages are not captured: this
    // app emits them by the hundred and they would bury the run's own output.
    page.on('pageerror', (error) => console.log(`      [page error] ${String(error).slice(0, 400)}`));

    const selected = process.env.PLAYGROUND_BENCH_SHAPES
        ? SHAPES.filter((shape) => process.env.PLAYGROUND_BENCH_SHAPES.split(',').includes(shape.id))
        : SHAPES;
    if (selected.length === 0) {
        throw new Error(`PLAYGROUND_BENCH_SHAPES selected no shape; known ids are ${SHAPES.map((s) => s.id).join(', ')}`);
    }

    const selectedOperations = process.env.PLAYGROUND_BENCH_OPERATIONS
        ? OPERATIONS.filter((operation) => process.env.PLAYGROUND_BENCH_OPERATIONS.split(',').includes(operation.id))
        : OPERATIONS;
    if (selectedOperations.length === 0) {
        throw new Error(`PLAYGROUND_BENCH_OPERATIONS selected no operation; known ids are `
            + `${OPERATIONS.map((o) => o.id).join(', ')}`);
    }

    const environment = {
        ranAt: new Date().toISOString(),
        userAgent,
        browserVersion: browser.version(),
        platform: `${os.platform()} ${os.release()} ${os.arch()}`,
        node: process.version,
        playwrightVersion: (await readFile(join(engineRoot, 'node_modules', 'playwright', 'package.json'), 'utf8')
            .then((text) => JSON.parse(text).version)),
        warmupIterations: WARMUP,
        measuredIterations: MEASURED,
        pageUrl,
    };

    console.log('\nWE-M1.4-P.4.3-R1 corrected stage baseline\n');
    console.log(`  environment: ${environment.platform}, ${userAgent}, node ${process.version}`);
    console.log('  warm-up ' + WARMUP + ' + measured ' + MEASURED + ' iterations per cell. Each iteration re-opens the fixture');
    console.log('  and proves the page holds it, primes the window with two net-zero formatting transactions, empties it,');
    console.log('  establishes its own precondition,');
    console.log('  performs the one operation this cell measures, and reads the window back. A cell whose window did not hold');
    console.log('  exactly that one sample, ending in the outcome the cell names. A cell that also has an observable product '
        + 'reads that product back through the page\'s own projection, selection inspector and export envelope, outside the '
        + 'timed span, and is published as a mismatch if the product is not the one its label claims.\n');
    console.log('  A shape that cannot exercise an operation at all is published as not applicable, not as a zero and not as '
        + 'a failure.\n');
    console.log('  Figures are stage durations inside the browser layer. They exclude browser paint, compositing and');
    console.log('  network, and exclude the host round trip around a command. Neither P-3 nor P-7 is user-visible latency.');
    console.log('  Interactions that dispatch no transaction publish a wall figure only, with the automation and host');
    console.log('  overhead named beside it; no transaction stage is invented for them.\n');

    const measuredCells = new Map();
    for (const shape of selected) {
        const built = buildDocument(shape.chars, shape.blocks);
        const text = JSON.stringify(built.document);
        armedPayload = text;
        await page.goto(pageUrl);
        // The developer panel is closed by default (P.4.1), so the benchmark opens it the way a developer does.
        await page.locator('[data-role="playground-devtools-toggle"]').first().click();
        // The report watch lives in the page, so a navigation takes it with it and it is reinstalled here.
        await installReportWatch(page);
        await armOpenControl(page);

        console.log(`\n${shape.id}: ${shape.blocks} block(s), ~${shape.chars} target characters, `
            + `${Math.ceil(shape.blocks / 8)} paragraph(s) carrying bold and italic runs`);

        for (const operation of selectedOperations) {
            let cell;
            try {
                cell = await measureCell(page, operation, built.geometry);
            } catch (failure) {
                // A control that stopped answering part-way through a cell is recorded against that cell rather than
                // ending the run. The remaining cells are still evidence about this build, and the next cell re-arms and
                // re-proves the fixture before it measures anything.
                cell = { skipped: `the cell did not complete: ${failure.message}` };
            }
            measuredCells.set(`${shape.id}/${operation.id}`, {
                shape: shape.id, operation: operation.id, label: operation.label, ...cell,
            });
            console.log(formatRow(shape, operation, cell));
        }
    }

    // The digests are read once and used twice: once to decide whether cells may be carried at all, once to publish
    // the bytes this report describes.
    const served = await digests();

    const previousPath = process.env.PLAYGROUND_BENCH_PREVIOUS ?? '';
    let previous = null;
    let provenance = null;
    if (previousPath !== '') {
        previous = JSON.parse(await readFile(previousPath, 'utf8'));
        // Carrying a figure across two runs is only evidence about this build if both runs measured the same bytes.
        // The run refuses rather than quietly mixing figures from a different artifact.
        const identity = (asset) => `${asset.asset} ${asset.bytes} ${asset.sha256}`;
        const now = served.map(identity).sort();
        const before = (previous.artifactDigests ?? []).map(identity).sort();
        if (JSON.stringify(now) !== JSON.stringify(before)) {
            throw new Error(`PLAYGROUND_BENCH_PREVIOUS cannot be used: the artifacts served by this run are not the `
                + `artifacts the carried cells measured against\n  this run: ${now.join('; ')}\n  carried run: `
                + `${before.join('; ')}`);
        }
        provenance = {
            carriedFrom: previous.generatedAt,
            previousFile: previousPath,
            digestCheck: 'engine, browser and playground digests are identical in both runs',
        };
    }

    const shapesOut = previous === null
        ? selected.map((shape) => {
            const built = buildDocument(shape.chars, shape.blocks);
            const text = JSON.stringify(built.document);
            return {
                ...shape,
                serializedChars: text.length,
                serializedBytes: Buffer.byteLength(text),
                textChars: built.textChars,
                markedParagraphs: Math.ceil(shape.blocks / 8),
                geometry: built.geometry,
                cells: OPERATIONS.filter((operation) => measuredCells.has(`${shape.id}/${operation.id}`))
                    .map((operation) => ({ ...measuredCells.get(`${shape.id}/${operation.id}`),
                        provenance: 'measured' })),
            };
        })
        : await assembleMatrix(measuredCells, previous);

    const allCells = shapesOut.flatMap((shape) => shape.cells);
    const coverage = {
        cells: allCells.length,
        measuredByThisRun: allCells.filter((cell) => cell.provenance === 'measured').length,
        carriedFromPreviousRun: allCells.filter((cell) => cell.provenance === 'carried').length,
        publishingFigures: allCells.filter((cell) => cell.wall !== undefined).length,
        withStageFigures: allCells.filter((cell) => cell.stages !== undefined).length,
        notApplicable: allCells.filter((cell) => cell.notApplicable !== undefined).length,
        skipped: allCells.filter((cell) => cell.skipped !== undefined).length,
        pathMismatch: allCells.filter((cell) => cell.pathMismatch !== undefined).length,
        outcomeChecked: allCells.filter((cell) => cell.outcomeCheck !== undefined).length,
    };

    const panelSample = allCells.find((cell) => cell.disclaimer !== undefined);
    environment.clockMs = panelSample?.clockMs ?? 0;
    await browser.close();

    const report = {
        schema: 'we-m1.4-p.4.3-r1.stage-baseline',
        // 1.1: the cells now publish an outcome read-back as well as a status, and a shape that cannot exercise an
        // operation publishes not-applicable instead of a figure.
        revision: '1.1',
        generatedAt: environment.ranAt,
        supersedes: {
            milestone: 'WE-M1.4-P.4.3',
            document: 'Docs/v2/milestones/WE-M1.4-P.4.3-Performance-Baseline.md',
            reviewedHead: 'd9944b2027b5ab740b7a179cce5c2027c2e9a34c',
            note: 'retained unchanged as the historical record of what the P.4.3 run measured',
        },
        environment,
        reproduction: {
            command: 'node tools/measure-m1-4-p43-stages.mjs',
            workingDirectory: engineRoot,
            configuration: {
                PLAYGROUND_BENCH_PORT: String(BENCH_PORT),
                PLAYGROUND_BENCH_WARMUP: String(WARMUP),
                PLAYGROUND_BENCH_MEASURED: String(MEASURED),
                PLAYGROUND_BENCH_OUT: OUT,
                PLAYGROUND_BENCH_SHAPES: process.env.PLAYGROUND_BENCH_SHAPES ?? '(unset: every shape)',
                PLAYGROUND_BENCH_OPERATIONS: process.env.PLAYGROUND_BENCH_OPERATIONS
                    ?? '(unset: every operation)',
                PLAYGROUND_BENCH_PREVIOUS: process.env.PLAYGROUND_BENCH_PREVIOUS
                    ?? '(unset: every cell measured by this run)',
            },
        },
        methodology: [
            'Each measured iteration isolates its own window and its own precondition: the fixture is re-opened through '
            + 'the page\'s own control, the open is proven by reading the projection back (the generation that signals a '
            + 'load moves before the DOM rebuilt from it is attached, and can move for an open that produced no document '
            + 'at all once the page\'s session has been reset, so the control is re-armed and the open retried rather than '
            + 'a cell measured against an empty page), the window is emptied, the precondition is established, the one '
            + 'operation is performed, and the window is read back. The figures are aggregated over one retained sample '
            + 'per iteration, so no cell can contain the sample of any other operation and no iteration can measure the '
            + 'state the previous one left behind, a document the page had not finished building, or no document.',
            'A cell states the outcome its sample must end in (`applied`, `no-change` or a refusal status) and is checked '
            + 'against the outcome breakdown the collector publishes. Applied work, no-change and refusal are never mixed '
            + 'in one figure and never published unchecked.',
            'Formatting preconditions are established from the fixture geometry: bold is measured over the fixture\'s '
            + 'unmarked run and clear formatting over the fixture\'s marked run, so every iteration measures the operation '
            + 'rather than a no-op.',
            'Paragraph split and paragraph merge are separate cells; the split that makes a merge reachable belongs to the '
            + 'merge cell\'s precondition and is not in its window. The paste cell\'s separating keystroke, which the '
            + 'session\'s single intent slot requires so the clipboard dispatch is not suppressed as the same gesture '
            + 'arriving twice, likewise belongs to the precondition.',
            'Command completion is established from a fresh publication of the page\'s report cell, observed with a '
            + 'MutationObserver, and from the page\'s own projection generation for a control that can republish an '
            + 'identical payload. An envelope already sitting in the cell is never accepted.',
            'Interactions that dispatch no transaction publish wall time only, with the automation round trip and the '
            + 'host round trip named; their cells prove the absence of a transaction by reading an empty window after '
            + 'every iteration.',
            'The containment row is the per-sample residual inside P-7, computed from the seven figures of one interaction '
            + 'and then aggregated. It is never one stage median subtracted from another stage median.',
            'Where the operation has an observable product, the cell reads that product back through the page\'s own '
            + 'inspection interfaces - its projection for a block count and a character count, its selection inspector for '
            + 'the retained logical selection, its export envelope for a serialization - after the measurement and outside '
            + 'the timed span. A sample that ended in the expected status without doing the work the cell names is a '
            + 'mismatch, not a figure: the collector can report that a transaction applied without reporting which boundary '
            + 'it removed, which character it deleted or whether the caret moved at all. The read-back is published beside '
            + 'the figures as `outcomeCheck`.',
            'A shape that cannot exercise an operation at all - a single-block fixture has no block boundary for a '
            + 'multi-block selection to cross - is published as not applicable, with the part of the shape that decides it '
            + 'named beside it. It is not measured as zero, not skipped as a failure, and not carried as a figure.',
            'No duration is asserted as a pass or fail condition. The checks are structural, so a slow machine produces '
            + 'a slow report rather than a failure, and no machine-dependent threshold enters CI.',
            'When PLAYGROUND_BENCH_PREVIOUS is set, cells this run did not measure are carried from the named earlier '
            + 'report rather than re-measured, and the run first refuses unless the earlier report\'s served artifact digests '
            + 'are byte-identical to the ones it served itself. Every cell then carries a `provenance` of `measured` or '
            + '`carried`, and the report\'s coverage block counts both, so the two kinds of figure are never read as one '
            + 'sample set.',
        ],
        artifactDigests: served,
        operations: OPERATIONS.map((operation) => ({
            id: operation.id, label: operation.label, transaction: operation.transaction,
            expectedStatus: operation.expectedStatus ?? null,
            outcomeCheck: operation.verify === undefined ? null : 'read back through the page\'s own interfaces',
            applicableTo: operation.applicable === undefined
                ? 'every shape'
                : 'shapes projecting more than one block',
        })),
        shapes: shapesOut,
        coverage,
        provenance,
        panelDisclaimer: panelSample?.disclaimer ?? '(this run published no panel disclaimer)',
    };

    await mkdir(dirname(OUT), { recursive: true });
    await writeFile(OUT, JSON.stringify(report, null, 2));
    const markdownPath = OUT.replace(/\.json$/, '.md');
    await writeFile(markdownPath, renderMarkdown(report));
    console.log(`\nreport written to ${OUT}`);
    console.log(`report written to ${markdownPath}`);
    return 0;
}

/** The digests of the artifacts this run measured against, so the report names the bytes it describes. */
async function digests() {
    const found = [];
    for (const asset of ['js/engine/index.mjs', 'js/browser/index.mjs', 'js/playground/index.mjs']) {
        const path = join(engineRoot, '..', '..', 'WebEditor', 'wwwroot', ...asset.split('/'));
        const bytes = await readFile(path);
        found.push({
            asset,
            bytes: bytes.length,
            sha256: createHash('sha256').update(bytes).digest('hex'),
        });
    }
    return found;
}

process.exitCode = await withPlaygroundHost({
    port: BENCH_PORT,
    url: BENCH_URL,
    label: 'p43-bench',
}, main);

