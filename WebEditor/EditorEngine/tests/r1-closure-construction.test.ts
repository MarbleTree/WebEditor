// WE-M1.2-R1 (CP-01): the validated factory is the only construction path at runtime.
//
// The concrete snapshot implementation is module-private, so a TypeScript consumer cannot name it.
// That is not the whole guarantee: a JavaScript caller can read the constructor off a published
// instance through its prototype (`snapshot.constructor`) and call it, which would build an object
// that never went through the validated pipeline. The closure patch therefore requires a
// module-private construction token the constructor demands, freezes the published instance so a
// caller cannot shadow a query method or replace a property on it, and keeps the WeakSet authenticity
// check that refuses hand-built look-alikes. These tests exercise all three through casts, which is
// exactly the boundary a compile-time restriction does not cover.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, walk, findById, resolveAddress, findRegistryEntry, snapshotAddress } from '../src/api';
import { Snapshot, isOwnedSnapshot } from '../src/snapshot/snapshot';
import { DocumentModel } from '../src/model/kinds';
import { SnapshotOptions } from '../src/snapshot/types';
import { LOOKUP_STATUS } from '../src/identity/types';

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

function model(): DocumentModel {
    const outcome = loadDocument(MIN_DOC, null);

    if (outcome.document === null) {
        throw new Error('the minimal canonical document must load: ' + outcome.classification);
    }

    return outcome.document;
}

function own(): Snapshot {
    const built = createSnapshot(model(), null);

    if (!built.ok || built.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + built.diagnostics.map((finding) => finding.code).join(','));
    }

    return built.snapshot;
}

// The constructor a JavaScript caller reaches through a published instance's prototype.
function constructorOf(snapshot: Snapshot): unknown {
    return (snapshot as unknown as Record<string, unknown>)['constructor'];
}

// Calling a constructor a JavaScript caller obtained, without naming the class it belongs to.
function callConstructor(constructor: unknown, values: unknown[]): unknown {
    return Reflect.construct(constructor as unknown as Function, values);
}

function writeRejected(target: unknown, key: string, value: unknown): boolean {
    try {
        (target as Record<string, unknown>)[key] = value;
    } catch {
        return true;
    }

    return false;
}

describe('a constructor obtained from a published snapshot cannot publish a snapshot', () => {
    const snapshot = own();

    test('the published instance still exposes its prototype constructor', () => {
        expect(typeof constructorOf(snapshot)).toBe('function');
    });

    test('calling it without the construction token throws', () => {
        let threw = false;

        try {
            const forged = callConstructor(constructorOf(snapshot), []);
            expect(isOwnedSnapshot(forged)).toBe(false);
        } catch (error) {
            threw = true;
            expect(error).toBeInstanceOf(Error);
        }

        expect(threw).toBe(true);
    });

    test('plausible arguments still throw because the token is not the identity', () => {
        const values: unknown[] = [
            model(),
            [],
            [],
            new Map<string, unknown>(),
            new Map<string, unknown>(),
            [],
            'snapshot:forged',
            1,
            null,
            null,
            1,
            1,
        ];
        let threw = false;

        try {
            const forged = callConstructor(constructorOf(snapshot), values);
            expect(isOwnedSnapshot(forged)).toBe(false);
        } catch (error) {
            threw = true;
            expect(error).toBeInstanceOf(Error);
        }

        expect(threw).toBe(true);
    });

    test('the prototype route gives the same refused constructor', () => {
        const viaPrototype = (snapshot as unknown as { readonly prototype: unknown }).prototype as unknown as Record<string, unknown>;
        let threw = false;

        try {
            const forged = callConstructor(viaPrototype['constructor'], []);
            expect(isOwnedSnapshot(forged)).toBe(false);
        } catch (error) {
            threw = true;
            expect(error).toBeInstanceOf(Error);
        }

        expect(threw).toBe(true);
    });

    test('the supported factory path still publishes', () => {
        const built = createSnapshot(model(), { limits: null, wire: null, maxDiagnostics: 8, revision: 3 } as SnapshotOptions);
        expect(built.ok).toBe(true);
        expect(built.snapshot).not.toBeNull();
        expect(isOwnedSnapshot(built.snapshot)).toBe(true);
        expect((built.snapshot as Snapshot).revision).toBe(3);
    });
});

describe('a published snapshot cannot be rewritten through ordinary property assignment', () => {
    const snapshot = own();

    test('a query method cannot be replaced', () => {
        expect(writeRejected(snapshot, 'walk', (): never => {
            throw new Error('replaced');
        })).toBe(true);
        expect(walk(snapshot, null).ok).toBe(true);
    });

    test('an identity property cannot be shadowed', () => {
        expect(writeRejected(snapshot, 'identity', 'snapshot:shadowed')).toBe(true);
        expect(snapshot.identity).not.toBe('snapshot:shadowed');
    });

    test('a new property cannot be added', () => {
        expect(writeRejected(snapshot, 'injected', 1)).toBe(true);
        expect((snapshot as unknown as Record<string, unknown>)['injected']).toBeUndefined();
    });

    test('the query surface stays readable after being frozen', () => {
        expect(snapshot.identity.length).toBeGreaterThan(0);
        expect(snapshot.revision).toBe(1);
        expect(snapshot.limits.maxNodes).toBeGreaterThan(0);
        expect(findById(snapshot, 's1', null).status).toBe(LOOKUP_STATUS.found);
        expect(findRegistryEntry(snapshot, 'styles', 'Normal', null).status).toBe(LOOKUP_STATUS.notFound);
        expect(resolveAddress(snapshot, snapshot.snapshotAddress([{ container: 'sections', index: 0 }]), null).status).toBe(LOOKUP_STATUS.found);
        expect(snapshotAddress(snapshot, [{ container: 'sections', index: 0 }]) === null).toBe(false);
    });
});

describe('the WeakSet authenticity check is preserved', () => {
    const snapshot = own();

    test('a published snapshot is a member', () => {
        expect(isOwnedSnapshot(snapshot)).toBe(true);
    });

    test('a frozen copy is not', () => {
        expect(isOwnedSnapshot(Object.freeze(Object.assign({}, snapshot)))).toBe(false);
    });

    test('an object carrying the same identity is refused by every query', () => {
        const lookAlike = { identity: snapshot.identity, revision: snapshot.revision } as unknown as Snapshot;
        expect(isOwnedSnapshot(lookAlike)).toBe(false);
        expect(walk(lookAlike, null).ok).toBe(false);
        expect(resolveAddress(lookAlike, snapshot.snapshotAddress([{ container: 'sections', index: 0 }]), null).status).toBe(LOOKUP_STATUS.invalid);
    });
});
