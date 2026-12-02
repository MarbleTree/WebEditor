// WE-M1.2-R1 (M12-F06): traversal budgeting for wide and deeply nested documents.
//
// The walk is iterative and cursor-based: a frame keeps a cursor into its own child containers, so
// one child is materialised at a time and the node allowance is charged before the next frame is
// ever built. These tests pin the order that must not change, the budget that must stay
// enforceable, and the allocation that must stay bounded when a small budget meets a wide document.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, walk } from '../src/api';
import { Snapshot } from '../src/snapshot/snapshot';
import { DocumentModel } from '../src/model/kinds';
import { StructuralPath, SnapshotAddress, TraversalNode, WalkOptions, TraversalResult, addressText } from '../src/traversal/types';
import { SnapshotOptions } from '../src/snapshot/types';

function wideDocument(blocks: number): string {
    let body = '';

    for (let index = 0; index < blocks; index += 1) {
        body += (index === 0 ? '' : ',') + '{"id":"b' + index + '","type":"paragraph","content":[{"text":"x"}]}';
    }

    return '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[' + body + ']}]}';
}

function deepDocument(depth: number): string {
    let inner = '{"id":"leaf","type":"paragraph","content":[{"text":"x"}]}';

    for (let level = 0; level < depth; level += 1) {
        inner = '{"id":"g' + level + '","type":"group","blocks":[' + inner + ']}';
    }

    return '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[' + inner + ']}]}';
}

function snapshotOf(text: string): Snapshot {
    const loaded = loadDocument(text, null);

    if (!loaded.accepted || loaded.document === null) {
        throw new Error('the synthesized document must be accepted: ' + loaded.classification + ' ' + loaded.diagnostics.map((finding) => finding.code).join(','));
    }

    const made = createSnapshot(loaded.document, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the synthesized document must build a snapshot: ' + made.diagnostics.map((finding) => finding.code).join(','));
    }

    return made.snapshot;
}

describe('the documented traversal order is unchanged', () => {
    const snapshot = snapshotOf('{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[{"id":"t1","type":"table","columns":[{"width":165},{"width":null}],"rows":[{"id":"r1","cells":[{"id":"c1","blocks":[{"id":"p5","type":"paragraph","content":[{"text":"A"}]}]},{"id":"c2","blocks":[{"id":"p6","type":"paragraph","content":[{"text":"B"}]}]}]}]}]}]}');
    const walked = walk(snapshot, null);

    test('a table reads as columns, then rows, then the blocks inside each cell', () => {
        const texts = walked.nodes.map((node: TraversalNode) => addressText(node.address.path));
        const expected = [
            'sections[0].blocks[0]',
            'sections[0].blocks[0].columns[0]',
            'sections[0].blocks[0].columns[1]',
            'sections[0].blocks[0].rows[0]',
            'sections[0].blocks[0].rows[0].cells[0]',
            'sections[0].blocks[0].rows[0].cells[0].blocks[0]',
            'sections[0].blocks[0].rows[0].cells[0].blocks[0].content[0]',
            'sections[0].blocks[0].rows[0].cells[1]',
            'sections[0].blocks[0].rows[0].cells[1].blocks[0]',
            'sections[0].blocks[0].rows[0].cells[1].blocks[0].content[0]',
        ];

        const start = texts.indexOf(expected[0]);

        expect(start).not.toBe(-1);
        expect(texts.slice(start, start + expected.length)).toStrictEqual(expected);
    });

    test('every node is visited after its own parent', () => {
        const seen = new Map<string, number>();

        for (let index = 0; index < walked.nodes.length; index += 1) {
            seen.set(addressText(walked.nodes[index].address.path), index);
        }

        let violations = 0;

        for (let index = 0; index < walked.nodes.length; index += 1) {
            const parent = walked.nodes[index].parent;

            if (parent === null) {
                continue;
            }

            const at = seen.get(addressText(parent.path));

            if (at === undefined || at >= index) {
                violations += 1;
            }
        }

        expect(violations).toBe(0);
    });

    test('depth increases by one per nesting level', () => {
        let deepest = 0;

        for (const node of walked.nodes) {
            if (node.depth > deepest) {
                deepest = node.depth;
            }
        }

        expect(deepest).toBe(6);
    });
});

describe('a small budget applied to a wide document stays bounded', () => {
    const snapshot = snapshotOf(wideDocument(100000));

    test('the walk stops at the allowance rather than materialising the document', () => {
        const started = process.hrtime.bigint();
        const heapBefore = process.memoryUsage().heapUsed;
        const limited: TraversalResult = walk(snapshot, { maxNodes: 8 });
        const heapGrowth = process.memoryUsage().heapUsed - heapBefore;
        const elapsedMs = Number(process.hrtime.bigint() - started) / 1_000_000;

        expect(limited.nodes.length).toBe(8);
        expect(limited.ok).toBe(false);
        expect(limited.diagnostics.some((finding) => finding.code === 'validation.limit-exceeded')).toBe(true);
        expect(limited.truncated).toBe(false);
        expect(heapGrowth).toBeLessThan(8 * 1024 * 1024);
        expect(elapsedMs).toBeLessThan(200);
    });

    test('the whole document still walks when the allowance permits it', () => {
        const full = walk(snapshot, null);

        expect(full.ok).toBe(true);
        expect(full.nodes.length).toBe(200002);
        expect(full.diagnostics.length).toBe(0);
    });

    test('the allowance of the snapshot clamps a larger request', () => {
        const small = createSnapshot(loadDocument(wideDocument(1), null).document as DocumentModel, { limits: { maxNodes: 6 }, wire: null, maxDiagnostics: 64, revision: null } as SnapshotOptions);

        expect(small.ok).toBe(true);

        const snapshotSmall = small.snapshot as Snapshot;

        expect(snapshotSmall.limits.maxNodes).toBe(6);
        expect(walk(snapshotSmall, { maxNodes: 1000 }).nodes.length).toBe(4);
        expect(walk(snapshotSmall, { maxNodes: 1000 }).ok).toBe(true);
        expect(walk(snapshotSmall, { maxNodes: 3 }).nodes.length).toBe(3);
        expect(walk(snapshotSmall, { maxNodes: 3 }).ok).toBe(false);
    });
});

describe('a deep document is traversed without recursion', () => {
    const snapshot = snapshotOf(deepDocument(48));
    const full = walk(snapshot, null);

    test('the whole chain is visited', () => {
        expect(full.ok).toBe(true);
        expect(full.nodes.length).toBe(52);
    });

    test('the deepest occurrence is the leaf at the expected depth', () => {
        let deepest = 0;

        for (const node of full.nodes) {
            if (node.depth > deepest) {
                deepest = node.depth;
            }
        }

        expect(deepest).toBe(51);
    });

    test('a budget in the middle of the chain stops there', () => {
        const limited = walk(snapshot, { maxNodes: 4 });

        expect(limited.nodes.length).toBe(4);
        expect(limited.ok).toBe(false);
        expect(limited.diagnostics.some((finding) => finding.code === 'validation.limit-exceeded')).toBe(true);
    });

    test('the deepest supported nesting is still traversed', () => {
        const deepest = snapshotOf(deepDocument(60));
        const walked = walk(deepest, null);

        expect(walked.ok).toBe(true);
        expect(walked.nodes.length).toBe(64);
    });
});

describe('a structural path stays a shape when traversal answers', () => {
    const snapshot = snapshotOf('{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}');
    const walked = walk(snapshot, null);
    const path: StructuralPath = [{ container: 'sections', index: 0 }];

    test('a traversal node carries a qualified address, not a bare path', () => {
        const node: TraversalNode = walked.nodes[1];

        expect(node.address.snapshotId).toBe(snapshot.identity);
        expect(node.address.path).toStrictEqual(path);
    });
});
