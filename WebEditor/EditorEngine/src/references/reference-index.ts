// WE-M1.2: collect the reference edges of one snapshot.
//
// The inventory is derived from the canonical model, not from a list of legacy WebEditor shapes:
// every role below names a property the pinned model actually has, and every namespace below is a
// registry the pinned flow profile actually supports. Nothing here fetches anything - a resource
// reference resolves to its descriptor, and acquiring bytes remains a host responsibility.
import { DocumentModel, BlockModel, MarkModel, ExtensionPayload, StylesCatalogModel, NumberingDefinitionModel, NumberingInstanceModel, ResourceDescriptorModel } from '../model/kinds';
import { TraversalNode, SnapshotAddress } from '../traversal/types';
import { RegistryAddress, RegistryLocation, DocumentLocation, registryAddressOf, registryLocationOf, documentLocationOf, registryAddressPath } from '../identity/types';
import { DiagnosticSink, SEVERITY_ERROR } from '../validation/diagnostics';
import { ReferenceEdge, referenceAddressText } from './types';

const MAX_EDGES_CEILING = 1_000_000;

/** The style kind a block's own type requires, mirroring the validator's kind rule. */
function styleKindForBlock(blockType: string): string {
    if (blockType === 'table') {
        return 'table';
    }

    if (blockType === 'list') {
        return 'numbering';
    }

    return 'paragraph';
}

/** The style kind a style's own type requires for its link target. */
function linkKindForStyle(styleType: string): string {
    return styleType === 'character' ? 'paragraph' : 'character';
}

function readStringKey(container: unknown, name: string): string | null {
    if (container === null || container === undefined) {
        return null;
    }

    const value = (container as unknown as Record<string, unknown>)[name];

    return typeof value === 'string' ? value : null;
}

function readCarriers(container: unknown): ExtensionPayload[] {
    const carriers = (container as unknown as Record<string, unknown>)['x'] as unknown as Map<string, ExtensionPayload> | null;

    if (carriers === null || carriers === undefined) {
        return [];
    }

    return Array.from(carriers.values());
}

export interface ReferenceIndexOutcome {
    edges: ReferenceEdge[];
    overBudget: boolean;
}

export function collectReferenceEdges(nodes: TraversalNode[], values: unknown[], model: DocumentModel, snapshotId: string, maxEdges: number, sink: DiagnosticSink): ReferenceIndexOutcome {
    const ceiling = Math.min(Math.trunc(maxEdges), MAX_EDGES_CEILING);
    const edges: ReferenceEdge[] = [];
    let overBudget = false;

    function refuseLimit(path: string): void {
        overBudget = true;

        sink.add('validation.limit-exceeded', SEVERITY_ERROR, 'the reference inventory exceeds the configured allowance', path);
    }

    function addEdge(sourceKind: string, address: SnapshotAddress | RegistryAddress | RegistryLocation | DocumentLocation, role: string, namespace: string, key: string, expectKind: string, path: string): void {
        // The model carries an absent reference as an empty string, which names nothing.
        if (key.length === 0) {
            return;
        }

        if (edges.length >= ceiling) {
            refuseLimit(path);

            return;
        }

        edges.push({ sourceKind, address, role, namespace, key, expectKind });
    }

    for (let index = 0; index < nodes.length; index += 1) {
        const node = nodes[index];
        const value = values[index];
        const path = referenceAddressText(node.address);
        const kind = node.kind;

        if (kind === 'block') {
            const block = value as unknown as BlockModel;
            const styleId = readStringKey(block, 'styleId');

            if (styleId !== null) {
                addEdge('structural', node.address, 'styleId', 'styles', styleId, styleKindForBlock(block.type), path);
            }

            const numberingId = readStringKey(block, 'numberingId');

            if (numberingId !== null) {
                addEdge('structural', node.address, 'numberingId', 'numbering', numberingId, '', path);
            }

            const instanceId = readStringKey(block, 'numberingInstanceId');

            if (instanceId !== null) {
                addEdge('structural', node.address, 'numberingInstanceId', 'numberingInstances', instanceId, '', path);
            }

            const format = (block.format as unknown as Record<string, unknown> | null);
            const formatNumbering = format === null ? null : (format['numbering'] as unknown as Record<string, unknown> | null);
            const formatNumberingId = formatNumbering === null ? null : (typeof formatNumbering['numberingId'] === 'string' ? formatNumbering['numberingId'] : null);

            if (formatNumberingId !== null) {
                addEdge('structural', node.address, 'format.numbering.numberingId', 'numbering', formatNumberingId, '', path);
            }
        }

        if (kind === 'block' || kind === 'inline') {
            const image = (value as unknown as Record<string, unknown>)['image'];
            const resourceId = readStringKey(image, 'resourceId');

            if (resourceId !== null) {
                addEdge('structural', node.address, 'image.resourceId', 'resources', resourceId, 'image', path);
            }
        }

        if (kind === 'mark') {
            const mark = value as unknown as MarkModel;
            const styleId = readStringKey(mark, 'styleId');

            if (styleId !== null) {
                addEdge('structural', node.address, 'styleId', 'styles', styleId, 'character', path);
            }
        }

        for (const payload of readCarriers(value)) {
            const resourceId = readStringKey(payload, 'resourceId');

            if (resourceId !== null) {
                addEdge('structural', node.address, 'x.resourceId', 'resources', resourceId, 'file', path);
            }
        }
    }

    // Registry entries are sources too: a style can name another style, an instance names its
    // definition, and a font names the font it substitutes. The contract also lets holders *inside*
    // an entry carry references - a style's marks, a style's conditions, a numbering definition's
    // levels - and those are recorded against the holder's location, not the entry alone.
    function markRefs(marks: MarkModel[], addressOf: (index: number) => RegistryLocation, prefix: string): void {
        for (let index = 0; index < marks.length; index += 1) {
            const mark = marks[index];
            const at = addressOf(index);
            const location = prefix + 'marks[' + index + ']';
            const styleId = readStringKey(mark, 'styleId');

            if (styleId !== null) {
                addEdge('registry', at, prefix + 'marks.styleId', 'styles', styleId, 'character', location);
            }

            for (const payload of readCarriers(mark)) {
                const resourceId = readStringKey(payload, 'resourceId');

                if (resourceId !== null) {
                    addEdge('registry', at, prefix + 'marks.x.resourceId', 'resources', resourceId, 'file', location);
                }
            }
        }
    }

    if (model.styles !== null) {
        const catalog = model.styles as StylesCatalogModel;

        if (catalog.defaults !== null) {
            markRefs(catalog.defaults.marks, (index: number) => registryLocationOf(snapshotId, 'styles', 'defaults', 'marks[' + index + ']'), '');
        }

        for (const [key, entry] of catalog.items.entries()) {
            const address = registryAddressOf(snapshotId, 'styles', key);
            const path = registryAddressPath(address);

            if (entry.basedOn !== null) {
                addEdge('registry', address, 'basedOn', 'styles', entry.basedOn, entry.type, path);
            }

            if (entry.next !== null) {
                addEdge('registry', address, 'next', 'styles', entry.next, 'paragraph', path);
            }

            if (entry.link !== null) {
                addEdge('registry', address, 'link', 'styles', entry.link, linkKindForStyle(entry.type), path);
            }

            markRefs(entry.marks, (index: number) => registryLocationOf(snapshotId, 'styles', key, 'marks[' + index + ']'), '');

            if (entry.conditions !== null) {
                for (const [name, condition] of Object.entries(entry.conditions as unknown as Record<string, unknown>)) {
                    if (condition === null || condition === undefined) {
                        continue;
                    }

                    const conditionMarks = (condition as unknown as Record<string, unknown>).marks;

                    if (!Array.isArray(conditionMarks)) {
                        continue;
                    }

                    markRefs(conditionMarks as MarkModel[], (index: number) => registryLocationOf(snapshotId, 'styles', key, 'conditions.' + name + '.marks[' + index + ']'), 'conditions.' + name + '.');
                }
            }

            const format = (entry.format as unknown as Record<string, unknown> | null);
            const formatNumbering = format === null ? null : (format['numbering'] as unknown as Record<string, unknown> | null);
            const formatNumberingId = formatNumbering === null ? null : (typeof formatNumbering['numberingId'] === 'string' ? formatNumbering['numberingId'] : null);

            if (formatNumberingId !== null) {
                addEdge('registry', address, 'format.numbering.numberingId', 'numbering', formatNumberingId, '', path);
            }

            for (const payload of readCarriers(entry)) {
                const resourceId = readStringKey(payload, 'resourceId');

                if (resourceId !== null) {
                    addEdge('registry', address, 'x.resourceId', 'resources', resourceId, 'file', path);
                }
            }
        }
    }

    if (model.numbering !== null) {
        for (const [key, definition] of (model.numbering as Map<string, NumberingDefinitionModel>).entries()) {
            const address = registryAddressOf(snapshotId, 'numbering', key);
            const path = registryAddressPath(address);

            for (const payload of readCarriers(definition)) {
                const resourceId = readStringKey(payload, 'resourceId');

                if (resourceId !== null) {
                    addEdge('registry', address, 'x.resourceId', 'resources', resourceId, 'file', path);
                }
            }

            for (let levelIndex = 0; levelIndex < definition.levels.length; levelIndex += 1) {
                const level = definition.levels[levelIndex];

                markRefs(level.marks, (index: number) => registryLocationOf(snapshotId, 'numbering', key, 'levels[' + levelIndex + '].marks[' + index + ']'), 'levels[' + levelIndex + '].');

                let carrierIndex = 0;

                for (const payload of readCarriers(level)) {
                    const resourceId = readStringKey(payload, 'resourceId');

                    if (resourceId !== null) {
                        addEdge('registry', registryLocationOf(snapshotId, 'numbering', key, 'levels[' + levelIndex + '].x[' + carrierIndex + ']'), 'levels.x.resourceId', 'resources', resourceId, 'file', 'levels[' + levelIndex + '].x[' + carrierIndex + ']');
                    }

                    carrierIndex += 1;
                }
            }
        }
    }

    if (model.numberingInstances !== null) {
        for (const [key, instance] of (model.numberingInstances as Map<string, NumberingInstanceModel>).entries()) {
            const address = registryAddressOf(snapshotId, 'numberingInstances', key);
            const path = registryAddressPath(address);
            const numberingId = readStringKey(instance, 'numberingId');

            if (numberingId !== null) {
                addEdge('registry', address, 'numberingId', 'numbering', numberingId, '', path);
            }

            for (const payload of readCarriers(instance)) {
                const resourceId = readStringKey(payload, 'resourceId');

                if (resourceId !== null) {
                    addEdge('registry', address, 'x.resourceId', 'resources', resourceId, 'file', path);
                }
            }
        }
    }

    if (model.resources !== null) {
        for (const [key, entry] of (model.resources as Map<string, ResourceDescriptorModel>).entries()) {
            const address = registryAddressOf(snapshotId, 'resources', key);
            const path = registryAddressPath(address);

            if (entry.kind === 'font' && entry.font !== null) {
                const substitute = readStringKey(entry.font, 'substitute');

                if (substitute !== null) {
                    addEdge('registry', address, 'font.substitute', 'resources', substitute, 'font', path);
                }
            }

            for (const payload of readCarriers(entry)) {
                const resourceId = readStringKey(payload, 'resourceId');

                if (resourceId !== null) {
                    addEdge('registry', address, 'x.resourceId', 'resources', resourceId, 'file', path);
                }
            }
        }
    }

    // The settings node sits outside structural traversal, so its carriers are not reached by the
    // loop above; the document root's carriers are, because the document is itself a node.
    if (model.settings !== null) {
        let carrierIndex = 0;

        for (const payload of readCarriers(model.settings)) {
            const resourceId = readStringKey(payload, 'resourceId');

            if (resourceId !== null) {
                addEdge('document', documentLocationOf(snapshotId, 'settings.x[' + carrierIndex + ']'), 'settings.x.resourceId', 'resources', resourceId, 'file', 'settings.x[' + carrierIndex + ']');
            }

            carrierIndex += 1;
        }
    }

    if (overBudget) {
        return { edges: [], overBudget: true };
    }

    return { edges, overBudget: false };
}
