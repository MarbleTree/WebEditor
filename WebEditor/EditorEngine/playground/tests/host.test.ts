// @vitest-environment jsdom
// WE-M1.4-P.1 (WP5): the Playground host's document controls.
//
// The host is the layer the Blazor page drives, so what has to hold here is that every control returns a JSON-safe
// record, that a refusal never disturbs the document the developer was looking at, and that taking the host off the
// page releases everything it claimed. The engine is the real one, injected exactly as the published artifact does it.

import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount } from '../../src/index';
import { PlaygroundHost, HOST_ALLOWANCES, OPEN_INPUT_ID } from '../src/host';
import { projectInspectorJson } from '../src/inspectorJson';

const ENGINE = { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount };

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
});
