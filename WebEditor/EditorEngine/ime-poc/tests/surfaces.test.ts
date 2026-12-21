// @vitest-environment jsdom
// WE-M1.4-P.4.2b-R3 (Phase B): the three proof-of-concept editing surfaces.
//
// What has to hold here is narrow: the page really does host three independent implementations, each recorder attributes
// events only to its own surface, POC-B replaces its editable host on every projection generation while POC-C does not,
// and the comparison the product owner reads is computed from those surfaces rather than asserted about them.
//
// These cases run in jsdom. They prove the page is built and instrumented correctly; they are not native IME evidence,
// and no case here claims to be one (R3 §5). The POC-C case reports what the session did with a stable host, which is
// the measurement the page exists to produce.

import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition, createPosition,
    normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection, applyTransaction, mapPosition,
    mapSelection, selectRange, findById, getSiblingAddresses } from '../../src/index';
import {
    weImePocAttach,
    weImePocCompare,
    weImePocReport,
    weImePocDetach,
} from '../src/index';

const ENGINE = { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition,
    createPosition, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection,
    applyTransaction, mapPosition, mapSelection, selectRange, findById, getSiblingAddresses };

const EMPTY_DOCUMENT = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [{ id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [] }] }],
});

function stageOf(id: string): HTMLElement {
    const stage = document.querySelector('[data-we-poc="' + id + '"]');
    if (stage === null) {
        throw new Error('no POC stage with id ' + id);
    }
    return stage as HTMLElement;
}

function editableHostOf(id: string): Element | null {
    return stageOf(id).querySelector('[contenteditable="true"]');
}

/**
 * Put the page's caret inside one surface's projection.
 *
 * Without an owned caret the session refuses every composition before it can tell the surfaces apart, which would
 * confound the comparison rather than measure it. This is the state the product owner's failing case starts from: a
 * caret sitting in an empty paragraph.
 */
function ownCaretIn(id: string): void {
    const block = stageOf(id).querySelector('[data-we-role="block"]');
    if (block === null) {
        throw new Error('no projected block in ' + id);
    }
    const range = document.createRange();
    range.setStart(block, 0);
    range.collapse(true);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
}

/**
 * One syllable's worth of composition, dispatched at one surface's editable host.
 *
 * The order is the one Chromium sends. Whether the session accepts the commit is not assumed here: the case reads the
 * session's own counters afterwards.
 */
function composeAt(host: Element, data: string): void {
    host.dispatchEvent(new CompositionEvent('compositionstart', { data: '', bubbles: true }));
    host.dispatchEvent(new CompositionEvent('compositionupdate', { data, bubbles: true }));
    host.dispatchEvent(new CompositionEvent('compositionend', { data, bubbles: true }));
}

function attached(): HTMLElement {
    // A page left attached by an earlier case would refuse this attach, so every case starts by releasing one.
    weImePocDetach();
    const container = document.createElement('div');
    document.body.appendChild(container);
    expect(weImePocAttach(container, ENGINE)).toBe(true);
    return container;
}

describe('the IME proof-of-concept page', () => {
    test('one attach builds three independent surfaces, and a second attach is refused', () => {
        const container = attached();
        for (const id of ['poc-a', 'poc-b', 'poc-c']) {
            expect(stageOf(id).getAttribute('data-we-poc')).toBe(id);
            expect(editableHostOf(id)).not.toBeNull();
        }
        // The baseline carries no engine marker: POC-A is the browser's own behaviour, not a second copy of the editor.
        expect(stageOf('poc-a').querySelector('[class]')).toBeNull();
        expect(weImePocAttach(container, ENGINE)).toBe(false);
        expect(weImePocDetach()).toBe(true);
        expect(weImePocDetach()).toBe(false);
    });

    test('each recorder attributes events only to its own surface', () => {
        attached();
        const nativeHost = editableHostOf('poc-a');
        if (nativeHost === null) {
            throw new Error('the baseline has no editable host');
        }
        composeAt(nativeHost, '\uAC00');

        const report = weImePocReport();
        const rows = report?.rows ?? [];
        const byId = new Map(rows.map((row) => [row.id, row]));
        const native = byId.get('poc-a');
        const current = byId.get('poc-b');
        // The baseline saw the episode; the two session surfaces saw none of it.
        expect(native?.episodes).toBe(1);
        expect(native?.compositionEnds).toBe(1);
        expect(current?.episodes).toBe(0);
        expect((current?.eventsOutsideSurface ?? 0) > 0).toBe(true);
        expect(weImePocDetach()).toBe(true);
    });

    test('the baseline keeps the element the browser was given', () => {
        attached();
        const before = editableHostOf('poc-a');
        composeAt(before as Element, '\uAC00');
        composeAt(before as Element, '\uAC00');
        const after = editableHostOf('poc-a');
        expect(after).toBe(before);
        const row = weImePocReport()?.rows.find((r) => r.id === 'poc-a');
        expect(row?.hostReplacements).toBe(0);
        expect(row?.hostReplacementsObserved).toBe(0);
        expect(weImePocDetach()).toBe(true);
    });

    test('POC-B replaces its editable host on every projection generation, as the Playground does', () => {
        attached();
        ownCaretIn('poc-b');
        const before = editableHostOf('poc-b');
        composeAt(before as Element, '\uAC00');
        const middle = editableHostOf('poc-b');
        composeAt(middle as Element, '\uAC01');
        const after = editableHostOf('poc-b');
        const row = weImePocReport()?.rows.find((r) => r.id === 'poc-b');
        // Both syllables reach the engine here, because this rig re-acquires the host before each one. That is exactly
        // what a real IME does not do, and it is why these numbers are not native IME evidence (R3 §5).
        expect(row?.canonicalCommits).toBe(2);
        expect(row?.hostReplacements).toBe(2);
        expect(middle).not.toBe(before);
        expect(after).not.toBe(middle);
        expect(weImePocDetach()).toBe(true);
    });

    test('POC-C keeps one editable host, and the session stops seeing the composition at it', () => {
        attached();
        ownCaretIn('poc-c');
        const before = editableHostOf('poc-c');
        composeAt(before as Element, '\uAC00');
        const middle = editableHostOf('poc-c');
        composeAt(middle as Element, '\uAC01');
        const after = editableHostOf('poc-c');
        const row = weImePocReport()?.rows.find((r) => r.id === 'poc-c');
        // The element the person types into never changes, which is what the surface was built to show.
        expect(middle).toBe(before);
        expect(after).toBe(before);
        expect(row?.hostReplacements).toBe(0);
        // The renderer took the kept root off the page itself, and the surface put it back once.
        expect(row?.paintsDetached).toBe(1);
        // The measured outcome: the first syllable commits, and the second is invisible to the session - it is neither
        // committed nor counted as a refusal, because the ownership gate classifies the retired root as foreign and
        // returns before any counter moves. That is the loss signal this milestone is about.
        expect(row?.canonicalCommits).toBe(1);
        expect(row?.canonicalRefusals).toBe(0);
        expect(row?.lastTokens).toContain('foreign-start');
        expect(weImePocDetach()).toBe(true);
    });

    test('the comparison names all three surfaces and says what it has not measured', () => {
        attached();
        const text = weImePocCompare();
        for (const label of ['POC-A browser-native baseline', 'POC-B current WebEditor behaviour',
            'POC-C persistent native input surface']) {
            expect(text).toContain(label);
        }
        expect(text).toContain('lost units');
        expect(text).toContain('Native Windows Korean IME acceptance is not measured by this page on its own');
        expect(weImePocReport()?.note).toContain('product owner');
        expect(weImePocDetach()).toBe(true);
    });

    test('detaching releases every surface, so no recorder survives on the document', () => {
        const container = attached();
        const stage = stageOf('poc-a');
        composeAt(editableHostOf('poc-a') as Element, '\uAC00');
        expect(weImePocDetach()).toBe(true);
        // A recorder left attached would keep counting after the page is gone.
        stage.dispatchEvent(new CompositionEvent('compositionstart', { data: '', bubbles: true }));
        expect(weImePocReport()).toBeNull();
        container.remove();
    });
});
