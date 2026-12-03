// WE-M1.3 (WE-M1.3.4, AD-06, AD-07): selections, ordered ranges and story spans.
//
// The anchor and focus are kept exactly as supplied and the ordered range is derived separately, so
// direction and extent stay independent. Content is returned as ordered story spans: every fragment
// keeps its own source address and logical boundaries, and the document is never flattened into one
// global offset space. Nothing here produces a modified document, clipboard markup, or a mutation.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, findById, createSelection, getSelectionRange, collapseSelection, selectRange } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, SELECTION_DIRECTION, COLLAPSE_TARGET, DocumentPosition, DocumentSelection, SelectionFragment, BoundaryRecord, OccurrenceSpan } from '../src/selection/types';
import { SelectRangeOptions } from '../src/api';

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

function pathText(container: SnapshotAddress): string {
    return container.path.map((step) => step.container + ':' + step.index).join('/');
}

function selectionRecord(record: unknown): DocumentSelection {
    return record as unknown as DocumentSelection;
}

function selection(anchor: SnapshotAddress, focus: SnapshotAddress, anchorOffset: number, focusOffset: number): DocumentSelection {
    return {
        anchor: { container: anchor, offset: anchorOffset, affinity: 'downstream' },
        focus: { container: focus, offset: focusOffset, affinity: 'upstream' },
    };
}

describe('direction is derived without rewriting the endpoints', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]}]}]}');
    const container = address(snapshot, 'p1');

    test('a forward selection keeps its anchor first', () => {
        const made = createSelection(snapshot, { container, offset: 1, affinity: 'downstream' }, { container, offset: 5, affinity: 'upstream' });
        expect(made.status).toBe(SELECTION_STATUS.ok);
        expect(made.direction).toBe(SELECTION_DIRECTION.forward);
        expect(((made.selection as DocumentSelection).anchor as DocumentPosition).offset).toBe(1);
        expect(((made.selection as DocumentSelection).focus as DocumentPosition).offset).toBe(5);
    });

    test('a backward selection keeps its anchor first too', () => {
        const made = createSelection(snapshot, { container, offset: 5, affinity: 'upstream' }, { container, offset: 1, affinity: 'downstream' });
        expect(made.status).toBe(SELECTION_STATUS.ok);
        expect(made.direction).toBe(SELECTION_DIRECTION.backward);
        expect(((made.selection as DocumentSelection).anchor as DocumentPosition).offset).toBe(5);
        const range = getSelectionRange(snapshot, made.selection as DocumentSelection);
        expect(range.status).toBe(SELECTION_STATUS.ok);
        expect((range.start as DocumentPosition).offset).toBe(1);
        expect((range.end as DocumentPosition).offset).toBe(5);
    });

    test('the ordered range keeps direction and extent apart', () => {
        const forward = getSelectionRange(snapshot, selection(container, container, 1, 5));
        const backward = getSelectionRange(snapshot, selection(container, container, 5, 1));
        expect((forward.start as DocumentPosition).offset).toBe((backward.start as DocumentPosition).offset);
        expect((forward.end as DocumentPosition).offset).toBe((backward.end as DocumentPosition).offset);
        expect(forward.direction).not.toBe(backward.direction);
    });
});

describe('a selection is logically collapsed when the endpoints share a boundary', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":["bold"]}]}]}]}');
    const container = address(snapshot, 'p1');

    test('different affinities at the same offset collapse', () => {
        const made = createSelection(snapshot, { container, offset: 2, affinity: 'upstream' }, { container, offset: 2, affinity: 'downstream' });
        expect(made.status).toBe(SELECTION_STATUS.ok);
        expect(made.collapsed).toBe(true);
        expect(made.direction).toBe(SELECTION_DIRECTION.collapsed);
    });

    test('the affinities survive the collapse', () => {
        const range = getSelectionRange(snapshot, { anchor: { container, offset: 2, affinity: 'upstream' }, focus: { container, offset: 2, affinity: 'downstream' } });
        expect(range.status).toBe(SELECTION_STATUS.ok);
        expect(range.collapsed).toBe(true);
        expect((range.start as DocumentPosition).affinity).toBe('upstream');
        expect((range.end as DocumentPosition).affinity).toBe('downstream');
    });

    test('an empty selection across two containers is not collapsed', () => {
        const two = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"}]},{"id":"p2","type":"paragraph","content":[{"text":"cd"}]}]}]}');
        const made = createSelection(two, { container: address(two, 'p1'), offset: 2, affinity: 'downstream' }, { container: address(two, 'p2'), offset: 0, affinity: 'upstream' });
        expect(made.status).toBe(SELECTION_STATUS.ok);
        expect(made.collapsed).toBe(false);
        const content = selectRange(two, made.selection as DocumentSelection, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(2);
        expect(((content.fragments[0] as SelectionFragment).empty)).toBe(true);
        expect(((content.fragments[1] as SelectionFragment).empty)).toBe(true);
    });
});

describe('every collapse target is explicit', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]}]}]}');
    const container = address(snapshot, 'p1');
    const backward: DocumentSelection = {
        anchor: { container, offset: 5, affinity: 'upstream' },
        focus: { container, offset: 1, affinity: 'downstream' },
    };

    test('collapse to anchor keeps the anchor offset and affinity', () => {
        const collapsed = collapseSelection(snapshot, backward, COLLAPSE_TARGET.anchor, null);
        expect(collapsed.status).toBe(SELECTION_STATUS.ok);
        expect((collapsed.position as DocumentPosition).offset).toBe(5);
        expect((collapsed.position as DocumentPosition).affinity).toBe('upstream');
    });

    test('collapse to focus keeps the focus', () => {
        const collapsed = collapseSelection(snapshot, backward, COLLAPSE_TARGET.focus, null);
        expect(collapsed.status).toBe(SELECTION_STATUS.ok);
        expect((collapsed.position as DocumentPosition).offset).toBe(1);
        expect((collapsed.position as DocumentPosition).affinity).toBe('downstream');
    });

    test('collapse to the ordered start takes the earlier endpoint', () => {
        const collapsed = collapseSelection(snapshot, backward, COLLAPSE_TARGET.orderedStart, null);
        expect(collapsed.status).toBe(SELECTION_STATUS.ok);
        expect((collapsed.position as DocumentPosition).offset).toBe(1);
        expect((collapsed.position as DocumentPosition).affinity).toBe('downstream');
    });

    test('collapse to the ordered end takes the later endpoint', () => {
        const collapsed = collapseSelection(snapshot, backward, COLLAPSE_TARGET.orderedEnd, null);
        expect(collapsed.status).toBe(SELECTION_STATUS.ok);
        expect((collapsed.position as DocumentPosition).offset).toBe(5);
        expect((collapsed.position as DocumentPosition).affinity).toBe('upstream');
    });

    test('an affinity override is explicit and only changes affinity', () => {
        const collapsed = collapseSelection(snapshot, backward, COLLAPSE_TARGET.anchor, { affinity: 'downstream' });
        expect(collapsed.status).toBe(SELECTION_STATUS.ok);
        expect((collapsed.position as DocumentPosition).offset).toBe(5);
        expect((collapsed.position as DocumentPosition).affinity).toBe('downstream');
    });

    test('an unknown target or override is refused', () => {
        expect(collapseSelection(snapshot, backward, 'middle', null).status).toBe(SELECTION_STATUS.invalid);
        expect(collapseSelection(snapshot, backward, COLLAPSE_TARGET.anchor, { affinity: 'middle' }).status).toBe(SELECTION_STATUS.invalid);
    });
});

describe('selection content is ordered story spans', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"Hello"},{"text":"bold","marks":["bold"]},{"text":"!"}]},{"id":"gap","type":"paragraph","content":[]},{"id":"hr","type":"horizontalRule"},{"id":"p2","type":"paragraph","content":[{"text":"One"}]}]}]}');

    test('a cross-run range clips the runs it only partly covers', () => {
        const content = selectRange(snapshot, selection(address(snapshot, 'p1'), address(snapshot, 'p1'), 2, 8), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(1);
        const fragment = content.fragments[0] as SelectionFragment;
        expect(fragment.startOffset).toBe(2);
        expect(fragment.endOffset).toBe(8);
        expect(fragment.spans.length).toBe(2);
        expect(((fragment.spans[0] as OccurrenceSpan).partial)).toBe(true);
        expect(((fragment.spans[0] as OccurrenceSpan).textStart)).toBe(2);
        expect(((fragment.spans[1] as OccurrenceSpan).partial)).toBe(true);
        expect(((fragment.spans[1] as OccurrenceSpan).textEnd)).toBe(3);
    });

    test('a cross-block range yields one fragment per text-bearing container in story order', () => {
        const content = selectRange(snapshot, selection(address(snapshot, 'p1'), address(snapshot, 'p2'), 3, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(3);
        const storyIndexes = content.fragments.map((fragment) => (fragment as SelectionFragment).storyIndex);
        expect(storyIndexes).toEqual([0, 1, 2]);
        expect(((content.fragments[0] as SelectionFragment).first)).toBe(true);
        expect(((content.fragments[2] as SelectionFragment).last)).toBe(true);
        expect(((content.fragments[1] as SelectionFragment).empty)).toBe(true);
    });

    test('non-text-bearing occurrences are reported as boundaries, not fragments', () => {
        const content = selectRange(snapshot, selection(address(snapshot, 'p1'), address(snapshot, 'p2'), 3, 2), null);
        expect(content.boundaries.length).toBe(1);
        const boundary = content.boundaries[0] as BoundaryRecord;
        expect(boundary.blockType).toBe('horizontalRule');
        expect(boundary.category).toBe('atomic');
        expect(pathText(boundary.address)).not.toBe(pathText(address(snapshot, 'p1')));
    });

    test('the fragment keeps its own source address and structural context', () => {
        const content = selectRange(snapshot, selection(address(snapshot, 'p1'), address(snapshot, 'p2'), 3, 2), null);
        const addresses = content.fragments.map((fragment) => pathText((fragment as SelectionFragment).address));
        expect(new Set(addresses).size).toBe(3);
        expect(content.fragments.every((fragment) => ((fragment as SelectionFragment).ancestors.length === ((fragment as SelectionFragment).address.path.length)))).toBe(true);
    });
});

describe('nested and cross-structure ranges keep their boundaries', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));

    test('a range from the first paragraph into a list item crosses the list container', () => {
        const content = selectRange(snapshot, selection(address(snapshot, 'p1'), address(snapshot, 'p2'), 2, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        const paths = content.fragments.map((fragment) => pathText((fragment as SelectionFragment).address));
        expect(paths).toEqual(['sections:0/blocks:0', 'sections:0/blocks:1', 'sections:0/blocks:2/items:0/blocks:0']);
        const boundaries = content.boundaries.map((boundary) => (boundary as BoundaryRecord).blockType);
        expect(boundaries).toEqual(['list']);
    });

    test('a range across table cells keeps each cell as the fragment context', () => {
        const content = selectRange(snapshot, selection(address(snapshot, 'p5'), address(snapshot, 'p6'), 1, 1), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(2);
        const firstAncestors = (content.fragments[0] as SelectionFragment).ancestors.map((step) => pathText(step as SnapshotAddress));
        const secondAncestors = (content.fragments[1] as SelectionFragment).ancestors.map((step) => pathText(step as SnapshotAddress));
        expect(firstAncestors.length).toBe(5);
        expect(secondAncestors.length).toBe(5);
        expect(firstAncestors[4]).not.toBe(secondAncestors[4]);
    });

    test('a range across sections keeps the section boundary in the context', () => {
        const two = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"}]}]},{"id":"s2","blocks":[{"id":"p2","type":"paragraph","content":[{"text":"cd"}]}]}]}');
        const content = selectRange(two, selection(address(two, 'p1'), address(two, 'p2'), 2, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(2);
        const sections = content.fragments.map((fragment) => ((fragment as SelectionFragment).ancestors[1].path[0].index));
        expect(sections).toEqual([0, 1]);
    });

    test('an empty section adds no synthetic paragraph', () => {
        const snapshotFull = own(fixtureText('accept-full-m1-flow'));
        const content = selectRange(snapshotFull, selection(address(snapshotFull, 'p1'), address(snapshotFull, 'p8'), 0, 7), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        const paths = content.fragments.map((fragment) => pathText((fragment as SelectionFragment).address));
        expect(paths.length).toBe(8);
        expect(paths).toEqual(['sections:0/blocks:0', 'sections:0/blocks:1', 'sections:0/blocks:2/items:0/blocks:0', 'sections:0/blocks:3/blocks:0', 'sections:0/blocks:4', 'sections:0/blocks:5/rows:0/cells:0/blocks:0', 'sections:0/blocks:5/rows:0/cells:1/blocks:0', 'sections:0/blocks:9/blocks:0']);
    });
});

describe('opaque content stays opaque', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"opaque","kind":"equation","description":"x^2"},{"text":"cd"}]},{"id":"ob","type":"opaque","kind":"field"},{"id":"p2","type":"paragraph","content":[{"text":"ef"}]}]}]}');

    test('an opaque inline is one unit with no interior position', () => {
        const content = selectRange(snapshot, selection(address(snapshot, 'p1'), address(snapshot, 'p1'), 0, 5), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        const spans = (content.fragments[0] as SelectionFragment).spans;
        expect(spans.length).toBe(3);
        const opaque = spans[1] as unknown as unknown as Record<string, unknown>;
        expect(opaque.type).toBe('opaque');
        expect(opaque.textStart).toBe(0);
        expect(opaque.textEnd).toBe(0);
    });

    test('an opaque block is a boundary and gains no text position', () => {
        const content = selectRange(snapshot, selection(address(snapshot, 'p1'), address(snapshot, 'p2'), 5, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(2);
        expect(content.boundaries.length).toBe(1);
        expect(((content.boundaries[0] as BoundaryRecord).category)).toBe('opaque');
        expect(createSelection(snapshot, { container: address(snapshot, 'ob'), offset: 0, affinity: 'downstream' }, { container: address(snapshot, 'p2'), offset: 0, affinity: 'downstream' }).status).toBe(SELECTION_STATUS.refused);
    });
});

describe('endpoints that do not belong here are refused', () => {
    const first = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"}]}]}]}');
    const second = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"}]}]}]}');

    test('a foreign endpoint refuses with the mismatch status', () => {
        const foreign: DocumentSelection = {
            anchor: { container: address(second, 'p1'), offset: 0, affinity: 'downstream' },
            focus: { container: address(first, 'p1'), offset: 1, affinity: 'downstream' },
        };
        const made = createSelection(first, foreign.anchor, foreign.focus);
        expect(made.status).toBe(SELECTION_STATUS.mismatch);
        expect(selectRange(first, foreign, null).status).toBe(SELECTION_STATUS.mismatch);
        expect(getSelectionRange(first, foreign).status).toBe(SELECTION_STATUS.mismatch);
    });

    test('an endpoint past its own container is invalid', () => {
        const made = createSelection(first, { container: address(first, 'p1'), offset: 9, affinity: 'downstream' }, { container: address(first, 'p1'), offset: 1, affinity: 'downstream' });
        expect(made.status).toBe(SELECTION_STATUS.invalid);
    });

    test('a non-text-bearing endpoint is refused', () => {
        const two = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"hr","type":"horizontalRule"},{"id":"p1","type":"paragraph","content":[{"text":"ab"}]}]}]}');
        const made = createSelection(two, { container: address(two, 'hr'), offset: 0, affinity: 'downstream' }, { container: address(two, 'p1'), offset: 1, affinity: 'downstream' });
        expect(made.status).toBe(SELECTION_STATUS.refused);
    });

    test('a malformed selection is refused by every query', () => {
        expect(getSelectionRange(first, selectionRecord(null)).status).toBe(SELECTION_STATUS.invalid);
        expect(collapseSelection(first, selectionRecord(undefined), COLLAPSE_TARGET.anchor, null).status).toBe(SELECTION_STATUS.invalid);
        expect(selectRange(first, selectionRecord({ anchor: {}, focus: {} }), null).status).toBe(SELECTION_STATUS.invalid);
    });
});

describe('the fragment allowance is proved before enumeration', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));
    const whole = selection(address(snapshot, 'p1'), address(snapshot, 'p8'), 0, 7);

    test('an allowance that fits answers in full', () => {
        const content = selectRange(snapshot, whole, { maxFragments: 8 });
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(8);
        expect(content.truncated).toBe(false);
    });

    test('an allowance that does not fit refuses rather than answering partially', () => {
        const content = selectRange(snapshot, whole, { maxFragments: 3 });
        expect(content.status).toBe(SELECTION_STATUS.refused);
        expect(content.truncated).toBe(true);
        expect(content.fragments.length).toBe(0);
        expect(content.diagnostics.some((finding) => finding.code === 'selection.budgetExceeded')).toBe(true);
    });

    test('a malformed allowance is refused', () => {
        for (const maxFragments of [0, -1, 1.5, Number.NaN, 'two']) {
            expect(selectRange(snapshot, whole, { maxFragments: maxFragments as number | null } as SelectRangeOptions).status).toBe(SELECTION_STATUS.invalid);
        }
    });
});
