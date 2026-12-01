// WebEditor-authored tests for limit configuration. An omitted allowance keeps the approved
// default; a supplied allowance must be an integer inside its approved ceiling or the call is
// refused as a configuration fault. Nothing is silently re-defaulted, and a configuration fault
// is kept apart from a document refusal by its own diagnostic code.
import { describe, test, expect } from 'vitest';
import { loadDocument, validateDocument, serializeDocument } from '../src/api';
import { CODE, Finding } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';
import { WireLimits, ModelLimits, WireLimitOverrides, ModelLimitOverrides, defaultWireLimits, defaultModelLimits, wireLimitsOf, modelLimitsOf } from '../src/validation/limits';

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding) => finding.code);
}

function model(): DocumentModel {
    const outcome = loadDocument(MIN_DOC, null);

    if (outcome.document === null) {
        throw new Error('the minimal canonical document must load: ' + outcome.classification);
    }

    return outcome.document;
}

// Every unusable value the contract names: zero, a negative, a fraction, the two non-finite
// numbers, a value past the ceiling, and a value of the wrong runtime type.
const UNUSABLE: unknown[] = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, '64', true, null];

describe('omitted configuration keeps the approved default', () => {
    test('no configuration at all resolves to the approved defaults', () => {
        expect(wireLimitsOf(null)).toEqual(defaultWireLimits());
        expect(modelLimitsOf(null)).toEqual(defaultModelLimits());
    });

    test('an empty override object resolves to the approved defaults', () => {
        expect(wireLimitsOf({})).toEqual(defaultWireLimits());
        expect(modelLimitsOf({})).toEqual(defaultModelLimits());
    });

    test('a partial override keeps the other approved defaults', () => {
        const resolved = wireLimitsOf({ maxDiagnostics: 4 });
        expect(resolved.maxDiagnostics).toBe(4);
        expect(resolved.maxEncodedBytes).toBe(defaultWireLimits().maxEncodedBytes);
        expect(resolved.maxNestingDepth).toBe(defaultWireLimits().maxNestingDepth);
    });

    test('a partial model override keeps the other approved defaults', () => {
        const resolved = modelLimitsOf({ maxNodes: 512 });
        expect(resolved.maxNodes).toBe(512);
        expect(resolved.maxBlockDepth).toBe(defaultModelLimits().maxBlockDepth);
    });
});

describe('a supplied allowance is applied when it is usable', () => {
    const size = MIN_DOC.length;

    test('a wire allowance exactly the encoded size is applied', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxEncodedBytes: size }, model: null });
        expect(outcome.accepted).toBe(true);
    });

    test('a ceiling value is applied', () => {
        const resolved = wireLimitsOf({ maxEncodedBytes: 67108864, maxNestingDepth: 256, maxDiagnostics: 1024 });
        expect(resolved.maxEncodedBytes).toBe(67108864);
        expect(resolved.maxNestingDepth).toBe(256);
        expect(resolved.maxDiagnostics).toBe(1024);
    });

    test('a model allowance is applied', () => {
        const check = validateDocument(model(), { model: { maxNodes: 64 }, wire: null });
        expect(check.valid).toBe(true);
    });
});

describe('unusable configuration is refused, never replaced', () => {
    for (const name of ['maxEncodedBytes', 'maxNestingDepth', 'maxDiagnostics']) {
        test(name + ' rejects every unusable value', () => {
            for (const value of UNUSABLE) {
                const outcome = loadDocument(MIN_DOC, { wire: { [name]: value } as unknown as WireLimitOverrides, model: null });
                expect(outcome.accepted).toBe(false);
                expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
            }
        });
    }

    for (const name of ['maxBlockDepth', 'maxListDepth', 'maxTableDepth', 'maxNodes', 'maxTextRunCodePoints', 'maxInlineExtensionBytes', 'maxResourceInlineBytes']) {
        test(name + ' rejects every unusable value', () => {
            for (const value of UNUSABLE) {
                const check = validateDocument(model(), { model: { [name]: value } as unknown as ModelLimitOverrides, wire: null });
                expect(check.valid).toBe(false);
                expect(codesFor(check.diagnostics)).toContain('validation.settingsInvalid');
            }
        });
    }

    test('the writer refuses unusable configuration too', () => {
        const written = serializeDocument(model(), { model: { maxNodes: 0 } as unknown as ModelLimitOverrides, wire: null });
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics)).toContain('validation.settingsInvalid');
    });
});

describe('configuration faults are kept apart from document refusals', () => {
    const size = MIN_DOC.length;

    test('a zero allowance is a configuration fault, not an oversized document', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxEncodedBytes: 0 }, model: null });
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.settingsInvalid]);
    });

    test('an allowance below the encoded size is a document refusal, not a configuration fault', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxEncodedBytes: size - 1 }, model: null });
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.oversized]);
    });

    test('limits are validated before the document input is read', () => {
        const outcome = loadDocument('not even json', { wire: { maxDiagnostics: 0 }, model: null });
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.settingsInvalid]);
    });

    test('a partial override that leaves the family inconsistent is refused', () => {
        const check = validateDocument(model(), { model: { maxBlockDepth: 4, maxListDepth: 12 }, wire: null });
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain('validation.settingsInvalid');
    });
});

describe('the resolved families are the approved ones', () => {
    test('the approved wire defaults are unchanged', () => {
        const defaults: WireLimits = defaultWireLimits();
        expect(defaults.maxEncodedBytes).toBe(67108864);
        expect(defaults.maxNestingDepth).toBe(256);
        expect(defaults.maxDiagnostics).toBe(64);
    });

    test('the approved model defaults are unchanged', () => {
        const defaults: ModelLimits = defaultModelLimits();
        expect(defaults.maxBlockDepth).toBe(64);
        expect(defaults.maxListDepth).toBe(16);
        expect(defaults.maxTableDepth).toBe(8);
        expect(defaults.maxNodes).toBe(1000000);
        expect(defaults.maxTextRunCodePoints).toBe(1000000);
        expect(defaults.maxInlineExtensionBytes).toBe(65536);
        expect(defaults.maxResourceInlineBytes).toBe(51200);
    });
});
