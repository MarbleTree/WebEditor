// WE-M1.2: structural addressing. An address is a path of container/index pairs that names one
// occurrence inside one snapshot, and resolution proves the path against the snapshot's own model
// rather than trusting the caller. A malformed path is refused as 'invalid'; a well-formed path
// that names nothing is 'not-found'. Nothing here is persisted, and an index-based address carries
// no promise of surviving an edit.
import { DocumentModel } from '../model/kinds';
import { CHILD_CONTAINERS, CONTAINER_CHILD, TraversalNode, AddressStep, StructuralAddress, contentIdOf, frozenAddress, frozenStep } from './types';

export interface AddressOutcome {
    status: string;
    node: TraversalNode | null;
}

export interface AddressList {
    status: string;
    addresses: StructuralAddress[];
}

interface ResolvedPath {
    status: string;
    value: unknown;
    kind: string;
    container: string;
    childIndex: number;
}

function refusePath(status: string): ResolvedPath {
    return { status, value: null, kind: '', container: '', childIndex: -1 };
}

function describeNode(path: ResolvedPath, address: StructuralAddress): TraversalNode {
    return {
        kind: path.kind,
        container: path.container,
        childIndex: path.childIndex,
        depth: address.length,
        address: frozenAddress(address),
        parent: address.length === 0 ? null : frozenAddress(address.slice(0, address.length - 1)),
        contentId: contentIdOf(path.value, path.kind),
    };
}

// Walks a path from the root. A step whose container is not a container that kind can hold, or an
// index that is not a whole number, is a malformed address; a step that indexes past the end of a
// real collection is a well-formed address for content that is not there.
function resolvePath(model: DocumentModel, address: StructuralAddress, depthBound: number): ResolvedPath {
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

export function resolveAddress(model: DocumentModel, address: StructuralAddress, depthBound: number): AddressOutcome {
    const path = resolvePath(model, address, depthBound);

    if (path.status !== 'found') {
        return { status: path.status, node: null };
    }

    return { status: 'found', node: describeNode(path, address) };
}

// The addresses of every child of an occurrence, in the documented traversal order.
export function childAddressesOf(model: DocumentModel, address: StructuralAddress, depthBound: number): AddressList {
    const path = resolvePath(model, address, depthBound);

    if (path.status !== 'found') {
        return { status: path.status, addresses: [] };
    }

    const containers = CHILD_CONTAINERS[path.kind];
    const addresses: StructuralAddress[] = [];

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
            addresses.push(frozenAddress(address.concat([frozenStep(container, index)])));
        }
    }

    return { status: 'found', addresses };
}

// The addresses of every sibling: the whole collection the node's own step indexes.
export function siblingAddressesOf(model: DocumentModel, address: StructuralAddress, depthBound: number): AddressList {
    if (address.length === 0) {
        return { status: 'found', addresses: [] };
    }

    const parentAddress = address.slice(0, address.length - 1);
    const path = resolvePath(model, parentAddress, depthBound);

    if (path.status !== 'found') {
        return { status: path.status, addresses: [] };
    }

    const container = address[address.length - 1].container;
    const collection = (path.value as unknown as Record<string, unknown>)[container];

    if (!Array.isArray(collection)) {
        return { status: 'not-found', addresses: [] };
    }

    const addresses: StructuralAddress[] = [];

    for (let index = 0; index < collection.length; index += 1) {
        addresses.push(frozenAddress(parentAddress.concat([frozenStep(container, index)])));
    }

    return { status: 'found', addresses };
}

export function parentAddressOf(address: StructuralAddress): StructuralAddress {
    if (address.length === 0) {
        return frozenAddress([]);
    }

    return frozenAddress(address.slice(0, address.length - 1));
}

export function ancestorAddressesOf(address: StructuralAddress): StructuralAddress[] {
    const ancestors: StructuralAddress[] = [];

    for (let length = 0; length < address.length; length += 1) {
        ancestors.push(frozenAddress(address.slice(0, length)));
    }

    return ancestors;
}
