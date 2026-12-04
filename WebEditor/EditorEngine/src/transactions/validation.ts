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

/** A record the vocabulary can be read from: a plain object, never an array or a class instance. */
function isPlainRecord(value: unknown): boolean {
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

/** A mark request proved against the canonical mark attributes, extension carriers excluded. */
function normalizeMarkRequest(record: unknown, index: number): { mark: MarkRequest | null; diagnostics: Finding[] } {
    const found: Finding[] = [];

    if (!isPlainRecord(record)) {
        found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark request must be a plain record of canonical mark attributes.'));

        return { mark: null, diagnostics: found };
    }

    const supplied = record as Record<string, unknown>;

    for (const key of Object.keys(supplied)) {
        if (MARK_COMMAND_KEYS.indexOf(key) < 0) {
            found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark vocabulary defines no attribute named ' + boundedKey(key) + '.'));
        }
    }

    if (found.length > 0) {
        return { mark: null, diagnostics: found };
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
        found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark request must name the canonical mark type it changes.'));

        return { mark: null, diagnostics: found };
    }

    for (const name of ['style', 'href', 'title', 'target', 'description']) {
        const field = supplied[name];

        if (field !== null && field !== undefined && typeof field !== 'string') {
            found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute ' + name + ' must be a string.'));
        }
    }

    if (double !== null && double !== undefined && typeof double !== 'boolean') {
        found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute double must be a boolean.'));
    }

    if (styleId !== null && styleId !== undefined && typeof styleId !== 'string') {
        found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute styleId must be a string or null.'));
    }

    if (value !== null && value !== undefined) {
        if (!isPlainRecord(value)) {
            found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'the mark attribute value must be a color record or null.'));
        } else {
            const color = value as Record<string, unknown>;

            if (color.kind !== 'auto' && color.kind !== 'hex' && color.kind !== 'theme') {
                found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a color must be auto, hex or theme.'));
            }

            if (typeof color.hex !== 'string' || typeof color.theme !== 'string' || typeof color.tint !== 'number') {
                found.push(commandFinding(index, TRANSACTION_CODE.markInvalid, 'a color record must carry hex, theme and tint.'));
            }
        }
    }

    if (found.length > 0) {
        return { mark: null, diagnostics: found };
    }

    return {
        mark: {
            type,
            style: typeof style === 'string' ? style : '',
            double: double === true,
            href: typeof href === 'string' ? href : '',
            title: typeof title === 'string' ? title : '',
            target: typeof target === 'string' ? target : '',
            value: value === null || value === undefined ? null : value as unknown as ColorValue,
            styleId: styleId === null || styleId === undefined ? null : styleId as unknown as string,
            description: typeof description === 'string' ? description : '',
        },
        diagnostics: found,
    };
}

/** The normalized marks a setMarks or clearMarks command carries, or the reasons it refused. */
function normalizeMarkList(marks: unknown, index: number): { marks: MarkRequest[]; diagnostics: Finding[] } {
    if (!Array.isArray(marks) || marks.length === 0) {
        return {
            marks: [],
            diagnostics: [commandFinding(index, TRANSACTION_CODE.markInvalid, 'a mark command must name at least one mark request; an empty mark list is refused rather than treated as a no-op.')],
        };
    }

    const marks_: MarkRequest[] = [];
    const found: Finding[] = [];

    for (let position = 0; position < marks.length; position += 1) {
        const made = normalizeMarkRequest(marks[position], index);

        if (made.diagnostics.length > 0) {
            found.push(...made.diagnostics);
        } else {
            marks_.push(made.mark as MarkRequest);
        }
    }

    return { marks: marks_, diagnostics: found };
}

/** A selection field proved and copied, or the reasons it refused. */
function normalizeSelectionField(record: Record<string, unknown>, index: number): { selection: DocumentSelection | null; diagnostics: Finding[] } {
    const supplied = record.selection;

    if (!isPlainRecord(supplied)) {
        return { selection: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.selectionInvalid, 'a selection-bearing command must carry a selection record of an anchor and a focus.')] };
    }

    const selection = supplied as Record<string, unknown>;
    const anchor = suppliedPosition(selection.anchor);
    const focus = suppliedPosition(selection.focus);
    const found: Finding[] = [];

    if (anchor === null) {
        found.push(commandFinding(index, TRANSACTION_CODE.selectionInvalid, 'the selection anchor must be a snapshot-qualified container, a code-point offset and a supported affinity.'));
    }

    if (focus === null) {
        found.push(commandFinding(index, TRANSACTION_CODE.selectionInvalid, 'the selection focus must be a snapshot-qualified container, a code-point offset and a supported affinity.'));
    }

    if (found.length > 0) {
        return { selection: null, diagnostics: found };
    }

    return { selection: frozenSelectionCopy({ anchor: anchor as DocumentPosition, focus: focus as DocumentPosition }), diagnostics: found };
}

/** One command proved and normalized into an engine-owned frozen record. */
function normalizeCommand(command: unknown, index: number): { command: TransactionCommand | null; diagnostics: Finding[] } {
    if (!isPlainRecord(command)) {
        return { command: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.commandInvalid, 'a command must be a plain record; a ' + (Array.isArray(command) ? 'array' : typeof command) + ' is refused rather than read.')] };
    }

    const record = command as Record<string, unknown>;
    const kind = record.kind;

    if (typeof kind !== 'string' || Object.keys(COMMAND_KIND).indexOf(kind) < 0) {
        return { command: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.commandKindUnknown, 'the command kind ' + boundedKey(String(kind)) + ' is outside the authorized command vocabulary.')] };
    }

    const allowed = COMMAND_KEYS[kind];
    const found: Finding[] = [];

    for (const key of Object.keys(record)) {
        if (allowed.indexOf(key) < 0) {
            found.push(commandFinding(index, TRANSACTION_CODE.commandInvalid, 'the command vocabulary defines no field named ' + boundedKey(key) + ' for ' + kind + '.'));
        }
    }

    if (found.length > 0) {
        return { command: null, diagnostics: found };
    }

    if (kind === COMMAND_KIND.insertText || kind === COMMAND_KIND.splitBlock) {
        const container = record.container;
        const offset = record.offset;
        const affinity = record.affinity;

        if (!isSnapshotAddress(container)) {
            found.push(commandFinding(index, TRANSACTION_CODE.addressInvalid, 'the command must name a snapshot-qualified structural address.'));
        }

        if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
            found.push(commandFinding(index, TRANSACTION_CODE.offsetInvalid, 'a logical offset must be a whole code-point offset of at least zero.'));
        }

        if (affinity !== POSITION_AFFINITY.upstream && affinity !== POSITION_AFFINITY.downstream) {
            found.push(commandFinding(index, TRANSACTION_CODE.affinityInvalid, 'affinity must be upstream or downstream.'));
        }

        if (kind === COMMAND_KIND.insertText) {
            const text = record.text;

            if (typeof text !== 'string') {
                found.push(commandFinding(index, TRANSACTION_CODE.textInvalid, 'inserted text must be a string.'));
            } else if (hasUnpairedSurrogate(text)) {
                found.push(commandFinding(index, TRANSACTION_CODE.textInvalid, 'inserted text carries an unpaired surrogate, which no canonical text field can hold.'));
            }

            if (found.length > 0) {
                return { command: null, diagnostics: found };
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
            };
        }

        const newId = record.newId;

        if (typeof newId !== 'string' || newId.length === 0) {
            found.push(commandFinding(index, TRANSACTION_CODE.identityInvalid, 'a split must supply the explicit new authored identity; the engine never invents one.'));
        }

        if (found.length > 0) {
            return { command: null, diagnostics: found };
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
        };
    }

    if (kind === COMMAND_KIND.deleteSelection || kind === COMMAND_KIND.replaceSelection) {
        const made = normalizeSelectionField(record, index);

        if (made.diagnostics.length > 0) {
            return { command: null, diagnostics: made.diagnostics };
        }

        if (kind === COMMAND_KIND.deleteSelection) {
            return { command: Object.freeze({ kind: COMMAND_KIND.deleteSelection, selection: made.selection }) as unknown as DeleteSelectionCommand, diagnostics: found };
        }

        const text = record.text;

        if (typeof text !== 'string') {
            return { command: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.textInvalid, 'replacement text must be a string; an empty replacement follows deletion semantics.')] };
        }

        if (hasUnpairedSurrogate(text)) {
            return { command: null, diagnostics: [commandFinding(index, TRANSACTION_CODE.textInvalid, 'replacement text carries an unpaired surrogate, which no canonical text field can hold.')] };
        }

        return {
            command: Object.freeze({
                kind: COMMAND_KIND.replaceSelection,
                selection: made.selection,
                text,
            }) as unknown as ReplaceSelectionCommand,
            diagnostics: found,
        };
    }

    if (kind === COMMAND_KIND.mergeBlocks) {
        const first = record.first;
        const second = record.second;

        if (!isSnapshotAddress(first) || !isSnapshotAddress(second)) {
            found.push(commandFinding(index, TRANSACTION_CODE.addressInvalid, 'a merge names two snapshot-qualified structural addresses.'));
        }

        if (found.length > 0) {
            return { command: null, diagnostics: found };
        }

        return {
            command: Object.freeze({
                kind: COMMAND_KIND.mergeBlocks,
                first: frozenAddressCopy(first as SnapshotAddress),
                second: frozenAddressCopy(second as SnapshotAddress),
            }) as unknown as MergeBlocksCommand,
            diagnostics: found,
        };
    }

    const madeSelection = normalizeSelectionField(record, index);
    const madeMarks = normalizeMarkList(record.marks, index);

    found.push(...madeSelection.diagnostics, ...madeMarks.diagnostics);

    if (found.length > 0) {
        return { command: null, diagnostics: found };
    }

    return {
        command: Object.freeze({
            kind: kind as string,
            selection: madeSelection.selection,
            marks: madeMarks.marks,
        }) as unknown as SetMarksCommand | ClearMarksCommand,
        diagnostics: found,
    };
}

export interface CommandNormalization {
    /** The engine-owned frozen commands, in the supplied order. */
    commands: TransactionCommand[];
    diagnostics: Finding[];
    truncated: boolean;
    /** True when the list itself is longer than the command budget, checked before normalization. */
    overBudget: boolean;
    /** How many code points the transaction would insert in total, counted before any copy exists. */
    insertedCodePoints: number;
}

/**
 * Prove a caller's command list. The list must be an array, its length is charged against the command
 * budget before any command copy is allocated, and only then is each command proved and copied. An
 * over-budget list therefore never allocates its normalized form (AD-12).
 */
export function normalizeCommands(commands: unknown, maxCommands: number): CommandNormalization {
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
        };
    }

    if (commands.length > maxCommands) {
        return {
            commands: [],
            diagnostics: [
                {
                    code: TRANSACTION_CODE.budgetExceeded,
                    severity: SEVERITY_ERROR,
                    message: 'the transaction names ' + commands.length + ' commands, more than the ' + maxCommands + ' allowed; the list is refused before any command is copied.',
                    path: null,
                },
            ],
            truncated: false,
            overBudget: true,
            insertedCodePoints: 0,
        };
    }

    const normalized: TransactionCommand[] = [];
    const found: Finding[] = [];
    let insertedCodePoints = 0;

    for (let index = 0; index < commands.length; index += 1) {
        const made = normalizeCommand(commands[index], index);

        if (made.diagnostics.length > 0) {
            found.push(...made.diagnostics);
        } else {
            normalized.push(made.command as TransactionCommand);
        }
    }

    for (const command of normalized) {
        if (command.kind === COMMAND_KIND.insertText || command.kind === COMMAND_KIND.replaceSelection) {
            const text = (command as InsertTextCommand | ReplaceSelectionCommand).text;

            insertedCodePoints += codePointLength(text);
        }
    }

    return { commands: normalized, diagnostics: found, truncated: false, overBudget: false, insertedCodePoints };
}
