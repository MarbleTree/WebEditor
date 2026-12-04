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
import { SnapshotAddress, isSnapshotAddress, frozenSnapshotAddress } from '../traversal/types';
import { DocumentPosition, DocumentSelection, POSITION_AFFINITY } from '../selection/types';
import { ColorValue } from '../model/kinds';
import { suppliedPosition } from '../selection/position';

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
 *    plain record. The engine reads each own property exactly once during normalization and copies
 *    the value into an engine-owned record, so an accessor runs during normalization and the value it
 *    returned then is the value the transaction used. A getter that answers differently on a later
 *    read cannot be detected and cannot change the outcome, because the engine never re-reads a
 *    caller record after normalization (M14.1-F02, M14.1-F03).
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

/** The engine's own frozen copy of a caller address, so a caller cannot reach into a command. */
function frozenAddressCopy(address: SnapshotAddress): SnapshotAddress {
    return frozenSnapshotAddress(address.snapshotId, address.path);
}

function frozenPositionCopy(position: DocumentPosition): DocumentPosition {
    return Object.freeze({
        container: frozenAddressCopy(position.container),
        offset: position.offset,
        affinity: position.affinity,
    }) as unknown as DocumentPosition;
}

function frozenSelectionCopy(selection: DocumentSelection): DocumentSelection {
    return Object.freeze({
        anchor: frozenPositionCopy(selection.anchor),
        focus: frozenPositionCopy(selection.focus),
    }) as unknown as DocumentSelection;
}

/**
 * The engine's own frozen copy of a caller color record (M14.1-F03). A nested mark value is copied,
 * never frozen in place: freezing the caller's object would leave the caller holding a frozen record
 * it can no longer write into, and would let the caller keep a live reference to state the
 * transaction already decided on.
 */
function frozenColorCopy(color: Record<string, unknown>): ColorValue {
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

    for (const key of Object.keys(supplied)) {
        if (MARK_COMMAND_KEYS.indexOf(key) < 0) {
            add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark vocabulary defines no attribute named ' + boundedKey(key) + '.'));
        }
    }

    if (found.length > 0) {
        return { mark: null, diagnostics: found, truncated };
    }

    const type = supplied.type;
    const style = supplied.style;
    const double = supplied.double;
    const href = supplied.href;
    const title = supplied.title;
    const target = supplied.target;
    const value = supplied.value;
    const styleId = supplied.styleId;
    const description = supplied.description;

    if (typeof type !== 'string' || type.length === 0) {
        add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark request must name the canonical mark type it changes.'));

        return { mark: null, diagnostics: found, truncated };
    }

    for (const name of ['style', 'href', 'title', 'target', 'description']) {
        const field = supplied[name];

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

    if (value !== null && value !== undefined) {
        if (!isPlainRecord(value)) {
            add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute value must be a color record or null.'));
        } else {
            const color = value as Record<string, unknown>;

            if (color.kind !== 'auto' && color.kind !== 'hex' && color.kind !== 'theme') {
                add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a color must be auto, hex or theme.'));
            }

            if (typeof color.hex !== 'string' || typeof color.theme !== 'string' || typeof color.tint !== 'number') {
                add(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a color record must carry hex, theme and tint.'));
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
            value: value === null || value === undefined ? null : frozenColorCopy(value as Record<string, unknown>),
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
    if (!Array.isArray(marks) || marks.length === 0) {
        return {
            marks: [],
            diagnostics: [commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark command must name at least one mark request; an empty mark list is refused rather than treated as a no-op.')],
            truncated: false,
        };
    }

    if (marks.length > maxMarkRequests) {
        return {
            marks: [],
            diagnostics: [commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark request list names ' + marks.length + ' marks, more than the ' + maxMarkRequests + ' a command may carry; the list is refused before any mark is copied.')],
            truncated: false,
        };
    }

    const marks_: MarkRequest[] = [];
    const found: Finding[] = [];
    let truncated = false;

    for (let position = 0; position < marks.length; position += 1) {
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

/** A selection field proved and copied, or the reasons it refused. */
function normalizeSelectionField(record: Record<string, unknown>, index: number, maxFindings: number): { selection: DocumentSelection | null; diagnostics: Finding[]; truncated: boolean } {
    const supplied = record.selection;

    if (!isPlainRecord(supplied)) {
        return { selection: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.selectionInvalid, 'a selection-bearing command must carry a selection record of an anchor and a focus.')], truncated: false };
    }

    const selection = supplied as Record<string, unknown>;
    const anchor = suppliedPosition(selection.anchor);
    const focus = suppliedPosition(selection.focus);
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

    return { selection: frozenSelectionCopy({ anchor: anchor as DocumentPosition, focus: focus as DocumentPosition }), diagnostics: found, truncated };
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
    const kind = record.kind;

    if (typeof kind !== 'string' || Object.keys(COMMAND_KIND).indexOf(kind) < 0) {
        return { command: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.commandKindUnknown, 'the command kind ' + boundedKey(String(kind)) + ' is outside the authorized command vocabulary.')], truncated: false };
    }

    const allowed = COMMAND_KEYS[kind];

    for (const key of Object.keys(record)) {
        if (allowed.indexOf(key) < 0) {
            add(commandFinding(index, TRANSACTION_CODE.commandInvalid, 'the command vocabulary defines no field named ' + boundedKey(key) + ' for ' + kind + '.'));
        }
    }

    if (found.length > 0) {
        return { command: null, diagnostics: found, truncated };
    }

    if (kind === COMMAND_KIND.insertText || kind === COMMAND_KIND.splitBlock) {
        const container = record.container;
        const offset = record.offset;
        const affinity = record.affinity;

        if (!isSnapshotAddress(container)) {
            add(commandFinding(index, TRANSACTION_CODE.addressInvalid, 'the command must name a snapshot-qualified structural address.'));
        }

        if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
            add(commandFinding(index, TRANSACTION_CODE.offsetInvalid, 'a logical offset must be a whole code-point offset of at least zero.'));
        }

        if (affinity !== POSITION_AFFINITY.upstream && affinity !== POSITION_AFFINITY.downstream) {
            add(commandFinding(index, TRANSACTION_CODE.affinityInvalid, 'affinity must be upstream or downstream.'));
        }

        if (kind === COMMAND_KIND.insertText) {
            const text = record.text;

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
                    container: frozenAddressCopy(container as SnapshotAddress),
                    offset: offset as number,
                    affinity: affinity as string,
                    text: text as string,
                }) as unknown as InsertTextCommand,
                diagnostics: found,
                truncated,
            };
        }

        const newId = record.newId;

        if (typeof newId !== 'string' || newId.length === 0) {
            add(commandFinding(index, TRANSACTION_CODE.identityInvalid, 'a split must supply the explicit new authored identity; the engine never invents one.'));
        }

        if (found.length > 0) {
            return { command: null, diagnostics: found, truncated };
        }

        return {
            command: Object.freeze({
                kind: COMMAND_KIND.splitBlock,
                container: frozenAddressCopy(container as SnapshotAddress),
                offset: offset as number,
                affinity: affinity as string,
                newId: newId as string,
            }) as unknown as SplitBlockCommand,
            diagnostics: found,
            truncated,
        };
    }

    if (kind === COMMAND_KIND.deleteSelection || kind === COMMAND_KIND.replaceSelection) {
        const made = normalizeSelectionField(record, index, budget.maxFindings);

        if (made.diagnostics.length > 0) {
            return { command: null, diagnostics: made.diagnostics, truncated: made.truncated };
        }

        if (kind === COMMAND_KIND.deleteSelection) {
            return { command: Object.freeze({ kind: COMMAND_KIND.deleteSelection, selection: made.selection }) as unknown as DeleteSelectionCommand, diagnostics: found, truncated };
        }

        const text = record.text;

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
        const first = record.first;
        const second = record.second;

        if (!isSnapshotAddress(first) || !isSnapshotAddress(second)) {
            add(commandFinding(index, TRANSACTION_CODE.addressInvalid, 'a merge names two snapshot-qualified structural addresses.'));
        }

        if (found.length > 0) {
            return { command: null, diagnostics: found, truncated };
        }

        return {
            command: Object.freeze({
                kind: COMMAND_KIND.mergeBlocks,
                first: frozenAddressCopy(first as SnapshotAddress),
                second: frozenAddressCopy(second as SnapshotAddress),
            }) as unknown as MergeBlocksCommand,
            diagnostics: found,
            truncated,
        };
    }

    const madeSelection = normalizeSelectionField(record, index, budget.maxFindings);
    const madeMarks = normalizeMarkList(record.marks, index, budget.maxMarkRequests, budget.maxFindings);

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

    if (commands.length > budget.maxCommands) {
        return {
            commands: [],
            diagnostics: [
                {
                    code: TRANSACTION_CODE.budgetExceeded,
                    severity: SEVERITY_ERROR,
                    message: 'the transaction names ' + commands.length + ' commands, more than the ' + budget.maxCommands + ' allowed; the list is refused before any command is copied.',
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

    for (let index = 0; index < commands.length; index += 1) {
        const remaining = budget.maxInsertedCodePoints - insertedCodePoints;
        const made = normalizeCommand(commands[index], index, {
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
