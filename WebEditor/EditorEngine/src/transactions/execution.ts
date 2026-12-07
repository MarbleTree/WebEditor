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
// WE-M1.4.5 splits step 10 further: 10a authorizes the command kinds across the WHOLE list before anything runs,
// 10b resolves the result model allowances and the transaction-wide cumulative counters, 10c builds the private
// working state and its current-state resolution surface, 10d runs each command in supplied order - mapping its
// origin target through the preceding actual transformations, re-proving its preconditions against the current
// state, executing it, recording its step and corrections, and rebuilding the resolution surface - and 10e to 10g
// decide the no-change outcome, validate the final document and publish one composed mapping.
//
// WE-M1.4.2 fills step 10 for the three authorized text commands - `insertText`, `deleteSelection`
// and `replaceSelection` - over one supported text-bearing container, WE-M1.4.3 for the two authorized structural
// commands, and WE-M1.4.4 for the two authorized mark commands, `setMarks` and `clearMarks`. WE-M1.4.5 executes
// a whole command list as ONE atomic transaction: the commands run in the order they were supplied, against one
// private canonical working copy, and at most one result snapshot and one composed forward mapping are published.
// A single command whose kind is outside that set (a range-formatting or pending-typing command), and any list
// holding such a command, still refuse with a typed outcome rather than running a supported prefix. An empty
// command list is a committed no-change outcome, which is fully specified here and never manufactures a new
// snapshot.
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
//                         allowance while acquiring the copy. WE-M1.4.5 adds a third: the working view's
//                         structural walk is bounded by the same allowance, so an intermediate model that
//                         outgrew it refuses before another command can run against it. It stays a size
//                         constraint, never a sum of every intermediate model size.
//                         status: enforced now
//
//   maxResultNodes        unit: model nodes the result snapshot may hold
//                         default and ceiling as for maxWorkingCopyNodes
//                         enforced in the snapshot publication path, and predicted by WE-M1.4.3's structural
//                         primitive through the same canonical shape gate
//                         status: enforced now - it is a size constraint on the one published result, charged
//                         once, not a cumulative sum across the transaction's commands
//
//   maxStructuralChanges  unit: structural nodes the transaction may change
//                         default 1024, maximum 65536
//                         enforced in the mutation primitives
//                         status: enforced now - the text primitives charge 1 per rewritten text-bearing
//                         container, and WE-M1.4.3's structural primitives charge 3 per executed command. WE-M1.4.5
//                         charges this cumulatively: each command is handed what is still unspent and its actual
//                         charge is subtracted before the next command runs.
//
//   maxAffectedOccurrences unit: occurrences the transaction may touch
//                         default 1024, maximum 65536
//                         enforced in the mutation primitives
//                         status: enforced now - WE-M1.4.2 charges the affected window and the created
//                         runs, WE-M1.4.3 charges the partitioned paragraph and the re-hosted collection. WE-M1.4.5
//                         charges this cumulatively, and repeated work on the same occurrence is charged again,
//                         because the transaction really performs that work again.
//
//   maxMappingSteps       unit: mapping steps published
//                         default 1024, maximum 65536
//                         enforced in publishMapping, which refuses an over-budget step list, and charged by
//                         applyTransaction as one step per command that changed the document
//                         status: enforced now (the identity mapping is one step)
//
//   maxAddressCorrections unit: address corrections published
//                         default 1024, maximum 65536
//                         enforced in publishMapping, which refuses an over-budget correction list, and
//                         prefighted in WE-M1.4.3's structural primitive, which counts the affected
//                         enumeration before a single correction record is allocated. WE-M1.4.5 hands the
//                         primitive only the corrections still unspent and subtracts what the command published,
//                         so the preflight bound is cumulative across the transaction.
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
import { createSelection, getSelectionRange } from '../selection/selection';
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
import { createIdentityMapping, publishMapping, replayCommandAddress, replayCommandPosition } from './mapping';
import { createWorkingView, WorkingView } from './workingState';
import { applyTextMutationCommand, isLogicallyEmptyTextEdit } from './textMutation';
import { applyStructuralMutationCommand } from './structuralMutation';
import { applyMarkMutationCommand } from './markMutation';
import { DocumentModel } from '../model/kinds';
import { AddressCorrection, MappingStepRecord, MAPPING_STEP_KIND, StageCorrection, StageReplay, StageStepRecord } from './types';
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

/**
 * WE-M1.4.5: the command kinds this checkpoint has an authorized primitive for. Authorization is checked
 * across the WHOLE command list before anything runs, so a list holding a later checkpoint's command cannot
 * have its supported prefix executed on its own and left behind.
 */
function authorizedCommandKind(kind: string): boolean {
    return kind === COMMAND_KIND.insertText
        || kind === COMMAND_KIND.deleteSelection
        || kind === COMMAND_KIND.replaceSelection
        || kind === COMMAND_KIND.splitBlock
        || kind === COMMAND_KIND.mergeBlocks
        || kind === COMMAND_KIND.setMarks
        || kind === COMMAND_KIND.clearMarks;
}

/** The message a primitive's refusal carries, or '' when it reported none. */
function refusalMessage(diagnostics: Finding[]): string {
    return diagnostics.length > 0 ? diagnostics[0].message : '';
}

/**
 * WE-M1.4.5-R1 (F03): one ID-bearing OCCURRENCE the transaction has reason to know about, tracked by identity
 * rather than by path key. Path membership cannot establish provenance: a container an earlier command created
 * can occupy a path an origin occurrence used to hold, and a container a merge retired can keep a path key that
 * later stages then move on behalf of something else entirely.
 *
 * `originPath` is null for content an earlier command in this transaction created, which is what keeps a created
 * occurrence from ever being published as if it had an origin address. `retired` is set when a merge removed the
 * occurrence, which is what keeps a retired occurrence from being published as a surviving origin -> result
 * correction. `enumerated` records that some stage's correction group named it, which is the accepted rule for
 * which addresses the net list covers.
 *
 * `current` is kept in the space that exists right now, so it is stage-relative while the transaction runs and
 * becomes a result path once the result snapshot is built.
 */
interface Occurrence {
    originPath: StructuralPath | null;
    current: StructuralPath;
    retired: boolean;
    enumerated: boolean;
}

/**
 * True when `key` names a location inside a container this transaction created, so the occurrence it names has
 * no origin address even though no earlier stage enumerated it.
 */
function createdInsideTransaction(preStage: Map<string, Occurrence>, key: string): boolean {
    for (const entry of preStage) {
        if (entry[1].originPath !== null) {
            continue;
        }

        const ancestor = entry[0];

        if (ancestor !== '' && key !== ancestor && key.startsWith(ancestor + '/')) {
            return true;
        }
    }

    return false;
}

/**
 * A comparable key for a structural path.
 *
 * Paths are arrays of {container, index} steps, so two paths that name the same location are different objects. The
 * key makes a path usable as a Map and Set member while the transaction composes one command's corrections into
 * another's.
 */
function pathKey(path: StructuralPath): string {
    let key = '';

    for (const step of path) {
        key += `${key === '' ? '' : '/'}${step.container}:${step.index}`;
    }

    return key;
}

/**
 * Document order over two structural paths: step by step by container name then child index, with a prefix ordering
 * before anything below it. Two occurrences never share an origin path, so this is a total order.
 */
function compareStructuralPaths(first: StructuralPath, second: StructuralPath): number {
    const shared = first.length < second.length ? first.length : second.length;

    for (let index = 0; index < shared; index += 1) {
        if (first[index].container !== second[index].container) {
            return first[index].container < second[index].container ? -1 : 1;
        }

        if (first[index].index !== second[index].index) {
            return first[index].index < second[index].index ? -1 : 1;
        }
    }

    if (first.length !== second.length) {
        return first.length < second.length ? -1 : 1;
    }

    return 0;
}

/** The outcome of carrying one command's origin coordinates into the current working state. */
interface CommandMapping {
    ok: boolean;
    command: TransactionCommand | null;
    status: string;
    code: string;
    message: string;
    diagnostics: Finding[];
}

/** The outcome of re-proving a mapped command's preconditions against the current working state. */
interface MappedCommandCheck {
    ok: boolean;
    status: string;
    code: string;
    message: string;
    diagnostics: Finding[];
}

/**
 * WE-M1.4.5: carry one command's ORIGIN coordinates through the actual transformations the preceding commands
 * performed, then rebuild the command so its addresses name places in the current working state (section 6 of
 * the directive). The replay is the ordered one the published mapping uses, so a structural address shift an
 * earlier command published is visible to this command at the point in the sequence where it happened.
 *
 * Nothing here re-reads an origin address as a working-copy address, and nothing invents an address for a
 * container an earlier command created: only an origin coordinate that legitimately maps into one may name it.
 * A logically collapsed selection maps as ONE caret using the focus affinity, and both endpoints take that caret,
 * so two differing endpoint affinities cannot turn it into a noncollapsed selection. A noncollapsed selection
 * maps its anchor and focus separately and keeps their roles. A target with no unambiguous destination, and a
 * container an earlier command retired, claim nothing: the whole transaction refuses.
 */
function mapCommandIntoWorkingState(command: TransactionCommand, origin: Snapshot, workingToken: string, steps: StageStepRecord[], groups: StageCorrection[][]): CommandMapping {
    const refused = (status: string, code: string, message: string, diagnostics: Finding[] = []): CommandMapping => ({ ok: false, command: null, status, code, message, diagnostics });

    if (command.kind === COMMAND_KIND.insertText || command.kind === COMMAND_KIND.splitBlock) {
        const positionCommand = command as InsertTextCommand | SplitBlockCommand;
        const caret = replayCommandPosition(steps, groups, frozenPosition(positionCommand.container, positionCommand.offset, positionCommand.affinity), workingToken);

        if (caret === null) {
            return refused(TRANSACTION_STATUS.refused, TRANSACTION_CODE.mappingInvalid, 'this command\'s origin caret has no unambiguous destination in the current working state, because an earlier command in the same transaction transformed its container in a way this layer cannot replay; the transaction is refused rather than guessing where the caret went.');
        }

        if (command.kind === COMMAND_KIND.insertText) {
            const insert = command as InsertTextCommand;

            return { ok: true, command: Object.freeze({ kind: COMMAND_KIND.insertText, container: caret.container, offset: caret.offset, affinity: caret.affinity, text: insert.text }) as unknown as InsertTextCommand, status: '', code: '', message: '', diagnostics: [] };
        }

        const split = command as SplitBlockCommand;

        return { ok: true, command: Object.freeze({ kind: COMMAND_KIND.splitBlock, container: caret.container, offset: caret.offset, affinity: caret.affinity, newId: split.newId }) as unknown as SplitBlockCommand, status: '', code: '', message: '', diagnostics: [] };
    }

    if (command.kind === COMMAND_KIND.mergeBlocks) {
        const merge = command as MergeBlocksCommand;
        const first = replayCommandAddress(steps, groups, merge.first.path);
        const second = replayCommandAddress(steps, groups, merge.second.path);

        for (const pair of [[first, 'first'], [second, 'second']] as [typeof first, string][]) {
            if (pair[0].ok) {
                continue;
            }

            if (pair[0].retired) {
                return refused(TRANSACTION_STATUS.refused, TRANSACTION_CODE.containerUnresolved, 'the ' + pair[1] + ' paragraph this command names was retired by an earlier command in the same transaction, so it names no container in the current working state; the merge is refused rather than redirected to a surviving paragraph.');
            }

            return refused(TRANSACTION_STATUS.refused, TRANSACTION_CODE.mappingInvalid, 'the ' + pair[1] + ' paragraph this command names has no unambiguous destination in the current working state, because an earlier command moved its container in a way this layer cannot replay.');
        }

        return {
            ok: true,
            command: Object.freeze({
                kind: COMMAND_KIND.mergeBlocks,
                first: frozenSnapshotAddress(workingToken, first.path as StructuralPath),
                second: frozenSnapshotAddress(workingToken, second.path as StructuralPath),
            }) as unknown as MergeBlocksCommand,
            status: '',
            code: '',
            message: '',
            diagnostics: [],
        };
    }

    const selectionCommand = command as DeleteSelectionCommand | ReplaceSelectionCommand | SetMarksCommand | ClearMarksCommand;
    const anchor = selectionCommand.selection.anchor as DocumentPosition;
    const focus = selectionCommand.selection.focus as DocumentPosition;
    const range = getSelectionRange(origin, selectionCommand.selection);

    if (range.status === SELECTION_STATUS.ok && range.collapsed) {
        const caret = replayCommandPosition(steps, groups, frozenPosition(focus.container, focus.offset, focus.affinity), workingToken);

        if (caret === null) {
            return refused(TRANSACTION_STATUS.refused, TRANSACTION_CODE.mappingInvalid, 'this command\'s collapsed origin selection has no unambiguous destination in the current working state, because an earlier command in the same transaction transformed its container in a way this layer cannot replay.');
        }

        return finishSelectionMapping(command, caret, caret);
    }

    const mappedAnchor = replayCommandPosition(steps, groups, frozenPosition(anchor.container, anchor.offset, anchor.affinity), workingToken);
    const mappedFocus = replayCommandPosition(steps, groups, frozenPosition(focus.container, focus.offset, focus.affinity), workingToken);

    if (mappedAnchor === null || mappedFocus === null) {
        return refused(TRANSACTION_STATUS.refused, TRANSACTION_CODE.mappingInvalid, 'one endpoint of this command\'s origin selection has no unambiguous destination in the current working state, because an earlier command in the same transaction transformed its container in a way this layer cannot replay.');
    }

    return finishSelectionMapping(command, mappedAnchor, mappedFocus);
}

/** Rebuild a selection-bearing command around its mapped endpoints, keeping its kind, text and mark requests. */
function finishSelectionMapping(command: TransactionCommand, anchor: DocumentPosition, focus: DocumentPosition): CommandMapping {
    const selection = Object.freeze({ anchor, focus }) as unknown as DocumentSelection;

    if (command.kind === COMMAND_KIND.deleteSelection) {
        return { ok: true, command: Object.freeze({ kind: COMMAND_KIND.deleteSelection, selection }) as unknown as DeleteSelectionCommand, status: '', code: '', message: '', diagnostics: [] };
    }

    if (command.kind === COMMAND_KIND.replaceSelection) {
        const replace = command as ReplaceSelectionCommand;

        return { ok: true, command: Object.freeze({ kind: COMMAND_KIND.replaceSelection, selection, text: replace.text }) as unknown as ReplaceSelectionCommand, status: '', code: '', message: '', diagnostics: [] };
    }

    const markCommand = command as SetMarksCommand | ClearMarksCommand;

    return { ok: true, command: Object.freeze({ kind: markCommand.kind, selection, marks: markCommand.marks }) as unknown as SetMarksCommand | ClearMarksCommand, status: '', code: '', message: '', diagnostics: [] };
}

/**
 * WE-M1.4.5: re-evaluate the mapped command's preconditions against the CURRENT working state. Caret validity,
 * container class, protection barriers, ordered-range shape and the collapsed-mark refusal are all re-proved by
 * the primitive itself against the working view, so a mapped caret an earlier command left inside a newly formed
 * grapheme cluster refuses with the existing cursorNotCaret fault rather than being snapped to a boundary. The
 * two checks here are the ones no primitive performs on a mapped target: a selection whose endpoints have become
 * cross-container, and a merge whose two origin paragraphs have become one container.
 */
function validateMappedCommand(view: WorkingView, command: TransactionCommand): MappedCommandCheck {
    const passed: MappedCommandCheck = { ok: true, status: '', code: '', message: '', diagnostics: [] };

    if (command.kind === COMMAND_KIND.mergeBlocks) {
        const merge = command as MergeBlocksCommand;

        if (structuralPathsEqual(merge.first.path, merge.second.path)) {
            return {
                ok: false,
                status: TRANSACTION_STATUS.refused,
                code: TRANSACTION_CODE.selectionInvalid,
                message: 'the two paragraphs this command names are different origin paragraphs that have become one container in the current working state; merging a paragraph with itself is refused rather than treated as a no-op.',
                diagnostics: [],
            };
        }

        return passed;
    }

    if (command.kind === COMMAND_KIND.insertText || command.kind === COMMAND_KIND.splitBlock) {
        return passed;
    }

    const selectionCommand = command as DeleteSelectionCommand | ReplaceSelectionCommand | SetMarksCommand | ClearMarksCommand;
    const anchor = selectionCommand.selection.anchor as DocumentPosition;
    const focus = selectionCommand.selection.focus as DocumentPosition;

    if (!structuralPathsEqual(anchor.container.path, focus.container.path)) {
        return {
            ok: false,
            status: TRANSACTION_STATUS.refused,
            code: TRANSACTION_CODE.crossContainerUnsupported,
            message: 'an earlier command in the same transaction moved this command\'s mapped endpoints into different containers; cross-container delete, replacement and formatting remain outside this milestone, so the command is refused rather than divided into per-container edits.',
            diagnostics: [],
        };
    }

    return passed;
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

    // 9. WE-M1.4.1 authorizes the contracts, budgets and identity mapping; WE-M1.4.2 fills step 10 for the
    // three authorized text commands, WE-M1.4.3 for the two authorized structural commands and WE-M1.4.4 for
    // the two authorized mark commands. WE-M1.4.5 executes a whole command list as ONE transaction.
    //
    // 10a. Command-kind authorization for the WHOLE list, before anything runs. A list holding a command whose
    // primitive belongs to a later checkpoint refuses as a whole, so no supported prefix of it can run on its
    // own and leave a caller with a half-applied transaction.
    for (const candidate of normalized.commands) {
        if (!authorizedCommandKind(candidate.kind)) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.primitiveUnavailable, 'the mutation primitive that would execute one of these commands belongs to a later WE-M1.4 checkpoint, so the whole list is refused rather than partially run.');
        }
    }

    // 10b. Planning and execution over the private working copy. The primitives charge the affected-occurrence
    // and structural-change allowances from their plan before any result structure is allocated, and the
    // structural primitive additionally counts the affected structural-address enumeration before any correction
    // record exists, so a predictable over-budget mutation refuses without paying for the oversized result. A
    // precondition fault carries the typed status the selection contract already uses, so the refusal keeps that
    // status.
    // WE-M1.4.3-R1 (CP03): the result model allowances are resolved here rather than at publication, because the
    // structural primitive predicts result-node growth through the same accounting the canonical gate at step
    // 10f enforces. One resolved record serves both, so the two cannot drift apart.
    const resultModelLimits: ModelLimits = resultModelLimitsOf(inheritedModel, limits);

    // Cumulative accounting. The eight allowances are transaction-wide and are never reset per command. maxCommands
    // and maxInsertedCodePoints are already charged cumulatively over the whole list by normalizeCommands, and
    // maxResultNodes is charged once at publication. The four allowances that are spent by work rather than by
    // size - affected occurrences, structural changes, mapping steps and address corrections - are handed to each
    // command as the amount still unspent, and the charge the command actually paid is subtracted before the next
    // one runs. Repeated work on the same occurrence is charged again, because the transaction really performs
    // that work again. maxWorkingCopyNodes and maxResultNodes stay size constraints, not sums of every intermediate
    // model size.
    let affectedRemaining = limits.maxAffectedOccurrences;
    let structuralRemaining = limits.maxStructuralChanges;
    let mappingStepsRemaining = limits.maxMappingSteps;
    let correctionsRemaining = limits.maxAddressCorrections;

    // 10c. The private working state, and the current-state resolution surface over it. The view is rebuilt after
    // every command that changed the model, so no command can resolve against a story entry, caret table,
    // container classification or reference edge derived from the origin snapshot once an earlier command has
    // moved the content. The view runs no canonical validation and never passes snapshot ownership, so it cannot
    // be published, mapped or handed to a caller.
    // The view's own structural walk is bounded by the working-copy allowance, which makes it the bound on
    // intermediate materialization as well: a model that has grown past the allowance refuses rather than running
    // another command against an oversized intermediate state a later command might have shrunk back down.
    const model = copy.model as DocumentModel;

    const initialView = createWorkingView(model, limits.maxWorkingCopyNodes, inheritedModel, maxFindings);

    if (!initialView.ok || initialView.view === null) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the working copy does not fit the working-copy allowance its own structural walk measures, so the transaction refuses before executing against it.', initialView.diagnostics, maxFindings);
    }

    let workingView = initialView.view as WorkingView;

    // What actually executed, in execution order: one step per command that changed the document, and the address
    // corrections that command published. WE-M1.4.5-R1 (F02) records these as STAGE-RELATIVE paths rather than
    // working-view-qualified addresses: from the second command onward the space a stage ran in is neither the
    // origin's nor the result's, so there is no snapshot identity that could honestly qualify them, and no
    // transaction-local token is created for a later stage to leak.
    const steps: StageStepRecord[] = [];
    const groups: StageCorrection[][] = [];
    // WE-M1.4.5-R1 (F03): the occurrences the transaction knows about, in first-encounter order, which is the
    // order the published net correction list uses.
    const occurrences: Occurrence[] = [];
    // The occurrence each published step acted in and each step's created or retired container resolves to, so
    // publication can answer which snapshot actually names that step's content.
    const provenance: { container: Occurrence | null; target: Occurrence | null }[] = [];

    let commandsApplied = 0;

    for (let index = 0; index < normalized.commands.length; index += 1) {
        const supplied = normalized.commands[index];

        // 10d-1. Step 6 proved this command against the ORIGIN snapshot. Its target is now carried through the
        // actual transformations the preceding commands performed, and only the mapped target is resolved against
        // the current working state. An origin address is never read as a working-copy address, and a newly created
        // container's address is never supplied by a caller: only an origin coordinate that legitimately maps into
        // one may name it.
        const mapped = mapCommandIntoWorkingState(supplied, origin, workingView.identity, steps, groups);

        if (!mapped.ok) {
            return refuse(mapped.status, mapped.code, mapped.message, mapped.diagnostics, maxFindings);
        }

        const command = mapped.command as TransactionCommand;

        // 10d-2. The command's applicable semantic preconditions are re-evaluated against the current working state.
        // Caret validity, container class, protection barriers, ordered-range shape and the collapsed-mark refusal
        // are re-proved by the primitive itself against the working view, so a mapped caret an earlier command left
        // inside a newly formed grapheme cluster refuses with the existing cursorNotCaret fault rather than being
        // snapped to a boundary. The checks here are the two no primitive performs on a mapped target.
        const checked = validateMappedCommand(workingView, command);

        if (!checked.ok) {
            return refuse(checked.status, checked.code, checked.message, checked.diagnostics, maxFindings);
        }

        // 10d-3. Execute the command against the private working model with the allowances that remain.
        const remaining: TransactionLimits = {
            ...limits,
            maxAffectedOccurrences: affectedRemaining,
            maxStructuralChanges: structuralRemaining,
            maxMappingSteps: mappingStepsRemaining,
            maxAddressCorrections: correctionsRemaining,
        };

        let stepKind = '';
        let step: MappingStepRecord | null = null;
        let containerPath: StructuralPath | null = null;
        let targetPath: StructuralPath | null = null;
        let startOffset = 0;
        let endOffset = 0;
        let affinity = '';
        let changed = false;
        let group: StageCorrection[] = [];

        if (command.kind === COMMAND_KIND.splitBlock || command.kind === COMMAND_KIND.mergeBlocks) {
            const outcome = applyStructuralMutationCommand(model, workingView, command as SplitBlockCommand | MergeBlocksCommand, remaining, resultModelLimits);

            if (!outcome.ok) {
                return refuse(outcome.status, outcome.code, refusalMessage(outcome.diagnostics), outcome.diagnostics, maxFindings);
            }

            changed = outcome.changed;
            stepKind = outcome.stepKind;
            containerPath = outcome.containerPath;
            targetPath = outcome.targetPath;
            startOffset = outcome.startOffset;
            endOffset = outcome.endOffset;
            affinity = outcome.affinity;

            // WE-M1.4.5-R1 (F02): the correction pair stays in this stage's own PRE-stage and POST-stage spaces.
            for (const correction of outcome.corrections) {
                group.push(Object.freeze({ origin: correction.origin, result: correction.result }) as unknown as StageCorrection);
            }

            affectedRemaining -= outcome.affectedOccurrences;
            structuralRemaining -= outcome.structuralChanges;
            correctionsRemaining -= group.length;
        } else if (command.kind === COMMAND_KIND.setMarks || command.kind === COMMAND_KIND.clearMarks) {
            const outcome = applyMarkMutationCommand(model, workingView, command as SetMarksCommand | ClearMarksCommand, remaining, resultModelLimits);

            if (!outcome.ok) {
                return refuse(outcome.status, outcome.code, refusalMessage(outcome.diagnostics), outcome.diagnostics, maxFindings);
            }

            changed = outcome.changed;
            step = outcome.step;
            stepKind = outcome.step === null ? '' : outcome.step.kind;

            affectedRemaining -= outcome.affectedOccurrences;
            structuralRemaining -= outcome.structuralChanges;
        } else {
            const mutation = applyTextMutationCommand(model, workingView, command as InsertTextCommand | DeleteSelectionCommand | ReplaceSelectionCommand, remaining);

            if (!mutation.ok) {
                return refuse(mutation.status, mutation.code, refusalMessage(mutation.diagnostics), mutation.diagnostics, maxFindings);
            }

            changed = mutation.changed;
            step = mutation.step;
            stepKind = mutation.step === null ? '' : mutation.step.kind;

            affectedRemaining -= mutation.affectedOccurrences;
            structuralRemaining -= mutation.structuralChanges;
        }

        // A command that proved out but changed nothing contributes no step, no correction and no mapping-step
        // charge, and the working view stays valid because the model did not move.
        if (!changed) {
            continue;
        }

        // 10d-4. One executed command publishes one mapping step, so the transaction-wide allowance is charged
        // here before the step reaches the publisher.
        if (mappingStepsRemaining < 1) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'these commands would publish more mapping steps than the resolved mapping-step allowance permits; no snapshot and no mapping are published.');
        }

        mappingStepsRemaining -= 1;

        // 10d-5. WE-M1.4.5-R1 (F02): record the stage in the coordinate spaces it actually ran in. The container
        // and, for a merge, the retired container are read from the space BEFORE this stage; a split's created tail
        // from the space AFTER it. They are bare structural paths, because no published snapshot names where this
        // stage sat once an earlier command moved anything.
        const stageStep: StageStepRecord = step === null
            ? Object.freeze({
                kind: stepKind,
                container: containerPath as StructuralPath,
                startOffset,
                endOffset,
                removedLength: 0,
                insertedLength: 0,
                targetContainer: targetPath,
                affinity,
            }) as unknown as StageStepRecord
            : Object.freeze({
                kind: step.kind,
                container: (step.container as SnapshotAddress).path,
                startOffset: step.startOffset,
                endOffset: step.endOffset,
                removedLength: step.removedLength,
                insertedLength: step.insertedLength,
                targetContainer: step.targetContainer === null ? null : (step.targetContainer as SnapshotAddress).path,
                affinity: step.affinity,
            }) as unknown as StageStepRecord;

        // 10d-6. WE-M1.4.5-R1 (F03): the occupancy that existed before this stage ran. A stage correction is
        // attributed to the OCCURRENCE standing at that path, not to the path key itself, so a container an earlier
        // command created is never mistaken for the origin occurrence that used to hold the path.
        const preStage = new Map<string, Occurrence>();

        for (const occurrence of occurrences) {
            if (occurrence.retired) {
                continue;
            }

            preStage.set(pathKey(occurrence.current), occurrence);
        }

        const containerOccurrence = preStage.get(pathKey(stageStep.container)) ?? null;
        let targetOccurrence: Occurrence | null = null;

        // A merge retires the occurrence it names, and every known occurrence nested inside it. A retired
        // occurrence stops moving with later stages and never reaches the published net correction list, because
        // it has no address in the result.
        if (stageStep.kind === MAPPING_STEP_KIND.merge && stageStep.targetContainer !== null) {
            const retiredKey = pathKey(stageStep.targetContainer);

            targetOccurrence = preStage.get(retiredKey) ?? null;

            // The ledger is populated lazily, so an original paragraph no earlier command shifted is absent from it.
            // Reading membership alone would retire that occurrence with no origin address, and a merge of two
            // paragraphs no earlier command touched would publish no target address at all. An occupant absent from
            // the ledger has never been moved by any stage, so its stage-relative path is also its origin path; a
            // created occurrence is in the ledger unless it was already retired, and `createdInsideTransaction` covers
            // that case too, so a created target keeps its accepted null address.
            if (targetOccurrence === null) {
                targetOccurrence = {
                    originPath: createdInsideTransaction(preStage, retiredKey) ? null : stageStep.targetContainer,
                    current: stageStep.targetContainer,
                    retired: true,
                    enumerated: true,
                };
                occurrences.push(targetOccurrence);
            }

            for (const entry of preStage) {
                if (entry[1] === targetOccurrence || entry[1].retired) {
                    continue;
                }

                if (entry[0] !== retiredKey && entry[0].startsWith(retiredKey + '/')) {
                    entry[1].retired = true;
                }
            }

            targetOccurrence.retired = true;
        }

        // One stage's corrections form a SIMULTANEOUS partial map from the paths that existed before it to the
        // paths that exist after it, so every known occurrence is moved by looking its current path up in that map
        // exactly once; applying the corrections one at a time would let a shift move the same occurrence twice.
        const remap = new Map<string, StructuralPath>();

        for (const correction of group) {
            remap.set(pathKey(correction.origin), correction.result);
        }

        for (const occurrence of occurrences) {
            if (occurrence.retired) {
                continue;
            }

            const destination = remap.get(pathKey(occurrence.current));

            if (destination !== undefined) {
                occurrence.current = destination;
            }
        }

        // A correction whose origin path no known occurrence occupied names an origin container this stage moved
        // that no earlier stage had enumerated, so it enters the ledger with that path as its origin. The exception
        // is a path inside a container this transaction created: that occurrence has no origin address, and publishing
        // it as though it did is the F03 defect this ledger removes.
        for (const correction of group) {
            const key = pathKey(correction.origin);
            const tracked = preStage.get(key);

            if (tracked !== undefined) {
                // A later stage reached an occurrence the ledger already tracks. Its origin and current paths stay
                // as they are, but it is now genuinely enumerated, which is what the published net list requires of
                // every occurrence it names.
                tracked.enumerated = true;
                continue;
            }

            occurrences.push({
                originPath: createdInsideTransaction(preStage, key) ? null : correction.origin,
                current: correction.result,
                retired: false,
                enumerated: true,
            });
        }

        // A split creates an occurrence. It has no origin address, so it can never be published as a net origin ->
        // result correction, but it is followed through every later stage, because the step that created it needs
        // the result address the tail ends up at.
        if (stageStep.kind === MAPPING_STEP_KIND.split && stageStep.targetContainer !== null) {
            targetOccurrence = {
                originPath: null,
                current: stageStep.targetContainer,
                retired: false,
                enumerated: false,
            };

            occurrences.push(targetOccurrence);
        }

        steps.push(stageStep);
        groups.push(group);
        provenance.push({ container: containerOccurrence, target: targetOccurrence });
        commandsApplied += 1;

        // 10d-6. Rebuild the current-state resolution surface over the model this command changed, so the next
        // command resolves against the state that actually exists rather than the one a previous command started
        // from. The rebuild is skipped after the LAST command: the model it produced is the transaction's result,
        // which is bounded by the result-node allowance at step 10f, not an intermediate state another command
        // would have to resolve against.
        if (index + 1 < normalized.commands.length) {
            const nextView = createWorkingView(model, limits.maxWorkingCopyNodes, inheritedModel, maxFindings);

            if (!nextView.ok || nextView.view === null) {
                return refuse(TRANSACTION_STATUS.refused, nextView.overBudget ? TRANSACTION_CODE.workingCopyUnavailable : TRANSACTION_CODE.resultInvalid, nextView.overBudget ? 'the model this command produced no longer fits the working-copy allowance, so the transaction refuses rather than running a later command against an oversized intermediate state.' : 'the working model this transaction mutated no longer resolves to a usable current state, so the transaction refuses rather than executing against a stale or cyclic document.', nextView.diagnostics, maxFindings);
            }

            workingView = nextView.view as WorkingView;
        }
    }

    // 10e. No-change. A command list that performed no canonical change keeps the ORIGIN snapshot identity and
    // publishes the identity mapping, so an empty list, a list of individually no-change commands, and a list
    // mixing applied and no-change commands all hand back the snapshot the caller was given. commandsApplied counts
    // commands that actually changed the document.
    if (commandsApplied === 0) {
        return {
            status: TRANSACTION_STATUS.noChange,
            snapshot: origin,
            mapping: createIdentityMapping(origin),
            commandsApplied: 0,
            diagnostics: [],
            truncated: false,
        };
    }

    // 10f. Final canonical validation and result snapshot construction, both through the accepted path. The
    // result-node allowance is handed to the canonical walk bound, so an over-budget result refuses rather than
    // publishing an oversized snapshot. The revision follows the accepted option semantics: an explicit setting
    // wins, otherwise the origin revision is retained. The model allowances were resolved above, before execution,
    // and are reused here unchanged, and the diagnostic allowance is the origin's own allowance narrowed by a
    // transaction option, so the result snapshot can never report more findings than the origin was prepared to
    // carry.
    const built = createSnapshot(model, {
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

    // 10g. Publication. The mapping records what actually executed, in the order the commands ran; it is never
    // inferred by comparing the origin and result snapshots, and never derived from a text diff. The ordered
    // correction groups stay INTERNAL and stage-relative (TD-55), so a replay applies a structural address shift
    // at that shift's point in the sequence rather than as one global phase after every text and mark step.
    //
    // WE-M1.4.5-R1 (F02): a published address is qualified by the snapshot that actually NAMES it, which the
    // occurrence ledger decides. A stage-relative path is not an origin address and not a result address, so
    // stamping one with either identity would claim an address the transaction never established. Each step's
    // container resolves through the occurrence that stood there: origin-qualified when that occurrence has an
    // origin address, result-qualified when it is content this transaction created that survives into the result,
    // and null when it was created and retired inside this transaction and so has no name in either snapshot.
    const publishedSteps: MappingStepRecord[] = [];

    for (let index = 0; index < steps.length; index += 1) {
        const recorded = steps[index];
        const entry = provenance[index];
        let containerAddress: SnapshotAddress | null = null;

        if (entry.container === null) {
            // No stage ever enumerated this step's container, so no stage moved it: its path is still the address
            // the origin snapshot gives it.
            containerAddress = origin.snapshotAddress(recorded.container);
        } else if (entry.container.originPath !== null) {
            containerAddress = origin.snapshotAddress(entry.container.originPath);
        } else if (!entry.container.retired) {
            containerAddress = frozenSnapshotAddress(built.snapshot.identity, entry.container.current);
        }

        let targetAddress: SnapshotAddress | null = null;

        if (entry.target !== null) {
            if (recorded.kind === MAPPING_STEP_KIND.split) {
                // The created tail has no origin address; it is named by the result, or by nothing at all once
                // a later command has retired it.
                targetAddress = entry.target.retired ? null : frozenSnapshotAddress(built.snapshot.identity, entry.target.current);
            } else if (entry.target.originPath !== null) {
                // A merge's retired container is named by the origin, unless it was itself created in this
                // transaction, in which case it never had an origin address to name it by.
                targetAddress = origin.snapshotAddress(entry.target.originPath);
            }
        }

        publishedSteps.push(Object.freeze({
            kind: recorded.kind,
            container: containerAddress,
            startOffset: recorded.startOffset,
            endOffset: recorded.endOffset,
            removedLength: recorded.removedLength,
            insertedLength: recorded.insertedLength,
            targetContainer: targetAddress,
            affinity: recorded.affinity,
        }) as unknown as MappingStepRecord);
    }

    // The net correction list the published mapping reports: the enumerated occurrences that have a genuine origin
    // address and that this transaction did not retire, each followed to where it ends up in the result. Content a
    // command created is excluded, and so is content a command retired, which is what F03 requires; the per-stage
    // corrections that enumerated them stay available to the replay even though they never appear here.
    //
    // WE-M1.4.5-R1 closure (C02): the list is published in ORIGIN document order. That is the ordering the accepted
    // single-command behaviour already produced, because one stage's corrections are enumerated over the affected
    // siblings in traversal order. Ledger insertion order is first-encounter order, which is deterministic but follows
    // the accident of command sequencing: a transaction that splits a later paragraph before an earlier one would
    // otherwise report the later paragraph first. Ordering the published list by origin path keeps the accepted
    // guarantee for every transaction, and the per-stage groups the replay uses are unaffected.
    const surviving: { originPath: StructuralPath; current: StructuralPath }[] = [];

    for (const occurrence of occurrences) {
        const originPath = occurrence.originPath;

        if (!occurrence.enumerated || originPath === null || occurrence.retired) {
            continue;
        }

        surviving.push({ originPath, current: occurrence.current });
    }

    surviving.sort((first, second) => compareStructuralPaths(first.originPath, second.originPath));

    const corrections: AddressCorrection[] = [];

    for (const entry of surviving) {
        corrections.push(Object.freeze({
            origin: origin.snapshotAddress(entry.originPath),
            result: frozenSnapshotAddress(built.snapshot.identity, entry.current),
        }) as unknown as AddressCorrection);
    }

    const mapping = publishMapping(origin, built.snapshot, publishedSteps, corrections, { steps, groups } as unknown as StageReplay);

    return {
        status: TRANSACTION_STATUS.applied,
        snapshot: built.snapshot,
        mapping,
        commandsApplied,
        diagnostics: [],
        truncated: false,
    };
}
