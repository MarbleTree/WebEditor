// WE-M1.4.1-R1 (M14.1-F03): deep ownership and defensive copies.
//
// A mapped position, a mapped selection and a published mapping hold engine-owned immutable records
// only: the address record, every structural path step inside it, the step and correction records, and
// the nested mark values are copied rather than kept. Freezing a caller-owned object in place is not a
// substitute for copying it, so the caller's records stay writable and unchanged.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { createIdentityMapping, publishMapping, mapPosition, mapSelection } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition } from '../src/selection/types';
import { POSITION_AFFINITY } from '../src/selection/types';
import { MAPPING_STATUS, TRANSACTION_CODE, TRANSACTION_STATUS, TransactionMapping, MappingStepRecord, AddressCorrection } from '../src/transactions/types';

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

function firstCode(diagnostics: Array<{ code: string }>): string {
    return diagnostics.length === 0 ? '' : diagnostics[0].code;
}

/** A fresh, writable copy of a real address, so the test can prove the engine did not keep it. */
function mutableAddress(): Record<string, unknown> {
    const steps: Array<Record<string, unknown>> = [];

    for (const step of p1.path) {
        steps.push({ container: step.container, index: step.index });
    }

    return { snapshotId: p1.snapshotId, path: steps };
}

describe('a mapped position owns its address and its path steps', () => {
    test('the mapped address is not the caller record', () => {
        const caller = mutableAddress();
        const mapping = createIdentityMapping(snapshot);
        const mapped = mapPosition(mapping, { container: caller, offset: 2, affinity: POSITION_AFFINITY.downstream }, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);

        const position = mapped.position as DocumentPosition;

        expect(Object.is(position.container, caller)).toBe(false);
        expect(Object.isFrozen(position)).toBe(true);
        expect(Object.isFrozen(position.container)).toBe(true);
        expect(Object.isFrozen((position.container as SnapshotAddress).path)).toBe(true);

        for (const step of (position.container as SnapshotAddress).path) {
            expect(Object.isFrozen(step)).toBe(true);
        }
    });

    test('mutating the caller address and its path afterwards cannot change the mapped position', () => {
        const caller = mutableAddress();
        const mapping = createIdentityMapping(snapshot);
        const mapped = mapPosition(mapping, { container: caller, offset: 2, affinity: POSITION_AFFINITY.downstream }, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);

        const position = mapped.position as DocumentPosition;
        const firstStep = (position.container as SnapshotAddress).path[0];
        const originalContainer = firstStep.container;
        const originalIndex = firstStep.index;

        (caller.path as Array<Record<string, unknown>>)[0].container = 'p2';
        (caller.path as Array<Record<string, unknown>>)[0].index = 99;
        caller.snapshotId = 'someone-else';

        expect(firstStep.container).toBe(originalContainer);
        expect(firstStep.index).toBe(originalIndex);
        expect((position.container as SnapshotAddress).snapshotId).toBe(p1.snapshotId);
        expect(Object.isFrozen(position.container)).toBe(true);
        expect(Object.isFrozen(caller)).toBe(false);
    });

    test('the mapped position cannot be written into', () => {
        const caller = mutableAddress();
        const mapping = createIdentityMapping(snapshot);
        const mapped = mapPosition(mapping, { container: caller, offset: 2, affinity: POSITION_AFFINITY.downstream }, null);
        const position = mapped.position as DocumentPosition;

        expect(() => {
            (position as unknown as Record<string, unknown>).offset = 99;
        }).toThrow();
    });
});

describe('a mapped selection owns both endpoints and their addresses', () => {
    test('neither endpoint address is a caller record', () => {
        const anchorAddress = mutableAddress();
        const focusAddress = mutableAddress();
        const mapping = createIdentityMapping(snapshot);
        const mapped = mapSelection(mapping, { anchor: { container: anchorAddress, offset: 1, affinity: POSITION_AFFINITY.upstream }, focus: { container: focusAddress, offset: 4, affinity: POSITION_AFFINITY.downstream } }, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);

        const selection = mapped.selection!;

        expect(Object.is(selection.anchor.container, anchorAddress)).toBe(false);
        expect(Object.is(selection.focus.container, focusAddress)).toBe(false);
        expect(Object.isFrozen(selection)).toBe(true);
        expect(Object.isFrozen(selection.anchor)).toBe(true);
        expect(Object.isFrozen(selection.focus)).toBe(true);
        expect(Object.isFrozen(selection.anchor.container)).toBe(true);
        expect(Object.isFrozen(selection.focus.container)).toBe(true);
    });

    test('mutating the caller endpoints afterwards cannot change the mapped selection', () => {
        const anchorAddress = mutableAddress();
        const mapping = createIdentityMapping(snapshot);
        const mapped = mapSelection(mapping, { anchor: { container: anchorAddress, offset: 1, affinity: POSITION_AFFINITY.upstream }, focus: { container: anchorAddress, offset: 4, affinity: POSITION_AFFINITY.downstream } }, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);

        const selection = mapped.selection!;
        const anchorStep = (selection.anchor.container as SnapshotAddress).path[0];
        const originalContainer = anchorStep.container;

        (anchorAddress.path as Array<Record<string, unknown>>)[0].container = 'p2';

        expect(anchorStep.container).toBe(originalContainer);
        expect(Object.isFrozen(selection.anchor.container)).toBe(true);
        expect(Object.isFrozen(anchorAddress)).toBe(false);
    });
});

describe('a published mapping owns its steps, corrections and addresses', () => {
    test('the published step record and its addresses are engine copies', () => {
        const caller = mutableAddress();
        const step: MappingStepRecord = {
            kind: 'insert',
            container: caller as unknown as SnapshotAddress,
            startOffset: 2,
            endOffset: 2,
            removedLength: 0,
            insertedLength: 3,
            targetContainer: null,
            affinity: POSITION_AFFINITY.upstream,
        };

        const mapping = publishMapping(snapshot, snapshot, [step], []);

        expect(isOwnedMapping(mapping)).toBe(true);
        expect(Object.isFrozen(mapping)).toBe(true);
        expect(mapping.steps.length).toBe(1);
        expect(Object.is(mapping.steps[0].container, caller)).toBe(false);
        expect(Object.isFrozen(mapping.steps[0])).toBe(true);
        expect(Object.isFrozen(mapping.steps[0].container)).toBe(true);
        expect(Object.isFrozen((mapping.steps[0].container as SnapshotAddress).path)).toBe(true);
        expect(Object.isFrozen(step)).toBe(false);

        (caller.path as Array<Record<string, unknown>>)[0].container = 'p2';

        expect((mapping.steps[0].container as SnapshotAddress).path[0].container).toBe((p1.path as unknown as Array<{ container: string; }>)[0].container);
    });

    test('a published correction owns both of its addresses', () => {
        const originAddress = mutableAddress();
        const resultAddress = mutableAddress();
        const correction = {
            origin: originAddress as unknown as SnapshotAddress,
            result: resultAddress as unknown as SnapshotAddress,
        };

        const mapping = publishMapping(snapshot, snapshot, [], [correction as unknown as AddressCorrection]);

        expect(mapping.addressCorrections.length).toBe(1);
        expect(Object.is(mapping.addressCorrections[0].origin, originAddress)).toBe(false);
        expect(Object.is(mapping.addressCorrections[0].result, resultAddress)).toBe(false);
        expect(Object.isFrozen(mapping.addressCorrections[0])).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections[0].origin)).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections[0].result)).toBe(true);

        (originAddress.path as Array<Record<string, unknown>>)[0].container = 'p2';

        expect((mapping.addressCorrections[0].origin as SnapshotAddress).path[0].container).not.toBe('p2');
    });

    test('a mapping cannot be published from an unproven snapshot', () => {
        const lookAlike = {
            kind: 'snapshot',
            identity: snapshot.identity,
        } as unknown as Snapshot;

        expect(() => {
            publishMapping(lookAlike, snapshot, [], []);
        }).toThrow('never published');
    });
});

describe('nested mark values are copied into engine-owned records', () => {
    const color: Record<string, unknown> = { kind: 'hex', hex: '#ff0000', theme: '', tint: 0 };

    function setMarksCarrying(value: unknown): unknown {
        return {
            kind: 'setMarks',
            selection: {
                anchor: { container: p1, offset: 1, affinity: POSITION_AFFINITY.downstream },
                focus: { container: p1, offset: 3, affinity: POSITION_AFFINITY.downstream },
            },
            marks: [{ type: 'color', value }],
        };
    }

    test('the transaction neither freezes nor modifies the caller color record', () => {
        const before = JSON.stringify(color);
        const result = applyTransaction(snapshot, [setMarksCarrying(color)], null);

        // WE-M1.4.4 assertion correction: this fixture's colour is not well-formed for the pinned draft (its
        // `hex` field carries the leading `#`), so the command is refused by the mark-semantics proof rather
        // than by the unavailable-primitive guard. The ownership property is unchanged either way.
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result.diagnostics)).toBe(TRANSACTION_CODE.markInvalid);
        expect(JSON.stringify(color)).toBe(before);
        expect(Object.isFrozen(color)).toBe(false);
    });

    test('mutating the caller color record afterwards cannot change what already ran', () => {
        color.kind = 'bogus';

        const second = applyTransaction(snapshot, [setMarksCarrying(color)], null);

        expect(second.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(second.diagnostics)).toBe(TRANSACTION_CODE.markInvalid);
        expect(Object.isFrozen(color)).toBe(false);
    });

    test('an accepted color record leaves the caller record writable', () => {
        const color: Record<string, unknown> = { kind: 'hex', hex: 'ff0000', theme: '', tint: 0 };

        const command = {
            kind: 'setMarks',
            selection: {
                anchor: { container: p1, offset: 1, affinity: POSITION_AFFINITY.downstream },
                focus: { container: p1, offset: 3, affinity: POSITION_AFFINITY.downstream },
            },
            marks: [{ type: 'color', value: color }],
        };

        const result = applyTransaction(snapshot, [command], null);

        // WE-M1.4.4: the colour is well-formed, so the command applies and the nested value is copied into an
        // engine-owned record rather than kept.
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(Object.isFrozen(color)).toBe(false);

        const published = result.snapshot as Snapshot;
        const read = published.inlineContentOf(address(published, 'p1'));

        expect(read.status).toBe('found');

        const occurrences = read.occurrences as unknown as { marks: { color: Record<string, unknown> | null }[] }[];

        expect(JSON.stringify(occurrences[1].marks[0].color)).toBe(JSON.stringify({ kind: 'hex', hex: 'ff0000', theme: '', tint: 0 }));

        color.hex = '000000';

        expect(Object.isFrozen(color)).toBe(false);

        // The published model cannot be holding the caller's record, because the stored colour survives a
        // mutation of it: the canonical text still carries the original colour and never the mutated one. The
        // accepted canonical writer prints a hex colour as one `#`-prefixed string, so that is the form compared.
        const after = published.canonicalText().text;

        expect(after.indexOf('"#ff0000"')).toBeGreaterThan(-1);
        expect(after.indexOf('"#000000"')).toBe(-1);
    });
});
