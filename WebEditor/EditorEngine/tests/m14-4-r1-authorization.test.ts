// WE-M1.4.4-R1 (F03): positive mark-mutation authorization.
//
// Canonical recognition does not establish mutation authorization (AD-M04). The pinned `KNOWN_MARK_TYPES`
// vocabulary is twenty-five kinds; the mark commands authorize fourteen of them by name, defer eleven whose shape
// the draft recognizes but whose authoring, removal, partitioning or contextual semantics it does not define, and
// refuse extension and unknown kinds outright. The evidence below is the published document read back through the
// accepted reader and validator: every authorized kind applies, every deferred kind is refused by name by both
// commands, and a document that already carries a deferred kind stays readable with its record preserved verbatim
// through unrelated formatting.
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

const plainSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, '');
// A document whose own catalog holds one character style, the only `style` reference a mark command may make.
const styleSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, '{"items":{"Em":{"type":"character","name":"Em"}}}');
// A run carrying two deferred kinds the pinned draft recognizes as bare names, so the document is canonical and
// warning-free while the engine is still not authorized to write those kinds.
const deferredSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"font"},{"type":"language"}]}]},' + tail, '');
// A run carrying a revision-family mark, whose meaning is contextual to the text around it.
const revisionSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"insertion"}]}]},' + tail, '');
// A run carrying an authorized kind alongside a revision-family kind, so a removal that provably would change the
// set has to refuse rather than rebuild the run and partition the revision mark.
const mixedRevisionSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"},{"type":"comment"}]}]},' + tail, '');
// A run carrying an unknown kind, which the accepted validator reports as warning-bearing and therefore protected.
const unknownSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"strong"}]}]},' + tail, '');
// A run carrying a well-formed extension mark, likewise protected.
const extensionSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"ext:acme.bold"}]}]},' + tail, '');

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const plain = own(plainSource);
const styled = own(styleSource);
const deferred = own(deferredSource);
const revision = own(revisionSource);
const mixedRevision = own(mixedRevisionSource);
const unknownMark = own(unknownSource);
const extensionMark = own(extensionSource);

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
            const record = block as { id?: string; content?: unknown[] };

            if (record.id === id) {
                return record.content as unknown[];
            }
        }
    }

    throw new Error('the container ' + id + ' is not in the published document');
}

/** Each published run as `text|kind:kind`, so mark identity is read straight off the document. */
function signatures(published: Snapshot | null, id: string): string[] {
    const lines: string[] = [];

    for (const entry of contentOf(published, id)) {
        const record = entry as { text?: string; marks?: Array<{ type: string }> };
        const kinds: string[] = [];

        for (const mark of record.marks === undefined ? [] : record.marks) {
            kinds.push(mark.type);
        }

        lines.push((record.text as string) + (kinds.length === 0 ? '' : '|' + kinds.join(':')));
    }

    return lines;
}

/** The sorted multiset of warning codes the accepted validator reports for a snapshot's canonical text. */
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

/** The document's own style catalog, read back out of the published canonical text. */
function stylesOf(published: Snapshot | null): unknown {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    return (JSON.parse(published.canonicalText().text) as { styles?: unknown }).styles as unknown;
}

// The fourteen kinds the mark commands are authorized to write, each with the payload the pinned draft states for
// it. `style` is exercised separately because its reference has to resolve in the document's own catalog.
const AUTHORIZED: Array<[string, unknown]> = [
    ['bold', { type: 'bold' }],
    ['italic', { type: 'italic' }],
    ['underline', { type: 'underline', style: 'wavy' }],
    ['strike', { type: 'strike', double: true }],
    ['subscript', { type: 'subscript' }],
    ['superscript', { type: 'superscript' }],
    ['code', { type: 'code' }],
    ['smallCaps', { type: 'smallCaps' }],
    ['allCaps', { type: 'allCaps' }],
    ['hidden', { type: 'hidden' }],
    ['color', { type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }],
    ['highlight', { type: 'highlight', value: { kind: 'theme', hex: '', theme: 'accent1', tint: 0.5 } }],
    ['link', { type: 'link', href: 'https://example.test', title: 'T', target: '_blank' }],
];

// The eleven kinds the pinned draft recognizes but the engine is not authorized to write (TD-58).
const DEFERRED = ['font', 'fontSize', 'letterSpacing', 'scale', 'position', 'language', 'direction', 'comment', 'insertion', 'deletion', 'formatChange'];

describe('every authorized mark kind is writable by both commands', () => {
    for (const entry of AUTHORIZED) {
        const kind = entry[0];
        const request = entry[1];

        test('setMarks writes ' + kind + ' and clearMarks removes it again', () => {
            const set = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [request])], null);

            expect(set.status).toBe(TRANSACTION_STATUS.applied);
            expect(signatures(set.snapshot, 'p1')).toStrictEqual(['abcdef|' + kind]);

            const cleared = applyTransaction(set.snapshot as Snapshot, [clearMarks(addressIn(set.snapshot as Snapshot, 'p1'), 0, 6, [{ type: kind }])], null);

            expect(cleared.status).toBe(TRANSACTION_STATUS.applied);
            expect(signatures(cleared.snapshot, 'p1')).toStrictEqual(['abcdef']);
        });
    }

    test('a style mark references a character style the document already defines', () => {
        const result = applyTransaction(styled, [setMarks(addressIn(styled, 'p1'), 1, 5, [{ type: 'style', styleId: 'Em' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        // The style reference survives on the covered middle only, and the document's own catalog is untouched,
        // because a mark command never creates or modifies a registry definition.
        expect(signatures(result.snapshot, 'p1')).toStrictEqual(['a', 'bcde|style', 'f']);
        expect(stylesOf(result.snapshot)).toStrictEqual(stylesOf(styled));
    });

    test('a supported nested mark value is copied into the published record', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'abcdef', marks: [{ type: 'color', value: '#ff0000' }] },
        ]);
    });
});

describe('a deferred kind is refused by name, by both commands', () => {
    for (const kind of DEFERRED) {
        test('setMarks refuses ' + kind, () => {
            const originText = plain.canonicalText().text;
            const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: kind }])], null);

            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
            expect(result.diagnostics[0].message).toContain('mutation semantics are deferred (TD-58)');
            expect(nothingPublished(result)).toBe(true);
            expect(plain.canonicalText().text).toBe(originText);
        });

        test('clearMarks refuses ' + kind + ' even when no run carries it', () => {
            // The authorization check comes before the clearMarks early exit and before the window walk, so a
            // removal request naming a deferred kind cannot slip through as a no-change.
            const originText = plain.canonicalText().text;
            const result = applyTransaction(plain, [clearMarks(addressIn(plain, 'p1'), 0, 6, [{ type: kind }])], null);

            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
            expect(result.diagnostics[0].message).toContain('mutation semantics are deferred (TD-58)');
            expect(nothingPublished(result)).toBe(true);
            expect(plain.canonicalText().text).toBe(originText);
        });
    }
});

describe('a document carrying deferred kinds stays readable, and its records survive', () => {
    test('the deferred document loads, reads and validates without a warning', () => {
        expect(warningCodes(deferred)).toStrictEqual([]);

        const read = deferred.inlineContentOf(addressIn(deferred, 'p1'));
        let text = '';

        for (const occurrence of read.occurrences) {
            text += occurrence.text;
        }

        expect(text).toBe('abcdef');
        expect(signatures(deferred, 'p1')).toStrictEqual(['abcdef|font:language']);
    });

    test('formatting a deferred-bearing run preserves both deferred records on every slice', () => {
        const result = applyTransaction(deferred, [setMarks(addressIn(deferred, 'p1'), 1, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'a', marks: [{ type: 'font' }, { type: 'language' }] },
            { type: 'text', text: 'bcde', marks: [{ type: 'font' }, { type: 'language' }, { type: 'bold' }] },
            { type: 'text', text: 'f', marks: [{ type: 'font' }, { type: 'language' }] },
        ]);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual([]);
    });

    test('clearing an authorized kind leaves the deferred records exactly where they were', () => {
        const originText = deferred.canonicalText().text;
        const result = applyTransaction(deferred, [clearMarks(addressIn(deferred, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot === deferred).toBe(true);
        expect(deferred.canonicalText().text).toBe(originText);
    });
});

describe('revision-family content is conservatively protected', () => {
    test('a command that would change a revision-bearing run refuses', () => {
        const originText = revision.canonicalText().text;
        const result = applyTransaction(revision, [setMarks(addressIn(revision, 'p1'), 1, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.diagnostics[0].message).toContain('revision-family mark');
        expect(nothingPublished(result)).toBe(true);
        expect(revision.canonicalText().text).toBe(originText);
    });

    test('removing another kind from a revision-bearing run also refuses, because it would rebuild that run', () => {
        const result = applyTransaction(mixedRevision, [clearMarks(addressIn(mixedRevision, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a command that provably does not change a revision-bearing run keeps it verbatim', () => {
        const result = applyTransaction(revision, [clearMarks(addressIn(revision, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot === revision).toBe(true);
        expect(signatures(revision, 'p1')).toStrictEqual(['abcdef|insertion']);
    });

    test('a selection whose only content is a revision-bearing run refuses rather than skipping it', () => {
        // AD-M02: success never implies every selected occurrence was formatted, but protected text that the
        // command would have to modify is refused atomically rather than silently skipped.
        const result = applyTransaction(revision, [setMarks(addressIn(revision, 'p1'), 0, 6, [{ type: 'italic' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });
});

describe('unknown and extension marks stay outside the authorization policy', () => {
    test('a request naming an unknown kind is refused as outside the vocabulary', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'strong' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(result.diagnostics[0].message).toContain('outside the pinned canonical mark vocabulary');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a request naming an extension kind is refused, for both commands', () => {
        const set = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'ext:acme.bold' }])], null);
        const clear = applyTransaction(plain, [clearMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'ext:acme.bold' }])], null);

        expect(set.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(set)).toBe(TRANSACTION_CODE.markInvalid);
        expect(clear.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(clear)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(set)).toBe(true);
        expect(nothingPublished(clear)).toBe(true);
    });

    test('an unknown-bearing run is protected rather than reinterpreted', () => {
        const before = warningCodes(unknownMark);

        expect(before).toContain('validation.markUnknown');

        const result = applyTransaction(unknownMark, [setMarks(addressIn(unknownMark, 'p1'), 1, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
        // The tolerated warning is neither introduced nor worsened by the attempt.
        expect(warningCodes(unknownMark)).toStrictEqual(before);
    });

    test('an extension-bearing run is protected, and its payload is not propagated', () => {
        const result = applyTransaction(extensionMark, [setMarks(addressIn(extensionMark, 'p1'), 1, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
        expect(extensionMark.canonicalText().text).toContain('ext:acme.bold');
    });
});
