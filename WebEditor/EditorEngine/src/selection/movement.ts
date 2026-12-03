// WE-M1.3 (WE-M1.3.3, AD-03, AD-05): caret movement.
//
// Movement is by extended grapheme clusters and steps over atomic inline occurrences, and it crosses
// text-bearing containers in story order. There is no visual left/right navigation, no line wrapping,
// no vertical movement and nothing else layout-dependent: this layer never sees a box. A caret that
// would leave the document is a typed boundary outcome, never a wrapped-around position.
import { Snapshot } from '../snapshot/snapshot';
import { DocumentPosition, MAX_CURSOR_STEPS, MOVE_DIRECTION, MOVE_OPTION_KEYS, POSITION_AFFINITY, PositionResult, SELECTION_CODE, SELECTION_STATUS } from './types';
import { StoryEntry, caretAt, caretOffsetsOf, storyIndexOf, textEntryForAddress } from './story';
import { suppliedPosition } from './position';
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { rejectInvalidAllowanceRecord } from '../validation/limits';
import { frozenSnapshotAddress } from '../traversal/types';

function refusalFinding(code: string, message: string): Finding {
    return { code, severity: SEVERITY_ERROR, message, path: null };
}

/** The caret offset one grapheme unit away inside the same container, or -1 at the container edge. */
function stepWithinCaret(caret: Uint32Array, offset: number, forward: boolean): number {
    if (forward) {
        let low = 0;
        let high = caret.length - 1;
        let found = -1;

        while (low <= high) {
            const middle = (low + high) >> 1;

            if (caret[middle] > offset) {
                found = caret[middle];
                high = middle - 1;
                continue;
            }

            low = middle + 1;
        }

        return found;
    }

    let low = 0;
    let high = caret.length - 1;
    let found = -1;

    while (low <= high) {
        const middle = (low + high) >> 1;

        if (caret[middle] < offset) {
            found = caret[middle];
            low = middle + 1;
            continue;
        }

        high = middle - 1;
    }

    return found;
}

export function moveCursor(snapshot: Snapshot, position: unknown, direction: unknown, options: unknown): PositionResult {
    const recordFaults = rejectInvalidAllowanceRecord(options, 'the movement options', MOVE_OPTION_KEYS, SELECTION_CODE.optionsInvalid);

    if (recordFaults.length > 0) {
        return { status: SELECTION_STATUS.invalid, position: null, diagnostics: recordFaults, truncated: false };
    }

    if (direction !== MOVE_DIRECTION.forward && direction !== MOVE_DIRECTION.backward) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.cursorBoundary, 'cursor movement is forward or backward; there is no visual, vertical or layout-dependent navigation.')],
            truncated: false,
        };
    }

    const record = options === null || options === undefined ? {} : options as Record<string, unknown>;
    const requested = record.steps;
    let steps = 1;

    if (requested !== null && requested !== undefined) {
        if (typeof requested !== 'number' || !Number.isSafeInteger(requested) || requested < 0 || requested > MAX_CURSOR_STEPS) {
            return {
                status: SELECTION_STATUS.invalid,
                position: null,
                diagnostics: [refusalFinding(SELECTION_CODE.offsetInvalid, 'a step count must be a safe integer between 0 and ' + MAX_CURSOR_STEPS + '.')],
                truncated: false,
            };
        }

        steps = requested as number;
    }

    const supplied = suppliedPosition(position);

    if (supplied === null) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'a cursor position must carry a qualified container, a nonnegative code-point offset, and an affinity.')],
            truncated: false,
        };
    }

    const index = storyIndexOf(snapshot);
    const entry = textEntryForAddress(index, supplied.container);

    if (entry === null) {
        return {
            status: SELECTION_STATUS.refused,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.containerNotTextBearing, 'a cursor only moves inside a text-bearing container.')],
            truncated: false,
        };
    }

    if (supplied.offset > entry.logicalLength) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.offsetInvalid, 'the offset is past the container\'s logical length.')],
            truncated: false,
        };
    }

    const caret = caretOffsetsOf(entry);

    if (caret === null) {
        return {
            status: SELECTION_STATUS.refused,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.segmenterUnavailable, 'the runtime offers no grapheme segmenter, so caret movement refuses rather than moving by code points.')],
            truncated: false,
        };
    }

    // A caret inside a cluster is a valid logical position but not an interactive one: movement
    // refuses rather than normalizing silently, and the answer names the explicit normalization.
    if (!caretAt(entry, supplied.offset)) {
        return {
            status: SELECTION_STATUS.refused,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.cursorNotCaret, 'the offset ' + supplied.offset + ' is inside a grapheme cluster; normalize the caret explicitly before moving it.')],
            truncated: false,
        };
    }

    let at = entry;
    let offset = supplied.offset;
    let caretCache: Uint32Array | null = caret;
    let found = false;

    for (let step = 0; step < steps; step += 1) {
        const forward = direction === MOVE_DIRECTION.forward;

        if (caretCache === null) {
            return {
                status: SELECTION_STATUS.refused,
                position: null,
                diagnostics: [refusalFinding(SELECTION_CODE.segmenterUnavailable, 'the runtime offers no grapheme segmenter, so caret movement refuses rather than moving by code points.')],
                truncated: false,
            };
        }

        const next = stepWithinCaret(caretCache, offset, forward);

        if (next >= 0) {
            offset = next;
            continue;
        }

        const neighbourOrdinal = forward ? at.nextTextEntry : at.previousTextEntry;

        if (neighbourOrdinal < 0) {
            return {
                status: SELECTION_STATUS.boundary,
                position: null,
                diagnostics: [refusalFinding(SELECTION_CODE.cursorBoundary, 'the caret is at the ' + (forward ? 'end' : 'start') + ' of the document story; movement off the document is refused rather than wrapped.')],
                truncated: false,
            };
        }

        at = index.entries[neighbourOrdinal];
        caretCache = caretOffsetsOf(at);

        if (caretCache === null) {
            return {
                status: SELECTION_STATUS.refused,
                position: null,
                diagnostics: [refusalFinding(SELECTION_CODE.segmenterUnavailable, 'the runtime offers no grapheme segmenter, so caret movement refuses rather than moving by code points.')],
                truncated: false,
            };
        }

        offset = forward ? 0 : at.logicalLength;
        found = true;
    }

    // A zero-step move is the documented identity: the starting position comes back unchanged,
    // affinity included.
    const affinity = steps === 0 ? supplied.affinity : direction === MOVE_DIRECTION.forward ? POSITION_AFFINITY.downstream : POSITION_AFFINITY.upstream;

    return {
        status: SELECTION_STATUS.ok,
        position: Object.freeze({
            container: frozenSnapshotAddress(at.address.snapshotId, at.address.path),
            offset,
            affinity,
        }) as unknown as DocumentPosition,
        diagnostics: [],
        truncated: false,
    };
}
