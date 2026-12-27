// WE-M1.5-A (WP4): the history allowance family.
//
// The three limits below are the initial proposed defaults the WE-M1.5 review adopted for bounded snapshot
// history. They are deterministic resource limits on what one history may retain - they are not guarantees
// about actual JavaScript heap consumption, and the layer never claims otherwise. A history that cannot fit
// an entry retires older groups or reports the entry as unretainable; it never refuses the forward edit that
// produced the entry, and it never imposes a document size limit of its own (AD-H04 as amended).
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { MAX_DIAGNOSTICS_CEILING } from '../validation/limits';
import { HISTORY_CODE } from './types';

/** The keys a history allowance record may carry. Anything else is a shape fault, not an unknown preference. */
export const HISTORY_LIMIT_KEYS = [
    'maxHistoryUndoGroups',
    'maxHistoryRetainedNodes',
    'maxHistoryRetainedPayloadBytes',
];

/**
 * The ceilings a caller may never exceed, whatever the deployment's defaults are. The group ceiling is the
 * review's; the node and payload ceilings are the review's headroom over the defaults, which is where the
 * hybrid architecture (H-Q01) would be measured before being allowed to grow further.
 */
export const HISTORY_LIMIT_CEILINGS = {
    maxHistoryUndoGroups: 200,
    maxHistoryRetainedNodes: 131_072,
    maxHistoryRetainedPayloadBytes: 33_554_432,
};

/** The initial proposed defaults the review adopted (WP4). */
export const HISTORY_LIMIT_DEFAULTS = {
    maxHistoryUndoGroups: 50,
    maxHistoryRetainedNodes: 32_768,
    maxHistoryRetainedPayloadBytes: 8_388_608,
};

/** The diagnostic budget ceiling is the accepted one; history does not introduce a second diagnostic bound. */
export const HISTORY_DIAGNOSTICS_CEILING = MAX_DIAGNOSTICS_CEILING;

export interface HistoryLimits {
    maxHistoryUndoGroups: number;
    maxHistoryRetainedNodes: number;
    maxHistoryRetainedPayloadBytes: number;
}

export interface HistoryLimitOverrides {
    maxHistoryUndoGroups: number | null;
    maxHistoryRetainedNodes: number | null;
    maxHistoryRetainedPayloadBytes: number | null;
}

export function defaultHistoryLimits(): HistoryLimits {
    return {
        maxHistoryUndoGroups: HISTORY_LIMIT_DEFAULTS.maxHistoryUndoGroups,
        maxHistoryRetainedNodes: HISTORY_LIMIT_DEFAULTS.maxHistoryRetainedNodes,
        maxHistoryRetainedPayloadBytes: HISTORY_LIMIT_DEFAULTS.maxHistoryRetainedPayloadBytes,
    };
}

/**
 * The history layer inherits nothing from the document allowance families: a history is an explicitly owned
 * instance, so its budgets are its own (AD-H02). This seam exists so a session can build one history per
 * editor from its own policy record without touching the engine's document limits at all.
 */
export function historyLimitsOf(inherited: HistoryLimits | null): HistoryLimits {
    const source = inherited === null ? defaultHistoryLimits() : inherited;
    return {
        maxHistoryUndoGroups: source.maxHistoryUndoGroups,
        maxHistoryRetainedNodes: source.maxHistoryRetainedNodes,
        maxHistoryRetainedPayloadBytes: source.maxHistoryRetainedPayloadBytes,
    };
}

/**
 * The shape and range faults of a history allowance record, proved on one capture. The history layer reuses
 * the accepted allowance fault codes, so a malformed budget means the same thing here as it does anywhere
 * else in the engine.
 */
export function rejectInvalidHistorySettings(captured: Record<string, unknown>): Finding[] {
    const faults: Finding[] = [];
    const ceiling = HISTORY_LIMIT_CEILINGS;
    const check = (key: string, value: unknown, minimum: number, maximum: number): void => {
        if (value === undefined || value === null) {
            return;
        }

        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
            faults.push({
                code: HISTORY_CODE.settingsInvalid,
                severity: SEVERITY_ERROR,
                message: key + ' must be an integer between ' + minimum + ' and ' + maximum + '; the supplied value ' + describeAllowance(value) + ' is refused rather than replaced by a default.',
                path: null,
            });
        }
    };

    check('maxHistoryUndoGroups', captured.maxHistoryUndoGroups, 1, ceiling.maxHistoryUndoGroups);
    check('maxHistoryRetainedNodes', captured.maxHistoryRetainedNodes, 1, ceiling.maxHistoryRetainedNodes);
    check('maxHistoryRetainedPayloadBytes', captured.maxHistoryRetainedPayloadBytes, 1, ceiling.maxHistoryRetainedPayloadBytes);
    if (captured.maxDiagnostics !== undefined && captured.maxDiagnostics !== null) {
        check('maxDiagnostics', captured.maxDiagnostics, 1, HISTORY_DIAGNOSTICS_CEILING);
    }

    return faults;
}

function describeAllowance(value: unknown): string {
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) ? String(value) : 'the non-integer number ' + String(value);
    }

    if (typeof value === 'string') {
        return 'the string ' + JSON.stringify(value).slice(0, 64);
    }

    if (typeof value === 'boolean') {
        return 'the boolean ' + String(value);
    }

    return 'a value of type ' + (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);
}

/**
 * The ordering every allowance entry point in the engine follows, kept identical here so a history budget is
 * resolved the same way a document budget is:
 *
 *   1. reject a non-object options record;
 *   2. reject an unknown key;
 *   3. reject a malformed allowance value;
 *   4. reject a value outside the ceiling;
 *   5. fill from the inherited family;
 *   6. freeze the resolved family;
 *   7. publish it.
 */
export function normalizeHistorySettings(options: unknown): {
    ok: boolean;
    limits: HistoryLimits;
    maxDiagnostics: number;
    diagnostics: Finding[];
} {
    if (options !== null && typeof options === 'object' && !Array.isArray(options)) {
        const record = options as Record<string, unknown>;
        const unknownKeys = Object.keys(record).filter((key) => key !== 'limits' && key !== 'grouping' && key !== 'maxDiagnostics');
        if (unknownKeys.length > 0) {
            return {
                ok: false,
                limits: defaultHistoryLimits(),
                maxDiagnostics: HISTORY_DIAGNOSTICS_CEILING,
                diagnostics: [{
                    code: HISTORY_CODE.optionsInvalid,
                    severity: SEVERITY_ERROR,
                    message: 'history options carry the unrecognised ' + unknownKeys.join(', ') + '; only limits, grouping and maxDiagnostics are accepted.',
                    path: null,
                }],
            };
        }

        const limitsRecord = record.limits;
        if (limitsRecord !== undefined && limitsRecord !== null && (typeof limitsRecord !== 'object' || Array.isArray(limitsRecord))) {
            return {
                ok: false,
                limits: defaultHistoryLimits(),
                maxDiagnostics: HISTORY_DIAGNOSTICS_CEILING,
                diagnostics: [{
                    code: HISTORY_CODE.optionsInvalid,
                    severity: SEVERITY_ERROR,
                    message: 'limits must be a record of history allowances; a value of type ' + (Array.isArray(limitsRecord) ? 'array' : typeof limitsRecord) + ' is refused.',
                    path: null,
                }],
            };
        }

        const captured = limitsRecord === undefined || limitsRecord === null
            ? {}
            : Object.keys(limitsRecord as object).reduce((acc: Record<string, unknown>, key) => {
                acc[key] = (limitsRecord as Record<string, unknown>)[key];
                return acc;
            }, {});
        const shapeFaults = allowanceShapeFaults(captured, 'history');
        if (shapeFaults.length > 0) {
            return { ok: false, limits: defaultHistoryLimits(), maxDiagnostics: HISTORY_DIAGNOSTICS_CEILING, diagnostics: shapeFaults };
        }

        const rangeFaults = rejectInvalidHistorySettings(captured);
        if (rangeFaults.length > 0) {
            return { ok: false, limits: defaultHistoryLimits(), maxDiagnostics: HISTORY_DIAGNOSTICS_CEILING, diagnostics: rangeFaults };
        }

        const inherited = historyLimitsOf(null);
        const limits: HistoryLimits = {
            maxHistoryUndoGroups: inheritedOrDefault(captured.maxHistoryUndoGroups, inherited.maxHistoryUndoGroups),
            maxHistoryRetainedNodes: inheritedOrDefault(captured.maxHistoryRetainedNodes, inherited.maxHistoryRetainedNodes),
            maxHistoryRetainedPayloadBytes: inheritedOrDefault(captured.maxHistoryRetainedPayloadBytes, inherited.maxHistoryRetainedPayloadBytes),
        };
        const suppliedDiagnostics = record.maxDiagnostics;
        const maxDiagnostics = suppliedDiagnostics === undefined || suppliedDiagnostics === null
            ? HISTORY_DIAGNOSTICS_CEILING
            : Number(suppliedDiagnostics);
        return { ok: true, limits: Object.freeze(limits) as HistoryLimits, maxDiagnostics, diagnostics: [] };
    }

    if (options === null || options === undefined) {
        return { ok: true, limits: historyLimitsOf(null), maxDiagnostics: HISTORY_DIAGNOSTICS_CEILING, diagnostics: [] };
    }

    return {
        ok: false,
        limits: defaultHistoryLimits(),
        maxDiagnostics: HISTORY_DIAGNOSTICS_CEILING,
        diagnostics: [{
            code: HISTORY_CODE.optionsInvalid,
            severity: SEVERITY_ERROR,
            message: 'history options must be a record; a value of type ' + (Array.isArray(options) ? 'array' : typeof options) + ' is refused.',
            path: null,
        }],
    };
}

/** An allowance the caller left unset - absent or explicitly null - inherits; anything else is taken as given. */
function inheritedOrDefault(supplied: unknown, inheritedValue: number): number {
    return supplied === undefined || supplied === null ? inheritedValue : Number(supplied);
}

/** The shape faults of an allowance record: unknown keys are refused, never ignored. */
function allowanceShapeFaults(record: Record<string, unknown>, family: string): Finding[] {
    const allowed = new Set<string>(HISTORY_LIMIT_KEYS);
    const faults: Finding[] = [];
    for (const key of Object.keys(record)) {
        if (!allowed.has(key)) {
            faults.push({
                code: HISTORY_CODE.settingsInvalid,
                severity: SEVERITY_ERROR,
                message: 'the ' + family + ' allowance record carries the unrecognised key ' + key + '; only ' + HISTORY_LIMIT_KEYS.join(', ') + ' are accepted.',
                path: null,
            });
        }
    }

    return faults;
}
