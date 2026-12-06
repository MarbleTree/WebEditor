// WE-M1.4.1-R1 (M14.1-F01): null-safe runtime record validation.
//
// Malformed caller data must answer with a typed refusal, never with an exception that escapes the
// transaction. `null` is the case that used to slip through the shape test on its own: `typeof null`
// is 'object' and `Object.getPrototypeOf(null)` is `Object.prototype`, so the prototype rule alone
// accepts null, `Object.keys(null)` answers with no keys at all, and the crash surfaces later as a
// TypeError reading a field out of the null rather than as a refusal naming the record that was bad.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS } from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const p1 = address(snapshot, 'p1');

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function insertText(offset: number, text: string): unknown {
    return { kind: 'insertText', container: p1, offset, affinity: 'downstream', text };
}

function positionAt(offset: number, affinity: string): unknown {
    return { container: p1, offset, affinity };
}

function deleteSelectionWith(selection: unknown): unknown {
    return { kind: 'deleteSelection', selection };
}

function setMarksWith(marks: unknown): unknown {
    return {
        kind: 'setMarks',
        selection: { anchor: positionAt(1, 'downstream'), focus: positionAt(3, 'downstream') },
        marks,
    };
}

describe('null is refused before any field is read out of it', () => {
    test('a null command is refused rather than read', () => {
        const result = applyTransaction(snapshot, [null], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('a null command-list element among valid commands is refused', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'q'), null], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('a null command list is refused rather than treated as empty', () => {
        const result = applyTransaction(snapshot, null, null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandListInvalid);
    });

    test('a null selection is refused rather than read', () => {
        const result = applyTransaction(snapshot, [deleteSelectionWith(null)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
    });

    test('a null selection endpoint is refused rather than read', () => {
        const result = applyTransaction(snapshot, [deleteSelectionWith({ anchor: null, focus: positionAt(3, 'downstream') })], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
    });

    test('both null endpoints are refused with one finding per endpoint', () => {
        const result = applyTransaction(snapshot, [deleteSelectionWith({ anchor: null, focus: null })], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.length).toBe(2);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
    });

    test('a null mark request is refused rather than read', () => {
        const result = applyTransaction(snapshot, [setMarksWith([null])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });

    test('a null nested mark value where a color record is required is refused', () => {
        const result = applyTransaction(snapshot, [setMarksWith([{ type: 'color', value: 5 }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });

    test('an explicit null mark value, which the vocabulary permits, is accepted', () => {
        const result = applyTransaction(snapshot, [setMarksWith([{ type: 'color', value: null }])], null);

        // WE-M1.4.4 assertion correction: the command now reaches the mark-semantics proof instead of the
        // unavailable-primitive guard, which is the stronger evidence that the vocabulary accepted the null
        // value. The pinned mark rules then refuse it, because a `color` mark requires a colour payload.
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });
});

describe('primitives, arrays and non-data objects are refused where records are required', () => {
    test('primitive commands are refused rather than read', () => {
        for (const primitive of ['x', 42, true, BigInt(10), null]) {
            const result = applyTransaction(snapshot, [primitive], null);

            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
        }
    });

    test('a function command is refused rather than read', () => {
        const result = applyTransaction(snapshot, [setMarksWith], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('an array where a command record is required is refused', () => {
        const result = applyTransaction(snapshot, [[]], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('an array where a selection record is required is refused', () => {
        const result = applyTransaction(snapshot, [deleteSelectionWith([positionAt(1, 'downstream'), positionAt(3, 'downstream')])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
    });

    test('an array where a mark request record is required is refused', () => {
        const result = applyTransaction(snapshot, [setMarksWith([['bold']])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });

    test('a class instance is refused wherever a record is required', () => {
        class Fabricated {}

        const asCommand = applyTransaction(snapshot, [new Fabricated()], null);

        expect(asCommand.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(asCommand)).toBe(TRANSACTION_CODE.commandInvalid);

        const asSelection = applyTransaction(snapshot, [deleteSelectionWith(new Fabricated())], null);

        expect(asSelection.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(asSelection)).toBe(TRANSACTION_CODE.selectionInvalid);

        const asMark = applyTransaction(snapshot, [setMarksWith([new Fabricated()])], null);

        expect(asMark.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(asMark)).toBe(TRANSACTION_CODE.markInvalid);
    });

    test('built-in non-data objects are refused', () => {
        for (const builtIn of [new Date(), new Map(), new Set(), /pattern/, new WeakMap()]) {
            const result = applyTransaction(snapshot, [builtIn], null);

            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
        }
    });
});

describe('the documented record policy keeps null-prototype records accepted', () => {
    test('a null-prototype command record is accepted', () => {
        const bare = Object.create(null) as unknown as Record<string, unknown>;

        bare.kind = 'insertText';
        bare.container = p1;
        bare.offset = 1;
        bare.affinity = 'downstream';
        bare.text = 'q';

        const result = applyTransaction(snapshot, [bare], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });

    test('a null-prototype selection record is accepted', () => {
        const bareSelection = Object.create(null) as unknown as Record<string, unknown>;

        bareSelection.anchor = positionAt(1, 'downstream');
        bareSelection.focus = positionAt(3, 'downstream');

        const result = applyTransaction(snapshot, [deleteSelectionWith(bareSelection)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });

    test('a null-prototype mark request record is accepted', () => {
        const bareMark = Object.create(null) as unknown as Record<string, unknown>;

        bareMark.type = 'color';
        bareMark.value = null;

        const result = applyTransaction(snapshot, [setMarksWith([bareMark])], null);

        // WE-M1.4.4 assertion correction: a null-prototype request record is accepted by the vocabulary and
        // reaches the mark-semantics proof, where the missing colour payload refuses it.
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });
});
