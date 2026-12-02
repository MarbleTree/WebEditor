// WE-M1.2: the identity vocabulary. Four kinds of identity are kept apart and never conflated:
// an authored content id (persistent, authored by the document), a structural address (an
// occurrence inside one snapshot, derived and never persisted), a registry key (namespace plus key,
// meaningful only inside its registry) and the snapshot's own opaque identity.

import { TraversalNode, StructuralAddress } from '../traversal/types';

export const LOOKUP_STATUS = {
    found: 'found',
    notFound: 'not-found',
    invalid: 'invalid',
    mismatch: 'snapshot-mismatch',
    refused: 'refused',
};

export interface LookupResult {
    status: string;
    node: TraversalNode | null;
    address: StructuralAddress | null;
}

export interface AncestorResult {
    status: string;
    ancestors: StructuralAddress[];
}

// A registry address is its own kind of identity: namespace plus key. It is never collapsed into
// the content-id namespace, and it is derived editor state that is never written into DJSON.
export interface RegistryAddress {
    kind: 'registry';
    namespace: string;
    key: string;
}

export interface RegistryEntry {
    namespace: string;
    key: string;
    kind: string;
    address: RegistryAddress;
}

export interface RegistryResult {
    status: string;
    entry: RegistryEntry | null;
}

// An index handle carries the identity of the snapshot that built it. Handing an index to a
// different snapshot is refused rather than answered with the wrong document's data. The handle
// exposes lookup closures rather than the maps themselves, so no mutable internal structure
// escapes through it.
export interface ContentIndexHandle {
    token: string;
    size: number;
    lookup(id: string): StructuralAddress | null;
}

export interface RegistryIndexHandle {
    token: string;
    namespaces: string[];
    lookup(namespace: string, key: string): RegistryEntry | null;
    keys(namespace: string): string[];
}

export function registryAddressOf(namespace: string, key: string): RegistryAddress {
    return { kind: 'registry', namespace, key };
}

/** A human-readable rendering of a registry address, used in diagnostics and index reports. */
export function registryAddressPath(address: RegistryAddress): string {
    return address.namespace + '[' + address.key + ']';
}

export function registryAddressText(entry: RegistryEntry): string {
    return entry.namespace + '.' + entry.key;
}
