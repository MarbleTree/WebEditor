// WE-M1.2: the reference inventory of one snapshot.
//
// A reference edge is a relationship, not containment. Structural traversal answers "who owns this
// node"; this inventory answers "what does this node name". The two operations never share a walk:
// a paragraph that names a style does not structurally contain the style, and an image that names a
// resource does not contain the resource bytes.
import { AddressStep, StructuralPath, SnapshotAddress } from '../traversal/types';
import { RegistryAddress, RegistryLocation, DocumentLocation } from '../identity/types';
import { Finding } from '../validation/diagnostics';

/**
 * Where a reference lives. Four kinds, and each one says which snapshot it belongs to:
 * a SnapshotAddress for a node reached by structural traversal, a RegistryAddress for a registry
 * entry, a RegistryLocation for a holder nested inside a registry entry, and a DocumentLocation
 * for the document root and the settings node, which sit outside every registry.
 */
export interface ReferenceEdge {
    /** 'structural' for a node reached by document traversal, 'registry' for anything registry-contained. */
    sourceKind: string;
    address: SnapshotAddress | RegistryAddress | RegistryLocation | DocumentLocation;
    /** The model property that carries the reference, e.g. 'styleId' or 'basedOn'. */
    role: string;
    /** The registry the reference names. */
    namespace: string;
    /** The authored key, preserved exactly. */
    key: string;
    /**
     * The entry kind the contract requires for this role, or '' when any entry of the namespace
     * satisfies it. Mismatches are reported with the existing validation codes.
     */
    expectKind: string;
}

export interface ReferenceResolution {
    role: string;
    sourceKind: string;
    address: SnapshotAddress | RegistryAddress | RegistryLocation | DocumentLocation;
    namespace: string;
    key: string;
    /** 'resolved', 'unresolved' or 'kind-mismatch'. */
    status: string;
    /** The registry identity of the entry that satisfies the reference, when one does. */
    target: RegistryAddress | null;
    targetKind: string;
}

export interface ReferenceResult {
    ok: boolean;
    resolutions: ReferenceResolution[];
    unresolved: number;
    mismatched: number;
    diagnostics: Finding[];
    truncated: boolean;
}

export function referenceAddressText(address: SnapshotAddress | RegistryAddress | RegistryLocation | DocumentLocation): string {
    const kind = (address as unknown as { kind?: string; }).kind;

    if (kind === 'registry') {
        const registry = address as unknown as RegistryAddress;

        return registry.namespace + '[' + registry.key + ']';
    }

    if (kind === 'registry-location') {
        const location = address as unknown as RegistryLocation;

        return location.namespace + '[' + location.entry + '].' + location.path;
    }

    if (kind === 'document-location') {
        return (address as unknown as DocumentLocation).path;
    }

    const steps = (address as unknown as SnapshotAddress).path as StructuralPath;

    return steps.map((step) => `${step.container}[${step.index}]`).join('.');
}
