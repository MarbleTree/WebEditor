// WE-M1.2: deterministic, iterative traversal of the canonical model.
//
// The walk is document order (see CHILD_CONTAINERS for the order that is documented there). It is
// iterative rather than recursive so that a deeply nested document cannot exhaust the JavaScript
// stack, it is bounded by the configured node allowance, and it never follows a reference edge: a
// block naming a style, an image naming a resource or a numbering instance naming a definition is
// a relationship, not a child, and reference resolution is a separate operation.
import { DocumentModel } from '../model/kinds';
import { CHILD_CONTAINERS, CONTAINER_CHILD, TraversalNode, contentIdOf, frozenAddress, frozenStep, frozenSnapshotAddress, SnapshotAddress, StructuralPath } from './types';

// The values array is internal to the snapshot that ran the walk: it keeps the model objects the
// derived-index passes need, and it is never handed out through the public query surface.
export interface WalkOutcome {
    nodes: TraversalNode[];
    values: unknown[];
    overBudget: boolean;
    cycles: number;
}

// WE-M1.2-R1 (M12-F06): the frame carries a cursor into the frame's own child containers, so a
// child is materialised one at a time instead of an eager array of every pending child. A wide
// document therefore costs one frame at a time rather than one array per level, and the budget is
// charged before the next frame is ever built.
interface Frame {
    value: unknown;
    kind: string;
    container: string;
    childIndex: number;
    depth: number;
    path: StructuralPath;
    address: SnapshotAddress;
    parent: SnapshotAddress | null;
    entered: boolean;
    containerIndex: number;
    cursor: number;
}

// The next child of a frame, advancing the frame's own cursors. Nothing is materialised for the
// children that have not been reached yet.
function nextChild(frame: Frame): Frame | null {
    const containers = CHILD_CONTAINERS[frame.kind];

    if (containers === undefined) {
        return null;
    }

    const fields = frame.value as unknown as Record<string, unknown>;

    while (frame.containerIndex < containers.length) {
        const container = containers[frame.containerIndex];
        const collection = fields[container];

        if (!Array.isArray(collection)) {
            frame.containerIndex += 1;
            frame.cursor = 0;
            continue;
        }

        if (frame.cursor < collection.length) {
            const index = frame.cursor;
            frame.cursor += 1;

            const step = frozenStep(container, index);
            const path = frozenAddress(frame.path.concat([step]));

            return {
                value: (collection as unknown[])[index],
                kind: CONTAINER_CHILD[container],
                container,
                childIndex: index,
                depth: frame.depth + 1,
                path,
                address: Object.freeze({ snapshotId: frame.address.snapshotId, path }) as SnapshotAddress,
                parent: frame.address,
                entered: false,
                containerIndex: 0,
                cursor: 0,
            };
        }

        frame.containerIndex += 1;
        frame.cursor = 0;
    }

    return null;
}

export function walkStructure(model: DocumentModel, maxNodes: number, snapshotId: string): WalkOutcome {
    const nodes: TraversalNode[] = [];
    const values: unknown[] = [];
    let overBudget = false;
    let cycles = 0;

    const rootAddress: SnapshotAddress = frozenSnapshotAddress(snapshotId, []);

    const stack: Frame[] = [
        { value: model, kind: 'document', container: '', childIndex: 0, depth: 0, path: rootAddress.path, address: rootAddress, parent: null, entered: false, containerIndex: 0, cursor: 0 },
    ];

    // The objects on the current root-to-node path. A value that is its own ancestor is a cyclic
    // object graph, which the contract does not permit; content that appears twice in two places
    // is shared, not cyclic, and is visited once per occurrence.
    const ancestors = new Set<unknown>();

    while (stack.length > 0) {
        const frame = stack[stack.length - 1];

        if (!frame.entered) {
            if (ancestors.has(frame.value)) {
                cycles += 1;
                stack.pop();
                continue;
            }

            if (nodes.length >= maxNodes) {
                overBudget = true;
                stack.pop();
                break;
            }

            ancestors.add(frame.value);
            frame.entered = true;

            nodes.push(
                Object.freeze({
                    kind: frame.kind,
                    container: frame.container,
                    childIndex: frame.childIndex,
                    depth: frame.depth,
                    address: frame.address,
                    parent: frame.parent,
                    contentId: contentIdOf(frame.value, frame.kind),
                }) as TraversalNode,
            );
            values.push(frame.value);
        }

        const child = nextChild(frame);

        if (child !== null) {
            stack.push(child);
            continue;
        }

        ancestors.delete(frame.value);
        stack.pop();
    }

    return { nodes, values, overBudget, cycles };
}
