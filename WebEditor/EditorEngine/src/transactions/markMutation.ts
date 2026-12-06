// WE-M1.4.4 (AD-08, AD-09, AD-10, AD-12): the mark mutation primitives - `setMarks` and `clearMarks`.
//
// One module owns the whole of a formatting edit, mirroring the accepted layout of the text and structural
// modules: planning, resource accounting, mutation execution and local run normalization. The module is
// internal. It is reached only from `applyTransaction`, it never publishes a snapshot, and the value it hands
// back is either a refusal or a record of what actually ran, so no intermediate formatting state escapes
// the transaction (AD-01, AD-02). The canonical DJSON model stays the only authoritative document
// representation: there is no parallel formatting model, no run-style cache and no intermediate snapshot
// publication.
//
// The order inside one command is deliberate, and it is what makes a budget refusal cheap:
//
//   1. selection proof   - the selection resolves to an ordered range in the origin snapshot
//   2. container proof   - the range's container is a supported text-bearing container in the origin story
//                          and is faithfully present in the private working copy
//   3. caret proof       - both endpoints are grapheme boundaries of that container
//   4. request proof     - every requested mark kind and every requested payload sits inside the pinned
//                          mark vocabulary and its pinned payload rules
//   5. planning          - the affected window, the new mark set of each run it touches, the protected policy
//   6. budget accounting - charged from the plan, before a single result node is allocated
//   7. node prediction   - the accepted canonical shape gate counts the result growth the command creates
//   8. execution         - the reconstructed runs and the bounded local normalization
//   9. no-change proof   - a formatting command that changes nothing keeps the origin snapshot identity
//
// The accepted semantic-protection predicates, the accepted grapheme and story primitives, the accepted
// addressing facilities and the accepted shape gate are all reused; nothing here re-implements the model,
// segmentation, protection, addressing or counting.
//
// ---------------------------------------------------------------------------
// Authorized coverage (recorded exactly, so a caller can tell what is guaranteed)
//
//   Container kinds: `paragraph`, `heading` and `code` - the text-bearing kinds the pinned flow profile
//   gives a container, which is the same set `classifyBlockType` reports as `text-bearing`. `list`,
//   `blockquote`, `group` and `table` nest blocks rather than holding text; `image`, `horizontalRule` and
//   `pageBreak` are atomic blocks with no interior position; `opaque` content is never mutated; `ext:` and
//   unknown kinds are not canonical kinds. All of them refuse with `selection.containerNotTextBearing`,
//   because a mark command needs the container's logical-offset index and none exists.
//
//   Mark kinds: the whole pinned `KNOWN_MARK_TYPES` vocabulary - twenty-five kinds - split by the payload
//   rules the pinned validator itself applies. Six kinds carry a payload and each has its own rule:
//
//     `underline`    style (single|double|dotted|dashed|wavy|thick, or empty) and a colour
//     `strike`       the double flag and a colour
//     `link`         href (required, https|http|mailto|tel or relative), title and target
//     `color`       a colour, required
//     `highlight`   a colour, required
//     `style`       a styleId naming an existing character style
//
//   The remaining nineteen kinds (`bold`, `italic`, `subscript`, `superscript`, `code`, `smallCaps`, `allCaps`,
//   `hidden`, `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`,
//   `insertion`, `deletion`, `formatChange`) are written as bare names by the pinned draft, so a `setMarks`
//   request naming any payload attribute for one of them refuses with `transaction.markInvalid`. `description`
//   is the one attribute the pinned validator accepts on every mark kind, so it is accepted on every kind here.
//
//   Refused mark kinds: any `ext:<vendor>.<name>` name, any name outside the pinned vocabulary, and any
//   payload the pinned rules reject. An extension or unknown mark type is warning-bearing for the accepted
//   validator (`validation.markUnknown`, `validation.extensionNameInvalid`), so applying one would introduce
//   a canonical warning; a mark command carries no extension carrier at all, so it could not author one
//   even if the type were accepted.
//
//   Mark-value semantics: `setMarks` replaces the whole mark record of each explicitly named kind - it
//   updates that kind in place where the run already carries it and appends it where the run does not - and
//   preserves every other mark of the run verbatim. `clearMarks` removes the explicitly named kinds by kind
//   only, ignoring their other attributes, and preserves every other mark verbatim. Neither command toggles:
//   a `setMarks` request never removes a mark and a `clearMarks` request never adds one.
//
//   Request proof: a `setMarks` request must satisfy the pinned payload rule for its kind, because it describes
//   the whole record the engine leaves behind. A `clearMarks` request is operative only through its kind, so
//   only the kind is proved against the pinned vocabulary; a payload attribute on a removal request is ignored
//   rather than required, because the shared `MarkRequest` vocabulary cannot tell a supplied attribute from a
//   defaulted one and requiring one would make a `color` or `link` mark unclearable without reading its value
//   back. A command that names one kind twice refuses with `transaction.markInvalid`: two records of one type
//   on a run is the pinned `validation.markDuplicate` error.
//
//   Inline occurrences: ordinary `text` runs are the only occurrences a mark command gives marks to. Any
//   other occurrence inside the selection - `lineBreak`, `tab`, `image`, `field`, `bookmark`, `noteRef`,
//   `formula`, `symbol`, `contentControl`, `math`, an `av:` or `ext:` name, `opaque` - is preserved verbatim
//   and receives no mark, because the pinned model attaches marks per occurrence and the pinned contract
//   defines no formatting semantics for those occurrence kinds. A selection that covers only such
//   occurrences therefore has no canonical effect and commits as a no-change.
//
//   Protected occurrences: a text run the accepted CP0 predicates protect - one carrying an extension carrier
//   or unknown payload bag in its own `x`/`unknown` fields, one carrying a mark with its own carrier or
//   payload bag, one carrying an unknown or extension mark type, or one carrying a simultaneous `color`
//   and `highlight` pair - may only be kept whole and untouched. A command that would change such a run's
//   mark set refuses with `transaction.resultInvalid`; a command that provably changes nothing on it keeps
//   the run verbatim, so protected occurrences survive untouched rather than being refused wholesale.
//
//   Zero-length text runs: the accepted reader tolerates them and reports `validation.textEmpty` for each.
//   A half-open interval never selects one, so it stays in the result verbatim, never takes part in a merge
//   and is never re-created. No path in this module builds an empty run.
//
// ---------------------------------------------------------------------------
// Resource accounting
//
//   maxAffectedOccurrences  charged with every origin occurrence in the affected window, every run the
//                           command reconstructs, and every normalization neighbour the bounded pass may
//                           inspect. Charged from the plan, before any result structure is allocated.
//   maxStructuralChanges    charged with 1 for the rewritten content collection of the one text-bearing
//                           container, and 0 for a command that reconstructs nothing.
//   maxResultNodes          charged by prediction through the accepted shape gate: the working copy's own
//                           node count plus exactly the mark-subtree growth the command creates. The same
//                           resolved allowance the final canonical gate enforces, so the two cannot drift
//                           apart (WE-M1.4.3-R1 CP03).
//   maxWorkingCopyNodes     charged by `applyTransaction` before the copy is acquired, unchanged by this
//                           milestone.
//   maxMappingSteps         one step for an applied mark command, charged by `applyTransaction`.
//   maxAddressCorrections   charged zero: mark mutation changes no structural address and no logical offset,
//                           so the mapping is a coordinate identity over a changed snapshot.
//   maxInsertedCodePoints   charged zero: a mark command inserts no text.
//   maxCommands             charged by command normalization, unchanged by this milestone.
//
//   Requested mark operations are caller data nested inside a command, so their count is bounded by the
//   accepted `maxMarkRequests` command budget (`MAX_MARK_REQUESTS_CEILING`), which command normalization
//   enforces before this module runs. The allowance family stays exactly the eight documented allowances
//   (M14.1-F05); what this module charges for the requests is their materialization cost, which the shape-
//   gate prediction counts exactly, one mark record per named kind per reconstructed run plus every nested
//   canonical model record a mark carries.
//
//   Enumeration and allocation are both bounded before an oversized result structure exists. Final canonical
//   validation through the accepted snapshot path stays mandatory and is not a substitute for the above.
import { BlockModel, ColorValue, DocumentModel, InlineItemModel, MarkModel } from '../model/kinds';
import { Snapshot } from '../snapshot/snapshot';
import { codePointCount } from '../selection/grapheme';
import { DocumentPosition, SELECTION_CODE, SELECTION_STATUS } from '../selection/types';
import { caretAt, classifyBlockType, storyIndexOf, textEntryForAddress } from '../selection/story';
import { getSelectionRange } from '../selection/selection';
import { resolvePathValue } from '../traversal/address';
import { SnapshotAddress } from '../traversal/types';
import { Finding } from '../validation/diagnostics';
import { BARE_MARK_TYPES, KNOWN_MARK_TYPES, PAYLOAD_VALIDATED_MARK_TYPES, isAllowedHref, isColorWellFormed, isExtensionName } from '../validation/validator';
import { MODEL_NODE_CEILING, ModelLimits } from '../validation/limits';
import { countShapeNodes } from '../validation/model-shape';
import {
    COMMAND_KIND,
    ClearMarksCommand,
    MarkRequest,
    MappingStepRecord,
    SetMarksCommand,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionCommand,
} from './types';
import { TransactionLimits } from './limits';
import {
    markSetSemanticallySafe,
    mergeTextRuns,
    plainValueEqual,
    protectedTextRun,
    runMetadataEqual,
    sliceText,
    sliceTextRun,
} from './textMutation';

/** The underline styles the pinned draft accepts for an `underline` mark's `style` attribute. */
const UNDERLINE_STYLES = ['single', 'double', 'dotted', 'dashed', 'wavy', 'thick'];

/** The shape-gate limits used for prediction: every allowance inherited, the node allowance at its ceiling. */
function countingLimitsOf(modelLimits: ModelLimits): ModelLimits {
    return {
        maxBlockDepth: modelLimits.maxBlockDepth,
        maxListDepth: modelLimits.maxListDepth,
        maxTableDepth: modelLimits.maxTableDepth,
        maxNodes: MODEL_NODE_CEILING,
        maxTextRunCodePoints: modelLimits.maxTextRunCodePoints,
        maxInlineExtensionBytes: modelLimits.maxInlineExtensionBytes,
        maxResourceInlineBytes: modelLimits.maxResourceInlineBytes,
    };
}

/**
 * The model nodes the canonical gate charges for a run's complete mark collection, one mark record per mark
 * plus every nested canonical model record a mark carries. The gate's own traversal does the counting, so
 * this is not a second definition of what a model node is.
 */
function markSetNodes(marks: MarkModel[], countingLimits: ModelLimits): number {
    if (marks === null || marks === undefined) {
        return 0;
    }

    let nodes = 0;

    for (const mark of marks) {
        nodes += countShapeNodes(mark, 'Mark', countingLimits).modelNodes;
    }

    return nodes;
}

/**
 * True when the document's own style catalog holds a character style under this key. A `style` mark may only
 * reference a style that already exists: the pinned validator reports `danglingReference` or `styleKindMismatch`
 * for anything else, and a mark command is never authorized to create or modify a registry definition.
 */
function characterStyleExists(model: DocumentModel, styleId: string): boolean {
    const catalog = model.styles;

    if (catalog === null || catalog === undefined || !(catalog.items instanceof Map)) {
        return false;
    }

    const style = catalog.items.get(styleId);

    return style !== undefined && style.type === 'character';
}

/**
 * Why one normalized mark request is outside the pinned mark vocabulary or its pinned payload rules, or ''
 * when it is inside both. The rules below mirror the accepted validator's own `markPayload` decisions exactly,
 * so a request the canonical path would reject is refused here with `transaction.markInvalid` before a single
 * run is rebuilt, rather than surviving planning and failing final validation as `transaction.resultInvalid`.
 * Final canonical validation stays mandatory; this is the precise early half of the same rule.
 *
 * `setting` distinguishes the two commands. A `setMarks` request describes the whole mark record the engine
 * must leave on the run, so every payload rule the pinned draft states has to hold for it. A `clearMarks`
 * request removes a mark by kind, so the kind is the only operative field: the pinned `MarkRequest` vocabulary
 * is shared by both commands and carries no supplied-versus-defaulted distinction, which means a removal request
 * cannot be required to restate a payload it does not use - requiring one would make a `color` or `link` mark
 * unclearable without first reading its value back out of the document. The kind is still proved against the
 * pinned vocabulary, because removing an extension or unknown kind would be interpreting content whose semantics
 * the pinned contract does not define.
 */
function requestFault(request: MarkRequest, workingModel: DocumentModel, setting: boolean): string {
    const type = request.type;

    if (isExtensionName(type) || KNOWN_MARK_TYPES.indexOf(type) < 0) {
        return 'the mark type ' + type + ' is outside the pinned canonical mark vocabulary; an extension or unknown mark is warning-bearing for the accepted validator, so a mark command refuses rather than introducing a canonical warning.';
    }

    if (!setting) {
        return '';
    }

    const hasStyle = request.style.length > 0;
    const hasHref = request.href.length > 0;
    const hasTitle = request.title.length > 0;
    const hasTarget = request.target.length > 0;
    const hasValue = request.value !== null;
    const hasStyleId = request.styleId !== null;

    // The pinned draft writes these marks as bare names: either the type is outside the payload-validated
    // set outright, or it is in that set but listed among the bare marks.
    if (PAYLOAD_VALIDATED_MARK_TYPES.indexOf(type) < 0 || BARE_MARK_TYPES.indexOf(type) >= 0) {
        if (hasStyle || request.double || hasHref || hasTitle || hasTarget || hasValue || hasStyleId) {
            return 'the mark ' + type + ' is written as a bare name by the pinned draft, so a request naming a payload attribute for it is refused rather than dropped.';
        }

        return '';
    }

    if (type === 'underline') {
        if (hasStyle && UNDERLINE_STYLES.indexOf(request.style) < 0) {
            return 'an underline style must be single, double, dotted, dashed, wavy or thick.';
        }

        if (request.double || hasHref || hasTitle || hasTarget || hasStyleId) {
            return 'an underline carries only a style and a colour.';
        }

        return '';
    }

    if (type === 'strike') {
        if (hasStyle || hasHref || hasTitle || hasTarget || hasStyleId) {
            return 'a strike carries only its double flag and a colour.';
        }

        return '';
    }

    if (type === 'link') {
        if (!hasHref) {
            return 'a link mark must name its target.';
        }

        if (!isAllowedHref(request.href)) {
            return 'a link may only use https, http, mailto or tel, or be a relative reference.';
        }

        if (hasStyle || request.double || hasValue || hasStyleId) {
            return 'a link mark carries only href, title and target.';
        }

        return '';
    }

    if (type === 'color' || type === 'highlight') {
        if (!hasValue) {
            return 'this mark requires a colour payload.';
        }

        if (!isColorWellFormed(request.value)) {
            return 'a colour must be a hex value, a theme colour with a tint, or auto.';
        }

        if (hasStyle || request.double || hasHref || hasTitle || hasTarget || hasStyleId) {
            return 'this mark carries only a colour.';
        }

        return '';
    }

    // The remaining payload-validated kind is `style`.
    if (!hasStyleId) {
        return 'a style mark must name a character style.';
    }

    if (!characterStyleExists(workingModel, request.styleId as unknown as string)) {
        return 'the style mark references a style that does not exist as a character style in this document, and a mark command never creates or modifies a registry definition.';
    }

    if (hasStyle || request.double || hasHref || hasTitle || hasTarget || hasValue) {
        return 'a style mark carries only a styleId.';
    }

    return '';
}

/**
 * The engine-owned mark record a request describes. The request carries no extension carrier, so the built
 * mark's carrier bags are null: a mark command cannot author extension data or an opaque payload (AD-08).
 * A nested colour is copied rather than shared with the caller's or the normalization layer's record, so no
 * published mark is reachable from anything the caller still holds.
 */
function markFromRequest(request: MarkRequest): MarkModel {
    const value = request.value;

    return Object.freeze({
        type: request.type,
        style: request.style,
        double: request.double,
        href: request.href,
        title: request.title,
        target: request.target,
        value: value === null ? null : Object.freeze({ kind: value.kind, hex: value.hex, theme: value.theme, tint: value.tint }) as unknown as ColorValue,
        styleId: request.styleId,
        description: request.description,
        x: null,
        unknown: null,
    }) as unknown as MarkModel;
}

/**
 * The mark set one run carries after the command's explicitly requested kinds are applied to it, and whether
 * that set differs from the set the run already carries. `setMarks` replaces the record of each named kind
 * in place where the run has it and appends it where the run does not; `clearMarks` removes named kinds by
 * kind only. Every mark the command did not name is carried over verbatim, in its original position, so
 * unrelated formatting and applicable metadata survive exactly (AD-09).
 */
function applyMarkOperation(marks: MarkModel[], requests: MarkRequest[], built: MarkModel[], setting: boolean): { marks: MarkModel[]; changed: boolean } {
    if (!setting) {
        const kept: MarkModel[] = [];

        for (const mark of marks) {
            let named = false;

            for (const request of requests) {
                if (request.type === mark.type) {
                    named = true;
                    break;
                }
            }

            if (!named) {
                kept.push(mark);
            }
        }

        return { marks: kept, changed: kept.length !== marks.length };
    }

    const next = marks.slice();
    let changed = false;

    for (let index = 0; index < requests.length; index += 1) {
        const type = requests[index].type;
        let found = -1;

        for (let position = 0; position < next.length; position += 1) {
            if (next[position].type === type) {
                found = position;
                break;
            }
        }

        if (found >= 0) {
            if (!plainValueEqual(next[found], built[index])) {
                changed = true;
                next[found] = built[index];
            }
        } else {
            next.push(built[index]);
            changed = true;
        }
    }

    return { marks: next, changed };
}

/**
 * Why the mark set the command would leave on a run introduces a canonical error or a new warning, or ''
 * when it introduces neither. The accepted predicate already refuses an unknown or extension mark type, a
 * mark carrying its own payload and a simultaneous `color`/`highlight` pair - the last of which is the only
 * warning the pinned mark-set rules can raise for an otherwise clean set - and the pinned `markConflict`
 * error for `subscript` together with `superscript` is the additional case checked here. A duplicate type
 * cannot arise: both operations address a kind at most once.
 */
function resultingSetFault(marks: MarkModel[]): string {
    if (!markSetSemanticallySafe(marks)) {
        return 'the mark set the command would leave on a run is warning-bearing for the accepted validator, so the command refuses rather than introducing a canonical warning.';
    }

    let hasSubscript = false;
    let hasSuperscript = false;

    for (const mark of marks) {
        if (mark.type === 'subscript') {
            hasSubscript = true;
        }

        if (mark.type === 'superscript') {
            hasSuperscript = true;
        }
    }

    if (hasSubscript && hasSuperscript) {
        return 'the mark set the command would leave on a run carries both subscript and superscript, which the pinned contract reports as a mark conflict error.';
    }

    return '';
}

interface MarkMutationPlan {
    ok: boolean;
    /** The selection-contract status a precondition faulted with, or `refused` for a budget. */
    status: string;
    code: string;
    diagnostics: Finding[];
    startOffset: number;
    endOffset: number;
    affinity: string;
    /** The container the command names, proved to exist in both the origin and the working copy. */
    containerAddress: SnapshotAddress;
    headCount: number;
    tailStart: number;
    /** The new mark set for each window run, or null when that run stays verbatim. */
    replacement: (MarkModel[] | null)[];
    /** Runs the command reconstructs, counted as output runs rather than as source runs. */
    createdRuns: number;
    /** The explicitly requested mark operations the command names. */
    markOperations: number;
    affectedOccurrences: number;
    structuralChanges: number;
    predictedNodes: number;
    /** True when no run's mark set changes, so the document is provably untouched. */
    noChange: boolean;
}

interface MarkMutationOutcome {
    ok: boolean;
    status: string;
    code: string;
    diagnostics: Finding[];
    /** False when the command ran and the result proved canonically unchanged. */
    changed: boolean;
    step: MappingStepRecord | null;
}

function markRefuse(status: string, code: string, message: string, diagnostics: Finding[] = []): MarkMutationOutcome {
    return {
        ok: false,
        status,
        code,
        diagnostics: diagnostics.length > 0 ? diagnostics : [{ code, severity: 'error', message, path: null }],
        changed: false,
        step: null,
    };
}

/**
 * Plan one mark command against the origin snapshot. Everything the mutation will do is decided here,
 * including both budget charges and the shape-gate prediction, so an over-budget command refuses before a
 * single result node exists.
 */
function planMarkMutation(origin: Snapshot, workingModel: DocumentModel, command: SetMarksCommand | ClearMarksCommand, limits: TransactionLimits, modelLimits: ModelLimits): MarkMutationPlan {
    const empty: MarkMutationPlan = {
        ok: false,
        status: '',
        code: '',
        diagnostics: [],
        startOffset: 0,
        endOffset: 0,
        affinity: '',
        containerAddress: null as unknown as SnapshotAddress,
        headCount: 0,
        tailStart: 0,
        replacement: [],
        createdRuns: 0,
        markOperations: 0,
        affectedOccurrences: 0,
        structuralChanges: 0,
        predictedNodes: 0,
        noChange: false,
    };

    const refusePlan = (status: string, code: string, message: string, diagnostics: Finding[] = []): MarkMutationPlan => {
        const plan: MarkMutationPlan = {
            ok: false,
            status,
            code,
            diagnostics: diagnostics.length > 0 ? diagnostics : [{ code, severity: 'error', message, path: null }],
            startOffset: 0,
            endOffset: 0,
            affinity: '',
            containerAddress: null as unknown as SnapshotAddress,
            headCount: 0,
            tailStart: 0,
            replacement: [],
            createdRuns: 0,
            markOperations: 0,
            affectedOccurrences: 0,
            structuralChanges: 0,
            predictedNodes: 0,
            noChange: false,
        };

        return plan;
    };

    const setting = command.kind === COMMAND_KIND.setMarks;
    const requests = command.marks;

    const range = getSelectionRange(origin, command.selection);

    if (range.status !== SELECTION_STATUS.ok) {
        return refusePlan(range.status, '', 'the selection does not resolve to an ordered range in the origin snapshot.', range.diagnostics);
    }

    const start = range.start as DocumentPosition;
    const end = range.end as DocumentPosition;
    const containerAddress = start.container;
    const startOffset = start.offset;
    const endOffset = end.offset;
    const affinity = start.affinity;

    // The origin story entry is the accepted logical-offset index for this container: it carries the
    // occurrence list, the cumulative logical offsets and the caret boundaries, so the mutation reads the
    // same offsets the selection contract computed rather than recomputing them.
    const entry = textEntryForAddress(storyIndexOf(origin), containerAddress);

    if (entry === null) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.containerNotTextBearing, 'the selection names a container that is not a supported text-bearing container, so there is no logical-offset index for the mark command to act over.');
    }

    if (classifyBlockType(entry.blockType) !== 'text-bearing') {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.containerNotTextBearing, 'the selection names a container whose kind is outside the authorized text-bearing coverage matrix.');
    }

    // The same structural path is resolved in the private working copy, which is where the mutation runs.
    // The path was already proved against the origin snapshot by the transaction's semantic validation pass,
    // so failing here means the copy is not a faithful copy.
    const located = resolvePathValue(workingModel, containerAddress.path, origin.limits.depthBound);

    if (located.status !== 'found') {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the private working copy does not hold the container the command names, so the copy is not a faithful copy of the origin snapshot.');
    }

    const block = located.value as unknown as BlockModel;
    const content = block.content as InlineItemModel[];

    if (content.length !== entry.occurrences.length) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the private working copy holds a different occurrence count than the origin snapshot indexes, so the copy is not a faithful copy.');
    }

    // Both endpoints must be caret boundaries in the origin container. An interior-grapheme endpoint refuses
    // rather than snapping, which is the accepted selection layer's own fault code.
    if (!caretAt(entry, startOffset) || !caretAt(entry, endOffset)) {
        return refusePlan(TRANSACTION_STATUS.refused, SELECTION_CODE.cursorNotCaret, 'an endpoint falls inside a grapheme cluster rather than on one of its boundaries; the command refuses rather than snapping the endpoint to a boundary.');
    }

    if (startOffset >= endOffset) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.selectionInvalid, 'the ordered range is empty or runs backwards; a mark command acts over a noncollapsed range, so the command is refused rather than reinterpreted.');
    }

    // The requested mark operations are proved against the pinned vocabulary and its pinned payload rules
    // before a single run is examined, so an unsupported kind, an invalid mark value or a payload the pinned
    // draft rejects refuses with `transaction.markInvalid` rather than surviving planning and failing final
    // canonical validation. A kind the command names twice would leave two records of one type on a run, which
    // the pinned mark-set rules report as a `validation.markDuplicate` error, so the request list itself is
    // proved duplicate-free here for the same reason.
    const built: MarkModel[] = [];
    const requestedTypes: string[] = [];

    for (const request of requests) {
        if (requestedTypes.indexOf(request.type) >= 0) {
            return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.markInvalid, 'the command names the mark kind ' + request.type + ' more than once; a mark type may appear only once in a run, so applying both requests would introduce a canonical markDuplicate error.');
        }

        requestedTypes.push(request.type);

        const fault = requestFault(request, workingModel, setting);

        if (fault !== '') {
            return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.markInvalid, fault);
        }

        built.push(markFromRequest(request));
    }

    const prefix = entry.prefix;
    const total = content.length;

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

    // An empty text run contributes no logical length, so the prefix can repeat an offset and the two scans
    // can cross. The window is then empty, and the runs around the caret stay untouched.
    if (tailStart < headCount) {
        tailStart = headCount;
    }

    // Walk the window once to decide each run's mark set, prove the protected-content policy and count the
    // runs the command reconstructs, before anything is allocated.
    const replacement: (MarkModel[] | null)[] = [];
    let createdRuns = 0;

    for (let index = headCount; index < tailStart; index += 1) {
        const item = content[index];
        const spanStart = prefix[index];
        const spanEnd = prefix[index + 1];

        // An occurrence that is not an ordinary text run is preserved verbatim and receives no mark: the
        // pinned model attaches marks per occurrence, and the pinned contract defines no formatting semantics
        // for atomic, opaque or extension occurrences. Nothing about them is interpreted.
        if (item.type !== 'text') {
            replacement.push(null);
            continue;
        }

        // M14.2-F04: a tolerated zero-length text run contributes no logical length, so a half-open interval
        // never selects it. It stays in the result verbatim, never takes part in a merge and is never re-created.
        if (spanEnd === spanStart) {
            replacement.push(null);
            continue;
        }

        const applied = applyMarkOperation(item.marks, requests, built, setting);

        // A run whose mark set the command does not change stays verbatim. This is what keeps `clearMarks` of
        // an absent mark from reconstructing anything, and what lets a protected occurrence survive untouched
        // when the command provably does not touch it.
        if (!applied.changed) {
            replacement.push(null);
            continue;
        }

        // WE-M1.4.3-CP0 (C02) + WE-M1.4.2-R1 (CP01): a run carrying opaque or unknown metadata in its own
        // carrier bags or inside one of its marks, or whose mark set cannot be proved safe to copy or partition,
        // may only be kept whole and untouched. Changing its mark set would mean interpreting metadata whose
        // semantics the pinned contract does not define, so the command refuses. A protected run the command
        // provably does not change was already kept verbatim above. The check comes before the resulting-set
        // check so a protected occurrence always refuses under the protected-content policy rather than under
        // the mark-set policy, whichever of the two conditions made it protected.
        if (protectedTextRun(item)) {
            return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the selection covers a text run that is protected because it carries opaque, unknown or warning-bearing metadata, and the command would change its mark set; the command refuses rather than modifying or reinterpreting content whose semantic preservation cannot be established.');
        }

        const setFault = resultingSetFault(applied.marks);

        if (setFault !== '') {
            return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.markInvalid, setFault);
        }

        const beforeLength = Math.min(startOffset, spanEnd) - spanStart;
        const afterLength = spanEnd - Math.max(spanStart, endOffset);

        // A partially covered run becomes a front slice with its original marks, a covered middle with the
        // new marks, and a back slice with its original marks. Each side exists only when it is non-empty, so
        // the command never manufactures an empty run, and the original logical text is preserved exactly.
        let produced = 0;

        if (beforeLength > 0) {
            produced += 1;
        }

        produced += 1;

        if (afterLength > 0) {
            produced += 1;
        }

        createdRuns += produced;
        replacement.push(applied.marks);
    }

    const windowOccurrences = tailStart - headCount;

    // M14.2-F02: local normalization is bounded to the runs this command created plus their two immediate
    // neighbours, so a merged run can never keep absorbing neighbours along an unlimited chain. A neighbour
    // that could take part in a merge is charged here, before anything is allocated, so the affected-occurrence
    // allowance cannot be bypassed through normalization. Both neighbours sit outside the window by construction.
    let normalizationCandidates = 0;

    if (createdRuns > 0) {
        const leftNeighbour = headCount - 1;
        const rightNeighbour = tailStart;

        if (leftNeighbour >= 0 && content[leftNeighbour].type === 'text') {
            normalizationCandidates += 1;
        }

        if (rightNeighbour < total && content[rightNeighbour].type === 'text') {
            normalizationCandidates += 1;
        }
    }

    const affectedOccurrences = windowOccurrences + createdRuns + normalizationCandidates;

    if (affectedOccurrences > limits.maxAffectedOccurrences) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the command would read or reconstruct ' + affectedOccurrences + ' inline occurrences - the origin occurrences in the affected window, every run it rebuilds and every normalization neighbour it may inspect - more than the ' + limits.maxAffectedOccurrences + ' the affected-occurrence allowance permits; the refusal happens before any result node is allocated.');
    }

    // The one structural node a mark command can change is the content collection of the one text-bearing
    // container. A command that reconstructs nothing changes nothing.
    const structuralChanges = createdRuns > 0 ? 1 : 0;

    if (structuralChanges > limits.maxStructuralChanges) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the command would rewrite the content collection of ' + structuralChanges + ' text-bearing container, more than the ' + limits.maxStructuralChanges + ' the structural-change allowance permits.');
    }

    // M14.2-F03: a command that changes no run's mark set is committed as a no-change here, before the
    // result-node prediction and before a single run is rebuilt. The caller keeps the origin snapshot identity
    // and publishes the identity mapping.
    if (createdRuns === 0) {
        const untouched: MarkMutationPlan = {
            ok: true,
            status: '',
            code: '',
            diagnostics: [],
            startOffset,
            endOffset,
            affinity,
            containerAddress,
            headCount,
            tailStart,
            replacement,
            createdRuns: 0,
            markOperations: requests.length,
            affectedOccurrences,
            structuralChanges: 0,
            predictedNodes: 0,
            noChange: true,
        };

        return untouched;
    }

    // WE-M1.4.3-R1 (F03, CP03): the prediction is expressed in the accounting domain the final canonical gate
    // uses. `countShapeNodes` runs that gate's own traversal, so the origin figure and the result figure differ
    // by exactly the nodes this command creates. A reconstructed run keeps its inline shell - the inline record
    // itself, its `image` placement subtree and everything the gate charges outside its mark collection - and
    // differs only in its mark collection, so the shell is counted once per produced run and the mark collection
    // is counted from the actual value: one mark record per mark plus every nested canonical model record a
    // mark carries, such as the `ColorValue` behind a `color` mark. This is the WE-M1.4.4 entry correction
    // applied to mark mutation: the gate's own traversal is reused rather than a second counting definition.
    const countingLimits = countingLimitsOf(modelLimits);
    const originShape = countShapeNodes(workingModel, 'Document', countingLimits);
    let predicted = originShape.modelNodes;

    for (let index = headCount; index < tailStart; index += 1) {
        const slot = index - headCount;

        if (replacement[slot] === null) {
            continue;
        }

        const item = content[index];
        const runNodes = countShapeNodes(item, 'InlineItem', countingLimits).modelNodes;
        const sourceMarkNodes = markSetNodes(item.marks, countingLimits);
        const shell = runNodes - sourceMarkNodes;
        const newMarkNodes = markSetNodes(replacement[slot] as MarkModel[], countingLimits);

        predicted -= runNodes;

        let produced = 0;

        if (Math.min(startOffset, prefix[index + 1]) - prefix[index] > 0) {
            produced += 1;
        }

        produced += 1;

        if (prefix[index + 1] - Math.max(prefix[index], endOffset) > 0) {
            produced += 1;
        }

        predicted += produced * shell + sourceMarkNodes * (produced - 1) + newMarkNodes;
    }

    if (predicted > modelLimits.maxNodes) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the mark command is predicted to require ' + predicted + ' model nodes, more than the ' + modelLimits.maxNodes + ' the result model may hold; the command refuses before materializing any reconstructed run, and the final canonical gate would have refused the same result.');
    }

    // The same gate keeps a second counter, for carrier and unknown payload nodes, and charges it against the
    // same allowance. A mark command cannot increase it: every run it reconstructs was proved unprotected, so
    // it carries no carrier bag and no mark payload, and every run it leaves alone keeps its payload exactly
    // once. The working copy's payload count is therefore a lower bound on the result's.
    if (originShape.payloadNodes > modelLimits.maxNodes) {
        return refusePlan(TRANSACTION_STATUS.refused, TRANSACTION_CODE.budgetExceeded, 'the private working copy already carries ' + originShape.payloadNodes + ' payload nodes, more than the ' + modelLimits.maxNodes + ' the result model may hold; a mark command creates no payload of its own, so the command refuses before materializing any reconstructed run.');
    }

    const finished: MarkMutationPlan = {
        ok: true,
        status: '',
        code: '',
        diagnostics: [],
        startOffset,
        endOffset,
        affinity,
        containerAddress,
        headCount,
        tailStart,
        replacement,
        createdRuns,
        markOperations: requests.length,
        affectedOccurrences,
        structuralChanges,
        predictedNodes: predicted,
        noChange: false,
    };

    return finished;
}

/**
 * Execute a planned mark command over the private working copy and normalize the runs it touched locally.
 * The plan already proved every precondition and charged every budget, so this pass only allocates. The
 * origin container's collection is never touched: the working copy is a separate canonical model, and the
 * origin snapshot stays byte-identical whatever the outcome.
 */
function executeMarkMutation(workingModel: DocumentModel, origin: Snapshot, plan: MarkMutationPlan): MarkMutationOutcome {
    const containerAddress = plan.containerAddress;
    const located = resolvePathValue(workingModel, containerAddress.path, origin.limits.depthBound);

    if (located.status !== 'found') {
        return markRefuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.workingCopyUnavailable, 'the private working copy does not carry the container the origin snapshot proved at this address, so the mark plan is refused.');
    }

    const block = located.value as unknown as BlockModel;
    const content = block.content as InlineItemModel[];
    const entry = textEntryForAddress(storyIndexOf(origin), containerAddress);

    if (entry === null) {
        return markRefuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.containerNotTextBearing, 'the container the plan proved text-bearing is no longer a text-bearing container of the origin story.');
    }

    const prefix = entry.prefix;
    const headCount = plan.headCount;
    const tailStart = plan.tailStart;

    const next: InlineItemModel[] = [];
    const created: boolean[] = [];

    for (let index = 0; index < headCount; index += 1) {
        next.push(content[index]);
        created.push(false);
    }

    for (let index = headCount; index < tailStart; index += 1) {
        const item = content[index];
        const slot = index - headCount;
        const replacement = plan.replacement[slot];

        // A window run the plan left alone is pushed verbatim, so it stays un-created and cannot take part
        // in a merge. That covers non-text occurrences, tolerated zero-length runs, protected runs the command
        // does not change and runs whose mark set the command does not change.
        if (replacement === null) {
            next.push(item);
            created.push(false);
            continue;
        }

        const spanStart = prefix[index];
        const spanEnd = prefix[index + 1];
        const beforeLength = Math.min(plan.startOffset, spanEnd) - spanStart;
        const afterLength = spanEnd - Math.max(spanStart, plan.endOffset);
        const runLength = codePointCount(item.text);

        // M14.2-F01: an existing run is rebuilt from the source run, so every authored field of that run
        // survives; only the text value and the mark collection differ. The front and back slices keep the
        // source run's own mark collection, so unrelated marks and applicable metadata are preserved exactly.
        if (beforeLength > 0) {
            next.push(sliceTextRun(item, sliceText(item.text, 0, beforeLength)));
            created.push(true);
        }

        const middle: InlineItemModel = { ...item, text: sliceText(item.text, beforeLength, runLength - afterLength), marks: replacement as MarkModel[] };

        next.push(middle);
        created.push(true);

        if (afterLength > 0) {
            next.push(sliceTextRun(item, sliceText(item.text, runLength - afterLength, runLength)));
            created.push(true);
        }
    }

    for (let index = tailStart; index < content.length; index += 1) {
        next.push(content[index]);
        created.push(false);
    }

    // M14.2-F02: local normalization is bounded. The window is the span of runs this command created plus
    // their two immediate neighbours, so a merged run never keeps absorbing neighbours along an unlimited
    // chain and unrelated pre-existing run boundaries stay intact. Two adjacent runs merge only when their
    // complete formatting and semantic metadata are equivalent and at least one of them is a run this command
    // created - a pair the origin document already chose to keep separate is never merged, because that would
    // be global normalization of unrelated content. M14.2-F04: a zero-length text run is a second barrier, and
    // WE-M1.4.2-R1 (CP01): so is a protected run. The window is rebuilt in one pass rather than spliced per
    // merge, so a long chain costs no repeated array splicing or string concatenation.
    let firstCreated = next.length;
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

    if (lastCreated >= firstCreated) {
        const windowStart = firstCreated > 0 ? firstCreated - 1 : 0;
        const windowEnd = lastCreated + 1 < next.length ? lastCreated + 1 : next.length - 1;
        const normalized: InlineItemModel[] = [];
        let index = 0;

        while (index < next.length) {
            const current = next[index];

            if (index >= windowStart && index <= windowEnd && current.type === 'text' && current.text !== '') {
                let accumulated = current;
                let accumulatedCreated = created[index];
                let cursor = index + 1;

                while (cursor <= windowEnd && cursor < next.length) {
                    const candidate = next[cursor];

                    if (candidate.type !== 'text' || candidate.text === '' || (!accumulatedCreated && !created[cursor]) || !runMetadataEqual(accumulated, candidate) || protectedTextRun(accumulated) || protectedTextRun(candidate)) {
                        break;
                    }

                    accumulated = mergeTextRuns(accumulated, candidate);
                    accumulatedCreated = true;
                    cursor += 1;
                }

                normalized.push(accumulated);
                index = cursor;
                continue;
            }

            normalized.push(current);
            index += 1;
        }

        for (let position = 0; position < normalized.length; position += 1) {
            next[position] = normalized[position];
        }

        next.length = normalized.length;
    }

    // WE-M1.4.2-R1 (CP04): warning safety, established from the mutation invariants rather than from a
    // diagnostics count. `validation.textEmpty` is the only canonical warning this mutation can manufacture
    // that depends on run structure - it is reported once per zero-length text run - and no path in this file
    // builds an empty run: every slice carries a positive length and the middle of a partitioned run covers a
    // provably non-empty part of the source run. So the number of zero-length text runs in the result must
    // equal the number in the origin container, which pins that warning's contribution exactly.
    //
    // The mark half of the argument is WE-M1.4.3-CP0 (C02) plus the plan above. `validation.markUnknown` and
    // `validation.extensionNameInvalid` are raised per occurrence for an unknown or extension mark type, and a
    // run carrying one is protected, so it is never reconstructed, never sliced and never merged: its warning
    // stays exactly once. `validation.markConflict` for a simultaneous `color`/`highlight` pair is likewise
    // warning-bearing and likewise protected, and `resultingSetFault` refuses a command that would create such
    // a pair on an unprotected run. `validation.markDuplicate`, `validation.markPayloadInvalid`, `validation.colorInvalid`,
    // `validation.linkSchemeInvalid`, `validation.danglingReference` and `validation.styleKindMismatch` are
    // errors the plan already refused through the pinned validator's own payload tables. Every mark set this
    // code does build is one the accepted validator reports no finding for. The accepted snapshot construction
    // path then refuses whenever the finding count exceeds the inherited `maxDiagnostics` allowance, because
    // `createSnapshot` rejects a truncated validation, so diagnostic truncation can never be mistaken for
    // warning safety. The conclusion below is structural, never a diagnostics-list count.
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
        return markRefuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.resultInvalid, 'the mark command would change the number of zero-length text runs in the container, which would add or remove a tolerated validation.textEmpty warning; mark mutations preserve existing empty runs and never create new ones.');
    }

    // No-change is proved by comparing the result collection with the origin's, not by reprinting the document.
    // Untouched runs are the same objects, so the comparison only descends into the runs this command built.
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

    // Mark mutation changes no logical text offset and no structural address, so the step records the range it
    // formatted with both lengths zero and no target container. The mapping layer turns that into a coordinate
    // identity over a changed snapshot, which is deliberately distinct from a no-change transaction that returns
    // the origin snapshot itself.
    const step: MappingStepRecord = {
        kind: 'mark',
        container: containerAddress,
        startOffset: plan.startOffset,
        endOffset: plan.endOffset,
        removedLength: 0,
        insertedLength: 0,
        targetContainer: null,
        affinity: plan.affinity,
    };

    return { ok: true, status: '', code: '', diagnostics: [], changed: true, step };
}

/**
 * The whole of one mark command: plan, charge, predict, execute, normalize. The caller owns the private working
 * copy and decides what to do with the outcome; this function publishes nothing.
 */
export function applyMarkMutationCommand(workingModel: DocumentModel, origin: Snapshot, command: TransactionCommand, limits: TransactionLimits, modelLimits: ModelLimits): MarkMutationOutcome {
    if (command.kind !== COMMAND_KIND.setMarks && command.kind !== COMMAND_KIND.clearMarks) {
        return markRefuse(TRANSACTION_STATUS.refused, TRANSACTION_CODE.primitiveUnavailable, 'this primitive executes mark commands only.');
    }

    const plan = planMarkMutation(origin, workingModel, command as SetMarksCommand | ClearMarksCommand, limits, modelLimits);

    if (!plan.ok) {
        return { ok: false, status: plan.status, code: plan.code, diagnostics: plan.diagnostics, changed: false, step: null };
    }

    // M14.2-F03: the plan proved no run's mark set changes, so there is nothing to rebuild, no run to normalize
    // and no result to compare. The caller keeps the origin snapshot identity.
    if (plan.noChange) {
        return { ok: true, status: '', code: '', diagnostics: [], changed: false, step: null };
    }

    return executeMarkMutation(workingModel, origin, plan);
}

