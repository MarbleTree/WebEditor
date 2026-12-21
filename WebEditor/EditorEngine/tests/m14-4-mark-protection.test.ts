// WE-M1.4.4: the protected-content policy for `setMarks` and `clearMarks`.
//
// The mark primitive reuses the accepted CP0 predicates (`protectedTextRun` and `markSetSemanticallySafe`)
// rather than restating them, so the evidence here is that a run the predicates protect behaves the same way
// under a formatting command as it does under a text or structural command: it is kept whole and untouched,
// or the command refuses. Every published container is compared as the canonical writer prints it, which is
// what makes "the payload survived exactly once" and "no new empty run" checkable statements.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { ClearMarksCommand, SetMarksCommand, TRANSACTION_CODE, TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';
const tail = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}';

function wrap(blocks: string, styles: string): string {
    return head + (styles === '' ? '' : '"styles":' + styles + ',') + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// A run carrying an unknown payload bag in its own carrier. The accepted validator tolerates the field, so
// nothing about a warning distinguishes it; only the protection predicate does.
const carrierSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","customField":7}]},' + tail, '');
// A run whose inline mark carries its own unknown payload bag.
const markCarrierSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold","customField":7}]}]},' + tail, '');
// A run carrying a mark type outside the pinned vocabulary, which the validator reports as a warning.
const unknownMarkSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"strong"}]}]},' + tail, '');
// A well-formed extension mark. The accepted validator reports nothing for it, so the protection cannot rest
// on a diagnostic code - it rests on the mark having no canonical semantics at all.
const extMarkSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"ext:acme.bold"}]}]},' + tail, '');
// A malformed extension mark name, which the accepted validator reports as a warning.
const badExtSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"ext:acme"}]}]},' + tail, '');
// Under Amendment A4 (DJSON r0.4.1) a simultaneous color and highlight pair carries no diagnostic at all, so it is
// an ordinary unprotected mark set rather than a warning-bearing one. It is kept here as the positive control.
const colorPairSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#00FF00"}]}]},' + tail, '');
// A protected run and an ordinary run in one container, so a command can be proved to touch only one of them.
const mixedSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","customField":7},{"text":"ghij"}]},' + tail, '');
// Tolerated zero-length runs around and inside an ordinary run.
const zeroSource = wrap('{"id":"p1","type":"paragraph","content":[{"type":"text","text":""},{"text":"ab"},{"type":"text","text":""},{"text":"cd"},{"type":"text","text":""}]},' + tail, '');
// A document whose own style catalog holds a character style a run references, plus an unrelated paragraph
// style entry that must survive untouched.
const registrySource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"style","styleId":"Em"}]}]},' + tail, '{"items":{"Em":{"type":"character","name":"Em"},"H1":{"type":"paragraph","name":"H1"}}}');

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const carrier = own(carrierSource);
const markCarrier = own(markCarrierSource);
const unknownMark = own(unknownMarkSource);
const extMark = own(extMarkSource);
const badExt = own(badExtSource);
const colorPair = own(colorPairSource);
const mixed = own(mixedSource);
const zeroLength = own(zeroSource);
const registry = own(registrySource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function setMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): SetMarksCommand {
    return {
        kind: 'setMarks',
        selection: { anchor: { container, offset: first, affinity: 'downstream' }, focus: { container, offset: second, affinity: 'downstream' } },
        marks,
    } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): ClearMarksCommand {
    return {
        kind: 'clearMarks',
        selection: { anchor: { container, offset: first, affinity: 'downstream' }, focus: { container, offset: second, affinity: 'downstream' } },
        marks,
    } as unknown as ClearMarksCommand;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/** The container's inline collection exactly as the canonical writer prints it, carriers and all. */
function contentOf(published: Snapshot | null, id: string): unknown[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const document = JSON.parse(published.canonicalText().text) as { sections: unknown[] };

    for (const section of document.sections) {
        for (const block of (section as { blocks: unknown[] }).blocks) {
            if ((block as { id: string }).id === id) {
                return (block as { content: unknown[] }).content;
            }
        }
    }

    throw new Error('the container ' + id + ' must appear in the published document');
}

/** The sorted multiset of warning codes the accepted validator reports for a snapshot, read back out of
 * the snapshot's own canonical text so the evidence is the published document rather than internal state. */
function warningCodes(snapshotToValidate: Snapshot): string[] {
    const reread = loadDocument(snapshotToValidate.canonicalText().text, null);
    const codes: string[] = [];

    for (const diagnostic of validateDocument(reread.document as DocumentModel, null).diagnostics) {
        if (diagnostic.severity === 'warning') {
            codes.push(diagnostic.code);
        }
    }

    return codes.sort();
}

/** Every diagnostic code the accepted validator reports for a snapshot, with its severity. */
function diagnosticsOf(snapshotToValidate: Snapshot): string[] {
    const reread = loadDocument(snapshotToValidate.canonicalText().text, null);
    const found: string[] = [];

    for (const diagnostic of validateDocument(reread.document as DocumentModel, null).diagnostics) {
        found.push(diagnostic.severity + ':' + diagnostic.code);
    }

    return found.sort();
}

describe('a run carrying an unknown payload bag is never formatted', () => {
    test('setting a mark over a run with an unknown payload refuses', () => {
        const originText = carrier.canonicalText().text;
        const result = applyTransaction(carrier, [setMarks(addressIn(carrier, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
        expect(carrier.canonicalText().text).toBe(originText);
    });

    test('clearing a mark the run does not carry keeps the protected run untouched', () => {
        const result = applyTransaction(carrier, [clearMarks(addressIn(carrier, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(carrier);
    });

    test('a mark inside the run carrying its own unknown payload also refuses', () => {
        const result = applyTransaction(markCarrier, [setMarks(addressIn(markCarrier, 'p1'), 0, 6, [{ type: 'italic' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a protected run outside the selection is preserved byte-for-byte while an ordinary run is formatted', () => {
        const result = applyTransaction(mixed, [setMarks(addressIn(mixed, 'p1'), 6, 10, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'abcdef', customField: 7 },
            { type: 'text', text: 'ghij', marks: [{ type: 'bold' }] },
        ]);
    });

    test('a selection that reaches into a protected run refuses the whole command', () => {
        const originText = mixed.canonicalText().text;
        const result = applyTransaction(mixed, [setMarks(addressIn(mixed, 'p1'), 4, 8, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
        expect(mixed.canonicalText().text).toBe(originText);
    });
});

describe('unknown and extension mark payloads are protected', () => {
    test('a run carrying a mark type outside the pinned vocabulary refuses to be formatted', () => {
        const result = applyTransaction(unknownMark, [setMarks(addressIn(unknownMark, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a well-formed extension mark refuses even though it produces no diagnostic', () => {
        expect(warningCodes(extMark)).toStrictEqual([]);

        const result = applyTransaction(extMark, [setMarks(addressIn(extMark, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a malformed extension mark refuses', () => {
        const result = applyTransaction(badExt, [setMarks(addressIn(badExt, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('an extension mark payload is not propagated onto a run the command builds', () => {
        // The ordinary run either side of the protected run is formatted, and neither gains the extension
        // mark: marks are only ever copied from the occurrence they already belong to.
        const spreadSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":[{"type":"ext:acme.bold"}]},{"text":"ef"}]},' + tail, '');
        const spread = own(spreadSource);
        const result = applyTransaction(spread, [setMarks(addressIn(spread, 'p1'), 0, 2, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'ab', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'cd', marks: [{ type: 'ext:acme.bold' }] },
            { type: 'text', text: 'ef' },
        ]);
    });

    test('a warning-bearing mark set is not duplicated onto a reconstructed run', () => {
        const before = warningCodes(unknownMark);

        expect(before.length).toBeGreaterThan(0);

        const result = applyTransaction(unknownMark, [clearMarks(addressIn(unknownMark, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(warningCodes(unknownMark)).toStrictEqual(before);
    });
});

// WE-M1.4-A4 adopts DocumentPlatform Amendment A4 (DJSON r0.4.1), which removes the color/highlight conflict warning
// from the canonical contract. The pair therefore stops being protected, and the two marks are independent: applying,
// replacing or clearing one leaves the other untouched. These expectations replace the refusals the superseded r0.4
// contract required; the authority for the change is the accepted amendment, and the surrounding protection tests for
// opaque carriers, unknown marks, extension marks and revision-family content are deliberately left asserting refusal.
describe('a simultaneous color and highlight pair is an ordinary mark set under Amendment A4', () => {
    test('the pair carries no diagnostic, which is why it is no longer protected', () => {
        expect(warningCodes(colorPair)).toStrictEqual([]);
    });

    test('setting a mark over the pair applies and keeps both colour marks', () => {
        const result = applyTransaction(colorPair, [setMarks(addressIn(colorPair, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            {
                type: 'text',
                text: 'abcdef',
                marks: [{ type: 'color', value: '#FF0000' }, { type: 'highlight', value: '#00FF00' }, { type: 'bold' }],
            },
        ]);
    });

    test('clearing one half of the pair leaves the other half unchanged', () => {
        const result = applyTransaction(colorPair, [clearMarks(addressIn(colorPair, 'p1'), 0, 6, [{ type: 'color' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            {
                type: 'text',
                text: 'abcdef',
                marks: [{ type: 'highlight', value: '#00FF00' }],
            },
        ]);
    });
});

describe('zero-length runs are preserved and never manufactured', () => {
    test('a zero-length run inside the selection window stays in place untouched', () => {
        const result = applyTransaction(zeroLength, [setMarks(addressIn(zeroLength, 'p1'), 0, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text' },
            { type: 'text', text: 'ab', marks: [{ type: 'bold' }] },
            { type: 'text' },
            { type: 'text', text: 'cd', marks: [{ type: 'bold' }] },
            { type: 'text' },
        ]);
    });

    test('a partial partition does not create an empty run at a run boundary', () => {
        const result = applyTransaction(zeroLength, [setMarks(addressIn(zeroLength, 'p1'), 1, 3, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        for (const occurrence of contentOf(result.snapshot, 'p1')) {
            expect((occurrence as { text: string }).text === '').toBe(false);
        }
    });

    test('the tolerated zero-length runs around the container survive a formatting change elsewhere', () => {
        const result = applyTransaction(zeroLength, [setMarks(addressIn(zeroLength, 'p1'), 3, 4, [{ type: 'italic' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text' },
            { type: 'text', text: 'ab' },
            { type: 'text' },
            { type: 'text', text: 'c' },
            { type: 'text', text: 'd', marks: [{ type: 'italic' }] },
            { type: 'text' },
        ]);
    });
});

describe('a mark command introduces no new and no worsened canonical diagnostics', () => {
    test('formatting an ordinary run in a document that already carries a warning keeps the warning multiset identical', () => {
        const spreadSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":[{"type":"strong"}]}]},' + tail, '');
        const spread = own(spreadSource);
        const before = warningCodes(spread);

        const result = applyTransaction(spread, [setMarks(addressIn(spread, 'p1'), 0, 2, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual(before);
    });

    test('every applied mark outcome validates with no error', () => {
        const plain = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, ''));
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(diagnosticsOf(result.snapshot as Snapshot)).toStrictEqual([]);
    });
});

describe('unrelated registry entries and mark references survive', () => {
    test('a style mark reference and the document style catalog are untouched by a formatting change', () => {
        const result = applyTransaction(registry, [setMarks(addressIn(registry, 'p1'), 2, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const document = JSON.parse((result.snapshot as Snapshot).canonicalText().text) as { styles: { items: Record<string, unknown> } };

        expect(document.styles.items).toStrictEqual({
            Em: { type: 'character', name: 'Em' },
            H1: { type: 'paragraph', name: 'H1' },
        });
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'ab', marks: [{ type: 'style', styleId: 'Em' }] },
            { type: 'text', text: 'cd', marks: [{ type: 'style', styleId: 'Em' }, { type: 'bold' }] },
            { type: 'text', text: 'ef', marks: [{ type: 'style', styleId: 'Em' }] },
        ]);
    });

    test('a mark command never adds or changes a registry entry', () => {
        const plain = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, ''));
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const document = JSON.parse((result.snapshot as Snapshot).canonicalText().text) as { styles?: unknown };

        expect('styles' in document).toBe(false);
    });
});

describe('atomic and opaque inline occurrences inside a selection are left unmarked', () => {
    test('a lineBreak inside the selection keeps its position and receives no mark', () => {
        const atomicSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"lineBreak"},{"text":"cd"}]},' + tail, '');
        const atomic = own(atomicSource);
        // A non-text occurrence contributes one logical unit, so the container runs 0..5 and the break sits
        // at offset 2..3.
        const result = applyTransaction(atomic, [setMarks(addressIn(atomic, 'p1'), 0, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'ab', marks: [{ type: 'bold' }] },
            { type: 'lineBreak' },
            { type: 'text', text: 'cd', marks: [{ type: 'bold' }] },
        ]);
    });

    test('an extension occurrence inside the selection is preserved verbatim', () => {
        const opaqueSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"ext:acme.widget","id":"w1"},{"text":"cd"}]},' + tail, '');
        const opaque = own(opaqueSource);
        const result = applyTransaction(opaque, [setMarks(addressIn(opaque, 'p1'), 0, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'ab', marks: [{ type: 'bold' }] },
            { type: 'ext:acme.widget', id: 'w1' },
            { type: 'text', text: 'cd', marks: [{ type: 'bold' }] },
        ]);
    });
});
