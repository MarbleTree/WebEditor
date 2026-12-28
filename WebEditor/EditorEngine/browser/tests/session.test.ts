// @vitest-environment jsdom
// WE-M1.4-P.1 (WP5): the read-only editor session's own guarantees.
//
// These are the P.1 exit-gate items that belong to the session rather than to the page: valid loading, empty
// construction, refused imports, preservation of the current document after a refusal, generation movement,
// stale-address rejection, canonical export, bounded diagnostics, and idempotent disposal.
//
// The engine is the real one, reached through the same injection the published artifact uses, so a test here exercises
// the actual canonical boundary rather than a stand-in.

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule, PLAYGROUND_ROOT, pathKeyOf } from '../src/index';
import { DEFAULT_ALLOWANCES, PresentationAllowances } from '../src/limits';
import { structuralPathKey } from '../../src/traversal/types';
import type { DeleteSelectionCommand, InsertTextCommand, SplitBlockCommand } from '../../src/transactions/types';
import type { TransactionRequest } from '../src/session';

// The capability surface P.2c's engine proof requires (plan §11 PR-01, R1-05): only the entry points the browser
// layer actually calls are claimed. P.3 extends the proof with the transaction, mapping, selection-content and
// identity entry points its editing layer calls, so an engine missing any of them is still refused by name.
const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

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

/** One deletion over a logical range, in the shape the engine accepts. */
function deleteCommands(identity: string, anchorOffset: number, focusOffset: number): DeleteSelectionCommand[] {
    return [{
        kind: 'deleteSelection',
        selection: { anchor: caretIn(identity, anchorOffset), focus: caretIn(identity, focusOffset) },
    }];
}

/** One paragraph split at a caret, in the shape the engine accepts. */
function splitCommands(identity: string, newId: string): SplitBlockCommand[] {
    return [{
        kind: 'splitBlock', container: { snapshotId: identity, path: BLOCK0 }, offset: 2, affinity: 'downstream',
        newId,
    }];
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

/**
 * Staged sessions are disposed after every test in this file: their listeners go on the shared test document, so a
 * session left alive would react to the next test's events, and the native selection would otherwise survive into it.
 */
const staged: { session: EditorSession; invocations: () => number; container: HTMLElement }[] = [];

afterEach(() => {
    for (const fixture of staged) {
        fixture.session.dispose();
    }
    staged.length = 0;
    const selection = document.getSelection();
    if (selection !== null) {
        selection.removeAllRanges();
    }
});

/**
 * A session whose projection is on the page and whose selection listeners are attached, with a native selection over
 * the range the case asks for. `captureCommandTarget` needs exactly this: with no current selection there is no target
 * to capture. The same is true of the ordinary intent path since F-P3-08 - an intent acts on the selection this session
 * currently owns, so a request that is meant to reach the engine has to come from a session that actually owns one, which
 * is the state every real keystroke is in.
 */
function stagedSession(anchorOffset: number = 0, focusOffset: number = 3): {
    session: EditorSession;
    invocations: () => number;
    container: HTMLElement;
} {
    const container = document.createElement('div');
    document.body.appendChild(container);

    let invocations = 0;
    const counted: EngineModule = {
        ...ENGINE,
        applyTransaction: (snapshot, commands, options) => {
            invocations += 1;
            return applyTransaction(snapshot, commands, options);
        },
    };
    const session = new EditorSession(counted, null);
    session.initialize();
    session.setProjectionPainter((root) => {
        if (root !== null) {
            container.appendChild(root);
        }
    });
    session.setEditing(true);

    const opened = session.open(VALID_TWO_PARAGRAPHS);
    if (!opened.ok || opened.render === null) {
        throw new Error('the staged session must open a document: ' + opened.code);
    }
    const root = opened.render.root;
    if (root === null) {
        throw new Error('the staged session must produce a projection root');
    }
    container.appendChild(root);
    if (!session.attachSelection(document)) {
        throw new Error('the selection listeners must attach');
    }

    const run = container.querySelector('span');
    if (run === null || run.firstChild === null) {
        throw new Error('the projection must contain a text run');
    }
    const selection = document.getSelection();
    if (selection === null) {
        throw new Error('the test document exposes no selection');
    }
    selection.setBaseAndExtent(run.firstChild!, anchorOffset, run.firstChild!, focusOffset);
    // The session captures a canonical selection when the browser reports one, exactly as a real drag is followed
    // by a `selectionchange` delivery.
    document.dispatchEvent(new Event('selectionchange'));

    const fixture = { session, invocations: () => invocations, container };
    staged.push(fixture);
    return fixture;
}

describe('central transaction validation (F-P3-08)', () => {
    test('a mark command over a collapsed selection is refused before the engine is reached', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        const before = s.summary();
        const beforeDiagnostics = s.diagnosticsSummary().total;

        const refused = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 1),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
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
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;

        const applied = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(applied.snapshotGeneration).toBe(generation + 1);
        // The projection is on the page here, so the caret the transaction produced is mapped and restored rather than
        // reported unmappable. What is under test is that the command reached the engine at all, which the backstop
        // would have prevented.
        expect(applied.code).toBe(null);
        expect(applied.selectionStatus).toBe('restored');
        expect(applied.detail).not.toBe('a formatting command requires a noncollapsed selection');
        expect(fixture.invocations()).toBe(1);
    });

    test('a noncollapsed selection is not refused by the backstop', () => {
        const fixture = stagedSession(0, 2);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;

        const applied = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 2),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(fixture.invocations()).toBe(1);
    });

    test('a clear-formatting command over a collapsed selection is refused too', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;

        const refused = s.transact({
            commands: markCommands(identity, 'clearMarks', 0, 1),
            gesture: 'format-clear',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('intentUnsupported');
        expect(refused.commandsApplied).toBe(0);
        expect(fixture.invocations()).toBe(0);
    });

    // ------------------------------------------------------------------ the rest of the dispatch contract
    //
    // The directive asks for proof that a malformed request cannot reach `applyTransaction()`. A document that did not
    // move is not that evidence on its own, so every case below reads the engine-invocation counter: zero invocations
    // is the proof. Each fault keeps its own code, because nothing on this path normalizes or relocates a coordinate
    // (directive §5) and the caller has to be able to tell the faults apart.

    test('a selection qualified by a snapshot generation this session no longer owns is refused', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        expect(s.open(VALID_TWO_PARAGRAPHS).ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        const refused = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: ownedSelection(identity, generation + 1, projection, 0),
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('snapshotStale');
        expect(refused.engineCode).toBe('');
        expect(refused.selectionStatus).toBe('preserved');
        expect(fixture.invocations()).toBe(0);
        expect(s.summary().snapshotIdentity).toBe(identity);
    });

    test('a selection qualified by a projection generation this session no longer has is refused', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        expect(s.open(VALID_TWO_PARAGRAPHS).ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        // A re-projection moves the projection generation only, so the selection below is stale against the projection
        // while its snapshot qualification is still current. The two faults have to stay distinguishable.
        expect(s.render()).not.toBe(null);
        expect(s.summary().projectionGeneration).toBe(projection + 1);

        const refused = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: ownedSelection(identity, generation, projection, 0),
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('staleGeneration');
        expect(fixture.invocations()).toBe(0);
    });

    test('coordinates naming a snapshot this session does not own are refused, not relocated', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        expect(s.open(VALID_TWO_PARAGRAPHS).ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;
        const foreign = 'snap-never-published';

        const refused = s.transact({
            commands: insertCommands(foreign, 'x'),
            gesture: 'type',
            selection: {
                snapshotGeneration: generation,
                projectionGeneration: projection,
                anchor: caretIn(foreign, 0),
                focus: caretIn(foreign, 0),
                direction: 'collapsed',
                collapsed: true,
            },
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('invalidPosition');
        expect(fixture.invocations()).toBe(0);
        // No substitution: the document is still the one this session opened, at the same generation.
        expect(s.summary().snapshotIdentity).toBe(identity);
        expect(s.summary().snapshotGeneration).toBe(generation);
    });

    test('a request against a projection this session has invalidated is refused', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        expect(s.open(VALID_TWO_PARAGRAPHS).ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        // Directive §3.3: a projection failure withdraws this session's editing surface. The canonical result of the
        // work already accepted is not rolled back, but nothing further may be dispatched against the stale projection.
        s.suspendEditing('the projection build failed');
        expect(s.isEditingSuspended()).toBe(true);
        expect(s.isEditing()).toBe(false);

        const refused = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: ownedSelection(identity, generation, projection, 0),
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('projectionFailed');
        expect(fixture.invocations()).toBe(0);
    });

    test('a request while the session has withdrawn its editing host is refused with its own code', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        expect(s.open(VALID_TWO_PARAGRAPHS).ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        s.setEditing(false);

        const refused = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: ownedSelection(identity, generation, projection, 0),
            origin: 'intent',
        });

        // A withdrawn editing host is a different state from a failed projection, and it keeps its own code so the
        // Playground can report why the control is inert.
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('editingDisabled');
        expect(s.isEditingSuspended()).toBe(false);
        expect(fixture.invocations()).toBe(0);
    });

    test('a request claiming a command target this session never captured is refused', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        expect(s.open(VALID_TWO_PARAGRAPHS).ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        // The request is well-formed in every other respect: the caller merely asserts that it holds a toolbar
        // command target. That assertion is not authority - only this session's own revalidated record is.
        const refused = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 2),
            gesture: 'format-mark',
            selection: ownedRange(identity, generation, projection, 0, 2),
            origin: 'command-target',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(fixture.invocations()).toBe(0);
    });

    test('a deletion over a current range reaches the engine', () => {
        const fixture = stagedSession(0, 2);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;

        const applied = s.transact({
            commands: deleteCommands(identity, 0, 2),
            gesture: 'delete-selection',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(fixture.invocations()).toBe(1);
    });

    test('a paragraph split at a caret reaches the engine', () => {
        const fixture = stagedSession(2, 2);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;

        const applied = s.transact({
            commands: splitCommands(identity, 'we-p3-split'),
            gesture: 'split-paragraph',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(fixture.invocations()).toBe(1);
    });

    // ------------------------------------------------------------------ the two properties the final review asks the dispatcher to prove directly

    test('an ordinary intent that carries no selection this session owns cannot reach the engine', () => {
        const fixture = countedSession();
        const s = fixture.session;
        s.initialize();
        s.setEditing(true);
        expect(s.open(VALID_TWO_PARAGRAPHS).ok).toBe(true);
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        const projection = s.summary().projectionGeneration;

        // Every other part of the contract holds: the generations are current, the coordinates name the snapshot in
        // force, editing is authorized and the command is well-formed. What is missing is the only thing an ordinary
        // intent is allowed to act on - the canonical selection the caret ownership gate established for it - and this
        // session has none. The command-target path is the sole route that may operate without an active native selection,
        // and it is attested by this session's own record rather than by the request's own assertion.
        const refused = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: ownedSelection(identity, generation, projection, 0),
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(refused.detail).toContain('no selection this session currently owns');
        expect(fixture.invocations()).toBe(0);
    });

    test('a projection the page has changed underneath is refused before any canonical transaction', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        const selection = s.currentSelection();
        expect(selection).not.toBe(null);

        // An unauthorized change to the published projection: this renderer did not author it, and nothing about it is
        // imported into the canonical snapshot. The bridge's projection observer has queued it, so the dispatcher has
        // to refuse the transaction rather than derive a result from a projection the page changed underneath.
        const run = fixture.container.querySelector('span');
        expect(run).not.toBe(null);
        run!.firstChild!.nodeValue = 'tampered';

        const refused = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 3),
            gesture: 'format-mark',
            selection,
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('projectionStale');
        expect(refused.detail).toContain('the projection in force has changed outside this session');
        expect(fixture.invocations()).toBe(0);
        // The canonical document is exactly as it was: the tampering stayed in the presentation layer.
        expect(s.summary().snapshotIdentity).toBe(identity);

        // Recovery is the accepted primitive: `render` re-projects the owned snapshot without re-reading any input, so the
        // tampered text is replaced from canonical text rather than imported into the snapshot. The caller places the new
        // root on the page, exactly as the Playground host's refresh does, and the coordinate is then re-read against the
        // projection now in force.
        const rendered = s.render();
        expect(rendered).not.toBe(null);
        expect(rendered!.ok).toBe(true);
        expect(rendered!.root).not.toBe(null);
        fixture.container.appendChild(rendered!.root!);
        const recovered = fixture.container.querySelector('span');
        expect(recovered).not.toBe(null);
        expect(recovered!.firstChild!.nodeValue).toBe('first');

        const native = document.getSelection();
        expect(native).not.toBe(null);
        native!.setBaseAndExtent(recovered!.firstChild!, 0, recovered!.firstChild!, 3);
        document.dispatchEvent(new Event('selectionchange'));

        const applied = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 3),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(fixture.invocations()).toBe(1);
    });

    // ------------------------------------------------------------------ the native selection has to be in force at dispatch

    test('an intent whose native selection has been removed cannot reach the engine', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        expect(s.currentSelection()).not.toBe(null);

        // The browser's selection is gone - focus left the editor, or the page collapsed it - and the `selectionchange`
        // event that would retire the session's retained selection has not been delivered yet. Every part of the contract
        // the dispatcher used to check is still current: the generations, the coordinates, the command, the authorization.
        document.getSelection()!.removeAllRanges();

        const refused = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(refused.detail).toContain('no longer the selection the browser is showing');
        expect(fixture.invocations()).toBe(0);
        expect(s.summary().snapshotIdentity).toBe(identity);
    });

    test('an intent whose native selection has moved outside the editor cannot reach the engine', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        expect(s.currentSelection()).not.toBe(null);

        // The caret the developer is looking at is now in another control entirely. The session's retained selection is
        // still generation-current, so only the native proof can refuse this request.
        const outside = document.createElement('p');
        outside.textContent = 'elsewhere';
        document.body.appendChild(outside);
        document.getSelection()!.setBaseAndExtent(outside.firstChild!, 0, outside.firstChild!, 3);

        const refused = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(refused.detail).toContain('no longer the selection the browser is showing');
        expect(fixture.invocations()).toBe(0);
        outside.remove();
    });

    test('an intent whose native selection has become a different selection cannot reach the engine', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        expect(s.currentSelection()).not.toBe(null);

        // A drag in the second paragraph whose event has not been delivered: the retained selection is a different
        // range of the same document at the same generations, which is exactly what generation checks cannot see.
        const runs = fixture.container.querySelectorAll('span');
        expect(runs.length).toBeGreaterThan(1);
        document.getSelection()!.setBaseAndExtent(runs[1].firstChild!, 0, runs[1].firstChild!, 2);

        const refused = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 3),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(refused.detail).toContain('no longer the selection the browser is showing');
        expect(fixture.invocations()).toBe(0);

        // The same request with the native selection back on the selection this session owns does reach the engine, so
        // the refusal above is the native proof rather than a blanket refusal of the ordinary path.
        const run = fixture.container.querySelector('span');
        document.getSelection()!.setBaseAndExtent(run!.firstChild!, 0, run!.firstChild!, 3);
        document.dispatchEvent(new Event('selectionchange'));

        const applied = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 3),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
            origin: 'intent',
        });
        expect(applied.ok).toBe(true);
        expect(fixture.invocations()).toBe(1);
    });
});

describe('command-target ownership at the dispatch boundary (F-P3-08)', () => {
    test('a captured command target dispatches without an active native selection', () => {
        const fixture = stagedSession();
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        const selection = s.currentSelection();
        expect(selection).not.toBe(null);
        expect(s.captureCommandTarget()).toBe(true);

        const applied = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 3),
            gesture: 'format-mark',
            selection,
            origin: 'command-target',
        });

        // The approved path still works: a toolbar command may act on its own revalidated target.
        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(fixture.invocations()).toBe(1);
    });

    test('a released command target cannot be claimed by a later request', () => {
        const fixture = stagedSession();
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        const selection = s.currentSelection();
        expect(selection).not.toBe(null);
        expect(s.captureCommandTarget()).toBe(true);

        // Cancellation releases the target. The request below is otherwise identical to the one that would have
        // dispatched, so the only thing that can refuse it is the session's own record of the target.
        s.releaseCommandTarget();

        const refused = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 3),
            gesture: 'format-mark',
            selection,
            origin: 'command-target',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(fixture.invocations()).toBe(0);
    });

    test('a command target qualified by a superseded projection generation cannot be claimed', () => {
        const fixture = stagedSession();
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        const generation = s.summary().snapshotGeneration;
        expect(s.currentSelection()).not.toBe(null);
        expect(s.captureCommandTarget()).toBe(true);

        // The document is untouched, but the projection the target was captured against is gone.
        expect(s.render()).not.toBe(null);

        // The request is current in every respect - it carries a selection qualified by the generations now in force -
        // so the only thing left that can refuse it is the session's own record of a target it no longer holds.
        const refused = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 3),
            gesture: 'format-mark',
            selection: ownedRange(identity, generation, s.summary().projectionGeneration, 0, 3),
            origin: 'command-target',
        });

        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('selectionStale');
        expect(fixture.invocations()).toBe(0);
    });

    test('the attested command-target path still dispatches once the native selection is gone', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        const identity = s.summary().snapshotIdentity!;
        expect(s.captureCommandTarget()).toBe(true);

        // The control took focus and the browser discarded the native selection. This is the state the command target
        // exists for, and it is the only state in which a request may act without a native selection: the session's own
        // record of the target is what authorizes it, so the native proof stays an exception rather than a rule.
        document.getSelection()!.removeAllRanges();

        const applied = s.transact({
            commands: markCommands(identity, 'setMarks', 0, 3),
            gesture: 'format-mark',
            selection: s.currentSelection()!,
            origin: 'command-target',
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(fixture.invocations()).toBe(1);
    });
});

// ------------------------------------------------------------------ WE-M1.4-P.4.2b-R1 F-P42b-04: composition transaction authority
//
// The editing layer builds a composition commit, but the dispatcher is the thing that decides whether the canonical
// engine runs, so the commit's authority and its shape are both verified here. Every refusal below is asserted against
// the engine invocation counter: an unauthorized composition request never reaches the canonical boundary at all.

describe('composition transaction authority (R1 F-P42b-04)', () => {
    test('an authorized commit over a collapsed caret inserts exactly once', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        expect(s.beginComposition(7)).toBe(true);
        const caret = s.currentSelection()!.focus;

        const applied = s.transact({
            commands: [{
                kind: 'insertText',
                container: caret.container,
                offset: caret.offset,
                affinity: caret.affinity,
                text: '한',
            }],
            gesture: 'insertText',
            selection: s.currentSelection()!,
            origin: 'composition',
            compositionId: 7,
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(applied.canonicalAdvanced).toBe(true);
        expect(fixture.invocations()).toBe(1);
        // The authorization is single-use: the session no longer holds a composition.
        expect(s.compositionActive()).toBe(false);
    });

    test('a replayed authorization for the composition it consumed is refused', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        s.beginComposition(7);
        const caret = s.currentSelection()!.focus;
        const commit: TransactionRequest = {
            commands: [{ kind: 'insertText', container: caret.container, offset: caret.offset,
                affinity: caret.affinity, text: '한' }],
            gesture: 'insertText',
            selection: s.currentSelection()!,
            origin: 'composition',
            compositionId: 7,
        };

        expect(s.transact(commit).ok).toBe(true);

        // The commit moved the generations, so a byte-for-byte replay is caught by the generation gate before it gets
        // anywhere near the composition branch. To test the single-use authorization itself, the replay is re-qualified
        // against the generations now in force: the only thing left that can refuse it is the record this session consumed.
        const now = s.currentSelection()!;
        const replay = s.transact({
            commands: [{ kind: 'insertText', container: now.focus.container, offset: now.focus.offset,
                affinity: now.focus.affinity, text: '한' }],
            gesture: 'insertText',
            selection: now,
            origin: 'composition',
            compositionId: 7,
        });

        expect(replay.ok).toBe(false);
        expect(replay.code).toBe('compositionCommitRefused');
        expect(fixture.invocations()).toBe(1);
    });

    test('a composition id this session never began cannot claim composition authority', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        s.beginComposition(7);
        const caret = s.currentSelection()!.focus;

        const refused = s.transact({
            commands: [{ kind: 'insertText', container: caret.container, offset: caret.offset,
                affinity: caret.affinity, text: '한' }],
            gesture: 'insertText',
            selection: s.currentSelection()!,
            origin: 'composition',
            compositionId: 8,
        });

        expect(refused.code).toBe('compositionCommitRefused');
        expect(fixture.invocations()).toBe(0);
        // The claim is consumed even when it is refused, so a mismatched id cannot be retried into a pass.
        expect(s.compositionActive()).toBe(false);
    });

    test('a composition request carrying no composition at all is refused', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        const caret = s.currentSelection()!.focus;

        const refused = s.transact({
            commands: [{ kind: 'insertText', container: caret.container, offset: caret.offset,
                affinity: caret.affinity, text: '한' }],
            gesture: 'insertText',
            selection: s.currentSelection()!,
            origin: 'composition',
            compositionId: 1,
        });

        expect(refused.code).toBe('compositionCommitRefused');
        expect(fixture.invocations()).toBe(0);
    });

    test('a deletion cannot be smuggled in under composition authority', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        s.beginComposition(7);
        const pre = s.currentSelection()!;

        const refused = s.transact({
            commands: [{ kind: 'deleteSelection', selection: { anchor: pre.anchor, focus: pre.focus } }],
            gesture: 'insertText',
            selection: pre,
            origin: 'composition',
            compositionId: 7,
        });

        expect(refused.code).toBe('compositionCommitRefused');
        expect(refused.detail).toContain('noncollapsed selection must replace');
        expect(fixture.invocations()).toBe(0);
        // The document is untouched: the selection the composition captured is still exactly what it was.
        expect(s.currentSelection()!.anchor.offset).toBe(0);
        expect(s.currentSelection()!.focus.offset).toBe(3);
    });

    test('two commands in one composition commit are refused', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        s.beginComposition(7);
        const caret = s.currentSelection()!.focus;
        const one: InsertTextCommand = { kind: 'insertText', container: caret.container, offset: caret.offset,
            affinity: caret.affinity, text: '한' };

        const refused = s.transact({
            commands: [one, one],
            gesture: 'insertText',
            selection: s.currentSelection()!,
            origin: 'composition',
            compositionId: 7,
        });

        expect(refused.code).toBe('compositionCommitRefused');
        expect(refused.detail).toContain('exactly one canonical command');
        expect(fixture.invocations()).toBe(0);
    });

    test('an insert that does not name the caret this composition captured is refused', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        s.beginComposition(7);
        const caret = s.currentSelection()!.focus;

        const refused = s.transact({
            commands: [{ kind: 'insertText', container: caret.container, offset: caret.offset + 2,
                affinity: caret.affinity, text: '한' }],
            gesture: 'insertText',
            selection: s.currentSelection()!,
            origin: 'composition',
            compositionId: 7,
        });

        expect(refused.code).toBe('compositionCommitRefused');
        expect(refused.detail).toContain('does not name the caret');
        expect(fixture.invocations()).toBe(0);
    });

    test('a replacement that does not name the selection this composition captured is refused', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        s.beginComposition(7);
        const pre = s.currentSelection()!;

        const refused = s.transact({
            commands: [{
                kind: 'replaceSelection',
                selection: { anchor: pre.anchor,
                    focus: { container: pre.focus.container, offset: 1, affinity: pre.focus.affinity } },
                text: '안',
            }],
            gesture: 'insertText',
            selection: pre,
            origin: 'composition',
            compositionId: 7,
        });

        expect(refused.code).toBe('compositionCommitRefused');
        expect(refused.detail).toContain('does not name the selection');
        expect(fixture.invocations()).toBe(0);
    });

    test('an authorized replacement over a noncollapsed selection replaces exactly once', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        s.beginComposition(7);
        const pre = s.currentSelection()!;

        const applied = s.transact({
            commands: [{ kind: 'replaceSelection', selection: { anchor: pre.anchor, focus: pre.focus }, text: '안' }],
            gesture: 'insertText',
            selection: pre,
            origin: 'composition',
            compositionId: 7,
        });

        expect(applied.ok).toBe(true);
        expect(applied.status).toBe('applied');
        expect(fixture.invocations()).toBe(1);
    });

    test('an ordinary intent cannot dispatch while a composition is held', () => {
        const fixture = stagedSession(0, 0);
        const s = fixture.session;
        s.beginComposition(7);
        const identity = s.summary().snapshotIdentity!;

        const refused = s.transact({
            commands: insertCommands(identity, 'x'),
            gesture: 'type',
            selection: s.currentSelection()!,
            origin: 'intent',
        });

        expect(refused.code).toBe('compositionActive');
        expect(fixture.invocations()).toBe(0);
    });

    test('the composing text the browser wrote into the projection is attributed to the composition', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        const run = fixture.container.querySelector('span');
        if (run === null || run.firstChild === null) {
            throw new Error('the projection must contain a text run');
        }
        // The IME writes its candidate into the text node the caret sits in, in place: no node is added, removed or
        // reattributed. That is the deviation this layer may attribute, at the generations it captured.
        run.firstChild.nodeValue = 'firstfirst';
        s.beginComposition(7);
        const pre = s.currentSelection()!;

        const applied = s.transact({
            commands: [{ kind: 'replaceSelection', selection: { anchor: pre.anchor, focus: pre.focus }, text: '안' }],
            gesture: 'insertText',
            selection: pre,
            origin: 'composition',
            compositionId: 7,
        });

        expect(applied.ok).toBe(true);
        expect(fixture.invocations()).toBe(1);
    });

    test('a structural deviation is not attributable to the IME and is still refused', () => {
        const fixture = stagedSession(0, 3);
        const s = fixture.session;
        const root = fixture.container.querySelector('.we-flow');
        if (root === null) {
            throw new Error('the projection root must be on the page');
        }
        // A node this renderer did not author, inside the observed projection. The composition exemption is scoped to
        // text-only records, so the integrity gate stands for this unchanged.
        root.appendChild(document.createElement('p'));
        s.beginComposition(7);
        const pre = s.currentSelection()!;

        const refused = s.transact({
            commands: [{ kind: 'replaceSelection', selection: { anchor: pre.anchor, focus: pre.focus }, text: '안' }],
            gesture: 'insertText',
            selection: pre,
            origin: 'composition',
            compositionId: 7,
        });

        expect(refused.code).toBe('projectionStale');
        expect(fixture.invocations()).toBe(0);
    });
});
