// WE-M1.4-P.1 (WP3): the limited flow renderer.
//
// The renderer reads a published snapshot through the public query surface only - `walk` for structure and
// `inlineContentOf` for a block's own inline content - and projects it into freshly created DOM. It never writes
// back: there is no path from this module to a canonical mutation, and no document model is built here (AD-P01).
// The projection is a presentation of the snapshot, and the snapshot remains the only authority.
//
// Two generations are tracked separately, as amendment F05 requires. The snapshot generation belongs to the session;
// the projection generation belongs to this renderer and advances on every rebuild, so a DOM handle taken from a
// rebuild of the *same* snapshot is still recognised as stale rather than silently reused.

import type { Snapshot } from '../../src/snapshot/snapshot';
import type { SnapshotAddress, TraversalNode } from '../../src/traversal/types';
import type { InlineContentOutcome, InlineOccurrenceRecord, MarkOccurrenceRecord } from '../../src/snapshot/types';

import {
    BLOCK_COVERAGE,
    BLOCK_RENDER,
    INLINE_COVERAGE,
    COLOR_TOKENS,
    STYLE_TOKENS,
    AUTHORIZED_MARK_TYPES,
    isExtensionName,
} from './coverage';
import { classifyHref, applyInertLinkAffordance } from './uriPolicy';
import { PresentationAllowances, allowancesOf } from './limits';
import { PlaygroundCode } from './codes';

// The collision-free key of a structural path. The public engine entry point does not publish the engine's own
// `structuralPathKey`, and the shipped browser artifact must not take a runtime dependency on engine internals, so
// the same injective rendering is produced here from the closed container vocabulary. The equivalence is proved
// against the engine's own function in the unit tests, which may import internals freely.
const KEY_CONTAINERS = ['sections', 'blocks', 'content', 'items', 'rows', 'columns', 'cells', 'marks'];

export function pathKeyOf(path: readonly { container: string; index: number }[]): string | null {
    let key = '';
    for (let index = 0; index < path.length; index += 1) {
        const step = path[index];
        if (KEY_CONTAINERS.indexOf(step.container) < 0) {
            return null;
        }
        if (!Number.isSafeInteger(step.index) || step.index < 0) {
            return null;
        }
        key = key + step.container + ':' + step.index + ';';
    }
    return key;
}

/** One fault the renderer can report. Codes are Playground-layer codes, never engine codes. */
export interface RenderFault {
    code: PlaygroundCode;
    detail: string;
}

/** The outcome of one projection build. */
export interface RenderOutcome {
    ok: boolean;
    /** The projected root, or null when the build was refused. */
    root: HTMLElement | null;
    /** The projection generation this outcome belongs to. */
    projectionId: number;
    /** Canonical structural occurrences the walk reported. */
    nodes: number;
    /** DOM elements this projection created. */
    elements: number;
    /** Code units of authored text carried into the projection. */
    textUnits: number;
    /** Unsupported or opaque content replaced by a renderer-owned placeholder. */
    placeholders: number;
    /** Read-only structural projections (blockquote, group, list, table). */
    readOnly: number;
    /** Inert link affordances applied to projected runs. */
    linkAffordances: number;
    faults: RenderFault[];
}

/**
 * The fixed stylesheet the Playground host installs once. Every rule is renderer-owned: no authored value from a
 * document reaches a stylesheet, a `style` attribute or a URL (RenderingCoverage §7, amendment F06.2).
 */
export const RENDERER_STYLESHEET = [
    '.we-flow{font-family:system-ui,sans-serif;line-height:1.4;max-width:72em}',
    '.we-section{margin:0 0 1em}',
    '.we-paragraph,.we-heading,.we-code{margin:0 0 .5em;white-space:pre-wrap}',
    '.we-heading{font-weight:600}',
    '.we-code{white-space:pre;overflow-x:auto}',
    '.we-blockquote{margin:0 0 .5em 1em;border-left:3px solid #888;padding-left:.6em}',
    '.we-group{margin:0 0 .5em}',
    '.we-list{margin:0 0 .5em;padding-left:1.6em}',
    '.we-table{border-collapse:collapse;margin:0 0 .5em}',
    '.we-table-cell{border:1px solid #888;padding:.2em .4em;vertical-align:top}',
    '.we-readonly{outline:1px dashed #888;outline-offset:2px}',
    '.we-run{white-space:pre-wrap}',
    '.we-tab{font-family:ui-monospace,monospace;color:#666}',
    '.we-placeholder{font-family:ui-monospace,monospace;color:#666;border:1px dashed #aaa;padding:0 .2em}',
    '.we-bold{font-weight:700}.we-italic{font-style:italic}',
    '.we-underline{text-decoration:underline}.we-strike{text-decoration:line-through}',
    '.we-sub{vertical-align:sub}.we-sup{vertical-align:super}',
    '.we-inline-code{font-family:ui-monospace,monospace}',
    '.we-smallcaps{font-variant:small-caps}.we-allcaps{text-transform:uppercase}',
    '.we-ink{color:#000000}.we-paper{color:#ffffff}.we-accentRed{color:#ff0000}',
    '.we-accentBlue{color:#0000ff}.we-accentGreen{color:#008000}.we-accentGrey{color:#808080}',
    '.we-highlightYellow{background:#ffff00}',
    // Hidden text is an inspection policy, not a canonical change: it stays in the document and is presented as an
    // affordance only while the Playground is showing it (amendment F06.4).
    '.we-hidden{opacity:.35;text-decoration:underline dotted}',
    '.we-link-inert{text-decoration:underline dotted}',
    '.we-mark-deferred{outline:1px dotted #aaa}',
    '.we-title-token{font-weight:600}',
].join('\n');

/**
 * The attribute the installed stylesheet carries. It exists so "install once" can be decided against the document
 * rather than against one renderer instance, and so nothing else on the page can be mistaken for the renderer's own
 * stylesheet.
 */
export const STYLESHEET_MARKER = 'data-we-renderer';

export class FlowRenderer {
    private readonly allowances: PresentationAllowances;

    private root: HTMLElement | null = null;
    private generation = 0;
    private identity: string | null = null;
    /** The elements this projection created, keyed by the structural path of the occurrence they project. */
    private handles = new Map<string, HTMLElement>();
    private last: RenderOutcome | null = null;
    private readonly allowanceFaults: string[];

    constructor(allowances?: Partial<PresentationAllowances> | null) {
        const merged = allowancesOf(allowances ?? null);
        this.allowances = merged.allowances;
        this.allowanceFaults = merged.faults;
    }

    /**
     * Project a published snapshot into a fresh DOM tree.
     *
     * The previous projection is discarded rather than patched: amendment F05 requires that a rebuild invalidate old
     * DOM handles even when the snapshot did not change, and rebuilding from the snapshot is the only way to guarantee
     * that. Nothing is attached to the caller's document until the whole build has passed its gates.
     */
    render(snapshot: Snapshot): RenderOutcome {
        const faults: RenderFault[] = [];
        for (let index = 0; index < this.allowanceFaults.length; index += 1) {
            // A misconfigured presentation allowance is a permanent condition, so it is reported on every build
            // rather than being silently replaced by the default.
            faults.push({ code: 'oversizeProjection', detail: this.allowanceFaults[index] });
        }
        this.detach();

        // The walk is the read that sizes the work, so it is charged before any element is created. `maxNodes: null`
        // asks for the snapshot's own canonical allowance; a truncated walk means the canonical document is larger than
        // the engine will publish, and the presentation layer refuses rather than projecting a partial document.
        const walked = snapshot.walk({ maxNodes: null });
        if (!walked.ok || walked.truncated) {
            faults.push({
                code: 'oversizeProjection',
                detail: walked.truncated
                    ? 'the snapshot reports more structural occurrences than its own allowance publishes'
                    : 'the structural walk refused: ' + walked.diagnostics.map((finding) => finding.code + ': ' + finding.message).join('; '),
            });
            return this.refused(faults, walked.nodes.length, 0, 0, 0, 0, 0);
        }

        if (walked.nodes.length > this.allowances.maxProjectedNodes) {
            faults.push({
                code: 'oversizeProjection',
                detail: walked.nodes.length + ' structural occurrences exceed the projection allowance of '
                    + this.allowances.maxProjectedNodes,
            });
            return this.refused(faults, walked.nodes.length, 0, 0, 0, 0, 0);
        }

        // Pass one: read every block's inline content and charge the text allowance before building anything. Each
        // block is therefore read from the snapshot exactly once.
        const outcomes = new Map<string, InlineContentOutcome>();
        const blockKeys: string[] = [];
        let textUnits = 0;
        let overText = false;

        for (let index = 0; index < walked.nodes.length; index += 1) {
            const node = walked.nodes[index];
            if (node.kind !== 'block') {
                continue;
            }
            const key = pathKeyOf(node.address.path);
            if (key === null) {
                continue;
            }
            const outcome = snapshot.inlineContentOf(node.address);
            outcomes.set(key, outcome);
            blockKeys.push(key);

            for (let at = 0; at < outcome.occurrences.length; at += 1) {
                textUnits += outcome.occurrences[at].text.length;
                if (textUnits > this.allowances.maxProjectedTextCodeUnits) {
                    overText = true;
                    break;
                }
            }
            if (overText) {
                break;
            }
        }

        if (overText) {
            faults.push({
                code: 'oversizeProjection',
                detail: 'authored text exceeds the projection allowance of ' + this.allowances.maxProjectedTextCodeUnits + ' code units',
            });
            return this.refused(faults, walked.nodes.length, 0, textUnits, 0, 0, 0);
        }

        // Pass two: build.
        this.generation += 1;
        this.identity = snapshot.identity;

        let elements = 0;
        let placeholders = 0;
        let readOnly = 0;
        let linkAffordances = 0;
        let aborted = false;

        // The ancestor chain of the occurrence being projected. A table is the only occurrence whose children go
        // somewhere other than the element they project, so a stack entry carries the two slots a table needs.
        interface Slot {
            depth: number;
            element: HTMLElement;
            columnSlot: Element | null;
            rowSlot: Element | null;
        }
        const stack: Slot[] = [];

        for (let index = 0; index < walked.nodes.length; index += 1) {
            const node = walked.nodes[index];

            // Marks are styling on the run that carries them, and a block's inline occurrences are projected from
            // the block's own read, so neither becomes an element here. They are still counted in `nodes`.
            if (node.kind === 'mark' || node.kind === 'inline') {
                continue;
            }

            while (stack.length > 0 && stack[stack.length - 1].depth >= node.depth) {
                stack.pop();
            }

            const parent = stack.length > 0 ? stack[stack.length - 1] : null;
            let host: Element | null = null;
            if (parent !== null) {
                if (node.kind === 'table-column' && parent.columnSlot !== null) {
                    host = parent.columnSlot;
                } else if (node.kind === 'table-row' && parent.rowSlot !== null) {
                    host = parent.rowSlot;
                } else {
                    host = parent.element;
                }
            }

            const element = this.createStructuralElement(node, outcomes);
            if (element === null) {
                // A kind the coverage tables do not describe. Refuse rather than invent a projection for it.
                faults.push({ code: 'oversizeProjection', detail: 'unprojectable structural kind: ' + node.kind });
                aborted = true;
                break;
            }

            elements += 1;
            if (elements > this.allowances.maxProjectedNodes) {
                faults.push({
                    code: 'oversizeProjection',
                    detail: 'projection exceeded the element allowance of ' + this.allowances.maxProjectedNodes,
                });
                aborted = true;
                break;
            }

            if (host !== null) {
                host.appendChild(element);
            } else if (node.depth !== 0) {
                // A non-root occurrence with no projected parent means the walk is not a tree the projection can
                // attach to; refusing keeps a partial document from being presented as complete.
                faults.push({ code: 'oversizeProjection', detail: 'occurrence has no projected parent at depth ' + node.depth });
                aborted = true;
                break;
            }

            this.handles.set(pathKeyOf(node.address.path) ?? '', element);

            if (element.classList.contains('we-placeholder')) {
                placeholders += 1;
            }
            if (element.classList.contains('we-readonly')) {
                readOnly += 1;
            }

            if (node.kind === 'block') {
                const outcome = outcomes.get(pathKeyOf(node.address.path) ?? '');
                const filled = outcome === undefined ? null : outcome;
                if (filled !== null) {
                    const created = this.fillInlineContent(element, filled);
                    elements += created;
                    if (elements > this.allowances.maxProjectedNodes) {
                        faults.push({
                            code: 'oversizeProjection',
                            detail: 'projection exceeded the element allowance of ' + this.allowances.maxProjectedNodes,
                        });
                        aborted = true;
                        break;
                    }
                }
            }

            const entry: Slot = { depth: node.depth, element, columnSlot: null, rowSlot: null };
            if (element.classList.contains('we-table')) {
                const colgroup = document.createElement('colgroup');
                const tbody = document.createElement('tbody');
                colgroup.setAttribute('data-we-role', 'column-group');
                tbody.setAttribute('data-we-role', 'row-group');
                element.appendChild(colgroup);
                element.appendChild(tbody);
                elements += 2;
                entry.columnSlot = colgroup;
                entry.rowSlot = tbody;
            }
            stack.push(entry);

            if (node.depth === 0) {
                this.root = element;
            }
        }

        if (aborted) {
            this.detach();
            return this.refused(faults, walked.nodes.length, elements, textUnits, placeholders, readOnly, linkAffordances);
        }

        linkAffordances = this.countLinkAffordances();

        const outcome: RenderOutcome = {
            ok: true,
            root: this.root,
            projectionId: this.generation,
            nodes: walked.nodes.length,
            elements,
            textUnits,
            placeholders,
            readOnly,
            linkAffordances,
            faults,
        };
        this.last = outcome;
        return outcome;
    }

    /**
     * The element this projection created for a snapshot-qualified address, or null.
     *
     * Null is the answer for an address belonging to another snapshot and for an address this projection never
     * created, which is what turns a stale DOM handle into a refusal rather than a wrong edit (amendment F05).
     */
    elementOf(address: SnapshotAddress): HTMLElement | null {
        if (this.root === null || address.snapshotId !== this.identity) {
            return null;
        }
        const key = pathKeyOf(address.path);
        if (key === null) {
            return null;
        }
        const found = this.handles.get(key);
        if (found === undefined) {
            return null;
        }
        // A node the caller removed from the page is no longer part of the projection.
        return found.isConnected ? found : null;
    }

    /** The projection generation this renderer is on. Zero means nothing has ever been projected. */
    projectionId(): number {
        return this.generation;
    }

    /** The identity of the snapshot the current projection came from, or null when nothing is projected. */
    projectedIdentity(): string | null {
        return this.root === null ? null : this.identity;
    }

    /** The outcome of the most recent build, so the host can report counts without rebuilding. */
    lastOutcome(): RenderOutcome | null {
        return this.last;
    }

    /** Detach the projection and release every DOM handle it held. */
    dispose(): void {
        this.detach();
        this.last = null;
    }

    private detach(): void {
        if (this.root !== null) {
            const parent = this.root.parentNode;
            if (parent !== null) {
                parent.removeChild(this.root);
            }
        }
        this.root = null;
        this.identity = null;
        this.handles.clear();
    }

    private refused(faults: RenderFault[], nodes: number, elements: number, textUnits: number,
        placeholders: number, readOnly: number, linkAffordances: number): RenderOutcome {
        this.detach();
        const outcome: RenderOutcome = {
            ok: false,
            root: null,
            projectionId: this.generation,
            nodes,
            elements,
            textUnits,
            placeholders,
            readOnly,
            linkAffordances,
            faults,
        };
        // A refusal is still the most recent build, so the host can report why nothing is on the page.
        this.last = outcome;
        return outcome;
    }

    private createStructuralElement(node: TraversalNode, outcomes: Map<string, InlineContentOutcome>): HTMLElement | null {
        switch (node.kind) {
            case 'document':
                return this.tag('div', 'we-flow', 'flow');
            case 'section':
                return this.tag('div', 'we-section', 'section', node.contentId);
            case 'block':
                return this.blockElement(node, outcomes);
            case 'list-item':
                return this.tag('li', 'we-list-item', 'list-item', node.contentId);
            case 'table-row':
                return this.tag('tr', 'we-table-row', 'table-row', node.contentId);
            case 'table-column':
                return this.tag('col', 'we-table-column', 'table-column');
            case 'table-cell':
                return this.tag('td', 'we-table-cell', 'table-cell', node.contentId);
            default:
                return null;
        }
    }

    private blockElement(node: TraversalNode, outcomes: Map<string, InlineContentOutcome>): HTMLElement {
        const key = pathKeyOf(node.address.path);
        const outcome = key === null ? undefined : outcomes.get(key);
        const blockType = outcome === undefined ? '' : outcome.blockType;

        const coverage = Object.prototype.hasOwnProperty.call(BLOCK_COVERAGE, blockType)
            ? BLOCK_COVERAGE[blockType]
            : null;

        // An `ext:` block, an unknown block name and a block the coverage tables do not describe all project the
        // same way: a placeholder. Rendering support is never inferred from a name (RenderingCoverage §5). A
        // placeholder is block-level because an extension block may legitimately nest blocks, and those children
        // still have to be projected somewhere.
        if (coverage === null) {
            return this.placeholder(node.contentId, isExtensionName(blockType) ? '[extension]' : '[unsupported]');
        }

        if (coverage.render === BLOCK_RENDER.placeholder) {
            return this.placeholder(node.contentId, '[' + blockType + ']');
        }

        const readOnly = coverage.render === BLOCK_RENDER.readOnly;
        let element: HTMLElement;

        switch (blockType) {
            case 'paragraph':
                element = this.tag('p', 'we-paragraph', 'block', node.contentId);
                break;
            case 'heading':
                // The heading level is not published through the read surface, so no level is invented: the
                // projection is a styled block, and the limitation is recorded rather than papered over.
                element = this.tag('div', 'we-heading', 'block', node.contentId);
                break;
            case 'code':
                element = this.tag('pre', 'we-code', 'block', node.contentId);
                break;
            case 'blockquote':
                element = this.tag('blockquote', 'we-blockquote', 'block', node.contentId);
                break;
            case 'group':
                element = this.tag('div', 'we-group', 'block', node.contentId);
                break;
            case 'list':
                // Ordered and unordered lists are not distinguishable through the read surface either.
                element = this.tag('ul', 'we-list', 'block', node.contentId);
                break;
            case 'table':
                element = this.tag('table', 'we-table', 'block', node.contentId);
                break;
            default:
                element = this.tag('div', 'we-block', 'block', node.contentId);
                break;
        }

        if (readOnly) {
            element.classList.add('we-readonly');
        }
        return element;
    }

    private tag(tag: string, className: string, role: string, contentId?: string): HTMLElement {
        const element = document.createElement(tag);
        element.className = className;
        element.setAttribute('data-we-role', role);
        if (contentId !== undefined && contentId !== '') {
            // An authored id is untrusted text, but it reaches the DOM only through setAttribute, which parses no
            // markup, and it is bounded by the canonical limits. It is published for inspection, never interpreted.
            element.setAttribute('data-we-id', contentId);
        }
        return element;
    }

    private placeholder(contentId: string, label: string): HTMLElement {
        const element = this.tag('div', 'we-placeholder', 'placeholder', contentId);
        // The label is renderer-owned and drawn from a closed vocabulary, so authored content cannot reach the page
        // through it. Its length is bounded by the label allowance (allowance F07.4).
        const text = label.length > this.allowances.maxLabelChars
            ? label.substring(0, this.allowances.maxLabelChars)
            : label;
        element.appendChild(document.createTextNode(text));
        return element;
    }

    /**
     * Project a flow block's own inline occurrences into its element.
     *
     * Read-only and placeholder blocks carry no projected inline content of their own, so this returns zero for
     * them rather than presenting their content as editable text.
     */
    private fillInlineContent(element: HTMLElement, outcome: InlineContentOutcome): number {
        const blockType = outcome.blockType;
        const coverage = Object.prototype.hasOwnProperty.call(BLOCK_COVERAGE, blockType)
            ? BLOCK_COVERAGE[blockType]
            : null;
        if (coverage === null || coverage.render !== BLOCK_RENDER.flow) {
            return 0;
        }

        let created = 0;
        for (let index = 0; index < outcome.occurrences.length; index += 1) {
            const occurrence = outcome.occurrences[index];
            const child = this.inlineElement(occurrence);
            element.appendChild(child);
            const key = pathKeyOf(occurrence.address.path);
            if (key !== null) {
                this.handles.set(key, child);
            }
            created += 1;
        }
        return created;
    }

    private inlineElement(occurrence: InlineOccurrenceRecord): HTMLElement {
        const coverage = Object.prototype.hasOwnProperty.call(INLINE_COVERAGE, occurrence.type)
            ? INLINE_COVERAGE[occurrence.type]
            : null;

        if (coverage === null) {
            return this.placeholder('', isExtensionName(occurrence.type) ? '[extension]' : '[inline-unsupported]');
        }

        switch (coverage.render) {
            case 'text': {
                const element = this.tag('span', 'we-run', 'run');
                element.appendChild(document.createTextNode(occurrence.text));
                this.applyMarks(element, occurrence.marks);
                return element;
            }
            case 'break':
                return this.tag('br', 'we-break', 'break');
            case 'tab': {
                // A presentation-only label. The canonical tab inline is not replaced by a literal tab character
                // (amendment F04.7), and the label is not canonical content (amendment F06.4).
                const element = this.tag('span', 'we-tab', 'tab');
                element.setAttribute('aria-hidden', 'true');
                // A renderer-owned glyph, not a literal tab character and not canonical content.
                element.appendChild(document.createTextNode('\u2192'));
                return element;
            }
            default:
                return this.placeholder('', '[' + occurrence.type + ']');
        }
    }

    private applyMarks(element: HTMLElement, marks: MarkOccurrenceRecord[]): void {
        for (let index = 0; index < marks.length; index += 1) {
            const mark = marks[index];

            if (AUTHORIZED_MARK_TYPES.indexOf(mark.type) < 0) {
                // A deferred mark kind may legitimately appear in a document. It is recorded, never styled.
                element.classList.add('we-mark-deferred');
                continue;
            }

            switch (mark.type) {
                case 'bold':
                    element.classList.add('we-bold');
                    break;
                case 'italic':
                    element.classList.add('we-italic');
                    break;
                case 'underline':
                    element.classList.add('we-underline');
                    if (mark.double) {
                        element.classList.add('we-underline-double');
                    }
                    break;
                case 'strike':
                    element.classList.add('we-strike');
                    break;
                case 'subscript':
                    element.classList.add('we-sub');
                    break;
                case 'superscript':
                    element.classList.add('we-sup');
                    break;
                case 'code':
                    element.classList.add('we-inline-code');
                    break;
                case 'smallCaps':
                    element.classList.add('we-smallcaps');
                    break;
                case 'allCaps':
                    element.classList.add('we-allcaps');
                    break;
                case 'hidden':
                    element.classList.add('we-hidden');
                    element.setAttribute('data-we-hidden', '1');
                    break;
                case 'color': {
                    // The snapshot publishes a ColorValue structure, not a string: only a `kind: 'hex'` value with
                    // six digits can map to a renderer-owned class, and the lookup is case-folded because the canonical
                    // validator accepts either case. Nothing authored reaches the DOM.
                    const color = mark.color;
                    const token = color === null || color.kind !== 'hex' ? '' : color.hex.toLowerCase();
                    const className = Object.prototype.hasOwnProperty.call(COLOR_TOKENS, token)
                        ? COLOR_TOKENS[token]
                        : '';
                    if (className === '') {
                        // An unsupported colour value falls back to no styling plus an affordance. The authored value
                        // is never written into the DOM (amendment F06.2).
                        element.classList.add('we-mark-deferred');
                        element.setAttribute('data-we-color', 'unmapped');
                    } else {
                        element.classList.add(className);
                    }
                    break;
                }
                case 'highlight':
                    element.classList.add('we-highlightYellow');
                    break;
                case 'link': {
                    // Amendment F06: a link is an inert visual affordance for the whole Playground milestone. No
                    // anchor element is created and the authored href is never written into the DOM.
                    const classification = classifyHref(mark.href);
                    applyInertLinkAffordance(element, classification);
                    element.classList.add('we-link-inert');
                    break;
                }
                case 'style': {
                    const styleId = mark.styleId === null ? '' : mark.styleId;
                    const className = Object.prototype.hasOwnProperty.call(STYLE_TOKENS, styleId)
                        ? STYLE_TOKENS[styleId]
                        : '';
                    if (className !== '') {
                        element.classList.add(className);
                    }
                    break;
                }
                default:
                    break;
            }

            // A mark title or target is authored text and is never written into an attribute the browser could act
            // on; its presence is recorded as an affordance only.
            if (mark.title !== '' || mark.target !== '') {
                element.setAttribute('data-we-mark-affordance', '1');
            }
        }
    }

    private countLinkAffordances(): number {
        if (this.root === null) {
            return 0;
        }
        return this.root.querySelectorAll('[data-we-link]').length;
    }
}
