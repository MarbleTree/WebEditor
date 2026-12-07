// WE-M1.4.2 (AD-06, AD-09): the internal text mutation primitives.
//
// One module owns the whole of a text edit: planning, resource accounting, mutation execution and
// local run normalization. The three authorized text commands are the same edit seen three ways -
// `insertText` removes the empty range at one caret and inserts, `deleteSelection` removes a range
// and inserts nothing, `replaceSelection` removes a range and inserts - so they share one algorithm
// rather than three, and a replacement publishes one atomic step rather than a deletion followed by
// an insertion.
//
// The module is internal. It is reached only from `applyTransaction`, it never publishes a snapshot,
// and the value it hands back is either a refusal or a record of what actually ran. Nothing here is
// reachable from `src/transactions/index.ts`, so no intermediate working state escapes the
// transaction (AD-01, AD-02 architectural constraint).
//
// The order inside one command is deliberate, and it is what makes a budget refusal cheap:
//
//   1. container proof        - the origin story entry, which is the accepted logical-offset index
//   2. endpoint proof         - both endpoints are caret boundaries in the origin container
//   3. planning               - the affected window, the slices, the inheritance source
//   4. budget accounting      - charged from the plan, before a single result node is allocated
//   5. execution              - the new content collection, built once
//   6. local normalization    - adjacent runs merged only when their metadata is equivalent
//   7. no-change detection    - the result compared with the origin collection, not reprinted
//
// Canonical model types, the story index, the grapheme primitives and the accepted validation path
// are all reused; nothing here re-implements the model, segmentation or validation.
//
// Budget units and charging rules for the allowances this checkpoint activates. Each rule is stated
// here so the accounting in code is checkable against a document rather than inferred from it:
//
//   maxAffectedOccurrences  unit: inline occurrences
//                           charged once for every origin occurrence the command reads or rewrites
//                           (the whole affected window `[headCount, tailStart)`), once more for the
//                           origin occurrence it reads formatting from when that neighbour sits
//                           outside the window, once for every result occurrence the command creates
//                           (each text-run slice and the inserted run, counted before local merging,
//                           because merging cannot un-do the work the command already did), and once
//                           for each of the two immediate neighbours outside the window that local
//                           normalization is allowed to consult. A tolerated zero-length text run
//                           inside the window is preserved verbatim, is never re-created and is never
//                           merged, so it is read but never rewritten. A text-bearing container's own
//                           node is not an occurrence and is not charged here.
//
//   maxStructuralChanges    unit: structural nodes the transaction changed
//                           a text command changes no structural node in the traversal sense - text
//                           runs are inline occurrences, never structural nodes - so the only thing a
//                           text command can charge is the text-bearing container whose own content
//                           collection it rewrites. Charged: exactly 1 per text-bearing container
//                           whose content collection is rewritten, 0 for a no-change. The charge is
//                           taken from the plan, so a command that asks for an edit is charged even
//                           when normalization turns out to make it canonically unchanged; that is
//                           conservative, never under-charging.
//
//   maxMappingSteps         unit: mapping steps published
//                           one step per executed text command, charged in `applyTransaction` before
//                           the mapping is published.
//
//   maxAddressCorrections   unit: address corrections published
//                           0 for all three text commands: a text edit never moves a container, so no
//                           structural address changes. Inline occurrences are not addressable by a
//                           position, so splitting or merging runs needs no correction either.
//
//   maxResultNodes          unit: model nodes the result snapshot may hold
//                           enforced by the accepted snapshot construction path, which is handed the
//                           resolved allowance as its model node allowance. A result over the allowance
//                           therefore refuses through canonical construction, not a parallel check.
//
// The normalization window is bounded to the runs this command created plus their two immediate
// neighbours: a merged run never keeps absorbing neighbours along an unlimited chain, unrelated
// pre-existing run boundaries survive, and a zero-length run is a barrier because absorbing it would
// silently repair an unrelated tolerated condition. Every occurrence the window can consult is
// charged above, before allocation, so the affected-occurrence allowance cannot be bypassed through
// normalization; the complete working copy is still charged separately by `maxWorkingCopyNodes`.
//
// The allowances WE-M1.4.1 already enforced stay where they were: `maxCommands` and
// `maxInsertedCodePoints` are charged while the command list walks, `maxWorkingCopyNodes` before the
// copy is allocated, and the selection-enumeration and diagnostic limits keep the accepted ceilings.

import { BlockModel, DocumentModel, InlineItemModel, MarkModel } from '../model/kinds';
import { Snapshot } from '../snapshot/snapshot';
import { codePointCount, codePointOffsetToUtf16 } from '../selection/grapheme';
import { DocumentPosition, SELECTION_CODE, SELECTION_STATUS } from '../selection/types';
import { caretAt, classifyBlockType, storyIndexOf, textEntryForAddress } from '../selection/story';
import { getSelectionRange } from '../selection/selection';
import { resolvePathValue } from '../traversal/address';
import { SnapshotAddress } from '../traversal/types';
import { Finding } from '../validation/diagnostics';
import { KNOWN_MARK_TYPES, isExtensionName } from '../validation/validator';
import {
    COMMAND_KIND,
    DeleteSelectionCommand,
    InsertTextCommand,
    MappingStepRecord,
    ReplaceSelectionCommand,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionCommand,
} from './types';
import { TransactionLimits } from './limits';

/**
 * The inline kinds a text command is authorized to remove. The coverage matrix authorizes `text`
 * editing, `lineBreak` removal when the whole occurrence is selected, and removal of the supported
 * atomic non-text kinds (`image`, `field`, `bookmark`, `tab`, `ext:` names) under the same condition.
 * Everything else - `noteRef`, `symbol`, `math`, `contentControl`, `opaque`, any `av:` name and any
 * name outside the vocabulary - is inspectable but never mutated, so a command whose range covers one
 * refuses rather than deleting it or silently leaving it behind.
 */
function removableInlineType(type: string): boolean {
    if (type === 'text' || type === 'lineBreak' || type === 'image' || type === 'field' || type === 'bookmark' || type === 'tab') {
        return true;
    }

    return type.length > 4 && type.substring(0, 4) === 'ext:';
}

/** Deep structural equality of two plain model values, key-set based so key order never matters. */
export function plainValueEqual(first: unknown, second: unknown): boolean {
    if (first === second) {
        return true;
    }

    if (first === null || first === undefined || second === null || second === undefined) {
        return false;
    }

    if (typeof first !== typeof second) {
        return false;
    }

    if (typeof first === 'string' || typeof first === 'number' || typeof first === 'boolean') {
        return false;
    }

    if (first instanceof Map || second instanceof Map) {
        if (!(first instanceof Map) || !(second instanceof Map) || first.size !== second.size) {
            return false;
        }

        for (const key of first.keys()) {
            if (!second.has(key) || !plainValueEqual(first.get(key), second.get(key))) {
                return false;
            }
        }

        return true;
    }

    if (Array.isArray(first) || Array.isArray(second)) {
        if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) {
            return false;
        }

        for (let index = 0; index < first.length; index += 1) {
            if (!plainValueEqual(first[index], second[index])) {
                return false;
            }
        }

        return true;
    }

    if (typeof first !== 'object' || typeof second !== 'object') {
        return false;
    }

    const firstFields = first as Record<string, unknown>;
    const secondFields = second as Record<string, unknown>;
    let balance = 0;

    const firstKeys = Object.keys(firstFields);
    const secondKeys = Object.keys(secondFields);

    if (firstKeys.length !== secondKeys.length) {
        return false;
    }

    for (const key of firstKeys) {
        if (!(key in secondFields) || !plainValueEqual(firstFields[key], secondFields[key])) {
            return false;
        }
    }

    return true;
}

/** True when two text runs carry the same complete formatting and semantic metadata. */
export function runMetadataEqual(first: InlineItemModel, second: InlineItemModel): boolean {
    const a = first as unknown as Record<string, unknown>;
    const b = second as unknown as Record<string, unknown>;
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    let aCount = 0;

    for (const key of aKeys) {
        if (key !== 'text') {
            aCount += 1;
        }
    }

    let bCount = 0;

    for (const key of bKeys) {
        if (key !== 'text') {
            bCount += 1;
        }
    }

    if (aCount !== bCount) {
        return false;
    }

    for (const key of aKeys) {
        if (key === 'text') {
            continue;
        }

        if (!(key in b) || !plainValueEqual(a[key], b[key])) {
            return false;
        }
    }

    return true;
}

/** A canonical text run carrying only the supplied text and the supplied marks. */
function blankTextRun(text: string, marks: MarkModel[]): InlineItemModel {
    return {
        type: 'text',
        text,
        kind: '',
        clear: '',
        noteId: '',
        description: '',
        marks,
        image: null,
        x: null,
        unknown: null,
    };
}

/** One text run cut at code-point offsets, the accepted grapheme primitive doing the offset math. */
export function sliceText(text: string, fromCodePoint: number, toCodePoint: number): string {
    if (fromCodePoint === 0 && toCodePoint === codePointCount(text)) {
        return text;
    }

    return text.slice(codePointOffsetToUtf16(text, fromCodePoint), codePointOffsetToUtf16(text, toCodePoint));
}

/**
 * M14.2-F01: rebuild an EXISTING text run with a different text value. Every other authored field
 * of the source run (kind, clear, noteId, description, marks, image and both carrier bags) is
 * carried over verbatim, so slicing a run never discards semantic metadata. The text value is the
 * only field a text command is authorized to change, and `blankTextRun` is reserved for text the
 * command actually inserts.
 */
export function sliceTextRun(source: InlineItemModel, text: string): InlineItemModel {
    const slice: InlineItemModel = { ...source, text };

    return slice;
}

/**
 * WE-M1.4.4-R1 (F05): the normalization window, computed once so planning, node prediction and execution all
 * bound the same span. The window is the runs the command created plus one neighbour on each side, clamped to
 * the collection - the accepted M14.2-F02 bound. Returning the bounds from one place is what lets the result-node
 * prediction price the grouping the execution will actually perform.
 */
export function normalizationWindow(created: boolean[]): { start: number; end: number } | null {
    let firstCreated = created.length;
    let lastCreated = -1;

    for (let index = 0; index < created.length; index += 1) {
        if (!created[index]) {
            continue;
        }

        if (index < firstCreated) {
            firstCreated = index;
        }

        lastCreated = index;
    }

    if (lastCreated < firstCreated) {
        return null;
    }

    return {
        start: firstCreated > 0 ? firstCreated - 1 : 0,
        end: lastCreated + 1 < created.length ? lastCreated + 1 : created.length - 1,
    };
}

/**
 * WE-M1.4.4-R1 (F05): which runs of the window merge, reported as index groups.
 *
 * The predicates are the accepted ones, unchanged: a group forms only between non-empty ordinary text runs,
 * only when at least one member is a run the command created, never across a barrier (a protected run, WE-M1.4.2-R1
 * CP01, or a zero-length run, M14.2-F04) and only between runs whose complete metadata `runMetadataEqual` proves
 * equivalent. A group of one is a run that stays exactly as it is. Reporting the grouping instead of performing
 * it is what lets the node prediction and the execution agree on the final run count, and what lets the materialization
 * below collect fragments instead of folding the chain pairwise.
 */
export function normalizationGroups(
    mergeable: boolean[],
    created: boolean[],
    barrier: boolean[],
    windowStart: number,
    windowEnd: number,
    metadataEqual: (first: number, second: number) => boolean,
): number[][] {
    const groups: number[][] = [];
    let cursor = windowStart;

    while (cursor <= windowEnd) {
        const start = cursor;
        const members = [start];
        let groupCreated = created[start];
        cursor += 1;

        while (cursor <= windowEnd) {
            if (
                !mergeable[start] ||
                !mergeable[cursor] ||
                (!groupCreated && !created[cursor]) ||
                barrier[start] ||
                barrier[cursor] ||
                !metadataEqual(start, cursor)
            ) {
                break;
            }

            members.push(cursor);
            groupCreated = true;
            cursor += 1;
        }

        groups.push(members);
    }

    return groups;
}

/**
 * WE-M1.4.4-R1 (F05): perform the local normalization, materializing each merged run exactly once.
 *
 * The accepted loop folded a chain of n equivalent runs pairwise, so it allocated an intermediate run record per
 * merge step and re-concatenated the accumulated text each time: n records and quadratic text materialization for
 * one chain. This collects the group's text fragments and writes the merged run once, which yields the same record
 * the accepted pairwise fold yields - the leading run's metadata, the members' text in order - with n
 * fragments and linear text. The window, the barriers, the metadata equivalence and the one-pass rebuild are
 * untouched, so the canonical output is byte-identical.
 */
export function normalizeLocalRuns(
    items: InlineItemModel[],
    created: boolean[],
    barrier: (item: InlineItemModel) => boolean): number {
    const window = normalizationWindow(created);

    if (window === null) {
        return 0;
    }

    const mergeable: boolean[] = [];
    const blocked: boolean[] = [];

    for (const item of items) {
        mergeable.push(item.type === 'text' && item.text !== '');
        blocked.push(barrier(item));
    }

    const groups = normalizationGroups(
        mergeable,
        created,
        blocked,
        window.start,
        window.end,
        (first, second) => runMetadataEqual(items[first], items[second]));

    const normalized: InlineItemModel[] = [];
    let absorbed = 0;
    let cursor = 0;

    while (cursor < window.start) {
        normalized.push(items[cursor]);
        cursor += 1;
    }

    for (const group of groups) {
        if (group.length === 1) {
            normalized.push(items[group[0]]);
            continue;
        }

        const fragments: string[] = [];

        for (const member of group) {
            fragments.push(items[member].text);
        }

        normalized.push({ ...items[group[0]], text: fragments.join('') });
        absorbed += group.length - 1;
    }

    cursor = window.end + 1;

    while (cursor < items.length) {
        normalized.push(items[cursor]);
        cursor += 1;
    }

    for (let index = 0; index < normalized.length; index += 1) {
        items[index] = normalized[index];
    }

    items.length = normalized.length;

    return absorbed;
}

/**
 * True when an inline occurrence carries an extension carrier or an unknown payload bag. A missing
 * key and a null value both mean the same thing to the accepted validator, so neither counts as a
 * carrier here.
 */
function carriersPresent(item: InlineItemModel): boolean {
    const x = item.x;
    const unknown = item.unknown;

    return (x !== null && x !== undefined) || (unknown !== null && unknown !== undefined);
}

/**
 * WE-M1.4.2-R1 (CP01): true when one of a run's inline marks carries its own extension carrier or
 * unknown payload bag. A mark payload is the same kind of opaque metadata as the run's own carrier
 * bags, and a text command copies marks into the runs it builds - a sliced run shares its marks with
 * every slice, and the accepted snapshot path deep-copies the owned model on publication - so an
 * opaque payload inside a mark would be duplicated across occurrences whose partitioning semantics
 * the pinned contract does not define.
 */
function markCarriersOpaque(marks: MarkModel[]): boolean {
    if (marks === null || marks === undefined) {
        return false;
    }

    for (const mark of marks) {
        if (carriersPresentAsRecord(mark)) {
            return true;
        }
    }

    return false;
}

/** The opaque-payload test above, phrased over an inline occurrence. */
function markPayloadOpaque(item: InlineItemModel): boolean {
    return markCarriersOpaque(item.marks);
}

/** The carrier test above, applied to a mark record rather than an inline occurrence. */
function carriersPresentAsRecord(record: unknown): boolean {
    if (record === null || record === undefined || typeof record !== 'object') {
        return false;
    }

    const fields = record as Record<string, unknown>;

    return (fields.x !== null && fields.x !== undefined) || (fields.unknown !== null && fields.unknown !== undefined);
}

/**
 * WE-M1.4.3-CP0 (C02): can this mark set be copied onto another occurrence, or kept on every slice of
 * a partitioned occurrence, without changing what the accepted validator reports for the document?
 * Absence of an opaque payload is not enough, because the pinned validator raises warnings from the
 * mark set itself: an unknown mark type is reported as `validation.markUnknown` for every occurrence
 * that carries it, a malformed extension mark name as `validation.extensionNameInvalid`, and a set
 * holding both `color` and `highlight` as `validation.markConflict`. Copying such a set onto a new run
 * duplicates the warning-bearing condition, so the set is only safe to carry over when every mark type
 * is in the validator's known vocabulary, no mark carries its own payload, and no conflicting pair is
 * present. Extension marks are refused either way: a malformed name is warning-bearing outright, and a
 * well-formed `ext:<vendor>.<name>` has no canonical semantics at all, so nothing proves a copy safe.
 * Conservative refusal is the authorized policy, and the predicate is exported so structural and mark
 * primitives reuse this decision instead of restating it.
 */
export function markSetSemanticallySafe(marks: MarkModel[]): boolean {
    if (markCarriersOpaque(marks)) {
        return false;
    }

    let hasColor = false;
    let hasHighlight = false;

    for (const mark of marks) {
        const type = mark.type;

        if (isExtensionName(type) || KNOWN_MARK_TYPES.indexOf(type) < 0) {
            return false;
        }

        if (type === 'color') {
            hasColor = true;
        }

        if (type === 'highlight') {
            hasHighlight = true;
        }
    }

    return !hasColor || !hasHighlight;
}

/**
 * WE-M1.4.2-R1 (CP01) + WE-M1.4.3-CP0 (C02): a text run is protected when it carries opaque or unknown
 * metadata in its own carrier bags or inside one of its marks, or when its mark set cannot be proved
 * safe to copy or partition. Until explicit semantic partitioning rules are authorized for that
 * metadata, a protected run may only be kept whole and untouched: it may not be modified, split,
 * removed, merged with another occurrence, or used as a formatting-inheritance source. Preserving an
 * unknown payload while changing the text it describes does not establish semantic preservation, two
 * equal unknown payloads do not establish merge semantics, and duplicating a warning-bearing mark set
 * would introduce a canonical violation, so the engine refuses rather than inventing a policy
 * (architectural answer 1).
 */
export function protectedTextRun(item: InlineItemModel): boolean {
    return carriersPresent(item) || !markSetSemanticallySafe(item.marks);
}

interface TextMutationPlan {
    ok: boolean;
    /** The selection-contract status a precondition faulted with, or `refused` for a budget. */
    status: string;
    code: string;
    diagnostics: Finding[];
    startOffset: number;
    endOffset: number;
    removedLength: number;
    insertedLength: number;
    affinity: string;
    stepKind: string;
    headCount: number;
    tailStart: number;
    /** Index of the origin run the inserted text inherits formatting from, or -1 for none. */
    inheritIndex: number;
    affectedOccurrences: number;
    structuralChanges: number;
    /** The container the command names, proved to exist in both the origin and the working copy. */
    containerAddress: SnapshotAddress;
    /** True when the command is proved to be a logically empty edit, so nothing is rebuilt. */
    noChange: boolean;
    /** M14.2-F01 answer D: the affinity inheritance is resolved from, focus for a collapsed selection. */
    inheritAffinity: string;
}

interface TextMutationOutcome {
    ok: boolean;
    status: string;
    code: string;
    diagnostics: Finding[];
    /** False when the command ran and normalization proved the document is canonically unchanged. */
    changed: boolean;
    step: MappingStepRecord | null;
}

/**
 * Plan one text command against the origin snapshot. Everything the mutation will do is decided here,
 * including the budget charge, so an over-budget command refuses before a single result node exists.
 */
function planTextMutation(origin: Snapshot, workingModel: DocumentModel, command: TransactionCommand, limits: TransactionLimits): TextMutationPlan {
    const empty: TextMutationPlan = {
        ok: false,
        status: '',
        code: '',
        diagnostics: [],
        startOffset: 0,
        endOffset: 0,
        removedLength: 0,
        insertedLength: 0,
        affinity: '',
        stepKind: '',
        headCount: 0,
        tailStart: 0,
        inheritIndex: -1,
        affectedOccurrences: 0,
        structuralChanges: 0,
        containerAddress: null as unknown as SnapshotAddress,
        noChange: false,
        inheritAffinity: '',
    };

    const refusePlan = (status: string, code: string, message: string, diagnostics: Finding[] = []): TextMutationPlan => {
        const plan: TextMutationPlan = {
            ok: false,
            status,
            code,
            diagnostics: diagnostics.length > 0 ? diagnostics : [{ code, severity: 'error', message, path: null }],
            startOffset: 0,
            endOffset: 0,
            removedLength: 0,
            insertedLength: 0,
            affinity: '',
            stepKind: '',
            headCount: 0,
            tailStart: 0,
            inheritIndex: -1,
            affectedOccurrences: 0,
            structuralChanges: 0,
            containerAddress: null as unknown as SnapshotAddress,
            noChange: false,
            inheritAffinity: '',
        };

        return plan;
    };

    const insertBearing = command.kind === COMMAND_KIND.insertText;
    let startOffset = 0;
    let endOffset = 0;
    let affinity = '';
    let inheritAffinity = '';
    let stepKind = '';
    let containerAddress: SnapshotAddress;
    let insertedText = '';

    if (insertBearing) {
        const insert = command as InsertTextCommand;
        containerAddress = insert.container;
        startOffset = insert.offset;
        endOffset = insert.offset;
        affinity = insert.affinity;
        inheritAffinity = insert.affinity;
        insertedText = insert.text;
        stepKind = 'insert';
    } else {
        const selectionBearing = command as DeleteSelectionCommand | ReplaceSelectionCommand;
        const range = getSelectionRange(origin, selectionBearing.selection);

        if (range.status !== SELECTION_STATUS.ok) {
            return refusePlan(range.status, '', 'the selection does not resolve to an ordered range in the origin snapshot.', range.diagnostics);
        }

        const start = range.start as DocumentPosition;
        const end = range.end as DocumentPosition;
        containerAddress = start.container;
        startOffset = start.offset;
        endOffset = end.offset;

        // The ordered start keeps the affinity of whichever endpoint came first, and that is the
        // affinity the mapping step records. M14.2-F01 answer D: formatting inheritance is resolved
        // from the original ordered start for a noncollapsed selection and from the original FOCUS
        // position for a logically collapsed one, so a collapsed selection whose anchor and focus
        // carry different affinities inherits from the focus rather than the anchor.
        affinity = start.affinity;
        inheritAffinity = range.collapsed ? selectionBearing.selection.focus.affinity : start.affinity;

        if (command.kind === COMMAND_KIND.replaceSelection) {
            stepKind = range.collapsed ? 'insert' : 'replace';
            insertedText = (command as ReplaceSelectionCommand).text;
        } else {
            stepKind = 'delete';
        }
    }

    // The origin story entry is the accepted logical-offset index for this container: it carries the
    // occurrence list, the cumulative logical offsets and the caret boundaries, so the mutation reads
    // the same offsets the selection contract computed rather than recomputing them.
    const entry = textEntryForAddress(storyIndexOf(origin), containerAddress);

    if (entry === null) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.containerNotTextBearing, 'the command names a container that is not a supported text-bearing container, so there is no text for the command to edit.');
    }

    if (classifyBlockType(entry.blockType) !== 'text-bearing') {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.containerNotTextBearing, 'the command names a container whose kind is outside the authorized text-bearing coverage matrix.');
    }

    // The same structural path is resolved in the private working copy, which is where the mutation
    // actually runs. The path was already proved against the origin snapshot by the transaction's
    // semantic validation pass, so failing here means the copy is not a faithful copy.
    const located = resolvePathValue(workingModel, containerAddress.path, origin.limits.depthBound);

    if (located.status !== 'found') {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the private working copy does not hold the container the command names, so the copy is not a faithful copy of the origin snapshot.');
    }

    const block = located.value as unknown as BlockModel;
    const content = block.content as InlineItemModel[];

    if (content.length !== entry.occurrences.length) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the private working copy holds a different occurrence count than the origin snapshot indexes, so the copy is not a faithful copy.');
    }

    const prefix = entry.prefix;
    const total = content.length;

    // Both endpoints must be caret boundaries in the origin container. An interior-grapheme endpoint
    // refuses rather than snapping, which is the accepted selection layer's own fault code.
    if (!caretAt(entry, startOffset) || (endOffset !== startOffset && !caretAt(entry, endOffset))) {
        return refusePlan(TRANSACTION_STATUS.refused, SELECTION_CODE.cursorNotCaret, 'an endpoint falls inside a grapheme cluster rather than on one of its boundaries; the command refuses rather than snapping the endpoint to a boundary.');
    }

    if (startOffset > endOffset) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.selectionInvalid, 'the ordered range runs backwards, which the selection contract has already ordered; the command is refused rather than reinterpreted.');
    }

    // The affected window. Everything before `headCount` ends at or before the range start and is kept
    // verbatim; everything from `tailStart` begins at or after the range end and is kept verbatim.
    let headCount = total;

    for (let index = 0; index < total; index += 1) {
        if (prefix[index + 1] > startOffset) {
            headCount = index;
            break;
        }
    }

    let tailStart = total;

    for (let index = 0; index < total; index += 1) {
        if (prefix[index] >= endOffset) {
            tailStart = index;
            break;
        }
    }

    // An empty text run contributes no logical length, so the prefix can repeat an offset and the two
    // scans can cross. The window is then empty, and the runs around the caret stay untouched.
    if (tailStart < headCount) {
        tailStart = headCount;
    }

    const insertedLength = insertedText === '' ? 0 : codePointCount(insertedText);

    // M14.2-F03: a logically empty edit is committed here, before the affected window is walked a
    // second time, before any budget is charged and before a single run is rebuilt or normalized.
    // Everything the command still has to satisfy already ran above: the container is proved to
    // exist in the origin story, to be text-bearing and inside the coverage matrix, both endpoints
    // are caret boundaries (so an interior-grapheme endpoint still refuses), and the range is
    // ordered. Removing nothing and inserting nothing cannot change the document.
    if (endOffset === startOffset && insertedLength === 0) {
        const emptyEdit: TextMutationPlan = {
            ok: true,
            status: '',
            code: '',
            diagnostics: [],
            startOffset,
            endOffset,
            removedLength: 0,
            insertedLength: 0,
            affinity,
            stepKind,
            headCount: 0,
            tailStart: 0,
            inheritIndex: -1,
            affectedOccurrences: 0,
            structuralChanges: 0,
            containerAddress,
            noChange: true,
            inheritAffinity,
        };

        return emptyEdit;
    }

    // The run the inserted text inherits formatting from, resolved from the affinity the command used
    // at the ambiguous boundary. Upstream takes the run that ends at the caret; downstream takes the
    // run that begins at it; a caret strictly inside a run takes that run either way. When that side
    // is absent, or is an atomic occurrence rather than a text run, the inserted text carries no
    // formatting at all, which is the same answer the accepted position contract gives for the
    // insertion context.
    let inheritIndex = -1;

    if (insertedLength > 0) {
        const caretIsBoundary = prefix[headCount] === startOffset;
        const upstreamIndex = caretIsBoundary ? headCount - 1 : headCount;
        const chosen = inheritAffinity === 'downstream' ? headCount : upstreamIndex;

        if (chosen >= 0 && chosen < total && content[chosen].type === 'text' && markSetSemanticallySafe(content[chosen].marks)) {
            inheritIndex = chosen;
        }
    }

    // Walk the window once to prove the atomic occurrences and count the result runs the command will
    // create, before anything is allocated.
    let createdRuns = 0;

    for (let index = headCount; index < tailStart; index += 1) {
        const item = content[index];
        const spanStart = prefix[index];
        const spanEnd = prefix[index + 1];

        if (item.type !== 'text') {
            if (!removableInlineType(item.type)) {
                return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.selectionInvalid, 'the selected range covers an inline occurrence this milestone is never authorized to mutate; the command is refused rather than partially applied.');
            }

            if (spanStart < startOffset || spanEnd > endOffset) {
                return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.selectionInvalid, 'the selected range covers only part of an atomic inline occurrence; the whole occurrence has to be selected before it can be removed.');
            }

            // M14.2-F01: an atomic occurrence carries its own semantic payload (a bookmark keeps its
            // name and edge, a resource keeps its reference) inside the same unknown bag that holds the
            // occurrence itself, so removing the whole occurrence removes that payload with it. Nothing
            // is re-partitioned, so no metadata is left dangling or duplicated. Only opaque content, and
            // inline kinds outside the authorized coverage matrix, are refused, and both refusals are
            // proved above this point.
            continue;
        }

        // M14.2-F04: a tolerated zero-length text run contributes no logical length, so a half-open
        // interval never selects it. It stays in the result verbatim and is never re-created, which
        // means it can never take part in a merge and the command never manufactures a new empty run.
        if (spanEnd === spanStart) {
            continue;
        }

        const beforeLength = Math.min(startOffset, spanEnd) - spanStart;
        const afterLength = spanEnd - Math.max(spanStart, endOffset);

        // M14.2-F01 / WE-M1.4.2-R1 CP01: a run carrying opaque or unknown metadata - in its own carrier
        // bags or inside one of its marks - may only be kept whole and untouched. Splitting it would
        // duplicate the payload across two runs, removing it would drop the payload, and modifying it
        // (deleting a prefix, a suffix, or any interior part of its text) would leave a payload that
        // still describes text it no longer matches. None of those is a semantic preservation, so the
        // command refuses rather than the engine inventing a partitioning rule. Insertion at a valid
        // boundary next to a protected run stays supported, because the protected occurrence itself is
        // then never part of the affected window.
        if (protectedTextRun(item)) {
            if (beforeLength > 0 && afterLength > 0) {
                return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the edit would split a text run that carries opaque or unknown metadata; that metadata has no defined partitioning semantics, so the command is refused rather than duplicating it across two runs.');
            }

            if (beforeLength + afterLength < spanEnd - spanStart) {
                return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the edit would modify, shorten or remove a text run that carries opaque or unknown metadata; keeping the payload while changing the text it describes is not semantic preservation, so the command is refused rather than dropping or re-partitioning it.');
            }
        }

        if (beforeLength > 0) {
            createdRuns += 1;
        }

        if (afterLength > 0) {
            createdRuns += 1;
        }
    }

    if (insertedLength > 0) {
        createdRuns += 1;
    }

    let affectedOccurrences = (tailStart - headCount) + createdRuns;

    if (inheritIndex !== -1 && (inheritIndex < headCount || inheritIndex >= tailStart)) {
        affectedOccurrences += 1;
    }

    // M14.2-F02: local normalization is bounded to the runs this command created plus their two
    // immediate neighbours, so a merged run can never keep absorbing neighbours along an unlimited
    // chain. A neighbour that could take part in a merge is charged here, before anything is
    // allocated, so the affected-occurrence allowance cannot be bypassed through normalization. A
    // neighbour already counted as the window or as the inheritance source is not counted twice.
    if (createdRuns > 0) {
        const leftNeighbour = headCount - 1;
        const rightNeighbour = tailStart;

        if (leftNeighbour >= 0 && leftNeighbour !== inheritIndex && content[leftNeighbour].type === 'text') {
            affectedOccurrences += 1;
        }

        if (rightNeighbour < total && rightNeighbour !== inheritIndex && content[rightNeighbour].type === 'text') {
            affectedOccurrences += 1;
        }
    }

    if (affectedOccurrences > limits.maxAffectedOccurrences) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the command would read or create ' + affectedOccurrences + ' inline occurrences, more than the ' + limits.maxAffectedOccurrences + ' the affected-occurrence allowance permits; the refusal happens before any result node is allocated.');
    }

    // A command with a non-empty window or with text to insert asks for a container rewrite; the charge
    // is taken from the plan so the refusal is predictable, and it is the one structural node a text
    // command can change.
    const structuralChanges = tailStart > headCount || insertedLength > 0 ? 1 : 0;

    if (structuralChanges > limits.maxStructuralChanges) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the command would rewrite the content collection of ' + structuralChanges + ' text-bearing container, more than the ' + limits.maxStructuralChanges + ' the structural-change allowance permits.');
    }

    const finished: TextMutationPlan = {
        ok: true,
        status: '',
        code: '',
        diagnostics: [],
        startOffset,
        endOffset,
        removedLength: endOffset - startOffset,
        insertedLength,
        affinity,
        stepKind,
        headCount,
        tailStart,
        inheritIndex,
        affectedOccurrences,
        structuralChanges,
        containerAddress,
        noChange: false,
        inheritAffinity,
    };

    return finished;
}

/**
 * Execute a planned text command over the private working copy and normalize the runs it touched
 * locally. The plan already proved every precondition and charged every budget, so this pass only
 * allocates. The origin container's collection is never touched: the working copy is a separate
 * canonical model, and the origin snapshot stays byte-identical whatever the outcome.
 */
function executeTextMutation(workingModel: DocumentModel, origin: Snapshot, plan: TextMutationPlan, insertedText: string): TextMutationOutcome {
    const containerAddress = plan.containerAddress;
    const located = resolvePathValue(workingModel, containerAddress.path, origin.limits.depthBound);

    if (located.status !== 'found') {
        return { ok: false, status: TRANSACTION_STATUS.refused, code: TRANSACTION_CODE.workingCopyUnavailable, diagnostics: [], changed: false, step: null };
    }

    const block = located.value as unknown as BlockModel;
    const content = block.content as InlineItemModel[];
    const entry = textEntryForAddress(storyIndexOf(origin), containerAddress);

    if (entry === null) {
        return { ok: false, status: TRANSACTION_STATUS.refused, code: TRANSACTION_CODE.containerNotTextBearing, diagnostics: [], changed: false, step: null };
    }

    const prefix = entry.prefix;
    const headCount = plan.headCount;
    const tailStart = plan.tailStart;

    const inheritedMarks: MarkModel[] = plan.inheritIndex === -1 ? [] : content[plan.inheritIndex].marks;

    const next: InlineItemModel[] = [];
    const created: boolean[] = [];
    let insertedPlaced = false;

    for (let index = 0; index < headCount; index += 1) {
        next.push(content[index]);
        created.push(false);
    }

    for (let index = headCount; index < tailStart; index += 1) {
        const item = content[index];
        const spanStart = prefix[index];
        const spanEnd = prefix[index + 1];

        if (item.type !== 'text') {
            continue;
        }

        // M14.2-F04: a zero-length run is never selected by a half-open interval, so it is kept
        // verbatim and stays un-created. It therefore cannot take part in a merge, and the command
        // never manufactures a new empty run.
        if (spanEnd === spanStart) {
            next.push(item);
            created.push(false);
            continue;
        }

        const beforeLength = Math.min(plan.startOffset, spanEnd) - spanStart;
        const afterLength = spanEnd - Math.max(spanStart, plan.endOffset);
        const runLength = codePointCount(item.text);

        // M14.2-F01: an existing run is rebuilt with sliceTextRun, which keeps every authored field
        // of the source run; only the text value changes.
        if (beforeLength > 0) {
            next.push(sliceTextRun(item, sliceText(item.text, 0, beforeLength)));
            created.push(true);
        }

        // The inserted run sits after the front slice of the run that carries the caret, which is the
        // first run in the window. When the window is empty the run is placed between the untouched
        // halves instead.
        if (!insertedPlaced && plan.insertedLength > 0) {
            next.push(blankTextRun(insertedText, inheritedMarks));
            created.push(true);
            insertedPlaced = true;
        }

        if (afterLength > 0) {
            next.push(sliceTextRun(item, sliceText(item.text, runLength - afterLength, runLength)));
            created.push(true);
        }
    }

    if (!insertedPlaced && plan.insertedLength > 0) {
        next.push(blankTextRun(insertedText, inheritedMarks));
        created.push(true);
    }

    for (let index = tailStart; index < content.length; index += 1) {
        next.push(content[index]);
        created.push(false);
    }

    // M14.2-F02: local normalization is bounded. The window is the span of runs this command created
    // plus their two immediate neighbours, so a merged run never keeps absorbing neighbours along an
    // unlimited chain and unrelated pre-existing run boundaries stay intact. Two adjacent runs merge
    // only when their complete formatting and semantic metadata are equivalent and at least one of
    // them is a run this command created - a pair the origin document already chose to keep separate
    // is never merged, because that would be global normalization of unrelated content. M14.2-F04:
    // a zero-length text run is a second barrier. The accepted reader tolerates such a run and reports
    // the `validation.textEmpty` warning for it, and no text command ever creates one, so absorbing it
    // would silently repair an unrelated tolerated condition; it stays verbatim. WE-M1.4.2-R1 (CP01): so
    // is a protected run. WE-M1.4.4-R1 (F05) routes the merge through the shared routine above, so the
    // text and mark commands normalize through one path and each merged run is materialized once.
    normalizeLocalRuns(next, created, protectedTextRun);

    // WE-M1.4.2-R1 (CP04): warning safety, established from the mutation invariants rather than from a
    // diagnostics count. `validation.textEmpty` is the only canonical warning this mutation can
    // manufacture - it is reported once per zero-length text run - and no path in this file builds an
    // empty run: `blankTextRun` is reached only when the plan proved a nonempty insertion, and every
    // slice carries a positive length. So the number of zero-length text runs in the result must equal
    // the number in the origin container, which pins that warning's contribution exactly: tolerated
    // occurrences survive verbatim (M14.2-F04) and no new one appears. Every other warning the
    // validator can raise for inline content depends on fields this code never invents - a new run is
    // always `type: 'text'` with null `x` and `unknown` carriers and marks copied from an existing run -
    // so `inlineTypeUnknown`, `extensionUnknown`, `extensionNameInvalid` and `imageAltMissing` cannot
    // grow. WE-M1.4.3-CP0 (C02) closes the mark half of that argument: a run whose mark set is not
    // semantically safe to copy or partition (an unknown or extension mark type, a simultaneous
    // color/highlight pair, or a mark carrying its own payload) is protected, so it is never sliced,
    // merged, removed, or used as an inheritance source, and the warning it carries stays exactly once
    // in the result. Every mark set this code does copy is one the validator reports no warning for.
    // The accepted snapshot construction path then refuses whenever the finding count exceeds the
    // inherited `maxDiagnostics` allowance, because `createSnapshot` rejects a truncated validation, so
    // diagnostic truncation can never be mistaken for warning safety. The conclusion below is structural,
    // never a diagnostics-list count.
    let emptyRunsOrigin = 0;

    for (const item of content) {
        if (item.type === 'text' && item.text === '') {
            emptyRunsOrigin += 1;
        }
    }

    let emptyRunsNext = 0;

    for (const item of next) {
        if (item.type === 'text' && item.text === '') {
            emptyRunsNext += 1;
        }
    }

    if (emptyRunsNext !== emptyRunsOrigin) {
        return {
            ok: false,
            status: TRANSACTION_STATUS.refused,
            code: TRANSACTION_CODE.resultInvalid,
            diagnostics: [
                {
                    code: TRANSACTION_CODE.resultInvalid,
                    severity: 'error',
                    message: 'the mutation would change the number of zero-length text runs in the container, which would add or remove a tolerated validation.textEmpty warning; text mutations preserve existing empty runs and never create new ones.',
                    path: null,
                },
            ],
            changed: false,
            step: null,
        };
    }

    // No-change is proved by comparing the result collection with the origin's, not by reprinting the
    // document. Untouched runs are the same objects, so the comparison only descends into the runs
    // this command actually built.
    let unchanged = next.length === content.length;

    if (unchanged) {
        for (let index = 0; index < content.length; index += 1) {
            if (!plainValueEqual(content[index], next[index])) {
                unchanged = false;
                break;
            }
        }
    }

    if (unchanged) {
        return { ok: true, status: '', code: '', diagnostics: [], changed: false, step: null };
    }

    block.content = next;

    const step: MappingStepRecord = {
        kind: plan.stepKind,
        container: containerAddress,
        startOffset: plan.startOffset,
        endOffset: plan.endOffset,
        removedLength: plan.removedLength,
        insertedLength: plan.insertedLength,
        targetContainer: null,
        affinity: plan.affinity,
    };

    return { ok: true, status: '', code: '', diagnostics: [], changed: true, step };
}

/**
 * The whole of one text command: plan, charge, execute, normalize. The caller owns the private working
 * copy and decides what to do with the outcome; this function publishes nothing.
 */
export function applyTextMutationCommand(workingModel: DocumentModel, origin: Snapshot, command: TransactionCommand, limits: TransactionLimits): TextMutationOutcome {
    const plan = planTextMutation(origin, workingModel, command, limits);

    if (!plan.ok) {
        return { ok: false, status: plan.status, code: plan.code, diagnostics: plan.diagnostics, changed: false, step: null };
    }

    // M14.2-F03: the plan proved this is a logically empty edit, so there is nothing to rebuild, no
    // run to normalize and no result to compare. The caller keeps the origin snapshot identity.
    if (plan.noChange) {
        return { ok: true, status: '', code: '', diagnostics: [], changed: false, step: null };
    }

    const insertedText = plan.insertedLength === 0 ? '' : (command as InsertTextCommand | ReplaceSelectionCommand).text;

    return executeTextMutation(workingModel, origin, plan, insertedText);
}

/**
 * WE-M1.4.2-R1 (CP02): the shared proof every empty-edit path needs before it may answer "no change"
 * - the endpoint must address a text-bearing container and must sit on a grapheme boundary of that
 * container. A logically collapsed selection is not by itself proof of a caret-valid position, because
 * collapsing only compares the two endpoints; a caret inside a combining-character grapheme or inside
 * an emoji ZWJ sequence collapses perfectly and is still an interior-grapheme position. Answering
 * false here sends the command back through the normal planning path, which re-runs this proof and
 * publishes the accepted `selection.cursorNotCaret` refusal.
 */
function caretProvenEmptyEditAt(origin: Snapshot, container: SnapshotAddress, offset: number): boolean {
    const entry = textEntryForAddress(storyIndexOf(origin), container);

    return entry !== null
        && classifyBlockType(entry.blockType) === 'text-bearing'
        && caretAt(entry, offset);
}

/**
 * M14.2-F03: prove from the origin snapshot alone that one supported text command is a logically
 * empty edit, so `applyTransaction` can commit it as a no-change before the working-copy budget and
 * before any copy is acquired. The predicate is deliberately conservative: it answers true only for
 * one of the three authorized text commands whose range is collapsed and whose inserted text is
 * empty, and only for a container the origin story proves text-bearing, and only once every endpoint
 * involved is proved caret-valid (CP02 above). A caret that is not a grapheme boundary answers false,
 * so the normal path still produces the interior-grapheme refusal, and an unsupported command kind
 * answers false, so `transaction.primitiveUnavailable` stays where it is. Nothing the lifecycle
 * validates is skipped: the command has already passed its origin-snapshot semantic validation when
 * this predicate runs.
 */
export function isLogicallyEmptyTextEdit(origin: Snapshot, command: TransactionCommand): boolean {
    if (command.kind === COMMAND_KIND.insertText) {
        const insert = command as InsertTextCommand;

        if (insert.text !== '') {
            return false;
        }

        return caretProvenEmptyEditAt(origin, insert.container, insert.offset);
    }

    if (command.kind === COMMAND_KIND.deleteSelection) {
        const range = getSelectionRange(origin, (command as DeleteSelectionCommand).selection);
        const start = range.start;
        const end = range.end;

        if (range.status !== SELECTION_STATUS.ok || !range.collapsed || start === null || end === null) {
            return false;
        }

        return caretProvenEmptyEditAt(origin, start.container, start.offset)
            && caretProvenEmptyEditAt(origin, end.container, end.offset);
    }

    if (command.kind === COMMAND_KIND.replaceSelection) {
        const replace = command as ReplaceSelectionCommand;

        if (replace.text !== '') {
            return false;
        }

        const range = getSelectionRange(origin, replace.selection);
        const start = range.start;
        const end = range.end;

        if (range.status !== SELECTION_STATUS.ok || !range.collapsed || start === null || end === null) {
            return false;
        }

        return caretProvenEmptyEditAt(origin, start.container, start.offset)
            && caretProvenEmptyEditAt(origin, end.container, end.offset);
    }

    return false;
}
