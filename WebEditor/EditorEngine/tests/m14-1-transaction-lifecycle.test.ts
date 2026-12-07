// WE-M1.4.1 (AD-01, AD-02, AD-12): transaction lifecycle, command vocabulary and budgets.
//
// WE-M1.4.2 fills step 10 for the three authorized text commands, so a single `insertText`,
// `deleteSelection` or `replaceSelection` over one supported text-bearing container now executes and
// publishes a changed snapshot. The primitive-unavailable outcome this suite used to pin for those
// commands is therefore replaced by the execution outcome; WE-M1.4.5 replaces it for every command list
// holding more than one command as well, since atomic multi-command execution is now implemented. What
// remains pinned here is the command budget itself: a list beyond the allowance refuses before normalization.
// An empty command list stays a committed no-change that hands back the origin snapshot's own identity.
// What is not pinned here is a changed result: no snapshot, mapping or working copy may escape a
// refusal, and nothing about a refusal may touch the snapshot the caller was given.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, DocumentSelection } from '../src/selection/types';
import {
    TRANSACTION_STATUS,
    TRANSACTION_CODE,
    TransactionMapping,
    TransactionResult,
} from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);
const other = own(source);

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const p1 = address(snapshot, 'p1');
const p2 = address(snapshot, 'p2');

function insertText(container: SnapshotAddress, offset: number, text: string): unknown {
    return { kind: 'insertText', container, offset, affinity: 'downstream', text };
}

function selectionOf(container: SnapshotAddress, start: number, end: number): DocumentSelection {
    return {
        anchor: { container, offset: start, affinity: 'downstream' } as unknown as DocumentPosition,
        focus: { container, offset: end, affinity: 'downstream' } as unknown as DocumentPosition,
    } as unknown as DocumentSelection;
}

function codes(result: TransactionResult): string[] {
    return result.diagnostics.map((finding) => finding.code);
}

function snapshotFingerprint(target: Snapshot): string {
    const printed = target.canonicalText();

    return target.identity + '|' + target.revision + '|' + (printed.ok ? printed.text : 'unprintable');
}

const before = snapshotFingerprint(snapshot);

describe('an empty command list is a committed no-change', () => {
    const result = applyTransaction(snapshot, [], null);

    test('the outcome is no-change', () => {
        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
    });

    test('the origin snapshot itself is handed back', () => {
        expect(Object.is(result.snapshot, snapshot)).toBe(true);
    });

    test('no snapshot is manufactured because a transaction was requested', () => {
        expect(result.snapshot === null).toBe(false);
        expect((result.snapshot as Snapshot).identity).toBe(snapshot.identity);
        expect((result.snapshot as Snapshot).revision).toBe(snapshot.revision);
    });

    test('no command ran', () => {
        expect(result.commandsApplied).toBe(0);
    });

    test('the mapping is published through the authorized path and binds the snapshot twice', () => {
        const mapping = result.mapping as TransactionMapping;
        expect(isOwnedMapping(result.mapping)).toBe(true);
        expect(mapping.originSnapshotId).toBe(snapshot.identity);
        expect(mapping.resultSnapshotId).toBe(snapshot.identity);
        expect(mapping.steps.length).toBe(0);
        expect(mapping.addressCorrections.length).toBe(0);
    });

    test('the mapping is immutable', () => {
        const mapping = result.mapping as TransactionMapping;
        expect(Object.isFrozen(mapping)).toBe(true);
        expect(Object.isFrozen(mapping.steps)).toBe(true);
    });

    test('the origin snapshot is unchanged', () => {
        expect(snapshotFingerprint(snapshot)).toBe(before);
    });
});

describe('a validated command list executes through the authorized primitives', () => {
    test('a single insertion executes and publishes a result', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 2, 'x')], null);
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(codes(result)).toEqual([]);
        expect(result.snapshot === null).toBe(false);
        expect(result.snapshot === snapshot).toBe(false);
        expect(isOwnedMapping(result.mapping)).toBe(true);
        expect(result.commandsApplied).toBe(1);
    });

    // WE-M1.4.5: this case used to pin a multi-command list as refused with primitiveUnavailable. Multi-command
    // execution is authorized now, so the case pins the composition instead: the two commands run in the supplied
    // order against one private working copy, and the transaction publishes one result snapshot and one mapping.
    test('a multi-command transaction executes and publishes one result', () => {
        const result = applyTransaction(snapshot, [
            insertText(p1, 0, 'a'),
            { kind: 'deleteSelection', selection: selectionOf(p1, 1, 3) } as unknown,
        ], null);
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.snapshot === null).toBe(false);
        expect(result.snapshot === snapshot).toBe(false);
        expect(isOwnedMapping(result.mapping)).toBe(true);
        expect(result.commandsApplied).toBe(2);
    });

    test('the working copy is bounded by the resolved allowance', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 1, 'q')], { limits: { maxWorkingCopyNodes: snapshot.structuralNodeCount() + 16 } });
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(codes(result)).toEqual([]);
    });

    test('the origin snapshot is unchanged by a refusal', () => {
        expect(snapshotFingerprint(snapshot)).toBe(before);
    });
});

describe('an unowned snapshot is refused before a field is read', () => {
    const impostors: unknown[] = [{}, [], null, 0, 'snapshot', { identity: snapshot.identity, revision: 0 }];

    for (let index = 0; index < impostors.length; index += 1) {
        test('impostor ' + index + ' refuses with the snapshot-ownership code', () => {
            const result = applyTransaction(impostors[index], [], null);
            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(codes(result)).toEqual([TRANSACTION_CODE.unowned]);
            expect(result.snapshot).toBe(null);
            expect(result.mapping).toBe(null);
        });
    }
});

describe('a malformed option record cannot widen, default or bypass a budget', () => {
    const malformed: unknown[] = [
        { oops: 1 },
        { limits: { bogus: 5 } },
        { limits: { maxCommands: 0 } },
        { limits: { maxCommands: 5000 } },
        { limits: { maxCommands: 2.5 } },
        { limits: { maxCommands: '2' } },
        { maxDiagnostics: 0 },
        { maxDiagnostics: 4096 },
        { revision: -1 },
        { revision: 1.5 },
        [],
        'limits',
    ];

    for (let index = 0; index < malformed.length; index += 1) {
        test('malformed settings ' + index + ' refuses rather than defaulting', () => {
            const result = applyTransaction(snapshot, [], malformed[index]);
            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(result.diagnostics.length > 0).toBe(true);
            expect(result.snapshot).toBe(null);
            expect(result.mapping).toBe(null);
        });
    }

    test('a null option record is the documented default', () => {
        const result = applyTransaction(snapshot, [], null);
        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
    });

    test('an omitted allowance inside a well-formed record is the documented default', () => {
        const result = applyTransaction(snapshot, [], { limits: { maxCommands: null } });
        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
    });
});

describe('the command budget is charged before any command is copied', () => {
    const one = insertText(p1, 1, 'a');
    const two = insertText(p1, 2, 'b');
    const three = insertText(p1, 3, 'c');

    test('a list at the command boundary is accepted', () => {
        const result = applyTransaction(snapshot, [one, two], { limits: { maxCommands: 2 } });
        expect(codes(result)).toEqual([]);
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('one command beyond the boundary refuses before normalization', () => {
        const result = applyTransaction(snapshot, [one, two, three], { limits: { maxCommands: 2 } });
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.budgetExceeded]);
    });

    test('the default command budget accepts an ordinary list', () => {
        const result = applyTransaction(snapshot, [one, two, three], null);
        expect(codes(result)).toEqual([]);
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('an oversized command list refuses without allocating its normalized form', () => {
        const oversized: unknown[] = [];

        for (let index = 0; index < 300; index += 1) {
            oversized.push(insertText(p1, 1, 'z'));
        }

        const result = applyTransaction(snapshot, oversized, null);
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.budgetExceeded]);
    });
});

describe('the inserted-text budget is charged before a working copy exists', () => {
    test('an insertion at the code-point boundary is accepted', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 1, 'abc')], { limits: { maxInsertedCodePoints: 3 } });
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(codes(result)).toEqual([]);
    });

    test('one code point beyond the boundary refuses', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 1, 'abcd')], { limits: { maxInsertedCodePoints: 3 } });
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.budgetExceeded]);
    });

    test('the budget counts code points, so an astral insertion costs one', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 1, '😀')], { limits: { maxInsertedCodePoints: 1 } });
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(codes(result)).toEqual([]);
    });

    test('several insertions charge the same budget', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 1, 'ab'), insertText(p1, 2, 'cd')], { limits: { maxInsertedCodePoints: 3 } });
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.budgetExceeded]);
    });
});

describe('the working-copy budget is charged before the copy is allocated', () => {
    const nodes = snapshot.structuralNodeCount();

    test('a copy allowance that cannot hold the canonical copy refuses with the reader diagnostics', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 1, 'a')], { limits: { maxWorkingCopyNodes: nodes } });
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.workingCopyUnavailable]);
    });

    test('a copy allowance above the document size is accepted', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 1, 'a')], { limits: { maxWorkingCopyNodes: nodes + 16 } });
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(codes(result)).toEqual([]);
    });

    test('one node below the document size refuses before any copy exists', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 1, 'a')], { limits: { maxWorkingCopyNodes: nodes - 1 } });
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.workingCopyUnavailable]);
    });

    test('a copy allowance cannot exceed the allowance the snapshot was built to hold', () => {
        const result = applyTransaction(snapshot, [], { limits: { maxWorkingCopyNodes: 1000000 } });
        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
    });
});

describe('commands outside the authorized vocabulary refuse', () => {
    test('an unknown command kind is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteText', selection: selectionOf(p1, 1, 2) }], null);
        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(codes(result)).toEqual([TRANSACTION_CODE.commandKindUnknown]);
    });

    test('a field the vocabulary never defines is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 1, affinity: 'downstream', text: 'a', undo: true }], null);
        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(codes(result)).toEqual([TRANSACTION_CODE.commandInvalid]);
    });

    test('a command that is not a record is refused', () => {
        const result = applyTransaction(snapshot, ['insertText'], null);
        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(codes(result)).toEqual([TRANSACTION_CODE.commandInvalid]);
    });

    test('a command list that is not an array is refused', () => {
        const result = applyTransaction(snapshot, { kind: 'insertText' }, null);
        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(codes(result)).toEqual([TRANSACTION_CODE.commandListInvalid]);
    });

    test('a malformed logical offset is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: -1, affinity: 'downstream', text: 'a' }], null);
        expect(codes(result)).toEqual([TRANSACTION_CODE.offsetInvalid]);
    });

    test('an unsupported affinity is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 1, affinity: 'sideways', text: 'a' }], null);
        expect(codes(result)).toEqual([TRANSACTION_CODE.affinityInvalid]);
    });

    test('inserted text with an unpaired surrogate is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 1, affinity: 'downstream', text: 'a\ud800b' }], null);
        expect(codes(result)).toEqual([TRANSACTION_CODE.textInvalid]);
    });

    test('a mark command must name at least one mark', () => {
        const result = applyTransaction(snapshot, [{ kind: 'setMarks', selection: selectionOf(p1, 1, 3), marks: [] }], null);
        expect(codes(result)).toEqual([TRANSACTION_CODE.markInvalid]);
    });

    test('a mark request cannot carry an extension field', () => {
        const result = applyTransaction(snapshot, [{ kind: 'setMarks', selection: selectionOf(p1, 1, 3), marks: [{ type: 'strong', x: {} }] }], null);
        expect(codes(result)).toEqual([TRANSACTION_CODE.markInvalid]);
    });

    test('a split must supply an explicit new identity', () => {
        const result = applyTransaction(snapshot, [{ kind: 'splitBlock', container: p1, offset: 2, affinity: 'downstream' }], null);
        expect(codes(result)).toEqual([TRANSACTION_CODE.identityInvalid]);
    });
});

describe('command targets are proved against the origin snapshot', () => {
    test('a container that is not in the snapshot refuses', () => {
        const missing = { snapshotId: snapshot.identity, path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 9 }] } as unknown as SnapshotAddress;
        const result = applyTransaction(snapshot, [insertText(missing, 0, 'a')], null);
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual(['selection.containerUnresolved']);
    });

    test('an offset past the logical length of the container refuses', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 99, 'a')], null);
        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(codes(result)).toEqual(['selection.offsetInvalid']);
    });

    test('a foreign address keeps the existing snapshot-mismatch status', () => {
        const foreign = address(other, 'p1');
        const result = applyTransaction(snapshot, [insertText(foreign, 1, 'a')], null);
        expect(result.status).toBe(TRANSACTION_STATUS.mismatch);
        expect(codes(result)).toEqual(['selection.containerUnresolved']);
    });

    test('a selection whose endpoints cross containers refuses', () => {
        const crossContainer = {
            anchor: { container: p1, offset: 1, affinity: 'downstream' } as unknown as DocumentPosition,
            focus: { container: p2, offset: 1, affinity: 'downstream' } as unknown as DocumentPosition,
        } as unknown as DocumentSelection;
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: crossContainer }], null);
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.crossContainerUnsupported]);
    });

    test('a collapsed mark selection is refused, not remembered as typing state', () => {
        const result = applyTransaction(snapshot, [{ kind: 'setMarks', selection: selectionOf(p1, 2, 2), marks: [{ type: 'strong' }] }], null);
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.selectionInvalid]);
    });

    test('a merge of one paragraph with itself is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: p1, second: p1 }], null);
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toEqual([TRANSACTION_CODE.selectionInvalid]);
    });

    test('the failing command in the middle of a list is named', () => {
        const result = applyTransaction(snapshot, [
            insertText(p1, 1, 'a'),
            { kind: 'nope' },
            insertText(p1, 2, 'b'),
        ], null);
        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.length > 0).toBe(true);
        expect(result.diagnostics[0].message).toContain('command 1');
    });
});

describe('caller-owned command records stay under caller control', () => {
    const callerList = [insertText(p1, 1, 'a')];
    const result = applyTransaction(snapshot, callerList, null);

    test('the engine never freezes a caller-owned record', () => {
        expect(Object.isFrozen(callerList)).toBe(false);
        expect(Object.isFrozen(callerList[0])).toBe(false);
    });

    test('mutating the caller records afterwards cannot change the outcome', () => {
        callerList[0] = { kind: 'nope' } as unknown;
        callerList.push(insertText(p1, 2, 'b'));
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(codes(result)).toEqual([]);
    });

    test('the caller options record is not consumed as engine state', () => {
        const callerOptions = { limits: { maxCommands: 1 } };
        const kept = applyTransaction(snapshot, [insertText(p1, 1, 'a')], callerOptions);
        expect(Object.isFrozen(callerOptions)).toBe(false);
        expect(Object.isFrozen(callerOptions.limits)).toBe(false);
        expect(kept.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('a refusal publishes nothing', () => {
    const outcomes: unknown[] = [
        applyTransaction(snapshot, [{ kind: 'setMarks', selection: selectionOf(p1, 1, 3), marks: [{ type: 'color', value: null }] }], null),
        applyTransaction(snapshot, [{ kind: 'nope' }], null),
        applyTransaction(snapshot, [], { oops: 1 }),
        applyTransaction(snapshot, [insertText(p1, 99, 'a')], null),
        applyTransaction(snapshot, [insertText(p1, 1, 'a')], { limits: { maxWorkingCopyNodes: snapshot.structuralNodeCount() - 1 } }),
    ];

    for (let index = 0; index < outcomes.length; index += 1) {
        test('outcome ' + index + ' carries no snapshot and no mapping', () => {
            const outcome = outcomes[index] as TransactionResult;
            expect(outcome.snapshot).toBe(null);
            expect(outcome.mapping).toBe(null);
            expect(outcome.commandsApplied).toBe(0);
        });
    }

    test('the origin snapshot is unchanged by every outcome', () => {
        expect(snapshotFingerprint(snapshot)).toBe(before);
    });
});
