// @vitest-environment jsdom
// WE-M1.4-P.1 (WP5): the read-only editor session's own guarantees.
//
// These are the P.1 exit-gate items that belong to the session rather than to the page: valid loading, empty
// construction, refused imports, preservation of the current document after a refusal, generation movement,
// stale-address rejection, canonical export, bounded diagnostics, and idempotent disposal.
//
// The engine is the real one, reached through the same injection the published artifact uses, so a test here exercises
// the actual canonical boundary rather than a stand-in.

import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses } from '../../src/index';
import { EditorSession, EngineModule, PLAYGROUND_ROOT, pathKeyOf } from '../src/index';
import { DEFAULT_ALLOWANCES, PresentationAllowances } from '../src/limits';
import { structuralPathKey } from '../../src/traversal/types';
import type { InsertTextCommand } from '../../src/transactions/types';

// The capability surface P.2c's engine proof requires (plan §11 PR-01, R1-05): only the entry points the browser
// layer actually calls are claimed. P.3 extends the proof with the transaction, mapping, selection-content and
// identity entry points its editing layer calls, so an engine missing any of them is still refused by name.
const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses };

const VALID_EMPTY = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [] }] }],
});

const VALID_TWO_PARAGRAPHS = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{
        id: 's1',
        blocks: [
            { id: 'p1', type: 'paragraph', content: [{ text: 'first' }] },
            { id: 'p2', type: 'paragraph', content: [{ text: 'second' }] },
        ],
    }],
});

const INVALID_DOCUMENT = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'not-a-block-type', content: [] }] }],
});

function session(overrides: Partial<PresentationAllowances> | null = null): EditorSession {
    return new EditorSession(ENGINE, overrides);
}

describe('session initialization and ownership', () => {
    test('starts with no document and no projection', () => {
        const s = session();
        s.initialize();
        const summary = s.summary();
        expect(summary.hasDocument).toBe(false);
        expect(summary.snapshotIdentity).toBe(null);
        expect(summary.snapshotGeneration).toBe(0);
        expect(summary.projectionGeneration).toBe(0);
        expect(s.projectedRoot()).toBe(null);
    });

    test('initialization is idempotent', () => {
        const s = session();
        s.initialize();
        s.initialize();
        expect(s.diagnosticsSummary().total).toBe(1);
    });

    test('adopts an accepted document and advances the snapshot generation', () => {
        const s = session();
        s.initialize();
        const opened = s.open(VALID_EMPTY);
        expect(opened.ok).toBe(true);
        expect(opened.classification).toBe('accepted');
        expect(opened.code).toBe(null);
        expect(s.summary().snapshotGeneration).toBe(1);
        expect(s.summary().hasDocument).toBe(true);
        expect(s.summary().snapshotIdentity).not.toBe(null);
    });

    test('projects the adopted document into a flow root', () => {
        const s = session();
        s.initialize();
        const opened = s.open(VALID_EMPTY);
        expect(opened.render).not.toBe(null);
        expect(opened.render!.ok).toBe(true);
        const root = s.projectedRoot();
        expect(root).not.toBe(null);
        expect(root!.classList.contains('we-flow')).toBe(true);
    });
});

describe('refused imports preserve the current session', () => {
    test('refuses an invalid document through the canonical boundary', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        const before = s.summary();

        const refused = s.open(INVALID_DOCUMENT);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('documentRefused');
        expect(refused.findings.length).toBeGreaterThan(0);

        const after = s.summary();
        expect(after.snapshotIdentity).toBe(before.snapshotIdentity);
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
        expect(after.projectionGeneration).toBe(before.projectionGeneration);
        expect(after.projectedElements).toBe(before.projectedElements);
    });

    test('refuses an oversized import before parsing it', () => {
        const s = session({ maxImportBytes: 512 });
        s.initialize();
        const opened = s.open(VALID_EMPTY);
        expect(opened.ok).toBe(true);

        const huge = JSON.stringify({ sections: [], pad: 'x'.repeat(4096) });
        expect(huge.length).toBeGreaterThan(512);
        const refused = s.open(huge);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('oversizeImport');
        expect(refused.classification).toBe('playground');

        const after = s.summary();
        expect(after.hasDocument).toBe(true);
        expect(after.snapshotGeneration).toBe(1);
    });

    test('a document too large to project does not replace the session', () => {
        // Allowance F07.2: the presentation gate is atomic like every other refusal. The canonical document is
        // larger than the page may build, so the session keeps showing what it showed before rather than adopting
        // a document it cannot display and leaving the page empty.
        // P.2b changes this inherited allowance from 3 to 4: the empty document's one paragraph now also projects one
        // caret affordance (CC-12), so the fixture that must fit needs one more node than it did in P.1. The refusal
        // being proved is unchanged - the two-paragraph document still exceeds the allowance.
        const s = session({ maxProjectedNodes: 4 });
        s.initialize();
        const before = s.open(VALID_EMPTY);
        expect(before.ok).toBe(true);
        const identityBefore = s.summary().snapshotIdentity;

        const refused = s.open(VALID_TWO_PARAGRAPHS);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('oversizeProjection');
        expect(refused.classification).toBe('playground');

        const after = s.summary();
        expect(after.snapshotIdentity).toBe(identityBefore);
        expect(after.snapshotGeneration).toBe(1);
        expect(after.hasDocument).toBe(true);
        // R1 F03 changes this inherited assertion. P.1 adopted the candidate, rolled back by re-projecting the
        // previous snapshot, and so advanced the projection generation for an open that was rejected. R1 prepares
        // before committing: a refusal never touches the projection, so the generation the caller holds handles for
        // stays current and must not move.
        expect(after.projectionGeneration).toBe(before.projectionGeneration);
        expect(after.projectedElements ?? 0).toBeGreaterThan(0);
        // The projection in force is the very same root object, not a rebuilt one.
        expect(s.projectedRoot()).toBe(before.render!.root);
    });

    test('refuses a non-document string without replacing the session', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        const before = s.summary();
        const refused = s.open('this is not djson at all');
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('documentRefused');
        expect(s.summary().snapshotIdentity).toBe(before.snapshotIdentity);
    });
});

describe('document replacement and generations', () => {
    test('replacement adopts a new snapshot identity', () => {
        const s = session();
        s.initialize();
        const first = s.open(VALID_EMPTY);
        const second = s.open(VALID_TWO_PARAGRAPHS);
        expect(first.ok).toBe(true);
        expect(second.ok).toBe(true);
        expect(s.summary().snapshotGeneration).toBe(2);
    });

    test('a re-projection moves the projection generation but not the snapshot generation', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        const before = s.summary();
        const reRendered = s.render();
        expect(reRendered).not.toBe(null);
        const after = s.summary();
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
        expect(after.projectionGeneration).toBeGreaterThan(before.projectionGeneration);
    });

    test('rejects an address from a superseded snapshot', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        const root = s.projectedRoot();
        document.body.appendChild(root!);
        const identity = s.summary().snapshotIdentity!;
        const stale = { snapshotId: identity + '-other', path: [{ container: 'sections', index: 0 }] };
        expect(s.elementOf(stale)).toBe(null);
        document.body.removeChild(root!);
    });

    test('rejects a handle for a node the projection never created', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        const root = s.projectedRoot();
        document.body.appendChild(root!);
        const identity = s.summary().snapshotIdentity!;
        const absent = {
            snapshotId: identity,
            path: [{ container: 'sections', index: 9 }, { container: 'blocks', index: 9 }],
        };
        expect(s.elementOf(absent)).toBe(null);
        document.body.removeChild(root!);
    });

    test('resolves an address the projection did create', () => {
        const s = session();
        s.initialize();
        s.open(VALID_TWO_PARAGRAPHS);
        // The session builds the projection; putting it on the page is the host's job, and `elementOf` only answers
        // for elements that are actually in the page.
        const root = s.projectedRoot();
        expect(root).not.toBe(null);
        document.body.appendChild(root!);

        const identity = s.summary().snapshotIdentity!;
        const address = {
            snapshotId: identity,
            path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 1 }],
        };
        const element = s.elementOf(address);
        expect(element).not.toBe(null);
        expect(element!.textContent).toBe('second');
        document.body.removeChild(root!);
    });

    test('answers null for a current projection that is not on the page', () => {
        const s = session();
        s.initialize();
        s.open(VALID_TWO_PARAGRAPHS);
        const identity = s.summary().snapshotIdentity!;
        const address = {
            snapshotId: identity,
            path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }],
        };
        // The projection exists but was never attached, so there is no live DOM position to resolve it to.
        expect(s.elementOf(address)).toBe(null);
    });
});

describe('canonical export', () => {
    test('exports the engine canonical text of the current document', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        const exported = s.exportCanonical();
        expect(exported.ok).toBe(true);
        expect(exported.truncated).toBe(false);
        expect(exported.text.length).toBeGreaterThan(0);
        expect(exported.text).toBe(s.exportCanonical().text);
    });

    test('is byte-stable across an import/export round trip', () => {
        const s = session();
        s.initialize();
        s.open(VALID_TWO_PARAGRAPHS);
        const first = s.exportCanonical().text;

        const reopened = s.open(first);
        expect(reopened.ok).toBe(true);
        const second = s.exportCanonical().text;
        expect(second).toBe(first);
    });

    test('reports no export when the session holds no document', () => {
        const s = session();
        s.initialize();
        const exported = s.exportCanonical();
        expect(exported.ok).toBe(false);
        expect(exported.text).toBe('');
    });
});

describe('bounded diagnostics', () => {
    test('keeps at most the allowance number of records however many events occur', () => {
        const s = session({ maxDiagnosticRecords: 4 });
        s.initialize();
        for (let index = 0; index < 20; index += 1) {
            s.open(VALID_EMPTY);
        }
        const summary = s.diagnosticsSummary();
        expect(summary.total).toBeGreaterThan(summary.retained);
        expect(summary.retained).toBeLessThanOrEqual(4);
        expect(summary.records.length).toBeLessThanOrEqual(4);
        expect(summary.dropped).toBe(summary.total - summary.retained);
    });

    test('caps a diagnostic payload at the allowance', () => {
        const s = session({ maxDiagnosticPayloadChars: 16 });
        s.initialize();
        s.open('not djson, and the reason for refusing it is long enough to exceed the allowance comfortably');
        const records = s.diagnosticsSummary().records;
        for (const record of records) {
            expect(record.detail.length).toBeLessThanOrEqual(16);
        }
    });

    test('returns fresh record copies so a caller cannot retain the internal store', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        const first = s.diagnosticsSummary();
        const firstRecord = first.records[0];
        firstRecord.detail = 'written by the caller';
        expect(s.diagnosticsSummary().records[0].detail).not.toBe('written by the caller');
    });
});

describe('disposal', () => {
    test('releases the document and the projection', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        expect(s.dispose()).toBe(true);
        const summary = s.summary();
        expect(summary.disposed).toBe(true);
        expect(summary.hasDocument).toBe(false);
        expect(summary.snapshotIdentity).toBe(null);
        expect(s.projectedRoot()).toBe(null);
    });

    test('is idempotent and reports later use rather than throwing', () => {
        const s = session();
        s.initialize();
        s.open(VALID_EMPTY);
        expect(s.dispose()).toBe(true);
        expect(s.dispose()).toBe(false);
        const refused = s.open(VALID_EMPTY);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('sessionDisposed');
        expect(s.render()).toBe(null);
        expect(s.exportCanonical().ok).toBe(false);
    });
});

describe('allowance validation', () => {
    test('refuses an allowance override that is not usable', () => {
        expect(() => session({ maxImportBytes: 0 })).toThrow(TypeError);
        expect(() => session({ maxProjectedNodes: -1 })).toThrow(TypeError);
    });

    test('accepts the reviewed defaults unchanged', () => {
        const s = session();
        s.initialize();
        expect(s.presentationAllowances().maxImportBytes).toBe(DEFAULT_ALLOWANCES.maxImportBytes);
    });
});

describe('the injected engine surface', () => {
    test('refuses a module that is not the engine', () => {
        expect(() => new EditorSession({ loadDocument, createSnapshot } as EngineModule)).toThrow(TypeError);
    });

    test('names the root the host claims in the engine registry', () => {
        expect(PLAYGROUND_ROOT).toBe('we-playground');
        expect(registerRoot(PLAYGROUND_ROOT)).toBe(true);
        expect(disposeRoot(PLAYGROUND_ROOT)).toBe(true);
    });
});

describe('the renderer structural key matches the engine\'s own', () => {
    test('renders the same injective key for every container the traversal can name', () => {
        const containers = ['sections', 'blocks', 'content', 'items', 'rows', 'columns', 'cells', 'marks'];
        for (const container of containers) {
            for (const index of [0, 1, 7, 42]) {
                const path = [{ container, index }];
                expect(pathKeyOf(path)).toBe(structuralPathKey(path));
            }
        }
    });

    test('rejects a container the traversal cannot name, as the engine does', () => {
        const path = [{ container: 'paragraphs', index: 0 }];
        expect(pathKeyOf(path)).toBe(null);
        expect(structuralPathKey(path)).toBe(null);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.4-P.1-R1 (F03): atomic document replacement.
//
// P.1 adopted the candidate snapshot, projected it, and rolled a rejected replacement back by re-projecting the
// previous snapshot. That left the caller holding handles from a projection generation that had already been
// superseded by an operation which did nothing. R1 prepares the candidate and commits only a completed projection,
// so a refusal is not an event the caller can observe anywhere except in a bounded refusal diagnostic.
// ---------------------------------------------------------------------------

const BLOCK0 = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

describe('atomic document replacement (R1 F03)', () => {
    test('a canonical refusal leaves both generations, the root and every handle untouched', () => {
        const s = session();
        s.initialize();
        const first = s.open(VALID_TWO_PARAGRAPHS);
        expect(first.ok).toBe(true);
        document.body.appendChild(first.render!.root as HTMLElement);

        const identity = s.summary().snapshotIdentity!;
        const address = { snapshotId: identity, path: BLOCK0 };
        const handle = s.elementOf(address);
        expect(handle).not.toBe(null);
        const before = s.summary();

        const refused = s.open(INVALID_DOCUMENT);
        expect(refused.ok).toBe(false);

        const after = s.summary();
        expect(after.snapshotIdentity).toBe(before.snapshotIdentity);
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
        expect(after.projectionGeneration).toBe(before.projectionGeneration);
        expect(after.projectedElements).toBe(before.projectedElements);
        // The root object and the caller's DOM handle are the same objects as before the attempt.
        expect(s.projectedRoot()).toBe(first.render!.root);
        expect(s.elementOf(address)).toBe(handle);
        document.body.removeChild(first.render!.root as HTMLElement);
    });

    test('a presentation refusal releases its candidate projection rather than publishing it', () => {
        // P.2b changes this inherited allowance from 3 to 4 for the same reason as the ledger tests: the empty
        // document's paragraph projects one caret affordance (CC-12).
        const s = session({ maxProjectedNodes: 4 });
        s.initialize();
        const first = s.open(VALID_EMPTY);
        expect(first.ok).toBe(true);
        document.body.appendChild(first.render!.root as HTMLElement);
        const flowsBefore = document.querySelectorAll('.we-flow').length;
        const before = s.summary();

        const refused = s.open(VALID_TWO_PARAGRAPHS);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('oversizeProjection');
        expect(refused.classification).toBe('playground');

        // The candidate was built detached and discarded; nothing of it reaches the page.
        expect(document.querySelectorAll('.we-flow').length).toBe(flowsBefore);
        expect(s.summary()).toEqual(before);
        document.body.removeChild(first.render!.root as HTMLElement);
    });

    test('a first-open presentation refusal leaves the session with no document and no projection', () => {
        const s = session({ maxProjectedNodes: 1 });
        s.initialize();

        const refused = s.open(VALID_TWO_PARAGRAPHS);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('oversizeProjection');

        const summary = s.summary();
        expect(summary.hasDocument).toBe(false);
        expect(summary.snapshotIdentity).toBe(null);
        expect(summary.snapshotGeneration).toBe(0);
        expect(summary.projectionGeneration).toBe(0);
        expect(s.projectedRoot()).toBe(null);
    });

    test('a successful replacement adopts the snapshot and the projection together', () => {
        const s = session();
        s.initialize();
        const first = s.open(VALID_EMPTY);
        document.body.appendChild(first.render!.root as HTMLElement);
        const firstIdentity = s.summary().snapshotIdentity!;
        expect(s.elementOf({ snapshotId: firstIdentity, path: BLOCK0 })).not.toBe(null);

        const second = s.open(VALID_TWO_PARAGRAPHS);
        expect(second.ok).toBe(true);
        expect(second.render).not.toBe(null);
        expect(second.render!.ok).toBe(true);

        const summary = s.summary();
        expect(summary.snapshotIdentity).not.toBe(firstIdentity);
        expect(summary.snapshotGeneration).toBe(2);
        expect(summary.projectionGeneration).toBe(2);
        // Commit is joint: the root in force is the root the successful open reported.
        expect(s.projectedRoot()).toBe(second.render!.root);
        // The superseded root is off the page, and its handle is no longer answered for.
        expect((first.render!.root as HTMLElement).isConnected).toBe(false);
        expect(s.elementOf({ snapshotId: firstIdentity, path: BLOCK0 })).toBe(null);
    });

    test('an explicit refresh of the same snapshot advances the projection and invalidates old handles', () => {
        const s = session();
        s.initialize();
        const first = s.open(VALID_TWO_PARAGRAPHS);
        document.body.appendChild(first.render!.root as HTMLElement);
        const identity = s.summary().snapshotIdentity!;
        const address = { snapshotId: identity, path: BLOCK0 };
        const old = s.elementOf(address);
        expect(old).not.toBe(null);
        const before = s.summary();

        const refreshed = s.render();
        expect(refreshed).not.toBe(null);
        expect(refreshed!.ok).toBe(true);
        expect(refreshed!.projectionId).toBe(before.projectionGeneration + 1);
        document.body.appendChild(refreshed!.root as HTMLElement);

        const after = s.summary();
        expect(after.snapshotGeneration).toBe(before.snapshotGeneration);
        expect(after.snapshotIdentity).toBe(identity);
        expect(after.projectionGeneration).toBe(before.projectionGeneration + 1);

        const current = s.elementOf(address);
        expect(current).not.toBe(null);
        expect(current).not.toBe(old);
        // The renderer took the superseded root off the page as part of the commit.
        expect(old!.isConnected).toBe(false);
        expect(s.projectedRoot()).toBe(refreshed!.root);
        document.body.removeChild(refreshed!.root as HTMLElement);
    });

    test('a refusal publishes one bounded diagnostic and no other state change', () => {
        const s = session({ maxProjectedNodes: 3 });
        s.initialize();
        s.open(VALID_EMPTY);
        const before = s.diagnosticsSummary();
        const beforeSummary = s.summary();

        const refused = s.open(VALID_TWO_PARAGRAPHS);
        expect(refused.ok).toBe(false);

        const after = s.diagnosticsSummary();
        expect(after.total).toBe(before.total + 1);
        const records = after.records;
        const last = records[records.length - 1];
        expect(last.code).toBe('oversizeProjection');
        expect(last.detail.length).toBeLessThanOrEqual(s.presentationAllowances().maxDiagnosticPayloadChars);
        expect(s.summary()).toEqual(beforeSummary);
    });
});

// ---------------------------------------------------------------------------
//
// F-P3-08 (contract §22.6): the dispatcher validates a command against the owned canonical selection before the engine
// is reached, independently of whether the control that built the command had disabled itself. Contract §22.6 keeps that
// refusal in the dispatcher as a backstop, so a formatting command over a collapsed selection has to be refused there
// rather than being handed to the engine. The backstop is command-scoped: a collapsed selection is the ordinary state
// for a caret insertion, so a text command at the same selection must still dispatch.
// ---------------------------------------------------------------------------

/**
 * A text-bearing container in the flow profile is the paragraph block itself: an entry of the block's `content` array
 * is an inline occurrence, which the engine gives no interior text positions.
 */
function caretIn(identity: string, offset: number) {
    return { container: { snapshotId: identity, path: BLOCK0 }, offset, affinity: 'downstream' };
}

/** The session's own generation-qualified selection record, collapsed when both endpoints share an offset. */
function ownedSelection(identity: string, snapshotGeneration: number, projectionGeneration: number,
    offset: number) {
    return {
        snapshotGeneration,
        projectionGeneration,
        anchor: caretIn(identity, offset),
        focus: caretIn(identity, offset),
        direction: 'collapsed',
        collapsed: true,
    };
}

/** The same record over a range, which is what a formatting command needs. */
function ownedRange(identity: string, snapshotGeneration: number, projectionGeneration: number,
    anchorOffset: number, focusOffset: number) {
    return {
        snapshotGeneration,
        projectionGeneration,
        anchor: caretIn(identity, anchorOffset),
        focus: caretIn(identity, focusOffset),
        direction: 'forward',
        collapsed: false,
    };
}

/** One mark command over a range, in the shape the engine accepts. */
function markCommands(identity: string, kind: 'setMarks' | 'clearMarks', anchorOffset: number,
    focusOffset: number, markType: string = 'bold') {
    return [{
        kind,
        selection: { anchor: caretIn(identity, anchorOffset), focus: caretIn(identity, focusOffset) },
        marks: [{ type: markType, style: '', double: false, href: '', title: '', target: '',
            value: null, styleId: null, description: '' }],
    }];
}

/** One text insertion at a caret, in the shape the engine accepts. */
function insertCommands(identity: string, text: string): InsertTextCommand[] {
    return [{ kind: 'insertText', container: { snapshotId: identity, path: BLOCK0 }, offset: 0,
        affinity: 'downstream', text }];
}

/**
 * The real engine with a counter on the one call F-P3-08 keeps behind the validation boundary.
 *
 * "A rejected request did not execute a canonical transaction" is only evidence if the call itself is counted, so every
 * case in this block reads the counter rather than inferring the absence of a transaction from an unchanged document.
 */
function countedSession(overrides: Partial<PresentationAllowances> | null = null): {
    readonly session: EditorSession;
    readonly invocations: () => number;
} {
    let invocations = 0;
    const counted: EngineModule = {
        ...ENGINE,
        applyTransaction: (snapshot, commands, options) => {
            invocations += 1;
            return applyTransaction(snapshot, commands, options);
        },
    };
    return { session: new EditorSession(counted, overrides), invocations: () => invocations };
}

describe('central transaction validation (F-P3-08)', () => {
    test('a mark command over a collapsed selection is refused before the engine is reached', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        const opened = s.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;
        const before = s.summary();
        const beforeDiagnostics = s.diagnosticsSummary().total;

        const refused = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 1),
            gesture: 'format-mark',
            selection: ownedSelection(identity, generation, projection, 0),
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.status).toBe('not-dispatched');
        expect(refused.code).toBe('intentUnsupported');
        expect(refused.engineCode).toBe('');
        expect(refused.commandsApplied).toBe(0);
        expect(refused.mappingSteps).toBe(0);
        expect(refused.selectionStatus).toBe('preserved');
        expect(refused.canonicalAdvanced).toBe(false);
        // The direct evidence: the engine's transaction entry point was never reached at all.
        expect(fixture.invocations()).toBe(0);

        // Nothing about the document moved, and the refusal is one bounded diagnostic.
        expect(s.summary()).toEqual(before);
        expect(s.diagnosticsSummary().total).toBe(beforeDiagnostics + 1);
    });

    test('the backstop is command-scoped: a caret insertion at a collapsed selection still dispatches', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        const opened = s.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        const applied = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: ownedSelection(identity, generation, projection, 0),
            origin: 'intent',
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(applied.snapshotGeneration).toBe(generation + 1);
        // The caret itself is not restored here: this session has no painted projection, so the mapped position has
        // no DOM endpoint to resolve against, and the outcome reports that honestly as `selectionUnmappable`. What is
        // under test is that the command reached the engine at all, which the backstop would have prevented.
        expect(applied.code).toBe('selectionUnmappable');
        expect(applied.detail).not.toBe('a formatting command requires a noncollapsed selection');
        expect(fixture.invocations()).toBe(1);
    });

    test('a noncollapsed selection is not refused by the backstop', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        const opened = s.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        const applied = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 2),
            gesture: 'format-mark',
            selection: ownedRange(identity, generation, projection, 0, 2),
            origin: 'intent',
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(fixture.invocations()).toBe(1);
    });

    test('a clear-formatting command over a collapsed selection is refused too', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        const opened = s.open(VALID_TWO_PARAGRAPHS);
        expect(opened.ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        const refused = s.transact({
            commands: markCommands(identity, 'clearMarks', 0, 1),
            gesture: 'format-clear',
            selection: ownedSelection(identity, generation, projection, 0),
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('intentUnsupported');
        expect(refused.commandsApplied).toBe(0);
        expect(fixture.invocations()).toBe(0);
    });
});
