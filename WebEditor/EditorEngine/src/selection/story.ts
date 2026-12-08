// WE-M1.3 (WE-M1.3.1, AD-07): story identity and text-container infrastructure.
//
// The supported flow profile has one main reading-order story across sections. The story is derived
// from the accepted structural traversal and is snapshot-bound derived state only: it never becomes
// a second document model, it is never serialized, and it never invents authored ids. Text-bearing
// containers participate according to the pinned canonical profile; empty paragraphs keep exactly
// one logical position at offset zero, and empty sections create no synthetic paragraph.
import { SnapshotSurface } from '../snapshot/surface';
import { TraversalNode } from '../traversal/types';
import { SnapshotAddress, structuralPathKey, structuralPathsEqual, compareDocumentOrder } from '../traversal/types';
import { InlineContentOutcome, InlineOccurrenceRecord } from '../snapshot/types';
import { codePointCount, graphemeBoundaryOffsets } from './grapheme';

// The block types the pinned profile gives a text-bearing container: a paragraph, a heading and a
// code block carry inline content, and the validator refuses `content` on any other known type.
export const TEXT_BEARING_BLOCK_TYPES = ['paragraph', 'heading', 'code'];

// Containers that nest blocks rather than holding text of their own.
export const NESTING_BLOCK_TYPES = ['list', 'blockquote', 'group', 'table'];

// Non-text-bearing block occurrences that occupy a boundary in the story.
export const ATOMIC_BLOCK_TYPES = ['image', 'horizontalRule', 'pageBreak'];

// A block standing in for content this milestone does not convert.
export const OPAQUE_BLOCK_TYPES = ['opaque'];

/** The extension namespace the pinned contract uses for preserved-but-unrendered names. */
function isExtensionName(name: string): boolean {
    return name.indexOf('ext:') === 0;
}

/**
 * The coverage classification of one block type. `text-bearing` is the only category that acquires
 * interior logical positions; every other category contributes a boundary and nothing else.
 */
export function classifyBlockType(blockType: string): string {
    if (isExtensionName(blockType)) {
        return 'extension';
    }

    if (TEXT_BEARING_BLOCK_TYPES.indexOf(blockType) >= 0) {
        return 'text-bearing';
    }

    if (NESTING_BLOCK_TYPES.indexOf(blockType) >= 0) {
        return 'container';
    }

    if (ATOMIC_BLOCK_TYPES.indexOf(blockType) >= 0) {
        return 'atomic';
    }

    if (OPAQUE_BLOCK_TYPES.indexOf(blockType) >= 0) {
        return 'opaque';
    }

    return 'unknown';
}

/** The logical length one inline occurrence contributes (AD-04). */
export function inlineLogicalLength(occurrence: InlineOccurrenceRecord): number {
    return occurrence.type === 'text' ? codePointCount(occurrence.text) : 1;
}

/**
 * Reading order of two block occurrences: authored order at every level, parents before children. WE-M1.4.6
 * (AD-I02) routes this through the shared traversal-order comparator: comparing the container NAME also claims to
 * be reading order, and is identical for every standard block type, but it puts a block's `blocks` container before
 * the `items` or `rows` containers an `ext:` extension block may also carry, which is not the order the traversal
 * visits them. One ordering definition keeps this index and the published mapping corrections in the same order.
 */
function compareBlockPaths(first: SnapshotAddress, second: SnapshotAddress): number {
    return compareDocumentOrder(first.path, second.path);
}

/** A maximal run of consecutive text occurrences: the only place a cluster may span. */
export interface TextSegment {
    readonly firstOccurrence: number;
    readonly lastOccurrence: number;
    readonly startOffset: number;
    readonly endOffset: number;
    /** Built on demand, because a document's text is already held once by the snapshot. */
    text: string | null;
    /** Container-relative code-point offsets at which a cluster starts. */
    boundaries: Uint32Array | null;
}

export interface StoryEntry {
    readonly address: SnapshotAddress;
    readonly blockType: string;
    readonly blockKind: string;
    readonly category: string;
    readonly contentId: string;
    readonly depth: number;
    /** Ordinal among every block occurrence in reading order. */
    readonly entryIndex: number;
    /** Ordinal among text-bearing containers, or -1 when the block is not one. */
    readonly textIndex: number;
    /** Entry ordinal of the nearest preceding text-bearing container, or -1. */
    readonly previousTextEntry: number;
    /** Entry ordinal of the nearest following text-bearing container, or -1. It is filled in as the
     * story is walked, which is why it is the one field this record writes. */
    nextTextEntry: number;
    readonly logicalLength: number;
    readonly occurrences: InlineOccurrenceRecord[];
    /** Cumulative logical offsets, one longer than the occurrence list. */
    readonly prefix: number[];
    /** False when the prefix repeats an offset, which only an occurrence contributing no logical
     * unit can do. The pinned contract requires a text run to be a non-empty string, but the reader
     * preserves an empty run with a `validation.textEmpty` warning, so nothing downstream may assume
     * the prefix strictly increases (WE-M1.3-R1 CP-01). */
    readonly prefixStrictlyIncreasing: boolean;
    readonly segments: TextSegment[];
    /** Computed on demand; null until a caller needs caret positions. */
    caretOffsets: Uint32Array | null;
}

export interface StoryIndex {
    readonly identity: string;
    readonly entries: StoryEntry[];
    readonly textEntries: StoryEntry[];
    /** Collision-free structural path key to entry ordinal, which is what makes a container lookup O(1). */
    readonly byAddress: Map<string, number>;
    /** Cumulative count of non-text-bearing entries, one longer than the entry list. A range's
     * structural boundary records are the difference of two of these, which is what keeps the
     * enumeration's boundary budget provable before anything is allocated (WE-M1.3-R1 M13-F03). */
    readonly nonTextPrefix: number[];
    readonly blockCount: number;
    readonly textContainerCount: number;
    readonly inlineCount: number;
    readonly codePointTotal: number;
    readonly structuralNodeCount: number;
}

/**
 * The snapshot-bound story index. It is held in a WeakMap keyed by the snapshot object, so the entry
 * is bound to that snapshot's identity, is never reachable from a token a caller forged, and does
 * not retain the snapshot: only derived records are stored. Repeated queries reuse the index, which
 * is why a cursor move never re-walks the document.
 */
const STORY_INDEXES = new WeakMap<object, StoryIndex>();

export function storyIndexOf(snapshot: SnapshotSurface): StoryIndex {
    const cached = STORY_INDEXES.get(snapshot);

    if (cached !== undefined) {
        return cached;
    }

    const built = buildStoryIndex(snapshot);
    STORY_INDEXES.set(snapshot, built);

    return built;
}

function buildStoryIndex(snapshot: SnapshotSurface): StoryIndex {
    const walked = snapshot.walk(null);
    const blocks: TraversalNode[] = [];

    for (const node of walked.nodes) {
        if (node.kind === 'block') {
            blocks.push(node);
        }
    }

    blocks.sort((first, second) => compareBlockPaths(first.address, second.address));

    const entries: StoryEntry[] = [];
    const textEntries: StoryEntry[] = [];
    const byAddress = new Map<string, number>();
    const nonTextPrefix: number[] = [0];
    let lastTextIndex = -1;
    let inlineCount = 0;
    let codePointTotal = 0;

    for (let entryIndex = 0; entryIndex < blocks.length; entryIndex += 1) {
        const node = blocks[entryIndex];
        const read: InlineContentOutcome = snapshot.inlineContentOf(node.address);
        const category = read.status === 'found' ? classifyBlockType(read.blockType) : 'unknown';
        const textBearing = category === 'text-bearing';
        const occurrences = read.occurrences;
        const prefix: number[] = [0];
        let prefixStrictlyIncreasing = true;

        for (let index = 0; index < occurrences.length; index += 1) {
            const unit = inlineLogicalLength(occurrences[index]);

            prefix.push(prefix[index] + unit);
            codePointTotal += unit;

            if (unit === 0) {
                prefixStrictlyIncreasing = false;
            }
        }

        inlineCount += occurrences.length;

        const segments: TextSegment[] = [];
        let first = -1;

        for (let index = 0; index <= occurrences.length; index += 1) {
            const isText = index < occurrences.length && occurrences[index].type === 'text';

            if (isText && first < 0) {
                first = index;
            }

            if (!isText && first >= 0) {
                segments.push({
                    firstOccurrence: first,
                    lastOccurrence: index - 1,
                    startOffset: prefix[first],
                    endOffset: prefix[index],
                    text: null,
                    boundaries: null,
                });
                first = -1;
            }
        }

        const entry: StoryEntry = {
            address: node.address,
            blockType: read.blockType,
            blockKind: read.blockKind,
            category,
            contentId: node.contentId,
            depth: node.depth,
            entryIndex,
            textIndex: textBearing ? textEntries.length : -1,
            previousTextEntry: textBearing ? lastTextIndex : -1,
            nextTextEntry: -1,
            logicalLength: prefix[occurrences.length],
            occurrences,
            prefix,
            prefixStrictlyIncreasing,
            segments,
            caretOffsets: null,
        };

        entries.push(entry);
        const key = structuralPathKey(node.address.path);

        if (key !== null) {
            byAddress.set(key, entryIndex);
        }

        nonTextPrefix.push(nonTextPrefix[entryIndex] + (textBearing ? 0 : 1));

        if (textBearing) {
            textEntries.push(entry);

            if (lastTextIndex >= 0) {
                entries[lastTextIndex].nextTextEntry = entryIndex;
            }

            lastTextIndex = entryIndex;
        }
    }

    return {
        identity: snapshot.identity,
        entries,
        textEntries,
        byAddress,
        nonTextPrefix,
        blockCount: entries.length,
        textContainerCount: textEntries.length,
        inlineCount,
        codePointTotal,
        structuralNodeCount: walked.nodes.length,
    };
}

/**
 * The entry a snapshot-qualified address names, or null when the address is not a block. The
 * qualifier is checked first: an address minted by another snapshot never resolves here, which is
 * what keeps the story index from becoming a second, identity-blind address space.
 */
export function entryForAddress(index: StoryIndex, address: SnapshotAddress): StoryEntry | null {
    if (address.snapshotId !== index.identity) {
        return null;
    }

    // A path whose containers are not in the traversal vocabulary, or whose index is not a whole
    // number, has no key at all: it is refused rather than allowed to name something (WE-M1.3-R1
    // M13-F02).
    const key = structuralPathKey(address.path);

    if (key === null) {
        return null;
    }

    const ordinal = index.byAddress.get(key);

    if (ordinal === undefined) {
        return null;
    }

    const entry = index.entries[ordinal];

    // The key is injective, and the path is still proved step by step, so an address that only looks
    // like a real one can never resolve to a different occurrence.
    return structuralPathsEqual(entry.address.path, address.path) ? entry : null;
}

/** The text-bearing container a snapshot-qualified address names, or null. */
export function textEntryForAddress(index: StoryIndex, address: SnapshotAddress): StoryEntry | null {
    const entry = entryForAddress(index, address);

    return entry === null || entry.textIndex < 0 ? null : entry;
}

/** True when the offset is a caret boundary: a cluster edge or an atomic occurrence edge. */
export function caretAt(entry: StoryEntry, offset: number): boolean {
    const caret = caretOffsetsOf(entry);

    if (caret === null) {
        return false;
    }

    let low = 0;
    let high = caret.length - 1;

    while (low <= high) {
        const middle = (low + high) >> 1;

        if (caret[middle] === offset) {
            return true;
        }

        if (caret[middle] < offset) {
            low = middle + 1;
            continue;
        }

        high = middle - 1;
    }

    return false;
}

/** The container-relative caret offsets of a text-bearing container, computed on demand. */
export function caretOffsetsOf(entry: StoryEntry): Uint32Array | null {
    if (entry.caretOffsets !== null) {
        return entry.caretOffsets;
    }

    // Cluster edges inside the text runs. Segments are built in occurrence order and each segment's
    // own cluster-start offsets ascend, so this list is already numerically ascending.
    const runEdges: number[] = [];

    for (const segment of entry.segments) {
        const boundaries = segmentBoundaries(entry, segment);

        if (boundaries === null) {
            return null;
        }

        for (let index = 0; index < boundaries.length; index += 1) {
            runEdges.push(boundaries[index]);
        }
    }

    // Occurrence edges that are not inside a text run: an atomic occurrence or a line break
    // contributes both of its boundaries. The prefix is strictly increasing, so these ascend too.
    const runJoins: number[] = [];

    for (let edge = 0; edge <= entry.prefix.length - 1; edge += 1) {
        const offset = entry.prefix[edge];

        if (!strictlyInsideSegment(entry.segments, offset)) {
            runJoins.push(offset);
        }
    }

    // Both runs are numerically ascending, so they are merged rather than sorted. Sorting a number
    // array without a comparator is lexicographical, which loses offsets above a single digit and
    // makes the caret walk stop at a spurious boundary (WE-M1.3-R1 M13-F01).
    const caret = Uint32Array.from(mergeAscendingUnique(runEdges, runJoins));
    entry.caretOffsets = caret;

    return caret;
}

/** Merge two numerically ascending offset runs into one ascending, duplicate-free array. */
function mergeAscendingUnique(first: number[], second: number[]): number[] {
    const merged: number[] = [];
    let a = 0;
    let b = 0;

    while (a < first.length && b < second.length) {
        const value = first[a] <= second[b] ? first[a] : second[b];

        if (merged.length === 0 || merged[merged.length - 1] !== value) {
            merged.push(value);
        }

        if (first[a] <= second[b]) {
            a += 1;
        } else {
            b += 1;
        }
    }

    while (a < first.length) {
        if (merged.length === 0 || merged[merged.length - 1] !== first[a]) {
            merged.push(first[a]);
        }

        a += 1;
    }

    while (b < second.length) {
        if (merged.length === 0 || merged[merged.length - 1] !== second[b]) {
            merged.push(second[b]);
        }

        b += 1;
    }

    return merged;
}

/** The segment an offset lies inside, or null when the offset is outside every text run. */
export function segmentCovering(entry: StoryEntry, offset: number, interior: boolean): TextSegment | null {
    let low = 0;
    let high = entry.segments.length - 1;

    while (low <= high) {
        const middle = (low + high) >> 1;
        const segment = entry.segments[middle];

        if (segment.startOffset > offset) {
            high = middle - 1;
            continue;
        }

        if (segment.endOffset < offset) {
            low = middle + 1;
            continue;
        }

        if (interior && (offset === segment.startOffset || offset === segment.endOffset)) {
            return null;
        }

        return segment;
    }

    return null;
}

/** True when an occurrence edge falls strictly inside a text run, which is a run join. */
function strictlyInsideSegment(segments: TextSegment[], offset: number): boolean {
    let low = 0;
    let high = segments.length - 1;

    while (low <= high) {
        const middle = (low + high) >> 1;
        const segment = segments[middle];

        if (segment.startOffset >= offset) {
            high = middle - 1;
            continue;
        }

        if (segment.endOffset <= offset) {
            low = middle + 1;
            continue;
        }

        return true;
    }

    return false;
}

/** The concatenated text of adjacent text runs, built once per segment on first use. */
export function segmentText(entry: StoryEntry, segment: TextSegment): string {
    if (segment.text === null) {
        let text = '';

        for (let index = segment.firstOccurrence; index <= segment.lastOccurrence; index += 1) {
            text += entry.occurrences[index].text;
        }

        segment.text = text;
    }

    return segment.text;
}

/** The cluster-start offsets of one segment, in container-relative code points. */
export function segmentBoundaries(entry: StoryEntry, segment: TextSegment): Uint32Array | null {
    if (segment.boundaries === null) {
        const relative = graphemeBoundaryOffsets(segmentText(entry, segment));

        if (relative === null) {
            return null;
        }

        const absolute = new Uint32Array(relative.length);

        for (let index = 0; index < relative.length; index += 1) {
            absolute[index] = segment.startOffset + relative[index];
        }

        segment.boundaries = absolute;
    }

    return segment.boundaries;
}
