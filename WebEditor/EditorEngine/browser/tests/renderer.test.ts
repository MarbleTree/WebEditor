// @vitest-environment jsdom
// WE-M1.4-P.1 (WP5): the flow renderer's own guarantees.
//
// These cover the P.1 exit-gate items that belong to the projection rather than to the page: supported flow rendering,
// nested read-only structure, unsupported and opaque placeholders, safe rendering of hostile authored content, inert
// links, zero external resource loading, the presentation resource allowances, and projection-generation invalidation
// (amendment F05). The snapshot is the real one, published through the accepted canonical boundary.

import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot } from '../../src/index';
import { FlowRenderer, RENDERER_STYLESHEET } from '../src/renderer';

function snapshotOf(documentText: object) {
    const loaded = loadDocument(JSON.stringify(documentText), null);
    if (!loaded.accepted) {
        throw new Error('fixture must be accepted: '
            + loaded.diagnostics.map((d) => d.code + ' ' + d.message).join('; '));
    }
    const made = createSnapshot(loaded.document!, null);
    if (!made.ok) {
        throw new Error('fixture must publish: '
            + made.diagnostics.map((d) => d.code + ' ' + d.message).join('; '));
    }
    return { snapshot: made.snapshot!, identity: made.snapshot!.identity };
}

// Structural addresses are written the way the engine writes them: container plus authored index, from the root down.
const SECTION0 = [{ container: 'sections', index: 0 }];
function blockAddress(identity: string, index: number) {
    return { snapshotId: identity, path: [...SECTION0, { container: 'blocks', index }] };
}

function flowDocument(blocks: object[]): object {
    return {
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks }],
    };
}

// A paragraph carrying every projection the flow path supports: plain text, an authorized mark, a mapped colour, an
// unmapped colour, an inert link, a hidden run, a tab and a line break; then an empty paragraph, a heading and code.
const FLOW = flowDocument([
    {
        id: 'p1',
        type: 'paragraph',
        content: [
            { text: 'Hello ' },
            { text: 'bold', marks: ['bold'] },
            { text: ', ' },
            { text: 'red', marks: [{ type: 'color', value: '#ff0000' }] },
            { text: ', ' },
            { text: 'unmapped', marks: [{ type: 'color', value: '#c00000' }] },
            { text: ' and ' },
            { text: 'a link', marks: [{ type: 'link', href: 'https://example.com/a' }] },
            { type: 'lineBreak' },
            { text: 'hidden', marks: ['hidden'] },
            { type: 'tab' },
            { text: 'end' },
        ],
    },
    { id: 'p2', type: 'paragraph', content: [] },
    { id: 'h1', type: 'heading', level: 1, content: [{ text: 'Title' }] },
    { id: 'c1', type: 'code', language: 'csharp', content: [{ text: 'int x = 1;' }] },
]);

// The read-only structural containers: blockquote, list, table and group, each with real nested content.
const STRUCTURE = flowDocument([
    {
        id: 'q1',
        type: 'blockquote',
        blocks: [{ id: 'q1p', type: 'paragraph', content: [{ text: 'Quoted' }] }],
    },
    {
        id: 'l1',
        type: 'list',
        ordered: false,
        items: [{
            id: 'li1',
            blocks: [{ id: 'l1p', type: 'paragraph', content: [{ text: 'Item one' }] }],
        }],
    },
    {
        id: 't1',
        type: 'table',
        columns: [{ width: 165 }],
        rows: [{
            id: 'r1',
            cells: [{ id: 'c1', blocks: [{ id: 'c1p', type: 'paragraph', content: [{ text: 'Cell' }] }] }],
        }],
    },
    {
        id: 'g1',
        type: 'group',
        name: 'intro',
        blocks: [{ id: 'g1p', type: 'paragraph', content: [{ text: 'Grouped' }] }],
    },
]);

// Content the projection must not interpret: an opaque block, an extension block, and the two structural empties.
const UNSUPPORTED = flowDocument([
    {
        id: 'o1',
        type: 'opaque',
        kind: 'fixed-layout',
        description: 'A fixed-layout frame the canonical layer preserved.',
        fallback: 'The blocks that follow stand in for it.',
    },
    {
        id: 'x1',
        type: 'ext:acme.crm',
        description: 'An Acme CRM block the canonical layer preserved.',
        fallback: 'No presentation is defined for it.',
    },
    { id: 'hr1', type: 'horizontalRule' },
    { id: 'pb1', type: 'pageBreak', kind: 'page' },
]);

// Authored content that looks like markup. It is text, and it must stay text.
const HOSTILE = flowDocument([
    {
        id: 'hp',
        type: 'paragraph',
        content: [
            { text: '<img src=x onerror=alert(1)>' },
            { text: '<script>alert("x")</script>' },
            { text: '<a href="javascript:alert(1)">click</a>' },
            { text: '</p></head><style>body{background:url(https://example.com/track)}</style>' },
        ],
    },
]);

function spansUnder(root: HTMLElement, filter: (element: HTMLElement) => boolean): HTMLElement[] {
    return (Array.from(root.querySelectorAll('span') as NodeListOf<HTMLElement>)).filter(filter);
}

function projected(documentText: object) {
    const made = snapshotOf(documentText);
    const renderer = new FlowRenderer();
    const outcome = renderer.render(made.snapshot);
    if (!outcome.ok) {
        throw new Error('fixture must project: ' + outcome.faults.map((f) => f.code + ' ' + f.detail).join('; '));
    }
    const root = outcome.root as HTMLElement;
    document.body.appendChild(root);
    return { renderer, root, identity: made.identity };
}

describe('FlowRenderer projection shape', () => {
    test('starts with nothing projected', () => {
        const renderer = new FlowRenderer();
        expect(renderer.projectionId()).toBe(0);
        expect(renderer.projectedIdentity()).toBe(null);
        expect(renderer.lastOutcome()).toBe(null);
        expect(renderer.elementOf({ snapshotId: 'snapshot:1:none', path: [] })).toBe(null);
    });

    test('projects the flow containers as their own elements', () => {
        const { renderer, root } = projected(FLOW);
        expect(root.tagName).toBe('DIV');
        expect(root.className).toBe('we-flow');
        const section = root.firstElementChild as HTMLElement;
        expect(section.className).toBe('we-section');
        expect(section.getAttribute('data-we-id')).toBe('s1');
        const blocks = Array.from(section.children) as HTMLElement[];
        expect(blocks.map((b) => b.tagName)).toEqual(['P', 'P', 'DIV', 'PRE']);
        expect(blocks.map((b) => b.className)).toEqual([
            'we-paragraph', 'we-paragraph', 'we-heading', 'we-code',
        ]);
        renderer.dispose();
    });

    test('keeps authored text byte-identical and in authored order', () => {
        const { renderer, root } = projected(FLOW);
        const section = root.firstElementChild as HTMLElement;
        const paragraph = section.children[0] as HTMLElement;
        const runs = spansUnder(paragraph, (r) => r.classList.contains('we-run'));
        expect(runs.map((r) => r.textContent)).toEqual([
            'Hello ', 'bold', ', ', 'red', ', ', 'unmapped', ' and ', 'a link', 'hidden', 'end',
        ]);
        // A line break projects as an element, so it contributes no text of its own.
        expect(paragraph.textContent).toBe('Hello bold, red, unmapped and a linkhidden\u2192end');
        renderer.dispose();
    });

    test('marks empty paragraphs, hidden runs, tabs and line breaks', () => {
        const { renderer, root } = projected(FLOW);
        const section = root.firstElementChild as HTMLElement;
        const empty = section.children[1] as HTMLElement;
        expect(empty.children.length).toBe(0);
        expect(empty.textContent).toBe('');

        const paragraph = section.children[0] as HTMLElement;
        const hidden = spansUnder(paragraph, (r) => r.classList.contains('we-hidden'));
        expect(hidden.length).toBe(1);
        expect(hidden[0].getAttribute('data-we-hidden')).toBe('1');
        expect(hidden[0].textContent).toBe('hidden');

        const tabs = spansUnder(paragraph, (r) => r.classList.contains('we-tab'));
        expect(tabs.length).toBe(1);
        expect(tabs[0].getAttribute('aria-hidden')).toBe('true');
        // A renderer-owned glyph, not a literal tab character and not canonical content (amendment F06.4).
        expect(tabs[0].textContent).toBe('\u2192');
        expect(tabs[0].textContent.includes('\t')).toBe(false);

        expect((paragraph.querySelector('br') as HTMLElement).className).toBe('we-break');
        renderer.dispose();
    });

    test('styles authorized marks from the fixed token tables only', () => {
        const { renderer, root } = projected(FLOW);
        const section = root.firstElementChild as HTMLElement;
        const paragraph = section.children[0] as HTMLElement;
        const bold = spansUnder(paragraph, (r) => r.classList.contains('we-bold'));
        expect(bold.length).toBe(1);
        expect(bold[0].textContent).toBe('bold');

        const red = spansUnder(paragraph, (r) => r.classList.contains('we-accentRed'));
        expect(red.length).toBe(1);
        expect(red[0].textContent).toBe('red');

        const deferred = spansUnder(paragraph, (r) => r.classList.contains('we-mark-deferred'));
        expect(deferred.length).toBe(1);
        expect(deferred[0].textContent).toBe('unmapped');
        expect(deferred[0].getAttribute('data-we-color')).toBe('unmapped');

        // No authored colour value reaches the DOM, mapped or unmapped (amendment F06.2).
        expect(root.outerHTML.toLowerCase().includes('#c00000')).toBe(false);
        expect(root.outerHTML.toLowerCase().includes('#ff0000')).toBe(false);
        renderer.dispose();
    });

    test('renders links as inert affordances with no navigable attribute', () => {
        const { renderer, root } = projected(FLOW);
        const links = Array.from(root.querySelectorAll('[data-we-link]') as NodeListOf<HTMLElement>);
        expect(links.length).toBe(1);
        expect(links[0].getAttribute('data-we-link')).toBe('recognized');
        expect(links[0].classList.contains('we-link-inert')).toBe(true);
        expect(links[0].tagName).toBe('SPAN');
        expect(links[0].hasAttribute('href')).toBe(false);
        expect(root.querySelectorAll('a').length).toBe(0);
        expect(root.outerHTML.includes('href=')).toBe(false);
        // The authored target is not reproduced anywhere the browser could act on it.
        expect(root.outerHTML.includes('example.com')).toBe(false);
        renderer.dispose();
    });

    test('projects nested structure read-only, with its content still visible', () => {
        const { renderer, root } = projected(STRUCTURE);
        const section = root.firstElementChild as HTMLElement;
        const blocks = Array.from(section.children) as HTMLElement[];
        expect(blocks.map((b) => b.tagName)).toEqual(['BLOCKQUOTE', 'UL', 'TABLE', 'DIV']);
        for (const block of blocks) {
            expect(block.classList.contains('we-readonly')).toBe(true);
        }
        expect(blocks[0].querySelector('p')!.textContent).toBe('Quoted');
        expect(blocks[1].querySelector('li')!.getAttribute('data-we-role')).toBe('list-item');
        expect(blocks[1].querySelector('p')!.textContent).toBe('Item one');
        expect(blocks[2].querySelector('colgroup')!.getAttribute('data-we-role')).toBe('column-group');
        expect(blocks[2].querySelector('tbody')!.querySelector('tr')!.querySelector('td')!.textContent).toBe('Cell');
        expect(blocks[3].querySelector('p')!.textContent).toBe('Grouped');
        const outcome = renderer.lastOutcome()!;
        expect(outcome.readOnly).toBe(4);
        renderer.dispose();
    });

    test('gives unsupported and opaque content a renderer-owned placeholder', () => {
        const { renderer, root } = projected(UNSUPPORTED);
        const section = root.firstElementChild as HTMLElement;
        const blocks = Array.from(section.children) as HTMLElement[];
        expect(blocks.length).toBe(4);
        for (const block of blocks) {
            expect(block.classList.contains('we-placeholder')).toBe(true);
            expect(block.tagName).toBe('DIV');
            expect(block.childNodes.length).toBe(1);
        }
        // Every label comes from the renderer's closed vocabulary, never from authored content.
        expect(blocks.map((b) => b.textContent)).toEqual(
            ['[opaque]', '[extension]', '[horizontalRule]', '[pageBreak]']);
        expect(renderer.lastOutcome()!.placeholders).toBe(4);
        renderer.dispose();
    });

    test('renders hostile authored content as text, never as markup', () => {
        const { renderer, root } = projected(HOSTILE);
        for (const selector of ['script', 'img', 'a', 'style', 'iframe', 'link', 'object', 'embed']) {
            expect(root.querySelectorAll(selector).length).toBe(0);
        }
        // The markup survives only as escaped text inside a projected run: no element or attribute form of it exists.
        for (const element of Array.from(root.querySelectorAll('*')) as HTMLElement[]) {
            for (const name of ['href', 'src', 'srcset', 'style', 'onclick', 'onerror']) {
                expect(element.hasAttribute(name)).toBe(false);
            }
        }
        const section = root.firstElementChild as HTMLElement;
        const paragraph = section.children[0] as HTMLElement;
        expect(spansUnder(paragraph, (r) => r.classList.contains('we-run')).map((r) => r.textContent)).toEqual([
            '<img src=x onerror=alert(1)>',
            '<script>alert("x")</script>',
            '<a href="javascript:alert(1)">click</a>',
            '</p></head><style>body{background:url(https://example.com/track)}</style>',
        ]);
        renderer.dispose();
    });

    test('loads no external resource and sets no actable attribute', () => {
        const { renderer, root } = projected(STRUCTURE);
        expect(root.querySelectorAll('img,iframe,embed,object,source,link,video,audio').length).toBe(0);
        const elements = Array.from(root.querySelectorAll('*')) as HTMLElement[];
        expect(elements.length).toBeGreaterThan(0);
        for (const element of elements) {
            for (const name of ['src', 'srcset', 'href', 'data', 'style', 'formaction', 'srcdoc']) {
                expect(element.hasAttribute(name)).toBe(false);
            }
        }
        renderer.dispose();
    });

    test('the stylesheet is renderer-owned and carries no authored value or URL', () => {
        expect(RENDERER_STYLESHEET.includes('url(')).toBe(false);
        expect(RENDERER_STYLESHEET.includes('http')).toBe(false);
        expect(RENDERER_STYLESHEET.includes('<')).toBe(false);
        for (const rule of RENDERER_STYLESHEET.split('\n')) {
            expect(rule.trim().length).toBeGreaterThan(0);
            expect(rule.includes('{') && rule.endsWith('}')).toBe(true);
        }
    });

    test('refuses projection work beyond the node allowance before building anything', () => {
        const made = snapshotOf(FLOW);
        const renderer = new FlowRenderer({ maxProjectedNodes: 2 });
        const outcome = renderer.render(made.snapshot);
        expect(outcome.ok).toBe(false);
        expect(outcome.faults.map((f) => f.code)).toContain('oversizeProjection');
        expect(outcome.root).toBe(null);
        expect(renderer.projectedIdentity()).toBe(null);
        expect(renderer.elementOf(blockAddress(made.identity, 0))).toBe(null);
        expect(renderer.lastOutcome()).toBe(outcome);
    });

    test('refuses authored text beyond the projection allowance', () => {
        const made = snapshotOf(FLOW);
        const renderer = new FlowRenderer({ maxProjectedTextCodeUnits: 4 });
        const outcome = renderer.render(made.snapshot);
        expect(outcome.ok).toBe(false);
        expect(outcome.faults.some((f) => f.detail.includes('authored text'))).toBe(true);
        expect(outcome.root).toBe(null);
    });

    test('reports the counts of the projection it built', () => {
        const made = snapshotOf(UNSUPPORTED);
        const renderer = new FlowRenderer();
        const outcome = renderer.render(made.snapshot);
        expect(outcome.ok).toBe(true);
        expect(outcome.projectionId).toBe(1);
        expect(outcome.nodes).toBeGreaterThan(0);
        expect(outcome.elements).toBeGreaterThan(0);
        expect(outcome.placeholders).toBe(4);
        expect(outcome.readOnly).toBe(0);
        expect(outcome.linkAffordances).toBe(0);
        expect(outcome.textUnits).toBe(0);
        expect(renderer.lastOutcome()).toBe(outcome);
    });

    test('a rebuild invalidates the previous projection generation', () => {
        const renderer = new FlowRenderer();
        const first = snapshotOf(FLOW);
        const firstOutcome = renderer.render(first.snapshot);
        const firstRoot = firstOutcome.root as HTMLElement;
        document.body.appendChild(firstRoot);
        const address = blockAddress(first.identity, 0);
        expect(renderer.elementOf(address)).not.toBe(null);
        expect(renderer.projectionId()).toBe(1);

        const second = snapshotOf(STRUCTURE);
        const secondOutcome = renderer.render(second.snapshot);
        document.body.appendChild(secondOutcome.root as HTMLElement);
        expect(secondOutcome.projectionId).toBe(2);
        // The old handle is gone from the page and from the handle table, even though the DOM object still exists.
        expect(renderer.elementOf(address)).toBe(null);
        expect(renderer.elementOf({ snapshotId: first.identity, path: [] })).toBe(null);
        expect(firstRoot.isConnected).toBe(false);
        expect(renderer.elementOf({ snapshotId: second.identity, path: [] })).toBe(secondOutcome.root);
        document.body.removeChild(secondOutcome.root as HTMLElement);

        renderer.dispose();
        expect(renderer.projectionId()).toBe(2);
        expect(renderer.projectedIdentity()).toBe(null);
        expect(renderer.lastOutcome()).toBe(null);
    });

    test('rejects addresses it never created', () => {
        const { renderer, root, identity } = projected(FLOW);
        expect(root.getAttribute('data-we-id')).toBe(null);
        expect(renderer.elementOf({ snapshotId: 'snapshot:1:other', path: SECTION0 })).toBe(null);
        expect(renderer.elementOf({ snapshotId: identity, path: [{ container: 'nonsense', index: 0 }] })).toBe(null);
        expect(renderer.elementOf({ snapshotId: identity, path: [{ container: 'blocks', index: -1 }] })).toBe(null);
        expect(renderer.elementOf({ snapshotId: identity, path: [...SECTION0, { container: 'blocks', index: 99 }] })).toBe(null);
        renderer.dispose();
    });

    test('resolves a structural address to the element that projects it', () => {
        const { renderer, identity } = projected(STRUCTURE);
        const table = renderer.elementOf(blockAddress(identity, 2));
        expect(table).not.toBe(null);
        expect((table as HTMLElement).tagName).toBe('TABLE');
        expect((table as HTMLElement).classList.contains('we-readonly')).toBe(true);

        const cellParagraph = renderer.elementOf({
            snapshotId: identity,
            path: [
                ...SECTION0,
                { container: 'blocks', index: 2 },
                { container: 'rows', index: 0 },
                { container: 'cells', index: 0 },
                { container: 'blocks', index: 0 },
            ],
        });
        expect(cellParagraph).not.toBe(null);
        expect((cellParagraph as HTMLElement).textContent).toBe('Cell');
        renderer.dispose();
    });
});
