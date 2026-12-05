// WE-M1.4.2: text replacement.
//
// replaceSelection is one atomic mutation: the selected range is removed and the replacement text is
// inserted in the same step, so no intermediate deletion state is ever published. This suite pins
// shorter, equal-length and longer replacements, the empty replacement following deletion semantics,
// the collapsed range following insertion semantics, inheritance across formatting boundaries, the
// single atomic mapping step, and the refusals for results that are not canonically valid.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { ReplaceSelectionCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS, MAPPING_STEP_KIND } from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"pFmt","type":"paragraph","content":[{"text":"ab","marks":["bold"]},{"text":"cd"}]},' +
    '{"id":"pRuns","type":"paragraph","content":[{"text":"one"},{"type":"lineBreak","kind":"line","clear":"none"},{"text":"two"}]},' +
    '{"id":"pBook","type":"paragraph","content":[{"text":"ab"},{"type":"bookmark","name":"here","edge":"start"},{"text":"cd"}]},' +
    '{"id":"code1","type":"code","language":"csharp","content":[{"text":"int x = 1;"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}' +
    ']}]}';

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

function replaceSelection(container: SnapshotAddress, start: number, end: number, text: string): ReplaceSelectionCommand {
    return {
        kind: 'replaceSelection',
        selection: {
            anchor: { container, offset: start, affinity: 'downstream' },
            focus: { container, offset: end, affinity: 'downstream' },
        },
        text,
    } as unknown as ReplaceSelectionCommand;
}

function runs(published: Snapshot | null, id: string): string[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const read = published.inlineContentOf(address(published, id));

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    return read.occurrences.map((occurrence) => occurrence.type + '|' + occurrence.text + '|' + occurrence.marks.length);
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function step(result: TransactionResult, index: number): Record<string, unknown> {
    if (result.mapping === null) {
        throw new Error('a changed outcome must publish a mapping');
    }

    const steps = (result.mapping as unknown as { steps: unknown[] }).steps;

    if (index >= steps.length) {
        throw new Error('the mapping holds no step at this index');
    }

    return steps[index] as unknown as Record<string, unknown>;
}

describe('replaceSelection is one atomic mutation', () => {
    test('a shorter replacement shrinks the container', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 5, 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|aXf|0']);
    });

    test('an equal-length replacement rewrites the text in place', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 3, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|aXYdef|0']);
    });

    test('a longer replacement grows the container', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 3, 'XYZW')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|aXYZWdef|0']);
    });

    test('an empty replacement follows deletion semantics', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 5, '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|af|0']);
    });

    test('a collapsed range follows insertion semantics', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 3, 3, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcXYdef|0']);
    });

    test('a collapsed range with an empty replacement changes nothing', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 3, 3, '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('a replacement that rewrites identical text changes nothing', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 3, 'bc')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('no intermediate deletion state is published', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 5, 'XYZ')], null);

        expect(result.mapping).not.toBe(null);
        expect((result.mapping as unknown as { steps: unknown[] }).steps.length).toBe(1);
        expect(step(result, 0).kind).toBe(MAPPING_STEP_KIND.replace);
    });

    test('the atomic step records the actual executed lengths', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 5, 'XYZ')], null);
        const record = step(result, 0);

        expect(record.kind).toBe(MAPPING_STEP_KIND.replace);
        expect(record.startOffset).toBe(1);
        expect(record.endOffset).toBe(5);
        expect(record.removedLength).toBe(4);
        expect(record.insertedLength).toBe(3);
        expect(record.targetContainer).toBe(null);
    });
});

describe('replacement resolves formatting inheritance', () => {
    test('a caret strictly inside a run inherits that run for either affinity', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'pFmt'), 1, 3, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|aXY|1', 'text|d|0']);
    });

    test('a downstream caret at a run boundary inherits the run after the range', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'pFmt'), 2, 4, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|ab|1', 'text|XY|0']);
    });

    test('an upstream caret at a run boundary inherits the run before the range', () => {
        const command = {
            kind: 'replaceSelection',
            selection: {
                anchor: { container: address(snapshot, 'pFmt'), offset: 2, affinity: 'upstream' },
                focus: { container: address(snapshot, 'pFmt'), offset: 4, affinity: 'upstream' },
            },
            text: 'XY',
        } as unknown as ReplaceSelectionCommand;

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|abXY|1']);
    });

    test('a replacement across a line break keeps the surrounding text runs', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'pRuns'), 1, 4, 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pRuns')).toStrictEqual(['text|oXtwo|0']);
    });

    test('a replacement covering a bookmark removes it and keeps the container', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'pBook'), 1, 3, 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pBook')).toStrictEqual(['text|aXcd|0']);
    });
});

describe('replacement refuses when the result is not canonical', () => {
    test('emptying a code container is refused and publishes nothing', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'code1'), 0, 10, '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.some((finding) => finding.code === 'validation.blockPayloadInvalid')).toBe(true);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('a range stopping short of the bookmark leaves it intact', () => {
        const command = {
            kind: 'replaceSelection',
            selection: {
                anchor: { container: address(snapshot, 'pBook'), offset: 1, affinity: 'downstream' },
                focus: { container: address(snapshot, 'pBook'), offset: 2, affinity: 'downstream' },
            },
            text: 'X',
        } as unknown as ReplaceSelectionCommand;

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pBook')).toStrictEqual(['text|aX|0', 'bookmark||0', 'text|cd|0']);
    });

    test('a cross-container replacement is refused', () => {
        const command = {
            kind: 'replaceSelection',
            selection: {
                anchor: { container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream' },
                focus: { container: address(snapshot, 'p2'), offset: 1, affinity: 'downstream' },
            },
            text: 'X',
        } as unknown as ReplaceSelectionCommand;

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.crossContainerUnsupported);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });
});

describe('replacement preserves unrelated content', () => {
    test('the origin snapshot is untouched by a changed outcome', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 3, 'XYZW')], null);

        expect(result.snapshot).not.toBe(snapshot);
        expect(runs(snapshot, 'p1')).toStrictEqual(['text|abcdef|0']);
    });

    test('a paragraph beside the edited one is untouched', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'p1'), 1, 3, 'XY')], null);

        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(runs(snapshot, 'pFmt'));
        expect(runs(result.snapshot, 'pRuns')).toStrictEqual(runs(snapshot, 'pRuns'));
        expect(runs(result.snapshot, 'pBook')).toStrictEqual(runs(snapshot, 'pBook'));
    });
});
