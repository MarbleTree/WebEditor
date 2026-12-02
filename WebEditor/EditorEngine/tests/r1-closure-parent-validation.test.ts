// WE-M1.2-R1 (CP-03): parent address validation.
//
// Taking the parent of an address is only meaningful once the whole source address has been proved
// against the snapshot. Before the closure patch, getParent and getSiblingAddresses dropped the last
// step first and resolved only the remainder, so an occurrence that does not exist, a container this
// kind cannot hold, or an index past the end of a real collection still answered with the parent's
// collection. These tests pin the corrected rule: direct resolution, parent, ancestor, child and
// sibling queries all report the same status for the same source address, and the documented answer
// for the document root stays "no enclosing occurrence".
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, walk, resolveAddress, getParent, getAncestors, getChildAddresses, getSiblingAddresses, snapshotAddress } from '../src/api';
import { Snapshot } from '../src/snapshot/snapshot';
import { DocumentModel } from '../src/model/kinds';
import { AddressStep, StructuralPath, SnapshotAddress } from '../src/traversal/types';
import { LOOKUP_STATUS } from '../src/identity/types';
import { addressText } from '../src/traversal/types';

const DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[{"id":"b1","type":"paragraph","content":[{"text":"x"}]}]}]}';

function own(): Snapshot {
    const loaded = loadDocument(DOC, null);

    if (!loaded.accepted || loaded.document === null) {
        throw new Error('the document must load: ' + loaded.classification);
    }

    const built = createSnapshot(loaded.document, null);

    if (!built.ok || built.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + built.diagnostics.map((finding) => finding.code).join(','));
    }

    return built.snapshot;
}

const snapshot = own();
const other = own();

function qualify(steps: AddressStep[]): SnapshotAddress {
    const qualified = snapshotAddress(snapshot, steps);

    if (qualified === null) {
        throw new Error('the snapshot must qualify its own path');
    }

    return qualified as unknown as SnapshotAddress;
}

function statusFor(address: SnapshotAddress): string[] {
    return [
        resolveAddress(snapshot, address, null).status,
        getParent(snapshot, address).status,
        getAncestors(snapshot, address).status,
        getChildAddresses(snapshot, address).status,
        getSiblingAddresses(snapshot, address).status,
    ];
}

describe('a nonexistent occurrence refuses every query about it', () => {
    const missing = qualify([{ container: 'sections', index: 0 }, { container: 'blocks', index: 99 }]);

    test('direct resolution reports not-found', () => {
        expect(resolveAddress(snapshot, missing, null).status).toBe(LOOKUP_STATUS.notFound);
    });

    test('the parent query no longer answers with the existing parent', () => {
        expect(getParent(snapshot, missing).status).toBe(LOOKUP_STATUS.notFound);
    });

    test('ancestor, child and sibling queries agree', () => {
        expect(getAncestors(snapshot, missing).status).toBe(LOOKUP_STATUS.notFound);
        expect(getChildAddresses(snapshot, missing).status).toBe(LOOKUP_STATUS.notFound);
        expect(getSiblingAddresses(snapshot, missing).status).toBe(LOOKUP_STATUS.notFound);
    });

    test('the same shape one level up does resolve', () => {
        const parent = qualify([{ container: 'sections', index: 0 }]);
        expect(resolveAddress(snapshot, parent, null).status).toBe(LOOKUP_STATUS.found);
        expect(getParent(snapshot, parent).status).toBe(LOOKUP_STATUS.found);
    });
});

describe('an invalid container name refuses every query about it', () => {
    const malformed = qualify([{ container: 'sections', index: 0 }, { container: 'nonsense', index: 0 }]);

    test('every query reports invalid', () => {
        expect(statusFor(malformed)).toStrictEqual([
            LOOKUP_STATUS.invalid,
            LOOKUP_STATUS.invalid,
            LOOKUP_STATUS.invalid,
            LOOKUP_STATUS.invalid,
            LOOKUP_STATUS.invalid,
        ]);
    });

    test('a non-integral index is refused the same way', () => {
        const fractional = qualify([{ container: 'sections', index: 0 }, { container: 'blocks', index: 1.5 }]);
        expect(statusFor(fractional)).toStrictEqual([
            LOOKUP_STATUS.invalid,
            LOOKUP_STATUS.invalid,
            LOOKUP_STATUS.invalid,
            LOOKUP_STATUS.invalid,
            LOOKUP_STATUS.invalid,
        ]);
    });
});

describe('the document root keeps its documented answer', () => {
    const root = qualify([]);

    test('the root has no enclosing occurrence', () => {
        expect(resolveAddress(snapshot, root, null).status).toBe(LOOKUP_STATUS.found);
        expect(getParent(snapshot, root).status).toBe(LOOKUP_STATUS.notFound);
    });

    test('the root has no ancestors and no siblings but does have children', () => {
        expect(getAncestors(snapshot, root).status).toBe(LOOKUP_STATUS.found);
        expect(getAncestors(snapshot, root).ancestors.length).toBe(0);
        expect(getSiblingAddresses(snapshot, root).status).toBe(LOOKUP_STATUS.found);
        expect(getSiblingAddresses(snapshot, root).addresses.length).toBe(0);
        expect(getChildAddresses(snapshot, root).addresses.length).toBeGreaterThan(0);
    });
});

describe('a valid occurrence answers consistently across the family', () => {
    const nested = qualify([{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }]);

    test('every query resolves it', () => {
        expect(statusFor(nested)).toStrictEqual([
            LOOKUP_STATUS.found,
            LOOKUP_STATUS.found,
            LOOKUP_STATUS.found,
            LOOKUP_STATUS.found,
            LOOKUP_STATUS.found,
        ]);
    });

    test('the parent is the enclosing section of this snapshot', () => {
        const parent = getParent(snapshot, nested);
        expect(parent.node === null).toBe(false);
        expect(addressText(((parent.address as unknown as SnapshotAddress).path as unknown as StructuralPath))).toBe('sections[0]');
        expect((parent.address as unknown as SnapshotAddress).snapshotId).toBe(snapshot.identity);
    });

    test('the ancestors are the enclosing locations outermost first', () => {
        const ancestors = getAncestors(snapshot, nested);
        expect(ancestors.ancestors.length).toBe(2);
        expect(addressText(ancestors.ancestors[0].path)).toBe('document');
        expect(addressText(ancestors.ancestors[1].path)).toBe('sections[0]');
    });
});

describe('ownership is still checked before validation', () => {
    const foreign = qualify([{ container: 'sections', index: 0 }, { container: 'blocks', index: 99 }]);
    const foreignAddress = (other.snapshotAddress([{ container: 'sections', index: 0 }, { container: 'blocks', index: 99 }]) as unknown as SnapshotAddress);

    test('a foreign address is a mismatch whatever its shape', () => {
        expect(resolveAddress(other, foreign, null).status).toBe(LOOKUP_STATUS.mismatch);
        expect(getParent(other, foreign).status).toBe(LOOKUP_STATUS.mismatch);
        expect(getAncestors(other, foreign).status).toBe(LOOKUP_STATUS.mismatch);
        expect(getChildAddresses(other, foreign).status).toBe(LOOKUP_STATUS.mismatch);
        expect(getSiblingAddresses(other, foreign).status).toBe(LOOKUP_STATUS.mismatch);
    });

    test('the same shape qualified by the other snapshot resolves', () => {
        expect(resolveAddress(other, foreignAddress, null).status).toBe(LOOKUP_STATUS.notFound);
        expect(getParent(other, foreignAddress).status).toBe(LOOKUP_STATUS.notFound);
    });
});

describe('traversal answers agree with the address family', () => {
    const walked = walk(snapshot, null);

    test('every traversal address resolves against its own snapshot', () => {
        for (const node of walked.nodes) {
            expect(resolveAddress(snapshot, node.address, null).status).toBe(LOOKUP_STATUS.found);
        }
    });

    test('a traversal node names an occurrence that exists', () => {
        expect(walked.nodes.length).toBe(4);
        expect(addressText(walked.nodes[2].address.path)).toBe('sections[0].blocks[0]');
    });
});
