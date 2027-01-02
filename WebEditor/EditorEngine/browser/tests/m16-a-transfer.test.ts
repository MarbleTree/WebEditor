// @vitest-environment jsdom
// WE-M1.6-A (WP2, WP3): the bounded document transfer.
//
// These are the guarantees that can be proven without a Blazor transport: that the per-message capacity is derived from
// the measured protocol envelope rather than set; that an import is a state machine whose every abnormal arrival is a
// typed refusal; that publication is atomic and happens only after the whole payload has been checked against its
// declaration; that cancellation and refusal release what was retained; and that an export is captured against the
// document state it came from rather than the one on screen when the last chunk is sent.
//
// What is deliberately NOT proven here: that a real Blazor message fits. That needs the live host, and a browser-only
// simulation is not evidence of transport compliance (ImplementationPlan A-6). See the live verification harness.

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import {
    EditorSession,
    EngineModule,
    DEFAULT_ALLOWANCES,
    PresentationAllowances,
    DEFAULT_TRANSFER_ALLOWANCES,
    transferAllowancesOf,
    ordinaryExportBytes,
    DOCUMENT_CHUNK_ENVELOPE,
    planChunkBudget,
    chunkOffsets,
    captureExport,
    ChunkedExport,
    DocumentImport,
    digestOf,
    escapeByteFor,
    serializedBytes,
    hostSerializedBytes,
    hostEscapeByteFor,
} from '../src/index';

const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

function flowDocument(blocks: { id: string; type: string; content: unknown[] }[]): string {
    return JSON.stringify({
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks }],
    });
}

function paragraph(id: string, text: string): { id: string; type: string; content: unknown[] } {
    return { id, type: 'paragraph', content: [{ text }] };
}

function formattedParagraph(id: string, text: string): { id: string; type: string; content: unknown[] } {
    // Formatted in the way that matters for transport: several styled runs rather than one. The runs are kept long so
    // the document stays inside the projection allowance while still carrying per-run markup on the wire.
    const runs: unknown[] = [];
    const RUN = 200;
    for (let start = 0, index = 0; start < text.length; start += RUN, index += 1) {
        const piece = text.slice(start, start + RUN);
        runs.push(index % 2 === 0
            ? { text: piece, marks: ['bold'] }
            : { text: piece, marks: [{ type: 'color', value: '#123456' }] });
    }
    return { id, type: 'paragraph', content: runs };
}

function sparseDocument(chars: number): string {
    return flowDocument([paragraph('p1', 'a'.repeat(chars))]);
}

function formattedDocument(chars: number): string {
    // A formatted document of the same character count carries far more canonical text than a sparse one, which is the
    // point: the transport bound is about bytes on the wire, not characters on screen.
    const unit = 'lorem ipsum dolor ';
    const repeats = Math.ceil(chars / unit.length);
    let text = '';
    for (let index = 0; index < repeats; index += 1) {
        text += unit;
    }
    return flowDocument([formattedParagraph('p1', text.slice(0, chars))]);
}

const SMALL = flowDocument([paragraph('p1', 'first paragraph'), paragraph('p2', 'second paragraph')]);
const OTHER = flowDocument([paragraph('p1', 'a completely different document')]);

const sessions: EditorSession[] = [];

function session(overrides: Partial<PresentationAllowances> | null = null): EditorSession {
    const created = new EditorSession(ENGINE, overrides);
    created.initialize();
    sessions.push(created);
    return created;
}

afterEach(() => {
    for (const created of sessions.splice(0)) {
        created.dispose();
    }
});

describe('per-message capacity is derived, not configured', () => {
    test('the derived message stays inside the effective response allowance', () => {
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, DEFAULT_ALLOWANCES.maxInteropResponseBytes,
            { transferId: 'i1-export1', digest: 'ab'.repeat(16) });
        expect(budget.ok).toBe(true);
        expect(budget.messageBytes).toBeLessThanOrEqual(DEFAULT_ALLOWANCES.maxInteropResponseBytes);
        expect(budget.textBytes).toBeLessThan(DEFAULT_ALLOWANCES.maxInteropResponseBytes);
        expect(budget.overheadBytes).toBeGreaterThan(0);
        expect(budget.messageBytes).toBe(budget.textBytes + budget.overheadBytes);
    });

    test('tightening the response allowance tightens the chunk, with no separate chunk knob to widen', () => {
        const identity = { transferId: 'i1-export1', digest: 'ab'.repeat(16) };
        const defaultBudget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, DEFAULT_ALLOWANCES.maxInteropResponseBytes, identity);
        const minimumBudget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 4 * 1024, identity);

        expect(minimumBudget.textBytes).toBeLessThan(defaultBudget.textBytes);
        expect(minimumBudget.messageBytes).toBeLessThanOrEqual(4 * 1024);
    });

    test('an unusable allowance narrows to the supported minimum rather than producing a negative capacity', () => {
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 16, { transferId: 'i1-export1', digest: 'ab'.repeat(16) });
        expect(budget.ok).toBe(true);
        expect(budget.textBytes).toBeGreaterThan(0);
        expect(budget.messageBytes).toBeLessThanOrEqual(4 * 1024);
    });

    test('the overhead grows with the identity it carries, so the bound is about the real message', () => {
        const shortId = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 64 * 1024, { transferId: 'a', digest: 'ab' });
        const longId = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 64 * 1024,
            { transferId: 'i123456789-export1234567890', digest: 'cd'.repeat(16) });
        expect(longId.overheadBytes).toBeGreaterThan(shortId.overheadBytes);
        expect(longId.textBytes).toBeLessThan(shortId.textBytes);
    });

    test('a budget the transfer cannot use is refused by name', () => {
        expect(() => new ChunkedExport(captureExport(session(null), DEFAULT_ALLOWANCES, DEFAULT_TRANSFER_ALLOWANCES, false),
            DOCUMENT_CHUNK_ENVELOPE,
            { ok: false, textBytes: 0, overheadBytes: 0, messageBytes: 0, detail: 'no capacity' },
            DEFAULT_TRANSFER_ALLOWANCES.maxTransferChunks)).toThrow(TypeError);
    });
});

describe('chunk boundaries respect Unicode', () => {
    test('a cut never splits a surrogate pair, and the reassembly is byte-identical', () => {
        // Emoji, CJK, combining marks and the escapes the host's encoder expands to six bytes each.
        const text = 'a'.repeat(40) + '😀🎉' + '你好' + 'é' + '̈' + '"' + '\\' + '<>&'
            + 'b'.repeat(40) + '𝿧'.repeat(20);
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 4 * 1024, { transferId: 'i1-t1', digest: digestOf(text) });
        const offsets = chunkOffsets(text, Math.max(8, Math.floor(text.length / 5)));

        let joined = '';
        let previous = 0;
        for (const offset of offsets) {
            const piece = text.slice(previous, offset);
            // A piece that ends in a lone high surrogate would corrupt the canonical text when the host reassembled it.
            const last = piece.charCodeAt(piece.length - 1);
            expect(Number.isNaN(last) || last < 0xd800 || last > 0xdbff).toBe(true);
            joined += piece;
            previous = offset;
        }
        joined += text.slice(previous);
        expect(joined).toBe(text);
        expect(digestOf(joined)).toBe(digestOf(text));
        expect(budget.ok).toBe(true);
    });

    test('an escaping-heavy payload costs bytes, not characters', () => {
        const plain = 'a'.repeat(2000);
        const escaped = '"\\n\\t\\u0001😀'.repeat(250);
        expect(utf8(escaped)).toBeGreaterThan(utf8(plain));
        expect(digestOf(plain)).not.toBe(digestOf(escaped));
    });
});

describe('chunk capacity is derived from the encoder that carries the chunk', () => {
    // WE-M1.6-A (WP2): the live Blazor host measures its own outgoing messages, and its encoder renders a quote as a
    // six-byte `\u0022` escape where the response encoder keeps a two-byte `\"`. A plan built on the response cost
    // under-charges a quote-heavy document by four bytes per quote, which is what the live host caught.
    test('the two encoders disagree about a quote, and the transfer uses the tighter one', () => {
        expect(escapeByteFor(0x22)).toBe(2);
        expect(hostEscapeByteFor(0x22)).toBe(6);
        expect(hostEscapeByteFor(0x5c)).toBe(2);
        expect(hostEscapeByteFor(0x7f)).toBe(6);
        expect(hostEscapeByteFor(0x2028)).toBe(6);
        expect(hostEscapeByteFor(0x61)).toBe(1);
        expect(hostSerializedBytes('a"b')).toBe(hostSerializedBytes('aab') + 5);
    });

    test('a quote-heavy document still produces messages inside the effective allowance', () => {
        const allowance = 4 * 1024;
        const text = formattedDocument(60000);
        const created = session(null);
        created.open(text);
        const capture = captureExport(created, created.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, false);
        expect(capture.ok).toBe(true);

        const exportItem = new ChunkedExport(capture, DOCUMENT_CHUNK_ENVELOPE,
            planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, allowance,
                { transferId: 'i1-export1', digest: capture.digest }),
            DEFAULT_TRANSFER_ALLOWANCES.maxTransferChunks);

        expect(exportItem.fault().code).toBe('');
        expect(exportItem.maxMessageBytes()).toBeLessThanOrEqual(allowance);
        // The same messages measured with the response encoder are smaller, which is the under-charge the plan no
        // longer makes; the bound the transfer holds itself to is the host's own figure.
        let largestResponse = 0;
        for (let index = 0; index < exportItem.count(); index += 1) {
            const chunk = exportItem.chunkAt(index);
            expect(chunk).not.toBeNull();
            const response = serializedBytes(chunk);
            if (response > largestResponse) {
                largestResponse = response;
            }
        }
        expect(largestResponse).toBeLessThan(exportItem.maxMessageBytes());
    });

    test('the tighter plan cuts more messages and still reassembles byte-identically', () => {
        const text = formattedDocument(60000);
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 4 * 1024,
            { transferId: 'i1-export1', digest: digestOf(text) });
        const offsets = chunkOffsets(text, budget.textBytes);
        let joined = '';
        let previous = 0;
        for (const offset of offsets) {
            joined += text.slice(previous, offset);
            previous = offset;
        }
        joined += text.slice(previous);
        expect(joined).toBe(text);
        expect(digestOf(joined)).toBe(digestOf(text));
        // A quote-heavy document of this size cannot fit the 4 KiB allowance in two messages once a quote costs six
        // bytes, which is the difference the measured encoder makes.
        expect(offsets.length).toBeGreaterThan(2);
    });
});

function utf8(text: string): number {
    let bytes = 0;
    for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index);
        if (code < 0x80) {
            bytes += 1;
        } else if (code < 0x800) {
            bytes += 2;
        } else if (code < 0xd800 || code > 0xdbff) {
            bytes += 3;
        } else {
            bytes += 4;
            index += 1;
        }
    }
    return bytes;
}

describe('export capture', () => {
    test('an ordinary export is bounded by the re-import allowance of the same configuration', () => {
        const s = session(null);
        s.open(SMALL);
        const transfer = transferAllowancesOf(null);
        const capture = captureExport(s, s.presentationAllowances(), transfer.allowances, false);

        expect(capture.ok).toBe(true);
        expect(capture.bytes).toBe(utf8(capture.text));
        expect(capture.digest).toBe(digestOf(capture.text));
        expect(capture.reimportSupported).toBe(true);
        expect(capture.recoveryOnly).toBe(false);
        expect(capture.ordinaryLimit).toBe(ordinaryExportBytes(s.presentationAllowances(), transfer.allowances));
    });

    test('the capture carries the change token of the state it came from', () => {
        const s = session(null);
        s.open(SMALL);
        const token = s.changeToken();
        expect(token).not.toBe('');

        const capture = captureExport(s, s.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, false);
        expect(capture.changeToken).toBe(token);
    });

    test('an export keeps its captured bytes while the live document changes underneath it', () => {
        const s = session(null);
        s.open(SMALL);
        const capture = captureExport(s, s.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, false);
        const chunked = new ChunkedExport(capture, DOCUMENT_CHUNK_ENVELOPE,
            planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, DEFAULT_ALLOWANCES.maxInteropResponseBytes,
                { transferId: 'i1-export1', digest: capture.digest }),
            DEFAULT_TRANSFER_ALLOWANCES.maxTransferChunks);

        // The person keeps working: the document in force is now a different one.
        s.open(OTHER);
        expect(s.changeToken()).not.toBe(capture.changeToken);

        const first = chunked.chunkAt(0);
        expect(first).not.toBeNull();
        expect(first!.text).toBe(capture.text.slice(0, first!.text.length));
        expect(chunked.capture.text).toBe(capture.text);
        expect(chunked.capture.digest).toBe(digestOf(capture.text));
    });

    test('a tightened allowance splits the same document into many measured messages', () => {
        const s = session(null);
        s.open(sparseDocument(30_000));
        const capture = captureExport(s, s.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, false);
        expect(capture.ok).toBe(true);

        // The 4 KiB supported minimum, not a separate chunk setting: the same document, a tighter transport.
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 4 * 1024,
            { transferId: 'i1-export1', digest: capture.digest });
        const chunked = new ChunkedExport(capture, DOCUMENT_CHUNK_ENVELOPE, budget,
            DEFAULT_TRANSFER_ALLOWANCES.maxTransferChunks);
        expect(chunked.count()).toBeGreaterThan(4);

        let reassembled = '';
        for (let index = 0; index < chunked.count(); index += 1) {
            const chunk = chunked.chunkAt(index);
            expect(chunk).not.toBeNull();
            reassembled += chunk!.text;
            expect(chunked.messageBytesAt(index)).toBeLessThanOrEqual(4 * 1024);
            expect(chunk!.bytes).toBe(capture.bytes);
            expect(chunk!.digest).toBe(capture.digest);
            expect(chunk!.count).toBe(chunked.count());
        }
        expect(reassembled).toBe(capture.text);
        expect(chunked.maxMessageBytes()).toBeLessThanOrEqual(4 * 1024);
    });

    test('a chunk count past the transfer allowance is refused rather than begun', () => {
        const s = session(null);
        s.open(sparseDocument(30_000));
        const capture = captureExport(s, s.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, false);
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 4 * 1024,
            { transferId: 'i1-export1', digest: capture.digest });
        const chunked = new ChunkedExport(capture, DOCUMENT_CHUNK_ENVELOPE, budget, 2);

        expect(chunked.fault().code).toBe('chunkCountExceeded');
        expect(chunked.count()).toBe(0);
        expect(chunked.chunkAt(0)).toBeNull();
    });
});

describe('import state machine', () => {
    function importer(s: EditorSession, transferId = 'i1-load1',
        expectedToken: string | null = s.changeToken()): DocumentImport {
        // WE-M1.6-A-R1 (F-A01): a transfer is authorized against a document the host has stored. A session whose document
        // was never acknowledged as stored is dirty by definition, and the accepted C02 contract then refuses the
        // replacement unless the caller declares the discard. The helper therefore credits the host with the state already
        // in force, which is the state a caller is actually in when it starts a load.
        if (s.changeToken() !== '') {
            expect(s.notePersisted(s.changeToken())).toBe(true);
        }
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, DEFAULT_ALLOWANCES.maxInteropResponseBytes,
            { transferId, digest: digestOf(OTHER) });
        return new DocumentImport(s, transferId, DOCUMENT_CHUNK_ENVELOPE, s.presentationAllowances(),
            DEFAULT_TRANSFER_ALLOWANCES, budget, expectedToken);
    }

    test('a complete payload is published through the session and moves the change token', () => {
        const s = session(null);
        s.open(SMALL);
        const before = s.changeToken();

        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);
        const text = OTHER;
        let accepted = true;
        for (let index = 0; index < text.length; index += 500) {
            const outcome = import1.accept(Math.floor(index / 500), text.slice(index, index + 500));
            accepted = accepted && outcome.ok;
        }
        expect(accepted).toBe(true);

        const committed = import1.commit();
        expect(committed.ok).toBe(true);
        expect(committed.changeToken).not.toBe(before);
        expect(s.summary().hasDocument).toBe(true);
        expect(import1.retainedChunks()).toBe(0);
        expect(import1.phaseOf()).toBe('retired');
    });

    test('a chunk for a transfer this layer never started is refused on its identity', () => {
        const s = session(null);
        s.open(SMALL);
        const before = s.exportCanonical().text;
        const import1 = importer(s, 'i1-load1');
        const outcome = import1.accept(0, 'whatever');
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('transferUnknown');
        expect(s.exportCanonical().text).toBe(before);
    });

    test('a reordered pair of chunks is a transport fault, not something to be sorted out', () => {
        const s = session(null);
        s.open(SMALL);
        const before = s.exportCanonical().text;
        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);
        expect(import1.accept(0, OTHER.slice(0, 20)).ok).toBe(true);

        // Chunk two arrives while chunk one is still outstanding. A document whose chunks arrived out of order is a
        // different document, so this is refused rather than repaired.
        const outOfOrder = import1.accept(2, OTHER.slice(40));
        expect(outOfOrder.ok).toBe(false);
        expect(outOfOrder.code).toBe('chunkOutOfOrder');
        expect(import1.retainedChunks()).toBe(0);
        expect(import1.phaseOf()).toBe('retired');
        expect(s.exportCanonical().text).toBe(before);
    });

    test('a repeated chunk is named separately from a missing one', () => {
        const s = session(null);
        s.open(SMALL);
        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);
        expect(import1.accept(0, OTHER.slice(0, 20)).ok).toBe(true);

        // A host that retried a message needs to be told it already has it, which is a different answer from "you are
        // missing chunk one".
        const repeated = import1.accept(0, OTHER.slice(0, 20));
        expect(repeated.ok).toBe(false);
        expect(repeated.code).toBe('chunkDuplicate');
    });

    test('a chunk past the derived per-message capacity is refused', () => {
        const s = session(null);
        s.open(SMALL);
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 4 * 1024, { transferId: 'i1-load1', digest: digestOf(OTHER) });
        const import1 = new DocumentImport(s, 'i1-load1', DOCUMENT_CHUNK_ENVELOPE, s.presentationAllowances(),
            DEFAULT_TRANSFER_ALLOWANCES, budget, null);
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);

        const oversized = import1.accept(0, 'a'.repeat(budget.textBytes + 64));
        expect(oversized.ok).toBe(false);
        expect(oversized.code).toBe('chunkTooLarge');
        expect(import1.retainedChunks()).toBe(0);
    });

    // WE-M1.6-A-R1 (F-A02): the boundary that matters is the one the host faces. A chunk of accented text costs two
    // UTF-8 bytes per character as raw payload but six serialized bytes per character inside the message, because the
    // encoder escapes every non-ASCII character. Measuring the raw payload accepted a chunk the host could never have
    // sent, so the negative case is constructed deliberately: raw bytes comfortably inside the capacity, message not.
    test('a chunk whose raw payload fits but whose serialized message does not is refused', () => {
        const s = session(null);
        s.open(SMALL);
        const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, 4 * 1024, { transferId: 'i1-load1', digest: digestOf(OTHER) });
        const import1 = new DocumentImport(s, 'i1-load1', DOCUMENT_CHUNK_ENVELOPE, s.presentationAllowances(),
            DEFAULT_TRANSFER_ALLOWANCES, budget, null);
        expect(import1.begin(64 * 1024, digestOf(OTHER)).ok).toBe(true);

        const text = 'é'.repeat(Math.floor(budget.textBytes / 2));
        expect(utf8(text)).toBeLessThanOrEqual(budget.textBytes);

        const accepted = import1.accept(0, text);
        expect(accepted.ok).toBe(false);
        expect(accepted.code).toBe('chunkTooLarge');
        expect(import1.retainedChunks()).toBe(0);
    });

    // WE-M1.6-A-R1 (F-A02): a payload that has no UTF-8 encoding at all cannot round-trip the bytes the sender declared,
    // so it is refused on its shape rather than being retained and blamed on the digest later.
    test('a chunk carrying an unpaired surrogate is refused on its payload shape', () => {
        const s = session(null);
        s.open(SMALL);
        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);
        const broken = import1.accept(0, 'a\uD800b');
        expect(broken.ok).toBe(false);
        expect(broken.code).toBe('payloadInvalid');
        expect(import1.retainedChunks()).toBe(0);
    });

    // WE-M1.6-A-R1 (F-A02): the declaration is checked against the representation the digest function actually produces,
    // so a malformed digest is named at the point it was declared rather than surfacing later as a payload mismatch.
    test('a declared digest that is not a digest is refused at the declaration', () => {
        const s = session(null);
        s.open(SMALL);
        const import1 = importer(s, 'i1-load1');
        const begun = import1.begin(utf8(OTHER), 'DEADBEEF');
        expect(begun.ok).toBe(false);
        expect(begun.code).toBe('digestMismatch');
    });

    test('a payload that does not match its declared digest is refused before publication', () => {
        const s = session(null);
        s.open(SMALL);
        const before = s.exportCanonical().text;
        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);
        // Every byte arrives, but one of them is wrong: the aggregate is the declared size and the digest is not.
        const corrupted = OTHER.slice(0, 3) + 'Z' + OTHER.slice(4);
        expect(import1.accept(0, corrupted).ok).toBe(true);
        const committed = import1.commit();
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('digestMismatch');
        expect(s.exportCanonical().text).toBe(before);
    });

    test('a truncated payload cannot publish', () => {
        const s = session(null);
        s.open(SMALL);
        const before = s.exportCanonical().text;
        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);
        expect(import1.accept(0, OTHER.slice(0, 20)).ok).toBe(true);
        const committed = import1.commit();
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('transferIncomplete');
        expect(s.exportCanonical().text).toBe(before);
    });

    test('bytes past the declaration are refused as they arrive, not at the end', () => {
        const s = session(null);
        s.open(SMALL);
        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(4, digestOf(OTHER)).ok).toBe(true);
        const over = import1.accept(0, OTHER);
        expect(over.ok).toBe(false);
        expect(over.code).toBe('declaredBytesExceeded');
        expect(import1.retainedChunks()).toBe(0);
    });

    test('a declaration above the import gate is refused before a chunk is accepted', () => {
        const s = session(null);
        s.open(SMALL);
        const import1 = importer(s, 'i1-load1');
        const begun = import1.begin(s.presentationAllowances().maxImportBytes + 1, digestOf(OTHER));
        expect(begun.ok).toBe(false);
        expect(begun.code).toBe('aggregateBytesExceeded');
        // Nothing was ever retained, so there is nothing to release: the transfer simply never began.
        expect(import1.phaseOf()).toBe('idle');
        expect(import1.retainedChunks()).toBe(0);
    });

    test('cancelling before publication releases the payload and leaves the document alone', () => {
        const s = session(null);
        s.open(SMALL);
        const before = s.exportCanonical().text;
        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);
        expect(import1.accept(0, OTHER.slice(0, 500)).ok).toBe(true);
        expect(import1.retainedChunks()).toBe(1);

        const cancelled = import1.cancel('the person changed their mind');
        expect(cancelled.ok).toBe(false);
        expect(cancelled.code).toBe('transferRetired');
        expect(import1.retainedChunks()).toBe(0);
        expect(import1.phaseOf()).toBe('cancelled');

        // A second cancellation reports the retirement rather than pretending to do it again.
        expect(import1.cancel('again').code).toBe('transferRetired');
        expect(s.exportCanonical().text).toBe(before);
    });

    test('a chunk arriving after cancellation is refused', () => {
        const s = session(null);
        s.open(SMALL);
        const import1 = importer(s, 'i1-load1');
        expect(import1.begin(utf8(OTHER), digestOf(OTHER)).ok).toBe(true);
        import1.cancel('host went away');
        const late = import1.accept(0, OTHER.slice(0, 10));
        expect(late.ok).toBe(false);
        expect(late.code).toBe('transferRetired');
    });

    test('the expected token is checked where the replacement commits, not where it was requested', () => {
        const s = session(null);
        s.open(SMALL);
        const stale = s.changeToken();

        // The document moves while the transfer is in flight.
        s.open(OTHER);
        const moved = s.exportCanonical().text;

        const import1 = new DocumentImport(s, 'i1-load2', DOCUMENT_CHUNK_ENVELOPE, s.presentationAllowances(),
            DEFAULT_TRANSFER_ALLOWANCES,
            planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, DEFAULT_ALLOWANCES.maxInteropResponseBytes,
                { transferId: 'i1-load2', digest: digestOf(SMALL) }),
            stale);
        expect(import1.begin(utf8(SMALL), digestOf(SMALL)).ok).toBe(true);
        expect(import1.accept(0, SMALL).ok).toBe(true);

        const committed = import1.commit();
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('staleExpectedToken');
        // The document the caller never saw is still the one in force.
        expect(s.exportCanonical().text).toBe(moved);
    });

    test('replacing a document with itself is refused', () => {
        const s = session(null);
        s.open(SMALL);
        const before = s.exportCanonical().text;
        const import1 = new DocumentImport(s, 'i1-load3', DOCUMENT_CHUNK_ENVELOPE, s.presentationAllowances(),
            DEFAULT_TRANSFER_ALLOWANCES,
            planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, DEFAULT_ALLOWANCES.maxInteropResponseBytes,
                { transferId: 'i1-load3', digest: digestOf(SMALL) }),
            // WE-M1.6-A-R1 (F-A01): the caller names the document it is replacing. A no-op replacement is still refused
            // as `identicalReplacement` rather than as an undeclared discard, which is what keeps the two facts
            // distinguishable to a host reading the code.
            s.changeToken());
        expect(import1.begin(utf8(SMALL), digestOf(SMALL)).ok).toBe(true);
        expect(import1.accept(0, SMALL).ok).toBe(true);

        const committed = import1.commit();
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('identicalReplacement');
        expect(s.exportCanonical().text).toBe(before);
    });
});

// WE-M1.6-A-R1 (F-A01): the accepted CP0-R1 C02 replacement contract, enforced where the replacement commits.
//
// The contract is not a courtesy the transfer offers: an earlier revision let a caller reach the browser-local commit
// boundary with no expectation at all, which made the whole protection opt-out-able. These cases are the ones the
// contract names, and each one checks that a refusal left the document, its token and both generations exactly where
// they were.
describe('replacement authorization at the browser-local commit boundary', () => {
    // A transfer that has taken every chunk of `source` and is standing at its commit, with the authorization the
    // case under test wants.
    function guarded(s: EditorSession, source: string, expectedToken: string | null, discard = false): DocumentImport {
        const transferId = 'i1-guard1';
        const candidate = new DocumentImport(s, transferId, DOCUMENT_CHUNK_ENVELOPE, s.presentationAllowances(),
            DEFAULT_TRANSFER_ALLOWANCES,
            planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, DEFAULT_ALLOWANCES.maxInteropResponseBytes,
                { transferId, digest: digestOf(source) }),
            expectedToken, discard);
        expect(candidate.begin(utf8(source), digestOf(source)).ok).toBe(true);
        expect(candidate.accept(0, source).ok).toBe(true);
        return candidate;
    }

    // A session holding a document the host has stored — the only state in which an ordinary replacement is safe.
    function stored(): EditorSession {
        const s = session(null);
        s.open(SMALL);
        expect(s.notePersisted(s.changeToken())).toBe(true);
        return s;
    }

    test('a replacement that names no document is refused rather than allowed to bypass the gate', () => {
        const s = stored();
        const before = s.summary();
        const beforeText = s.exportCanonical().text;
        const token = s.changeToken();

        for (const omitted of [null, '']) {
            const committed = guarded(s, OTHER, omitted).commit();
            expect(committed.ok).toBe(false);
            expect(committed.code).toBe('replacementUnauthorized');
            expect(s.changeToken()).toBe(token);
            expect(s.summary().snapshotGeneration).toBe(before.snapshotGeneration);
            expect(s.summary().projectionGeneration).toBe(before.projectionGeneration);
            expect(s.exportCanonical().text).toBe(beforeText);
        }
    });

    test('a replacement that names a state the browser no longer holds is refused', () => {
        const s = stored();
        const committed = guarded(s, OTHER, 'we-00000000-00000000').commit();
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('staleExpectedToken');
        expect(s.summary().hasDocument).toBe(true);
    });

    test('a dirty document is refused without an explicit discard, even when the token is current', () => {
        // The document is in force and the caller named it correctly. It has simply never been confirmed as stored,
        // which is exactly the condition the contract says makes replacement unsafe.
        const s = session(null);
        s.open(SMALL);
        expect(s.documentSafety().dirty).toBe(true);
        const beforeText = s.exportCanonical().text;

        const committed = guarded(s, OTHER, s.changeToken()).commit();
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('discardUnauthorized');
        expect(s.exportCanonical().text).toBe(beforeText);
        expect(s.changeToken()).not.toBe('');
    });

    test('a document the host exported but never persisted is still protected', () => {
        // Export success is not persistence success. The bytes reached the host, so `unexportedEditsExist` is false,
        // and the document is still dirty, so the protection still has to hold.
        const s = session(null);
        s.open(SMALL);
        const token = s.changeToken();
        expect(s.noteExported(token)).toBe(true);
        expect(s.documentSafety().unexportedEditsExist).toBe(false);
        expect(s.documentSafety().dirty).toBe(true);

        const committed = guarded(s, OTHER, token).commit();
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('discardUnauthorized');
        expect(s.documentSafety().exportedToken).toBe(token);
        expect(s.documentSafety().persistedToken).toBe('');
    });

    test('an explicit discard authorizes replacement of a dirty document', () => {
        const s = session(null);
        s.open(SMALL);
        const token = s.changeToken();

        const committed = guarded(s, OTHER, token, true).commit();
        expect(committed.ok).toBe(true);
        expect(committed.changeToken).not.toBe(token);
        expect(s.changeToken()).toBe(committed.changeToken);
        // The discard authorized the replacement; it did not store anything. The new document is therefore still dirty
        // and the host still has nothing confirmed for it.
        expect(s.documentSafety().dirty).toBe(true);
        expect(s.documentSafety().persistedToken).toBe('');
    });

    test('a document that changed after the final chunk was delivered is caught at the commit', () => {
        const s = stored();
        const token = s.changeToken();

        const candidate = guarded(s, OTHER, token);
        // The last chunk has arrived. The document then moves — a Playground open, which is the only thing that can
        // move it while a production transfer is standing at its commit — and the transfer is still holding the
        // expectation it was given at the start.
        s.open(OTHER);
        const moved = s.summary();

        const committed = candidate.commit();
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('staleExpectedToken');
        expect(s.summary().snapshotGeneration).toBe(moved.snapshotGeneration);
        expect(s.summary().projectionGeneration).toBe(moved.projectionGeneration);
    });

    test('a new document is protected by the same boundary as a load', () => {
        // C02: starting a new document discards the one in force, so it authorizes against the current token and must
        // declare the discard in exactly the way a load does. Both refusals run through the session's single open path.
        const s = session(null);
        s.open(SMALL);
        const token = s.changeToken();
        const before = s.summary();

        const refused = s.newEmpty({
            expectedChangeToken: token,
            requireDistinctDocument: true,
            discardUnexportedEdits: false,
        });
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('discardUnauthorized');
        expect(s.summary().snapshotGeneration).toBe(before.snapshotGeneration);
        expect(s.summary().projectionGeneration).toBe(before.projectionGeneration);
        expect(s.changeToken()).toBe(token);

        const authorized = s.newEmpty({
            expectedChangeToken: token,
            requireDistinctDocument: true,
            discardUnexportedEdits: true,
        });
        expect(authorized.ok).toBe(true);
        expect(s.changeToken()).not.toBe(token);
    });

    test('a new document with no expectation at all is refused once a document is in force', () => {
        const s = stored();
        const refused = s.newEmpty({
            expectedChangeToken: null,
            requireDistinctDocument: true,
            discardUnexportedEdits: true,
        });
        // The discard declaration cannot stand in for the expectation: without a token there is nothing to qualify.
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('replacementUnauthorized');
        expect(s.summary().hasDocument).toBe(true);
    });
});

describe('representative workloads round-trip through the transfer', () => {
    const workloads = [
        { name: '30 000-character sparse document', chars: 30_000, formatted: false },
        { name: '60 000-character sparse document', chars: 60_000, formatted: false },
        { name: '30 000-character formatted document', chars: 30_000, formatted: true },
        { name: '60 000-character formatted document', chars: 60_000, formatted: true },
    ];

    for (const workload of workloads) {
        for (const responseBytes of [DEFAULT_ALLOWANCES.maxInteropResponseBytes, 4 * 1024]) {
            test(`${workload.name} loads, exports and re-imports byte-identically at ${responseBytes / 1024} KiB`, () => {
                const s = session(null);
                const source = workload.formatted
                    ? formattedDocument(workload.chars)
                    : sparseDocument(workload.chars);

                const opened = s.open(source);
                expect(opened.ok).toBe(true);

                const capture = captureExport(s, s.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, false);
                expect(capture.ok).toBe(true);
                expect(capture.bytes).toBeGreaterThan(workload.chars);

                // A second session receives the chunks at the response allowance under test, exactly as a host would.
                const receiver = session({ maxInteropResponseBytes: responseBytes });
                const budget = planChunkBudget(DOCUMENT_CHUNK_ENVELOPE,
                    receiver.presentationAllowances().maxInteropResponseBytes,
                    { transferId: 'i1-export1', digest: capture.digest });
                const chunked = new ChunkedExport(capture, DOCUMENT_CHUNK_ENVELOPE, budget,
                    DEFAULT_TRANSFER_ALLOWANCES.maxTransferChunks);
                expect(chunked.fault().code).toBe('');

                const import1 = new DocumentImport(receiver, 'i1-import1', DOCUMENT_CHUNK_ENVELOPE,
                    receiver.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, budget, null);
                expect(import1.begin(capture.bytes, capture.digest).ok).toBe(true);

                for (let index = 0; index < chunked.count(); index += 1) {
                    const chunk = chunked.chunkAt(index);
                    expect(chunk).not.toBeNull();
                    expect(chunked.messageBytesAt(index)).toBeLessThanOrEqual(responseBytes);
                    const accepted = import1.accept(index, chunk!.text);
                    expect(accepted.ok).toBe(true);
                }

                const committed = import1.commit();
                expect(committed.ok).toBe(true);
                expect(receiver.exportCanonical().text).toBe(capture.text);
            });
        }
    }
});
