// WE-M1.2-R1 (CP-04): option validation consistency.
//
// The same rules have to hold wherever an option record is consumed: the record is proved to be a
// record before any allowance is read out of it, an omitted allowance keeps the approved default
// whichever way it was omitted, and a direct snapshot method refuses exactly what the exported
// wrapper refuses. These tests pin the discrepancies the closure patch closes: an option record
// whose allowance is a throwing accessor must be refused before the accessor runs, an omitted
// option record is accepted by every entry point, and the walk budget has no separate ceiling -
// the effective ceiling is always the allowance the snapshot was built with.
import { describe, test, expect } from 'vitest';
import { loadDocument, validateDocument, serializeDocument, createSnapshot, walk, getParent, resolveAddress, LoadOptions, ValidateOptions, SerializeOptions } from '../src/api';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotOptions } from '../src/snapshot/types';
import { DocumentModel } from '../src/model/kinds';
import { WireLimitOverrides } from '../src/validation/limits';
import { WalkOptions } from '../src/traversal/types';
import { SnapshotAddress } from '../src/traversal/types';
import { LOOKUP_STATUS } from '../src/identity/types';
import { CODE, Finding } from '../src/validation/diagnostics';

const DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding: Finding) => finding.code);
}

function model(): DocumentModel {
    const outcome = loadDocument(DOC, null);

    if (outcome.document === null) {
        throw new Error('the minimal canonical document must load: ' + outcome.classification);
    }

    return outcome.document;
}

function own(): Snapshot {
    const built = createSnapshot(model(), null);

    if (!built.ok || built.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + built.diagnostics.map((finding) => finding.code).join(','));
    }

    return built.snapshot;
}

// An option record that would fail if an allowance were read out of it before the record itself
// had been proved. A record carrying an unknown key must be refused without touching the accessor.
function trappingRecord(unknownKey: string, allowance: string): Record<string, unknown> {
    const record: Record<string, unknown> = { [unknownKey]: 1 };

    Object.defineProperty(record, allowance, {
        enumerable: true,
        get: () => {
            throw new Error('the allowance ' + allowance + ' was read before the record was proved');
        },
    });

    return record;
}

describe('an omitted option record is accepted by every entry point', () => {
    test('undefined stands for the approved defaults', () => {
        expect(loadDocument(DOC, undefined as unknown as LoadOptions).accepted).toBe(true);
        expect(validateDocument(model(), undefined as unknown as ValidateOptions).valid).toBe(true);
        expect(serializeDocument(model(), undefined as unknown as SerializeOptions).ok).toBe(true);
        expect(createSnapshot(model(), undefined as unknown as SnapshotOptions).ok).toBe(true);
    });

    test('an empty record stands for the approved defaults', () => {
        expect(loadDocument(DOC, {} as unknown as LoadOptions).accepted).toBe(true);
        expect(validateDocument(model(), {} as unknown as ValidateOptions).valid).toBe(true);
        expect(serializeDocument(model(), {} as unknown as SerializeOptions).ok).toBe(true);
        expect(createSnapshot(model(), {} as unknown as SnapshotOptions).ok).toBe(true);
    });

    test('an omitted walk allowance inherits the snapshot allowance', () => {
        const snapshot = own();
        expect(walk(snapshot, null).ok).toBe(true);
        expect(walk(snapshot, undefined as unknown as WalkOptions).ok).toBe(true);
        expect(walk(snapshot, { maxNodes: null } as WalkOptions).ok).toBe(true);
        expect(walk(snapshot, {} as unknown as WalkOptions).ok).toBe(true);
    });
});

describe('the record is proved before an allowance is read', () => {
    test('a load record with an unknown key is refused without running an accessor', () => {
        const trap = trappingRecord('maxDiagnosticz', 'wire');
        let threw = false;
        let outcome = loadDocument(DOC, null);

        try {
            outcome = loadDocument(DOC, trap as unknown as LoadOptions);
        } catch {
            threw = true;
        }

        expect(threw).toBe(false);
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
    });

    test('a snapshot record with an unknown key is refused without running an accessor', () => {
        const trap = trappingRecord('bogus', 'limits');
        let threw = false;
        let built = createSnapshot(model(), null);

        try {
            built = createSnapshot(model(), trap as unknown as SnapshotOptions);
        } catch {
            threw = true;
        }

        expect(threw).toBe(false);
        expect(built.ok).toBe(false);
        expect(codesFor(built.diagnostics)).toContain('validation.settingsInvalid');
    });

    test('a walk record with an unknown key is refused without running an accessor', () => {
        const snapshot = own();
        const trap = trappingRecord('maxDepth', 'maxNodes');
        let threw = false;
        let walked = walk(snapshot, null);

        try {
            walked = walk(snapshot, trap as unknown as WalkOptions);
        } catch {
            threw = true;
        }

        expect(threw).toBe(false);
        expect(walked.ok).toBe(false);
        expect(codesFor(walked.diagnostics)).toContain('validation.settingsInvalid');
    });
});

describe('the null-prototype record policy matches the documented contract', () => {
    test('a null-prototype record carries allowances like a plain record', () => {
        const orphan: Record<string, unknown> = { maxDiagnostics: 8 };
        Object.setPrototypeOf(orphan, null);
        const outcome = loadDocument(DOC, { wire: orphan as unknown as WireLimitOverrides, model: null });
        expect(outcome.accepted).toBe(true);
    });

    test('an unknown key inside it is still refused', () => {
        const orphan: Record<string, unknown> = { maxDiagnostics: 8, maxDiagnosticz: 4 };
        Object.setPrototypeOf(orphan, null);
        const outcome = loadDocument(DOC, { wire: orphan as unknown as WireLimitOverrides, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
    });

    test('an inherited prototype that could smuggle an allowance is refused', () => {
        class Smuggler {
            maxDiagnostics: number = 4;
        }

        const outcome = loadDocument(DOC, { wire: new Smuggler() as unknown as WireLimitOverrides, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toContain(CODE.settingsInvalid);
    });
});

describe('the walk budget ceiling is the allowance the snapshot was built with', () => {
    const built = createSnapshot(model(), { limits: { maxNodes: 3 }, wire: null, maxDiagnostics: 64, revision: null } as unknown as SnapshotOptions);
    expect(built.ok).toBe(true);
    const snapshot = built.snapshot as Snapshot;

    test('the snapshot reports its own allowance', () => {
        expect(snapshot.limits.maxNodes).toBe(3);
    });

    test('a larger request is clamped rather than refused or honoured', () => {
        expect(walk(snapshot, { maxNodes: 1000 }).nodes.length).toBe(2);
        expect(walk(snapshot, { maxNodes: 1000 }).ok).toBe(true);
        expect(walk(snapshot, { maxNodes: Number.MAX_SAFE_INTEGER }).nodes.length).toBe(2);
    });

    test('a smaller request is honoured and stops the walk', () => {
        expect(walk(snapshot, { maxNodes: 1 }).nodes.length).toBe(1);
        expect(walk(snapshot, { maxNodes: 1 }).ok).toBe(false);
    });

    test('an unusable budget still refuses', () => {
        for (const value of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            const walked = walk(snapshot, { maxNodes: value } as unknown as WalkOptions);
            expect(walked.ok).toBe(false);
            expect(walked.nodes.length).toBe(0);
            expect(codesFor(walked.diagnostics)).toContain('validation.settingsInvalid');
        }
    });
});

describe('a direct snapshot method refuses what the wrapper refuses', () => {
    const snapshot = own();
    const badAddress = { snapshotId: snapshot.identity, path: [{ container: 'nonsense', index: 0 }] } as unknown as SnapshotAddress;
    const badOptions = { maxNodes: 0 } as unknown as WalkOptions;

    test('the walk budget is validated by the method and the wrapper alike', () => {
        expect(codesFor(snapshot.walk(badOptions).diagnostics)).toContain('validation.settingsInvalid');
        expect(codesFor(walk(snapshot, badOptions).diagnostics)).toContain('validation.settingsInvalid');
    });

    test('an invalid address is refused by the method and the wrapper alike', () => {
        expect(snapshot.getParent(badAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(getParent(snapshot, badAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(snapshot.resolveAddressQuery(badAddress, null).status).toBe(LOOKUP_STATUS.invalid);
        expect(resolveAddress(snapshot, badAddress, null).status).toBe(LOOKUP_STATUS.invalid);
    });
});
