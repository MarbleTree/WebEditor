// @vitest-environment jsdom
// WE-M1.6-A (WP3): ordinary export, recovery export, and the boundary between them.
//
// Three boundaries stay apart here. An import is gated by the session's own import allowance. An ordinary export is
// gated by the re-import allowance of the same host configuration, because an export that cannot be put back is not
// persistence. A recovery export hands out the same canonical bytes when the accepted engine could serialize them, and
// says honestly whether they could be re-imported. None of the three is ordinary persistence: only a host
// acknowledgment moves the persisted token, and nothing in this file does it by accident.

import { afterEach, describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import {
    EditorSession,
    EngineModule,
    DEFAULT_ALLOWANCES,
    type TransferAllowances,
    DEFAULT_TRANSFER_ALLOWANCES,
    transferAllowancesOf,
    ordinaryExportBytes,
    captureExport,
    digestOf,
    ProductionEditor,
    AdapterConfiguration,
} from '../src/index';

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

function sparseDocument(chars: number): string {
    return flowDocument([{ id: 'p1', type: 'paragraph', content: [{ text: 'a'.repeat(chars) }] }]);
}

const sessions: EditorSession[] = [];

function session(overrides: Record<string, number> | null = null): EditorSession {
    const created = new EditorSession(ENGINE, overrides);
    created.initialize();
    sessions.push(created);
    return created;
}

afterEach(() => {
    for (const created of sessions.splice(0)) {
        created.dispose();
    }
});

describe('the ordinary export bound is derived from the same configuration', () => {
    test('the bound is the smaller of the export allowance and the re-import allowance', () => {
        const presentation = DEFAULT_ALLOWANCES;
        const transfer = transferAllowancesOf(null);
        expect(ordinaryExportBytes(presentation, transfer.allowances))
            .toBe(Math.min(transfer.allowances.maxDocumentExportBytes, presentation.maxImportBytes));
    });

    test('tightening the export allowance tightens the ordinary bound without touching the import gate', () => {
        const transfer = transferAllowancesOf({ maxDocumentExportBytes: 8 * 1024 });
        expect(transfer.faults.length).toBe(0);
        expect(ordinaryExportBytes(DEFAULT_ALLOWANCES, transfer.allowances)).toBe(8 * 1024);
        expect(DEFAULT_ALLOWANCES.maxImportBytes).toBe(2 * 1024 * 1024);
    });

    test('a widened export allowance is refused, so the ordinary bound cannot be loosened away', () => {
        const widened = transferAllowancesOf({ maxDocumentExportBytes: 1024 * 1024 * 1024 });
        expect(widened.faults.length).toBeGreaterThan(0);
    });

    test('an ordinary export above the bound refuses and names the gate it missed', () => {
        const s = session(null);
        s.open(sparseDocument(30_000));
        const transfer = transferAllowancesOf({ maxDocumentExportBytes: 8 * 1024 });

        const ordinary = captureExport(s, s.presentationAllowances(), transfer.allowances, false);
        expect(ordinary.ok).toBe(false);
        expect(ordinary.code).toBe('aggregateBytesExceeded');
        expect(ordinary.bytes).toBeGreaterThan(ordinary.ordinaryLimit);
        expect(ordinary.text).toBe('');
        expect(ordinary.digest).toBe('');
        // The refusal still says what will work, because a person with a large document needs to be told their bytes
        // are recoverable rather than merely that the ordinary path declined.
        expect(ordinary.detail).toContain('ordinary export bound');
    });

    test('a recovery export of the same document produces the exact canonical bytes', () => {
        const s = session(null);
        s.open(sparseDocument(30_000));
        const transfer = transferAllowancesOf({ maxDocumentExportBytes: 8 * 1024 });

        const recovery = captureExport(s, s.presentationAllowances(), transfer.allowances, true);
        expect(recovery.ok).toBe(true);
        expect(recovery.recoveryOnly).toBe(true);
        expect(recovery.text.length).toBeGreaterThan(30_000);
        expect(recovery.digest).toBe(digestOf(recovery.text));
        expect(recovery.bytes).toBe(recovery.text.length);
        // The bytes are the session's own canonical export, not a second serialization of it.
        expect(recovery.text).toBe(s.exportCanonical().text);
    });

    test('an ordinary export inside the bound is not marked recovery-only', () => {
        const s = session(null);
        s.open(sparseDocument(1_000));
        const transfer = transferAllowancesOf({ maxDocumentExportBytes: 8 * 1024 });
        const ordinary = captureExport(s, s.presentationAllowances(), transfer.allowances, false);
        expect(ordinary.ok).toBe(true);
        expect(ordinary.recoveryOnly).toBe(false);
    });
});

describe('recovery states what it can and cannot do', () => {
    test('re-import support is stated as a fact about the host configuration', () => {
        const s = session(null);
        s.open(sparseDocument(30_000));
        const transfer = transferAllowancesOf({ maxDocumentExportBytes: 8 * 1024 });
        const recovery = captureExport(s, s.presentationAllowances(), transfer.allowances, true);

        // 30 000 characters of canonical text sit inside the default import gate, so a supported re-import is a claim
        // this layer has evidence for.
        expect(recovery.reimportSupported).toBe(true);
        expect(recovery.bytes).toBeLessThanOrEqual(s.presentationAllowances().maxImportBytes);
    });

    test('a recovery capture above the import gate does not claim a supported re-import', () => {
        // The import gate is tightened below the document's canonical size. The bytes are still recoverable - the
        // engine serialized them - but this layer will not say they can be put back through this configuration.
        // Canonical text is larger than the shorthand-mark input that produced it, which is what lets one document
        // sit inside a host's import gate while its canonical form sits outside it.
        const runs: unknown[] = [];
        for (let index = 0; index < 400; index += 1) {
            runs.push({ text: 'w' + index, marks: ['bold'] });
        }
        const input = JSON.stringify({
            schema: 'djson',
            version: 2,
            minor: 0,
            layoutMode: 'flow',
            features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: runs }] }],
        });
        const s = session({ maxImportBytes: 16 * 1024 });
        const opened = s.open(input);
        expect(opened.ok, JSON.stringify(opened.findings)).toBe(true);

        const transfer = transferAllowancesOf({ maxDocumentExportBytes: 512 });
        const recovery = captureExport(s, s.presentationAllowances(), transfer.allowances, true);

        expect(recovery.ok).toBe(true);
        expect(recovery.recoveryOnly).toBe(true);
        expect(recovery.reimportSupported).toBe(false);
        expect(recovery.bytes).toBeGreaterThan(s.presentationAllowances().maxImportBytes);
    });

    test('a capture that the engine could not produce refuses atomically, with no bytes handed out', () => {
        const s = session(null);
        s.initialize();
        // No document in force: there are no canonical bytes, so the refusal carries none.
        const empty = captureExport(s, s.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, true);
        expect(empty.ok).toBe(false);
        expect(empty.code).toBe('documentRefused');
        expect(empty.text).toBe('');
        expect(empty.digest).toBe('');
        expect(empty.reimportSupported).toBe(false);

        s.dispose();
        const disposed = captureExport(s, s.presentationAllowances(), DEFAULT_TRANSFER_ALLOWANCES, true);
        expect(disposed.ok).toBe(false);
        expect(disposed.code).toBe('documentRefused');
        expect(disposed.text).toBe('');
    });
});

describe('recovery is not persistence', () => {
    function adapter(transfer: Partial<TransferAllowances> | null = null): ProductionEditor {
        return new ProductionEditor({ engine: ENGINE, transfer } as AdapterConfiguration);
    }

    // Drive a whole import through the adapter. The expected token defaults to the state actually in force, because the
    // accepted contract makes naming it mandatory once a document exists.
    function loadWholeDocument(a: ProductionEditor, source: string, expectedToken: string | null = a.changeToken()) {
        const begun = a.loadBegin(expectedToken, source.length, digestOf(source));
        const accepted = a.loadChunk(begun.transferId, 0, source);
        const committed = a.loadCommit(begun.transferId);
        return { begun, accepted, committed };
    }

    // A document the host has stored: loading it and acknowledging the token it was handed is the only way a browser-
    // local state becomes clean.
    function storeDocument(a: ProductionEditor, source: string) {
        const run = loadWholeDocument(a, source);
        return { ...run, acknowledged: run.committed.ok && a.notePersisted(run.committed.changeToken) };
    }

    test('a recovery export leaves the document dirty', () => {
        // The ordinary export bound is tightened below the document's canonical size, so the recovery path is the
        // one that has to be used.
        const a = adapter({ maxDocumentExportBytes: 8 * 1024 });
        const source = sparseDocument(30_000);
        const begun = a.loadBegin(null, source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        expect(a.loadCommit(begun.transferId).ok).toBe(true);

        expect(a.safety().dirty).toBe(true);
        expect(a.safety().persistedToken).toBe('');

        const recovery = a.recoveryExportBegin();
        expect(recovery.ok).toBe(true);
        expect(recovery.recoveryOnly).toBe(true);
        for (let index = 0; index < recovery.count; index += 1) {
            expect(a.exportChunk(recovery.transferId, index)).not.toBeNull();
        }
        expect(a.exportEnd(recovery.transferId).ok).toBe(true);

        // The bytes left the browser. The work is still not safe, and nothing here is allowed to say otherwise.
        expect(a.safety().dirty).toBe(true);
        expect(a.safety().unexportedEditsExist).toBe(false);
        expect(a.safety().persistedToken).toBe('');
    });

    test('only a persistence acknowledgment clears the dirty state', () => {
        const a = adapter();
        const source = sparseDocument(2_000);
        const begun = a.loadBegin(null, source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        expect(a.loadCommit(begun.transferId).ok).toBe(true);

        const ordinary = a.exportBegin();
        expect(ordinary.ok).toBe(true);
        // WE-M1.6-A-R1 (F-A03): an export is complete when its chunks have arrived, not when the host says it is over.
        // The earlier form of this test called exportEnd() without retrieving a single chunk, which is the defect.
        for (let index = 0; index < ordinary.count; index += 1) {
            expect(a.exportChunk(ordinary.transferId, index)).not.toBeNull();
        }
        expect(a.exportEnd(ordinary.transferId).ok).toBe(true);
        expect(a.safety().dirty).toBe(true);

        expect(a.notePersisted(ordinary.changeToken)).toBe(true);
        expect(a.safety().dirty).toBe(false);

        // A persistence acknowledgment for a state that is not the one in force is refused rather than accepted.
        expect(a.notePersisted('we-not-a-token')).toBe(false);
    });

    test('a recovery-only acknowledgment cannot clear the dirty state', () => {
        // WE-M1.6-A-R1 (F-A03): the bytes of a document above the ordinary export bound reached the host, so `exported
        // Token` is set and `unexportedEditsExist` is false. A host that now claims it stored them is claiming a step
        // its own configuration refused to accept back, so the acknowledgment is refused where it is made rather than
        // left for the caller to remember.
        const a = adapter({ maxDocumentExportBytes: 8 * 1024 });
        const source = sparseDocument(30_000);
        const begun = a.loadBegin(null, source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        expect(a.loadCommit(begun.transferId).ok).toBe(true);

        const recovery = a.recoveryExportBegin();
        expect(recovery.ok).toBe(true);
        // These bytes do sit inside this configuration's import gate, so re-import is honestly supported for them.
        // That is not the question this test asks: the ordinary path declined, the recovery path served, and a recovery
        // result is not a persistence step whatever the re-import answer happens to be.
        expect(recovery.reimportSupported).toBe(true);
        for (let index = 0; index < recovery.count; index += 1) {
            expect(a.exportChunk(recovery.transferId, index)).not.toBeNull();
        }
        expect(a.exportEnd(recovery.transferId).ok).toBe(true);
        expect(a.safety().recoveryOnlyExport).toBe(true);
        expect(a.safety().exportedToken).toBe(recovery.changeToken);

        expect(a.notePersisted(recovery.changeToken)).toBe(false);
        expect(a.safety().dirty).toBe(true);
        expect(a.safety().persistedToken).toBe('');
    });

    test('an older save acknowledgment cannot clear a newer dirty state', () => {
        // WE-M1.6-A-R1 (F-A03): the acknowledgment is token-qualified in both directions. A save that was dispatched for
        // a superseded state and arrives late must not turn the document clean, and must not undo the newer confirmation
        // either — which is why the refusal is a refusal rather than a silent no-op the caller cannot distinguish.
        const a = adapter();
        const stored = storeDocument(a, sparseDocument(1_000));
        expect(stored.committed.ok).toBe(true);
        const older = a.changeToken();
        expect(a.safety().dirty).toBe(false);

        const replaced = loadWholeDocument(a, sparseDocument(2_000));
        expect(replaced.committed.ok).toBe(true);
        const newer = a.changeToken();
        expect(newer).not.toBe(older);
        expect(a.safety().dirty).toBe(true);

        expect(a.notePersisted(older)).toBe(false);
        expect(a.safety().dirty).toBe(true);
        expect(a.safety().persistedToken).toBe(older);

        // The save the host actually performed for the state now in force is accepted, and clears the state.
        expect(a.notePersisted(newer)).toBe(true);
        expect(a.safety().dirty).toBe(false);
        expect(a.safety().persistedToken).toBe(newer);
    });

    test('browser-local recovery works with no host connection at all', () => {
        const a = adapter();
        const source = sparseDocument(2_000);
        const begun = a.loadBegin(null, source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        expect(a.loadCommit(begun.transferId).ok).toBe(true);

        // No attach, no painter, no host: the bytes are produced inside the browser.
        a.noteHostConnectionState('lost');
        const recovered = a.recoverLocal();
        expect(recovered.ok).toBe(true);
        expect(recovered.text).toBe(a.recoverLocal().text);
        expect(recovered.digest).toBe(digestOf(recovered.text));
        expect(a.safety().dirty).toBe(true);
    });
});
