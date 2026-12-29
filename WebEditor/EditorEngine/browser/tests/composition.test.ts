// @vitest-environment jsdom
// WE-M1.4-P.4.2b: the composition lifecycle.
//
// Directive §9 lists fifteen cases this layer has to answer deterministically. They are written here against a stand-in
// `EditingContext`, in the same shape `browser/tests/editing.test.ts` uses, because the editing host is constructed by
// its owner and never receives a session, a snapshot or a DOM it can query for itself. The rig therefore mirrors the two
// authorities the real session holds on this layer's behalf - one composition record, and one canonical selection - and
// the evidence is the host's own counters, the requests that reached the transaction path, and the rig's recovery and
// suspension tallies.
//
// These are synthetic `CompositionEvent`s and `InputEvent`s. They are deterministic regression coverage for the state
// machine, and they are explicitly *not* evidence that an operating-system IME works: that is the manual acceptance
// procedure in the completion report, and the composition contract says the same thing.
//
// What this file supersedes is the inherited assertion that every valid composition is refused. The safety guarantees that
// refusal carried - no composed text enters the document except through one canonical transaction, the projection is never
// read back as an authority, and a composition can never delete a selection it was not asked to replace - are each restated
// below as a positive assertion rather than dropped.

import { describe, test, expect, afterEach } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditingHost } from '../src/index';
import type { EditingContext } from '../src/index';
import type { EngineModule } from '../src/engine';
import type { PlaygroundCode } from '../src/codes';
import type { CaretOwnership, CanonicalSelection } from '../src/selection';
import type { TransactionOutcome, TransactionRequest, HistoryOutcome } from '../src/session';
import type { TransactionCommand } from '../../src/transactions/types';
import type { Snapshot } from '../../src/snapshot/snapshot';

const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

const SNAPSHOT_ID = 'snap-1';
const BLOCK_PATH = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

function caretAt(offset: number) {
    return { container: { snapshotId: SNAPSHOT_ID, path: BLOCK_PATH }, offset, affinity: 'downstream' };
}

function selectionAt(snapshotGeneration: number, projectionGeneration: number,
    anchorOffset: number, focusOffset: number): CanonicalSelection {
    return {
        snapshotGeneration,
        projectionGeneration,
        anchor: caretAt(anchorOffset),
        focus: caretAt(focusOffset),
        direction: anchorOffset === focusOffset ? 'collapsed' : 'forward',
        collapsed: anchorOffset === focusOffset,
    };
}

/** The text one committed command carries, for the cases that assert what a composition published. */
function committedText(command: TransactionCommand): string {
    return 'text' in command ? command.text : '';
}

/**
 * Whether two canonical selections describe the same caret in the same generation pair.
 *
 * The rig uses it the way the real dispatcher does: a composition request is accepted against the selection this session
 * owns right now, not against an object the editing layer happens to still be holding.
 */
function sameShape(a: CanonicalSelection, b: CanonicalSelection): boolean {
    return a.snapshotGeneration === b.snapshotGeneration
        && a.projectionGeneration === b.projectionGeneration
        && a.collapsed === b.collapsed
        && a.anchor.offset === b.anchor.offset
        && a.focus.offset === b.focus.offset;
}

/**
 * The stand-in session.
 *
 * It holds the two authorities the real session holds on this layer's behalf: one composition record, written when a
 * composition starts and consumed exactly once by the transaction path; and one canonical selection, which a projection
 * recovery re-qualifies onto the new projection generation. `recoverProjection` bumping that generation is not a
 * convenience - it is what the real `recoverProjection` does, and the commit has to work against it.
 */
class Rig implements EditingContext {
    readonly host: EditingHost;

    /** What the ownership gate answers for the next event. */
    ownership: CaretOwnership;
    /** What `nodeOwnership` reports for the event target. */
    target: 'owned' | 'foreign' = 'owned';
    editing = true;
    snapshotGen = 3;
    projectionGen = 7;
    /** The one selection this session owns. */
    selection: CanonicalSelection = selectionAt(3, 7, 0, 0);
    /** The one composition record this session holds, in the shape `session.ts` keeps it. */
    held: { id: number; snapshotGeneration: number; projectionGeneration: number; } | null = null;
    /** The status the transaction path answers with. */
    transactionStatus = 'applied';
    /** Whether a projection recovery can be performed. */
    recoverable = true;
    /** The reviewed allowance for retained composition text. */
    textUnits = 1024;
    /** Whether the native selection restoration succeeds. */
    restoreOk = true;

    readonly requests: TransactionRequest[] = [];
    readonly codes: PlaygroundCode[] = [];
    recoveries = 0;
    suspensions = 0;
    compositionContext = false;
    compositionBegins = 0;
    compositionEnds = 0;
    beginRefusals = 0;
    restores = 0;

    constructor() {
        this.ownership = {
            ok: true,
            selection: this.selection,
            diagnostic: null,
            nativeOwnership: 'owned',
            targetOwnership: 'owned',
            focusOwnership: 'owned',
        };
        this.host = new EditingHost(ENGINE, this);
    }

    snapshot(): Snapshot | null {
        return null;
    }

    isEditing(): boolean {
        return this.editing;
    }

    snapshotGeneration(): number {
        return this.snapshotGen;
    }

    projectionGeneration(): number {
        return this.projectionGen;
    }

    nodeOwnership(): 'owned' | 'foreign' {
        return this.target;
    }

    establishCaret(): CaretOwnership {
        return { ...this.ownership, selection: this.selection };
    }

    currentSelection(): CanonicalSelection | null {
        return this.selection;
    }

    beginComposition(id: number): boolean {
        if (this.held !== null) {
            this.beginRefusals += 1;
            return false;
        }
        this.held = { id, snapshotGeneration: this.snapshotGen, projectionGeneration: this.projectionGen };
        this.compositionBegins += 1;
        return true;
    }

    endComposition(): void {
        this.held = null;
        this.compositionEnds += 1;
    }

    compositionTextUnits(): number {
        return this.textUnits;
    }

    setCompositionContext(active: boolean): void {
        this.compositionContext = active;
    }

    restoreSelection(): boolean {
        this.restores += 1;
        return this.restoreOk;
    }

    transact(request: TransactionRequest): TransactionOutcome {
        this.requests.push(request);

        if (request.origin === 'composition') {
            // The session's own record, consumed exactly once, qualified against the generations now in force.
            const record = this.held;
            this.held = null;
            if (record === null
                || record.id !== request.compositionId
                || record.snapshotGeneration !== this.snapshotGen
                || record.projectionGeneration !== this.projectionGen
                || request.selection === null
                || !sameShape(this.selection, request.selection)) {
                return this.refusal('compositionCommitRefused');
            }
            // F-P42b-04: the commit's shape, attested the way the real dispatcher attests it - one command, of the kind
            // the captured selection's collapsedness dictates.
            const commands = request.commands;
            const expected = this.selection.collapsed ? 'insertText' : 'replaceSelection';
            if (commands.length !== 1 || commands[0].kind !== expected) {
                return this.refusal('compositionCommitRefused');
            }
        }

        if (this.transactionStatus !== 'applied') {
            return this.refusal(this.transactionStatus);
        }

        this.snapshotGen += 1;
        this.projectionGen += 1;
        this.selection = selectionAt(this.snapshotGen, this.projectionGen,
            this.selection.anchor.offset, this.selection.focus.offset);
        return {
            ok: true,
            status: 'applied',
            canonicalAdvanced: true,
            code: null,
            engineCode: '',
            detail: 'dispatched by the rig',
            findings: [],
            commandsApplied: request.commands.length,
            mappingSteps: 0,
            snapshotGeneration: this.snapshotGen,
            projectionGeneration: this.projectionGen,
            selectionStatus: 'restored',
            projectionFailed: false,
        } as unknown as TransactionOutcome;
    }

    /** WE-M1.5-C WP1: the history seam. A composition this layer holds is the reason this rig needs the seam at all -
     * the host must never reach it while a composition is active, so the call count is the evidence. */
    readonly historyDirections: string[] = [];

    historyRestore(direction: 'undo' | 'redo'): HistoryOutcome {
        this.historyDirections.push(direction);
        this.snapshotGen += 1;
        this.projectionGen += 1;
        this.selection = selectionAt(this.snapshotGen, this.projectionGen,
            this.selection.anchor.offset, this.selection.focus.offset);
        return {
            ok: true,
            direction,
            status: 'restored',
            code: null,
            engineCode: '',
            detail: 'restored by the rig',
            findings: [],
            canonicalAdvanced: true,
            snapshotGeneration: this.snapshotGen,
            projectionGeneration: this.projectionGen,
            selectionStatus: 'restored',
            projectionFailed: false,
            group: null,
            entries: 1,
            truncated: false,
        } as unknown as HistoryOutcome;
    }

    recoverProjection(): boolean {
        this.recoveries += 1;
        if (!this.recoverable) {
            return false;
        }
        // A recovery keeps the snapshot and replaces the projection, so both the selection and the composition record
        // move onto the new projection generation - exactly as `session.recoverProjection` does.
        this.projectionGen += 1;
        this.selection = selectionAt(this.snapshotGen, this.projectionGen,
            this.selection.anchor.offset, this.selection.focus.offset);
        if (this.held !== null) {
            this.held = { ...this.held, projectionGeneration: this.projectionGen };
        }
        return true;
    }

    suspendEditing(): void {
        this.suspensions += 1;
    }

    authorNewId(): string | null {
        return null;
    }

    record(code: PlaygroundCode): void {
        this.codes.push(code);
    }

    private refusal(code: string): TransactionOutcome {
        return {
            ok: false,
            status: 'refused',
            canonicalAdvanced: false,
            code,
            engineCode: '',
            detail: 'refused by the rig',
            findings: [],
            commandsApplied: 0,
            mappingSteps: 0,
            snapshotGeneration: this.snapshotGen,
            projectionGeneration: this.projectionGen,
            selectionStatus: 'unchanged',
            projectionFailed: false,
        } as unknown as TransactionOutcome;
    }
}

// ------------------------------------------------------------------ event construction

function compositionStart(): CompositionEvent {
    return new CompositionEvent('compositionstart', { data: '', bubbles: true, cancelable: true });
}

function compositionUpdate(data: string): CompositionEvent {
    return new CompositionEvent('compositionupdate', { data, bubbles: true });
}

function compositionEnd(data: string): CompositionEvent {
    return new CompositionEvent('compositionend', { data, bubbles: true });
}

/**
 * One composition-related input event.
 *
 * `isComposing` is what separates the browser's progress reports from its terminal act, and Chromium and Firefox disagree
 * about whether the terminal `insertCompositionText` or `compositionend` arrives first - so both orders are exercised below
 * rather than one being assumed. jsdom does not accept `isComposing` in the `InputEvent` constructor, so it is stamped onto
 * the instance afterwards; the editing host reads the attribute exactly as a browser delivers it.
 */
function composingInput(eventType: 'beforeinput' | 'input', data: string,
    isComposing: boolean, cancelable = true): InputEvent {
    const event = new InputEvent(eventType, {
        inputType: 'insertCompositionText',
        data,
        bubbles: true,
        cancelable,
    });
    Object.defineProperty(event, 'isComposing', { value: isComposing });
    return event;
}

function keyDown(key: string): KeyboardEvent {
    return new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
}

function plainInput(inputType: string, data: string): InputEvent {
    return new InputEvent('beforeinput', { inputType, data, cancelable: true, bubbles: true });
}

let active: Rig | null = null;

function rig(): Rig {
    const created = new Rig();
    created.host.attach(document);
    active = created;
    return created;
}

afterEach(() => {
    if (active !== null) {
        active.host.dispose();
        active = null;
    }
});

// ------------------------------------------------------------------ 1 to 5. the committed composition

describe('a composition commits exactly once', () => {
    test('several updates followed by one committed insertion', () => {
        const r = rig();

        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('안'));
        document.dispatchEvent(compositionUpdate('안'));
        document.dispatchEvent(compositionUpdate('안ye'));
        document.dispatchEvent(compositionUpdate('안yeong'));

        // Nothing has reached the canonical path yet, and the session still holds its one record.
        expect(r.requests.length).toBe(0);
        expect(r.held).not.toBeNull();
        expect(r.host.countersSummary().compositionUpdates).toBe(4);

        document.dispatchEvent(composingInput('input', '안yeong', false));

        expect(r.requests.length).toBe(1);
        const request = r.requests[0];
        expect(request.origin).toBe('composition');
        expect(request.commands.length).toBe(1);
        expect(request.commands[0].kind).toBe('insertText');
        expect(committedText(request.commands[0])).toBe('안yeong');
        expect(r.codes).toContain('compositionCommitted');
        expect(r.host.countersSummary().compositionCommits).toBe(1);
        // The record is consumed, not merely emptied, and the layer never holds a selection of its own.
        expect(r.held).toBeNull();
        expect(r.host.compositionActive()).toBe(false);
        expect(r.compositionContext).toBe(false);
    });

    test('a composition replacing selected text uses replaceSelection, not insertText', () => {
        const r = rig();
        r.selection = selectionAt(3, 7, 2, 5);

        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('안'));

        expect(r.requests.length).toBe(1);
        const command = r.requests[0].commands[0];
        expect(command.kind).toBe('replaceSelection');
        expect(committedText(command)).toBe('안');
        expect(r.codes).toContain('compositionCommitted');
    });

    test('cancelling a composition changes nothing', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('안'));

        const event = keyDown('Escape');
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(r.requests.length).toBe(0);
        expect(r.host.compositionActive()).toBe(false);
        expect(r.held).toBeNull();
        expect(r.codes).toContain('compositionCancelled');
        expect(r.host.countersSummary().compositionCancellations).toBe(1);
        // The recovery policy is part of the guarantee: the composing text the browser painted is gone from the surface.
        expect(r.recoveries).toBe(1);
    });

    test('an empty cancellation over a selection does not delete it', () => {
        const r = rig();
        r.selection = selectionAt(3, 7, 1, 4);
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('안'));

        document.dispatchEvent(compositionEnd(''));

        expect(r.requests.length).toBe(0);
        expect(r.selection.collapsed).toBe(false);
        expect(r.selection.anchor.offset).toBe(1);
        expect(r.selection.focus.offset).toBe(4);
        expect(r.codes).toContain('compositionCancelled');
    });

    test('two consecutive identical composed strings both commit', () => {
        const r = rig();

        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('안'));
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('안'));

        expect(r.requests.length).toBe(2);
        expect(committedText(r.requests[0].commands[0])).toBe('안');
        expect(committedText(r.requests[1].commands[0])).toBe('안');
        expect(r.host.countersSummary().compositionCommits).toBe(2);
        expect(r.host.countersSummary().compositionEventsSuppressed).toBe(0);
    });
});

// ------------------------------------------------------------------ 6 and 7. duplicate terminals, browser ordering

describe('terminal events are idempotent across browser orderings', () => {
    test('a terminal input followed by compositionend commits once', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());

        document.dispatchEvent(composingInput('beforeinput', '안', true));
        document.dispatchEvent(composingInput('input', '안', false));
        document.dispatchEvent(compositionEnd('안'));

        expect(r.requests.length).toBe(1);
        expect(r.host.countersSummary().compositionEventsSuppressed).toBe(1);
        expect(r.codes).toContain('compositionCommitted');
    });

    test('compositionend arriving before the terminal input still commits once', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());

        document.dispatchEvent(compositionEnd('안'));
        document.dispatchEvent(composingInput('input', '안', false));

        expect(r.requests.length).toBe(1);
        expect(r.host.countersSummary().compositionEventsSuppressed).toBe(1);
    });

    /*
     * WE-M1.4-P.4.2b-R1 F-P42b-02 supersedes this case's premise, not its guarantee. It asserted that a keydown-less
     * `insertText` carrying the last committed text must still dispatch; that premise cannot hold, because the terminal
     * echo a browser emits after a commit is precisely such an event, and publishing it would duplicate the composition.
     * The guarantee is preserved in the form a browser actually produces: a genuine act begins with a keystroke, and a
     * keystroke is never a reason to suppress. The echo side is covered by the R1 case further down this file.
     */
    test('a keystroke-initiated insertion with the same text as the last commit is not suppressed', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('안'));

        document.dispatchEvent(keyDown('안'));
        document.dispatchEvent(plainInput('insertText', '안'));

        expect(r.requests.length).toBe(2);
        expect(r.requests[1].origin).toBe('intent');
        expect(r.host.countersSummary().compositionEventsSuppressed).toBe(0);
    });

    test('a composing event that arrives without compositionstart opens the session late', () => {
        const r = rig();

        document.dispatchEvent(composingInput('beforeinput', '안', true));
        expect(r.host.compositionActive()).toBe(true);
        expect(r.compositionBegins).toBe(1);

        document.dispatchEvent(compositionEnd('안'));
        expect(r.requests.length).toBe(1);
        expect(committedText(r.requests[0].commands[0])).toBe('안');
    });

    test('a terminal event with no composition behind it at all is refused', () => {
        const r = rig();

        const event = composingInput('input', '안', false);
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(r.requests.length).toBe(0);
        expect(r.codes).toContain('compositionUnsupported');
    });
});

// ------------------------------------------------------------------ 8. keys the composition owns

describe('the composition owns its own keys', () => {
    test('candidate deletion and candidate confirmation stay with the browser', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());

        for (const key of ['Backspace', 'Delete', 'Enter']) {
            const event = keyDown(key);
            document.dispatchEvent(event);
            // The browser is choosing the candidate. Nothing here intercepts it.
            expect(event.defaultPrevented).toBe(false);
        }

        expect(r.requests.length).toBe(0);
        expect(r.host.countersSummary().compositionKeysSuppressed).toBe(3);
        // The composition is still alive: none of those keys ended it.
        expect(r.host.compositionActive()).toBe(true);
    });

    test('arrow keys never reach this host, and the selection controller is already in a composition context', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());

        for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
            document.dispatchEvent(keyDown(key));
        }

        expect(r.requests.length).toBe(0);
        // The intent table assigns arrows to navigation, which the selection controller suppresses while
        // `compositionContext` is set. This host neither counts them as its own nor dispatches them.
        expect(r.host.countersSummary().compositionKeysSuppressed).toBe(0);
        expect(r.compositionContext).toBe(true);
    });

    test('Escape cancels, and the terminal event a browser sends afterwards is suppressed', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());

        const first = keyDown('Escape');
        document.dispatchEvent(first);
        const second = keyDown('Escape');
        document.dispatchEvent(second);
        document.dispatchEvent(compositionEnd('안'));

        expect(first.defaultPrevented).toBe(true);
        expect(r.requests.length).toBe(0);
        expect(r.host.countersSummary().compositionCancellations).toBe(1);
        expect(r.host.countersSummary().compositionEventsSuppressed).toBe(1);
    });

    test('ordinary typing and navigation resume the moment the composition ends', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('안'));

        expect(r.compositionContext).toBe(false);

        // A caret has to have something to delete: a collapsed caret sends Backspace to the engine's cursor to learn
        // what one grapheme is, and this rig holds no snapshot for it to read. The selection is the session's own,
        // re-qualified onto the generations the commit left behind.
        r.selection = selectionAt(r.snapshotGen, r.projectionGen, 0, 2);

        document.dispatchEvent(keyDown('Backspace'));
        // The deletion restored a caret; typing at it is the ordinary insertion path again.
        r.selection = selectionAt(r.snapshotGen, r.projectionGen, 2, 2);
        document.dispatchEvent(plainInput('insertText', 'x'));

        expect(r.requests.length).toBe(3);
        expect(r.requests[1].origin).toBe('intent');
        expect(r.requests[2].origin).toBe('intent');
        expect(r.requests[1].commands[0].kind).toBe('deleteSelection');
        expect(r.requests[2].commands[0].kind).toBe('insertText');
    });
});

// ------------------------------------------------------------------ 9 to 15. the hostile paths

describe('a composition that can no longer be trusted terminates without publishing', () => {
    test('a generation that moved underneath the composition refuses the commit', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('안'));

        // Something else advanced the canonical document while the user was still composing.
        r.snapshotGen = 4;
        r.selection = selectionAt(4, 7, 0, 0);

        document.dispatchEvent(compositionEnd('안'));

        expect(r.requests.length).toBe(0);
        expect(r.codes).toContain('compositionCommitRefused');
        expect(r.codes).toContain('compositionCancelled');
        expect(r.recoveries).toBe(1);
        expect(r.host.compositionActive()).toBe(false);
    });

    test('a composition whose caret sits outside this projection cannot start', () => {
        const r = rig();
        r.ownership = { ...r.ownership, focusOwnership: 'outside' };

        document.dispatchEvent(compositionStart());

        expect(r.held).toBeNull();
        expect(r.host.compositionActive()).toBe(false);
        expect(r.codes).toContain('compositionOwnershipLost');
    });

    test('a composition event naming a foreign control is left completely alone', () => {
        const r = rig();
        r.target = 'foreign';

        const event = compositionStart();
        document.dispatchEvent(event);

        // Not cancelled, not recorded, not reported: the browser serves it exactly as it would with no editor here.
        expect(event.defaultPrevented).toBe(false);
        expect(r.codes.length).toBe(0);
        expect(r.held).toBeNull();
        expect(r.host.compositionActive()).toBe(false);
    });

    test('a composition cannot start while another session holds the record', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        // Withdraw this host the way `detachEditing` does, then stand in for a session that still owns the slot.
        r.host.release();
        r.held = { id: 99, snapshotGeneration: r.snapshotGen, projectionGeneration: r.projectionGen };

        const other = new EditingHost(ENGINE, r);
        other.attach(document);
        document.dispatchEvent(compositionStart());

        expect(other.compositionActive()).toBe(false);
        expect(r.beginRefusals).toBe(1);
        expect(r.codes).toContain('compositionUnsupported');
        other.dispose();
    });

    test('a non-cancelable terminal event is refused without pretending to cancel it', () => {
        const r = rig();

        const event = composingInput('input', '안', false, false);
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect(r.requests.length).toBe(0);
        expect(r.codes).toContain('compositionUnsupported');
    });

    test('exhausting the retained-text allowance publishes nothing', () => {
        const r = rig();
        r.textUnits = 4;
        document.dispatchEvent(compositionStart());

        document.dispatchEvent(compositionUpdate('안yeong'));

        expect(r.requests.length).toBe(0);
        expect(r.codes).toContain('compositionBudgetExceeded');
        expect(r.host.countersSummary().compositionExhaustions).toBe(1);
        expect(r.host.compositionActive()).toBe(false);
        expect(r.recoveries).toBe(1);
    });

    test('a refused transaction leaves the selection and the projection intact', () => {
        const r = rig();
        r.selection = selectionAt(3, 7, 1, 4);
        r.transactionStatus = 'refused';
        document.dispatchEvent(compositionStart());

        document.dispatchEvent(compositionEnd('안'));

        expect(r.requests.length).toBe(1);
        expect(r.codes).toContain('compositionCommitRefused');
        expect(r.selection.collapsed).toBe(false);
        expect(r.selection.anchor.offset).toBe(1);
        expect(r.selection.focus.offset).toBe(4);
        expect(r.host.compositionActive()).toBe(false);
    });

    test('a projection that cannot be recovered suspends editing rather than committing', () => {
        // WE-M1.4-P.4.2b-R1: the commit no longer recovers the projection ahead of itself, so this case is reached the way
        // a projection this layer cannot rebuild is actually detected - the generations this composition started at are gone,
        // the composition cancels, and the recovery the cancellation needs fails. The guarantee is unchanged: editing is
        // suspended and nothing is published. Only the route to it moved.
        const r = rig();
        document.dispatchEvent(compositionStart());
        r.projectionGen += 1;
        r.selection = selectionAt(3, 8, 0, 0);
        r.recoverable = false;

        document.dispatchEvent(compositionEnd('안'));

        expect(r.requests.length).toBe(0);
        expect(r.codes).toContain('compositionCommitRefused');
        expect(r.suspensions).toBe(1);
        expect(r.host.compositionActive()).toBe(false);
    });

    test('a document replacement terminates the composition without recovering or committing', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('안'));

        r.host.withdrawComposition('the document was replaced');

        expect(r.requests.length).toBe(0);
        expect(r.held).toBeNull();
        expect(r.recoveries).toBe(0);
        expect(r.host.countersSummary().compositionCancellations).toBe(1);
    });

    test('session disposal mid-composition releases the record and commits nothing', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('안'));

        r.host.dispose();
        document.dispatchEvent(compositionEnd('안'));

        expect(r.requests.length).toBe(0);
        expect(r.held).toBeNull();
        expect(r.compositionEnds).toBe(1);
        expect(r.host.compositionActive()).toBe(false);
    });
});

// ------------------------------------------------------------------ WE-M1.4-P.4.2b-R1: the corrective findings

describe('R1 F-P42b-05: continuous composition leaves the editing host alone until the commit', () => {
    test('a committed composition performs no projection recovery of its own', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('한'));
        document.dispatchEvent(compositionEnd('한'));

        expect(r.requests.length).toBe(1);
        expect(r.host.countersSummary().compositionCommits).toBe(1);
        // The commit's own transaction is the only re-projection. A recovery ahead of it destroys the contenteditable host
        // element while the operating system's IME is already starting the next syllable, which is the measured root cause
        // of the lost initial consonants.
        expect(r.recoveries).toBe(0);
    });

    test('back-to-back Korean syllables commit separately with no caret repositioning between them', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('한'));
        document.dispatchEvent(compositionEnd('한'));

        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('글'));
        document.dispatchEvent(compositionEnd('글'));

        const counters = r.host.countersSummary();
        expect(counters.compositionStarts).toBe(2);
        expect(counters.compositionCommits).toBe(2);
        expect(counters.compositionCancellations).toBe(0);
        expect(counters.compositionRestarts).toBe(0);
        expect(r.requests.length).toBe(2);
        expect(committedText(r.requests[0].commands[0])).toBe('한');
        expect(committedText(r.requests[1].commands[0])).toBe('글');
        expect(r.recoveries).toBe(0);
    });

    test('a compositionstart arriving over an open session is counted as a restart, not silently discarded', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('한'));
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('글'));
        document.dispatchEvent(compositionEnd('글'));

        const counters = r.host.countersSummary();
        expect(counters.compositionRestarts).toBe(1);
        expect(counters.compositionCancellations).toBe(1);
        expect(counters.compositionCommits).toBe(1);
        expect(r.requests.length).toBe(1);
        expect(committedText(r.requests[0].commands[0])).toBe('글');
        expect(r.host.compositionTrace()).toContain('restart');
    });

    test('the composition trace is bounded and holds no composed text', () => {
        const r = rig();
        for (let index = 0; index < 60; index += 1) {
            document.dispatchEvent(compositionStart());
            document.dispatchEvent(compositionUpdate('한글'));
            document.dispatchEvent(compositionEnd('한글'));
        }
        const trace = r.host.compositionTrace();
        expect(trace.length).toBeLessThanOrEqual(32);
        for (const step of trace) {
            expect(step).not.toContain('한');
            expect(step.length).toBeLessThanOrEqual(16);
        }
    });
});

describe('R1 F-P42b-02: terminal-event authority, measured against real Chromium', () => {
    test('the Chromium order - composing terminal input pair, then compositionend - commits exactly once', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(composingInput('beforeinput', '한', true));
        document.dispatchEvent(composingInput('input', '한', true));
        document.dispatchEvent(compositionEnd('한'));
        // The follow-on pair a browser may deliver after the commit, at a retired node or a live one.
        document.dispatchEvent(composingInput('beforeinput', '한', false));
        document.dispatchEvent(composingInput('input', '한', false));

        const counters = r.host.countersSummary();
        expect(r.requests.length).toBe(1);
        expect(counters.compositionCommits).toBe(1);
        expect(counters.compositionEventsSuppressed).toBe(2);
    });

    test('the Firefox order - non-composing terminal input, then compositionend - commits exactly once', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('한'));
        document.dispatchEvent(composingInput('beforeinput', '한', false));
        document.dispatchEvent(composingInput('input', '한', false));
        document.dispatchEvent(compositionEnd('한'));

        const counters = r.host.countersSummary();
        expect(r.requests.length).toBe(1);
        expect(counters.compositionCommits).toBe(1);
        expect(counters.compositionEventsSuppressed).toBe(2);
    });

    test('suppression keys on composition identity and keystrokes, never on text equality', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('한'));
        // A genuinely new keystroke carrying the text the previous composition committed is a new act, and dispatches.
        document.dispatchEvent(keyDown('한'));
        document.dispatchEvent(plainInput('insertText', '한'));

        expect(r.requests.length).toBe(2);
        expect(r.host.countersSummary().duplicatesSuppressed).toBe(0);
    });

    test('a keydown-less repeat of the committed text is the terminal echo, and does not insert twice', () => {
        const r = rig();
        const before = r.host.countersSummary();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('한'));
        const afterCommit = r.host.countersSummary();
        expect(afterCommit.compositionCommits).toBe(before.compositionCommits + 1);

        // F-P42b-02: a browser that closes the composition first emits a non-composing `insertText` pair afterwards.
        // No keystroke can have produced it, so publishing it again would duplicate the composition.
        document.dispatchEvent(plainInput('insertText', '한'));
        document.dispatchEvent(plainInput('insertText', '한'));

        expect(r.requests.length).toBe(1);
        const after = r.host.countersSummary();
        expect(after.compositionCommits).toBe(afterCommit.compositionCommits);
        expect(after.compositionEventsSuppressed).toBe(before.compositionEventsSuppressed + 2);
    });

    test('a refused composition commit recovers the projection the browser wrote into', () => {
        const r = rig();
        r.selection = selectionAt(3, 7, 1, 4);
        r.transactionStatus = 'refused';
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('안'));

        // F-P42b-02: the commit did not publish, so the single rebuild has to happen here rather than being skipped.
        expect(r.recoveries).toBe(1);
        expect(r.host.countersSummary().compositionCommitRecoveries).toBe(1);
        expect(r.selection.anchor.offset).toBe(1);
        expect(r.selection.focus.offset).toBe(4);
        expect(r.host.compositionActive()).toBe(false);
    });

    test('a composition request carrying an unauthorized command kind is refused', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        const outcome = r.transact({
            commands: [{ kind: 'deleteSelection', selection: { anchor: caretAt(1), focus: caretAt(4) } }],
            gesture: 'insertText',
            selection: r.selection,
            origin: 'composition',
            compositionId: 1,
        } as TransactionRequest);

        expect(outcome.status).toBe('refused');
        expect(r.held).toBeNull();
    });
});

describe('R1 F-P42b-01: ownership of composition-related keyboard events', () => {
    test('a foreign Escape during an owned composition is neither cancelled nor acted on', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        r.target = 'foreign';
        const event = keyDown('Escape');
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect(r.host.compositionActive()).toBe(true);
        expect(r.host.countersSummary().compositionCancellations).toBe(0);
        expect(r.host.countersSummary().ownershipRefusals).toBe(1);
    });

    test('an owned Escape cancels the composition and restores the native selection', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        const event = keyDown('Escape');
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(r.host.compositionActive()).toBe(false);
        expect(r.recoveries).toBe(1);
        expect(r.restores).toBe(1);
        expect(r.host.countersSummary().compositionSelectionRestored).toBe(1);
    });

    test('a foreign control that cannot restore focus has its focus left alone', () => {
        const r = rig();
        r.restoreOk = false;
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(keyDown('Escape'));

        expect(r.restores).toBe(1);
        expect(r.host.countersSummary().compositionSelectionRestoreFailed).toBe(1);
        expect(r.host.compositionActive()).toBe(false);
    });

    test('ordinary typing and navigation resume immediately after a composition terminates', () => {
        const r = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('한'));

        document.dispatchEvent(plainInput('insertText', 'a'));
        // A selection with content in it, so the backspace has a command to build without consulting a snapshot.
        r.selection = selectionAt(r.snapshotGen, r.projectionGen, 1, 4);
        const backspace = keyDown('Backspace');
        document.dispatchEvent(backspace);

        expect(r.requests.length).toBe(3);
        expect(r.host.countersSummary().compositionKeysSuppressed).toBe(0);
    });
});

describe('R1 F-P42b-03: the reviewed allowance on every path that retains composition text', () => {
    test('a late composition start at exactly the allowance opens', () => {
        const r = rig();
        r.textUnits = 4;
        document.dispatchEvent(composingInput('beforeinput', '한글한글', true));

        expect(r.host.compositionActive()).toBe(true);
        expect(r.host.countersSummary().compositionExhaustions).toBe(0);
    });

    test('a late composition start one unit over the allowance refuses and retains nothing', () => {
        const r = rig();
        r.textUnits = 4;
        document.dispatchEvent(composingInput('beforeinput', '한글한글한', true));

        expect(r.host.compositionActive()).toBe(false);
        expect(r.held).toBeNull();
        expect(r.compositionBegins).toBe(0);
        expect(r.requests.length).toBe(0);
        expect(r.host.countersSummary().compositionExhaustions).toBe(1);
    });

    test('terminal data over the allowance is refused before the duplicate-suppression record is written', () => {
        const r = rig();
        r.textUnits = 2;
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('한글한'));

        expect(r.requests.length).toBe(0);
        expect(r.host.countersSummary().compositionExhaustions).toBe(1);
        expect(r.host.compositionActive()).toBe(false);
    });
});
