// WE-M1.3-R1 (M13-F04): audit of the nine public position and selection entry points.
//
// Every entry point classifies a supplied container through the shared resolver, so a foreign-snapshot
// container answers with the existing snapshot-mismatch status rather than a generic refusal, and
// malformed data-only runtime input (hostile JavaScript, not a compile-time type error) answers with
// one status and one code across all nine. Nothing here widens into sandboxing arbitrary hostile
// execution; it proves the typed-outcome contract the directive asks for.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
    loadDocument,
    createSnapshot,
    findById,
    createPosition,
    resolvePosition,
    comparePositions,
    normalizePosition,
    moveCursor,
    createSelection,
    getSelectionRange,
    collapseSelection,
    selectRange,
    PositionOptions,
} from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, SELECTION_CODE, DocumentPosition, DocumentSelection } from '../src/selection/types';

function fixtureText(name: string): string {
    let dir = process.cwd();

    for (let step = 0; step < 8; step += 1) {
        const candidate = join(dir, 'fixtures', 'upstream', 'djson-v2-m2', name + '.json');

        if (existsSync(candidate)) {
            return readFileSync(candidate, 'utf8');
        }

        dir = dirname(dir);
    }

    throw new Error('the fixture ' + name + ' is not present');
}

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

function statusOf(outcome: unknown): string {
    const record = outcome as { status?: unknown };

    return typeof record.status === 'string' ? record.status : SELECTION_STATUS.invalid;
}

function codesOf(outcome: unknown): string[] {
    const record = outcome as { diagnostics?: unknown };

    if (!Array.isArray(record.diagnostics)) {
        return [];
    }

    const reported: string[] = [];
    for (const entry of record.diagnostics as unknown[]) {
        const finding = entry as { code?: unknown };
        if (typeof finding.code === 'string') {
            reported.push(finding.code);
        }
    }

    return reported;
}

/** The status each of the nine public entry points gives one supplied position. */
function statuses(snapshotIn: Snapshot, position: unknown): string[] {
    const asPosition = position as unknown as DocumentPosition;
    const selection = { anchor: asPosition, focus: asPosition } as unknown as DocumentSelection;

    return [
        createPosition(snapshotIn, position as unknown as PositionOptions).status,
        resolvePosition(snapshotIn, position).status,
        comparePositions(snapshotIn, asPosition, asPosition).status,
        normalizePosition(snapshotIn, asPosition, null).status,
        moveCursor(snapshotIn, asPosition, 'forward', null).status,
        createSelection(snapshotIn, asPosition, asPosition).status,
        getSelectionRange(snapshotIn, selection).status,
        collapseSelection(snapshotIn, selection, 'anchor', null).status,
        selectRange(snapshotIn, selection, null).status,
    ];
}

function forgedPath(containerName: string, index: number): SnapshotAddress {
    return { snapshotId: '', path: [{ container: containerName, index }] } as unknown as SnapshotAddress;
}

// ---------------------------------------------------------------------------
// Foreign-snapshot containers: the existing snapshot-mismatch status
// ---------------------------------------------------------------------------

function foreignParagraph(): SnapshotAddress {
    const text = fixtureText('accept-full-m1-flow').replace('"id": "p1"', '"id": "p1-foreign"');
    const other = own(text);
    const found = findById(other, 'p1-foreign', null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the foreign fixture paragraph is not present');
    }

    return found.address;
}

describe('a foreign container reports snapshot-mismatch through every entry point', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));
    const container = foreignParagraph();
    const position = { container, offset: 0, affinity: 'downstream' } as DocumentPosition;

    test('the exported moveCursor wrapper agrees with the shared resolver', () => {
        const direct = resolvePosition(snapshot, position);
        const moved = moveCursor(snapshot, position, 'forward', null);

        expect(direct.status).toBe(SELECTION_STATUS.mismatch);
        expect(moved.status).toBe(SELECTION_STATUS.mismatch);
        expect(codesOf(moved)).toEqual(codesOf(direct));
    });

    test('all nine entry points report the mismatch', () => {
        const every = statuses(snapshot, position);

        expect(every.length).toBe(9);
        for (const status of every) {
            expect(status).toBe(SELECTION_STATUS.mismatch);
        }
    });

    test('a foreign container is refused whatever its offset or affinity', () => {
        const variants = [
            { container, offset: 0, affinity: 'upstream' },
            { container, offset: 12, affinity: 'downstream' },
            { container, offset: Number.MAX_SAFE_INTEGER, affinity: 'downstream' },
        ];

        for (const variant of variants) {
            const every = statuses(snapshot, variant);
            expect(every.every((status) => status === SELECTION_STATUS.mismatch)).toBe(true);
        }
    });

    test('a selection with one foreign endpoint reports the mismatch', () => {
        const local = { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' } as DocumentPosition;
        const mixed = { anchor: local, focus: position } as unknown as DocumentSelection;

        expect(createSelection(snapshot, local, position).status).toBe(SELECTION_STATUS.mismatch);
        expect(getSelectionRange(snapshot, mixed).status).toBe(SELECTION_STATUS.mismatch);
        expect(collapseSelection(snapshot, mixed, 'focus', null).status).toBe(SELECTION_STATUS.mismatch);
        expect(selectRange(snapshot, mixed, null).status).toBe(SELECTION_STATUS.mismatch);
    });

    test('a selection with two foreign endpoints reports the mismatch', () => {
        const foreign = {
            anchor: position,
            focus: { container, offset: 2, affinity: 'upstream' },
        } as unknown as DocumentSelection;

        expect(getSelectionRange(snapshot, foreign).status).toBe(SELECTION_STATUS.mismatch);
        expect(selectRange(snapshot, foreign, null).status).toBe(SELECTION_STATUS.mismatch);
    });
});

// ---------------------------------------------------------------------------
// Malformed data-only runtime input
// ---------------------------------------------------------------------------

function malformedPositions(): { label: string; position: unknown }[] {
    return [
        { label: 'unknown container name', position: { container: forgedPath('nonsense', 0), offset: 0, affinity: 'downstream' } },
        { label: 'display-style container name', position: { container: forgedPath('sections[0].blocks', 0), offset: 0, affinity: 'downstream' } },
        { label: 'key-value container name', position: { container: forgedPath('sections;index:0', 0), offset: 0, affinity: 'downstream' } },
        { label: 'unknown container at a deep index', position: { container: forgedPath('blocks', 4), offset: 0, affinity: 'downstream' } },
        { label: 'negative index', position: { container: forgedPath('sections', -1), offset: 0, affinity: 'downstream' } },
        { label: 'fractional index', position: { container: forgedPath('sections', 0.5), offset: 0, affinity: 'downstream' } },
        { label: 'non-safe-integer index', position: { container: forgedPath('sections', Number.MAX_SAFE_INTEGER + 1), offset: 0, affinity: 'downstream' } },
        { label: 'NaN index', position: { container: forgedPath('sections', Number.NaN), offset: 0, affinity: 'downstream' } },
        { label: 'empty path', position: { container: { path: [] }, offset: 0, affinity: 'downstream' } },
        { label: 'path is not an array', position: { container: { path: 'sections' }, offset: 0, affinity: 'downstream' } },
        { label: 'path step is not an object', position: { container: { path: ['sections'] }, offset: 0, affinity: 'downstream' } },
        { label: 'path step has no index', position: { container: { path: [{ container: 'sections' }] }, offset: 0, affinity: 'downstream' } },
        { label: 'container is a plain string', position: { container: 'sections[0].blocks[0]', offset: 0, affinity: 'downstream' } },
        { label: 'container is null', position: { container: null, offset: 0, affinity: 'downstream' } },
        { label: 'container is a number', position: { container: 0, offset: 0, affinity: 'downstream' } },
        { label: 'offset is negative', position: { container: forgedPath('sections', 0), offset: -1, affinity: 'downstream' } },
        { label: 'offset is fractional', position: { container: forgedPath('sections', 0), offset: 0.5, affinity: 'downstream' } },
        { label: 'offset is NaN', position: { container: forgedPath('sections', 0), offset: Number.NaN, affinity: 'downstream' } },
        { label: 'offset is a string', position: { container: forgedPath('sections', 0), offset: '0', affinity: 'downstream' } },
        { label: 'affinity is unknown', position: { container: forgedPath('sections', 0), offset: 0, affinity: 'sideways' } },
        { label: 'position is a string', position: 'position' },
        { label: 'position is an empty object', position: {} },
    ];
}

describe('malformed runtime input is refused consistently across the nine APIs', () => {
    for (const entry of malformedPositions()) {
        test(entry.label + ' is refused identically by every entry point', () => {
            const snapshot = own(fixtureText('accept-full-m1-flow'));
            const every = statuses(snapshot, entry.position);

            expect(every.length).toBe(9);
            const first = every[0];
            expect(every.every((status) => status === first)).toBe(true);
            expect(first === SELECTION_STATUS.ok).toBe(false);
        });
    }
});

describe('malformed input never changes the classification of a valid position', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));
    const container = address(snapshot, 'p1');

    test('a valid position agrees across the nine and resolves', () => {
        const every = statuses(snapshot, { container, offset: 3, affinity: 'downstream' });

        expect(every.every((status) => status === SELECTION_STATUS.ok)).toBe(true);
    });

    test('a valid position in a non-text-bearing container is refused the same way', () => {
        const found = findById(snapshot, 'hr1', null);
        expect(found.status).toBe('found');
        const every = statuses(snapshot, { container: found.address, offset: 0, affinity: 'downstream' });

        expect(every.every((status) => status === SELECTION_STATUS.refused)).toBe(true);
    });
});

// ---------------------------------------------------------------------------
// Snapshot ownership
// ---------------------------------------------------------------------------

describe('an unowned snapshot is refused by every entry point', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));
    const unowned = { ...snapshot } as unknown as Snapshot;
    const container = address(snapshot, 'p1');
    const position = { container, offset: 0, affinity: 'downstream' } as DocumentPosition;

    test('all nine report the unowned snapshot status', () => {
        const every = statuses(unowned, position);

        expect(every.every((status) => status === SELECTION_STATUS.invalid)).toBe(true);
    });

    test('a snapshot with a forged identity is refused', () => {
        const forged = { ...snapshot, snapshotId: 'forged' } as unknown as Snapshot;
        const outcome = resolvePosition(forged, position);

        expect(outcome.status).toBe(SELECTION_STATUS.invalid);
        expect(codesOf(outcome)).toEqual([SELECTION_CODE.unowned]);
    });
});
