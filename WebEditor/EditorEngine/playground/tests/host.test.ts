// @vitest-environment jsdom
// WE-M1.4-P.1 (WP5): the Playground host's document controls.
//
// The host is the layer the Blazor page drives, so what has to hold here is that every control returns a JSON-safe
// record, that a refusal never disturbs the document the developer was looking at, and that taking the host off the
// page releases everything it claimed. The engine is the real one, injected exactly as the published artifact does it.

import { describe, test, expect, afterEach } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition } from '../../src/index';
import { PlaygroundHost, HOST_ALLOWANCES, OPEN_INPUT_ID, FILE_INPUT_ID, PROBE_INPUT_ID, fitFindingsList, fitTextResponse, OUTCOME_WRAPPER_BYTES } from '../src/host';
import { MIN_INTEROP_RESPONSE_BYTES, utf8Length } from '../../browser/src/index';
import { projectInspectorJson } from '../src/inspectorJson';

const ENGINE = { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition };

const VALID_EMPTY = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [] }] }],
});

const VALID_TWO = JSON.stringify({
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

const INVALID = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'not-a-block-type', content: [] }] }],
});

function attachedHost(overrides: Record<string, number> | null = null): { host: PlaygroundHost; container: HTMLElement } {
    const host = new PlaygroundHost(ENGINE, overrides);
    const container = document.createElement('div');
    container.id = 'we-playground-stage';
    document.body.appendChild(container);
    expect(host.attach(container)).toBe(true);
    return { host, container };
}

describe('attachment', () => {
    test('attach claims the container, installs the renderer stylesheet and registers the engine root', () => {
        const before = registeredRootCount();
        const { host } = attachedHost();
        expect(registeredRootCount()).toBe(before + 1);
        expect(document.querySelectorAll('style[data-we-renderer="flow"]').length).toBe(1);
        expect(host.summary().attached).toBe(true);
        expect(host.summary().engineRootRegistered).toBe(true);
    });

    test('a second attach of the same host does not take a second container', () => {
        const { host } = attachedHost();
        const other = document.createElement('div');
        expect(host.attach(other)).toBe(false);
        expect(host.summary().attached).toBe(true);
    });

    test('the stylesheet is installed once however many hosts attach', () => {
        const first = attachedHost().host;
        const second = new PlaygroundHost(ENGINE);
        const container = document.createElement('div');
        document.body.appendChild(container);
        second.attach(container);
        expect(document.querySelectorAll('style[data-we-renderer="flow"]').length).toBe(1);
    });

    test('a module that is not the engine is rejected at construction', () => {
        expect(() => new PlaygroundHost({} as never, null)).toThrow(TypeError);
    });
});

describe('document controls', () => {
    test('New produces a valid empty document through the canonical boundary', () => {
        const { host } = attachedHost();
        const outcome = host.newDocument();
        expect(outcome.ok).toBe(true);
        expect(outcome.detail).toBe('created a valid empty document');
        expect(outcome.code).toBeNull();
        expect(outcome.classification).toBe('accepted');
        expect(outcome.snapshotGeneration).toBe(1);
        expect(host.summary().hasDocument).toBe(true);
        expect(host.summary().snapshotIdentity).toMatch(/^snapshot:/);
    });

    test('the projection is placed inside the container the page supplied', () => {
        const { host, container } = attachedHost();
        host.newDocument();
        expect(container.children.length).toBe(1);
        expect((container.children[0] as HTMLElement).className).toContain('we-flow');
    });

    test('Open accepts canonical text and Export returns it unchanged', () => {
        const { host } = attachedHost();
        expect(host.openText(VALID_TWO).ok).toBe(true);
        const exported = host.exportText();
        expect(exported.ok).toBe(true);
        expect(exported.truncated).toBe(false);
        // Re-opening the exported text is byte-stable, which is the canonical round trip.
        const first = exported.text;
        expect(host.openText(first).ok).toBe(true);
        expect(host.exportText().text).toBe(first);
    });

    test('the supplied-document control is read from the page, not from a host field', () => {
        // The page's textarea is the authority for what "open" means, so a paste never needs a server round trip
        // (AD-P03). The host reads the element by the id this layer publishes.
        const { host } = attachedHost();
        const control = document.createElement('textarea');
        control.id = OPEN_INPUT_ID;
        document.body.appendChild(control);
        control.value = VALID_TWO;

        const outcome = host.openSuppliedText();
        expect(outcome.ok).toBe(true);
        expect(outcome.detail).toBe('opened the supplied document');
        expect(host.exportText().text).toContain('"second"');
        expect(host.summary().hasDocument).toBe(true);

        // An empty control is an ordinary refusal that leaves the current document in place.
        control.value = '';
        const identityBefore = host.summary().snapshotIdentity;
        const refused = host.openSuppliedText();
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('playground.documentRefused');
        expect(host.summary().snapshotIdentity).toBe(identityBefore);
        document.body.removeChild(control);
    });

    test('every built-in sample loads, and an unknown name is a typed refusal', () => {
        const { host } = attachedHost();
        for (const listed of host.samples()) {
            const outcome = host.openSample(listed.name);
            expect(outcome.ok, listed.name).toBe(true);
            expect(outcome.code, listed.name).toBeNull();
        }
        const refused = host.openSample('no-such-sample');
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('playground.sampleRefused');
        expect(refused.classification).toBe('playground');
    });

    test('Refresh moves the projection generation without moving the snapshot generation', () => {
        const { host } = attachedHost();
        host.newDocument();
        const before = host.summary();
        const refreshed = host.refresh();
        expect(refreshed.ok).toBe(true);
        expect(refreshed.snapshotGeneration).toBe(before.snapshotGeneration);
        expect(refreshed.projectionGeneration).toBe(before.projectionGeneration + 1);
    });

    test('Refresh with no document is a typed refusal rather than a blank page', () => {
        const { host } = attachedHost();
        const refreshed = host.refresh();
        expect(refreshed.ok).toBe(false);
        expect(refreshed.code).toBe('playground.sessionDisposed');
    });
});

describe('refusal behaviour', () => {
    test('an invalid import is refused and the current document is preserved', () => {
        const { host } = attachedHost();
        host.openText(VALID_TWO);
        const identity = host.summary().snapshotIdentity;
        const refused = host.openText(INVALID);
        expect(refused.ok).toBe(false);
        expect(refused.classification).not.toBe('accepted');
        expect(refused.findings.length).toBeGreaterThan(0);
        expect(refused.detail).toContain('the previous document is unchanged');
        expect(host.summary().snapshotIdentity).toBe(identity);
        expect(host.summary().hasDocument).toBe(true);
    });

    test('the projection still shows the preserved document after a refused import', () => {
        const { host, container } = attachedHost();
        host.openText(VALID_TWO);
        const before = container.innerHTML;
        host.openText(INVALID);
        expect(container.innerHTML).toBe(before);
        expect(container.textContent).toContain('first');
    });

    test('an oversized import is refused before the text is decoded', () => {
        const { host } = attachedHost({ maxImportBytes: 512 });
        const created = host.newDocument();
        expect(created.ok).toBe(true);
        const identity = host.summary().snapshotIdentity;
        const oversized = '{"schema":"djson","version":2,"minor":0,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"' + 'x'.repeat(2000) + '"}]}]}]}';
        const refused = host.openText(oversized);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('playground.oversizeImport');
        expect(host.summary().snapshotIdentity).toBe(identity);
    });

    test('malformed JSON is refused without replacing the session document', () => {
        const { host } = attachedHost();
        host.newDocument();
        const identity = host.summary().snapshotIdentity;
        const refused = host.openText('{ not json');
        expect(refused.ok).toBe(false);
        expect(host.summary().snapshotIdentity).toBe(identity);
    });
});

describe('inspector', () => {
    test('a document inside the allowance is shown whole', () => {
        const { host } = attachedHost();
        host.newDocument();
        const inspect = host.inspect();
        expect(inspect.ok).toBe(true);
        expect(inspect.truncated).toBe(false);
        expect(inspect.code).toBeNull();
        expect(inspect.shownChars).toBe(inspect.totalChars);
    });

    test('a document over the allowance is reported as truncated, not silently cut', () => {
        const { host } = attachedHost({ maxInspectorChars: 40 });
        host.openText(VALID_TWO);
        const inspect = host.inspect();
        expect(inspect.ok).toBe(false);
        expect(inspect.truncated).toBe(true);
        expect(inspect.code).toBe('inspectorOverflow');
        expect(inspect.shownChars).toBeLessThanOrEqual(40);
        expect(inspect.totalChars).toBeGreaterThan(40);
        // The canonical document itself is untouched by the display limit.
        expect(host.exportText().text.length).toBe(inspect.totalChars);
    });

    test('the inspector never ends its display inside a surrogate pair', () => {
        const text = 'a'.repeat(9) + '\uD83D\uDE01' + 'z';
        const fitted = projectInspectorJson(text, 10);
        expect(fitted.truncated).toBe(true);
        expect(fitted.shownChars).toBe(9);
        expect(fitted.text.endsWith('\uD83D')).toBe(false);
        // The cut is reported rather than hidden.
        expect(fitted.code).toBe('inspectorOverflow');
    });
});

describe('diagnostics and disposal', () => {
    test('diagnostic records stay inside the allowance', () => {
        const { host } = attachedHost({ maxDiagnosticRecords: 4 });
        host.newDocument();
        for (let attempt = 0; attempt < 20; attempt += 1) {
            host.openText(INVALID);
        }
        const listed = host.diagnostics();
        expect(listed.length).toBeLessThanOrEqual(4);
        expect(host.summary().diagnosticRecords).toBe(listed.length);
    });

    test('detach releases the container, the root registration and the session', () => {
        const { host } = attachedHost();
        host.newDocument();
        const before = registeredRootCount();
        expect(host.detach()).toBe(true);
        expect(registeredRootCount()).toBe(before - 1);
        expect(host.summary().attached).toBe(false);
        expect(host.summary().disposed).toBe(true);
    });

    test('detach is idempotent', () => {
        const { host } = attachedHost();
        host.newDocument();
        host.detach();
        expect(host.detach()).toBe(true);
        expect(host.summary().disposed).toBe(true);
    });

    test('controls after detach refuse rather than throwing', () => {
        const { host } = attachedHost();
        host.newDocument();
        host.detach();
        const outcome = host.newDocument();
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('playground.sessionDisposed');
        expect(host.summary().disposed).toBe(true);
    });

    test('the published allowances are the reviewed defaults', () => {
        expect(HOST_ALLOWANCES.maxImportBytes).toBeGreaterThan(0);
        expect(HOST_ALLOWANCES.maxProjectedNodes).toBeGreaterThan(0);
        expect(HOST_ALLOWANCES.maxDiagnosticRecords).toBeGreaterThan(0);
    });

    test('R1 F01: the host publishes the session own frozen record, not a copy of it', () => {
        const { host } = attachedHost({ maxProjectedNodes: 64 });
        const enforced = host.allowancesEnforced();
        expect(Object.isFrozen(enforced)).toBe(true);
        expect(enforced.maxProjectedNodes).toBe(64);
        expect(enforced.maxImportBytes).toBe(HOST_ALLOWANCES.maxImportBytes);
        expect(() => (enforced as { maxImportBytes: number }).maxImportBytes = 1).toThrow(TypeError);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.4-P.1-R1 (F04): browser-local file import.
//
// The file never leaves the browser: the page names a control, the browser hands this layer a File through the native
// change event, and the import allowance is answered from `File.size` before a single byte is decoded. The tests below
// stand in for a real File where they need to observe whether a read happened at all, which is the whole point of the
// size pre-check.
// ---------------------------------------------------------------------------

function fileControl(files: unknown[]): HTMLInputElement {
    const input = document.createElement('input') as HTMLInputElement;
    input.type = 'file';
    input.id = FILE_INPUT_ID;
    // jsdom's `files` is a read-only view of what the browser would have selected; shadowing it is how a selection
    // is simulated without a real file system.
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    document.body.appendChild(input);
    return input;
}

function recordedFile(text: string, name = 'document.djson'): { file: File; reads: number } {
    const handle = { reads: 0 };
    const file = {
        name,
        size: new TextEncoder().encode(text).length,
        text: () => {
            handle.reads += 1;
            return Promise.resolve(text);
        },
    } as unknown as File;
    // `reads` is read through the handle, so a test sees how many decodes actually happened.
    return { file, get reads() { return handle.reads; } };
}

function slowFile(text: string, delay: number): { file: File } {
    const file = {
        name: 'document.djson',
        size: new TextEncoder().encode(text).length,
        text: () => new Promise<string>((resolve) => {
            setTimeout(() => resolve(text), delay);
        }),
    } as unknown as File;
    return { file };
}

describe('browser-local file import (R1 F04)', () => {
    test('binding names a control the page owns, and refuses when that control is not a file input', () => {
        const { host } = attachedHost();
        expect(host.bindFileInput('no-such-control').ok).toBe(false);

        const wrong = document.createElement('input') as HTMLInputElement;
        wrong.id = 'not-a-file-control';
        document.body.appendChild(wrong);
        expect(host.bindFileInput('not-a-file-control').code).toBe('playground.notAttached');
        wrong.type = 'file';
        expect(host.bindFileInput('not-a-file-control').ok).toBe(true);
        document.body.removeChild(wrong);
    });

    test('binding is idempotent, and a detached host cannot bind anything', () => {
        const { host } = attachedHost();
        const input = fileControl([]);
        expect(host.bindFileInput(FILE_INPUT_ID).ok).toBe(true);
        expect(host.bindFileInput(FILE_INPUT_ID).detail).toBe('the file control is already bound');
        host.detach();
        expect(host.bindFileInput(FILE_INPUT_ID).code).toBe('playground.notAttached');
        document.body.removeChild(input);
    });

    test('a selected file opens through the canonical boundary and replaces the document', async () => {
        const { host } = attachedHost();
        const input = fileControl([]);
        host.bindFileInput(FILE_INPUT_ID);
        host.newDocument();
        const identity = host.summary().snapshotIdentity;

        const selected = recordedFile(VALID_TWO);
        Object.defineProperty(input, 'files', { value: [selected.file], configurable: true });
        input.dispatchEvent(new Event('change'));

        const opened = await host.openFile();
        expect(opened.ok).toBe(true);
        expect(opened.detail).toBe('opened the selected file');
        expect(selected.reads).toBe(1);
        expect(host.summary().snapshotIdentity).not.toBe(identity);
        expect(host.summary().snapshotGeneration).toBe(2);
        expect(host.exportText().text).toContain('"second"');
        document.body.removeChild(input);
    });

    test('an oversized file is refused from its size, before its contents are read', async () => {
        const { host } = attachedHost({ maxImportBytes: 512 });
        const input = fileControl([]);
        host.bindFileInput(FILE_INPUT_ID);
        host.newDocument();
        const identity = host.summary().snapshotIdentity;

        const big = recordedFile('x'.repeat(4000));
        Object.defineProperty(input, 'files', { value: [big.file], configurable: true });
        input.dispatchEvent(new Event('change'));

        const refused = await host.openFile();
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('playground.oversizeImport');
        // The whole point of the pre-check: a 4 KB file against a 512-byte allowance costs a stat, not a decode.
        expect(big.reads).toBe(0);
        expect(refused.detail).toContain('the file was not read');
        expect(host.summary().snapshotIdentity).toBe(identity);
        document.body.removeChild(input);
    });

    test('no selection, and a canceled selection, are ordinary refusals', async () => {
        const { host } = attachedHost();
        const input = fileControl([]);
        host.bindFileInput(FILE_INPUT_ID);
        host.newDocument();

        // Nothing selected yet.
        const nothing = await host.openFile();
        expect(nothing.ok).toBe(false);
        expect(nothing.code).toBe('playground.documentRefused');
        expect(nothing.detail).toContain('no file is selected');

        // A selection, then the dialog's Cancel, which clears the control.
        const selected = recordedFile(VALID_TWO);
        Object.defineProperty(input, 'files', { value: [selected.file], configurable: true });
        input.dispatchEvent(new Event('change'));
        Object.defineProperty(input, 'files', { value: [], configurable: true });
        input.dispatchEvent(new Event('change'));

        const canceled = await host.openFile();
        expect(canceled.ok).toBe(false);
        expect(canceled.detail).toContain('no file is selected');
        expect(selected.reads).toBe(0);
        expect(host.summary().snapshotGeneration).toBe(1);
        document.body.removeChild(input);
    });

    test('a file the browser will no longer hand over is a refusal, not a crash', async () => {
        const { host } = attachedHost();
        const input = fileControl([]);
        host.bindFileInput(FILE_INPUT_ID);
        host.newDocument();
        const identity = host.summary().snapshotIdentity;

        const broken = {
            name: 'gone.djson',
            size: 16,
            text: () => Promise.reject(new Error('the file was discarded')),
        } as unknown as File;
        Object.defineProperty(input, 'files', { value: [broken], configurable: true });
        input.dispatchEvent(new Event('change'));

        const refused = await host.openFile();
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('playground.documentRefused');
        expect(refused.detail).toContain('could not be read');
        expect(host.summary().snapshotIdentity).toBe(identity);
        document.body.removeChild(input);
    });

    test('a read superseded by a newer selection cannot replace the newer document', async () => {
        const { host } = attachedHost();
        const input = fileControl([]);
        host.bindFileInput(FILE_INPUT_ID);
        host.newDocument();

        const first = slowFile(VALID_TWO, 40);
        const second = slowFile(VALID_EMPTY, 5);
        Object.defineProperty(input, 'files', { value: [first.file], configurable: true });
        input.dispatchEvent(new Event('change'));
        const older = host.openFile();

        Object.defineProperty(input, 'files', { value: [second.file], configurable: true });
        input.dispatchEvent(new Event('change'));
        const newer = host.openFile();

        const olderOutcome = await older;
        const newerOutcome = await newer;
        expect(olderOutcome.ok).toBe(false);
        expect(olderOutcome.detail).toContain('a newer file selection superseded this read');
        expect(newerOutcome.ok).toBe(true);
        expect(host.exportText().text).toContain('"p1"');
        expect(host.summary().snapshotGeneration).toBe(2);
        document.body.removeChild(input);
    });

    test('a read superseded by a newer document cannot replace that document either', async () => {
        const { host } = attachedHost();
        const input = fileControl([]);
        host.bindFileInput(FILE_INPUT_ID);
        host.newDocument();

        const slow = slowFile(VALID_TWO, 40);
        Object.defineProperty(input, 'files', { value: [slow.file], configurable: true });
        input.dispatchEvent(new Event('change'));
        const pending = host.openFile();

        // The developer opens something else while the read is in flight.
        expect(host.openText(VALID_EMPTY).ok).toBe(true);

        const outcome = await pending;
        expect(outcome.ok).toBe(false);
        expect(outcome.detail).toContain('a newer document replaced the one this read started against');
        expect(host.exportText().text).not.toContain('"second"');
        document.body.removeChild(input);
    });

    test('a disposal during a read cannot resurrect the host', async () => {
        const { host } = attachedHost();
        const input = fileControl([]);
        host.bindFileInput(FILE_INPUT_ID);
        host.newDocument();
        const before = registeredRootCount();

        const slow = slowFile(VALID_TWO, 40);
        Object.defineProperty(input, 'files', { value: [slow.file], configurable: true });
        input.dispatchEvent(new Event('change'));
        const pending = host.openFile();
        expect(host.detach()).toBe(true);

        const outcome = await pending;
        expect(outcome.ok).toBe(false);
        expect(outcome.code).toBe('playground.sessionDisposed');
        expect(outcome.detail).toContain('disposed during the read');
        expect(host.summary().disposed).toBe(true);
        expect(registeredRootCount()).toBe(before - 1);
        document.body.removeChild(input);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.4-P.1-R1 (F05): host lifecycle.
//
// A Playground that has been taken off the page must be inert in every direction: no listener, no selection, no
// projection DOM, no engine root, and no in-flight work that can bring it back.
// ---------------------------------------------------------------------------

describe('host lifecycle (R1 F05)', () => {
    test('detach takes the projection off the page and releases the engine root', () => {
        const { host, container } = attachedHost();
        host.openText(VALID_TWO);
        expect(container.children.length).toBe(1);
        const root = container.children[0] as HTMLElement;
        const before = registeredRootCount();

        expect(host.detach()).toBe(true);
        expect(container.children.length).toBe(0);
        expect(root.isConnected).toBe(false);
        expect(registeredRootCount()).toBe(before - 1);
        expect(host.summary().engineRootRegistered).toBe(false);
    });

    test('detach removes the file listener and releases the selected file', async () => {
        const { host } = attachedHost();
        const input = fileControl([]);
        host.bindFileInput(FILE_INPUT_ID);

        const removed: string[] = [];
        const original = input.removeEventListener.bind(input);
        input.removeEventListener = (type: string, callback: EventListenerOrEventListenerObject) => {
            removed.push(type);
            return original(type, callback);
        };

        const selected = recordedFile(VALID_TWO);
        Object.defineProperty(input, 'files', { value: [selected.file], configurable: true });
        input.dispatchEvent(new Event('change'));
        expect(host.detach()).toBe(true);
        expect(removed).toContain('change');

        // The host no longer holds the selection either: a later control reports no selection rather than opening it.
        const outcome = await host.openFile();
        expect(outcome.code).toBe('playground.notAttached');
        expect(selected.reads).toBe(0);
        document.body.removeChild(input);
    });

    test('a detached host is inert: every control refuses, and detach is idempotent', () => {
        const { host } = attachedHost();
        host.newDocument();
        host.detach();
        expect(host.detach()).toBe(true);

        expect(host.newDocument().code).toBe('playground.sessionDisposed');
        expect(host.openText(VALID_TWO).code).toBe('playground.sessionDisposed');
        expect(host.openSample('empty').code).toBe('playground.sessionDisposed');
        expect(host.refresh().code).toBe('playground.sessionDisposed');
        expect(host.summary().attached).toBe(false);
        expect(host.summary().disposed).toBe(true);
    });

    test('a second host attached to a different container does not inherit the first host state', () => {
        const first = attachedHost();
        first.host.openText(VALID_TWO);
        const second = new PlaygroundHost(ENGINE);
        const container = document.createElement('div');
        document.body.appendChild(container);
        expect(second.attach(container)).toBe(true);

        expect(second.summary().hasDocument).toBe(false);
        expect(second.summary().snapshotGeneration).toBe(0);
        expect(container.children.length).toBe(0);
        // The first host's projection is still in the first container; neither host can write into the other's.
        expect(first.container.children.length).toBe(1);
        expect(second.summary().snapshotIdentity).toBe(null);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.4-P.1-R1 (F06): aggregate interop response bounds.
//
// The per-record payload cap bounds one finding; this is the bound on the whole message. The measurement is of the
// serialized encoding, so the expansion the interop encoder applies to markup and non-ASCII text is paid for rather
// than discovered on the wire.
// ---------------------------------------------------------------------------

function manyBadBlocks(count: number): string {
    const blocks: string[] = [];
    for (let index = 0; index < count; index += 1) {
        blocks.push('{"id":"b' + index + '","type":"unknown' + index + '","content":[]}');
    }
    return '{"schema":"djson","version":2,"minor":0,"layoutMode":"flow","features":["styles","sections"],'
        + '"sections":[{"id":"s1","blocks":[' + blocks.join(',') + ']}]}';
}

function nestedBadBlock(depth: number): string {
    let inner = '{"id":"bad","type":"not-a-block-type","content":[]}';
    for (let index = 0; index < depth; index += 1) {
        inner = '{"id":"g' + index + '","type":"group","name":"group","blocks":[' + inner + ']}';
    }
    return '{"schema":"djson","version":2,"minor":0,"layoutMode":"flow","features":["styles","sections"],'
        + '"sections":[{"id":"s1","blocks":[' + inner + ']}]}';
}

describe('aggregate interop response bounds (R1 F06)', () => {
    test('a response with more findings than the budget can carry is trimmed, and the trim is reported', () => {
        // CP0 C03: this used 2048, which is below the supported minimum interop budget C03 introduces. The smallest
        // supportable budget is used instead, so the test exercises the same trim through a configuration the layer
        // will actually accept.
        const { host } = attachedHost({ maxDiagnosticRecords: 1000, maxInteropResponseBytes: MIN_INTEROP_RESPONSE_BYTES });
        const outcome = host.openText(manyBadBlocks(300));
        expect(outcome.ok).toBe(false);
        expect(outcome.findingsOmitted).toBeGreaterThan(0);
        expect(outcome.responseBytes).toBeLessThanOrEqual(MIN_INTEROP_RESPONSE_BYTES);
        // The reported size is an upper bound on the envelope as published, so the budget is provably respected
        // on the wire rather than estimated.
        expect(JSON.stringify(outcome).length).toBeLessThanOrEqual(outcome.responseBytes);

        // The same document under the reviewed default budget publishes every finding the boundary produced, which
        // makes the omission count checkable rather than merely nonzero.
        const whole = attachedHost().host.openText(manyBadBlocks(300));
        expect(whole.findingsOmitted).toBe(0);
        expect(whole.findings.length).toBe(outcome.findings.length + outcome.findingsOmitted);
        expect(whole.findings.length).toBeGreaterThan(outcome.findings.length);
    });

    test('a response that fits is published whole, with nothing omitted', () => {
        const { host } = attachedHost();
        const outcome = host.openText(INVALID);
        expect(outcome.findingsOmitted).toBe(0);
        expect(outcome.responseBytes).toBeLessThanOrEqual(HOST_ALLOWANCES.maxInteropResponseBytes);
        expect(outcome.findings.length).toBeGreaterThan(0);
    });

    test('markup and quote characters are paid for at their serialized width', () => {
        const { host } = attachedHost();
        // The name is echoed into the refusal detail, so this is the authored-text case the budget has to price
        // correctly: the interop encoder turns each of these into a six-byte escape.
        const authored = "<script>alert('x & y')</script>";
        const outcome = host.openSample(authored);
        expect(outcome.ok).toBe(false);

        let escapes = 0;
        for (const character of outcome.detail) {
            if (character === '<' || character === '>' || character === '&' || character === "'") {
                escapes += 1;
            }
        }
        expect(escapes).toBeGreaterThan(0);
        // JSON.stringify leaves those characters alone; the measured budget expands each one by five bytes, plus the
        // reserved width of the two counters it writes after measuring.
        // CP0 C03: responseBytes now bounds the complete browser-to-host response, so the fixed cost of the
        // `{ kind: 'outcome', outcome: ... }` envelope is part of the expectation rather than an unaccounted gap.
        const wire = JSON.stringify(outcome).length;
        expect(outcome.responseBytes).toBeGreaterThanOrEqual(wire + 5 * escapes + OUTCOME_WRAPPER_BYTES);
        expect(outcome.responseBytes).toBeLessThanOrEqual(wire + 5 * escapes + OUTCOME_WRAPPER_BYTES + 38);
    });

    test('a long canonical path is cut with its own indicator rather than published whole', () => {
        const { host } = attachedHost({ maxDiagnosticPayloadChars: 64 });
        const outcome = host.openText(nestedBadBlock(20));
        expect(outcome.ok).toBe(false);
        expect(outcome.findings.length).toBeGreaterThan(0);
        for (const finding of outcome.findings) {
            expect(finding.message.length).toBeLessThanOrEqual(64);
            if (finding.path !== null) {
                expect(finding.path.length).toBeLessThanOrEqual(64);
            }
        }
        const withPath = outcome.findings.filter((finding) => finding.path !== null);
        expect(withPath.length).toBeGreaterThan(0);
        expect(withPath[0].pathTruncated).toBe(true);
    });

    test('a full ring of maximum-size diagnostics still fits one response, with the shortfall counted', () => {
        const { host } = attachedHost({ maxDiagnosticRecords: 1000, maxInteropResponseBytes: 4096 });
        host.newDocument();
        for (let attempt = 0; attempt < 200; attempt += 1) {
            host.openText(INVALID);
        }
        const report = host.diagnosticsReport();
        expect(report.total).toBeGreaterThan(report.retained);
        expect(report.omitted).toBe(report.total - report.retained);
        expect(report.omitted).toBeGreaterThan(0);
        expect(report.serializedBytes).toBeLessThanOrEqual(4096);
        expect(host.diagnostics().length).toBe(report.retained);
    });

    test('the diagnostic tail stays in chronological order after trimming', () => {
        const { host } = attachedHost({ maxDiagnosticRecords: 1000, maxInteropResponseBytes: 4096 });
        host.newDocument();
        for (let attempt = 0; attempt < 20; attempt += 1) {
            host.openText(INVALID);
        }
        const listed = host.diagnostics();
        expect(listed.length).toBeGreaterThan(1);
        // Every retained record belongs to the same one-snapshot session, and the newest one is last.
        const last = listed[listed.length - 1];
        expect(host.summary().latestDiagnostic).toBe(last.kind);
    });

    test('the inspector display bound never touches the canonical text a download would carry', () => {
        const { host } = attachedHost({ maxInspectorChars: 32 });
        host.openText(VALID_TWO);
        const inspect = host.inspect();
        expect(inspect.truncated).toBe(true);
        const exported = host.exportText();
        expect(exported.ok).toBe(true);
        expect(exported.truncated).toBe(false);
        expect(exported.text.length).toBe(inspect.totalChars);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.4-P.1-R1 (F06.2): the aggregate budget applied to the two responses
// whose variable part is one long text field - the inspector view and the export
// envelope's findings. `maxInspectorChars` is a character bound, which is the right
// unit for what a developer reads and the wrong unit for what the transport carries.
// ---------------------------------------------------------------------------

describe('response envelopes measured in serialized bytes (R1 F06)', () => {
    interface View {
        ok: boolean;
        text: string;
        totalChars: number;
        shownChars: number;
        truncated: boolean;
        code: string | null;
        responseBytes: number;
        charsOmitted: number;
    }

    const view = (text: string): View => ({
        ok: true,
        text,
        totalChars: text.length,
        shownChars: text.length,
        truncated: false,
        code: null,
        responseBytes: 0,
        charsOmitted: 0,
    });

    test('a view inside the character allowance is still cut to the byte allowance', () => {
        // 4,000 accented characters are well inside the 64 KiB character allowance, and well outside a 4 KiB byte
        // allowance, because the interop encoder renders each one as a six-byte escape.
        const envelope = view('é'.repeat(4000));
        fitTextResponse(envelope, 4096);

        expect(envelope.charsOmitted).toBeGreaterThan(0);
        expect(envelope.text.length).toBeLessThan(4000);
        expect(envelope.responseBytes).toBeLessThanOrEqual(4096);
        // The reported size is an upper bound on the record as published, counters included.
        expect(JSON.stringify(envelope).length).toBeLessThanOrEqual(envelope.responseBytes);
    });

    test('markup is paid for at its escaped width, so it is cut sooner than the same length of plain text', () => {
        const plain = view('a'.repeat(1000));
        const markup = view('<'.repeat(1000));
        fitTextResponse(plain, 4096);
        fitTextResponse(markup, 4096);

        expect(plain.charsOmitted).toBe(0);
        expect(markup.charsOmitted).toBeGreaterThan(0);
        expect(markup.text.length).toBeLessThan(plain.text.length);
    });

    test('a view the budget can carry is published whole, with nothing reported as omitted', () => {
        const envelope = view('{"schema":"djson"}');
        fitTextResponse(envelope, 4096);
        expect(envelope.charsOmitted).toBe(0);
        expect(envelope.text).toBe('{"schema":"djson"}');
        expect(envelope.responseBytes).toBeLessThanOrEqual(4096);
        expect(envelope.responseBytes).toBeGreaterThanOrEqual(JSON.stringify(envelope).length);
    });

    test('the cut never lands between the halves of a surrogate pair', () => {
        // A budget that runs out mid-character would otherwise publish half an emoji, which the host would then
        // fail to decode. The property has to hold for every budget that can carry a record at all.
        for (let budget = 256; budget <= 2048; budget += 37) {
            const envelope = view('👏'.repeat(200));
            fitTextResponse(envelope, budget);

            expect(envelope.responseBytes).toBeLessThanOrEqual(budget);
            expect(envelope.text.length % 2).toBe(0);
            expect(envelope.charsOmitted % 2).toBe(0);
            const last = envelope.text.length === 0 ? 0 : envelope.text.charCodeAt(envelope.text.length - 1);
            expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
        }
    });

    test('a budget too small for the record itself still yields a decodable response, with the whole view omitted', () => {
        const envelope = view('é'.repeat(4000));
        fitTextResponse(envelope, 64);

        expect(envelope.text).toBe('');
        expect(envelope.charsOmitted).toBe(4000);
        // The floor is the record's own fixed cost: no text can make it smaller, and the shortfall is still reported.
        expect(envelope.responseBytes).toBeGreaterThan(64);
        expect(JSON.stringify(envelope).length).toBeLessThanOrEqual(envelope.responseBytes);
    });

    test('an export envelope trims findings to the budget while the download keeps the text whole', () => {
        const envelope = {
            ok: true,
            bytes: 4096,
            chars: 4096,
            preview: '{"schema":"djson"}',
            previewChars: 17,
            previewTruncated: false,
            name: 'document.djson',
            downloadUrl: 'blob:example',
            findings: Array.from({ length: 200 }, (unused, index) => 'classification.' + index + ': ' + 'é'.repeat(200)),
            findingsOmitted: 0,
            responseBytes: 0,
        };
        fitFindingsList(envelope, 4096);

        expect(envelope.findings.length).toBeGreaterThan(0);
        expect(envelope.findingsOmitted).toBeGreaterThan(0);
        expect(envelope.findings.length + envelope.findingsOmitted).toBe(200);
        expect(envelope.responseBytes).toBeLessThanOrEqual(4096);
        expect(JSON.stringify(envelope).length).toBeLessThanOrEqual(envelope.responseBytes);
        // The canonical text is not part of this record at all: only its counters and a bounded preview are.
        expect(envelope.chars).toBe(4096);
        expect(envelope.bytes).toBe(4096);
    });

    test('the budget the host publishes is the effective allowance, and a caller may narrow it', () => {
        const { host } = attachedHost();
        expect(host.responseBudget()).toBe(HOST_ALLOWANCES.maxInteropResponseBytes);

        const narrowed = attachedHost({ maxInteropResponseBytes: 4096 }).host;
        expect(narrowed.responseBudget()).toBe(4096);
    });
});

describe('coordinate probe (P.2b)', () => {
    /**
     * Open a document and put the page's probe control in the state the request needs.
     *
     * The request is written by hand as the child-index path and the canonical structural path, exactly as a developer
     * would read them off the projection; nothing here is computed from a mirrored conversion.
     */
    function probing(documentText: string, request: string, overrides: Record<string, number> | null = null) {
        const { host, container } = attachedHost(overrides);
        expect(host.openText(documentText).ok).toBe(true);
        const control = probeControl(request);
        return { host, container, control };
    }

    /**
     * The page's probe control, freshly created.
     *
     * Any control an earlier test left in the page is removed first: `getElementById` answers with the first element
     * holding the id, so a stale control would silently decide which request this layer reads.
     */
    function probeControl(value: string): HTMLInputElement {
        const stale = document.getElementById(PROBE_INPUT_ID);
        if (stale !== null) {
            stale.remove();
        }
        const control = document.createElement('input');
        control.id = PROBE_INPUT_ID;
        document.body.appendChild(control);
        control.value = value;
        return control;
    }

    afterEach(() => {
        const control = document.getElementById(PROBE_INPUT_ID);
        if (control !== null) {
            control.remove();
        }
    });

    test('the probe control is read from the page, not from a host field', () => {
        const { host, control } = probing(VALID_TWO, '{"direction":"dom","path":[0,0,0,0],"offset":2,"affinity":"downstream"}');
        const report = host.probe();
        expect(report.ok).toBe(true);
        expect(report.direction).toBe('domToLogical');

        // The same host, a different request in the page's control, is a different answer: the host holds no coordinate.
        control.value = '{"direction":"dom","path":[0,1,0,0],"offset":1,"affinity":"upstream"}';
        const second = host.probe();
        expect(second.ok).toBe(true);
        expect(second.containerPath).toBe('sections/0, blocks/1');
        expect(second.logicalOffset).toBe(1);
        expect(second.domPath).toEqual([0, 1, 0, 0]);
    });

    test('browser coordinates become canonical ones, with the engine\'s caret answer beside them', () => {
        const { host } = probing(VALID_TWO, '{"direction":"dom","path":[0,0,0,0],"offset":2,"affinity":"downstream"}');
        const report = host.probe();

        expect(report.ok).toBe(true);
        expect(report.containerPath).toBe('sections/0, blocks/0');
        expect(report.logicalOffset).toBe(2);
        expect(report.domPath).toEqual([0, 0, 0, 0]);
        expect(report.domOffset).toBe(2);
        expect(report.affinity).toBe('downstream');
        // The caret field is the published engine's own answer, not this layer's guess.
        expect(report.caret).toBe(true);
        expect(report.atContainerStart).toBe(false);
        expect(report.atContainerEnd).toBe(false);
        expect(report.nodeKind).toBe('run');
        expect(report.nodeAddressable).toBe(true);
        // Accounting is reported so a developer can see which gate a later refusal would come from.
        expect(report.steps).toBeGreaterThan(0);
        expect(report.steps).toBeLessThanOrEqual(report.stepAllowance);
        // Inherited assertion, updated (CP0-A): a probe that resolves a text run now makes
        // two delegated calls, the canonical position query and the canonical text read that
        // proves the run's exact text.
        expect(report.delegatedCalls).toBe(2);
        expect(report.code).toBeNull();
        expect(report.responseBytes).toBeLessThanOrEqual(host.responseBudget());
    });

    test('the index inventory is reported beside the answer, so an unavailable index is distinguishable', () => {
        const { host } = probing(VALID_TWO, '{"direction":"dom","path":[0,0,0,0],"offset":2,"affinity":"downstream"}');
        const report = host.probe();

        // Two paragraphs of plain text: two containers, two runs, and three addressable nodes per paragraph.
        expect(report.indexAvailable).toBe(true);
        expect(report.indexContainers).toBe(2);
        expect(report.indexRuns).toBe(2);
        expect(report.indexAddressableNodes).toBe(6);
        expect(report.indexPairEntries).toBe(0);
        // R1 F02: the inventory now names the two boundary tables as well. Each paragraph retains one child-slot entry
        // (its single run wrapper) and two cumulative-prefix entries (one occurrence plus the terminal entry), so the
        // aggregate is 2 x (1 container + 3 nodes + 1 run + 1 slot + 2 prefix) = 16. This inherited figure was 10 because
        // the child-slot and cumulative-prefix tables were not counted at all before R1.
        expect(report.indexSlotEntries).toBe(2);
        expect(report.indexPrefixEntries).toBe(4);
        // C01: the aggregate inventory is the sum over the whole projection, not a per-run figure.
        expect(report.indexEntriesUsed).toBe(16);
        expect(report.indexEntryAllowance).toBe(HOST_ALLOWANCES.maxBridgeIndexEntries);
        expect(report.indexEntriesUsed).toBe(
            report.indexContainers + report.indexAddressableNodes + report.indexRuns
            + report.indexSlotEntries + report.indexPrefixEntries + report.indexPairEntries);
    });

    test('canonical coordinates become browser coordinates in the other direction', () => {
        const { host } = probing(VALID_TWO,
            '{"direction":"logical","path":["sections/0","blocks/1"],"offset":3,"affinity":"downstream"}');
        const report = host.probe();

        expect(report.ok).toBe(true);
        expect(report.direction).toBe('logicalToDom');
        expect(report.containerPath).toBe('sections/0, blocks/1');
        expect(report.logicalOffset).toBe(3);
        expect(report.domPath).toEqual([0, 1, 0, 0]);
        expect(report.domOffset).toBe(3);
        expect(report.nodeKind).toBe('run');
        expect(report.caret).toBe(true);
        expect(report.atContainerEnd).toBe(false);
    });

    test('a coordinate inside a grapheme cluster is refused, with the two real carets reported', () => {
        // 'e' + U+0300 + 'x' is one cluster over the first two code points, so logical offset 1 is not a caret. The
        // bridge must say so and name 0 and 2 rather than adopting either.
        const combining = JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: 'e\u0300x' }] }] }],
        });
        const { host } = probing(combining,
            '{"direction":"logical","path":["sections/0","blocks/0"],"offset":1,"affinity":"downstream"}');
        const report = host.probe();

        expect(report.ok).toBe(false);
        expect(report.code).toBe('playground.positionUnmappable');
        expect(report.reason).toBe('the offset is inside a grapheme cluster and is not a caret');
        expect(report.lowerBound).toBe(0);
        expect(report.upperBound).toBe(2);
        // R1 F04: these bounds come from the engine, so they are canonical container-relative code points.
        expect(report.boundScale).toBe('codepoint-container-relative');
        expect(report.logicalOffset).toBeNull();
        expect(report.domPath).toBeNull();
    });

    test('a DOM offset inside a surrogate pair is refused without moving it to the pair boundary', () => {
        const surrogate = JSON.stringify({
            schema: 'djson', version: 2, minor: 0, layoutMode: 'flow', features: ['styles', 'sections'],
            sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [{ text: 'A\uD83D\uDE00B' }] }] }],
        });
        const { host } = probing(surrogate, '{"direction":"dom","path":[0,0,0,0],"offset":2,"affinity":"downstream"}');
        const report = host.probe();

        expect(report.ok).toBe(false);
        expect(report.code).toBe('playground.invalidPosition');
        expect(report.reason).toBe('the offset is inside a surrogate pair');
        // The pair occupies UTF-16 offsets 1 and 2. R1 F04: the addressable boundaries are either side of the whole pair,
        // so the upper boundary is 3 - the offset after the high surrogate, not the offset of its last code unit. This
        // inherited assertion said 2, which named an interior offset as if it were legal.
        expect(report.lowerBound).toBe(1);
        expect(report.upperBound).toBe(3);
        // And the bounds are named in their own coordinate space: run-relative UTF-16, not the canonical offsets.
        expect(report.boundScale).toBe('utf16-run-relative');
    });

    test('a node the projection never created is refused even when it sits inside the projection', () => {
        const { host, container } = attachedHost();
        expect(host.openText(VALID_TWO).ok).toBe(true);
        probeControl('{"direction":"dom","path":[0,0,1],"offset":0,"affinity":"downstream"}');

        // Inject a node the renderer never stamped, in the position a hand-written path can name.
        const root = container.children[0] as HTMLElement;
        const paragraph = root.childNodes[0]!.childNodes[0]! as HTMLElement;
        const injected = document.createElement('div');
        paragraph.appendChild(injected);

        const report = host.probe();
        expect(report.ok).toBe(false);
        expect(report.code).toBe('playground.outsideProjection');
        expect(report.reason).toBe('the node is not one this projection created');
    });

    test('a path that names no node of the projection is refused before the bridge is asked', () => {
        const { host } = probing(VALID_TWO, '{"direction":"dom","path":[9,9],"offset":0,"affinity":"downstream"}');
        const report = host.probe();
        expect(report.ok).toBe(false);
        expect(report.code).toBe('playground.outsideProjection');
        expect(report.reason).toBe('the request path does not name a node of the projection in force');
        expect(report.steps).toBe(0);
    });

    test('the request grammar is closed, and a malformed request is refused rather than guessed at', () => {
        const cases: [string, string][] = [
            ['', 'no probe request was entered'],
            ['not json', 'the probe request is not JSON'],
            ['[0,1]', 'the probe request is not an object'],
            ['{"direction":"sideways","path":[0],"offset":0,"affinity":"upstream"}',
                'the probe request needs direction dom or logical'],
            ['{"direction":"dom","path":"0","offset":0,"affinity":"upstream"}',
                'the probe request path must be an array of at most 64 entries'],
            ['{"direction":"dom","path":[0],"offset":-1,"affinity":"upstream"}',
                'the probe offset is not a non-negative safe integer'],
            ['{"direction":"dom","path":[0],"offset":0,"affinity":"nearest"}',
                'the probe affinity must be upstream or downstream'],
            ['{"direction":"dom","path":["0"],"offset":0,"affinity":"upstream"}',
                'a dom path entry is not a non-negative child index'],
            ['{"direction":"logical","path":["sections"],"offset":0,"affinity":"upstream"}',
                'a logical path entry must be spelled container/index'],
        ];
        const { host, control } = probing(VALID_TWO, '');
        for (const [request, reason] of cases) {
            control.value = request;
            const report = host.probe();
            expect(report.ok).toBe(false);
            expect(report.code).toBe('playground.invalidPosition');
            expect(report.reason).toBe(reason);
            expect(report.direction).toBeNull();
        }
    });

    test('an oversized request is refused before it is parsed, the way an oversized import is', () => {
        const { host, control } = probing(VALID_TWO, '', { maxInteropResponseBytes: 4096 });
        control.value = '{"direction":"dom","path":[' + Array(3000).fill('0').join(',') + '],"offset":0,'
            + '"affinity":"upstream"}';
        expect(utf8Length(control.value)).toBeGreaterThan(host.responseBudget());

        const report = host.probe();
        expect(report.ok).toBe(false);
        expect(report.code).toBe('playground.oversizeImport');
        expect(report.reason).toBe('the probe request exceeds the interop response budget and was not parsed');
    });

    test('a probe before any document is open refuses without inventing a coordinate', () => {
        const { host } = attachedHost();
        const control = probeControl('{"direction":"logical","path":["sections/0","blocks/0"],"offset":0,"affinity":"upstream"}');

        const report = host.probe();
        expect(report.ok).toBe(false);
        expect(report.code).toBe('playground.sessionDisposed');
        expect(report.reason).toBe('the session holds no document to address');
        expect(report.indexAvailable).toBe(false);
    });

    test('the report carries no document text, no node and no engine handle', () => {
        const { host } = probing(VALID_TWO, '{"direction":"dom","path":[0,0,0,0],"offset":2,"affinity":"downstream"}');
        const report = host.probe();
        expect(report.ok).toBe(true);

        const serialized = JSON.stringify(report);
        // The words the document happens to contain never appear in a coordinate report.
        expect(serialized).not.toContain('first');
        expect(serialized).not.toContain('second');
        // A snapshot handle is engine-shaped and must not be published.
        expect(serialized).not.toContain('snapshot:');
        for (const value of Object.values(report)) {
            expect(typeof value === 'function').toBe(false);
            expect(value instanceof Node).toBe(false);
        }
    });

    test('the variable fields of a report are cut to the diagnostic allowance, with the cut reported', () => {
        const { host } = probing(VALID_TWO, '', { maxDiagnosticPayloadChars: 24 });
        const report = host.probe();
        expect(report.ok).toBe(false);
        expect(report.reason.length).toBeLessThanOrEqual(24);
        expect(report.reasonTruncated).toBe(true);
        expect(report.code).toBe('playground.invalidPosition');
        expect(report.responseBytes).toBeLessThanOrEqual(host.responseBudget());
    });
});
