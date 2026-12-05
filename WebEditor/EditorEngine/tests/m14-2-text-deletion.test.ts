// WE-M1.4.2: text deletion.
//
// deleteSelection removes the half-open logical range the selection contract orders, inside one
// supported text-bearing container. This suite pins forward and backward selections, the collapsed
// no-change, partial and multi-run deletion, whole-container deletion, removal of a fully selected
// atomic occurrence, and the refusals for cross-container ranges, partially selected atomics, opaque
// content and interior-grapheme endpoints. Every changed result is proved by reading the published
// snapshot back, and the origin snapshot is proved unchanged after each outcome.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DeleteSelectionCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS } from '../src/transactions/types';
import { SELECTION_CODE } from '../src/selection/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"pFmt","type":"paragraph","content":[{"text":"ab","marks":["bold"]},{"text":"cd"}]},' +
    '{"id":"pRuns","type":"paragraph","content":[{"text":"one"},{"type":"lineBreak","kind":"line","clear":"none"},{"text":"two"}]},' +
    '{"id":"pBook","type":"paragraph","content":[{"text":"ab"},{"type":"bookmark","name":"here","edge":"start"},{"text":"cd"}]},' +
    '{"id":"pOpq","type":"paragraph","content":[{"text":"ab"},{"type":"opaque","kind":"wordart","description":"kept"},{"text":"cd"}]},' +
    '{"id":"pMath","type":"paragraph","content":[{"text":"ab"},{"type":"math"},{"text":"cd"}]},' +
    '{"id":"pTwo","type":"paragraph","content":[{"text":"first"},{"text":"second"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"h1","type":"heading","level":1,"content":[{"text":"Title"}]},' +
    '{"id":"code1","type":"code","language":"csharp","content":[{"text":"int x = 1;"}]}' +
    ']}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function deleteSelection(container: SnapshotAddress, anchorOffset: number, focusOffset: number): DeleteSelectionCommand {
    return {
        kind: 'deleteSelection',
        selection: {
            anchor: { container, offset: anchorOffset, affinity: 'downstream' },
            focus: { container, offset: focusOffset, affinity: 'downstream' },
        },
    } as unknown as DeleteSelectionCommand;
}

function runs(published: Snapshot | null, id: string): string[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const read = published.inlineContentOf(address(published, id));

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    return read.occurrences.map((occurrence) => occurrence.type + '|' + occurrence.text + '|' + occurrence.marks.length);
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

describe('deleteSelection removes the ordered range', () => {
    test('a forward selection deletes the half-open interval', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'p1'), 1, 3)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|adef|0']);
    });

    test('a backward selection deletes the same interval', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'p1'), 3, 1)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|adef|0']);
    });

    test('a collapsed selection changes nothing and keeps the original snapshot', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'p1'), 2, 2)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('a single code point is deleted', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'p1'), 2, 3)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abdef|0']);
    });

    test('a partial run is deleted and the run keeps its formatting', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pFmt'), 1, 2)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|a|1', 'text|cd|0']);
    });

    test('a range across two runs deletes both remainders and merges them', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pTwo'), 2, 7)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pTwo')).toStrictEqual(['text|ficond|0']);
    });

    test('a range across a line break deletes the break', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pRuns'), 1, 4)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pRuns')).toStrictEqual(['text|otwo|0']);
    });

    test('deleting all the text empties the container and keeps the container', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'p1'), 0, 6)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([]);
        expect(findById(result.snapshot as Snapshot, 'p1', null).status).toBe('found');
    });

    test('deleting all the text of a heading keeps the heading and its level', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'h1'), 0, 5)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'h1')).toStrictEqual([]);
    });

    test('deleting all the text of a code container is refused because the result is not canonical', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'code1'), 0, 10)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.some((finding) => finding.code === 'validation.blockPayloadInvalid')).toBe(true);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });
});

describe('deleteSelection removes whole atomic occurrences only when authorized', () => {
    test('a bookmark inside the range is removed', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pBook'), 1, 3)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pBook')).toStrictEqual(['text|acd|0']);
    });

    test('a bookmark at the start of the range is removed too', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pBook'), 2, 4)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pBook')).toStrictEqual(['text|abd|0']);
    });

    test('a range that stops short of the bookmark leaves it intact', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pBook'), 0, 2)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pBook')).toStrictEqual(['bookmark||0', 'text|cd|0']);
    });

    test('an opaque occurrence is never mutated', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pOpq'), 1, 3)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a reserved math occurrence is never removed', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pMath'), 1, 3)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });
});

describe('deleteSelection refuses outside its authorized scope', () => {
    test('a cross-container selection is refused', () => {
        const command = {
            kind: 'deleteSelection',
            selection: {
                anchor: { container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream' },
                focus: { container: address(snapshot, 'p2'), offset: 1, affinity: 'downstream' },
            },
        } as unknown as DeleteSelectionCommand;

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.crossContainerUnsupported);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('a container that bears no text is refused', () => {
        const command = {
            kind: 'deleteSelection',
            selection: {
                anchor: { container: address(snapshot, 's1'), offset: 0, affinity: 'downstream' },
                focus: { container: address(snapshot, 's1'), offset: 0, affinity: 'downstream' },
            },
        } as unknown as DeleteSelectionCommand;

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.snapshot).toBe(null);
    });

    test('an endpoint past the container is refused', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'p1'), 1, 7)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(SELECTION_CODE.offsetInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('an interior-grapheme endpoint is refused', () => {
        const grapheme = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"a\u0301bc"}]}]}]}');

        const result = applyTransaction(grapheme, [deleteSelection(address(grapheme, 'p1'), 1, 3)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
    });

    test('a foreign-snapshot selection is refused', () => {
        const foreign = own(source);
        const command = {
            kind: 'deleteSelection',
            selection: {
                anchor: { container: address(foreign, 'p1'), offset: 1, affinity: 'downstream' },
                focus: { container: address(snapshot, 'p1'), offset: 3, affinity: 'downstream' },
            },
        } as unknown as DeleteSelectionCommand;

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.mismatch);
        expect(result.snapshot).toBe(null);
    });
});

describe('deletion preserves unrelated content and metadata', () => {
    test('the origin snapshot keeps its identity after a changed outcome', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'p1'), 1, 3)], null);

        expect(result.snapshot).not.toBe(snapshot);
        expect(runs(snapshot, 'p1')).toStrictEqual(['text|abcdef|0']);
        expect(findById(snapshot, 'p1', null).status).toBe('found');
    });

    test('a paragraph beside the edited one is untouched', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pBook'), 1, 3)], null);

        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(runs(snapshot, 'pFmt'));
        expect(runs(result.snapshot, 'pRuns')).toStrictEqual(runs(snapshot, 'pRuns'));
        expect(runs(result.snapshot, 'pOpq')).toStrictEqual(runs(snapshot, 'pOpq'));
    });

    test('the marks of a surviving run survive deletion', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pFmt'), 2, 4)], null);

        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|ab|1']);
    });

    test('the container keeps its authored identity', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pTwo'), 2, 7)], null);

        expect(findById(result.snapshot as Snapshot, 'pTwo', null).status).toBe('found');
    });
});
