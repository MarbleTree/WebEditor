// WE-M1.2: the identity vocabulary. Four kinds of identity are kept apart and never conflated:
// an authored content id (persistent, authored by the document), a structural address (an
// occurrence inside one snapshot, derived and never persisted), a registry key (namespace plus key,
// meaningful only inside its registry) and the snapshot's own opaque identity.

import { TraversalNode, StructuralAddress, SnapshotAddress } from '../traversal/types';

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
    /** The snapshot-qualified location of the match, never a bare structural path. */
    address: SnapshotAddress | null;
}

export interface AncestorResult {
    status: string;
    /** Every enclosing location, outermost first, each qualified by the snapshot queried. */
    ancestors: SnapshotAddress[];
}

// A registry address is its own kind of identity: namespace plus key, inside one snapshot. It is
// never collapsed into the content-id namespace, and it is derived editor state that is never
// written into DJSON. The snapshot token is part of the identity because two snapshots can hold
// the same namespace and key with different meanings.
export interface RegistryAddress {
    kind: 'registry';
    snapshotId: string;
    namespace: string;
    key: string;
}

// Some contract-defined references live inside a registry entry rather than on the entry itself: a
// style's marks, a style's conditions and a numbering definition's levels all carry them. Those
// holders need a location inside the entry as well as the entry's own identity, and that location
// is a third kind of address - it is not a structural path and it is not an entry.
export interface RegistryLocation {
    kind: 'registry-location';
    snapshotId: string;
    namespace: string;
    /** The registry key whose entry holds the reference, or the catalog member name ('defaults'). */
    entry: string;
    /** A bounded description of the holder inside that entry, e.g. 'marks[3]'. */
    path: string;
}

// The document root and the settings node sit outside every registry and outside structural
// traversal, yet the contract lets their extension carriers name resources.
export interface DocumentLocation {
    kind: 'document-location';
    snapshotId: string;
    /** A bounded description of the holder, e.g. 'settings.x[0]' or 'x[2]'. */
    path: string;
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
    lookup(id: string): SnapshotAddress | null;
}

export interface RegistryIndexHandle {
    token: string;
    namespaces: string[];
    lookup(namespace: string, key: string): RegistryEntry | null;
    keys(namespace: string): string[];
}

export function registryAddressOf(snapshotId: string, namespace: string, key: string): RegistryAddress {
    return { kind: 'registry', snapshotId, namespace, key };
}

export function registryLocationOf(snapshotId: string, namespace: string, entry: string, path: string): RegistryLocation {
    return { kind: 'registry-location', snapshotId, namespace, entry, path };
}

export function documentLocationOf(snapshotId: string, path: string): DocumentLocation {
    return { kind: 'document-location', snapshotId, path };
}

/** A human-readable rendering of a registry address, used in diagnostics and index reports. */
export function registryAddressPath(address: RegistryAddress): string {
    return address.namespace + '[' + address.key + ']';
}

export function registryAddressText(entry: RegistryEntry): string {
    return entry.namespace + '.' + entry.key;
}
