// WE-M1.4.1 (AD-12): the resource budgets of the transaction layer.
//
// Every allowance a transaction reads is proved before it is read, in the same way the accepted
// limit families are proved (WE-M1.2-R1 M12-F01, CP-04): an option record that is not a record, or
// that names an allowance the family never defines, refuses the call rather than being ignored or
// silently defaulted. A malformed record can therefore never widen, bypass or default a budget.
//
// Two of the budgets are node allowances rather than new inventions: the working copy and the
// result document are both canonical models, so each is clamped down to the allowance the origin
// snapshot was itself built to hold. A caller can ask a transaction to work in a smaller space, but
// never in a wider one. Enumeration work keeps the three accepted selection ceilings, which are not
// overridable upward here.

import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { rejectInvalidAllowanceRecord, rejectInvalidWireSettings, WIRE_LIMIT_KEYS, WireLimitOverrides, wireLimitsOf, MAX_DIAGNOSTICS_CEILING, REVISION_CEILING, MODEL_NODE_CEILING } from '../validation/limits';

export const TRANSACTION_OPTION_KEYS = ['limits', 'wire', 'maxDiagnostics', 'revision'];
export const TRANSACTION_LIMIT_KEYS = [
    'maxCommands',
    'maxInsertedCodePoints',
    'maxAffectedOccurrences',
    'maxStructuralChanges',
    'maxMappingSteps',
    'maxAddressCorrections',
    'maxWorkingCopyNodes',
    'maxResultNodes',
];

// The ceilings a caller may ask for. Each is a documented boundary: an allowance above it is a
// configuration fault refused with the settings code, never a value that is quietly clamped up.
export const MAX_COMMANDS_CEILING = 4096;
export const MAX_INSERTED_CODE_POINTS_CEILING = 1048576;
export const MAX_AFFECTED_OCCURRENCES_CEILING = 65536;
export const MAX_STRUCTURAL_CHANGES_CEILING = 65536;
export const MAX_MAPPING_STEPS_CEILING = 65536;
export const MAX_ADDRESS_CORRECTIONS_CEILING = 65536;

// A mark request is caller data nested inside a command, so its list length is bounded by a fixed
// module ceiling rather than by a ninth caller allowance: the transaction allowance family stays
// exactly the eight documented allowances, and a malformed command cannot allocate an unbounded
// number of temporary mark records (M14.1-F05).
export const MAX_MARK_REQUESTS_CEILING = 1024;

export interface TransactionLimits {
    maxCommands: number;
    maxInsertedCodePoints: number;
    maxAffectedOccurrences: number;
    maxStructuralChanges: number;
    maxMappingSteps: number;
    maxAddressCorrections: number;
    maxWorkingCopyNodes: number;
    maxResultNodes: number;
}

export interface TransactionLimitOverrides {
    maxCommands: number | null;
    maxInsertedCodePoints: number | null;
    maxAffectedOccurrences: number | null;
    maxStructuralChanges: number | null;
    maxMappingSteps: number | null;
    maxAddressCorrections: number | null;
    maxWorkingCopyNodes: number | null;
    maxResultNodes: number | null;
}

function defaultTransactionLimits(): TransactionLimits {
    return {
        maxCommands: 256,
        maxInsertedCodePoints: 65536,
        maxAffectedOccurrences: 65536,
        maxStructuralChanges: 1024,
        maxMappingSteps: 1024,
        maxAddressCorrections: 1024,
        maxWorkingCopyNodes: 0,
        maxResultNodes: 0,
    };
}

// The two node budgets inherit the origin snapshot's own node allowance, which the model family
// already bounds by MODEL_NODE_CEILING. A supplied value is clamped down to it, so a transaction can
// be told to work in a smaller space than its snapshot but never in a wider one.
export function transactionLimitsOf(overrides: TransactionLimitOverrides | null, originNodeAllowance: number): TransactionLimits {
    const resolved = defaultTransactionLimits();

    if (overrides === null || overrides === undefined) {
        resolved.maxWorkingCopyNodes = originNodeAllowance;
        resolved.maxResultNodes = originNodeAllowance;

        return resolved;
    }

    const suppliedCommands = overrides.maxCommands;
    const suppliedInserted = overrides.maxInsertedCodePoints;
    const suppliedOccurrences = overrides.maxAffectedOccurrences;
    const suppliedStructural = overrides.maxStructuralChanges;
    const suppliedSteps = overrides.maxMappingSteps;
    const suppliedCorrections = overrides.maxAddressCorrections;
    const suppliedCopyNodes = overrides.maxWorkingCopyNodes;
    const suppliedResultNodes = overrides.maxResultNodes;

    if (suppliedCommands !== null && suppliedCommands !== undefined) {
        resolved.maxCommands = suppliedCommands;
    }

    if (suppliedInserted !== null && suppliedInserted !== undefined) {
        resolved.maxInsertedCodePoints = suppliedInserted;
    }

    if (suppliedOccurrences !== null && suppliedOccurrences !== undefined) {
        resolved.maxAffectedOccurrences = suppliedOccurrences;
    }

    if (suppliedStructural !== null && suppliedStructural !== undefined) {
        resolved.maxStructuralChanges = suppliedStructural;
    }

    if (suppliedSteps !== null && suppliedSteps !== undefined) {
        resolved.maxMappingSteps = suppliedSteps;
    }

    if (suppliedCorrections !== null && suppliedCorrections !== undefined) {
        resolved.maxAddressCorrections = suppliedCorrections;
    }

    resolved.maxWorkingCopyNodes = suppliedCopyNodes === null || suppliedCopyNodes === undefined
        ? originNodeAllowance
        : (suppliedCopyNodes < originNodeAllowance ? suppliedCopyNodes : originNodeAllowance);
    resolved.maxResultNodes = suppliedResultNodes === null || suppliedResultNodes === undefined
        ? originNodeAllowance
        : (suppliedResultNodes < originNodeAllowance ? suppliedResultNodes : originNodeAllowance);

    return resolved;
}

function describeAllowance(value: unknown): string {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? String(value) : value.toString();
    }

    return typeof value;
}

// The supplied allowance values are proved against the documented ceilings. The resolved record is
// not needed here, and taking it would mean resolving a nested allowance record before its shape had
// been proved, which is exactly the ordering M14.1-F02 removes.
function rejectInvalidTransactionLimit(overrides: TransactionLimitOverrides | null): Finding[] {
    if (overrides === null || overrides === undefined) {
        return [];
    }

    const found: Finding[] = [];
    const ceilings: Record<string, number> = {
        maxCommands: MAX_COMMANDS_CEILING,
        maxInsertedCodePoints: MAX_INSERTED_CODE_POINTS_CEILING,
        maxAffectedOccurrences: MAX_AFFECTED_OCCURRENCES_CEILING,
        maxStructuralChanges: MAX_STRUCTURAL_CHANGES_CEILING,
        maxMappingSteps: MAX_MAPPING_STEPS_CEILING,
        maxAddressCorrections: MAX_ADDRESS_CORRECTIONS_CEILING,
        maxWorkingCopyNodes: MODEL_NODE_CEILING,
        maxResultNodes: MODEL_NODE_CEILING,
    };

    for (const key of TRANSACTION_LIMIT_KEYS) {
        const supplied = (overrides as unknown as Record<string, unknown>)[key];

        if (supplied === null || supplied === undefined) {
            continue;
        }

        if (typeof supplied !== 'number' || !Number.isSafeInteger(supplied) || supplied < 1 || supplied > ceilings[key]) {
            found.push({
                code: 'validation.settingsInvalid',
                severity: SEVERITY_ERROR,
                message: 'the transaction allowance ' + key + ' must be an integer between 1 and ' + ceilings[key] + '; the supplied allowance ' + describeAllowance(supplied) + ' is refused rather than replaced by a default.',
                path: null,
            });
        }
    }

    return found;
}

/**
 * The settings a transaction runs with, once proved. Every field is an engine-owned value: the
 * caller's record is never kept, and the execution layer consumes only what this returns, so it
 * cannot re-read caller data after validation (M14.1-F02).
 */
export interface TransactionSettings {
    limits: TransactionLimitOverrides | null;
    wire: WireLimitOverrides | null;
    maxDiagnostics: number | null;
    revision: number | null;
}

export interface TransactionSettingsResult {
    /** Null when the settings were refused; the reasons are in `diagnostics`. */
    settings: TransactionSettings | null;
    diagnostics: Finding[];
}

/** The engine's own copy of a proved transaction-limit record, so a caller cannot reach into it. */
function frozenTransactionLimitCopy(overrides: TransactionLimitOverrides | null): TransactionLimitOverrides | null {
    if (overrides === null || overrides === undefined) {
        return null;
    }

    const supplied = overrides as unknown as Record<string, unknown>;

    return Object.freeze({
        maxCommands: supplied.maxCommands,
        maxInsertedCodePoints: supplied.maxInsertedCodePoints,
        maxAffectedOccurrences: supplied.maxAffectedOccurrences,
        maxStructuralChanges: supplied.maxStructuralChanges,
        maxMappingSteps: supplied.maxMappingSteps,
        maxAddressCorrections: supplied.maxAddressCorrections,
        maxWorkingCopyNodes: supplied.maxWorkingCopyNodes,
        maxResultNodes: supplied.maxResultNodes,
    }) as unknown as TransactionLimitOverrides;
}

/** The engine's own copy of a proved wire-limit record. */
function frozenWireLimitCopy(overrides: WireLimitOverrides | null): WireLimitOverrides | null {
    if (overrides === null || overrides === undefined) {
        return null;
    }

    const supplied = overrides as unknown as Record<string, unknown>;

    return Object.freeze({
        maxEncodedBytes: supplied.maxEncodedBytes,
        maxNestingDepth: supplied.maxNestingDepth,
        maxDiagnostics: supplied.maxDiagnostics,
    }) as unknown as WireLimitOverrides;
}

/**
 * Prove and normalize the option record `applyTransaction` accepts, in the one required order:
 *
 *   1. the outer option record shape,
 *   2. the nested wire and transaction-limit record shapes,
 *   3. the permitted field values,
 *   4. normalization of the accepted values into engine-owned records,
 *   5. resolution of the effective allowances (which the caller does, once, from the normalized record).
 *
 * No nested allowance is read out of a record whose shape has not yet been proved, and a record whose
 * shape failed is never read afterwards, so a malformed nested record cannot widen, default or bypass
 * a budget and cannot be re-read later under a different reading of itself (M14.1-F02).
 */
export function normalizeTransactionSettings(options: unknown): TransactionSettingsResult {
    const defaulted: TransactionSettings = { limits: null, wire: null, maxDiagnostics: null, revision: null };

    // 1. Outer option record shape.
    const outerFaults = rejectInvalidAllowanceRecord(options, 'the transaction options', TRANSACTION_OPTION_KEYS, 'settings.invalid');

    if (outerFaults.length > 0) {
        return { settings: null, diagnostics: outerFaults };
    }

    if (options === null || options === undefined) {
        return { settings: defaulted, diagnostics: [] };
    }

    const record = options as Record<string, unknown>;
    const suppliedLimits = record.limits;
    const suppliedWire = record.wire;

    // 2. Nested record shapes, before a single allowance is read out of either of them.
    const shapeFaults: Finding[] = [];

    shapeFaults.push(...rejectInvalidAllowanceRecord(suppliedLimits, 'the transaction limit record', TRANSACTION_LIMIT_KEYS, 'validation.settingsInvalid'));
    shapeFaults.push(...rejectInvalidAllowanceRecord(suppliedWire, 'the wire limit record', WIRE_LIMIT_KEYS, 'validation.settingsInvalid'));

    if (shapeFaults.length > 0) {
        return { settings: null, diagnostics: shapeFaults };
    }

    // 4. The engine-owned copies exist before the values are proved, so every later read is of
    // engine state rather than of a caller record an accessor could answer differently from.
    const limitsCopy = frozenTransactionLimitCopy(suppliedLimits as TransactionLimitOverrides | null);
    const wireCopy = frozenWireLimitCopy(suppliedWire as WireLimitOverrides | null);

    // 3. Permitted field values.
    const found: Finding[] = [];
    const suppliedDiagnostics = record.maxDiagnostics;

    if (suppliedDiagnostics === null || suppliedDiagnostics === undefined) {
        // omitted -> the default budget
    } else if (typeof suppliedDiagnostics !== 'number' || !Number.isSafeInteger(suppliedDiagnostics) || suppliedDiagnostics < 1 || suppliedDiagnostics > MAX_DIAGNOSTICS_CEILING) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: SEVERITY_ERROR,
            message: 'maxDiagnostics must be an integer between 1 and ' + MAX_DIAGNOSTICS_CEILING + '; the supplied budget ' + describeAllowance(suppliedDiagnostics) + ' is refused rather than replaced by a default.',
            path: null,
        });
    }

    const suppliedRevision = record.revision;

    if (suppliedRevision === null || suppliedRevision === undefined) {
        // omitted -> inherited from the origin snapshot
    } else if (typeof suppliedRevision !== 'number' || !Number.isSafeInteger(suppliedRevision) || suppliedRevision < 0 || suppliedRevision > REVISION_CEILING) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: SEVERITY_ERROR,
            message: 'revision must be an integer between 0 and ' + REVISION_CEILING + '; the supplied revision ' + describeAllowance(suppliedRevision) + ' is refused rather than inherited.',
            path: null,
        });
    }

    found.push(...rejectInvalidWireSettings(wireCopy, wireLimitsOf(wireCopy)));
    found.push(...rejectInvalidTransactionLimit(limitsCopy));

    if (found.length > 0) {
        return { settings: null, diagnostics: found };
    }

    return {
        settings: {
            limits: limitsCopy,
            wire: wireCopy,
            maxDiagnostics: suppliedDiagnostics === null || suppliedDiagnostics === undefined ? null : suppliedDiagnostics as number,
            revision: suppliedRevision === null || suppliedRevision === undefined ? null : suppliedRevision as number,
        },
        diagnostics: [],
    };
}
