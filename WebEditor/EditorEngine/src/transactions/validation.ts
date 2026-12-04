// WE-M1.4.1 (AD-02, AD-12): runtime proof and normalization of caller-supplied commands.
//
// A command is caller data, so nothing here trusts its compile-time type. Each record is proved to
// be a plain record whose keys the command vocabulary defines, each field is proved to be the kind
// of value the command needs, and only then is a value read. The engine then builds its own frozen
// copy of everything it consumed, so a caller mutating its own array or records afterwards cannot
// change what the transaction ran with, and the engine never freezes a caller-owned object.
//
// Shape is proved here; snapshot ownership is proved in the execution layer, which is the only place
// that knows which snapshot the coordinates belong to.

import {
    COMMAND_KIND,
    COMMAND_KEYS,
    MARK_COMMAND_KEYS,
    TRANSACTION_CODE,
    ClearMarksCommand,
    DeleteSelectionCommand,
    InsertTextCommand,
    MarkRequest,
    MergeBlocksCommand,
    ReplaceSelectionCommand,
    SetMarksCommand,
    SplitBlockCommand,
    TransactionCommand,
} from './types';
import { Finding, SEVERITY_ERROR, boundedKey } from '../validation/diagnostics';
import { DocumentPosition, DocumentSelection, POSITION_AFFINITY } from '../selection/types';
import { ColorValue } from '../model/kinds';
import {
    captureFields,
    captureOwnKeys,
    normalizeAddress,
    normalizePositionField,
} from './capture';

/**
 * A record the vocabulary can be read from: a plain object, never an array, never null, never a
 * class instance or another non-data object.
 *
 * `null` is rejected explicitly before `Object.getPrototypeOf` is called (M14.1-F01). `typeof null`
 * is `'object'` and `Object.getPrototypeOf(null)` is `Object.prototype`, so the shape test on its own
 * would accept null, `Object.keys(null)` would answer with no keys, and the crash would surface
 * later as a TypeError reading a field out of it rather than as a typed refusal.
 *
 * The policy for the objects this predicate decides about is documented here:
 *  - accepted: object literals, `new Object()`, and null-prototype records. A null-prototype record
 *    is accepted because it inherits nothing, so it cannot smuggle an inherited accessor; it has the
 *    same shape an object literal has once frozen, and the accepted CP-04 policy already allows it.
 *  - accepted, with a documented caveat: accessor-bearing plain records. The prototype rule is about
 *    inheritance, not about own properties, so a record whose own property is an accessor is still a
 *    plain record. The engine reads each supported own property exactly once during normalization and
 *    copies the value it captured into an engine-owned record (M14.1-R1 follow-up: the values are
 *    captured into an engine-owned record BEFORE any of them is proved), so an accessor runs during
 *    that single capture and the value it returned then is the value the transaction proved AND used.
 *    A getter that answers differently on a later read cannot be detected and cannot change the
 *    outcome, because the engine never re-reads a caller record afterwards.
 *  - accepted, with a documented caveat: a Proxy over a plain record. Its prototype is
 *    Object.prototype, so the shape rule accepts it and every read of it goes through its traps. A
 *    trap that faults - a throwing get, ownKeys or has trap - is contained by the capture helpers
 *    below and refuses with the typed code of the record that could not be read, so malformed caller
 *    data still produces a typed refusal result rather than an unexpected exception. A trap that
 *    answers normally is read once, exactly like an accessor.
 *  - refused: `null`, `undefined`, booleans, numbers, strings, symbols, bigints, functions, arrays,
 *    class instances, and built-ins such as `Date`, `Map`, `Set`, `RegExp` or `WeakMap`, whose
 *    prototype is neither `Object.prototype` nor `null`.
 */
function isPlainRecord(value: unknown): boolean {
    if (value === null || value === undefined) {
        return false;
    }

    if (typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }

    const prototype = Object.getPrototypeOf(value);

    return prototype === Object.prototype || prototype === null;
}

/** How many Unicode code points a string carries, which is the unit a logical offset counts in. */
export function codePointLength(text: string): number {
    let count = 0;

    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);

        if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < text.length) {
            const next = text.charCodeAt(index + 1);

            if (next >= 0xdc00 && next <= 0xdfff) {
                index += 1;
            }
        }

        count += 1;
    }

    return count;
}

/**
 * Code points counted no further than `limit + 1` (M14.1-F05). A UTF-16 length is an upper bound on
 * the code points a string carries, so a string longer than twice the allowance is already known to
 * be over budget and is never scanned at all; below that the scan stops as soon as the allowance is
 * passed. The answer is exact whenever it is at or below the limit, which is all the caller needs.
 */
function codePointLengthWithin(text: string, limit: number): number {
    if (text.length > limit * 2) {
        return limit + 1;
    }

    let count = 0;

    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);

        if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < text.length) {
            const next = text.charCodeAt(index + 1);

            if (next >= 0xdc00 && next <= 0xdfff) {
                index += 1;
            }
        }

        count += 1;

        if (count > limit) {
            return count;
        }
    }

    return count;
}

/** True when a string carries a lone surrogate, which no canonical text field can hold. */
function hasUnpairedSurrogate(text: string): boolean {
    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);

        if (unit < 0xd800 || unit > 0xdfff) {
            continue;
        }

        if (unit < 0xdc00) {
            const next = index + 1 < text.length ? text.charCodeAt(index + 1) : 0;

            if (next >= 0xdc00 && next <= 0xdfff) {
                index += 1;
                continue;
            }
        }

        return true;
    }

    return false;
}

function commandFinding(index: number, code: string, message: string): Finding {
    return { code, severity: SEVERITY_ERROR, message: 'command ' + index + ': ' + message, path: null };
}

/**
 * One read of a caller color record, captured into engine-owned values (M14.1-R1 follow-up). The
 * nested mark value is proved and copied from this capture, so the kind the proof accepted is always
 * the kind the engine stores.
 */
interface CapturedColor {
    kind: unknown;
    hex: unknown;
    theme: unknown;
    tint: unknown;
}

function captureColorFields(record: Record<string, unknown>): CapturedColor | null {
    try {
        return {
            kind: record.kind,
            hex: record.hex,
            theme: record.theme,
            tint: record.tint,
        };
    } catch {
        return null;
    }
}

/**
 * The engine's own frozen color record, built from the capture above rather than from a second read
 * of the caller's record (M14.1-F03, M14.1-R1 follow-up). A nested mark value is copied, never frozen
 * in place: freezing the caller's object would leave the caller holding a frozen record it can no
 * longer write into, and would let the caller keep a live reference to state the transaction already
 * decided on.
 */
function frozenColorFromCapture(color: CapturedColor): ColorValue {
    return Object.freeze({
        kind: color.kind,
        hex: color.hex,
        theme: color.theme,
        tint: color.tint,
    }) as unknown as ColorValue;
}

/**
 * A mark request proved against the canonical mark attributes, extension carriers excluded.
 * `maxFindings` bounds how many findings one mark request may produce, so a record carrying a
 * thousand unknown attributes cannot allocate a thousand temporary findings (M14.1-F05).
 */
function normalizeMarkRequest(record: unknown, index: number, maxFindings: number): { mark: MarkRequest | null; diagnostics: Finding[]; truncated: boolean } {
    const found: Finding[] = [];
    let truncated = false;

    const add = (finding: Finding): void => {
        if (found.length >= maxFindings) {
            truncated = true;

            return;
        }

        found.push(finding);
    };

    if (!isPlainRecord(record)) {
        add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark request must be a plain record of canonical mark attributes.'));

        return { mark: null, diagnostics: found, truncated };
    }

    const supplied = record as Record<string, unknown>;

    const keys = captureOwnKeys(supplied);

    if (keys === null) {
        add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark request could not be read; an accessor or proxy trap that faults is refused rather than read again.'));

        return { mark: null, diagnostics: found, truncated };
    }

    for (const key of keys) {
        if (MARK_COMMAND_KEYS.indexOf(key) < 0) {
            add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark vocabulary defines no attribute named ' + boundedKey(key) + '.'));
        }
    }

    if (found.length > 0) {
        return { mark: null, diagnostics: found, truncated };
    }

    const captured = captureFields(supplied, MARK_COMMAND_KEYS);

    if (captured === null) {
        add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark request could not be read; an accessor or proxy trap that faults is refused rather than read again.'));

        return { mark: null, diagnostics: found, truncated };
    }

    const type = captured.type;
    const style = captured.style;
    const double = captured.double;
    const href = captured.href;
    const title = captured.title;
    const target = captured.target;
    const value = captured.value;
    const styleId = captured.styleId;
    const description = captured.description;

    if (typeof type !== 'string' || type.length === 0) {
        add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark request must name the canonical mark type it changes.'));

        return { mark: null, diagnostics: found, truncated };
    }

    for (const name of ['style', 'href', 'title', 'target', 'description']) {
        const field = captured[name];

        if (field !== null && field !== undefined && typeof field !== 'string') {
            add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute ' + name + ' must be a string.'));
        }
    }

    if (double !== null && double !== undefined && typeof double !== 'boolean') {
        add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute double must be a boolean.'));
    }

    if (styleId !== null && styleId !== undefined && typeof styleId !== 'string') {
        add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute styleId must be a string or null.'));
    }

    let color: CapturedColor | null = null;

    if (value !== null && value !== undefined) {
        if (!isPlainRecord(value)) {
            add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute value must be a color record or null.'));
        } else {
            const capturedColor = captureColorFields(value as Record<string, unknown>);

            if (capturedColor === null) {
                add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the color record could not be read; an accessor or proxy trap that faults is refused rather than read again.'));
            } else {
                color = capturedColor;

                if (color.kind !== 'auto' && color.kind !== 'hex' && color.kind !== 'theme') {
                    add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a color must be auto, hex or theme.'));
                }

                if (typeof color.hex !== 'string' || typeof color.theme !== 'string' || typeof color.tint !== 'number') {
                    add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a color record must carry hex, theme and tint.'));
                }
            }
        }
    }

    if (found.length > 0) {
        return { mark: null, diagnostics: found, truncated };
    }

    return {
        mark: Object.freeze({
            type,
            style: typeof style === 'string' ? style : '',
            double: double === true,
            href: typeof href === 'string' ? href : '',
            title: typeof title === 'string' ? title : '',
            target: typeof target === 'string' ? target : '',
            value: color === null ? null : frozenColorFromCapture(color),
            styleId: styleId === null || styleId === undefined ? null : styleId as unknown as string,
            description: typeof description === 'string' ? description : '',
        }) as unknown as MarkRequest,
        diagnostics: found,
        truncated,
    };
}

/**
 * The normalized marks a setMarks or clearMarks command carries, or the reasons it refused. The list
 * length is proved against a fixed module ceiling before a single mark is normalized, so a malformed
 * command cannot allocate an unbounded run of temporary mark records (M14.1-F05).
 */
function normalizeMarkList(marks: unknown, index: number, maxMarkRequests: number, maxFindings: number): { marks: MarkRequest[]; diagnostics: Finding[]; truncated: boolean } {
    if (!Array.isArray(marks)) {
        return {
            marks: [],
            diagnostics: [commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark command must name at least one mark request; an empty mark list is refused rather than treated as a no-op.')],
            truncated: false,
        };
    }

    let suppliedCount: number;

    try {
        suppliedCount = marks.length;
    } catch {
        return {
            marks: [],
            diagnostics: [commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark list could not be read; a proxy trap that faults is refused rather than read again.')],
            truncated: false,
        };
    }

    if (suppliedCount === 0) {
        return {
            marks: [],
            diagnostics: [commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark command must name at least one mark request; an empty mark list is refused rather than treated as a no-op.')],
            truncated: false,
        };
    }

    if (suppliedCount > maxMarkRequests) {
        return {
            marks: [],
            diagnostics: [commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark request list names ' + suppliedCount + ' marks, more than the ' + maxMarkRequests + ' a command may carry; the list is refused before any mark is copied.')],
            truncated: false,
        };
    }

    const marks_: MarkRequest[] = [];
    const found: Finding[] = [];
    let truncated = false;

    for (let position = 0; position < suppliedCount; position += 1) {
        const made = normalizeMarkRequest(marks[position], index, maxFindings);

        if (made.truncated) {
            truncated = true;
        }

        if (made.diagnostics.length > 0) {
            for (const finding of made.diagnostics) {
                if (found.length >= maxFindings) {
                    truncated = true;

                    break;
                }

                found.push(finding);
            }
        } else {
            marks_.push(made.mark as MarkRequest);
        }
    }

    return { marks: marks_, diagnostics: found, truncated };
}

/**
 * A selection field proved and copied, or the reasons it refused. The anchor and focus are captured
 * out of the selection record once and each endpoint is proved from that capture (M14.1-R1 follow-up),
 * so the returned selection is built from the same values the proof saw.
 */
function normalizeSelectionField(selection: unknown, index: number, maxFindings: number): { selection: DocumentSelection | null; diagnostics: Finding[]; truncated: boolean } {
    if (!isPlainRecord(selection)) {
        return { selection: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.selectionInvalid, 'a selection-bearing command must carry a selection record of an anchor and a focus.')], truncated: false };
    }

    const record = selection as Record<string, unknown>;
    const endpoints = captureFields(record, ['anchor', 'focus']);

    if (endpoints === null) {
        return { selection: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.selectionInvalid, 'the selection record could not be read; an accessor or proxy trap that faults is refused rather than read again.')], truncated: false };
    }

    const anchor = normalizePositionField(endpoints.anchor);
    const focus = normalizePositionField(endpoints.focus);
    const found: Finding[] = [];
    let truncated = false;

    if (anchor === null) {
        if (found.length < maxFindings) {
            found.push(commandFinding(index, TRANSACTION_CODE.selectionInvalid, 'the selection anchor must be a snapshot-qualified container, a code-point offset and a supported affinity.'));
        } else {
            truncated = true;
        }
    }

    if (focus === null) {
        if (found.length < maxFindings) {
            found.push(commandFinding(index, TRANSACTION_CODE.selectionInvalid, 'the selection focus must be a snapshot-qualified container, a code-point offset and a supported affinity.'));
        } else {
            truncated = true;
        }
    }

    if (found.length > 0) {
        return { selection: null, diagnostics: found, truncated };
    }

    return {
        selection: Object.freeze({
            anchor: anchor as DocumentPosition,
            focus: focus as DocumentPosition,
        }) as unknown as DocumentSelection,
        diagnostics: found,
        truncated,
    };
}

/**
 * The budget one command is proved under. `insertedCodePointsRemaining` is what the caller has left
 * of the inserted-text allowance when this command is reached, so an insertion the budget cannot
 * hold is recognised without examining the characters it carries (M14.1-F05).
 */
export interface CommandBudget {
    maxCommands: number;
    maxInsertedCodePoints: number;
    insertedCodePointsRemaining: number;
    maxMarkRequests: number;
    maxFindings: number;
}

/** One command proved and normalized into an engine-owned frozen record. */
function normalizeCommand(command: unknown, index: number, budget: CommandBudget): { command: TransactionCommand | null; diagnostics: Finding[]; truncated: boolean } {
    const found: Finding[] = [];
    let truncated = false;

    const add = (finding: Finding): void => {
        if (found.length >= budget.maxFindings) {
            truncated = true;

            return;
        }

        found.push(finding);
    };

    if (!isPlainRecord(command)) {
        return {
            command: null,
            diagnostics: [commandFinding(index, TRANSACTION_CODE.commandInvalid, 'a command must be a plain record; a ' + (Array.isArray(command) ? 'array' : command === null ? 'null' : typeof command) + ' is refused rather than read.')],
            truncated: false,
        };
    }

    const record = command as Record<string, unknown>;
    let kind: unknown;

    // The kind names the field family the rest of the proof uses, so it is read here - once, and inside a
    // guard, so an accessor or proxy trap that faults answers with the typed refusal rather than a
    // TypeError (M14.1-R1 follow-up).
    try {
        kind = record.kind;
    } catch {
        return {
            command: null,
            diagnostics: [commandFinding(index, TRANSACTION_CODE.commandInvalid, 'the command record could not be read; an accessor or proxy trap that faults is refused rather than read again.')],
            truncated: false,
        };
    }

    if (typeof kind !== 'string' || Object.keys(COMMAND_KIND).indexOf(kind) < 0) {
        return { command: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.commandKindUnknown, 'the command kind ' + boundedKey(String(kind)) + ' is outside the authorized command vocabulary.')], truncated: false };
    }

    const allowed = COMMAND_KEYS[kind];

    const keys = captureOwnKeys(record);

    if (keys === null) {
        return {
            command: null,
            diagnostics: [commandFinding(index, TRANSACTION_CODE.commandInvalid, 'the command record could not be read; an accessor or proxy trap that faults is refused rather than read again.')],
            truncated: false,
        };
    }

    for (const key of keys) {
        if (allowed.indexOf(key) < 0) {
            add(commandFinding(index, TRANSACTION_CODE.commandInvalid, 'the command vocabulary defines no field named ' + boundedKey(key) + ' for ' + kind + '.'));
        }
    }

    if (found.length > 0) {
        return { command: null, diagnostics: found, truncated };
    }

    // `kind` is already proved above, so the capture covers the remaining fields the vocabulary allows
    // for this command: every later proof and every engine-owned copy works on these values.
    const captured = captureFields(record, allowed.filter((key) => key !== 'kind'));

    if (captured === null) {
        return {
            command: null,
            diagnostics: [commandFinding(index, TRANSACTION_CODE.commandInvalid, 'the command record could not be read; an accessor or proxy trap that faults is refused rather than read again.')],
            truncated: false,
        };
    }

    if (kind === COMMAND_KIND.insertText || kind === COMMAND_KIND.splitBlock) {
        const container = normalizeAddress(captured.container);
        const offset = captured.offset;
        const affinity = captured.affinity;

        if (container === null) {
            add(commandFinding(index, TRANSACTION_CODE.addressInvalid, 'the command must name a snapshot-qualified structural address.'));
        }

        if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
            add(commandFinding(index, TRANSACTION_CODE.offsetInvalid, 'a logical offset must be a whole code-point offset of at least zero.'));
        }

        if (affinity !== POSITION_AFFINITY.upstream && affinity !== POSITION_AFFINITY.downstream) {
            add(commandFinding(index, TRANSACTION_CODE.affinityInvalid, 'affinity must be upstream or downstream.'));
        }

        if (kind === COMMAND_KIND.insertText) {
            const text = captured.text;

            if (typeof text !== 'string') {
                add(commandFinding(index, TRANSACTION_CODE.textInvalid, 'inserted text must be a string.'));
            } else if (text.length <= budget.insertedCodePointsRemaining * 2 && hasUnpairedSurrogate(text)) {
                // A string already longer than twice what remains of the inserted-text allowance is
                // over budget whatever it holds, so it is refused on the budget without a character
                // scan (M14.1-F05).
                add(commandFinding(index, TRANSACTION_CODE.textInvalid, 'inserted text carries an unpaired surrogate, which no canonical text field can hold.'));
            }

            if (found.length > 0) {
                return { command: null, diagnostics: found, truncated };
            }

            return {
                command: Object.freeze({
                    kind: COMMAND_KIND.insertText,
                    container,
                    offset: offset as number,
                    affinity: affinity as string,
                    text: text as string,
                }) as unknown as InsertTextCommand,
                diagnostics: found,
                truncated,
            };
        }

        const newId = captured.newId;

        if (typeof newId !== 'string' || newId.length === 0) {
            add(commandFinding(index, TRANSACTION_CODE.identityInvalid, 'a split must supply the explicit new authored identity; the engine never invents one.'));
        }

        if (found.length > 0) {
            return { command: null, diagnostics: found, truncated };
        }

        return {
            command: Object.freeze({
                kind: COMMAND_KIND.splitBlock,
                container,
                offset: offset as number,
                affinity: affinity as string,
                newId: newId as string,
            }) as unknown as SplitBlockCommand,
            diagnostics: found,
            truncated,
        };
    }

    if (kind === COMMAND_KIND.deleteSelection || kind === COMMAND_KIND.replaceSelection) {
        const made = normalizeSelectionField(captured.selection, index, budget.maxFindings);

        if (made.diagnostics.length > 0) {
            return { command: null, diagnostics: made.diagnostics, truncated: made.truncated };
        }

        if (kind === COMMAND_KIND.deleteSelection) {
            return { command: Object.freeze({ kind: COMMAND_KIND.deleteSelection, selection: made.selection }) as unknown as DeleteSelectionCommand, diagnostics: found, truncated };
        }

        const text = captured.text;

        if (typeof text !== 'string') {
            return { command: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.textInvalid, 'replacement text must be a string; an empty replacement follows deletion semantics.')], truncated: false };
        }

        if (text.length <= budget.insertedCodePointsRemaining * 2 && hasUnpairedSurrogate(text)) {
            return { command: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.textInvalid, 'replacement text carries an unpaired surrogate, which no canonical text field can hold.')], truncated: false };
        }

        return {
            command: Object.freeze({
                kind: COMMAND_KIND.replaceSelection,
                selection: made.selection,
                text,
            }) as unknown as ReplaceSelectionCommand,
            diagnostics: found,
            truncated,
        };
    }

    if (kind === COMMAND_KIND.mergeBlocks) {
        const first = normalizeAddress(captured.first);
        const second = normalizeAddress(captured.second);

        if (first === null || second === null) {
            add(commandFinding(index, TRANSACTION_CODE.addressInvalid, 'a merge names two snapshot-qualified structural addresses.'));
        }

        if (found.length > 0) {
            return { command: null, diagnostics: found, truncated };
        }

        return {
            command: Object.freeze({
                kind: COMMAND_KIND.mergeBlocks,
                first,
                second,
            }) as unknown as MergeBlocksCommand,
            diagnostics: found,
            truncated,
        };
    }

    const madeSelection = normalizeSelectionField(captured.selection, index, budget.maxFindings);
    const madeMarks = normalizeMarkList(captured.marks, index, budget.maxMarkRequests, budget.maxFindings);

    if (madeSelection.truncated || madeMarks.truncated) {
        truncated = true;
    }

    for (const finding of madeSelection.diagnostics) {
        if (found.length >= budget.maxFindings) {
            truncated = true;

            break;
        }

        found.push(finding);
    }

    for (const finding of madeMarks.diagnostics) {
        if (found.length >= budget.maxFindings) {
            truncated = true;

            break;
        }

        found.push(finding);
    }

    if (found.length > 0) {
        return { command: null, diagnostics: found, truncated };
    }

    return {
        command: Object.freeze({
            kind: kind as string,
            selection: madeSelection.selection,
            marks: madeMarks.marks,
        }) as unknown as SetMarksCommand | ClearMarksCommand,
        diagnostics: found,
        truncated,
    };
}

export interface CommandNormalization {
    /** The engine-owned frozen commands, in the supplied order. */
    commands: TransactionCommand[];
    diagnostics: Finding[];
    /** True when findings were dropped to keep the diagnostic run inside `budget.maxFindings`. */
    truncated: boolean;
    /** True when the list itself is longer than the command budget, checked before normalization. */
    overBudget: boolean;
    /** A lower bound on the code points the transaction would insert; counting stops past the allowance. */
    insertedCodePoints: number;
    /** True once the inserted-text allowance is exceeded, so the count above is deliberately partial. */
    insertedCodePointsOverBudget: boolean;
}

/**
 * Prove a caller's command list. The list must be an array, its length is charged against the command
 * budget before any command copy is allocated, and only then is each command proved and copied. An
 * over-budget list therefore never allocates its normalized form (AD-12). The inserted-text allowance
 * is charged while the list walks, and the count stops as soon as the allowance is passed, so an
 * over-budget insertion never scans its whole input (M14.1-F05).
 */
export function normalizeCommands(commands: unknown, budget: CommandBudget): CommandNormalization {
    if (!Array.isArray(commands)) {
        return {
            commands: [],
            diagnostics: [
                {
                    code: TRANSACTION_CODE.commandListInvalid,
                    severity: SEVERITY_ERROR,
                    message: 'a transaction takes an array of command records; a ' + (commands === null ? 'null' : typeof commands) + ' is refused rather than read.',
                    path: null,
                },
            ],
            truncated: false,
            overBudget: false,
            insertedCodePoints: 0,
            insertedCodePointsOverBudget: false,
        };
    }

    let suppliedCount: number;

    try {
        suppliedCount = commands.length;
    } catch {
        return {
            commands: [],
            diagnostics: [
                {
                    code: TRANSACTION_CODE.commandListInvalid,
                    severity: SEVERITY_ERROR,
                    message: 'the command list could not be read; a proxy trap that faults is refused rather than read again.',
                    path: null,
                },
            ],
            truncated: false,
            overBudget: false,
            insertedCodePoints: 0,
            insertedCodePointsOverBudget: false,
        };
    }

    if (suppliedCount > budget.maxCommands) {
        return {
            commands: [],
            diagnostics: [
                {
                    code: TRANSACTION_CODE.budgetExceeded,
                    severity: SEVERITY_ERROR,
                    message: 'the transaction names ' + suppliedCount + ' commands, more than the ' + budget.maxCommands + ' allowed; the list is refused before any command is copied.',
                    path: null,
                },
            ],
            truncated: false,
            overBudget: true,
            insertedCodePoints: 0,
            insertedCodePointsOverBudget: false,
        };
    }

    const normalized: TransactionCommand[] = [];
    const found: Finding[] = [];
    let truncated = false;
    let insertedCodePoints = 0;
    let insertedCodePointsOverBudget = false;

    for (let index = 0; index < suppliedCount; index += 1) {
        const remaining = budget.maxInsertedCodePoints - insertedCodePoints;

        // The element is read inside a guard, so a Proxy over the command list whose get trap faults
        // answers the typed command refusal rather than a TypeError (M14.1-R1 follow-up).
        let element: unknown;
        let elementFaulted = false;

        try {
            element = commands[index];
        } catch {
            elementFaulted = true;
        }

        const made: { command: TransactionCommand | null; diagnostics: Finding[]; truncated: boolean } = elementFaulted
            ? {
                command: null,
                diagnostics: [
                    commandFinding(index, TRANSACTION_CODE.commandInvalid, 'the command could not be read; a proxy trap over the command list that faults is refused rather than read again.'),
                ],
                truncated: false,
            }
            : normalizeCommand(element, index, {
                maxCommands: budget.maxCommands,
                maxInsertedCodePoints: budget.maxInsertedCodePoints,
                insertedCodePointsRemaining: remaining,
                maxMarkRequests: budget.maxMarkRequests,
                maxFindings: budget.maxFindings,
            });

        if (made.truncated) {
            truncated = true;
        }

        if (made.diagnostics.length > 0) {
            for (const finding of made.diagnostics) {
                if (found.length >= budget.maxFindings) {
                    truncated = true;

                    break;
                }

                found.push(finding);
            }

            continue;
        }

        const command = made.command as TransactionCommand;

        normalized.push(command);

        if (command.kind === COMMAND_KIND.insertText || command.kind === COMMAND_KIND.replaceSelection) {
            const text = (command as InsertTextCommand | ReplaceSelectionCommand).text;
            const limit = budget.maxInsertedCodePoints - insertedCodePoints;
            const counted = codePointLengthWithin(text, limit < 0 ? 0 : limit);

            insertedCodePoints += counted;

            if (insertedCodePoints > budget.maxInsertedCodePoints) {
                insertedCodePointsOverBudget = true;
            }
        }
    }

    return {
        commands: normalized,
        diagnostics: found,
        truncated,
        overBudget: false,
        insertedCodePoints,
        insertedCodePointsOverBudget,
    };
}
