// WE-M1.4-P.1 (WP2): the bounded diagnostic collector (AD-P07, amendment F07.6/F07.7).
//
// Retention is the whole point of this module. Records are scalars only, the count is capped by a ring, and each
// record's payload is capped by a truncation marker. Nothing here can hold a snapshot, a transaction result, a
// mapping, a DOM node or a closure over any of them, which is what makes the "bounded through inspector records,
// closures or event listeners" requirement checkable rather than aspirational.

import { PlaygroundCode, codeText } from './codes';
import { PresentationAllowances, allowancesOf } from './limits';

/** A published diagnostic. Every field is a scalar. */
export interface DiagnosticRecord {
    /** Monotonic sequence number within the session, so a dropped record is visible as a gap. */
    seq: number;
    /** A stable label for the kind of event being reported. */
    kind: string;
    /** A `playground.*` code when the record reports a refusal or fault, otherwise null. */
    code: PlaygroundCode | null;
    /** Short human-readable detail, capped at the payload allowance. */
    detail: string;
    /** True when `detail` was truncated to fit the payload allowance. */
    detailTruncated: boolean;
    /** The snapshot generation the record refers to, when known. */
    snapshotGeneration: number | null;
    /** The projection generation the record refers to, when known. */
    projectionGeneration: number | null;
}

/** The published summary. Bounded by construction: counts and a capped window, never a full history. */
export interface DiagnosticSummary {
    total: number;
    retained: number;
    dropped: number;
    byCode: { code: string; count: number }[];
    records: DiagnosticRecord[];
}

export class DiagnosticsCollector {
    private readonly maxRecords: number;
    private readonly maxPayload: number;

    private records: DiagnosticRecord[] = [];
    private total = 0;
    private dropped = 0;
    private counts = new Map<string, number>();

    constructor(allowances?: Partial<PresentationAllowances> | null) {
        const merged = allowancesOf(allowances ?? null).allowances;
        this.maxRecords = merged.maxDiagnosticRecords;
        this.maxPayload = merged.maxDiagnosticPayloadChars;
    }

    /**
     * Record one diagnostic.
     *
     * The payload is capped before storage, so an unbounded detail string from an engine diagnostic array can never
     * become an unbounded retention. The ring drops the oldest record when full, and the drop is itself visible.
     */
    record(kind: string, code: PlaygroundCode | null, detail: string,
        snapshotGeneration: number | null, projectionGeneration: number | null): DiagnosticRecord {
        this.total += 1;

        const raw = detail ?? '';
        let text = raw;
        let truncated = false;
        if (text.length > this.maxPayload) {
            text = text.substring(0, this.maxPayload);
            truncated = true;
        }

        const entry: DiagnosticRecord = {
            seq: this.total,
            kind,
            code,
            detail: text,
            detailTruncated: truncated,
            snapshotGeneration,
            projectionGeneration,
        };

        this.records.push(entry);
        if (this.records.length > this.maxRecords) {
            this.records.shift();
            this.dropped += 1;
        }

        const key = code ?? 'none';
        this.counts.set(key, (this.counts.get(key) ?? 0) + 1);

        return entry;
    }

    /**
     * Publish the bounded summary.
     *
     * `records` is a fresh array of fresh objects, so a caller cannot retain the collector's internal array by holding
     * the returned value, and a later mutation of the returned value cannot corrupt the collector.
     */
    summary(): DiagnosticSummary {
        const byCode: { code: string; count: number }[] = [];
        this.counts.forEach((count, code) => {
            byCode.push({ code, count });
        });
        byCode.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));

        const records: DiagnosticRecord[] = [];
        for (let index = 0; index < this.records.length; index += 1) {
            const source = this.records[index];
            records.push({
                seq: source.seq,
                kind: source.kind,
                code: source.code,
                detail: source.detail,
                detailTruncated: source.detailTruncated,
                snapshotGeneration: source.snapshotGeneration,
                projectionGeneration: source.projectionGeneration,
            });
        }

        return {
            total: this.total,
            retained: records.length,
            dropped: this.dropped,
            byCode,
            records,
        };
    }

    /** The most recent record for a code, or null. Used by the host to show the last refusal. */
    latest(code: PlaygroundCode): DiagnosticRecord | null {
        for (let index = this.records.length - 1; index >= 0; index -= 1) {
            if (this.records[index].code === code) {
                return this.records[index];
            }
        }
        return null;
    }

    /** Forget everything. Called on disposal so a disposed session retains no diagnostics. */
    clear(): void {
        this.records = [];
        this.counts = new Map<string, number>();
        this.dropped = 0;
        // `total` is deliberately retained: it is a scalar counter, and restarting it would make a later gap invisible.
    }

    /** The code text for a record, resolved through the published vocabulary. */
    static codeTextOf(record: DiagnosticRecord): string {
        return record.code === null ? '' : codeText(record.code);
    }
}
