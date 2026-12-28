// @vitest-environment jsdom
// WE-M1.4-P.4.3 (WP-P43-02, §3 and §11): the Playground's stage panel.
//
// The browser-layer suite (`browser/tests/performance.test.ts`) proves the instrument's arithmetic. What has to be
// proved here is the promise the milestone makes about that instrument in the one place a person can actually read it:
//
//   * the panel the page publishes carries the contract's seven stages, in the contract's order, and never silently
//     substitutes a stage a path did not reach with a duration of zero;
//   * the F08 qualification travels *inside* the published record, so a screenshot of the panel cannot become a user-
//     visible-latency claim the way a caption outside the payload could;
//   * the panel is a fixed-size response measured against the same interop budget every other Playground report is
//     (R1 F06), and it carries no document content, so the panel stays an inspector over interactions rather than a
//     second view of the page;
//   * the retained window is bounded by the reviewed allowance, and replacing the host cannot carry interaction data
//     into the next one (V-16 and V-17 in the plan's own terms).
//
// The engine is the real one, injected exactly as the published artifact does it, and the edits are driven through the
// host's own controls, so the samples are the ones a real dispatch produced.
import { describe, test, expect, afterEach } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition,
    createPosition, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection,
    applyTransaction, mapPosition, mapSelection, selectRange, findById, getSiblingAddresses, createHistory } from '../../src/index';
import { PlaygroundHost, HOST_ALLOWANCES, FormatReport } from '../src/host';
import { MIN_INTEROP_RESPONSE_BYTES, PERFORMANCE_STAGES } from '../../browser/src/index';
import { PERFORMANCE_DISCLAIMER } from '../src/perfPanel';
import type { PerformancePanel, PerformancePanelRow } from '../src/perfPanel';

const ENGINE = { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition,
    createPosition, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection,
    applyTransaction, mapPosition, mapSelection, selectRange, findById, getSiblingAddresses, createHistory };

const TWO_PARAGRAPHS = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{
        id: 's1',
        blocks: [
            { id: 'p1', type: 'paragraph', content: [{ text: 'first' }] },
            { id: 'p2', type: 'paragraph', content: [{ text: 'second' }] },
        ],
    }],
});

function attachedHost(overrides: Record<string, number> | null = null): { host: PlaygroundHost; container: HTMLElement } {
    const host = new PlaygroundHost(ENGINE, overrides);
    const container = document.createElement('div');
    container.id = 'we-playground-stage';
    document.body.appendChild(container);
    expect(host.attach(container)).toBe(true);
    live.push(host);
    return { host, container };
}

/**
 * Put a native selection over the first projected run, the way a drag in the page would.
 *
 * The formatting command resolves that selection through the bridge, which is what makes the P-2 stage of the panel a
 * measurement of the real forward direction rather than a number the harness supplied. The run is re-queried on every
 * call because a completed command rebuilds the projection.
 */
function selectFirstRun(): void {
    // The projection's run element changes shape once formatting is applied - a bold run is wrapped - so the selection
    // is taken over the first text node the projection published rather than over a fixed element path. The node is
    // re-queried on every call because a completed command rebuilds the projection.
    const stage = document.getElementById('we-playground-stage');
    expect(stage, 'the host must publish its stage element').not.toBeNull();
    const walker = document.createTreeWalker(stage!, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode();
    expect(text, 'the projection must publish text to select').not.toBeNull();
    // The whole run is selected rather than a prefix of it: a mark applied to part of a run splits the run, and the
    // split is what makes a repeated command in a retention loop fight the projection it just rebuilt.
    document.getSelection()!.setBaseAndExtent(text!, 0, text!, text!.textContent!.length);
    // The selection layer takes a native selection in through its own event, exactly as a real drag does; jsdom does
    // not raise one on its own, and a session that never saw the event has no owned selection to format.
    document.dispatchEvent(new Event('selectionchange'));
}

/** One applied formatting dispatch through the page's own control, with the refusal code in the failure label. */
function applyFormat(host: PlaygroundHost): FormatReport {
    const report = host.format('bold');
    expect(report.ok, JSON.stringify(report)).toBe(true);
    return report;
}

function rowOf(panel: PerformancePanel, stage: string): PerformancePanelRow {
    for (const row of panel.stages) {
        if (row.stage === stage) {
            return row;
        }
    }
    throw new Error('the panel carries no ' + stage + ' row');
}

/** Hosts this file attached and has not released; each test hands them back so the engine's root registry is
 * hermetic between tests rather than carrying a leftover root into the next one. */
const live: PlaygroundHost[] = [];

afterEach(() => {
    for (const host of live.splice(0)) {
        host.detach();
    }
    document.body.innerHTML = '';
});

describe('the panel the page publishes', () => {
    test('a host with no interaction yet publishes the seven stages and says it is empty', () => {
        const { host } = attachedHost();
        const panel = host.performanceReport();

        expect(panel.ok).toBe(true);
        expect(panel.total).toBe(0);
        expect(panel.empty).toBe(true);
        expect(panel.retained).toBe(0);
        expect(panel.dropped).toBe(0);

        // The rows are the contract's, in the contract's order, with the plan's own stage ids. A panel that renamed
        // P-2 or reordered the stages would make the figure in the page unreadable against the record it supports.
        expect(panel.stages.length).toBe(PERFORMANCE_STAGES.length);
        expect(panel.stages.map((row) => row.stage)).toEqual(PERFORMANCE_STAGES.map((stage) => stage.stage));
        expect(panel.stages.map((row) => row.label)).toEqual(PERFORMANCE_STAGES.map((stage) => stage.label));

        // Nothing has been measured, and the panel says so instead of showing seven zeroes: a zero would read as a
        // stage that ran and was instantaneous.
        for (const row of panel.stages) {
            expect(row.measured).toBe(0);
            expect(row.notMeasured).toBe(0);
        }
    });

    test('the F08 qualification is published with the rows, not left to a caption outside the record', () => {
        const panel = attachedHost().host.performanceReport();

        // The milestone forbids describing P-3 or P-7 as complete user-visible latency. The wording is part of the
        // payload so the figure cannot travel without the qualification.
        expect(panel.excludes).toBe(PERFORMANCE_DISCLAIMER);
        expect(panel.excludes).toContain('paint');
        expect(panel.excludes).toContain('compositing');
        expect(panel.excludes).toContain('network');
        expect(panel.excludes).toContain('P-3');
        expect(panel.excludes).toContain('P-7');
        expect(panel.excludes).toContain('user-visible');
    });

    test('a toolbar formatting command measures the engine stages and reports the two event stages as not measured', () => {
        const { host } = attachedHost();
        expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(host.setEditing(true).ok).toBe(true);

        selectFirstRun();
        applyFormat(host);

        const panel = host.performanceReport();
        expect(panel.total).toBe(1);
        expect(panel.retained).toBe(1);
        expect(panel.dropped).toBe(0);
        expect(panel.empty).toBe(false);

        // The stages a formatting dispatch runs are measured, with a call count of one each.
        for (const stage of ['P-3', 'P-4', 'P-5', 'P-6', 'P-7']) {
            const row = rowOf(panel, stage);
            expect(row.measured, stage).toBe(1);
            expect(row.notMeasured, stage).toBe(0);
            expect(row.minMs, stage).toBeGreaterThanOrEqual(0);
            expect(row.maxMs, stage).toBeGreaterThanOrEqual(row.minMs);
            expect(row.medianMs, stage).toBeGreaterThanOrEqual(row.minMs);
            expect(row.p95Ms, stage).toBeGreaterThanOrEqual(row.medianMs);
            expect(row.maxMs, stage).toBeGreaterThanOrEqual(row.p95Ms);
        }

        // The command still resolves the browser's selection DOM-to-logical, so P-2 is a real measurement here even
        // though no browser event produced the command.
        expect(rowOf(panel, 'P-2').measured).toBe(1);
        expect(rowOf(panel, 'P-2').notMeasured).toBe(0);

        // P-1 is deliberately not measured on this path: a toolbar command carries no browser event, and the C# round
        // trip around it sits outside every stage. Reporting it as zero would invent a measurement the path cannot
        // produce, so the panel reports it as not measured instead.
        expect(rowOf(panel, 'P-1').measured).toBe(0);
        expect(rowOf(panel, 'P-1').notMeasured).toBe(1);
    });

    test('an intent refused before dispatch produces no sample, so the panel counts dispatches not clicks', () => {
        const { host } = attachedHost();
        expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(host.setEditing(true).ok).toBe(true);

        // No selection at all: the formatting layer refuses before any command is built, so there is no interaction-
        // processing interval to measure. The panel stays empty rather than inventing one for a click that never
        // dispatched, which is the same rule that keeps a stage the path never reached out of the statistics.
        expect(host.format('bold').ok).toBe(false);

        const panel = host.performanceReport();
        expect(panel.total, JSON.stringify(panel)).toBe(0);
        expect(panel.empty).toBe(true);
        for (const row of panel.stages) {
            expect(row.measured, row.stage).toBe(0);
            expect(row.notMeasured, row.stage).toBe(0);
        }
    });
});

describe('bounded retention of the panel', () => {
    test('a narrowed sample allowance bounds the retained window and says which window the figures came from', () => {
        const { host } = attachedHost({ maxPerformanceSamples: 4 });
        expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(host.setEditing(true).ok).toBe(true);

        for (let attempt = 0; attempt < 6; attempt += 1) {
            selectFirstRun();
            applyFormat(host);
        }

        const panel = host.performanceReport();
        expect(panel.total).toBe(6);
        expect(panel.retained).toBe(4);
        expect(panel.dropped).toBe(2);
        // A percentile over a tail window has to name itself: the reader comparing a figure against `total` needs to
        // know which of the two the figure came from.
        expect(panel.basis).toBe('retained-window');
        for (const row of panel.stages) {
            expect(row.measured).toBeLessThanOrEqual(panel.retained);
        }
    });

    test('the default allowance is what bounds the window, and the panel never reports more than it', () => {
        const { host } = attachedHost();
        expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(host.setEditing(true).ok).toBe(true);

        for (let attempt = 0; attempt < HOST_ALLOWANCES.maxPerformanceSamples + 3; attempt += 1) {
            selectFirstRun();
            applyFormat(host);
        }

        const panel = host.performanceReport();
        expect(panel.total).toBe(HOST_ALLOWANCES.maxPerformanceSamples + 3);
        expect(panel.retained).toBe(HOST_ALLOWANCES.maxPerformanceSamples);
        expect(panel.dropped).toBe(3);
        expect(panel.basis).toBe('retained-window');
    });

    test('replacing the host carries no interaction data into the next one', () => {
        const rootsBefore = registeredRootCount();
        const first = attachedHost();
        expect(first.host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(first.host.setEditing(true).ok).toBe(true);
        selectFirstRun();
        applyFormat(first.host);
        expect(first.host.performanceReport().total).toBe(1);
        // The engine root a host holds is pinned relative to the page it starts on, so the assertion stays true
        // whatever earlier tests in this file left attached.
        expect(registeredRootCount(), 'the attached host holds one engine root').toBe(rootsBefore + 1);

        // R1 F05: replacing the host disposes the host it replaces, and disposal clears the retained samples.
        expect(first.host.detach()).toBe(true);
        expect(registeredRootCount(), 'the released host took its engine root with it').toBe(rootsBefore);
        const second = attachedHost();
        expect(second.host.performanceReport().total).toBe(0);
        expect(second.host.performanceReport().empty).toBe(true);
        // A replacement holds exactly one root, never two: the count is back to the one the first host had, so a long
        // sequence of replacements cannot accumulate roots either.
        expect(second.host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(registeredRootCount(), 'the replacement holds one engine root, not an accumulated pair').toBe(rootsBefore + 1);
    });

    test('reloading the document does not accumulate interaction samples', () => {
        const { host } = attachedHost();
        for (let attempt = 0; attempt < 3; attempt += 1) {
            expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        }
        // A document load is not an interaction dispatch, so the panel stays empty however many times the developer
        // opens the same document.
        expect(host.performanceReport().total).toBe(0);
        expect(host.performanceReport().empty).toBe(true);
    });
});

describe('the panel as an interop response', () => {
    test('the panel carries no document content, only counts, durations and labels', () => {
        const { host } = attachedHost();
        expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(host.setEditing(true).ok).toBe(true);
        selectFirstRun();
        applyFormat(host);

        const panel = host.performanceReport();
        const serialized = JSON.stringify(panel);
        // The document's own text and its block ids must not appear: the panel is an inspector over interactions, and
        // nothing about the document crosses the interop boundary through it.
        expect(serialized).not.toContain('first');
        expect(serialized).not.toContain('second');
        expect(serialized).not.toContain('p1');
        expect(serialized).not.toContain('snapshot:');
    });

    test('the panel fits the supported minimum response budget at the widest numbers', () => {
        const { host } = attachedHost({ maxInteropResponseBytes: MIN_INTEROP_RESPONSE_BYTES });
        expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(host.setEditing(true).ok).toBe(true);
        selectFirstRun();
        applyFormat(host);

        const panel = host.performanceReport();
        // The row list is the stage vocabulary, so the payload has a fixed size and the budget is measured rather than
        // assumed to hold. Nothing had to be dropped to make it fit.
        expect(panel.omitted).toBe(0);
        expect(panel.serializedBytes).toBeGreaterThan(0);
        expect(panel.serializedBytes).toBeLessThanOrEqual(MIN_INTEROP_RESPONSE_BYTES);
    });

    test('the wrapper this layer publishes is measured, so the collector budgets against the real envelope', () => {
        const host = attachedHost().host;
        const wrapper = host.performanceWrapperBytes();
        // The published envelope carries the panel's disclaimer and `empty` flag, which the collector's own summary
        // shape does not, so the difference is positive rather than assumed to be zero.
        expect(wrapper).toBeGreaterThan(0);
        expect(wrapper).toBeLessThan(MIN_INTEROP_RESPONSE_BYTES);
    });

    test('the window control empties the samples and says what it dropped, leaving the document alone', () => {
        const { host } = attachedHost();
        expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        expect(host.setEditing(true).ok).toBe(true);
        selectFirstRun();
        applyFormat(host);
        const clearedFormat = host.clearFormatting();
        expect(clearedFormat.ok, JSON.stringify(clearedFormat)).toBe(true);

        const cleared = host.clearPerformanceSamples();
        expect(cleared, JSON.stringify(cleared)).toMatchObject({ ok: true, cleared: 2, basis: 'explicit-clear' });

        const panel = host.performanceReport();
        expect([panel.total, panel.retained, panel.dropped, panel.empty], JSON.stringify(panel))
            .toEqual([0, 0, 0, true]);

        // An inspector control clears samples, not the document: the canonical text and the summary survive untouched,
        // and nothing about the cleared samples is retained anywhere.
        const summary = host.summary();
        expect(summary.hasDocument, JSON.stringify(summary)).toBe(true);
    });
});
