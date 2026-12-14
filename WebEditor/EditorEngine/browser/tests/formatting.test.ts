// WE-M1.4-P.3 (F-P3-07): the transient command target's release obligations (contract §22.6).
//
// Contract §22.6 requires the command target to be revalidated immediately before dispatch and released after
// completion, cancellation, unrelated document replacement or disposal. A refusal is a cancellation, so the target
// has to go with it: releasing it only on the dispatch path would leave a retained target alive after a refused
// command, where a later command at the same generation pair could act on a selection the user no longer means.
//
// The layer is driven through its own context seam rather than through a live page. What is under test here is
// *ownership* - which selection a command acts on, and when a retained target stops being usable - and none of it
// depends on DOM resolution, which the bridge and selection suites already cover.

import { describe, test, expect } from 'vitest';
import { FormattingController, FORMAT_ACTION } from '../src/formatting';
import type { FormattingContext } from '../src/formatting';
import type { CanonicalSelection } from '../src/selection';

/** A snapshot-qualified address for a text run in paragraph `p1`. */
function addressOf(snapshotId: string, index: number) {
    return { snapshotId, path: [{ container: 'p1', index }] };
}

/** A logical position inside that run, with the affinity the caller would supply. */
function positionOf(snapshotId: string, index: number, offset: number) {
    return { container: addressOf(snapshotId, index), offset, affinity: 'none' };
}

/** A canonical selection over one run, collapsed when both endpoints carry the same offset. */
function selectionOf(anchorOffset: number, focusOffset: number): CanonicalSelection {
    return {
        snapshotGeneration: 1,
        projectionGeneration: 1,
        anchor: positionOf('snap-1', 0, anchorOffset),
        focus: positionOf('snap-1', 0, focusOffset),
        direction: anchorOffset === focusOffset ? 'collapsed' : 'forward',
        collapsed: anchorOffset === focusOffset,
    };
}

/**
 * A context whose snapshot read is unavailable, so every formatting request is refused before anything is dispatched.
 *
 * `transact` throws rather than answering: a test that reaches it has failed the property it is checking, which is
 * the point of the seam.
 */
function contextWith(generations: { snapshot: number; projection: number }): {
    readonly context: FormattingContext;
    readonly records: { code: string; detail: string }[];
    readonly advance: () => void;
} {
    const records: { code: string; detail: string }[] = [];
    const current = { snapshot: generations.snapshot, projection: generations.projection };
    const context: FormattingContext = {
        snapshot: () => null,
        snapshotGeneration: () => current.snapshot,
        projectionGeneration: () => current.projection,
        maxProjectedNodes: () => 256,
        currentSelection: () => selectionOf(0, 3),
        selectRange: () => null,
        transact: () => {
            throw new Error('a refused formatting command must not reach the dispatcher');
        },
        record: (code, detail) => {
            records.push({ code, detail });
        },
    };
    return {
        context,
        records,
        advance: () => {
            current.snapshot += 1;
            current.projection += 1;
        },
    };
}

describe('command target release on cancellation (F-P3-07)', () => {
    test('a refused formatting command releases the retained target', () => {
        const fixture = contextWith({ snapshot: 1, projection: 1 });
        const formatting = new FormattingController(fixture.context);

        expect(formatting.captureTarget()).toBe(true);
        expect(formatting.currentTarget()).not.toBe(null);

        // The snapshot read is unavailable, so this request is refused before any command is built or dispatched.
        const outcome = formatting.format('bold', null);
        expect(outcome.ok).toBe(false);
        expect(outcome.action).toBe('');
        expect(outcome.transaction).toBe(null);

        // Contract §22.6: the target is released by the cancellation, and it is released rather than rejected - the
        // generations still match, so the rejection counter must not be the mechanism that clears it.
        expect(formatting.currentTarget()).toBe(null);
        const counters = formatting.countersSummary();
        expect(counters.targetCaptures).toBe(1);
        expect(counters.targetRejections).toBe(0);
        expect(counters.dispatches).toBe(0);
        expect(counters.refusals).toBe(1);
    });

    test('a target qualified by a superseded generation is rejected rather than dispatched', () => {
        const fixture = contextWith({ snapshot: 1, projection: 1 });
        const formatting = new FormattingController(fixture.context);
        expect(formatting.captureTarget()).toBe(true);

        // A document replacement between capture and dispatch is what directive §7.2 makes the target unusable.
        fixture.advance();

        const outcome = formatting.format('bold', null);
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('selectionStale');
        expect(formatting.countersSummary().targetRejections).toBe(1);
        expect(formatting.currentTarget()).toBe(null);
    });

    test('a retained target is consumed by a formatting request and never by a later one', () => {
        const fixture = contextWith({ snapshot: 1, projection: 1 });
        const formatting = new FormattingController(fixture.context);
        expect(formatting.captureTarget()).toBe(true);

        // Refused before dispatch, so the target is gone; the second request therefore has no target to consume.
        formatting.format('bold', null);
        const second = formatting.format('bold', null);
        expect(second.ok).toBe(false);
        expect(formatting.countersSummary().targetCaptures).toBe(1);
        expect(formatting.countersSummary().refusals).toBe(2);
    });

    test('the mark vocabulary gate refuses before a target is consulted', () => {
        const fixture = contextWith({ snapshot: 1, projection: 1 });
        const formatting = new FormattingController(fixture.context);
        expect(formatting.captureTarget()).toBe(true);

        const outcome = formatting.format('letterSpacing', null);
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('markUnsupported');
        // The kind is refused by name before any selection is read or any command is built, and the cancellation
        // still releases the target the control had captured.
        expect(formatting.currentTarget()).toBe(null);
    });
});

describe('the formatting command shape (contract §22.6)', () => {
    test('a colour control with no value dispatches nothing on its own', () => {
        const fixture = contextWith({ snapshot: 1, projection: 1 });
        const formatting = new FormattingController(fixture.context);
        // Removal is the same control with no value, which routes back through `format` with a null request; the
        // palette gate runs first, so an empty value is never treated as a colour to apply.
        const outcome = formatting.color('color', null);
        expect(outcome.ok).toBe(false);
        expect(outcome.action).toBe('');
        expect(outcome.transaction).toBe(null);
        expect(formatting.countersSummary().dispatches).toBe(0);
    });

    test('the two formatting actions are the engine command kinds', () => {
        expect(FORMAT_ACTION.apply).toBe('setMarks');
        expect(FORMAT_ACTION.remove).toBe('clearMarks');
    });
});
