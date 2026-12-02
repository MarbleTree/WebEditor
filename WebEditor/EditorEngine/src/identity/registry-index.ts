// WE-M1.2: typed registry indexing.
//
// A registry entry is identified by namespace plus key, and the same key in two registries stays
// two distinct entries: nothing here collapses registry keys into the content-id namespace, and
// nothing here invents a registry the pinned flow profile does not already carry. Insertion order
// follows the model's own map order, which is the order canonical serialization preserves.
import { DocumentModel, StylesCatalogModel, StyleDefinitionModel, NumberingDefinitionModel, NumberingInstanceModel, ResourceDescriptorModel } from '../model/kinds';
import { RegistryAddress, RegistryEntry } from './types';
import { DiagnosticSink, SEVERITY_ERROR, boundedKey } from '../validation/diagnostics';

export const REGISTRY_NAMESPACES = ['styles', 'numbering', 'numberingInstances', 'resources'];

function frozenRegistryAddress(snapshotId: string, namespace: string, key: string): RegistryAddress {
    const address: RegistryAddress = { kind: 'registry', snapshotId, namespace, key };

    Object.freeze(address);

    return address;
}

export interface RegistryIndexOutcome {
    index: Map<string, Map<string, RegistryEntry>>;
    entries: number;
    overBudget: boolean;
}

export function buildRegistryIndex(model: DocumentModel, snapshotId: string, maxEntries: number, sink: DiagnosticSink): RegistryIndexOutcome {
    const index = new Map<string, Map<string, RegistryEntry>>();
    let entries = 0;
    let overBudget = false;

    const add = (namespace: string, key: string, kind: string): void => {
        if (entries >= maxEntries) {
            overBudget = true;
            sink.add(
                'validation.registryBudgetExceeded',
                SEVERITY_ERROR,
                'the registry ' + boundedKey(namespace) + ' holds more entries than the configured allowance permits; the index stopped at ' + boundedKey(key) + '.',
                'registry.' + boundedKey(namespace),
            );
            return;
        }

        let bucket = index.get(namespace);

        if (bucket === undefined) {
            bucket = new Map<string, RegistryEntry>();
            index.set(namespace, bucket);
        }

        bucket.set(key, Object.freeze({
            namespace,
            key,
            kind,
            address: frozenRegistryAddress(snapshotId, namespace, key),
        }) as unknown as RegistryEntry);

        entries += 1;
    };

    if (model.styles !== null) {
        for (const entry of (model.styles as StylesCatalogModel).items) {
            add('styles', entry[0], (entry[1] as StyleDefinitionModel).type);
        }
    }

    if (model.numbering !== null) {
        for (const entry of (model.numbering as Map<string, NumberingDefinitionModel>)) {
            add('numbering', entry[0], '');
        }
    }

    if (model.numberingInstances !== null) {
        for (const entry of (model.numberingInstances as Map<string, NumberingInstanceModel>)) {
            add('numberingInstances', entry[0], '');
        }
    }

    if (model.resources !== null) {
        for (const entry of (model.resources as Map<string, ResourceDescriptorModel>)) {
            add('resources', entry[0], (entry[1] as ResourceDescriptorModel).kind);
        }
    }

    return { index, entries, overBudget };
}
