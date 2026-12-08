// WE-M1.4.3: the structural mutation primitives - `splitBlock` and `mergeBlocks`.
//
// One module owns the whole of a structural edit, mirroring the accepted layout of the text module:
// planning, resource accounting, mutation execution, structural address correction and the mapping
// step record. The module is internal. It is reached only from `applyTransaction`, it never publishes
// a snapshot, and the value it hands back is either a refusal or a record of what actually ran, so no
// intermediate working state escapes the transaction (AD-01, AD-02 architectural constraint).
//
// The order inside one command is deliberate, and it is what makes a budget refusal cheap:
//
//   1. container proof      - the origin story entry for every named container
//   2. caret proof          - the split offset is a caret boundary of that container
//   3. identity proof       - the supplied new authored identity is well formed and unused
//   4. policy proof         - metadata, semantic attachments and reference safety
//   5. planning             - the occurrence partition, the straddling run, the join offset
//   6. budget accounting    - charged from the plan, before a single result node is allocated
//   7. correction preflight - the affected-address enumeration is counted, not allocated
//   8. execution            - the new content collections and the parent collection rewrite
//   9. correction records   - allocated only after the preflight passed
//
// Canonical model types, the story index, the grapheme primitives, the accepted semantic-protection
// predicates and the accepted addressing facilities are all reused; nothing here re-implements the
// model, segmentation, protection or addressing. There is no parallel editable document model, no
// intermediate snapshot publication and no multi-command execution.
//
// ---------------------------------------------------------------------------
// Authorized coverage (recorded exactly, so a caller can tell what is guaranteed)
//
//   Block kinds: `paragraph` only. `heading`, `code`, `list`, `blockquote`, `group`, `table`,
//   `image`, `horizontalRule`, `pageBreak`, `opaque` and any `ext:` name are inspectable but never
//   structurally edited, so a command naming one refuses with `transaction.containerNotTextBearing`
//   when the block is not text-bearing and `transaction.selectionInvalid` when it is a text-bearing
//   block outside this coverage matrix.
//
//   Parent kinds: every canonically valid parent of a paragraph, which is the document, a section,
//   a blockquote's and a group's `blocks`, a list-item's `blocks` and a table-cell's `blocks`. The
//   paragraph is inserted or removed inside its own parent collection; nothing is reparented,
//   promoted, demoted or restructured.
//
//   Paragraph metadata copied to a split tail, field by field against the pinned BlockModel:
//     copied    type, kind, styleId, format (deep plain copy), layout (deep plain copy)
//     replaced  id (the explicitly supplied newId)
//     reset     name, hidden, protected, description, fallback, level, quoteStyle, quoteCitation,
//               codeLanguage, showLineNumbers, wrap, ordered, numberingId, numberingInstanceId,
//               start, restart, items, columns, rows, blocks, tableFormat, listFormat, image, x,
//               unknown
//   Nothing is copied through a generic clone of the whole block record, so authored identity,
//   list/numbering attachments, comment/annotation attachments and unknown extension metadata can
//   never leak into the tail by accident.
//
//   Refused attachments (split and merge): a paragraph carrying an `x` extension map or an `unknown`
//   bag, a `format.numbering` numbering attachment, a `numberingId` or `numberingInstanceId`
//   reference, a `listFormat`, `tableFormat` or `image` placement, or a non-default `ordered`,
//   `start`, `restart`, `items`, `columns`, `rows` or `blocks`. The engine refuses rather than
//   dropping the attachment or inventing a precedence or conflict-resolution rule.
//
//   Inline whole-occurrence relocation policy (WE-M1.4.3-R1 F01). A structural command re-hosts an
//   inline occurrence whole into another paragraph, so authorization is stated positively against the
//   pinned inline vocabulary rather than by exclusion. Canonical acceptance is not treated as evidence
//   of relocation safety:
//     authorized  `text`  - only when the accepted predicate `markSetSemanticallySafe()` proves the
//                 mark set safe to carry, and neither the run nor any of its marks carries an `x`
//                 extension map or an `unknown` bag, and no mark carries a `styleId` registry edge
//     authorized  `lineBreak`, `tab` - understood occurrences with no payload of their own, accepted
//                 only when the occurrence itself carries no carrier bag
//     authorized  `image` - only when `image.resourceId` names nothing, because the pinned edge
//                 inventory keys a resource reference at the occurrence's own address
//     refused     `noteRef` (the pinned deferred vocabulary), `field`, `bookmark`, `symbol`, `math`
//                 and `contentControl` (the pinned reserved vocabulary), `opaque`, every `ext:` name,
//                 and every inline kind outside the pinned vocabulary - none has established
//                 contextual semantics, so each refuses rather than being re-hosted
//     refused     any occurrence above carrying a carrier bag on itself or inside one of its marks,
//                 and any occurrence carrying a registry edge (a mark `styleId` or an
//                 `image.resourceId`) whose source address the move would have to rewrite
//   A protected text run, as the shared `protectedMutationRun()` predicate defines it (WE-M1.4.4-R1 C01),
//   is therefore never relocated whole: that predicate is the single authority, so a run whose mark set it
//   cannot prove safe, or which carries a revision-family mark, stays byte-identical in the paragraph that already
//   holds it. Whole-occurrence
//   relocation remains distinct from partitioning, modification, deletion and normalization, which keep
//   their own refusals. Representations the pinned validator refuses outright (a `lineBreak` with a
//   malformed `kind` or `clear`, an `opaque` with no `kind`, marks on a non-text occurrence) can never
//   reach an accepted snapshot, so the validator refusal is documented rather than a mutation fixture
//   being invented for them.
//
//   Reference policy: the pinned reference vocabulary is registry-only - the edge inventory a
//   snapshot publishes keys every edge by its SOURCE node address and names the roles `styleId`,
//   `numberingId`, `numberingInstanceId`, `format.numbering.numberingId`, `image.resourceId`, a mark's
//   `styleId` and a carrier payload's `resourceId`. No edge in the pinned contract targets a document
//   node and the contract defines no text-range reference, so "a paragraph identity with inbound
//   references" has no representation to find; that architectural ambiguity is recorded rather than
//   resolved by invention. What the contract does support is the removal of registry edges: retiring
//   a paragraph would drop the registry edges that paragraph itself carries, so merge proves
//   reference safety by comparing the retired paragraph's own block-level edge inventory with the
//   retained paragraph's, and a paragraph carrying an edge the retained one does not refuses with
//   `transaction.resultInvalid`. Inline occurrences move whole, so every edge they carry keeps its
//   own target unchanged. No reference is rewritten, relocated or redirected.
//
// ---------------------------------------------------------------------------
// Budget units and charging rules. Each rule is stated here so the accounting in code is checkable
// against a document rather than inferred from it.
//
//   maxAffectedOccurrences  unit: inline occurrences plus the paragraph records the command touches
//     split: once for every origin occurrence in the paragraph the command partitions (the partition
//     decision inspects every one of them, including the ones it only re-hosts), plus once for every
//     result occurrence the command materializes - the two text-run slices of the straddling run when
//     there is one - plus twice for the paragraph records: the retained origin paragraph, whose own
//     content collection is rewritten, and the created tail paragraph (WE-M1.4.3-R1 CP02: the inherited
//     charge counted the tail but omitted the origin paragraph, so the accepted resource table and the
//     implementation disagreed by one for every shape).
//     merge: once for every origin occurrence in each of the two paragraphs (both collections are read
//     and the second is re-hosted), plus twice for the paragraph records: the retained paragraph, whose
//     content collection is extended, and the retired paragraph. No occurrence is rebuilt, because the
//     merge concatenates the two collections without normalization.
//     The affected-occurrence allowance and the structural-change allowance measure different resource
//     dimensions - occurrences read or materialized versus structural nodes changed - and they may overlap:
//     the created tail paragraph is charged by both, because it is an occurrence the command materializes
//     and a node the command changes. Neither allowance is a proxy for the other, neither is derived from
//     the other, and satisfying one says nothing about the other.
//
//   maxStructuralChanges    unit: structural nodes the transaction changed
//     split: 3 - the original paragraph (its own content collection rewritten), the created tail
//     paragraph, and the parent whose child collection gains an entry.
//     merge: 3 - the retained paragraph (its content collection extended), the retired paragraph, and
//     the parent whose child collection loses an entry.
//     Ancestors above the parent are untouched, so they are not charged.
//
//   maxMappingSteps         unit: mapping steps published
//     1 per executed structural command, charged in `applyTransaction` before the step reaches the
//     publisher, exactly as the text commands do.
//
//   maxAddressCorrections   unit: address corrections published
//     the number of ID-bearing structural addresses that change index, enumerated and counted before
//     a single correction record is allocated. The domain is exactly `ID_BEARING_KINDS` - section,
//     block, list-item, table-row and table-cell - because those are the nodes the pinned contract
//     gives an authored identity and an address correction exists to tell a caller where a position's
//     container moved to. Inline occurrences and marks carry no identity and are never named by a
//     position, so they are outside the domain; so are table columns, which the pinned contract does
//     not treat as ID-bearing. Every affected sibling and every ID-bearing node below it is corrected,
//     which is the complete set: a split inserts at index i, so every sibling after i and everything
//     below them shifts by one; a merge removes index i, so the same set shifts back by one. Compact
//     prefix transformations are recorded as a future optimization, not implemented here (TD-52 stays open).
//     Enumeration is budget-aware (WE-M1.4.3-R1 F02, bounded further by CP01): the counter is handed the
//     allowance that is still unspent and stops the moment the next ID-bearing occurrence would exceed it.
//     A traversal frame carries its own container and collection cursors, so a container's children are
//     materialized one at a time rather than every child of a collection being pushed onto the stack at once.
//     That bounds three dimensions at once: the ID-bearing occurrences processed (at most allowance + 1),
//     the child entries inspected (one per occurrence the traversal actually reaches, never one per sibling
//     of a wide collection) and the traversal frames held at any moment (one per level of the current path,
//     never one per pending sibling). It allocates no structural path and no correction record while counting.
//     The refusal reason reports the actual work - occurrences visited, child entries inspected, frames
//     created, peak pending frames and the correction records materialized - which is the permanent evidence
//     that enumeration stopped at its allowance rather than after a full walk. A visited count alone would
//     prove only that processing stopped, not that enumeration or temporary allocation stayed bounded.
//
//   maxResultNodes          unit: model nodes the result snapshot may hold
//     enforced by the accepted snapshot construction path, which is handed the resolved allowance as
//     its canonical walk bound. The engine therefore measures the actual result - the created
//     paragraph, the reconstructed text run, the copied format and layout records and every re-hosted
//     occurrence - rather than estimating growth from the number of created paragraphs (AD-S03).
//     Predictable growth is additionally charged before allocation (WE-M1.4.3-R1 F03, corrected by CP03):
//     the prediction is stated in the accounting domain of the accepted canonical gate - `checkModelShape`'s
//     model-node counter, reached through the shared `countShapeNodes` helper rather than a second definition
//     of what a model node is - and not in the structural walk's domain, which counts a strict subset of the
//     same tree and therefore under-charges the document's `meta` record and every copied `ParagraphFormat`
//     and `BlockLayout` subtree. A split adds the created paragraph record, one further inline node plus one
//     node per mark of the straddling run when a text run is reconstructed, and the whole format and layout
//     subtrees the tail copies; a merge retires the second paragraph record together with its own format and
//     layout subtrees. Because prediction and gate count the same domain, an allowance one below the actual
//     requirement refuses in preflight and an allowance at it applies. The gate's separate payload counter, charged
//     against the same allowance for preserved DOM and extension payloads, is checked alongside the model count.
//     Final canonical validation stays mandatory and remains the authoritative backstop for every constraint
//     this module does not predict.
//
//   maxInsertedCodePoints   0 for both commands: a structural command inserts no text.
//   maxMarkRequests         0 for both commands: a structural command requests no mark change.
//
// Warning safety (AD-S04). The conclusion is structural, never a diagnostics-list count, and it reuses
// the accepted predicates. `validation.textEmpty` is the only warning the validator can raise for
// inline content whose count this module can move, and the AD-S01 partition preserves every zero-length
// occurrence exactly once - before the split offset it stays in the head, at or after it it moves to
// the tail - so the count across the two paragraphs together equals the count in the origin paragraph.
// Merge concatenates the two collections without normalization, so it preserves the count too. The one
// place a mark set is duplicated is the straddling run of a split, and that run is only partitioned
// when `markSetSemanticallySafe()` proves the validator raises no warning for its mark set and
// `protectedMutationRun()` proves it carries no carriers and no revision-family mark; a protected or warning-bearing run is never
// partitioned or duplicated, so the warning it carries stays exactly once. Every other warning the
// validator can raise for inline content depends on fields this module never invents. For block-level
// content, the copied records are the origin's own `format` and `layout` values, and every finding the
// validator raises for a paragraph format or a block layout is SEVERITY_ERROR, so a record that already
// passed in the origin cannot introduce or worsen a tolerated warning; the same holds for `styleId`,
// whose registry entry the origin already resolved. Diagnostic truncation cannot masquerade as warning
// safety either, because the accepted snapshot construction path refuses a truncated validation. A
// source-level invariant with permanent regression evidence is the accepted approach; no general
// warning-tracking subsystem is introduced.

import { BlockModel, BlockLayoutModel, DocumentModel, InlineItemModel, ParagraphFormatModel } from '../model/kinds';
import { SnapshotSurface } from '../snapshot/surface';
import { LOOKUP_STATUS } from '../identity/types';
import { SELECTION_CODE } from '../selection/types';
import { codePointOffsetToUtf16 } from '../selection/grapheme';
import { StoryEntry, caretAt, classifyBlockType, storyIndexOf, textEntryForAddress } from '../selection/story';
import { resolvePathValue } from '../traversal/address';
import { AddressStep, CHILD_CONTAINERS, CONTAINER_CHILD, ID_BEARING_KINDS, StructuralPath, SnapshotAddress, contentIdOf, frozenStep, structuralPathsEqual } from '../traversal/types';
import { ReferenceEdge } from '../references/types';
import { Finding } from '../validation/diagnostics';
import { countShapeNodes } from '../validation/model-shape';
import { ModelLimits, MODEL_NODE_CEILING } from '../validation/limits';
import { COMMAND_KIND, TRANSACTION_CODE, TRANSACTION_STATUS, SplitBlockCommand, MergeBlocksCommand } from './types';
import { TransactionLimits } from './limits';
import { carriesRevisionFamilyMark, markSetSemanticallySafe, protectedMutationRun } from './protection';

/** The outcome of one structural command. Nothing here is published; the caller decides. */
export interface StructuralMutationOutcome {
    ok: boolean;
    /** The transaction status a refusal carries, or '' when the command ran. */
    status: string;
    code: string;
    diagnostics: Finding[];
    /** True for both structural commands once they run: neither can be a canonical no-change. */
    changed: boolean;
    /** `split` or `merge`, the mapping step kind the command publishes. */
    stepKind: string;
    /** The origin-qualified container the step names. */
    containerPath: StructuralPath;
    /** split: the result-qualified tail. merge: the origin-qualified container retired. */
    targetPath: StructuralPath;
    startOffset: number;
    endOffset: number;
    affinity: string;
    /** Every ID-bearing address whose index changes, as an origin path and a result path. */
    corrections: { origin: StructuralPath; result: StructuralPath }[];
    /** WE-M1.4.5: the charges the command paid to the transaction-wide allowances. */
    affectedOccurrences: number;
    structuralChanges: number;
}

function refuse(status: string, code: string, message: string): StructuralMutationOutcome {
    return {
        ok: false,
        status,
        code,
        diagnostics: [{ code, severity: 'error', message, path: null }],
        changed: false,
        stepKind: '',
        containerPath: [],
        targetPath: [],
        startOffset: 0,
        endOffset: 0,
        affinity: '',
        corrections: [],
        affectedOccurrences: 0,
        structuralChanges: 0,
    };
}

/** Deep structural equality of two plain model values, key-set based so key order never matters. */
function plainValueEqual(first: unknown, second: unknown): boolean {
    if (first === second) {
        return true;
    }

    if (typeof first !== 'object' || typeof second !== 'object' || first === null || second === null) {
        return false;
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

    const keys = Object.keys(first);

    if (keys.length !== Object.keys(second).length) {
        return false;
    }

    for (const key of keys) {
        if (!Object.hasOwn(second, key) || !plainValueEqual((first as Record<string, unknown>)[key], (second as Record<string, unknown>)[key])) {
            return false;
        }
    }

    return true;
}

/**
 * A deep copy of a plain model record. The pinned `ParagraphFormatModel`, `ParagraphIndentModel`,
 * `ParagraphSpacingModel` and `BlockLayoutModel` records carry no carrier bags, so a plain copy is
 * the whole of the metadata and no unknown extension metadata can travel through it.
 */
function plainCopy(value: unknown): unknown {
    if (value === null || typeof value !== 'object') {
        return value;
    }

    if (Array.isArray(value)) {
        const copied: unknown[] = [];

        for (const member of value) {
            copied.push(plainCopy(member));
        }

        return copied;
    }

    const copied: Record<string, unknown> = {};

    for (const key of Object.keys(value)) {
        copied[key] = plainCopy((value as Record<string, unknown>)[key]);
    }

    return copied;
}

/**
 * The pinned node-id shape, restated because the validator's own predicate is private. Command
 * normalization already proved the field is a non-empty string; this is the shape half of the
 * identity rule, kept here so the semantic half below can only run on a well-formed id.
 */
function nodeIdShape(id: string): boolean {
    if (id.length < 1 || id.length > 64) {
        return false;
    }

    for (let index = 0; index < id.length; index += 1) {
        const code = id.charCodeAt(index);
        const isUpper = code >= 65 && code <= 90;
        const isLower = code >= 97 && code <= 122;
        const isDigit = code >= 48 && code <= 57;
        const isPunct = code === 95 || code === 45 || code === 46 || code === 58;

        if (!isUpper && !isLower && !isDigit && !isPunct) {
            return false;
        }
    }

    return true;
}

/** True when a paragraph carries metadata this checkpoint cannot preserve across a structural edit. */
function unsupportedAttachments(block: BlockModel): boolean {
    if (block.x !== null || block.unknown !== null) {
        return true;
    }

    if (block.numberingId !== null || block.numberingInstanceId !== null || block.listFormat !== null) {
        return true;
    }

    if (block.tableFormat !== null || block.image !== null) {
        return true;
    }

    if (block.format !== null && block.format.numbering !== null) {
        return true;
    }

    if (block.ordered || block.start !== null || block.restart) {
        return true;
    }

    return block.items.length > 0 || block.columns.length > 0 || block.rows.length > 0 || block.blocks.length > 0;
}

/**
 * WE-M1.4.3-R1 (F01): can one inline occurrence be re-hosted into another paragraph whole? The answer is
 * a positive policy read off the pinned vocabulary, never a negative filter over the kinds this module
 * happens to dislike. Canonical acceptance alone is not evidence of relocation safety.
 *
 *   authorized  `text`             - `markSetSemanticallySafe()` proves the mark set can be carried
 *                                    without changing what the validator reports, and no carrier bag sits
 *                                    on the run or inside any of its marks
 *   authorized  `lineBreak`, `tab` - understood occurrences whose only fields are their own, accepted
 *                                    while they carry no carrier bag
 *   refused     `image`            - the pinned validator requires a non-empty `image.resourceId` resolving
 *                                    to an image resource, so every accepted image occurrence carries the
 *                                    edge described below and cannot be re-hosted
 *   refused     `noteRef`          - the pinned deferred vocabulary has no canonical semantics yet
 *   refused     `field`, `bookmark`, `symbol`, `math`, `contentControl` - the pinned reserved vocabulary
 *   refused     `opaque`, `ext:`   - preserved but never interpreted, so context is not established
 *   refused     unknown kind       - outside the pinned vocabulary entirely
 *   refused     carrier bags       - an `x` map or an `unknown` bag on the occurrence or inside one of its
 *                                    marks is opaque metadata whose containing-paragraph context the move
 *                                    would change
 *   refused     registry edges     - the pinned edge inventory keys an `image.resourceId` edge at an inline
 *                                    occurrence's own address and a mark `styleId` edge at that mark's own
 *                                    address, so an occurrence carrying either would need its edge source
 *                                    rewritten, which no reference rewriting authorizes
 *
 * A protected text run, as the shared `protectedMutationRun()` predicate defines it, is therefore never relocated whole: that
 * predicate is the single authority for protection and is never restated here, so
 * a run whose mark set that predicate cannot prove safe, or which carries a revision-family mark, stays byte-identical in the paragraph that already
 * holds it. Relaxing that is future work, not a rule duplicated in this module.
 */
function relocationAuthorized(item: InlineItemModel): boolean {
    if (item.type.indexOf('ext:') === 0 || AUTHORIZED_INLINE_KINDS.indexOf(item.type) < 0) {
        return false;
    }

    if (carrierBagPresent(item)) {
        return false;
    }

    for (const mark of item.marks) {
        if (carrierBagPresentAsRecord(mark)) {
            return false;
        }

        if (mark.styleId !== null && mark.styleId.length > 0) {
            return false;
        }
    }

    // WE-M1.4.4-R1 (C01): the shared protection predicate governs relocation too, so a run carrying a
    // revision-family mark is never re-hosted into another paragraph - that would relocate it into a different
    // semantic context whose contextual meaning no rule establishes.
    return item.type !== 'text' || !protectedMutationRun(item);
}

/** The inline kinds a structural command may re-host whole, restated from the pinned validator vocabulary. */
const AUTHORIZED_INLINE_KINDS = ['lineBreak', 'tab', 'text'];

/** True when an inline occurrence carries an extension carrier or an unknown payload bag of its own. */
function carrierBagPresent(item: InlineItemModel): boolean {
    return (item.x !== null && item.x !== undefined) || (item.unknown !== null && item.unknown !== undefined);
}

/** The carrier test above, applied to a mark record rather than an inline occurrence. */
function carrierBagPresentAsRecord(record: unknown): boolean {
    if (record === null || record === undefined || typeof record !== 'object') {
        return false;
    }

    const fields = record as Record<string, unknown>;

    return (fields.x !== null && fields.x !== undefined) || (fields.unknown !== null && fields.unknown !== undefined);
}

/** The registry edges one block occurrence itself carries, as sorted comparable strings. */
function blockLevelEdges(edges: ReferenceEdge[], address: SnapshotAddress): string[] {
    const found: string[] = [];

    for (const edge of edges) {
        if (edge.sourceKind !== 'structural') {
            continue;
        }

        const source = edge.address as SnapshotAddress;

        if (!structuralPathsEqual(source.path, address.path)) {
            continue;
        }

        found.push(edge.namespace + ' ' + edge.role + ' ' + edge.key);
    }

    found.sort();

    return found;
}

/** Every ID-bearing address below one occurrence, the occurrence itself first, in traversal order. */
function idBearingSubtree(value: unknown, kind: string, base: StructuralPath, out: StructuralPath[]): void {
    out.push(base.slice());

    const containers = CHILD_CONTAINERS[kind];

    if (containers === undefined) {
        return;
    }

    const fields = value as Record<string, unknown>;

    for (const container of containers) {
        if (ID_BEARING_KINDS.indexOf(CONTAINER_CHILD[container]) < 0) {
            continue;
        }

        const collection = fields[container];

        if (!Array.isArray(collection)) {
            continue;
        }

        for (let index = 0; index < collection.length; index += 1) {
            idBearingSubtree(collection[index], CONTAINER_CHILD[container], base.concat([frozenStep(container, index)]), out);
        }
    }
}

/**
 * One node of the bounded preflight traversal (WE-M1.4.3-R1 CP01). A frame carries its own container and
 * collection cursors, mirroring the accepted cursor-frame pattern in `traversal/walker.ts`: a container's
 * children are reached one at a time, so a wide collection never becomes a stack holding one frame per sibling.
 */
interface SubtreeFrame {
    value: unknown;
    kind: string;
    /** True once this frame's own occurrence has been counted, so it is never counted twice. */
    entered: boolean;
    /** Which of this kind's child containers the frame is positioned on. */
    containerIndex: number;
    /** How far into that container's collection the frame has reached. */
    cursor: number;
}

/** The work one bounded enumeration actually did, reported as permanent evidence on refusal. */
interface EnumerationWork {
    /** ID-bearing occurrences processed, capped at the unspent allowance plus one. */
    visited: number;
    /** Child entries of ID-bearing collections the traversal looked at. */
    childrenInspected: number;
    /** Traversal frames allocated for this subtree. */
    framesCreated: number;
    /** The most frames this enumeration ever held pending at one moment. */
    peakPendingFrames: number;
}

/**
 * The next ID-bearing child of a frame, advancing the frame's own cursors. Nothing is materialized for the
 * children the frame has not reached yet, which is what keeps child enumeration and frame allocation bounded
 * independently of how wide a collection is.
 */
function nextIdBearingChild(frame: SubtreeFrame): SubtreeFrame | null {
    const containers = CHILD_CONTAINERS[frame.kind];

    if (containers === undefined) {
        return null;
    }

    const fields = frame.value as Record<string, unknown>;

    while (frame.containerIndex < containers.length) {
        const container = containers[frame.containerIndex];

        if (ID_BEARING_KINDS.indexOf(CONTAINER_CHILD[container]) < 0) {
            frame.containerIndex += 1;
            frame.cursor = 0;
            continue;
        }

        const collection = fields[container];

        if (!Array.isArray(collection)) {
            frame.containerIndex += 1;
            frame.cursor = 0;
            continue;
        }

        if (frame.cursor < collection.length) {
            const index = frame.cursor;
            frame.cursor += 1;

            return { value: (collection as unknown[])[index], kind: CONTAINER_CHILD[container], entered: false, containerIndex: 0, cursor: 0 };
        }

        frame.containerIndex += 1;
        frame.cursor = 0;
    }

    return null;
}

/**
 * WE-M1.4.3-R1 (F02, bounded further by CP01): the number of ID-bearing addresses at or below one occurrence,
 * counted against the allowance that is still unspent. The traversal is iterative and stops the moment the next
 * occurrence would exceed `remaining`, so it processes at most `remaining + 1` occurrences no matter how large
 * the subtree really is. Because a frame carries its own cursors, child enumeration is bounded by the same
 * allowance rather than by the width of the widest collection on the path, and the frames held pending at any
 * moment are bounded by the depth of the current path rather than by the number of pending siblings. No structural
 * path and no correction record is allocated while counting. The returned record is the actual work performed,
 * which the refusal reason reports as evidence that enumeration stopped at its allowance.
 */
function idBearingSubtreeCountWithin(value: unknown, kind: string, remaining: number): EnumerationWork {
    let visited = 0;
    let childrenInspected = 0;
    let framesCreated = 1;
    let peakPendingFrames = 1;
    const stack: SubtreeFrame[] = [{ value, kind, entered: false, containerIndex: 0, cursor: 0 }];

    while (stack.length > 0) {
        const frame = stack[stack.length - 1];

        if (!frame.entered) {
            frame.entered = true;
            visited += 1;

            if (visited > remaining) {
                break;
            }
        }

        const child = nextIdBearingChild(frame);

        if (child === null) {
            stack.pop();
            continue;
        }

        childrenInspected += 1;
        framesCreated += 1;
        stack.push(child);

        if (stack.length > peakPendingFrames) {
            peakPendingFrames = stack.length;
        }
    }

    return { visited, childrenInspected, framesCreated, peakPendingFrames };
}

/** The paragraph the story proves for one address, or a refusal outcome explaining its absence. */
interface ParagraphProof {
    ok: boolean;
    entry: StoryEntry | null;
    fault: StructuralMutationOutcome | null;
}

function paragraphProof(origin: SnapshotSurface, address: SnapshotAddress, label: string): ParagraphProof {
    const entry = textEntryForAddress(storyIndexOf(origin), address);

    if (entry === null) {
        return { ok: false, entry: null, fault: refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.containerNotTextBearing, 'the ' + label + ' container is not a text-bearing container the selection contract can locate, so no structural edit is authorized against it.') };
    }

    if (classifyBlockType(entry.blockType) !== 'text-bearing') {
        return { ok: false, entry: null, fault: refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.containerNotTextBearing, 'the ' + label + ' container is not text-bearing, so no structural edit is authorized against it.') };
    }

    if (entry.blockType !== 'paragraph') {
        return { ok: false, entry: null, fault: refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.selectionInvalid, 'the ' + label + ' container is a ' + entry.blockType + ' block; this checkpoint edits paragraph blocks only, so heading, code and every other text-bearing kind refuses rather than being restructured under an unapproved policy.') };
    }

    return { ok: true, entry, fault: null };
}

/** The whole of one structural command: plan, charge, execute, correct. Nothing is published here. */
export function applyStructuralMutationCommand(workingModel: DocumentModel, origin: SnapshotSurface, command: unknown, limits: TransactionLimits, modelLimits: ModelLimits): StructuralMutationOutcome {
    if (command !== null && typeof command === 'object' && (command as { kind?: string }).kind === COMMAND_KIND.splitBlock) {
        return applySplit(workingModel, origin, command as SplitBlockCommand, limits, modelLimits);
    }

    if (command !== null && typeof command === 'object' && (command as { kind?: string }).kind === COMMAND_KIND.mergeBlocks) {
        return applyMerge(workingModel, origin, command as MergeBlocksCommand, limits, modelLimits);
    }

    return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.primitiveUnavailable, 'this primitive executes paragraph structural commands only.');
}

/** What the shared correction preflight did, reported verbatim when it refuses. */
interface CorrectionPreflight {
    exceeded: boolean;
    visited: number;
    childrenInspected: number;
    framesCreated: number;
    peakPendingFrames: number;
}

/**
 * The correction preflight both commands share: every affected sibling subtree is enumerated against the
 * allowance that is still unspent before a single correction record exists, and the work actually performed is
 * reported rather than inferred, so a refusal names the enumeration it really did.
 */
function correctableSiblingsWithin(collection: unknown[], fromIndex: number, siblingKind: string, allowance: number): CorrectionPreflight {
    let visited = 0;
    let childrenInspected = 0;
    let framesCreated = 0;
    let peakPendingFrames = 0;

    for (let index = fromIndex; index < collection.length; index += 1) {
        const work = idBearingSubtreeCountWithin(collection[index], siblingKind, allowance - visited);

        visited += work.visited;
        childrenInspected += work.childrenInspected;
        framesCreated += work.framesCreated;

        if (work.peakPendingFrames > peakPendingFrames) {
            peakPendingFrames = work.peakPendingFrames;
        }

        if (visited > allowance) {
            return { exceeded: true, visited, childrenInspected, framesCreated, peakPendingFrames };
        }
    }

    return { exceeded: false, visited, childrenInspected, framesCreated, peakPendingFrames };
}

/** The refusal a correction preflight produces, carrying the enumeration's own evidence. */
function correctionRefusal(label: string, allowance: number, preflight: CorrectionPreflight): StructuralMutationOutcome {
    return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the ' + label + ' would correct more structural addresses than the ' + allowance + ' the transaction may publish; bounded enumeration stopped after visiting ' + preflight.visited + ' ID-bearing occurrences, one past the allowance, having inspected ' + preflight.childrenInspected + ' child entries and created ' + preflight.framesCreated + ' traversal frames with at most ' + preflight.peakPendingFrames + ' pending at once, so it never walked the rest of the subtree and materialized 0 correction records.');
}

/**
 * The allowances the prediction traversal counts under. A gate run that trips reports a count capped at its own
 * allowance, which would hide the very over-run the prediction exists to detect, so the node allowance is raised
 * to the contract's ceiling while every other allowance stays the resolved record's. The traversal therefore visits
 * exactly the nodes the final gate would visit, and the private working copy is already bounded by the working-copy
 * allowance, so counting cannot be asked to walk an unbounded document.
 *
 * WE-M1.4.6 (CP0-A): the ceiling is a parameter rather than a constant, because a counting boundary equal to the
 * allowance a caller compares the tally against is exactly the point where "counted up to the allowance" and
 * "counted past the allowance" produce the same figure. A caller whose allowance can itself reach the contract's
 * ceiling has to count one node past it. The default stays the ceiling, so the prediction sites are unchanged.
 */
export function countingLimitsOf(modelLimits: ModelLimits, countingCeiling: number = MODEL_NODE_CEILING): ModelLimits {
    return {
        maxBlockDepth: modelLimits.maxBlockDepth,
        maxListDepth: modelLimits.maxListDepth,
        maxTableDepth: modelLimits.maxTableDepth,
        maxNodes: modelLimits.maxNodes > countingCeiling ? modelLimits.maxNodes : countingCeiling,
        maxTextRunCodePoints: modelLimits.maxTextRunCodePoints,
        maxInlineExtensionBytes: modelLimits.maxInlineExtensionBytes,
        maxResourceInlineBytes: modelLimits.maxResourceInlineBytes,
    };
}

/**
 * The model nodes the canonical gate charges for a paragraph's format or layout subtree. A paragraph that carries
 * no such record costs nothing at all, so the subtree is counted only when the record is actually present; the
 * gate never visits an absent record, and counting its root would over-charge the prediction.
 */
function subtreeNodes(value: unknown, kind: string, modelLimits: ModelLimits): number {
    if (value === null || value === undefined) {
        return 0;
    }

    return countShapeNodes(value, kind, modelLimits).modelNodes;
}

function applySplit(workingModel: DocumentModel, origin: SnapshotSurface, command: SplitBlockCommand, limits: TransactionLimits, modelLimits: ModelLimits): StructuralMutationOutcome {
    const containerAddress = command.container;
    const proof = paragraphProof(origin, containerAddress, 'split');

    if (!proof.ok) {
        return proof.fault as StructuralMutationOutcome;
    }

    const entry = proof.entry as StoryEntry;
    const path = containerAddress.path;

    if (path.length === 0) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.addressInvalid, 'a structural address must name a block occurrence, so the document root is refused.');
    }

    const depthBound = origin.limits.depthBound;
    const resolved = resolvePathValue(workingModel, path, depthBound);

    if (resolved.status !== 'found') {
        return refuse(TRANSACTION_STATUS.refused, resolved.status === 'invalid' ? TRANSACTION_CODE.addressInvalid : TRANSACTION_CODE.containerUnresolved, 'the private working copy does not carry the container the origin snapshot proved at this address, so the structural plan is refused.');
    }

    const block = resolved.value as unknown as BlockModel;

    if (contentIdOf(block, resolved.kind) !== entry.contentId) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the private working copy holds a different authored identity at the proved address, so the structural plan is refused rather than applied to the wrong paragraph.');
    }

    const content = block.content;

    if (content.length !== entry.occurrences.length) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the private working copy does not carry the same occurrence count the origin story proved, so the structural plan is refused.');
    }

    const offset = command.offset;

    if (!caretAt(entry, offset)) {
        return refuse(TRANSACTION_STATUS.refused, SELECTION_CODE.cursorNotCaret, 'the split offset falls inside a grapheme cluster or inside an atomic occurrence rather than on a boundary between whole logical units; there is no representable integer logical position inside a one-unit atomic occurrence, so the command refuses rather than snapping the boundary.');
    }

    // Command-shape validation of newId happened in normalization; this is the semantic half.
    if (!nodeIdShape(command.newId)) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.identityInvalid, 'the supplied new authored identity is outside the pinned node-id shape, so the split refuses rather than creating an unnameable paragraph.');
    }

    const collision = origin.findById(command.newId, null);

    if (collision.status === LOOKUP_STATUS.found) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.identityInvalid, 'the supplied new authored identity is already used by an occurrence in the origin document, so the split refuses rather than creating two occurrences with one identity.');
    }

    if (unsupportedAttachments(block)) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the paragraph carries a semantic attachment this checkpoint cannot preserve across a split, so the split refuses rather than dropping the attachment or inventing a precedence rule.');
    }

    // WE-M1.4.3-R1 (CP02): the cheapest honest lower bound on the charge is checked before any scanning, so an
    // oversized inline collection is refused without a partition or relocation pass. A split always affects both
    // paragraph records, so the paragraph's own run count plus two is already a floor on the charge.
    if (content.length + 2 > limits.maxAffectedOccurrences) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the paragraph already holds ' + content.length + ' inline occurrences, so even a split on a boundary between whole runs would affect at least ' + (content.length + 2) + ' inline and paragraph occurrences, more than the ' + limits.maxAffectedOccurrences + ' the transaction may charge; the split refuses before scanning the occurrence partition.');
    }

    // The occurrence partition (AD-S01). An occurrence ending at the offset stays in the head; an
    // occurrence starting at the offset moves to the tail, which is what moves a zero-length
    // occurrence sitting exactly at the offset. The rule is independent of affinity.
    const prefix = entry.prefix;
    let straddle = -1;
    let splitIndex = content.length;

    for (let index = 0; index < content.length; index += 1) {
        const starts = prefix[index];
        const ends = prefix[index + 1];

        if (starts < offset && offset < ends) {
            straddle = index;
            splitIndex = index;
            break;
        }

        if (starts < offset && ends <= offset) {
            continue;
        }

        splitIndex = index;
        break;
    }

    if (straddle >= 0 && content[straddle].type !== 'text') {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the split boundary falls inside an inline occurrence that is not an ordinary text run, so relocating it would move opaque or unsupported content whose contextual semantics are not established.');
    }

    if (straddle >= 0 && !markSetSemanticallySafe(content[straddle].marks)) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the text run the split boundary falls inside carries a mark set the validator warns about, so partitioning it would duplicate a warning-bearing mark; the split refuses rather than doing that.');
    }

    // WE-M1.4.4-R1 (C01): the split boundary falling inside a revision-family run is refused under the shared
    // protection policy, stated separately here so the refusal names the contextual semantics at issue rather
    // than the generic protected-content reason.
    if (straddle >= 0 && carriesRevisionFamilyMark(content[straddle].marks)) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the text run the split boundary falls inside carries a revision-family mark, so partitioning it would divide content whose contextual semantics the pinned contract does not define; the split refuses rather than doing that.');
    }

    if (straddle >= 0 && protectedMutationRun(content[straddle])) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the text run the split boundary falls inside is protected, so partitioning it would divide content the engine cannot safely copy; the split refuses rather than doing that.');
    }

    // WE-M1.4.3-R1 (F01): whole-occurrence relocation is proved during planning, before either result
    // collection is materialized. The straddling run is not re-hosted - it is partitioned, and the checks
    // above already proved its mark set safe to carry into both halves - so the set this rule governs is
    // every occurrence from the partition point onwards.
    const firstMoved = straddle >= 0 ? straddle + 1 : splitIndex;

    for (let index = firstMoved; index < content.length; index += 1) {
        // WE-M1.4.4-R1 (C01): a run carrying a revision-family mark is refused separately so the refusal names
        // the contextual semantics at issue rather than the occurrence kind, which is an ordinary `text` run.
        if (carriesRevisionFamilyMark(content[index].marks)) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the tail paragraph would receive a text run carrying a revision-family mark, whose contextual semantics the pinned contract does not define across a paragraph boundary, so the split refuses rather than relocating it into a different semantic context.');
        }

        if (!relocationAuthorized(content[index])) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the tail paragraph would receive an inline occurrence of kind ' + content[index].type + ' that the whole-occurrence relocation policy does not authorize, so the split refuses rather than re-hosting content whose contextual semantics are not established.');
        }
    }

    // WE-M1.4.3-R1 (CP02): the charge is final. A split affects every inline occurrence of the origin paragraph
    // (each is either re-hosted or partitioned), plus the two runs when the boundary partitions a text run, plus
    // both paragraph records: the retained origin paragraph and the created tail paragraph.
    const createdRuns = straddle >= 0 ? 2 : 0;
    const affectedOccurrences = content.length + createdRuns + 2;
    const structuralChanges = 3;

    if (affectedOccurrences > limits.maxAffectedOccurrences) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the split would read or materialize ' + affectedOccurrences + ' occurrences - every origin inline occurrence, each reconstructed run and the created tail paragraph record - more than the ' + limits.maxAffectedOccurrences + ' the transaction may touch; the refusal happens before any result node is allocated.');
    }

    if (structuralChanges > limits.maxStructuralChanges) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the split would change ' + structuralChanges + ' structural nodes, more than the ' + limits.maxStructuralChanges + ' the transaction may change; the refusal happens before any result node is allocated.');
    }

    // WE-M1.4.3-R1 (F03, corrected by CP03): the prediction is expressed in the accounting domain the final
    // canonical gate uses, not the structural walk's. `countShapeNodes` runs that gate's own traversal over the
    // private working copy, so the origin figure and the result figure differ by exactly the nodes this command
    // creates: one paragraph record, plus - only when the boundary partitions a text run - one further copy of
    // that whole run subtree. The tail copy is a copy of the run's complete shape, so its cost is what the gate
    // itself counts for that subtree: the inline record, one mark record per mark, and every nested canonical
    // model record a mark carries, such as the `ColorValue` behind a `color` mark. Counting only the immediate
    // mark records under-predicted a partitioned coloured run, which is the WE-M1.4.4 entry correction: the
    // gate's own traversal is reused rather than a second counting definition being written. The tail's format
    // and layout are deep copies, and each copy costs exactly the nodes the gate counts inside that subtree: a
    // format subtree is its own record plus its indent and spacing records, a layout subtree is its own record
    // plus its width and height records. A record that carries no value costs nothing, which is why the copies
    // are counted from the actual values instead of assumed, and why formatting and layout do cost nodes under
    // this walk.
    const countingLimits = countingLimitsOf(modelLimits);
    const originShape = countShapeNodes(workingModel, 'Document', countingLimits);
    let predicted = originShape.modelNodes + 1;

    if (straddle >= 0) {
        predicted += countShapeNodes(content[straddle], 'InlineItem', countingLimits).modelNodes;
    }

    predicted += subtreeNodes(block.format, 'ParagraphFormat', countingLimits);
    predicted += subtreeNodes(block.layout, 'BlockLayout', countingLimits);

    if (predicted > modelLimits.maxNodes) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the split is predicted to require ' + predicted + ' model nodes, more than the ' + modelLimits.maxNodes + ' the result model may hold; the split refuses before materializing either result paragraph, and the final canonical gate would have refused the same result.');
    }

    // The same gate keeps a second counter, for carrier and unknown payload nodes, and charges it against the
    // same allowance. A split cannot reduce it: the tail paragraph carries no carrier and no unknown payload, so
    // the working copy's payload count is already a lower bound on the result's.
    if (originShape.payloadNodes > modelLimits.maxNodes) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the private working copy already carries ' + originShape.payloadNodes + ' payload nodes, more than the ' + modelLimits.maxNodes + ' the result model may hold; a split creates no payload of its own and re-hosts the tail\'s carrier and unknown payload as none, so the split refuses before materializing either result paragraph.');
    }

    const ownStep = path[path.length - 1] as AddressStep;
    const parentPath = path.slice(0, path.length - 1);
    const parent = resolvePathValue(workingModel, parentPath, depthBound);

    if (parent.status !== 'found') {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.addressInvalid, 'the parent of the proved paragraph cannot be resolved in the private working copy, so the structural plan is refused.');
    }

    const collection = (parent.value as Record<string, unknown>)[ownStep.container];

    if (!Array.isArray(collection) || ownStep.index >= collection.length) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.addressInvalid, 'the proved paragraph is not an occurrence of a real parent collection, so the structural plan is refused.');
    }

    const siblingKind = CONTAINER_CHILD[ownStep.container];

    // Correction preflight: the enumeration is counted, and its own work measured, before a single correction
    // record exists.
    const preflight = correctableSiblingsWithin(collection, ownStep.index + 1, siblingKind, limits.maxAddressCorrections);

    if (preflight.exceeded) {
        return correctionRefusal('split', limits.maxAddressCorrections, preflight);
    }

    // WE-M1.4.5-R1 (F05-B): a split always creates a paragraph, so the plan has proved this command changes canonical
    // content and will publish one mapping step. With no mapping-step allowance left the command refuses here, after
    // every semantic and resource proof and before either result paragraph is materialized.
    if (limits.maxMappingSteps < 1) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'this split is proved to change canonical content and would publish one mapping step, but the transaction has already spent the whole mapping-step allowance; the split refuses before materializing either result paragraph, so no result is allocated and nothing is published.');
    }

    // Execution. Only the ordinary text run straddling the boundary is rebuilt; every other run keeps
    // its own record, its own marks and its own boundaries, and no neighbouring run is normalized.
    const headContent: InlineItemModel[] = [];
    const tailContent: InlineItemModel[] = [];
    for (let index = 0; index < splitIndex; index += 1) {
        headContent.push(content[index]);
    }

    if (straddle >= 0) {
        const run = content[straddle];
        const cut = codePointOffsetToUtf16(run.text, offset - prefix[straddle]);
        headContent.push(Object.freeze({ ...run, text: run.text.substring(0, cut) }) as unknown as InlineItemModel);
        tailContent.push(Object.freeze({ ...run, text: run.text.substring(cut) }) as unknown as InlineItemModel);

        for (let index = straddle + 1; index < content.length; index += 1) {
            tailContent.push(content[index]);
        }
    } else {
        for (let index = splitIndex; index < content.length; index += 1) {
            tailContent.push(content[index]);
        }
    }

    const tail: BlockModel = {
        id: command.newId,
        type: block.type,
        styleId: block.styleId,
        kind: block.kind,
        name: '',
        hidden: false,
        protected: false,
        description: '',
        fallback: '',
        level: 0,
        quoteStyle: '',
        quoteCitation: '',
        codeLanguage: '',
        showLineNumbers: false,
        wrap: false,
        ordered: false,
        numberingId: null,
        numberingInstanceId: null,
        start: null,
        restart: false,
        content: tailContent,
        items: [],
        columns: [],
        rows: [],
        blocks: [],
        format: block.format === null ? null : plainCopy(block.format) as unknown as ParagraphFormatModel,
        tableFormat: null,
        listFormat: null,
        layout: block.layout === null ? null : plainCopy(block.layout) as unknown as BlockLayoutModel,
        image: null,
        x: null,
        unknown: null,
    };

    block.content = headContent;
    collection.splice(ownStep.index + 1, 0, tail);

    // Correction records. After the insertion, a sibling that was at index j sits at j + 1, so the
    // origin address of everything now at index >= i + 2 is one lower than what is published.
    const corrections: { origin: StructuralPath; result: StructuralPath }[] = [];

    for (let index = ownStep.index + 2; index < collection.length; index += 1) {
        const subtree: StructuralPath[] = [];
        idBearingSubtree(collection[index], siblingKind, parentPath.concat([frozenStep(ownStep.container, index)]), subtree);

        for (const resultPath of subtree) {
            const originPath = resultPath.slice();
            const shifted = originPath[parentPath.length] as AddressStep;
            originPath[parentPath.length] = frozenStep(shifted.container, shifted.index - 1);
            corrections.push({ origin: originPath, result: resultPath });
        }
    }

    return {
        ok: true,
        status: '',
        code: '',
        diagnostics: [],
        changed: true,
        stepKind: 'split',
        containerPath: path.slice(),
        targetPath: parentPath.concat([frozenStep(ownStep.container, ownStep.index + 1)]),
        startOffset: offset,
        endOffset: offset,
        affinity: command.affinity,
        corrections,
        affectedOccurrences,
        structuralChanges,
    };
}

function applyMerge(workingModel: DocumentModel, origin: SnapshotSurface, command: MergeBlocksCommand, limits: TransactionLimits, modelLimits: ModelLimits): StructuralMutationOutcome {
    const firstAddress = command.first;
    const secondAddress = command.second;
    const firstPath = firstAddress.path;
    const secondPath = secondAddress.path;

    if (structuralPathsEqual(firstPath, secondPath)) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.selectionInvalid, 'the two structural addresses are identical, so there is no second paragraph to merge and no adjacent pair to prove.');
    }

    if (firstPath.length === 0 || secondPath.length === 0) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.addressInvalid, 'a structural address must name a block occurrence, so the document root is refused.');
    }

    const firstOwn = firstPath[firstPath.length - 1] as AddressStep;
    const secondOwn = secondPath[secondPath.length - 1] as AddressStep;
    const firstParent = firstPath.slice(0, firstPath.length - 1);
    const secondParent = secondPath.slice(0, secondPath.length - 1);

    if (!structuralPathsEqual(firstParent, secondParent) || firstOwn.container !== secondOwn.container) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.selectionInvalid, 'the two paragraphs do not sit under the same parent in the same child collection, so the merge is refused; cross-parent structural editing is out of this checkpoint\'s scope.');
    }

    if (secondOwn.index !== firstOwn.index + 1) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.selectionInvalid, 'the second address is not the immediate next sibling of the first, so the merge is refused; identical, reversed, nonadjacent and out-of-order pairs are not the same operation.');
    }

    const firstProof = paragraphProof(origin, firstAddress, 'first');

    if (!firstProof.ok) {
        return firstProof.fault as StructuralMutationOutcome;
    }

    const secondProof = paragraphProof(origin, secondAddress, 'second');

    if (!secondProof.ok) {
        return secondProof.fault as StructuralMutationOutcome;
    }

    const firstEntry = firstProof.entry as StoryEntry;
    const secondEntry = secondProof.entry as StoryEntry;
    const depthBound = origin.limits.depthBound;
    const firstResolved = resolvePathValue(workingModel, firstPath, depthBound);
    const secondResolved = resolvePathValue(workingModel, secondPath, depthBound);

    if (firstResolved.status !== 'found' || secondResolved.status !== 'found') {
        const faulty = firstResolved.status !== 'found' ? firstResolved : secondResolved;

        return refuse(TRANSACTION_STATUS.refused, faulty.status === 'invalid' ? TRANSACTION_CODE.addressInvalid : TRANSACTION_CODE.containerUnresolved, 'the private working copy does not carry one of the proved containers, so the structural plan is refused.');
    }

    const firstBlock = firstResolved.value as unknown as BlockModel;
    const secondBlock = secondResolved.value as unknown as BlockModel;

    if (contentIdOf(firstBlock, firstResolved.kind) !== firstEntry.contentId || contentIdOf(secondBlock, secondResolved.kind) !== secondEntry.contentId) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the private working copy holds a different authored identity at one proved address, so the structural plan is refused rather than applied to the wrong paragraph.');
    }

    if (firstBlock.content.length !== firstEntry.occurrences.length || secondBlock.content.length !== secondEntry.occurrences.length) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the private working copy does not carry the same occurrence counts the origin story proved, so the structural plan is refused.');
    }

    if (unsupportedAttachments(firstBlock) || unsupportedAttachments(secondBlock)) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'one paragraph carries a semantic attachment this checkpoint cannot preserve across a merge, so the merge refuses rather than dropping the attachment or inventing a precedence rule.');
    }

    // Reference safety for the retired identity, proved before metadata equivalence: a paragraph's only
    // block-level registry edge is its `styleId`, so a pair whose style references differ is both a
    // metadata difference and a registry edge the origin document still resolves from the identity being
    // retired. Proving the reference first means the refusal explains the stronger fault rather than the
    // weaker one, and neither check is skipped.
    const retiredEdges = blockLevelEdges(origin.referenceEdges(), secondAddress);

    if (retiredEdges.length > 0) {
        const retainedEdges = blockLevelEdges(origin.referenceEdges(), firstAddress);
        let lost = 0;

        for (const edge of retiredEdges) {
            if (retainedEdges.indexOf(edge) < 0) {
                lost += 1;
            }
        }

        if (lost > 0) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the retired paragraph carries a registry reference edge the retained paragraph does not, so removing its identity would drop a reference the document still resolves; the merge refuses rather than redirecting it.');
        }
    }

    // Understood paragraph metadata must be equivalent, or the merge would silently choose one side.
    if (firstBlock.type !== secondBlock.type || firstBlock.kind !== secondBlock.kind || firstBlock.styleId !== secondBlock.styleId) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the two paragraphs do not carry equivalent understood paragraph type, kind or style reference, so the merge refuses rather than silently discarding one side\'s metadata.');
    }

    if (!plainValueEqual(firstBlock.format, secondBlock.format) || !plainValueEqual(firstBlock.layout, secondBlock.layout)) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the two paragraphs do not carry equivalent understood paragraph formatting or layout, so the merge refuses rather than silently discarding one side\'s metadata.');
    }

    // WE-M1.4.3-R1 (CP02): the charge is exact and computable from the two collection lengths alone, so it is
    // checked before the relocation scan. It counts every inline occurrence the merge reads or re-hosts plus both
    // paragraph records: the retained first paragraph and the retired second paragraph. The separate structural-change
    // allowance below measures a different resource dimension and may overlap this count.
    const affectedOccurrences = firstBlock.content.length + secondBlock.content.length + 2;
    const structuralChanges = 3;

    if (affectedOccurrences > limits.maxAffectedOccurrences) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the merge would read or re-host ' + affectedOccurrences + ' occurrences - every inline occurrence of both paragraphs and both paragraph records, the retained first and the retired second - more than the ' + limits.maxAffectedOccurrences + ' the transaction may touch; the refusal happens before any result node is allocated.');
    }

    if (structuralChanges > limits.maxStructuralChanges) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the merge would change ' + structuralChanges + ' structural nodes, more than the ' + limits.maxStructuralChanges + ' the transaction may change; the refusal happens before any result node is allocated.');
    }

    for (const moved of secondBlock.content) {
        // WE-M1.4.4-R1 (C01): the shared protection predicate also bars relocating a revision-family run into
        // the retained paragraph, where its contextual meaning would change.
        if (carriesRevisionFamilyMark(moved.marks)) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the retired paragraph holds a text run carrying a revision-family mark, whose contextual semantics the pinned contract does not define across a paragraph boundary, so the merge refuses rather than relocating it into a different semantic context.');
        }

        if (!relocationAuthorized(moved)) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the retired paragraph holds an inline occurrence of kind ' + moved.type + ' that the whole-occurrence relocation policy does not authorize, so the merge refuses rather than re-hosting content whose contextual semantics are not established.');
        }
    }

    // WE-M1.4.3-R1 (F03, corrected by CP03): the prediction is expressed in the accounting domain the final
    // canonical gate uses. A merge retires the second paragraph record and, with it, the format and layout subtrees
    // that hung below it; the retained first paragraph keeps its own, and no occurrence is created. Counting the
    // retired subtrees through the same helper is what makes the figure agree with the gate rather than with the
    // structural walk, which never visits those subtrees at all.
    const countingLimits = countingLimitsOf(modelLimits);
    const originShape = countShapeNodes(workingModel, 'Document', countingLimits);
    const predicted = originShape.modelNodes - 1 - subtreeNodes(secondBlock.format, 'ParagraphFormat', countingLimits) - subtreeNodes(secondBlock.layout, 'BlockLayout', countingLimits);

    if (predicted > modelLimits.maxNodes) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the merge is predicted to require ' + predicted + ' model nodes, more than the ' + modelLimits.maxNodes + ' the result model may hold; the merge refuses before the concatenated collection is allocated, and the final canonical gate would have refused the same result.');
    }

    // The gate's payload counter is charged against the same allowance. A merge can only reduce it, because the
    // retired paragraph's carrier and unknown payload are the only payload the operation removes.
    if (originShape.payloadNodes > modelLimits.maxNodes) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the private working copy already carries ' + originShape.payloadNodes + ' payload nodes, more than the ' + modelLimits.maxNodes + ' the result model may hold; a merge creates no payload of its own, so the merge refuses before the concatenated collection is allocated.');
    }

    const parent = resolvePathValue(workingModel, firstParent, depthBound);

    if (parent.status !== 'found') {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.addressInvalid, 'the parent of the proved paragraphs cannot be resolved in the private working copy, so the structural plan is refused.');
    }

    const collection = (parent.value as Record<string, unknown>)[firstOwn.container];

    if (!Array.isArray(collection) || secondOwn.index >= collection.length) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.addressInvalid, 'one proved paragraph is not an occurrence of a real parent collection, so the structural plan is refused.');
    }

    const siblingKind = CONTAINER_CHILD[firstOwn.container];

    const preflight = correctableSiblingsWithin(collection, secondOwn.index + 1, siblingKind, limits.maxAddressCorrections);

    if (preflight.exceeded) {
        return correctionRefusal('merge', limits.maxAddressCorrections, preflight);
    }

    // WE-M1.4.5-R1 (F05-B): a merge always retires a paragraph, so the plan has proved this command changes canonical
    // content and will publish one mapping step. With no mapping-step allowance left the command refuses here, before
    // the concatenated inline collections are built.
    if (limits.maxMappingSteps < 1) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'this merge is proved to change canonical content and would publish one mapping step, but the transaction has already spent the whole mapping-step allowance; the merge refuses before materializing the combined paragraph, so no result is allocated and nothing is published.');
    }

    // Execution. The two inline collections are concatenated in logical order with no normalization,
    // so every existing run boundary and every zero-length barrier survives.
    const merged: InlineItemModel[] = [];

    for (const item of firstBlock.content) {
        merged.push(item);
    }

    for (const item of secondBlock.content) {
        merged.push(item);
    }

    firstBlock.content = merged;
    collection.splice(secondOwn.index, 1);

    // Correction records. After the removal, a sibling that was at index j sits at j - 1, so the
    // origin address of everything now at index >= i is one higher than what is published.
    const corrections: { origin: StructuralPath; result: StructuralPath }[] = [];

    for (let index = secondOwn.index; index < collection.length; index += 1) {
        const subtree: StructuralPath[] = [];
        idBearingSubtree(collection[index], siblingKind, firstParent.concat([frozenStep(firstOwn.container, index)]), subtree);

        for (const resultPath of subtree) {
            const originPath = resultPath.slice();
            const shifted = originPath[firstParent.length] as AddressStep;
            originPath[firstParent.length] = frozenStep(shifted.container, shifted.index + 1);
            corrections.push({ origin: originPath, result: resultPath });
        }
    }

    return {
        ok: true,
        status: '',
        code: '',
        diagnostics: [],
        changed: true,
        stepKind: 'merge',
        containerPath: firstPath.slice(),
        targetPath: secondPath.slice(),
        startOffset: firstEntry.logicalLength,
        endOffset: firstEntry.logicalLength,
        affinity: '',
        corrections,
        affectedOccurrences,
        structuralChanges,
    };
}
