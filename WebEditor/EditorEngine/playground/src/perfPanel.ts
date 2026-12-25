// WE-M1.4-P.4.3 (WP-P43-02): the stage-timing panel.
//
// This is the P.4 deliverable the Implementation Plan names (`playground/src/perfPanel.ts`, Architecture §12 measurement
// contract). Its job is presentation only: it takes the bounded summary the session's collector publishes and turns it
// into the fixed seven-row record the page shows. It measures nothing, starts no clock, and holds no reference to a
// session, a snapshot, a selection or a DOM node, so the panel cannot become a second source of timing truth or a place
// where interaction data accumulates.
//
// Two rules from the Playground Verification Plan shape what follows.
//
//   1. The seven stages are the contract's, in the contract's order, with the plan's own labels. A panel that renamed
//      `P-2` or dropped a stage would make the figure in the page unreadable against the record it is meant to support,
//      so the row list is projected from the stage vocabulary rather than written out here.
//   2. F08: neither the engine transaction stage nor the total interaction interval may be presented as complete user-
//      visible latency. Browser paint, compositing and network are outside every stage, and for a toolbar command the
//      host round trip is too. The disclaimer is therefore part of the published record rather than a caption the page
//      may omit, and a stage no interaction reached is published as *not measured* rather than as a duration of zero.

import type { PerformanceSummary, PerformanceStageSummary } from '../../browser/src/index';

/**
 * One published row of the panel.
 *
 * The statistics are the collector's own, passed through unchanged: rounding them here would put a measured-but-tiny
 * duration and a never-measured one in the same position, which is the distinction the contract exists to preserve.
 */
export interface PerformancePanelRow {
    stage: string;
    label: string;
    /** Interactions in the retained window that reached this stage. */
    measured: number;
    /** Interactions in the retained window that never reached it, reported rather than folded into the statistics. */
    notMeasured: number;
    minMs: number;
    medianMs: number;
    p95Ms: number;
    maxMs: number;
    sumMs: number;
}

/** The panel the Playground publishes. */
export interface PerformancePanel {
    ok: boolean;
    /** Interactions this session has recorded, including the ones the bounded window dropped. */
    total: number;
    retained: number;
    dropped: number;
    /**
     * Whether the aggregates describe the whole session or only its most recent tail. A reader comparing a percentile
     * against a `total` much larger than `retained` has to know which of the two the percentile came from.
     */
    basis: string;
    /** The clock the figures came from, so a coarse environment is visible next to the figures it produced. */
    clockMs: number;
    stages: PerformancePanelRow[];
    /**
     * F08: what the figures do not include. Published with the rows so a screenshot of the panel cannot be read as a
     * user-visible latency claim.
     */
    excludes: string;
    /** True when no interaction has been recorded yet, so an empty panel is not mistaken for a fast one. */
    empty: boolean;
    /** Rows removed to fit the response budget. The row list is fixed at the stage vocabulary, so this stays zero. */
    omitted: number;
    /** Serialized size of the panel as published, measured after JSON encoding. */
    serializedBytes: number;
}

/**
 * F08, stated in the panel's own words.
 *
 * The wording is deliberately part of the payload: the milestone forbids describing P-3 or P-7 as complete user-visible
 * latency, and a panel that relied on a caption outside the record would let the figure travel without the qualification.
 */
export const PERFORMANCE_DISCLAIMER =
    'Stage durations exclude browser paint, compositing and network latency, and exclude any host round trip around '
    + 'the command that produced them. Neither the engine transaction stage (P-3) nor the total interaction interval '
    + '(P-7) is complete user-visible latency.';

/**
 * Project the collector's bounded summary into the panel the page shows.
 *
 * @param summary The summary the session published against the interop response budget.
 * @param serializedBytesOf A byte measure over the published shape, supplied by the caller so the panel is measured in
 *     the same way every other Playground report is.
 */
export function projectPerformancePanel(summary: PerformanceSummary,
    serializedBytesOf: (value: unknown) => number): PerformancePanel {
    const stages: PerformancePanelRow[] = [];
    for (const row of summary.stages) {
        stages.push({
            stage: row.stage,
            label: row.label,
            measured: row.measured,
            notMeasured: row.notMeasured,
            minMs: row.minMs,
            medianMs: row.medianMs,
            p95Ms: row.p95Ms,
            maxMs: row.maxMs,
            sumMs: row.sumMs,
        });
    }

    const panel: PerformancePanel = {
        ok: true,
        total: summary.total,
        retained: summary.retained,
        dropped: summary.dropped,
        basis: summary.basis,
        clockMs: summary.clockMs,
        stages,
        excludes: PERFORMANCE_DISCLAIMER,
        empty: summary.total === 0,
        omitted: 0,
        serializedBytes: 0,
    };
    panel.serializedBytes = serializedBytesOf(panel);
    return panel;
}
