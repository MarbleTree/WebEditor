// WE-M1.2: resolve the reference edges of one snapshot.
//
// Resolution answers "does the named entry exist, and is it the kind the role requires?". It never
// resolves to bytes and never fetches: a resource reference resolves to its descriptor, and the
// contract's own rule (validation.remote-blocked) keeps external URLs out of the engine entirely.
// The codes below are the existing validation codes; no competing diagnostic is invented.
import { RegistryAddress, RegistryEntry, registryAddressText } from '../identity/types';
import { DiagnosticSink, SEVERITY_ERROR } from '../validation/diagnostics';
import { ReferenceEdge, ReferenceResolution, referenceAddressText } from './types';

const MAX_CHAIN_CEILING = 1_024;

/** The existing validation code for a kind mismatch inside a namespace, or '' when there is none. */
function mismatchCodeFor(namespace: string): string {
    if (namespace === 'styles') {
        return 'validation.styleKindMismatch';
    }

    if (namespace === 'resources') {
        return 'validation.resourceKindMismatch';
    }

    if (namespace === 'numberingInstances') {
        return 'validation.numberingInstanceMismatch';
    }

    return '';
}

export interface ReferenceOutcome {
    resolutions: ReferenceResolution[];
    unresolved: number;
    mismatched: number;
}

export function resolveReferenceEdges(edges: ReferenceEdge[], registry: Map<string, Map<string, RegistryEntry>>, sink: DiagnosticSink): ReferenceOutcome {
    const resolutions: ReferenceResolution[] = [];
    let unresolved = 0;
    let mismatched = 0;

    for (const edge of edges) {
        const path = referenceAddressText(edge.address);
        const namespaceMap = registry.get(edge.namespace);
        const entry = namespaceMap === undefined ? undefined : namespaceMap.get(edge.key);

        if (entry === undefined) {
            unresolved += 1;

            sink.add('validation.dangling-reference', SEVERITY_ERROR, `the ${edge.role} reference names ${edge.namespace} ${edge.key}, which this snapshot does not contain`, path);

            continue;
        }

        if (edge.expectKind !== '' && entry.kind !== edge.expectKind) {
            mismatched += 1;

            sink.add(mismatchCodeFor(edge.namespace), SEVERITY_ERROR, `the ${edge.role} reference requires the ${edge.expectKind} kind but ${edge.key} is the ${entry.kind} kind`, path);

            continue;
        }

        resolutions.push({
            role: edge.role,
            sourceKind: edge.sourceKind,
            address: edge.address,
            namespace: edge.namespace,
            key: edge.key,
            status: 'resolved',
            target: entry.address,
            targetKind: entry.kind,
        });
    }

    return { resolutions, unresolved, mismatched };
}

/**
 * Follow one reference role from a registry entry, with visited-state tracking.
 *
 * Reference graphs need different rules from the structural tree: a shared target referenced twice
 * is not a cycle, but a chain that returns to an entry it already visited is. The chain walk is
 * separate from document traversal and never expands a target's own children.
 */
export interface ReferenceChain {
    steps: RegistryAddress[];
    cycle: boolean;
    truncated: boolean;
}

export function followReferenceChain(edges: ReferenceEdge[], snapshotId: string, namespace: string, key: string, role: string, maxSteps: number): ReferenceChain {
    const ceiling = Math.min(Math.trunc(maxSteps), MAX_CHAIN_CEILING);

    /** Only registry sources inside the namespace can continue a chain. */
    const next = new Map<string, string>();

    for (const edge of edges) {
        if (edge.sourceKind !== 'registry' || edge.namespace !== namespace || edge.role !== role) {
            continue;
        }

        // A reference held inside an entry continues the chain of the entry that holds it.
        const source = edge.address as unknown as { kind?: string; key?: string; entry?: string; };
        const from = source.kind === 'registry-location' ? source.entry : source.key;

        if (from === undefined) {
            continue;
        }

        next.set(from, edge.key);
    }

    const steps: RegistryAddress[] = [];
    const visited = new Set<string>();
    let current = key;
    let cycle = false;
    let truncated = false;

    while (true) {
        if (visited.has(current)) {
            cycle = true;

            break;
        }

        visited.add(current);
        steps.push({ kind: 'registry', snapshotId, namespace, key: current });

        const following = next.get(current);

        if (following === undefined) {
            break;
        }

        if (steps.length >= ceiling) {
            truncated = true;

            break;
        }

        current = following;
    }

    return { steps, cycle, truncated };
}
