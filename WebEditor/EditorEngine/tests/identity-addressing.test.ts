// WE-M1.2 (work package D): authored content ids and structural addresses.
//
// Four kinds of identity are kept apart: an authored content id belongs to the document, a
// structural address names one occurrence inside one snapshot, a registry key is meaningful only
// inside its registry, and the snapshot's own identity belongs to the editor. Nothing here mints,
// renumbers or replaces an authored id, and nothing here persists an address into DJSON.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, walk, findById, resolveAddress, getChildAddresses, getSiblingAddresses, snapshotAddress } from '../src/api';
import { LOOKUP_STATUS } from '../src/identity/types';
import { NODE_KINDS, ID_BEARING_KINDS, addressText, StructuralPath, SnapshotAddress } from '../src/traversal/types';
import { Snapshot } from '../src/snapshot/snapshot';
import { DocumentModel } from '../src/model/kinds';

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[]}]}]}';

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

function fieldsOf(value: unknown): Record<string, unknown> {
    return value as unknown as Record<string, unknown>;
}

function asModel(value: unknown): DocumentModel {
    return value as unknown as DocumentModel;
}

// WE-M1.2-R1: a structural path only becomes queryable once a snapshot qualifies it. The helper
// exists so the tests can say "this path, in this snapshot" without repeating the ownership check.
function qualified(snapshot: Snapshot, path: StructuralPath): SnapshotAddress {
    const address = snapshotAddress(snapshot, path);

    if (address === null) {
        throw new Error('a snapshot always qualifies its own structural paths');
    }

    return address;
}

describe('WE-M1.2 content identity', () => {
    test('every authored id resolves to the occurrence that authored it', () => {
        const source = fixtureText('accept-full-m1-flow');
        const outcome = createSnapshot(loadModel(source), null);

        expect(outcome.ok).toBe(true);

        const snapshot = outcome.snapshot;

        if (snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const traversal = walk(snapshot, null);
        const ids = traversal.nodes.filter((node) => node.contentId.length > 0).map((node) => node.contentId);

        expect(ids.length).toBe(new Set(ids).size);
        expect(ids.length > 0).toBe(true);

        for (const id of ids) {
            // The id is the authored one: it appears in the source exactly as it was written.
            expect(source.includes('"' + id + '"')).toBe(true);

            const found = findById(snapshot, id, null);

            expect(found.status).toBe(LOOKUP_STATUS.found);

            const foundNode = found.node;
            const foundAddress = found.address;

            if (foundNode === null || foundAddress === null) {
                throw new Error('an authored id must resolve to its occurrence');
            }

            expect(foundNode.contentId).toBe(id);
            expect(resolveAddress(snapshot, foundAddress, null).status).toBe(LOOKUP_STATUS.found);
        }

        // Indexing cannot mint or rewrite persistent ids: the canonical output still carries them.
        const canonical = snapshot.canonicalText().text;

        for (const id of ids) {
            expect(canonical.includes('"' + id + '"')).toBe(true);
        }
    });

    test('a missing id is reported as not found, not invented', () => {
        const snapshot = createSnapshot(loadModel(fixtureText('accept-minimal-flow')), null);

        if (snapshot.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        expect(findById(snapshot.snapshot, 'no-such-id', null).status).toBe(LOOKUP_STATUS.notFound);
        expect(findById(snapshot.snapshot, 's1', null).status).toBe(LOOKUP_STATUS.found);
        expect(findById(snapshot.snapshot, '', null).status).toBe(LOOKUP_STATUS.invalid);
    });

    test('a duplicated authored id is refused with the existing code', () => {
        const model = loadModel(MIN_DOC);
        const sections = fieldsOf(model).sections as unknown as unknown[];
        const blocks = fieldsOf(sections[0]).blocks as unknown as unknown[];

        blocks.push(blocks[0]);

        const refused = createSnapshot(asModel(model), null);

        expect(refused.ok).toBe(false);
        expect(refused.snapshot).toBe(null);
        expect(refused.diagnostics.some((finding) => finding.code === 'validation.duplicateId')).toBe(true);
    });

    test('a malformed authored id is refused with the existing code', () => {
        const model = loadModel(MIN_DOC);
        const sections = fieldsOf(model).sections as unknown as unknown[];

        fieldsOf(sections[0]).id = 'bad id!';

        const refused = createSnapshot(asModel(model), null);

        expect(refused.ok).toBe(false);
        expect(refused.snapshot).toBe(null);
        expect(refused.diagnostics.some((finding) => finding.code === 'validation.idMalformed')).toBe(true);
    });

    test('structures that author no id are not given one', () => {
        const outcome = createSnapshot(loadModel(fixtureText('accept-paragraph-runs-marks')), null);

        if (outcome.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const traversal = walk(outcome.snapshot, null);

        for (const node of traversal.nodes) {
            if (ID_BEARING_KINDS.indexOf(node.kind) < 0) {
                expect(node.contentId).toBe('');
            }
        }

        const inlines = traversal.nodes.filter((node) => node.kind === 'inline');

        expect(inlines.length).toBe(8);
        expect(inlines.every((node) => node.contentId === '')).toBe(true);
        expect(findById(outcome.snapshot, 'bm1', null).status).toBe(LOOKUP_STATUS.notFound);
    });
});

describe('WE-M1.2 structural addressing', () => {
    test('an address generated by the snapshot resolves back to the same occurrence', () => {
        const snapshot = createSnapshot(loadModel(fixtureText('accept-full-m1-flow')), null);

        if (snapshot.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const owned = snapshot.snapshot;
        const children = getChildAddresses(owned, qualified(owned, []));

        expect(children.status).toBe('found');
        expect(children.addresses.length).toBe(2);

        for (const address of children.addresses) {
            const resolved = resolveAddress(owned, address, null);

            expect(resolved.status).toBe(LOOKUP_STATUS.found);

            const resolvedNode = resolved.node;
            const resolvedAddress = resolved.address;

            if (resolvedNode === null || resolvedAddress === null) {
                throw new Error('a generated child address must resolve');
            }

            expect(resolvedNode.kind).toBe('section');
            expect(resolvedAddress.snapshotId).toBe(address.snapshotId);
            expect(addressText(resolvedAddress.path)).toBe(addressText(address.path));
        }

        const deep = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 2 }, { container: 'items', index: 0 }, { container: 'blocks', index: 0 }];
        const resolved = resolveAddress(owned, qualified(owned, deep), null);

        expect(resolved.status).toBe(LOOKUP_STATUS.found);

        const deepNode = resolved.node;

        if (deepNode === null) {
            throw new Error('the deep address must resolve');
        }

        expect(deepNode.kind).toBe('block');
        expect(deepNode.contentId).toBe('p2');
        expect(deepNode.depth).toBe(4);
    });

    test('a malformed address is refused as invalid', () => {
        const snapshot = createSnapshot(loadModel(fixtureText('accept-full-m1-flow')), null);

        if (snapshot.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const owned = snapshot.snapshot;

        // A container this kind cannot hold.
        expect(resolveAddress(owned, qualified(owned, [{ container: 'items', index: 0 }]), null).status).toBe(LOOKUP_STATUS.invalid);
        expect(resolveAddress(owned, qualified(owned, [{ container: 'sections', index: 0 }, { container: 'items', index: 0 }]), null).status).toBe(LOOKUP_STATUS.invalid);

        // An index that is not a whole number.
        expect(resolveAddress(owned, qualified(owned, [{ container: 'sections', index: -1 }]), null).status).toBe(LOOKUP_STATUS.invalid);
        expect(resolveAddress(owned, qualified(owned, [{ container: 'sections', index: 1.5 }]), null).status).toBe(LOOKUP_STATUS.invalid);

        // A path deeper than the snapshot's own bound.
        const endless: { container: string; index: number }[] = [];

        for (let step = 0; step < 400; step += 1) {
            endless.push({ container: 'blocks', index: 0 });
        }

        expect(resolveAddress(owned, qualified(owned, endless), null).status).toBe(LOOKUP_STATUS.invalid);
    });

    test('a well-formed address for absent content is not found', () => {
        const snapshot = createSnapshot(loadModel(fixtureText('accept-minimal-flow')), null);

        if (snapshot.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        expect(resolveAddress(snapshot.snapshot, qualified(snapshot.snapshot, [{ container: 'sections', index: 9 }]), null).status).toBe(LOOKUP_STATUS.notFound);
        expect(resolveAddress(snapshot.snapshot, qualified(snapshot.snapshot, [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }]), null).status).toBe(LOOKUP_STATUS.notFound);
    });

    test('sibling and child ordering follows the authored collection order', () => {
        const snapshot = createSnapshot(loadModel(fixtureText('accept-table-columns-spans')), null);

        if (snapshot.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const owned = snapshot.snapshot;
        const table = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];
        const children = getChildAddresses(owned, qualified(owned, table));

        expect(children.status).toBe('found');

        const order = children.addresses.map((address) => addressText(address.path));

        expect(order).toEqual([
            'sections[0].blocks[0].columns[0]',
            'sections[0].blocks[0].columns[1]',
            'sections[0].blocks[0].columns[2]',
            'sections[0].blocks[0].rows[0]',
            'sections[0].blocks[0].rows[1]',
        ]);

        const row1 = 'sections[0].blocks[0].rows[1]';
        const siblings = getSiblingAddresses(owned, qualified(owned, [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }, { container: 'rows', index: 1 }, { container: 'cells', index: 1 }]));

        expect(siblings.status).toBe('found');
        expect(siblings.addresses.length).toBe(3);
        expect(siblings.addresses.map((address) => addressText(address.path))).toEqual([row1 + '.cells[0]', row1 + '.cells[1]', row1 + '.cells[2]']);
    });

    test('structural addresses never appear in canonical output', () => {
        const model = loadModel(fixtureText('accept-full-m1-flow'));
        const snapshot = createSnapshot(model, null);

        if (snapshot.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const canonical = snapshot.snapshot.canonicalText().text;

        expect(canonical.includes('sections[')).toBe(false);
        expect(canonical.includes('"container"')).toBe(false);
        expect(canonical.includes('"childIndex"')).toBe(false);
    });
});
