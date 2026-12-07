// WE-M1.3 (WE-M1.3.4, AD-06, AD-07): selections and ordered ranges.
//
// A selection keeps its anchor and focus exactly as the caller supplied them, and the ordered range
// is derived separately, so direction and extent stay independent facts. A selection is logically
// collapsed when its endpoints name the same boundary even if their affinities differ. Content is
// returned as ordered story spans: every fragment keeps its own source address and logical
// boundaries, and the document is never flattened into one global offset space. Nothing here makes a
// modified document, clipboard markup, or a mutation operation.
import { SnapshotSurface } from '../snapshot/surface';
import {
    COLLAPSE_TARGET,
    DocumentPosition,
    DocumentSelection,
    OccurrenceSpan,
    POSITION_AFFINITY,
    RangeResult,
    SELECTION_CODE,
    SELECTION_DIRECTION,
    SELECTION_STATUS,
    SelectionContentResult,
    SelectionFragment,
    SelectionResult,
    SELECT_RANGE_OPTION_KEYS,
    COLLAPSE_OPTION_KEYS,
    BoundaryRecord,
    PositionResult,
    MAX_SELECTION_FRAGMENTS,
    MAX_SELECTION_SPANS,
    MAX_SELECTION_BOUNDARIES,
} from './types';
import { StoryEntry, StoryIndex, storyIndexOf, textEntryForAddress } from './story';
import { suppliedPosition } from './position';
import { structuralPathsEqual, SnapshotAddress } from '../traversal/types';
import { ancestorAddressesOf } from '../traversal/address';
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { rejectInvalidAllowanceRecord } from '../validation/limits';

function refusalFinding(code: string, message: string): Finding {
    return { code, severity: SEVERITY_ERROR, message, path: null };
}

/** A caller-supplied selection, proved at runtime. The endpoints are kept exactly as supplied. */
function suppliedSelection(candidate: unknown): DocumentSelection | null {
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
        return null;
    }

    const record = candidate as Record<string, unknown>;
    const anchor = suppliedPosition(record.anchor);
    const focus = suppliedPosition(record.focus);

    if (anchor === null || focus === null) {
        return null;
    }

    return { anchor, focus };
}

interface LocatedPair {
    status: string;
    anchor: StoryEntry | null;
    focus: StoryEntry | null;
    anchorOffset: number;
    focusOffset: number;
    selection: DocumentSelection | null;
    diagnostics: Finding[];
}

/** Prove both endpoints against this snapshot before any story state is read. */
function locatePair(snapshot: SnapshotSurface, selection: DocumentSelection): LocatedPair {
    const index = storyIndexOf(snapshot);
    const anchorEntry = textEntryForAddress(index, selection.anchor.container);
    const focusEntry = textEntryForAddress(index, selection.focus.container);

    if (anchorEntry === null || focusEntry === null) {
        const offending = anchorEntry === null ? selection.anchor.container : selection.focus.container;
        const read = snapshot.inlineContentOf(offending);

        if (read.status !== 'found') {
            return {
                status: read.status,
                anchor: null,
                focus: null,
                anchorOffset: 0,
                focusOffset: 0,
                selection: null,
                diagnostics: [refusalFinding(SELECTION_CODE.containerUnresolved, 'an endpoint does not name an occurrence this snapshot holds.')],
            };
        }

        return {
            status: SELECTION_STATUS.refused,
            anchor: null,
            focus: null,
            anchorOffset: 0,
            focusOffset: 0,
            selection: null,
            diagnostics: [refusalFinding(SELECTION_CODE.containerNotTextBearing, 'an endpoint names a container the flow profile gives no text positions to.')],
        };
    }

    if (selection.anchor.offset > anchorEntry.logicalLength || selection.focus.offset > focusEntry.logicalLength) {
        return {
            status: SELECTION_STATUS.invalid,
            anchor: null,
            focus: null,
            anchorOffset: 0,
            focusOffset: 0,
            selection: null,
            diagnostics: [refusalFinding(SELECTION_CODE.offsetInvalid, 'an endpoint offset is past the logical length of its own container.')],
        };
    }

    return {
        status: SELECTION_STATUS.ok,
        anchor: anchorEntry,
        focus: focusEntry,
        anchorOffset: selection.anchor.offset,
        focusOffset: selection.focus.offset,
        // The endpoints keep the caller's offset and affinity exactly as supplied, but the address is
        // the snapshot's own frozen copy, so a caller cannot reach the object the engine holds.
        selection: Object.freeze({
            anchor: Object.freeze({
                container: anchorEntry.address,
                offset: selection.anchor.offset,
                affinity: selection.anchor.affinity,
            }) as unknown as DocumentPosition,
            focus: Object.freeze({
                container: focusEntry.address,
                offset: selection.focus.offset,
                affinity: selection.focus.affinity,
            }) as unknown as DocumentPosition,
        }) as unknown as DocumentSelection,
        diagnostics: [],
    };
}

/** The ordered pair of endpoints: story order first, then the offset inside the container. */
interface OrderedEnds {
    status: string;
    startEntry: StoryEntry | null;
    endEntry: StoryEntry | null;
    startOffset: number;
    endOffset: number;
    direction: string;
    collapsed: boolean;
    selection: DocumentSelection | null;
    diagnostics: Finding[];
}

function orderedEnds(snapshot: SnapshotSurface, selection: DocumentSelection): OrderedEnds {
    const located = locatePair(snapshot, selection);

    if (located.status !== SELECTION_STATUS.ok) {
        return {
            status: located.status,
            startEntry: null,
            endEntry: null,
            startOffset: 0,
            endOffset: 0,
            direction: '',
            collapsed: false,
            selection: null,
            diagnostics: located.diagnostics,
        };
    }

    const anchorEntry = located.anchor as StoryEntry;
    const focusEntry = located.focus as StoryEntry;
    const sameContainer = structuralPathsEqual(anchorEntry.address.path, focusEntry.address.path);
    const collapsed = sameContainer && located.anchorOffset === located.focusOffset;

    if (collapsed) {
        return {
            status: SELECTION_STATUS.ok,
            startEntry: anchorEntry,
            endEntry: focusEntry,
            startOffset: located.anchorOffset,
            endOffset: located.focusOffset,
            direction: SELECTION_DIRECTION.collapsed,
            collapsed: true,
            selection: located.selection,
            diagnostics: [],
        };
    }

    let forward = false;

    if (anchorEntry.textIndex !== focusEntry.textIndex) {
        forward = anchorEntry.textIndex < focusEntry.textIndex;
    } else {
        forward = located.anchorOffset < located.focusOffset;
    }

    return {
        status: SELECTION_STATUS.ok,
        startEntry: forward ? anchorEntry : focusEntry,
        endEntry: forward ? focusEntry : anchorEntry,
        startOffset: forward ? located.anchorOffset : located.focusOffset,
        endOffset: forward ? located.focusOffset : located.anchorOffset,
        direction: forward ? SELECTION_DIRECTION.forward : SELECTION_DIRECTION.backward,
        collapsed: false,
        selection: located.selection,
        diagnostics: [],
    };
}

function frozenSelectionOf(selection: DocumentSelection): DocumentSelection {
    return Object.freeze({
        anchor: Object.freeze({
            container: selection.anchor.container,
            offset: selection.anchor.offset,
            affinity: selection.anchor.affinity,
        }) as unknown as DocumentPosition,
        focus: Object.freeze({
            container: selection.focus.container,
            offset: selection.focus.offset,
            affinity: selection.focus.affinity,
        }) as unknown as DocumentPosition,
    }) as unknown as DocumentSelection;
}

export function createSelection(snapshot: SnapshotSurface, anchor: unknown, focus: unknown): SelectionResult {
    const anchorPosition = suppliedPosition(anchor);
    const focusPosition = suppliedPosition(focus);

    if (anchorPosition === null || focusPosition === null) {
        return {
            status: SELECTION_STATUS.invalid,
            selection: null,
            direction: '',
            collapsed: false,
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'a selection needs an anchor and a focus, each with a qualified container, a code-point offset, and an affinity.')],
            truncated: false,
        };
    }

    const supplied: DocumentSelection = { anchor: anchorPosition, focus: focusPosition };
    const located = locatePair(snapshot, supplied);

    if (located.status !== SELECTION_STATUS.ok) {
        return {
            status: located.status,
            selection: null,
            direction: '',
            collapsed: false,
            diagnostics: located.diagnostics,
            truncated: false,
        };
    }

    const ends = orderedEnds(snapshot, supplied);

    return {
        status: SELECTION_STATUS.ok,
        selection: located.selection,
        direction: ends.direction,
        collapsed: ends.collapsed,
        diagnostics: [],
        truncated: false,
    };
}

export function getSelectionRange(snapshot: SnapshotSurface, selection: unknown): RangeResult {
    const supplied = suppliedSelection(selection);

    if (supplied === null) {
        return {
            status: SELECTION_STATUS.invalid,
            start: null,
            end: null,
            direction: '',
            collapsed: false,
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'a selection needs an anchor and a focus position.')],
            truncated: false,
        };
    }

    const ends = orderedEnds(snapshot, supplied);

    if (ends.status !== SELECTION_STATUS.ok) {
        return {
            status: ends.status,
            start: null,
            end: null,
            direction: '',
            collapsed: false,
            diagnostics: ends.diagnostics,
            truncated: false,
        };
    }

    const startEntry = ends.startEntry as StoryEntry;
    const endEntry = ends.endEntry as StoryEntry;

    // The endpoint affinity is preserved by default: the ordered start keeps the affinity of whichever
    // endpoint came first, and a collapsed range keeps the anchor's affinity at the start and the focus's
    // at the end, which is what lets a caller see that only the affinity differs.
    const forward = ends.direction === SELECTION_DIRECTION.forward;
    const startAffinity = ends.collapsed ? supplied.anchor.affinity : (forward ? supplied.anchor.affinity : supplied.focus.affinity);
    const endAffinity = ends.collapsed ? supplied.focus.affinity : (forward ? supplied.focus.affinity : supplied.anchor.affinity);

    return {
        status: SELECTION_STATUS.ok,
        start: Object.freeze({
            container: startEntry.address,
            offset: ends.startOffset,
            affinity: startAffinity,
        }) as unknown as DocumentPosition,
        end: Object.freeze({
            container: endEntry.address,
            offset: ends.endOffset,
            affinity: endAffinity,
        }) as unknown as DocumentPosition,
        direction: ends.direction,
        collapsed: ends.collapsed,
        diagnostics: [],
        truncated: false,
    };
}

export function collapseSelection(snapshot: SnapshotSurface, selection: unknown, target: unknown, options: unknown): PositionResult {
    const recordFaults = rejectInvalidAllowanceRecord(options, 'the collapse options', COLLAPSE_OPTION_KEYS, SELECTION_CODE.optionsInvalid);

    if (recordFaults.length > 0) {
        return { status: SELECTION_STATUS.invalid, position: null, diagnostics: recordFaults, truncated: false };
    }

    if (target !== COLLAPSE_TARGET.anchor
        && target !== COLLAPSE_TARGET.focus
        && target !== COLLAPSE_TARGET.orderedStart
        && target !== COLLAPSE_TARGET.orderedEnd
    ) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'a collapse target must be anchor, focus, ordered-start or ordered-end.')],
            truncated: false,
        };
    }

    const supplied = suppliedSelection(selection);

    if (supplied === null) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'a selection needs an anchor and a focus position.')],
            truncated: false,
        };
    }

    const ends = orderedEnds(snapshot, supplied);

    if (ends.status !== SELECTION_STATUS.ok) {
        return { status: ends.status, position: null, diagnostics: ends.diagnostics, truncated: false };
    }

    const record = options === null || options === undefined ? {} : options as Record<string, unknown>;
    const override = record.affinity;

    if (override !== null && override !== undefined && override !== POSITION_AFFINITY.upstream && override !== POSITION_AFFINITY.downstream) {
        return {
            status: SELECTION_STATUS.invalid,
            position: null,
            diagnostics: [refusalFinding(SELECTION_CODE.affinityInvalid, 'an affinity override must be upstream or downstream.')],
            truncated: false,
        };
    }

    let entry: StoryEntry;
    let offset = 0;
    let affinity = '';

    if (target === COLLAPSE_TARGET.anchor) {
        entry = suppliedAnchorEntry(snapshot, supplied);
        offset = supplied.anchor.offset;
        affinity = supplied.anchor.affinity;
    } else if (target === COLLAPSE_TARGET.focus) {
        entry = suppliedFocusEntry(snapshot, supplied);
        offset = supplied.focus.offset;
        affinity = supplied.focus.affinity;
    } else if (target === COLLAPSE_TARGET.orderedStart) {
        entry = ends.startEntry as StoryEntry;
        offset = ends.startOffset;
        affinity = ends.collapsed ? supplied.anchor.affinity : (ends.direction === SELECTION_DIRECTION.forward ? supplied.anchor.affinity : supplied.focus.affinity);
    } else {
        entry = ends.endEntry as StoryEntry;
        offset = ends.endOffset;
        affinity = ends.collapsed ? supplied.focus.affinity : (ends.direction === SELECTION_DIRECTION.forward ? supplied.focus.affinity : supplied.anchor.affinity);
    }

    if (override === POSITION_AFFINITY.upstream || override === POSITION_AFFINITY.downstream) {
        affinity = override as string;
    }

    return {
        status: SELECTION_STATUS.ok,
        position: Object.freeze({
            container: (entry as StoryEntry).address,
            offset,
            affinity,
        }) as unknown as DocumentPosition,
        diagnostics: [],
        truncated: false,
    };
}

function suppliedAnchorEntry(snapshot: SnapshotSurface, selection: DocumentSelection): StoryEntry {
    return textEntryForAddress(storyIndexOf(snapshot), selection.anchor.container) as StoryEntry;
}

function suppliedFocusEntry(snapshot: SnapshotSurface, selection: DocumentSelection): StoryEntry {
    return textEntryForAddress(storyIndexOf(snapshot), selection.focus.container) as StoryEntry;
}

/** The first prefix index whose value is at least `value`, or the last index when none reaches it. */
function prefixIndexAtOrAbove(prefix: number[], value: number): number {
    let low = 0;
    let high = prefix.length - 1;

    while (low < high) {
        const middle = (low + high) >> 1;

        if (prefix[middle] < value) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }

    return low;
}

/** The first prefix index whose value is strictly above `value`, or the last index when none does. */
function prefixIndexAbove(prefix: number[], value: number): number {
    let low = 0;
    let high = prefix.length - 1;

    while (low < high) {
        const middle = (low + high) >> 1;

        if (prefix[middle] <= value) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }

    return low;
}

interface SpanWindow {
    /** First occurrence index the window can name, inclusive. */
    first: number;
    /** One past the last occurrence index the window can name, exclusive. */
    last: number;
}

/**
 * The occurrence-index range a fragment window can possibly name. The prefix is non-decreasing, so
 * each half of the coverage test is one binary search over it. Both the preflight count and the
 * enumeration traverse this same range with the same predicate, which is what keeps a counted span
 * from naming something the enumeration then declines to emit (WE-M1.3-R1 CP-01).
 */
function spanWindow(entry: StoryEntry, low: number, high: number): SpanWindow {
    if (high <= low) {
        return { first: 0, last: 0 };
    }

    const prefix = entry.prefix;
    const last = prefixIndexAtOrAbove(prefix, high);
    const aboveLow = prefixIndexAbove(prefix, low);

    return { first: aboveLow > 0 ? aboveLow - 1 : 0, last };
}

/**
 * The one range-boundary rule the count and the enumeration share (WE-M1.3-R1 CP-01). An occurrence
 * contributes selected content only when the fragment window holds content, the occurrence itself
 * holds content, and the two overlap. A collapsed selection has an empty window, so it selects
 * nothing at all, and an empty text run - which the pinned contract forbids but the reader preserves
 * with a `validation.textEmpty` warning, repeating a prefix offset - is never selected content.
 */
function occurrenceSelected(start: number, end: number, low: number, high: number): boolean {
    return high > low && end > start && end > low && start < high;
}

/** One inline occurrence inside a fragment, with container-relative and run-relative bounds. */
function occurrenceSpans(entry: StoryEntry, low: number, high: number): OccurrenceSpan[] {
    const spans: OccurrenceSpan[] = [];
    const window = spanWindow(entry, low, high);
    const prefix = entry.prefix;

    for (let index = window.first; index < window.last; index += 1) {
        const start = prefix[index];
        const end = prefix[index + 1];

        if (!occurrenceSelected(start, end, low, high)) {
            continue;
        }

        const occurrence = entry.occurrences[index];
        const clippedStart = start < low ? low : start;
        const clippedEnd = end > high ? high : end;

        spans.push(Object.freeze({
            address: occurrence.address,
            index: occurrence.index,
            type: occurrence.type,
            kind: occurrence.kind,
            startOffset: clippedStart,
            endOffset: clippedEnd,
            textStart: occurrence.type === 'text' ? clippedStart - start : 0,
            textEnd: occurrence.type === 'text' ? clippedEnd - start : 0,
            marks: occurrence.marks,
            partial: start < clippedStart || clippedEnd < end,
        }) as unknown as OccurrenceSpan);
    }

    return spans;
}

/** One enumeration allowance, proved before the enumeration it guards is ever started. */
interface Allowance {
    /** The effective allowance, or -1 when the allowance is unusable and the fault explains why. */
    allowed: number;
    /** Why the allowance is unusable, or '' when it is usable. */
    fault: string;
}

function readAllowance(record: Record<string, unknown>, key: string, ceiling: number): Allowance {
    const requested = record[key];

    // An omitted allowance is not no bound: the ceiling governs, so an enumeration that names nothing
    // still stops instead of growing with the document (WE-M1.3-R1 M13-F03).
    if (requested === null || requested === undefined) {
        return { allowed: ceiling, fault: '' };
    }

    if (typeof requested !== 'number' || !Number.isSafeInteger(requested) || requested < 1 || requested > ceiling) {
        return { allowed: -1, fault: 'a ' + key + ' allowance must be a safe integer between 1 and ' + ceiling + '.' };
    }

    return { allowed: requested as number, fault: '' };
}

/** How many inline occurrences a fragment window covers, counted without building any of them. */
function occurrenceSpanCount(entry: StoryEntry, low: number, high: number): number {
    const window = spanWindow(entry, low, high);

    if (window.last <= window.first) {
        return 0;
    }

    // A strictly increasing prefix means every index in the window is a non-empty occurrence that
    // overlaps the window, so the window size is the count. A repeated prefix offset comes from an
    // empty text run, so that window is walked with the same predicate the enumeration uses and an
    // empty occurrence is counted exactly as it is (never as) emitted (WE-M1.3-R1 CP-01).
    if (entry.prefixStrictlyIncreasing) {
        return window.last - window.first;
    }

    let count = 0;

    for (let index = window.first; index < window.last; index += 1) {
        if (occurrenceSelected(entry.prefix[index], entry.prefix[index + 1], low, high)) {
            count += 1;
        }
    }

    return count;
}

export function selectRange(snapshot: SnapshotSurface, selection: unknown, options: unknown): SelectionContentResult {
    const recordFaults = rejectInvalidAllowanceRecord(options, 'the selection content options', SELECT_RANGE_OPTION_KEYS, SELECTION_CODE.optionsInvalid);

    if (recordFaults.length > 0) {
        return { status: SELECTION_STATUS.invalid, fragments: [], boundaries: [], truncated: false, diagnostics: recordFaults };
    }

    const supplied = suppliedSelection(selection);

    if (supplied === null) {
        return {
            status: SELECTION_STATUS.invalid,
            fragments: [],
            boundaries: [],
            truncated: false,
            diagnostics: [refusalFinding(SELECTION_CODE.selectionInvalid, 'a selection needs an anchor and a focus position.')],
        };
    }

    const record = options === null || options === undefined ? {} : options as Record<string, unknown>;
    const fragmentAllowance = readAllowance(record, 'maxFragments', MAX_SELECTION_FRAGMENTS);
    const spanAllowance = readAllowance(record, 'maxSpans', MAX_SELECTION_SPANS);
    const boundaryAllowance = readAllowance(record, 'maxBoundaries', MAX_SELECTION_BOUNDARIES);
    const allowanceFault = fragmentAllowance.fault !== '' ? fragmentAllowance.fault : spanAllowance.fault !== '' ? spanAllowance.fault : boundaryAllowance.fault;

    if (allowanceFault !== '') {
        return {
            status: SELECTION_STATUS.invalid,
            fragments: [],
            boundaries: [],
            truncated: false,
            diagnostics: [refusalFinding(SELECTION_CODE.budgetExceeded, allowanceFault)],
        };
    }

    const ends = orderedEnds(snapshot, supplied);

    if (ends.status !== SELECTION_STATUS.ok) {
        return {
            status: ends.status,
            fragments: [],
            boundaries: [],
            truncated: false,
            diagnostics: ends.diagnostics,
        };
    }

    const index = storyIndexOf(snapshot);
    const startEntry = ends.startEntry as StoryEntry;
    const endEntry = ends.endEntry as StoryEntry;

    // Every record kind the enumeration would produce is counted before a single one is allocated:
    // fragments come from the story ordinals, structural boundary records come from the cumulative
    // non-text prefix, and occurrence spans come from two binary searches per fragment. An allowance
    // the range cannot fit therefore refuses before an oversized result exists, and the enumeration
    // stays all-or-nothing (WE-M1.3-R1 M13-F03).
    const fragmentCount = endEntry.textIndex - startEntry.textIndex + 1;
    const boundaryCount = index.nonTextPrefix[endEntry.entryIndex + 1] - index.nonTextPrefix[startEntry.entryIndex];

    if (fragmentAllowance.allowed >= 0 && fragmentCount > fragmentAllowance.allowed) {
        return {
            status: SELECTION_STATUS.refused,
            fragments: [],
            boundaries: [],
            truncated: true,
            diagnostics: [refusalFinding(SELECTION_CODE.budgetExceeded, 'the range holds ' + fragmentCount + ' fragments and the allowance is ' + fragmentAllowance.allowed + '; the enumeration refuses rather than answering with part of the range.')],
        };
    }

    if (boundaryAllowance.allowed >= 0 && boundaryCount > boundaryAllowance.allowed) {
        return {
            status: SELECTION_STATUS.refused,
            fragments: [],
            boundaries: [],
            truncated: true,
            diagnostics: [refusalFinding(SELECTION_CODE.budgetExceeded, 'the range holds ' + boundaryCount + ' structural boundary records and the allowance is ' + boundaryAllowance.allowed + '; the enumeration refuses rather than answering with part of the range.')],
        };
    }

    let spanCount = 0;

    for (let ordinal = startEntry.entryIndex; ordinal <= endEntry.entryIndex; ordinal += 1) {
        const entry = index.entries[ordinal];

        if (entry.textIndex < 0) {
            continue;
        }

        const low = entry.entryIndex === startEntry.entryIndex ? ends.startOffset : 0;
        const high = entry.entryIndex === endEntry.entryIndex ? ends.endOffset : entry.logicalLength;

        spanCount += occurrenceSpanCount(entry, low, high);
    }

    if (spanAllowance.allowed >= 0 && spanCount > spanAllowance.allowed) {
        return {
            status: SELECTION_STATUS.refused,
            fragments: [],
            boundaries: [],
            truncated: true,
            diagnostics: [refusalFinding(SELECTION_CODE.budgetExceeded, 'the range holds ' + spanCount + ' occurrence spans and the allowance is ' + spanAllowance.allowed + '; the enumeration refuses rather than answering with part of the range.')],
        };
    }

    const fragments: SelectionFragment[] = [];
    const boundaries: BoundaryRecord[] = [];

    for (let ordinal = startEntry.entryIndex; ordinal <= endEntry.entryIndex; ordinal += 1) {
        const entry = index.entries[ordinal];

        if (entry.textIndex < 0) {
            boundaries.push(Object.freeze({
                address: entry.address,
                blockType: entry.blockType,
                kind: entry.blockKind,
                contentId: entry.contentId,
                category: entry.category,
            }) as unknown as BoundaryRecord);
            continue;
        }

        const low = entry.entryIndex === startEntry.entryIndex ? ends.startOffset : 0;
        const high = entry.entryIndex === endEntry.entryIndex ? ends.endOffset : entry.logicalLength;

        fragments.push(Object.freeze({
            address: entry.address,
            blockType: entry.blockType,
            contentId: entry.contentId,
            storyIndex: entry.textIndex,
            ancestors: Object.freeze(ancestorAddressesOf(entry.address)),
            startOffset: low,
            endOffset: high,
            empty: low === high,
            first: entry.textIndex === startEntry.textIndex,
            last: entry.textIndex === endEntry.textIndex,
            spans: Object.freeze(occurrenceSpans(entry, low, high)),
        }) as unknown as SelectionFragment);
    }

    return {
        status: SELECTION_STATUS.ok,
        fragments: fragments,
        boundaries: boundaries,
        truncated: false,
        diagnostics: [],
    };
}
