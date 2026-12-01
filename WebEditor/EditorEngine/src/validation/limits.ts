// The approved DJSON v2 resource limits. Two limit records exist in the contract: the
// wire limits a read is configured with, and the model limits the validator walks with.
// Neither is a stand-in for a host transport limit (SignalR, browser buffers), which stay
// deferred to the host-integration milestones.

import { CODE, Finding } from './diagnostics';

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

export function wireLimitsOf(overrides: WireLimitOverrides | null): WireLimits {
    const base = defaultWireLimits();

    if (overrides === null) {
        return base;
    }

    const pick = (supplied: number | undefined, fallback: number): number => supplied === undefined ? fallback : supplied;

    return {
        maxEncodedBytes: pick(overrides.maxEncodedBytes, base.maxEncodedBytes),
        maxNestingDepth: pick(overrides.maxNestingDepth, base.maxNestingDepth),
        maxDiagnostics: pick(overrides.maxDiagnostics, base.maxDiagnostics),
    };
}

export function modelLimitsOf(overrides: ModelLimitOverrides | null): ModelLimits {
    const base = defaultModelLimits();

    if (overrides === null) {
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
export function rejectInvalidWireSettings(overrides: WireLimitOverrides | null, resolved: WireLimits): Finding[] {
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

    check('maxEncodedBytes', overrides === null ? undefined : overrides.maxEncodedBytes, 1, MAX_ENCODED_BYTES_CEILING);
    check('maxNestingDepth', overrides === null ? undefined : overrides.maxNestingDepth, 1, MAX_NESTING_DEPTH_CEILING);
    check('maxDiagnostics', overrides === null ? undefined : overrides.maxDiagnostics, 1, MAX_DIAGNOSTICS_CEILING);

    return found;
}

// The cross-checks run on the resolved record so a partial override that leaves one family
// inconsistent with the approved defaults is refused as well.
export function rejectInvalidModelSettings(overrides: ModelLimitOverrides | null, resolved: ModelLimits): Finding[] {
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

    const supplied = overrides === null ? undefined : overrides;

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
