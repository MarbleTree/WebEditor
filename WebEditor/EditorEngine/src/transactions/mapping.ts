// WE-M1.4.1 (AD-03, AD-04, AD-05): transaction-bound position and selection mapping.
//
// A mapping belongs to the transaction layer, never to the selection layer: it records what the
// executed commands actually did, so a later position is remapped by replaying those records rather
// than by comparing a before document with an after document. A mapping is immutable, is published
// only through the construction path below, and binds the exact origin and result snapshots, so a
// position from an unrelated snapshot is refused with the existing snapshot-mismatch status.
//
// WE-M1.4.1 authorizes the representation, the ownership model and identity mapping. The steps that
// non-identity mappings will carry are produced by the mutation primitives of WE-M1.4.2-WE-M1.4.5.
//
// Caret validity is never carried across a mapping (AD-05): the mapped position is re-read against
// the result snapshot through the accepted selection contract, so a caller sees the result's own
// grapheme boundaries rather than the origin's.
//
// The module boundary. `src/transactions/index.ts` re-exports only applyTransaction, isOwnedMapping,
// mapPosition and mapSelection - those are the entry points a caller uses. `publishMapping` and
// `createIdentityMapping` are exported from this file so the transaction layer can build mappings and
// the tests can build one directly, but they are internal constructors: they take engine-typed records
// rather than caller-proven ones, and a mapping they build is only usable through the entry points
// above. Nothing else in this file is reachable from outside the transaction layer.
//
// Mapping identity is an opaque per-process token, a sequence counter plus randomness. Its purpose is
// to keep two mappings distinguishable in memory while a transaction runs: it is derived runtime state,
// it is never serialized into DJSON, it is never derived from a revision, and it is never persisted as
// a transaction identifier.

import { Snapshot, isOwnedSnapshot } from '../snapshot/snapshot';
import {
    COLLAPSE_TARGET,
    DocumentPosition,
    DocumentSelection,
    POSITION_AFFINITY,
    SELECTION_CODE,
    SELECTION_DIRECTION,
    SELECTION_STATUS,
} from '../selection/types';
import { resolvePosition, normalizePosition } from '../selection/position';
import { createSelection, getSelectionRange, collapseSelection } from '../selection/selection';
import { SnapshotAddress, StructuralPath, structuralPathsEqual, frozenSnapshotAddress } from '../traversal/types';
import {
    AddressCorrection,
    DEFAULT_COLLAPSE_TARGET,
    MAPPING_STEP_KIND,
    StageCorrection,
    StageReplay,
    StageStepRecord,
    MAP_POSITION_OPTION_KEYS,
    MAP_SELECTION_OPTION_KEYS,
    MAPPING_STATUS,
    MappingStepRecord,
    MappedPositionResult,
    MappedSelectionResult,
    TRANSACTION_CODE,
    TransactionMapping,
} from './types';
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import {
    allowanceRecordShapeFaults,
    captureFields,
    capturePositionFields,
    normalizeCapturedPosition,
    normalizeAddress,
    CapturedPositionFields,
} from './capture';

// Opaque, unique, per-process mapping identity. It is never derived from a revision.
let mappingSequence = 0;

function nextMappingToken(): string {
    mappingSequence += 1;

    return 'mapping:' + mappingSequence.toString(36) + ':' + Math.random().toString(36).substring(2, 10);
}

// The ownership model, mirroring the accepted snapshot model. A mapping is published only through
// `publishMapping`, which records it here; the WeakSet is what proves authenticity at runtime, so a
// hand-built look-alike is refused rather than answered with whatever state it happens to carry.
const OWNED_MAPPINGS = new WeakSet<object>();
const MAPPING_STATE = new WeakMap<object, MappingInternalState>();

interface MappingInternalState {
    origin: Snapshot;
    result: Snapshot;
    steps: MappingStepRecord[];
    corrections: AddressCorrection[];
    /**
     * WE-M1.4.5 (TD-55): the ordered replay data. A structural address shift must be visible to the steps that
     * run after it, so a replay applies a stage's own group at that stage's point rather than applying one
     * global table after every step.
     *
     * WE-M1.4.5-R1 (F02): the ordered form is stage-relative and carries bare structural paths, not snapshot
     * addresses. A stage's paths name places in the state that existed around that stage, which is neither the
     * origin's space nor the result's space once an earlier command moved anything, so stamping them with a
     * published snapshot identity would claim an address the transaction never established. The published
     * `corrections` list stays the composed net origin -> result pairs.
     */
    stageSteps: StageStepRecord[];
    groups: StageCorrection[][];
}

export function isOwnedMapping(candidate: unknown): boolean {
    return candidate !== null && typeof candidate === 'object' && OWNED_MAPPINGS.has(candidate);
}

/**
 * The authorized construction path: an engine-owned mapping bound to two published snapshots. Every
 * record the mapping will hold is copied here - the step records, their container and target addresses,
 * the address corrections and their two addresses, and the path steps inside each of them - so no
 * caller-owned object is ever reachable from a published mapping (M14.1-F03). The origin and result
 * snapshots are proved owned before publication, because a mapping is only ever built from snapshots
 * the snapshot layer published.
 */
export function publishMapping(origin: Snapshot, result: Snapshot, steps: MappingStepRecord[], corrections: AddressCorrection[], replay: StageReplay | null = null): TransactionMapping {
    if (!isOwnedSnapshot(origin) || !isOwnedSnapshot(result)) {
        throw new TypeError('publishMapping binds a snapshot the snapshot layer never published; a mapping may only bind snapshots whose content and limits are verified.');
    }

    const frozenSteps: MappingStepRecord[] = [];

    for (const step of steps) {
        frozenSteps.push(Object.freeze({
            kind: step.kind,
            container: ownedAddress(step.container),
            startOffset: step.startOffset,
            endOffset: step.endOffset,
            removedLength: step.removedLength,
            insertedLength: step.insertedLength,
            targetContainer: ownedAddress(step.targetContainer),
            affinity: step.affinity,
        }) as unknown as MappingStepRecord);
    }

    const supplied = replay === null ? legacyStage(steps, corrections) : replay;

    const stageSteps: StageStepRecord[] = [];

    for (const recorded of supplied.steps) {
        stageSteps.push(Object.freeze({
            kind: recorded.kind,
            container: copyPath(recorded.container),
            startOffset: recorded.startOffset,
            endOffset: recorded.endOffset,
            removedLength: recorded.removedLength,
            insertedLength: recorded.insertedLength,
            targetContainer: recorded.targetContainer === null ? null : copyPath(recorded.targetContainer),
            affinity: recorded.affinity,
        }) as unknown as StageStepRecord);
    }

    const frozenCorrections: AddressCorrection[] = [];
    const frozenGroups: StageCorrection[][] = [];

    for (const group of supplied.groups) {
        const frozenGroup: StageCorrection[] = [];

        for (const correction of group) {
            frozenGroup.push(Object.freeze({
                origin: copyPath(correction.origin),
                result: copyPath(correction.result),
            }) as unknown as StageCorrection);
        }

        frozenGroups.push(Object.freeze(frozenGroup) as unknown as StageCorrection[]);
    }

    for (const correction of corrections) {
        frozenCorrections.push(Object.freeze({
            origin: ownedAddress(correction.origin),
            result: ownedAddress(correction.result),
        }) as unknown as AddressCorrection);
    }

    Object.freeze(frozenSteps);
    Object.freeze(frozenCorrections);
    Object.freeze(frozenGroups);

    const published = Object.freeze({
        kind: 'transaction-mapping',
        identity: nextMappingToken(),
        originSnapshotId: origin.identity,
        resultSnapshotId: result.identity,
        steps: frozenSteps,
        addressCorrections: frozenCorrections,
    }) as unknown as TransactionMapping;

    OWNED_MAPPINGS.add(published);
    MAPPING_STATE.set(published, { origin, result, steps: frozenSteps, corrections: frozenCorrections, stageSteps, groups: frozenGroups });

    return published;
}

/** The identity mapping: the origin snapshot is the result snapshot, so nothing moved. */
export function createIdentityMapping(snapshot: Snapshot): TransactionMapping {
    return publishMapping(snapshot, snapshot, [], []);
}

function mappingFinding(code: string, message: string): Finding {
    return { code, severity: SEVERITY_ERROR, message, path: null };
}

/** Which half of a malformed position faulted, read from the single capture of that position. */
function positionFaultCode(captured: CapturedPositionFields | null): string {
    if (captured === null || captured.container === null) {
        return SELECTION_CODE.addressInvalid;
    }

    if (typeof captured.offset !== 'number' || !Number.isSafeInteger(captured.offset) || captured.offset < 0) {
        return SELECTION_CODE.offsetInvalid;
    }

    if (captured.affinity !== POSITION_AFFINITY.upstream && captured.affinity !== POSITION_AFFINITY.downstream) {
        return SELECTION_CODE.affinityInvalid;
    }

    return SELECTION_CODE.selectionInvalid;
}

/**
 * The engine's own copy of a snapshot address, or the null a step's target address may carry. The
 * address record and every path step inside it are copied and frozen, so a caller that keeps the
 * record it supplied cannot reach anything a published mapping or a mapped position holds (M14.1-F03).
 * A value that is neither null nor a well-formed address is an internal invariant violation: this
 * helper is reached from the internal constructors and from positions the entry points already proved,
 * so it fails loudly rather than publishing a mapping that carries unreadable data.
 */
function ownedAddress(address: SnapshotAddress | null): SnapshotAddress | null {
    if (address === null || address === undefined) {
        return null;
    }

    const owned = normalizeAddress(address);

    if (owned === null) {
        throw new TypeError('a mapping may only carry a snapshot-qualified address; the supplied value is not one.');
    }

    return owned;
}

/** The engine's own frozen position, with the engine's own copy of the container address. */
function frozenPosition(address: SnapshotAddress, offset: number, affinity: string): DocumentPosition {
    return Object.freeze({
        container: ownedAddress(address),
        offset,
        affinity,
    }) as unknown as DocumentPosition;
}

/**
 * The documented meaning of the change flags (M14.1-F04). A flag is true only when the returned position
 * differs from the supplied one in its FULL position: container path, code-point offset and caret
 * affinity. A mapping that preserves where the position sits but answers with a different affinity -
 * because the caller asked for an affinity override, or because normalization snapped the caret -
 * reports the change; a mapping that moves nothing reports false.
 */
function positionChanged(supplied: DocumentPosition, returned: DocumentPosition): boolean {
    if (returned.offset !== supplied.offset) {
        return true;
    }

    if (returned.affinity !== supplied.affinity) {
        return true;
    }

    return !structuralPathsEqual(returned.container.path, supplied.container.path);
}

/** A structural path copied into the engine's own frozen form, so no caller array is reachable. */
function copyPath(path: StructuralPath): StructuralPath {
    const copied: StructuralPath[] = [];

    for (const step of path) {
        copied.push(Object.freeze({ container: step.container, index: step.index }) as unknown as StructuralPath);
    }

    return Object.freeze(copied) as unknown as StructuralPath;
}

/**
 * WE-M1.4.5 (TD-55) / WE-M1.4.5-R1 (F02): the ordered stage records a caller that supplies none is answered
 * with. One command's corrections belong to that command's step, and a mapping with no steps applies them after
 * the empty replay exactly as the accepted single-command implementation did, so no existing mapping changes
 * behaviour. For a single-command mapping the published addresses and the stage-relative paths coincide, because
 * the only stage's PRE-space is the origin and its POST-space is the result.
 */
function legacyStage(steps: MappingStepRecord[], corrections: AddressCorrection[]): StageReplay {
    const stageSteps: StageStepRecord[] = [];

    for (const step of steps) {
        stageSteps.push({
            kind: step.kind,
            container: step.container === null ? [] : step.container.path,
            startOffset: step.startOffset,
            endOffset: step.endOffset,
            removedLength: step.removedLength,
            insertedLength: step.insertedLength,
            targetContainer: step.targetContainer === null ? null : step.targetContainer.path,
            affinity: step.affinity,
        } as unknown as StageStepRecord);
    }

    const groups: StageCorrection[][] = [];

    if (steps.length === 0) {
        groups.push(corrections.map((correction) => ({ origin: correction.origin.path, result: correction.result.path }) as unknown as StageCorrection));
    } else {
        groups.push(corrections.map((correction) => ({ origin: correction.origin.path, result: correction.result.path }) as unknown as StageCorrection));

        for (let index = 1; index < steps.length; index += 1) {
            groups.push([]);
        }
    }

    return { steps: stageSteps, groups } as unknown as StageReplay;
}

interface ReplayState {
    path: StructuralPath;
    offset: number;
    affinity: string;
    /**
     * WE-M1.4.5-R1 (F01): true only for the stage that rebound the container. A split's created tail sits at
     * the path the next sibling held before the split, so that stage's own correction group must not be layered
     * on top of the rebound; a later stage's corrections are ordinary and must still be applied.
     */
    rebound: boolean;
    /** True when a step this layer cannot replay was reached, or a step's target address is absent. */
    failed: boolean;
    /** True in address mode when a merge retired the container the address names. */
    retired: boolean;
}

/**
 * One step's accepted rule, shared by the published replay and by the transaction's command mapping (WE-M1.4.5).
 * The rules are the ones the position-mapping contract pins; nothing here is derived from comparing documents.
 *
 * `addressMode` maps a structural command's container address rather than a caret. An address carries no offset,
 * a split never retires the container it acted on (that container survives as the retained head), and a container
 * a merge retired claims no destination: the transaction refuses such a command instead of following the merge
 * rule into the retained paragraph, which would silently turn it into a command on a different container.
 */
function replayStep(step: StageStepRecord, state: ReplayState, addressMode: boolean): void {
    if (step.kind === MAPPING_STEP_KIND.split) {
        if (!structuralPathsEqual(step.container, state.path)) {
            return;
        }

        const tail = step.targetContainer;

        if (tail === null) {
            state.failed = true;

            return;
        }

        if (addressMode) {
            return;
        }

        if (state.offset > step.startOffset) {
            state.path = tail;
            state.offset -= step.startOffset;
            state.rebound = true;
        } else if (state.offset === step.startOffset && state.affinity === POSITION_AFFINITY.downstream) {
            state.path = tail;
            state.offset = 0;
            state.rebound = true;
        }

        return;
    }

    if (step.kind === MAPPING_STEP_KIND.merge) {
        const retired = step.targetContainer;

        if (retired === null) {
            state.failed = true;

            return;
        }

        if (!structuralPathsEqual(retired, state.path)) {
            return;
        }

        if (addressMode) {
            state.retired = true;

            return;
        }

        state.path = step.container;
        state.offset += step.startOffset;
        state.rebound = true;

        return;
    }

    if (!structuralPathsEqual(step.container, state.path)) {
        return;
    }

    if (step.kind === MAPPING_STEP_KIND.insert) {
        if (state.offset > step.startOffset || (state.offset === step.startOffset && state.affinity === POSITION_AFFINITY.downstream)) {
            state.offset += step.insertedLength;
        }

        return;
    }

    if (step.kind === MAPPING_STEP_KIND.delete) {
        if (state.offset > step.endOffset) {
            state.offset -= step.removedLength;
        } else if (state.offset >= step.startOffset) {
            state.offset = step.startOffset;
        }

        return;
    }

    if (step.kind === MAPPING_STEP_KIND.replace) {
        if (state.offset > step.endOffset) {
            state.offset += step.insertedLength - step.removedLength;
        } else if (state.offset >= step.startOffset) {
            state.offset = state.affinity === POSITION_AFFINITY.downstream ? step.startOffset + step.insertedLength : step.startOffset;
        }

        return;
    }

    if (step.kind === MAPPING_STEP_KIND.mark) {
        // Mark mutation changes no text and moves no container, so this step is exact coordinate
        // identity: the offset, the affinity and the container path all pass through untouched.
        return;
    }

    state.failed = true;
}

/**
 * Replay the stages in execution order, applying each stage's anchored correction group immediately after that
 * stage. The group at index `steps.length` is the tail group a stepless mapping carries.
 *
 * WE-M1.4.5-R1 (F01): the rebound suppression is stage-local. Replaying stage `i` clears the flag first, so
 * only the group anchored to the stage that rebound the container is skipped - applying that same stage's
 * group would shift the position twice, because the created tail occupies the path the next sibling held
 * beforehand. Every later stage corrects the rebound position normally, which is what keeps a position an
 * earlier command moved inside a created tail visible to a later command's structural address shifts.
 */
function replayThrough(steps: StageStepRecord[], groups: StageCorrection[][], state: ReplayState, addressMode: boolean): ReplayState {
    for (let index = 0; index <= steps.length; index += 1) {
        let rebounded = false;

        if (index < steps.length) {
            state.rebound = false;
            replayStep(steps[index], state, addressMode);
            rebounded = state.rebound;

            if (state.failed || state.retired) {
                return state;
            }
        }

        if (index < groups.length && !rebounded) {
            for (const correction of groups[index]) {
                if (structuralPathsEqual(correction.origin, state.path)) {
                    state.path = correction.result;
                    break;
                }
            }
        }
    }

    return state;
}

/**
 * Replay the mapping's steps over one origin position, in the order the commands executed.
 *
 * The replay is derived from what the commands actually did, never from a comparison of two documents
 * (AD-03, AD-04). A step whose container is not the container the position sits in cannot move it, so
 * steps in other containers are skipped and an unaffected logical position is preserved exactly.
 *
 * The three text step kinds are the authorized rules of the position-mapping contract:
 *
 *   insert   an offset before the caret is unchanged; an offset after it moves by the inserted length;
 *            an offset AT the caret moves only for a downstream affinity, which is the affinity rule
 *            that makes the two sides of an insertion distinguishable.
 *
 *   delete   an offset before the removed range is unchanged; an offset after it moves back by the
 *            removed length; an offset anywhere inside or at either endpoint collapses to the ordered
 *            start, for both affinities, which is the authorized position-inside-deleted-content rule.
 *
 *   replace  one atomic step, not a deletion followed by an insertion. An offset after the range moves
 *            by the net length change; an offset inside or at either endpoint goes to the start for an
 *            upstream affinity and to the end of the inserted text for a downstream one. That single
 *            rule covers the two degenerate cases the contract specifies directly - a collapsed range
 *            (insertedLength 0 removed) replays exactly as an insertion, and an empty replacement
 *            (insertedLength 0) replays exactly as a deletion - and it is the uniform generalization
 *            of the two endpoint/affinity combinations the contract leaves open (see the completion
 *            report's architectural question).
 *
 * The two structural step kinds WE-M1.4.3 publishes move a position between containers as well as along
 * one, so they carry the result-qualified container the content landed in:
 *
 *   split    `container` is the origin paragraph and `startOffset`/`endOffset` are the split offset P.
 *            An offset before P stays in the original paragraph unchanged; an offset after P moves into
 *            the tail with its offset reduced by P; at P an upstream affinity stays at the original
 *            paragraph's end and a downstream affinity moves to the tail's start. The partition is
 *            affinity-independent for zero-length occurrences (AD-S01), so affinity never changes which
 *            side a non-boundary offset lands on.
 *
 *   merge    `container` is the retained paragraph and `targetContainer` is the retired one, with
 *            `startOffset` the retained paragraph's pre-merge logical length - the join offset. Positions
 *            in the retained paragraph keep their logical offsets; positions in the retired paragraph
 *            move into the retained one with their offsets increased by the join offset. A position that
 *            lands inside a grapheme cluster formed across the join is not snapped here: the mapped
 *            position is re-read against the result snapshot below, which reports it with the existing
 *            cursorNotCaret fault until a caller asks for explicit normalization (AD-S02).
 *
 * The mark step kind WE-M1.4.4 publishes is the degenerate case of the contract:
 *
 *   mark     the step records the range whose mark set changed, with both removedLength and insertedLength
 *            zero, because mark mutation never changes the logical text. It therefore moves no offset, changes
 *            no container and needs no affinity rule - every position in the document keeps its offset and
 *            its container exactly. The recorded affinity is the one carried by the ordered range's start
 *            endpoint, the same convention the text step kinds use (M14.2-F01 answer D), and it is purely
 *            informational here: replaying a mark step never consults it.
 *
 * Unaffected positions keep their logical offsets and take up the structural address the mapping corrected
 * them to, when the transaction published a correction for the container they sit in. A step already
 * rebound a position's container, so the correction table is not applied on top of that.
 *
 * WE-M1.4.5 (TD-55): a multi-command transaction's corrections are anchored to the step that published them,
 * so a replay applies each step's own group at that step's point in the sequence. A structural address shift
 * is therefore visible to the steps that run after it, which is what lets a position sitting in a container
 * an earlier command moved be carried into a later step that acts on the moved container.
 *
 * Affinity itself is preserved unless a caller explicitly overrides it, and the container is rebound to
 * the result snapshot's own identity, because a mapped address names a place in the result (AD-05).
 * A step kind this layer cannot replay claims no destination.
 */
function applySteps(steps: StageStepRecord[], groups: StageCorrection[][], position: DocumentPosition, resultSnapshotId: string): DocumentPosition | null {
    const state = replayThrough(
        steps,
        groups,
        {
            path: position.container.path,
            offset: position.offset,
            affinity: position.affinity,
            rebound: false,
            failed: false,
            retired: false,
        },
        false,
    );

    if (state.failed || state.retired) {
        return null;
    }

    return Object.freeze({
        container: frozenSnapshotAddress(resultSnapshotId, state.path),
        offset: state.offset,
        affinity: state.affinity,
    }) as unknown as DocumentPosition;
}

/**
 * WE-M1.4.5: map one command's origin caret through the transformations the preceding commands actually
 * performed. The transaction layer uses this before it executes a command, and qualifies the answer with the
 * private working view's identity, because the mapped caret names a place in the current working state rather
 * than in the result snapshot. A step this layer cannot replay claims no destination.
 */
export function replayCommandPosition(steps: StageStepRecord[], groups: StageCorrection[][], position: DocumentPosition, targetSnapshotId: string): DocumentPosition | null {
    return applySteps(steps, groups, position, targetSnapshotId);
}

/**
 * WE-M1.4.5: map one command's origin structural address through the preceding actual transformations.
 * `retired` distinguishes "this container no longer exists" from "this container moved", so a structural
 * command whose target an earlier command retired refuses rather than acting on a different container.
 */
export function replayCommandAddress(steps: StageStepRecord[], groups: StageCorrection[][], path: StructuralPath): { ok: boolean; retired: boolean; path: StructuralPath | null } {
    const state = replayThrough(
        steps,
        groups,
        {
            path,
            offset: 0,
            affinity: POSITION_AFFINITY.upstream,
            rebound: false,
            failed: false,
            retired: false,
        },
        true,
    );

    if (state.failed || state.retired) {
        return { ok: false, retired: state.retired, path: null };
    }

    return { ok: true, retired: false, path: state.path };
}

export function mapPosition(mapping: unknown, position: unknown, options: unknown): MappedPositionResult {
    const refuse = (code: string, message: string): MappedPositionResult => ({
        status: MAPPING_STATUS.invalid,
        position: null,
        context: null,
        changed: false,
        diagnostics: [mappingFinding(code, message)],
        truncated: false,
    });

    if (!isOwnedMapping(mapping)) {
        return refuse(TRANSACTION_CODE.mappingInvalid, 'the mapping was not published by the transaction layer, so the positions it binds are unverified; the mapping is refused rather than applied.');
    }

    const state = MAPPING_STATE.get(mapping as Record<string, unknown>);

    if (state === undefined) {
        return refuse(TRANSACTION_CODE.mappingInvalid, 'the mapping carries no bound snapshots; a mapping is only usable through the transaction layer that published it.');
    }

    const optionFaults = allowanceRecordShapeFaults(options, 'the mapping options', MAP_POSITION_OPTION_KEYS, 'settings.invalid');

    if (optionFaults.length > 0) {
        return {
            status: MAPPING_STATUS.invalid,
            position: null,
            context: null,
            changed: false,
            diagnostics: optionFaults,
            truncated: false,
        };
    }

    let suppliedAffinity: unknown = null;

    if (options !== null && options !== undefined) {
        const optionFields = captureFields(options as Record<string, unknown>, MAP_POSITION_OPTION_KEYS);

        if (optionFields === null) {
            return refuse(TRANSACTION_CODE.optionsInvalid, 'the mapping options could not be read; an accessor or proxy trap that faults is refused rather than read again.');
        }

        suppliedAffinity = optionFields.affinity;
    }

    let affinityOverride: string | null = null;

    if (suppliedAffinity !== null && suppliedAffinity !== undefined) {
        if (suppliedAffinity !== POSITION_AFFINITY.upstream && suppliedAffinity !== POSITION_AFFINITY.downstream) {
            return refuse(TRANSACTION_CODE.affinityInvalid, 'an affinity override must be upstream or downstream; the supplied value is refused rather than ignored.');
        }

        affinityOverride = suppliedAffinity as string;
    }

    // One read of the position: the fault code and the engine's own position both use this capture.
    const capturedPosition = capturePositionFields(position);
    const originPosition = capturedPosition === null ? null : normalizeCapturedPosition(capturedPosition);

    if (originPosition === null) {
        return refuse(positionFaultCode(capturedPosition), 'a mapped position must name a snapshot-qualified container, a code-point offset and a supported affinity.');
    }

    if (originPosition.container.snapshotId !== state.origin.identity) {
        return {
            status: MAPPING_STATUS.mismatch,
            position: null,
            context: null,
            changed: false,
            diagnostics: [mappingFinding(TRANSACTION_CODE.addressForeign, 'the position belongs to a different snapshot than the one this mapping was built from; it is refused rather than rebased.')],
            truncated: false,
        };
    }

    const originRead = resolvePosition(state.origin, originPosition);

    if (originRead.status !== SELECTION_STATUS.ok) {
        return {
            status: originRead.status,
            position: null,
            context: null,
            changed: false,
            diagnostics: originRead.diagnostics,
            truncated: originRead.truncated,
        };
    }

    const applied = applySteps(state.stageSteps, state.groups, originPosition, state.result.identity);

    if (applied === null) {
        return {
            status: MAPPING_STATUS.unmappable,
            position: null,
            context: null,
            changed: false,
            diagnostics: [mappingFinding(TRANSACTION_CODE.mappingForeign, 'the mapping records a transformation this layer cannot yet apply, so no destination is claimed for the position.')],
            truncated: false,
        };
    }

    const mapped = frozenPosition(
        applied.container,
        applied.offset,
        affinityOverride === null ? applied.affinity : affinityOverride,
    );

    // Caret validity is recomputed against the result snapshot, never carried from the origin read.
    const resultRead = resolvePosition(state.result, mapped);

    if (resultRead.status !== SELECTION_STATUS.ok) {
        return {
            status: MAPPING_STATUS.unmappable,
            position: null,
            context: null,
            changed: false,
            diagnostics: resultRead.diagnostics,
            truncated: resultRead.truncated,
        };
    }

    const changed = positionChanged(originPosition, mapped);

    return {
        status: MAPPING_STATUS.ok,
        position: mapped,
        context: resultRead.context,
        changed,
        diagnostics: [],
        truncated: false,
    };
}

export function mapSelection(mapping: unknown, selection: unknown, options: unknown): MappedSelectionResult {
    const refuse = (status: string, code: string, message: string): MappedSelectionResult => ({
        status,
        selection: null,
        direction: '',
        collapsed: false,
        anchorChanged: false,
        focusChanged: false,
        diagnostics: [mappingFinding(code, message)],
        truncated: false,
    });

    if (!isOwnedMapping(mapping)) {
        return refuse(MAPPING_STATUS.invalid, TRANSACTION_CODE.mappingInvalid, 'the mapping was not published by the transaction layer, so the positions it binds are unverified; the mapping is refused rather than applied.');
    }

    const state = MAPPING_STATE.get(mapping as Record<string, unknown>);

    if (state === undefined) {
        return refuse(MAPPING_STATUS.invalid, TRANSACTION_CODE.mappingInvalid, 'the mapping carries no bound snapshots; a mapping is only usable through the transaction layer that published it.');
    }

    const optionFaults = allowanceRecordShapeFaults(options, 'the mapping options', MAP_SELECTION_OPTION_KEYS, 'settings.invalid');

    if (optionFaults.length > 0) {
        return {
            status: MAPPING_STATUS.invalid,
            selection: null,
            direction: '',
            collapsed: false,
            anchorChanged: false,
            focusChanged: false,
            diagnostics: optionFaults,
            truncated: false,
        };
    }

    let suppliedTarget: unknown = null;
    let suppliedNormalize: unknown = null;

    if (options !== null && options !== undefined) {
        const optionFields = captureFields(options as Record<string, unknown>, MAP_SELECTION_OPTION_KEYS);

        if (optionFields === null) {
            return refuse(MAPPING_STATUS.invalid, TRANSACTION_CODE.optionsInvalid, 'the mapping options could not be read; an accessor or proxy trap that faults is refused rather than read again.');
        }

        suppliedTarget = optionFields.collapse;
        suppliedNormalize = optionFields.normalize;
    }

    let target = DEFAULT_COLLAPSE_TARGET;

    if (suppliedTarget !== null && suppliedTarget !== undefined) {
        if (suppliedTarget !== COLLAPSE_TARGET.anchor &&
            suppliedTarget !== COLLAPSE_TARGET.focus &&
            suppliedTarget !== COLLAPSE_TARGET.orderedStart &&
            suppliedTarget !== COLLAPSE_TARGET.orderedEnd) {
            return refuse(MAPPING_STATUS.invalid, TRANSACTION_CODE.selectionInvalid, 'a collapse target must be one of the four documented collapse operations; the supplied value is refused rather than ignored.');
        }

        target = suppliedTarget as string;
    }

    if (suppliedNormalize !== null && suppliedNormalize !== undefined && typeof suppliedNormalize !== 'boolean') {
        return refuse(MAPPING_STATUS.invalid, 'settings.invalid', 'caret normalization is requested explicitly with a boolean; the supplied value is refused rather than assumed.');
    }

    if (!isPlainSelection(selection)) {
        return refuse(MAPPING_STATUS.invalid, TRANSACTION_CODE.selectionInvalid, 'a mapped selection must carry an anchor and a focus, each a snapshot-qualified position.');
    }

    const supplied = selection as Record<string, unknown>;

    // One read of each endpoint: the fault code and the engine's own endpoints both use these captures.
    const anchorCapture = capturePositionFields(supplied.anchor);
    const focusCapture = capturePositionFields(supplied.focus);
    const anchor = anchorCapture === null ? null : normalizeCapturedPosition(anchorCapture);
    const focus = focusCapture === null ? null : normalizeCapturedPosition(focusCapture);

    if (anchor === null || focus === null) {
        const faulty = anchor === null ? anchorCapture : focusCapture;

        return refuse(MAPPING_STATUS.invalid, positionFaultCode(faulty), 'a mapped selection endpoint must name a snapshot-qualified container, a code-point offset and a supported affinity.');
    }

    if (anchor.container.snapshotId !== state.origin.identity || focus.container.snapshotId !== state.origin.identity) {
        return refuse(MAPPING_STATUS.mismatch, TRANSACTION_CODE.addressForeign, 'the selection belongs to a different snapshot than the one this mapping was built from; it is refused rather than rebased.');
    }

    const originSelection = frozenSelection(anchor, focus);
    const provenance = createSelection(state.origin, originSelection.anchor, originSelection.focus);

    if (provenance.status !== SELECTION_STATUS.ok) {
        return {
            status: provenance.status,
            selection: null,
            direction: '',
            collapsed: false,
            anchorChanged: false,
            focusChanged: false,
            diagnostics: provenance.diagnostics,
            truncated: provenance.truncated,
        };
    }

    // AD-05: a logically collapsed selection maps as one caret, using focus affinity by default, and
    // its mapped endpoints stay logically collapsed.
    if (provenance.collapsed) {
        const collapsed = collapseSelection(state.origin, originSelection, target, null);

        if (collapsed.status !== SELECTION_STATUS.ok) {
            return {
                status: collapsed.status,
                selection: null,
                direction: '',
                collapsed: false,
                anchorChanged: false,
                focusChanged: false,
                diagnostics: collapsed.diagnostics,
                truncated: collapsed.truncated,
            };
        }

        const mapped = mapPosition(mapping, collapsed.position, null);

        if (mapped.status !== MAPPING_STATUS.ok) {
            return {
                status: mapped.status,
                selection: null,
                direction: '',
                collapsed: false,
                anchorChanged: false,
                focusChanged: false,
                diagnostics: mapped.diagnostics,
                truncated: mapped.truncated,
            };
        }

        let caret = mapped.position as DocumentPosition;

        // M14.1-F04: normalization is explicit and never silent. When the caller asks for it, the
        // collapsed selection maps as ONE caret, that caret is normalized against the RESULT snapshot,
        // and both endpoints take the normalized position, so the selection stays logically collapsed
        // at the caret normalization chose. When normalize is omitted or false, the logical mapped
        // position is returned without implicit snapping.
        if (suppliedNormalize === true) {
            const normalized = normalizePosition(state.result, caret, null);

            if (normalized.status !== SELECTION_STATUS.ok) {
                return {
                    status: normalized.status,
                    selection: null,
                    direction: '',
                    collapsed: false,
                    anchorChanged: false,
                    focusChanged: false,
                    diagnostics: normalized.diagnostics,
                    truncated: normalized.truncated,
                };
            }

            caret = normalized.position as DocumentPosition;
        }

        const resultSelection = frozenSelection(caret, caret);
        const range = getSelectionRange(state.result, resultSelection);

        return {
            status: MAPPING_STATUS.ok,
            selection: resultSelection,
            direction: range.collapsed ? SELECTION_DIRECTION.collapsed : range.direction,
            collapsed: range.collapsed,
            anchorChanged: positionChanged(anchor, caret),
            focusChanged: positionChanged(focus, caret),
            diagnostics: [],
            truncated: false,
        };
    }

    const mappedAnchor = mapPosition(mapping, originSelection.anchor, null);
    const mappedFocus = mapPosition(mapping, originSelection.focus, null);

    if (mappedAnchor.status !== MAPPING_STATUS.ok || mappedFocus.status !== MAPPING_STATUS.ok) {
        const failed = mappedAnchor.status !== MAPPING_STATUS.ok ? mappedAnchor : mappedFocus;

        return {
            status: failed.status,
            selection: null,
            direction: '',
            collapsed: false,
            anchorChanged: false,
            focusChanged: false,
            diagnostics: failed.diagnostics,
            truncated: failed.truncated,
        };
    }

    let anchorMapped = mappedAnchor.position as DocumentPosition;
    let focusMapped = mappedFocus.position as DocumentPosition;

    // AD-05: normalization is never silent. It is applied only when the caller asks for it, through
    // the accepted selection contract, against the result snapshot.
    if (suppliedNormalize === true) {
        const anchorNormalized = normalizePosition(state.result, anchorMapped, null);
        const focusNormalized = normalizePosition(state.result, focusMapped, null);

        if (anchorNormalized.status !== SELECTION_STATUS.ok || focusNormalized.status !== SELECTION_STATUS.ok) {
            const failed = anchorNormalized.status !== SELECTION_STATUS.ok ? anchorNormalized : focusNormalized;

            return {
                status: failed.status,
                selection: null,
                direction: '',
                collapsed: false,
                anchorChanged: false,
                focusChanged: false,
                diagnostics: failed.diagnostics,
                truncated: failed.truncated,
            };
        }

        anchorMapped = anchorNormalized.position as DocumentPosition;
        focusMapped = focusNormalized.position as DocumentPosition;
    }

    const resultSelection = frozenSelection(anchorMapped, focusMapped);
    const derived = createSelection(state.result, resultSelection.anchor, resultSelection.focus);

    if (derived.status !== SELECTION_STATUS.ok) {
        return {
            status: derived.status,
            selection: null,
            direction: '',
            collapsed: false,
            anchorChanged: false,
            focusChanged: false,
            diagnostics: derived.diagnostics,
            truncated: derived.truncated,
        };
    }

    // The change flags compare the SUPPLIED endpoint with the endpoint the mapping answers, after
    // normalization has run, so a caret normalization that moves an endpoint is reported as a change.
    return {
        status: MAPPING_STATUS.ok,
        selection: resultSelection,
        direction: derived.direction,
        collapsed: derived.collapsed,
        anchorChanged: positionChanged(anchor, anchorMapped),
        focusChanged: positionChanged(focus, focusMapped),
        diagnostics: [],
        truncated: false,
    };
}

function isPlainSelection(candidate: unknown): boolean {
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
        return false;
    }

    const prototype = Object.getPrototypeOf(candidate);

    return prototype === Object.prototype || prototype === null;
}

/**
 * A mapped selection, with the engine's own copies of both endpoints and their container addresses
 * (M14.1-F03). Nothing the returned selection holds is a caller-owned object.
 */
function frozenSelection(anchor: DocumentPosition, focus: DocumentPosition): DocumentSelection {
    return Object.freeze({
        anchor: frozenEndpoint(anchor),
        focus: frozenEndpoint(focus),
    }) as unknown as DocumentSelection;
}

/** One endpoint of a mapped selection, with the engine's own copy of its container address. */
function frozenEndpoint(position: DocumentPosition): DocumentPosition {
    return Object.freeze({
        container: ownedAddress(position.container),
        offset: position.offset,
        affinity: position.affinity,
    }) as unknown as DocumentPosition;
}
