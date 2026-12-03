// WE-M1.3 (WE-M1.3.2, AD-02): what a position resolves to, and what it round-trips through.
//
// A position resolves against the canonical snapshot, never against state stored beside it: the
// owning block, the inline occurrence, the run-relative offset, the adjacent content and the
// formatting context are all derived on demand. At an ambiguous formatting boundary affinity picks
// the side, and a structural address alone never identifies a text offset.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, snapshotAddress, createPosition, resolvePosition, normalizePosition, comparePositions, moveCursor } from '../src/api';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { StructuralPath, SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, DocumentPosition, PositionContext } from '../src/selection/types';
import { PositionOptions } from '../src/api';

const RUNS_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"Hello"},{"text":"bold","marks":["bold","italic"]},{"text":"!"}]},{"id":"code1","type":"code","content":[{"text":"one"},{"text":"two"}]},{"id":"atom","type":"paragraph","content":[{"text":"ab"},{"type":"tab"},{"text":"cd"}]},{"id":"empty","type":"paragraph","content":[]}]}]}';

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

function context(resolved: { context: PositionContext | null }): PositionContext {
    if (resolved.context === null) {
        throw new Error('a resolved position must carry its context');
    }

    return resolved.context;
}

describe('a position resolves against the snapshot that owns it', () => {
    const snapshot = own(RUNS_DOC);

    test('the owning block and its story position come back', () => {
        const resolved = resolvePosition(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' });
        expect(resolved.status).toBe(SELECTION_STATUS.ok);
        expect(context(resolved).container.blockType).toBe('paragraph');
        expect(context(resolved).container.storyIndex).toBe(0);
        expect(context(resolved).container.logicalLength).toBe(10);
        expect(context(resolved).container.ancestors.length).toBe(2);
    });

    test('the inline occurrence and the run-relative offset come back', () => {
        const resolved = resolvePosition(snapshot, { container: address(snapshot, 'p1'), offset: 7, affinity: 'downstream' });
        const inline = context(resolved).inline;
        expect(inline === null).toBe(false);
        expect((inline as unknown as Record<string, unknown>).type).toBe('text');
        expect((inline as unknown as Record<string, unknown>).startOffset).toBe(5);
        expect((inline as unknown as Record<string, unknown>).index).toBe(1);
        expect(context(resolved).runRelativeOffset).toBe(2);
    });

    test('the formatting context is the marks of the attached run', () => {
        const resolved = resolvePosition(snapshot, { container: address(snapshot, 'p1'), offset: 7, affinity: 'downstream' });
        const marks = context(resolved).marks;
        expect(marks.length).toBe(2);
        expect((marks[0] as unknown as Record<string, unknown>).type).toBe('bold');
        expect((marks[1] as unknown as Record<string, unknown>).type).toBe('italic');
    });

    test('a run with no marks carries an empty context rather than an inherited one', () => {
        const resolved = resolvePosition(snapshot, { container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream' });
        expect(context(resolved).marks.length).toBe(0);
    });
});

describe('affinity resolves an ambiguous formatting boundary', () => {
    const snapshot = own(RUNS_DOC);
    const boundary = address(snapshot, 'p1');

    test('the same offset attaches to either side', () => {
        const downstream = resolvePosition(snapshot, { container: boundary, offset: 5, affinity: 'downstream' });
        const upstream = resolvePosition(snapshot, { container: boundary, offset: 5, affinity: 'upstream' });
        expect(downstream.status).toBe(SELECTION_STATUS.ok);
        expect(upstream.status).toBe(SELECTION_STATUS.ok);
        expect((context(downstream).inline as unknown as Record<string, unknown>).startOffset).toBe(5);
        expect((context(upstream).inline as unknown as Record<string, unknown>).startOffset).toBe(0);
        expect(context(downstream).marks.length).toBe(2);
        expect(context(upstream).marks.length).toBe(0);
    });

    test('both sides name the same logical boundary', () => {
        const comparison = comparePositions(snapshot, { container: boundary, offset: 5, affinity: 'downstream' }, { container: boundary, offset: 5, affinity: 'upstream' });
        expect(comparison.status).toBe(SELECTION_STATUS.ok);
        expect(comparison.order).toBe(0);
        expect(comparison.logicalEqual).toBe(true);
        expect(comparison.exactEqual).toBe(false);
    });

    test('the adjacent content is reported on both sides whatever affinity chose', () => {
        const resolved = resolvePosition(snapshot, { container: boundary, offset: 5, affinity: 'downstream' });
        expect(context(resolved).before === null).toBe(false);
        expect(context(resolved).after === null).toBe(false);
        expect(((context(resolved).before as unknown as Record<string, unknown>).startOffset as number)).toBe(0);
        expect(((context(resolved).after as unknown as Record<string, unknown>).startOffset as number)).toBe(5);
    });
});

describe('a position round-trips through container, occurrence and run offset', () => {
    const snapshot = own(RUNS_DOC);

    for (const id of ['p1', 'code1', 'atom']) {
        const container = address(snapshot, id);

        test('every caret offset in ' + id + ' round-trips', () => {
            const length = resolvePosition(snapshot, { container, offset: 0, affinity: 'downstream' });
            const total = context(length).container.logicalLength as number;

            for (let offset = 0; offset <= total; offset += 1) {
                for (const affinity of ['upstream', 'downstream']) {
                    const resolved = resolvePosition(snapshot, { container, offset, affinity });
                    expect(resolved.status).toBe(SELECTION_STATUS.ok);
                    const inline = context(resolved).inline;

                    if (inline === null) {
                        continue;
                    }

                    const rebuilt = createPosition(snapshot, {
                        container,
                        offset: ((inline as unknown as Record<string, unknown>).startOffset as number) + context(resolved).runRelativeOffset,
                        affinity,
                    } as PositionOptions);
                    expect(rebuilt.status).toBe(SELECTION_STATUS.ok);
                    const comparison = comparePositions(snapshot, { container, offset, affinity }, rebuilt.position as DocumentPosition);
                    expect(comparison.logicalEqual).toBe(true);
                    expect(comparison.exactEqual).toBe(true);
                }
            }
        });
    }

    test('a structural address alone does not identify a text offset', () => {
        const container = address(snapshot, 'p1');
        const first = resolvePosition(snapshot, { container, offset: 1, affinity: 'downstream' });
        const second = resolvePosition(snapshot, { container, offset: 6, affinity: 'downstream' });
        expect(context(first).container.address === context(second).container.address).toBe(true);
        expect((context(first).inline as unknown as Record<string, unknown>).index).not.toBe((context(second).inline as unknown as Record<string, unknown>).index);
    });
});

describe('an atomic occurrence has a before and an after boundary only', () => {
    const snapshot = own(RUNS_DOC);
    const container = address(snapshot, 'atom');

    test('the tab contributes exactly one logical unit', () => {
        expect(context(resolvePosition(snapshot, { container, offset: 0, affinity: 'downstream' })).container.logicalLength).toBe(5);
    });

    test('the boundary before it attaches to the tab, the boundary after attaches to the text', () => {
        const before = resolvePosition(snapshot, { container, offset: 2, affinity: 'downstream' });
        const after = resolvePosition(snapshot, { container, offset: 3, affinity: 'upstream' });
        expect((before.context as PositionContext).inline === null).toBe(false);
        expect(((before.context as PositionContext).inline as unknown as Record<string, unknown>).atomic).toBe(true);
        expect(((after.context as PositionContext).inline as unknown as Record<string, unknown>).atomic).toBe(true);
        expect((before.context as PositionContext).runRelativeOffset).toBe(0);
        expect((after.context as PositionContext).runRelativeOffset).toBe(1);
    });

    test('there is no interior position inside it', () => {
        const inside = resolvePosition(snapshot, { container, offset: 2, affinity: 'downstream' });
        expect((inside.context as PositionContext).caret).toBe(true);
        expect((inside.context as PositionContext).grapheme).toBeNull();
    });
});

describe('logical validity is separated from caret validity', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"a\\uD83D\\uDC4C\\uD83C\\uDFFFB"}]}]}]}');

    test('an interior grapheme offset is a valid logical position', () => {
        const created = createPosition(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' });
        expect(created.status).toBe(SELECTION_STATUS.ok);
    });

    test('and it is reported as not a caret', () => {
        const resolved = resolvePosition(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' });
        expect((resolved.context as PositionContext).caret).toBe(false);
        expect((resolved.context as PositionContext).grapheme === null).toBe(false);
        expect(((resolved.context as PositionContext).grapheme as unknown as Record<string, unknown>).startOffset).toBe(1);
        expect(((resolved.context as PositionContext).grapheme as unknown as Record<string, unknown>).endOffset).toBe(3);
    });

    test('normalizing it snaps in the requested direction', () => {
        const up = normalizePosition(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' }, { direction: 'upstream' });
        const down = normalizePosition(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' }, { direction: 'downstream' });
        expect(up.status).toBe(SELECTION_STATUS.ok);
        expect(down.status).toBe(SELECTION_STATUS.ok);
        expect((up.position as DocumentPosition).offset).toBe(1);
        expect((down.position as DocumentPosition).offset).toBe(3);
        expect(up.alreadyCaret).toBe(false);
    });

    test('a caret position is reported unchanged', () => {
        const already = normalizePosition(snapshot, { container: address(snapshot, 'p1'), offset: 3, affinity: 'downstream' }, null);
        expect(already.status).toBe(SELECTION_STATUS.ok);
        expect(already.alreadyCaret).toBe(true);
        expect((already.position as DocumentPosition).offset).toBe(3);
    });

    test('creation never normalizes silently', () => {
        expect(created(snapshot)).toBe(2);
    });
});

function created(snapshot: Snapshot): number {
    const outcome = createPosition(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' });
    return (outcome.position as DocumentPosition).offset;
}

describe('a cursor refuses to start from a non-caret position', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"a\\uD83D\\uDC4C\\uD83C\\uDFFFB"}]}]}]}');

    test('the refusal names the normalization that would fix it', () => {
        const moved = moveCursor(snapshot, { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' }, 'forward', null);
        expect(moved.status).toBe(SELECTION_STATUS.refused);
        expect(moved.diagnostics.some((finding) => finding.code === 'selection.cursorNotCaret')).toBe(true);
    });
});
