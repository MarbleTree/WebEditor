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
            'navigation-verification',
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

    // WE-M1.4-P.4.2a §16: the sample a product owner uses to check keyboard navigation by hand. The shapes below are
    // what the manual instructions depend on, so they are pinned rather than assumed to stay in the fixture.
    test('the navigation sample carries every shape the manual verification instructions name', () => {
        const text = sampleText('navigation-verification') as string;
        const parsed = JSON.parse(text) as { sections: { blocks: { id: string; type: string; content?: unknown[] }[] }[] };
        const blocks = parsed.sections[0].blocks;

        // A paragraph long enough to wrap into several visual lines at an ordinary window width.
        const long = blocks.find((block) => block.id === 'p1');
        expect(long).toBeDefined();
        const longText = (long as { content: { text?: string }[] }).content.map((run) => run.text ?? '').join('');
        expect(longText.length).toBeGreaterThan(300);

        // A paragraph shorter than that, which is what makes the preferred horizontal position observable.
        const short = blocks.find((block) => block.id === 'p2');
        const shortText = (short as { content: { text?: string }[] }).content.map((run) => run.text ?? '').join('');
        expect(shortText.length).toBeLessThan(20);

        // An empty paragraph, a hard line break, and a paragraph with several formatted runs.
        expect(blocks.some((block) => (block.content ?? []).length === 0)).toBe(true);
        const runs = (blocks.find((block) => block.id === 'p4') as { content: { marks?: unknown[] }[] }).content;
        expect(runs.length).toBeGreaterThanOrEqual(4);
        expect(runs.filter((run) => run.marks !== undefined).length).toBeGreaterThanOrEqual(3);
        const breakBlock = (blocks.find((block) => block.id === 'p5') as { content: { type?: string }[] }).content;
        expect(breakBlock.some((inline) => inline.type === 'lineBreak')).toBe(true);

        // WE-M1.4-P.4.2a-R1 §9: the aim fixture the manual reproduction of the preferred-position defect depends on.
        // The widths are the point of the fixture, so they are pinned: an aim taken at column 10 in p7 must be wider
        // than p8 and narrower than p9.
        const aimWidths = ['p7', 'p8', 'p9'].map((id) => ((blocks.find((block) => block.id === id) as {
            content: { text?: string }[];
        }).content.map((run) => run.text ?? '').join('')).length);
        expect(aimWidths).toEqual([11, 9, 15]);

        // Korean, mixed Latin and Korean, a combining character and an emoji above the BMP.
        expect(text.includes('\uACD1\uACD2\uACD3')).toBe(true);
        expect(text.includes('mixed with Latin words')).toBe(true);
        expect(text.includes('caf\u0065\u0301')).toBe(true);
        expect(text.includes('\uD83D\uDC60')).toBe(true);

        // No block is empty of text except the one that is meant to be, so a caret is visible in every block.
        expect(blocks.filter((block) => (block.content ?? []).length === 0).length).toBe(1);
    });
});
