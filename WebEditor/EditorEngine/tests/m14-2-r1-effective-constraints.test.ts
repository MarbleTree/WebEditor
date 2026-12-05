// WE-M1.4.2-R1 CP03: the result snapshot inherits the origin's effective constraints exactly.
//
// The published summary reports the depth family only through the combined `depthBound`, which is not
// an invertible representation of the individual allowances, so the engine reads the origin's own
// effective ModelLimits and WireLimits records through an engine-owned accessor and hands those records
// - narrowed only where a transaction allowance says so - to both the private working-copy acquisition
// and the result snapshot construction. Every individual allowance therefore propagates exactly: the
// three depth allowances, the text-run code-point allowance, the inline-extension and resource-inline
// payload allowances, the applicable wire allowances and the diagnostic allowance.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot, effectiveConstraintsOf } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE, TransactionResult } from '../src/transactions/types';
import { SEVERITY_WARNING } from '../src/validation/diagnostics';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]}]}]}';

const LIMIT_EXCEEDED = 'validation.limit-exceeded';

function own(text: string, limits: Record<string, number> | null, wire: Record<string, number> | null, maxDiagnostics: number | null): Snapshot {
    const loaded = loadDocument(text, null);

    if (!loaded.accepted) {
        throw new Error('the model must be accepted as a document');
    }

    const made = createSnapshot(loaded.document as DocumentModel, {
        limits: limits as unknown as Record<string, number>,
        wire: wire as unknown as Record<string, number>,
        maxDiagnostics: maxDiagnostics === null ? 64 : maxDiagnostics,
        revision: null,
    });

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + made.diagnostics.map((finding) => finding.code + ' ' + finding.message).join('; '));
    }

    return made.snapshot;
}

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function insertAt(snapshotToUse: Snapshot, id: string, offset: number, text: string): InsertTextCommand {
    return { kind: 'insertText', container: address(snapshotToUse, id), offset, affinity: 'downstream', text } as unknown as InsertTextCommand;
}

// The warning multiset of a published snapshot, re-read through the accepted validation path.
function warningCodes(published: Snapshot): string[] {
    const reread = loadDocument(published.canonicalText().text, null);

    if (!reread.accepted) {
        throw new Error('a published snapshot must read back as an accepted document');
    }

    const validated = validateDocument(reread.document as DocumentModel, null);

    return validated.diagnostics
        .filter((finding) => finding.severity === SEVERITY_WARNING)
        .map((finding) => finding.code)
        .sort();
}

describe('the combined depth bound cannot stand in for the individual allowances', () => {
    // Both origins report the same published depthBound, because the combined value is derived from the
    // sum of the depth family, but their individual allowances differ in distribution.
    const wideBlocks = own(source, { maxBlockDepth: 40, maxListDepth: 4, maxTableDepth: 2 }, null, null);
    const wideTables = own(source, { maxBlockDepth: 20, maxListDepth: 20, maxTableDepth: 6 }, null, null);

    test('both origins publish the same combined depth bound', () => {
        expect(wideBlocks.limits.depthBound).toBe(wideTables.limits.depthBound);
    });

    test('the effective constraints distinguish the two depth distributions', () => {
        const blocks = effectiveConstraintsOf(wideBlocks);
        const tables = effectiveConstraintsOf(wideTables);

        if (blocks === null || tables === null) {
            throw new Error('an owned snapshot must report its effective constraints');
        }

        expect(blocks.model.maxBlockDepth).toBe(40);
        expect(blocks.model.maxListDepth).toBe(4);
        expect(blocks.model.maxTableDepth).toBe(2);
        expect(tables.model.maxBlockDepth).toBe(20);
        expect(tables.model.maxListDepth).toBe(20);
        expect(tables.model.maxTableDepth).toBe(6);
    });

    test('each individual allowance is inherited exactly by the result', () => {
        const applied = applyTransaction(wideBlocks, [insertAt(wideBlocks, 'p1', 3, 'XY')], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);

        const inherited = effectiveConstraintsOf(applied.snapshot);

        if (inherited === null) {
            throw new Error('a published result must report its effective constraints');
        }

        const origin = effectiveConstraintsOf(wideBlocks);

        if (origin === null) {
            throw new Error('the origin must report its effective constraints');
        }

        expect(inherited.model.maxBlockDepth).toBe(origin.model.maxBlockDepth);
        expect(inherited.model.maxListDepth).toBe(origin.model.maxListDepth);
        expect(inherited.model.maxTableDepth).toBe(origin.model.maxTableDepth);
    });
});

describe('allowances outside the global defaults survive in both directions', () => {
    const roomier = own(source, { maxBlockDepth: 100, maxNodes: 500000 }, null, null);
    const tighter = own(source, { maxBlockDepth: 8, maxListDepth: 4, maxTableDepth: 2, maxNodes: 512 }, null, null);

    test('an origin allowance above the default is inherited, not clamped down', () => {
        const origin = effectiveConstraintsOf(roomier);

        if (origin === null) {
            throw new Error('the origin must report its effective constraints');
        }

        expect(origin.model.maxBlockDepth).toBe(100);
        expect(origin.model.maxNodes).toBe(500000);

        const applied = applyTransaction(roomier, [insertAt(roomier, 'p1', 3, 'XY')], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);

        const inherited = effectiveConstraintsOf(applied.snapshot);

        if (inherited === null) {
            throw new Error('the result must report its effective constraints');
        }

        expect(inherited.model.maxBlockDepth).toBe(100);
        expect(inherited.model.maxNodes).toBe(500000);
    });

    test('an origin allowance below the default is inherited, not relaxed upward', () => {
        const origin = effectiveConstraintsOf(tighter);

        if (origin === null) {
            throw new Error('the origin must report its effective constraints');
        }

        expect(origin.model.maxBlockDepth).toBe(8);
        expect(origin.model.maxNodes).toBe(512);

        const applied = applyTransaction(tighter, [insertAt(tighter, 'p1', 3, 'XY')], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);

        const inherited = effectiveConstraintsOf(applied.snapshot);

        if (inherited === null) {
            throw new Error('the result must report its effective constraints');
        }

        expect(inherited.model.maxBlockDepth).toBe(8);
        expect(inherited.model.maxNodes).toBe(512);
    });
});

describe('the text-run allowance is inherited and enforced', () => {
    const shortRuns = own(source, { maxTextRunCodePoints: 8 }, null, null);

    test('the origin reports the custom text-run allowance', () => {
        const origin = effectiveConstraintsOf(shortRuns);

        if (origin === null) {
            throw new Error('the origin must report its effective constraints');
        }

        expect(origin.model.maxTextRunCodePoints).toBe(8);
    });

    // The result would hold a 12-code-point run, above the allowance the origin satisfied. The default
    // allowance would have permitted it, so this refusal is only reachable through exact inheritance.
    test('an insertion exceeding the inherited allowance refuses', () => {
        const result = applyTransaction(shortRuns, [insertAt(shortRuns, 'p1', 3, 'XYZWVU')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(LIMIT_EXCEEDED);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(shortRuns.canonicalText().text).toBe(shortRuns.canonicalText().text);
    });

    test('an insertion inside the inherited allowance applies and keeps the allowance', () => {
        const result = applyTransaction(shortRuns, [insertAt(shortRuns, 'p1', 3, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const inherited = effectiveConstraintsOf(result.snapshot);

        if (inherited === null) {
            throw new Error('the result must report its effective constraints');
        }

        expect(inherited.model.maxTextRunCodePoints).toBe(8);
    });
});

describe('the payload allowances are inherited exactly', () => {
    const payloadLimits = own(source, { maxInlineExtensionBytes: 4096, maxResourceInlineBytes: 1024 }, null, null);

    test('both payload allowances are reported and inherited', () => {
        const origin = effectiveConstraintsOf(payloadLimits);

        if (origin === null) {
            throw new Error('the origin must report its effective constraints');
        }

        expect(origin.model.maxInlineExtensionBytes).toBe(4096);
        expect(origin.model.maxResourceInlineBytes).toBe(1024);

        const applied = applyTransaction(payloadLimits, [insertAt(payloadLimits, 'p1', 3, 'XY')], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);

        const inherited = effectiveConstraintsOf(applied.snapshot);

        if (inherited === null) {
            throw new Error('the result must report its effective constraints');
        }

        expect(inherited.model.maxInlineExtensionBytes).toBe(4096);
        expect(inherited.model.maxResourceInlineBytes).toBe(1024);
    });
});

describe('the applicable wire allowances are inherited', () => {
    const wireLimits = own(source, null, { maxEncodedBytes: 4096, maxNestingDepth: 64, maxDiagnostics: 16 }, null);

    test('the origin reports its custom wire allowances', () => {
        const origin = effectiveConstraintsOf(wireLimits);

        if (origin === null) {
            throw new Error('the origin must report its effective constraints');
        }

        expect(origin.wire.maxEncodedBytes).toBe(4096);
        expect(origin.wire.maxNestingDepth).toBe(64);
        expect(origin.wire.maxDiagnostics).toBe(16);
    });

    test('the result is built under the same wire allowances', () => {
        const applied = applyTransaction(wireLimits, [insertAt(wireLimits, 'p1', 3, 'XY')], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);

        const inherited = effectiveConstraintsOf(applied.snapshot);

        if (inherited === null) {
            throw new Error('the result must report its effective constraints');
        }

        expect(inherited.wire.maxEncodedBytes).toBe(4096);
        expect(inherited.wire.maxNestingDepth).toBe(64);
        expect(inherited.wire.maxDiagnostics).toBe(16);
    });

    // A transaction option may narrow an inherited allowance, but it may not widen one. The origin's
    // 4096-byte allowance is the ceiling for the result, so a request for 65536 bytes is ignored rather
    // than honoured.
    test('a transaction wire option narrows but never widens the inherited allowances', () => {
        const narrowed = applyTransaction(wireLimits, [insertAt(wireLimits, 'p1', 3, 'XY')], {
            limits: null,
            wire: { maxEncodedBytes: 1024 },
            maxDiagnostics: 16,
            revision: null,
        });

        expect(narrowed.status).toBe(TRANSACTION_STATUS.applied);

        const narrowedInherited = effectiveConstraintsOf(narrowed.snapshot);

        if (narrowedInherited === null) {
            throw new Error('the narrowed result must report its effective constraints');
        }

        expect(narrowedInherited.wire.maxEncodedBytes).toBe(1024);
        expect(narrowedInherited.wire.maxNestingDepth).toBe(64);
        expect(narrowedInherited.wire.maxDiagnostics).toBe(16);

        const widened = applyTransaction(wireLimits, [insertAt(wireLimits, 'p1', 3, 'XY')], {
            limits: null,
            wire: { maxEncodedBytes: 65536, maxNestingDepth: 256 },
            maxDiagnostics: 16,
            revision: null,
        });

        expect(widened.status).toBe(TRANSACTION_STATUS.applied);

        const widenedInherited = effectiveConstraintsOf(widened.snapshot);

        if (widenedInherited === null) {
            throw new Error('the widened request must still report the inherited constraints');
        }

        expect(widenedInherited.wire.maxEncodedBytes).toBe(4096);
        expect(widenedInherited.wire.maxNestingDepth).toBe(64);
        expect(widenedInherited.wire.maxDiagnostics).toBe(16);
    });
});

describe('the diagnostic allowance is inherited', () => {
    const fewDiagnostics = own(source, null, null, 8);

    test('the origin reports its diagnostic allowance and the result keeps it', () => {
        const origin = effectiveConstraintsOf(fewDiagnostics);

        if (origin === null) {
            throw new Error('the origin must report its effective constraints');
        }

        expect(origin.maxDiagnostics).toBe(8);

        const applied = applyTransaction(fewDiagnostics, [insertAt(fewDiagnostics, 'p1', 3, 'XY')], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);

        const inherited = effectiveConstraintsOf(applied.snapshot);

        if (inherited === null) {
            throw new Error('the result must report its effective constraints');
        }

        expect(inherited.maxDiagnostics).toBe(8);
    });
});

describe('the retrieved limit records are defensively owned', () => {
    const custom = own(source, { maxBlockDepth: 40, maxNodes: 4096 }, { maxEncodedBytes: 8192 }, 8);

    test('a foreign candidate reports no constraints', () => {
        expect(effectiveConstraintsOf({ not: 'a snapshot' })).toBeNull();
        expect(effectiveConstraintsOf(null)).toBeNull();
    });

    test('each call returns a fresh record rather than the snapshot internals', () => {
        const first = effectiveConstraintsOf(custom);
        const second = effectiveConstraintsOf(custom);

        if (first === null || second === null) {
            throw new Error('an owned snapshot must report its effective constraints');
        }

        expect(first).not.toBe(second);
        expect(first.model).not.toBe(second.model);
        expect(first.model.maxBlockDepth).toBe(second.model.maxBlockDepth);
    });

    test('a caller cannot write into a retrieved record', () => {
        const record = effectiveConstraintsOf(custom);

        if (record === null) {
            throw new Error('an owned snapshot must report its effective constraints');
        }

        let written = false;

        try {
            (record.model as unknown as Record<string, number>).maxBlockDepth = 1;
            written = true;
        } catch {
            written = false;
        }

        expect(written).toBe(false);
        expect(custom.limits.depthBound).toBe(272);
        expect(custom.limits.maxNodes).toBe(4096);
    });
});

describe('failure atomicity under exact inheritance', () => {
    const shortRuns = own(source, { maxTextRunCodePoints: 8 }, null, null);
    const originText = shortRuns.canonicalText().text;

    test('the origin snapshot stays byte-identical after every outcome', () => {
        const applied = applyTransaction(shortRuns, [insertAt(shortRuns, 'p1', 3, 'XY')], null);
        const refused = applyTransaction(shortRuns, [insertAt(shortRuns, 'p1', 3, 'XYZWVU')], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);
        expect(refused.status).toBe(TRANSACTION_STATUS.refused);
        expect(shortRuns.canonicalText().text).toBe(originText);
        expect(warningCodes(shortRuns)).toStrictEqual([]);
        expect(warningCodes(applied.snapshot as Snapshot)).toStrictEqual([]);
    });
});
