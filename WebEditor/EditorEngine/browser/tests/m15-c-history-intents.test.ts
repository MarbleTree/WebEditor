// @vitest-environment jsdom
// WE-M1.5-C WP1: the undo/redo keyboard intents at the interaction-authority layer.
//
// WE-M1.5-C changes one row of the authority table and everything that follows from it: a `Ctrl+Z`, `Ctrl+Y`,
// `Ctrl+Shift+Z` or macOS `Command` equivalent is no longer a recognized-but-refused native gesture, it is an editor-owned
// intent routed to the session's own `undo`/`redo` operations. The evidence below is the host's own counters, the single
// intent slot and the directions that reached the session seam - the same shape `browser/tests/editing.test.ts` uses,
// because the editing host is constructed by its owner and never receives a session, a snapshot or a DOM it can query
// for itself.
//
// What each case is protecting:
//
// * The gesture set the directive authorizes, including the two platform modifiers that carry the same user gesture and
//   the one place `Shift` changes which gesture a key carries.
// * The browser's own document history never runs inside the controlled editing host: the event is cancelled whichever
//   way the branch answers.
// * A history gesture outside the owning editor is left completely untouched, which is what keeps the shortcut working
//   in the rest of the page (WP1, and e2e case 12). WE-M1.5-C-R1 F-C02 adds the other half of that rule: the ownership
//   gate is established before *either* history rung may act, so an unsupported shortcut aimed at a foreign control or at
//   a second editor instance is neither cancelled nor diagnosed, and does not reach the wrong editor's history.
// * The `beforeinput`/`input` events a browser fires behind one keydown recognize themselves as duplicates rather than
//   executing the same intent twice (directive section 3, last requirement).
// * A history event with no editor-owned intent behind it is still refused, so the P.3 guarantee is relaxed for the
//   editor's own gesture and not for the browser's.
// * An active composition still owns the keyboard: a restoration cannot be dispatched into a composition.
// * A restoration the session refused is reported as refused, not as a restoration (WP3).
//
// These are synthetic events and they are regression coverage for the state machine. That the shortcuts work in a real
// browser is the Chromium suite in `e2e/playground/`, and the completion report says so.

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

function selectionAt(snapshotGeneration: number, projectionGeneration: number,
    anchorOffset: number, focusOffset: number): CanonicalSelection {
    return {
        snapshotGeneration,
        projectionGeneration,
        anchor: caretAt(anchorOffset),
        focus: caretAt(focusOffset),
        direction: 'forward',
        collapsed: anchorOffset === focusOffset,
    };
}

/**
 * A stand-in `EditingContext` whose only interesting authority is the history seam.
 *
 * `historyOk` and `historyStatus` are what let a case make the session refuse a restoration the way the real session
 * does - the ladder in `session.restore` answers before the history is consulted - so the host's reporting of a refusal
 * can be observed without a document, a history or a projection behind it.
 */
class Rig implements EditingContext {
    readonly host: EditingHost;

    /** What `nodeOwnership` reports for the event target. */
    target: 'owned' | 'foreign' = 'owned';
    /** Set when a case wants ownership answered per node rather than as a constant (F-C02, two editors on one page). */
    ownedRoot: Node | null = null;
    editing = true;
    snapshotGen = 3;
    projectionGen = 7;

    /** Whether the session's restoration is allowed to succeed, and the status it answers with when it is not. */
    historyOk = true;
    historyStatus = 'no-entry';
    /** The directions that reached the session's undo/redo operations, in order. */
    readonly historyDirections: string[] = [];
    /** The requests that reached the session's single transaction path, in order. */
    readonly requests: TransactionRequest[] = [];
    readonly codes: PlaygroundCode[] = [];
    recoveries = 0;
    suspensions = 0;

    constructor() {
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

    nodeOwnership(node: EventTarget | null): 'owned' | 'foreign' {
        if (this.ownedRoot !== null) {
            if (node === this.ownedRoot) {
                return 'owned';
            }
            return node !== null && this.ownedRoot.contains(node as Node) ? 'owned' : 'foreign';
        }
        return this.target;
    }

    establishCaret(): CaretOwnership {
        return {
            ok: true,
            selection: selectionAt(this.snapshotGen, this.projectionGen, 0, 0),
            diagnostic: null,
            nativeOwnership: 'owned',
            targetOwnership: 'owned',
            focusOwnership: 'owned',
        };
    }

    currentSelection(): CanonicalSelection | null {
        return selectionAt(this.snapshotGen, this.projectionGen, 0, 0);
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

    historyRestore(direction: 'undo' | 'redo'): HistoryOutcome {
        this.historyDirections.push(direction);
        if (!this.historyOk) {
            // A refusal advances nothing: the session kept its snapshot and its selection, which is what the host must
            // report rather than a restoration.
            return {
                ok: false,
                direction,
                status: this.historyStatus,
                code: 'historyNoEntry',
                engineCode: '',
                detail: 'refused by the rig',
                findings: [],
                canonicalAdvanced: false,
                snapshotGeneration: this.snapshotGen,
                projectionGeneration: this.projectionGen,
                selectionStatus: 'preserved',
                projectionFailed: false,
                group: null,
                entries: 0,
                truncated: false,
            } as unknown as HistoryOutcome;
        }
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

    // The composition seams, in the shape the real session answers them.
    holdsComposition = false;
    compositionBegins = 0;
    compositionEnds = 0;
    compositionContext = false;
    textUnits = 1024;

    beginComposition(id: number): boolean {
        if (this.holdsComposition) {
            return false;
        }
        this.holdsComposition = true;
        this.compositionBegins += 1;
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

function keyDown(key: string, init: { ctrl?: boolean; meta?: boolean; shift?: boolean; alt?: boolean } = {}): KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key,
        cancelable: true,
        bubbles: true,
        ctrlKey: init.ctrl === true,
        metaKey: init.meta === true,
        shiftKey: init.shift === true,
        altKey: init.alt === true,
    });
}

function historyInput(inputType: string): InputEvent {
    return new InputEvent('beforeinput', { inputType, data: null, cancelable: true, bubbles: true });
}

function confirmedInput(inputType: string): InputEvent {
    return new InputEvent('input', { inputType, data: null, bubbles: true });
}

function compositionStart(): CompositionEvent {
    return new CompositionEvent('compositionstart', { data: '', bubbles: true, cancelable: true });
}

/**
 * One host, attached to the page for the duration of one test.
 *
 * The editing listeners sit on `document`, so a host that is never released keeps answering events for every test that
 * follows it. `afterEach` releases it.
 */
let active: Rig | null = null;
/** Every host attached during one test; a second editor instance must be released as surely as the first. */
const attachedRigs: Rig[] = [];

function attached(ownedRoot: Node | null = null): Rig {
    const created = new Rig();
    created.ownedRoot = ownedRoot;
    created.host.attach(document);
    attachedRigs.push(created);
    active = created;
    return created;
}

afterEach(() => {
    for (const rig of attachedRigs) {
        rig.host.dispose();
    }
    attachedRigs.length = 0;
    active = null;
});

describe('undo and redo are editor-owned intents dispatched through the session (WE-M1.5-C WP1)', () => {
    test('Ctrl+Z inside the editing context dispatches one undo and cancels the browser gesture', () => {
        const rig = attached();

        const event = keyDown('z', { ctrl: true });
        document.dispatchEvent(event);

        expect(rig.historyDirections).toEqual(['undo']);
        // Cancelled first: the browser's own document history must never mutate the projection behind the session.
        expect(event.defaultPrevented).toBe(true);
        expect(rig.host.outcome()).toEqual({
            gesture: 'undo',
            command: '',
            owner: 'history',
            support: 'supported',
            cancelled: true,
            dispatched: true,
            transaction: null,
            code: null,
            detail: 'restored by the rig',
        });
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            dispatched: 1,
            refused: 0,
            historyIntents: 1,
            historyRefusals: 0,
            duplicatesSuppressed: 0,
            mutationsRecovered: 0,
        }));
        // No canonical mutation was authorized for the gesture: a restoration is not a transaction.
        expect(rig.requests).toHaveLength(0);
    });

    test('Ctrl+Y and Ctrl+Shift+Z are redo, and Ctrl+Shift+Z is not read as a modified undo', () => {
        const rig = attached();

        document.dispatchEvent(keyDown('y', { ctrl: true }));
        document.dispatchEvent(keyDown('Z', { ctrl: true, shift: true }));

        // Shift is the one modifier this family reads: it selects the opposite direction rather than qualifying the
        // gesture, so the second key is redo even though its `key` is the undo letter.
        expect(rig.historyDirections).toEqual(['redo', 'redo']);
        expect(rig.host.countersSummary().historyIntents).toBe(2);
    });

    test('the macOS Command equivalents carry the same directions with no platform branch', () => {
        const rig = attached();

        document.dispatchEvent(keyDown('z', { meta: true }));
        document.dispatchEvent(keyDown('Z', { meta: true, shift: true }));

        expect(rig.historyDirections).toEqual(['undo', 'redo']);
        expect(rig.host.countersSummary().historyIntents).toBe(2);
    });

    test('a bare z or y with no platform modifier stays ordinary typing', () => {
        const rig = attached();

        const event = keyDown('z');
        document.dispatchEvent(event);

        // The family is opened by the platform modifier, so typing the letter is untouched: not cancelled, not owned,
        // and the text itself still arrives through `beforeinput` as it always has.
        expect(event.defaultPrevented).toBe(false);
        expect(rig.historyDirections).toEqual([]);
        expect(rig.host.outcome()).toBe(null);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            dispatched: 0,
            refused: 0,
            historyIntents: 0,
        }));
    });

    test('an Alt combination is owned, cancelled and refused rather than dispatched', () => {
        const rig = attached();

        const event = keyDown('z', { ctrl: true, alt: true });
        document.dispatchEvent(event);

        // A recognized intent with no accepted representation is still cancelled inside the editing context and still
        // diagnosed (contract section 3.3, last row), but it never reaches the session's history.
        expect(event.defaultPrevented).toBe(true);
        expect(rig.historyDirections).toEqual([]);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            historyRefusals: 1,
            refused: 1,
            dispatched: 0,
            historyIntents: 0,
        }));
        expect(rig.host.outcome()!.code).toBe('historyUnsupported');
    });

    test('a history key aimed at another control is left completely untouched', () => {
        const rig = attached();
        rig.target = 'foreign';

        const event = keyDown('z', { ctrl: true });
        document.dispatchEvent(event);

        // Directive section 3: unrelated keyboard events outside the owning editor are not intercepted. The page's own
        // undo - a browser shortcut, another control's handler - still gets the event.
        expect(event.defaultPrevented).toBe(false);
        expect(rig.historyDirections).toEqual([]);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            ownershipRefusals: 1,
            historyIntents: 0,
            historyRefusals: 0,
            dispatched: 0,
            refused: 0,
        }));
        expect(rig.host.outcome()).toBe(null);
    });

    test('the beforeinput and input events behind one keydown do not execute the intent twice', () => {
        const rig = attached();

        document.dispatchEvent(keyDown('z', { ctrl: true }));
        expect(rig.historyDirections).toEqual(['undo']);

        // The follow-on events a browser fires for the very gesture this handler already dispatched at this generation
        // pair. Both recognize themselves against the one intent slot.
        const before = historyInput('historyUndo');
        document.dispatchEvent(before);
        const after = confirmedInput('historyUndo');
        document.dispatchEvent(after);

        expect(before.defaultPrevented).toBe(true);
        expect(rig.historyDirections).toEqual(['undo']);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            historyIntents: 1,
            dispatched: 1,
            duplicatesSuppressed: 2,
            historyRefusals: 0,
            mutationsRecovered: 0,
        }));
        expect(rig.host.outcome()!.code).toBe('reentrant');
    });

    test('a history beforeinput with no editor-owned intent behind it is still refused', () => {
        const rig = attached();

        const event = historyInput('historyRedo');
        document.dispatchEvent(event);

        // The P.3 guarantee is relaxed for the editor's own gesture and not for the browser's: with no slot record at
        // this generation, nothing is dispatched, and the event is cancelled so the document history cannot run.
        expect(event.defaultPrevented).toBe(true);
        expect(rig.historyDirections).toEqual([]);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            historyRefusals: 1,
            refused: 1,
            dispatched: 0,
            duplicatesSuppressed: 0,
            mutationsRecovered: 0,
        }));
        expect(rig.host.outcome()!.code).toBe('historyUnsupported');
        expect(rig.recoveries).toBe(0);
    });

    test('an active composition owns the keyboard, so a history key cannot reach the session', () => {
        const rig = attached();

        document.dispatchEvent(compositionStart());
        expect(rig.compositionBegins).toBe(1);
        expect(rig.host.compositionActive()).toBe(true);

        const event = keyDown('z', { ctrl: true });
        document.dispatchEvent(event);

        // Directive section 3: editing authorization and active-composition protections are preserved. The key is
        // suppressed as the composition's, not routed to a restoration that would replace the composing text.
        expect(rig.historyDirections).toEqual([]);
        expect(event.defaultPrevented).toBe(false);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            compositionKeysSuppressed: 1,
            historyIntents: 0,
            historyRefusals: 0,
            dispatched: 0,
        }));
    });

    test('a restoration the session refused is reported as refused, not as a restoration', () => {
        const rig = attached();
        rig.historyOk = false;
        rig.historyStatus = 'no-entry';

        const event = keyDown('z', { ctrl: true });
        document.dispatchEvent(event);

        // The gesture was dispatched - the session was asked - and the answer was no. The report names the answer, so
        // a no-entry cannot be presented to the product owner as a restoration (WP3).
        expect(event.defaultPrevented).toBe(true);
        expect(rig.historyDirections).toEqual(['undo']);
        expect(rig.host.outcome()).toEqual(expect.objectContaining({
            gesture: 'undo',
            dispatched: true,
            code: 'historyNoEntry',
            detail: 'refused by the rig',
        }));
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            historyIntents: 1,
            dispatched: 1,
            refused: 1,
        }));
    });

    test('a history gesture while editing is locked is left to the browser', () => {
        const rig = attached();
        rig.editing = false;

        const event = keyDown('z', { ctrl: true });
        document.dispatchEvent(event);

        // The authorization gate sits ahead of the intent table's history row, exactly as it does for every other
        // editing-owned key: a locked session does not cancel or act on the key.
        expect(event.defaultPrevented).toBe(false);
        expect(rig.historyDirections).toEqual([]);
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            events: 0,
            historyIntents: 0,
            dispatched: 0,
            refused: 0,
        }));
    });
});

// ---------------------------------------------------------------------------
// WE-M1.5-C-R1 F-C02: history shortcut event ownership
//
// Before the correction, the recognized-but-unsupported branch of the history family cancelled and diagnosed an event
// without ever asking whether this editor owned its target, while the supported branch asked inside `runHistoryIntent`.
// The two branches therefore disagreed about who they were allowed to act on, and a shortcut aimed at another control or
// another editor instance could be cancelled and reported by an editor that does not own it. These cases pin the single
// gate above both rungs, and they keep the owned behaviour - cancel and diagnose - exactly as WP1 established it.
//
// Verification items: V-CR1-07…V-CR1-10.
// ---------------------------------------------------------------------------

describe('history shortcut event ownership (WE-M1.5-C-R1 F-C02)', () => {
    /** A control on the page that no editor owns, as a real node rather than a flag. */
    function foreignControl(): HTMLElement {
        const input = document.createElement('input');
        document.body.appendChild(input);
        return input;
    }

    test('an unsupported history shortcut aimed at a foreign control is left untouched', () => {
        const root = document.createElement('div');
        document.body.appendChild(root);
        const rig = attached(root);
        const foreign = foreignControl();

        // Alt+Ctrl+Z is the recognized-but-unsupported member of the family, and its target belongs to no editor.
        const event = keyDown('z', { ctrl: true, alt: true });
        foreign.dispatchEvent(event);

        // Neither rung may act: the event is not cancelled, no history-intent refusal is produced, and nothing reaches
        // this editor's history or its diagnostics.
        expect(event.defaultPrevented).toBe(false);
        expect(rig.historyDirections).toEqual([]);
        expect(rig.codes).not.toContain('historyUnsupported');
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            ownershipRefusals: 1,
            historyRefusals: 0,
            refused: 0,
            dispatched: 0,
            historyIntents: 0,
        }));
        expect(rig.host.outcome()).toBe(null);
    });

    test('an unsupported history shortcut inside the owning editor is still cancelled and diagnosed', () => {
        const root = document.createElement('div');
        document.body.appendChild(root);
        const rig = attached(root);

        const event = keyDown('z', { ctrl: true, alt: true });
        root.dispatchEvent(event);

        // The correction moved the gate, not the verdict: an owned shortcut with no accepted representation is still
        // cancelled inside the editing context and still diagnosed, exactly as WP1 established.
        expect(event.defaultPrevented).toBe(true);
        expect(rig.historyDirections).toEqual([]);
        expect(rig.codes).toContain('historyUnsupported');
        expect(rig.host.countersSummary()).toEqual(expect.objectContaining({
            ownershipRefusals: 0,
            historyRefusals: 1,
            refused: 1,
            dispatched: 0,
            historyIntents: 0,
        }));
        expect(rig.host.outcome()!.code).toBe('historyUnsupported');
    });

    test('a supported shortcut aimed at another editor instance reaches only the editor that owns it', () => {
        const rootA = document.createElement('div');
        const rootB = document.createElement('div');
        document.body.appendChild(rootA);
        document.body.appendChild(rootB);
        const first = attached(rootA);
        const second = attached(rootB);

        // Both hosts listen on `document`, so both see this key; only the second one owns the node it was dispatched on.
        const event = keyDown('z', { ctrl: true });
        rootB.dispatchEvent(event);

        // The owning editor restores and cancels, as WP1 requires.
        expect(second.historyDirections).toEqual(['undo']);
        expect(event.defaultPrevented).toBe(true);
        expect(second.host.countersSummary()).toEqual(expect.objectContaining({
            historyIntents: 1,
            dispatched: 1,
            ownershipRefusals: 0,
        }));

        // The other editor is not permitted to have touched anything: no restoration, no refusal, no intent slot.
        expect(first.historyDirections).toEqual([]);
        expect(first.codes).toEqual([]);
        expect(first.host.countersSummary()).toEqual(expect.objectContaining({
            ownershipRefusals: 1,
            historyIntents: 0,
            historyRefusals: 0,
            dispatched: 0,
            refused: 0,
        }));
        expect(first.host.outcome()).toBe(null);
    });

    test('an unsupported shortcut aimed at another editor instance is diagnosed only by the owning editor', () => {
        const rootA = document.createElement('div');
        const rootB = document.createElement('div');
        document.body.appendChild(rootA);
        document.body.appendChild(rootB);
        const first = attached(rootA);
        const second = attached(rootB);

        const event = keyDown('z', { ctrl: true, alt: true });
        rootB.dispatchEvent(event);

        // The owning editor gives the WP1 answer: cancelled and diagnosed.
        expect(event.defaultPrevented).toBe(true);
        expect(second.host.countersSummary()).toEqual(expect.objectContaining({
            historyRefusals: 1,
            refused: 1,
            ownershipRefusals: 0,
        }));
        expect(second.host.outcome()!.code).toBe('historyUnsupported');

        // The non-owning editor produced no second diagnosis of the same keystroke and published no verdict of its own.
        expect(first.host.countersSummary()).toEqual(expect.objectContaining({
            ownershipRefusals: 1,
            historyRefusals: 0,
            refused: 0,
            dispatched: 0,
        }));
        expect(first.codes).toEqual([]);
        expect(first.host.outcome()).toBe(null);
        expect(first.historyDirections).toEqual([]);
        expect(second.historyDirections).toEqual([]);
    });
});
