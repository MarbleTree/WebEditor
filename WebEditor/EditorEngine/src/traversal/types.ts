// WE-M1.2: the vocabulary shared by deterministic traversal and structural addressing.
//
// A structural address names one occurrence of a structure inside one snapshot. It is derived
// editor state: it is never written into DJSON, and the engine makes no promise that the same
// address names the same content after an edit. Authored content ids are a separate thing
// entirely and are handled by the identity layer, not by addressing.

import { Finding } from '../validation/diagnostics';

// The kinds of structural occurrence the supported flow profile can hold. Registry entries are
// deliberately absent: they are reached through the typed registry surface, never as structural
// children of the document.
export const NODE_KINDS = [
    'document',
    'section',
    'block',
    'inline',
    'mark',
    'list-item',
    'table-row',
    'table-column',
    'table-cell',
];

// Which collection a step indexes. Naming the container, rather than only the index, is what keeps
// the blocks of a section and the blocks inside a table cell from colliding.
export const CONTAINER_CHILD: Record<string, string> = {
    sections: 'section',
    blocks: 'block',
    content: 'inline',
    items: 'list-item',
    rows: 'table-row',
    columns: 'table-column',
    cells: 'table-cell',
    marks: 'mark',
};

// The documented traversal order. A node is visited before its children, and a node's children are
// visited container by container in the order listed here, each container in its authored order.
// A block's own content comes before the containers it nests, so a table reads as
// columns, then rows, then the blocks inside each cell.
export const CHILD_CONTAINERS: Record<string, string[]> = {
    document: ['sections'],
    section: ['blocks'],
    block: ['content', 'items', 'columns', 'rows', 'blocks'],
    inline: ['marks'],
    'list-item': ['blocks'],
    'table-row': ['cells'],
    'table-cell': ['blocks'],
    mark: [],
    'table-column': [],
};

// The kinds that carry an authored content id. Inline items and marks do not: the pinned contract
// gives them no id field, so nothing here invents one.
export const ID_BEARING_KINDS = ['section', 'block', 'list-item', 'table-row', 'table-cell'];

export interface AddressStep {
    container: string;
    index: number;
}

export type StructuralAddress = AddressStep[];

// A structural address is handed out frozen: the arrays and steps a caller receives are its own
// copies, and an attempt to write into one is refused rather than quietly corrupting an index.
export function frozenAddress(steps: AddressStep[]): AddressStep[] {
    const copy = steps.slice();

    for (let index = 0; index < copy.length; index += 1) {
        Object.freeze(copy[index]);
    }

    Object.freeze(copy);

    return copy;
}

export function frozenStep(container: string, index: number): AddressStep {
    const step: AddressStep = { container, index };

    Object.freeze(step);

    return step;
}

// The authored content id of a structural occurrence, or '' when the structure authors none.
export function contentIdOf(value: unknown, kind: string): string {
    if (ID_BEARING_KINDS.indexOf(kind) < 0) {
        return '';
    }

    const fields = value as unknown as Record<string, unknown>;
    const id = fields['id'];

    return typeof id === 'string' ? id : '';
}

// A traversal entry is a description of an occurrence, never the model object itself, so a caller
// cannot reach the snapshot's private model through it.
// A human-readable rendering of a structural address, used in diagnostics. It is a rendering only:
// parsing it back is not part of the contract.
export function addressText(address: StructuralAddress): string {
    let text = '';

    for (let index = 0; index < address.length; index += 1) {
        text = text + '.' + address[index].container + '[' + address[index].index + ']';
    }

    return text === '' ? 'document' : text.substring(1);
}

export interface TraversalNode {
    kind: string;
    container: string;
    childIndex: number;
    depth: number;
    address: StructuralAddress;
    parent: StructuralAddress | null;
    contentId: string;
}

export interface TraversalResult {
    ok: boolean;
    nodes: TraversalNode[];
    diagnostics: Finding[];
    truncated: boolean;
}

export interface WalkOptions {
    maxNodes: number | null;
}
