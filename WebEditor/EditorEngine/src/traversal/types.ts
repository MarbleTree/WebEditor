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
    readonly container: string;
    readonly index: number;
}

// A structural path describes a location inside a document structure. It is a *shape*, not a
// reference: the same path describes different content in two different snapshots, so a path on
// its own never acquires snapshot-qualified meaning. Raw paths stay exported for structural
// operations that are explicitly documented as shape-only, but every public query that answers
// with a location answers with a SnapshotAddress.
export type StructuralPath = readonly AddressStep[];

// The internal, mutable-array representation the walker and the address resolvers work on. It is
// never handed out by a public query.
export type StructuralAddress = AddressStep[];

// A snapshot-qualified address: a structural path bound to the snapshot whose structure produced
// it. The qualifier is the snapshot's opaque identity, which is never derived from a revision
// number, from document content, or from the shape of the path, so two snapshots built from
// identical content still have distinct qualifiers.
export interface SnapshotAddress {
    readonly snapshotId: string;
    readonly path: StructuralPath;
}

// A structural address is handed out frozen: the array and the steps a caller receives are the
// engine's own copies (WE-M1.2-R1 CP-02), so freezing them cannot freeze a caller-owned step and
// an attempt to write into a handed-out path is refused rather than quietly corrupting an index.
export function frozenAddress(steps: StructuralPath): StructuralPath {
    const copy: AddressStep[] = [];

    for (let index = 0; index < steps.length; index += 1) {
        const step = steps[index];

        copy.push({ container: step.container, index: step.index });
    }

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

// The qualified form of a structural path inside one snapshot. The path and its steps are the
// engine's own frozen copies, so a caller holding the address cannot reach the snapshot's own
// step arrays and a caller-supplied path is never frozen on the way in.
export function frozenSnapshotAddress(snapshotId: string, steps: StructuralPath): SnapshotAddress {
    return Object.freeze({ snapshotId, path: frozenAddress(steps) }) as SnapshotAddress;
}

// Shape check for a caller-supplied address. This is a runtime check, not a compile-time one: a
// JavaScript caller can hand anything at all to a public query.
export function isSnapshotAddress(candidate: unknown): boolean {
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
        return false;
    }

    const record = candidate as Record<string, unknown>;
    const path = record.path;

    if (typeof record.snapshotId !== 'string' || !Array.isArray(path)) {
        return false;
    }

    for (let index = 0; index < path.length; index += 1) {
        const step = path[index] as unknown;

        if (typeof step !== 'object' || step === null || Array.isArray(step)) {
            return false;
        }

        const fields = step as Record<string, unknown>;

        if (typeof fields.container !== 'string') {
            return false;
        }

        if (typeof fields.index !== 'number' || !Number.isInteger(fields.index) || fields.index < 0) {
            return false;
        }
    }

    return true;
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

// A human-readable rendering of a structural path, used in diagnostics. It is a rendering only:
// parsing it back is not part of the contract, and it deliberately carries no snapshot identity,
// which is why it cannot be mistaken for an address. It is also not injective - a container name a
// caller supplies can itself contain the separators the rendering uses - so nothing may use it as an
// identity key (WE-M1.3-R1 M13-F02).
export function addressText(path: StructuralPath): string {
    let text = '';

    for (let index = 0; index < path.length; index += 1) {
        text = text + '.' + path[index].container + '[' + path[index].index + ']';
    }

    return text === '' ? 'document' : text.substring(1);
}

/** Exact structural path equality: the same length and the same container and index at every step. */
export function structuralPathsEqual(first: StructuralPath, second: StructuralPath): boolean {
    if (first.length !== second.length) {
        return false;
    }

    for (let index = 0; index < first.length; index += 1) {
        if (first[index].container !== second[index].container || first[index].index !== second[index].index) {
            return false;
        }
    }

    return true;
}

const UNDOCUMENTED_CONTAINER_RANK = Number.MAX_SAFE_INTEGER;

/**
 * Where a container sits among the children its parent kind documents, or a rank past every documented
 * container when the parent kind does not document it at all. The own-property test is the same closed-vocabulary
 * rule `structuralPathKey` applies, so an inherited prototype property name never ranks as a container.
 */
function containerRank(parentKind: string, container: string): number {
    if (!Object.hasOwn(CHILD_CONTAINERS, parentKind)) {
        return UNDOCUMENTED_CONTAINER_RANK;
    }

    const siblings = CHILD_CONTAINERS[parentKind];

    for (let position = 0; position < siblings.length; position += 1) {
        if (siblings[position] === container) {
            return position;
        }
    }

    return UNDOCUMENTED_CONTAINER_RANK;
}

/**
 * WE-M1.4.6 (AD-I02): the total order the documented traversal produces - an occurrence before anything below
 * it, and an occurrence's children visited container by container in `CHILD_CONTAINERS` order, each container in
 * its authored order. The parent kind is carried down the path as it descends, which is what makes the container
 * rank meaningful: the same container name can sit at a different position under a different kind.
 *
 * Comparing the container NAME instead ranks a block's containers alphabetically. That agrees with the traversal
 * for every standard block type, because the only standard block that nests two containers is a table, whose
 * `columns` come before its `rows` in both orders. It does not agree for an `ext:` extension block, which the
 * accepted validator permits to carry `blocks` alongside `items` or `rows`: there, a name comparison publishes
 * the `blocks` corrections before the corrections for containers the traversal visits first. Ranking through the
 * same table the walker uses keeps one ordering definition for every consumer that needs document order rather
 * than leaving each consumer to invent its own. A container the parent kind does not document ranks after the
 * documented ones, and two undocumented containers fall back to name comparison so the order stays total.
 */
export function compareDocumentOrder(first: StructuralPath, second: StructuralPath): number {
    const shared = first.length < second.length ? first.length : second.length;
    let parentKind = 'document';

    for (let index = 0; index < shared; index += 1) {
        const firstStep = first[index];
        const secondStep = second[index];

        if (firstStep.container !== secondStep.container) {
            const firstRank = containerRank(parentKind, firstStep.container);
            const secondRank = containerRank(parentKind, secondStep.container);

            if (firstRank !== secondRank) {
                return firstRank < secondRank ? -1 : 1;
            }

            return firstStep.container < secondStep.container ? -1 : 1;
        }

        if (firstStep.index !== secondStep.index) {
            return firstStep.index < secondStep.index ? -1 : 1;
        }

        if (Object.hasOwn(CONTAINER_CHILD, firstStep.container)) {
            parentKind = CONTAINER_CHILD[firstStep.container];
        }
    }

    if (first.length !== second.length) {
        return first.length < second.length ? -1 : 1;
    }

    return 0;
}

/**
 * The collision-free internal key of a structural path, or null when the path is not a well-formed
 * structural path. A container must be one of the containers the traversal can name and an index
 * must be a whole number, which is the same rule the accepted structural resolver applies before it
 * walks a path. Membership is an own-property test, so an inherited JavaScript property name such as
 * `constructor`, `toString` or `__proto__` is not in the vocabulary and is refused rather than
 * borrowed from the prototype chain. Because the container half of every pair is drawn from that
 * closed vocabulary, the `container:index;` rendering is injective: no container name can be written
 * that makes two different paths share a key, which is what the human-readable rendering above
 * cannot promise. The key carries no snapshot identity, exactly as a raw path does, so every reader
 * proves the qualifier separately.
 */
export function structuralPathKey(path: StructuralPath): string | null {
    let key = '';

    for (let index = 0; index < path.length; index += 1) {
        const step = path[index];

        if (!Object.hasOwn(CONTAINER_CHILD, step.container)) {
            return null;
        }

        if (!Number.isSafeInteger(step.index) || step.index < 0) {
            return null;
        }

        key = key + step.container + ':' + step.index + ';';
    }

    return key;
}

export interface TraversalNode {
    kind: string;
    container: string;
    childIndex: number;
    depth: number;
    address: SnapshotAddress;
    parent: SnapshotAddress | null;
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
