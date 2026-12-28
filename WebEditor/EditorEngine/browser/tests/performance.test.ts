// @vitest-environment jsdom
// WE-M1.4-P.4.3 (WP-P43-01, §3 and §6): the seven-stage measurement contract and the bounded retention it requires.
//
// Two kinds of guarantee live here, and they are deliberately different in kind.
//
// The collector's own behaviour is asserted arithmetically: the stage vocabulary is the Verification Plan's, a stage a
// path never reached is reported as *not measured* rather than as a duration of zero, the ring is bounded by the reviewed
// allowance, and the percentile method is the nearest-rank one the methodology states. Those are structural facts about
// the instrument, so they can be asserted exactly.
//
// The session's stage durations are asserted *relationally*. No test here compares a duration against a threshold, because
// the plan's F08 makes a timing threshold a machine-dependent pass/fail assertion: the same edit is a different number on
// every machine, and a suite that turns that into a verdict is a suite that fails on a busy one. What is asserted instead
// is that the fields exist, that a stage the path ran has a non-negative duration and a call count of one, that the
// independently measured total contains the stages it is defined to contain, and that repeated interaction cannot grow
// the retained window past the allowance.
//
// The engine is the real one, reached through the same injection the published artifact uses, so the stage spans are the
// ones a real transaction produced rather than the ones a stand-in would have faked.

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule } from '../src/index';
import { DEFAULT_ALLOWANCES, PRESENTATION_CEILINGS, PresentationAllowances } from '../src/limits';
import { PERFORMANCE_STAGES, InteractionTimer, PerformanceCollector, stageNow, clockResolutionMs } from '../src/performance';
import type { PerformanceSummary, TransactionTiming, InteractionEnvelope } from '../src/performance';
import type { InsertTextCommand } from '../../src/transactions/types';

const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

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

const BLOCK0 = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

function caretIn(identity: string, offset: number) {
    return { container: { snapshotId: identity, path: BLOCK0 }, offset, affinity: 'downstream' };
}

/** One text insertion at a caret, in the shape the engine accepts. */
function insertCommands(identity: string, text: string): InsertTextCommand[] {
    return [{ kind: 'insertText', container: { snapshotId: identity, path: BLOCK0 }, offset: 0,
        affinity: 'downstream', text }];
}

/**
 * A synthetic timing with the call counts a caller means. Every duration is a fixed number, so an assertion about the
 * collector's arithmetic is about the collector and not about the machine it ran on.
 */
function timingOf(stages: {
    event?: number; resolution?: number; transaction?: number; mapping?: number;
    projection?: number; restoration?: number; interaction?: number;
}): TransactionTiming {
    const value = (key: keyof typeof stages) => (key in stages ? stages[key] as number : 0);
    const calls = (key: keyof typeof stages) => (key in stages ? 1 : 0);
    return {
        eventMs: value('event'), eventCalls: calls('event'),
        resolutionMs: value('resolution'), resolutionCalls: calls('resolution'),
        transactionMs: value('transaction'), transactionCalls: calls('transaction'),
        mappingMs: value('mapping'), mappingCalls: calls('mapping'),
        projectionMs: value('projection'), projectionCalls: calls('projection'),
        restorationMs: value('restoration'), restorationCalls: calls('restoration'),
        interactionMs: value('interaction'), interactionCalls: calls('interaction'),
        dispatchMs: 0, totalMs: 0,
    };
}

function stageRow(summary: PerformanceSummary, stage: string): Record<string, number | string> {
    const row = summary.stages.find((entry) => entry.stage === stage);
    expect(row).toBeDefined();
    return row as unknown as Record<string, number | string>;
}

describe('the seven-stage contract', () => {
    test('the vocabulary is the Verification Plan\'s seven stages in contract order', () => {
        expect(PERFORMANCE_STAGES.map((entry) => entry.stage))
            .toEqual(['P-1', 'P-2', 'P-3', 'P-4', 'P-5', 'P-6', 'P-7']);
        expect(stageRow(new PerformanceCollector().summary(), 'P-1').label)
            .toBe('browser event processing');
        expect(stageRow(new PerformanceCollector().summary(), 'P-7').label)
            .toBe('total interaction-processing interval');
    });

    test('the summary always publishes one row per stage, even before any interaction', () => {
        const summary = new PerformanceCollector().summary();
        expect(summary.stages.length).toBe(7);
        expect(summary.total).toBe(0);
        expect(summary.retained).toBe(0);
        expect(summary.dropped).toBe(0);
        expect(summary.basis).toBe('whole-session');
        for (const row of summary.stages) {
            expect(row.measured).toBe(0);
            expect(row.notMeasured).toBe(0);
            expect(row.sumMs).toBe(0);
        }
    });
});

describe('measured zero is not never measured (F08, §3)', () => {
    test('a stage whose call count is zero is stored as not measured', () => {
        const collector = new PerformanceCollector();
        // A refusal that reached the handler and the caret gate but never the engine.
        collector.record(timingOf({ event: 4, resolution: 2 }), 'backspace', 'refused');
        const summary = collector.summary();

        expect(stageRow(summary, 'P-1').measured).toBe(1);
        expect(stageRow(summary, 'P-3').measured).toBe(0);
        expect(stageRow(summary, 'P-3').notMeasured).toBe(1);
        // The unmeasured row reports zeros for its statistics without pretending the stage cost nothing: `measured: 0`
        // is what tells a reader the zeros are placeholders.
        expect(stageRow(summary, 'P-3').sumMs).toBe(0);
    });

    test('a stage measured at zero is a measurement, and counts as measured', () => {
        const collector = new PerformanceCollector();
        collector.record(timingOf({ transaction: 0 }), 'insertText', 'applied');
        const summary = collector.summary();
        expect(stageRow(summary, 'P-3').measured).toBe(1);
        expect(stageRow(summary, 'P-3').notMeasured).toBe(0);
    });

    test('a stage only some paths reached reports both halves of the split', () => {
        const collector = new PerformanceCollector();
        collector.record(timingOf({ transaction: 1, mapping: 1, projection: 1, restoration: 1, interaction: 5 }),
            'insertText', 'applied');
        collector.record(timingOf({ event: 1 }), 'unknown', 'refused');
        const summary = collector.summary();
        expect(summary.total).toBe(2);
        expect(stageRow(summary, 'P-3').measured).toBe(1);
        expect(stageRow(summary, 'P-3').notMeasured).toBe(1);
        expect(stageRow(summary, 'P-1').measured).toBe(1);
        expect(stageRow(summary, 'P-1').notMeasured).toBe(1);
    });
});

describe('the aggregates follow the stated methodology', () => {
    test('min, median, p95 and max are nearest-rank over the retained window', () => {
        const collector = new PerformanceCollector();
        // Eleven known durations, deliberately unsorted on the way in: the rank method is ceil(p/100 * n), one-based,
        // clamped, and never interpolates between two observations.
        for (const value of [30, 10, 20, 90, 40, 110, 50, 60, 70, 80, 100]) {
            collector.record(timingOf({ transaction: value }), 'insertText', 'applied');
        }
        const row = stageRow(collector.summary(), 'P-3');
        expect(row.measured).toBe(11);
        expect(row.minMs).toBe(10);
        expect(row.medianMs).toBe(60);
        // rank = ceil(95/100 * 11) = 11, so the 95th percentile of eleven samples is the eleventh (largest) observation.
        // An interpolated method would have answered 105, and inventing a value between two observations is exactly what
        // the stated methodology refuses.
        expect(row.p95Ms).toBe(110);
        expect(row.maxMs).toBe(110);
        expect(row.sumMs).toBe(660);
    });

    test('a percentile over one sample is that sample, not an invented average', () => {
        const collector = new PerformanceCollector();
        collector.record(timingOf({ transaction: 7 }), 'insertText', 'applied');
        const row = stageRow(collector.summary(), 'P-3');
        expect(row.minMs).toBe(7);
        expect(row.medianMs).toBe(7);
        expect(row.p95Ms).toBe(7);
        expect(row.maxMs).toBe(7);
    });

    test('the clock the figures came from is reported beside them', () => {
        const resolution = clockResolutionMs();
        expect(resolution).toBeGreaterThan(0);
        // The probe measures the environment's granularity, so two probes need not return the same reading; what the
        // summary has to agree on is that it names a real clock rather than assuming one.
        expect(new PerformanceCollector().summary().clockMs).toBeGreaterThan(0);
    });
});

describe('bounded retention of performance samples (§6)', () => {
    test('the default window is the reviewed allowance', () => {
        expect(DEFAULT_ALLOWANCES.maxPerformanceSamples).toBe(200);
        expect(PRESENTATION_CEILINGS.maxPerformanceSamples).toBe(1_000);
        const collector = new PerformanceCollector();
        expect(collector.allowancesEnforced().maxPerformanceSamples).toBe(200);
    });

    test('repeated interaction cannot grow the window past the allowance', () => {
        const collector = new PerformanceCollector();
        for (let index = 0; index < 5_000; index += 1) {
            collector.record(timingOf({ transaction: index % 7 }), 'insertText', 'applied');
        }
        const summary = collector.summary();
        expect(summary.total).toBe(5_000);
        expect(summary.retained).toBe(200);
        expect(summary.dropped).toBe(4_800);
        // The basis is what stops a reader from mistaking a tail window for a session-wide percentile.
        expect(summary.basis).toBe('retained-window');
        for (const row of summary.stages) {
            expect(row.measured).toBeLessThanOrEqual(summary.retained);
        }
    });

    test('the window is the most recent tail, so an old outlier cannot hold a percentile open', () => {
        const collector = new PerformanceCollector({ maxPerformanceSamples: 4 });
        collector.record(timingOf({ transaction: 10_000 }), 'insertText', 'applied');
        for (let index = 0; index < 4; index += 1) {
            collector.record(timingOf({ transaction: 1 }), 'insertText', 'applied');
        }
        const summary = collector.summary();
        expect(summary.retained).toBe(4);
        expect(summary.dropped).toBe(1);
        expect(stageRow(summary, 'P-3').maxMs).toBe(1);
    });

    test('a development host may narrow the window, and only the window', () => {
        const collector = new PerformanceCollector({ maxPerformanceSamples: 3 });
        expect(collector.allowancesEnforced().maxPerformanceSamples).toBe(3);
        expect(collector.allowancesEnforced().maxDiagnosticRecords)
            .toBe(DEFAULT_ALLOWANCES.maxDiagnosticRecords);
    });

    test('a widening past the ceiling is clamped and reported, never adopted', () => {
        const collector = new PerformanceCollector({ maxPerformanceSamples: 10_000 });
        expect(collector.allowancesEnforced().maxPerformanceSamples)
            .toBe(PRESENTATION_CEILINGS.maxPerformanceSamples);
        expect(collector.allowancesEnforced().maxPerformanceSamples)
            .toBeLessThan(10_000);
    });

    test('a label cannot grow a sample', () => {
        const collector = new PerformanceCollector({ maxLabelChars: 8 });
        const sample = collector.record(timingOf({ transaction: 1 }),
            'a-gesture-far-longer-than-the-label-allowance', 'applied-with-a-very-long-status');
        expect(sample.gesture.length).toBe(8);
        expect(sample.status.length).toBe(8);
    });

    test('clearing restarts the window, so the published figures describe only what came after', () => {
        const collector = new PerformanceCollector();
        collector.record(timingOf({ transaction: 1 }), 'insertText', 'applied');
        collector.clear();
        const summary = collector.summary();
        // The performance total is the size of the window the percentiles describe, not an audit counter: after a clear
        // the panel must not report more interactions than it retained and more than it dropped at once.
        expect(summary.total).toBe(0);
        expect(summary.retained).toBe(0);
        expect(summary.dropped).toBe(0);
        expect(summary.basis).toBe('whole-session');
        for (const row of summary.stages) {
            expect(row.measured).toBe(0);
            expect(row.notMeasured).toBe(0);
        }

        collector.record(timingOf({ transaction: 2 }), 'insertText', 'applied');
        const after = collector.summary();
        expect(after.total).toBe(1);
        expect(after.retained).toBe(1);
        expect(after.stages[2].measured).toBe(1);
    });

    test('the published payload is measured against the response budget, and nothing is trimmed', () => {
        const collector = new PerformanceCollector();
        for (let index = 0; index < 500; index += 1) {
            collector.record(timingOf({ transaction: index % 5 }), 'insertText', 'applied');
        }
        const published = collector.publish(128);
        // The shape is fixed at seven rows of scalars, so its size does not grow with the sample allowance: 500
        // interactions and 5 000 interactions publish the same number of rows.
        expect(published.omitted).toBe(0);
        expect(published.stages.length).toBe(7);
        // The fixed shape fits the smallest budget the contract allows, which is what makes the response budget a
        // structural question rather than a workload-dependent one.
        expect(published.serializedBytes).toBeLessThan(4 * 1024);
        expect(published.serializedBytes).toBeGreaterThan(128);
    });

    test('the summary separates applied, no-change and refused outcomes (R1 F01)', () => {
        const collector = new PerformanceCollector();
        collector.record(timingOf({ transaction: 1 }), 'insertText', 'applied');
        collector.record(timingOf({ transaction: 2 }), 'format', 'no-change');
        collector.record(timingOf({ event: 1 }), 'backspace', 'not-dispatched');
        collector.record(timingOf({ event: 1 }), 'backspace', 'not-dispatched');
        // A cell that mixes an applied operation with a refusal cannot be read as the cost of the operation it names,
        // so the outcome a sample ended in is published next to the statistics rather than folded into them.
        expect(collector.summary().outcomes).toEqual([
            { status: 'not-dispatched', samples: 2 },
            { status: 'applied', samples: 1 },
            { status: 'no-change', samples: 1 },
        ]);
    });

    test('an empty window publishes no outcomes and no containment sample', () => {
        const summary = new PerformanceCollector().summary();
        expect(summary.outcomes).toEqual([]);
        expect(summary.containment.samples).toBe(0);
        expect(summary.containment.notMeasured).toBe(0);
        expect(summary.containment.medianMs).toBe(0);
    });

    test('the containment residual is computed per sample, not from stage medians (R1 F02)', () => {
        const collector = new PerformanceCollector();
        // Two interactions with known figures. The residual is one interaction's P-7 minus that same interaction's
        // six stages; subtracting one stage's median from another stage's median compares different interactions and
        // can produce a negative interval that never happened, which is the defect this row exists to prevent.
        collector.record(timingOf({ event: 10, resolution: 4, transaction: 20, mapping: 1, projection: 30,
            restoration: 2, interaction: 70 }), 'insertText', 'applied');
        collector.record(timingOf({ event: 1, transaction: 5, interaction: 9 }), 'backspace', 'refused');
        const containment = collector.summary().containment;
        expect(containment.method).toBe('per-sample P-7 minus (P-1 + P-2 + P-3 + P-4 + P-5 + P-6)');
        // The second sample never reached P-2, P-4, P-5 or P-6, so its residual is undefined and it is excluded and
        // counted rather than guessed at.
        expect(containment.samples).toBe(1);
        expect(containment.notMeasured).toBe(1);
        expect(containment.minMs).toBe(3);
        expect(containment.medianMs).toBe(3);
        expect(containment.p95Ms).toBe(3);
        expect(containment.maxMs).toBe(3);
        expect(containment.sumMs).toBe(3);
    });

    test('the containment row is stable for an identical window', () => {
        const first = new PerformanceCollector();
        const second = new PerformanceCollector();
        for (const collector of [first, second]) {
            collector.record(timingOf({ event: 2, resolution: 1, transaction: 3, mapping: 1, projection: 4,
                restoration: 1, interaction: 15 }), 'insertText', 'applied');
            collector.record(timingOf({ event: 3, resolution: 1, transaction: 5, mapping: 1, projection: 6,
                restoration: 2, interaction: 20 }), 'format', 'no-change');
        }
        expect(JSON.stringify(second.summary().containment)).toBe(JSON.stringify(first.summary().containment));
        expect(first.summary().containment.samples).toBe(2);
        // 15 - (2+1+3+1+4+1) = 3 and 20 - (3+1+5+1+6+2) = 2, so the window's residual range is 2..3. Two samples put
        // the nearest-rank median at the lower observation and the 95th percentile at the higher one.
        expect(first.summary().containment.minMs).toBe(2);
        expect(first.summary().containment.medianMs).toBe(2);
        expect(first.summary().containment.p95Ms).toBe(3);
        expect(first.summary().containment.maxMs).toBe(3);
        expect(first.summary().containment.sumMs).toBe(5);
    });
});

describe('the handler-side clock (P-1 and P-2)', () => {
    test('a resolution returns exactly the value the wrapped call returned', () => {
        const timer = new InteractionTimer(true);
        const value = timer.resolution(() => 'decided');
        expect(value).toBe('decided');
        expect(timer.resolutionCalls).toBe(1);
        expect(timer.resolutionMs).toBeGreaterThanOrEqual(0);
    });

    test('repeated resolutions accumulate rather than overwrite', () => {
        const timer = new InteractionTimer(true);
        timer.resolution(() => 1);
        timer.resolution(() => 2);
        expect(timer.resolutionCalls).toBe(2);
    });

    test('the envelope starts P-7 at the handler\'s own entry', () => {
        const timer = new InteractionTimer(true);
        const envelope = timer.envelope();
        expect(envelope.enteredAt).toBeLessThanOrEqual(stageNow());
        expect(envelope.eventMs).toBeGreaterThanOrEqual(0);
        expect(envelope.resolutionCalls).toBe(0);
    });

    test('the clock is monotonic within a page, which is all a duration needs', () => {
        const first = stageNow();
        const second = stageNow();
        expect(second).toBeGreaterThanOrEqual(first);
    });

    test('the envelope charges a resolution to P-2 and takes it out of P-1 (R1 F02)', () => {
        const timer = new InteractionTimer(true);
        const enteredAt = timer.enteredAt;
        // Real work, so the cost the instrument must not count twice is a cost the clock can see.
        let sink = 0;
        timer.resolution(() => {
            for (let index = 0; index < 200_000; index += 1) {
                sink += index;
            }
            return sink;
        });
        const envelope = timer.envelope();
        const handlerInterval = stageNow() - enteredAt;
        expect(sink).toBeGreaterThanOrEqual(0);
        expect(envelope.resolutionCalls).toBe(1);
        expect(envelope.eventMs).toBeGreaterThanOrEqual(0);
        // The two spans describe one handler interval without overlapping it. Before R1 the resolution sat inside both,
        // so their sum exceeded the interval they were taken from and every additive reading of the stage figures -
        // including the containment relation for P-7 - was wrong by the resolution's cost.
        expect(envelope.eventMs + envelope.resolutionMs).toBeLessThanOrEqual(handlerInterval);
    });
});

// ------------------------------------------------------------------ the session's own instrumentation

/**
 * A session whose projection is on the page and which owns a native selection, so a request through the one transaction
 * path reaches the engine the way a real keystroke's does.
 */
const staged: { session: EditorSession; container: HTMLElement }[] = [];

afterEach(() => {
    for (const fixture of staged) {
        fixture.session.dispose();
    }
    staged.length = 0;
    const selection = document.getSelection();
    if (selection !== null) {
        selection.removeAllRanges();
    }
});

function stagedSession(overrides: Partial<PresentationAllowances> | null = null): {
    session: EditorSession;
    container: HTMLElement;
} {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const session = new EditorSession(ENGINE, overrides);
    session.initialize();
    session.setProjectionPainter((root) => {
        if (root !== null) {
            container.appendChild(root);
        }
    });
    session.setEditing(true);

    const opened = session.open(TWO_PARAGRAPHS);
    if (!opened.ok || opened.render === null) {
        throw new Error('the staged session must open a document: ' + opened.code);
    }
    const root = opened.render.root;
    if (root === null) {
        throw new Error('the staged session must produce a projection root');
    }
    container.appendChild(root);
    if (!session.attachSelection(document)) {
        throw new Error('the selection listeners must attach');
    }

    const run = container.querySelector('span');
    if (run === null || run.firstChild === null) {
        throw new Error('the projection must contain a text run');
    }
    const selection = document.getSelection();
    if (selection === null) {
        throw new Error('the test document exposes no selection');
    }
    selection.setBaseAndExtent(run.firstChild!, 0, run.firstChild!, 3);
    document.dispatchEvent(new Event('selectionchange'));

    const fixture = { session, container };
    staged.push(fixture);
    return fixture;
}

function appliedInsertion(session: EditorSession, text: string, withEnvelope: boolean = true): {
    status: string;
    timing: TransactionTiming;
} {
    const identity = session.summary().snapshotIdentity!;
    const envelope: InteractionEnvelope | null = withEnvelope
        ? new InteractionTimer(true).envelope()
        : null;
    const outcome = session.transact({
        commands: insertCommands(identity, text),
        gesture: 'insertText',
        selection: session.currentSelection()!,
        origin: 'intent',
        interaction: envelope,
    });
    expect(outcome.status).toBe('applied');
    return { status: outcome.status, timing: outcome.timing };
}

/** One dispatch attempt, applied or refused: either way the contract records exactly one sample for it. */
function attemptInsertion(session: EditorSession): void {
    const identity = session.summary().snapshotIdentity!;
    session.transact({
        commands: insertCommands(identity, 'a'),
        gesture: 'insertText',
        selection: session.currentSelection(),
        origin: 'intent',
        interaction: new InteractionTimer(true).envelope(),
    });
}

describe('the session measures the stages it actually ran', () => {
    test('an applied interaction publishes all seven stages with call counts', () => {
        const fixture = stagedSession();
        const timing = appliedInsertion(fixture.session, 'x').timing;
        expect(typeof timing.eventMs).toBe('number');
        expect(typeof timing.resolutionMs).toBe('number');
        expect(typeof timing.transactionMs).toBe('number');
        expect(typeof timing.mappingMs).toBe('number');
        expect(typeof timing.projectionMs).toBe('number');
        expect(typeof timing.restorationMs).toBe('number');
        expect(typeof timing.interactionMs).toBe('number');
        expect(timing.transactionCalls).toBe(1);
        expect(timing.projectionCalls).toBe(1);
        expect(timing.restorationCalls).toBe(1);
        expect(timing.eventCalls).toBe(1);
        expect(timing.interactionCalls).toBe(1);
        for (const duration of [timing.eventMs, timing.resolutionMs, timing.transactionMs, timing.mappingMs,
            timing.projectionMs, timing.restorationMs, timing.interactionMs]) {
            expect(duration).toBeGreaterThanOrEqual(0);
        }
    });

    test('P-7 is measured independently and contains the stages it is defined to contain', () => {
        const fixture = stagedSession();
        const timer = new InteractionTimer(true);
        // Real work in the handler's resolution, so the cost the instrument must not count twice is a cost the clock
        // can see (P.4.3-R1 F02).
        timer.resolution(() => {
            let sink = 0;
            for (let index = 0; index < 200_000; index += 1) {
                sink += index;
            }
            return sink;
        });
        const identity = fixture.session.summary().snapshotIdentity!;
        const outcome = fixture.session.transact({
            commands: insertCommands(identity, 'y'),
            gesture: 'insertText',
            selection: fixture.session.currentSelection()!,
            origin: 'intent',
            interaction: timer.envelope(),
        });
        const timing = outcome.timing;
        // The total starts at the handler's entry and stops when restoration finished, so it covers the stages plus the
        // work between them. P-2 is now inside the sum: the six inner stages are disjoint, so this is the relation the
        // contract states, and a resolution counted in both P-1 and P-2 would break it.
        expect(timing.interactionMs).toBeGreaterThanOrEqual(
            timing.eventMs + timing.resolutionMs + timing.transactionMs + timing.mappingMs + timing.projectionMs
            + timing.restorationMs);
        expect(timing.interactionMs).toBeGreaterThan(0);
        // P-2 is the sum of the handler's resolution and the dispatcher's own re-derivation, so it counts both.
        expect(timing.resolutionCalls).toBeGreaterThanOrEqual(2);
    });

    test('a request with no handler envelope reports P-1 and P-7 as not measured', () => {
        const fixture = stagedSession();
        const timing = appliedInsertion(fixture.session, 'z', false).timing;
        expect(timing.eventCalls).toBe(0);
        expect(timing.interactionCalls).toBe(0);
        expect(timing.transactionCalls).toBe(1);

        const summary = fixture.session.performanceSummary();
        expect(stageRow(summary, 'P-1').measured).toBe(0);
        expect(stageRow(summary, 'P-7').measured).toBe(0);
        expect(stageRow(summary, 'P-3').measured).toBe(1);
    });

    test('a command entry measures P-7 but contributes no P-1 measurement', () => {
        const fixture = stagedSession();
        const timer = new InteractionTimer(false);
        timer.resolution(() => 'the caret gate a toolbar command ran');
        const identity = fixture.session.summary().snapshotIdentity!;
        const outcome = fixture.session.transact({
            commands: insertCommands(identity, 'c'),
            gesture: 'format',
            selection: fixture.session.currentSelection()!,
            origin: 'intent',
            interaction: timer.envelope(),
        });
        const timing = outcome.timing;
        // The handler-side work is real and inside P-7, but there was no browser event behind it, so the browser event
        // stage stays out of the statistics rather than being credited with work an event never did.
        expect(timing.eventCalls).toBe(0);
        expect(timing.interactionCalls).toBe(1);
        expect(timing.interactionMs).toBeGreaterThan(0);
        expect(timing.resolutionCalls).toBeGreaterThanOrEqual(1);

        const summary = fixture.session.performanceSummary();
        expect(stageRow(summary, 'P-1').measured).toBe(0);
        expect(stageRow(summary, 'P-1').notMeasured).toBe(1);
        expect(stageRow(summary, 'P-7').measured).toBe(1);
        expect(stageRow(summary, 'P-2').measured).toBe(1);
    });

    test('a refusal reports the stages it reached rather than a row of zeros', () => {
        const fixture = stagedSession();
        const session = fixture.session;
        const identity = session.summary().snapshotIdentity!;
        // A selection this session does not own: the dispatcher refuses before the engine is reached.
        const outcome = session.transact({
            commands: insertCommands(identity, 'q'),
            gesture: 'insertText',
            selection: null,
            origin: 'intent',
            interaction: new InteractionTimer(true).envelope(),
        });
        expect(outcome.status).not.toBe('applied');
        expect(outcome.timing.transactionCalls).toBe(0);
        expect(outcome.timing.eventCalls).toBe(1);

        const summary = session.performanceSummary();
        expect(stageRow(summary, 'P-3').measured).toBe(0);
        expect(stageRow(summary, 'P-3').notMeasured).toBe(1);
        expect(stageRow(summary, 'P-1').measured).toBe(1);
    });

    test('the projection stage covers the synchronous host DOM attachment as well as the renderer rebuild', () => {
        const fixture = stagedSession();
        const session = fixture.session;
        const container = fixture.container;

        // P.4.3-R1 F02: the painter measures its own span on the same clock the stage uses, while doing the work a host's
        // paint callback really performs - attaching the rebuilt root and a batch of its descendants into the host
        // element. No spin and no threshold: the assertion is a relation between two readings of one clock, so it holds
        // on a busy machine as well as an idle one, and it fails if the stage is narrowed back to the renderer's own
        // return, which is the attribution this case exists to protect.
        let painterMeasuredMs = -1;
        session.setProjectionPainter((root) => {
            const painterStarted = stageNow();
            if (root !== null) {
                container.appendChild(root);
                for (let index = 0; index < 200; index += 1) {
                    container.appendChild(document.createElement('span'));
                }
            }
            painterMeasuredMs = stageNow() - painterStarted;
        });

        const timing = appliedInsertion(session, 'k').timing;
        expect(painterMeasuredMs).toBeGreaterThanOrEqual(0);
        expect(timing.projectionCalls).toBe(1);
        expect(timing.projectionMs).toBeGreaterThanOrEqual(painterMeasuredMs);
        // The host's synchronous DOM attachment is not a paint: the callback returns as soon as the host has attached
        // the root, and what the browser then paints is outside this stage and outside every stage this layer measures.
        expect(timing.projectionMs).toBeLessThanOrEqual(timing.interactionMs);
    });

    test('the published timing keeps the fields a P.3 reader already had', () => {
        const fixture = stagedSession();
        const outcome = appliedInsertion(fixture.session, 'w');
        expect(typeof outcome.timing.dispatchMs).toBe('number');
        expect(typeof outcome.timing.totalMs).toBe('number');
        expect(outcome.status).toBe('applied');
    });
});

describe('the session\'s retention stays bounded (§6)', () => {
    test('repeated editing retains no more than the allowance', () => {
        // The window is narrowed for this case so the arithmetic is proven with few dispatches. The bound, the drop
        // accounting and the stated basis are the same facts at any allowance, and driving 500 real transactions made
        // the case depend on how fast a cold CI runner can run the engine: it passed on a warm machine and timed out
        // on a shared runner, which is exactly the machine dependence the plan's F08 keeps out of the suites. The
        // default allowance itself is pinned in `limits.test.ts`, and the collector's own ring bound is asserted
        // arithmetically against the collector above without an engine behind it.
        const fixture = stagedSession({ maxPerformanceSamples: 12 });
        const session = fixture.session;
        expect(session.presentationAllowances().maxPerformanceSamples).toBe(12);
        for (let index = 0; index < 60; index += 1) {
            appliedInsertion(session, 'a');
        }
        const summary = session.performanceSummary();
        expect(summary.total).toBe(60);
        expect(summary.retained).toBe(12);
        expect(summary.dropped).toBe(48);
        expect(summary.basis).toBe('retained-window');
    });

    test('a host may narrow the sample window through the same allowance record', () => {
        const fixture = stagedSession({ maxPerformanceSamples: 5 });
        const session = fixture.session;
        expect(session.presentationAllowances().maxPerformanceSamples).toBe(5);
        for (let index = 0; index < 40; index += 1) {
            appliedInsertion(session, 'a');
        }
        const summary = session.performanceSummary();
        expect(summary.retained).toBe(5);
        expect(summary.dropped).toBe(35);
        // Narrowing the performance window must not narrow any other gate.
        expect(session.presentationAllowances().maxProjectedNodes)
            .toBe(DEFAULT_ALLOWANCES.maxProjectedNodes);
    });

    test('a widening past the ceiling is refused at construction', () => {
        expect(() => new EditorSession(ENGINE, { maxPerformanceSamples: 10_000 })).toThrow(TypeError);
    });

    test('disposal releases the samples', () => {
        const fixture = stagedSession();
        const session = fixture.session;
        appliedInsertion(session, 'a');
        expect(session.performanceSummary().retained).toBe(1);
        session.dispose();
        const summary = session.performanceSummary();
        // A disposed session has no interaction history at all: the window is empty and the counters restart with it,
        // so nothing about the released samples survives disposal.
        expect(summary.retained).toBe(0);
        expect(summary.total).toBe(0);
    });

    test('reloading a document records one sample per dispatch and accumulates nothing else', () => {
        const fixture = stagedSession({ maxPerformanceSamples: 4 });
        const session = fixture.session;
        for (let cycle = 0; cycle < 3; cycle += 1) {
            session.open(TWO_PARAGRAPHS);
            // The dispatch is not asserted to apply: after a replacement the selection this session owned qualified the
            // projection that has since been retired, and a refusal is a dispatch this contract still records exactly once.
            attemptInsertion(session);
        }
        const summary = session.performanceSummary();
        expect(summary.total).toBe(3);
        expect(summary.retained).toBe(3);
        expect(summary.dropped).toBe(0);
        // Every published row is scalars only, so no sample can be holding a snapshot, a selection or a node from a
        // document this session has already replaced.
        for (const row of summary.stages) {
            for (const value of Object.values(row)) {
                expect(['number', 'string']).toContain(typeof value);
            }
        }
    });
});

// ------------------------------------------------------------------ P.4.3-R1 F03: the disposed lifecycle

/**
 * One dispatch attempt against a session that has been disposed. The request is deliberately well-formed apart from
 * the identity it names: the dispatcher refuses it at its disposal gate, before any other authority is consulted, so
 * what is under test is the lifecycle rather than the request.
 */
function attemptAfterDisposal(session: EditorSession) {
    return session.transact({
        commands: insertCommands('no-longer-in-force', 'a'),
        gesture: 'insertText',
        selection: null,
        origin: 'intent',
        interaction: new InteractionTimer(true).envelope(),
    });
}

describe('a disposed session cannot acquire new performance samples (P.4.3-R1 F03)', () => {
    test('a populated window is empty the moment the session is disposed', () => {
        const session = stagedSession().session;
        for (let index = 0; index < 5; index += 1) {
            appliedInsertion(session, 'a');
        }
        expect(session.performanceSummary().retained).toBe(5);
        expect(session.dispose()).toBe(true);

        const summary = session.performanceSummary();
        expect(summary.retained).toBe(0);
        expect(summary.total).toBe(0);
        expect(summary.dropped).toBe(0);
        expect(summary.basis).toBe('whole-session');
        for (const row of summary.stages) {
            expect(row.measured).toBe(0);
            expect(row.notMeasured).toBe(0);
        }
    });

    test('a transaction attempted after disposal records no sample', () => {
        const session = stagedSession().session;
        appliedInsertion(session, 'a');
        session.dispose();
        expect(session.performanceSummary().total).toBe(0);

        attemptAfterDisposal(session);
        attemptAfterDisposal(session);
        const summary = session.performanceSummary();
        // The refusal is still returned to the caller, but it is not an interaction this session performed. Without this
        // gate, `dispose()` empties the window and every later attempt repopulates it, so a session taken off the page
        // keeps measurement data alive for as long as anything still holds a reference to it - which is the retention
        // guarantee §6 makes about disposal, not about the ring's size.
        expect(summary.total).toBe(0);
        expect(summary.retained).toBe(0);
        expect(summary.dropped).toBe(0);
        expect(summary.outcomes).toEqual([]);
    });

    test('repeated disposal changes nothing and records nothing', () => {
        const session = stagedSession().session;
        appliedInsertion(session, 'a');
        expect(session.dispose()).toBe(true);
        expect(session.dispose()).toBe(false);
        expect(session.dispose()).toBe(false);
        attemptAfterDisposal(session);

        const summary = session.performanceSummary();
        expect(summary.total).toBe(0);
        expect(summary.retained).toBe(0);
        expect(summary.dropped).toBe(0);
    });

    test('the disposed-session refusal keeps its semantics while recording nothing', () => {
        const session = stagedSession().session;
        session.dispose();
        const outcome = attemptAfterDisposal(session);
        expect(outcome.ok).toBe(false);
        expect(outcome.status).toBe('not-dispatched');
        expect(outcome.code).toBe('sessionDisposed');
        expect(outcome.canonicalAdvanced).toBe(false);
        expect(outcome.commandsApplied).toBe(0);
        expect(outcome.mappingSteps).toBe(0);
        expect(outcome.selectionStatus).toBe('preserved');
        expect(outcome.projectionFailed).toBe(false);
        // The stages the attempt really did reach are still reported: the handler's clock ran, the engine's did not.
        expect(outcome.timing.transactionCalls).toBe(0);
        expect(outcome.timing.eventCalls).toBe(1);
        expect(outcome.timing.interactionCalls).toBe(1);

        const summary = session.performanceSummary();
        expect(summary.total).toBe(0);
        expect(summary.retained).toBe(0);
    });

    test('the collector stays empty through the whole disposed lifecycle', () => {
        const session = stagedSession().session;
        for (let index = 0; index < 3; index += 1) {
            appliedInsertion(session, 'a');
        }
        expect(session.performanceSummary().retained).toBe(3);
        session.dispose();

        for (let index = 0; index < 4; index += 1) {
            attemptAfterDisposal(session);
            expectEmptyWindow(session.performanceSummary());
            session.performanceClear();
            expectEmptyWindow(session.performanceSummary());
            session.dispose();
            expectEmptyWindow(session.performanceSummary());
        }
    });
});

/** Every published counter, row and aggregate of a window that holds nothing. */
function expectEmptyWindow(summary: PerformanceSummary): void {
    expect(summary.total).toBe(0);
    expect(summary.retained).toBe(0);
    expect(summary.dropped).toBe(0);
    expect(summary.basis).toBe('whole-session');
    expect(summary.outcomes).toEqual([]);
    expect(summary.containment.samples).toBe(0);
    for (const row of summary.stages) {
        expect(row.measured).toBe(0);
        expect(row.notMeasured).toBe(0);
    }
}
