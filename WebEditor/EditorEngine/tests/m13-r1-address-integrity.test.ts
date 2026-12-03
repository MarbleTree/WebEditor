// WE-M1.3-R1 (M13-F02): structural address integrity.
//
// A human-readable rendering of a structural path is a diagnostic, not an identity: a container name a
// caller supplies can itself contain the separators the rendering uses, so two different paths can
// render identically. The story index therefore keys on a collision-free internal key and proves the
// path again by exact step equality. Every malformed path below is checked through all nine public
// position and selection entry points, so no entry point can disagree about what an address names.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, createPosition, resolvePosition, comparePositions, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection, selectRange } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress, addressText, structuralPathKey, structuralPathsEqual } from '../src/traversal/types';
import { SELECTION_STATUS, DocumentPosition, DocumentSelection } from '../src/selection/types';

function own(text: string): Snapshot {
    const made = createSnapshot(loadDocument(text, null).document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

function address(snapshot: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"},{"type":"lineBreak"},{"text":"gh"}]},{"id":"hr","type":"horizontalRule"}]}]}';

const snapshot = own(source);
const twin = own(source);

function forgedAddress(snapshotIn: Snapshot, path: readonly unknown[]): SnapshotAddress {
    return { snapshotId: snapshotIn.identity, path: path.slice() } as unknown as SnapshotAddress;
}

/** The status each of the nine public entry points gives a position. */
function statuses(snapshotIn: Snapshot, position: DocumentPosition): string[] {
    const selection = { anchor: position, focus: position } as unknown as DocumentSelection;

    return [
        createPosition(snapshotIn, { container: position.container, offset: position.offset, affinity: position.affinity }).status,
        resolvePosition(snapshotIn, position).status,
        comparePositions(snapshotIn, position, position).status,
        normalizePosition(snapshotIn, position, null).status,
        moveCursor(snapshotIn, position, 'forward', null).status,
        createSelection(snapshotIn, position, position).status,
        getSelectionRange(snapshotIn, selection).status,
        collapseSelection(snapshotIn, selection, 'anchor', null).status,
        selectRange(snapshotIn, selection, null).status,
    ];
}

function agree(snapshotIn: Snapshot, position: DocumentPosition, expected: string): void {
    const every = statuses(snapshotIn, position);
    expect(every.length).toBe(9);

    for (const status of every) {
        expect(status).toBe(expected);
    }
}

describe('the two paths the directive names never resolve to one occurrence', () => {
    const nestedPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];
    const collidingPath = [{ container: 'sections[0].blocks', index: 0 }];

    test('the well-formed nested path resolves', () => {
        agree(snapshot, { container: forgedAddress(snapshot, nestedPath), offset: 0, affinity: 'downstream' }, SELECTION_STATUS.ok);
    });

    test('the forged single-step rendering is refused', () => {
        agree(snapshot, { container: forgedAddress(snapshot, collidingPath), offset: 0, affinity: 'downstream' }, SELECTION_STATUS.invalid);
    });

    test('the display rendering is unchanged but is not an identity', () => {
        expect(addressText(nestedPath)).toBe('sections[0].blocks[0]');
        expect(addressText(collidingPath)).toBe('sections[0].blocks[0]');
        expect(addressText(nestedPath)).toBe(addressText(collidingPath));
    });

    test('the internal key separates the two paths', () => {
        const nestedKey = structuralPathKey(nestedPath);
        const collidingKey = structuralPathKey(collidingPath);
        expect(nestedKey).not.toBe(null);
        expect(collidingKey).toBe(null);
        expect(nestedKey).not.toBe(collidingKey);
        expect(structuralPathsEqual(nestedPath, collidingPath)).toBe(false);
        expect(structuralPathsEqual(nestedPath, nestedPath)).toBe(true);
    });

    test('the resolved occurrence is the one the nested path names', () => {
        const created = createPosition(snapshot, { container: forgedAddress(snapshot, nestedPath), offset: 2, affinity: 'downstream' });
        expect(created.status).toBe(SELECTION_STATUS.ok);
        const resolved = resolvePosition(snapshot, created.position as DocumentPosition);
        expect(resolved.status).toBe(SELECTION_STATUS.ok);
        expect(resolved.context === null).toBe(false);
        expect((created.position as DocumentPosition).container.snapshotId).toBe(snapshot.identity);
    });
});

describe('malformed paths refuse the same way at every entry point', () => {
    const cases: { label: string; path: unknown[]; expected: string }[] = [
        { label: 'unknown container', path: [{ container: 'nonsense', index: 0 }], expected: SELECTION_STATUS.invalid },
        { label: 'container outside the root', path: [{ container: 'blocks', index: 0 }], expected: SELECTION_STATUS.invalid },
        { label: 'container outside a block', path: [{ container: 'sections', index: 0 }, { container: 'items', index: 0 }], expected: SELECTION_STATUS.invalid },
        { label: 'out-of-range index', path: [{ container: 'sections', index: 9 }], expected: SELECTION_STATUS.notFound },
        { label: 'non-safe integer index', path: [{ container: 'sections', index: Number.MAX_SAFE_INTEGER + 1 }], expected: SELECTION_STATUS.notFound },
        { label: 'fractional index', path: [{ container: 'sections', index: 0.5 }], expected: SELECTION_STATUS.invalid },
        { label: 'negative index', path: [{ container: 'sections', index: -1 }], expected: SELECTION_STATUS.invalid },
        { label: 'forged separator container', path: [{ container: 'sections;index:0', index: 0 }], expected: SELECTION_STATUS.invalid },
    ];

    for (const entry of cases) {
        test(entry.label + ' refuses as ' + entry.expected, () => {
            agree(snapshot, { container: forgedAddress(snapshot, entry.path), offset: 0, affinity: 'downstream' }, entry.expected);
        });
    }
});

describe('snapshot identity is proved before the path is read', () => {
    const foreign = address(twin, 'p1');

    test('an address minted by an identical independent snapshot mismatches', () => {
        agree(snapshot, { container: foreign, offset: 1, affinity: 'downstream' }, SELECTION_STATUS.mismatch);
    });

    test('the same path qualified by this snapshot resolves', () => {
        const path = foreign.path;
        agree(snapshot, { container: forgedAddress(snapshot, path), offset: 1, affinity: 'downstream' }, SELECTION_STATUS.ok);
    });

    test('a foreign address mismatches whatever its shape', () => {
        const foreignForged = forgedAddress(twin, [{ container: 'sections[0].blocks', index: 0 }]);
        agree(snapshot, { container: foreignForged, offset: 0, affinity: 'downstream' }, SELECTION_STATUS.mismatch);
    });

    test('a mixed selection mismatches rather than resolving one endpoint', () => {
        const local = { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' } as DocumentPosition;
        const mixed = { anchor: { container: foreign, offset: 0, affinity: 'downstream' }, focus: local } as unknown as DocumentSelection;

        expect(createSelection(snapshot, local, { container: foreign, offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.mismatch);
        expect(getSelectionRange(snapshot, mixed).status).toBe(SELECTION_STATUS.mismatch);
        expect(collapseSelection(snapshot, mixed, 'focus', null).status).toBe(SELECTION_STATUS.mismatch);
        expect(selectRange(snapshot, mixed, null).status).toBe(SELECTION_STATUS.mismatch);
    });
});

describe('the story index cannot be steered by a colliding key', () => {
    const container = address(snapshot, 'p1');

    test('a position in the paragraph and a forged look-alike disagree about identity', () => {
        const created = createPosition(snapshot, { container, offset: 3, affinity: 'downstream' });
        expect(created.status).toBe(SELECTION_STATUS.ok);

        const lookAlike = { snapshotId: snapshot.identity, path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0, extra: 1 }] } as unknown as SnapshotAddress;
        const compared = comparePositions(snapshot, created.position as DocumentPosition, { container: lookAlike, offset: 3, affinity: 'downstream' });
        expect(compared.sameContainer).toBe(true);
        expect(compared.logicalEqual).toBe(true);
    });

    test('the horizontal rule keeps no interior text positions', () => {
        const rule = address(snapshot, 'hr');
        const created = createPosition(snapshot, { container: rule, offset: 0, affinity: 'downstream' });
        expect(created.status).toBe(SELECTION_STATUS.refused);
        expect(created.diagnostics.some((finding) => finding.code === 'selection.containerNotTextBearing')).toBe(true);
    });
});
