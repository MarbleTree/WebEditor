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

export class EditingHost {
    private document: Document | null = null;
    private slot: IntentSlot | null = null;
    private epoch = 0;
    private composing = false;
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
        this.composing = false;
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

        if (this.composing) {
            this.refuseComposition('a composition session is in progress');
            if (event.cancelable) {
                event.preventDefault();
            }
            return;
        }

        const intent = inputIntentOf(event);
        if (intent.owner === INTENT_OWNER.none) {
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
        if (intent.classification === INPUT_CLASSIFICATION.composition) {
            this.refuseComposition(intent.reason);
            if (event.cancelable) {
                event.preventDefault();
            }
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

        if (this.composing) {
            this.refuseComposition('a composition session is in progress');
            return;
        }

        const intent = inputIntentOf(event);
        if (intent.owner === INTENT_OWNER.none) {
            return;
        }
        if (this.isDuplicate(intent.gesture) || this.isDuplicate(intent.inputType)) {
            this.counters.duplicatesSuppressed += 1;
            return;
        }
        this.recoverMutation(intent.inputType);
    };

    private readonly onCompositionStart = (event: CompositionEvent): void => {
        this.composing = true;
        if (!this.context.isEditing() || this.context.nodeOwnership(event.target) === 'foreign') {
            return;
        }
        this.counters.events += 1;
        this.counters.compositionRefusals += 1;
        if (event.cancelable) {
            event.preventDefault();
        }
        this.publish(GESTURE_INSERT, 'compositionUnsupported', 'composition start inside the projection: IME composition is deferred in P.3');
    };

    private readonly onCompositionUpdate = (event: CompositionEvent): void => {
        if (!this.composing) {
            return;
        }
        if (!this.context.isEditing() || this.context.nodeOwnership(event.target) === 'foreign') {
            return;
        }
        this.counters.events += 1;
        this.counters.compositionRefusals += 1;
        if (event.cancelable) {
            event.preventDefault();
        }
    };

    private readonly onCompositionEnd = (event: CompositionEvent): void => {
        this.composing = false;
        if (!this.context.isEditing() || this.context.nodeOwnership(event.target) === 'foreign') {
            return;
        }
        this.counters.events += 1;
        this.counters.compositionRefusals += 1;
        if (event.cancelable) {
            event.preventDefault();
        }
        // The composed text is discarded, not adopted: the canonical snapshot is the only content authority, and
        // importing the composition DOM text would be exactly the projection-as-authority inversion section 1.2
        // forbids. Recovery below puts the projection back to what the snapshot says.
        this.recoverMutation('compositionEnd');
    };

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

    private refuseComposition(reason: string): void {
        this.counters.compositionRefusals += 1;
        this.counters.refused += 1;
        this.context.record('compositionUnsupported', `IME composition is deferred in P.3: ${reason}`);
        this.publish(GESTURE_INSERT, 'compositionUnsupported', `IME composition is deferred in P.3: ${reason}`);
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
