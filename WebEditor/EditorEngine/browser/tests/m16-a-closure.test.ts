// @vitest-environment jsdom
// WE-M1.6-A-R1 targeted architectural closure: the browser-side closure conditions.
//
// C01 - the identical-replacement decision is taken about the document in force, not about the bytes that first arrived
// for it, so an intentional replacement of an edited document is authorized rather than refused as a no-op.
// C02 - a persistence acknowledgment for a state the person has edited is credited only against a completed ordinary
// export of that same state, and a receiver report that disagrees with the exported bytes refuses it.
// C03 - a transfer that ends on a definite refusal releases its buffers and its ownership of this instance at the same
// moment, and the bounded terminal receipt is what keeps a late request against it answerable.
//
// Editing here is real canonical editing: at the session layer through the transaction dispatcher with the caret the
// page shows, and at the adapter layer through a `beforeinput` dispatched at a node this projection stamped.
//
// @see Docs/v2/milestones/WE-M1.6-A-R1-Completion.md

import { afterEach, describe, expect, test } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import {
    EditorSession,
    EngineModule,
    ProductionEditor,
    AdapterConfiguration,
    digestOf,
    utf8Length,
    type ReplacementAuthorization,
    type TransferAllowances,
    type PresentationAllowances,
} from '../src/index';
import type { InsertTextCommand } from '../../src/transactions/types';

const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

function flowDocument(blocks: { id: string; type: string; content: unknown[] }[]): string {
    return JSON.stringify({
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks }],
    });
}

function paragraph(id: string, text: string): { id: string; type: string; content: unknown[] } {
    return { id, type: 'paragraph', content: [{ text }] };
}

function sparseDocument(chars: number): string {
    return flowDocument([paragraph('p1', 'a'.repeat(chars))]);
}

const SMALL = flowDocument([paragraph('p1', 'first paragraph'), paragraph('p2', 'second paragraph')]);
const OTHER = flowDocument([paragraph('p1', 'a completely different document')]);
// The payload `newEmpty` establishes: one section holding one empty paragraph, which is a supported caret target.
const EMPTY = flowDocument([{ id: 'p1', type: 'paragraph', content: [] }]);

type BlockPath = { container: string; index: number }[];
const BLOCK0: BlockPath = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

function insertAt(identity: string, path: BlockPath, offset: number, text: string): InsertTextCommand[] {
    return [{ kind: 'insertText', container: { snapshotId: identity, path }, offset,
        affinity: 'downstream', text }];
}

// ---------------------------------------------------------------------------
// Rigs
//
// Two of them, because the closure conditions bite at two layers. The session rig is the one the accepted history suite
// uses: a projection on the page, selection listeners attached, and a caret the page actually shows, which is what lets
// `transact` be a real keystroke rather than a scripted command. The adapter rig is the production surface itself, and
// its keystroke is a `beforeinput` at a node this projection stamped - the only route into a production document that
// does not go through the host.
// ---------------------------------------------------------------------------

const staged: { session: EditorSession; container: HTMLElement }[] = [];

function stagedSession(overrides: Partial<PresentationAllowances> | null = null):
    { session: EditorSession; container: HTMLElement } {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const session = new EditorSession(ENGINE, overrides);
    session.initialize();
    session.setProjectionPainter((root) => {
        if (root !== null) {
            container.replaceChildren(root);
        }
    });
    session.setEditing(true);
    const fixture = { session, container };
    staged.push(fixture);
    return fixture;
}

function openInto(fixture: { session: EditorSession; container: HTMLElement }, source: string | null): void {
    const opened = source === null ? fixture.session.newEmpty(null) : fixture.session.open(source);
    if (!opened.ok || opened.render === null || opened.render.root === null) {
        throw new Error('the staged session must open a document: ' + String(opened.code));
    }
    fixture.container.replaceChildren(opened.render.root);
    if (!fixture.session.attachSelection(document)) {
        throw new Error('the selection listeners must attach');
    }
    showCaret(fixture.container, -1);
}

/** Put the caret the page shows at `offset` inside the first text run, or inside an empty block when there is none. */
function showCaret(container: HTMLElement, offset: number): void {
    const selection = document.getSelection();
    if (selection === null) {
        throw new Error('the test document exposes no selection');
    }
    const run = container.querySelector('span');
    if (run !== null && run.firstChild !== null) {
        const end = offset < 0 ? (run.firstChild.textContent ?? '').length : offset;
        selection.setBaseAndExtent(run.firstChild, end, run.firstChild, end);
    } else {
        const block = container.querySelector('[data-we-id="p1"]') ?? container.firstElementChild;
        if (block === null) {
            throw new Error('the projection exposes no block to place a caret in');
        }
        selection.setBaseAndExtent(block, 0, block, 0);
    }
    document.dispatchEvent(new Event('selectionchange'));
}

/** One keystroke through the session's own dispatcher, at the caret the page currently shows. */
function typeInto(session: EditorSession, text: string): void {
    const selection = session.currentSelection();
    if (selection === null) {
        throw new Error('the staged session must own a caret');
    }
    const identity = session.summary().snapshotIdentity;
    if (identity === null) {
        throw new Error('the staged session must hold a snapshot');
    }
    const outcome = session.transact({
        commands: insertAt(identity, BLOCK0, selection.anchor.offset, text),
        gesture: 'type',
        selection,
        origin: 'intent',
    });
    if (!outcome.ok) {
        throw new Error('the staged keystroke must commit: ' + outcome.code);
    }
}

const adapters: ProductionEditor[] = [];

function adapter(transfer: Partial<TransferAllowances> | null = null,
    allowances: Partial<PresentationAllowances> | null = null): ProductionEditor {
    const created = new ProductionEditor({ engine: ENGINE, transfer, allowances } as AdapterConfiguration);
    adapters.push(created);
    return created;
}

function attached(transfer: Partial<TransferAllowances> | null = null,
    allowances: Partial<PresentationAllowances> | null = null):
    { adapter: ProductionEditor; container: HTMLElement } {
    const created = adapter(transfer, allowances);
    const container = document.createElement('div');
    document.body.appendChild(container);
    if (!created.attach((root) => {
        if (root !== null) {
            container.replaceChildren(root);
        }
    }, document)) {
        throw new Error('the adapter must attach');
    }
    // The host reports a working connection, which is the event that resumes editing to the authorized mode.
    created.noteHostConnectionState('connected');
    return { adapter: created, container };
}

function loadWholeDocument(a: ProductionEditor, source: string,
    expectedToken: string | null = a.changeToken(), discard = false) {
    const begun = a.loadBegin(expectedToken, utf8Length(source), digestOf(source), discard);
    const accepted = a.loadChunk(begun.transferId, 0, source);
    const committed = a.loadCommit(begun.transferId);
    return { begun, accepted, committed };
}

function storeDocument(a: ProductionEditor, source: string) {
    const run = loadWholeDocument(a, source);
    return { ...run, acknowledged: run.committed.ok && a.notePersisted(run.committed.changeToken) };
}

function receiptOutcome(a: ProductionEditor, operationId: string): string {
    const lookup = a.operationReceipt(operationId);
    return lookup.found ? lookup.receipt.outcome : 'notFound';
}

/** One keystroke on the production surface: a `beforeinput` at a node this projection stamped. */
function typeOnto(fixture: { adapter: ProductionEditor; container: HTMLElement }, text: string): void {
    const run = fixture.container.querySelector('span');
    if (run === null || run.firstChild === null) {
        throw new Error('the production projection must contain a text run');
    }
    const selection = document.getSelection();
    if (selection === null) {
        throw new Error('the test document exposes no selection');
    }
    const end = (run.firstChild.textContent ?? '').length;
    selection.setBaseAndExtent(run.firstChild, end, run.firstChild, end);
    document.dispatchEvent(new Event('selectionchange'));
    run.dispatchEvent(new InputEvent('beforeinput', {
        inputType: 'insertText',
        data: text,
        cancelable: true,
        bubbles: true,
    }));
}

/** A document too large for one message, stored by the host in the chunks its own transport allows. */
function storeInChunks(a: ProductionEditor, source: string, chunkChars: number) {
    const begun = a.loadBegin(a.changeToken(), utf8Length(source), digestOf(source));
    if (!begun.ok) {
        return { begun, acknowledged: false };
    }
    let index = 0;
    for (let start = 0; start < source.length; start += chunkChars) {
        const accepted = a.loadChunk(begun.transferId, index, source.slice(start, start + chunkChars));
        if (!accepted.ok) {
            return { begun, acknowledged: false };
        }
        index += 1;
    }
    const committed = a.loadCommit(begun.transferId);
    return { begun, committed, acknowledged: committed.ok && a.notePersisted(committed.changeToken) };
}

/** Hand every chunk of an open export to the caller, in order. */
function deliverAll(a: ProductionEditor, transferId: string, count: number): number {
    let delivered = 0;
    for (let index = 0; index < count; index += 1) {
        if (a.exportChunk(transferId, index) !== null) {
            delivered += 1;
        }
    }
    return delivered;
}

afterEach(() => {
    for (const created of adapters.splice(0)) {
        created.dispose();
    }
    for (const fixture of staged.splice(0)) {
        fixture.session.dispose();
        fixture.container.remove();
    }
    const selection = document.getSelection();
    if (selection !== null) {
        selection.removeAllRanges();
    }
});

// ===========================================================================
// C01 - the identical-replacement decision is about the document in force
// ===========================================================================

describe('C01: intentional replacement against the current change token', () => {

    // The session's replacement authorization, in the shape the accepted CP0-R1 C02 contract states it.
    function authorize(expectedToken: string | null, discard = false): ReplacementAuthorization {
        return {
            expectedChangeToken: expectedToken,
            requireDistinctDocument: true,
            discardUnexportedEdits: discard,
        };
    }

    // The scenario the Project Lead named: an empty document, real editing, then New Document authorized against the
    // token that editing just produced. The old decision compared the incoming bytes with the digest of the payload that
    // first arrived for this document - which for a new empty document is the empty canonical form, so the request was
    // refused as a no-op even though the document in force had been edited.
    test('an edited empty document is replaced by a new empty document when the request is authorized', () => {
        const fixture = stagedSession();
        openInto(fixture, null);
        const emptyCanonical = fixture.session.exportCanonical().text;

        typeInto(fixture.session, 'typed');
        const token = fixture.session.changeToken();
        expect(fixture.session.documentSafety().dirty).toBe(true);

        const outcome = fixture.session.newEmpty(authorize(token, true));

        expect(outcome.ok).toBe(true);
        expect(outcome.code).toBeNull();
        expect(fixture.session.exportCanonical().text).toBe(emptyCanonical);
        // The replacement is a fresh document: the earlier keystroke is no longer undoable in it, and the new state is
        // the one this boundary established, which is what the persistence attestation is allowed to rest on.
        expect(fixture.session.historyAvailability().undoGroups).toBe(0);
        expect(fixture.session.documentSafety().editedSinceLoad).toBe(false);
        expect(fixture.session.documentSafety().loadedToken).toBe(fixture.session.changeToken());
    });

    // The other half of the same misjudgement: reloading the payload a document was loaded from, after editing, is an
    // intentional reload rather than a duplicate of a request that already completed.
    test('an edited document may be reloaded from the payload it was originally loaded from', () => {
        const fixture = stagedSession();
        openInto(fixture, SMALL);
        const originalCanonical = fixture.session.exportCanonical().text;

        typeInto(fixture.session, 'typed');
        const token = fixture.session.changeToken();

        const outcome = fixture.session.open(SMALL, authorize(token, true));

        expect(outcome.ok).toBe(true);
        expect(fixture.session.exportCanonical().text).toBe(originalCanonical);
        expect(fixture.session.exportCanonical().text).not.toContain('typed');
    });

    // The case the old code actually missed in the other direction: the document in force is canonically identical to
    // the incoming payload even though that payload is not what first arrived for it. Comparing the incoming bytes with
    // the loaded payload digest would have let this through as a fresh replacement.
    test('a replacement identical to the document in force is refused as a no-op', () => {
        const fixture = stagedSession();
        openInto(fixture, SMALL);

        const first = fixture.session.open(OTHER, authorize(fixture.session.changeToken(), true));
        expect(first.ok).toBe(true);

        const canonical = fixture.session.exportCanonical().text;
        expect(canonical).toContain('completely different');

        const second = fixture.session.open(canonical, authorize(fixture.session.changeToken(), true));
        expect(second.ok).toBe(false);
        expect(second.code).toBe('identicalReplacement');
        expect(fixture.session.exportCanonical().text).toBe(canonical);
    });

    // An unedited document reloaded from its own payload is still the duplicate case the accepted gate protects.
    test('an unedited document reloaded from its own payload stays refused', () => {
        const fixture = stagedSession();
        openInto(fixture, SMALL);
        const canonical = fixture.session.exportCanonical().text;

        const outcome = fixture.session.open(SMALL, authorize(fixture.session.changeToken(), true));
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('identicalReplacement');
        expect(fixture.session.exportCanonical().text).toBe(canonical);
    });

    // The refusals have to keep refusing, and keep the document exactly as it was.
    test('a stale token preserves the edited document and its history', () => {
        const fixture = stagedSession();
        openInto(fixture, SMALL);

        typeInto(fixture.session, 'typed');
        const before = {
            canonical: fixture.session.exportCanonical().text,
            token: fixture.session.changeToken(),
            undoGroups: fixture.session.historyAvailability().undoGroups,
            snapshotGeneration: fixture.session.summary().snapshotGeneration,
            projectionGeneration: fixture.session.summary().projectionGeneration,
            dirty: fixture.session.documentSafety().dirty,
        };

        const outcome = fixture.session.newEmpty(authorize('we-00000000-00000000', true));

        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('staleExpectedToken');
        expect(fixture.session.exportCanonical().text).toBe(before.canonical);
        expect(fixture.session.changeToken()).toBe(before.token);
        expect(fixture.session.historyAvailability().undoGroups).toBe(before.undoGroups);
        expect(fixture.session.summary().snapshotGeneration).toBe(before.snapshotGeneration);
        expect(fixture.session.summary().projectionGeneration).toBe(before.projectionGeneration);
        expect(fixture.session.documentSafety().dirty).toBe(before.dirty);
    });

    test('an authorized token without discard authorization preserves the edited document', () => {
        const fixture = stagedSession();
        openInto(fixture, SMALL);

        typeInto(fixture.session, 'typed');

        const outcome = fixture.session.newEmpty(authorize(fixture.session.changeToken(), false));
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('discardUnauthorized');
        expect(fixture.session.exportCanonical().text).toContain('typed');
        expect(fixture.session.documentSafety().dirty).toBe(true);
    });

    // The same boundary seen from the production surface, where the incoming payload is the document's own canonical
    // bytes read back out of it.
    test('the adapter refuses to re-import the canonical bytes of the document in force', () => {
        const fixture = attached();
        const a = fixture.adapter;
        const loaded = storeDocument(a, SMALL);
        expect(loaded.committed.ok).toBe(true);

        const recovered = a.recoverLocal();
        expect(recovered.ok).toBe(true);

        const replay = loadWholeDocument(a, recovered.text, a.changeToken(), true);
        expect(replay.begun.ok).toBe(true);
        expect(replay.accepted.ok).toBe(true);
        expect(replay.committed.ok).toBe(false);
        expect(replay.committed.code).toBe('identicalReplacement');
        // The document the person was looking at is still the one in force, and the retired import owns no slot.
        expect(a.recoverLocal().text).toBe(recovered.text);
        expect(a.loadBegin(a.changeToken(), utf8Length(OTHER), digestOf(OTHER), true).ok).toBe(true);
    });

    test('the adapter accepts an intentional reload with the current token and discard', () => {
        const fixture = attached();
        const a = fixture.adapter;
        expect(storeDocument(a, SMALL).committed.ok).toBe(true);
        expect(a.recoverLocal().text).toContain('first paragraph');

        const outcome = loadWholeDocument(a, OTHER, a.changeToken(), true);
        expect(outcome.committed.ok).toBe(true);
        expect(a.recoverLocal().text).toContain('completely different');
    });
});

// ===========================================================================
// C02 - a persistence acknowledgment is credited only against the export behind it
// ===========================================================================

describe('C02: persistence acknowledgment qualification', () => {

    // A production instance holding a document the host has stored, with one real keystroke on top of it. The distinction
    // C02 draws only exists once there is an edited state someone could claim to have saved, so every case below starts
    // here rather than at a bare token.
    function edited(): { adapter: ProductionEditor; container: HTMLElement; token: string } {
        const fixture = attached();
        expect(storeDocument(fixture.adapter, SMALL).acknowledged).toBe(true);
        expect(fixture.adapter.safety().dirty).toBe(false);
        typeOnto(fixture, 'typed');
        return { ...fixture, token: fixture.adapter.changeToken() };
    }

    test('editing alone leaves nothing that can be acknowledged', () => {
        const e = edited();
        expect(e.adapter.safety().editedSinceLoad).toBe(true);
        expect(e.adapter.safety().ordinaryExportedToken).toBe('');

        // The token is current, and that used to be enough. It is not evidence that the bytes ever left the browser.
        expect(e.adapter.notePersisted(e.token)).toBe(false);
        expect(e.adapter.safety().dirty).toBe(true);
        expect(e.adapter.safety().persistedToken).not.toBe(e.token);
    });

    test('an ordinary export that never finished its chunks cannot be acknowledged', () => {
        const fixture = attached(null, { maxInteropResponseBytes: 4 * 1024 });
        const a = fixture.adapter;
        expect(storeInChunks(a, sparseDocument(7_000), 3_000).acknowledged).toBe(true);
        typeOnto(fixture, 'x');
        const token = a.changeToken();

        const begun = a.exportBegin();
        expect(begun.ok).toBe(true);
        expect(begun.count).toBeGreaterThan(1);
        expect(a.exportChunk(begun.transferId, 0)).not.toBeNull();

        const ended = a.exportEnd(begun.transferId);
        expect(ended.ok).toBe(false);
        expect(ended.code).toBe('transferIncomplete');
        expect(a.safety().ordinaryExportedToken).toBe('');
        expect(a.notePersisted(token, ended.bytes, ended.digest)).toBe(false);
        expect(a.safety().dirty).toBe(true);
    });

    test('an ordinary export the host cancelled cannot be acknowledged', () => {
        const e = edited();
        const begun = e.adapter.exportBegin();
        expect(begun.ok).toBe(true);

        const ended = e.adapter.exportCancel(begun.transferId, 'the host stopped mid-delivery');
        expect(ended.ok).toBe(false);
        expect(ended.code).toBe('transferRetired');
        expect(e.adapter.safety().ordinaryExportedToken).toBe('');
        expect(e.adapter.notePersisted(e.token)).toBe(false);
        expect(e.adapter.safety().dirty).toBe(true);
    });

    test('an ordinary export refused by the configured bound cannot be acknowledged', () => {
        const fixture = attached({ maxDocumentExportBytes: 8 * 1024 });
        const a = fixture.adapter;
        expect(storeInChunks(a, sparseDocument(30_000), 20_000).acknowledged).toBe(true);
        typeOnto(fixture, 'x');
        const token = a.changeToken();

        const begun = a.exportBegin();
        expect(begun.ok).toBe(false);
        expect(begun.code).toBe('aggregateBytesExceeded');
        expect(a.safety().ordinaryExportedToken).toBe('');
        expect(a.notePersisted(token)).toBe(false);
        expect(a.safety().dirty).toBe(true);
        // The refusal promises the bytes are still recoverable, and that is what it does: recovery, not persistence.
        const recovered = a.recoverLocal();
        expect(recovered.ok).toBe(true);
        expect(recovered.recoveryOnly).toBe(true);
        expect(a.safety().dirty).toBe(true);
    });

    test('a receiver report that disagrees with the exported bytes is refused', () => {
        const e = edited();
        const a = e.adapter;
        const begun = a.exportBegin();
        expect(begun.ok).toBe(true);
        expect(deliverAll(a, begun.transferId, begun.count)).toBe(begun.count);

        const ended = a.exportEnd(begun.transferId);
        expect(ended.ok).toBe(true);
        expect(a.safety().ordinaryExportedToken).toBe(e.token);

        // Both halves of the receiver's report are checked against what this browser measured for the bytes it handed
        // out, so a host that wrote something else cannot turn that into a clean document.
        expect(a.notePersisted(e.token, ended.bytes + 1, ended.digest)).toBe(false);
        expect(a.notePersisted(e.token, ended.bytes, '0000000000000000')).toBe(false);
        expect(a.safety().dirty).toBe(true);

        expect(a.notePersisted(e.token, ended.bytes, ended.digest)).toBe(true);
        expect(a.safety().dirty).toBe(false);
        expect(a.safety().persistedToken).toBe(e.token);
    });

    test('a completed ordinary export qualifies the acknowledgment', () => {
        const e = edited();
        const a = e.adapter;
        const begun = a.exportBegin();
        expect(begun.ok).toBe(true);
        expect(deliverAll(a, begun.transferId, begun.count)).toBe(begun.count);
        expect(a.exportEnd(begun.transferId).ok).toBe(true);

        expect(a.notePersisted(e.token)).toBe(true);
        expect(a.safety().dirty).toBe(false);
        expect(a.safety().persistedToken).toBe(e.token);
    });

    // The separately defined case the contract keeps apart from all of the above: the host reporting its own storage of
    // a document it just handed this browser. No export is involved, and none can be required.
    test('the initial loaded document may be acknowledged with no export at all', () => {
        const fixture = attached();
        const a = fixture.adapter;
        const run = loadWholeDocument(a, SMALL, null);
        expect(run.committed.ok).toBe(true);
        expect(a.safety().ordinaryExportedToken).toBe('');

        expect(a.notePersisted(run.committed.changeToken)).toBe(true);
        expect(a.safety().dirty).toBe(false);
        expect(a.safety().loadedToken).toBe(run.committed.changeToken);
    });

    test('an older acknowledgment arriving after further editing does not clear the newer state', () => {
        const fixture = attached();
        const a = fixture.adapter;
        const run = loadWholeDocument(a, SMALL, null);
        expect(a.notePersisted(run.committed.changeToken)).toBe(true);
        const older = run.committed.changeToken;

        typeOnto(fixture, 'typed');
        expect(a.changeToken()).not.toBe(older);

        expect(a.notePersisted(older)).toBe(false);
        expect(a.safety().persistedToken).toBe(older);
        expect(a.safety().dirty).toBe(true);
    });

    test('a recovery-only export never qualifies as persistence', () => {
        const fixture = attached({ maxDocumentExportBytes: 8 * 1024 });
        const a = fixture.adapter;
        expect(storeInChunks(a, sparseDocument(30_000), 20_000).acknowledged).toBe(true);
        const stored = a.safety().persistedToken;
        typeOnto(fixture, 'x');
        const token = a.changeToken();

        const begun = a.recoveryExportBegin();
        expect(begun.ok).toBe(true);
        expect(begun.recoveryOnly).toBe(true);
        expect(deliverAll(a, begun.transferId, begun.count)).toBe(begun.count);

        const ended = a.exportEnd(begun.transferId);
        expect(ended.ok).toBe(true);
        // The bytes did go out, so the exported token moved - and the snapshot says on its own that this was recovery.
        expect(a.safety().recoveryOnlyExport).toBe(true);
        expect(a.safety().ordinaryExportedToken).toBe('');
        expect(a.notePersisted(token, ended.bytes, ended.digest)).toBe(false);
        expect(a.safety().dirty).toBe(true);
        expect(a.safety().persistedToken).toBe(stored);
    });
});

// ===========================================================================
// C03 - a terminally refused transfer releases its buffers and its ownership at once
// ===========================================================================

describe('C03: terminal transfer cleanup and bounded receipts', () => {

    // A transfer that ended on the out-of-order refusal, with nothing else asked of it. Every case below reads the state
    // of an instance that has already finished with a transfer, which is the situation an earlier revision left the
    // host to clean up before it could start the next one.
    function refused(payload: string = 'x'): { adapter: ProductionEditor; container: HTMLElement; transferId: string; operationId: string } {
        const fixture = attached();
        const begun = fixture.adapter.loadBegin(null, utf8Length(SMALL), digestOf(SMALL));
        expect(begun.ok).toBe(true);
        const outOfOrder = fixture.adapter.loadChunk(begun.transferId, 1, payload);
        expect(outOfOrder.ok).toBe(false);
        expect(outOfOrder.code).toBe('chunkOutOfOrder');
        expect(outOfOrder.phase).toBe('retired');
        return { ...fixture, transferId: begun.transferId, operationId: begun.operationId };
    }

    test('a new transfer can begin after a terminal refusal with no cleanup request', () => {
        const e = refused();
        const a = e.adapter;

        // No cancel, no commit, no resource release: the slot is already free, because retiring the import ended its
        // ownership of this instance at the same moment it released its buffers.
        const second = a.loadBegin(a.changeToken(), utf8Length(OTHER), digestOf(OTHER));
        expect(second.ok).toBe(true);
        expect(second.transferId).not.toBe(e.transferId);
        expect(a.loadChunk(second.transferId, 0, OTHER).ok).toBe(true);
        expect(a.loadCommit(second.transferId).ok).toBe(true);
        expect(a.recoverLocal().text).toContain('completely different');
    });

    test('a late step against the retired identity names the refusal that ended it', () => {
        const e = refused();
        const a = e.adapter;

        const lateChunk = a.loadChunk(e.transferId, 0, SMALL);
        expect(lateChunk.ok).toBe(false);
        expect(lateChunk.code).toBe('transferRetired');
        expect(lateChunk.phase).toBe('retired');
        expect(lateChunk.detail).toContain('chunkOutOfOrder');

        const lateCommit = a.loadCommit(e.transferId);
        expect(lateCommit.ok).toBe(false);
        expect(lateCommit.code).toBe('transferRetired');
        // The receipt was finalized when the transfer retired, so it is not left open for a terminal step the host
        // will never take, and it cannot be rewritten into a publication by the late commit above.
        expect(receiptOutcome(a, e.operationId)).toBe('refused');
    });

    test('a chunk beyond the declared payload retires the transfer without publishing it', () => {
        const fixture = attached();
        const a = fixture.adapter;
        expect(storeDocument(a, SMALL).acknowledged).toBe(true);
        const before = a.recoverLocal().text;

        const begun = a.loadBegin(a.changeToken(), utf8Length(OTHER), digestOf(OTHER));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, OTHER).ok).toBe(true);

        // The declared payload is whole, so a further message does not belong to this transfer at all. It used to be
        // answered as an unknown transfer while the import stayed complete, which let a later commit publish a document
        // the host had just contradicted.
        const extra = a.loadChunk(begun.transferId, 1, 'a chunk outside the payload');
        expect(extra.ok).toBe(false);
        expect(extra.code).toBe('chunkCountExceeded');
        expect(extra.phase).toBe('retired');

        const committed = a.loadCommit(begun.transferId);
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('transferRetired');
        expect(receiptOutcome(a, begun.operationId)).toBe('refused');
        expect(a.recoverLocal().text).toBe(before);
    });

    test('a repeat of a chunk already taken is named as a duplicate and retires the transfer', () => {
        const fixture = attached();
        const a = fixture.adapter;
        const begun = a.loadBegin(null, utf8Length(SMALL), digestOf(SMALL));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, SMALL).ok).toBe(true);

        const repeat = a.loadChunk(begun.transferId, 0, SMALL);
        expect(repeat.ok).toBe(false);
        expect(repeat.code).toBe('chunkDuplicate');
        expect(repeat.phase).toBe('retired');
        expect(a.loadCommit(begun.transferId).code).toBe('transferRetired');
        expect(receiptOutcome(a, begun.operationId)).toBe('refused');
    });

    test('a definite refusal at the start of a transfer closes its receipt too', () => {
        const fixture = attached();
        const a = fixture.adapter;

        // A declaration this configuration cannot accept is as terminal as a bad chunk: no message of this payload can
        // arrive, so leaving the receipt unknown would be waiting on a step the host will never take.
        const begun = a.loadBegin(null, 999_999_999, digestOf(SMALL));
        expect(begun.ok).toBe(false);
        expect(begun.code).toBe('aggregateBytesExceeded');
        expect(receiptOutcome(a, begun.operationId)).toBe('refused');
        expect(a.loadChunk(begun.transferId, 0, SMALL).code).toBe('transferRetired');

        const second = a.loadBegin(null, utf8Length(SMALL), digestOf(SMALL));
        expect(second.ok).toBe(true);
        expect(a.loadCommit(a.loadChunk(second.transferId, 0, SMALL).transferId).ok).toBe(true);
    });

    // The receipt window has to stay a window. Four hundred transfers is far past anything a person can have started
    // and not reconciled, and it is the case that separates a bounded store from a ledger that grows with the session.
    test('the terminal receipts stay bounded however many transfers the session runs', () => {
        const a = attached().adapter;
        const transfers = 400;
        let oldestId = '';
        let newestId = '';

        for (let index = 0; index < transfers; index += 1) {
            const begun = a.loadBegin(null, utf8Length(SMALL), digestOf(SMALL));
            expect(begun.ok).toBe(true);
            if (index === 0) {
                oldestId = begun.transferId;
            }
            newestId = begun.transferId;
            expect(a.loadChunk(begun.transferId, 1, 'x').code).toBe('chunkOutOfOrder');
        }

        const accounting = a.transferReceiptAccounting();
        expect(accounting.retained).toBeLessThanOrEqual(accounting.window);
        expect(accounting.window).toBe(64);
        expect(accounting.retained).toBe(64);
        expect(accounting.retired).toBe(transfers - 64);
        expect(accounting.mintedUpTo).toBe(transfers);
        // The identities that aged out are named by the window's own floor, so a host can tell an evicted receipt from
        // one that was never minted.
        expect(accounting.retainedFrom).toBe(transfers - 63);

        // An identity that has aged out is an unknown, never an invented refusal and never a success.
        expect(a.loadChunk(oldestId, 0, SMALL).code).toBe('transferUnknown');
        // The newest one is still owned as an answer.
        expect(a.loadChunk(newestId, 0, SMALL).code).toBe('transferRetired');

        // And the operation ledger beside it stayed a window too: two scalars and a handful of records per transfer,
        // not a record per transfer for the life of the session.
        expect(a.retainedReceipts().length).toBeLessThanOrEqual(64);
    });

    // A cancellation is the one abnormal end that is not a definite refusal this browser established about the payload,
    // so it must not become a terminal receipt: the honest answer about a cancelled transfer's identity is that nothing
    // further is known about it.
    test('a cancellation is not recorded as a terminal refusal', () => {
        const a = attached().adapter;
        const begun = a.loadBegin(null, utf8Length(SMALL), digestOf(SMALL));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, SMALL).ok).toBe(true);

        const cancelled = a.loadCancel(begun.transferId, 'the person pressed Escape');
        expect(cancelled.ok).toBe(false);
        expect(receiptOutcome(a, begun.operationId)).toBe('cancelled');

        expect(a.loadChunk(begun.transferId, 1, 'x').code).toBe('transferUnknown');
        expect(a.loadCommit(begun.transferId).code).toBe('transferUnknown');
        expect(a.exportEnd(begun.transferId).code).toBe('transferUnknown');
    });

    // What is deliberately NOT covered here: the `budgetUnavailable` branch of `loadBegin` and `beginExport`. The chunk
    // budget is derived from the measured protocol envelope and the effective response allowance, and the resolver clamps
    // that allowance up to the reviewed 4 KiB floor, which is far above the envelope's own overhead - so no host
    // configuration this contract permits can produce an unavailable budget. The receipt finalization on that branch is
    // defensive, and the case above covers the definite refusals a configured host can actually reach at the start of a
    // transfer. Claiming a test for the unreachable branch would overstate the evidence.
});
