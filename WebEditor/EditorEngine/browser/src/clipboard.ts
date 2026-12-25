// WE-M1.4-P.3 (WP6): the basic clipboard layer.
//
// Copy, cut and paste are handled here and nowhere else. Directive §2.2 makes the clipboard events the primary authority
// for those three intents, so the `beforeinput` and `input` events a browser fires afterwards are secondary: the editing
// handler cancels them and this layer dispatches the one canonical command the intent stands for.
//
// Two rules shape the design:
//
//   1. Clipboard text is *constructed from canonical content*, never read out of the DOM (contract C-02, directive §8.1).
//      The accepted selection-content read names the story spans; the text of each span comes from the snapshot's own
//      inline-content query. `innerHTML`, `Selection.toString()` and `Range.toString()` are never consulted, because the
//      projection is a rendering and a rendering is never document authority.
//   2. The plain-text policy is decided before anything is written or dispatched. A payload this layer cannot represent
//      faithfully is refused with a typed code rather than silently shortened (directive §8.4, "do not silently truncate"),
//      and a cut writes the clipboard before it deletes anything (directive §8.2).
//
// The three format-detection, content-conversion and dispatch stages are kept separate on purpose (directive §8.5):
// future rich-text clipboard support replaces the conversion stage with a supported-external-representation to canonical
// content converter, and the dispatch stage does not change.
//
// Code-point offsets are used throughout, because the accepted span records report run bounds in code points. Counting
// them is arithmetic over UTF-16 units, not a segmentation of the text, so this layer adds no second Unicode
// segmentation implementation (directive §1.2).

import type { SnapshotAddress } from '../../src/traversal/types';
import type {
    SelectionContentResult, OccurrenceSpan,
} from '../../src/selection/types';
import type { InlineContentOutcome, InlineOccurrenceRecord } from '../../src/snapshot/types';
import type { TransactionCommand } from '../../src/transactions/types';
import { PlaygroundCode } from './codes';
import type { CanonicalSelection, CaretOwnership } from './selection';
import type { TransactionOutcome, TransactionRequest } from './session';
import { InteractionTimer } from './performance';

/**
 * The gesture names published for a clipboard dispatch.
 *
 * They are deliberately the same strings the intent table uses for the follow-on `beforeinput` and `input` events
 * (`insertFromPaste` -> `paste`, `deleteByCut` -> `cut`), because the session's one intent slot matches on the gesture.
 * That identity is what makes a dispatched paste or cut recognised, rather than re-dispatched, when the browser's own
 * mutation event arrives afterwards (directive §8.3, §9.4).
 */
export const CLIPBOARD_GESTURE = Object.freeze({
    copy: 'copy',
    cut: 'cut',
    paste: 'paste',
} as const);

/**
 * The seam through which this layer reaches the session.
 *
 * It mirrors `SelectionContext`, `EditingContext` and `FormattingContext`: the controller is constructed by the session
 * and receives no engine handle and no snapshot reference of its own, so it cannot retain canonical state past the call
 * that produced it (directive §10.5). `inlineContent` is handed over as a query rather than as the snapshot object so
 * the controller never holds a snapshot at all.
 */
export interface ClipboardContext {
    /** The generation the current snapshot was adopted under. */
    snapshotGeneration(): number;
    /** The generation the current projection was published under. */
    projectionGeneration(): number;
    /** The node allowance the session resolves for its projections. */
    maxProjectedNodes(): number;
    /** Whether the projection in force is currently a controlled editing host. */
    isEditing(): boolean;
    /** The active canonical selection, already qualified against the current generations. */
    currentSelection(): CanonicalSelection | null;
    /** F-P3-01: the session's single ownership gate, applied to the clipboard event. */
    establishCaret(event: Event | null): CaretOwnership;
    /** The published selection-content read, handed over rather than an engine handle. */
    selectRange(selection: CanonicalSelection): SelectionContentResult | null;
    /** The snapshot's own inline-content query for one container address. */
    inlineContent(address: SnapshotAddress): InlineContentOutcome | null;
    /** The one session-level transaction path (directive §3.2). */
    transact(request: TransactionRequest): TransactionOutcome;
    /** The session's one generation-qualified intent slot, read on behalf of this handler. */
    isDuplicateIntent(gesture: string): boolean;
    /** Record an intent dispatched by this handler into the session's slot. */
    recordIntent(gesture: string, transaction: TransactionOutcome): void;
    /** Publish one bounded diagnostic through the session's collector. */
    record(code: PlaygroundCode, detail: string): void;
}

/** The bounded counters this layer keeps for one page's clipboard activity (directive §10.5). */
export interface ClipboardCounters {
    /** Clipboard events this layer observed while the projection was an editing host. */
    events: number;
    /** Requests intercepted inside the editor, including refusals. */
    handled: number;
    /** Requests declined with a Playground code. */
    refused: number;
    /** Canonical commands dispatched from a clipboard intent. */
    dispatched: number;
    /** Clipboard follow-on events suppressed by the shared intent slot. */
    duplicatesSuppressed: number;
    /** Selections whose plain-text representation could not be built. */
    conversionRefusals: number;
}

/** The result of one clipboard request: bounded scalars plus the transaction outcome, never the text itself. */
export interface ClipboardReport {
    /** Whether the request completed as its policy allows. */
    ok: boolean;
    /** `copy` / `cut` / `paste`. */
    action: string;
    /** The accepted canonical command dispatched, or the empty string when nothing was dispatched. */
    command: string;
    /** True when this layer intercepted the event at all; false leaves it to the browser outside the editor. */
    handled: boolean;
    /** The Playground code, or null when the request succeeded or the engine refused it. */
    code: PlaygroundCode | null;
    /** The engine's own first finding code for a canonical refusal, or the empty string. */
    engineCode: string;
    detail: string;
    /** Code points placed on, or read from, the clipboard. A count, not retained content. */
    characters: number;
    /** Line breaks the constructed representation contains, so a copy of a multi-paragraph range is visible as such. */
    lines: number;
    /** The transaction outcome for a cut or paste, null for a copy and for every refusal before dispatch. */
    transaction: TransactionOutcome | null;
}

/** The outcome of the content-conversion stage: canonical selected content rendered as plain text, or a typed refusal. */
interface PlainTextOutcome {
    ok: boolean;
    text: string;
    /** Code points in `text`. */
    codePoints: number;
    lineBreaks: number;
    code: PlaygroundCode | null;
    detail: string;
}

/**
 * The UTF-16 unit index at which the nth code point of `text` begins.
 *
 * A high surrogate followed by a low surrogate advances two units per code point; anything else advances one. This is
 * arithmetic over the encoding, not a claim about grapheme boundaries, so it neither duplicates nor contradicts the
 * engine's segmentation.
 */
function unitOffsetFor(text: string, codePoints: number): number {
    if (codePoints <= 0) {
        return 0;
    }
    let units = 0;
    let counted = 0;
    while (units < text.length && counted < codePoints) {
        const lead = text.charCodeAt(units);
        const isPair = lead >= 0xd800 && lead <= 0xdbff && units + 1 < text.length &&
            text.charCodeAt(units + 1) >= 0xdc00 && text.charCodeAt(units + 1) <= 0xdfff;
        units += isPair ? 2 : 1;
        counted += 1;
    }
    return units;
}

/** The code points in `text`, counted the same way `unitOffsetFor` walks it. */
function codePointCount(text: string): number {
    let units = 0;
    let counted = 0;
    while (units < text.length) {
        const lead = text.charCodeAt(units);
        const isPair = lead >= 0xd800 && lead <= 0xdbff && units + 1 < text.length &&
            text.charCodeAt(units + 1) >= 0xdc00 && text.charCodeAt(units + 1) <= 0xdfff;
        units += isPair ? 2 : 1;
        counted += 1;
    }
    return counted;
}

/** The code points of `text` between two code-point offsets, as the accepted span records name them. */
function sliceCodePoints(text: string, start: number, end: number): string {
    if (end <= start) {
        return '';
    }
    const from = unitOffsetFor(text, start);
    const to = unitOffsetFor(text, end);
    return to > from ? text.slice(from, to) : '';
}

/**
 * The occurrence a span names inside a container's inline content.
 *
 * The span carries the occurrence's own index, so the record is located by that index rather than by position in the
 * returned array; a record whose index does not match is treated as no record at all rather than as a guess.
 */
function occurrenceAt(content: InlineContentOutcome, index: number): InlineOccurrenceRecord | null {
    const direct = content.occurrences[index];
    if (direct !== undefined && direct.index === index) {
        return direct;
    }
    for (const record of content.occurrences) {
        if (record.index === index) {
            return record;
        }
    }
    return null;
}

export class ClipboardController {
    /**
     * The basic clipboard layer, constructed by the session.
     *
     * @param context The session seam described above. No engine handle and no snapshot reference are handed over, so
     * this controller cannot hold canonical state past the call that produced it (directive §10.5).
     */
    constructor(private readonly context: ClipboardContext) {
        // The controller holds no snapshot, no selection and no clipboard text between calls: the only retained state
        // is the bounded counters and the last bounded report below (directive §10.5).
    }

    private attachedTo: Document | null = null;

    /** The most recent bounded clipboard report, or null before the first request. */
    private last: ClipboardReport | null = null;

    private counters: ClipboardCounters = {
        events: 0,
        handled: 0,
        refused: 0,
        dispatched: 0,
        duplicatesSuppressed: 0,
        conversionRefusals: 0,
    };

    // ------------------------------------------------------------------ attachment

    /**
     * Listen for the three clipboard events on a document.
     *
     * Clipboard events are dispatched at the focused element and bubble, so the listeners sit on the document exactly
     * as the keyboard and `beforeinput` listeners do. Directive §2.2 requires that unrelated clipboard events outside
     * the editor are not intercepted, which the handlers enforce by declining them rather than by attaching to a
     * narrower target - a narrower target could not tell an outside selection from an owned one in the first place.
     */
    attach(document: Document): void {
        if (this.attachedTo === document) {
            return;
        }
        this.release();
        document.addEventListener('copy', this.onCopy);
        document.addEventListener('cut', this.onCut);
        document.addEventListener('paste', this.onPaste);
        this.attachedTo = document;
    }

    /** Remove the clipboard listeners without disposing the session. */
    release(): void {
        if (this.attachedTo === null) {
            return;
        }
        this.attachedTo.removeEventListener('copy', this.onCopy);
        this.attachedTo.removeEventListener('cut', this.onCut);
        this.attachedTo.removeEventListener('paste', this.onPaste);
        this.attachedTo = null;
    }

    /** Drop the listeners and every retained reference. */
    dispose(): void {
        this.release();
        this.last = null;
    }

    // ------------------------------------------------------------------ handlers

    /**
     * `copy`: write the canonical plain-text representation of the owned selection.
     *
     * Nothing is dispatched, so the document cannot change. The event is still cancelled whenever this layer owns it,
     * because the browser's own copy would put DOM-derived text on the clipboard, which contract C-02 forbids.
     */
    private readonly onCopy = (event: ClipboardEvent): void => {
        const timer = new InteractionTimer(true);
        const gate = this.gate(event, CLIPBOARD_GESTURE.copy, timer);
        if (gate === null) {
            return;
        }
        const text = this.plainTextOf(gate.selection);
        if (!text.ok) {
            this.counters.conversionRefusals += 1;
            this.refuse(CLIPBOARD_GESTURE.copy, text.code ?? 'clipboardFormatUnsupported', text.detail, true);
            this.cancel(event);
            return;
        }
        const written = this.write(event, text.text);
        if (!written) {
            this.refuse(CLIPBOARD_GESTURE.copy, 'intentUnsupported',
                'the browser would not accept a plain-text clipboard write', true);
            this.cancel(event);
            return;
        }
        this.cancel(event);
        this.last = {
            ok: true, action: CLIPBOARD_GESTURE.copy, command: '', handled: true, code: null, engineCode: '',
            detail: '', characters: text.codePoints, lines: text.lineBreaks, transaction: null,
        };
    };

    /**
     * `cut`: write the clipboard first, then delete through the one transaction path.
     *
     * Directive §8.2 fixes the order: a clipboard write that fails must not be followed by a deletion. A canonical
     * deletion refused *after* a successful write leaves the clipboard written and the document intact, and this layer
     * reports the refusal rather than claiming the two are externally atomic.
     */
    private readonly onCut = (event: ClipboardEvent): void => {
        const timer = new InteractionTimer(true);
        const gate = this.gate(event, CLIPBOARD_GESTURE.cut, timer);
        if (gate === null) {
            return;
        }
        if (this.context.isDuplicateIntent(CLIPBOARD_GESTURE.cut)) {
            this.counters.duplicatesSuppressed += 1;
            this.cancel(event);
            this.last = {
                ok: true, action: CLIPBOARD_GESTURE.cut, command: '', handled: true, code: 'reentrant', engineCode: '',
                detail: 'the cut intent was already dispatched at this generation pair',
                characters: 0, lines: 0, transaction: null,
            };
            return;
        }
        const text = this.plainTextOf(gate.selection);
        if (!text.ok) {
            this.counters.conversionRefusals += 1;
            this.refuse(CLIPBOARD_GESTURE.cut, text.code ?? 'clipboardFormatUnsupported', text.detail, true);
            this.cancel(event);
            return;
        }
        if (!this.write(event, text.text)) {
            // Nothing is deleted: the document survives, and the refusal names the stage that failed.
            this.refuse(CLIPBOARD_GESTURE.cut, 'intentUnsupported',
                'the clipboard write failed, so the cut was not performed', true);
            this.cancel(event);
            return;
        }
        this.cancel(event);
        const cutCommand: TransactionCommand = {
            kind: 'deleteSelection',
            selection: { anchor: gate.selection.anchor, focus: gate.selection.focus },
        };
        const transaction = this.dispatch(CLIPBOARD_GESTURE.cut, [cutCommand], gate.selection, timer);
        this.last = {
            ok: transaction.ok, action: CLIPBOARD_GESTURE.cut, command: cutCommand.kind, handled: true,
            code: transaction.code, engineCode: transaction.engineCode,
            detail: transaction.detail, characters: text.codePoints, lines: text.lineBreaks,
            transaction,
        };
    };

    /**
     * `paste`: insert or replace single-line plain text.
     *
     * The format policy is decided before any dispatch (directive §8.4). A payload with no plain-text representation,
     * or text carrying a line break, is refused with its own code; an empty payload is the contract C-04 no-change path,
     * which preserves snapshot identity by dispatching nothing at all.
     */
    private readonly onPaste = (event: ClipboardEvent): void => {
        const timer = new InteractionTimer(true);
        const gate = this.gate(event, CLIPBOARD_GESTURE.paste, timer);
        if (gate === null) {
            return;
        }
        if (this.context.isDuplicateIntent(CLIPBOARD_GESTURE.paste)) {
            this.counters.duplicatesSuppressed += 1;
            this.cancel(event);
            this.last = {
                ok: true, action: CLIPBOARD_GESTURE.paste, command: '', handled: true, code: 'reentrant', engineCode: '',
                detail: 'the paste intent was already dispatched at this generation pair',
                characters: 0, lines: 0, transaction: null,
            };
            return;
        }
        const payload = this.payloadOf(event);
        if (payload.code !== null) {
            this.counters.conversionRefusals += 1;
            this.refuse(CLIPBOARD_GESTURE.paste, payload.code, payload.detail, true);
            this.cancel(event);
            return;
        }
        if (payload.text.length === 0) {
            // Contract C-04: an empty paste is a no-change path. Cancelling keeps the browser from inserting anything
            // of its own, and dispatching nothing keeps the origin snapshot identity intact even where a noncollapsed
            // selection exists (directive §8.4).
            this.cancel(event);
            this.last = {
                ok: true, action: CLIPBOARD_GESTURE.paste, command: '', handled: true, code: null, engineCode: '',
                detail: 'an empty clipboard payload changes nothing', characters: 0, lines: 0, transaction: null,
            };
            return;
        }
        if (payload.text.indexOf('\n') >= 0 || payload.text.indexOf('\r') >= 0) {
            // Contract C-03. Canonical text never contains a newline, so a multiline paste has no single accepted
            // command representation, and expanding it into a multi-command transaction would silently widen the
            // accepted mutation contract.
            this.cancel(event);
            this.refuse(CLIPBOARD_GESTURE.paste, 'clipboardMultilineUnsupported',
                'a paste carrying a line break has no single accepted command representation', true);
            return;
        }
        this.cancel(event);
        const commands: TransactionCommand[] = gate.selection.collapsed
            ? [{
                kind: 'insertText',
                container: gate.selection.focus.container,
                offset: gate.selection.focus.offset,
                affinity: gate.selection.focus.affinity,
                text: payload.text,
            }]
            : [{
                // Contract C-05: replacing a selection is one intent, not a delete followed by an insert.
                kind: 'replaceSelection',
                selection: { anchor: gate.selection.anchor, focus: gate.selection.focus },
                text: payload.text,
            }];
        const transaction = this.dispatch(CLIPBOARD_GESTURE.paste, commands, gate.selection, timer);
        this.last = {
            ok: transaction.ok, action: CLIPBOARD_GESTURE.paste, command: commands.map((command) => command.kind).join('+'),
            handled: true,
            code: transaction.code, engineCode: transaction.engineCode, detail: transaction.detail,
            characters: codePointCount(payload.text), lines: 0, transaction,
        };
    };

    // ------------------------------------------------------------------ ownership

    /**
     * The F-P3-01 gate applied to a clipboard event, or null when this layer leaves the event to the browser.
     *
     * Directive §2.2 forbids intercepting clipboard events that do not belong to this projection, so an event whose
     * target or focus is outside it is returned untouched - not cancelled, and not diagnosed. Once the event is
     * established as belonging here, a failed gate is a refusal rather than a pass-through: the alternative would let
     * the browser put DOM-derived text on the clipboard or mutate the projection with no transaction behind it.
     */
    private gate(event: ClipboardEvent, action: string, timer: InteractionTimer): { selection: CanonicalSelection } | null {
        this.counters.events += 1;
        if (!this.context.isEditing()) {
            return null;
        }
        const ownership = timer.resolution(() => this.context.establishCaret(event));
        if (ownership.nativeOwnership === 'foreign' || ownership.targetOwnership === 'foreign' ||
            ownership.focusOwnership === 'outside') {
            return null;
        }
        this.counters.handled += 1;
        if (!ownership.ok) {
            const diagnostic = ownership.diagnostic;
            const code: PlaygroundCode = diagnostic === null || diagnostic.code === null
                ? 'selectionStale'
                : diagnostic.code;
            const reason = diagnostic === null ? 'no selection was resolved' : diagnostic.reason;
            this.refuse(action, code, 'the clipboard event does not carry an owned canonical selection: ' + reason, true);
            this.cancel(event);
            return null;
        }
        const selection = ownership.selection ?? this.context.currentSelection();
        if (selection === null) {
            this.refuse(action, 'selectionStale', 'no canonical selection is owned at the current generations', true);
            this.cancel(event);
            return null;
        }
        return { selection };
    }

    // ------------------------------------------------------------------ content conversion

    /**
     * The plain-text representation of the owned selection, built from canonical content only (contract C-02).
     *
     * The accepted selection-content read names the story spans the selection covers; each span's text comes from the
     * snapshot's own inline-content query. A span this policy cannot render - an image, a note reference, a field -
     * refuses the whole request rather than contributing nothing, which is what directive §8.1 requires: an omission
     * the user cannot see is worse than a refusal.
     *
     * Paragraph structure becomes a line break. That separator is a copy-side policy only: a paste carrying a line
     * break is still refused by contract C-03, so a multi-paragraph copy is not re-pastable in P.3. The asymmetry is
     * recorded as a known limitation and is what the rich-text clipboard milestone removes.
     */
    private plainTextOf(selection: CanonicalSelection): PlainTextOutcome {
        const range = this.context.selectRange(selection);
        if (range === null) {
            return {
                ok: false, text: '', codePoints: 0, lineBreaks: 0,
                code: 'clipboardFormatUnsupported',
                detail: 'the selection-content read was unavailable',
            };
        }
        if (range.status !== 'ok') {
            return {
                ok: false, text: '', codePoints: 0, lineBreaks: 0,
                code: 'clipboardFormatUnsupported',
                detail: 'the selected range could not be read: ' + range.status,
            };
        }
        if (range.truncated) {
            // The read stopped at an allowance. Reporting a partial copy would be a silent truncation, so the whole
            // request is refused instead (directive §8.4).
            return {
                ok: false, text: '', codePoints: 0, lineBreaks: 0,
                code: 'clipboardFormatUnsupported',
                detail: 'the selected range is larger than the inspection allowance can describe',
            };
        }
        if (range.boundaries.length > 0) {
            return {
                ok: false, text: '', codePoints: 0, lineBreaks: 0,
                code: 'clipboardFormatUnsupported',
                detail: 'the selection crosses a ' + range.boundaries[0].blockType +
                    ' block, which the plain-text policy cannot represent',
            };
        }

        const parts: string[] = [];
        let lineBreaks = 0;
        let contributed = 0;
        for (const fragment of range.fragments) {
            if (contributed > 0) {
                // A structural separator between story fragments, not a guess at the author's whitespace.
                parts.push('\n');
                lineBreaks += 1;
            }
            const content = this.context.inlineContent(fragment.address);
            if (content === null || content.status !== 'found') {
                return {
                    ok: false, text: '', codePoints: 0, lineBreaks: 0,
                    code: 'clipboardFormatUnsupported',
                    detail: 'the inline content of a selected container could not be read',
                };
            }
            for (const span of fragment.spans) {
                const piece = this.pieceOf(span, content);
                if (piece === null) {
                    return {
                        ok: false, text: '', codePoints: 0, lineBreaks: 0,
                        code: 'clipboardFormatUnsupported',
                        detail: 'a ' + (span.kind === '' ? span.type : span.kind) +
                            ' occurrence has no plain-text representation',
                    };
                }
                if (piece !== '') {
                    parts.push(piece);
                    contributed += 1;
                }
            }
        }

        const text = parts.join('');
        return {
            ok: true, text, codePoints: codePointCount(text), lineBreaks, code: null, detail: '',
        };
    }

    /**
     * The plain-text rendering of one selected occurrence, or null when the policy has none.
     *
     * `lineBreak` and `tab` are the only non-text inlines with an established textual form, and `coverage.ts` counts each
     * as one logical unit. Every other inline is atomic content - an image, a note reference, a field, a bookmark, a
     * symbol, math, a content control, opaque or extension content - and rendering it as nothing would be the silent
     * omission directive §8.1 forbids.
     */
    private pieceOf(span: OccurrenceSpan, content: InlineContentOutcome): string | null {
        if (span.type === 'text') {
            const occurrence = occurrenceAt(content, span.index);
            if (occurrence === null) {
                return null;
            }
            return sliceCodePoints(occurrence.text, span.textStart, span.textEnd);
        }
        if (span.type === 'lineBreak') {
            return '\n';
        }
        if (span.type === 'tab') {
            return '\t';
        }
        return null;
    }

    // ------------------------------------------------------------------ payload policy

    /**
     * The clipboard payload a paste event carries, classified under the accepted format policy (directive §8.4).
     *
     * Plain text is supported. HTML alongside plain text is ignored in favour of the plain text, which is the whole
     * of P.3's format policy - no HTML is parsed, and nothing read from the clipboard is ever interpreted as markup
     * (contract C-06). HTML with no plain text, and image or file entries, are refused by name. An empty payload is
     * reported as empty rather than refused, because contract C-04 makes it a no-change path.
     */
    private payloadOf(event: ClipboardEvent): { text: string; code: PlaygroundCode | null; detail: string } {
        const data = event.clipboardData;
        if (data === null) {
            return { text: '', code: 'clipboardFormatUnsupported', detail: 'the paste event carried no clipboard payload' };
        }
        const plain = data.getData('text/plain');
        if (plain.length > 0) {
            // HTML may be present alongside it; the plain-text representation is used and the HTML is never parsed.
            return { text: plain, code: null, detail: '' };
        }
        const html = data.getData('text/html');
        if (html.length > 0) {
            return {
                text: '', code: 'clipboardFormatUnsupported',
                detail: 'the clipboard carries HTML without a plain-text representation, and P.3 parses no clipboard HTML',
            };
        }
        for (const type of data.types) {
            if (type !== 'text/plain' && type !== 'text/html') {
                return {
                    text: '', code: 'clipboardFormatUnsupported',
                    detail: 'the clipboard carries a ' + type + ' entry, which the plain-text policy does not accept',
                };
            }
        }
        return { text: '', code: null, detail: '' };
    }

    /**
     * Write plain text onto the clipboard, reporting whether the payload is actually there.
     *
     * The DOM declares `setData` as returning nothing, so success cannot be established from a return value no
     * browser is required to provide. Reading the payload back is the specified way to confirm the store holds what
     * this layer asked for, and it is what makes directive §8.2 enforceable: a cut that cannot prove its clipboard
     * write does not delete anything.
     */
    private write(event: ClipboardEvent, text: string): boolean {
        const data = event.clipboardData;
        if (data === null) {
            return false;
        }
        data.setData('text/plain', text);
        return data.getData('text/plain') === text;
    }

    // ------------------------------------------------------------------ dispatch

    /**
     * Hand one clipboard command to the session's transaction path and record it in the session's intent slot.
     *
     * Recording is what keeps the browser's follow-on `beforeinput` and `input` from being read as an unexpected
     * mutation: both carry the gesture this layer just dispatched, at the generation pair the outcome produced
     * (directive §8.3, §9.4).
     *
     * A clipboard command is an ordinary editing request: its selection came from the same ownership gate every other
     * intent uses, so it declares `intent` authority rather than the toolbar command-target authority (F-P3-08).
     */
    private dispatch(gesture: string, commands: TransactionCommand[],
        pre: CanonicalSelection, timer: InteractionTimer): TransactionOutcome {
        const transaction = this.context.transact({
            commands,
            gesture,
            selection: pre,
            origin: 'intent',
            interaction: timer.envelope(),
        });
        this.context.recordIntent(gesture, transaction);
        this.counters.dispatched += 1;
        if (!transaction.ok) {
            this.counters.refused += 1;
        }
        return transaction;
    }

    /** Publish one bounded refusal diagnostic for a clipboard request. */
    private refuse(action: string, code: PlaygroundCode, detail: string, handled: boolean): void {
        this.counters.refused += 1;
        this.context.record(code, 'clipboard ' + action + ': ' + detail);
        this.last = {
            ok: false, action, command: '', handled, code, engineCode: '', detail,
            characters: 0, lines: 0, transaction: null,
        };
    }

    /** Cancel a cancelable clipboard event this layer owns. */
    private cancel(event: ClipboardEvent): void {
        if (event.cancelable) {
            event.preventDefault();
        }
    }

    // ------------------------------------------------------------------ reporting

    /** The most recent bounded clipboard report. */
    summary(): ClipboardReport | null {
        return this.last;
    }

    countersSummary(): ClipboardCounters {
        return { ...this.counters };
    }

    /** Whether the clipboard listeners are attached, and to which document. */
    attached(): boolean {
        return this.attachedTo !== null;
    }
}
