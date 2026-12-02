// The approved DJSON v2 resource limits. Two limit records exist in the contract: the
// wire limits a read is configured with, and the model limits the validator walks with.
// Neither is a stand-in for a host transport limit (SignalR, browser buffers), which stay
// deferred to the host-integration milestones.

import { CODE, Finding, boundedKey } from './diagnostics';

export interface WireLimits {
    maxEncodedBytes: number;
    maxNestingDepth: number;
    maxDiagnostics: number;
}

export interface ModelLimits {
    maxBlockDepth: number;
    maxListDepth: number;
    maxTableDepth: number;
    maxNodes: number;
    maxTextRunCodePoints: number;
    maxInlineExtensionBytes: number;
    maxResourceInlineBytes: number;
}

export const MAX_ENCODED_BYTES_CEILING = 67108864;
export const MAX_NESTING_DEPTH_CEILING = 256;
export const MAX_DIAGNOSTICS_CEILING = 1024;
export const WIRE_DEPTH_CEILING = 256;

export const MODEL_DEPTH_CEILING = 10000;
export const MODEL_NODE_CEILING = 100000000;
export const MODEL_PAYLOAD_CEILING = 1048576;

export function defaultWireLimits(): WireLimits {
    return {
        maxEncodedBytes: 67108864,
        maxNestingDepth: 256,
        maxDiagnostics: 64,
    };
}

export function defaultModelLimits(): ModelLimits {
    return {
        maxBlockDepth: 64,
        maxListDepth: 16,
        maxTableDepth: 8,
        maxNodes: 1000000,
        maxTextRunCodePoints: 1000000,
        maxInlineExtensionBytes: 65536,
        maxResourceInlineBytes: 51200,
    };
}

// A caller may override any subset of a limit family. An absent allowance keeps the approved
// default; a supplied allowance is carried through verbatim, so the resolver never has to tell
// "absent" apart from "invalid" and rejectInvalidWireSettings can name the offending value.
export interface WireLimitOverrides {
    maxEncodedBytes?: number;
    maxNestingDepth?: number;
    maxDiagnostics?: number;
}

export interface ModelLimitOverrides {
    maxBlockDepth?: number;
    maxListDepth?: number;
    maxTableDepth?: number;
    maxNodes?: number;
    maxTextRunCodePoints?: number;
    maxInlineExtensionBytes?: number;
    maxResourceInlineBytes?: number;
}

export function wireLimitsOf(overrides: WireLimitOverrides | null | undefined): WireLimits {
    const base = defaultWireLimits();

    if (overrides === null || overrides === undefined) {
        return base;
    }

    const pick = (supplied: number | undefined, fallback: number): number => supplied === undefined ? fallback : supplied;

    return {
        maxEncodedBytes: pick(overrides.maxEncodedBytes, base.maxEncodedBytes),
        maxNestingDepth: pick(overrides.maxNestingDepth, base.maxNestingDepth),
        maxDiagnostics: pick(overrides.maxDiagnostics, base.maxDiagnostics),
    };
}

export function modelLimitsOf(overrides: ModelLimitOverrides | null | undefined): ModelLimits {
    const base = defaultModelLimits();

    if (overrides === null || overrides === undefined) {
        return base;
    }

    const pick = (supplied: number | undefined, fallback: number): number => supplied === undefined ? fallback : supplied;

    return {
        maxBlockDepth: pick(overrides.maxBlockDepth, base.maxBlockDepth),
        maxListDepth: pick(overrides.maxListDepth, base.maxListDepth),
        maxTableDepth: pick(overrides.maxTableDepth, base.maxTableDepth),
        maxNodes: pick(overrides.maxNodes, base.maxNodes),
        maxTextRunCodePoints: pick(overrides.maxTextRunCodePoints, base.maxTextRunCodePoints),
        maxInlineExtensionBytes: pick(overrides.maxInlineExtensionBytes, base.maxInlineExtensionBytes),
        maxResourceInlineBytes: pick(overrides.maxResourceInlineBytes, base.maxResourceInlineBytes),
    };
}

export function effectiveNestingDepth(limits: WireLimits): number {
    return limits.maxNestingDepth < WIRE_DEPTH_CEILING ? limits.maxNestingDepth : WIRE_DEPTH_CEILING;
}

// A supplied allowance outside its approved range is a caller-configuration fault, not document
// content: it is reported before any input is touched, is never replaced by a default, and is
// kept apart from the document refusals the reader would otherwise produce. Only an absent
// allowance is a default, so zero, negative, fractional, NaN, Infinity, an over-ceiling value or
// a value of the wrong runtime type all refuse the call.
export function rejectInvalidWireSettings(overrides: WireLimitOverrides | null | undefined, resolved: WireLimits): Finding[] {
    const found: Finding[] = [];

    const check = (name: string, supplied: number | undefined, min: number, max: number): void => {
        if (supplied === undefined) {
            return;
        }

        if (typeof supplied !== 'number' || !Number.isSafeInteger(supplied) || supplied < min || supplied > max) {
            found.push({
                code: CODE.settingsInvalid,
                severity: 'error',
                message: name + ' must be an integer between ' + min + ' and ' + max + '; the supplied allowance ' + describeAllowance(supplied) + ' is refused rather than replaced by a default.',
                path: null,
            });
        }
    };

    const supplied = overrides === null || overrides === undefined ? undefined : overrides;

    check('maxEncodedBytes', supplied === undefined ? undefined : supplied.maxEncodedBytes, 1, MAX_ENCODED_BYTES_CEILING);
    check('maxNestingDepth', supplied === undefined ? undefined : supplied.maxNestingDepth, 1, MAX_NESTING_DEPTH_CEILING);
    check('maxDiagnostics', supplied === undefined ? undefined : supplied.maxDiagnostics, 1, MAX_DIAGNOSTICS_CEILING);

    return found;
}

// The cross-checks run on the resolved record so a partial override that leaves one family
// inconsistent with the approved defaults is refused as well.
export function rejectInvalidModelSettings(overrides: ModelLimitOverrides | null | undefined, resolved: ModelLimits): Finding[] {
    const found: Finding[] = [];

    const check = (name: string, supplied: number | undefined, min: number, max: number): void => {
        if (supplied === undefined) {
            return;
        }

        if (typeof supplied !== 'number' || !Number.isSafeInteger(supplied) || supplied < min || supplied > max) {
            found.push({
                code: 'validation.settingsInvalid',
                severity: 'error',
                message: name + ' must be an integer between ' + min + ' and ' + max + '; the supplied allowance ' + describeAllowance(supplied) + ' is refused rather than replaced by a default.',
                path: null,
            });
        }
    };

    const supplied = overrides === null || overrides === undefined ? undefined : overrides;

    check('maxBlockDepth', supplied === undefined ? undefined : supplied.maxBlockDepth, 1, MODEL_DEPTH_CEILING);
    check('maxListDepth', supplied === undefined ? undefined : supplied.maxListDepth, 1, MODEL_DEPTH_CEILING);
    check('maxTableDepth', supplied === undefined ? undefined : supplied.maxTableDepth, 1, MODEL_DEPTH_CEILING);
    check('maxNodes', supplied === undefined ? undefined : supplied.maxNodes, 1, MODEL_NODE_CEILING);
    check('maxTextRunCodePoints', supplied === undefined ? undefined : supplied.maxTextRunCodePoints, 1, MODEL_NODE_CEILING);
    check('maxInlineExtensionBytes', supplied === undefined ? undefined : supplied.maxInlineExtensionBytes, 1, MODEL_PAYLOAD_CEILING);
    check('maxResourceInlineBytes', supplied === undefined ? undefined : supplied.maxResourceInlineBytes, 1, MODEL_PAYLOAD_CEILING);

    if (resolved.maxListDepth > resolved.maxBlockDepth) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: 'error',
            message: 'maxListDepth must not exceed maxBlockDepth.',
            path: null,
        });
    }

    if (resolved.maxTableDepth > resolved.maxBlockDepth) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: 'error',
            message: 'maxTableDepth must not exceed maxBlockDepth.',
            path: null,
        });
    }

    return found;
}

// How a rejected allowance is named back to the caller, without assuming it really is a number.
function describeAllowance(value: unknown): string {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? String(value) : value.toString();
    }

    return typeof value;
}

// ---------------------------------------------------------------------------
// The option records themselves (WE-M1.2-R1, M12-F01).
//
// Reading an allowance out of a record only makes sense once the record is known to be a record.
// `null` is the documented "use the approved defaults" value and an absent property is an omitted
// allowance, so both stay legal. Anything else - an array, a string, a number, a function, a class
// instance - is an invalid option object, and a plain record carrying a key the family never defines
// is a caller typo that would otherwise be silently ignored. Neither is repaired into a default:
// both refuse the call with the family's own settings code, so a malformed record can never widen,
// bypass or silently default a resource budget.
//
// A record whose prototype is `null` is accepted as a plain record on the same terms as
// `Object.prototype`: it inherits no allowance either, so it cannot smuggle a hidden one, and
// rejecting it would refuse records callers legitimately build with `Object.setPrototypeOf`.
// Anything with a non-null inherited prototype is refused because its prototype could carry
// allowances the family never declared.
// ---------------------------------------------------------------------------

function isPlainAllowanceRecord(record: unknown): boolean {
    if (typeof record !== 'object' || Array.isArray(record)) {
        return false;
    }

    const prototype = Object.getPrototypeOf(record);

    return prototype === Object.prototype || prototype === null;
}

function describeRecordKind(record: unknown): string {
    if (record === undefined) {
        return 'undefined';
    }

    if (record === null) {
        return 'null';
    }

    if (Array.isArray(record)) {
        return 'array';
    }

    return typeof record;
}

export function rejectInvalidAllowanceRecord(record: unknown, family: string, allowed: string[], code: string): Finding[] {
    if (record === null || record === undefined) {
        return [];
    }

    if (!isPlainAllowanceRecord(record)) {
        return [
            {
                code,
                severity: 'error',
                message: family + ' must be a plain object of allowances; a ' + describeRecordKind(record) + ' record is refused rather than read for its allowances.',
                path: null,
            },
        ];
    }

    const found: Finding[] = [];

    for (const key of Object.keys(record)) {
        if (allowed.indexOf(key) < 0) {
            found.push({
                code,
                severity: 'error',
                message: family + ' defines no allowance named ' + boundedKey(key) + '; the option is refused rather than ignored.',
                path: null,
            });
        }
    }

    return found;
}

// The allowance names each option family accepts, in the order the family is documented.
export const LOAD_OPTION_KEYS = ['wire', 'model'];
export const VALIDATE_OPTION_KEYS = ['model', 'wire'];
export const SERIALIZE_OPTION_KEYS = ['model', 'wire'];
export const SNAPSHOT_OPTION_KEYS = ['limits', 'wire', 'maxDiagnostics', 'revision'];
export const WALK_OPTION_KEYS = ['maxNodes'];
export const WIRE_LIMIT_KEYS = ['maxEncodedBytes', 'maxNestingDepth', 'maxDiagnostics'];
export const MODEL_LIMIT_KEYS = ['maxBlockDepth', 'maxListDepth', 'maxTableDepth', 'maxNodes', 'maxTextRunCodePoints', 'maxInlineExtensionBytes', 'maxResourceInlineBytes'];

// The snapshot's own diagnostic budget and revision number. An omitted value keeps the approved
// default; a supplied value must be an integer inside its approved range, exactly like a limit.
// `revision` is metadata the caller asserts about the snapshot, so zero is meaningful and only
// negative or non-integral revisions are refused.
export const REVISION_CEILING = 2147483647;

export function rejectInvalidSnapshotSettings(options: unknown): Finding[] {
    const found = rejectInvalidAllowanceRecord(options, 'the snapshot options', SNAPSHOT_OPTION_KEYS, 'validation.settingsInvalid');

    if (found.length > 0) {
        return found;
    }

    if (options === null || options === undefined) {
        return [];
    }

    const record = options as Record<string, unknown>;
    const suppliedDiagnostics = record.maxDiagnostics;

    if (suppliedDiagnostics === undefined) {
        // omitted -> default
    } else if (typeof suppliedDiagnostics !== 'number' || !Number.isSafeInteger(suppliedDiagnostics) || suppliedDiagnostics < 1 || suppliedDiagnostics > MAX_DIAGNOSTICS_CEILING) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: 'error',
            message: 'maxDiagnostics must be an integer between 1 and ' + MAX_DIAGNOSTICS_CEILING + '; the supplied budget ' + describeAllowance(suppliedDiagnostics) + ' is refused rather than replaced by a default.',
            path: null,
        });
    }

    const suppliedRevision = record.revision;

    if (suppliedRevision === null || suppliedRevision === undefined) {
        // omitted -> default
    } else if (typeof suppliedRevision !== 'number' || !Number.isSafeInteger(suppliedRevision) || suppliedRevision < 0 || suppliedRevision > REVISION_CEILING) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: 'error',
            message: 'revision must be an integer between 0 and ' + REVISION_CEILING + '; the supplied revision ' + describeAllowance(suppliedRevision) + ' is refused rather than replaced by a default.',
            path: null,
        });
    }

    return found;
}

// A traversal budget. An omitted value (an absent record, an absent property, `null` or `undefined`)
// inherits the snapshot's own node allowance; a supplied value must be a positive safe integer and
// is still clamped down to that allowance, so a caller can ask for a smaller walk but can never ask
// a snapshot to walk more than it was built to hold. There is no separate walk ceiling to enforce:
// the effective ceiling is always the snapshot's `limits.maxNodes`, which the model family already
// bounds by MODEL_NODE_CEILING. The record is proved before its budget is read (CP-04).
export function rejectInvalidWalkOptions(options: unknown): Finding[] {
    const found = rejectInvalidAllowanceRecord(options, 'the walk options', WALK_OPTION_KEYS, 'validation.settingsInvalid');

    if (found.length > 0) {
        return found;
    }

    if (options === null || options === undefined) {
        return [];
    }

    const supplied = (options as Record<string, unknown>).maxNodes;

    if (supplied === null || supplied === undefined) {
        // omitted -> the snapshot's own allowance
        return [];
    }

    if (typeof supplied !== 'number' || !Number.isSafeInteger(supplied) || supplied < 1) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: 'error',
            message: 'maxNodes must be an integer of at least 1; the supplied budget ' + describeAllowance(supplied) + ' is refused rather than replaced by a default.',
            path: null,
        });
    }

    return found;
}
