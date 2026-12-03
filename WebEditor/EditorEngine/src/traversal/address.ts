// WE-M1.2: structural addressing. An address is a path of container/index pairs that names one
// occurrence inside one snapshot, and resolution proves the path against the snapshot's own model
// rather than trusting the caller. A malformed path is refused as 'invalid'; a well-formed path
// that names nothing is 'not-found'. Nothing here is persisted, and an index-based address carries
// no promise of surviving an edit.
import { DocumentModel } from '../model/kinds';
import { CHILD_CONTAINERS, CONTAINER_CHILD, TraversalNode, AddressStep, StructuralPath, SnapshotAddress, contentIdOf, frozenAddress, frozenStep, frozenSnapshotAddress } from './types';

export interface AddressOutcome {
    status: string;
    node: TraversalNode | null;
}

export interface AddressList {
    status: string;
    addresses: SnapshotAddress[];
}

// The located occurrence together with the value that carries it. This is internal query
// infrastructure: the value is the snapshot's own canonical object, and every reader that uses it
// copies what it needs into frozen derived records before anything reaches a caller.
export interface ResolvedPath {
    status: string;
    value: unknown;
    kind: string;
    container: string;
    childIndex: number;
}

function refusePath(status: string): ResolvedPath {
    return { status, value: null, kind: '', container: '', childIndex: -1 };
}

function describeNode(path: ResolvedPath, snapshotId: string, address: StructuralPath): TraversalNode {
    const steps = address as AddressStep[];

    return Object.freeze({
        kind: path.kind,
        container: path.container,
        childIndex: path.childIndex,
        depth: steps.length,
        address: frozenSnapshotAddress(snapshotId, steps),
        parent: steps.length === 0 ? null : frozenSnapshotAddress(snapshotId, steps.slice(0, steps.length - 1)),
        contentId: contentIdOf(path.value, path.kind),
    }) as TraversalNode;
}

// Walks a path from the root. A step whose container is not a container that kind can hold, or an
// index that is not a whole number, is a malformed address; a step that indexes past the end of a
// real collection is a well-formed address for content that is not there.
function resolvePath(model: DocumentModel, address: StructuralPath, depthBound: number): ResolvedPath {
    if (address.length > depthBound) {
        return refusePath('invalid');
    }

    let kind = 'document';
    let current: unknown = model;
    let container = '';
    let childIndex = 0;

    for (let step = 0; step < address.length; step += 1) {
        const entry = address[step];
        const allowed = CHILD_CONTAINERS[kind];

        if (allowed === undefined || allowed.indexOf(entry.container) < 0) {
            return refusePath('invalid');
        }

        if (!Number.isInteger(entry.index) || entry.index < 0) {
            return refusePath('invalid');
        }

        const collection = (current as unknown as Record<string, unknown>)[entry.container];

        if (!Array.isArray(collection) || entry.index >= collection.length) {
            return refusePath('not-found');
        }

        current = collection[entry.index];
        kind = CONTAINER_CHILD[entry.container];
        container = entry.container;
        childIndex = entry.index;
    }

    return { status: 'found', value: current, kind, container, childIndex };
}

// The located occurrence together with the value that carries it. Only the snapshot layer reads it,
// and it never hands the value out: the public queries answer with frozen derived records.
export function resolvePathValue(model: DocumentModel, address: StructuralPath, depthBound: number): ResolvedPath {
    return resolvePath(model, address, depthBound);
}

export function resolveAddress(model: DocumentModel, snapshotId: string, address: StructuralPath, depthBound: number): AddressOutcome {
    const path = resolvePath(model, address, depthBound);

    if (path.status !== 'found') {
        return { status: path.status, node: null };
    }

    return { status: 'found', node: describeNode(path, snapshotId, address) };
}

// The addresses of every child of an occurrence, in the documented traversal order.
export function childAddressesOf(model: DocumentModel, snapshotId: string, address: StructuralPath, depthBound: number): AddressList {
    const path = resolvePath(model, address, depthBound);

    if (path.status !== 'found') {
        return { status: path.status, addresses: [] };
    }

    const containers = CHILD_CONTAINERS[path.kind];
    const addresses: SnapshotAddress[] = [];

    if (containers === undefined) {
        return { status: 'found', addresses };
    }

    const fields = path.value as unknown as Record<string, unknown>;

    for (let c = 0; c < containers.length; c += 1) {
        const container = containers[c];
        const collection = fields[container];

        if (!Array.isArray(collection)) {
            continue;
        }

        for (let index = 0; index < collection.length; index += 1) {
            addresses.push(frozenSnapshotAddress(snapshotId, (address as AddressStep[]).concat([frozenStep(container, index)])));
        }
    }

    return { status: 'found', addresses };
}

// The addresses of every sibling: the whole collection the node's own step indexes. The complete
// source address is proved first (WE-M1.2-R1 CP-03), so an occurrence that does not exist, a
// container this kind cannot hold, or an index past the end of a real collection refuses with the
// same status direct resolution gives, rather than answering with the parent's collection.
export function siblingAddressesOf(model: DocumentModel, snapshotId: string, address: StructuralPath, depthBound: number): AddressList {
    const steps = address as AddressStep[];

    if (steps.length === 0) {
        return { status: 'found', addresses: [] };
    }

    const source = resolvePath(model, steps, depthBound);

    if (source.status !== 'found') {
        return { status: source.status, addresses: [] };
    }

    const parentAddress = steps.slice(0, steps.length - 1);
    const parent = resolvePath(model, parentAddress, depthBound);

    if (parent.status !== 'found') {
        return { status: parent.status, addresses: [] };
    }

    const container = steps[steps.length - 1].container;
    const collection = (parent.value as unknown as Record<string, unknown>)[container];

    if (!Array.isArray(collection)) {
        return { status: 'not-found', addresses: [] };
    }

    const addresses: SnapshotAddress[] = [];

    for (let index = 0; index < collection.length; index += 1) {
        addresses.push(frozenSnapshotAddress(snapshotId, parentAddress.concat([frozenStep(container, index)])));
    }

    return { status: 'found', addresses };
}

// The address one level above a qualified address. The qualifier is carried through unchanged:
// nothing here re-derives it, so a parent address stays bound to the same snapshot.
export function parentAddressOf(address: SnapshotAddress): SnapshotAddress {
    const steps = address.path as AddressStep[];

    if (steps.length === 0) {
        return frozenSnapshotAddress(address.snapshotId, []);
    }

    return frozenSnapshotAddress(address.snapshotId, steps.slice(0, steps.length - 1));
}

// Every enclosing occurrence, outermost first. The qualifier is carried through unchanged.
export function ancestorAddressesOf(address: SnapshotAddress): SnapshotAddress[] {
    const steps = address.path as AddressStep[];
    const ancestors: SnapshotAddress[] = [];

    for (let length = 0; length < steps.length; length += 1) {
        ancestors.push(frozenSnapshotAddress(address.snapshotId, steps.slice(0, length)));
    }

    return ancestors;
}
