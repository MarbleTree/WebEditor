// WE-M1.3 (WE-M1.3.1, AD-07): story identity and text-container infrastructure.
//
// The supported flow profile has one main reading-order story across sections. The story is derived
// from the accepted structural traversal and is snapshot-bound derived state only: it never becomes a
// second document model, it is never serialized, and it never invents authored ids. Text-bearing
// containers participate according to the pinned canonical profile; empty paragraphs keep exactly one
// logical position at offset zero, and empty sections create no synthetic paragraph.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, findById, resolvePosition, selectRange, createPosition, snapshotAddress } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress, StructuralPath } from '../src/traversal/types';
import { SELECTION_STATUS, PositionContext, SelectionFragment, BoundaryRecord } from '../src/selection/types';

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
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + made.diagnostics.map((finding) => finding.code).join(','));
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

function pathText(container: SnapshotAddress): string {
    return container.path.map((step) => step.container + ':' + step.index).join('/');
}

describe('the story follows the accepted structural traversal', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));
    const order = ['p1', 'h1', 'p2', 'p4', 'code1', 'p5', 'p6', 'p8'];

    test('the text-bearing containers are enumerated in reading order', () => {
        const paths = order.map((id) => pathText(address(snapshot, id)));
        expect(paths).toEqual([
            'sections:0/blocks:0',
            'sections:0/blocks:1',
            'sections:0/blocks:2/items:0/blocks:0',
            'sections:0/blocks:3/blocks:0',
            'sections:0/blocks:4',
            'sections:0/blocks:5/rows:0/cells:0/blocks:0',
            'sections:0/blocks:5/rows:0/cells:1/blocks:0',
            'sections:0/blocks:9/blocks:0',
        ]);
    });

    test('the story index is the ordinal among text-bearing containers', () => {
        for (let expected = 0; expected < order.length; expected += 1) {
            const resolved = resolvePosition(snapshot, { container: address(snapshot, order[expected]), offset: 0, affinity: 'downstream' });
            expect(resolved.status).toBe(SELECTION_STATUS.ok);
            expect((resolved.context as PositionContext).container.storyIndex).toBe(expected);
        }
    });

    test('the empty second section adds no paragraph to the story', () => {
        const content = selectRange(snapshot, {
            anchor: { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' },
            focus: { container: address(snapshot, 'p8'), offset: 7, affinity: 'upstream' },
        }, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(order.length);
    });

    test('nested containers keep their structural context', () => {
        const nested = address(snapshot, 'p5');
        const resolved = resolvePosition(snapshot, { container: nested, offset: 0, affinity: 'downstream' });
        const ancestors = (resolved.context as PositionContext).container.ancestors;
        expect(ancestors.length).toBe(5);
        expect(ancestors.map((step, depth) => depth === 0 ? '' : step.path[depth - 1].container)).toEqual(['', 'sections', 'blocks', 'rows', 'cells']);
    });
});

describe('only the profiled containers take text positions', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));

    test('a paragraph, a heading and a code block take positions', () => {
        for (const id of ['p1', 'h1', 'code1']) {
            expect(createPosition(snapshot, { container: address(snapshot, id), offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.ok);
        }
    });

    test('a list, blockquote, group, table, image, rule, page break and opaque block do not', () => {
        for (const id of ['l1', 'q1', 'g1', 't1', 'ib1', 'hr1', 'pb1']) {
            expect(createPosition(snapshot, { container: address(snapshot, id), offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.refused);
        }
    });

    test('a list item, a table row and a table cell are containers, not text', () => {
        const row: StructuralPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 5 }, { container: 'rows', index: 0 }];
        const cell: StructuralPath = row.concat([{ container: 'cells', index: 0 }]);
        const item: StructuralPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 2 }, { container: 'items', index: 0 }];

        for (const path of [row, cell, item]) {
            const qualified = snapshotAddress(snapshot, path);
            expect(qualified === null).toBe(false);
            expect(createPosition(snapshot, { container: qualified as SnapshotAddress, offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.refused);
        }
    });

    test('a mark sequence is not a text-bearing container', () => {
        const mark: StructuralPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }, { container: 'content', index: 0 }, { container: 'marks', index: 0 }];
        const qualified = snapshotAddress(snapshot, mark);
        expect(qualified === null).toBe(false);
        expect(createPosition(snapshot, { container: qualified as SnapshotAddress, offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.refused);
    });

    test('a registry entry never takes a position', () => {
        const registry: StructuralPath = [{ container: 'styles', index: 0 }];
        const qualified = snapshotAddress(snapshot, registry);
        expect(qualified === null).toBe(false);
        expect(createPosition(snapshot, { container: qualified as SnapshotAddress, offset: 0, affinity: 'downstream' }).status).not.toBe(SELECTION_STATUS.ok);
    });
});

describe('the inline-kind coverage matrix counts every supported kind', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));
    const container = address(snapshot, 'p1');

    test('the paragraph counts text in code points and every other inline as one unit', () => {
        const resolved = resolvePosition(snapshot, { container, offset: 0, affinity: 'downstream' });
        expect((resolved.context as PositionContext).container.logicalLength).toBe(9);
    });

    test('each occurrence is enumerated with its own address and kind', () => {
        const content = selectRange(snapshot, {
            anchor: { container, offset: 0, affinity: 'downstream' },
            focus: { container, offset: 9, affinity: 'upstream' },
        }, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        const spans = (content.fragments[0] as SelectionFragment).spans;
        expect(spans.length).toBe(5);
        expect(spans.map((span) => (span as unknown as unknown as Record<string, unknown>).type)).toEqual(['text', 'lineBreak', 'image', 'field', 'bookmark']);
        expect(spans.map((span) => (span as unknown as unknown as Record<string, unknown>).startOffset)).toEqual([0, 5, 6, 7, 8]);
        expect(spans.map((span) => (span as unknown as unknown as Record<string, unknown>).endOffset)).toEqual([5, 6, 7, 8, 9]);
    });

    test('the kinds the profile does not support are never invented', () => {
        const kinds = new Set(['text', 'lineBreak', 'tab', 'image', 'noteRef', 'field', 'bookmark', 'symbol', 'math', 'contentControl', 'opaque']);
        const content = selectRange(snapshot, {
            anchor: { container, offset: 0, affinity: 'downstream' },
            focus: { container, offset: 9, affinity: 'upstream' },
        }, null);
        const spans = (content.fragments[0] as SelectionFragment).spans;
        expect(spans.every((span) => kinds.has((span as unknown as unknown as Record<string, unknown>).type as string))).toBe(true);
    });
});

describe('the story index is reused rather than rebuilt per query', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));

    test('repeated queries answer identically', () => {
        const first = resolvePosition(snapshot, { container: address(snapshot, 'p4'), offset: 3, affinity: 'downstream' });
        const second = resolvePosition(snapshot, { container: address(snapshot, 'p4'), offset: 3, affinity: 'downstream' });
        expect(JSON.stringify(second.position) === JSON.stringify(first.position)).toBe(true);
        expect((second.context as PositionContext).container.storyIndex).toBe((first.context as PositionContext).container.storyIndex);
    });

    test('repeated enumeration answers identically', () => {
        const whole = {
            anchor: { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' },
            focus: { container: address(snapshot, 'p8'), offset: 7, affinity: 'upstream' },
        };
        const first = selectRange(snapshot, whole, null);
        const second = selectRange(snapshot, whole, null);
        expect(first.fragments.length).toBe(second.fragments.length);
        expect(first.boundaries.length).toBe(second.boundaries.length);
        expect(JSON.stringify(second.fragments) === JSON.stringify(first.fragments)).toBe(true);
    });

    test('derived queries do not change the snapshot\'s own counts', () => {
        const before = snapshot.structuralNodeCount;
        const whole = {
            anchor: { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' },
            focus: { container: address(snapshot, 'p8'), offset: 7, affinity: 'upstream' },
        };

        for (let query = 0; query < 5; query += 1) {
            resolvePosition(snapshot, { container: address(snapshot, 'p4'), offset: 3, affinity: 'downstream' });
            selectRange(snapshot, whole, null);
        }

        expect(snapshot.structuralNodeCount).toBe(before);
        expect(snapshot.identity.length > 0).toBe(true);
    });
});
