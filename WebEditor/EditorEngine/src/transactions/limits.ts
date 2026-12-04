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

function rejectInvalidTransactionLimit(overrides: TransactionLimitOverrides | null, resolved: TransactionLimits): Finding[] {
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

// The option record `applyTransaction` accepts. The record is proved before any allowance is read
// out of it, then each allowance is proved, so no budget in this family can be widened by a record
// the vocabulary never defines.
export function rejectInvalidTransactionSettings(options: unknown): Finding[] {
    const found = rejectInvalidAllowanceRecord(options, 'the transaction options', TRANSACTION_OPTION_KEYS, 'settings.invalid');

    if (found.length > 0) {
        return found;
    }

    if (options === null || options === undefined) {
        return [];
    }

    const record = options as Record<string, unknown>;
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

    const wire = record.wire as WireLimitOverrides | null | undefined;

    found.push(...rejectInvalidWireSettings(wire, wireLimitsOf(wire)));
    found.push(...rejectInvalidAllowanceRecord(wire, 'the wire limit record', WIRE_LIMIT_KEYS, 'validation.settingsInvalid'));
    found.push(...rejectInvalidAllowanceRecord(record.limits, 'the transaction limit record', TRANSACTION_LIMIT_KEYS, 'validation.settingsInvalid'));
    found.push(...rejectInvalidTransactionLimit(record.limits as TransactionLimitOverrides | null, transactionLimitsOf(record.limits as TransactionLimitOverrides | null, 0)));

    return found;
}
