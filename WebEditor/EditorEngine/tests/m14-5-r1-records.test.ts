// WE-M1.4.5-R1 (F02, F03): a multi-command transaction records each stage in the coordinate space that existed
// while it ran, and publishes an address only under a snapshot that actually names it. The net origin -> result
// correction list is composed through an OCCURRENCE ledger, so a container an earlier command created is never
// published as if it had an origin address, and a container a later command retired is never published as a
// surviving correction.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { TRANSACTION_STATUS, TransactionMapping, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const threeSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}',
);

// p2 and p3 sit inside a list item, so their addresses carry four steps and a shift of the list block has to
// carry every ID-bearing descendant with it.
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

function insertText(snapshotToRead: Snapshot, id: string, offset: number, text: string): unknown {
    return { kind: 'insertText', container: addressIn(snapshotToRead, id), offset, affinity: 'downstream', text };
}

function splitBlock(snapshotToRead: Snapshot, id: string, offset: number, newId: string): unknown {
    return { kind: 'splitBlock', container: addressIn(snapshotToRead, id), offset, affinity: 'downstream', newId };
}

function mergeBlocks(snapshotToRead: Snapshot, first: string, second: string): unknown {
    return { kind: 'mergeBlocks', first: addressIn(snapshotToRead, first), second: addressIn(snapshotToRead, second) };
}

function settings(limits: Record<string, number>): unknown {
    return { limits };
}

function published(result: TransactionResult): Snapshot {
    if (result.snapshot === null) {
        throw new Error('a changed transaction must publish a snapshot');
    }

    return result.snapshot;
}

function mappingOf(result: TransactionResult): { steps: { kind: string; container: SnapshotAddress | null; targetContainer: SnapshotAddress | null }[]; addressCorrections: { origin: SnapshotAddress; result: SnapshotAddress }[]; originSnapshotId: string; resultSnapshotId: string } {
    if (result.mapping === null || !isOwnedMapping(result.mapping)) {
        throw new Error('a changed transaction must publish an engine-owned mapping');
    }

    return result.mapping as never;
}

function pathOf(container: SnapshotAddress | null): string {
    if (container === null) {
        return '-';
    }

    return container.path.map((step) => step.container + ':' + step.index).join('/');
}

function textOf(snapshotToRead: Snapshot, id: string): string {
    const document = JSON.parse(snapshotToRead.canonicalText().text) as { sections: { blocks?: unknown[] }[] };
    let found = '';

    const walk = (blocks: unknown[] | undefined): void => {
        for (const entry of blocks ?? []) {
            const block = entry as { id?: string; content?: { text?: string }[]; items?: { blocks?: unknown[] }[] };

            if (block.id === id) {
                found = (block.content ?? []).reduce((text, run) => text + ((run as { text?: string }).text ?? ''), '');
                return;
            }

            for (const item of block.items ?? []) {
                walk((item as { blocks?: unknown[] }).blocks as unknown[] | undefined);
            }
        }
    };

    for (const section of document.sections) {
        walk(section.blocks);
    }

    return found;
}

/** Every published step as `kind container>target`, readable enough to pin the ownership claims. */
function stepShape(mapping: ReturnType<typeof mappingOf>): string[] {
    return mapping.steps.map((step) => step.kind + ' ' + pathOf(step.container) + '>' + pathOf(step.targetContainer));
}

/** Every published net correction as `origin>result`. */
function correctionShape(mapping: ReturnType<typeof mappingOf>): string[] {
    return mapping.addressCorrections.map((correction) => pathOf(correction.origin) + '>' + pathOf(correction.result));
}

describe('a published address is qualified by the snapshot that actually names it', () => {
    test('a stage-relative path that names unrelated origin content resolves to the true origin address', () => {
        // Splitting p1 moves p2 to blocks:2, which is the path p3 holds in the origin. The second split ran at
        // that stage-relative path, so stamping it with the origin identity would name p3.
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), splitBlock(three, 'p2', 2, 'pT')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        expect(stepShape(mappingOf(result))).toEqual([
            'split sections:0/blocks:0>sections:0/blocks:1',
            'split sections:0/blocks:1>sections:0/blocks:3',
        ]);
    });

    test('a created container that shifts again is named by its final result address', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p2', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU')], null);
        const final = published(result);

        // The split recorded its tail at blocks:2, the path it held at that moment; the later split moved it.
        expect(pathOf(mappingOf(result).steps[0].targetContainer)).toBe(pathOf(addressIn(final, 'pT')));
        expect(pathOf(mappingOf(result).steps[0].targetContainer)).toBe('sections:0/blocks:3');
        expect(textOf(final, 'pT')).toBe('ij');
    });

    test('a later command acts on a container an earlier command shifted', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), insertText(three, 'p2', 2, 'X')], null);
        const final = published(result);

        expect(textOf(final, 'p2')).toBe('ghXij');
        expect(stepShape(mappingOf(result))).toEqual([
            'split sections:0/blocks:0>sections:0/blocks:1',
            'insert sections:0/blocks:1>-',
        ]);
    });

    test('a later command acts on a split-created tail through a legitimately mapped origin position', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p2', 2, 'pT'), insertText(three, 'p2', 3, 'X')], null);
        const final = published(result);

        expect(textOf(final, 'pT')).toBe('iXj');
        expect(textOf(final, 'p2')).toBe('gh');
        // The origin caret p2@3 legitimately maps INTO the created tail, so the edit happened in content this
        // transaction created. The origin snapshot has no name for that content, so the step's container is qualified
        // by the RESULT snapshot at the address the tail actually holds there - not by p2's origin address, which
        // would name the retained head the edit did not touch.
        expect(stepShape(mappingOf(result))).toEqual([
            'split sections:0/blocks:1>sections:0/blocks:2',
            'insert sections:0/blocks:2>-',
        ]);
        const tailContainer = mappingOf(result).steps[1].container;
        expect(tailContainer !== null && tailContainer.snapshotId === final.identity).toBe(true);
    });

    test('a merge retires a container whose stage-relative path does not exist in the origin', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), mergeBlocks(three, 'p2', 'p3')], null);

        // The merge ran at the stage-relative pair blocks:2 / blocks:3, which names p1's created tail and p2 in the
        // origin. Both operands are genuine origin occurrences, so each is published under its own origin address:
        // the retained paragraph is p2 (origin blocks:1) and the retired one is p3 (origin blocks:2).
        expect(stepShape(mappingOf(result))).toEqual([
            'split sections:0/blocks:0>sections:0/blocks:1',
            'merge sections:0/blocks:1>sections:0/blocks:2',
        ]);
        expect(textOf(published(result), 'p2')).toBe('ghijklmn');
    });

    test('no published address carries a transaction-local identity', () => {
        // The split moves p3, the two inserts work in moved and unmoved containers, and the merge retires a paragraph
        // an earlier command shifted, so every published address kind appears at once.
        const result = applyTransaction(three, [
            splitBlock(three, 'p2', 2, 'pT'),
            insertText(three, 'p1', 1, 'X'),
            insertText(three, 'p3', 1, 'Y'),
            mergeBlocks(three, 'p1', 'p2'),
        ], null);

        const final = published(result);
        const mapping = mappingOf(result);

        expect(mapping.originSnapshotId).toBe(three.identity);
        expect(mapping.resultSnapshotId).toBe(final.identity);

        for (const step of mapping.steps) {
            if (step.container !== null) {
                expect([three.identity, final.identity]).toContain(step.container.snapshotId);
            }

            if (step.targetContainer !== null) {
                expect([three.identity, final.identity]).toContain(step.targetContainer.snapshotId);
            }
        }

        for (const correction of mapping.addressCorrections) {
            expect(correction.origin.snapshotId).toBe(three.identity);
            expect(correction.result.snapshotId).toBe(final.identity);
        }
    });

    test('the published step and correction records stay frozen and engine-owned', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p2', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU')], null);
        const mapping = result.mapping as TransactionMapping;

        expect(Object.isFrozen(mapping.steps)).toBe(true);
        expect(Object.isFrozen(mapping.steps[0])).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections)).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections[0])).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections[0].origin.path)).toBe(true);
    });

    test('a single command keeps the accepted single-command record shape', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pT')], null);

        expect(stepShape(mappingOf(result))).toEqual(['split sections:0/blocks:0>sections:0/blocks:1']);
        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:2>sections:0/blocks:3',
        ]);
    });

    test('the same command list produces the same canonical bytes and the same records', () => {
        const commands = [splitBlock(three, 'p2', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU'), insertText(three, 'p3', 1, 'X')];

        const first = applyTransaction(three, commands, null);
        const second = applyTransaction(three, commands, null);

        expect(published(first).canonicalText().text).toBe(published(second).canonicalText().text);
        expect(stepShape(mappingOf(first))).toEqual(stepShape(mappingOf(second)));
        expect(correctionShape(mappingOf(first))).toEqual(correctionShape(mappingOf(second)));
    });
});

describe('net corrections carry occurrence provenance', () => {
    test('a split-created tail shifted by a later split never gets an origin address', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p2', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU')], null);

        // pT occupied blocks:2, the origin path p3 held, and was then shifted again. Only the two genuine origin
        // occurrences appear, each followed to where it actually ends up. WE-M1.4.5-R1 closure (C02) orders the
        // published list by ORIGIN document path rather than by ledger insertion order: first-encounter order is
        // deterministic but follows the accident of command sequencing, and the accepted ordering guarantee - the one
        // a single command already produced - is document order, so p2 comes first even though only the second split
        // enumerated it.
        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:2>sections:0/blocks:4',
        ]);
    });

    test('a split at the last origin paragraph followed by a structural shift keeps provenance straight', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p3', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU')], null);
        const final = published(result);

        expect(textOf(final, 'p3')).toBe('kl');
        expect(textOf(final, 'pT')).toBe('mn');
        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:2>sections:0/blocks:3',
        ]);
        expect(pathOf(addressIn(final, 'pT'))).toBe('sections:0/blocks:4');
    });

    test('an origin path reused by a created occurrence is not published as that occurrence', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), splitBlock(three, 'p2', 2, 'pT')], null);

        // pU took blocks:1, the origin path p2 held. The correction for blocks:1 belongs to p2, whose own
        // origin address is blocks:1, so the published entry names p2 and lands where p2 actually is.
        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:2>sections:0/blocks:4',
        ]);
        expect(pathOf(addressIn(published(result), 'pU'))).toBe('sections:0/blocks:1');
    });

    test('a corrected origin occurrence a later merge retires drops out of the net list', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pU'), mergeBlocks(three, 'p2', 'p3')], null);

        // p3 was enumerated by the split's corrections and then retired by the merge, so it has no result address.
        expect(correctionShape(mappingOf(result))).toEqual(['sections:0/blocks:1>sections:0/blocks:2']);
    });

    test('several adjacent sibling shifts compose into one destination per surviving occurrence', () => {
        const result = applyTransaction(three, [
            splitBlock(three, 'p1', 2, 'pU'),
            splitBlock(three, 'p2', 2, 'pT'),
            splitBlock(three, 'p3', 2, 'pV'),
        ], null);
        const final = published(result);

        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:2>sections:0/blocks:4',
        ]);
        expect(pathOf(addressIn(final, 'p3'))).toBe('sections:0/blocks:4');
        expect(textOf(final, 'pV')).toBe('mn');
    });

    test('a nested descendant correction names the descendant, not only its shifted ancestor', () => {
        const result = applyTransaction(nested, [splitBlock(nested, 'p1', 2, 'pU')], null);
        const final = published(result);

        expect(correctionShape(mappingOf(result))).toEqual([
            'sections:0/blocks:1>sections:0/blocks:2',
            'sections:0/blocks:1/items:0>sections:0/blocks:2/items:0',
            'sections:0/blocks:1/items:0/blocks:0>sections:0/blocks:2/items:0/blocks:0',
            'sections:0/blocks:1/items:0/blocks:1>sections:0/blocks:2/items:0/blocks:1',
        ]);
        expect(pathOf(addressIn(final, 'p3'))).toBe('sections:0/blocks:2/items:0/blocks:1');
    });

    test('a surviving occurrence that ends where it began publishes an identity correction', () => {
        const result = applyTransaction(three, [splitBlock(three, 'p2', 2, 'pT'), mergeBlocks(three, 'p1', 'p2')], null);

        // p3 moved down twice - once by the split, once by the merge's retirement - and lands back on blocks:2.
        expect(correctionShape(mappingOf(result))).toEqual(['sections:0/blocks:2>sections:0/blocks:2']);
    });

    test('a correction group holding created and surviving occurrences charges every shift it made', () => {
        const commands = [splitBlock(three, 'p2', 2, 'pT'), splitBlock(three, 'p1', 2, 'pU')];

        // Four corrections were enumerated across the two stages, but only two survive as origin -> result entries,
        // so the allowance is charged against the work done rather than the shorter published list.
        const exact = applyTransaction(three, commands, settings({ maxAddressCorrections: 4 }));
        const below = applyTransaction(three, commands, settings({ maxAddressCorrections: 3 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(correctionShape(mappingOf(exact)).length).toBe(2);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(below.snapshot).toBeNull();
        expect(below.mapping).toBeNull();
    });
});
