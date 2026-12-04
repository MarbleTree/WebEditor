// WE-M1.4.1 (AD-01, AD-02, AD-12): transaction execution, the private working copy, and the
// resource budgets that bound it.
//
// A transaction is pure. It never edits the snapshot it is handed: a changed result would be produced
// by applying the commands to a private canonical working copy and handing that copy back through the
// accepted snapshot construction pipeline, so every published result is a fully validated document and
// no intermediate state can ever be observed. A failed command aborts the whole transaction, and nothing
// about the attempt escapes it: no partial snapshot, no partial mapping, no working copy.
//
// The order below is the contract, and each step is placed deliberately:
//
//   1. snapshot ownership          - nothing is read from an unproven snapshot
//   2. option proof                - a malformed record cannot widen or default a budget
//   3. budget resolution           - the node budgets inherit the snapshot's own allowance
//   4. command-list proof + charge - an over-budget list refuses before any command is copied
//   5. command normalization       - the engine owns frozen copies, the caller's records stay untouched
//   6. semantic validation         - every address is proved against the ORIGIN snapshot, so a command
//                                    can never be reinterpreted as a working-copy address
//   7. working-copy budget         - charged before the copy is allocated
//   8. working-copy acquisition    - bounded by the resolved node allowance
//   9. execution + final validation, then snapshot construction and mapping publication
//
// WE-M1.4.1 authorizes steps 1-8 and the identity mapping. The mutation primitives that would fill step
// 9 are WE-M1.4.2-WE-M1.4.5, so a validated non-empty command list refuses with a typed outcome rather
// than publishing an unexecuted result. An empty command list is a committed no-change outcome, which is
// fully specified here and never manufactures a new snapshot.
//
// Nothing in this layer touches the DOM, browser input, rendering or Blazor (AD-02 architectural
// constraint), and no transaction or mapping state is ever serialized into DJSON.

import { Snapshot, isOwnedSnapshot } from '../snapshot/snapshot';
import { loadDocument, LoadOptions, LoadResult } from '../api';
import { ModelLimitOverrides, WireLimitOverrides } from '../validation/limits';
import { Finding } from '../validation/diagnostics';
import { LOOKUP_STATUS } from '../identity/types';
import { SnapshotAddress, structuralPathsEqual } from '../traversal/types';
import { DocumentPosition, DocumentSelection, SELECTION_STATUS } from '../selection/types';
import { frozenPosition, resolvePosition } from '../selection/position';
import { createSelection } from '../selection/selection';
import {
    COMMAND_KIND,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionCommand,
    TransactionOptions,
    TransactionResult,
    ClearMarksCommand,
    InsertTextCommand,
    MergeBlocksCommand,
    ReplaceSelectionCommand,
    SetMarksCommand,
    SplitBlockCommand,
    DeleteSelectionCommand,
    refusalFinding,
} from './types';
import { TransactionLimits, transactionLimitsOf, rejectInvalidTransactionSettings } from './limits';
import { CommandNormalization, normalizeCommands } from './validation';
import { createIdentityMapping } from './mapping';

/** One refusal, so every exit of the entry point carries the reason it stopped. */
function refuse(status: string, code: string, message: string, diagnostics: Finding[] = []): TransactionResult {
    return {
        status,
        snapshot: null,
        mapping: null,
        commandsApplied: 0,
        diagnostics: diagnostics.length > 0 ? diagnostics : [refusalFinding(code, message)],
        truncated: false,
    };
}

/**
 * A selection-contract status becomes the transaction status that names the same fault. `mismatch` is
 * the existing snapshot-mismatch status and is kept verbatim, so a command that names another snapshot's
 * container refuses exactly as the rest of the engine does.
 */
function statusForSelectionFault(status: string): string {
    if (status === SELECTION_STATUS.mismatch) {
        return TRANSACTION_STATUS.mismatch;
    }

    if (status === SELECTION_STATUS.refused || status === SELECTION_STATUS.notFound || status === SELECTION_STATUS.boundary) {
        return TRANSACTION_STATUS.refused;
    }

    return TRANSACTION_STATUS.invalid;
}

/** A lookup status becomes the transaction status that names the same fault. */
function statusForLookupFault(status: string): string {
    if (status === LOOKUP_STATUS.mismatch) {
        return TRANSACTION_STATUS.mismatch;
    }

    if (status === LOOKUP_STATUS.notFound || status === LOOKUP_STATUS.refused) {
        return TRANSACTION_STATUS.refused;
    }

    return TRANSACTION_STATUS.invalid;
}

/**
 * Prove one normalized command against the ORIGIN snapshot. Addresses are never resolved against a
 * working copy (AD-02): a command's coordinates mean a place in the snapshot the caller was given, and
 * a command that cannot be satisfied there refuses before anything runs.
 */
function validateCommand(snapshot: Snapshot, command: TransactionCommand): { ok: boolean; status: string; diagnostics: Finding[] } {
    if (command.kind === COMMAND_KIND.insertText || command.kind === COMMAND_KIND.splitBlock) {
        const insert = command as InsertTextCommand | SplitBlockCommand;
        const position = frozenPosition(insert.container, insert.offset, insert.affinity);
        const read = resolvePosition(snapshot, position);

        if (read.status !== SELECTION_STATUS.ok) {
            return { ok: false, status: statusForSelectionFault(read.status), diagnostics: read.diagnostics };
        }

        return { ok: true, status: '', diagnostics: [] };
    }

    if (command.kind === COMMAND_KIND.mergeBlocks) {
        const merge = command as MergeBlocksCommand;
        const first = snapshot.resolveAddressQuery(merge.first, null);
        const second = snapshot.resolveAddressQuery(merge.second, null);

        for (const lookup of [first, second]) {
            if (lookup.status !== LOOKUP_STATUS.found) {
                return { ok: false, status: statusForLookupFault(lookup.status), diagnostics: [] };
            }
        }

        if (!structuralPathsEqual(merge.first.path, merge.second.path)) {
            // Adjacency and shared parent are checked by the merge primitive itself; here the command
            // only has to name two locations that exist.
            return { ok: true, status: '', diagnostics: [] };
        }

        return {
            ok: false,
            status: TRANSACTION_STATUS.refused,
            diagnostics: [refusalFinding(TRANSACTION_CODE.selectionInvalid, 'a merge names two different paragraphs; merging a paragraph with itself is refused rather than treated as a no-op.')],
        };
    }

    const selectionBearing = command as DeleteSelectionCommand | ReplaceSelectionCommand | SetMarksCommand | ClearMarksCommand;
    const made = createSelection(snapshot, selectionBearing.selection.anchor, selectionBearing.selection.focus);

    if (made.status !== SELECTION_STATUS.ok) {
        return { ok: false, status: statusForSelectionFault(made.status), diagnostics: made.diagnostics };
    }

    // AD-02 initial scope: text, replacement and mark commands act inside one supported text-bearing
    // container. A cross-container selection is inspected, never mutated, and refuses with a typed
    // outcome rather than being split into per-container edits.
    const anchor = selectionBearing.selection.anchor as DocumentPosition;
    const focus = selectionBearing.selection.focus as DocumentPosition;

    if (!structuralPathsEqual(anchor.container.path, focus.container.path)) {
        return {
            ok: false,
            status: TRANSACTION_STATUS.refused,
            diagnostics: [refusalFinding(TRANSACTION_CODE.crossContainerUnsupported, 'the selection spans more than one container; cross-container editing is outside this milestone, so the command is refused rather than divided into per-container edits.')],
        };
    }

    // AD-08: a collapsed selection is not a formatting target in this milestone, and a mark command is
    // never persistent typing state.
    if (command.kind === COMMAND_KIND.setMarks || command.kind === COMMAND_KIND.clearMarks) {
        if (made.collapsed) {
            return {
                ok: false,
                status: TRANSACTION_STATUS.refused,
                diagnostics: [refusalFinding(TRANSACTION_CODE.selectionInvalid, 'a collapsed selection is not a mark target; pending typing marks belong to input integration, so the command is refused rather than remembered.')],
            };
        }
    }

    return { ok: true, status: '', diagnostics: [] };
}

/**
 * The private canonical working copy. The only authorized route to one is the accepted pipeline: print
 * the snapshot's own canonical text and read it back through the accepted reader with the resolved node
 * allowance, which keeps the snapshot layer's read-only query surface intact and bounds the copy. The
 * copy is module-private and never handed to a caller, so no unvalidated model can escape.
 */
function acquireWorkingCopy(snapshot: Snapshot, limits: TransactionLimits, wire: WireLimitOverrides | null): { ok: boolean; nodes: number; diagnostics: Finding[] } {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        return { ok: false, nodes: 0, diagnostics: printed.diagnostics };
    }

    const options: LoadOptions = {
        wire,
        model: { maxNodes: limits.maxWorkingCopyNodes } as ModelLimitOverrides,
    };
    const loaded: LoadResult = loadDocument(printed.text, options);

    if (!loaded.accepted) {
        return { ok: false, nodes: loaded.nodeCount, diagnostics: loaded.diagnostics };
    }

    return { ok: true, nodes: loaded.nodeCount, diagnostics: [] };
}

export function applyTransaction(snapshot: unknown, commands: unknown, options: unknown): TransactionResult {
    // 1. Ownership. An unproven snapshot is refused before a single field is read out of it.
    if (!isOwnedSnapshot(snapshot)) {
        return refuse(TRANSACTION_STATUS.invalid, TRANSACTION_CODE.unowned, 'the snapshot was not published by the snapshot layer, so its content and limits are unverified; the transaction is refused rather than run against it.');
    }

    const origin = snapshot as Snapshot;

    // 2. Option proof, before any allowance is read out of the record (CP-04).
    const settingsFaults = rejectInvalidTransactionSettings(options);

    if (settingsFaults.length > 0) {
        return refuse(TRANSACTION_STATUS.invalid, TRANSACTION_CODE.settingsInvalid, 'the transaction settings were refused.', settingsFaults);
    }

    const optionRecord = options as TransactionOptions | null;
    const limitOverrides = optionRecord === null || optionRecord === undefined ? null : optionRecord.limits;
    const wire = optionRecord === null || optionRecord === undefined ? null : optionRecord.wire;

    // 3. Budgets. The node allowances inherit the snapshot's own allowance, so a transaction can be told
    // to work in a smaller space than its snapshot but never a wider one.
    const limits: TransactionLimits = transactionLimitsOf(limitOverrides, origin.limits.maxNodes);

    // 4-5. The command list is proved and charged before any command copy exists (AD-12).
    const normalized = normalizeCommands(commands, limits.maxCommands);

    if (normalized.overBudget) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the command list is longer than the command budget; it is refused before any command is copied.', normalized.diagnostics);
    }

    if (normalized.diagnostics.length > 0) {
        return refuse(TRANSACTION_STATUS.invalid, TRANSACTION_CODE.commandInvalid, 'a command record is outside the authorized command vocabulary; the whole transaction is refused rather than partially run.', normalized.diagnostics);
    }

    if (normalized.insertedCodePoints > limits.maxInsertedCodePoints) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the transaction would insert ' + normalized.insertedCodePoints + ' code points, more than the ' + limits.maxInsertedCodePoints + ' allowed; the refusal happens before any working copy exists.');
    }

    // 6. Semantic validation against the origin snapshot, in supplied order.
    for (const command of normalized.commands) {
        const checked = validateCommand(origin, command);

        if (!checked.ok) {
            return refuse(checked.status, '', 'a command target does not satisfy its preconditions in the origin snapshot.', checked.diagnostics);
        }
    }

    // 7. The working-copy budget is charged before the copy is allocated. The copy holds every
    // structural node plus the document node itself, so a copy that cannot even hold the origin
    // content is refused without serialising or re-reading anything.
    const originNodes = origin.structuralNodeCount() + 1;

    if (originNodes > limits.maxWorkingCopyNodes) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the document holds ' + originNodes + ' nodes, more than the ' + limits.maxWorkingCopyNodes + ' the transaction may copy; the refusal happens before any copy is allocated.');
    }

    // 8. An empty command list is a committed no-change: the origin snapshot's own identity is handed back
    // with an identity mapping, and no snapshot is manufactured because a transaction was requested.
    if (normalized.commands.length === 0) {
        return {
            status: TRANSACTION_STATUS.noChange,
            snapshot: origin,
            mapping: createIdentityMapping(origin),
            commandsApplied: 0,
            diagnostics: [],
            truncated: false,
        };
    }

    const copy = acquireWorkingCopy(origin, limits, wire);

    if (!copy.ok) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the private working copy could not be built within the resolved allowances; nothing about the attempt escapes the transaction.', copy.diagnostics);
    }

    // 9. WE-M1.4.1 authorizes the contracts, budgets and identity mapping; the mutation primitives that
    // would execute the validated commands over the working copy arrive in WE-M1.4.2-WE-M1.4.5. Until
    // they exist, no result and no mapping are published: a transaction that did not run cannot answer
    // with the snapshot it was given, because that would read as a no-change.
    return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.primitiveUnavailable, 'the command vocabulary is validated, but the mutation primitives that would execute it are WE-M1.4.2-WE-M1.4.5; no result snapshot and no mapping are published, and the working copy is discarded.');
}
