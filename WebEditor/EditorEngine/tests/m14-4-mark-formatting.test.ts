// WE-M1.4.4: the formatting behaviour of `setMarks` and `clearMarks`.
//
// Every expectation below is read back out of the published snapshot through the accepted inline reader, so
// the evidence is the canonical occurrence list rather than anything the mutation layer happens to remember.
// The container's printed content is compared as the exact ordered run list, with each run's complete mark
// signature, which is what makes "unrelated marks survive" and "only the requested kinds changed" provable
// statements rather than vibes.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    ClearMarksCommand,
    SetMarksCommand,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionResult,
} from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';
const tail = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}';

function wrap(blocks: string, styles: string): string {
    return head + (styles === '' ? '' : '"styles":' + styles + ',') + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// A single unmarked run, the ordinary case every partial partition test leans on.
const plainSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, '');
// One run carrying two ordinary marks, so "unrelated marks" is a concrete thing to check.
const italicSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"italic"},{"type":"link","href":"https://example.test","title":"kept"}]}]},' + tail, '');
// One run already carrying the kind the command asks for.
const boldSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"}]}]},' + tail, '');
// A colour mark whose nested ColorValue record the engine must copy rather than count as one node.
const colorSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#FF0000"}]}]},' + tail, '');
// Two ordinary runs, so a selection can straddle a run boundary.
const twoRunSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"italic"}]},{"text":"cd","marks":[{"type":"underline"}]}]},' + tail, '');
// A document whose own style catalog holds one character style, which is the only kind a `style` mark may
// reference without creating or modifying a registry definition.
const styleSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, '{"items":{"Em":{"type":"character","name":"Em"}}}');

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const plain = own(plainSource);
const italic = own(italicSource);
const bold = own(boldSource);
const color = own(colorSource);
const twoRuns = own(twoRunSource);
const styled = own(styleSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function selection(container: SnapshotAddress, first: number, second: number, affinity: string): unknown {
    return {
        anchor: { container, offset: first, affinity },
        focus: { container, offset: second, affinity },
    };
}

function setMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[], affinity: string): SetMarksCommand {
    return { kind: 'setMarks', selection: selection(container, first, second, affinity === '' ? 'downstream' : affinity), marks } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): ClearMarksCommand {
    return { kind: 'clearMarks', selection: selection(container, first, second, 'downstream'), marks } as unknown as ClearMarksCommand;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/**
 * The container's ordered run list exactly as the accepted inline reader reports it, each run reduced to
 * `type|text|mark signature`. A mark signature is its type plus every payload the reader exposes, so a changed
 * colour, a lost title or a dropped nested record shows up here rather than hiding behind a type-only name. Marks
 * keep the order the run carried them in, with the kinds a command asks for appended after them in request order.
 */
function runs(published: Snapshot | null, id: string): string[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const read = published.inlineContentOf(addressIn(published, id));

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    const signature: string[] = [];

    for (const occurrence of read.occurrences) {
        const marks: string[] = [];

        for (const mark of occurrence.marks) {
            let text = mark.type;

            if (mark.style !== '') {
                text += '/style=' + mark.style;
            }

            if (mark.double) {
                text += '/double';
            }

            if (mark.href !== '') {
                text += '/href=' + mark.href;
            }

            if (mark.title !== '') {
                text += '/title=' + mark.title;
            }

            if (mark.target !== '') {
                text += '/target=' + mark.target;
            }

            if (mark.styleId !== null) {
                text += '/styleId=' + mark.styleId;
            }

            if (mark.color !== null) {
                text += '/' + mark.color.kind + ':' + mark.color.hex + ':' + mark.color.theme + ':' + mark.color.tint;
            }

            marks.push(text);
        }

        signature.push(occurrence.type + '|' + occurrence.text + '|' + marks.join(','));
    }

    return signature;
}

const hex = (value: string, tint: number): unknown => ({ kind: 'hex', hex: value, theme: '', tint });

describe('setMarks formats an entire text run', () => {
    test('formatting the whole of one unmarked run leaves one marked run', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|bold']);
    });

    test('formatting the whole of a run that already carries another mark keeps that mark', () => {
        const result = applyTransaction(italic, [setMarks(addressIn(italic, 'p1'), 0, 6, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|italic,link/href=https://example.test/title=kept,bold']);
    });

    test('formatting the whole of a run across two ordinary runs keeps both runs apart', () => {
        const result = applyTransaction(twoRuns, [setMarks(addressIn(twoRuns, 'p1'), 0, 4, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        // The two source runs carry different marks, so neither reconstruction can merge with the other:
        // local normalization only joins runs whose complete metadata is equivalent.
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|ab|italic,bold', 'text|cd|underline,bold']);
    });
});

describe('setMarks partitions only the runs a partial selection covers', () => {
    test('a partial selection inside one run splits it into three runs', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|a|', 'text|bc|bold', 'text|def|']);
    });

    test('the original logical text is preserved exactly across the partition', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 2, 5, [{ type: 'italic' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        let text = '';

        for (const run of runs(result.snapshot, 'p1')) {
            text += run.split('|')[1];
        }

        expect(text).toBe('abcdef');
    });

    test('a selection that starts on a run boundary does not manufacture an empty front slice', () => {
        const result = applyTransaction(twoRuns, [setMarks(addressIn(twoRuns, 'p1'), 2, 3, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|ab|italic', 'text|c|underline,bold', 'text|d|underline']);
    });

    test('a selection straddling a run boundary reconstructs both runs and nothing else', () => {
        const result = applyTransaction(twoRuns, [setMarks(addressIn(twoRuns, 'p1'), 1, 3, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|a|italic', 'text|b|italic,bold', 'text|c|underline,bold', 'text|d|underline']);
    });

    test('a selection ending on a run boundary does not manufacture an empty back slice', () => {
        const result = applyTransaction(twoRuns, [setMarks(addressIn(twoRuns, 'p1'), 1, 2, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|a|italic', 'text|b|italic,bold', 'text|cd|underline']);
    });

    test('a backward selection formats the same ordered range and keeps the position roles', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 4, 2, [{ type: 'bold' }], 'upstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|ab|', 'text|cd|bold', 'text|ef|']);

        const step = (result.mapping as { steps: { kind: string; startOffset: number; endOffset: number; affinity: string }[] }).steps[0];

        expect(step.kind).toBe('mark');
        expect(step.startOffset).toBe(2);
        expect(step.endOffset).toBe(4);
        expect(step.affinity).toBe('upstream');
    });
});

describe('setMarks adds and updates only the kinds it names', () => {
    test('adding a supported mark to a run that does not carry it appends it', () => {
        const result = applyTransaction(italic, [setMarks(addressIn(italic, 'p1'), 0, 6, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|italic,link/href=https://example.test/title=kept,bold']);
    });

    test('updating an existing supported mark replaces that one record in place', () => {
        const result = applyTransaction(color, [setMarks(addressIn(color, 'p1'), 0, 6, [{ type: 'color', value: hex('00FF00', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|color/hex:00FF00::1']);
    });

    test('a colour mark request equal to the mark the run already carries changes nothing', () => {
        const result = applyTransaction(color, [setMarks(addressIn(color, 'p1'), 0, 6, [{ type: 'color', value: hex('FF0000', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(color);
        expect(result.commandsApplied).toBe(0);
    });

    test('unrelated marks and their applicable metadata survive a formatting change', () => {
        const result = applyTransaction(italic, [setMarks(addressIn(italic, 'p1'), 1, 5, [{ type: 'strike', double: true }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|a|italic,link/href=https://example.test/title=kept',
            'text|bcde|italic,link/href=https://example.test/title=kept,strike/double',
            'text|f|italic,link/href=https://example.test/title=kept',
        ]);
    });

    test('a description is accepted on every known kind, as the pinned validator accepts it', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'bold', description: 'noted' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|bold']);
    });

    test('neither command toggles: setMarks of an absent kind adds it, it never removes one', () => {
        const result = applyTransaction(bold, [setMarks(addressIn(bold, 'p1'), 0, 6, [{ type: 'italic' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|bold,italic']);
    });
});

describe('clearMarks removes only the kinds it names', () => {
    test('clearing one of two marks leaves the other untouched', () => {
        const result = applyTransaction(italic, [clearMarks(addressIn(italic, 'p1'), 0, 6, [{ type: 'italic' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|link/href=https://example.test/title=kept']);
    });

    test('clearing a kind the run does not carry reconstructs nothing and keeps the origin snapshot', () => {
        const result = applyTransaction(plain, [clearMarks(addressIn(plain, 'p1'), 1, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(plain);
        expect(result.commandsApplied).toBe(0);
    });

    test('clearMarks is not a clear-all: unrequested kinds survive', () => {
        const result = applyTransaction(italic, [clearMarks(addressIn(italic, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(italic);
    });

    test('clearing a kind over a partial selection partitions the run and removes the kind only inside', () => {
        const result = applyTransaction(bold, [clearMarks(addressIn(bold, 'p1'), 2, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|ab|bold', 'text|cd|', 'text|ef|bold']);
    });

    test('a clearMarks request is operative through its kind alone', () => {
        // The pinned MarkRequest vocabulary is shared by both commands and cannot distinguish a supplied
        // attribute from a defaulted one, so a removal never requires the caller to restate a payload it does
        // not use. This request carries a defaulted colour and still removes the colour mark.
        const result = applyTransaction(color, [clearMarks(addressIn(color, 'p1'), 0, 6, [{ type: 'color' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|']);
    });
});

describe('supported mark values are carried as complete canonical records', () => {
    test('a hex colour mark carries its nested ColorValue record', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'color', value: hex('1A2b3C', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|color/hex:1A2b3C::1']);
    });

    test('a theme colour mark carries its theme and tint', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'highlight', value: { kind: 'theme', hex: '', theme: 'accent1', tint: 0.5 } }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|highlight/theme::accent1:0.5']);
    });

    test('the auto colour is a well-formed value', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'color', value: { kind: 'auto', hex: '', theme: '', tint: 1 } }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|color/auto:::1']);
    });

    test('an underline carries a style from the pinned set', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'underline', style: 'wavy' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|underline/style=wavy']);
    });

    test('a strike carries its double flag', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'strike', double: true }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|strike/double']);
    });

    test('a link carries href, title and target', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'link', href: 'mailto:nowhere@example.test', title: 't', target: '_blank' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|link/href=mailto:nowhere@example.test/title=t/target=_blank']);
    });

    test('a style mark may reference a character style the document already defines', () => {
        const result = applyTransaction(styled, [setMarks(addressIn(styled, 'p1'), 0, 6, [{ type: 'style', styleId: 'Em' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|style/styleId=Em']);
    });

    // WE-M1.4.4-R1 (F03, AD-M04): canonical recognition no longer establishes mutation authorization, so the
    // single assertion that previously proved every bare kind the pinned draft writes as a name is applied by
    // this command is split. The authorized kinds still apply unchanged; the deferred known kinds refuse, for
    // both commands, under the mark-request code. That the reader still accepts those kinds, and that an existing
    // document carrying them stays readable, is proved by the deferred-content tests in the protection suite.
    test('every bare kind the pinned draft writes as a name is recognized, and only the authorized ones are applied', () => {
        const authorized = ['bold', 'italic', 'code', 'smallCaps', 'allCaps', 'hidden', 'subscript', 'superscript'];
        const deferred = ['font', 'fontSize', 'letterSpacing', 'scale', 'position', 'language', 'direction', 'comment', 'insertion', 'deletion', 'formatChange'];

        for (const type of authorized) {
            const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type }], '')], null);

            expect(result.status).toBe(TRANSACTION_STATUS.applied);
            expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|' + type]);
        }

        for (const type of deferred) {
            const setting = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type }], '')], null);
            const clearing = applyTransaction(plain, [clearMarks(addressIn(plain, 'p1'), 0, 6, [{ type }])], null);

            expect(setting.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(setting)).toBe(TRANSACTION_CODE.markInvalid);
            expect(nothingPublished(setting)).toBe(true);
            expect(clearing.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(clearing)).toBe(TRANSACTION_CODE.markInvalid);
            expect(nothingPublished(clearing)).toBe(true);
        }
    });
});

describe('mark requests outside the pinned vocabulary or its payload rules refuse', () => {
    test('a mark type outside the pinned vocabulary refuses', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'strong' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a well-formed extension mark refuses, because it has no canonical semantics', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'ext:acme.bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a payload on a kind the pinned draft writes as a bare name refuses', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'bold', value: hex('FF0000', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a colour mark without a colour refuses', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'color' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a malformed colour refuses', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'color', value: { kind: 'hex', hex: '#FF0000', theme: '', tint: 0 } }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('an unknown underline style refuses', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'underline', style: 'curly' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a link without a target refuses', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'link', title: 't' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a link with a disallowed scheme refuses', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'link', href: 'javascript:alert(1)' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a style mark without a styleId refuses', () => {
        const result = applyTransaction(styled, [setMarks(addressIn(styled, 'p1'), 0, 6, [{ type: 'style' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a style mark naming a style this document does not define refuses, because a mark command never creates a registry definition', () => {
        const result = applyTransaction(styled, [setMarks(addressIn(styled, 'p1'), 0, 6, [{ type: 'style', styleId: 'Nope' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a style mark naming a paragraph style refuses, because a run may only use a character style', () => {
        const paragraphStyled = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, '{"items":{"H1":{"type":"paragraph","name":"H1"}}}'));
        const result = applyTransaction(paragraphStyled, [setMarks(addressIn(paragraphStyled, 'p1'), 0, 6, [{ type: 'style', styleId: 'H1' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a command naming one kind twice refuses, because it would leave a duplicate mark type on a run', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'bold' }, { type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a mark request whose colour is not a record is refused by command normalization', () => {
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'color', value: 5 }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });
});

describe('mark combinations the pinned contract reports as an error or a warning refuse', () => {
    test('adding subscript to a run that carries superscript refuses as a mark conflict', () => {
        const superSource = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"superscript"}]}]},' + tail, ''));
        const result = applyTransaction(superSource, [setMarks(addressIn(superSource, 'p1'), 0, 6, [{ type: 'subscript' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('an origin carrying a mark-set error cannot reach a command at all, because the loader refuses it', () => {
        // This is the guarantee the resulting-set proof rests on: a subscript/superscript pair is a canonical
        // error, so no snapshot exists for a command to operate on. Only warning-bearing sets can be origins,
        // and those are handled by the protected-content policy instead.
        const loaded = loadDocument(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"subscript"},{"type":"superscript"}]}]},' + tail, ''), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics[0].code).toBe('validation.markConflict');
    });

    // WE-M1.4-A4 adopts DocumentPlatform Amendment A4 (DJSON r0.4.1), which retires the `validation.markConflict`
    // warning for a simultaneous `color`/`highlight` pair. Such a run is therefore an ordinary unprotected run and a
    // command may change it. This expectation replaces the refusal the superseded r0.4 contract required; the authority
    // for the change is the accepted amendment. The two colour marks are asserted unchanged so the proof is that only
    // the requested kind changed.
    test('a simultaneous color and highlight pair is an ordinary run, so a command that changes it applies', () => {
        const pairSource = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#00FF00"}]}]},' + tail, ''));
        const result = applyTransaction(pairSource, [setMarks(addressIn(pairSource, 'p1'), 0, 6, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|color/hex:FF0000::1,highlight/hex:00FF00::1,bold']);
    });

    test('a command that provably changes nothing on a warning-bearing run keeps it untouched', () => {
        // The no-op guarantee belongs to genuinely warning-bearing content, which under Amendment A4 means an unknown
        // mark rather than the colour pair. Clearing a kind the run does not carry still commits as a no-change and
        // keeps the protected run verbatim.
        const unknownSource = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bogus"}]}]},' + tail, ''));
        const result = applyTransaction(unknownSource, [clearMarks(addressIn(unknownSource, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(unknownSource);
    });
});
