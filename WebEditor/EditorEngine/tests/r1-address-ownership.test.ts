// WE-M1.2-R1 (M12-F04): a structural path is a shape; a snapshot-qualified address is a location.
//
// Every public query that consumes an address checks that the address belongs to the snapshot being
// asked, so an address minted by snapshot A never resolves against snapshot B - even when both were
// built from byte-identical documents. Ownership is never inferred from revision numbers, matching
// content, or path shape. A raw structural path handed to an address query is refused as invalid
// rather than being silently qualified, and the caller's own arrays are never mutated on the way in.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, walk, findById, resolveAddress, getParent, getAncestors, getChildAddresses, getSiblingAddresses, snapshotAddress } from '../src/api';
import { Snapshot } from '../src/snapshot/snapshot';
import { DocumentModel } from '../src/model/kinds';
import { StructuralPath, SnapshotAddress } from '../src/traversal/types';
import { LOOKUP_STATUS, LookupResult } from '../src/identity/types';
import { AddressList } from '../src/traversal/address';
import { addressText } from '../src/traversal/types';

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

function own(name: string): Snapshot {
    const outcome = createSnapshot(loadDocument(fixtureText(name), null).document as DocumentModel, null);

    if (!outcome.ok || outcome.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + outcome.diagnostics.map((finding) => finding.code).join(','));
    }

    return outcome.snapshot;
}

function writeRejected(target: unknown, key: string, value: unknown): boolean {
    try {
        (target as Record<string, unknown>)[key] = value;
    } catch {
        return true;
    }

    return false;
}

describe('an address minted by one snapshot never resolves against another', () => {
    const first = own('accept-full-m1-flow');
    const second = own('accept-full-m1-flow');

    test('the two snapshots are distinct despite identical content', () => {
        expect(first.identity).not.toBe(second.identity);
        expect(first.revision).toBe(second.revision);
    });

    const walked = walk(first, null);
    const address: SnapshotAddress = walked.nodes[1].address;

    test('the address belongs to the snapshot that produced it', () => {
        expect(address.snapshotId).toBe(first.identity);
        expect(resolveAddress(first, address, null).status).toBe(LOOKUP_STATUS.found);
    });

    test('direct resolution against the other snapshot is a mismatch', () => {
        const outcome: LookupResult = resolveAddress(second, address, null);
        expect(outcome.status).toBe(LOOKUP_STATUS.mismatch);
        expect(outcome.node).toBeNull();
        expect(outcome.address).toBeNull();
    });

    test('parent and ancestor queries enforce the same rule', () => {
        expect(getParent(second, address).status).toBe(LOOKUP_STATUS.mismatch);
        expect(getAncestors(second, address).status).toBe(LOOKUP_STATUS.mismatch);
    });

    test('child and sibling queries enforce the same rule', () => {
        expect(getChildAddresses(second, address).status).toBe(LOOKUP_STATUS.mismatch);
        expect(getSiblingAddresses(second, address).status).toBe(LOOKUP_STATUS.mismatch);
    });

    test('the same path shape resolves once the other snapshot qualifies it', () => {
        const qualified = snapshotAddress(second, address.path);
        expect(qualified === null).toBe(false);
        expect(resolveAddress(second, qualified as SnapshotAddress, null).status).not.toBe(LOOKUP_STATUS.mismatch);
    });
});

describe('a raw structural path never acquires snapshot semantics silently', () => {
    const snapshot = own('accept-full-m1-flow');
    const path: StructuralPath = [{ container: 'sections', index: 0 }];

    test('the bare path is refused as invalid by every address query', () => {
        expect(resolveAddress(snapshot, path as unknown as SnapshotAddress, null).status).toBe(LOOKUP_STATUS.invalid);
        expect(getParent(snapshot, path as unknown as SnapshotAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(getAncestors(snapshot, path as unknown as SnapshotAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(getChildAddresses(snapshot, path as unknown as SnapshotAddress).status).toBe(LOOKUP_STATUS.invalid);
        expect(getSiblingAddresses(snapshot, path as unknown as SnapshotAddress).status).toBe(LOOKUP_STATUS.invalid);
    });

    test('an object that merely carries a path is refused too', () => {
        const lookAlike = { path } as unknown as SnapshotAddress;
        expect(resolveAddress(snapshot, lookAlike, null).status).toBe(LOOKUP_STATUS.invalid);
    });

    test('qualifying the path makes it resolve', () => {
        const qualified = snapshotAddress(snapshot, path);
        expect(qualified === null).toBe(false);
        expect(resolveAddress(snapshot, qualified as SnapshotAddress, null).status).toBe(LOOKUP_STATUS.found);
    });

    test('the caller array is not mutated by qualification', () => {
        const original = path[0].container;
        const index = path[0].index;
        const qualified = snapshotAddress(snapshot, path);
        expect(qualified === null).toBe(false);
        expect(path.length).toBe(1);
        expect(path[0].container).toBe(original);
        expect(path[0].index).toBe(index);
        expect(writeRejected((qualified as SnapshotAddress).path, 'length', 0)).toBe(true);
    });
});

describe('query results carry the snapshot that produced them', () => {
    const snapshot = own('accept-full-m1-flow');
    const walked = walk(snapshot, null);

    test('every traversal node is qualified by this snapshot', () => {
        expect(walked.nodes.every((node) => node.address.snapshotId === snapshot.identity)).toBe(true);
    });

    test('child addresses are qualified by this snapshot', () => {
        const parentAddress = walked.nodes[0].address;
        const children: AddressList = getChildAddresses(snapshot, parentAddress);

        if (children.addresses.length === 0) {
            throw new Error('the root occurrence must have at least one child');
        }

        expect(children.status).toBe(LOOKUP_STATUS.found);
        expect(children.addresses.every((entry) => entry.snapshotId === snapshot.identity)).toBe(true);
    });

    test('a resolved node address is qualified by this snapshot', () => {
        const found = findById(snapshot, 's1', null);
        expect(found.status).toBe(LOOKUP_STATUS.found);
        expect(found.address === null).toBe(false);
        expect((found.address as SnapshotAddress).snapshotId).toBe(snapshot.identity);
    });
});

describe('the minimal document behaves the same way', () => {
    const first = createSnapshot(loadDocument(MIN_DOC, null).document as DocumentModel, null);
    const second = createSnapshot(loadDocument(MIN_DOC, null).document as DocumentModel, null);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const a = first.snapshot as Snapshot;
    const b = second.snapshot as Snapshot;

    test('identical minimal documents still produce distinct snapshots', () => {
        expect(a.identity).not.toBe(b.identity);
    });

    const address = a.snapshotAddress([{ container: 'sections', index: 0 }]);

    test('the qualified address resolves only against its own snapshot', () => {
        expect(resolveAddress(a, address, null).status).toBe(LOOKUP_STATUS.found);
        expect(resolveAddress(b, address, null).status).toBe(LOOKUP_STATUS.mismatch);
    });

    test('a qualified address refuses writes', () => {
        expect(writeRejected(address, 'snapshotId', b.identity)).toBe(true);
        expect(writeRejected(address, 'path', [])).toBe(true);
    });
});

describe('address text is a structural concern, not an ownership concern', () => {
    const snapshot = own('accept-minimal-flow');
    const walked = walk(snapshot, null);
    const address = walked.nodes[0].address;

    test('two snapshots render the same path text for the same shape', () => {
        const other = own('accept-minimal-flow');
        const otherWalked = walk(other, null);
        expect(addressText(address.path)).toBe(addressText(otherWalked.nodes[0].address.path));
    });

    test('but the addresses are still not interchangeable', () => {
        const other = own('accept-minimal-flow');
        expect(resolveAddress(other, address, null).status).toBe(LOOKUP_STATUS.mismatch);
    });
});
