// WE-M1.2-R1 (M12-F01): every public option record is validated before it is read.
//
// The rule the milestone fixes is a single one: an allowance may be omitted (the approved default
// stands) or supplied (it must be an integer inside its approved ceiling). A supplied value that
// is not usable is a configuration fault that refuses the call - it is never re-defaulted, never
// truncated to a ceiling, and never allowed to widen a budget. The record itself is validated too,
// so an array, a string, a function, a class instance, or a plain record carrying a key the family
// never defines all refuse rather than being silently ignored.
import { describe, test, expect } from 'vitest';
import { loadDocument, validateDocument, serializeDocument, createSnapshot, walk, LoadOptions } from '../src/api';
import { CODE, Finding } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';
import { WireLimitOverrides, ModelLimitOverrides, MAX_DIAGNOSTICS_CEILING, MODEL_NODE_CEILING, REVISION_CEILING, WireLimits, defaultWireLimits } from '../src/validation/limits';
import { SnapshotOptions } from '../src/snapshot/types';
import { WalkOptions } from '../src/traversal/types';
import { SnapshotResult } from '../src/snapshot/snapshot';
import { TraversalResult } from '../src/traversal/types';

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding: Finding) => finding.code);
}

// Every unusable shape a caller could supply for a numeric allowance: zero, a negative, a fraction,
// both infinities, a value past the safe-integer range, and values of the wrong runtime type.
const UNUSABLE: unknown[] = [
    0,
    -1,
    -64,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    '64',
    true,
    null,
];

// `revision` and the walk node budget are declared nullable, so an explicit null is the documented
// "use the default" value; every other unusable shape still refuses.
const UNUSABLE_NULLABLE: unknown[] = UNUSABLE.filter((value: unknown) => value !== null);

// A revision of zero is meaningful, so it is the one value in the list a revision may take.
const UNUSABLE_REVISION: unknown[] = UNUSABLE_NULLABLE.filter((value: unknown) => value !== 0);

// A class instance is an object, but it is not a plain record of allowances.
class LimitLookAlike {
    maxDiagnostics: number = 4;
}

const NOT_A_RECORD: unknown[] = [[], ['maxDiagnostics'], '', 'wire', 7, Number.NaN, () => 4, new LimitLookAlike()];

function model(): DocumentModel {
    const outcome = loadDocument(MIN_DOC, null);

    if (outcome.document === null) {
        throw new Error('the minimal canonical document must load: ' + outcome.classification);
    }

    return outcome.document;
}

describe('an omitted allowance keeps the approved default', () => {
    test('no option record at all is accepted', () => {
        expect(loadDocument(MIN_DOC, null).accepted).toBe(true);
    });

    test('an undefined option record is accepted', () => {
        expect(loadDocument(MIN_DOC, undefined as unknown as LoadOptions).accepted).toBe(true);
    });

    test('an empty option record is accepted', () => {
        expect(loadDocument(MIN_DOC, {} as unknown as LoadOptions).accepted).toBe(true);
    });

    test('an explicitly null family is accepted', () => {
        expect(loadDocument(MIN_DOC, { wire: null, model: null }).accepted).toBe(true);
    });

    test('an omitted snapshot budget keeps the approved default budget', () => {
        const built = createSnapshot(model(), { limits: null, wire: null } as unknown as SnapshotOptions);
        expect(built.ok).toBe(true);
        expect(built.snapshot).not.toBeNull();
    });

    test('an omitted walk budget inherits the snapshot allowance', () => {
        const built = createSnapshot(model(), null);
        const walked = walk(built.snapshot as never, null);
        expect(walked.ok).toBe(true);
    });
});

describe('a supplied allowance is applied when it is usable', () => {
    test('a wire allowance exactly the encoded size is applied', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxEncodedBytes: MIN_DOC.length }, model: null });
        expect(outcome.accepted).toBe(true);
    });

    test('every ceiling value is applied', () => {
        const applied: WireLimitOverrides = { maxEncodedBytes: 67108864, maxNestingDepth: 256, maxDiagnostics: 1024 };
        const outcome = loadDocument(MIN_DOC, { wire: applied, model: null });
        expect(outcome.accepted).toBe(true);
    });

    test('a snapshot budget at the ceiling is applied', () => {
        const built = createSnapshot(model(), { maxDiagnostics: MAX_DIAGNOSTICS_CEILING } as SnapshotOptions);
        expect(built.ok).toBe(true);
    });

    test('a revision of zero is applied because zero is meaningful', () => {
        const built = createSnapshot(model(), { revision: 0 } as SnapshotOptions);
        expect(built.ok).toBe(true);
    });

    test('a revision at the ceiling is applied', () => {
        const built = createSnapshot(model(), { revision: REVISION_CEILING } as SnapshotOptions);
        expect(built.ok).toBe(true);
    });
});

describe('an unusable allowance refuses the call instead of defaulting', () => {
    for (const name of ['maxEncodedBytes', 'maxNestingDepth', 'maxDiagnostics']) {
        test('loadDocument refuses every unusable ' + name, () => {
            for (const value of UNUSABLE) {
                const outcome = loadDocument(MIN_DOC, { wire: { [name]: value } as unknown as WireLimitOverrides, model: null });
                expect(outcome.accepted).toBe(false);
                expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
            }
        });
    }

    for (const name of ['maxBlockDepth', 'maxListDepth', 'maxTableDepth', 'maxNodes', 'maxTextRunCodePoints', 'maxInlineExtensionBytes', 'maxResourceInlineBytes']) {
        test('validateDocument refuses every unusable ' + name, () => {
            for (const value of UNUSABLE) {
                const check = validateDocument(model(), { model: { [name]: value } as unknown as ModelLimitOverrides, wire: null });
                expect(check.valid).toBe(false);
                expect(codesFor(check.diagnostics)).toContain('validation.settingsInvalid');
            }
        });
    }

    test('serializeDocument refuses unusable configuration', () => {
        for (const value of UNUSABLE) {
            const written = serializeDocument(model(), { model: { maxNodes: value } as unknown as ModelLimitOverrides, wire: null });
            expect(written.ok).toBe(false);
            expect(written.text).toBe('');
            expect(codesFor(written.diagnostics)).toContain('validation.settingsInvalid');
        }
    });

    test('createSnapshot refuses every unusable diagnostic budget', () => {
        for (const value of UNUSABLE) {
            const built = createSnapshot(model(), { maxDiagnostics: value } as unknown as SnapshotOptions);
            expect(built.ok).toBe(false);
            expect(built.snapshot).toBeNull();
            expect(codesFor(built.diagnostics)).toContain('validation.settingsInvalid');
        }
    });

    test('createSnapshot refuses every unusable revision', () => {
        for (const value of UNUSABLE_REVISION) {
            const built = createSnapshot(model(), { revision: value } as unknown as SnapshotOptions);
            expect(built.ok).toBe(false);
            expect(codesFor(built.diagnostics)).toContain('validation.settingsInvalid');
        }
    });

    test('walk refuses every unusable node budget', () => {
        const built = createSnapshot(model(), null);
        const snapshot = built.snapshot as never;

        for (const value of UNUSABLE_NULLABLE) {
            const walked = walk(snapshot, { maxNodes: value } as unknown as WalkOptions);
            expect(walked.ok).toBe(false);
            expect(walked.nodes.length).toBe(0);
            expect(codesFor(walked.diagnostics)).toContain('validation.settingsInvalid');
        }
    });
});

describe('a value past a ceiling cannot widen a budget', () => {
    test('a node allowance beyond the model ceiling is refused', () => {
        const check = validateDocument(model(), { model: { maxNodes: MODEL_NODE_CEILING + 1 } as ModelLimitOverrides, wire: null });
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain('validation.settingsInvalid');
    });

    test('a diagnostic allowance beyond the ceiling is refused rather than clamped', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxDiagnostics: MAX_DIAGNOSTICS_CEILING + 1 }, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
    });

    test('an infinite byte allowance is refused rather than treated as unbounded', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxEncodedBytes: Number.POSITIVE_INFINITY } as WireLimitOverrides, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
    });

    test('a walk budget cannot exceed the allowance the snapshot was built with', () => {
        const built = createSnapshot(model(), null);
        const snapshot = built.snapshot as never;
        const full = walk(snapshot, null);
        const widened = walk(snapshot, { maxNodes: Number.MAX_SAFE_INTEGER } as WalkOptions);
        expect(widened.ok).toBe(true);
        expect(widened.nodes.length).toBe(full.nodes.length);
    });
});

describe('an option record that is not a record is refused', () => {
    test('the top-level record rejects every non-record', () => {
        for (const value of NOT_A_RECORD) {
            const outcome = loadDocument(MIN_DOC, value as unknown as { wire: WireLimitOverrides | null; model: ModelLimitOverrides | null });
            expect(outcome.accepted).toBe(false);
            expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
        }
    });

    test('a nested family record rejects every non-record', () => {
        for (const value of NOT_A_RECORD) {
            const outcome = loadDocument(MIN_DOC, { wire: value as unknown as WireLimitOverrides, model: null });
            expect(outcome.accepted).toBe(false);
            expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
        }
    });

    test('the snapshot and walk records reject every non-record', () => {
        const built = createSnapshot(model(), null);
        const snapshot = built.snapshot as never;

        for (const value of NOT_A_RECORD) {
            expect(createSnapshot(model(), value as unknown as SnapshotOptions).ok).toBe(false);

            const walked = walk(snapshot, value as unknown as WalkOptions);
            expect(walked.ok).toBe(false);
            expect(codesFor(walked.diagnostics)).toContain('validation.settingsInvalid');
        }
    });

    test('a null-prototype record is still a plain record of allowances', () => {
        const orphan: Record<string, unknown> = { maxDiagnostics: 8 };
        Object.setPrototypeOf(orphan, null);
        const outcome = loadDocument(MIN_DOC, { wire: orphan as unknown as WireLimitOverrides, model: null });
        expect(outcome.accepted).toBe(true);
    });
});

describe('an unknown option key is refused rather than ignored', () => {
    test('a misspelled wire allowance is refused', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxDiagnostics: 8, maxDiagnosticz: 8 } as unknown as WireLimitOverrides, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
    });

    test('a wire allowance placed in the model family is refused', () => {
        const check = validateDocument(model(), { model: { maxEncodedBytes: 1024 } as unknown as ModelLimitOverrides, wire: null });
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain('validation.settingsInvalid');
    });

    test('an unknown snapshot option is refused', () => {
        const built = createSnapshot(model(), { maxDiagnostics: 8, maxNodes: 64 } as unknown as SnapshotOptions);
        expect(built.ok).toBe(false);
        expect(codesFor(built.diagnostics)).toContain('validation.settingsInvalid');
    });

    test('an unknown walk option is refused', () => {
        const built = createSnapshot(model(), null);
        const walked = walk(built.snapshot as never, { maxNodes: 8, maxDepth: 4 } as unknown as WalkOptions);
        expect(walked.ok).toBe(false);
        expect(codesFor(walked.diagnostics)).toContain('validation.settingsInvalid');
    });

    test('an unknown top-level load key is refused', () => {
        const outcome = loadDocument(MIN_DOC, { wire: null, model: null, readPolicy: 'lenient' } as unknown as { wire: WireLimitOverrides | null; model: ModelLimitOverrides | null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
    });
});

describe('a configuration fault is reported even when the budget itself is unusable', () => {
    test('an unusable diagnostic budget cannot suppress the fault it caused', () => {
        const outcome = loadDocument('not even json', { wire: { maxDiagnostics: 0 }, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.settingsInvalid]);
    });

    test('the same fault is reported for snapshot construction', () => {
        const built = createSnapshot(model(), { maxDiagnostics: 0 } as unknown as SnapshotOptions);
        expect(built.ok).toBe(false);
        expect(codesFor(built.diagnostics)).toEqual(['validation.settingsInvalid']);
    });

    test('the resolved defaults are unchanged by any of this validation', () => {
        const defaults: WireLimits = defaultWireLimits();
        expect(defaults.maxEncodedBytes).toBe(67108864);
        expect(defaults.maxNestingDepth).toBe(256);
        expect(defaults.maxDiagnostics).toBe(64);
    });
});
