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
//   maxAffectedOccurrences  unit: inline occurrences
//     split: once for every origin occurrence in the paragraph the command partitions (the partition
//     decision inspects every one of them, including the ones it only re-hosts), plus once for every
//     result occurrence the command materializes - the two text-run slices of the straddling run, and
//     nothing else, because every other occurrence survives as the same immutable record.
//     merge: once for every origin occurrence in each of the two paragraphs (both collections are read
//     and the second is re-hosted), plus nothing, because no occurrence is rebuilt.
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
//     prefix transformations are recorded as a future optimization, not implemented here.
//
//   maxResultNodes          unit: model nodes the result snapshot may hold
//     enforced by the accepted snapshot construction path, which is handed the resolved allowance as
//     its canonical walk bound. The engine therefore measures the actual result - the created
//     paragraph, the reconstructed text run, the copied format and layout records and every re-hosted
//     occurrence - rather than estimating growth from the number of created paragraphs (AD-S03).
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
// `protectedTextRun()` proves it carries no carriers; a protected or warning-bearing run is never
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
import { Snapshot } from '../snapshot/snapshot';
import { LOOKUP_STATUS } from '../identity/types';
import { SELECTION_CODE } from '../selection/types';
import { codePointOffsetToUtf16 } from '../selection/grapheme';
import { StoryEntry, caretAt, classifyBlockType, storyIndexOf, textEntryForAddress } from '../selection/story';
import { resolvePathValue } from '../traversal/address';
import { AddressStep, CHILD_CONTAINERS, CONTAINER_CHILD, ID_BEARING_KINDS, StructuralPath, SnapshotAddress, contentIdOf, frozenStep, structuralPathsEqual } from '../traversal/types';
import { ReferenceEdge } from '../references/types';
import { Finding } from '../validation/diagnostics';
import { COMMAND_KIND, TRANSACTION_CODE, TRANSACTION_STATUS, SplitBlockCommand, MergeBlocksCommand } from './types';
import { TransactionLimits } from './limits';
import { markSetSemanticallySafe, protectedTextRun } from './textMutation';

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
 * Can one inline occurrence be re-hosted into another paragraph whole? The pinned inline vocabulary is
 * `text`, `lineBreak`, `tab`, `image`, `noteRef`, `field`, `bookmark`, `symbol`, `math`, `contentControl`
 * and `opaque`, plus any `ext:` name. Every one of them except `opaque` and `ext:` names a construct whose
 * contextual meaning the contract establishes, and a structural command moves such an occurrence without
 * touching its record, so its own payload, marks and identity survive unchanged. `opaque` is the pinned
 * stand-in for content the contract preserves but never interprets, and `ext:` is preserved-but-unreported
 * extension content, so neither has established contextual semantics and either is refused rather than
 * relocated into a paragraph whose context would change.
 */
function relocatableOccurrence(item: InlineItemModel): boolean {
    return item.type !== 'opaque' && item.type.indexOf('ext:') !== 0;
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

/** The number of ID-bearing addresses below one occurrence, without allocating any path record. */
function idBearingSubtreeCount(value: unknown, kind: string): number {
    let total = 1;
    const containers = CHILD_CONTAINERS[kind];

    if (containers === undefined) {
        return total;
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

        for (const member of collection) {
            total += idBearingSubtreeCount(member, CONTAINER_CHILD[container]);
        }
    }

    return total;
}

/** The paragraph the story proves for one address, or a refusal outcome explaining its absence. */
interface ParagraphProof {
    ok: boolean;
    entry: StoryEntry | null;
    fault: StructuralMutationOutcome | null;
}

function paragraphProof(origin: Snapshot, address: SnapshotAddress, label: string): ParagraphProof {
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
export function applyStructuralMutationCommand(workingModel: DocumentModel, origin: Snapshot, command: unknown, limits: TransactionLimits): StructuralMutationOutcome {
    if (command !== null && typeof command === 'object' && (command as { kind?: string }).kind === COMMAND_KIND.splitBlock) {
        return applySplit(workingModel, origin, command as SplitBlockCommand, limits);
    }

    if (command !== null && typeof command === 'object' && (command as { kind?: string }).kind === COMMAND_KIND.mergeBlocks) {
        return applyMerge(workingModel, origin, command as MergeBlocksCommand, limits);
    }

    return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.primitiveUnavailable, 'this primitive executes paragraph structural commands only.');
}

function applySplit(workingModel: DocumentModel, origin: Snapshot, command: SplitBlockCommand, limits: TransactionLimits): StructuralMutationOutcome {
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

    if (straddle >= 0 && protectedTextRun(content[straddle])) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the text run the split boundary falls inside is protected, so partitioning it would divide content the engine cannot safely copy; the split refuses rather than doing that.');
    }

    const createdRuns = straddle >= 0 ? 2 : 0;
    const affectedOccurrences = content.length + createdRuns;
    const structuralChanges = 3;

    if (affectedOccurrences > limits.maxAffectedOccurrences) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the split would read or materialize ' + affectedOccurrences + ' inline occurrences, more than the ' + limits.maxAffectedOccurrences + ' the transaction may touch; the refusal happens before any result node is allocated.');
    }

    if (structuralChanges > limits.maxStructuralChanges) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the split would change ' + structuralChanges + ' structural nodes, more than the ' + limits.maxStructuralChanges + ' the transaction may change; the refusal happens before any result node is allocated.');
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

    // Correction preflight: the enumeration is counted before a single correction record exists.
    let correctionCount = 0;

    for (let index = ownStep.index + 1; index < collection.length; index += 1) {
        correctionCount += idBearingSubtreeCount(collection[index], siblingKind);

        if (correctionCount > limits.maxAddressCorrections) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the split would correct more structural addresses than the ' + limits.maxAddressCorrections + ' the transaction may publish; the refusal happens before any correction record is allocated.');
        }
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

    for (const moved of tailContent) {
        if (!relocatableOccurrence(moved)) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the tail paragraph would receive an inline occurrence whose contextual semantics the pinned contract does not establish, so the split refuses rather than relocating opaque or unsupported content.');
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
    };
}

function applyMerge(workingModel: DocumentModel, origin: Snapshot, command: MergeBlocksCommand, limits: TransactionLimits): StructuralMutationOutcome {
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

    for (const moved of secondBlock.content) {
        if (!relocatableOccurrence(moved)) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the retired paragraph holds an inline occurrence whose contextual semantics the pinned contract does not establish, so the merge refuses rather than relocating opaque or unsupported content.');
        }
    }

    const affectedOccurrences = firstBlock.content.length + secondBlock.content.length;
    const structuralChanges = 3;

    if (affectedOccurrences > limits.maxAffectedOccurrences) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the merge would read or re-host ' + affectedOccurrences + ' inline occurrences, more than the ' + limits.maxAffectedOccurrences + ' the transaction may touch; the refusal happens before any result node is allocated.');
    }

    if (structuralChanges > limits.maxStructuralChanges) {
        return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the merge would change ' + structuralChanges + ' structural nodes, more than the ' + limits.maxStructuralChanges + ' the transaction may change; the refusal happens before any result node is allocated.');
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

    let correctionCount = 0;

    for (let index = secondOwn.index + 1; index < collection.length; index += 1) {
        correctionCount += idBearingSubtreeCount(collection[index], siblingKind);

        if (correctionCount > limits.maxAddressCorrections) {
            return refuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the merge would correct more structural addresses than the ' + limits.maxAddressCorrections + ' the transaction may publish; the refusal happens before any correction record is allocated.');
        }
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
    };
}
