// WE-M1.3 (WE-M1.3.2): positions are snapshot-scoped, and every refusal is typed.
//
// A position names a container inside one snapshot, so nothing here can be answered for a document
// this snapshot does not hold. A root or non-text-bearing address is refused, a malformed offset is
// refused, and an address minted by another snapshot refuses with the existing snapshot-mismatch
// status even when both snapshots were built from byte-identical bytes. Returned positions and
// selections are frozen, and a caller's own objects are never written to.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, snapshotAddress, createPosition, resolvePosition, comparePositions, createSelection, getSelectionRange, collapseSelection, selectRange } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { StructuralPath, SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, DocumentPosition, DocumentSelection } from '../src/selection/types';
import { PositionOptions } from '../src/api';

const RICH_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"Hello"},{"text":"bold","marks":["bold"]},{"text":"!"}]},{"id":"empty","type":"paragraph","content":[]},{"id":"l1","type":"list","items":[{"id":"li1","blocks":[{"id":"p2","type":"paragraph","content":[{"text":"One"}]}]}]},{"id":"hr","type":"horizontalRule"}]}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + made.diagnostics.map((finding) => finding.code).join(','));
    }

    return made.snapshot;
}

/** A record the caller would not be able to write at compile time: the audit of runtime input. */
function options(record: unknown): PositionOptions {
    return record as unknown as PositionOptions;
}

/** A selection the caller would not be able to write at compile time. */
function selectionRecord(record: unknown): DocumentSelection {
    return record as unknown as DocumentSelection;
}

/** A position the caller would not be able to write at compile time. */
function positionRecord(record: unknown): DocumentPosition {
    return record as unknown as DocumentPosition;
}

function writeRejected(target: unknown, key: string, value: unknown): boolean {
    try {
        (target as unknown as Record<string, unknown>)[key] = value;
    } catch {
        return true;
    }

    return false;
}

function positionOf(snapshot: Snapshot, id: string, offset: number, affinity: string): DocumentPosition {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return { container: found.address, offset, affinity };
}

describe('a position only names a container this snapshot holds', () => {
    const snapshot = own(RICH_DOC);

    test('the root occurrence takes no position', () => {
        const outcome = createPosition(snapshot, { container: snapshot.snapshotAddress([]), offset: 0, affinity: 'downstream' });
        expect(outcome.status).toBe(SELECTION_STATUS.refused);
        expect(outcome.position).toBeNull();
    });

    test('a section, a list and a horizontal rule are refused too', () => {
        for (const id of ['s1', 'l1', 'hr', 'li1']) {
            const outcome = createPosition(snapshot, { container: positionOf(snapshot, id, 0, 'downstream').container, offset: 0, affinity: 'downstream' });
            expect(outcome.status).toBe(SELECTION_STATUS.refused);
            expect(outcome.position).toBeNull();
        }
    });

    test('an inline occurrence is not a container', () => {
        const inlineAddress = snapshot.snapshotAddress([{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }, { container: 'content', index: 0 }]);
        const outcome = createPosition(snapshot, { container: inlineAddress, offset: 0, affinity: 'downstream' });
        expect(outcome.status).toBe(SELECTION_STATUS.refused);
    });

    test('a paragraph takes one', () => {
        const outcome = createPosition(snapshot, { container: positionOf(snapshot, 'p1', 0, 'downstream').container, offset: 0, affinity: 'downstream' });
        expect(outcome.status).toBe(SELECTION_STATUS.ok);
        expect(outcome.position === null).toBe(false);
    });
});

describe('a malformed offset refuses through a typed outcome', () => {
    const snapshot = own(RICH_DOC);
    const address = positionOf(snapshot, 'p1', 0, 'downstream').container;
    const length = 'Hello'.length + 'bold'.length + '!'.length;

    test('the container\'s own length is the last accepted offset', () => {
        expect(createPosition(snapshot, { container: address, offset: length, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.ok);
    });

    test('one past it is refused', () => {
        expect(createPosition(snapshot, { container: address, offset: length + 1, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.invalid);
    });

    test('negative, fractional, NaN, infinite and unsafe offsets are refused', () => {
        for (const offset of [-1, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
            expect(createPosition(snapshot, options({ container: address, offset, affinity: 'downstream' })).status).toBe(SELECTION_STATUS.invalid);
        }
    });

    test('a non-numeric offset is refused', () => {
        for (const offset of ['0', true, {}, []]) {
            expect(createPosition(snapshot, options({ container: address, offset, affinity: 'downstream' })).status).toBe(SELECTION_STATUS.invalid);
        }
    });

    test('an unknown affinity is refused rather than guessed', () => {
        expect(createPosition(snapshot, options({ container: address, offset: 0, affinity: 'sideways' })).status).toBe(SELECTION_STATUS.invalid);
        expect(createPosition(snapshot, options({ container: address, offset: 0, affinity: 0 })).status).toBe(SELECTION_STATUS.invalid);
    });

    test('an omitted affinity keeps the documented default', () => {
        const outcome = createPosition(snapshot, options({ container: address }));
        expect(outcome.status).toBe(SELECTION_STATUS.ok);
        expect((outcome.position as DocumentPosition).affinity).toBe('downstream');
    });

    test('an unknown option key is refused before the offset is read', () => {
        const outcome = createPosition(snapshot, options({ container: address, offset: 0, affinity: 'downstream', bias: 'left' }));
        expect(outcome.status).toBe(SELECTION_STATUS.invalid);
        expect(outcome.diagnostics.some((finding) => finding.code === 'settings.invalid')).toBe(true);
    });

    test('a null-prototype record is still a plain record', () => {
        const record = Object.assign(Object.create(null), { container: address, offset: 0, affinity: 'upstream' });
        expect(createPosition(snapshot, options(record)).status).toBe(SELECTION_STATUS.ok);
    });

    test('an array or a class instance is refused as a record fault', () => {
        expect(createPosition(snapshot, options([address, 0])).status).toBe(SELECTION_STATUS.invalid);
        expect(createPosition(snapshot, options(new Date())).status).toBe(SELECTION_STATUS.invalid);
    });
});

describe('an empty paragraph has exactly one position', () => {
    const snapshot = own(RICH_DOC);
    const address = positionOf(snapshot, 'empty', 0, 'downstream').container;

    test('offset zero is accepted with either affinity', () => {
        for (const affinity of ['upstream', 'downstream']) {
            expect(createPosition(snapshot, { container: address, offset: 0, affinity }).status).toBe(SELECTION_STATUS.ok);
        }
    });

    test('offset one is refused', () => {
        expect(createPosition(snapshot, { container: address, offset: 1, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.invalid);
    });

    test('the resolution says the container is empty at both edges', () => {
        const resolved = resolvePosition(snapshot, { container: address, offset: 0, affinity: 'downstream' });
        expect(resolved.status).toBe(SELECTION_STATUS.ok);
        expect((resolved.context as unknown as Record<string, unknown>).atContainerStart).toBe(true);
        expect((resolved.context as unknown as Record<string, unknown>).atContainerEnd).toBe(true);
        expect((resolved.context as unknown as Record<string, unknown>).inline).toBeNull();
    });
});

describe('a position minted by another snapshot never resolves here', () => {
    const first = own(RICH_DOC);
    const second = own(RICH_DOC);

    test('the two snapshots are distinct despite identical content', () => {
        expect(first.identity).not.toBe(second.identity);
    });

    const address = positionOf(first, 'p1', 0, 'downstream').container;

    test('direct creation against the other snapshot is a mismatch', () => {
        expect(createPosition(second, { container: address, offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.mismatch);
    });

    test('so are resolution, comparison, and selection queries', () => {
        const foreign: DocumentPosition = { container: address, offset: 0, affinity: 'downstream' };
        const local: DocumentPosition = { container: positionOf(second, 'p1', 0, 'downstream').container, offset: 0, affinity: 'downstream' };
        expect(resolvePosition(second, foreign).status).toBe(SELECTION_STATUS.mismatch);
        expect(comparePositions(second, foreign, local).status).toBe(SELECTION_STATUS.mismatch);
        expect(createSelection(second, foreign, local).status).toBe(SELECTION_STATUS.mismatch);
        expect(getSelectionRange(second, { anchor: foreign, focus: local }).status).toBe(SELECTION_STATUS.mismatch);
        expect(collapseSelection(second, { anchor: foreign, focus: local }, 'anchor', null).status).toBe(SELECTION_STATUS.mismatch);
        expect(selectRange(second, { anchor: foreign, focus: local }, null).status).toBe(SELECTION_STATUS.mismatch);
    });

    test('qualifying the same path shape makes it resolve', () => {
        const qualified = snapshotAddress(second, address.path);
        expect(qualified === null).toBe(false);
        expect(createPosition(second, { container: qualified as SnapshotAddress, offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.ok);
    });
});

describe('a bare structural path never acquires position semantics', () => {
    const snapshot = own(RICH_DOC);
    const path: StructuralPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

    test('the bare path is refused as invalid', () => {
        expect(createPosition(snapshot, options({ container: path, offset: 0, affinity: 'downstream' })).status).toBe(SELECTION_STATUS.invalid);
    });

    test('an object that merely carries a path is refused too', () => {
        expect(createPosition(snapshot, options({ container: { path }, offset: 0, affinity: 'downstream' })).status).toBe(SELECTION_STATUS.invalid);
    });

    test('an address with a malformed step is refused as invalid', () => {
        const broken: StructuralPath = [{ container: 'sections', index: -1 }];
        expect(createPosition(snapshot, options({ container: snapshotAddress(snapshot, broken), offset: 0, affinity: 'downstream' })).status).toBe(SELECTION_STATUS.invalid);
    });

    test('an address one past the end of a real collection is not-found', () => {
        const beyond: StructuralPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 9 }];
        expect(createPosition(snapshot, options({ container: snapshotAddress(snapshot, beyond), offset: 0, affinity: 'downstream' })).status).toBe(SELECTION_STATUS.notFound);
    });

    test('the caller array is not qualified on the way in', () => {
        const original = path[0].container;
        const index = path[0].index;
        const qualified = snapshotAddress(snapshot, path);
        expect(qualified === null).toBe(false);
        expect(path.length).toBe(2);
        expect(path[0].container).toBe(original);
        expect(path[0].index).toBe(index);
        expect(writeRejected((qualified as SnapshotAddress).path, 'length', 0)).toBe(true);
    });
});

describe('returned positions and selections are immutable', () => {
    const snapshot = own(RICH_DOC);
    const anchor = positionOf(snapshot, 'p1', 1, 'upstream');
    const focus = positionOf(snapshot, 'p2', 1, 'downstream');

    const created = createPosition(snapshot, { container: anchor.container, offset: 1, affinity: 'upstream' });
    const selection = createSelection(snapshot, anchor, focus);

    test('the returned position refuses writes', () => {
        const position = created.position as DocumentPosition;
        expect(writeRejected(position, 'offset', 9)).toBe(true);
        expect(writeRejected(position, 'affinity', 'sideways')).toBe(true);
        expect(writeRejected(position.container, 'snapshotId', 'forged')).toBe(true);
    });

    test('the returned selection refuses writes', () => {
        expect(selection.status).toBe(SELECTION_STATUS.ok);
        const value = selection.selection as unknown as Record<string, unknown>;
        expect(writeRejected(value, 'anchor', null)).toBe(true);
        expect(writeRejected(value.anchor, 'offset', 9)).toBe(true);
    });

    test('the caller\'s own objects are untouched', () => {
        const record = { container: anchor.container, offset: 1, affinity: 'upstream' };
        const outcome = createPosition(snapshot, options(record));
        expect(outcome.status).toBe(SELECTION_STATUS.ok);
        expect(record.offset).toBe(1);
        expect(record.affinity).toBe('upstream');
        record.offset = 4;
        expect((outcome.position as DocumentPosition).offset).toBe(1);
    });

    test('a caller can still mutate the record it passed in', () => {
        const anchorRecord = { container: anchor.container, offset: 1, affinity: 'upstream' };
        const made = createSelection(snapshot, anchorRecord, focus);
        anchorRecord.offset = 7;
        expect(((made.selection as DocumentSelection).anchor as DocumentPosition).offset).toBe(1);
    });
});

describe('an unowned snapshot refuses every position query', () => {
    const loaded = loadDocument(RICH_DOC, null);
    const lookAlike = Object.freeze({
        identity: 'snapshot:0:0',
        revision: 0,
        structuralNodeCount: 0,
        snapshotAddress: () => null,
        walk: () => ({ ok: false, nodes: [], diagnostics: [], truncated: false }),
    }) as unknown as Snapshot;

    test('no position is taken in an unverified snapshot', () => {
        expect(createPosition(lookAlike, options({ container: null, offset: 0, affinity: 'downstream' })).status).toBe(SELECTION_STATUS.invalid);
        expect(resolvePosition(lookAlike, positionRecord(null)).status).toBe(SELECTION_STATUS.invalid);
        expect(createSelection(lookAlike, positionRecord(null), positionRecord(null)).status).toBe(SELECTION_STATUS.invalid);
        expect(selectRange(lookAlike, selectionRecord(null), null).status).toBe(SELECTION_STATUS.invalid);
    });

    test('the model itself is never usable as a snapshot', () => {
        expect(createPosition(loaded.document as unknown as Snapshot, { container: null, offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.invalid);
    });
});
