// WE-M1.4.4-R1 (C01): the single protected-run policy shared by every mutation primitive.
//
// One module owns the whole of the decision "may this inline occurrence be modified, partitioned, removed,
// merged or used as a formatting-inheritance source at all?". The text, structural and mark primitives all
// consult the predicates below, so the policy cannot drift apart between them (TD-61). Nothing here is
// reachable from `src/transactions/index.ts`: the protection policy is internal, exactly like the primitives
// that use it.
//
// The policy is conservative in one direction only. A run is protected when
//
//   - it carries an extension carrier or an unknown payload bag of its own, or one of its marks does, because
//     copying, slicing or merging opaque metadata would duplicate a payload whose partitioning semantics the
//     pinned contract does not define;
//   - its mark set cannot be proved safe to copy or partition, because the pinned validator raises a warning
//     from the mark set itself for an unknown type or an extension name, and duplicating that condition on a
//     fresh run would introduce a canonical violation (Amendment A4 removed the third former condition, the
//     simultaneous `color`/`highlight` pair, from the validator's warning set);
//   - one of its marks is a revision-family kind, whose meaning is contextual to the text around it.
//
// The third condition is the reconciliation. It used to belong to mark mutation alone, which left the text and
// structural primitives free to modify, partition, remove, merge or relocate a run carrying a `comment`,
// `insertion`, `deletion` or `formatChange` mark. That is the same missing contextual semantics, so the same
// barrier now applies to every primitive.
//
// The policy is deliberately NOT "every deferred mark kind is unsafe". A deferred kind whose meaning is not
// contextual to the surrounding text - `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`,
// `direction` - is still carried verbatim across a text edit, still survives a partition and is still relocatable
// by a structural command. Deferring the AUTHORING of a kind is not evidence that preserving it is unsafe, so
// those kinds stay outside the protection set and only the revision family is inside it.

import { InlineItemModel, MarkModel } from '../model/kinds';
import { KNOWN_MARK_TYPES, isExtensionName } from '../validation/validator';

/**
 * The deferred mark kinds whose meaning is contextual to the text around them. Authoring or removing a mark
 * on such a run, partitioning it, removing it, merging it with a neighbour or relocating it into a different
 * paragraph would need semantics the pinned contract does not define, so a run carrying one is protected for
 * every mutation primitive. Revision tracking and annotation authoring stay deferred (TD-59).
 */
export const REVISION_FAMILY_MARK_TYPES = ['comment', 'insertion', 'deletion', 'formatChange'];

/**
 * True when an inline occurrence carries an extension carrier or an unknown payload bag. A missing
 * key and a null value both mean the same thing to the accepted validator, so neither counts as a
 * carrier here.
 */
export function carriersPresent(item: InlineItemModel): boolean {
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
export function markCarriersOpaque(marks: MarkModel[]): boolean {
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
export function markPayloadOpaque(item: InlineItemModel): boolean {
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
 * that carries it, and a malformed extension mark name as `validation.extensionNameInvalid`. Copying such
 * a set onto a new run duplicates the warning-bearing condition, so the set is only safe to carry over when
 * every mark type is in the validator's known vocabulary and no mark carries its own payload. Extension
 * marks are refused either way: a malformed name is warning-bearing outright, and a well-formed
 * `ext:<vendor>.<name>` has no canonical semantics at all, so nothing proves a copy safe.
 * Conservative refusal is the authorized policy, and the predicate is exported so structural and mark
 * primitives reuse this decision instead of restating it.
 *
 * Amendment A4 (DJSON r0.4.1) narrows what counts as a conflicting pair. A set holding both `color` and
 * `highlight` used to be reported by the validator as `validation.markConflict` at severity `warning`, which
 * made the pair warning-bearing and therefore protected here. The amendment declares the two marks independent
 * - a run's text colour and the marker colour behind it are different properties - and removes that diagnostic,
 * so a set carrying both is no longer warning-bearing and is no longer protected. The subscript/superscript
 * conflict is an `error`, not a warning, and is refused where the mark command builds the set (`resultingSetFault`)
 * rather than here, so this predicate's shape is unchanged by it.
 */
export function markSetSemanticallySafe(marks: MarkModel[]): boolean {
    if (markCarriersOpaque(marks)) {
        return false;
    }

    for (const mark of marks) {
        const type = mark.type;

        if (isExtensionName(type) || KNOWN_MARK_TYPES.indexOf(type) < 0) {
            return false;
        }
    }

    return true;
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

/** True when one of a run's marks is a revision-family kind, whose contextual semantics no partition or merge preserves. */
export function carriesRevisionFamilyMark(marks: MarkModel[]): boolean {
    if (marks === null || marks === undefined) {
        return false;
    }

    for (const mark of marks) {
        if (REVISION_FAMILY_MARK_TYPES.indexOf(mark.type) >= 0) {
            return true;
        }
    }

    return false;
}

/**
 * THE SHARED PROTECTION PREDICATE (WE-M1.4.4-R1 C01, TD-61). The accepted CP0 predicates plus the
 * revision-family barrier, and it is the ONE predicate every mutation primitive - text, structural and
 * mark - uses for every protected-content decision.
 *
 * A run it answers true for may only be kept whole and untouched by a command: its text and marks may not
 * be modified, it may not be partitioned or duplicated, removed, merged with another occurrence, inherited
 * into newly inserted text, or relocated into a different semantic context. A command that provably does
 * not touch such a run still preserves it verbatim, so an unrelated edit elsewhere in the same container
 * stays supported.
 *
 * This is the widened policy the entry correction authorizes: the text and structural commands now refuse
 * over a revision-family run exactly where the mark commands already refused. The change is a narrowing of
 * what those primitives accept, never a widening, and it is the same conservative rule the pinned contract
 * already states for opaque metadata.
 */
export function protectedMutationRun(item: InlineItemModel): boolean {
    return protectedTextRun(item) || carriesRevisionFamilyMark(item.marks);
}
