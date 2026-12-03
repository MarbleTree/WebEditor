// WE-M1.3 (WE-M1.3.3, AD-05): caret movement.
//
// Movement is by extended grapheme clusters, steps over atomic inline occurrences, and crosses
// text-bearing containers in story order. Forward and backward movement is reversible for canonical
// caret positions; a caret off the end of the document is a typed boundary outcome, never a wrapped
// position. Nothing here is visual, vertical or layout-dependent.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, findById, moveCursor, normalizePosition, createPosition, comparePositions } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, DocumentPosition } from '../src/selection/types';
import { MoveOptions } from '../src/api';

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

function offsetOf(position: DocumentPosition | null): number {
    if (position === null) {
        throw new Error('the move must produce a position');
    }

    return position.offset;
}

function pathOf(position: DocumentPosition | null): string {
    if (position === null) {
        throw new Error('the move must produce a position');
    }

    return position.container.path.map((step) => step.container + ':' + step.index).join('/');
}

describe('movement steps by grapheme clusters', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"a\\uD83D\\uDC4C\\uD83C\\uDFFFb"}]}]}]}');
    const container = address(snapshot, 'p1');

    test('a cluster of two code points is one step', () => {
        const first = moveCursor(snapshot, { container, offset: 0, affinity: 'downstream' }, 'forward', null);
        const second = moveCursor(snapshot, { container, offset: 1, affinity: 'downstream' }, 'forward', null);
        const third = moveCursor(snapshot, { container, offset: 3, affinity: 'downstream' }, 'forward', null);
        expect(first.status).toBe(SELECTION_STATUS.ok);
        expect(second.status).toBe(SELECTION_STATUS.ok);
        expect(third.status).toBe(SELECTION_STATUS.ok);
        expect(offsetOf(first.position)).toBe(1);
        expect(offsetOf(second.position)).toBe(3);
        expect(offsetOf(third.position)).toBe(4);
    });

    test('a combining sequence is one step', () => {
        const moved = moveCursor(snapshot, { container, offset: 0, affinity: 'downstream' }, 'forward', null);
        expect(offsetOf(moved.position)).toBe(1);
    });

    test('backward movement undoes forward movement at every caret', () => {
        for (const offset of [0, 1, 3, 4]) {
            const forward = moveCursor(snapshot, { container, offset, affinity: 'downstream' }, 'forward', null);

            if (forward.status !== SELECTION_STATUS.ok) {
                expect(offset).toBe(4);
                continue;
            }

            const back = moveCursor(snapshot, forward.position as DocumentPosition, 'backward', null);
            expect(back.status).toBe(SELECTION_STATUS.ok);
            expect(offsetOf(back.position)).toBe(offset);
        }
    });

    test('a non-caret start is refused rather than normalized silently', () => {
        const moved = moveCursor(snapshot, { container, offset: 2, affinity: 'downstream' }, 'forward', null);
        expect(moved.status).toBe(SELECTION_STATUS.refused);
        expect(moved.diagnostics.some((finding) => finding.code === 'selection.cursorNotCaret')).toBe(true);
    });

    test('normalizing first makes the move possible', () => {
        const snapped = normalizePosition(snapshot, { container, offset: 2, affinity: 'downstream' }, { direction: 'downstream' });
        const moved = moveCursor(snapshot, snapped.position as DocumentPosition, 'forward', null);
        expect(snapped.status).toBe(SELECTION_STATUS.ok);
        expect(moved.status).toBe(SELECTION_STATUS.ok);
    });
});

describe('movement steps over atomic inline occurrences', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"tab"},{"text":"cd"}]}]}]}');
    const container = address(snapshot, 'p1');

    test('one step crosses the whole tab', () => {
        const moved = moveCursor(snapshot, { container, offset: 2, affinity: 'downstream' }, 'forward', null);
        expect(moved.status).toBe(SELECTION_STATUS.ok);
        expect(offsetOf(moved.position)).toBe(3);
    });

    test('the tab has no interior caret', () => {
        const moved = moveCursor(snapshot, { container, offset: 2, affinity: 'downstream' }, 'forward', { steps: 1 });
        expect(offsetOf(moved.position)).toBe(3);
        const back = moveCursor(snapshot, { container, offset: 3, affinity: 'upstream' }, 'backward', null);
        expect(offsetOf(back.position)).toBe(2);
    });

    test('a line break is one unit too', () => {
        const line = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"a"},{"type":"lineBreak","kind":"line","clear":"all"},{"text":"b"}]}]}]}');
        const moved = moveCursor(line, { container: address(line, 'p1'), offset: 1, affinity: 'downstream' }, 'forward', null);
        expect(moved.status).toBe(SELECTION_STATUS.ok);
        expect(offsetOf(moved.position)).toBe(2);
    });
});

describe('movement crosses text-bearing containers in story order', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"}]},{"id":"gap","type":"paragraph","content":[]},{"id":"hr","type":"horizontalRule"},{"id":"p2","type":"paragraph","content":[{"text":"cd"}]}]}]}');

    test('an empty paragraph and a rule are crossed without a synthetic position', () => {
        const first = moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' }, 'forward', null);
        const second = moveCursor(snapshot, first.position as DocumentPosition, 'forward', null);
        const third = moveCursor(snapshot, second.position as DocumentPosition, 'forward', null);
        expect(first.status).toBe(SELECTION_STATUS.ok);
        expect(second.status).toBe(SELECTION_STATUS.ok);
        expect(third.status).toBe(SELECTION_STATUS.ok);
        expect(offsetOf(first.position)).toBe(0);
        expect(offsetOf(second.position)).toBe(0);
        expect(offsetOf(third.position)).toBe(1);
        expect(pathOf(first.position)).toBe('sections:0/blocks:1');
        expect(pathOf(second.position)).toBe('sections:0/blocks:3');
        expect(pathOf(third.position)).toBe('sections:0/blocks:3');
    });

    test('the crossing is reversible', () => {
        const forward = moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' }, 'forward', null);
        const back = moveCursor(snapshot, forward.position as DocumentPosition, 'backward', null);
        expect(back.status).toBe(SELECTION_STATUS.ok);
        expect(pathOf(back.position)).toBe(pathOf({ container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }));
        expect(offsetOf(back.position)).toBe(2);
    });
});

describe('movement at the document edges is a typed boundary', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"}]}]}]}');

    test('forward off the end refuses', () => {
        const moved = moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' }, 'forward', null);
        expect(moved.status).toBe(SELECTION_STATUS.boundary);
        expect(moved.position).toBeNull();
    });

    test('backward off the start refuses', () => {
        const moved = moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 0, affinity: 'upstream' }, 'backward', null);
        expect(moved.status).toBe(SELECTION_STATUS.boundary);
        expect(moved.position).toBeNull();
    });

    test('the boundary is reported for both directions of an empty document paragraph', () => {
        const empty = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[]}]}]}');
        expect(moveCursor(empty, { container: address(empty, 'p1'), offset: 0, affinity: 'downstream' }, 'forward', null).status).toBe(SELECTION_STATUS.boundary);
        expect(moveCursor(empty, { container: address(empty, 'p1'), offset: 0, affinity: 'upstream' }, 'backward', null).status).toBe(SELECTION_STATUS.boundary);
    });
});

describe('movement across a full document follows the story', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));
    const order = ['p1', 'h1', 'p2', 'p4', 'code1', 'p5', 'p6', 'p8'];

    test('forward movement visits the text-bearing containers in story order', () => {
        const expected = order.map((id) => pathOf({ container: address(snapshot, id), offset: 0, affinity: 'downstream' }));
        const visited: string[] = [];
        let position: DocumentPosition | null = { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' };

        for (let guard = 0; guard < 400; guard += 1) {
            const path = pathOf(position);

            if (visited.length === 0 || visited[visited.length - 1] !== path) {
                visited.push(path);
            }

            const next = moveCursor(snapshot, position as DocumentPosition, 'forward', null);

            if (next.status === SELECTION_STATUS.boundary) {
                break;
            }

            position = next.position;
        }

        expect(visited).toEqual(expected);
    });

    test('the last caret in the story is the end of the last container', () => {
        const last = moveCursor(snapshot, { container: address(snapshot, 'p8'), offset: 0, affinity: 'downstream' }, 'forward', { steps: 7 });
        expect(last.status).toBe(SELECTION_STATUS.ok);
        expect(offsetOf(last.position)).toBe('Grouped'.length);
        const beyond = moveCursor(snapshot, last.position as DocumentPosition, 'forward', null);
        expect(beyond.status).toBe(SELECTION_STATUS.boundary);
    });
});

describe('the step allowance is proved before it is used', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]}]}]}');

    test('a multi-step move lands on the right caret', () => {
        const moved = moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }, 'forward', { steps: 4 });
        expect(moved.status).toBe(SELECTION_STATUS.ok);
        expect(offsetOf(moved.position)).toBe(4);
    });

    test('a step count past the document stops at the boundary', () => {
        const moved = moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }, 'forward', { steps: 99 });
        expect(moved.status).toBe(SELECTION_STATUS.boundary);
    });

    test('zero steps is the identity', () => {
        const moved = moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 3, affinity: 'upstream' }, 'forward', { steps: 0 });
        expect(moved.status).toBe(SELECTION_STATUS.ok);
        expect(offsetOf(moved.position)).toBe(3);
        expect(((moved.position as DocumentPosition).affinity)).toBe('upstream');
    });

    test('a malformed step count is refused', () => {
        for (const steps of [-1, 1.5, Number.NaN, 'two', {}]) {
            expect(moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }, 'forward', { steps: steps as number | null } as MoveOptions).status).toBe(SELECTION_STATUS.invalid);
        }
    });

    test('an unknown option key is refused', () => {
        expect(moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }, 'forward', { steps: 1, line: 'visual' } as MoveOptions).status).toBe(SELECTION_STATUS.invalid);
    });

    test('a visual direction is refused', () => {
        expect(moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }, 'left', null).status).toBe(SELECTION_STATUS.invalid);
    });
});
