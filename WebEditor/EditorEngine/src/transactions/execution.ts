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
//  3b. inherited constraints       - the snapshot's own effective model and wire limit families, read
//                                    through the engine-owned snapshot accessor (WE-M1.4.2-R1 CP03)
//   4. command-list proof + charge - an over-budget list refuses before any command is copied
//   5. command normalization       - the engine owns frozen copies, the caller's records stay untouched
//   6. semantic validation         - every address is proved against the ORIGIN snapshot, so a command
//                                    can never be reinterpreted as a working-copy address
//   7. empty-transaction outcome   - a committed no-change, decided before the working-copy budget
//   8. working-copy budget         - charged before the copy is allocated
//   9. working-copy acquisition    - bounded by the resolved node allowance
//  10. execution + final validation, then snapshot construction and mapping publication
//
// WE-M1.4.2 fills step 10 for the three authorized text commands - `insertText`, `deleteSelection`
// and `replaceSelection` - over one supported text-bearing container. WE-M1.4.3 fills it for the two
// structural commands, and WE-M1.4.4 for the two mark commands, `setMarks` and `clearMarks`. A single
// command whose kind is outside that set (a range-formatting or pending-typing command) and any multi-command
// list still refuse with a typed outcome rather than running a supported prefix: atomic multi-command
// execution is WE-M1.4.5. An empty command list is a committed no-change outcome, which is fully specified
// here and never manufactures a new snapshot.
//
// Nothing in this layer touches the DOM, browser input, rendering or Blazor (AD-02 architectural
// constraint), and no transaction or mapping state is ever serialized into DJSON.
//
// The eight transaction allowances, with unit, default, maximum, where they are enforced, whether they
// are enforced today, and the checkpoint that owns the ones that are not:
//
//   maxCommands           unit: command records
//                         default 256, maximum 4096
//                         enforced in normalizeCommands, on the list length before any command copy
//                         status: enforced now
//
//   maxInsertedCodePoints unit: Unicode code points the transaction would insert
//                         default 65536, maximum 1048576
//                         enforced in normalizeCommands while the list walks, and the count stops as
//                         soon as the allowance is passed, so an over-budget insertion never scans
//                         its whole input
//                         status: enforced now
//
//   maxWorkingCopyNodes   unit: model nodes the private working copy may hold
//                         default: the snapshot's own allowance; a caller may narrow it, never widen
//                         it past the snapshot allowance; ceiling 100000000
//                         enforced twice - the applyTransaction preflight charges workingCopyNodeBound
//                         before any copy exists, and the accepted reader charges its own node
//                         allowance while acquiring the copy
//                         status: enforced now
//
//   maxResultNodes        unit: model nodes the result snapshot may hold
//                         default and ceiling as for maxWorkingCopyNodes
//                         enforced in the snapshot publication path
//                         status: deferred - WE-M1.4.2-WE-M1.4.5, because no result snapshot is
//                         published before the mutation primitives exist
//
//   maxStructuralChanges  unit: structural nodes the transaction may change
//                         default 1024, maximum 65536
//                         enforced in the mutation primitives
//                         status: enforced now - the text primitives charge 1 per rewritten text-bearing
//                         container, and WE-M1.4.3's structural primitives charge 3 per executed command
//
//   maxAffectedOccurrences unit: occurrences the transaction may touch
//                         default 1024, maximum 65536
//                         enforced in the mutation primitives
//                         status: enforced now - WE-M1.4.2 charges the affected window and the created
//                         runs, WE-M1.4.3 charges the partitioned paragraph and the re-hosted collection
//
//   maxMappingSteps       unit: mapping steps published
//                         default 1024, maximum 65536
//                         enforced in publishMapping, which refuses an over-budget step list
//                         status: enforced now (the identity mapping is one step)
//
//   maxAddressCorrections unit: address corrections published
//                         default 1024, maximum 65536
//                         enforced in publishMapping, which refuses an over-budget correction list, and
//                         prefighted in WE-M1.4.3's structural primitive, which counts the affected
//                         enumeration before a single correction record is allocated
//                         status: enforced now
//
// The diagnostics run is bounded too: maxDiagnostics defaults to 1024, is capped at 1024, and every
// refusal emits at most that many findings with `truncated` set when findings had to be dropped.

import { Snapshot, createSnapshot, isOwnedSnapshot, effectiveConstraintsOf } from '../snapshot/snapshot';
import { SnapshotOptions } from '../snapshot/types';
import { SHAPE_LIMIT_CODE } from '../validation/model-shape';
import { loadDocument, LoadOptions, LoadResult } from '../api';
import { ModelLimits, ModelLimitOverrides, WireLimits, WireLimitOverrides, MAX_DIAGNOSTICS_CEILING } from '../validation/limits';
import { Finding } from '../validation/diagnostics';
import { LOOKUP_STATUS } from '../identity/types';
import { SnapshotAddress, structuralPathsEqual, StructuralPath } from '../traversal/types';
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
import { TransactionLimits, TransactionSettings, transactionLimitsOf, normalizeTransactionSettings, MAX_MARK_REQUESTS_CEILING } from './limits';
import { CommandBudget, CommandNormalization, normalizeCommands } from './validation';
import { createIdentityMapping, publishMapping } from './mapping';
import { applyTextMutationCommand, isLogicallyEmptyTextEdit } from './textMutation';
import { applyStructuralMutationCommand, StructuralMutationOutcome } from './structuralMutation';
import { applyMarkMutationCommand } from './markMutation';
import { DocumentModel } from '../model/kinds';
import { AddressCorrection, MappingStepRecord } from './types';
import { frozenSnapshotAddress } from '../traversal/types';

/**
 * One refusal, so every exit of the entry point carries the reason it stopped. The run of findings
 * is bounded by the resolved `maxDiagnostics` allowance, and `truncated` says when findings had to
 * be dropped - either because a producer already dropped them while walking a malformed command, or
 * because this boundary sliced the run down to the allowance (M14.1-F05).
 */
function refuse(status: string, code: string, message: string, diagnostics: Finding[] = [], maxDiagnostics: number = MAX_DIAGNOSTICS_CEILING, producerTruncated: boolean = false): TransactionResult {
    const kept = diagnostics.length > maxDiagnostics ? diagnostics.slice(0, maxDiagnostics) : diagnostics;

    return {
        status,
        snapshot: null,
        mapping: null,
        commandsApplied: 0,
        diagnostics: kept.length > 0 ? kept : [refusalFinding(code, message)],
        truncated: producerTruncated || diagnostics.length > maxDiagnostics,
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
 * The node bound the working-copy preflight charges (M14.1-F05).
 *
 * This is NOT the canonical model-node count the accepted reader charges, and the difference is
 * documented rather than claimed away. The snapshot's own `structuralNodeCount()` comes from the
 * structural walk, which visits every occurrence kind the traversal can name: document, section,
 * block, inline, mark, list-item, table-row, table-column and table-cell. The reader's allowance
 * charges the document node, one node per section, and one node per structural walk entry whose kind
 * is block, list-item, table-row or table-cell - it charges neither inline runs nor marks. A
 * one-section document holding two paragraphs therefore accounts to 3 canonical model nodes while
 * this bound reports 6, so `structuralNodeCount() + 1` is always at or above the canonical count.
 *
 * The preflight is therefore a conservative upper bound: it never under-charges, so a transaction it
 * refuses is one that genuinely could not afford its copy, but a transaction whose allowance sits
 * between the canonical count and this bound is refused earlier than the reader would have refused
 * it. Computing the exact canonical count would mean printing and re-reading the document, which is
 * the very cost this preflight exists to avoid paying (TD-42), so the bound is retained and the gap
 * is recorded as technical debt rather than closed by a print.
 */
function workingCopyNodeBound(snapshot: Snapshot): number {
    return snapshot.structuralNodeCount() + 1;
}

/**
 * WE-M1.4.2-R1 (CP03): one inherited allowance narrowed by a transaction option. A supplied allowance may
 * tighten the inherited one, never widen it, so a transaction cannot silently relax a constraint the origin
 * snapshot satisfied.
 */
function narrowedAllowance(inherited: number, supplied: number | null | undefined): number {
    if (supplied === null || supplied === undefined) {
        return inherited;
    }

    return supplied < inherited ? supplied : inherited;
}

/**
 * WE-M1.4.2-R1 (CP03): the model allowances the private working copy is read under. Every member is the
 * origin snapshot's own effective allowance, and only the node allowance is narrowed by the transaction's
 * working-copy budget. Nothing is reconstructed from the published combined `depthBound`, and the text-run,
 * inline-extension and resource-inline allowances are inherited exactly rather than left at the global
 * defaults (TD-49).
 */
function workingCopyModelLimitsOf(inherited: ModelLimits, limits: TransactionLimits): ModelLimitOverrides {
    return {
        maxBlockDepth: inherited.maxBlockDepth,
        maxListDepth: inherited.maxListDepth,
        maxTableDepth: inherited.maxTableDepth,
        maxNodes: narrowedAllowance(inherited.maxNodes, limits.maxWorkingCopyNodes),
        maxTextRunCodePoints: inherited.maxTextRunCodePoints,
        maxInlineExtensionBytes: inherited.maxInlineExtensionBytes,
        maxResourceInlineBytes: inherited.maxResourceInlineBytes,
    } as ModelLimitOverrides;
}

/**
 * WE-M1.4.2-R1 (CP03): the model allowances the result snapshot is built under, the same effective records
 * the origin was built under with only the node allowance narrowed by the result budget. WE-M1.4.3-R1 (CP03)
 * returns the complete resolved record rather than a partial override, because the structural primitive has to
 * predict result-node growth in exactly the domain this record feeds to the canonical gate.
 */
function resultModelLimitsOf(inherited: ModelLimits, limits: TransactionLimits): ModelLimits {
    return {
        maxBlockDepth: inherited.maxBlockDepth,
        maxListDepth: inherited.maxListDepth,
        maxTableDepth: inherited.maxTableDepth,
        maxNodes: narrowedAllowance(inherited.maxNodes, limits.maxResultNodes),
        maxTextRunCodePoints: inherited.maxTextRunCodePoints,
        maxInlineExtensionBytes: inherited.maxInlineExtensionBytes,
        maxResourceInlineBytes: inherited.maxResourceInlineBytes,
    };
}

/**
 * WE-M1.4.2-R1 (CP03): the wire allowances the working-copy read and the result publication run under. The
 * origin snapshot's own effective wire limits are the base and a caller's `settings.wire` may only narrow
 * them, so a transaction cannot widen a serialization or diagnostic bound the origin satisfied.
 */
function inheritedWireLimits(inherited: WireLimits, overrides: WireLimitOverrides | null): WireLimitOverrides {
    if (overrides === null) {
        return {
            maxEncodedBytes: inherited.maxEncodedBytes,
            maxNestingDepth: inherited.maxNestingDepth,
            maxDiagnostics: inherited.maxDiagnostics,
        } as WireLimitOverrides;
    }

    return {
        maxEncodedBytes: narrowedAllowance(inherited.maxEncodedBytes, overrides.maxEncodedBytes),
        maxNestingDepth: narrowedAllowance(inherited.maxNestingDepth, overrides.maxNestingDepth),
        maxDiagnostics: narrowedAllowance(inherited.maxDiagnostics, overrides.maxDiagnostics),
    } as WireLimitOverrides;
}

/**
 * The private canonical working copy. The only authorized route to one is the accepted pipeline: print
 * the snapshot's own canonical text and read it back through the accepted reader with the resolved
 * allowances, which keeps the snapshot layer's read-only query surface intact and bounds the copy. The
 * copy is module-private and never handed to a caller, so no unvalidated model can escape.
 */
function acquireWorkingCopy(snapshot: Snapshot, modelOverrides: ModelLimitOverrides, wire: WireLimitOverrides | null): { ok: boolean; model: DocumentModel | null; nodes: number; diagnostics: Finding[] } {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        return { ok: false, model: null, nodes: 0, diagnostics: printed.diagnostics };
    }

    const options: LoadOptions = {
        wire,
        model: modelOverrides,
    };
    const loaded: LoadResult = loadDocument(printed.text, options);

    if (!loaded.accepted) {
        return { ok: false, model: null, nodes: loaded.nodeCount, diagnostics: loaded.diagnostics };
    }

    return { ok: true, model: loaded.document, nodes: loaded.nodeCount, diagnostics: [] };
}

export function applyTransaction(snapshot: unknown, commands: unknown, options: unknown): TransactionResult {
    // 1. Ownership. An unproven snapshot is refused before a single field is read out of it.
    if (!isOwnedSnapshot(snapshot)) {
        return refuse(TRANSACTION_STATUS.invalid, TRANSACTION_CODE.unowned, 'the snapshot was not published by the snapshot layer, so its content and limits are unverified; the transaction is refused rather than run against it.');
    }

    const origin = snapshot as Snapshot;

    // 2. Option proof and normalization. The caller's record is proved, then the accepted values are
    // copied into engine-owned records; nothing below reads the caller's record again (M14.1-F02).
    const normalizedSettings = normalizeTransactionSettings(options);

    if (normalizedSettings.diagnostics.length > 0) {
        return refuse(TRANSACTION_STATUS.invalid, TRANSACTION_CODE.settingsInvalid, 'the transaction settings were refused.', normalizedSettings.diagnostics);
    }

    const settings = normalizedSettings.settings as TransactionSettings;
    const maxFindings = settings.maxDiagnostics === null ? MAX_DIAGNOSTICS_CEILING : settings.maxDiagnostics;

    // 3. Budgets. The node allowances inherit the snapshot's own allowance, so a transaction can be told
    // to work in a smaller space than its snapshot but never a wider one.
    const limits: TransactionLimits = transactionLimitsOf(settings.limits, origin.limits.maxNodes);

    // 3b. WE-M1.4.2-R1 (CP03): the origin snapshot's own effective constraint records. They are read through
    // the engine-owned snapshot accessor, which proves ownership before a single allowance is read, because
    // the published summary reports the depth family only as the combined `depthBound` - a sum that is not
    // an invertible representation of the individual allowances. Ownership was already proved at step 1, so
    // a null answer here means the instance carries no verifiable constraints at all and nothing runs.
    const inheritedConstraints = effectiveConstraintsOf(origin);

    if (inheritedConstraints === null) {
        return refuse(TRANSACTION_STATUS.invalid, TRANSACTION_CODE.unowned, 'the snapshot was not published by the snapshot layer, so its effective constraints are unverified; the transaction is refused rather than run against it.');
    }

    // 3c. WE-M1.4.3-CP0 (C01): the diagnostic allowance the result snapshot is built under. The accepted
    // validation path truncates its findings at this allowance and refuses a truncated validation, so the
    // allowance is what decides whether a changed document's tolerated diagnostics still fit. It is the
    // origin snapshot's own effective allowance narrowed - never widened - by a transaction option, so a
    // command cannot ask the canonical path to carry more findings than the snapshot it started from was
    // willing to carry, and successive transactions cannot drift apart. The caller-facing reporting cap
    // below is a separate concern: it bounds how many refusal findings a transaction hands back rather
    // than what a published snapshot may contain, and WE-M1.4.1-F05 pins its default at the ceiling.
    const resultMaxDiagnostics = narrowedAllowance(inheritedConstraints.maxDiagnostics, settings.maxDiagnostics);

    const inheritedModel = inheritedConstraints.model;
    const wire = inheritedWireLimits(inheritedConstraints.wire, settings.wire);

    // 4-5. The command list is proved and charged before any command copy exists (AD-12).
    const normalized = normalizeCommands(commands, {
        maxCommands: limits.maxCommands,
        maxInsertedCodePoints: limits.maxInsertedCodePoints,
        insertedCodePointsRemaining: limits.maxInsertedCodePoints,
        maxMarkRequests: MAX_MARK_REQUESTS_CEILING,
        maxFindings,
    });

    if (normalized.overBudget) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the command list is longer than the command budget; it is refused before any command is copied.', normalized.diagnostics, maxFindings);
    }

    if (normalized.diagnostics.length > 0) {
        return refuse(TRANSACTION_STATUS.invalid, TRANSACTION_CODE.commandInvalid, 'a command record is outside the authorized command vocabulary; the whole transaction is refused rather than partially run.', normalized.diagnostics, maxFindings, normalized.truncated);
    }

    // The inserted-text allowance is charged while the list walks, and the walk stops as soon as the
    // allowance is passed, so an over-budget insertion never scans its whole input (M14.1-F05).
    if (normalized.insertedCodePointsOverBudget) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the transaction would insert more code points than the inserted-text allowance permits; the refusal happens before any working copy exists.', normalized.diagnostics, maxFindings);
    }

    // 6. Semantic validation against the origin snapshot, in supplied order.
    for (const command of normalized.commands) {
        const checked = validateCommand(origin, command);

        if (!checked.ok) {
            return refuse(checked.status, '', 'a command target does not satisfy its preconditions in the origin snapshot.', checked.diagnostics, maxFindings);
        }
    }

    // 7. An empty command list is a committed no-change, decided BEFORE the working-copy budget.
    // Ownership, settings proof and command-list proof have all run by this point, and an empty
    // transaction copies nothing, so it must not be refused for a budget too small to duplicate the
    // origin document (M14.1-F06).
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

    // 7b. A single supported text command that is provably a logical no-change is decided here, BEFORE the
    // working-copy budget and before any copy is allocated (M14.2-F03). Ownership, settings proof, command-list
    // proof and every semantic precondition in the origin snapshot have all run by this point, and the command
    // shape itself proves the edit cannot alter canonical content: an empty insertion sitting on a caret, a
    // collapsed deletion, or a collapsed replacement whose text is empty. Deciding here means no working copy
    // is acquired, no text run is reconstructed or normalised, and the original snapshot identity is preserved
    // exactly. commandsApplied counts commands that actually changed the document, so it stays 0.
    if (normalized.commands.length === 1 && isLogicallyEmptyTextEdit(origin, normalized.commands[0])) {
        return {
            status: TRANSACTION_STATUS.noChange,
            snapshot: origin,
            mapping: createIdentityMapping(origin),
            commandsApplied: 0,
            diagnostics: [],
            truncated: false,
        };
    }

    // 8. The working-copy budget is charged before the copy is allocated. The bound is the conservative
    // preflight bound documented at workingCopyNodeBound, so a copy that cannot even hold the origin
    // content is refused without serialising or re-reading anything.
    const originNodes = workingCopyNodeBound(origin);

    if (originNodes > limits.maxWorkingCopyNodes) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the origin snapshot accounts to at least ' + originNodes + ' structural nodes, more than the ' + limits.maxWorkingCopyNodes + ' the transaction may copy; the refusal happens before any copy is allocated.', [], maxFindings);
    }

    const copy = acquireWorkingCopy(origin, workingCopyModelLimitsOf(inheritedModel, limits), wire);

    if (!copy.ok) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the private working copy could not be built within the resolved allowances; nothing about the attempt escapes the transaction.', copy.diagnostics, maxFindings);
    }

    if (copy.model === null) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the accepted reader reported acceptance without a model, so there is no working copy to execute against.');
    }

    // 9. WE-M1.4.1 authorizes the contracts, budgets and identity mapping; WE-M1.4.2 fills step 10 for
    // the three authorized text commands and WE-M1.4.3 adds the two authorized structural commands,
    // `splitBlock` and `mergeBlocks`. Everything else still refuses with a typed outcome.
    //
    // 10a. Atomicity. Multi-command execution is atomic only from WE-M1.4.5, so a list holding more than
    // one command refuses as a whole and no supported prefix of it is ever executed.
    if (normalized.commands.length > 1) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.primitiveUnavailable, 'atomic multi-command execution belongs to WE-M1.4.5; this checkpoint executes one supported text command and refuses any command list holding more than one command, so no supported prefix can run on its own.');
    }

    const command = normalized.commands[0];

    const structural = command.kind === COMMAND_KIND.splitBlock || command.kind === COMMAND_KIND.mergeBlocks;
    const mark = command.kind === COMMAND_KIND.setMarks || command.kind === COMMAND_KIND.clearMarks;

    if (!structural && !mark && command.kind !== COMMAND_KIND.insertText && command.kind !== COMMAND_KIND.deleteSelection && command.kind !== COMMAND_KIND.replaceSelection) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.primitiveUnavailable, 'the mutation primitive that would execute this command belongs to a later WE-M1.4 checkpoint.');
    }

    // 10b. Planning and execution over the private working copy. Both primitives charge the affected-occurrence
    // and structural-change allowances from their plan before any result structure is allocated, and the
    // structural primitive additionally counts the affected structural-address enumeration before any
    // correction record exists, so a predictable over-budget mutation refuses without paying for the
    // oversized result. A precondition fault carries the typed status the selection contract already uses,
    // so the refusal keeps that status.
    // WE-M1.4.3-R1 (CP03): the result model allowances are resolved here rather than at publication, because
    // the structural primitive predicts result-node growth through the same accounting the canonical gate at
    // step 10e enforces. One resolved record serves both, so the two cannot drift apart.
    const resultModelLimits: ModelLimits = resultModelLimitsOf(inheritedModel, limits);
    let changed = false;
    let textStep: MappingStepRecord | null = null;
    let markStep: MappingStepRecord | null = null;
    let structuralOutcome: StructuralMutationOutcome | null = null;

    if (structural) {
        const outcome = applyStructuralMutationCommand(copy.model as DocumentModel, origin, command, limits, resultModelLimits);

        if (!outcome.ok) {
            return refuse(outcome.status, outcome.code, outcome.diagnostics[0].message, outcome.diagnostics, maxFindings);
        }

        changed = outcome.changed;
        structuralOutcome = outcome;
    } else if (mark) {
        const outcome = applyMarkMutationCommand(copy.model as DocumentModel, origin, command, limits, resultModelLimits);

        if (!outcome.ok) {
            return refuse(outcome.status, outcome.code, outcome.diagnostics[0].message, outcome.diagnostics, maxFindings);
        }

        changed = outcome.changed;
        markStep = outcome.step;
    } else {
        const mutation = applyTextMutationCommand(copy.model as DocumentModel, origin, command, limits);

        if (!mutation.ok) {
            return refuse(mutation.status, mutation.code, mutation.diagnostics[0].message, mutation.diagnostics, maxFindings);
        }

        changed = mutation.changed;
        textStep = mutation.step;
    }

    // 10c. A command that produces no canonical change keeps the origin snapshot identity and publishes
    // the identity mapping. commandsApplied counts commands that actually changed the document, so an
    // empty insertion, a collapsed selection and a replacement that rewrites identical text all report 0.
    // A structural command always changes the document, so it never takes this exit.
    if (!changed) {
        return {
            status: TRANSACTION_STATUS.noChange,
            snapshot: origin,
            mapping: createIdentityMapping(origin),
            commandsApplied: 0,
            diagnostics: [],
            truncated: false,
        };
    }

    // 10d. Mapping allowance. One executed text command publishes exactly one step, so the allowance is
    // charged here before the step reaches the publisher. A text command never corrects an address, so
    // maxAddressCorrections is charged zero and needs no check.
    if (1 > limits.maxMappingSteps) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the executed mutation would publish one mapping step, more than the resolved mapping-step allowance permits; no snapshot and no mapping are published.');
    }

    // 10e. Final canonical validation and result snapshot construction, both through the accepted path.
    // The result-node allowance is handed to the canonical walk bound, so an over-budget result refuses
    // rather than publishing an oversized snapshot. The revision follows the accepted option semantics:
    // an explicit setting wins, otherwise the origin revision is retained.
    // WE-M1.4.2-R1 (CP03): the model allowances the result snapshot is built under are the origin's own
    // effective records, narrowed only where a transaction allowance says so. Nothing is reconstructed from
    // the published combined `depthBound`, so an origin built with a non-default distribution of the depth
    // family, a custom text-run allowance, or a custom inline-extension or resource-inline payload allowance
    // propagates those constraints to the result exactly. A transaction allowance can tighten an inherited
    // allowance but never widen it, so a mutation cannot silently relax a constraint the origin satisfied
    // (TD-49 is resolved by this exact inheritance).
    // WE-M1.4.3-CP0 (C01): the diagnostic allowance is the origin's own allowance narrowed by a transaction
    // option, so the result snapshot can never report more findings than the origin was prepared to carry.
    // The model allowances themselves were resolved above, before execution, and are reused here unchanged.
    const built = createSnapshot(copy.model as DocumentModel, {
        limits: resultModelLimits,
        wire,
        maxDiagnostics: resultMaxDiagnostics,
        revision: settings.revision ?? origin.revision,
    });

    if (!built.ok) {
        const overBudget = built.diagnostics.some((finding) => finding.code === SHAPE_LIMIT_CODE);

        return refuse(overBudget ? TRANSACTION_STATUS.refused : TRANSACTION_STATUS.invalid, overBudget ? TRANSACTION_CODE.budgetExceeded : TRANSACTION_CODE.resultInvalid, overBudget ? 'the changed document exceeds the resolved result-node allowance, so no snapshot is published.' : 'the changed document did not pass the accepted canonical validation path, so no snapshot and no mapping are published.', built.diagnostics, maxFindings);
    }

    if (built.snapshot === null) {
        return refuse(TRANSACTION_STATUS.invalid, TRANSACTION_CODE.resultInvalid, 'the accepted snapshot construction path reported success without publishing a snapshot, so the transaction refuses rather than handing out nothing.');
    }

    // 10f. Publication. The mapping records what actually executed; it is never inferred by comparing the
    // origin and result snapshots. The pair is deep-owned by the mapping layer. A structural command also
    // publishes the structural addresses whose index changed: the origin-qualified address it was corrected
    // from and the result-qualified address it now has. A split's target container is the result-qualified
    // tail; a merge's is the origin-qualified container it retired.
    let steps: MappingStepRecord[];
    const corrections: AddressCorrection[] = [];

    if (structuralOutcome !== null) {
        const plan = structuralOutcome;
        const targetContainer = plan.stepKind === 'merge'
            ? origin.snapshotAddress(plan.targetPath as StructuralPath)
            : frozenSnapshotAddress(built.snapshot.identity, plan.targetPath as StructuralPath);

        steps = [
            Object.freeze({
                kind: plan.stepKind,
                container: origin.snapshotAddress(plan.containerPath as StructuralPath),
                startOffset: plan.startOffset,
                endOffset: plan.endOffset,
                removedLength: 0,
                insertedLength: 0,
                targetContainer,
                affinity: plan.affinity,
            }) as unknown as MappingStepRecord,
        ];

        for (const correction of plan.corrections) {
            corrections.push(
                Object.freeze({
                    origin: origin.snapshotAddress(correction.origin as StructuralPath),
                    result: frozenSnapshotAddress(built.snapshot.identity, correction.result as StructuralPath),
                }) as unknown as AddressCorrection,
            );
        }
    } else {
        steps = [(textStep !== null ? textStep : markStep) as MappingStepRecord];
    }

    const mapping = publishMapping(origin, built.snapshot, steps, corrections);

    return {
        status: TRANSACTION_STATUS.applied,
        snapshot: built.snapshot,
        mapping,
        commandsApplied: 1,
        diagnostics: [],
        truncated: false,
    };
}
