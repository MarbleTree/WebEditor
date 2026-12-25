// WE-M1.4-P.4.3 §3 and §6: the interaction stage clock and the bounded stage-sample collector.
//
// The seven-stage measurement contract (Verification Plan §4, requirements PF-1..PF-5) needs two things this module
// owns. First, one clock: a stage figure is only comparable with another stage figure if both were taken from the same
// time base, so every span in the browser layer is measured through `stageNow()` rather than through a per-module choice
// of `Date.now()` or `performance.now()`. Second, a retention policy: a session that has been edited ten thousand times
// must not carry ten thousand samples, so the collector keeps a ring bounded by the `maxPerformanceSamples` allowance and
// reports the samples it dropped rather than hiding them (directive §6, "repeated editing does not cause unbounded
// retention of performance samples").
//
// What is retained is deliberately narrow. A sample is the seven stage durations plus a capped gesture label and a capped
// status label - all scalars. Nothing here can hold a snapshot, a transaction result, a mapping, a DOM node, an event or a
// closure over any of them, which is the same property the diagnostic collector was built for (AD-P07, F07.6/F07.7). The
// collector is an inspector: it counts interactions and aggregates their durations, and it is not a document history. It
// cannot answer "what was the document before this edit", and nothing in this milestone makes it able to.
//
// Two honesty rules are structural here rather than editorial. A stage that did not run on a path is stored as `null`,
// never as `0`, so a reader can tell "measured, and below the clock's resolution" from "this path never reached that stage"
// - the same reason the navigation report reports a category at zero instead of omitting it. And the aggregates are computed
// over the *retained* window, with `basis` naming whether that window is the whole session or only its tail, so a 95th
// percentile from a 200-sample ring is never silently presented as a 95th percentile of a 100 000-interaction session.

import { PresentationAllowances, allowancesOf, capText, serializedBytes } from './limits';

/**
 * The seven stages, in contract order.
 *
 * The ids are the Verification Plan's own labels, so a figure in a report, a row in the panel and a line in the
 * completion record all name the same stage. The labels are quoted from the plan's §4 table so a reader of the panel
 * does not have to know what `P-2` means.
 */
export const PERFORMANCE_STAGES = [
    { stage: 'P-1', label: 'browser event processing' },
    { stage: 'P-2', label: 'DOM-to-logical selection resolution' },
    { stage: 'P-3', label: 'engine transaction execution' },
    { stage: 'P-4', label: 'position and selection mapping' },
    { stage: 'P-5', label: 'projection and index rebuilding' },
    { stage: 'P-6', label: 'selection restoration' },
    { stage: 'P-7', label: 'total interaction-processing interval' },
] as const;

/**
 * One stage duration, in milliseconds.
 *
 * `null` is a measurement result, not an absence of data: it means this path never reached the stage. A `0` means the
 * stage ran and the clock could not resolve a difference. Conflating the two is what would make a refusal path look like
 * a fast transaction.
 */
export interface InteractionStages {
    'P-1': number | null;
    'P-2': number | null;
    'P-3': number | null;
    'P-4': number | null;
    'P-5': number | null;
    'P-6': number | null;
    'P-7': number | null;
}

/**
 * P.3 WP7 §10.4, extended by WE-M1.4-P.4.3 §3: where the measurable time in one editing dispatch went.
 *
 * The phases are reported separately because they answer different questions: transaction time is the engine's, projection
 * time is the renderer's, and mapping and restoration are the selection layer's. `totalMs` is the synchronous processing
 * window this layer controlled - it deliberately does not claim to include browser paint and supports no claim about
 * interactive frame rate (directive §10.4). No test asserts on these numbers.
 *
 * P.4.3 adds the two stages the contract names and could not previously measure - P-1 browser event processing and P-2
 * DOM-to-logical selection resolution - and measures P-7 independently from the event handler's entry rather than from the
 * dispatcher's. Each stage duration is paired with a call count, because a duration of zero means two different things
 * depending on whether the stage ran: the counts are what let a reader tell them apart. `dispatchMs` and `totalMs` are
 * retained so a report a developer read in P.3 and P.4.2b still carries the fields it carried.
 *
 * Neither P-3 nor P-7 is a user-visible latency figure. P-7 stops at the end of selection restoration; browser paint,
 * compositing and any host round trip are outside it (Verification Plan F08). P-5 ends when the host's synchronous DOM
 * attachment and synchronous paint callback return, which is a different thing from the browser having painted the new
 * root - the callback hands the new root to the host and the host attaches it, and the paint that follows is outside
 * every stage this layer measures.
 *
 * The six inner stages are disjoint and P-7 is stopped at the documented endpoint of the last of them, so the containment
 * relation the contract states is P-7 ≥ P-1 + P-2 + P-3 + P-4 + P-5 + P-6 and the difference is a per-sample quantity,
 * published as `containment` by the collector rather than left for a reader to derive from stage medians.
 */
export interface TransactionTiming {
    /** P-1: browser event processing, from handler entry to the moment the request was built, excluding P-2. */
    eventMs: number;
    eventCalls: number;
    /** P-2: DOM-to-logical selection resolution, summed over the handler's and the dispatcher's own resolutions. */
    resolutionMs: number;
    resolutionCalls: number;
    /** P-3: engine transaction execution. */
    transactionMs: number;
    transactionCalls: number;
    /** P-4: position and selection mapping. */
    mappingMs: number;
    mappingCalls: number;
    /** P-5: projection and index rebuilding, the editing-host and observer reattachment, and the synchronous host DOM attachment and paint callback. */
    projectionMs: number;
    projectionCalls: number;
    /** P-6: selection restoration. */
    restorationMs: number;
    restorationCalls: number;
    /** P-7: the total interaction-processing interval, measured from event entry to the moment selection restoration finished. */
    interactionMs: number;
    interactionCalls: number;
    /** Retained P.3 aggregate: the dispatcher's own synchronous processing window. */
    dispatchMs: number;
    /** Retained P.3 aggregate: dispatch entry to outcome, for a report that has no handler envelope. */
    totalMs: number;
}

/**
 * The handler-side half of one interaction, handed to the dispatcher with the request that came from it.
 *
 * P-1 and P-2 cannot be measured inside `transact()`: by the time a request reaches the dispatcher, the browser event
 * handler that resolved the user's caret has already returned. The handler therefore starts a clock when it is entered
 * and attaches what it measured to the request. `enteredAt` is what makes P-7 independent of the dispatch window - it is
 * the event entry, not the dispatcher's own start.
 */
export interface InteractionEnvelope {
    /** The clock reading taken when the handler that produced this request was entered. */
    enteredAt: number;
    /**
     * Whether this clock started at a browser event or at a host command entry. P-1 is the browser event processing
     * stage, so a Playground toolbar command - which reaches the layer through C# interop with no event behind it -
     * contributes no P-1 measurement even though its handler-side work is real and is still covered by P-7.
     */
    fromEvent: boolean;
    /**
     * P-1: handler-side processing, from entry to the moment the request was built, **excluding** the time charged to
     * P-2 below. The two spans are disjoint so a sum of the stage spans means something.
     */
    eventMs: number;
    /** P-2: the DOM-to-logical resolutions this handler performed, summed. */
    resolutionMs: number;
    /** How many DOM-to-logical resolutions the handler performed. Zero means it performed none, not that they were free. */
    resolutionCalls: number;
}

/**
 * Start one interaction clock.
 *
 * A handler calls this at its entry, wraps each DOM-to-logical resolution it performs in `resolution()`, and hands
 * `envelope()` to the dispatcher. The clock holds four numbers and no references, so retaining one is not retaining an
 * event, a node or a selection.
 */
export class InteractionTimer {
    readonly enteredAt: number;

    /**
     * Whether this clock started at a browser event or at a host command entry.
     *
     * The dispatcher needs the distinction to keep P-1 honest: a Playground toolbar command enters the layer through
     * C# interop with no browser event behind it, and crediting its handler-side work to the browser event stage would
     * report a stage the path never ran. The work is still inside P-7, which measures the whole interval this layer
     * owns however it was entered.
     */
    readonly fromEvent: boolean;

    resolutionMs = 0;
    resolutionCalls = 0;

    constructor(fromEvent: boolean) {
        this.fromEvent = fromEvent;
        this.enteredAt = stageNow();
    }

    /**
     * Time one DOM-to-logical resolution.
     *
     * The value the caller gets back is exactly the value the wrapped call returned - timing is not allowed to change
     * what a resolution decided - and the duration and the call count accumulate, because a handler that resolves the
     * caret twice has done that work twice.
     */
    resolution<T>(resolve: () => T): T {
        const started = stageNow();
        const value = resolve();
        this.resolutionMs += stageNow() - started;
        this.resolutionCalls += 1;
        return value;
    }

    /**
     * The envelope to attach to a request.
     *
     * `eventMs` is read at the moment of the call, which is the point the handler has finished deciding and is about to
     * hand work to the dispatcher. Calling this earlier would understate P-1; the dispatcher never re-reads it, so a
     * handler that built a request and then did more work before dispatching would report that work as unmeasured.
     *
     * The resolutions this handler performed are then subtracted from that interval (P.4.3-R1 F02). They are already
     * charged to P-2, and leaving them inside P-1 as well makes the two stages overlap by construction, which invalidates
     * every additive reading of them - including the containment relation the contract states for P-7. P-1 is therefore
     * the handler's event processing that is not selection resolution, and the six inner stages are disjoint.
     */
    envelope(): InteractionEnvelope {
        const exitedAt = stageNow();
        return {
            enteredAt: this.enteredAt,
            fromEvent: this.fromEvent,
            eventMs: exitedAt - this.enteredAt - this.resolutionMs,
            resolutionMs: this.resolutionMs,
            resolutionCalls: this.resolutionCalls,
        };
    }
}

/**
 * The clock every stage span in this layer is taken from.
 *
 * `performance.now()` is used where it exists because a document edit is far shorter than the one-millisecond floor a
 * wall-clock reading has, and a stage that reads `0` because the clock could not see it is a measurement artefact rather
 * than a result. The reading is monotonic within one page, which is all a duration needs; it is not an epoch time, and
 * nothing in this layer compares a stage reading with a wall-clock reading. Where no high-resolution clock is present the
 * wall clock is used instead, and the collector's `clockResolutionMs` tells the reader how coarse the figures are.
 */
export function stageNow(): number {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        return performance.now();
    }
    return Date.now();
}

/**
 * The resolution of the clock this environment actually offers, measured rather than assumed.
 *
 * A measurement report that does not state its floor cannot be read: a stage of `0.00 ms` on a 100 ms clock means
 * something very different from a stage of `0.00 ms` on a microsecond one. The probe takes readings until one differs
 * from the first, so the figure is what this browser or runtime returned, not what its documentation promises.
 */
export function clockResolutionMs(): number {
    if (typeof performance === 'undefined' || typeof performance.now !== 'function') {
        return 1;
    }
    const first = performance.now();
    for (let attempt = 0; attempt < 10_000; attempt += 1) {
        const next = performance.now();
        if (next !== first) {
            return next - first;
        }
    }
    // The clock never moved within the probe window. Reported as the wall-clock floor rather than as zero, because
    // "unresolvable at this resolution" is a statement about the clock, not about the work.
    return 1;
}

/** One retained sample: the seven stage durations of one interaction, plus two capped labels. Every field is a scalar. */
interface PerformanceSample {
    seq: number;
    gesture: string;
    status: string;
    stages: InteractionStages;
}

/**
 * One row of the outcome breakdown: how many retained samples ended in one transaction outcome.
 *
 * `applied`, `no-change` and the refusal statuses are different measurements of different work, and a cell that mixes
 * them cannot be read as the cost of the operation it names. The statuses are the engine's and this layer's own outcome
 * strings, capped on the way in, so the vocabulary is whatever the retained window actually produced.
 */
export interface PerformanceOutcomeSummary {
    status: string;
    samples: number;
}

/** One row of the published aggregate: the statistics for one stage over the retained window. */
export interface PerformanceStageSummary {
    stage: string;
    label: string;
    /** Samples in the retained window that reached this stage. */
    measured: number;
    /** Samples in the retained window that never reached it, reported rather than folded into the statistics. */
    notMeasured: number;
    minMs: number;
    medianMs: number;
    p95Ms: number;
    maxMs: number;
    sumMs: number;
}

/**
 * The unattributed interval inside one interaction, computed per sample.
 *
 * This is the only honest way to answer "how much of P-7 did the stages account for": the residual is calculated from
 * the seven figures of a single sample and then aggregated, never by subtracting one stage's median from another stage's
 * median, which compares different interactions and can produce a negative interval that never existed. Samples where any
 * of the seven stages was not measured are excluded and counted, not guessed at.
 */
export interface PerformanceContainmentSummary {
    /** The arithmetic this row is, stated so a reader cannot re-derive it wrongly. */
    method: string;
    /** Retained samples where all seven stages were measured, so the residual is defined. */
    samples: number;
    /** Retained samples excluded because at least one stage was not measured. */
    notMeasured: number;
    minMs: number;
    medianMs: number;
    p95Ms: number;
    maxMs: number;
    sumMs: number;
}

/**
 * The published performance summary.
 *
 * Counts and aggregates only: the retained samples themselves are not published, so the payload is bounded by the fixed
 * stage, outcome and containment vocabulary rather than by the sample allowance. A caller that wants the window's extent
 * reads `retained`, `dropped` and `basis`.
 */
export interface PerformanceSummary {
    /** Interactions this session has recorded, including the ones the ring dropped. */
    total: number;
    retained: number;
    dropped: number;
    /**
     * Whether the aggregates describe the whole session or only its most recent tail. A reader comparing a 95th
     * percentile against a `total` far larger than `retained` has to know which of the two the percentile came from.
     */
    basis: string;
    /** The clock the figures came from, so a coarse environment is visible next to the figures it produced. */
    clockMs: number;
    stages: PerformanceStageSummary[];
    /**
     * The transaction outcomes the retained samples ended in, so a reader can tell the cost of an applied operation
     * from the cost of a no-change or a refusal. Ordered by sample count descending, then by status, so the rows are
     * stable for identical windows.
     */
    outcomes: PerformanceOutcomeSummary[];
    /** The per-sample unattributed interval inside P-7 (P.4.3-R1 F02). */
    containment: PerformanceContainmentSummary;
    /** Records removed to fit the aggregate interop response budget, reported not hidden (R1 F06 convention). */
    omitted: number;
    /** Serialized size of the summary as published, measured after JSON encoding. */
    serializedBytes: number;
}

/**
 * Nearest-rank percentile over a sorted sample window.
 *
 * The method is stated because the milestone requires a reproducible methodology: rank is `ceil(p/100 * n)`, one-based,
 * clamped to the window. It is not an interpolated percentile, and it never invents a value between two observations.
 */
function rankOf(sorted: number[], percentile: number): number {
    if (sorted.length === 0) {
        return 0;
    }
    const rank = Math.ceil((percentile / 100) * sorted.length);
    return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

export class PerformanceCollector {
    private readonly maxSamples: number;

    private samples: PerformanceSample[] = [];
    private total = 0;
    private dropped = 0;
    private readonly allowances: PresentationAllowances;

    constructor(allowances?: Partial<PresentationAllowances> | null) {
        // `allowancesOf` is idempotent over an already-resolved record, so a session may hand it its own effective
        // record and the collector enforces exactly the same gate the session does.
        this.allowances = allowancesOf(allowances ?? null).allowances;
        this.maxSamples = this.allowances.maxPerformanceSamples;
    }

    /** F01 convention: the effective allowances this collector enforces, as a frozen record. */
    allowancesEnforced(): PresentationAllowances {
        return this.allowances;
    }

    /**
     * Record one interaction's stage durations.
     *
     * The caller hands in the timing it already published, so the collector cannot disagree with the report about what
     * a stage cost. A stage whose call count is zero is stored as `null`: the path never reached it. The gesture and
     * status labels are capped on the way in, exactly as a diagnostic payload is, so no caller can grow a sample by
     * handing it a long string.
     */
    record(timing: TransactionTiming, gesture: string, status: string): PerformanceSample {
        this.total += 1;

        const cappedGesture = capText(gesture ?? '', this.allowances.maxLabelChars);
        const cappedStatus = capText(status ?? '', this.allowances.maxLabelChars);

        const entry: PerformanceSample = {
            seq: this.total,
            gesture: cappedGesture.text,
            status: cappedStatus.text,
            stages: {
                'P-1': timing.eventCalls > 0 ? timing.eventMs : null,
                'P-2': timing.resolutionCalls > 0 ? timing.resolutionMs : null,
                'P-3': timing.transactionCalls > 0 ? timing.transactionMs : null,
                'P-4': timing.mappingCalls > 0 ? timing.mappingMs : null,
                'P-5': timing.projectionCalls > 0 ? timing.projectionMs : null,
                'P-6': timing.restorationCalls > 0 ? timing.restorationMs : null,
                'P-7': timing.interactionCalls > 0 ? timing.interactionMs : null,
            },
        };

        this.samples.push(entry);
        if (this.samples.length > this.maxSamples) {
            this.samples.shift();
            this.dropped += 1;
        }

        return entry;
    }

    /**
     * The aggregate over the retained window.
     *
     * Statistics are computed per stage over the samples that reached it. A stage no sample reached reports zeros with
     * `measured: 0` and `notMeasured` naming how many samples skipped it, which is the "measured and absent" versus
     * "never measured" distinction the contract requires.
     */
    summary(): PerformanceSummary {
        const stages: PerformanceStageSummary[] = [];
        for (const definition of PERFORMANCE_STAGES) {
            const values: number[] = [];
            let notMeasured = 0;
            for (const sample of this.samples) {
                const value = sample.stages[definition.stage as keyof InteractionStages];
                if (value === null) {
                    notMeasured += 1;
                    continue;
                }
                values.push(value);
            }
            values.sort((a, b) => a - b);

            let sum = 0;
            for (const value of values) {
                sum += value;
            }

            stages.push({
                stage: definition.stage,
                label: definition.label,
                measured: values.length,
                notMeasured,
                minMs: values.length === 0 ? 0 : values[0],
                medianMs: rankOf(values, 50),
                p95Ms: rankOf(values, 95),
                maxMs: values.length === 0 ? 0 : values[values.length - 1],
                sumMs: sum,
            });
        }

        // Outcomes are counted over the retained window, so a cell's statistics can be read against the outcome they
        // actually describe instead of against a mixture of applied work, no-change and refusal.
        const outcomeCounts = new Map<string, number>();
        for (const sample of this.samples) {
            outcomeCounts.set(sample.status, (outcomeCounts.get(sample.status) ?? 0) + 1);
        }
        const outcomes: PerformanceOutcomeSummary[] = [];
        for (const entry of [...outcomeCounts.entries()]) {
            outcomes.push({ status: entry[0], samples: entry[1] });
        }
        outcomes.sort((a, b) => b.samples - a.samples || (a.status < b.status ? -1 : a.status > b.status ? 1 : 0));

        // The containment residual is per sample: the seven figures of one interaction, never one stage's median minus
        // another stage's median. A sample that skipped a stage contributes nothing here and is counted as excluded.
        const residuals: number[] = [];
        let containmentNotMeasured = 0;
        for (const sample of this.samples) {
            const p1 = sample.stages['P-1'];
            const p2 = sample.stages['P-2'];
            const p3 = sample.stages['P-3'];
            const p4 = sample.stages['P-4'];
            const p5 = sample.stages['P-5'];
            const p6 = sample.stages['P-6'];
            const p7 = sample.stages['P-7'];
            if (p1 === null || p2 === null || p3 === null || p4 === null || p5 === null || p6 === null || p7 === null) {
                containmentNotMeasured += 1;
                continue;
            }
            residuals.push(p7 - (p1 + p2 + p3 + p4 + p5 + p6));
        }
        residuals.sort((a, b) => a - b);
        let containmentSum = 0;
        for (const value of residuals) {
            containmentSum += value;
        }

        return {
            total: this.total,
            retained: this.samples.length,
            dropped: this.dropped,
            basis: this.dropped === 0 ? 'whole-session' : 'retained-window',
            clockMs: clockResolutionMs(),
            stages,
            outcomes,
            containment: {
                method: 'per-sample P-7 minus (P-1 + P-2 + P-3 + P-4 + P-5 + P-6)',
                samples: residuals.length,
                notMeasured: containmentNotMeasured,
                minMs: residuals.length === 0 ? 0 : residuals[0],
                medianMs: rankOf(residuals, 50),
                p95Ms: rankOf(residuals, 95),
                maxMs: residuals.length === 0 ? 0 : residuals[residuals.length - 1],
                sumMs: containmentSum,
            },
            omitted: 0,
            serializedBytes: 0,
        };
    }

    /**
     * The summary as it may cross the interop boundary.
     *
     * The published shape is fixed - seven stage rows, one row per outcome the window produced and one containment row,
     * all scalars - so it is measured against the response budget rather than assumed to fit. Unlike the diagnostic
     * window there is nothing to trim: if the fixed shape did not fit, the honest answer is that the budget is too small
     * for the stage vocabulary, which the caller reports through the returned `serializedBytes` and the host's own budget
     * fault. `omitted` stays zero because no row was removed.
     */
    publish(responseOverheadBytes = 0): PerformanceSummary {
        const published = this.summary();
        published.serializedBytes = serializedBytes(published) + responseOverheadBytes;
        return published;
    }

    /**
     * Forget everything. Called on disposal so a disposed session retains no samples, and by the page's window control
     * so a measurement run can isolate one batch of interactions.
     *
     * Unlike the diagnostic collector, this one restarts `total` as well. The diagnostic total is an audit counter -
     * restarting it would hide a gap between what was produced and what was retained - while the performance total is
     * the size of the window the published percentiles describe. Keeping a monotonic total across an explicit clear
     * would leave the panel reporting more interactions than it retained and more than it dropped at once, which is the
     * arithmetic the panel asks its reader to compare. Nothing about the cleared samples is kept anywhere.
     */
    clear(): void {
        this.samples = [];
        this.total = 0;
        this.dropped = 0;
    }
}

