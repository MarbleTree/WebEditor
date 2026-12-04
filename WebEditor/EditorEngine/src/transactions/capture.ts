// WE-M1.4.1-R1 (follow-up): one capture of caller data, shared by the transaction layers.
//
// Every record a caller supplies is read exactly once here. The values are stored into an engine-owned
// record before any of them is proved, the shape and value proofs then reason about the captured values,
// and the engine's own copy is built from the same capture. A getter, an accessor or a Proxy trap that
// answers differently on a second read therefore cannot make the proof and the defensive copy disagree
// about which value was supplied, and cannot smuggle a value past a proof made against another reading
// of the same record.
//
// A read that faults is contained here. A throwing getter, a throwing ownKeys trap or a throwing has
// trap makes the capture answer null, and the caller refuses with the typed code of the record that
// could not be read; no TypeError escapes into the caller's stack. A Proxy over a plain record is
// accepted, because its prototype is Object.prototype, and each of its traps is therefore consulted
// exactly once per supported field.
//
// Nothing in this module freezes a caller-owned object. Only records this module built are frozen, so
// a caller keeps full control of the records it supplied.
//
// Module boundary: this file is internal to the transaction layer. src/transactions/index.ts re-exports
// only applyTransaction, isOwnedMapping, mapPosition and mapSelection, so nothing here is a public entry
// point; the transaction layers use it to keep their caller-data reads single.

import { AddressStep, SnapshotAddress, frozenSnapshotAddress } from '../traversal/types';
import { DocumentPosition, POSITION_AFFINITY } from '../selection/types';
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { rejectInvalidAllowanceRecord } from '../validation/limits';

/**
 * One read of the supported fields of a caller record. Null means the read itself faulted, which the
 * caller refuses with the typed code of that record; a field the caller omitted comes back as undefined
 * and is the caller's decision to make, not a read failure.
 */
export function captureFields(record: Record<string, unknown>, keys: string[]): Record<string, unknown> | null {
    const captured: Record<string, unknown> = {};

    try {
        for (const key of keys) {
            captured[key] = record[key];
        }
    } catch {
        return null;
    }

    return captured;
}

/** The own keys of a caller record, read once. Null when the key read faults (a throwing ownKeys trap). */
export function captureOwnKeys(record: Record<string, unknown>): string[] | null {
    try {
        return Object.keys(record);
    } catch {
        return null;
    }
}

/**
 * The accepted allowance-record shape proof, contained. The accepted layer reads the record's own keys,
 * so a Proxy whose ownKeys or has trap faults would otherwise escape; here it answers with one typed
 * finding under the same code the shape proof uses, so the documented refusal guarantee and the
 * implementation agree.
 */
export function allowanceRecordShapeFaults(record: unknown, family: string, allowed: string[], code: string): Finding[] {
    try {
        return rejectInvalidAllowanceRecord(record, family, allowed, code);
    } catch {
        return [
            {
                code,
                severity: SEVERITY_ERROR,
                message: family + ' could not be read; an accessor or proxy trap that faults is refused rather than read again.',
                path: null,
            },
        ];
    }
}

/**
 * One read of a candidate structural address, proved and copied into an engine-owned frozen address.
 * The address record, its path array and every step inside it are read once here; the shape proof runs
 * on the captured values and the engine's own address is built from the same capture, so the proof and
 * the defensive copy cannot disagree about which address was supplied. The gates are the ones the
 * accepted isSnapshotAddress makes, so no address that layer would accept is refused here. Null means
 * the value is not an address, or could not be read at all, and callers refuse that with a typed
 * outcome rather than a TypeError.
 */
export function normalizeAddress(candidate: unknown): SnapshotAddress | null {
    if (candidate === null || candidate === undefined) {
        return null;
    }

    if (typeof candidate !== 'object' || Array.isArray(candidate)) {
        return null;
    }

    const record = candidate as Record<string, unknown>;
    let snapshotId: unknown;
    let path: unknown;

    try {
        snapshotId = record.snapshotId;
        path = record.path;
    } catch {
        return null;
    }

    if (!Array.isArray(path)) {
        return null;
    }

    let stepCount: number;

    try {
        stepCount = path.length;
    } catch {
        return null;
    }

    const steps: Array<{ readonly container: unknown; readonly index: unknown }> = [];

    for (let index = 0; index < stepCount; index += 1) {
        let step: unknown;

        // The step itself is read inside the guard too, so a Proxy over the path array whose get trap
        // faults answers with the typed address refusal rather than a TypeError.
        try {
            step = path[index];
        } catch {
            return null;
        }

        if (step === null || typeof step !== 'object' || Array.isArray(step)) {
            return null;
        }

        const fields = step as Record<string, unknown>;

        try {
            steps.push({ container: fields.container, index: fields.index });
        } catch {
            return null;
        }
    }

    if (typeof snapshotId !== 'string') {
        return null;
    }

    for (const step of steps) {
        if (typeof step.container !== 'string') {
            return null;
        }

        if (typeof step.index !== 'number' || !Number.isInteger(step.index) || step.index < 0) {
            return null;
        }
    }

    const owned: AddressStep[] = [];

    for (const step of steps) {
        owned.push({ container: step.container as string, index: step.index as number });
    }

    return frozenSnapshotAddress(snapshotId, owned);
}

/**
 * One read of a candidate position. The container address is proved and copied from the capture, so the
 * returned container is always engine-owned. Null container means the value is not a structural address.
 */
export interface CapturedPositionFields {
    container: SnapshotAddress | null;
    offset: unknown;
    affinity: unknown;
}

export function capturePositionFields(candidate: unknown): CapturedPositionFields | null {
    if (candidate === null || candidate === undefined || typeof candidate !== 'object' || Array.isArray(candidate)) {
        return null;
    }

    const captured = captureFields(candidate as Record<string, unknown>, ['container', 'offset', 'affinity']);

    if (captured === null) {
        return null;
    }

    return {
        container: normalizeAddress(captured.container),
        offset: captured.offset,
        affinity: captured.affinity,
    };
}

/**
 * The accepted position rules applied to the capture above, so the position the engine hands out is
 * built from the same values the rules were proved against. Null means the position is refused.
 */
export function normalizeCapturedPosition(captured: CapturedPositionFields): DocumentPosition | null {
    if (captured.container === null) {
        return null;
    }

    if (typeof captured.offset !== 'number' || !Number.isSafeInteger(captured.offset) || captured.offset < 0) {
        return null;
    }

    if (captured.affinity !== POSITION_AFFINITY.upstream && captured.affinity !== POSITION_AFFINITY.downstream) {
        return null;
    }

    return Object.freeze({
        container: captured.container,
        offset: captured.offset,
        affinity: captured.affinity,
    }) as unknown as DocumentPosition;
}

/** One read of a candidate position, proved and copied into an engine-owned frozen position. */
export function normalizePositionField(candidate: unknown): DocumentPosition | null {
    const captured = capturePositionFields(candidate);

    if (captured === null) {
        return null;
    }

    return normalizeCapturedPosition(captured);
}
