// WE-M1.2: deterministic, iterative traversal of the canonical model.
//
// The walk is document order (see CHILD_CONTAINERS for the order that is documented there). It is
// iterative rather than recursive so that a deeply nested document cannot exhaust the JavaScript
// stack, it is bounded by the configured node allowance, and it never follows a reference edge: a
// block naming a style, an image naming a resource or a numbering instance naming a definition is
// a relationship, not a child, and reference resolution is a separate operation.
import { DocumentModel } from '../model/kinds';
import { CHILD_CONTAINERS, CONTAINER_CHILD, TraversalNode, AddressStep, contentIdOf, frozenAddress } from './types';

// The values array is internal to the snapshot that ran the walk: it keeps the model objects the
// derived-index passes need, and it is never handed out through the public query surface.
export interface WalkOutcome {
    nodes: TraversalNode[];
    values: unknown[];
    overBudget: boolean;
    cycles: number;
}

interface Frame {
    value: unknown;
    kind: string;
    container: string;
    childIndex: number;
    depth: number;
    address: AddressStep[];
    parent: AddressStep[] | null;
    close: boolean;
}

export function walkStructure(model: DocumentModel, maxNodes: number): WalkOutcome {
    const nodes: TraversalNode[] = [];
    const values: unknown[] = [];
    let overBudget = false;
    let cycles = 0;

    const stack: Frame[] = [
        { value: model, kind: 'document', container: '', childIndex: 0, depth: 0, address: [], parent: null, close: false },
    ];

    // The objects on the current root-to-node path. A value that is its own ancestor is a cyclic
    // object graph, which the contract does not permit; content that appears twice in two places
    // is shared, not cyclic, and is visited once per occurrence.
    const ancestors = new Set<unknown>();

    while (stack.length > 0) {
        const frame = stack.pop();

        if (frame === undefined) {
            continue;
        }

        if (frame.close) {
            ancestors.delete(frame.value);
            continue;
        }

        if (ancestors.has(frame.value)) {
            cycles += 1;
            continue;
        }

        if (nodes.length >= maxNodes) {
            overBudget = true;
            break;
        }

        const children: Frame[] = [];
        const containers = CHILD_CONTAINERS[frame.kind];
        const fields = frame.value as unknown as Record<string, unknown>;

        if (containers !== undefined) {
            for (let c = 0; c < containers.length; c += 1) {
                const container = containers[c];
                const collection = fields[container];

                if (!Array.isArray(collection)) {
                    continue;
                }

                for (let index = 0; index < collection.length; index += 1) {
                    children.push({
                        value: collection[index],
                        kind: CONTAINER_CHILD[container],
                        container,
                        childIndex: index,
                        depth: frame.depth + 1,
                        address: frozenAddress(frame.address.concat([{ container, index }])),
                        parent: frame.address,
                        close: false,
                    });
                }
            }
        }

        ancestors.add(frame.value);
        stack.push({
            value: frame.value,
            kind: frame.kind,
            container: frame.container,
            childIndex: frame.childIndex,
            depth: frame.depth,
            address: frame.address,
            parent: frame.parent,
            close: true,
        });

        for (let index = children.length - 1; index >= 0; index -= 1) {
            stack.push(children[index]);
        }

        nodes.push({
            kind: frame.kind,
            container: frame.container,
            childIndex: frame.childIndex,
            depth: frame.depth,
            address: frame.address,
            parent: frame.parent === null ? null : frozenAddress(frame.parent),
            contentId: contentIdOf(frame.value, frame.kind),
        });
        values.push(frame.value);
    }

    return { nodes, values, overBudget, cycles };
}
