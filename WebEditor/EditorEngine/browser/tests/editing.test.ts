// @vitest-environment jsdom
// WE-M1.4-P.3 (F-P3-06): secondary-event ownership.
//
// Directive section 2 requires that, before the editing host cancels a secondary event, consumes the shared intent slot
// or initiates projection recovery, it first establishes that the event belongs to *this* editor interaction. Cancelling,
// slot consumption and recovery are all acts on this editor, so an event that belongs to another control, or to a page
// whose focus has left the editor, must be left exactly as the browser would have handled it with no editor on the page.
//
// The rig below is a stand-in `EditingContext`, which is what the session hands the host in production: the host is
// constructed by its owner and never receives a session, a snapshot or a DOM it has to query itself. Every case changes
// only what the ownership gate answers, and the evidence is the host's own counters plus the rig's dispatch and recovery
// tallies - not the shape of a document, which this layer never touches.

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
import type { Snapshot } from '../../src/snapshot/snapshot';

const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

const SNAPSHOT_ID = 'snap-1';
const BLOCK_PATH = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

function caretAt(offset: number) {
    return { container: { snapshotId: SNAPSHOT_ID, path: BLOCK_PATH }, offset, affinity: 'downstream' };
}

/**
 * A noncollapsed canonical selection.
 *
 * The offsets are deliberately a whole range: a collapsed caret would send the deletion path to the engine's cursor to
 * find out what one grapheme is, and F-P3-06 is about who the event belongs to, not about segmentation.
 */
function selectionFrom(anchorOffset: number, focusOffset: number): CanonicalSelection {
    return {
        snapshotGeneration: 3,
        projectionGeneration: 7,
        anchor: caretAt(anchorOffset),
        focus: caretAt(focusOffset),
        direction: 'forward',
        collapsed: anchorOffset === focusOffset,
    };
}

class Rig implements EditingContext {
    readonly host: EditingHost;

    /** What the ownership gate answers for the next event. Each case below changes only this and the target flag. */
    ownership: CaretOwnership;
    /** What `nodeOwnership` reports for the event target. */
    target: 'owned' | 'foreign' = 'owned';
    editing = true;
    snapshotGen = 3;
    projectionGen = 7;

    /** The requests that reached the session's single transaction path, in order. */
    readonly requests: TransactionRequest[] = [];
    readonly codes: PlaygroundCode[] = [];
    recoveries = 0;
    suspensions = 0;

    constructor() {
        this.ownership = {
            ok: true,
            selection: selectionFrom(0, 2),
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
        return this.ownership;
    }

    currentSelection(): CanonicalSelection | null {
        return this.ownership.selection;
    }

    transact(request: TransactionRequest): TransactionOutcome {
        this.requests.push(request);
        this.snapshotGen += 1;
        this.projectionGen += 1;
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

    /** WE-M1.5-C WP1: the history seam. The rig records the direction each keyboard intent asked for and answers the way
     * the session answers a successful restoration, which is what the host's slot bookkeeping is checked against. */
    readonly historyDirections: string[] = [];

    historyRestore(direction: 'undo' | 'redo'): HistoryOutcome {
        this.historyDirections.push(direction);
        this.snapshotGen += 1;
        this.projectionGen += 1;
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

    // WE-M1.4-P.4.2b: the composition seams. `holdsComposition` stands in for the session's single-slot record, so a
    // second `beginComposition` answers the way the real session answers it - false - and the rig can report how often
    // that happened.
    holdsComposition = false;
    readonly compositionIds: number[] = [];
    compositionEnds = 0;
    compositionBeginRefusals = 0;
    compositionContext = false;
    textUnits = 1024;

    beginComposition(id: number): boolean {
        if (this.holdsComposition) {
            this.compositionBeginRefusals += 1;
            return false;
        }
        this.holdsComposition = true;
        this.compositionIds.push(id);
        return true;
    }

    endComposition(): void {
        this.holdsComposition = false;
        this.compositionEnds += 1;
    }

    compositionTextUnits(): number {
        return this.textUnits;
    }

    setCompositionContext(active: boolean): void {
        this.compositionContext = active;
    }

    restoreSelection(): boolean {
        return true;
    }
}

/**
 * One `beforeinput` carrying a deletion intent.
 *
 * `deleteContentBackward` is the follow-on a handled Backspace produces, so it is the event the directive means by
 * "secondary": keydown already owned it. `insertFromPaste` is the clipboard-owned equivalent used by one case below.
 */
function beforeInput(inputType: string): InputEvent {
    return new InputEvent('beforeinput', { inputType, data: null, cancelable: true, bubbles: true });
}

function keyDown(key: string): KeyboardEvent {
    return new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
}

/**
 * One host, attached to the page for the duration of one test.
 *
 * The editing listeners sit on `document` rather than on the projection, so a host that is never released keeps answering
 * events for every test that follows it, and a case stops being a statement about one editor. `afterEach` releases it.
 */
let active: Rig | null = null;

function attached(): Rig {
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

describe('a secondary event acts on this editor only once its ownership is established (F-P3-06)', () => {
    test('an event aimed at another editable control is left to the browser', () => {
        const rig = attached();
        rig.ownership = { ...rig.ownership, targetOwnership: 'foreign' };

        const event = beforeInput('deleteContentBackward');
        document.dispatchEvent(event);

        // Nothing at all was done to this editor: no cancel, no slot consumption, no re-projection of a projection the
        // event has no business touching.
        expect(event.defaultPrevented).toBe(false);
        expect(rig.requests).toHaveLength(0);
        expect(rig.recoveries).toBe(0);
        expect(rig.codes).toEqual([]);
        expect(rig.host.outcome()).toBe(null);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            dispatched: 0,
            refused: 0,
            duplicatesSuppressed: 0,
            mutationsRecovered: 0,
            ownershipRefusals: 1,
        }));
    });

    test('an event whose target was stamped by a superseded projection is likewise left alone', () => {
        const rig = attached();
        // The node is not in the projection any more, which is the `stale` answer rather than the `foreign` one: the
        // handler must not treat "this node used to be ours" as authority to edit or re-project.
        rig.ownership = { ...rig.ownership, targetOwnership: 'stale', ok: false };

        const event = beforeInput('deleteContentBackward');
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect(rig.recoveries).toBe(0);
        expect(rig.host.countersSummary().mutationsRecovered).toBe(0);
        expect(rig.host.countersSummary().ownershipRefusals).toBe(1);
    });

    test('a delayed secondary event after focus has left the editor neither recovers the projection nor consumes the slot', () => {
        const rig = attached();

        // First, a legitimate primary intent this editor owns and dispatches: Backspace over a selection.
        document.dispatchEvent(keyDown('Backspace'));
        expect(rig.requests).toHaveLength(1);
        expect(rig.host.countersSummary().duplicatesSuppressed).toBe(0);

        // The page then moves focus elsewhere and a deletion event for the same gesture arrives late. The slot now
        // matches this gesture at the current generation pair, which is precisely the state in which an ownership-blind
        // handler would report a suppressed duplicate or re-project the document.
        rig.ownership = { ...rig.ownership, focusOwnership: 'outside' };
        const event = beforeInput('deleteContentBackward');
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect(rig.recoveries).toBe(0);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            dispatched: 1,
            duplicatesSuppressed: 0,
            mutationsRecovered: 0,
            ownershipRefusals: 1,
        }));

        // The slot is still intact, so the next genuinely editor-owned duplicate is still recognised as one.
        rig.ownership = { ...rig.ownership, focusOwnership: 'owned' };
        const followOn = beforeInput('deleteContentBackward');
        document.dispatchEvent(followOn);
        expect(followOn.defaultPrevented).toBe(true);
        expect(rig.host.countersSummary().duplicatesSuppressed).toBe(1);
        expect(rig.requests).toHaveLength(1);
    });

    test('an editor-targeted event carrying a straddling selection is cancelled and refused, never recovered', () => {
        const rig = attached();
        // Target and focus are this editor's, so the event is not somebody else's: but the browser's selection leaves
        // the projection, so no canonical position exists for it and no mutation may be authorized (directive section
        // 2.1: "do not silently snap invalid positions to unrelated valid positions").
        rig.ownership = {
            ...rig.ownership,
            ok: false,
            nativeOwnership: 'foreign',
            diagnostic: { code: 'selectionOutsideProjection', reason: 'the selection straddles the projection boundary' },
        } as unknown as CaretOwnership;

        const event = beforeInput('deleteContentBackward');
        document.dispatchEvent(event);

        // Cancelled, because letting it run would edit the projection with no canonical transaction behind it...
        expect(event.defaultPrevented).toBe(true);
        // ...but refused rather than recovered: no unexpected mutation was accepted, and no intent was authorized.
        expect(rig.recoveries).toBe(0);
        expect(rig.requests).toHaveLength(0);
        expect(rig.codes).toEqual(['selectionOutsideProjection']);
        expect(rig.host.outcome()!.code).toBe('selectionOutsideProjection');
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            dispatched: 0,
            refused: 1,
            duplicatesSuppressed: 0,
            mutationsRecovered: 0,
        }));
    });

    test('a legitimate duplicate of an accepted primary intent is still suppressed', () => {
        const rig = attached();

        document.dispatchEvent(keyDown('Backspace'));
        expect(rig.requests).toHaveLength(1);

        // The follow-on the browser fires for the very key this editor handled: ownership holds, and the slot names this
        // gesture at the current generation pair, so it is the duplicate it appears to be.
        const event = beforeInput('deleteContentBackward');
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(rig.requests).toHaveLength(1);
        expect(rig.host.countersSummary().duplicatesSuppressed).toBe(1);
        expect(rig.host.outcome()!.code).toBe('reentrant');
    });

    test('an unexpected editor-owned native mutation is recovered from the accepted snapshot', () => {
        const rig = attached();

        // Ownership fully holds and no slot record stands behind this gesture, so there is no canonical transaction
        // behind the mutation: it is cancelled and the projection is re-projected from the snapshot rather than
        // dispatched a second time or adopted (directive section 9.3).
        const event = beforeInput('deleteContentBackward');
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(rig.requests).toHaveLength(0);
        expect(rig.recoveries).toBe(1);
        expect(rig.suspensions).toBe(0);
        expect(rig.codes).toEqual(['domMutationRecovered']);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            dispatched: 0,
            mutationsRecovered: 1,
            duplicatesSuppressed: 0,
        }));
    });

    test('a late clipboard-classified event after focus leaves the editor does not touch this editor', () => {
        const rig = attached();

        // The clipboard handler owns this intent, so the editing handler treats the event as secondary and consults the
        // shared slot for it. F-P3-06 puts the ownership gate ahead of that slot: a paste event arriving at a page whose
        // focus is no longer the editor must not consume the slot or re-project this document.
        rig.ownership = { ...rig.ownership, focusOwnership: 'outside' };
        const event = beforeInput('insertFromPaste');
        document.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect(rig.recoveries).toBe(0);
        expect(rig.codes).toEqual([]);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            dispatched: 0,
            duplicatesSuppressed: 0,
            mutationsRecovered: 0,
            ownershipRefusals: 1,
        }));
    });

    test('no intent reaches the transaction path twice', () => {
        const rig = attached();

        // The whole controlled pair for one Backspace, then the whole controlled pair for one typed character: four
        // browser events, two canonical transactions, and the gestures the two dispatches carried.
        document.dispatchEvent(keyDown('Backspace'));
        document.dispatchEvent(beforeInput('deleteContentBackward'));
        document.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'x',
            cancelable: true, bubbles: true }));
        document.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'x', bubbles: true }));

        expect(rig.requests.map((request) => request.gesture)).toEqual(['backspace', 'insertText']);
        expect(rig.requests.map((request) => request.origin)).toEqual(['intent', 'intent']);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            dispatched: 2,
            duplicatesSuppressed: 2,
        }));
    });
});
