// WE-M1.6-A (WP2, WP3): the bounded document transfer.
//
// A document is the one thing this layer has to move across the interop transport that is larger than a message. CP0
// established the rule that decides how: the size that matters is the size of the *serialized protocol envelope*,
// measured under the same encoder the host uses, against the `maxInteropResponseBytes` value actually in force — never
// a fixed raw payload size (HostIntegrationContract §6.4). A 64 KiB allowance does not mean 64 KiB of canonical text
// per message, because the encoder turns markup, control characters and every non-ASCII character into six-byte escapes.
//
// So this module does three things and nothing else:
//
//   1. it derives the per-message text capacity from the measured envelope and the effective allowance;
//   2. it runs one import and one export as an explicit state machine, so a chunk that arrives out of order, twice,
//      after cancellation, or for a transfer this layer never minted is a typed refusal rather than a corrupted document;
//   3. it publishes an import only after the whole payload has been validated, and captures an export as an immutable
//      value bound to the change token of the state it came from.
//
// Nothing here reads the canonical model. An export goes through the session's own `exportCanonical()`, which is the
// snapshot's own canonical text, so there is exactly one serializer in the system and no second one hiding in the
// transport layer.
//
// The digest this module checks is the integrity digest from `digest.ts`: it detects a chunk that was dropped,
// reordered, truncated or corrupted in transport. It is not a defence against a sender that deliberately supplies a
// payload and a matching digest, and nothing here claims otherwise.

import {
    PresentationAllowances, TransferAllowances, ordinaryExportBytes, utf8Length, hostSerializedBytes, hostEscapeByteFor,
    MIN_INTEROP_RESPONSE_BYTES,
} from './limits';
import { COUNTER_DIGITS, wrapperBytes } from './responseBudget';
import { digestOf } from './digest';
import type { EditorSession, ReplacementAuthorization } from './session';

/**
 * The protocol envelope a chunk message is published inside.
 *
 * `kind` is the discriminator the host puts on every interop message and `key` is the field the chunk record is carried
 * under. The pair is what `wrapperBytes` measures, so the bound a chunk is held to includes the envelope around it
 * rather than only the text inside it.
 */
export interface TransferEnvelope {
    kind: string;
    key: string;
}

/** The envelope a document chunk crosses in. Both directions use this one, so both are measured the same way. */
export const DOCUMENT_CHUNK_ENVELOPE: TransferEnvelope = Object.freeze({
    kind: 'we.document',
    key: 'document',
});

/**
 * The transport's own refusal vocabulary.
 *
 * Deliberately separate from `playground.*`: those codes name what the editing layer did with a document, and these
 * name what happened to a payload in transit. A developer reading `playground.documentRefused` and a developer reading
 * `transfer.digestMismatch` are being told different things — the first says the engine rejected a document, the second
 * says the bytes never arrived intact in the first place.
 */
export type TransferCode =
    // A chunk or a commit naming a transfer this adapter never minted.
    | 'transferUnknown'
    // The transfer ran to completion, was cancelled, or was retired; it holds no buffers any more.
    | 'transferRetired'
    // A chunk index ahead of the next one this transfer expects.
    | 'chunkOutOfOrder'
    // A chunk index this transfer has already taken.
    | 'chunkDuplicate'
    // WE-M1.6-A-R1 (F-A03): a chunk index outside the range this export produces. The export refuses it rather than
    // answering a request for a chunk that does not exist, which is what would let a host claim completion it never earned.
    | 'chunkInvalid'
    // A chunk whose complete serialized message exceeds the response allowance in force.
    | 'chunkTooLarge'
    // More chunks than the transfer allowance permits.
    | 'chunkCountExceeded'
    // More canonical bytes than the import gate permits, checked as they arrive rather than at the end.
    | 'aggregateBytesExceeded'
    // More bytes arrived than the sender declared.
    | 'declaredBytesExceeded'
    // The reassembled byte count does not match the declared one.
    | 'declaredBytesMismatch'
    // The reassembled payload's digest does not match the declared one.
    | 'digestMismatch'
    // A publication was attempted before every declared chunk had arrived.
    | 'transferIncomplete'
    // The effective response allowance is too small for an envelope to carry any canonical text at all.
    | 'budgetUnavailable'
    // A supplied transfer identity or declared digest is not a usable value.
    | 'identityInvalid'
    // WE-M1.6-A-R1 (F-A02): a chunk payload that is not text, or carries an unpaired surrogate that has no UTF-8 encoding
    // and therefore cannot round-trip the bytes the sender declared.
    | 'payloadInvalid'
    // The session refused the reassembled document; the engine's own classification accompanies this.
    | 'documentRefused'
    // The document the transfer was authorized against is no longer the one in force.
    | 'staleExpectedToken'
    // The payload is the document already in force.
    | 'identicalReplacement'
    // WE-M1.6-A-R1 (F-A01): a replacement of a document that is in force, supplied with no expected change token at all.
    // The accepted C02 contract makes the token mandatory once a document exists, so an omitted token is a refusal rather
    // than a bypass of the protection.
    | 'replacementUnauthorized'
    // WE-M1.6-A-R1 (F-A01): a replacement authorized against the state in force while the browser still holds edits the
    // host was never given — unexported, or exported but never persisted. The caller must declare the discard.
    | 'discardUnauthorized'
    // The session has been disposed and can adopt nothing.
    | 'sessionDisposed';

/**
 * The session codes that are already transfer codes.
 *
 * The replacement boundary can raise only these before it reaches the engine, so a refusal naming one of them is
 * reported to the caller as itself rather than collapsed into `documentRefused`. The list is deliberately explicit:
 * the Playground layer has dozens of codes that mean nothing about a document in transit, and a refusal carrying one
 * of those (or none at all) is the engine declining the document, which is a different fact needing a different remedy.
 */
const REPLACEMENT_CODES: readonly TransferCode[] = Object.freeze([
    'replacementUnauthorized',
    'staleExpectedToken',
    'identicalReplacement',
    'discardUnauthorized',
    'sessionDisposed',
]);

/** The session's refusal code as a transfer code, or null when it is not one this layer can report directly. */
function asReplacementCode(code: string | null): TransferCode | null {
    for (const candidate of REPLACEMENT_CODES) {
        if (code === candidate) {
            return candidate;
        }
    }
    return null;
}

/** Where one transfer is in its life. A retired transfer holds no buffers, which is what makes cleanup checkable. */
export type TransferPhase = 'idle' | 'accepting' | 'complete' | 'cancelled' | 'retired';

/**
 * The per-message capacity a transfer may use, derived rather than configured.
 *
 * There is no allowance anywhere in this layer that says "a chunk is N bytes". The capacity is what is left of the
 * effective response allowance once the measured envelope, the fixed chunk record fields and the widest the counters
 * written after the measurement can be are taken out of it. Tightening `maxInteropResponseBytes` therefore tightens
 * chunks automatically, and nothing can be set here that would widen the transport.
 */
export interface ChunkBudget {
    ok: boolean;
    /** The largest canonical text, in serialized wire bytes, one chunk may carry. */
    textBytes: number;
    /** The fixed cost of the message around that text. */
    overheadBytes: number;
    /** The complete message size the plan produces, so the bound a host is being held to is visible. */
    messageBytes: number;
    detail: string;
}

/**
 * Derive the per-message text capacity for one envelope and one effective allowance.
 *
 * The chunk record's non-text fields are measured at their actual widths for the transfer in question — the transfer
 * identity and the declared digest are fixed-length strings known before the first chunk is cut — and the three counters
 * (`index`, `count`, `bytes`) are reserved at the widest a safe integer can be, exactly as the accepted response fitters
 * do, so the reported message size is an upper bound on the message as published rather than an estimate of it.
 */
export function planChunkBudget(envelope: TransferEnvelope, interopResponseBytes: number,
    identity: { transferId: string; digest: string }): ChunkBudget {
    const allowance = Number.isSafeInteger(interopResponseBytes) && interopResponseBytes >= MIN_INTEROP_RESPONSE_BYTES
        ? interopResponseBytes
        : MIN_INTEROP_RESPONSE_BYTES;

    const record = {
        transferId: identity.transferId,
        index: 0,
        count: 0,
        bytes: 0,
        digest: identity.digest,
        text: '',
    };
    const overhead = wrapperBytes(envelope.kind, envelope.key)
        + hostSerializedBytes(record)
        + 3 * COUNTER_DIGITS;
    const textBytes = allowance - overhead;

    if (textBytes <= 0) {
        return {
            ok: false,
            textBytes: 0,
            overheadBytes: overhead,
            messageBytes: allowance,
            detail: 'the effective response allowance of ' + allowance + ' bytes cannot carry a document chunk '
                + 'envelope of ' + overhead + ' bytes',
        };
    }

    return { ok: true, textBytes, overheadBytes: overhead, messageBytes: overhead + textBytes, detail: '' };
}

/**
 * The cut points that split a canonical text into chunks the derived capacity can carry.
 *
 * The walk is over serialized cost, not character count, and a cut that would land between the halves of a surrogate
 * pair is pulled back one code unit — half a character on the wire is a corrupted document, and the six bytes its high
 * half would have cost are given back to the previous chunk. The offsets are computed once and the text is sliced on
 * demand, so a large document is never held twice in memory at once.
 */
export function chunkOffsets(text: string, textBytes: number): number[] {
    const offsets: number[] = [];
    let start = 0;
    while (start < text.length) {
        let used = 0;
        let cut = start;
        let index = start;
        while (index < text.length) {
            const cost = hostEscapeByteFor(text.charCodeAt(index));
            if (used + cost > textBytes) {
                break;
            }
            used += cost;
            index += 1;
            cut = index;
        }
        if (cut > start && cut < text.length) {
            const last = text.charCodeAt(cut - 1);
            if (last >= 0xd800 && last <= 0xdbff) {
                cut -= 1;
            }
        }
        // A single code unit more expensive than the whole capacity would otherwise loop forever. The capacity is
        // bounded below by the smallest supported response allowance, so this is a guard rather than a reachable state,
        // and it is reported by advancing one code unit rather than by stalling.
        if (cut === start) {
            cut = start + 1;
        }
        offsets.push(cut);
        start = cut;
    }
    return offsets;
}

/**
 * WE-M1.6-A WP3: an immutable export capture.
 *
 * The capture is taken once, at the moment the export begins, and never re-read: if the person keeps editing while the
 * export is in flight, the chunks still describe the state that was captured, and the change token they carry names
 * that state rather than the one currently in force. That is what makes "the bytes left the browser" a claim about a
 * specific document state instead of a claim about whatever happens to be on screen when the last chunk is sent.
 */
export interface ExportCapture {
    ok: boolean;
    code: TransferCode | '';
    detail: string;
    /** The change token of the state these bytes came from, read at capture time. */
    changeToken: string;
    /** The canonical bytes, exactly as the session's own export path produced them. */
    text: string;
    /** The UTF-8 byte count of those bytes, which is what the host declares back on every chunk. */
    bytes: number;
    /** The integrity digest of those bytes. */
    digest: string;
    /** True when the same host configuration could put these bytes back through its own import gate. */
    reimportSupported: boolean;
    /** True when these bytes are above the ordinary export bound and are being handed out for recovery only. */
    recoveryOnly: boolean;
    /** The bound an ordinary export had to satisfy, so a refusal can name the gate it missed. */
    ordinaryLimit: number;
}

/**
 * Capture the current document's canonical bytes for export.
 *
 * `recovery` selects the second of the two boundaries WP3 keeps apart. An ordinary export refuses when the canonical
 * bytes exceed the effective re-import allowance of the same host configuration, because an ordinary export is a
 * persistence step and a persistence step that cannot be put back is not persistence. A recovery export hands out the
 * same bytes when the accepted engine could serialize them, and says honestly whether they could be re-imported.
 *
 * Neither kind clears the dirty state, and neither is ordinary persistence: only a host acknowledgment can move that
 * (HostIntegrationContract §4.2).
 */
export function captureExport(session: EditorSession, presentation: PresentationAllowances,
    transfer: TransferAllowances, recovery: boolean): ExportCapture {
    const serialized = session.exportCanonical();
    if (!serialized.ok || serialized.truncated) {
        // The engine could not produce the document's canonical bytes, or produced them up to its own wire bound. Either
        // way there are no exact canonical bytes to hand out, so nothing is handed out: a partial serialization presented
        // as a document is worse than a refusal, and the person's document is untouched.
        return {
            ok: false,
            code: 'documentRefused',
            detail: serialized.truncated
                ? 'the engine truncated its own serialization, so the exact canonical bytes are unavailable'
                : 'the engine could not serialize the document in force',
            changeToken: session.changeToken(),
            text: '',
            bytes: 0,
            digest: '',
            reimportSupported: false,
            recoveryOnly: false,
            ordinaryLimit: ordinaryExportBytes(presentation, transfer),
        };
    }

    const bytes = utf8Length(serialized.text);
    const ordinaryLimit = ordinaryExportBytes(presentation, transfer);
    const aboveOrdinary = bytes > ordinaryLimit;

    if (!recovery && aboveOrdinary) {
        // The refusal names the gate, and says what will work, because a person with a large document needs to be told
        // that their bytes are recoverable rather than merely that the ordinary path declined.
        return {
            ok: false,
            code: 'aggregateBytesExceeded',
            detail: bytes + ' canonical bytes exceed the ordinary export bound of ' + ordinaryLimit
                + ' bytes derived from the same host configuration',
            changeToken: session.changeToken(),
            text: '',
            bytes,
            digest: '',
            reimportSupported: bytes <= presentation.maxImportBytes,
            recoveryOnly: false,
            ordinaryLimit,
        };
    }

    return {
        ok: true,
        code: '',
        detail: '',
        changeToken: session.changeToken(),
        text: serialized.text,
        bytes,
        digest: digestOf(serialized.text),
        // Stated as a fact about the host configuration, not about the export: a document above the import gate is
        // recoverable bytes and nothing more, and this layer never claims a supported re-import it has no evidence for.
        reimportSupported: bytes <= presentation.maxImportBytes,
        recoveryOnly: aboveOrdinary,
        ordinaryLimit,
    };
}

/**
 * One chunk of an export, as the host will receive it.
 *
 * Every message carries the whole document's declared byte count and digest, so a host that receives chunk nine out of
 * forty can tell that it is missing one without having to be told.
 */
export interface ExportChunkRecord {
    transferId: string;
    index: number;
    count: number;
    bytes: number;
    digest: string;
    text: string;
}

/**
 * WE-M1.6-A WP2: one export, as the sequence of messages it produces.
 *
 * The capture is immutable and the offsets are computed once, so the live document can move while the host is still
 * sending chunk three of forty and chunk four will still come from the captured bytes. The count is bounded by the
 * transfer allowance before any chunk is cut, so a document that would generate more messages than the allowance
 * permits is refused rather than beginning a transfer it cannot finish.
 */
export class ChunkedExport {
    private readonly offsets: number[];
    private readonly budget: ChunkBudget;
    private readonly maxChunks: number;
    /** The refusal this export reached at construction, or the empty string when it can run. */
    private refusal: TransferCode | '' = '';

    constructor(readonly capture: ExportCapture, readonly envelope: TransferEnvelope, budget: ChunkBudget,
        maxChunks: number) {
        if (!budget.ok) {
            throw new TypeError('a chunked export needs a usable per-message budget: ' + budget.detail);
        }
        if (!capture.ok) {
            throw new TypeError('a chunked export needs a captured document: ' + capture.detail);
        }
        this.budget = budget;
        this.maxChunks = maxChunks;
        this.offsets = chunkOffsets(capture.text, budget.textBytes);
        if (this.offsets.length > maxChunks) {
            this.refusal = 'chunkCountExceeded';
        }
    }

    /** The refusal this export reached at construction, or the empty string when it can run. */
    fault(): { code: TransferCode | ''; detail: string } {
        return this.refusal === ''
            ? { code: '', detail: '' }
            : {
                code: this.refusal,
                detail: this.offsets.length + ' chunks exceed the transfer allowance of ' + this.maxChunks,
            };
    }

    /** The number of messages this export produces. */
    count(): number {
        return this.refusal === '' ? this.offsets.length : 0;
    }

    /**
     * The chunk at `index`, as the host will receive it.
     *
     * A pure read: it records nothing, which is what lets the measurement helpers below sample every chunk of an export
     * without disturbing what has actually been delivered.
     */
    chunkAt(index: number): ExportChunkRecord | null {
        if (this.refusal !== '' || index < 0 || index >= this.offsets.length) {
            return null;
        }
        const start = index === 0 ? 0 : this.offsets[index - 1];
        const end = this.offsets[index];
        return {
            transferId: this.transferId,
            index,
            count: this.offsets.length,
            bytes: this.capture.bytes,
            digest: this.capture.digest,
            text: this.capture.text.slice(start, end),
        };
    }

    // --- WE-M1.6-A-R1 (F-A03): the delivery record ----------------------------------------
    //
    // An export that "ended" is not an export that completed. The three fields below are what this layer knows about the
    // bytes that actually left the browser, recorded as the chunks are handed out and independent of anything the host
    // later claims, so completion can be verified rather than assumed.
    /** The highest index delivered so far, in order. -1 before the first delivery. */
    private deliveredThrough = -1;
    /** How many chunks have been delivered. */
    private delivered = 0;
    /** The canonical bytes carried by the chunks delivered so far. */
    private deliveredBytes = 0;
    /** The first fault the delivery sequence hit, if any. */
    private deliveryFault: TransferCode | null = null;

    /**
     * Hand out the chunk at `index`, and record that it was handed out.
     *
     * This is the delivery path, and the only thing that can make an export's completion a fact. Delivery is recorded in
     * order: a repeated index is named separately from a skipped one, because a host that retried a message needs to be
     * told it already has it, and an index outside the range this export produces is refused rather than answered.
     */
    deliver(index: number): { chunk: ExportChunkRecord | null; code: TransferCode | '' } {
        if (this.refusal !== '') {
            return { chunk: null, code: this.refusal };
        }
        // The accepted protocol ends an export by the host asking for the next chunk and receiving nothing. Once every
        // chunk of the capture has been handed out in order, that one past-the-end question is the host saying it has
        // stopped asking — it is not a broken delivery, and treating it as one would refuse an export that completed.
        // An out-of-range index that is *not* the next one the sequential protocol would ask for is still a fault.
        if (index === this.deliveredThrough + 1 && index >= this.offsets.length) {
            return { chunk: null, code: '' };
        }
        if (!Number.isInteger(index) || index < 0 || index >= this.offsets.length) {
            this.deliveryFault = this.deliveryFault ?? 'chunkInvalid';
            return { chunk: null, code: 'chunkInvalid' };
        }
        if (index === this.deliveredThrough) {
            this.deliveryFault = this.deliveryFault ?? 'chunkDuplicate';
            return { chunk: null, code: 'chunkDuplicate' };
        }
        if (index !== this.deliveredThrough + 1) {
            this.deliveryFault = this.deliveryFault ?? 'chunkOutOfOrder';
            return { chunk: null, code: 'chunkOutOfOrder' };
        }
        const chunk = this.chunkAt(index);
        if (chunk === null) {
            this.deliveryFault = this.deliveryFault ?? 'chunkInvalid';
            return { chunk: null, code: 'chunkInvalid' };
        }
        this.deliveredThrough = index;
        this.delivered += 1;
        this.deliveredBytes += utf8Length(chunk.text);
        return { chunk, code: '' };
    }

    /**
     * Whether every chunk of the capture has left the browser, in order, carrying the capture's whole byte count.
     *
     * The byte total is checked as well as the chunk count: a delivery sequence that skipped nothing but was truncated
     * inside the last chunk would otherwise look complete.
     */
    deliveryComplete(): { complete: boolean; code: TransferCode | ''; detail: string } {
        if (this.deliveryFault !== null) {
            return { complete: false, code: this.deliveryFault,
                detail: 'the delivery sequence for this export is broken at chunk ' + this.deliveredThrough };
        }
        if (this.delivered !== this.offsets.length || this.deliveredBytes !== this.capture.bytes) {
            return { complete: false, code: 'transferIncomplete',
                detail: this.delivered + ' of ' + this.offsets.length + ' chunks delivered, '
                    + this.deliveredBytes + ' of ' + this.capture.bytes + ' bytes' };
        }
        return { complete: true, code: '', detail: '' };
    }

    /** The chunks this export has handed out, for a resource report. */
    deliveredChunks(): number {
        return this.delivered;
    }


    /**
     * The browser-minted identity of this export, echoed by the host on every chunk it receives.
     *
     * Minted where the export is started - by the adapter, which owns transfer identities - rather than here, so one
     * layer decides what a transfer identity means and this one only carries it.
     */
    private transferId = '';

    /** The identity of this export, for the adapter's routing of a chunk request. */
    transferIdOf(): string {
        return this.transferId;
    }

    setTransferId(transferId: string): void {
        this.transferId = transferId;
    }

    /** The serialized size of one of this export's messages, measured under the host's own encoder. */
    messageBytesAt(index: number): number {
        const chunk = this.chunkAt(index);
        if (chunk === null) {
            return 0;
        }
        return wrapperBytes(this.envelope.kind, this.envelope.key) + hostSerializedBytes(chunk);
    }

    /** The largest message this export produces, so a host can check its own transport against one figure. */
    maxMessageBytes(): number {
        let largest = 0;
        for (let index = 0; index < this.offsets.length; index += 1) {
            const bytes = this.messageBytesAt(index);
            if (bytes > largest) {
                largest = bytes;
            }
        }
        return largest;
    }
}

/**
 * WE-M1.6-A WP2: one document import, as an explicit state machine.
 *
 * The transfer identity is minted by this layer and must be echoed by the host, so a chunk arriving for a transfer that
 * was never started, or that already finished, is refused on its identity rather than being appended to something.
 * Chunks are accepted in one order only, the aggregate byte bound is enforced as bytes arrive rather than at the end,
 * and the document is published through the session's own open path only after the whole payload has been reassembled
 * and checked against both its declared byte count and its declared digest.
 *
 * Every terminal path — publication, cancellation, refusal — releases the retained chunk buffers. A transfer that has
 * retired holds nothing, which is what makes the resource bound checkable rather than assumed.
 */
export class DocumentImport {
    private phase: TransferPhase = 'idle';
    private chunks: string[] = [];
    private receivedBytes = 0;
    private nextIndex = 0;
    private declaredBytes = -1;
    private declaredDigest = '';
    private budget: ChunkBudget;

    constructor(readonly session: EditorSession, readonly transferId: string, readonly envelope: TransferEnvelope,
        readonly presentation: PresentationAllowances, readonly transfer: TransferAllowances,
        budget: ChunkBudget, readonly expectedToken: string | null,
        // WE-M1.6-A-R1 (F-A01): the discard declaration travels with the transfer that needs it. The default is the safe
        // side of the gate — no declaration means a dirty document cannot be replaced — so a caller that forgets it is
        // refused rather than silently allowed to overwrite work the host was never shown.
        readonly discardUnexportedEdits: boolean = false) {
        this.budget = budget;
    }

    /**
     * Declare the transfer: how many canonical bytes are coming, and their digest.
     *
     * The declaration is checked against the import gate before a single chunk is accepted, so an oversized document
     * cannot make this layer allocate its way into a refusal.
     */
    begin(declaredBytes: number, declaredDigest: string): TransferOutcome {
        if (this.phase !== 'idle') {
            return this.outcome(false, 'transferRetired', 'this transfer has already begun');
        }
        if (typeof declaredBytes !== 'number' || !Number.isSafeInteger(declaredBytes) || declaredBytes <= 0) {
            return this.outcome(false, 'identityInvalid', 'the declared byte count is not a positive safe integer');
        }
        if (!this.budget.ok) {
            return this.outcome(false, 'budgetUnavailable', this.budget.detail);
        }
        if (declaredBytes > this.presentation.maxImportBytes) {
            // The same gate the session would apply, applied before the bytes arrive.
            return this.outcome(false, 'aggregateBytesExceeded',
                declaredBytes + ' declared bytes exceed the import allowance of '
                + this.presentation.maxImportBytes + ' bytes');
        }
        if (typeof declaredDigest !== 'string' || !/^[0-9a-f]{16}$/.test(declaredDigest)) {
            // WE-M1.6-A-R1 (F-A02): the declaration is checked against the representation the digest function actually
            // produces — two 8-digit hex lanes, lowercase — rather than merely being non-empty. A host that sends an
            // uppercase, truncated or otherwise malformed digest cannot get a transfer started whose integrity check
            // could never succeed, and the refusal names the declaration rather than a later payload. It runs after the
            // size gate so an oversized declaration is still refused without any of this being considered.
            return this.outcome(false, 'digestMismatch', 'the declared payload digest is not 16 lowercase hex digits');
        }

        this.declaredBytes = declaredBytes;
        this.declaredDigest = declaredDigest;
        this.phase = 'accepting';
        return this.outcome(true, '', '');
    }

    /**
     * Accept one chunk.
     *
     * The index has to be exactly the next one expected: a reordered pair of messages is a transport fault, not something
     * to be sorted out, because a document whose chunks arrived out of order is a different document. A repeated index
     * is named separately, because a host that retried a message needs to be told it already has it rather than being
     * given a document with the same text in it twice.
     */
    accept(index: number, text: string): TransferOutcome {
        if (this.phase !== 'accepting') {
            if (this.phase === 'complete') {
                // WE-M1.6-A-R1 targeted closure (C03): the declared payload is already whole, so a further chunk does not
                // belong to this transfer at all. This used to be reported as an unknown transfer while the import stayed
                // complete, which let a later commit publish a document the host had just contradicted with a message
                // outside the payload. A repeat of a chunk already taken is named as such; anything else exceeds the
                // declared payload. Either one retires the transfer, so no later step can acknowledge this invalid transfer
                // as a successful publication.
                return index < this.nextIndex
                    ? this.refuse('chunkDuplicate', 'chunk ' + index + ' was already accepted')
                    : this.refuse('chunkCountExceeded', 'the declared payload is complete at ' + this.declaredBytes
                        + ' bytes, so chunk ' + index + ' does not belong to this transfer');
            }
            return this.outcome(false, this.phase === 'retired' || this.phase === 'cancelled'
                ? 'transferRetired'
                : 'transferUnknown', 'this transfer is not accepting chunks');
        }
        if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0) {
            return this.refuse('identityInvalid', 'the chunk index is not a non-negative safe integer');
        }
        if (index < this.nextIndex) {
            return this.refuse('chunkDuplicate', 'chunk ' + index + ' was already accepted');
        }
        if (index > this.nextIndex) {
            return this.refuse('chunkOutOfOrder', 'chunk ' + index + ' arrived while chunk '
                + this.nextIndex + ' is still outstanding');
        }
        if (this.chunks.length + 1 > this.transfer.maxTransferChunks) {
            return this.refuse('chunkCountExceeded',
                'chunk ' + index + ' exceeds the transfer allowance of ' + this.transfer.maxTransferChunks
                + ' chunks');
        }

        if (typeof text !== 'string') {
            return this.refuse('payloadInvalid', 'chunk ' + index + ' is not a text payload');
        }
        if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text)) {
            // A lone surrogate has no UTF-8 encoding: it would be replaced on the way in, so the bytes this layer retains
            // would not be the bytes the sender meant, and the digest check would blame the payload for a defect that
            // was in the message. The export side already refuses to cut a chunk in the middle of a surrogate pair;
            // the import side refuses to accept one that is already broken.
            return this.refuse('payloadInvalid', 'chunk ' + index + ' contains an unpaired surrogate');
        }

        const bytes = utf8Length(text);

        // WE-M1.6-A-R1 (F-A02): the boundary a chunk has to clear is the one the host actually faces. The host sends this
        // chunk as a serialized message, so what it spends on the chunk is the envelope around it plus the escaping the
        // serializer applies to the text — markup, control characters and every non-ASCII character cost more on the wire
        // than they do as canonical bytes. Comparing raw UTF-8 bytes with the encoded-message capacity accepted a chunk
        // whose raw payload fit while the message carrying it did not, which is a chunk the host could never have sent.
        const messageBytes = wrapperBytes(this.envelope.kind, this.envelope.key)
            + hostSerializedBytes({
                transferId: this.transferId,
                index,
                count: this.chunks.length + 1,
                bytes: this.declaredBytes,
                digest: this.declaredDigest,
                text,
            });
        if (messageBytes > this.budget.messageBytes) {
            return this.refuse('chunkTooLarge', 'chunk ' + index + ' serializes to ' + messageBytes
                + ' bytes inside the ' + this.envelope.kind + ' envelope, past the response allowance of '
                + this.budget.messageBytes + ' bytes (' + bytes + ' of them raw canonical bytes)');
        }

        if (this.receivedBytes + bytes > this.presentation.maxImportBytes) {
            return this.refuse('aggregateBytesExceeded', 'the transfer has reached ' + (this.receivedBytes + bytes)
                + ' bytes, past the import allowance of ' + this.presentation.maxImportBytes);
        }
        if (this.declaredBytes >= 0 && this.receivedBytes + bytes > this.declaredBytes) {
            return this.refuse('declaredBytesExceeded', 'the transfer has received ' + (this.receivedBytes + bytes)
                + ' bytes against a declaration of ' + this.declaredBytes);
        }

        this.chunks.push(text);
        this.receivedBytes += bytes;
        this.nextIndex = index + 1;

        if (this.receivedBytes === this.declaredBytes) {
            this.phase = 'complete';
        }
        return this.outcome(true, '', '');
    }

    /**
     * Publish the reassembled document.
     *
     * Validation of the whole payload happens here, before anything is adopted: the byte count against the declaration,
     * and the digest of the reassembled text against the declared digest. Only a payload that passes both reaches the
     * session, and the session's own authorization then decides whether it may replace the document in force. A refusal
     * at any of these gates leaves the current document exactly as it was.
     */
    commit(): TransferOutcome {
        if (this.phase === 'retired' || this.phase === 'cancelled') {
            return this.outcome(false, 'transferRetired', 'this transfer no longer holds a payload');
        }
        if (this.phase !== 'complete') {
            // WE-M1.6-A-R1 (F-A04): a commit asked for before the declared bytes have all arrived is a terminal outcome.
            // The host has said the transfer is over; a truncated payload is not something later messages repair, so the
            // partial buffers are released and the transfer retires instead of holding a document that will never be
            // published.
            this.release();
            this.phase = 'retired';
            return this.outcome(false, 'transferIncomplete', 'the declared ' + this.declaredBytes
                + ' bytes have not all arrived: ' + this.receivedBytes + ' received');
        }

        const text = this.chunks.join('');
        if (utf8Length(text) !== this.declaredBytes) {
            return this.refuse('declaredBytesMismatch', 'the reassembled payload is ' + utf8Length(text)
                + ' bytes against a declaration of ' + this.declaredBytes);
        }
        if (digestOf(text) !== this.declaredDigest) {
            return this.refuse('digestMismatch', 'the reassembled payload does not match its declared digest');
        }

        // Publication goes through the session's single open path, with the replacement authorization this transfer was
        // started under — the expected token and the discard declaration together. The expected token is checked where the
        // replacement commits, so a transfer that completed after the document moved underneath it is refused rather than
        // overwriting work the caller never saw.
        const authorization: ReplacementAuthorization = {
            expectedChangeToken: this.expectedToken,
            requireDistinctDocument: true,
            discardUnexportedEdits: this.discardUnexportedEdits,
        };
        const opened = this.session.open(text, authorization);
        this.release();
        this.phase = 'retired';

        if (!opened.ok) {
            // Every refusal the session can raise at the replacement boundary is already a transfer code, so it is
            // reported as itself. Collapsing them into `documentRefused` was what let a replacement-protection refusal
            // look like an engine decision about the document, which is a different thing and needs a different remedy.
            const replacement = asReplacementCode(opened.code);
            return {
                ok: false,
                code: replacement === null ? 'documentRefused' : replacement,
                detail: opened.classification === 'playground'
                    ? 'the session declined the document: ' + opened.classification
                    : 'the canonical boundary declined the document: ' + opened.classification,
                phase: this.phase,
                transferId: this.transferId,
                receivedBytes: 0,
                chunks: 0,
                declaredBytes: this.declaredBytes,
                nodeCount: opened.nodeCount,
                snapshotGeneration: opened.snapshotGeneration,
                projectionGeneration: opened.projectionGeneration,
                changeToken: '',
            };
        }

        return {
            ok: true,
            code: '',
            detail: '',
            phase: this.phase,
            transferId: this.transferId,
            receivedBytes: 0,
            chunks: 0,
            declaredBytes: this.declaredBytes,
            nodeCount: opened.nodeCount,
            snapshotGeneration: opened.snapshotGeneration,
            projectionGeneration: opened.projectionGeneration,
            changeToken: this.session.changeToken(),
        };
    }

    /**
     * Abandon the transfer.
     *
     * Cancellation is available at every point before publication and releases whatever has been retained. A second
     * cancellation reports the transfer as retired rather than pretending to do it again.
     */
    cancel(reason: string): TransferOutcome {
        if (this.phase === 'retired' || this.phase === 'cancelled') {
            return this.outcome(false, 'transferRetired', 'this transfer is already ' + this.phase);
        }
        this.release();
        this.phase = 'cancelled';
        return this.outcome(false, 'transferRetired', 'the transfer was cancelled: ' + reason);
    }

    /** The chunk buffers this transfer currently retains, for a resource report. Empty once it retires. */
    retainedChunks(): number {
        return this.chunks.length;
    }

    /** Where this transfer is in its life. */
    phaseOf(): TransferPhase {
        return this.phase;
    }

    private release(): void {
        this.chunks = [];
        this.receivedBytes = 0;
    }

    private refuse(code: TransferCode, detail: string): TransferOutcome {
        // A refusal that cannot be recovered from retires the transfer and releases what it held: a payload that arrived
        // out of order cannot be repaired by waiting, and retaining it would be unbounded retention of a document that
        // will never be published. WE-M1.6-A-R1 (F-A04): the payload-level refusals are in that same class — a chunk that
        // is not text, or that broke the declared byte count or the declared digest, condemns the transfer, so the buffers
        // it accumulated are released rather than held against a document that has already been shown to be wrong.
        if (code === 'chunkOutOfOrder' || code === 'chunkDuplicate' || code === 'chunkTooLarge'
            || code === 'chunkCountExceeded' || code === 'aggregateBytesExceeded' || code === 'declaredBytesExceeded'
            || code === 'identityInvalid' || code === 'payloadInvalid' || code === 'declaredBytesMismatch'
            || code === 'digestMismatch') {
            this.release();
            this.phase = 'retired';
        }
        return this.outcome(false, code, detail);
    }

    private outcome(ok: boolean, code: TransferCode | '', detail: string): TransferOutcome {
        return {
            ok,
            code,
            detail,
            phase: this.phase,
            transferId: this.transferId,
            receivedBytes: this.receivedBytes,
            chunks: this.chunks.length,
            declaredBytes: this.declaredBytes,
            nodeCount: 0,
            snapshotGeneration: 0,
            projectionGeneration: 0,
            changeToken: '',
        };
    }
}

/** What one import step produced. Every field is a scalar, so the outcome can cross an interop boundary. */
export interface TransferOutcome {
    ok: boolean;
    code: TransferCode | '';
    detail: string;
    phase: TransferPhase;
    transferId: string;
    /** The canonical bytes accepted so far. */
    receivedBytes: number;
    /** The chunks retained so far. */
    chunks: number;
    /** The declared total, or -1 while no declaration has been made. */
    declaredBytes: number;
    /** The session's structural occurrence count, once a publication ran. */
    nodeCount: number;
    snapshotGeneration: number;
    projectionGeneration: number;
    /** The change token the published document now carries. */
    changeToken: string;
}
