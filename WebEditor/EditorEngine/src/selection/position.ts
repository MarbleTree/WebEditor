// WE-M1.3 (WE-M1.3.2, AD-01, AD-02, AD-05): position creation, resolution and comparison.
//
// A position is a container-relative code-point offset inside one snapshot's text-bearing container.
// Its snapshot identity is inherited from its SnapshotAddress and is never duplicated. Positions are
// immutable, malformed input refuses through a typed outcome, and a foreign address refuses with the
// existing snapshot-mismatch status rather than resolving against this snapshot's content.
import { Snapshot } from '../snapshot/snapshot';
import { SnapshotSurface } from '../snapshot/surface';
import { InlineContentOutcome } from '../snapshot/types';
import { SnapshotAddress, structuralPathsEqual, frozenSnapshotAddress, isSnapshotAddress } from '../traversal/types';
import { ancestorAddressesOf } from '../traversal/address';
import {
    ContainerContext,
    DocumentPosition,
    GraphemeContext,
    InlineContext,
    NormalizationResult,
    POSITION_AFFINITY,
    POSITION_OPTION_KEYS,
    PositionComparisonResult,
    PositionContext,
    PositionContextResult,
    PositionResult,
    SELECTION_CODE,
    SELECTION_STATUS,
} from './types';
import { StoryEntry, caretAt, caretOffsetsOf, segmentBoundaries, segmentCovering, storyIndexOf, textEntryForAddress } from './story';
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { rejectInvalidAllowanceRecord } from '../validation/limits';

/** A caller-supplied position, proved at runtime rather than trusted at compile time. */
export function suppliedPosition(candidate: unknown): DocumentPosition | null {
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
        return null;
    }

    const record = candidate as Record<string, unknown>;

    if (!isSnapshotAddress(record.container)) {
        return null;
    }

    if (typeof record.offset !== 'number' || !Number.isSafeInteger(record.offset) || record.offset < 0) {
        return null;
    }

    if (record.affinity !== POSITION_AFFINITY.upstream && record.affinity !== POSITION_AFFINITY.downstream) {
        return null;
    }

    return {
        container: record.container as SnapshotAddress,
        offset: record.offset as number,
        affinity: record.affinity as string,
    };
}

function suppliedOffset(record: Record<string, unknown>): number | null {
    const offset = record.offset;

    if (offset === null || offset === undefined) {
        return 0;
    }

    if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
        return null;
    }

    return offset;
}

function suppliedAffinity(record: Record<string, unknown>): string | null {
    const affinity = record.affinity;

    if (affinity === null || affinity === undefined) {
        return POSITION_AFFINITY.downstream;
    }

    if (affinity === POSITION_AFFINITY.upstream || affinity === POSITION_AFFINITY.downstream) {
        return affinity as string;
    }

    return null;
}

function refusalFinding(code: string, message: string): Finding {
    return { code, severity: SEVERITY_ERROR, message, path: null };
}

/** The frozen position the engine hands out: the engine's own address copy, never the caller's. */
export function frozenPosition(address: SnapshotAddress, offset: number, affinity: string): DocumentPosition {
    return Object.freeze({
        container: frozenSnapshotAddress(address.snapshotId, address.path),
        offset,
        affinity,
    }) as unknown as DocumentPosition;
}

interface PositionTarget {
    status: string;
    entry: StoryEntry | null;
    offset: number;
    affinity: string;
    address: SnapshotAddress | null;
    diagnostics: Finding[];
}

/**
 * Prove a caller's position against this snapshot before any derived state is read. The answer says
 * which container the position names, or why it does not: an unusable address, an absent location, a
 * container the profile gives no text positions to, or an offset past the container's logical length.
 * Every entry point that takes a position classifies through this one read, so a foreign address
 * always answers with the existing snapshot-mismatch status (WE-M1.3-R1 M13-F04).
 */
export function locate(snapshot: SnapshotSurface, position: DocumentPosition): PositionTarget {
    const entry = textEntryForAddress(storyIndexOf(snapshot), position.container);

    if (entry !== null) {
        if (position.offset > entry.logicalLength) {
            return {
                status: SELECTION_STATUS.invalid,
                entry: null,
                offset: position.offset,
                affinity: position.affinity,
                address: null,
                diagnostics: [
                    refusalFinding(
                        SELECTION_CODE.offsetInvalid,
                        'the offset ' + position.offset + ' is past the logical length ' + entry.logicalLength + ' of the container; a container of length N has offsets 0 through N.',
                    ),
                ],
            };
        }

        return {
            status: SELECTION_STATUS.ok,
            entry,
            offset: position.offset,
            affinity: position.affinity,
            address: entry.address,
            diagnostics: [],
        };
    }

    // The address names no text-bearing container. One read says which kind of refusal this is, so a
    // foreign address keeps the snapshot-mismatch status and a non-text container says so itself.
    const read: InlineContentOutcome = snapshot.inlineContentOf(position.container);

    if (read.status !== 'found') {
        return {
            status: read.status,
            entry: null,
            offset: position.offset,
            affinity: position.affinity,
            address: null,
            diagnostics: [
                refusalFinding(
                    SELECTION_CODE.containerUnresolved,
                    'the address does not name an occurrence this snapshot holds, so no position can be taken in it.',
                ),
            ],
        };
    }

    return {
        status: SELECTION_STATUS.refused,
        entry: null,
        offset: position.offset,
        affinity: position.affinity,
        address: null,
        diagnostics: [
            refusalFinding(
                SELECTION_CODE.containerNotTextBearing,
                'the occurrence is a ' + (read.kind === 'block' ? read.blockType : read.kind) + ' container; the flow profile gives it no interior text positions.',
            ),
        ],
    };
}

/** The inline occurrence a boundary attaches to, chosen by affinity at an ambiguous boundary. */
interface OccurrenceSide {
    inline: InlineContext | null;
    runRelativeOffset: number;
}

function occurrenceSide(entry: StoryEntry, offset: number, affinity: string): OccurrenceSide {
    const prefix = entry.prefix;
    const downstream = affinity === POSITION_AFFINITY.downstream;
    let chosen = -1;

    if (downstream) {
        for (let index = 0; index < entry.occurrences.length; index += 1) {
            if (prefix[index] <= offset && prefix[index + 1] > offset) {
                chosen = index;
                break;
            }
        }
    } else {
        for (let index = entry.occurrences.length - 1; index >= 0; index -= 1) {
            if (prefix[index] < offset && prefix[index + 1] >= offset) {
                chosen = index;
                break;
            }
        }
    }

    if (chosen < 0) {
        return { inline: null, runRelativeOffset: 0 };
    }

    const occurrence = entry.occurrences[chosen];

    return {
        inline: Object.freeze({
            address: occurrence.address,
            index: occurrence.index,
            type: occurrence.type,
            kind: occurrence.kind,
            startOffset: prefix[chosen],
            endOffset: prefix[chosen + 1],
            marks: occurrence.marks,
            atomic: occurrence.type !== 'text',
        }) as unknown as InlineContext,
        runRelativeOffset: offset - prefix[chosen],
    };
}

function adjacentSides(entry: StoryEntry, offset: number): { before: InlineContext | null; after: InlineContext | null } {
    const before = occurrenceSide(entry, offset, POSITION_AFFINITY.upstream);
    const after = occurrenceSide(entry, offset, POSITION_AFFINITY.downstream);

    return { before: before.inline, after: after.inline };
}

/** The cluster an offset sits strictly inside, in container-relative code points. */
function clusterAround(entry: StoryEntry, offset: number): GraphemeContext | null {
    const segment = segmentCovering(entry, offset, true);

    if (segment === null) {
        return null;
    }

    const boundaries = segmentBoundaries(entry, segment);

    if (boundaries === null) {
        return null;
    }

    let start = segment.startOffset;
    let end = segment.endOffset;

    for (let index = 0; index < boundaries.length; index += 1) {
        const value = boundaries[index];

        if (value <= offset) {
            start = value;
            continue;
        }

        end = value;
        break;
    }

    return Object.freeze({ startOffset: start, endOffset: end }) as unknown as GraphemeContext;
}

export function createPosition(snapshot: Snapshot, options: unknown): PositionResult {
    const recordFaults = rejectInvalidAllowanceRecord(options, 'the position options', POSITION_OPTION_KEYS, SELECTION_CODE.optionsInvalid);

    if (recordFaults.length > 0) {
        return { status: SELECTION_STATUS.invalid, position: null, diagnostics: recordFaults, truncated: false };
    }

    const record = options === null || options === undefined ? {} : options as Record<string, unknown>;
    const container = record['container'];
    const offset = suppliedOffset(record);
    const affinity = suppliedAffinity(record);

    if (offset === null) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.offsetInvalid, 'an offset must be a nonnegative safe integer of code points.')],
            truncated: false,
        };
    }

    if (affinity === null) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.affinityInvalid, 'affinity must be upstream or downstream; any other value is refused rather than guessed.')],
            truncated: false,
        };
    }

    if (container === null || container === undefined || !isSnapshotAddress(container)) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.addressInvalid, 'a container must be a snapshot-qualified address, never a bare structural path.')],
            truncated: false,
        };
    }

    const located = locate(snapshot, { container: container as SnapshotAddress, offset, affinity });

    if (located.status !== SELECTION_STATUS.ok) {
        return { status: located.status, position: null, diagnostics: located.diagnostics, truncated: false };
    }

    return {
        status: SELECTION_STATUS.ok,
        position: frozenPosition(located.address as SnapshotAddress, located.offset, located.affinity),
        diagnostics: [],
        truncated: false,
    };
}

export function resolvePosition(snapshot: SnapshotSurface, position: unknown): PositionContextResult {
    const supplied = suppliedPosition(position);

    if (supplied === null) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            context: null,
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'a position must carry a qualified container, a nonnegative code-point offset, and an affinity.')],
            truncated: false,
        };
    }

    const located = locate(snapshot, supplied);

    if (located.status !== SELECTION_STATUS.ok) {
        return {
            status: located.status,
            position: null,
            context: null,
            diagnostics: located.diagnostics,
            truncated: false,
        };
    }

    const entry = located.entry as StoryEntry;
    const offset = located.offset;
    const affinity = located.affinity;
    const sides = adjacentSides(entry, offset);
    const owning = affinity === POSITION_AFFINITY.downstream ? sides.after : sides.before;
    const caret = caretAt(entry, offset);

    return {
        status: SELECTION_STATUS.ok,
        position: frozenPosition(entry.address, offset, affinity),
        context: Object.freeze({
            container: Object.freeze({
                address: entry.address,
                blockType: entry.blockType,
                contentId: entry.contentId,
                storyIndex: entry.textIndex,
                logicalLength: entry.logicalLength,
                ancestors: Object.freeze(ancestorAddressesOf(entry.address)),
            }) as unknown as ContainerContext,
            inline: owning,
            before: sides.before,
            after: sides.after,
            runRelativeOffset: owning === null ? 0 : offset - owning.startOffset,
            marks: owning === null ? [] : owning.marks,
            grapheme: clusterAround(entry, offset),
            caret,
            atContainerStart: offset === 0,
            atContainerEnd: offset === entry.logicalLength,
        }) as unknown as PositionContext,
        diagnostics: [],
        truncated: false,
    };
}

export function comparePositions(snapshot: Snapshot, first: unknown, second: unknown): PositionComparisonResult {
    const firstPosition = suppliedPosition(first);
    const secondPosition = suppliedPosition(second);

    if (firstPosition === null || secondPosition === null) {
        return {
            status: SELECTION_STATUS.invalid,
            order: 0,
            logicalEqual: false,
            exactEqual: false,
            sameContainer: false,
            firstStoryIndex: -1,
            secondStoryIndex: -1,
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'both operands must be positions.')],
            truncated: false,
        };
    }

    const firstLocated = locate(snapshot, firstPosition);
    const secondLocated = locate(snapshot, secondPosition);

    if (firstLocated.status !== SELECTION_STATUS.ok || secondLocated.status !== SELECTION_STATUS.ok) {
        const failed = firstLocated.status !== SELECTION_STATUS.ok ? firstLocated : secondLocated;

        return {
            status: failed.status,
            order: 0,
            logicalEqual: false,
            exactEqual: false,
            sameContainer: false,
            firstStoryIndex: -1,
            secondStoryIndex: -1,
            diagnostics: failed.diagnostics,
            truncated: false,
        };
    }

    const firstEntry = firstLocated.entry as StoryEntry;
    const secondEntry = secondLocated.entry as StoryEntry;
    const sameContainer = structuralPathsEqual(firstEntry.address.path, secondEntry.address.path);
    const logicalEqual = sameContainer && firstLocated.offset === secondLocated.offset;
    let order = 0;

    if (firstEntry.textIndex !== secondEntry.textIndex) {
        order = firstEntry.textIndex < secondEntry.textIndex ? -1 : 1;
    } else if (firstLocated.offset !== secondLocated.offset) {
        order = firstLocated.offset < secondLocated.offset ? -1 : 1;
    }

    return {
        status: SELECTION_STATUS.ok,
        order,
        logicalEqual,
        exactEqual: logicalEqual && firstPosition.affinity === secondPosition.affinity,
        sameContainer,
        firstStoryIndex: firstEntry.textIndex,
        secondStoryIndex: secondEntry.textIndex,
        diagnostics: [],
        truncated: false,
    };
}

export function normalizePosition(snapshot: Snapshot, position: unknown, options: unknown): NormalizationResult {
    const recordFaults = rejectInvalidAllowanceRecord(options, 'the normalization options', ['direction'], SELECTION_CODE.optionsInvalid);

    if (recordFaults.length > 0) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            alreadyCaret: false,
            snappedDirection: '',
            diagnostics: recordFaults,
            truncated: false,
        };
    }

    const supplied = suppliedPosition(position);

    if (supplied === null) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            alreadyCaret: false,
            snappedDirection: '',
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'a position must carry a qualified container, a nonnegative code-point offset, and an affinity.')],
            truncated: false,
        };
    }

    const record = options === null || options === undefined ? {} : options as Record<string, unknown>;
    const requested = record.direction;
    let direction = supplied.affinity;

    if (requested !== null && requested !== undefined) {
        if (requested !== POSITION_AFFINITY.upstream && requested !== POSITION_AFFINITY.downstream) {
            return {
                status: SELECTION_STATUS.invalid,
                position: null,
                alreadyCaret: false,
                snappedDirection: '',
                diagnostics: [refusalFinding(SELECTION_CODE.affinityInvalid, 'a normalization direction must be upstream or downstream.')],
                truncated: false,
            };
        }

        direction = requested as string;
    }

    const located = locate(snapshot, supplied);

    if (located.status !== SELECTION_STATUS.ok) {
        return {
            status: located.status,
            position: null,
            alreadyCaret: false,
            snappedDirection: '',
            diagnostics: located.diagnostics,
            truncated: false,
        };
    }

    const entry = located.entry as StoryEntry;
    const caret = caretOffsetsOf(entry);

    if (caret === null) {
        return {
            status: SELECTION_STATUS.refused,
            position: null,
            alreadyCaret: false,
            snappedDirection: '',
            diagnostics: [refusalFinding(SELECTION_CODE.segmenterUnavailable, 'the runtime offers no grapheme segmenter, so caret normalization refuses rather than moving by code points.')],
            truncated: false,
        };
    }

    const offset = located.offset;
    let low = 0;
    let high = caret.length - 1;
    let below = -1;
    let above = -1;

    while (low <= high) {
        const middle = (low + high) >> 1;
        const value = caret[middle];

        if (value === offset) {
            return {
                status: SELECTION_STATUS.ok,
                position: frozenPosition(entry.address, offset, supplied.affinity),
                alreadyCaret: true,
                snappedDirection: '',
                diagnostics: [],
                truncated: false,
            };
        }

        if (value < offset) {
            below = value;
            low = middle + 1;
            continue;
        }

        above = value;
        high = middle - 1;
    }

    // A caret at the very edge of the container has no boundary in the requested direction, so the
    // snap takes the other one and the answer names the direction it actually took.
    const forward = direction === POSITION_AFFINITY.downstream;
    const snapped = (forward ? above : below) >= 0 ? (forward ? above : below) : (forward ? below : above);
    const snappedDirection = (forward ? above : below) >= 0 ? direction : direction === POSITION_AFFINITY.downstream ? POSITION_AFFINITY.upstream : POSITION_AFFINITY.downstream;

    return {
        status: SELECTION_STATUS.ok,
        position: frozenPosition(entry.address, snapped, snappedDirection),
        alreadyCaret: false,
        snappedDirection,
        diagnostics: [],
        truncated: false,
    };
}
