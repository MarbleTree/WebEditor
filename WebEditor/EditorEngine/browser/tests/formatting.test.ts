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
import type { ClearMarksCommand, MarkRequest, SetMarksCommand, TransactionCommand } from '../../src/transactions/types';
import type { SelectionContentResult } from '../../src/selection/types';
import type { TransactionOutcome } from '../src/session';
import type { Snapshot } from '../../src/snapshot/snapshot';

/**
 * A stand-in for the current snapshot. The formatting layer only ever reads `identity` from it - to qualify the
 * coordinates a retained command target carries - so this is the whole of it that the layer under test can see. The
 * engine would refuse a look-alike like this through its own query surface; nothing here goes through that surface.
 */
const SNAPSHOT: Snapshot = { identity: 'snap-1' } as Snapshot;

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
 * A context whose snapshot read is unavailable unless the caller asks for one, so a formatting request is refused
 * before anything is dispatched. `transact` throws rather than answering: a test that reaches it has failed the
 * property it is checking, which is the point of the seam.
 *
 * `withSnapshot` matters because F-P3-07 revalidates a retained target against the snapshot it names: with no snapshot
 * in force a captured target is already unusable, so a test that wants a *valid* target has to supply one.
 */
function contextWith(generations: { snapshot: number; projection: number }, options: {
    withSnapshot?: boolean;
    selection?: CanonicalSelection;
} = {}): {
    readonly context: FormattingContext;
    readonly records: { code: string; detail: string }[];
    readonly advance: () => void;
} {
    const records: { code: string; detail: string }[] = [];
    const current = { snapshot: generations.snapshot, projection: generations.projection };
    const context: FormattingContext = {
        snapshot: () => options.withSnapshot === true ? SNAPSHOT : null,
        snapshotGeneration: () => current.snapshot,
        projectionGeneration: () => current.projection,
        maxProjectedNodes: () => 256,
        currentSelection: () => options.selection ?? selectionOf(0, 3),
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
        const fixture = contextWith({ snapshot: 1, projection: 1 }, { withSnapshot: true, selection: selectionOf(2, 2) });
        const formatting = new FormattingController(fixture.context);

        // The target revalidates: it names the snapshot in force, at the generation pair in force.
        expect(formatting.captureTarget()).toBe(true);
        expect(formatting.currentTarget().state).toBe('valid');

        // The selection is collapsed, so this request is refused before any command is built or dispatched.
        const outcome = formatting.format('bold', null);
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('intentUnsupported');
        expect(outcome.action).toBe('');
        expect(outcome.transaction).toBe(null);

        // Contract §22.6: the target is released by the cancellation, and it is released rather than rejected - the
        // generations still match, so the rejection counter must not be the mechanism that clears it.
        expect(formatting.currentTarget().state).toBe('none');
        const counters = formatting.countersSummary();
        expect(counters.targetCaptures).toBe(1);
        expect(counters.targetRejections).toBe(0);
        expect(counters.dispatches).toBe(0);
        expect(counters.refusals).toBe(1);
    });

    test('a target qualified by a superseded generation is rejected rather than dispatched', () => {
        const fixture = contextWith({ snapshot: 1, projection: 1 }, { withSnapshot: true });
        const formatting = new FormattingController(fixture.context);
        expect(formatting.captureTarget()).toBe(true);
        expect(formatting.currentTarget().state).toBe('valid');

        // A document replacement between capture and dispatch is what directive §7.2 makes the target unusable.
        fixture.advance();

        const outcome = formatting.format('bold', null);
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('selectionStale');
        expect(formatting.countersSummary().targetRejections).toBe(1);
        // The stale target is retired, and the retirement is reported as `stale` at the moment of the request rather
        // than being indistinguishable from a request that never captured one.
        expect(formatting.currentTarget().state).toBe('none');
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
        expect(formatting.currentTarget().state).toBe('none');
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

// --------------------------------------------------------------------------- recording fixture

/**
 * A context that answers instead of throwing, so the command a request built can be read back.
 *
 * `carried` is what the snapshot read reports as authored over the selection, which is the only formatting authority
 * this layer may use. `dispatched` records every command that reached the session's transaction path, so "no canonical
 * transaction executed" is something these tests can prove rather than infer from a refusal code.
 */
function recording(options: { selection: CanonicalSelection | null; carried?: MarkRequest[][] }): {
    readonly context: FormattingContext;
    readonly dispatched: TransactionCommand[];
    setSelection: (selection: CanonicalSelection | null) => void;
    setCarried: (spans: MarkRequest[][]) => void;
    advance: () => void;
} {
    const state = {
        selection: options.selection,
        carried: options.carried ?? [],
        generation: 1,
    };
    const dispatched: TransactionCommand[] = [];
    const context: FormattingContext = {
        snapshot: () => SNAPSHOT,
        snapshotGeneration: () => state.generation,
        projectionGeneration: () => state.generation,
        maxProjectedNodes: () => 256,
        currentSelection: () => state.selection,
        selectRange: () => ({
            status: 'ok',
            truncated: false,
            boundaries: [],
            diagnostics: [],
            fragments: [{
                spans: state.carried.map((marks) => ({ type: 'text', marks })),
            }],
        } as unknown as SelectionContentResult),
        transact: (request) => {
            for (const command of request.commands) {
                dispatched.push(command);
            }
            return { status: 'applied', code: null, detail: '', findings: [] } as unknown as TransactionOutcome;
        },
        record: () => undefined,
    };
    return {
        context,
        dispatched,
        setSelection: (selection) => {
            state.selection = selection;
        },
        setCarried: (spans) => {
            state.carried = spans;
        },
        advance: () => {
            state.generation += 1;
        },
    };
}

/** One authored mark, in the shape the accepted mark definitions use. */
function markOf(type: string): MarkRequest {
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

/** An authored colour or highlight mark carrying a palette value. */
function colorMarkOf(type: string, hex: string): MarkRequest {
    const mark = markOf(type);
    mark.value = { kind: 'hex', hex, theme: '', tint: 0 };
    return mark;
}

/** An authored hyperlink mark carrying a URL. */
function linkMarkOf(href: string): MarkRequest {
    const mark = markOf('link');
    mark.href = href;
    return mark;
}

/**
 * Narrow a dispatched command to the mark shape.
 *
 * The engine's command union covers insertions, deletions and block edits too; this layer only ever builds `setMarks`
 * or `clearMarks`, so reaching the throw would itself be the failure the test is looking for.
 */
function markCommand(command: TransactionCommand): SetMarksCommand | ClearMarksCommand {
    if (command.kind === FORMAT_ACTION.apply || command.kind === FORMAT_ACTION.remove) {
        return command;
    }
    throw new Error('the formatting layer dispatched a command that is not a mark command');
}

describe('a stale command target is not replaced by another selection (F-P3-07)', () => {
    test('a stale target refuses rather than formatting the selection now in force', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);

        // The control captures selection A while it takes focus.
        expect(formatting.captureTarget()).toBe(true);
        expect(formatting.currentTarget().state).toBe('valid');

        // A document replacement moves both generations, which is what makes the captured target stale.
        fixture.advance();

        // A different, perfectly valid selection B is now in force.
        fixture.setSelection(selectionOf(1, 4));

        const outcome = formatting.format('bold', null);
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('selectionStale');
        expect(outcome.action).toBe('');
        expect(outcome.transaction).toBe(null);

        // Neither A nor B was touched: no canonical transaction executed at all.
        expect(fixture.dispatched.length).toBe(0);
        expect(formatting.countersSummary().dispatches).toBe(0);

        // The stale target is retired, and the retirement stays distinguishable from a request that never captured one.
        expect(formatting.currentTarget().state).toBe('none');
        expect(formatting.countersSummary().targetRejections).toBe(1);

        // A subsequent independent formatting request operates normally, on the selection actually in force.
        const second = formatting.format('bold', null);
        expect(second.ok).toBe(true);
        expect(second.action).toBe('setMarks');
        expect(fixture.dispatched.length).toBe(1);
        expect(markCommand(fixture.dispatched[0]).selection.anchor.offset).toBe(1);
    });

    test('an invalidated request is reported distinctly from a request with no captured target', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);
        expect(formatting.captureTarget()).toBe(true);
        fixture.advance();

        // The clear-formatting control pointed at the captured target, so its request is refused rather than re-pointed
        // at the selection that happens to be in force now.
        const invalidated = formatting.clearFormatting();
        expect(invalidated.ok).toBe(false);
        expect(invalidated.code).toBe('selectionStale');
        expect(fixture.dispatched.length).toBe(0);

        // F-P3-07 ownership lifecycle closure: the toolbar report reads the same state, and reading it consumes nothing.
        // The invalidation is still there however many times the page has been redrawn, so a stale request cannot be
        // turned into an ordinary one by inspection.
        const fixture2 = recording({ selection: selectionOf(0, 3) });
        const formatting2 = new FormattingController(fixture2.context);
        expect(formatting2.captureTarget()).toBe(true);
        fixture2.advance();
        for (let read = 0; read < 3; read += 1) {
            const summary = formatting2.toolbarSummary();
            expect(summary.selection).toBe('unavailable');
            expect(summary.diagnostics.length).toBe(1);
        }
        expect(formatting2.peekTarget().state).toBe('stale');
        expect(formatting2.countersSummary().targetRejections).toBe(0);

        // The request that follows is the one that consumes the evidence, and it is refused on its own terms.
        const refused = formatting2.format('bold', null);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(refused.transaction).toBe(null);
        expect(fixture2.dispatched.length).toBe(0);
        expect(formatting2.countersSummary().targetRejections).toBe(1);

        // Only after the request consumed it does the state become the ordinary one.
        expect(formatting2.currentTarget().state).toBe('none');
        expect(formatting2.toolbarSummary().selection).toBe('available');
        expect(formatting2.toolbarSummary().diagnostics.length).toBe(0);
    });

    test('an unrelated selection change inside the same generation pair invalidates the retained target', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);

        // The control captures selection A while it takes focus. Nothing about the document or the projection moves,
        // so the generation pair still matches and the generation checks alone would let the target through.
        expect(formatting.captureTarget()).toBe(true);
        expect(formatting.peekTarget().state).toBe('valid');

        // The developer drags a different selection B elsewhere in the same document.
        fixture.setSelection(selectionOf(5, 8));

        // Repeated toolbar inspection reports the invalidation without authorising anything...
        for (let read = 0; read < 3; read += 1) {
            expect(formatting.toolbarSummary().selection).toBe('unavailable');
        }
        expect(formatting.peekTarget().state).toBe('stale');

        // ...and the original request is refused rather than re-pointed at selection B.
        const refused = formatting.format('bold', null);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(refused.action).toBe('');
        expect(refused.transaction).toBe(null);
        expect(fixture.dispatched.length).toBe(0);
        expect(formatting.countersSummary().targetRejections).toBe(1);
        expect(formatting.countersSummary().dispatches).toBe(0);

        // A subsequent independent request is ordinary and acts on the selection actually in force.
        const second = formatting.format('bold', null);
        expect(second.ok).toBe(true);
        expect(second.action).toBe('setMarks');
        expect(fixture.dispatched.length).toBe(1);
        expect(markCommand(fixture.dispatched[0]).selection.anchor.offset).toBe(5);
    });

    test('the toolbar focus transition the target exists for does not invalidate it', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);
        expect(formatting.captureTarget()).toBe(true);

        // The control takes focus and the browser discards the native selection, so the session owns no current
        // selection. That is the ordinary transition the retained target exists to survive: it is not an unrelated
        // selection change, and invalidating here would break every pointer-operated formatting control.
        fixture.setSelection(null);
        expect(formatting.peekTarget().state).toBe('valid');
        expect(formatting.toolbarSummary().selection).toBe('available');
        expect(formatting.countersSummary().targetRejections).toBe(0);

        const applied = formatting.format('bold', null);
        expect(applied.ok).toBe(true);
        expect(applied.action).toBe('setMarks');
        expect(markCommand(fixture.dispatched[0]).selection.anchor.offset).toBe(0);
    });

    test('a document replacement retires the target without downgrading the request that follows it', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);

        // The control captures selection A before it takes focus.
        expect(formatting.captureTarget()).toBe(true);
        expect(formatting.currentTarget().state).toBe('valid');

        // The session replaces the document, and its commit path retires the retained target through the invalidating
        // path. A plain release here is the gap this review confirmation closes: it would leave the control's next
        // request looking like one that never captured a target, free to format whatever selection the new document
        // happens to have.
        fixture.advance();
        fixture.setSelection(selectionOf(1, 4));
        formatting.invalidateTarget();

        const refused = formatting.format('bold', null);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(refused.action).toBe('');
        expect(refused.transaction).toBe(null);
        expect(fixture.dispatched.length).toBe(0);
        expect(formatting.countersSummary().targetRejections).toBe(1);

        // The fact is bounded to one request, and it is consumed by it: the next independent request is ordinary and
        // formats the selection actually in force.
        const second = formatting.format('bold', null);
        expect(second.ok).toBe(true);
        expect(second.action).toBe('setMarks');
        expect(fixture.dispatched.length).toBe(1);
        expect(markCommand(fixture.dispatched[0]).selection.anchor.offset).toBe(1);
        expect(formatting.currentTarget().state).toBe('none');
    });
});

describe('payload-bearing formatting is explicit, not a toggle (F-P3-09)', () => {
    test('a colour value is applied and then replaced by a different value', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);

        const red = formatting.color('color', 'ff0000');
        expect(red.ok).toBe(true);
        expect(red.action).toBe('setMarks');
        expect(markCommand(fixture.dispatched[0]).marks[0].value?.hex).toBe('ff0000');

        // The selection now carries a colour. A toggle would invert this into a removal; an explicit value does not.
        fixture.setCarried([[colorMarkOf('color', 'ff0000')]]);
        const blue = formatting.color('color', '0000ff');
        expect(blue.ok).toBe(true);
        expect(blue.action).toBe('setMarks');
        expect(markCommand(fixture.dispatched[1]).marks[0].value?.hex).toBe('0000ff');
    });

    test('a highlight value is applied and then replaced', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);

        expect(formatting.color('highlight', 'ffff00').action).toBe('setMarks');
        fixture.setCarried([[colorMarkOf('highlight', 'ffff00')]]);
        const green = formatting.color('highlight', '90e0a0');
        expect(green.ok).toBe(true);
        expect(green.action).toBe('setMarks');
        expect(markCommand(fixture.dispatched[1]).marks[0].value?.hex).toBe('90e0a0');
    });

    test('a hyperlink is applied and then replaced with a different URL', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);

        expect(formatting.link('https://example.com/a').action).toBe('setMarks');
        fixture.setCarried([[linkMarkOf('https://example.com/a')]]);
        const replaced = formatting.link('https://example.com/b');
        expect(replaced.ok).toBe(true);
        expect(replaced.action).toBe('setMarks');
        expect(markCommand(fixture.dispatched[1]).marks[0].href).toBe('https://example.com/b');
    });

    test('explicit removal clears the kind whatever the observed state is', () => {
        for (const kind of ['color', 'highlight', 'link'] as const) {
            const fixture = recording({ selection: selectionOf(0, 3) });
            const formatting = new FormattingController(fixture.context);
            const control = kind === 'link' ? formatting.link(null) : formatting.color(kind, null);
            expect(control.action).toBe('clearMarks');
            expect(markCommand(fixture.dispatched[0]).marks.length).toBe(1);
            expect(markCommand(fixture.dispatched[0]).marks[0].type).toBe(kind);
        }
    });

    test('an explicit request carrying no payload value is refused', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);

        // A malformed request: the kind is payload-bearing, a request object arrived, but the payload itself is empty.
        const outcome = formatting.format('color', markOf('color'));
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('markUnsupported');
        expect(fixture.dispatched.length).toBe(0);

        const link = formatting.format('link', markOf('link'));
        expect(link.code).toBe('markUnsupported');
        expect(fixture.dispatched.length).toBe(0);
    });

    test('a mixed selection does not block an explicit value', () => {
        const fixture = recording({
            selection: selectionOf(0, 3),
            // Two text spans: only the second carries the colour, so the honest state for `color` is mixed.
            carried: [[markOf('bold')], [colorMarkOf('color', 'ff0000')]],
        });
        const formatting = new FormattingController(fixture.context);

        // Two spans, only one carrying the colour: the state is mixed. An explicit value still applies.
        expect(formatting.inspect('color', selectionOf(0, 3)).state).toBe('mixed');
        const outcome = formatting.color('color', '0000ff');
        expect(outcome.ok).toBe(true);
        expect(outcome.action).toBe('setMarks');
        // The command names only the kind the control pointed at, so unrelated marks are left to the engine untouched.
        expect(markCommand(fixture.dispatched[0]).marks.length).toBe(1);
        expect(markCommand(fixture.dispatched[0]).marks[0].type).toBe('color');
    });

    test('the ordinary marks keep their approved toggle behaviour', () => {
        const fixture = recording({ selection: selectionOf(0, 3) });
        const formatting = new FormattingController(fixture.context);

        expect(formatting.format('bold', null).action).toBe('setMarks');
        fixture.setCarried([[markOf('bold')]]);
        expect(formatting.format('bold', null).action).toBe('clearMarks');
        expect(formatting.format('superscript', null).action).toBe('setMarks');
    });
});
