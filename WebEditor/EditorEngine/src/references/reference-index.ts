// WE-M1.2: collect the reference edges of one snapshot.
//
// The inventory is derived from the canonical model, not from a list of legacy WebEditor shapes:
// every role below names a property the pinned model actually has, and every namespace below is a
// registry the pinned flow profile actually supports. Nothing here fetches anything - a resource
// reference resolves to its descriptor, and acquiring bytes remains a host responsibility.
import { DocumentModel, BlockModel, MarkModel, ExtensionPayload } from '../model/kinds';
import { AddressStep, TraversalNode } from '../traversal/types';
import { RegistryAddress, registryAddressOf, registryAddressPath } from '../identity/types';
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

export function collectReferenceEdges(nodes: TraversalNode[], values: unknown[], model: DocumentModel, maxEdges: number, sink: DiagnosticSink): ReferenceIndexOutcome {
    const ceiling = Math.min(Math.trunc(maxEdges), MAX_EDGES_CEILING);
    const edges: ReferenceEdge[] = [];
    let overBudget = false;

    function refuseLimit(path: string): void {
        overBudget = true;

        sink.add('validation.limit-exceeded', SEVERITY_ERROR, 'the reference inventory exceeds the configured allowance', path);
    }

    function addEdge(sourceKind: string, address: AddressStep[] | RegistryAddress, role: string, namespace: string, key: string, expectKind: string, path: string): void {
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
    // definition, and a font names the font it substitutes.
    if (model.styles !== null) {
        for (const [key, entry] of model.styles.items.entries()) {
            const address = registryAddressOf('styles', key);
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

            for (const payload of readCarriers(entry)) {
                const resourceId = readStringKey(payload, 'resourceId');

                if (resourceId !== null) {
                    addEdge('registry', address, 'x.resourceId', 'resources', resourceId, 'file', path);
                }
            }
        }
    }

    if (model.numberingInstances !== null) {
        for (const [key, instance] of model.numberingInstances.entries()) {
            const address = registryAddressOf('numberingInstances', key);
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
        for (const [key, entry] of model.resources.entries()) {
            const address = registryAddressOf('resources', key);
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

    if (overBudget) {
        return { edges: [], overBudget: true };
    }

    return { edges, overBudget: false };
}
