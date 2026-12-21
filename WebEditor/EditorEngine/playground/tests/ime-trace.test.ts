// @vitest-environment jsdom
// WE-M1.4-P.4.2b-R3 (Phase A): the Playground's native-IME diagnostic controls.
//
// The recorder is a passive observer, so what has to hold at this layer is narrow and specific: arming attaches it and
// nothing else, disarming removes it completely, detaching the host releases it, and the report it publishes is the
// session's own state read through a probe that cannot change that state. The composition events below are dispatched
// the way a browser dispatches them, but these cases are about the wiring - the native IME lifecycle itself is the
// product owner's evidence, and no case here claims to be it.

import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition, createPosition,
    normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection, applyTransaction, mapPosition,
    mapSelection, selectRange, findById, getSiblingAddresses } from '../../src/index';
import { PlaygroundHost, IME_WRAPPER_BYTES, fitTextResponse } from '../src/host';
import { MIN_INTEROP_RESPONSE_BYTES } from '../../browser/src/index';

const ENGINE = { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition,
    createPosition, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection,
    applyTransaction, mapPosition, mapSelection, selectRange, findById, getSiblingAddresses };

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

function attachedHost(): { host: PlaygroundHost; container: HTMLElement } {
    const host = new PlaygroundHost(ENGINE);
    const container = document.createElement('div');
    container.id = 'we-playground-stage';
    document.body.appendChild(container);
    expect(host.attach(container)).toBe(true);
    return { host, container };
}

/**
 * One syllable's worth of composition, dispatched at the document.
 *
 * The events are the order Chromium sends them; whether the editing layer accepts the commit is not the question here.
 * What is being proved is that the recorder sees the episode and that the probe reads the session it belongs to.
 */
function composeSyllable(data: string): void {
    const root = document.querySelector('#we-playground-stage div.we-flow');
    if (root === null) {
        throw new Error('the projection is not on the page');
    }
    root.dispatchEvent(new CompositionEvent('compositionstart', { data: '', bubbles: true }));
    root.dispatchEvent(new CompositionEvent('compositionupdate', { data: data.slice(0, 1), bubbles: true }));
    root.dispatchEvent(new CompositionEvent('compositionend', { data, bubbles: true }));
}

describe('the Playground IME trace controls', () => {
    test('a trace is refused until the recorder is armed', () => {
        const { host } = attachedHost();
        const report = host.imeTrace('report');
        expect(report.ok).toBe(false);
        expect(report.code).toBe('notArmed');
        expect(report.report).toBeNull();
        host.detach();
    });

    test('arming is one action: a second arm does not attach a second recorder', () => {
        const { host } = attachedHost();
        host.openText(VALID_TWO);
        expect(host.imeTrace('arm').code).toBe('armed');
        expect(host.imeTrace('arm').code).toBe('alreadyArmed');

        composeSyllable('\uAC00');
        const report = host.imeTrace('report');
        expect(report.ok).toBe(true);
        // One episode for one syllable, whatever a second recorder would have made.
        expect(report.report?.episodes.length).toBe(1);
        host.detach();
    });

    test('the report reads the session through the probe rather than restating it', () => {
        const { host } = attachedHost();
        host.openText(VALID_TWO);
        host.imeTrace('arm');
        composeSyllable('\uAC00');

        const report = host.imeTrace('report');
        const trace = report.report;
        expect(trace).not.toBeNull();
        // The probe's canonical length is the session's own, so the episode brackets the document the developer has
        // open rather than the DOM the browser happens to show.
        expect(trace?.episodes[0].startCanonicalLength).toBe(host.exportText().text.length);
        expect(trace?.counters.probeErrors).toBe(0);
        expect(trace?.counters.attached).toBe(true);
        expect(trace?.counters.compositionStarts).toBe(1);
        host.detach();
    });

    test('disarming removes the listeners completely', () => {
        const { host } = attachedHost();
        host.openText(VALID_TWO);
        host.imeTrace('arm');
        composeSyllable('\uAC00');
        const armed = host.imeTrace('report').report;
        expect(armed?.episodes.length).toBe(1);

        expect(host.imeTrace('disarm').code).toBe('disarmed');
        composeSyllable('\uAC01');
        const after = host.imeTrace('report');
        expect(after.ok).toBe(false);
        expect(after.code).toBe('notArmed');
        host.detach();
    });

    test('detaching the host releases the recorder with it (R1 F05)', () => {
        const { host } = attachedHost();
        host.openText(VALID_TWO);
        host.imeTrace('arm');
        composeSyllable('\uAC00');
        expect(host.detach()).toBe(true);

        // The recorder is gone with the host, and a detached host cannot arm one at all.
        expect(host.imeTrace('report').code).toBe('notArmed');
        expect(host.imeTrace('arm').code).toBe('sessionDisposed');
    });

    test('the published trace envelope fits the aggregate response budget', () => {
        const { host } = attachedHost();
        host.openText(VALID_TWO);
        host.imeTrace('arm');
        for (let syllable = 0; syllable < 12; syllable += 1) {
            composeSyllable('\uAC00');
        }
        const trace = host.imeTrace('report').report;
        const envelope = {
            ok: true,
            code: 'reported',
            reason: 'the IME trace is reported',
            text: trace === null ? '' : JSON.stringify(trace),
            responseBytes: 0,
            charsOmitted: 0,
        };
        expect(fitTextResponse(envelope, MIN_INTEROP_RESPONSE_BYTES, IME_WRAPPER_BYTES)).toBe(true);
        expect(envelope.responseBytes).toBeLessThanOrEqual(MIN_INTEROP_RESPONSE_BYTES);
        // A report that had to be cut says so, rather than publishing a tail the reader would take as complete.
        if (envelope.charsOmitted > 0) {
            expect(envelope.text.length).toBeLessThan(JSON.stringify(trace).length);
        }
        host.detach();
    });
});
