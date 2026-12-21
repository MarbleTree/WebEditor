// WE-M1.4.3-R1 (F01): whole-occurrence inline relocation carries an explicit semantic authorization.
//
// The previous rule was a negative filter over the kinds this module happened to dislike, which says
// nothing about the rest. The replacement is a positive policy read off the pinned vocabulary: only
// `text` (whose mark set `markSetSemanticallySafe()` proves carryable) and the understood atomic kinds
// `lineBreak` and `tab` may be re-hosted into another paragraph, and only while they carry no extension
// carrier, no unknown payload bag, and no registry edge of their own. Canonical acceptance is not
// evidence of relocation safety, so every other inline kind refuses. The check runs during planning,
// before either result collection is materialized, so a refusal allocates nothing.
//
// A protected text run is therefore never relocated whole: the accepted predicate is the single authority
// and is never restated here. Relaxing that is future work, not a rule duplicated in this module.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SplitBlockCommand, MergeBlocksCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE } from '../src/transactions/types';
import { SEVERITY_WARNING } from '../src/validation/diagnostics';

// One paragraph per inline kind the policy distinguishes, so each test names exactly one rule.
const splitSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pPlain","type":"paragraph","content":[{"text":"ab"},{"text":"cd"}]},' +
    '{"id":"pAtomic","type":"paragraph","content":[{"text":"ab"},{"type":"lineBreak","kind":"line","clear":"none"},{"text":"cd"}]},' +
    '{"id":"pTab","type":"paragraph","content":[{"type":"tab"},{"text":"xy"}]},' +
    '{"id":"pWidget","type":"paragraph","content":[{"text":"ab"},{"type":"widget"},{"text":"cd"}]},' +
    '{"id":"pReserved","type":"paragraph","content":[{"text":"ab"},{"type":"field"},{"text":"cd"}]},' +
    '{"id":"pDeferred","type":"paragraph","content":[{"text":"ab"},{"type":"noteRef"},{"text":"cd"}]},' +
    '{"id":"pExt","type":"paragraph","content":[{"text":"ab"},{"type":"ext:com.example.thing","description":"kept"},{"text":"cd"}]},' +
    '{"id":"pOpaque","type":"paragraph","content":[{"text":"ab"},{"type":"opaque","kind":"wordart","description":"kept"},{"text":"cd"}]},' +
    '{"id":"pCarAtomic","type":"paragraph","content":[{"text":"ab"},{"type":"lineBreak","kind":"line","clear":"none","x":{"com.example.note":{"xml":"<note/>"}}},{"text":"cd"}]},' +
    '{"id":"pRunCarrier","type":"paragraph","content":[{"text":"ab","x":{"com.example.payload":{"xml":"<note/>"}}},{"text":"cd"}]},' +
    '{"id":"pMarkBag","type":"paragraph","content":[{"text":"ab","marks":[{"type":"bold","x":{"com.example.payload":{"xml":"<note/>"}}}]},{"text":"cd"}]},' +
    '{"id":"pMarkStyle","type":"paragraph","content":[{"text":"ab","marks":[{"type":"style","styleId":"Char1"}]},{"text":"cd"}]},' +
    '{"id":"pMarkUnknown","type":"paragraph","content":[{"text":"ab","marks":[{"type":"bogus"}]},{"text":"cd"}]},' +
    '{"id":"pMarkConflict","type":"paragraph","content":[{"text":"ab","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#00FF00"}]},{"text":"cd"}]}' +
    ']}],"styles":{"defaults":{},"items":{"Char1":{"type":"character","name":"Char1"}}}}';

// Adjacent pairs, because a merge requires the second address to be the immediate next sibling.
const mergeSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"m1","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"m2","type":"paragraph","content":[{"type":"widget"}]},' +
    '{"id":"m3","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"m4","type":"paragraph","content":[{"type":"lineBreak","kind":"line","clear":"none"},{"text":"cd"}]},' +
    '{"id":"m5","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"m6","type":"paragraph","content":[{"text":"cd","marks":[{"type":"bogus"}]}]},' +
    '{"id":"m7","type":"paragraph","content":[{"text":"ab","marks":[{"type":"bogus"}]}]},' +
    '{"id":"m8","type":"paragraph","content":[{"text":"cd"}]},' +
    '{"id":"m9","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"m10","type":"paragraph","content":[{"type":"opaque","kind":"wordart","description":"kept"}]},' +
    '{"id":"m11","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"m12","type":"paragraph","content":[{"text":"cd","x":{"com.example.note":{"xml":"<note/>"}}}]}' +
    ']}]}';

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the document must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const splitDoc = own(splitSource);
const mergeDoc = own(mergeSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function split(container: SnapshotAddress, offset: number, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId } as unknown as SplitBlockCommand;
}

function merge(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as MergeBlocksCommand;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

function runs(published: Snapshot, id: string): string[] {
    const read = published.inlineContentOf(addressIn(published, id));

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    return read.occurrences.map((occurrence) => occurrence.type + '|' + occurrence.text + '|' + occurrence.marks.length);
}

function warningCodes(candidate: Snapshot): string[] {
    const reread = loadDocument(candidate.canonicalText().text, null);

    if (!reread.accepted) {
        throw new Error('a published snapshot must read back as an accepted document');
    }

    const validated = validateDocument(reread.document as DocumentModel, null);

    return validated.diagnostics
        .filter((finding) => finding.severity === SEVERITY_WARNING)
        .map((finding) => finding.code)
        .sort();
}

describe('authorized inline kinds are re-hosted whole', () => {
    test('ordinary text runs move into the tail', () => {
        const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, 'pPlain'), 2, 'pTailPlain')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot as Snapshot, 'pPlain')).toStrictEqual(['text|ab|0']);
        expect(runs(result.snapshot as Snapshot, 'pTailPlain')).toStrictEqual(['text|cd|0']);
    });

    test('a line break moves whole and stays one logical unit', () => {
        const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, 'pAtomic'), 2, 'pTailAtomic')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot as Snapshot, 'pAtomic')).toStrictEqual(['text|ab|0']);
        expect(runs(result.snapshot as Snapshot, 'pTailAtomic')).toStrictEqual(['lineBreak||0', 'text|cd|0']);
    });

    test('a tab at the paragraph start moves whole into an otherwise empty head', () => {
        const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, 'pTab'), 0, 'pTailTab')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot as Snapshot, 'pTab')).toStrictEqual([]);
        expect(runs(result.snapshot as Snapshot, 'pTailTab')).toStrictEqual(['tab||0', 'text|xy|0']);
    });

    test('a supported atomic occurrence is appended whole during a merge', () => {
        const result = applyTransaction(mergeDoc, [merge(addressIn(mergeDoc, 'm3'), addressIn(mergeDoc, 'm4'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot as Snapshot, 'm3')).toStrictEqual(['text|ab|0', 'lineBreak||0', 'text|cd|0']);
    });
});

describe('inline kinds outside the relocation vocabulary refuse', () => {
    const cases: Array<[string, string]> = [
        ['pWidget', 'widget'],
        ['pReserved', 'field'],
        ['pDeferred', 'noteRef'],
        ['pExt', 'ext:com.example.thing'],
        ['pOpaque', 'opaque'],
    ];

    for (const [id, kind] of cases) {
        test('a ' + kind + ' occurrence cannot be re-hosted by a split', () => {
            const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, id), 2, 'pTail' + id)], null);

            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
            expect(result.diagnostics[0].message).toContain(kind);
            expect(nothingPublished(result)).toBe(true);
        });
    }

    for (const [id, kind] of [['m2', 'widget'], ['m10', 'opaque']]) {
        test('a ' + kind + ' occurrence cannot be re-hosted by a merge', () => {
            const result = applyTransaction(mergeDoc, [merge(addressIn(mergeDoc, id === 'm2' ? 'm1' : 'm9'), addressIn(mergeDoc, id))], null);

            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
            expect(nothingPublished(result)).toBe(true);
        });
    }
});

describe('carriers and registry edges refuse relocation', () => {
    const cases: Array<[string, number]> = [
        ['pCarAtomic', 2],
        ['pRunCarrier', 0],
        ['pMarkBag', 0],
        ['pMarkStyle', 0],
    ];

    for (const [id, offset] of cases) {
        test('an occurrence carrying ' + id + ' is not re-hosted', () => {
            const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, id), offset, 'pTail' + id)], null);

            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
            expect(nothingPublished(result)).toBe(true);
        });
    }

    test('a retired paragraph whose run carries a carrier is not merged into the retained one', () => {
        const result = applyTransaction(mergeDoc, [merge(addressIn(mergeDoc, 'm11'), addressIn(mergeDoc, 'm12'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });
});

describe('warning-bearing mark sets refuse relocation', () => {
    for (const id of ['pMarkUnknown']) {
        test('a run whose mark set ' + id + ' cannot be carried is not re-hosted', () => {
            const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, id), 0, 'pTail' + id)], null);

            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
            expect(nothingPublished(result)).toBe(true);
        });
    }

    // WE-M1.4-A4: `pMarkConflict` used to be in the loop above. Amendment A4 (DJSON r0.4.1) retires the
    // `validation.markConflict` warning for a simultaneous `color`/`highlight` pair, so the run is no longer
    // warning-bearing, no longer protected, and a structural command may re-host it whole. The authority for the
    // change is the accepted DocumentPlatform amendment.
    test('a run carrying both a colour and a highlight mark is re-hosted whole', () => {
        const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, 'pMarkConflict'), 0, 'pTailMarkConflict')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot as Snapshot, 'pMarkConflict')).toStrictEqual([]);
        expect(runs(result.snapshot as Snapshot, 'pTailMarkConflict')).toStrictEqual(['text|ab|2', 'text|cd|0']);
        expect(warningCodes(result.snapshot as Snapshot)).not.toContain('validation.markConflict');
    });

    test('a retired paragraph holding a warning-bearing run is not merged into the retained one', () => {
        const result = applyTransaction(mergeDoc, [merge(addressIn(mergeDoc, 'm5'), addressIn(mergeDoc, 'm6'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });
});

describe('protected runs stay byte-identical in the paragraph that already holds them', () => {
    test('splitting after a protected run leaves it whole in the retained paragraph', () => {
        const before = splitDoc.canonicalText().text;
        const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, 'pMarkUnknown'), 2, 'pTailKept')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot as Snapshot, 'pMarkUnknown')).toStrictEqual(['text|ab|1']);
        expect(runs(result.snapshot as Snapshot, 'pTailKept')).toStrictEqual(['text|cd|0']);
        expect(splitDoc.canonicalText().text).toBe(before);
    });

    test('merging a plain paragraph into a protected one keeps the protected run first', () => {
        const result = applyTransaction(mergeDoc, [merge(addressIn(mergeDoc, 'm7'), addressIn(mergeDoc, 'm8'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot as Snapshot, 'm7')).toStrictEqual(['text|ab|1', 'text|cd|0']);
    });

    test('the tolerated warning multiset is unchanged by that split', () => {
        const result = applyTransaction(splitDoc, [split(addressIn(splitDoc, 'pMarkUnknown'), 2, 'pTailWarn')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual(warningCodes(splitDoc));
    });
});

describe('representations the pinned validator rejects never reach a mutation fixture', () => {
    // Documented rather than invented: these shapes cannot appear in an accepted snapshot, so the
    // relocation policy has nothing to decide about them.
    test('an opaque inline without a source kind is a validator error', () => {
        const loaded = loadDocument('{"schema":"djson","version":2,"layoutMode":"flow","features":["sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"type":"opaque"}]}]}]}', null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding) => finding.code === 'validation.opaqueIncomplete')).toBe(true);
    });

    test('marks on a non-text occurrence are a validator error', () => {
        const loaded = loadDocument('{"schema":"djson","version":2,"layoutMode":"flow","features":["sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"type":"tab","marks":["bold"]}]}]}]}', null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding) => finding.code === 'validation.inlineMarkUnsupported')).toBe(true);
    });

    test('an image that names no resource is a validator error', () => {
        const loaded = loadDocument('{"schema":"djson","version":2,"layoutMode":"flow","features":["sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"type":"image","image":{"alt":"pic"}}]}]}]}', null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding) => finding.code === 'validation.imagePlacementInvalid')).toBe(true);
    });
});

describe('a relocation refusal stays atomic', () => {
    const before = splitDoc.canonicalText().text;
    const mergeBefore = mergeDoc.canonicalText().text;

    test('the origin snapshots stay byte-identical after a relocation refusal', () => {
        applyTransaction(splitDoc, [split(addressIn(splitDoc, 'pOpaque'), 2, 'pTailNo')], null);
        applyTransaction(mergeDoc, [merge(addressIn(mergeDoc, 'm1'), addressIn(mergeDoc, 'm2'))], null);

        expect(splitDoc.canonicalText().text).toBe(before);
        expect(mergeDoc.canonicalText().text).toBe(mergeBefore);
    });
});
