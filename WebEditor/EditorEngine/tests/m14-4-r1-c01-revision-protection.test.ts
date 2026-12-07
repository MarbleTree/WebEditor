// WE-M1.4.4-R1 (C01, TD-61): the shared revision-family protection policy.
//
// The mark module used to hold a private predicate that the text and structural modules did not consult, so
// a run carrying a `comment`, `insertion`, `deletion` or `formatChange` mark was protected from formatting
// but not from being partitioned, shortened, removed, re-hosted or used as a formatting-inheritance source.
// C01 establishes one predicate - `protectedMutationRun` in `src/transactions/protection.ts` - and this file
// is the evidence that it now governs every mutation primitive the same way: the occurrence is kept whole and
// untouched, or the command refuses and publishes nothing.
//
// The evidence is deliberately read back out of the published canonical document rather than out of internal
// model state, which is what makes "the untouched occurrence survived verbatim" a checkable statement.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    ClearMarksCommand,
    DeleteSelectionCommand,
    InsertTextCommand,
    MergeBlocksCommand,
    ReplaceSelectionCommand,
    SetMarksCommand,
    SplitBlockCommand,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionResult,
} from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';
const tail = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}';

function wrap(blocks: string, styles: string): string {
    return head + (styles === '' ? '' : '"styles":' + styles + ',') + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const REVISION_KINDS = ['comment', 'insertion', 'deletion', 'formatChange'];

function markOf(kind: string): string {
    return '{"type":"' + kind + '"}';
}

// A paragraph whose single run carries one revision-family mark. Every refusal below is proved against this
// shape, so the same evidence repeats for all four kinds.
function revisionSource(kind: string): string {
    return wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[' + markOf(kind) + ']}]},' + tail, '');
}

// A revision-bearing run and an ordinary run in one container, so a command can be proved to touch only one
// of them and the boundary between them can be exercised from both sides.
function mixedSource(kind: string): string {
    return wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"}]},{"text":"ghij","marks":[' + markOf(kind) + ']}]},' + tail, '');
}

// Two revision-bearing runs separated by an ordinary run, so removing the ordinary run makes them adjacent
// and the normalization barrier becomes observable.
function pairSource(kind: string): string {
    return wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[' + markOf(kind) + ']},{"text":"cd"},{"text":"ef","marks":[' + markOf(kind) + ']}]},' + tail, '');
}

// A revision-bearing run in the second of two adjacent paragraphs, so a merge would re-host it.
function mergeSource(kind: string): string {
    return wrap('{"id":"p1","type":"paragraph","content":[{"text":"xy"}]},{"id":"p2","type":"paragraph","content":[{"text":"ab","marks":[' + markOf(kind) + ']}]},' + tail, '');
}

// A revision-bearing run in the retained paragraph of a merge whose retired paragraph is ordinary, so the
// merge is authorized and the protected occurrence has to survive inside it.
function retainedSource(kind: string): string {
    return wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[' + markOf(kind) + ']}]},{"id":"p2","type":"paragraph","content":[{"text":"cd"}]},' + tail, '');
}

// A run carrying a deferred but non-contextual mark. C01 must not fold every deferred mark into the unsafe
// set: `font` is a known canonical mark the validator reports nothing for, so the run stays ordinary content.
const deferredSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"font"}]},{"text":"cd"}]},' + tail, '');

// An ordinary paragraph in a document that also carries a revision-bearing paragraph, so ordinary formatting
// can be proved unaffected by the widened policy.
function ordinarySource(kind: string): string {
    return wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij","marks":[' + markOf(kind) + ']}]},' + tail, '');
}

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function insertText(container: SnapshotAddress, offset: number, affinity: string, text: string): InsertTextCommand {
    return { kind: 'insertText', container, offset, affinity, text } as unknown as InsertTextCommand;
}

function deleteSelection(container: SnapshotAddress, anchorOffset: number, focusOffset: number): DeleteSelectionCommand {
    return {
        kind: 'deleteSelection',
        selection: {
            anchor: { container, offset: anchorOffset, affinity: 'downstream' },
            focus: { container, offset: focusOffset, affinity: 'downstream' },
        },
    } as unknown as DeleteSelectionCommand;
}

function replaceSelection(container: SnapshotAddress, anchorOffset: number, focusOffset: number, text: string): ReplaceSelectionCommand {
    return {
        kind: 'replaceSelection',
        selection: {
            anchor: { container, offset: anchorOffset, affinity: 'downstream' },
            focus: { container, offset: focusOffset, affinity: 'downstream' },
        },
        text,
    } as unknown as ReplaceSelectionCommand;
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

function splitBlock(container: SnapshotAddress, offset: number, affinity: string, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity, newId } as unknown as SplitBlockCommand;
}

function mergeBlocks(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as MergeBlocksCommand;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/** The container's inline collection exactly as the canonical writer prints it, carriers and marks included. */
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

/** The warning codes the accepted validator reports for a snapshot, read back out of its own canonical text. */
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

describe('a run carrying a revision-family mark is protected by the shared predicate', () => {
    for (const kind of REVISION_KINDS) {
        describe(kind, () => {
            const revision = own(revisionSource(kind));
            const mixed = own(mixedSource(kind));
            const mergeFixture = own(mergeSource(kind));

            test('an insertion inside the run refuses rather than partitioning it', () => {
                const originText = revision.canonicalText().text;
                const result = applyTransaction(revision, [insertText(addressIn(revision, 'p1'), 3, 'downstream', 'XY')], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
                expect(nothingPublished(result)).toBe(true);
                expect(revision.canonicalText().text).toBe(originText);
            });

            test('a partial deletion of the run refuses rather than shortening it', () => {
                const originText = revision.canonicalText().text;
                const result = applyTransaction(revision, [deleteSelection(addressIn(revision, 'p1'), 2, 4)], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
                expect(nothingPublished(result)).toBe(true);
                expect(revision.canonicalText().text).toBe(originText);
            });

            test('a complete deletion of the run refuses rather than removing it', () => {
                const originText = revision.canonicalText().text;
                const result = applyTransaction(revision, [deleteSelection(addressIn(revision, 'p1'), 0, 6)], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
                expect(nothingPublished(result)).toBe(true);
                expect(revision.canonicalText().text).toBe(originText);
            });

            test('a replacement of the run refuses rather than re-hosting its text', () => {
                const originText = revision.canonicalText().text;
                const result = applyTransaction(revision, [replaceSelection(addressIn(revision, 'p1'), 0, 6, 'ZZ')], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
                expect(nothingPublished(result)).toBe(true);
                expect(revision.canonicalText().text).toBe(originText);
            });

            test('a formatting command over the run refuses', () => {
                const result = applyTransaction(revision, [setMarks(addressIn(revision, 'p1'), 0, 6, [{ type: 'bold' }])], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
                expect(nothingPublished(result)).toBe(true);
            });

            test('clearing a revision mark the run does not carry is still a no-change, not a mutation', () => {
                const result = applyTransaction(revision, [clearMarks(addressIn(revision, 'p1'), 0, 6, [{ type: 'bold' }])], null);

                expect(result.status).toBe(TRANSACTION_STATUS.noChange);
                expect(result.snapshot).toBe(revision);
            });

            test('a split whose boundary falls inside the run refuses rather than dividing it', () => {
                const originText = revision.canonicalText().text;
                const result = applyTransaction(revision, [splitBlock(addressIn(revision, 'p1'), 3, 'downstream', 'pTail')], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
                expect(nothingPublished(result)).toBe(true);
                expect(revision.canonicalText().text).toBe(originText);
            });

            test('a split that would re-host the whole run into the tail paragraph refuses', () => {
                // The boundary sits at the run's start, so nothing is partitioned; the run would simply
                // change paragraph, which is the relocation the shared policy also bars.
                const originText = mixed.canonicalText().text;
                const result = applyTransaction(mixed, [splitBlock(addressIn(mixed, 'p1'), 6, 'downstream', 'pTail')], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
                expect(nothingPublished(result)).toBe(true);
                expect(mixed.canonicalText().text).toBe(originText);
            });

            test('a merge that would re-host the run into the retained paragraph refuses', () => {
                const originText = mergeFixture.canonicalText().text;
                const result = applyTransaction(mergeFixture, [mergeBlocks(addressIn(mergeFixture, 'p1'), addressIn(mergeFixture, 'p2'))], null);

                expect(result.status).toBe(TRANSACTION_STATUS.refused);
                expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
                expect(nothingPublished(result)).toBe(true);
                expect(mergeFixture.canonicalText().text).toBe(originText);
            });
        });
    }
});

describe('inserted text never inherits a revision-family mark', () => {
    for (const kind of REVISION_KINDS) {
        test('downstream affinity at the boundary of a ' + kind + ' run inserts an unformatted run', () => {
            const mixed = own(mixedSource(kind));
            const result = applyTransaction(mixed, [insertText(addressIn(mixed, 'p1'), 6, 'downstream', 'XY')], null);

            expect(result.status).toBe(TRANSACTION_STATUS.applied);
            expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
                { type: 'text', text: 'abcdef', marks: [{ type: 'bold' }] },
                { type: 'text', text: 'XY' },
                { type: 'text', text: 'ghij', marks: [{ type: kind }] },
            ]);
        });

        test('upstream affinity at the same boundary inherits only the ordinary run formatting', () => {
            const mixed = own(mixedSource(kind));
            const result = applyTransaction(mixed, [insertText(addressIn(mixed, 'p1'), 6, 'upstream', 'XY')], null);

            expect(result.status).toBe(TRANSACTION_STATUS.applied);
            // The inserted run takes the bold formatting of the run that ends at the caret and normalizes
            // into it; the revision mark never crosses the boundary in either direction.
            expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
                { type: 'text', text: 'abcdefXY', marks: [{ type: 'bold' }] },
                { type: 'text', text: 'ghij', marks: [{ type: kind }] },
            ]);
        });

        test('a caret inside a ' + kind + ' run still refuses even though inheritance alone would be safe', () => {
            const revision = own(revisionSource(kind));
            const result = applyTransaction(revision, [insertText(addressIn(revision, 'p1'), 3, 'upstream', 'XY')], null);

            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        });
    }
});

describe('untouched revision-bearing occurrences survive', () => {
    for (const kind of REVISION_KINDS) {
        test('formatting an ordinary run leaves the ' + kind + ' run byte-identical', () => {
            const mixed = own(mixedSource(kind));
            const result = applyTransaction(mixed, [setMarks(addressIn(mixed, 'p1'), 0, 6, [{ type: 'italic' }])], null);

            expect(result.status).toBe(TRANSACTION_STATUS.applied);
            // `setMarks` adds the requested mark; the run's pre-existing bold stays, and the revision run
            // outside the selection is untouched.
            expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
                { type: 'text', text: 'abcdef', marks: [{ type: 'bold' }, { type: 'italic' }] },
                { type: 'text', text: 'ghij', marks: [{ type: kind }] },
            ]);
        });

        test('deleting the ordinary run between two ' + kind + ' runs never merges them', () => {
            const pair = own(pairSource(kind));
            const result = applyTransaction(pair, [deleteSelection(addressIn(pair, 'p1'), 2, 4)], null);

            expect(result.status).toBe(TRANSACTION_STATUS.applied);
            // Two runs the origin document chose to keep separate, both protected, so local normalization
            // treats each as a barrier: the result is still two runs, not one absorbed `abef`.
            expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
                { type: 'text', text: 'ab', marks: [{ type: kind }] },
                { type: 'text', text: 'ef', marks: [{ type: kind }] },
            ]);
        });

        test('a merge whose retained paragraph holds the ' + kind + ' run preserves it verbatim', () => {
            const retained = own(retainedSource(kind));
            const result = applyTransaction(retained, [mergeBlocks(addressIn(retained, 'p1'), addressIn(retained, 'p2'))], null);

            expect(result.status).toBe(TRANSACTION_STATUS.applied);
            expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
                { type: 'text', text: 'ab', marks: [{ type: kind }] },
                { type: 'text', text: 'cd' },
            ]);
        });

        test('an unrelated edit in another paragraph leaves the ' + kind + ' paragraph untouched', () => {
            const ordinary = own(ordinarySource(kind));
            const result = applyTransaction(ordinary, [insertText(addressIn(ordinary, 'p1'), 3, 'downstream', 'XY')], null);

            expect(result.status).toBe(TRANSACTION_STATUS.applied);
            expect(contentOf(result.snapshot, 'p1')).toStrictEqual([{ type: 'text', text: 'abcXYdef' }]);
            expect(contentOf(result.snapshot, 'p2')).toStrictEqual([{ type: 'text', text: 'ghij', marks: [{ type: kind }] }]);
            expect(result.snapshot).not.toBe(ordinary);
        });
    }
});

describe('the widened policy is contextual, not a ban on deferred marks', () => {
    test('a run carrying a deferred non-revision mark is still editable', () => {
        const snapshot = own(deferredSource);
        const originText = snapshot.canonicalText().text;
        const result = applyTransaction(snapshot, [insertText(addressIn(snapshot, 'p1'), 1, 'downstream', 'Q')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'aQb', marks: [{ type: 'font' }] },
            { type: 'text', text: 'cd' },
        ]);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('a deferred non-revision mark still normalizes with an equivalent created run', () => {
        const snapshot = own(deferredSource);
        const result = applyTransaction(snapshot, [insertText(addressIn(snapshot, 'p1'), 2, 'upstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        // The upstream neighbour at that boundary is the `font` run, which the shared predicate does not
        // protect, so the inserted run inherits it and local normalization merges the two - the behaviour a
        // revision-family mark blocks in the same position.
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'abXY', marks: [{ type: 'font' }] },
            { type: 'text', text: 'cd' },
        ]);
    });

    test('ordinary supported formatting is unaffected in a document that also carries a revision run', () => {
        const snapshot = own(ordinarySource('comment'));
        const result = applyTransaction(snapshot, [setMarks(addressIn(snapshot, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([{ type: 'text', text: 'abcdef', marks: [{ type: 'bold' }] }]);
        expect(contentOf(result.snapshot, 'p2')).toStrictEqual([{ type: 'text', text: 'ghij', marks: [{ type: 'comment' }] }]);
    });

    test('a bare revision-family mark produces no diagnostic, so protection cannot rest on one', () => {
        expect(warningCodes(own(revisionSource('comment')))).toStrictEqual([]);
    });
});
