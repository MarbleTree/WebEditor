// WE-M1.4.5-R1 closure patch (C01, C02).
//
// C01: a merge retires the occurrence standing at its `targetContainer` whether or not an earlier stage ever
// enumerated that occurrence. The occurrence ledger is populated lazily, so an original paragraph no earlier
// command shifted is absent from it, and reading ledger membership alone would retire that paragraph with no
// origin address. A merge of two untouched paragraphs - an ordinary single command - would then publish no
// retired address at all.
//
// C02: the published net `addressCorrections` list is ordered by ORIGIN document order, the ordering the accepted
// single-command behaviour already produced. Ledger insertion order is first-encounter order, which is deterministic
// but follows the accident of command sequencing.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping, mapPosition, mapSelection } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition } from '../src/selection/types';
import { TRANSACTION_STATUS, TransactionMapping, MAPPING_STATUS } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const threeSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}',
);

// p2 and p3 sit inside a list item, so a shift of the list block has to carry every ID-bearing descendant with it.
const nestedSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"L","type":"list","items":[{"id":"i1","blocks":[' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}' +
    ']}]}',
);

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics) + ' / ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

const three = own(threeSource);
const nested = own(nestedSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function pathOf(container: SnapshotAddress | null): string {
    if (container === null) {
        return '-';
    }

    return container.path.map((step) => step.container + ':' + step.index).join('/');
}

function insertText(snapshotToRead: Snapshot, id: string, offset: number, text: string): unknown {
    return { kind: 'insertText', container: addressIn(snapshotToRead, id), offset, affinity: 'downstream', text };
}

function splitBlock(snapshotToRead: Snapshot, id: string, offset: number, newId: string): unknown {
    return { kind: 'splitBlock', container: addressIn(snapshotToRead, id), offset, affinity: 'downstream', newId };
}

function mergeBlocks(snapshotToRead: Snapshot, first: string, second: string): unknown {
    return { kind: 'mergeBlocks', first: addressIn(snapshotToRead, first), second: addressIn(snapshotToRead, second) };
}

function mergeOnto(snapshotToRead: Snapshot, first: string, second: SnapshotAddress): unknown {
    return { kind: 'mergeBlocks', first: addressIn(snapshotToRead, first), second };
}

function published(result: ReturnType<typeof applyTransaction>): Snapshot {
    if (result.snapshot === null) {
        throw new Error('a changed transaction must publish a snapshot');
    }

    return result.snapshot;
}

function mappingOf(result: ReturnType<typeof applyTransaction>): TransactionMapping {
    if (result.mapping === null || !isOwnedMapping(result.mapping)) {
        throw new Error('a changed transaction must publish an engine-owned mapping');
    }

    return result.mapping;
}

function stepShape(mapping: TransactionMapping): string[] {
    return mapping.steps.map((step) => step.kind + ' ' + pathOf(step.container) + '>' + pathOf(step.targetContainer));
}

function correctionShape(mapping: TransactionMapping): string[] {
    return mapping.addressCorrections.map((correction) => pathOf(correction.origin) + '>' + pathOf(correction.result));
}

function positionIn(snapshotToRead: Snapshot, id: string, offset: number): DocumentPosition {
    return { container: addressIn(snapshotToRead, id), offset, affinity: 'downstream' } as DocumentPosition;
}

/** The authored id a published address names, read back through the snapshot that qualifies it. */
function idAt(snapshotToQuery: Snapshot, path: string): string {
    for (const id of ['p1', 'p2', 'p3', 'pU', 'pV', 'pT', 'L', 'i1']) {
        if (pathOf(addressIn(snapshotToQuery, id)) === path) {
            return id;
        }
    }

    return '?';
}

describe('C01: a merge retires an occurrence the ledger never enumerated', () => {
    test('a single-command merge of two paragraphs no earlier command touched names the retired paragraph', () => {
        const result = applyTransaction(three, [mergeBlocks(three, 'p1', 'p2')], null);
        const mapping = mappingOf(result);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(stepShape(mapping)).toEqual(['merge sections:0/blocks:0>sections:0/blocks:1']);

        const target = mapping.steps[0].targetContainer;
        expect(target !== null).toBe(true);
        expect(target === null ? '' : target.snapshotId).toBe(three.identity);
        expect(pathOf(target)).toBe(pathOf(addressIn(three, 'p2')));
    });

    test('a merge after a text-only command still names the retired paragraph origin address', () => {
        const result = applyTransaction(three, [insertText(three, 'p1', 1, 'X'), mergeBlocks(three, 'p2', 'p3')], null);
        const mapping = mappingOf(result);

        expect(stepShape(mapping)).toEqual([
            'insert sections:0/blocks:0>-',
            'merge sections:0/blocks:1>sections:0/blocks:2',
        ]);

        const target = mapping.steps[1].targetContainer;
        expect(target === null ? '-' : pathOf(target)).toBe(pathOf(addressIn(three, 'p3')));
        expect(target === null ? '' : target.snapshotId).toBe(three.identity);
    });

    test('a merge after an unrelated structural command keeps the address it already published', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), mergeBlocks(three, 'p2', 'p3')], null);

        expect(stepShape(mappingOf(result))).toEqual([
            'split sections:0/blocks:0>sections:0/blocks:1',
            'merge sections:0/blocks:1>sections:0/blocks:2',
        ]);
    });

    test('a merge target an earlier command shifted and enumerated resolves to the authored occurrence', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), mergeBlocks(three, 'p2', 'p3')], null);
        const target = mappingOf(result).steps[1].targetContainer;

        // The split moved p3 to blocks:3 at that stage, but the published address is p3's ORIGIN address, which is
        // what the ledger keeps rather than the stage-relative path the merge actually read.
        expect(pathOf(target)).toBe('sections:0/blocks:2');
        expect(idAt(three, 'sections:0/blocks:2')).toBe('p3');
    });

    test('a retired merge target never appears among the surviving net corrections', () => {
        const result = applyTransaction(three, [mergeBlocks(three, 'p1', 'p2')], null);
        const mapping = mappingOf(result);

        expect(correctionShape(mapping)).toEqual(['sections:0/blocks:2>sections:0/blocks:1']);

        for (const correction of mapping.addressCorrections) {
            expect(pathOf(correction.origin)).not.toBe('sections:0/blocks:1');
        }
    });

    test('a retired paragraph inside a shifted ancestor is excluded along with its descendants', () => {
        const result = applyTransaction(nested, [splitBlock(nested, 'p1', 2, 'pU'), mergeBlocks(nested, 'p2', 'p3')], null);
        const mapping = mappingOf(result);

        // The split enumerated the list block and every ID-bearing path below it; the merge then retired p3, so
        // p3's own correction drops out while the ancestors and p2 survive.
        expect(correctionShape(mapping)).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:1/items:0>sections:0/blocks:2/items:0',
            'sections:0/blocks:1/items:0/blocks:0>sections:0/blocks:2/items:0/blocks:0',
        ]);
        expect(pathOf(mapping.steps[1].targetContainer)).toBe('sections:0/blocks:1/items:0/blocks:1');
    });

    test('no working-view token reaches a published merge address', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), mergeBlocks(three, 'p2', 'p3')], null);
        const mapping = mappingOf(result);
        const identities = new Set<string>([three.identity, published(result).identity]);

        for (const step of mapping.steps) {
            if (step.container !== null) {
                expect(identities.has(step.container.snapshotId)).toBe(true);
            }

            if (step.targetContainer !== null) {
                expect(identities.has(step.targetContainer.snapshotId)).toBe(true);
            }
        }

        for (const correction of mapping.addressCorrections) {
            expect(identities.has(correction.origin.snapshotId)).toBe(true);
            expect(identities.has(correction.result.snapshotId)).toBe(true);
        }

        expect(identities.size).toBe(2);
    });

    test('a position and a selection inside a merge-retired paragraph map into the surviving paragraph', () => {
        const result = applyTransaction(three, [mergeBlocks(three, 'p1', 'p2')], null);
        const mapping = mappingOf(result);

        const mapped = mapPosition(mapping, positionIn(three, 'p2', 2), null);
        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(pathOf(mapped.position === null ? null : mapped.position.container)).toBe('sections:0/blocks:0');
        expect(mapped.position === null ? -1 : mapped.position.offset).toBe(8);

        const mappedSelection = mapSelection(mapping, {
            anchor: positionIn(three, 'p2', 1),
            focus: positionIn(three, 'p2', 3),
        } as never, null);
        expect(mappedSelection.status).toBe(MAPPING_STATUS.ok);
        expect(mappedSelection.selection === null ? -1 : mappedSelection.selection.anchor.offset).toBe(7);
        expect(mappedSelection.selection === null ? -1 : mappedSelection.selection.focus.offset).toBe(9);
    });

    test('a paragraph this transaction created cannot be handed to a merge as a retired target', () => {
        const created = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU')], null);
        const tail = addressIn(published(created), 'pU');

        // The tail has no origin address, so no command over the origin can name it. Refusing is what keeps the
        // retired field from ever carrying a fabricated origin address for created content.
        const result = applyTransaction(three, [mergeOnto(three, 'p1', tail)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.mismatch);
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
    });

    test('a merge that cannot apply publishes no snapshot and no mapping', () => {
        const nonAdjacent = applyTransaction(three, [mergeBlocks(three, 'p1', 'p3')], null);
        expect(nonAdjacent.status).toBe(TRANSACTION_STATUS.refused);
        expect(nonAdjacent.snapshot).toBeNull();
        expect(nonAdjacent.mapping).toBeNull();

        const failingSecond = applyTransaction(three, [mergeBlocks(three, 'p1', 'p2'), insertText(three, 'p3', 99, 'X')], null);
        expect(failingSecond.status).toBe(TRANSACTION_STATUS.invalid);
        expect(failingSecond.snapshot).toBeNull();
        expect(failingSecond.mapping).toBeNull();
    });

    test('a single-command merge keeps the accepted step and correction shape', () => {
        const result = applyTransaction(three, [mergeBlocks(three, 'p1', 'p2')], null);
        const mapping = mappingOf(result);
        const step = mapping.steps[0];

        expect(mapping.originSnapshotId).toBe(three.identity);
        expect(mapping.resultSnapshotId).toBe(published(result).identity);
        expect(step.kind).toBe('merge');
        expect(step.container === null ? '' : step.container.snapshotId).toBe(three.identity);
        expect(step.removedLength).toBe(0);
        expect(step.insertedLength).toBe(0);
        // A merge concatenates the two inline collections in logical order without coalescing the runs, which is
        // the accepted WE-M1.4.3 Q7 behaviour.
        expect(published(result).canonicalText().text).toContain('{"type":"text","text":"abcdef"},{"type":"text","text":"ghij"}');
    });
});

describe('C02: the published net corrections are in origin document order', () => {
    test('a later paragraph split before an earlier one still reports the earlier paragraph first', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p2', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU')], null);

        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:2>sections:0/blocks:4',
        ]);
    });

    test('correction stages encountered in non-document order compose into one ordered list', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p3', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU')], null);

        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:2>sections:0/blocks:3',
        ]);
    });

    test('nested descendant corrections stay ordered behind the ancestor they hang from', () => {
        const result = applyTransaction(nested, [splitBlock(nested, 'p2', 2, 'pT'), splitBlock(nested, 'p1', 2, 'pU')], null);
        const final = published(result);

        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:1/items:0>sections:0/blocks:2/items:0',
            'sections:0/blocks:1/items:0/blocks:0>sections:0/blocks:2/items:0/blocks:0',
            'sections:0/blocks:1/items:0/blocks:1>sections:0/blocks:2/items:0/blocks:2',
        ]);
        expect(pathOf(addressIn(final, 'p3'))).toBe('sections:0/blocks:2/items:0/blocks:2');
    });

    test('the net order is deterministic for the same commands', () => {
        const commands = [splitBlock(three, 'p3', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU'), mergeBlocks(three, 'p2', 'p3')];
        const first = mappingOf(applyTransaction(three, commands, null));
        const second = mappingOf(applyTransaction(three, commands, null));

        expect(correctionShape(first)).toEqual(correctionShape(second));
        expect(stepShape(first)).toEqual(stepShape(second));
    });

    test('an occurrence a later stage reaches keeps one entry and its own origin address', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), splitBlock(three, 'p2', 2, 'pV')], null);
        const mapping = mappingOf(result);

        // The second split's correction group reaches p3, which the first split already put in the ledger. It keeps
        // its single entry and its own origin address, and is now genuinely enumerated. The tail the first split
        // created is followed through the second stage - the step that created it names where it ends up - but it
        // has no origin address, so it never enters the net list.
        expect(correctionShape(mapping)).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:2>sections:0/blocks:4',
        ]);
        expect(stepShape(mapping)).toEqual([
            'split sections:0/blocks:0>sections:0/blocks:1',
            'split sections:0/blocks:1>sections:0/blocks:3',
        ]);
        expect(mapping.steps[0].targetContainer === null ? '' : mapping.steps[0].targetContainer.snapshotId).toBe(published(result).identity);
    });

    test('every published correction names the same authored occurrence on both sides', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p3', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU'), mergeBlocks(three, 'p2', 'p3')], null);
        const mapping = mappingOf(result);
        const final = published(result);

        expect(mapping.addressCorrections.length).toBeGreaterThan(0);

        for (const correction of mapping.addressCorrections) {
            const originPath = pathOf(correction.origin);
            const resultPath = pathOf(correction.result);

            expect(correction.origin.snapshotId).toBe(three.identity);
            expect(correction.result.snapshotId).toBe(final.identity);
            expect(idAt(three, originPath)).toBe(idAt(final, resultPath));
            expect(idAt(three, originPath)).not.toBe('?');
        }
    });

    test('the enumeration allowance is charged for the work done, not for the shorter ordered list', () => {
        const commands = [splitBlock(three, 'p2', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU')];

        const exact = applyTransaction(three, commands, { limits: { maxAddressCorrections: 4 } });
        const below = applyTransaction(three, commands, { limits: { maxAddressCorrections: 3 } });

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(correctionShape(mappingOf(exact)).length).toBe(2);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(below.snapshot).toBeNull();
        expect(below.mapping).toBeNull();
    });
});
