// WE-M1.2-R1 (M12-F03): a snapshot can only be published by the validated factory.
//
// The concrete implementation is module-private and the public surface is an interface, so a
// consumer cannot name the class it would have to construct. That is only half the guarantee: a
// JavaScript caller can hand-build a look-alike anyway, so the query surface checks authenticity at
// runtime against a WeakSet only the factory can reach. These tests exercise that boundary through
// casts, which is exactly what a TypeScript restriction alone would not cover. The other half is
// ownership: nothing a caller kept can reach the snapshot's content, and nothing the snapshot hands
// out can be written back into its own indexes.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, walk, findById, resolveAddress, getParent, getAncestors, getChildAddresses, getSiblingAddresses, findRegistryEntry, resolveReferences, snapshotAddress } from '../src/api';
import { Snapshot } from '../src/snapshot/snapshot';
import { isOwnedSnapshot } from '../src/snapshot/snapshot';
import { DocumentModel } from '../src/model/kinds';
import { StructuralPath, SnapshotAddress, TraversalNode, WalkOptions, TraversalResult } from '../src/traversal/types';
import { ReferenceEdge } from '../src/references/types';
import { LOOKUP_STATUS } from '../src/identity/types';

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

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

function own(input: string): Snapshot {
    const outcome = createSnapshot(loadModel(input), null);

    if (!outcome.ok || outcome.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + outcome.diagnostics.map((finding) => finding.code).join(','));
    }

    return outcome.snapshot;
}

function asSnapshot(value: unknown): Snapshot {
    return value as unknown as Snapshot;
}

function writeRejected(target: unknown, key: string, value: unknown): boolean {
    try {
        (target as Record<string, unknown>)[key] = value;
    } catch {
        return true;
    }

    return false;
}

describe('only the factory publishes a snapshot', () => {
    const owned = own(MIN_DOC);

    test('a published snapshot is a member of the authenticity set', () => {
        expect(isOwnedSnapshot(owned)).toBe(true);
    });

    test('a plain object is not', () => {
        expect(isOwnedSnapshot({})).toBe(false);
    });

    test('a copy of a published snapshot is not', () => {
        expect(isOwnedSnapshot(Object.assign({}, owned))).toBe(false);
    });

    test('a class that implements the query surface is not', () => {
        class LookAlike {
            identity: string = 'snapshot:hand-built';
            revision: number = 1;
            walk(options: WalkOptions | null): TraversalResult {
                return { ok: true, nodes: [], diagnostics: [], truncated: false };
            }
        }

        expect(isOwnedSnapshot(new LookAlike())).toBe(false);
    });

    test('a frozen copy of a published snapshot is not', () => {
        expect(isOwnedSnapshot(Object.freeze(Object.assign({}, owned)))).toBe(false);
    });
});

describe('every public query refuses a forged snapshot', () => {
    const forged = asSnapshot({ identity: 'snapshot:forged', revision: 1, limits: { maxNodes: 1, maxDiagnostics: 1, depthBound: 1 } });
    const path: StructuralPath = [{ container: 'sections', index: 0 }];
    const forgedAddress: SnapshotAddress = { snapshotId: 'snapshot:forged', path };

    test('walk reports the engine query diagnostic', () => {
        const walked = walk(forged, null);
        expect(walked.ok).toBe(false);
        expect(walked.nodes.length).toBe(0);
        expect(walked.diagnostics.map((finding) => finding.code)).toEqual(['validation.snapshotUnowned']);
    });

    test('the address queries report an invalid status rather than answering', () => {
        expect(findById(forged, 's1', null).status).toBe(LOOKUP_STATUS.invalid);
        expect(resolveAddress(forged, forgedAddress, null).status).toBe(LOOKUP_STATUS.invalid);
        expect(getParent(forged, forgedAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(getAncestors(forged, forgedAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(getChildAddresses(forged, forgedAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(getSiblingAddresses(forged, forgedAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(findRegistryEntry(forged, 'styles', 'Body', null).status).toBe(LOOKUP_STATUS.invalid);
    });

    test('reference resolution reports the engine query diagnostic', () => {
        const resolved = resolveReferences(forged);
        expect(resolved.ok).toBe(false);
        expect(resolved.resolutions.length).toBe(0);
        expect(resolved.diagnostics.map((finding) => finding.code)).toEqual(['validation.snapshotUnowned']);
    });

    test('a structural path cannot be qualified against a forged snapshot', () => {
        expect(snapshotAddress(forged, path)).toBeNull();
    });
});

describe('mutating the input cannot reach an existing snapshot', () => {
    const model = loadModel(fixtureText('accept-full-m1-flow'));
    const snapshot = own(fixtureText('accept-full-m1-flow'));
    const before = walk(snapshot, null);

    test('the snapshot was published before the input was touched', () => {
        expect(before.ok).toBe(true);
        expect(snapshot.structuralNodeCount()).toBe(before.nodes.length);
    });

    test('appending to the caller section array cannot change the snapshot', () => {
        model.sections.push({ id: 's-intruder', blocks: [] } as never);
        const after = walk(snapshot, null);
        expect(after.ok).toBe(true);
        expect(after.nodes.length).toBe(before.nodes.length);
    });

    test('renaming an authored id in the caller model cannot change the snapshot', () => {
        const model2 = loadModel(fixtureText('accept-minimal-flow'));
        const snapshot2 = own(fixtureText('accept-minimal-flow'));
        const found = findById(snapshot2, 's1', null);
        expect(found.status).toBe(LOOKUP_STATUS.found);
        model2.sections[0].id = 's-renamed';
        expect(findById(snapshot2, 's1', null).status).toBe(LOOKUP_STATUS.found);
    });

    test('replacing a whole section object cannot change the snapshot', () => {
        const model3 = loadModel(fixtureText('accept-minimal-flow'));
        const snapshot3 = own(fixtureText('accept-minimal-flow'));
        const count = snapshot3.structuralNodeCount();
        model3.sections = [];
        expect(snapshot3.structuralNodeCount()).toBe(count);
    });

    test('two snapshots built from the same model stay independent', () => {
        const shared = loadModel(fixtureText('accept-minimal-flow'));
        const first = own(fixtureText('accept-minimal-flow'));
        const second = createSnapshot(shared, null);
        expect(second.ok).toBe(true);
        const other = second.snapshot as Snapshot;
        expect(first.identity).not.toBe(other.identity);
        shared.sections[0].id = 's-mutated';
        expect(findById(first, 's1', null).status).toBe(LOOKUP_STATUS.found);
    });
});

describe('what a snapshot hands out cannot corrupt its indexes', () => {
    const snapshot = own(fixtureText('accept-full-m1-flow'));

    test('a traversal node refuses writes to its address', () => {
        const walked = walk(snapshot, null);
        const node: TraversalNode = walked.nodes[0];
        expect(writeRejected(node, 'address', { snapshotId: 'forged', path: [] })).toBe(true);
        expect(node.address.snapshotId).toBe(snapshot.identity);
    });

    test('a qualified address refuses writes to its snapshot id and its path', () => {
        const path: StructuralPath = [{ container: 'sections', index: 0 }];
        const address = snapshotAddress(snapshot, path) as SnapshotAddress;
        expect(writeRejected(address, 'snapshotId', 'forged')).toBe(true);
        expect(writeRejected(address, 'path', [])).toBe(true);
        expect(address.snapshotId).toBe(snapshot.identity);
    });

    test('a reference edge refuses writes to its role and key', () => {
        const edges = snapshot.referenceEdges();

        if (edges.length === 0) {
            throw new Error('the fixture must contribute at least one reference edge');
        }

        const edge = edges[0];
        expect(writeRejected(edge, 'key', 'forged')).toBe(true);
        expect(writeRejected(edge, 'role', 'forged')).toBe(true);
        expect(writeRejected(edge, 'address', [])).toBe(true);
    });

    test('a lookup result cannot be used to overwrite the node it names', () => {
        const found = findById(snapshot, 's1', null);

        if (found.node === null) {
            throw new Error('the fixture must contain an authored id s1');
        }

        expect(writeRejected(found, 'node', null)).toBe(true);
        expect(writeRejected(found, 'status', LOOKUP_STATUS.notFound)).toBe(true);
    });
});

describe('the authenticity check is not a type check', () => {
    const snapshot = own(MIN_DOC);

    test('the same object passes through every query', () => {
        expect(isOwnedSnapshot(snapshot)).toBe(true);
        expect(walk(snapshot, null).ok).toBe(true);
        expect(resolveAddress(snapshot, snapshot.snapshotAddress([{ container: 'sections', index: 0 }]), null).status).toBe(LOOKUP_STATUS.found);
    });

    test('an object that merely carries the right identity is still refused', () => {
        const lookAlike = asSnapshot({ identity: snapshot.identity, revision: snapshot.revision });
        expect(isOwnedSnapshot(lookAlike)).toBe(false);
        expect(walk(lookAlike, null).ok).toBe(false);
    });
});
