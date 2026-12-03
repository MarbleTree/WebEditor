// WE-M1.3: the vocabulary of the logical editing layer (AD-01, AD-02, AD-05, AD-06).
//
// A position is a container-relative logical offset inside one snapshot, never a character identity
// and never a DOM position. A selection keeps the anchor and focus exactly as the caller supplied
// them and carries a separately derived ordered range, so direction and extent stay independent.
// Everything here is derived editor state: none of it is ever serialized into DJSON, and nothing
// here touches the DOM, a browser selection, or Blazor.
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { LOOKUP_STATUS } from '../identity/types';
import { SnapshotAddress, addressText } from '../traversal/types';
import { InlineOccurrenceRecord, MarkOccurrenceRecord } from '../snapshot/types';

/** AD-05: logical affinity. It chooses attachment, never ordering at the same offset. */
export const POSITION_AFFINITY = {
    upstream: 'upstream',
    downstream: 'downstream',
};

/** AD-06: a selection is forward, backward, or logically collapsed. */
export const SELECTION_DIRECTION = {
    forward: 'forward',
    backward: 'backward',
    collapsed: 'collapsed',
};

/** AD-06: the four explicit collapse operations. */
export const COLLAPSE_TARGET = {
    anchor: 'anchor',
    focus: 'focus',
    orderedStart: 'ordered-start',
    orderedEnd: 'ordered-end',
};

/** The cursor directions moveCursor accepts. There is no visual or layout-dependent navigation. */
export const MOVE_DIRECTION = {
    forward: 'forward',
    backward: 'backward',
};

/**
 * The outcome vocabulary. The address-related statuses are the existing lookup statuses, so a
 * foreign snapshot refuses with `snapshot-mismatch` exactly as the rest of the engine does;
 * `boundary` is the one addition this layer needs, for a caret that would leave the document.
 */
export const SELECTION_STATUS = {
    ok: 'ok',
    invalid: LOOKUP_STATUS.invalid,
    notFound: LOOKUP_STATUS.notFound,
    mismatch: LOOKUP_STATUS.mismatch,
    refused: LOOKUP_STATUS.refused,
    boundary: 'boundary',
};

/** Engine query diagnostics. They are named `selection.*` so they stay apart from document codes. */
export const SELECTION_CODE = {
    unowned: 'validation.snapshotUnowned',
    optionsInvalid: 'settings.invalid',
    addressInvalid: 'selection.addressInvalid',
    offsetInvalid: 'selection.offsetInvalid',
    affinityInvalid: 'selection.affinityInvalid',
    containerUnresolved: 'selection.containerUnresolved',
    containerNotTextBearing: 'selection.containerNotTextBearing',
    cursorNotCaret: 'selection.cursorNotCaret',
    cursorBoundary: 'selection.cursorBoundary',
    segmenterUnavailable: 'selection.segmenterUnavailable',
    selectionInvalid: 'selection.selectionInvalid',
    endpointMismatch: 'selection.endpointMismatch',
    budgetExceeded: 'selection.budgetExceeded',
};

/** The option records every new public entry point accepts. Each is proved before it is read (CP-04). */
export const POSITION_OPTION_KEYS = ['container', 'offset', 'affinity'];
export const NORMALIZE_OPTION_KEYS = ['direction'];
export const MOVE_OPTION_KEYS = ['steps'];
export const COLLAPSE_OPTION_KEYS = ['affinity'];
export const SELECT_RANGE_OPTION_KEYS = ['maxFragments', 'maxSpans', 'maxBoundaries'];

/**
 * The ceilings on one selection-content enumeration (WE-M1.3-R1 M13-F03). A range is counted in all
 * three of its record kinds before any record is allocated, so an allowance is proved rather than
 * discovered late, and an enumeration that names no allowance still stops at these ceilings instead
 * of growing with the document.
 */
export const MAX_SELECTION_FRAGMENTS = 65536;
export const MAX_SELECTION_SPANS = 65536;
export const MAX_SELECTION_BOUNDARIES = 65536;

/** The largest cursor jump a single call may request. */
export const MAX_CURSOR_STEPS = 65536;

/** A logical position: a snapshot-qualified container, a code-point offset, and an affinity. */
export interface DocumentPosition {
    readonly container: SnapshotAddress;
    readonly offset: number;
    readonly affinity: string;
}

/** A selection: the two endpoints exactly as supplied. Nothing here rewrites them. */
export interface DocumentSelection {
    readonly anchor: DocumentPosition;
    readonly focus: DocumentPosition;
}

/** The text-bearing container a position belongs to, with its structural context. */
export interface ContainerContext {
    readonly address: SnapshotAddress;
    readonly blockType: string;
    readonly contentId: string;
    readonly storyIndex: number;
    readonly logicalLength: number;
    /** The enclosing occurrences, outermost first: the structural context a fragment keeps. */
    readonly ancestors: SnapshotAddress[];
}

/** One inline occurrence seen as a logical span: a before boundary, an after boundary, no interior. */
export interface InlineContext {
    readonly address: SnapshotAddress;
    readonly index: number;
    readonly type: string;
    readonly kind: string;
    readonly startOffset: number;
    readonly endOffset: number;
    readonly marks: MarkOccurrenceRecord[];
    /** True when the occurrence contributes no interior position (every non-text occurrence). */
    readonly atomic: boolean;
}

/** The extended grapheme cluster a logical offset sits inside, in container-relative offsets. */
export interface GraphemeContext {
    readonly startOffset: number;
    readonly endOffset: number;
}

/** What a position resolves to: the owning block, the inline occurrence, and the formatting context. */
export interface PositionContext {
    readonly container: ContainerContext;
    readonly inline: InlineContext | null;
    readonly before: InlineContext | null;
    readonly after: InlineContext | null;
    /** The offset inside the owning occurrence, measured in the unit that occurrence contributes. */
    readonly runRelativeOffset: number;
    /** The marks that apply at the position, resolved with affinity at an ambiguous boundary. */
    readonly marks: MarkOccurrenceRecord[];
    readonly grapheme: GraphemeContext | null;
    /** True when the offset is a caret boundary; interior grapheme offsets are valid but not caret positions. */
    readonly caret: boolean;
    readonly atContainerStart: boolean;
    readonly atContainerEnd: boolean;
}

export interface PositionResult {
    status: string;
    position: DocumentPosition | null;
    diagnostics: Finding[];
    truncated: boolean;
}

export interface PositionContextResult {
    status: string;
    position: DocumentPosition | null;
    context: PositionContext | null;
    diagnostics: Finding[];
    truncated: boolean;
}

export interface PositionComparisonResult {
    status: string;
    /** -1 when the first position comes before, 0 at the same logical boundary, 1 after. */
    order: number;
    /** True when both positions name the same container and offset, affinity aside. */
    logicalEqual: boolean;
    /** True only when the affinity agrees as well. */
    exactEqual: boolean;
    sameContainer: boolean;
    firstStoryIndex: number;
    secondStoryIndex: number;
    diagnostics: Finding[];
    truncated: boolean;
}

export interface NormalizationResult {
    status: string;
    position: DocumentPosition | null;
    /** True when the supplied offset was already a caret boundary. */
    alreadyCaret: boolean;
    /** The direction the snap actually took, so a caller can see an edge case take the other one. */
    snappedDirection: string;
    diagnostics: Finding[];
    truncated: boolean;
}

export interface SelectionResult {
    status: string;
    selection: DocumentSelection | null;
    direction: string;
    collapsed: boolean;
    diagnostics: Finding[];
    truncated: boolean;
}

export interface RangeResult {
    status: string;
    start: DocumentPosition | null;
    end: DocumentPosition | null;
    direction: string;
    collapsed: boolean;
    diagnostics: Finding[];
    truncated: boolean;
}

/** Ordered story spans: each fragment keeps its source address and its logical boundaries. */
export interface SelectionFragment {
    readonly address: SnapshotAddress;
    readonly blockType: string;
    readonly contentId: string;
    readonly storyIndex: number;
    readonly ancestors: SnapshotAddress[];
    readonly startOffset: number;
    readonly endOffset: number;
    readonly empty: boolean;
    readonly first: boolean;
    readonly last: boolean;
    readonly spans: OccurrenceSpan[];
}

/** One inline occurrence inside a fragment, with its container-relative and run-relative bounds. */
export interface OccurrenceSpan {
    readonly address: SnapshotAddress;
    readonly index: number;
    readonly type: string;
    readonly kind: string;
    readonly startOffset: number;
    readonly endOffset: number;
    /** Code-point offsets inside the occurrence's own text; both zero for a non-text occurrence. */
    readonly textStart: number;
    readonly textEnd: number;
    readonly marks: MarkOccurrenceRecord[];
    readonly partial: boolean;
}

/** A non-text-bearing block occurrence a range crosses, so a caller knows something was skipped. */
export interface BoundaryRecord {
    readonly address: SnapshotAddress;
    readonly blockType: string;
    readonly kind: string;
    readonly contentId: string;
    readonly category: string;
}

export interface SelectionContentResult {
    status: string;
    fragments: SelectionFragment[];
    boundaries: BoundaryRecord[];
    truncated: boolean;
    diagnostics: Finding[];
}

/** The finding every refusal carries, so a caller sees why rather than an empty answer. */
export function unownedFinding(): Finding {
    return {
        code: SELECTION_CODE.unowned,
        severity: SEVERITY_ERROR,
        message: 'the snapshot was not published by the validated factory, so its state is unverified; the position query is refused.',
        path: null,
    };
}

export function addressTextOf(address: SnapshotAddress): string {
    return addressText(address.path);
}
