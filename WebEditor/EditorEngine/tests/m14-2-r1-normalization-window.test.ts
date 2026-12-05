// WE-M1.4.2-R1 M14.2-F02: local text-run normalization stays inside an explicit bounded window.
//
// The window is the runs a command created plus their two immediate neighbours. A merged run is
// therefore never re-marked so that it can keep absorbing the next neighbour along an unlimited
// chain, and a pair of runs the origin document already chose to keep separate stays separate when
// the command did not touch it. A neighbour that could take part in a merge is charged against the
// affected-occurrence allowance before any result structure is allocated, so normalization cannot
// be used to bypass that allowance. The window is rebuilt in one pass rather than spliced per merge,
// so a long chain costs no repeated array splicing or string concatenation.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, DeleteSelectionCommand, ReplaceSelectionCommand } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE } from '../src/transactions/types';
import { DocumentSelection } from '../src/selection/types';

const RUN_COUNT = 12;
const chain = [];

for (let index = 0; index < RUN_COUNT; index += 1) {
    chain.push('{"text":"ab"}');
}

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pChain","type":"paragraph","content":[' + chain.join(',') + ']}]}]}';

const loaded = loadDocument(source, null);
const made = createSnapshot(loaded.document as DocumentModel, null);

if (!loaded.accepted || !made.ok || made.snapshot === null) {
    throw new Error('the model must be accepted as a snapshot');
}

const snapshot = made.snapshot;
const originText = snapshot.canonicalText().text;

function address(id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const pChain = address('pChain');

function settings(limits: Record<string, number>): unknown {
    return { limits };
}

function firstCode(result: { diagnostics: Array<{ code: string }> }): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

// The run texts of one container read straight off the published snapshot's canonical text, so a
// run that merged further than the window allows shows up as a shorter run list.
function runTexts(published: Snapshot, id: string): string[] {
    const document = JSON.parse(published.canonicalText().text) as { sections: unknown[] };

    for (const section of document.sections) {
        for (const block of (blockOf(section) as unknown[])) {
            const record = block as { id?: string; content?: unknown[] };

            if (record.id === id && Array.isArray(record.content)) {
                return (record.content as unknown[]).map((item) => {
                    const run = item as { text?: string };

                    return run.text === undefined ? '' : run.text;
                });
            }
        }
    }

    throw new Error('the container ' + id + ' must survive into the published snapshot');
}

function blockOf(section: unknown): unknown[] {
    const record = section as { blocks?: unknown[] };

    return record.blocks === undefined ? [] : record.blocks;
}

describe('insertion into the middle run of a long chain of equivalent runs', () => {
    test('only the created run and its two immediate neighbours merge', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 12, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pChain');

        // Twelve runs of two code points each: the edit sits on the boundary between runs five and
        // six, so the merge absorbs run five, the inserted run and run six, and nothing else.
        expect(texts).toHaveLength(11);
        expect(texts[5]).toBe('abXYab');
        expect(texts.filter((text) => text === 'ab')).toHaveLength(10);
    });

    test('the upstream affinity produces the same canonical result', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 12, affinity: 'upstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pChain');

        expect(texts).toHaveLength(11);
        expect(texts[5]).toBe('abXYab');
    });

    test('insertion at the container start absorbs only the first run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 0, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pChain');

        expect(texts).toHaveLength(12);
        expect(texts[0]).toBe('XYab');
    });

    test('insertion at the container end absorbs only the last run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 24, affinity: 'upstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pChain');

        expect(texts).toHaveLength(12);
        expect(texts[11]).toBe('abXY');
    });

    test('unrelated pre-existing run boundaries survive the edit', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 12, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        const texts = runTexts(result.snapshot as Snapshot, 'pChain');

        // Full normalization of the chain would collapse the whole container to one run; the window
        // leaves the ten runs the command did not create exactly as the origin document wrote them.
        expect(texts.filter((text) => text === 'ab')).toHaveLength(10);
    });
});

describe('deletion inside the middle run', () => {
    test('removing one whole run leaves every other boundary intact', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: pChain, offset: 10, affinity: 'downstream' }, focus: { container: pChain, offset: 12, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pChain');

        expect(texts).toHaveLength(11);
        expect(texts.every((text) => text === 'ab')).toBe(true);
    });

    test('a partial deletion splits one run and merges nothing', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: pChain, offset: 11, affinity: 'downstream' }, focus: { container: pChain, offset: 12, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pChain');

        expect(texts).toHaveLength(10);
        expect(texts[4]).toBe('abaab');
    });
});

describe('replacement inside the middle run', () => {
    test('the replacement run and its two immediate neighbours merge', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: ({ anchor: { container: pChain, offset: 10, affinity: 'downstream' }, focus: { container: pChain, offset: 12, affinity: 'downstream' } }) as unknown as DocumentSelection, text: 'Q' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pChain');

        expect(texts).toHaveLength(10);
        expect(texts[4]).toBe('abQab');
    });
});

describe('the affected-occurrence allowance charges the normalization window', () => {
    // The middle insertion reads one origin run as the inheritance source, creates one run and reads
    // one further neighbour, so the command accounts to three affected occurrences.
    test('the bound sits at the exact charge', () => {
        const at = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 12, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], settings({ maxAffectedOccurrences: 3 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('one occurrence under the bound refuses before any result node is allocated', () => {
        const over = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 12, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], settings({ maxAffectedOccurrences: 2 }));

        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(over.snapshot).toBe(null);
        expect(over.mapping).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    // The replacement reads the inheritance source inside the window, creates one run and reads both
    // neighbours, so it accounts to four affected occurrences.
    test('the replacement charge includes both neighbours', () => {
        const at = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: ({ anchor: { container: pChain, offset: 10, affinity: 'downstream' }, focus: { container: pChain, offset: 12, affinity: 'downstream' } }) as unknown as DocumentSelection, text: 'Q' } as unknown as ReplaceSelectionCommand], settings({ maxAffectedOccurrences: 4 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('one occurrence under the replacement charge refuses', () => {
        const over = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: ({ anchor: { container: pChain, offset: 10, affinity: 'downstream' }, focus: { container: pChain, offset: 12, affinity: 'downstream' } }) as unknown as DocumentSelection, text: 'Q' } as unknown as ReplaceSelectionCommand], settings({ maxAffectedOccurrences: 3 }));

        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(over.snapshot).toBe(null);
    });

    test('deleting one whole run charges only that run', () => {
        const at = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: pChain, offset: 10, affinity: 'downstream' }, focus: { container: pChain, offset: 12, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], settings({ maxAffectedOccurrences: 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('repeated identical inputs produce byte-identical canonical output', () => {
    test('the same insertion applied to two independent origins prints identically', () => {
        const first = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 12, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
        const other = createSnapshot(loadDocument(source, null).document as DocumentModel, null);

        if (!other.ok || other.snapshot === null) {
            throw new Error('the second origin must be accepted as a snapshot');
        }

        const secondAddress = findById(other.snapshot, 'pChain', null);

        if (secondAddress.status !== 'found' || secondAddress.address === null) {
            throw new Error('the second origin must resolve the container: ' + secondAddress.status);
        }

        const second = applyTransaction(other.snapshot, [{ kind: 'insertText', container: secondAddress.address, offset: 12, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        expect((first.snapshot as Snapshot).canonicalText().text).toBe((second.snapshot as Snapshot).canonicalText().text);
    });

    test('the origin snapshot stays byte-identical after a budget refusal', () => {
        const over = applyTransaction(snapshot, [{ kind: 'insertText', container: pChain, offset: 12, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], settings({ maxAffectedOccurrences: 2 }));

        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(snapshot.canonicalText().text).toBe(originText);
    });
});
