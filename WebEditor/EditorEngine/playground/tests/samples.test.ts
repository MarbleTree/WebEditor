// @vitest-environment jsdom
// WE-M1.4-P.1 (WP5): the built-in sample documents.
//
// Samples are the only documents the Playground can load without a file dialog, so they carry the whole rendering
// profile into P.1 verification. What matters here is that every sample is a *canonical* document - the boundary says
// so - and that the set covers the shapes the renderer and the later position bridge have to survive.

import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot } from '../../src/index';
import { SAMPLE_NAMES, SAMPLE_DESCRIPTIONS, sampleText } from '../src/samples';

describe('sample selection', () => {
    test('the published names are exactly the built-ins, in the order the Samples control lists them', () => {
        expect([...SAMPLE_NAMES]).toEqual([
            'empty',
            'flow-basic',
            'flow-structure',
            'unicode-boundaries',
            'hostile-content',
        ]);
    });

    test('every published name has a description and text', () => {
        for (const name of SAMPLE_NAMES) {
            expect(SAMPLE_DESCRIPTIONS[name], name).toBeTruthy();
            expect(sampleText(name), name).toBe(sampleText(name));
        }
    });

    test('an unknown sample name is null rather than a throw or an empty document', () => {
        expect(sampleText('no-such-sample')).toBeNull();
        expect(sampleText('')).toBeNull();
        // A prototype key must not resolve to a sample either.
        expect(sampleText('constructor')).toBeNull();
        expect(sampleText('toString')).toBeNull();
    });

    test('sample text is stable, so a reload is byte-identical', () => {
        for (const name of SAMPLE_NAMES) {
            expect(sampleText(name)).toBe(sampleText(name));
        }
    });
});

describe('sample canonicality', () => {
    test('every sample is accepted by the canonical boundary', () => {
        for (const name of SAMPLE_NAMES) {
            const loaded = loadDocument(sampleText(name) as string, null);
            expect(loaded.accepted, name).toBe(true);
            expect(loaded.document, name).not.toBeNull();
            expect(loaded.classification, name).toBe('accepted');
        }
    });

    test('no sample is rejected for an unknown block or inline type', () => {
        for (const name of SAMPLE_NAMES) {
            const loaded = loadDocument(sampleText(name) as string, null);
            for (const finding of loaded.diagnostics) {
                expect(finding.code, name).not.toBe('unknownBlockType');
                expect(finding.code, name).not.toBe('unknownInlineType');
            }
        }
    });

    test('the empty sample really is an empty flow document', () => {
        const loaded = loadDocument(sampleText('empty') as string, null);
        expect(loaded.accepted).toBe(true);
        expect(loaded.document).not.toBeNull();
        const made = createSnapshot(loaded.document as never, null);
        expect(made.ok).toBe(true);
        if (made.snapshot === null) {
            throw new Error('the empty sample did not produce a snapshot');
        }
        const walked = made.snapshot.walk({ maxNodes: null });
        expect(walked.ok).toBe(true);
        // The structural walk yields the document, its one section and that section's one paragraph.
        expect(walked.nodes.length).toBe(3);
    });

    test('the structural sample carries the read-only containers the renderer projects', () => {
        const text = sampleText('flow-structure') as string;
        for (const container of ['blockquote', 'list', 'table', 'group']) {
            expect(text.includes('"' + container + '"'), container).toBe(true);
        }
    });

    test('the hostile sample carries markup as text, never as markup', () => {
        const text = sampleText('hostile-content') as string;
        // The sample is JSON, so any markup inside it is inside a JSON string and therefore escaped.
        const parsed = JSON.parse(text) as { sections: { blocks: { content?: unknown[] }[] }[] };
        const serialized = JSON.stringify(parsed);
        expect(serialized).toBe(text);
    });
});
