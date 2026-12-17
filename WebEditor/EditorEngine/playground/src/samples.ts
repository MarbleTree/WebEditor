// WE-M1.4-P.1 (WP4): the built-in sample documents.
//
// Samples are development-only fixtures the Playground can load without a file dialog. They are written as ordinary
// objects and serialized here, so a sample is always syntactically valid JSON; whether it is a *canonical* document
// is still the boundary's answer, never an assumption made by this module.
//
// The set is chosen for what P.1 has to prove, not for how much it looks like a document: an empty target, the
// supported flow shapes, the read-only structural shapes, the Unicode boundary shapes the P.2 bridge will have to
// survive, and authored content that must be projected as text rather than as markup.

/** The names a caller may pass to `sampleText`. */
export const SAMPLE_NAMES = [
    'empty',
    'flow-basic',
    'flow-structure',
    'unicode-boundaries',
    'hostile-content',
    'navigation-verification',
] as const;

/** One-line description shown next to each name in the Playground control. */
export const SAMPLE_DESCRIPTIONS: Record<string, string> = {
    'empty': 'one section, one empty paragraph',
    'flow-basic': 'paragraphs, empty paragraph, line break, tab, inline marks',
    'flow-structure': 'heading, code, blockquote, list, table, group, image, rule, page break',
    'unicode-boundaries': 'combining marks, family emoji, surrogate pairs, CJK, RTL, ZWJ',
    'hostile-content': 'markup-looking text, control-looking text, inert links',
    'navigation-verification': 'wrapped and short and empty paragraphs, runs, line break, Korean, emoji',
};

function document(sections: unknown[], extras?: Record<string, unknown>): Record<string, unknown> {
    const base: Record<string, unknown> = {
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        sections,
    };
    if (extras !== undefined) {
        for (const key of Object.keys(extras)) {
            base[key] = extras[key];
        }
    }
    return base;
}

const EMPTY = document([
    { id: 's1', blocks: [{ id: 'p1', type: 'paragraph', content: [] }] },
]);

const FLOW_BASIC = document([
    {
        id: 's1',
        blocks: [
            {
                id: 'p1',
                type: 'paragraph',
                content: [
                    { text: 'The quick brown fox' },
                    { type: 'lineBreak' },
                    { text: 'jumps over the lazy dog', marks: ['bold'] },
                ],
            },
            { id: 'p2', type: 'paragraph', content: [] },
            {
                id: 'p3',
                type: 'paragraph',
                content: [
                    { text: 'column one' },
                    { type: 'tab' },
                    { text: 'column two' },
                ],
            },
            {
                id: 'p4',
                type: 'paragraph',
                content: [
                    { text: 'plain ' },
                    { text: 'italic', marks: ['italic'] },
                    { text: ' ' },
                    { text: 'under', marks: [{ type: 'underline', style: 'single' }] },
                    { text: ' ' },
                    { text: 'red', marks: [{ type: 'color', value: '#ff0000' }] },
                    { text: ' ' },
                    { text: 'unlisted colour', marks: [{ type: 'color', value: '#123456' }] },
                ],
            },
        ],
    },
]);

const FLOW_STRUCTURE = document([
    {
        id: 's1',
        blocks: [
            { id: 'h1', type: 'heading', level: 1, content: [{ text: 'Structure sample' }] },
            {
                id: 'code1',
                type: 'code',
                language: 'csharp',
                content: [{ text: 'int x = 1;' }, { text: 'int y = 2;' }],
            },
            {
                id: 'q1',
                type: 'blockquote',
                blocks: [
                    { id: 'pq', type: 'paragraph', content: [{ text: 'Quoted paragraph' }] },
                ],
            },
            {
                id: 'l1',
                type: 'list',
                ordered: false,
                items: [
                    { id: 'li1', blocks: [{ id: 'pla', type: 'paragraph', content: [{ text: 'First item' }] }] },
                    { id: 'li2', blocks: [{ id: 'plb', type: 'paragraph', content: [{ text: 'Second item' }] }] },
                ],
            },
            {
                id: 't1',
                type: 'table',
                columns: [{ width: 120 }, { width: 120 }],
                rows: [
                    {
                        id: 'r1',
                        cells: [
                            { id: 'c1', blocks: [{ id: 'ca', type: 'paragraph', content: [{ text: 'A' }] }] },
                            { id: 'c2', blocks: [{ id: 'cb', type: 'paragraph', content: [{ text: 'B' }] }] },
                        ],
                    },
                ],
            },
            { id: 'g1', type: 'group', name: 'intro', blocks: [
                { id: 'pg', type: 'paragraph', content: [{ text: 'Inside a group' }] },
            ] },
            { id: 'hr1', type: 'horizontalRule' },
            { id: 'pb1', type: 'pageBreak', kind: 'page' },
        ],
    },
]);

const UNICODE_BOUNDARIES = document([
    {
        id: 's1',
        blocks: [
            {
                id: 'p1',
                type: 'paragraph',
                content: [
                    // e + U+0301 combining acute: one grapheme, two code points, two UTF-16 units.
                    { text: 'caf\u0065\u0301' },
                    { text: ' ' },
                    // Family emoji: four code points joined by U+200D, all above the BMP.
                    { text: '\uD83D\uDC60\u200D\uD83D\uDC69\u200D\uD83D\uDC66' },
                    { text: ' ' },
                    { text: '\u4E6C\u4F75\u5B73\u3001' },
                    { text: ' ' },
                    // Right-to-left override followed by Latin, then reset.
                    { text: '\u202F\u202Eabc\u202F def' },
                ],
            },
            { id: 'p2', type: 'paragraph', content: [{ text: 'a\u200Bb\u00ADc' }] },
        ],
    },
]);

const HOSTILE_CONTENT = document([
    {
        id: 's1',
        blocks: [
            {
                id: 'p1',
                type: 'paragraph',
                content: [
                    { text: '<script>alert(1)</script>' },
                    { text: ' ' },
                    { text: '<img src=x onerror=alert(1)>' },
                    { text: ' ' },
                    { text: '</p><p>injected</p>' },
                ],
            },
            {
                id: 'p2',
                type: 'paragraph',
                content: [
                    { text: 'relative', marks: [{ type: 'link', href: '#anchor' }] },
                    { text: ' ' },
                    { text: 'external', marks: [{ type: 'link', href: 'https://example.com/path' }] },
                    { text: ' ' },
                    { text: 'mailto', marks: [{ type: 'link', href: 'mailto:example.com' }] },
                ],
            },
            {
                id: 'p3',
                type: 'paragraph',
                content: [{ text: 'style injection attempt', marks: [{ type: 'style', styleId: 'xss' }] }],
            },
        ],
    },
], {
    // A style mark must name a style this document declares, or the canonical boundary refuses the whole sample for a
    // dangling reference. The hostility here is the style's *name*, which the renderer must never place in markup.
    styles: {
        items: {
            xss: {
                type: 'character',
                name: '<script>alert(1)</script>',
                marks: ['bold'],
            },
        },
    },
});

// WE-M1.4-P.4.2a (directive §16): the sample a product owner uses to check keyboard navigation by hand.
//
// Every block below exists to make one navigation behaviour observable without any document mutation, so the shape
// list is not decoration:
//
//   p1  a long paragraph that wraps into several visual lines at any ordinary window width - the preferred
//       horizontal caret position is only testable against a paragraph taller than one line;
//   p2  a deliberately short paragraph narrower than that preferred position, which is what proves the position
//       survives passing through a line shorter than the one it started on;
//   p3  an empty paragraph, the structural case a vertical sequence has to travel into and back out of;
//   p4  several formatted runs on one line, so a vertical move can be seen crossing a run boundary rather than
//       stopping at one;
//   p5  an explicit line break, the hard-break counterpart of the soft wraps above;
//   p6  Korean, mixed Latin and Korean, combining characters and emoji, which the word-boundary policy has to
//       survive even though Korean text entry itself is deferred to P.4.2b.
//   p7, p8, p9  the WE-M1.4-P.4.2a-R1 aim fixture: three single-line paragraphs of 11, 9 and 15 characters whose
//       letters make the caret offsets readable. They reproduce the reported defect verbatim - aim at column 5, go
//       up twice, click to column 10, go down twice - and the middle line is deliberately narrower than the new aim,
//       so the descent has to land at that line's end and then recover column 10 on the last line.
//
// The text is authored so that no block is a single character: a caret has to be visible in every block, and the
// long paragraph is long enough that the last visual line can fall below the fold, which is what makes the
// caret-visibility scrolling in directive §11 something a person can actually see happen.
const NAVIGATION_VERIFICATION = document([
    {
        id: 's1',
        blocks: [
            {
                id: 'p1',
                type: 'paragraph',
                content: [
                    {
                        text: 'Navigation sample. Press the down arrow repeatedly inside this paragraph and watch '
                            + 'the caret hold its horizontal position as it travels from one rendered line to the next, '
                            + 'even where a later line is shorter than the line it left behind. Press the up arrow '
                            + 'again and the caret should return along the same column.',
                    },
                ],
            },
            { id: 'p2', type: 'paragraph', content: [{ text: 'Short line.' }] },
            { id: 'p3', type: 'paragraph', content: [] },
            {
                id: 'p4',
                type: 'paragraph',
                content: [
                    { text: 'A run in plain text, then a ' },
                    { text: 'bold run', marks: ['bold'] },
                    { text: ', then an ' },
                    { text: 'italic run', marks: ['italic'] },
                    { text: ', then a run carrying an ' },
                    { text: 'underline', marks: [{ type: 'underline', style: 'single' }] },
                    { text: ', and finally a run that wraps onto a second visual line of its own so that a vertical '
                        + 'move crosses a formatting-run boundary rather than a paragraph boundary.', },
                ],
            },
            {
                id: 'p5',
                type: 'paragraph',
                content: [
                    { text: 'The line above ends with an explicit break' },
                    { type: 'lineBreak' },
                    { text: 'and this one begins after it, which is a hard break rather than a soft wrap.' },
                ],
            },
            {
                id: 'p6',
                type: 'paragraph',
                content: [
                    { text: 'Korean: \uACD1\uACD2\uACD3 \uACB0\uACB1\uACB2\uACB3 \uAC9E\uAC9F\uACA0' },
                    { text: ' \uACD1\uACD2\uACD3 mixed with Latin words in one sentence \uACB0\uACB1\uACB2.' },
                    { text: ' Combining: caf\u0065\u0301 na\u0069\u0377ve.' },
                    { text: ' Emoji: \uD83D\uDC60\u200D\uD83D\uDC69\u200D\uD83D\uDC66 and \uD83C\uDFE2.' },
                ],
            },
            // WE-M1.4-P.4.2a-R1 (directive §9): the product-owner fixture, reproduced verbatim so the reported
            // preferred-position defect can be re-created by hand. The three lines are 11, 9 and 15 characters wide,
            // so an aim taken at column 10 in the first line is wider than the second line and narrower than the third.
            { id: 'p7', type: 'paragraph', content: [{ text: 'ABCDEFGHIJK' }] },
            { id: 'p8', type: 'paragraph', content: [{ text: 'ABCDEFGHI' }] },
            { id: 'p9', type: 'paragraph', content: [{ text: 'ABCDEFGHIJKLMNO' }] },
        ],
    },
]);

const SAMPLES: Record<string, Record<string, unknown>> = {
    'empty': EMPTY,
    'flow-basic': FLOW_BASIC,
    'flow-structure': FLOW_STRUCTURE,
    'unicode-boundaries': UNICODE_BOUNDARIES,
    'hostile-content': HOSTILE_CONTENT,
    'navigation-verification': NAVIGATION_VERIFICATION,
};

/**
 * The canonical text of a named sample, or null when the name is not one of the built-ins.
 *
 * Returning null rather than throwing keeps an unknown sample name a Playground-level refusal the host can display,
 * consistent with every other refusal in this layer.
 */
export function sampleText(name: string): string | null {
    if (!Object.prototype.hasOwnProperty.call(SAMPLES, name)) {
        return null;
    }
    return JSON.stringify(SAMPLES[name]);
}
