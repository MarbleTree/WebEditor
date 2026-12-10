// WE-M1.4-P.1-R1 (F01, F06): the bounded diagnostic collector (AD-P07, amendment F07.6/F07.7).
//
// Retention is the whole point of this module. Records are scalars only, the count is capped by a ring, and each
// record's payload is capped by a truncation marker. Nothing here can hold a snapshot, a transaction result, a
// mapping, a DOM node or a closure over any of them, which is what makes the "bounded through inspector records,
// closures or event listeners" requirement checkable rather than aspirational.
//
// R1 adds two things. F01: the collector holds the *effective* allowance record it was handed, which for a session
// is the session's own resolved record, so the collector cannot drift to a different gate than the session enforces.
// F06: every variable-length field is capped on the way in, and `publish()` returns the summary trimmed to the
// aggregate interop response budget with the omission reported rather than hidden.

import { PlaygroundCode, codeText } from './codes';
import { PresentationAllowances, allowancesOf, capText, serializedBytes } from './limits';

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
    /** R1 F06: records removed to fit the aggregate interop response budget, reported not hidden. */
    omitted: number;
    /** R1 F06: serialized size of the summary as published, measured after JSON encoding. */
    serializedBytes: number;
}

export class DiagnosticsCollector {
    private readonly maxRecords: number;
    private readonly maxPayload: number;

    private records: DiagnosticRecord[] = [];
    private total = 0;
    private dropped = 0;
    private counts = new Map<string, number>();

    private readonly allowances: PresentationAllowances;

    constructor(allowances?: Partial<PresentationAllowances> | null) {
        // `allowancesOf` is idempotent over an already-resolved record, so a session may hand it its own effective
        // record and the collector will enforce exactly the same gates. A standalone caller gets the reviewed
        // defaults and ceilings applied in the same way.
        this.allowances = allowancesOf(allowances ?? null).allowances;
        this.maxRecords = this.allowances.maxDiagnosticRecords;
        this.maxPayload = this.allowances.maxDiagnosticPayloadChars;
    }

    /** R1 F01: the effective allowances this collector enforces, as a frozen record. */
    allowancesEnforced(): PresentationAllowances {
        return this.allowances;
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

        // R1 F06: every variable-length field is bounded on the way in, not only the detail. A diagnostic path or
        // label is authored or engine-derived text, so an unbounded `kind` would be an unbounded retention.
        const cappedDetail = capText(detail ?? '', this.maxPayload);
        const cappedKind = capText(kind ?? '', this.allowances.maxLabelChars);

        const entry: DiagnosticRecord = {
            seq: this.total,
            kind: cappedKind.text,
            code,
            detail: cappedDetail.text,
            detailTruncated: cappedDetail.truncated,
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
            omitted: 0,
            serializedBytes: 0,
        };
    }

    /**
     * R1 F06: the summary as it may be handed across the interop boundary.
     *
     * The per-record payload cap bounds each record, but a full window of maximum-size records is still a large
     * message, and a host that escapes quote characters expands it again on the wire. The aggregate budget is
     * therefore applied to the serialized encoding: records are removed oldest-first until the published summary
     * fits, and the removal is reported through `omitted` so the reader knows the window is a view rather than
     * the whole retained set.
     *
     * CP0 C03: `responseOverheadBytes` is the fixed cost of the envelope the caller will actually publish around
     * this summary - the discriminator and the wrapper field that names it. Declaring it here is what makes
     * `serializedBytes` bound the complete response rather than only the summary inside it, and it is measured
     * by the caller through `serializedBytes` rather than guessed, so the two layers cannot disagree about the
     * encoding model.
     */
    publish(responseOverheadBytes = 0): DiagnosticSummary {
        const budget = this.allowances.maxInteropResponseBytes;
        const full = this.summary();

        // Measure the envelope once, then add records newest-first with explicit separator accounting. Re-serializing
        // the whole object per candidate would be quadratic in the record allowance for no gain in accuracy.
        const envelope = { ...full, records: [] as DiagnosticRecord[] };
        let serialized = serializedBytes(envelope) + responseOverheadBytes;
        const kept: DiagnosticRecord[] = [];
        let omitted = 0;

        for (let index = full.records.length - 1; index >= 0; index -= 1) {
            const record = full.records[index];
            const cost = serializedBytes(record) + (kept.length === 0 ? 0 : 1);
            if (serialized + cost > budget) {
                omitted = full.records.length - kept.length;
                break;
            }
            kept.push(record);
            serialized += cost;
        }

        // The counts and the by-code table are scalars over the fixed code vocabulary, so they survive even when
        // every record has been dropped; the totals still describe the whole session.
        // The published window stays in chronological order like `summary()` does; only its extent changes. A reader
        // comparing `omitted` against `retained` can therefore still read the tail as the most recent activity.
        kept.reverse();
        full.records = kept;
        full.omitted = omitted;
        full.retained = kept.length;
        full.serializedBytes = serialized;
        return full;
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
