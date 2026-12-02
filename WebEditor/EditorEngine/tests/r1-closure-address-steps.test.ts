// WE-M1.2-R1 (CP-02): structural address ownership.
//
// A caller-supplied structural path is a shape the caller owns. The engine must copy the steps it
// hands back rather than freezing the caller's own objects, and the qualified address it returns
// must be independent and immutable. AddressStep declares its properties readonly, so the engine
// cannot write into a step either. These tests pin both sides of the rule: a caller-owned array of
// caller-owned steps stays writable after qualification, and every step, array and address the
// engine produced refuses writes.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, walk, snapshotAddress } from '../src/api';
import { Snapshot } from '../src/snapshot/snapshot';
import { DocumentModel } from '../src/model/kinds';
import { AddressStep, StructuralPath, SnapshotAddress } from '../src/traversal/types';
import { addressText } from '../src/traversal/types';

const DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[{"id":"b1","type":"paragraph","content":[{"text":"x"}]}]}]}';

function own(): Snapshot {
    const loaded = loadDocument(DOC, null);

    if (!loaded.accepted || loaded.document === null) {
        throw new Error('the minimal canonical document must load: ' + loaded.classification);
    }

    const built = createSnapshot(loaded.document, null);

    if (!built.ok || built.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + built.diagnostics.map((finding) => finding.code).join(','));
    }

    return built.snapshot;
}

function writeRejected(target: unknown, key: string, value: unknown): boolean {
    try {
        (target as Record<string, unknown>)[key] = value;
    } catch {
        return true;
    }

    return false;
}

function stepOf(address: SnapshotAddress, index: number): unknown {
    return (address.path as unknown as AddressStep[])[index];
}

describe('a caller-owned path stays writable after the engine qualifies it', () => {
    const snapshot = own();

    test('the caller array is not frozen', () => {
        const steps: AddressStep[] = [{ container: 'sections', index: 0 }];
        const address = snapshotAddress(snapshot, steps) as unknown as SnapshotAddress;
        steps.push({ container: 'blocks', index: 0 });
        expect(steps.length).toBe(2);
        expect(addressText(steps)).toBe('sections[0].blocks[0]');
        expect((address.path as unknown as AddressStep[]).length).toBe(1);
    });

    test('the caller steps are not frozen', () => {
        const steps: AddressStep[] = [{ container: 'sections', index: 0 }];
        const address = snapshotAddress(snapshot, steps) as unknown as SnapshotAddress;
        expect(writeRejected(steps[0], 'index', 7)).toBe(false);
        expect(steps[0].index).toBe(7);
        expect(writeRejected(steps[0], 'container', 'blocks')).toBe(false);
        expect(steps[0].container).toBe('blocks');
        expect(addressText(address.path as unknown as StructuralPath)).toBe('sections[0]');
    });

    test('the caller can keep building its own path', () => {
        const steps: AddressStep[] = [];
        const address = snapshotAddress(snapshot, steps) as unknown as SnapshotAddress;
        steps.push({ container: 'sections', index: 0 });
        expect(steps.length).toBe(1);
        expect((address.path as unknown as AddressStep[]).length).toBe(0);
    });

    test('the qualified address kept its own copy of the original shape', () => {
        const steps: AddressStep[] = [{ container: 'sections', index: 0 }];
        const address = snapshotAddress(snapshot, steps) as unknown as SnapshotAddress;
        (steps[0] as unknown as Record<string, unknown>).index = 5;
        steps.push({ container: 'blocks', index: 2 });
        expect(addressText(address.path as unknown as StructuralPath)).toBe('sections[0]');
        expect((address.path as unknown as AddressStep[]).length).toBe(1);
    });
});

describe('every address the engine hands out is independent and immutable', () => {
    const snapshot = own();
    const walked = walk(snapshot, null);
    const fromWalk: SnapshotAddress = walked.nodes[1].address;
    const qualified: SnapshotAddress = snapshotAddress(snapshot, [{ container: 'sections', index: 0 }]) as unknown as SnapshotAddress;

    test('the address itself refuses writes', () => {
        expect(writeRejected(fromWalk, 'snapshotId', 'snapshot:forged')).toBe(true);
        expect(writeRejected(fromWalk, 'path', [])).toBe(true);
        expect(writeRejected(qualified, 'snapshotId', 'snapshot:forged')).toBe(true);
    });

    test('the path array refuses writes', () => {
        expect(writeRejected(fromWalk.path, 'length', 0)).toBe(true);
        expect(writeRejected(qualified.path, 'length', 0)).toBe(true);

        let replaced = false;

        try {
            (fromWalk.path as unknown as unknown[])[0] = { container: 'sections', index: 9 };
            replaced = true;
        } catch (error) {
            expect(error).toBeInstanceOf(Error);
        }

        expect(replaced).toBe(false);
    });

    test('each step refuses writes', () => {
        expect(writeRejected(stepOf(fromWalk, 0), 'container', 'blocks')).toBe(true);
        expect(writeRejected(stepOf(fromWalk, 0), 'index', 9)).toBe(true);
        expect(writeRejected(stepOf(qualified, 0), 'index', 9)).toBe(true);
    });

    test('the two addresses for the same shape are separate objects', () => {
        expect(fromWalk === qualified).toBe(false);
        expect(addressText(fromWalk.path)).toBe(addressText(qualified.path));
        expect(fromWalk.path === qualified.path).toBe(false);
    });

    test('rewriting the caller copy cannot change a handed-out address', () => {
        const caller: AddressStep[] = [{ container: 'sections', index: 0 }];
        const address = snapshotAddress(snapshot, caller) as unknown as SnapshotAddress;
        (caller[0] as unknown as Record<string, unknown>).index = 5;
        caller.push({ container: 'blocks', index: 2 });
        expect(addressText((address.path as unknown as StructuralPath))).toBe('sections[0]');
        expect((address.path as unknown as AddressStep[]).length).toBe(1);
    });
});

describe('traversal hands out the same immutable shape every time', () => {
    const snapshot = own();
    const first = walk(snapshot, null);
    const second = walk(snapshot, null);

    test('two walks produce equal but distinct paths', () => {
        expect(addressText(first.nodes[1].address.path)).toBe(addressText(second.nodes[1].address.path));
        expect(first.nodes[1].address === second.nodes[1].address).toBe(false);
    });

    test('a parent address is independent of the node it came from', () => {
        const node = first.nodes[2];
        expect(node.parent === null).toBe(false);
        expect(addressText((node.parent as unknown as SnapshotAddress).path)).toBe('sections[0]');
        expect(writeRejected(node.parent, 'snapshotId', 'snapshot:forged')).toBe(true);
    });
});
