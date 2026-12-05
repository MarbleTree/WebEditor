// WE-M1.4.3-CP0 C02: warnings carried by a mark set are protected, not just opaque mark payloads.
//
// The CP01 protection predicate only looked at `x` and `unknown` carriers, so a run whose marks carry no
// payload at all was still free to be sliced, merged, removed, or used as a formatting-inheritance source.
// The pinned validator raises warnings from the mark set itself: an unknown mark type is reported as
// `validation.markUnknown` for every occurrence that carries it, a malformed extension mark name as
// `validation.extensionNameInvalid`, and a set holding both `color` and `highlight` as
// `validation.markConflict`. A mutation can copy such a set onto a run it builds without inventing a new
// mark value, and that duplicates the warning-bearing condition.
//
// The correction extends the existing semantic protection policy: a mark set is only safe to carry over
// when every mark type is in the validator's known vocabulary, no mark carries its own payload, and no
// conflicting pair is present. Extension marks are refused either way, because a malformed name is
// warning-bearing outright and a well-formed `ext:<vendor>.<name>` has no canonical semantics at all.
// Conservative refusal is the authorized policy, and the predicate is exported so structural and mark
// primitives reuse this decision instead of restating it.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, DeleteSelectionCommand, ReplaceSelectionCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE } from '../src/transactions/types';
import { DocumentSelection } from '../src/selection/types';
import { SEVERITY_WARNING } from '../src/validation/diagnostics';

const MARK_UNKNOWN = 'validation.markUnknown';
const EXTENSION_NAME_INVALID = 'validation.extensionNameInvalid';
const MARK_CONFLICT = 'validation.markConflict';

function snapshotOf(text: string): Snapshot {
    const loaded = loadDocument(text, null);

    if (!loaded.accepted) {
        throw new Error('the model must be accepted as a document: ' + text);
    }

    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

// A paragraph whose only run carries a mark type outside the draft, with no carrier of any kind.
const unknownSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"strong"}]}]}]}]}';

// A well-formed extension mark: the accepted validator reports nothing for it, so the protection cannot
// rest on a warning code - it rests on the mark having no canonical semantics at all.
const extSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"ext:acme.bold"}]}]}]}]}';

// A malformed extension mark name, which the accepted validator reports as a warning.
const badExtSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"ext:acme"}]}]}]}]}';

// A simultaneous color and highlight pair, each with a well-formed colour payload. The canonical colour
// literal form is a string, so the payload carries no unknown member of its own.
const colorSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#00FF00"}]}]}]}]}';

// Two runs whose marks are equivalent extension marks and carry no payload: nothing about the pair is
// opaque, so only the mark-set rule keeps them apart.
const pairSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abc","marks":[{"type":"ext:acme.under"}]},{"text":"def","marks":[{"type":"ext:acme.under"}]}]}]}]}';

// A known mark with no payload, which stays inheritable and mergeable.
const boldSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"}]}]}]}]}';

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

// The container's inline collection exactly as the canonical writer prints it, so the evidence is about
// the occurrences themselves rather than about any warning the engine happens to report.
function contentOf(published: Snapshot, id: string): unknown[] {
    const document = JSON.parse(published.canonicalText().text) as { sections: unknown[] };

    for (const section of document.sections) {
        for (const block of (section as { blocks: unknown[] }).blocks) {
            if ((block as { id: string }).id === id) {
                return (block as { content: unknown[] }).content;
            }
        }
    }

    throw new Error('the block ' + id + ' must appear in the canonical text');
}

// The warning multiset of a published snapshot, re-read through the accepted validation path. The
// comparison below is always the sorted multiset, never a total count.
function warningCodes(published: Snapshot): string[] {
    const reread = loadDocument(published.canonicalText().text, null);

    if (!reread.accepted) {
        throw new Error('a published snapshot must read back as an accepted document');
    }

    return validateDocument(reread.document as DocumentModel, null).diagnostics
        .filter((finding) => finding.severity === SEVERITY_WARNING)
        .map((finding) => finding.code)
        .sort();
}

function insertAt(snapshotToUse: Snapshot, offset: number, text: string, affinity: string): InsertTextCommand {
    return { kind: 'insertText', container: address(snapshotToUse, 'p1'), offset, affinity, text } as unknown as InsertTextCommand;
}

function deleteOver(snapshotToUse: Snapshot, start: number, end: number): DeleteSelectionCommand {
    const container = address(snapshotToUse, 'p1');

    return {
        kind: 'deleteSelection',
        selection: ({ anchor: { container, offset: start, affinity: 'downstream' }, focus: { container, offset: end, affinity: 'downstream' } }) as unknown as DocumentSelection,
    } as unknown as DeleteSelectionCommand;
}

function replaceOver(snapshotToUse: Snapshot, start: number, end: number, text: string): ReplaceSelectionCommand {
    const container = address(snapshotToUse, 'p1');

    return {
        kind: 'replaceSelection',
        selection: ({ anchor: { container, offset: start, affinity: 'downstream' }, focus: { container, offset: end, affinity: 'downstream' } }) as unknown as DocumentSelection,
        text,
    } as unknown as ReplaceSelectionCommand;
}

function refusal(result: TransactionResult, published: Snapshot, originText: string): void {
    expect(result.status).toBe(TRANSACTION_STATUS.refused);
    expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
    expect(result.snapshot).toBe(null);
    expect(result.mapping).toBe(null);
    expect(published.canonicalText().text).toBe(originText);
}

describe('an unknown mark type without any carrier is still protected', () => {
    const origin = snapshotOf(unknownSource);
    const originText = origin.canonicalText().text;

    test('the origin is accepted and carries the markUnknown warning pair', () => {
        expect(warningCodes(origin)).toStrictEqual([MARK_UNKNOWN, MARK_UNKNOWN]);
    });

    test('prefix deletion of the protected run refuses', () => {
        refusal(applyTransaction(origin, [deleteOver(origin, 0, 2)], null), origin, originText);
    });

    test('suffix deletion of the protected run refuses', () => {
        refusal(applyTransaction(origin, [deleteOver(origin, 4, 6)], null), origin, originText);
    });

    test('partial replacement leaving one surviving slice refuses', () => {
        refusal(applyTransaction(origin, [replaceOver(origin, 1, 5, 'ZZ')], null), origin, originText);
    });

    test('insertion inside the protected run refuses', () => {
        refusal(applyTransaction(origin, [insertAt(origin, 3, 'Q', 'downstream')], null), origin, originText);
    });
});

describe('insertion next to protected marks does not propagate them', () => {
    const origin = snapshotOf(unknownSource);
    const originContent = contentOf(origin, 'p1');
    const originText = origin.canonicalText().text;

    // The inserted run stays separate and carries nothing: the protected occurrence is unchanged, and the
    // unknown mark is not copied onto a second occurrence that would double its warning contribution.
    test('insertion at the container start applies without inheriting the unknown mark', () => {
        const result = applyTransaction(origin, [insertAt(origin, 0, 'Q', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const items = contentOf(result.snapshot as Snapshot, 'p1');

        expect(items.length).toBe(2);
        expect(items[0]).toStrictEqual({ type: 'text', text: 'Q' });
        expect(items[1]).toStrictEqual(originContent[0]);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([MARK_UNKNOWN, MARK_UNKNOWN]);
    });

    test('insertion at the container end applies without inheriting the unknown mark', () => {
        const result = applyTransaction(origin, [insertAt(origin, 6, 'Q', 'upstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const items = contentOf(result.snapshot as Snapshot, 'p1');

        expect(items.length).toBe(2);
        expect(items[0]).toStrictEqual(originContent[0]);
        expect(items[1]).toStrictEqual({ type: 'text', text: 'Q' });
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([MARK_UNKNOWN, MARK_UNKNOWN]);
    });
});

describe('extension mark kinds are protected whatever their name', () => {
    const origin = snapshotOf(extSource);
    const originContent = contentOf(origin, 'p1');
    const originText = origin.canonicalText().text;

    test('a well-formed extension mark reports no warning yet is still protected', () => {
        expect(warningCodes(origin)).toStrictEqual([]);
        expect(applyTransaction(origin, [deleteOver(origin, 0, 2)], null).status).toBe(TRANSACTION_STATUS.refused);
    });

    test('insertion at the container start applies without inheriting the extension mark', () => {
        const result = applyTransaction(origin, [insertAt(origin, 0, 'Q', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const items = contentOf(result.snapshot as Snapshot, 'p1');

        expect(items.length).toBe(2);
        expect(items[0]).toStrictEqual({ type: 'text', text: 'Q' });
        expect(items[1]).toStrictEqual(originContent[0]);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([]);
    });

    const badOrigin = snapshotOf(badExtSource);
    const badOriginContent = contentOf(badOrigin, 'p1');
    const badOriginText = badOrigin.canonicalText().text;

    test('a malformed extension name refuses a partial deletion', () => {
        refusal(applyTransaction(badOrigin, [deleteOver(badOrigin, 2, 4)], null), badOrigin, badOriginText);
    });

    test('a malformed extension name is not copied onto a neighbouring run', () => {
        const result = applyTransaction(badOrigin, [insertAt(badOrigin, 0, 'Q', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const items = contentOf(result.snapshot as Snapshot, 'p1');

        expect(items.length).toBe(2);
        expect(items[0]).toStrictEqual({ type: 'text', text: 'Q' });
        expect(items[1]).toStrictEqual(badOriginContent[0]);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([EXTENSION_NAME_INVALID]);
    });
});

describe('a simultaneous color and highlight pair is protected', () => {
    const origin = snapshotOf(colorSource);
    const originContent = contentOf(origin, 'p1');
    const originText = origin.canonicalText().text;

    test('the origin carries the markConflict warning once', () => {
        expect(warningCodes(origin)).toStrictEqual([MARK_CONFLICT]);
    });

    test('shortening the protected run refuses', () => {
        refusal(applyTransaction(origin, [deleteOver(origin, 0, 1)], null), origin, originText);
    });

    test('replacing part of the protected run refuses', () => {
        refusal(applyTransaction(origin, [replaceOver(origin, 2, 4, 'ZZ')], null), origin, originText);
    });

    test('insertion at the container start applies without inheriting the colour pair', () => {
        const result = applyTransaction(origin, [insertAt(origin, 0, 'Q', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const items = contentOf(result.snapshot as Snapshot, 'p1');

        expect(items.length).toBe(2);
        expect(items[0]).toStrictEqual({ type: 'text', text: 'Q' });
        expect(items[1]).toStrictEqual(originContent[0]);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([MARK_CONFLICT]);
    });
});

describe('equivalent warning-bearing marks are a merge barrier', () => {
    const origin = snapshotOf(pairSource);
    const originContent = contentOf(origin, 'p1');
    const originText = origin.canonicalText().text;

    // Nothing about this pair is opaque and the two mark sets are equal, so the only thing that keeps the
    // runs apart is the mark-set rule: merging them would put one mark set on an occurrence the origin
    // document chose not to merge, and would drop an occurrence of the extension mark.
    test('insertion between the two runs keeps all three occurrences separate', () => {
        const result = applyTransaction(origin, [insertAt(origin, 3, 'X', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const items = contentOf(result.snapshot as Snapshot, 'p1');

        expect(items.length).toBe(3);
        expect(items[0]).toStrictEqual(originContent[0]);
        expect(items[1]).toStrictEqual({ type: 'text', text: 'X' });
        expect(items[2]).toStrictEqual(originContent[1]);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([]);
    });

    test('the origin keeps its own two-run boundary', () => {
        expect(originContent.length).toBe(2);
        expect(origin.canonicalText().text).toBe(originText);
    });
});

describe('known marks stay inheritable and mergeable', () => {
    const origin = snapshotOf(boldSource);
    const originText = origin.canonicalText().text;

    // The protection is not blanket: a mark the draft defines, with no payload and no conflict, is still
    // inherited by inserted text and still merges with an equivalent neighbour.
    test('insertion at the container start inherits the known mark', () => {
        const result = applyTransaction(origin, [insertAt(origin, 0, 'Q', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const items = contentOf(result.snapshot as Snapshot, 'p1');

        expect(items.length).toBe(1);
        expect(items[0]).toStrictEqual({ type: 'text', text: 'Qabcdef', marks: [{ type: 'bold' }] });
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([]);
    });

    test('the known mark is preserved across a partial deletion slice', () => {
        const result = applyTransaction(origin, [deleteOver(origin, 0, 2)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const items = contentOf(result.snapshot as Snapshot, 'p1');

        expect(items.length).toBe(1);
        expect(items[0]).toStrictEqual({ type: 'text', text: 'cdef', marks: [{ type: 'bold' }] });
        expect(origin.canonicalText().text).toBe(originText);
    });
});

describe('the origin is unchanged after every protected refusal', () => {
    const cases = [unknownSource, extSource, badExtSource, colorSource];

    test('no refusal leaves any of the protected documents altered', () => {
        for (const text of cases) {
            const origin = snapshotOf(text);
            const originText = origin.canonicalText().text;

            for (const command of [deleteOver(origin, 1, 5), replaceOver(origin, 1, 3, 'ZZ'), insertAt(origin, 2, 'Q', 'downstream')]) {
                const result = applyTransaction(origin, [command], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(result.snapshot).toBe(null);
                expect(result.mapping).toBe(null);
                expect(origin.canonicalText().text).toBe(originText);
            }
        }
    });
});
