// WE-M1.4-P.3 (WP4, WP5): the inline formatting command layer and the transient toolbar command target.
//
// Everything here is a *command construction* layer. A toolbar control never touches the document: it resolves an
// owned canonical selection, reads the current mark state out of the accepted snapshot, builds one `setMarks` or
// `clearMarks` command, and hands it to the session's single transaction path (directive §6.1, §6.2). The canonical
// snapshot stays the only authoritative state, and the mark payload definitions the engine already publishes stay
// authoritative here: no new mark property, colour representation or style semantic is invented (directive §6.1).
//
// Two rules shape the design:
//
//   1. `setMarks` and `clearMarks` do not toggle. The engine applies and removes exactly what it is told, so the
//      toggle decision (directive §6.2) is made in this layer from an accepted snapshot read - never from rendered CSS,
//      which is a projection and therefore never a formatting authority.
//   2. A formatting control needs a selected range. A collapsed or unavailable selection is disabled here, and the
//      session's dispatcher keeps a typed refusal backstop so a stale control cannot reach the engine with a
//      degenerate selection (directive §6.5).
//
// The command target (directive §7.2) exists because a pointer-operated control can move or collapse the native
// selection before the command is dispatched. It is a bounded, generation-qualified snapshot of a selection, not a
// second active editor selection: the editing host never consults it, and it is released on completion, cancellation,
// document replacement and disposal.

import type { ColorValue } from '../../src/model/kinds';
import type { Snapshot } from '../../src/snapshot/snapshot';
import type { SnapshotAddress } from '../../src/traversal/types';
import type { DocumentPosition, DocumentSelection, SelectionContentResult } from '../../src/selection/types';
import type { MarkRequest, TransactionCommand } from '../../src/transactions/types';
import {
    CLEAR_FORMATTING_MARKS, COLOR_PALETTE, HIGHLIGHT_PALETTE, P3_MARK_CONTROLS,
    isSupportedColorHex, isSupportedHighlightHex,
} from './coverage';
import { LINK_CLASSIFICATION, classifyHref } from './uriPolicy';
import { PlaygroundCode } from './codes';
import type { CanonicalSelection } from './selection';
import type { TransactionOutcome, TransactionRequest } from './session';
import { InteractionTimer } from './performance';

/**
 * The formatting state this layer can honestly report for one mark kind over one selection (directive §7.3).
 *
 * `unavailable` is a distinct answer, not a synonym for `mixed`: it means the inspection could not complete inside the
 * resource limits, and directive §7.3 requires reporting that rather than guessing a formatting state.
 */
export const MARK_STATE = Object.freeze({
    applied: 'applied',
    notApplied: 'not-applied',
    mixed: 'mixed',
    unavailable: 'unavailable',
} as const);

/**
 * The outcome vocabulary of one formatting command. `no-change` is reported through the transaction outcome rather
 * than as a separate value, because this layer does not decide whether the engine found anything to change.
 */
export const FORMAT_ACTION = Object.freeze({
    apply: 'setMarks',
    remove: 'clearMarks',
} as const);

/** The gesture names this layer publishes for one formatting dispatch, used in diagnostics only. */
export const FORMAT_GESTURE = Object.freeze({
    mark: 'format-mark',
    clear: 'format-clear',
} as const);

/**
 * The inspection bounds for one formatting request.
 *
 * Directive §7.3 asks for "existing applicable resource limits", and the applicable existing limit is the one that
 * bounds how many nodes this Playground projection can contain at all: a selection inside a projection the session is
 * permitted to build can never produce more story fragments or spans than that projection has nodes. Narrowing the
 * engine's own ceilings to the session's node allowance therefore refuses nothing a working Playground can display,
 * while keeping the enumeration cost bounded by a figure this layer already enforces elsewhere.
 */
export function inspectionOptions(maxProjectedNodes: number): {
    maxFragments: number;
    maxSpans: number;
    maxBoundaries: number;
} {
    return {
        maxFragments: maxProjectedNodes,
        maxSpans: maxProjectedNodes,
        maxBoundaries: maxProjectedNodes,
    };
}

/**
 * The seam through which this layer reaches the session.
 *
 * It mirrors `SelectionContext` and `EditingContext`: the controller is constructed by the session and receives no
 * engine handle and no snapshot reference of its own, so it cannot hold canonical state past the call that gave it
 * one (directive §10.5).
 */
export interface FormattingContext {
    /** The snapshot the session currently owns, or null once it is disposed or has no document. */
    snapshot(): Snapshot | null;
    /** The generation the current snapshot was adopted under. */
    snapshotGeneration(): number;
    /** The generation the current projection was published under. */
    projectionGeneration(): number;
    /** The node allowance the session resolves for its projections. */
    maxProjectedNodes(): number;
    /** The active canonical selection, already qualified against the current generations. */
    currentSelection(): CanonicalSelection | null;
    /** The published selection-content read, handed over rather than an engine handle. */
    selectRange(snapshot: Snapshot, selection: DocumentSelection,
        options: { maxFragments?: number | null; maxSpans?: number | null; maxBoundaries?: number | null } | null
    ): SelectionContentResult | null;
    /** The one session-level transaction path (directive §3.2). */
    transact(request: TransactionRequest): TransactionOutcome;
    /** Publish one bounded diagnostic through the session's collector. */
    record(code: PlaygroundCode, detail: string): void;
}

/**
 * A transient command target (directive §7.2).
 *
 * The selection is the session's own generation-qualified canonical selection record, so it is inert data rather than a
 * live DOM range; the two generations on the record are what make it rejectable, and they are re-checked against the
 * session's current pair before any dispatch.
 */
export interface CommandTarget {
    readonly selection: CanonicalSelection;
    readonly snapshotGeneration: number;
    readonly projectionGeneration: number;
}

/** The result of one formatting request, bounded and scalar apart from the transaction outcome it carries. */
export interface FormatOutcome {
    readonly ok: boolean;
    /** The mark kind the control addressed, or `format` for the clear-formatting control. */
    readonly mark: string;
    /** The action taken, or '' when the request was refused before dispatch. */
    readonly action: string;
    /** The mark state observed before the action, so a developer can see why the toggle chose it. */
    readonly state: string;
    /** The typed refusal code. */
    readonly code: PlaygroundCode | null;
    /** A short bounded reason. */
    readonly detail: string;
    /** The session transaction outcome, or null when nothing was dispatched. */
    readonly transaction: TransactionOutcome | null;
}

/** One row of the toolbar state report (directive §7.3). */
export interface ToolbarStateEntry {
    readonly control: string;
    /** False when the control requires a range and the current selection is collapsed or unavailable. */
    readonly enabled: boolean;
    /** A `MARK_STATE` value. */
    readonly state: string;
}

/** The bounded toolbar state report. One entry per exposed control; the count is fixed at ten. */
export interface ToolbarSummary {
    readonly selection: string;
    readonly entries: ToolbarStateEntry[];
    readonly diagnostics: string[];
}

/**
 * A bare mark request: every payload field empty, which is the shape the accepted validator requires for the kinds
 * `BARE_MARK_TYPES` lists (validator §874). `underline`, `strike`, `color`, `highlight` and `link` carry payloads and
 * are built by their own helpers instead.
 */
function bareRequest(type: string): MarkRequest {
    return {
        type,
        style: '',
        double: false,
        href: '',
        title: '',
        target: '',
        value: null,
        styleId: null,
        description: '',
    };
}

/** A `kind: 'hex'` colour value in the shape `isColorWellFormed` accepts: digits only, no theme name. */
function hexColor(hex: string): ColorValue {
    return { kind: 'hex', hex, theme: '', tint: 0 };
}

/**
 * Whether an explicit request for a payload-bearing kind actually carries the payload that kind needs.
 *
 * `color` and `highlight` carry a `value`, `link` carries an `href`. A request object for one of these with its payload
 * field empty is a malformed request rather than a removal, and F-P3-09 requires a typed refusal for it: removal is
 * expressed by the absence of a request, which is the shape the exposed control produces when its field is cleared.
 */
function carriesPayload(markKind: string, request: MarkRequest): boolean {
    if (markKind === 'link') {
        return request.href.length > 0;
    }
    return request.value !== null;
}

/**
 * The exposed mark kinds whose payload the accepted mark definitions require (validator `PAYLOAD_VALIDATED_MARK_TYPES`
 * minus `BARE_MARK_TYPES`, restricted to the P.3 controls). For these three kinds the control's own value decides
 * whether the request applies or removes, which is why F-P3-09 separates them from the ordinary toggle marks.
 */
export const PAYLOAD_REQUIRED_MARK_TYPES: readonly string[] = ['color', 'highlight', 'link'];

/**
 * The three outcomes F-P3-07 requires the formatting request path to keep distinct.
 *
 * Collapsing "no target was captured" and "the captured target is no longer usable" into one `null` is what let a stale
 * target fall back to whatever selection happened to be in force. The distinction is carried in the resolution this
 * method returns, not in retained state: at most one target and one transient resolution exist at a time (directive
 * §7.2, §10.5).
 */
export const TARGET_STATE = Object.freeze({
    /** No command target was captured for this request, so the current selection is the ordinary answer. */
    none: 'none',
    /** A captured target that revalidates against the current snapshot, projection and coordinates. */
    valid: 'valid',
    /** A captured target that does not revalidate, and must not be replaced by another selection. */
    stale: 'stale',
} as const);

/** What one request may conclude about the retained command target. */
export interface TargetResolution {
    /** A `TARGET_STATE` value. */
    state: string;
    /** The target's canonical selection, present only when the state is `valid`. */
    selection: CanonicalSelection | null;
}

/**
 * Whether two canonical selections are the same selection, compared exactly.
 *
 * Used by the F-P3-07 superseded-target rule: a retained target that is not the selection the session currently owns
 * is a selection the developer no longer has. Nothing is normalised or relocated - the generations, the direction,
 * the collapsed flag and both qualified endpoints have to agree, which is the same comparison the session's dispatcher
 * makes when it checks an intent against the selection it owns.
 */
function selectionEqual(a: CanonicalSelection, b: CanonicalSelection): boolean {
    if (a.snapshotGeneration !== b.snapshotGeneration
        || a.projectionGeneration !== b.projectionGeneration
        || a.collapsed !== b.collapsed || a.direction !== b.direction) {
        return false;
    }
    return positionEqual(a.anchor, b.anchor) && positionEqual(a.focus, b.focus);
}

function positionEqual(a: DocumentPosition, b: DocumentPosition): boolean {
    return a.offset === b.offset && a.affinity === b.affinity && addressEqual(a.container, b.container);
}

export class FormattingController {
    private readonly context: FormattingContext;

    /** The retained command target, at most one at a time (directive §7.2). */
    private target: CommandTarget | null = null;
    /**
     * F-P3-07 review confirmation: whether the retained target was retired by something outside a formatting request -
     * a document replacement or a disposal - rather than by the request about to be made. One boolean and no history:
     * it keeps "this control's target was invalidated" distinguishable from "no target was ever captured for this
     * request" for exactly one request, which is what stops a replacement from re-pointing the control at whatever
     * selection the new document happens to have.
     */
    private targetInvalidated = false;

    /** Bounded counters, reported through the Playground inspector rather than used for behaviour. */
    private inspections = 0;
    private dispatches = 0;
    private refusals = 0;
    private targetCaptures = 0;
    private targetRejections = 0;

    constructor(context: FormattingContext) {
        this.context = context;
    }

    // ------------------------------------------------------------------ command target (directive §7.2)

    /**
     * Capture the current canonical selection as a command target.
     *
     * A toolbar control that needs focus (a colour selector, a hyperlink entry field) calls this before it takes focus,
     * because taking focus can collapse or discard the native selection the user meant to format. The capture is
     * qualified by both generations at the moment it is taken, so a document or projection change between capture and
     * dispatch invalidates it rather than silently re-pointing it.
     */
    captureTarget(): boolean {
        const selection = this.context.currentSelection();
        if (selection === null) {
            this.refusals += 1;
            this.context.record('selectionStale', 'a toolbar control requested a command target with no current selection');
            return false;
        }
        this.target = {
            selection,
            snapshotGeneration: this.context.snapshotGeneration(),
            projectionGeneration: this.context.projectionGeneration(),
        };
        this.targetInvalidated = false;
        this.targetCaptures += 1;
        return true;
    }

    /**
     * The retained target as a formatting request sees it: the invalidation evidence is consumed, and a stale target is
     * retired, so the next independent request is an ordinary one.
     *
     * Revalidation is more than the generation pair: the target's own qualification is compared with the session's,
     * a projection has to be in force at all, and both endpoints have to name the snapshot this session currently owns
     * rather than a superseded one. A stale target is reported as `stale` rather than `none`, because the caller has to
     * refuse instead of formatting a different selection (directive §7.2).
     */
    currentTarget(): TargetResolution {
        return this.resolveTarget(true);
    }

    /**
     * The retained target as the toolbar's state report sees it (F-P3-07).
     *
     * The report is read whenever the page is redrawn, so it must not be the thing that decides what a later formatting
     * request may use: reading it used to consume the invalidation evidence, which let a stale request through as soon as
     * the evidence had been looked at. This read answers the same question and mutates nothing - no marker consumed, no
     * target retired, no counter moved, no diagnostic recorded - so any number of reads leaves the request path exactly
     * as it was.
     */
    peekTarget(): TargetResolution {
        return this.resolveTarget(false);
    }

    /**
     * The one command-target resolution, with `consume` saying whether the caller is the request the evidence was
     * gathered for.
     */
    private resolveTarget(consume: boolean): TargetResolution {
        const target = this.target;
        if (target === null) {
            // The retirement came from outside a request, so this request is the invalidated one: it is reported as
            // `stale` and refused, not treated as an ordinary request that may take the selection now in force. Only
            // the request consumes the fact, which is what lets the next independent request operate normally while
            // repeated inspection keeps reporting the invalidation.
            if (this.targetInvalidated) {
                if (consume) {
                    this.targetInvalidated = false;
                    this.targetRejections += 1;
                    this.context.record('selectionStale',
                        'the toolbar command target this request would have used was retired by a document replacement');
                }
                return { state: TARGET_STATE.stale, selection: null };
            }
            return { state: TARGET_STATE.none, selection: null };
        }
        const snapshot = this.context.snapshot();
        const snapshotGeneration = this.context.snapshotGeneration();
        const projectionGeneration = this.context.projectionGeneration();
        const coordinatesCurrent = snapshot !== null
            && snapshot.identity === target.selection.anchor.container.snapshotId
            && snapshot.identity === target.selection.focus.container.snapshotId;
        if (snapshot === null
            || projectionGeneration === 0
            || target.snapshotGeneration !== snapshotGeneration
            || target.projectionGeneration !== projectionGeneration
            || target.selection.snapshotGeneration !== snapshotGeneration
            || target.selection.projectionGeneration !== projectionGeneration
            || !coordinatesCurrent) {
            if (consume) {
                this.targetRejections += 1;
                this.target = null;
                this.context.record('selectionStale',
                    snapshot === null || !coordinatesCurrent
                        ? 'a retained toolbar command target named a snapshot this session no longer owns'
                        : 'a retained toolbar command target was qualified by a superseded generation');
            }
            return { state: TARGET_STATE.stale, selection: null };
        }
        // F-P3-07: a target is also invalidated by an unrelated selection change *within* the same pair of generations -
        // a drag or a caret elsewhere in a document that has not otherwise moved. The session's current canonical selection
        // is the only evidence of that change, and the comparison is exact: a target that is not the selection the session
        // currently owns is no longer the selection the developer has. A null current selection is deliberately not a
        // change - that is the native selection having been collapsed or discarded by the control taking focus, which is
        // the ordinary toolbar transition the retained target exists to survive.
        const current = this.context.currentSelection();
        if (current !== null && !selectionEqual(current, target.selection)) {
            if (consume) {
                this.targetRejections += 1;
                this.target = null;
                this.context.record('selectionStale',
                    'the retained toolbar command target was replaced by an unrelated selection change');
            }
            return { state: TARGET_STATE.stale, selection: null };
        }
        return { state: TARGET_STATE.valid, selection: target.selection };
    }

    /**
     * Release the target: completion, cancellation and an ordinary refusal take this path.
     *
     * This is a plain release - the next request is an ordinary one, which is what "a subsequent independent formatting
     * request can operate normally" requires. A target retired by a document replacement or disposal does not use this
     * path; see `invalidateTarget`.
     */
    releaseTarget(): void {
        this.target = null;
        this.targetInvalidated = false;
    }

    /**
     * Retire the target because something outside a formatting request invalidated it: document replacement or disposal
     * (session `open`, session `dispose`).
     *
     * Unlike `releaseTarget`, this leaves the one-request fact that the control's target is gone, so the request that
     * control next makes is refused rather than re-pointed at the new document's selection (F-P3-07). When no target
     * was retained there is nothing to invalidate, and the next request stays ordinary.
     */
    invalidateTarget(): void {
        if (this.target === null) {
            return;
        }
        this.target = null;
        this.targetInvalidated = true;
    }

    // ------------------------------------------------------------------ selection resolution

    /**
     * The selection one formatting request will act on, and whether that request has been invalidated.
     *
     * A retained command target wins when it still revalidates, because the control that captured it may already have
     * moved the native selection. A target that does not revalidate invalidates the request: the selection currently
     * in force is *not* substituted for it, which is the F-P3-07 property. Only a request that captured no target at
     * all takes the active canonical selection. Directive §7.2 forbids unrelated keyboard events from consuming a
     * retained target - the editing host never calls this method, so only a formatting request can.
     *
     * `observe` marks a read that is not a request (F-P3-07 review closure): the toolbar state report resolves the
     * selection it can describe without consuming the command target's invalidation evidence, so reading the toolbar
     * repeatedly cannot turn an invalidated request into an ordinary one.
     */
    private selectionForRequest(observe: boolean = false): {
        selection: CanonicalSelection | null; usedTarget: boolean; invalidated: boolean;
    } {
        const resolved = this.resolveTarget(!observe);
        if (resolved.state === TARGET_STATE.stale) {
            return { selection: null, usedTarget: false, invalidated: true };
        }
        if (resolved.state === TARGET_STATE.valid) {
            return { selection: resolved.selection, usedTarget: true, invalidated: false };
        }
        return { selection: this.context.currentSelection(), usedTarget: false, invalidated: false };
    }

    /** The typed refusal F-P3-07 asks for when a captured target has gone stale. */
    private refuseStaleTarget(markKind: string): FormatOutcome {
        return this.refuse(markKind, 'selectionStale',
            'the command target captured for this request is no longer valid, and the selection now in force was not substituted for it');
    }

    // ------------------------------------------------------------------ mark state (directive §6.2, §7.3)

    /**
     * Read the mark state for one kind over the current selection.
     *
     * The read is `selectRange`, whose spans carry the marks authored on each text occurrence. A span counts as
     * "having the mark" when one of its authored marks names the kind, which is the right answer for a partially
     * covered occurrence too: a mark authored across a wider range still applies to the selected part of it.
     *
     * Occurrences that are not ordinary text carry no marks at all, so they are not applicable selected text and do
     * not make the state mixed. A selection with no applicable text reports `not-applied`, which makes the toggle
     * choose `setMarks`; the engine then commits nothing, and the outcome says so.
     */
    inspect(markKind: string, selection: DocumentSelection): {
        state: string;
        code: PlaygroundCode | null;
        detail: string;
    } {
        const snapshot = this.context.snapshot();
        if (snapshot === null) {
            return { state: MARK_STATE.unavailable, code: 'selectionStale', detail: 'no current snapshot' };
        }

        this.inspections += 1;
        const content = this.engineSelectRange(snapshot, selection);
        if (content === null) {
            return { state: MARK_STATE.unavailable, code: 'intentUnsupported', detail: 'the selection-content read is unavailable' };
        }
        if (content.status !== 'ok') {
            // The selection named something the snapshot cannot resolve, or an endpoint outside it. Directive §6.2
            // forbids approximating a formatting state from anything other than an accepted snapshot read.
            return {
                state: MARK_STATE.unavailable,
                code: content.status === 'notFound' ? 'outsideProjection' : 'selectionStale',
                detail: 'the selected range did not resolve in the current snapshot',
            };
        }
        if (content.truncated) {
            // Directive §7.3: an inspection that cannot complete inside the limits is reported unavailable rather than
            // answered with a formatting state derived from a partial enumeration.
            return { state: MARK_STATE.unavailable, code: 'intentUnsupported', detail: 'the selected range exceeded the inspection allowance' };
        }

        let applicable = 0;
        let withMark = 0;
        for (const fragment of content.fragments) {
            for (const span of fragment.spans) {
                // Only ordinary text occurrences can carry marks, so anything else is not applicable selected text
                // and does not make the state mixed.
                if (span.type !== 'text') {
                    continue;
                }
                applicable += 1;
                for (const mark of span.marks) {
                    if (mark.type === markKind) {
                        withMark += 1;
                        break;
                    }
                }
            }
        }

        if (applicable === 0 || withMark === 0) {
            return { state: MARK_STATE.notApplied, code: null, detail: '' };
        }
        if (withMark === applicable) {
            return { state: MARK_STATE.applied, code: null, detail: '' };
        }
        return { state: MARK_STATE.mixed, code: null, detail: '' };
    }

    // ------------------------------------------------------------------ the command path

    /**
     * Format one mark kind over the selection this request resolved, with the semantics the kind's own shape implies.
     *
     * The six ordinary marks toggle as directive §6.2 describes: `applied` removes, `mixed` and `not-applied` apply. The
     * three payload-bearing kinds do not toggle (F-P3-09) - a request carrying a value sets that value, and a request
     * carrying no value is the control's explicit removal of the kind. `unavailable` is refused rather than guessed at,
     * and an invalidated request (F-P3-07) is refused rather than re-pointed at another selection.
     */
    format(markKind: string, request: MarkRequest | null): FormatOutcome {
        // A toolbar command arrives through the interop boundary, not through a browser editing event, so P-1 (browser
        // event processing) is deliberately left unmeasured for this path: there is no event behind it. The caret this
        // command acts at is still resolved DOM-to-logical, so P-2 is measured, and the envelope below starts P-7 at
        // this layer's entry. The C# interop round trip around the call sits outside every stage and is not attributed
        // to any of them.
        const timer = new InteractionTimer(false);
        if (!P3_MARK_CONTROLS.includes(markKind as (typeof P3_MARK_CONTROLS)[number])) {
            // Directive §6.6 and the contract's mark vocabulary: a kind outside the nine exposed controls never reaches
            // the engine from this layer. The engine's own `transaction.markInvalid` stays the backstop, not the path.
            return this.refuse(markKind, 'markUnsupported', 'the mark kind has no P.3 toolbar control');
        }

        const resolved = this.selectionForRequest();
        if (resolved.invalidated) {
            // F-P3-07: this request did capture a target, and that target has since gone stale. Formatting the selection
            // that happens to be in force now would act on a range the developer never asked for, so the request is
            // refused with its own typed outcome rather than silently re-pointed.
            return this.refuseStaleTarget(markKind);
        }
        const selection = resolved.selection;
        if (selection === null) {
            return this.refuse(markKind, 'selectionStale', 'no owned canonical selection is available for a formatting command');
        }
        if (isCollapsed(selection)) {
            // Directive §6.5: a control that requires a range is disabled for a collapsed selection. The dispatcher
            // keeps its own typed refusal backstop independently of this check.
            return this.refuse(markKind, 'intentUnsupported', 'a formatting control requires a noncollapsed selection');
        }

        const observed = this.inspect(markKind, selection);
        if (observed.state === MARK_STATE.unavailable) {
            return this.refuse(markKind, observed.code ?? 'intentUnsupported', observed.detail);
        }

        const payloadKind = PAYLOAD_REQUIRED_MARK_TYPES.indexOf(markKind) >= 0;
        if (payloadKind && request !== null && !carriesPayload(markKind, request)) {
            // F-P3-09: an explicit request for a payload-bearing kind that carries no payload value is a malformed
            // request, not a removal. Removal arrives as its own request shape (no payload request at all), so this
            // case is refused with a typed code rather than dispatched with an empty value the validator would reject.
            return this.refuse(markKind, 'markUnsupported', 'an explicit request for this mark kind carries no payload value');
        }
        if (payloadKind && request === null) {
            // F-P3-09: for `color`, `highlight` and `link` the exposed control removes by carrying no value. That is an
            // explicit removal of the kind, so it dispatches `clearMarks` whatever the observed state is; clearing a
            // kind that is not present is the engine's canonical no-change, not a refusal of the control.
            const command: TransactionCommand = {
                kind: FORMAT_ACTION.remove,
                selection: { anchor: selection.anchor, focus: selection.focus },
                marks: [bareRequest(markKind)],
            };
            return this.dispatch(markKind, command, FORMAT_GESTURE.mark, selection, observed.state, resolved.usedTarget, timer);
        }

        // F-P3-09: an explicit payload is a value, not a toggle. It is applied whatever the selection currently carries
        // - a different value replaces the existing one, the same value produces the engine's canonical no-change, and a
        // mixed range does not block it. Only the six ordinary marks invert on the observed state, which is the approved
        // toggle behaviour directive §6.2 describes for them.
        const remove = !payloadKind && observed.state === MARK_STATE.applied;
        const marks = request === null ? bareRequest(markKind) : request;
        const command: TransactionCommand = remove
            ? { kind: FORMAT_ACTION.remove, selection: { anchor: selection.anchor, focus: selection.focus }, marks: [bareRequest(markKind)] }
            : { kind: FORMAT_ACTION.apply, selection: { anchor: selection.anchor, focus: selection.focus }, marks: [marks] };

        return this.dispatch(markKind, command, FORMAT_GESTURE.mark, selection, observed.state, resolved.usedTarget, timer);
    }

    /**
     * Clear the authorized, exposed formatting marks over the current selection (directive §6.4).
     *
     * The exact kinds cleared are `CLEAR_FORMATTING_MARKS`: the nine exposed controls and nothing else. Deferred mark
     * kinds, the revision family, protected content, unsupported extension metadata and every block or document
     * property are outside the list, and `clearMarks` removes by kind while ignoring attributes, so any colour or
     * highlight value is removed by naming its kind.
     */
    clearFormatting(): FormatOutcome {
        // WE-M1.4-P.4.3 §3: a command entry, not a browser event, so this clock contributes no P-1 measurement.
        const timer = new InteractionTimer(false);
        const resolved = this.selectionForRequest();
        if (resolved.invalidated) {
            return this.refuseStaleTarget('format');
        }
        const selection = resolved.selection;
        if (selection === null) {
            return this.refuse('format', 'selectionStale', 'no owned canonical selection is available for a clear-formatting command');
        }
        if (isCollapsed(selection)) {
            return this.refuse('format', 'intentUnsupported', 'a clear-formatting control requires a noncollapsed selection');
        }

        const marks: MarkRequest[] = [];
        for (const kind of CLEAR_FORMATTING_MARKS) {
            marks.push(bareRequest(kind));
        }
        const command: TransactionCommand = {
            kind: FORMAT_ACTION.remove,
            selection: { anchor: selection.anchor, focus: selection.focus },
            marks,
        };
        return this.dispatch('format', command, FORMAT_GESTURE.clear, selection, MARK_STATE.mixed, resolved.usedTarget, timer);
    }

    /**
     * Apply or remove a text colour or highlight from the palette the renderer can actually display (directive §6.3).
     *
     * A hex value outside `COLOR_TOKENS`/`HIGHLIGHT_TOKENS` is refused here rather than stored invisibly: §6.3 forbids
     * claiming support for a colour that is merely stored. Removal is the same control with no value, which routes to
     * `clearMarks` for the kind.
     */
    color(kind: 'color' | 'highlight', hex: string | null): FormatOutcome {
        if (hex === null || hex.length === 0) {
            return this.format(kind, null);
        }
        const digits = hex.toLowerCase();
        const supported = kind === 'color' ? isSupportedColorHex(digits) : isSupportedHighlightHex(digits);
        if (!supported || (COLOR_PALETTE.indexOf(digits) < 0 && kind === 'color')
            || (HIGHLIGHT_PALETTE.indexOf(digits) < 0 && kind === 'highlight')) {
            return this.refuse(kind, 'markUnsupported', 'the colour is outside the palette the renderer can display');
        }
        const request: MarkRequest = {
            type: kind,
            style: '',
            double: false,
            href: '',
            title: '',
            target: '',
            value: hexColor(digits),
            styleId: null,
            description: '',
        };
        return this.format(kind, request);
    }

    /**
     * Apply or remove a hyperlink (directive §6.2).
     *
     * The authoring gate is the presentation layer's own `classifyHref`, which is stricter than the engine's
     * `isAllowedHref`: only a `#`-fragment or an explicit `https:` URL is accepted, and no value containing a control
     * character or whitespace can be authored at all. Combined with the inert-affordance renderer, editing a hyperlink
     * cannot cause navigation.
     */
    link(href: string | null): FormatOutcome {
        if (href === null || href.length === 0) {
            return this.format('link', null);
        }
        if (classifyHref(href) !== LINK_CLASSIFICATION.recognized) {
            return this.refuse('link', 'markUnsupported', 'the hyperlink value is outside the recognized URI safety policy');
        }
        const request: MarkRequest = {
            type: 'link',
            style: '',
            double: false,
            href,
            title: '',
            target: '',
            value: null,
            styleId: null,
            description: '',
        };
        return this.format('link', request);
    }

    /**
     * Underline and strikethrough style variants, using only the styles the accepted mark vocabulary defines.
     *
     * `underline` accepts single, double, dotted, dashed, wavy and thick; `strike` accepts bare or double. Anything
     * else is refused rather than left for the engine to reject.
     */
    styled(kind: 'underline' | 'strike', style: string, double: boolean): FormatOutcome {
        if (kind === 'underline') {
            const allowed = style === '' || ['single', 'double', 'dotted', 'dashed', 'wavy', 'thick'].indexOf(style) >= 0;
            if (!allowed || double) {
                return this.refuse(kind, 'markUnsupported', 'the underline style is outside the accepted mark vocabulary');
            }
        } else {
            if (style !== '' || !(double === false || double === true)) {
                return this.refuse(kind, 'markUnsupported', 'a strikethrough carries either no style or the double flag');
            }
        }
        const request: MarkRequest = {
            type: kind,
            style,
            double,
            href: '',
            title: '',
            target: '',
            value: null,
            styleId: null,
            description: '',
        };
        return this.format(kind, request);
    }

    // ------------------------------------------------------------------ toolbar state (directive §7.3)

    /**
     * The bounded toolbar state report.
     *
     * One entry per exposed control, so the report cannot grow with the document. `enabled` is false for every range
     * control when the selection is collapsed or unavailable, which is what directive §6.5 asks the UI to show; `state`
     * is the observed mark state, and `unavailable` is reported when the inspection could not complete.
     */
    toolbarSummary(): ToolbarSummary {
        // F-P3-07: the toolbar reads state rather than making a request, so it takes the observational resolution.
        const resolved = this.selectionForRequest(true);
        const selection = resolved.selection;
        if (selection === null) {
            // F-P3-07: an invalidated request shows as unavailable rather than as the state of a selection the developer
            // never pointed a control at.
            const diagnostics = resolved.invalidated
                ? ['the retained command target is no longer valid, so no toolbar state could be read for it']
                : [];
            const entries: ToolbarStateEntry[] = [];
            for (const kind of P3_MARK_CONTROLS) {
                entries.push({ control: kind, enabled: false, state: MARK_STATE.unavailable });
            }
            entries.push({ control: 'clear', enabled: false, state: MARK_STATE.unavailable });
            return { selection: 'unavailable', entries, diagnostics };
        }
        if (isCollapsed(selection)) {
            const entries: ToolbarStateEntry[] = [];
            for (const kind of P3_MARK_CONTROLS) {
                entries.push({ control: kind, enabled: false, state: MARK_STATE.unavailable });
            }
            entries.push({ control: 'clear', enabled: false, state: MARK_STATE.unavailable });
            return { selection: 'collapsed', entries, diagnostics: [] };
        }

        const entries: ToolbarStateEntry[] = [];
        for (const kind of P3_MARK_CONTROLS) {
            const observed = this.inspect(kind, selection);
            entries.push({ control: kind, enabled: true, state: observed.state });
        }
        entries.push({ control: 'clear', enabled: true, state: MARK_STATE.applied });
        return { selection: 'available', entries, diagnostics: [] };
    }

    // ------------------------------------------------------------------ internals

    /**
     * One dispatch through the session's single transaction path, followed by target release.
     *
     * The target is released whether the transaction applied, changed nothing or was refused (directive §7.2: "Release
     * it after completion, cancellation, unrelated document replacement or disposal"), so a retained target can never
     * be consumed twice.
     *
     * F-P3-08: the request says which authority it carries. A selection that came from this layer's command target is
     * declared as such, which is the only way the dispatcher lets a request through without an active native selection -
     * and the dispatcher checks that claim against its own record rather than trusting it.
     */
    private dispatch(markKind: string, command: TransactionCommand, gesture: string,
        pre: CanonicalSelection, state: string, fromTarget: boolean, timer: InteractionTimer): FormatOutcome {
        const outcome = this.context.transact({
            commands: [command],
            gesture,
            selection: pre,
            origin: fromTarget ? 'command-target' : 'intent',
            interaction: timer.envelope(),
        });
        this.releaseTarget();
        this.dispatches += 1;
        return {
            ok: outcome.status === 'applied' || outcome.status === 'no-change',
            mark: markKind,
            action: command.kind,
            state,
            code: outcome.status === 'applied' || outcome.status === 'no-change' ? null : outcome.code,
            detail: outcome.detail,
            transaction: outcome,
        };
    }

    private refuse(markKind: string, code: PlaygroundCode, detail: string): FormatOutcome {
        this.refusals += 1;
        // Contract §22.6 releases the command target after completion, cancellation, unrelated document replacement or
        // disposal. A refusal is a cancellation, so the target goes with it: releasing it only in `dispatch` would leave
        // a retained target alive after a refused command, where a later command at the same generation pair could
        // consume a selection the user no longer means.
        this.releaseTarget();
        this.context.record(code, detail);
        return {
            ok: false,
            mark: markKind,
            action: '',
            state: MARK_STATE.unavailable,
            code,
            detail,
            transaction: null,
        };
    }

    /**
     * The selection-content read.
     *
     * Declared as a private method rather than a direct engine call so the session remains the only owner of the engine
     * handle: the session's context seam exposes the read through the same module proof the rest of the layer uses.
     */
    private engineSelectRange(snapshot: Snapshot, selection: DocumentSelection): SelectionContentResult | null {
        return this.context.selectRange(snapshot, selection, inspectionOptions(this.context.maxProjectedNodes()));
    }

    dispose(): void {
        this.target = null;
    }

    countersSummary(): { inspections: number; dispatches: number; refusals: number; targetCaptures: number; targetRejections: number } {
        return {
            inspections: this.inspections,
            dispatches: this.dispatches,
            refusals: this.refusals,
            targetCaptures: this.targetCaptures,
            targetRejections: this.targetRejections,
        };
    }
}

/** True when a canonical selection has both endpoints at the same position (directive §6.5). */
export function isCollapsed(selection: DocumentSelection): boolean {
    return selection.anchor.offset === selection.focus.offset
        && addressEqual(selection.anchor.container, selection.focus.container);
}

/** Structural equality of two qualified addresses, compared step by step without a value import. */
function addressEqual(a: SnapshotAddress, b: SnapshotAddress): boolean {
    if (a.snapshotId !== b.snapshotId || a.path.length !== b.path.length) {
        return false;
    }
    for (let index = 0; index < a.path.length; index += 1) {
        if (a.path[index].container !== b.path[index].container || a.path[index].index !== b.path[index].index) {
            return false;
        }
    }
    return true;
}
