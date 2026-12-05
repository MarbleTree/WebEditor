// WE-M1.4.3-CP0 C01: the effective result snapshot diagnostic allowance cannot exceed the allowance the
// origin snapshot was built under.
//
// The accepted snapshot construction path truncates its finding run at that allowance and refuses a
// truncated validation, so the allowance is the quantity that decides whether a changed document's
// tolerated diagnostics still fit. Before this correction the transaction handed the result path
// `settings.maxDiagnostics` verbatim whenever one was supplied, so an option larger than the origin's own
// allowance silently widened a constraint the origin satisfied, and a successive transaction could inherit
// an allowance its own origin never had. The correction reuses the accepted narrowing rule: the effective
// allowance is the origin's own allowance narrowed - never widened - by the transaction option.
//
// The caller-facing reporting cap is a distinct concern and stays where the accepted contract put it: it
// bounds how many refusal findings a transaction hands back to the caller, not what a published snapshot
// may contain, and WE-M1.4.1-F05 pins its default at the diagnostic ceiling.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot, effectiveConstraintsOf } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentSelection } from '../src/selection/types';
import { InsertTextCommand, DeleteSelectionCommand } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE, TransactionResult } from '../src/transactions/types';
import { SEVERITY_WARNING } from '../src/validation/diagnostics';

const TEXT_EMPTY_WARNING = 'validation.textEmpty';

const plainSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]}]}]}';

// Four tolerated zero-length text runs, so the document carries exactly four `validation.textEmpty`
// warnings and a diagnostic allowance is observable against a real finding run.
const warningSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pFour","type":"paragraph","content":[{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":"abcdef"}]},' +
    '{"id":"pPlain","type":"paragraph","content":[{"text":"abcdef"}]}' +
    ']}]}';

function own(text: string, maxDiagnostics: number | null): Snapshot {
    const loaded = loadDocument(text, null);

    if (!loaded.accepted) {
        throw new Error('the model must be accepted as a document');
    }

    const made = createSnapshot(loaded.document as DocumentModel, {
        limits: null,
        wire: null,
        maxDiagnostics: maxDiagnostics === null ? 64 : maxDiagnostics,
        revision: null,
    });

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + made.diagnostics.map((finding) => finding.code + ' ' + finding.message).join('; '));
    }

    return made.snapshot;
}

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function insertAt(snapshotToUse: Snapshot, id: string, offset: number, text: string): InsertTextCommand {
    return { kind: 'insertText', container: address(snapshotToUse, id), offset, affinity: 'downstream', text } as unknown as InsertTextCommand;
}

// The allowance a published snapshot is actually carrying, read through the engine-owned accessor. The
// published summary reports the same value, so both readings are asserted below.
function allowanceOf(published: Snapshot): number {
    const constraints = effectiveConstraintsOf(published);

    if (constraints === null) {
        throw new Error('a published snapshot must report its effective constraints');
    }

    return constraints.maxDiagnostics;
}

// The warning multiset of a published snapshot, re-read through the accepted validation path.
function warningCodes(published: Snapshot): string[] {
    const reread = loadDocument(published.canonicalText().text, null);

    if (!reread.accepted) {
        throw new Error('a published snapshot must read back as an accepted document');
    }

    return validateDocument(reread.document as DocumentModel, null).diagnostics
        .filter((finding) => finding.severity === SEVERITY_WARNING)
        .map((finding) => finding.code)
        .sort();
}

describe('the result diagnostic allowance is inherited rather than restated', () => {
    const origin = own(plainSource, 32);
    const originAllowance = allowanceOf(origin);

    test('an omitted diagnostic override keeps the origin allowance', () => {
        const result = applyTransaction(origin, [insertAt(origin, 'p1', 3, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        expect(allowanceOf(result.snapshot as Snapshot)).toBe(originAllowance);
        expect((result.snapshot as Snapshot).limits.maxDiagnostics).toBe(originAllowance);
    });

    test('a smaller diagnostic override narrows the result allowance', () => {
        const result = applyTransaction(origin, [insertAt(origin, 'p1', 3, 'XY')], { maxDiagnostics: 8 });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(result.snapshot as Snapshot)).toBe(8);
    });

    test('an equal diagnostic override keeps the result allowance', () => {
        const result = applyTransaction(origin, [insertAt(origin, 'p1', 3, 'XY')], { maxDiagnostics: originAllowance });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(result.snapshot as Snapshot)).toBe(originAllowance);
    });

    // The regression this correction closes: an option above the origin allowance used to reach the
    // result path verbatim, publishing a snapshot whose diagnostic allowance the origin never had.
    test('a larger diagnostic override cannot widen the result allowance', () => {
        const result = applyTransaction(origin, [insertAt(origin, 'p1', 3, 'XY')], { maxDiagnostics: 512 });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(result.snapshot as Snapshot)).toBe(originAllowance);
        expect((result.snapshot as Snapshot).limits.maxDiagnostics).toBe(originAllowance);
    });

    test('an origin allowance above the default is inherited, not clamped down', () => {
        const roomy = own(plainSource, 256);

        expect(allowanceOf(roomy)).toBe(256);

        const result = applyTransaction(roomy, [insertAt(roomy, 'p1', 3, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(result.snapshot as Snapshot)).toBe(256);
    });

    test('an origin allowance below the default is inherited, not relaxed upward', () => {
        const cramped = own(plainSource, 8);

        expect(allowanceOf(cramped)).toBe(8);

        const result = applyTransaction(cramped, [insertAt(cramped, 'p1', 3, 'XY')], { maxDiagnostics: 512 });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(result.snapshot as Snapshot)).toBe(8);
    });
});

describe('the inherited allowance survives successive transactions', () => {
    const origin = own(plainSource, 16);

    test('two transactions each asked to widen keep the origin allowance', () => {
        const first = applyTransaction(origin, [insertAt(origin, 'p1', 3, 'XY')], { maxDiagnostics: 512 });

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(first.snapshot as Snapshot)).toBe(16);

        const second = applyTransaction(first.snapshot as Snapshot, [insertAt(first.snapshot as Snapshot, 'p1', 5, 'ZW')], { maxDiagnostics: 512 });

        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(second.snapshot as Snapshot)).toBe(16);
    });

    test('a narrowed allowance carries on until a transaction narrows it again', () => {
        const first = applyTransaction(origin, [insertAt(origin, 'p1', 3, 'XY')], { maxDiagnostics: 4 });

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(first.snapshot as Snapshot)).toBe(4);

        const second = applyTransaction(first.snapshot as Snapshot, [insertAt(first.snapshot as Snapshot, 'p1', 5, 'ZW')], null);

        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(second.snapshot as Snapshot)).toBe(4);
    });
});

describe('diagnostic truncation still refuses and publishes nothing', () => {
    const origin = own(warningSource, 4);
    const originText = origin.canonicalText().text;

    test('the origin carries its four warnings inside its own allowance', () => {
        expect(allowanceOf(origin)).toBe(4);
        expect(warningCodes(origin)).toStrictEqual([TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING]);
    });

    test('an override below the inherited allowance truncates and refuses', () => {
        const result = applyTransaction(origin, [insertAt(origin, 'pPlain', 3, 'XY')], { maxDiagnostics: 2 });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TEXT_EMPTY_WARNING);
        expect(result.diagnostics.length).toBe(2);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(origin.canonicalText().text).toBe(originText);
    });

    test('the same command applies under the inherited allowance', () => {
        const result = applyTransaction(origin, [insertAt(origin, 'pPlain', 3, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(result.snapshot as Snapshot)).toBe(4);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING]);
    });

    // A widened option cannot rescue the refusal: the allowance the result is validated under is still
    // the origin's, so the same truncation is reached and nothing escapes.
    test('a widened override does not rescue the truncation refusal', () => {
        const refused = applyTransaction(origin, [insertAt(origin, 'pPlain', 3, 'XY')], { maxDiagnostics: 2 });

        expect(refused.status).toBe(TRANSACTION_STATUS.invalid);
        expect(refused.snapshot).toBe(null);
        expect(refused.mapping).toBe(null);

        const widened = applyTransaction(origin, [insertAt(origin, 'pPlain', 3, 'XY')], { maxDiagnostics: 512 });

        expect(widened.status).toBe(TRANSACTION_STATUS.applied);
        expect(allowanceOf(widened.snapshot as Snapshot)).toBe(4);

        const stillRefused = applyTransaction(widened.snapshot as Snapshot, [insertAt(widened.snapshot as Snapshot, 'pPlain', 5, 'ZW')], { maxDiagnostics: 2 });

        expect(stillRefused.status).toBe(TRANSACTION_STATUS.invalid);
        expect(stillRefused.snapshot).toBe(null);
        expect(stillRefused.mapping).toBe(null);
        expect(origin.canonicalText().text).toBe(originText);
    });
});

describe('the allowance bounds the finding run a refusal reports', () => {
    const codeWarningSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
        '{"id":"pFour","type":"paragraph","content":[{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":"abcdef"}]},' +
        '{"id":"c1","type":"code","content":[{"type":"text","text":"ab"}]}' +
        ']}]}';
    const origin = own(codeWarningSource, 4);
    const originText = origin.canonicalText().text;

    // Emptying the code block is refused by the pinned canonical policy, and the document already carries
    // four tolerated warnings, so the finding run is longer than the allowance the origin satisfied. The
    // refusal still happens with the error outside the reported window, because the accepted snapshot path
    // rejects a truncated validation rather than publishing a snapshot whose diagnostics were cut off.
    test('the refusal reports the finding run bounded by the inherited allowance', () => {
        const result = applyTransaction(origin, [{ kind: 'deleteSelection', selection: ({ anchor: { container: address(origin, 'c1'), offset: 0, affinity: 'downstream' }, focus: { container: address(origin, 'c1'), offset: 2, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.length).toBe(4);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(origin.canonicalText().text).toBe(originText);
    });
});
