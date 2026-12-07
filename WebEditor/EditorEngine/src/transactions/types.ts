// WE-M1.4.1 (AD-01, AD-02, AD-03, AD-12): the vocabulary of the transaction layer.
//
// A transaction is a pure operation over one immutable snapshot. It never edits the snapshot it is
// given: a changed result is produced by applying the commands to a private canonical working copy
// and handing that copy back through the accepted snapshot construction pipeline, so every published
// result is a fully validated document and no intermediate state can be observed. A failed command
// aborts the whole transaction, and nothing about the attempt escapes it.
//
// Commands are expressed in the origin snapshot's coordinate space, and a mapping is derived from the
// commands that actually executed rather than from a comparison of two documents. Mapping state is
// derived editor state: it is never serialized into DJSON.
//
// WE-M1.4.1 authorizes this vocabulary, the ownership model, the resource budgets and identity
// mapping. The mutation primitives that produce non-empty mapping steps arrive in WE-M1.4.2-WE-M1.4.5.

import { Snapshot } from '../snapshot/snapshot';
import { WireLimitOverrides } from '../validation/limits';
import { TransactionLimitOverrides } from './limits';
import { LOOKUP_STATUS } from '../identity/types';
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { SnapshotAddress, StructuralPath } from '../traversal/types';
import { ColorValue } from '../model/kinds';
import { COLLAPSE_TARGET, DocumentPosition, DocumentSelection, PositionContext, SELECTION_DIRECTION } from '../selection/types';

/** AD-02: the authorized command vocabulary. There is no other command kind. */
export const COMMAND_KIND = {
    insertText: 'insertText',
    deleteSelection: 'deleteSelection',
    replaceSelection: 'replaceSelection',
    splitBlock: 'splitBlock',
    mergeBlocks: 'mergeBlocks',
    setMarks: 'setMarks',
    clearMarks: 'clearMarks',
};

// The keys each command record may carry. A command record is proved against this list before any
// field is read out of it, so a caller typo refuses the command rather than being ignored, and no
// command can smuggle a field the vocabulary never defines (CP-04, applied to commands).
export const COMMAND_KEYS: Record<string, string[]> = {
    insertText: ['kind', 'container', 'offset', 'affinity', 'text'],
    deleteSelection: ['kind', 'selection'],
    replaceSelection: ['kind', 'selection', 'text'],
    splitBlock: ['kind', 'container', 'offset', 'affinity', 'newId'],
    mergeBlocks: ['kind', 'first', 'second'],
    setMarks: ['kind', 'selection', 'marks'],
    clearMarks: ['kind', 'selection', 'marks'],
};

// A mark request names one canonical mark and the attributes the caller is changing. It deliberately
// carries no extension carrier: a command may not author extension data, a new style definition or
// an opaque payload (AD-08), so the fields it can name are the canonical mark attributes only.
export const MARK_COMMAND_KEYS = ['type', 'style', 'double', 'href', 'title', 'target', 'value', 'styleId', 'description'];

/** One insertion command: text inserted at one logical offset in one text-bearing container. */
export interface InsertTextCommand {
    readonly kind: 'insertText';
    readonly container: SnapshotAddress;
    readonly offset: number;
    readonly affinity: string;
    readonly text: string;
}

/** One deletion command: the half-open logical range a selection covers, removed. */
export interface DeleteSelectionCommand {
    readonly kind: 'deleteSelection';
    readonly selection: DocumentSelection;
}

/** One replacement command: the selection's range is replaced atomically, not deleted then inserted. */
export interface ReplaceSelectionCommand {
    readonly kind: 'replaceSelection';
    readonly selection: DocumentSelection;
    readonly text: string;
}

/** One paragraph split: the paragraph is cut at one logical offset and the tail becomes a new paragraph. */
export interface SplitBlockCommand {
    readonly kind: 'splitBlock';
    readonly container: SnapshotAddress;
    readonly offset: number;
    readonly affinity: string;
    readonly newId: string;
}

/** One paragraph merge: two adjacent compatible paragraphs under one parent become the first. */
export interface MergeBlocksCommand {
    readonly kind: 'mergeBlocks';
    readonly first: SnapshotAddress;
    readonly second: SnapshotAddress;
}

/** One mark application: the explicitly requested supported marks are added over the selection. */
export interface SetMarksCommand {
    readonly kind: 'setMarks';
    readonly selection: DocumentSelection;
    readonly marks: MarkRequest[];
}

/** One mark removal: only the explicitly named supported mark kinds are removed. */
export interface ClearMarksCommand {
    readonly kind: 'clearMarks';
    readonly selection: DocumentSelection;
    readonly marks: MarkRequest[];
}

/** The mark attributes a command may name, mirroring the canonical mark without its carriers. */
export interface MarkRequest {
    type: string;
    style: string;
    double: boolean;
    href: string;
    title: string;
    target: string;
    value: ColorValue | null;
    styleId: string | null;
    description: string;
}

/** The normalized command an engine-owned transaction consumes. Callers supply `unknown`. */
export type TransactionCommand = InsertTextCommand | DeleteSelectionCommand | ReplaceSelectionCommand | SplitBlockCommand | MergeBlocksCommand | SetMarksCommand | ClearMarksCommand;

/**
 * The outcome vocabulary. `applied` and `no-change` are the two committed outcomes; the others are
 * refusals. `snapshot-mismatch` is the existing lookup status, so a command that names another
 * snapshot's container refuses exactly as the rest of the engine does rather than with a new status.
 */
export const TRANSACTION_STATUS = {
    applied: 'applied',
    noChange: 'no-change',
    refused: LOOKUP_STATUS.refused,
    invalid: LOOKUP_STATUS.invalid,
    mismatch: LOOKUP_STATUS.mismatch,
};

/**
 * The typed refusal vocabulary. Transaction-specific faults are named `transaction.*`; a fault that
 * is really a selection-contract precondition keeps the selection layer's own code, so the
 * transaction layer never redefines what an address, an offset or an affinity means.
 */
export const TRANSACTION_CODE = {
    unowned: 'validation.snapshotUnowned',
    optionsInvalid: 'settings.invalid',
    settingsInvalid: 'validation.settingsInvalid',
    commandListInvalid: 'transaction.commandListInvalid',
    commandInvalid: 'transaction.commandInvalid',
    commandKindUnknown: 'transaction.commandKindUnknown',
    addressInvalid: 'selection.addressInvalid',
    addressForeign: 'transaction.addressForeign',
    offsetInvalid: 'selection.offsetInvalid',
    affinityInvalid: 'selection.affinityInvalid',
    selectionInvalid: 'selection.selectionInvalid',
    containerUnresolved: 'selection.containerUnresolved',
    containerNotTextBearing: 'selection.containerNotTextBearing',
    textInvalid: 'transaction.textInvalid',
    markInvalid: 'transaction.markInvalid',
    identityInvalid: 'transaction.identityInvalid',
    budgetExceeded: 'transaction.budgetExceeded',
    workingCopyUnavailable: 'transaction.workingCopyUnavailable',
    crossContainerUnsupported: 'transaction.crossContainerUnsupported',
    primitiveUnavailable: 'transaction.primitiveUnavailable',
    mappingInvalid: 'transaction.mappingInvalid',
    mappingForeign: 'transaction.mappingForeign',
    resultInvalid: 'transaction.resultInvalid',
};

/** The option record `applyTransaction` accepts. Each allowance is proved before it is read (CP-04). */
export interface TransactionOptions {
    limits: TransactionLimitOverrides | null;
    wire: WireLimitOverrides | null;
    maxDiagnostics: number;
    /**
     * The caller's revision for the result snapshot. It is never derived from the origin snapshot's
     * revision by the engine: revision management belongs to WE-M1.5, and a revision is not an
     * identity. An omitted revision inherits the origin snapshot's revision.
     */
    revision: number | null;
}

export interface TransactionResult {
    status: string;
    /** `applied` hands out a new snapshot; `no-change` hands out the origin snapshot itself. */
    snapshot: Snapshot | null;
    /** Null on every refusal: a failed transaction has no usable mapping. */
    mapping: TransactionMapping | null;
    /** How many commands actually executed, so a caller can tell a partial attempt from an empty one. */
    commandsApplied: number;
    diagnostics: Finding[];
    truncated: boolean;
}

/** The step kinds a mapping can record. Each one describes what one executed command did. */
export const MAPPING_STEP_KIND = {
    insert: 'insert',
    delete: 'delete',
    replace: 'replace',
    split: 'split',
    merge: 'merge',
    mark: 'mark',
};

/**
 * One executed command's actual position transformation, recorded from what ran. A text step is the
 * half-open range `[startOffset, endOffset)` it removed and the logical length it inserted; a structural
 * step also names the container the tail moved into, or the container it retired.
 *
 * WE-M1.4.5-R1 (F02) amends the address contract. In a multi-command transaction a step's container is
 * recorded in the coordinate space that existed while that step ran, which is neither the origin's space
 * nor the result's space once an earlier command has moved anything. The published record therefore carries
 * the address that space's occurrence resolves to, and `null` when the content it names has no name in
 * either published snapshot - a container an earlier command created and a later one retired.
 */
export interface MappingStepRecord {
    readonly kind: string;
    /**
     * The container the step acted in, qualified by the snapshot that actually names it: origin-qualified
     * when the occurrence has an origin occurrence, result-qualified when it was created inside this
     * transaction and survives into the result, or null when it was created and retired inside it.
     */
    readonly container: SnapshotAddress | null;
    readonly startOffset: number;
    readonly endOffset: number;
    readonly removedLength: number;
    readonly insertedLength: number;
    /**
     * A split's created tail, result-qualified when that tail survives into the result and null when a
     * later command retired it; a merge's retired container, origin-qualified when it has an origin
     * occurrence and null when the retired container was itself created inside this transaction; null for
     * every text and mark step.
     */
    readonly targetContainer: SnapshotAddress | null;
    /** The affinity the executed command used at an ambiguous boundary. */
    readonly affinity: string;
}

/**
 * A structural address correction for a container the transaction did not edit but that moved: an
 * unaffected container keeps its logical content position and only its structural address changes
 * (AD-04). The pair is origin-qualified to result-qualified, so a reader proves both halves.
 */
export interface AddressCorrection {
    readonly origin: SnapshotAddress;
    readonly result: SnapshotAddress;
}

/**
 * WE-M1.4.5-R1 (F02): the engine-owned replay record for one executed stage. A stage's step and correction
 * group are recorded in the coordinate spaces that existed immediately before and immediately after that
 * stage ran, so they are carried as bare structural paths: a stage-relative path is not an origin address
 * and not a result address, and giving it a snapshot identity would claim something the transaction never
 * established. These records are copied and frozen by the publication path, are reachable only from the
 * engine's own mapping state, and never appear in a public record.
 */
export interface StageStepRecord {
    readonly kind: string;
    /** The container the stage acted in, in the PRE-stage space. */
    readonly container: StructuralPath;
    readonly startOffset: number;
    readonly endOffset: number;
    readonly removedLength: number;
    readonly insertedLength: number;
    /** A split's created tail in the POST-stage space; a merge's retired container in the PRE-stage space. */
    readonly targetContainer: StructuralPath | null;
    readonly affinity: string;
}

/** One stage's structural address correction, in that stage's own PRE-stage and POST-stage spaces. */
export interface StageCorrection {
    readonly origin: StructuralPath;
    readonly result: StructuralPath;
}

/** The ordered replay data a published mapping carries internally. */
export interface StageReplay {
    readonly steps: StageStepRecord[];
    readonly groups: StageCorrection[][];
}

/** The public shape of a published mapping. The implementation that produces it is module-private. */
export interface TransactionMapping {
    readonly kind: 'transaction-mapping';
    /** Opaque per-process mapping identity, never derived from a revision. */
    readonly identity: string;
    readonly originSnapshotId: string;
    readonly resultSnapshotId: string;
    /** The steps in the order the commands executed, frozen when the mapping is published. */
    readonly steps: MappingStepRecord[];
    readonly addressCorrections: AddressCorrection[];
}

/** Mapping outcomes. `unmappable` is AD-04's explicit outcome for a position with no destination. */
export const MAPPING_STATUS = {
    ok: 'ok',
    invalid: LOOKUP_STATUS.invalid,
    mismatch: LOOKUP_STATUS.mismatch,
    refused: LOOKUP_STATUS.refused,
    unmappable: 'unmappable',
};

/** The option records the two mapping entry points accept. */
export const MAP_POSITION_OPTION_KEYS = ['affinity'];
export const MAP_SELECTION_OPTION_KEYS = ['collapse', 'normalize'];

export interface MappedPositionResult {
    status: string;
    position: DocumentPosition | null;
    /**
     * The context recomputed against the result snapshot. Caret validity is never carried across the
     * mapping (AD-05), so this is a fresh read of the result's own grapheme boundaries.
     */
    context: PositionContext | null;
    /**
     * True when the mapped position differs from the SUPPLIED one in its full position: container path,
     * code-point offset or caret affinity. An affinity override or a caret normalization that changes
     * affinity counts as a change; a mapping that moves nothing reports false (M14.1-F04).
     */
    changed: boolean;
    diagnostics: Finding[];
    truncated: boolean;
}

export interface MappedSelectionResult {
    status: string;
    selection: DocumentSelection | null;
    direction: string;
    collapsed: boolean;
    /**
     * True when the returned anchor differs from the supplied anchor in its full position, using the
     * same definition as MappedPositionResult.changed and evaluated after any explicit normalization.
     * For a logically collapsed selection both flags compare the supplied endpoints with the one caret
     * the selection mapped to (M14.1-F04).
     */
    anchorChanged: boolean;
    /** True when the returned focus differs from the supplied focus, as for anchorChanged. */
    focusChanged: boolean;
    diagnostics: Finding[];
    truncated: boolean;
}

/** The finding every refusal carries, so a caller sees why rather than an empty answer. */
export function refusalFinding(code: string, message: string): Finding {
    return { code, severity: SEVERITY_ERROR, message, path: null };
}

/** The documented default for a logically collapsed selection: it maps as one caret at its focus. */
export const DEFAULT_COLLAPSE_TARGET = COLLAPSE_TARGET.focus;

/** The direction a mapping reports when it produced no selection at all. */
export const NO_SELECTION_DIRECTION = SELECTION_DIRECTION.collapsed;
