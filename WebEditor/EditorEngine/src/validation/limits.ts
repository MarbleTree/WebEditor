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

export function wireLimitsOf(overrides: WireLimits | null): WireLimits {
    const base = defaultWireLimits();
    if (overrides === null) {
        return base;
    }

    // A partial override carries zeroes for the fields the fixture does not declare, so only a
    // positive allowance replaces the default.
    const pick = (value: number, fallback: number): number => Number.isSafeInteger(value) && value >= 1 ? value : fallback;

    return {
        maxEncodedBytes: pick(overrides.maxEncodedBytes, base.maxEncodedBytes),
        maxNestingDepth: pick(overrides.maxNestingDepth, base.maxNestingDepth),
        maxDiagnostics: pick(overrides.maxDiagnostics, base.maxDiagnostics),
    };
}

export function effectiveNestingDepth(limits: WireLimits): number {
    return limits.maxNestingDepth < WIRE_DEPTH_CEILING ? limits.maxNestingDepth : WIRE_DEPTH_CEILING;
}

// A read cannot honour limits outside their range, and the check runs before any input is
// touched, so an unknown read mode never falls back to the canonical reader.
export function rejectInvalidWireSettings(limits: WireLimits, policyMode: string): Finding[] {
    const found: Finding[] = [];

    const range = (name: string, value: number, min: number, max: number): void => {
        if (!Number.isSafeInteger(value) || value < min || value > max) {
            found.push({
                code: CODE.settingsInvalid,
                severity: 'error',
                message: name + ' must be between ' + min + ' and ' + max + '.',
                path: null,
            });
        }
    };

    range('maxEncodedBytes', limits.maxEncodedBytes, 1, MAX_ENCODED_BYTES_CEILING);
    range('maxNestingDepth', limits.maxNestingDepth, 1, MAX_NESTING_DEPTH_CEILING);
    range('maxDiagnostics', limits.maxDiagnostics, 1, MAX_DIAGNOSTICS_CEILING);

    if (policyMode !== 'canonicalV2' && policyMode !== 'transitional') {
        found.push({
            code: CODE.settingsInvalid,
            severity: 'error',
            message: 'the read policy names a mode this reader does not implement: ' + policyMode + '.',
            path: null,
        });
    }

    return found;
}

export function rejectInvalidModelSettings(limits: ModelLimits): Finding[] {
    const found: Finding[] = [];

    const range = (name: string, value: number, min: number, max: number): void => {
        if (!Number.isSafeInteger(value) || value < min || value > max) {
            found.push({
                code: 'validation.settingsInvalid',
                severity: 'error',
                message: name + ' must be between ' + min + ' and ' + max + '.',
                path: null,
            });
        }
    };

    range('maxBlockDepth', limits.maxBlockDepth, 1, 10000);
    range('maxListDepth', limits.maxListDepth, 1, 10000);
    range('maxTableDepth', limits.maxTableDepth, 1, 10000);
    range('maxNodes', limits.maxNodes, 1, 100000000);
    range('maxTextRunCodePoints', limits.maxTextRunCodePoints, 1, 100000000);
    range('maxInlineExtensionBytes', limits.maxInlineExtensionBytes, 1, 1048576);
    range('maxResourceInlineBytes', limits.maxResourceInlineBytes, 1, 1048576);

    if (limits.maxListDepth > limits.maxBlockDepth) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: 'error',
            message: 'maxListDepth must not exceed maxBlockDepth.',
            path: null,
        });
    }

    if (limits.maxTableDepth > limits.maxBlockDepth) {
        found.push({
            code: 'validation.settingsInvalid',
            severity: 'error',
            message: 'maxTableDepth must not exceed maxBlockDepth.',
            path: null,
        });
    }

    return found;
}
