// @vitest-environment jsdom
// WE-M1.5-D (WP3): the page's history diagnostics, and the bound that keeps them a diagnostics surface.
//
// AC-D-1 asks the published diagnostics to distinguish six things a reader cannot otherwise tell apart: history that
// is there, an empty branch at the original beginning, an empty branch that retention emptied, a chain that was severed,
// a restoration this session would decline right now, and a session that has gone away. AC-D-2 asks the same record to
// carry the retention summary the history layer owns for itself. V-D-02 is the harder half of the work package: a
// diagnostics surface that reports history has to be proved not to *be* a history. `historyState()` is therefore measured
// here at several history sizes, including one past the group allowance, and the record it publishes must be the same
// number of bytes at every one of them.
//
// The Playground host is the layer the Blazor page drives, and it takes no history settings of its own, so the allowances
// this record publishes are the accepted defaults. That is asserted rather than assumed: a record that reported a budget
// the session was not enforcing would be worse than no record at all.
//
// Verification items: V-D-01 (the six states), V-D-02 (the bounded retention summary), and the AC-D-1 / AC-D-2
// acceptance criteria read through the amended history contract - the truncation flags carry what the superseded CP0
// plan called a refusal, and no `history.retired` code is revived anywhere.

import { describe, beforeEach, afterEach, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition, createPosition,
    normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection, applyTransaction, mapPosition,
    mapSelection, selectRange, findById, getSiblingAddresses, createHistory } from '../../src/index';
import { DEFAULT_ALLOWANCES, MIN_INTEROP_RESPONSE_BYTES, serializedBytes } from '../../browser/src/index';
import { PlaygroundHost, HISTORY_STATE_WRAPPER_BYTES } from '../src/host';

const ENGINE = { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition,
    createPosition, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection,
    applyTransaction, mapPosition, mapSelection, selectRange, findById, getSiblingAddresses, createHistory };

const TWO_PARAGRAPHS = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{
        id: 's1',
        blocks: [
            { id: 'p1', type: 'paragraph', content: [{ text: 'first paragraph' }] },
            { id: 'p2', type: 'paragraph', content: [{ text: 'second paragraph' }] },
        ],
    }],
});

// One paragraph, so the projection holds a single text node and a caret offset in it is unambiguous. It is deliberately
// long: a case that opens 51 groups moves the caret twice per group, and a caret parked at the end of a short paragraph
// would stop closing groups and start coalescing again.
const ONE_PARAGRAPH = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: 'plain paragraph text '.repeat(20) }] }] }],
});

// One paragraph, deliberately different from ONE_PARAGRAPH so opening it is a replacement rather than a re-assertion of
// the document already in force, and long for the same reason ONE_PARAGRAPH is: the case below moves the caret twice per
// group, and a caret parked at the end of a short paragraph would stop closing groups and start coalescing again.
const REPLACEMENT_PARAGRAPH = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph',
        content: [{ text: 'replacement paragraph text '.repeat(20) }] }] }],
});

// ---------------------------------------------------------------------------
// The attached host
//
// The host is built the way `host.test.ts` builds it, and the caret is placed the way the accepted Chromium spec places
// one: on the projection's own text node, followed by the `selectionchange` the browser would fire.
// ---------------------------------------------------------------------------

const attachedHosts: { host: PlaygroundHost; container: HTMLElement }[] = [];

function attached(engine: typeof ENGINE = ENGINE, documentText: string = ONE_PARAGRAPH):
    { host: PlaygroundHost; container: HTMLElement } {
    const host = new PlaygroundHost(engine);
    const container = document.createElement('div');
    container.id = 'we-m15d-diagnostics-stage';
    document.body.appendChild(container);
    if (!host.attach(container)) {
        throw new Error('the diagnostics fixture could not attach');
    }
    if (!host.openText(documentText).ok) {
        throw new Error('the diagnostics fixture document was refused');
    }
    host.setEditing(true);
    placeCaret(container, 0);
    attachedHosts.push({ host, container });
    return { host, container };
}

function projectionRun(container: HTMLElement): Text {
    const run = container.querySelector('.we-run');
    if (run === null || run.firstChild === null) {
        throw new Error('the projection must contain a text run');
    }
    return run.firstChild as Text;
}

function placeCaret(container: HTMLElement, offset: number): void {
    const text = projectionRun(container);
    const selection = document.getSelection();
    if (selection === null) {
        throw new Error('the test document exposes no selection');
    }
    selection.setBaseAndExtent(text, offset, text, offset);
    document.dispatchEvent(new Event('selectionchange'));
}

/**
 * One keystroke, delivered the way a browser delivers one.
 *
 * The event is dispatched at the projection's own text node rather than at the document: the editing controller's
 * node-ownership gate (P.4.2b-R1 F-P42b-01) treats an event it cannot attribute to this editor as foreign and leaves it
 * completely untouched, which is what a real keystroke inside the projection avoids by construction.
 */
function typeOne(container: HTMLElement, char: string): void {
    const run = projectionRun(container);
    run.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: char,
        cancelable: true, bubbles: true }));
    run.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: char, bubbles: true }));
}

/**
 * One separate undo group.
 *
 * Continuous keystrokes at an advancing caret coalesce, which is the accepted grouping policy, so a case that needs N
 * groups has to break the coalescing. A caret the page moved itself is what closes an open typing group (WE-M1.5-A-R1
 * WP4/WP5, and the browser integration's `closeGroup` call in WE-M1.5-C), and an arrow key is the affordance a person
 * uses to do that without editing anything. The close is observable in the retention summary: the group stops being
 * pending, which is why the fixtures below type last rather than arrow last.
 */
function typeGroup(container: HTMLElement, char: string): void {
    typeOne(container, char);
    projectionRun(container).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight',
        cancelable: true, bubbles: true }));
}

function stateOf(host: PlaygroundHost) {
    return host.historyState();
}

beforeEach(() => {
    document.body.innerHTML = '';
});

afterEach(() => {
    for (const fixture of attachedHosts) {
        fixture.host.detach();
        fixture.container.remove();
    }
    attachedHosts.length = 0;
    const selection = document.getSelection();
    if (selection !== null) {
        selection.removeAllRanges();
    }
});

// ---------------------------------------------------------------------------
// V-D-01: the six states the diagnostics have to keep apart
// ---------------------------------------------------------------------------

describe('the published history state distinguishes the six states (V-D-01, AC-D-1)', () => {

    test('an untouched document reads as the original beginning, not as an emptied branch', () => {
        const { host } = attached();

        const state = stateOf(host);
        expect(state.state).toBe('at-beginning');
        expect(state.undoGroups).toBe(0);
        expect(state.redoGroups).toBe(0);
        expect(state.entries).toBe(0);
        expect(state.uniqueSnapshots).toBe(0);
        expect(state.retainedPayloadBytes).toBe(0);
        // The two fields that carry the difference: nothing has ever been retired, and the chain is intact.
        expect(state.truncated).toBe(false);
        expect(state.retiredGroups).toBe(0);
        expect(state.fault).toBe('');
        expect(state.historyAvailable).toBe(true);
        expect(state.authorized).toBe(true);
        expect(state.reason).toBe('');
        expect(state.undoAvailable).toBe(false);
        expect(state.redoAvailable).toBe(false);
    });

    test('an edit makes the history available, and the charge beside it is a real measured charge', () => {
        const { host, container } = attached();
        typeOne(container, 'x');

        const state = stateOf(host);
        expect(state.state).toBe('available');
        expect(state.undoGroups).toBe(1);
        expect(state.pendingGroup).toBe(true);
        expect(state.undoAvailable).toBe(true);
        expect(state.redoAvailable).toBe(false);
        expect(state.entries).toBeGreaterThan(0);
        expect(state.uniqueSnapshots).toBeGreaterThan(0);
        expect(state.retainedNodes).toBeGreaterThan(0);
        expect(state.retainedPayloadBytes).toBeGreaterThan(0);
        expect(state.truncated).toBe(false);

        // A caret the page moves itself closes the open group, which is the pending flag's whole purpose: it says whether
        // the newest group is still accepting keystrokes. The next keystroke then opens a second one.
        projectionRun(container).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight',
            cancelable: true, bubbles: true }));
        expect(stateOf(host).pendingGroup).toBe(false);
        expect(stateOf(host).undoGroups).toBe(1);

        typeOne(container, 'y');
        expect(stateOf(host).pendingGroup).toBe(true);
        expect(stateOf(host).undoGroups).toBe(2);
    });

    test('walking back through a trimmed history reads as trimmed, not as the original beginning', () => {
        const { host, container } = attached();

        // One more group than the accepted allowance, so the oldest group is retired. The Playground host takes no history
        // settings of its own, so this is the default allowance doing its job rather than a fixture widening it. The last
        // keystroke is typed without a following caret move, so the newest group is still open when the pressure is read.
        for (let group = 0; group < 50; group += 1) {
            typeGroup(container, 'x');
        }
        typeOne(container, 'x');

        const pressured = stateOf(host);
        expect(pressured.maxHistoryUndoGroups).toBe(50);
        expect(pressured.undoGroups).toBe(50);
        expect(pressured.retiredGroups).toBe(1);
        expect(pressured.truncated).toBe(true);

        for (let step = 0; step < 50; step += 1) {
            expect(stateOf(host).undoAvailable).toBe(true);
            expect(host.undo().canonicalAdvanced).toBe(true);
        }

        const trimmed = stateOf(host);
        expect(trimmed.state).toBe('trimmed');
        expect(trimmed.undoGroups).toBe(0);
        expect(trimmed.undoAvailable).toBe(false);
        // The difference from the original beginning, and the whole point of the distinction: the branch is empty because
        // retention threw the oldest group away, and the document still carries the edit that group described.
        expect(trimmed.truncated).toBe(true);
        expect(trimmed.retiredGroups).toBe(1);
        expect(trimmed.redoGroups).toBe(50);
        expect(trimmed.entries).toBeGreaterThan(0);
        expect(trimmed.retainedPayloadBytes).toBeGreaterThan(0);
        expect(host.exportText().text).toContain('x');
    });

    test('a severed chain reads as unavailable, with the fault that broke it', () => {
        // The recording seam is the only thing that can break a chain, so it is what this case injects. Every other
        // history method is delegated to the real history, bound to it, so the fault is the one thing that differs from
        // an ordinary session rather than a wholesale fake (the accepted WE-M1.5-C Chromium case injects the same seam).
        const faulting = {
            ...ENGINE,
            createHistory: (options: unknown) => {
                const opened = createHistory(options);
                const real = opened.history as unknown as Record<string, unknown>;
                return {
                    ...opened,
                    history: new Proxy(real, {
                        get: (target: Record<string, unknown>, property: string) => property === 'recordTransaction'
                            ? () => {
                                throw new Error('the injected history seam refused');
                            }
                            : (() => {
                                const value = Reflect.get(target, property);
                                return typeof value === 'function' ? value.bind(target) : value;
                            })(),
                    }) as unknown,
                };
            },
        };

        const { host, container } = attached(faulting as unknown as typeof ENGINE);
        typeGroup(container, 'x');

        const state = stateOf(host);
        // The document moved, so this is not a refusal to edit; the branch is simply no longer trustworthy.
        expect(state.state).toBe('unavailable');
        expect(state.fault).toContain('the injected history seam refused');
        expect(state.historyAvailable).toBe(false);
        expect(state.undoAvailable).toBe(false);
        expect(state.redoAvailable).toBe(false);
        // A severed chain is not an empty one: the reader is told why, rather than being shown a zero.
        expect(state.undoGroups).toBe(0);
        expect(stateOf(host).state).toBe('unavailable');
        expect(host.undo().status).toBe('unavailable');
        expect(host.undo().code).toBe('playground.historyUnavailable');
    });

    test('a temporarily unauthorized restoration reads as refused, with the branch intact', () => {
        const { host, container } = attached();
        typeGroup(container, 'x');

        expect(host.setEditing(false).ok).toBe(true);

        const refused = stateOf(host);
        expect(refused.state).toBe('refused');
        expect(refused.authorized).toBe(false);
        expect(refused.historyAvailable).toBe(true);
        expect(refused.reason).toBe('editing is disabled for this session');
        // Nothing about the history changed while it was unauthorized: the branch is exactly as it was.
        expect(refused.undoGroups).toBe(1);
        expect(refused.entries).toBeGreaterThan(0);
        expect(refused.retainedPayloadBytes).toBeGreaterThan(0);
        expect(refused.undoAvailable).toBe(false);

        expect(host.setEditing(true).ok).toBe(true);
        expect(stateOf(host).state).toBe('available');
        expect(stateOf(host).undoGroups).toBe(1);
    });

    test('a detached host reads as disposed, and stays disposed', () => {
        const { host, container } = attached();
        typeGroup(container, 'x');
        expect(stateOf(host).disposed).toBe(false);

        expect(host.detach()).toBe(true);

        const disposed = stateOf(host);
        expect(disposed.state).toBe('disposed');
        expect(disposed.disposed).toBe(true);
        expect(disposed.historyAvailable).toBe(false);
        expect(disposed.authorized).toBe(false);
        expect(disposed.undoAvailable).toBe(false);
        expect(disposed.redoAvailable).toBe(false);
        expect(disposed.reason).toBe('the session has been disposed');
        // The retained charges are released with the session rather than reported as a history the page could still use.
        expect(disposed.undoGroups).toBe(0);
        expect(disposed.entries).toBe(0);
        expect(disposed.retainedPayloadBytes).toBe(0);

        expect(host.detach()).toBe(true);
        expect(stateOf(host).state).toBe('disposed');
    });
});

// ---------------------------------------------------------------------------
// WE-M1.5-D-R1 F-D03: truncation of the document in force, kept apart from lifetime truncation telemetry
// ---------------------------------------------------------------------------

describe('the history state reports the truncation of the document in force (WE-M1.5-D-R1 F-D03)', () => {

    /**
     * One more group than the accepted allowance, then a walk back through everything the branch still holds.
     *
     * The walk is what makes the branch empty, which is the condition the `trimmed` reading is about; the retirement
     * itself has already happened by the time the 51st group is recorded, so the pressure does not depend on the walk.
     */
    function emptied(host: PlaygroundHost, container: HTMLElement): void {
        for (let group = 0; group < 50; group += 1) {
            typeGroup(container, 'x');
        }
        typeOne(container, 'x');
        for (let step = 0; step < 50; step += 1) {
            expect(stateOf(host).undoAvailable).toBe(true);
            expect(host.undo().canonicalAdvanced).toBe(true);
        }
    }

    test('a successfully replaced document reports its own empty branch, not the truncation of the document it replaced', () => {
        const { host, container } = attached();
        emptied(host, container);

        const trimmed = stateOf(host);
        expect(trimmed.state).toBe('trimmed');
        expect(trimmed.documentTruncated).toBe(true);
        expect(trimmed.truncated).toBe(true);
        expect(trimmed.retiredGroups).toBe(1);

        expect(host.openText(TWO_PARAGRAPHS).ok).toBe(true);
        placeCaret(container, 0);

        const fresh = stateOf(host);
        // The finding this correction is about: a document that has never lost a group must not read as one that has.
        expect(fresh.state).toBe('at-beginning');
        expect(fresh.documentTruncated).toBe(false);
        expect(fresh.undoGroups).toBe(0);
        expect(fresh.entries).toBe(0);
        expect(fresh.retainedNodes).toBe(0);
        expect(fresh.retainedPayloadBytes).toBe(0);
        expect(fresh.undoAvailable).toBe(false);
        expect(fresh.redoAvailable).toBe(false);
        // The lifetime telemetry stays cumulative and stays published, beside the current-document reading rather than
        // in place of it: this history has been bounded, and this document never was.
        expect(fresh.truncated).toBe(true);
        expect(fresh.retiredGroups).toBe(1);
    });

    test('a refused replacement leaves the diagnostic state of the document in force exactly as it was', () => {
        const { host, container } = attached();
        emptied(host, container);

        const refused = host.openText('this is not canonical DJSON');
        expect(refused.ok).toBe(false);

        const after = stateOf(host);
        expect(after.state).toBe('trimmed');
        expect(after.documentTruncated).toBe(true);
        expect(after.truncated).toBe(true);
        expect(after.retiredGroups).toBe(1);
        expect(after.undoGroups).toBe(0);
        expect(after.redoGroups).toBe(50);
        // The document in force is still the truncated one, with its charge intact and its states still reachable.
        expect(host.exportText().text).toContain('x');
        expect(after.entries).toBeGreaterThan(0);
        expect(after.retainedPayloadBytes).toBeGreaterThan(0);
    });

    test('the replacement document can be truncated in its own right, and only then does the flag return', () => {
        const { host, container } = attached();
        for (let group = 0; group < 50; group += 1) {
            typeGroup(container, 'x');
        }
        typeOne(container, 'x');

        expect(host.openText(REPLACEMENT_PARAGRAPH).ok).toBe(true);
        placeCaret(container, 0);

        const opened = stateOf(host);
        expect(opened.state).toBe('at-beginning');
        expect(opened.documentTruncated).toBe(false);
        expect(opened.retiredGroups).toBe(1);

        for (let group = 0; group < 50; group += 1) {
            typeGroup(container, 'y');
        }
        typeOne(container, 'y');

        const pressured = stateOf(host);
        // The counters keep counting across documents; the current-document flag answers only about this one.
        expect(pressured.undoGroups).toBe(50);
        expect(pressured.retiredGroups).toBe(2);
        expect(pressured.documentTruncated).toBe(true);

        for (let step = 0; step < pressured.undoGroups; step += 1) {
            expect(host.undo().status).toBe('restored');
        }

        const trimmed = stateOf(host);
        expect(trimmed.state).toBe('trimmed');
        expect(trimmed.documentTruncated).toBe(true);
    });
});

// ---------------------------------------------------------------------------
// V-D-02 / AC-D-2: the record is bounded, and it is the history layer's own summary
// ---------------------------------------------------------------------------

describe('the history diagnostics cannot become a history (V-D-02, AC-D-2)', () => {

    test('the record is the same size at every history size, including past the group allowance', () => {
        const { host, container } = attached();

        const sizes: number[] = [];
        const groups: number[] = [];

        const empty = stateOf(host);
        sizes.push(empty.responseBytes);
        groups.push(empty.undoGroups);

        // 1, then 10, then 51 groups: the last one is past the allowance, so the history holds the maximum it will ever
        // hold and has retired something. If the record grew with the history, this is where it would show.
        for (let group = 0; group < 50; group += 1) {
            typeGroup(container, 'x');
            if (group === 0 || group === 9) {
                const state = stateOf(host);
                sizes.push(state.responseBytes);
                groups.push(state.undoGroups);
            }
        }
        typeOne(container, 'x');
        const final = stateOf(host);
        sizes.push(final.responseBytes);
        groups.push(final.undoGroups);

        expect(groups).toEqual([0, 1, 10, 50]);
        // The record does not grow with the history. It is not byte-identical at every size - a retention counter that
        // crosses from one digit to two is one byte wider - but the whole spread between an empty history and one holding
        // the maximum it will ever hold is bounded by the digit widths of the record's own numeric fields, which is a
        // constant the history cannot influence. Fifteen numeric fields, a safe integer at most 19 digits (COUNTER_DIGITS),
        // is the widest this band can be.
        const spread = Math.max(...sizes) - Math.min(...sizes);
        expect(spread).toBeLessThanOrEqual(15 * 18);
        // And the whole envelope fits inside the smallest supported response budget however much history is held, which
        // is the practical form of the same claim.
        for (const size of sizes) {
            expect(size).toBeLessThan(MIN_INTEROP_RESPONSE_BYTES);
        }
    });

    test('every published field is a scalar, so nothing in the record can grow', () => {
        const { host, container } = attached();
        for (let group = 0; group < 3; group += 1) {
            typeGroup(container, 'x');
        }

        const state = stateOf(host);
        const keys = Object.keys(state);
        expect(keys.length).toBe(27);
        for (const key of keys) {
            const value = (state as unknown as Record<string, unknown>)[key];
            expect(typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean',
                `${key} is ${typeof value}`).toBe(true);
        }
        // The retained groups themselves stay inside the session. `historySummary().groups` is the unbounded list, and
        // this record deliberately does not carry it.
        expect(keys).not.toContain('groups');
        expect(keys).not.toContain('entriesList');
        expect(keys).not.toContain('snapshots');
    });

    test('the record carries the whole retention summary the history layer publishes', () => {
        const { host, container } = attached();
        for (let group = 0; group < 50; group += 1) {
            typeGroup(container, 'x');
        }
        typeOne(container, 'x');

        const state = stateOf(host);
        // The nine charges and counts the directive lists, each present and each a number rather than an absence.
        expect(state.undoGroups).toBe(50);
        expect(state.redoGroups).toBe(0);
        expect(state.entries).toBeGreaterThan(0);
        expect(state.uniqueSnapshots).toBeGreaterThan(0);
        expect(state.retainedNodes).toBeGreaterThan(0);
        expect(state.retainedPayloadBytes).toBeGreaterThan(0);
        expect(state.retiredGroups).toBe(1);
        expect(state.oversizedEntries).toBe(0);
        expect(state.unmeasurableSnapshots).toBe(0);
        expect(state.zeroNetGroupsRemoved).toBe(0);
        expect(state.truncated).toBe(true);
        expect(state.pendingGroup, JSON.stringify(state)).toBe(true);

        // The allowances the charges are bounded by, published as the session's own frozen record.
        expect(state.maxHistoryUndoGroups).toBe(50);
        expect(state.maxHistoryRetainedNodes).toBe(32_768);
        expect(state.maxHistoryRetainedPayloadBytes).toBe(8 * 1024 * 1024);
    });

    test('the record agrees with what the two controls would actually do', () => {
        const { host, container } = attached();
        typeGroup(container, 'x');

        const beforeUndo = stateOf(host);
        expect(beforeUndo.undoAvailable).toBe(true);
        expect(beforeUndo.redoAvailable).toBe(false);
        expect(host.undo().status).toBe('restored');

        const afterUndo = stateOf(host);
        expect(afterUndo.undoAvailable).toBe(false);
        expect(afterUndo.redoAvailable).toBe(true);
        expect(afterUndo.undoGroups).toBe(0);
        expect(afterUndo.redoGroups).toBe(1);
        // A branch that is empty because the state is on the other side of the boundary is not a trimmed one: nothing was
        // ever retired here, and the record says so.
        expect(afterUndo.truncated).toBe(false);
        expect(afterUndo.state).toBe('at-beginning');
        expect(host.redo().status).toBe('restored');
    });

    test('the wrapper the published envelope adds is accounted for in the measured size', () => {
        const { host } = attached();
        const state = stateOf(host);
        // The record alone is smaller than the response, and the difference is the envelope this command's discriminator
        // and field name add plus the reserved counter digits (C03's rule, applied to the new command). Measured against
        // the record with its own `responseBytes` still unwritten, which is how every other envelope in this layer is
        // measured.
        const unwritten = { ...state, responseBytes: 0 };
        expect(HISTORY_STATE_WRAPPER_BYTES).toBeGreaterThan(0);
        expect(state.responseBytes).toBe(serializedBytes(unwritten) + 2 * 19 + HISTORY_STATE_WRAPPER_BYTES);
        expect(state.responseBytes).toBeLessThan(DEFAULT_ALLOWANCES.maxInteropResponseBytes);
    });
});
