// WE-M1.2 (work package C): deterministic traversal of the canonical model.
//
// The order is documented in CHILD_CONTAINERS: a node is visited before its children, a node's
// children are visited container by container in that documented order, and each collection keeps
// its authored order. Registry entries are deliberately absent from the walk - they are reached
// through the typed registry surface - and a reference a node names is a relationship, not a child.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, walk, getChildAddresses, getSiblingAddresses, getParent, getAncestors, snapshotAddress } from '../src/api';
import { NODE_KINDS, CONTAINER_CHILD, addressText, TraversalNode } from '../src/traversal/types';
import { Snapshot } from '../src/snapshot/snapshot';
import { DocumentModel } from '../src/model/kinds';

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

function loadModel(input: string): DocumentModel {
    const outcome = loadDocument(input, null);

    if (outcome.document === null) {
        throw new Error('the authored document must load: ' + outcome.classification);
    }

    return outcome.document;
}

// Every test below needs the published snapshot itself, so the refusal is reported here once.
function snapshotOf(name: string): Snapshot {
    const outcome = createSnapshot(loadModel(fixtureText(name)), null);

    if (!outcome.ok || outcome.snapshot === null) {
        throw new Error('the fixture must produce a snapshot: ' + name);
    }

    return outcome.snapshot;
}

// The observable shape of a walk: one entry per occurrence, in the order the walk produced them.
function walkShape(name: string): { kinds: string[]; addresses: string[]; ids: string[]; nodes: TraversalNode[] } {
    const snapshot = createSnapshot(loadModel(fixtureText(name)), null);

    if (!snapshot.ok || snapshot.snapshot === null) {
        throw new Error('the fixture must produce a snapshot: ' + name);
    }

    const traversal = walk(snapshot.snapshot, null);

    if (!traversal.ok) {
        throw new Error('the walk must succeed: ' + name);
    }

    return {
        kinds: traversal.nodes.map((node) => node.kind),
        addresses: traversal.nodes.map((node) => addressText(node.address.path)),
        ids: traversal.nodes.filter((node) => node.contentId.length > 0).map((node) => node.contentId),
        nodes: traversal.nodes,
    };
}

describe('WE-M1.2 deterministic traversal', () => {
    test('repeated walks of one snapshot are identical', () => {
        const snapshot = snapshotOf('accept-full-m1-flow');
        const first = walk(snapshot, null);
        const second = walk(snapshot, null);

        expect(first.ok).toBe(true);
        expect(second.ok).toBe(true);
        expect(JSON.stringify(first.nodes)).toBe(JSON.stringify(second.nodes));

        const limited = walk(snapshot, { maxNodes: 4 });

        expect(limited.ok).toBe(false);
        expect(limited.nodes.length).toBe(4);
        expect(limited.diagnostics[0].code).toBe('validation.limit-exceeded');
    });

    test('the document root is visited first and each occurrence once', () => {
        const shape = walkShape('accept-full-m1-flow');

        expect(shape.kinds[0]).toBe('document');
        expect(shape.addresses[0]).toBe('document');
        expect(shape.nodes[0].parent).toBe(null);
        expect(new Set(shape.addresses).size).toBe(shape.addresses.length);
    });

    test('every kind the supported profile can hold is visited', () => {
        const shape = walkShape('accept-full-m1-flow');

        for (const kind of NODE_KINDS) {
            expect(shape.kinds.indexOf(kind) >= 0).toBe(true);
        }

        expect(shape.kinds.every((kind) => NODE_KINDS.indexOf(kind) >= 0)).toBe(true);
    });

    test('multiple sections are visited in authored order', () => {
        const shape = walkShape('accept-full-m1-flow');
        const sections = shape.addresses.filter((text) => text.startsWith('sections[') && text.indexOf('.') < 0);

        expect(sections).toEqual(['sections[0]', 'sections[1]']);

        const sectionIds = shape.nodes.filter((node) => node.kind === 'section').map((node) => node.contentId);

        expect(sectionIds).toEqual(['s1', 's2']);
    });

    test('a nested list visits its items and the blocks inside them in document order', () => {
        const shape = walkShape('accept-nested-lists-numbering');

        // The inner list is a block inside the first item, so it is visited before the next item.
        expect(shape.ids).toEqual(['s1', 'l1', 'li1', 'p1', 'l2', 'li2', 'p2', 'li2b', 'p3']);

        const nested = shape.addresses.indexOf('sections[0].blocks[0].items[0].blocks[1]');

        expect(nested >= 0).toBe(true);
        expect(shape.kinds[nested]).toBe('block');
        expect(shape.addresses.indexOf('sections[0].blocks[0].items[1]') > nested).toBe(true);
    });

    test('a table reads as columns, then rows, then the blocks inside each cell', () => {
        const shape = walkShape('accept-table-columns-spans');
        const columns = shape.nodes.filter((node) => node.kind === 'table-column').map((node) => addressText(node.address.path));
        const rows = shape.nodes.filter((node) => node.kind === 'table-row').map((node) => addressText(node.address.path));
        const cells = shape.nodes.filter((node) => node.kind === 'table-cell').map((node) => addressText(node.address.path));

        expect(columns.length).toBe(3);
        expect(rows.length).toBe(2);
        expect(cells.length).toBe(4);
        expect(columns).toEqual(['sections[0].blocks[0].columns[0]', 'sections[0].blocks[0].columns[1]', 'sections[0].blocks[0].columns[2]']);
        expect(shape.addresses.indexOf(columns[2]) < shape.addresses.indexOf(rows[0])).toBe(true);
        expect(shape.addresses.indexOf(cells[0]) > shape.addresses.indexOf(rows[0])).toBe(true);
        expect(shape.addresses.indexOf('sections[0].blocks[0].rows[0].cells[0].blocks[0]') > shape.addresses.indexOf(cells[0])).toBe(true);
    });

    test('inline content and marks are visited in authored order under their block', () => {
        const shape = walkShape('accept-paragraph-runs-marks');
        const inlines = shape.nodes.filter((node) => node.kind === 'inline');
        const marks = shape.nodes.filter((node) => node.kind === 'mark');

        expect(inlines.length > 0).toBe(true);
        expect(marks.length > 0).toBe(true);

        // childIndex restarts at zero for every block, so the authored order is asserted per parent.
        const parents = new Map<string, number[]>();

        for (const node of inlines) {
            const parent = node.parent;

            if (parent === null) {
                throw new Error('an inline occurrence always has a parent address');
            }

            const key = addressText(parent.path);
            const seen = parents.get(key);

            parents.set(key, seen === undefined ? [node.childIndex] : seen.concat([node.childIndex]));
        }

        expect(parents.size > 1).toBe(true);

        for (const seen of parents.values()) {
            let previous = -1;

            for (const childIndex of seen) {
                expect(childIndex > previous).toBe(true);
                previous = childIndex;
            }
        }

        for (const node of marks) {
            expect(addressText(node.address.path).includes('.marks[')).toBe(true);

            const parent = node.parent;

            if (parent === null) {
                throw new Error('a mark occurrence always has a parent address');
            }

            expect(parent.path.length).toBe(node.address.path.length - 1);
        }
    });

    test('empty containers contribute no occurrences', () => {
        const shape = walkShape('accept-empty-collections');

        expect(shape.addresses).toEqual([
            'document',
            'sections[0]',
            'sections[0].blocks[0]',
            'sections[1]',
        ]);
        expect(shape.ids).toEqual(['s1', 'p1', 's2']);
    });

    test('unknown content is preserved but never descended as document structure', () => {
        const shape = walkShape('accept-unknown-data');

        expect(shape.kinds.every((kind) => NODE_KINDS.indexOf(kind) >= 0)).toBe(true);

        for (const address of shape.addresses) {
            expect(address.includes('vendor')).toBe(false);
        }

        expect(shape.addresses).toEqual([
            'document',
            'sections[0]',
            'sections[0].blocks[0]',
            'sections[0].blocks[0].content[0]',
            'sections[0].blocks[0].content[1]',
            'sections[0].blocks[0].content[1].marks[0]',
        ]);
    });

    test('parent and ancestor relationships agree with the address path', () => {
        const snapshot = snapshotOf('accept-full-m1-flow');
        const traversal = walk(snapshot, null);

        for (const node of traversal.nodes) {
            expect(node.depth).toBe(node.address.path.length);

            if (node.address.path.length === 0) {
                expect(node.parent).toBe(null);

                continue;
            }

            const expected = node.address.path.slice(0, node.address.path.length - 1);
            const ownParent = node.parent;

            if (ownParent === null) {
                throw new Error('every non-root occurrence has a parent address');
            }

            expect(JSON.stringify(ownParent.path)).toBe(JSON.stringify(expected));
            expect(ownParent.snapshotId).toBe(node.address.snapshotId);

            const parent = getParent(snapshot, node.address);

            expect(parent.status).toBe('found');

            const parentAddress = parent.address;

            if (parentAddress === null) {
                throw new Error('every non-root occurrence has a resolvable parent');
            }

            expect(addressText(parentAddress.path)).toBe(addressText(expected));

            const ancestors = getAncestors(snapshot, node.address);

            expect(ancestors.status).toBe('found');
            expect(ancestors.ancestors.length).toBe(node.address.path.length);
            expect(ancestors.ancestors[0].path.length).toBe(0);
        }
    });

    test('child and sibling lookup follows the documented container order', () => {
        const snapshot = snapshotOf('accept-table-columns-spans');
        const table = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];
        const tableAddress = snapshotAddress(snapshot, table);

        if (tableAddress === null) {
            throw new Error('a snapshot always qualifies its own structural paths');
        }

        const children = getChildAddresses(snapshot, tableAddress);

        expect(children.status).toBe('found');
        expect(children.addresses.length).toBe(5);
        expect(children.addresses[0].snapshotId).toBe(snapshot.identity);
        expect(addressText(children.addresses[0].path)).toBe('sections[0].blocks[0].columns[0]');
        expect(addressText(children.addresses[4].path)).toBe('sections[0].blocks[0].rows[1]');

        const siblings = getSiblingAddresses(snapshot, tableAddress);

        expect(siblings.status).toBe('found');
        expect(siblings.addresses.length).toBe(1);
    });

    test('reference edges are never followed as structural children', () => {
        const shape = walkShape('accept-full-m1-flow');
        const containers = new Set<string>();

        for (const node of shape.nodes) {
            for (const step of node.address.path) {
                containers.add(step.container);
            }
        }

        // Every step indexes a structural collection. styles, numbering, numberingInstances and
        // resources are registries, and no step ever names one.
        for (const container of containers) {
            expect(Object.keys(CONTAINER_CHILD).indexOf(container) >= 0).toBe(true);
        }

        expect(shape.kinds.every((kind) => NODE_KINDS.indexOf(kind) >= 0)).toBe(true);
    });
});
