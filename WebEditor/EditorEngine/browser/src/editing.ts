// WE-M1.4-P.3: the controlled editing host.
//
// This is the layer that turns a browser editing intent into one canonical transaction. It is deliberately thin:
// it observes, establishes ownership, builds an accepted command and hands it to the session's single transaction
// path. It never touches a document object, never reads the edited DOM back as content, and never keeps a result.
//
// Authority is the intent table in `intents.ts`, not listener registration order (F-P3-02). The navigation handler
// in `selection.ts` and this handler read the same table, and each acts only on the rows whose owner is its own.
//
// Cancelling is what makes the projection safe. The bridge observes `attributes`, `childList` and `characterData`
// over the whole projection, so a native mutation the session did not dispatch invalidates the projection generation
// and every later coordinate conversion is refused as stale. Every editor-owned mutation intent is therefore
// cancelled *before* dispatch, and an unexpected mutation is recovered from the accepted snapshot rather than adopted.
//
// The host is created by the session and receives its seams through `EditingContext`, exactly as the selection
// controller does. Nothing here is reachable from the interop boundary, and no snapshot crosses it by value: the
// context hands the session's current snapshot to the position queries that need one, which is the same handle
// the selection controller already resolves coordinates against (directive section 11 keeps that handle inside
// the browser layer).

import {
    INTENT_OWNER,
    INTENT_SUPPORT,
    INPUT_CLASSIFICATION,
    inputIntentOf,
    keyIntentOf,
} from './intents';
import type { EngineModule } from './engine';
import type { PlaygroundCode } from './codes';
import type { CaretOwnership, CanonicalSelection } from './selection';
import { sameEndpoints } from './selection';
import type { TransactionOutcome, TransactionRequest } from './session';
import type { PositionContext } from '../../src/selection/types';
import type { TransactionCommand } from '../../src/transactions/types';
import type { Snapshot } from '../../src/snapshot/snapshot';
import type { SnapshotAddress } from '../../src/traversal/types';

// The gesture names the intent table publishes. They are the identity the duplicate-suppression slot compares,
// because keydown and beforeinput report the same editing intent through different event types.
const GESTURE_BACKSPACE = 'backspace';
const GESTURE_DELETE = 'delete';
const GESTURE_ENTER = 'enter';
const GESTURE_INSERT = 'insertText';
const GESTURE_REPLACE = 'replaceSelection';

// F-P3-02: which handler is the primary authority for an intent. The event-authority table in `intents.ts` decides this
// per row; the caller states the answer here so duplicate suppression applies to secondary events only.
const INTENT_AUTHORITY = {
    primary: 'primary',
    secondary: 'secondary',
} as const;

export interface EditingCounters {
    events: number;
    dispatched: number;
    refused: number;
    cancelled: number;
    duplicatesSuppressed: number;
    ownershipRefusals: number;
    compositionRefusals: number;
    historyRefusals: number;
    mutationsRecovered: number;
    idsAuthored: number;
    // WE-M1.4-P.4.2b §8: the bounded composition diagnostics. Every field is a scalar and none of them retains text,
    // an event or a DOM reference, which is what the directive's "do not retain unrestricted input text or event
    // histories" requirement comes down to. `compositionRefusals` keeps its P.3 meaning - a composition event this layer
    // declined because it could not own it - and the fields below count the lifecycle the milestone adds.
    /** Composition sessions started in this editor session. */
    compositionStarts: number;
    /** Intermediate composition updates retained without dispatching anything. */
    compositionUpdates: number;
    /** Compositions that reached the canonical transaction path and were accepted by it. */
    compositionCommits: number;
    /** Compositions terminated without publishing content (Escape, empty cancellation, lifecycle). */
    compositionCancellations: number;
    /** Keys suppressed because a composition session owned them (WP4). */
    compositionKeysSuppressed: number;
    /** Terminal or follow-on composition events suppressed as duplicates of one already handled (WP3). */
    compositionEventsSuppressed: number;
    /** Compositions terminated by the retained-text allowance rather than by truncation (WP5). */
    compositionExhaustions: number;
}

export interface EditingOutcome {
    gesture: string;
    /**
     * The accepted canonical command the gesture became, joined with `+` when one intent dispatched more than one.
     *
     * The gesture names what the browser did; this names what the engine was asked to do, which is the half the
     * directive's event-authority matrix and the WP2/WP3 command requirements are about.
     */
    command: string;
    owner: string;
    support: string;
    cancelled: boolean;
    dispatched: boolean;
    transaction: TransactionOutcome | null;
    code: PlaygroundCode | null;
    detail: string;
}

// The seams the host needs from its owning session. Mirrors `SelectionContext`: the session constructs the host,
// so the host never has to be handed a session, a snapshot or an engine.
export interface EditingContext {
    snapshot(): Snapshot | null;
    snapshotGeneration(): number;
    projectionGeneration(): number;
    isEditing(): boolean;
    nodeOwnership(node: EventTarget | null): 'owned' | 'foreign';
    establishCaret(event: Event): CaretOwnership;
    currentSelection(): CanonicalSelection | null;
    transact(request: TransactionRequest): TransactionOutcome;
    recoverProjection(): boolean;
    suspendEditing(reason: string): void;
    authorNewId(): string | null;
    record(code: PlaygroundCode, detail: string): void;
    // WE-M1.4-P.4.2b: the composition seams. They are the session's half of the one composition this editor may hold,
    // so the transaction dispatcher can check a commit against a record it owns rather than against this host's assertion
    // that a composition is in progress. `compositionTextUnits` hands over the reviewed allowance rather than letting
    // this layer invent a figure, and `setCompositionContext` tells the selection controller that the composition - and
    // not the browser's caret inside the composing text - owns the selection for the duration.
    beginComposition(id: number): boolean;
    endComposition(): void;
    compositionTextUnits(): number;
    setCompositionContext(active: boolean): void;
}

// One bounded ownership record for the intent the session is handling. A secondary event carrying the same gesture
// at the same generation pair *and* the same epoch is that intent arriving a second time; a later epoch is a new
// intent. The epoch is load-bearing: an applied transaction leaves the current generation pair equal to the pair the
// slot recorded, so a generation pair on its own would mistake the second character of a typed run for a duplicate of
// the first (directive F-P3-02, "do not rely on listener registration order"; directive §9.4, "bounded ownership state").
interface IntentSlot {
    gesture: string;
    epoch: number;
    snapshotGeneration: number;
    projectionGeneration: number;
}

/**
 * The transient composition presentation this milestone selected (WP1).
 *
 * `region` is the mechanism: the browser composes inside the projected block that owns the caret, because the directive
 * forbids assuming focus can be transferred after composition has already started, and an isolated native surface would
 * have to move focus on every keystroke to be ready for a composition it cannot predict. A transient region needs two
 * things the directive names, and this is where they are.
 *
 * Its *ownership boundary* is the projection generation the region belongs to. No DOM reference is retained: every
 * composition event has to name a node this session owns before it can read or modify the session at all, and the session
 * itself is qualified by the generation its region was created in. An event at a superseded generation is a foreign event
 * by construction, because the nodes it names have been retired.
 *
 * Its *integrity recovery policy* is a controlled re-projection at termination. The bridge observes the whole projection,
 * so a composition leaves the projection generation legitimately suspect - the browser really did write into it - and the
 * recovery replaces the projection from the accepted snapshot rather than exempting the region from the check. Nothing is
 * imported: the committed text is the terminal composition event's own `data`, so discarding the region's DOM loses nothing
 * the canonical document needed.
 */
const COMPOSITION_PRESENTATION = {
    none: 'none',
    region: 'region',
} as const;

/**
 * One active composition session (WP2).
 *
 * What it retains is exactly the five things the directive lists, and nothing else: session and composition identity
 * (the `id`, against the session's own record), the validated canonical selection the caret ownership gate produced at
 * start, the snapshot and projection generations that selection was qualified by, the bounded temporary composition text,
 * and the transient presentation state. There is no event history, no DOM reference and no timer.
 *
 * `cancelled` is what makes cancellation idempotent across the browsers that disagree on whether Escape itself delivers
 * `compositionend`: a session marked cancelled cannot commit whatever terminal event arrives afterwards.
 */
interface CompositionSession {
    id: number;
    snapshotGeneration: number;
    projectionGeneration: number;
    selection: CanonicalSelection;
    text: string;
    presentation: string;
    cancelled: boolean;
}

/**
 * The bounded duplicate-suppression record (WP3).
 *
 * One entry, holding the terminal event this layer last handled for a composition and the generations it left behind. A
 * terminal composition event and the follow-on `input` a browser fires after it are the same act arriving twice, and this
 * is what recognises the second one. It cannot suppress a genuinely new input: a new composition is a new session with a
 * new identity, and the generations recorded here are the ones the *previous* commit produced, so a fresh keystroke after
 * a commit does not match them.
 */
interface CompositionTerminalRecord {
    id: number;
    text: string;
    snapshotGeneration: number;
    projectionGeneration: number;
}

export class EditingHost {
    private document: Document | null = null;
    private slot: IntentSlot | null = null;
    private epoch = 0;
    /** WE-M1.4-P.4.2b: the one composition session this editor may hold, or null when none is active. */
    private composition: CompositionSession | null = null;
    /** The composition identity counter. Monotonic within this editor session; never reused. */
    private compositionId = 0;
    private compositionTerminal: CompositionTerminalRecord | null = null;
    /**
     * The generation pair a cancelled composition left behind.
     *
     * A commit is remembered by its text and identity; a cancellation has neither, because there is nothing to commit.
     * This is the bounded window that lets the terminal event a browser delivers after an Escape, or after a lifecycle
     * withdrawal, be recognised as that follow-on rather than reported as an unsupported orphan. It holds two numbers and
     * is cleared whenever a new session opens, so it can never hide a genuinely new act.
     */
    private compositionCancelledAt: { snapshotGeneration: number; projectionGeneration: number; } | null = null;
    private counters: EditingCounters = {
        events: 0,
        dispatched: 0,
        refused: 0,
        cancelled: 0,
        duplicatesSuppressed: 0,
        ownershipRefusals: 0,
        compositionRefusals: 0,
        historyRefusals: 0,
        mutationsRecovered: 0,
        idsAuthored: 0,
        compositionStarts: 0,
        compositionUpdates: 0,
        compositionCommits: 0,
        compositionCancellations: 0,
        compositionKeysSuppressed: 0,
        compositionEventsSuppressed: 0,
        compositionExhaustions: 0,
    };
    private last: EditingOutcome | null = null;

    constructor(private readonly engine: EngineModule, private readonly context: EditingContext) {}

    // ------------------------------------------------------------------ attachment

    /**
     * Attach the editing listeners.
     *
     * They sit on `document`, not on the projection, because keyboard and composition events are dispatched at the
     * focused node and `beforeinput` is dispatched at the editing host: a listener on the projection root would miss
     * key events whenever focus is elsewhere. Every handler therefore starts by asking whether the event belongs to
     * this projection at all, and returns without touching it when it does not.
     */
    attach(document: Document): void {
        if (this.document !== null) {
            return;
        }
        this.document = document;
        document.addEventListener('keydown', this.onKeyDown);
        document.addEventListener('beforeinput', this.onBeforeInput);
        document.addEventListener('input', this.onInput);
        document.addEventListener('compositionstart', this.onCompositionStart);
        document.addEventListener('compositionupdate', this.onCompositionUpdate);
        document.addEventListener('compositionend', this.onCompositionEnd);
    }

    release(): void {
        if (this.document === null) {
            return;
        }
        this.document.removeEventListener('keydown', this.onKeyDown);
        this.document.removeEventListener('beforeinput', this.onBeforeInput);
        this.document.removeEventListener('input', this.onInput);
        this.document.removeEventListener('compositionstart', this.onCompositionStart);
        this.document.removeEventListener('compositionupdate', this.onCompositionUpdate);
        this.document.removeEventListener('compositionend', this.onCompositionEnd);
        this.document = null;
        this.slot = null;
        // WE-M1.4-P.4.2b WP5: releasing the listeners ends the composition they were serving, and releases the composition
        // context the selection controller was holding on behalf of it. The session's record goes with it - a slot left
        // held by a composition nobody owns any more would block the next session on the same surface. No projection
        // recovery is attempted here: the caller is withdrawing this host, and a recovery would be an act on a surface
        // it has decided not to own. `compositionId` is deliberately not reset, so a re-attached host cannot reuse an
        // identity the session may still be holding a reference to.
        if (this.composition !== null) {
            this.context.endComposition();
        }
        this.composition = null;
        this.compositionTerminal = null;
        this.context.setCompositionContext(false);
    }

    dispose(): void {
        this.release();
        this.last = null;
    }

    // ------------------------------------------------------------------ handlers

    /**
     * `keydown` is the primary authority for Backspace, Delete and Enter (F-P3-02).
     *
     * Rows owned by navigation are left to the selection controller; rows with no owner are left completely alone.
     * Everything else is an editor-owned mutation intent: it is cancelled before dispatch, so the browser never
     * mutates the projection, and then dispatched through the session.
     *
     * WE-M1.4-P.4.2b WP4: while a composition session is active it owns the keyboard instead. The gate sits ahead of
     * the intent dispatch, so an editor-owned key cannot cancel or dispatch a canonical transaction on the composition's
     * behalf. Only Escape is acted on, and only by terminating the composition - the browser's own candidate handling is
     * never intercepted, and arrow keys never reach this host at all because the intent table assigns them to navigation,
     * which the selection controller already suppresses in a composition context.
     */
    private readonly onKeyDown = (event: KeyboardEvent): void => {
        const intent = keyIntentOf(event);
        if (intent.owner === INTENT_OWNER.none || intent.owner === INTENT_OWNER.navigation) {
            return;
        }
        if (!this.context.isEditing()) {
            return;
        }
        this.counters.events += 1;

        if (this.composition !== null) {
            if (intent.key === 'Escape') {
                this.cancelComposition('Escape');
                if (event.cancelable) {
                    event.preventDefault();
                }
            } else {
                this.counters.compositionKeysSuppressed += 1;
            }
            return;
        }

        if (intent.owner === INTENT_OWNER.history) {
            this.refuseHistory(intent.reason);
            if (event.cancelable) {
                event.preventDefault();
            }
            return;
        }

        this.runIntent(
            intent.gesture,
            intent.support,
            intent.reason,
            INTENT_AUTHORITY.primary,
            event,
            (selection) => this.commandsForKey(intent.gesture, selection),
        );
    };

    /**
     * `beforeinput` is the primary authority for ordinary text insertion, and the place where an unexpected native
     * mutation is caught.
     *
     * Cancelling `keydown` suppresses the `beforeinput` and `input` pair for a handled key, and cancelling
     * `beforeinput` suppresses its `input`. So an `input` that arrives carrying a gesture the session has already
     * dispatched is the controlled pair, and an `input` carrying anything else is a real native mutation.
     */
    private readonly onBeforeInput = (event: InputEvent): void => {
        if (!this.context.isEditing()) {
            return;
        }
        if (this.context.nodeOwnership(event.target) === 'foreign') {
            return;
        }
        this.counters.events += 1;

        const intent = inputIntentOf(event);
        if (intent.owner === INTENT_OWNER.none) {
            return;
        }

        // WE-M1.4-P.4.2b WP2: the composition session is routed by *classification*, not by owner, because the owner
        // vocabulary also attributes the data-less `insertText` a browser fires mid-composition, and that one is not a
        // composition act this layer can serve. An event classified as composition belongs to the session; any other
        // editing event that arrives while a session is active is left completely alone - the composition owns the surface
        // and the directive forbids it from triggering independent navigation or mutation.
        if (intent.classification === INPUT_CLASSIFICATION.composition) {
            this.onCompositionIntent(event);
            return;
        }
        if (this.composition !== null) {
            this.counters.compositionEventsSuppressed += 1;
            return;
        }

        if (intent.owner === INTENT_OWNER.history) {
            this.refuseHistory(intent.reason);
            if (event.cancelable) {
                event.preventDefault();
            }
            return;
        }
        if (intent.owner === INTENT_OWNER.clipboard) {
            // Directive §2.2 makes the clipboard events the primary authority for copy, cut and paste, so this event is
            // secondary for an intent the clipboard handler owns. F-P3-06: ownership is established before the event
            // is cancelled and before the shared slot is consulted, so a late clipboard-classified event from outside
            // this editor cannot suppress another control's work or re-project this one.
            const ownership = this.context.establishCaret(event);
            if (ownership.targetOwnership === 'foreign' || ownership.focusOwnership === 'outside') {
                this.counters.ownershipRefusals += 1;
                return;
            }
            if (this.isDuplicateIntent(intent.gesture)) {
                // The clipboard layer dispatched this very intent at this generation pair, so the event is the follow-on
                // it expects: cancelled, and nothing else.
                this.counters.duplicatesSuppressed += 1;
                if (event.cancelable) {
                    event.preventDefault();
                }
                return;
            }
            // No slot record for this gesture at this generation, so no canonical command stands behind this native
            // clipboard mutation. It is cancelled and the projection is recovered from the accepted snapshot rather
            // than allowed to stand (directive §9.3).
            if (event.cancelable) {
                event.preventDefault();
            }
            this.recoverMutation(intent.inputType);
            return;
        }
        if (intent.classification === INPUT_CLASSIFICATION.unexpected) {
            this.recoverMutation(intent.inputType);
            if (event.cancelable) {
                event.preventDefault();
            }
            return;
        }

        // `beforeinput` is the primary authority for ordinary text insertion only (F-P3-02). Every other editing-owned
        // inputType reaching this handler is secondary - its keydown was already the authoritative path - so it goes
        // through the duplicate/recovery branch rather than dispatching a second time.
        this.runIntent(
            intent.gesture,
            intent.support,
            intent.reason,
            intent.inputType === GESTURE_INSERT ? INTENT_AUTHORITY.primary : INTENT_AUTHORITY.secondary,
            event,
            (selection) => this.commandsForInput(event, selection),
        );
    };

    /**
     * `input` is never a dispatch path. It either confirms a controlled dispatch or reports an unexpected mutation.
     */
    private readonly onInput = (event: InputEvent): void => {
        if (!this.context.isEditing()) {
            return;
        }
        if (this.context.nodeOwnership(event.target) === 'foreign') {
            return;
        }
        this.counters.events += 1;

        const intent = inputIntentOf(event);
        if (intent.owner === INTENT_OWNER.none) {
            return;
        }
        if (intent.classification === INPUT_CLASSIFICATION.composition) {
            this.onCompositionIntent(event);
            return;
        }
        if (this.composition !== null) {
            this.counters.compositionEventsSuppressed += 1;
            return;
        }
        if (this.isDuplicate(intent.gesture) || this.isDuplicate(intent.inputType)) {
            this.counters.duplicatesSuppressed += 1;
            return;
        }
        this.recoverMutation(intent.inputType);
    };

    // ------------------------------------------------------------------ composition (WE-M1.4-P.4.2b)

    /**
     * `compositionstart` opens the one composition session this editor session may hold.
     *
     * The ownership gate runs first and in the same two parts the rest of this layer uses: an event whose target is a
     * node this session does not own belongs to a foreign control or another editor instance, and is left completely
     * untouched - the browser serves it exactly as it would have with no editor on the page. An event this editor owns
     * but whose caret cannot be resolved is refused, because a composition with no validated canonical selection behind
     * it has nothing to commit into.
     *
     * A second `compositionstart` while one is open terminates the older session without publishing rather than nesting
     * one, because the directive allows exactly one and the older one is by construction the stale one.
     */
    private readonly onCompositionStart = (event: CompositionEvent): void => {
        if (!this.context.isEditing()) {
            return;
        }
        if (this.context.nodeOwnership(event.target) === 'foreign') {
            return;
        }
        this.counters.events += 1;

        if (this.composition !== null) {
            this.cancelComposition('a second compositionstart superseded the open session');
        }

        const caret = this.context.establishCaret(event);
        if (caret.targetOwnership === 'foreign' || caret.focusOwnership === 'outside') {
            this.counters.ownershipRefusals += 1;
            this.counters.compositionRefusals += 1;
            // The P.3 guarantee is preserved here rather than relaxed: a composition this layer declines to serve is
            // cancelled, because letting it run would have the browser write into a projection this editor owns and
            // this editor will not account for. Recovery is what makes that cancellation complete.
            if (event.cancelable) {
                event.preventDefault();
            }
            if (!this.context.recoverProjection()) {
                this.context.suspendEditing('compositionstart refused at a caret outside this projection');
            }
            this.diagnose(GESTURE_INSERT, 'compositionOwnershipLost', 'compositionstart at a node this editor does not own');
            return;
        }
        if (!caret.ok || caret.selection === null) {
            this.counters.compositionRefusals += 1;
            if (event.cancelable) {
                event.preventDefault();
            }
            if (!this.context.recoverProjection()) {
                this.context.suspendEditing('compositionstart refused at a caret this projection cannot resolve');
            }
            this.diagnose(GESTURE_INSERT, 'compositionUnsupported', caret.diagnostic?.reason
                ?? 'the caret ownership gate did not resolve a caret inside this projection');
            return;
        }

        const id = this.compositionId + 1;
        if (!this.context.beginComposition(id)) {
            this.counters.compositionRefusals += 1;
            this.diagnose(GESTURE_INSERT, 'compositionUnsupported', 'this editor session already holds a composition');
            return;
        }
        this.compositionId = id;
        this.composition = {
            id,
            snapshotGeneration: caret.selection.snapshotGeneration,
            projectionGeneration: caret.selection.projectionGeneration,
            selection: caret.selection,
            text: '',
            presentation: COMPOSITION_PRESENTATION.region,
            cancelled: false,
        };
        this.compositionCancelledAt = null;
        this.context.setCompositionContext(true);
        this.counters.compositionStarts += 1;
        this.diagnose(GESTURE_INSERT, 'compositionActive', 'compositionstart');
    };

    /**
     * `compositionupdate` retains the temporary text and dispatches nothing (WP2).
     *
     * `data` is treated as the *current* uncommitted string, not as an increment. The Composition specification words
     * the attribute as the data added since the last update, but Chromium and Firefox both report the whole composing
     * string on this event, and the two readings cannot be told apart from the event alone. Replacing rather than
     * appending is the reading that is correct for both browsers and cannot double the retained text, which is what
     * makes the allowance meaningful. The committed text still comes only from the terminal event.
     */
    private readonly onCompositionUpdate = (event: CompositionEvent): void => {
        if (!this.context.isEditing()) {
            return;
        }
        if (this.context.nodeOwnership(event.target) === 'foreign') {
            return;
        }
        this.counters.events += 1;

        if (this.composition === null) {
            // An update with no session behind it. Inventing a composition from a mid-stream event would mean adopting a
            // selection this layer never validated, so the event is refused instead, and the projection it may already
            // have been written into is recovered rather than trusted.
            this.counters.compositionRefusals += 1;
            if (event.cancelable) {
                event.preventDefault();
            }
            if (!this.context.recoverProjection()) {
                this.context.suspendEditing('compositionupdate arrived with no composition session');
            }
            this.diagnose(GESTURE_INSERT, 'compositionUnsupported', 'compositionupdate without compositionstart');
            return;
        }
        if (this.composition.cancelled) {
            this.counters.compositionEventsSuppressed += 1;
            return;
        }
        this.retainCompositionText(event.data ?? '');
    };

    /**
     * `compositionend` is one of the two terminal events; the other is the non-composing `insertCompositionText` input
     * event, and Chromium and Firefox disagree about which arrives first.
     *
     * Both therefore run the same idempotent termination, and the terminal record makes the second one a suppression
     * rather than a second commit.
     */
    private readonly onCompositionEnd = (event: CompositionEvent): void => {
        if (!this.context.isEditing()) {
            return;
        }
        if (this.context.nodeOwnership(event.target) === 'foreign') {
            return;
        }
        this.counters.events += 1;
        this.finishComposition(event.data ?? '', event);
    };

    /**
     * A composition-classified `beforeinput` or `input` event.
     *
     * While a session is active these events are the composition's own progress reports: a composing one updates the
     * retained text, a non-composing one is the terminal act. They are deliberately not cancelled - the browser has to
     * be allowed to render the composing text, because that is what positions the operating system's candidate window,
     * and the resulting suspect projection generation is what the contract's recovery policy pays for at termination.
     *
     * A composing event with no session behind it opens one late rather than losing the composition: the caret is still
     * owned and the projection is still this one, and the browsers do not agree on whether `compositionstart` always
     * precedes the first composing input. A *terminal* event with no session behind it belongs to `finishComposition`,
     * which is where both the bounded suppression and the orphan refusal live.
     */
    private onCompositionIntent(event: InputEvent): void {
        if (this.composition === null) {
            if (event.isComposing) {
                this.beginCompositionFromIntent(event);
            } else {
                this.finishComposition(event.data ?? '', event);
            }
            return;
        }
        if (this.composition.cancelled) {
            this.counters.compositionEventsSuppressed += 1;
            return;
        }
        if (event.isComposing) {
            // A data-less `insertText` mid-composition is the browser reporting the IME candidate channel rather than
            // text this layer can retain. It is observed and left alone: the retained text stays whatever the last real
            // update established, and the commit still comes from the terminal event's own data.
            if (event.inputType === GESTURE_INSERT && (event.data ?? '').length === 0) {
                this.counters.compositionEventsSuppressed += 1;
                return;
            }
            this.retainCompositionText(event.data ?? '');
            return;
        }
        this.finishComposition(event.data ?? '', event);
    }

    /** Open a composition session from a composing input event that arrived without a `compositionstart`. */
    private beginCompositionFromIntent(event: InputEvent): void {
        const caret = this.context.establishCaret(event);
        if (caret.targetOwnership === 'foreign' || caret.focusOwnership === 'outside') {
            this.counters.ownershipRefusals += 1;
            this.counters.compositionRefusals += 1;
            this.diagnose(event.inputType, 'compositionOwnershipLost', 'a composing event at a node this editor does not own');
            return;
        }
        if (!caret.ok || caret.selection === null) {
            this.counters.compositionRefusals += 1;
            if (event.cancelable) {
                event.preventDefault();
            }
            this.diagnose(event.inputType, 'compositionUnsupported', 'a composing event whose caret this projection cannot resolve');
            return;
        }
        const id = this.compositionId + 1;
        if (!this.context.beginComposition(id)) {
            this.counters.compositionRefusals += 1;
            return;
        }
        this.compositionId = id;
        this.composition = {
            id,
            snapshotGeneration: caret.selection.snapshotGeneration,
            projectionGeneration: caret.selection.projectionGeneration,
            selection: caret.selection,
            text: event.data ?? '',
            presentation: COMPOSITION_PRESENTATION.region,
            cancelled: false,
        };
        this.compositionCancelledAt = null;
        this.context.setCompositionContext(true);
        this.counters.compositionStarts += 1;
        this.diagnose(event.inputType, 'compositionActive', 'composition opened from a composing input event');
    }

    /**
     * Retain the temporary composition text against the reviewed allowance (WP5).
     *
     * Exhaustion is reported as a typed outcome and terminates the composition: the directive forbids silently truncating
     * what the user typed, and committing a partial string would be exactly that.
     */
    private retainCompositionText(data: string): void {
        if (this.composition === null) {
            return;
        }
        const allowance = this.context.compositionTextUnits();
        if (data.length > allowance) {
            this.counters.compositionExhaustions += 1;
            this.cancelComposition('the composition text exceeded the reviewed allowance');
            this.diagnose(GESTURE_INSERT, 'compositionBudgetExceeded', `${data.length} code units exceeds the ${allowance} allowance`);
            return;
        }
        this.composition.text = data;
        this.counters.compositionUpdates += 1;
    }

    /**
     * Terminate a composition, committing it when it has something to commit (WP3).
     *
     * The order is the directive's, and every step short of the transaction can only terminate the composition - none
     * of them can publish partial content. Duplicate suppression runs first, so the second of the two terminal events is
     * a count and nothing else. The captured selection is then re-checked against the current generations: a snapshot or
     * projection superseded mid-composition makes the commit refuse rather than write into a document the user is no
     * longer pointing at.
     *
     * The projection is recovered *before* the transaction rather than after it. That is the integrity recovery policy
     * the contract names: the bridge observes the whole projection, the browser really did write into it, and the honest
     * way to satisfy the check is to replace the projection from the accepted snapshot instead of exempting this region
     * from it. Recovery re-qualifies the selection through the engine's own position mapping, which is why the selection
     * handed to the transaction is the one the controller republishes afterwards and not the object captured at start:
     * the two carry different projection generations, and the engine - not this layer - decides that mapping.
     */
    private finishComposition(data: string, event: InputEvent | CompositionEvent | null): void {
        const composition = this.composition;
        if (composition === null) {
            // No session behind this terminal event. It is either the follow-on a commit or a cancellation already
            // handled - counted as a suppression and otherwise ignored - or an orphan this layer never opened, which is
            // cancelled and refused because there is no validated selection to commit it into. The suppression window is
            // bounded to one generation pair, so it cannot hide a genuinely new act.
            if (this.isDuplicateComposition(null, data) || this.isCancelledTerminal()) {
                this.counters.compositionEventsSuppressed += 1;
                return;
            }
            this.counters.compositionRefusals += 1;
            if (event !== null && event.cancelable) {
                event.preventDefault();
            }
            if (!this.context.recoverProjection()) {
                this.context.suspendEditing('a terminal composition event arrived with no composition session');
            }
            this.diagnose(event !== null && 'inputType' in event ? event.inputType : GESTURE_INSERT, 'compositionUnsupported',
                'a terminal composition event with no composition session behind it');
            return;
        }
        if (composition.cancelled) {
            this.counters.compositionEventsSuppressed += 1;
            return;
        }
        if (this.isDuplicateComposition(composition.id, data)) {
            this.counters.compositionEventsSuppressed += 1;
            return;
        }
        const allowance = this.context.compositionTextUnits();
        if (data.length > allowance) {
            this.counters.compositionExhaustions += 1;
            this.cancelComposition('the committed text exceeded the reviewed allowance');
            this.diagnose(GESTURE_INSERT, 'compositionBudgetExceeded', `${data.length} code units exceeds the ${allowance} allowance`);
            return;
        }
        if (data.length === 0) {
            // An empty terminal composition over a selection must not delete that selection. There is no text to commit,
            // and a zero-length replacement is a deletion this layer was never asked for, so the composition cancels and
            // the projection is recovered to what the snapshot says.
            this.cancelComposition('the composition ended with no text');
            return;
        }

        const current = this.context.currentSelection();
        if (current === null
            || current.snapshotGeneration !== composition.snapshotGeneration
            || current.projectionGeneration !== composition.projectionGeneration) {
            this.counters.compositionRefusals += 1;
            this.cancelComposition('the composition generations are stale');
            this.diagnose(GESTURE_INSERT, 'compositionCommitRefused', 'the snapshot or projection generation this composition started at has been superseded');
            return;
        }

        if (!this.context.recoverProjection()) {
            this.counters.compositionRefusals += 1;
            this.cancelComposition('the projection this composition wrote into could not be recovered');
            this.diagnose(GESTURE_INSERT, 'compositionCommitRefused', 'projection recovery failed before the composition commit');
            return;
        }

        const recovered = this.context.currentSelection();
        if (recovered === null || !sameEndpoints(recovered, composition.selection)) {
            this.counters.compositionRefusals += 1;
            this.cancelComposition('the recovered selection no longer matches the one this composition started at');
            this.diagnose(GESTURE_INSERT, 'compositionCommitRefused', 'the selection this composition acts at could not be re-qualified');
            return;
        }

        const commands = this.compositionCommands(data, recovered);
        if (commands === null) {
            this.counters.compositionRefusals += 1;
            this.cancelComposition('no accepted canonical command describes this composition');
            this.diagnose(GESTURE_INSERT, 'compositionCommitRefused', 'the composition command could not be built');
            return;
        }

        const gesture = recovered.collapsed ? GESTURE_INSERT : GESTURE_REPLACE;
        const transaction = this.context.transact({
            commands,
            gesture,
            selection: recovered,
            origin: 'composition',
            compositionId: composition.id,
        });
        this.recordSlot(gesture, transaction);
        if (transaction.status === 'applied') {
            this.counters.compositionCommits += 1;
            this.counters.dispatched += 1;
            this.compositionTerminal = {
                id: composition.id,
                text: data,
                snapshotGeneration: transaction.snapshotGeneration,
                projectionGeneration: transaction.projectionGeneration,
            };
        } else {
            this.counters.compositionRefusals += 1;
            this.counters.refused += 1;
        }

        // The diagnostic goes out before the outcome record, because `publish` replaces it: the code is a transient
        // signal for the Playground, and the transaction outcome is what a host reads afterwards.
        this.diagnose(gesture,
            transaction.status === 'applied' ? 'compositionCommitted' : 'compositionCommitRefused',
            transaction.status === 'applied'
                ? `${data.length} code units committed by composition ${composition.id}`
                : `the canonical transaction refused this composition: ${transaction.detail}`);

        this.last = {
            gesture,
            command: commands.map((command) => command.kind).join('+'),
            owner: INTENT_OWNER.composition,
            support: INTENT_SUPPORT.supported,
            cancelled: false,
            dispatched: transaction.status === 'applied',
            transaction,
            code: transaction.code,
            detail: transaction.detail,
        };

        // WP3 step 8: release the composition resources whatever the transaction did. A refused transaction publishes
        // nothing, and the projection this composition wrote into has already been replaced above, so the document is left
        // exactly as it was - the original selection is not deleted by a composition the engine declined. No second
        // recovery is attempted: a second one would replace the projection the terminal record was just qualified against.
        this.releaseComposition(transaction.status === 'applied' ? 'committed' : 'the canonical transaction refused', false);
    }

    /**
     * Terminate the composition without publishing (WP3, WP5).
     *
     * Escape, an empty canceled composition, a stale generation, the text allowance and every lifecycle withdrawal the
     * session performs all end here. The projection is recovered from the accepted snapshot, so the composing text the
     * browser rendered is discarded rather than left in the surface - and equally the original selection is not consumed,
     * because no canonical transaction is dispatched at all.
     *
     * Idempotent by construction: a session already marked cancelled cannot commit whatever terminal event a browser
     * delivers after an Escape, which is one of the Chromium/Firefox differences this milestone has to survive.
     */
    cancelComposition(reason: string): void {
        if (this.composition === null) {
            return;
        }
        this.counters.compositionCancellations += 1;
        this.composition.cancelled = true;
        this.releaseComposition(reason);
        this.compositionCancelledAt = {
            snapshotGeneration: this.context.snapshotGeneration(),
            projectionGeneration: this.context.projectionGeneration(),
        };
        this.diagnose(GESTURE_INSERT, 'compositionCancelled', `composition cancelled: ${reason}`);
    }

    /**
     * Terminate a composition the caller is discarding along with this host or the document it served.
     *
     * Used by the session's document-replacement path, which publishes a new projection immediately afterwards, and by
     * disposal. No stale composition can commit into a replacement document, because the session's own composition record
     * is released at the same moment and the transaction dispatcher refuses a composition request it holds no record for.
     */
    withdrawComposition(reason: string): void {
        if (this.composition === null) {
            return;
        }
        this.counters.compositionCancellations += 1;
        this.composition.cancelled = true;
        this.releaseComposition(reason, false);
        this.diagnose(GESTURE_INSERT, 'compositionCancelled', `composition withdrawn: ${reason}`);
    }

    /** Drop the composition session and its session-side record, optionally recovering the projection it wrote into. */
    private releaseComposition(reason: string, recover = true): void {
        if (this.composition === null) {
            return;
        }
        this.composition = null;
        this.context.setCompositionContext(false);
        this.context.endComposition();
        if (recover) {
            if (!this.context.recoverProjection()) {
                this.context.suspendEditing(`composition ${reason} could not be recovered from the accepted snapshot`);
            }
        }
    }

    /**
     * Whether a terminal event repeats one this layer already handled.
     *
     * The record holds the identity of the composition that produced it, so a *new* composition is never suppressed
     * however identical its text is: mandatory case 5, two consecutive identical composed strings, commits twice. It
     * also holds the generations that commit produced, so the follow-on event a browser fires after the commit matches
     * and a genuinely new keystroke does not. `id` is the session the terminal event arrived on, or null when it arrived
     * with no session at all - which is precisely the follow-on case, and the only one the identity test lets through.
     */
    private isDuplicateComposition(id: number | null, text: string): boolean {
        if (this.compositionTerminal === null) {
            return false;
        }
        if (id !== null && this.compositionTerminal.id !== id) {
            return false;
        }
        if (this.compositionTerminal.text !== text) {
            return false;
        }
        return (
            this.compositionTerminal.snapshotGeneration === this.context.snapshotGeneration()
            && this.compositionTerminal.projectionGeneration === this.context.projectionGeneration()
        );
    }

    /** Whether the terminal event of a composition this layer already cancelled has arrived. */
    private isCancelledTerminal(): boolean {
        if (this.compositionCancelledAt === null) {
            return false;
        }
        return this.compositionCancelledAt.snapshotGeneration === this.context.snapshotGeneration()
            && this.compositionCancelledAt.projectionGeneration === this.context.projectionGeneration();
    }

    /** The one canonical command a composition commits: insert over a caret, replace over a selection (WP3 steps 5-6). */
    private compositionCommands(text: string, selection: CanonicalSelection): TransactionCommand[] | null {
        if (!selection.collapsed) {
            return [{ kind: GESTURE_REPLACE, selection: { anchor: selection.anchor, focus: selection.focus }, text }];
        }
        return [{
            kind: GESTURE_INSERT,
            container: selection.focus.container,
            offset: selection.focus.offset,
            affinity: selection.focus.affinity,
            text,
        }];
    }

    // ------------------------------------------------------------------ the shared intent path

    /**
     * Run one editor-owned mutation intent.
     *
     * The order is fixed and load-bearing: authority check, duplicate check, ownership gate, cancel, support check,
     * command build, dispatch. Cancelling before the support check is deliberate - an unsupported cancelable mutation
     * event inside the projection is still cancelled, because letting it run would mutate the projection with no canonical
     * transaction behind it.
     *
     * `authority` is F-P3-02's "one authoritative event path per editing intent" made explicit: the caller states which
     * row of the event-authority table it is the primary handler for. A primary event never consults the slot, because
     * a new keystroke is a new intent however the generations happen to line up. A secondary event does, and if the
     * primary path did not dispatch the intent, the secondary path must not dispatch it either - it is cancelled and
     * recovered as an unexpected native mutation instead.
     *
     * F-P3-06 puts *ownership* ahead of all of that for a secondary event. Cancelling, consuming the slot and recovering
     * the projection are all acts on this editor, so an event that does not belong to the current editor interaction has
     * to be recognised as such first and left completely untouched.
     */
    private runIntent(
        gesture: string,
        support: string,
        reason: string,
        authority: string,
        event: Event,
        commandsFor: (selection: CanonicalSelection) => TransactionCommand[] | null,
    ): void {
        if (authority === INTENT_AUTHORITY.secondary) {
            // F-P3-06: the ownership gate runs before this event can be cancelled, before the intent slot is consulted
            // and before any projection recovery is considered. A secondary event is an act on *this* editor, so an
            // event belonging to another control or to a page whose focus has left the editor must not touch it at all.
            const ownership = this.context.establishCaret(event);
            if (ownership.targetOwnership === 'foreign' || ownership.targetOwnership === 'stale'
                || ownership.focusOwnership === 'outside') {
                // Not this editor's event: no cancel, no slot consumption, no recovery of a projection it has no
                // business touching. The browser handles it exactly as it would have with no editor on the page.
                this.counters.ownershipRefusals += 1;
                return;
            }
            if (!ownership.ok || ownership.selection === null) {
                // Editor-targeted, but the caret this event acts at cannot be resolved: the browser's selection leaves
                // the projection or straddles its boundary, an endpoint was stamped by a superseded projection, or there
                // is no caret evidence at all. The mutation is cancelled, because letting it run would edit the projection
                // with no canonical transaction behind it, and refused rather than recovered: no intent is authorized, so
                // the current slot is left untouched and no canonical mutation is authorized for a selection the user
                // never pointed at (directive §2.1).
                const code = ownership.diagnostic?.code ?? 'selectionStale';
                const detail = ownership.diagnostic?.reason
                    ?? 'the selection this secondary event carries does not resolve inside this projection';
                if (event.cancelable) {
                    event.preventDefault();
                }
                this.counters.ownershipRefusals += 1;
                this.counters.refused += 1;
                this.context.record(code, detail);
                this.publish(gesture, code, detail);
                return;
            }
            if (event.cancelable) {
                event.preventDefault();
            }
            if (this.isDuplicate(gesture)) {
                this.counters.duplicatesSuppressed += 1;
                this.publish(gesture, 'reentrant', 'a secondary event carrying an intent already dispatched at this generation');
                return;
            }
            // Ownership holds and the primary authority for this intent did not dispatch it, so this event is a native
            // mutation arriving with no canonical transaction behind it. It is recovered rather than dispatched: dispatching
            // here would give the same intent two authoritative paths, and adopting it would invert the projection's
            // authority.
            this.recoverMutation(gesture);
            return;
        }

        const ownership = this.context.establishCaret(event);
        if (!ownership.ok || ownership.selection === null) {
            // F-P3-06: the two refusals this gate can make are different acts. An event whose *target* or *focus* is
            // outside the projection belongs to another control, so it is left completely alone. An event that is
            // targeted and focused inside the editor but carries a selection that leaves the projection, straddles its
            // boundary or cannot be resolved is this editor's own unauthorized mutation: it is cancelled and refused,
            // because letting it run would edit the projection with no canonical transaction behind it.
            if (ownership.targetOwnership === 'foreign' || ownership.targetOwnership === 'stale'
                || ownership.focusOwnership === 'outside') {
                this.counters.ownershipRefusals += 1;
                return;
            }
            const code = ownership.diagnostic?.code ?? 'selectionStale';
            const detail = ownership.diagnostic?.reason
                ?? 'the caret ownership gate did not resolve a caret inside this projection';
            if (event.cancelable) {
                event.preventDefault();
            }
            this.counters.ownershipRefusals += 1;
            this.counters.refused += 1;
            this.context.record(code, detail);
            this.publish(gesture, code, detail);
            return;
        }

        if (event.cancelable) {
            event.preventDefault();
        }

        if (support !== INTENT_SUPPORT.supported) {
            this.counters.refused += 1;
            const code = support === INTENT_SUPPORT.deferred ? 'intentUnsupported' : 'intentUnsupported';
            this.publish(gesture, code, `${gesture}: ${reason}`);
            return;
        }

        const commands = commandsFor(ownership.selection);
        if (commands === null) {
            this.counters.refused += 1;
            this.publish(gesture, 'intentUnsupported', `${gesture}: no accepted canonical command describes this intent`);
            return;
        }

        const transaction = this.context.transact({
            commands,
            gesture,
            selection: ownership.selection,
            origin: 'intent',
        });
        this.recordSlot(gesture, transaction);
        this.counters.dispatched += 1;
        if (transaction.status === 'refused' || transaction.status === 'invalid' || transaction.status === 'mismatch') {
            this.counters.refused += 1;
        }
        this.last = {
            gesture,
            command: commands.map((command) => command.kind).join('+'),
            owner: INTENT_OWNER.editing,
            support,
            cancelled: true,
            dispatched: true,
            transaction,
            code: transaction.code,
            detail: transaction.detail,
        };
    }

    private isDuplicate(gesture: string): boolean {
        if (this.slot === null) {
            return false;
        }
        if (this.slot.gesture !== gesture || this.slot.epoch !== this.epoch) {
            return false;
        }
        return (
            this.slot.snapshotGeneration === this.context.snapshotGeneration() &&
            this.slot.projectionGeneration === this.context.projectionGeneration()
        );
    }

    private recordSlot(gesture: string, transaction: TransactionOutcome): void {
        this.epoch += 1;
        this.slot = {
            gesture,
            epoch: this.epoch,
            snapshotGeneration: transaction.snapshotGeneration,
            projectionGeneration: transaction.projectionGeneration,
        };
    }

    /**
     * The session's one intent slot, read on behalf of another handler.
     *
     * Directive §8.3 requires that a clipboard dispatch not be re-dispatched by a secondary browser event, and §9.4
     * forbids doing that with more than one bounded ownership record. The clipboard handler therefore consults and
     * writes this same slot through the session rather than keeping a second one.
     */
    isDuplicateIntent(gesture: string): boolean {
        return this.isDuplicate(gesture);
    }

    /** Record an intent dispatched by another handler into the session's slot. */
    recordIntent(gesture: string, transaction: TransactionOutcome): void {
        this.recordSlot(gesture, transaction);
    }

    // ------------------------------------------------------------------ command construction

    /**
     * Backspace, Delete and Enter.
     *
     * The selection is the one the ownership gate just resolved, so the command is built against the same
     * generation the transaction will run at.
     */
    private commandsForKey(gesture: string, selection: CanonicalSelection): TransactionCommand[] | null {
        if (gesture === GESTURE_ENTER) {
            return this.enterCommand(selection);
        }
        if (gesture === GESTURE_BACKSPACE) {
            return this.deleteCommand(selection, 'backward');
        }
        if (gesture === GESTURE_DELETE) {
            return this.deleteCommand(selection, 'forward');
        }
        return null;
    }

    /**
     * Ordinary text insertion.
     *
     * A collapsed caret becomes `insertText`; a noncollapsed selection becomes `replaceSelection`, which is what
     * makes typing over a selection work. `event.data` is the only text source - the DOM is never read back.
     */
    private commandsForInput(event: InputEvent, selection: CanonicalSelection): TransactionCommand[] | null {
        const text = event.data;
        if (text === null || text.length === 0) {
            return null;
        }
        if (!selection.collapsed) {
            return [{ kind: GESTURE_REPLACE, selection: { anchor: selection.anchor, focus: selection.focus }, text }];
        }
        return [{
            kind: GESTURE_INSERT,
            container: selection.focus.container,
            offset: selection.focus.offset,
            affinity: selection.focus.affinity,
            text,
        }];
    }

    /**
     * The deletion command for one caret or selection.
     *
     * A noncollapsed selection deletes itself. A collapsed caret steps one grapheme, using the engine's own cursor
     * so no second segmentation implementation appears here. At a container edge the step is replaced by a block
     * merge, which is where the empty-paragraph case is handled: an empty paragraph is both at its own start and
     * at its own end, so Backspace and Delete both reach the merge path rather than a cursor step that has nothing
     * to step over.
     */
    private deleteCommand(selection: CanonicalSelection, direction: 'backward' | 'forward'): TransactionCommand[] | null {
        if (!selection.collapsed) {
            return [{
                kind: 'deleteSelection',
                selection: { anchor: selection.anchor, focus: selection.focus },
            }];
        }

        const snapshot = this.context.snapshot();
        if (snapshot === null) {
            return null;
        }
        const caret = selection.focus;
        const resolved = this.engine.resolvePosition(snapshot, caret);
        if (resolved.status !== 'ok' || resolved.context === null) {
            return null;
        }
        const context = resolved.context;

        if (direction === 'backward' && context.atContainerStart) {
            return this.mergeCommand(context, 'backward');
        }
        if (direction === 'forward' && context.atContainerEnd) {
            return this.mergeCommand(context, 'forward');
        }

        const moved = this.engine.moveCursor(snapshot, caret, direction, null);
        if (moved.status !== 'ok' || moved.position === null) {
            // `boundary` means the caret would leave the document: there is nothing to delete, and the engine
            // would refuse a selection that runs outside it.
            return null;
        }
        return [{
            kind: 'deleteSelection',
            selection: { anchor: caret, focus: moved.position },
        }];
    }

    /**
     * The merge command when a caret sits at a container edge.
     *
     * Structural adjacency, not visual adjacency, decides whether a merge is offered: the two addresses must sit in
     * the same collection with the second immediately after the first. Anything the engine would refuse - a heading
     * next to a paragraph, a block across a section boundary, protected content - is refused here first, so the
     * refusal is diagnosed with the reason this layer actually checked.
     */
    private mergeCommand(context: PositionContext, direction: 'backward' | 'forward'): TransactionCommand[] | null {
        const address = context.container.address;
        if (context.container.blockType !== 'paragraph' || address === null) {
            return null;
        }
        const siblings = this.engine.getSiblingAddresses(this.requireSnapshot(), address);
        if (siblings.status !== 'found') {
            return null;
        }
        const steps = address.path;
        if (steps.length === 0) {
            return null;
        }
        const index = steps[steps.length - 1].index;
        const previous = index > 0 ? siblings.addresses[index - 1] ?? null : null;
        const next = index + 1 < siblings.addresses.length ? siblings.addresses[index + 1] ?? null : null;
        const other = direction === 'backward' ? previous : next;
        if (other === null) {
            return null;
        }
        const first = direction === 'backward' ? other : address;
        const second = direction === 'backward' ? address : other;
        if (!this.areAdjacent(first, second)) {
            return null;
        }
        return [{ kind: 'mergeBlocks', first, second }];
    }

    private requireSnapshot(): Snapshot {
        const snapshot = this.context.snapshot();
        if (snapshot === null) {
            throw new Error('the editing host has no snapshot to address');
        }
        return snapshot;
    }

    private areAdjacent(first: SnapshotAddress, second: SnapshotAddress): boolean {
        if (first.path.length === 0 || second.path.length === 0) {
            return false;
        }
        if (first.snapshotId !== second.snapshotId || first.path.length !== second.path.length) {
            return false;
        }
        for (let i = 0; i < first.path.length - 1; i += 1) {
            if (first.path[i].container !== second.path[i].container || first.path[i].index !== second.path[i].index) {
                return false;
            }
        }
        const firstStep = first.path[first.path.length - 1];
        const secondStep = second.path[second.path.length - 1];
        return firstStep.container === secondStep.container && secondStep.index === firstStep.index + 1;
    }

    /**
     * Enter at a collapsed caret inside an engine-authorized paragraph.
     *
     * The caret's own container is the split target, and the new tail block takes a session-authored id. The
     * engine preserves the original block identity and puts the tail's content after the caret, which is the
     * contract the position-mapping layer replays.
     */
    private enterCommand(selection: CanonicalSelection): TransactionCommand[] | null {
        if (!selection.collapsed) {
            // Enter over a selection stays explicitly refused in P.3 (section 5.3).
            return null;
        }
        const snapshot = this.context.snapshot();
        if (snapshot === null) {
            return null;
        }
        const caret = selection.focus;
        const resolved = this.engine.resolvePosition(snapshot, caret);
        if (resolved.status !== 'ok' || resolved.context === null) {
            return null;
        }
        const container = resolved.context.container.address;
        if (resolved.context.container.blockType !== 'paragraph' || container === null) {
            return null;
        }
        const newId = this.context.authorNewId();
        if (newId === null) {
            return null;
        }
        this.counters.idsAuthored += 1;
        return [{
            kind: 'splitBlock',
            container,
            offset: caret.offset,
            affinity: caret.affinity,
            newId,
        }];
    }

    // ------------------------------------------------------------------ refusals and recovery

    private refuseHistory(reason: string): void {
        this.counters.historyRefusals += 1;
        this.counters.refused += 1;
        this.context.record('historyUnsupported', `native undo/redo is WE-M1.5 scope: ${reason}`);
        this.publish('history', 'historyUnsupported', `native undo/redo is WE-M1.5 scope: ${reason}`);
    }

    /**
     * Recover from a native mutation the session did not dispatch.
     *
     * The projection generation is already suspect - the bridge invalidates it as soon as it sees an unexplained
     * record - so the recovery is a full re-projection from the accepted snapshot followed by re-qualification of
     * the active selection. DOM content is never adopted. If recovery itself fails, editing is suspended rather
     * than continued against a projection that no longer matches the document.
     */
    private recoverMutation(inputType: string): void {
        this.counters.mutationsRecovered += 1;
        this.counters.refused += 1;
        this.context.record('domMutationRecovered', `unexpected native mutation (${inputType}) recovered from the accepted snapshot`);
        this.publish(inputType, 'domMutationRecovered', `unexpected native mutation (${inputType}) recovered from the accepted snapshot`);
        if (!this.context.recoverProjection()) {
            this.context.suspendEditing('projection recovery failed after an unexpected native mutation');
        }
    }

    /**
     * Record and publish one diagnostic code.
     *
     * The rest of this layer pairs the two calls by hand; the composition paths use this, because directive §8 asks for
     * bounded diagnostics for every composition outcome, and a code that only reaches `last` is invisible to a host that
     * collects the diagnostic stream. Both are bounded: `record` is the owner's stream, `publish` replaces one slot.
     */
    private diagnose(gesture: string, code: PlaygroundCode, detail: string): void {
        this.context.record(code, detail);
        this.publish(gesture, code, detail);
    }

    private publish(gesture: string, code: PlaygroundCode, detail: string): void {
        this.last = {
            gesture,
            command: '',
            owner: INTENT_OWNER.editing,
            support: INTENT_SUPPORT.refused,
            cancelled: false,
            dispatched: false,
            transaction: null,
            code,
            detail,
        };
    }

    // ------------------------------------------------------------------ reporting

    /** Whether this host currently holds a composition session. */
    compositionActive(): boolean {
        return this.composition !== null;
    }

    summary(): {
        attached: boolean;
        counters: EditingCounters;
        last: EditingOutcome | null;
    } {
        return {
            attached: this.document !== null,
            counters: { ...this.counters },
            last: this.last,
        };
    }

    countersSummary(): EditingCounters {
        return { ...this.counters };
    }

    outcome(): EditingOutcome | null {
        return this.last;
    }
}
