// WE-M1.4-P.1-R1 (F02, F03): the limited flow renderer and its projection accounting.
//
// The renderer reads a published snapshot through the public query surface only - `walk` for structure and
// `inlineContentOf` for a block's own inline content - and projects it into freshly created DOM. It never writes
// back: there is no path from this module to a canonical mutation, and no document model is built here (AD-P01).
// The projection is a presentation of the snapshot, and the snapshot remains the only authority.
//
// Two generations are tracked separately, as amendment F05 requires. The snapshot generation belongs to the session;
// the projection generation belongs to this renderer and advances on every rebuild, so a DOM handle taken from a
// rebuild of the *same* snapshot is still recognised as stale rather than silently reused.
//
// R1 F02 changes how the projection is sized. P.1 walked the snapshot with `maxNodes: null`, which materializes every
// structural occurrence the canonical layer will publish before the presentation allowance is consulted, and then
// counted elements only - never the text nodes, placeholder labels or table auxiliary elements the renderer also
// creates. The renderer now:
//   - applies the structural bound to the traversal itself, through `Snapshot.walk({ maxNodes })`, which is the
//     accepted public bounded traversal surface and clamps a supplied budget down to the snapshot's own allowance;
//   - charges a node budget before each allocation rather than after it, so an inline projection cannot be built
//     in full and only then refused;
//   - counts every node it generates by category, and keeps structural occurrences, generated DOM nodes, projected
//     authored text and derived index entries as four separate domains;
//   - verifies its own ledger against the tree it actually built, so an unaccounted node is a refusal rather than an
//     unmeasured projection.
//
// The build is also a candidate (R1 F03): the active projection - root, identity, handle index and generation - is
// replaced only when a build completes. A presentation refusal therefore leaves the page, the projected root and
// every handle the caller holds exactly as they were, and there is no rollback path because nothing is adopted
// speculatively.
//
// P.2b adds two things to this module, both of them required by the coordinate bridge rather than by the page.
//
// Renderer-issued node provenance (AD-S01, plan §3 PO-01/PO-02/PO-03): every node this projection creates is stamped
// in a WeakMap keyed on the actual node, carrying the canonical container and inline occurrence it projects, the
// snapshot identity it came from and the projection generation that created it. A WeakMap on the node is the only
// ownership proof the bridge accepts - no DOM attribute, class name or caller-supplied record is trusted - and the map
// belongs to one generation, so it is replaced wholesale when a new projection is committed and released on disposal
// (PO-05/PO-07). A weak set of every node this renderer ever stamped lets a superseded node be recognised as `staleNode`
// without retaining the superseded projection itself (PO-08).
//
// The empty-flow-block caret affordance (plan §4.3 CC-12, Q-P2-04): a flow block with no inline occurrences projects
// one empty, `aria-hidden` span that stands for logical offset zero. It carries provenance, is charged in the
// `caret-affordance` ledger category, contains no authored or invented character, and cannot reach canonical
// serialization because serialization goes through the snapshot rather than through the DOM.

import type { Snapshot } from '../../src/snapshot/snapshot';
import type { SnapshotAddress, TraversalNode } from '../../src/traversal/types';
import type { ColorValue } from '../../src/model/kinds';
import type { InlineContentOutcome, InlineOccurrenceRecord, MarkOccurrenceRecord } from '../../src/snapshot/types';

import {
    BLOCK_COVERAGE,
    BLOCK_RENDER,
    INLINE_COVERAGE,
    COLOR_TOKENS,
    HIGHLIGHT_TOKENS,
    STYLE_TOKENS,
    AUTHORIZED_MARK_TYPES,
    isExtensionName,
} from './coverage';
import { classifyHref, applyInertLinkAffordance } from './uriPolicy';
import { PresentationAllowances, allowancesOf, capText } from './limits';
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

/**
 * The renderer-owned class a canonical `ColorValue` may display as, or the empty string when it may not.
 *
 * Shared by the `color` and `highlight` mark cases so both prove the same thing: only a `kind: 'hex'` value is a
 * candidate, the lookup is case-folded because the canonical validator accepts either case, and an unlisted value gets
 * no styling rather than an approximation. A theme colour, an 8-digit value and an absent value all answer empty, and
 * nothing authored is ever written into a `style` attribute or a URL (amendment F06.2).
 */
function colorClassName(color: ColorValue | null, tokens: Record<string, string>): string {
    if (color === null || color.kind !== 'hex') {
        return '';
    }
    const token = color.hex.toLowerCase();
    return Object.prototype.hasOwnProperty.call(tokens, token) ? tokens[token] : '';
}

/**
 * The kinds of node a projection can stamp (AD-S01, plan §3 PO-01/PO-02/PO-03).
 *
 * `container` is a flow block element that owns a canonical text-bearing container; `run` is a projected inline
 * occurrence and the text node inside it; `affordance` is the presentation-only node standing for an empty block's
 * logical offset zero; `presentation` is everything else the renderer makes, which is genuinely part of the projection
 * but carries no coordinate.
 */
export const PROVENANCE_KIND = {
    container: 'container',
    run: 'run',
    affordance: 'affordance',
    presentation: 'presentation',
} as const;

/** The four kinds of node a projection can stamp. */
export type ProvenanceKind = (typeof PROVENANCE_KIND)[keyof typeof PROVENANCE_KIND];

/**
 * The ownership record the renderer attaches to a node it creates.
 *
 * This record is the only thing the coordinate bridge accepts as proof that a node belongs to this projection: PO-01
 * requires the ownership triple to be re-proved on every use, and the directive forbids trusting DOM attributes, class
 * names or caller-supplied metadata. The bridge looks the node itself up in the current generation's map and accepts
 * nothing else. `containerAddress` is the canonical container the node projects and `inlineIndex` is the occurrence's
 * position in that container's inline content, which is what lets the bridge resolve a coordinate without reading the
 * DOM; `projectionGeneration` is what distinguishes a node stamped by a superseded projection (`staleNode`) from a
 * coordinate naming an old generation (`staleGeneration`) - plan §8.1 requires those two refusals to be distinct.
 */
export interface NodeProvenance {
    readonly kind: ProvenanceKind;
    /** True only for the three coordinate-bearing kinds; a presentation node is owned but has no coordinate. */
    readonly addressable: boolean;
    /** The refusal a non-addressable owned node produces, or null when the node is addressable. */
    readonly refusal: PlaygroundCode | null;
    /** A short machine-readable reason for `refusal`. */
    readonly reason: string;
    /** The projection's key for the owning container. */
    readonly containerKey: string;
    /** The canonical container address, or null for a node outside a text-bearing container. */
    readonly containerAddress: SnapshotAddress | null;
    /** The inline occurrence index, or -1 for a container or affordance record. */
    readonly inlineIndex: number;
    /** The canonical inline occurrence type, or '' when the record is not a run. */
    readonly inlineType: string;
    /** The snapshot identity that owned the build which created the node. */
    readonly snapshotId: string;
    /** The projection generation that created the node. */
    readonly projectionGeneration: number;
}

/** The fields one stamp call supplies; snapshot identity and generation are added by the renderer. */
interface ProvenanceSeed {
    readonly kind: ProvenanceKind;
    readonly addressable: boolean;
    readonly refusal: PlaygroundCode | null;
    readonly reason: string;
    readonly containerKey: string;
    readonly containerAddress: SnapshotAddress | null;
    readonly inlineIndex: number;
    readonly inlineType: string;
}

/**
 * The default ownership record for a node, derived from the ledger category that created it.
 *
 * Every node the renderer makes is owned by the projection, but only three kinds carry a coordinate, so the default
 * says "owned, no coordinate" and names the refusal the bridge should give: a read-only or non-text-bearing structural
 * projection is outside the addressable projection (CC-11), while a wrapper, placeholder, label, line break or tab
 * has no addressable interior and is unmappable (CC-08/CC-09/CC-10). The three coordinate-bearing sites replace it.
 */
function defaultSeedOf(category: string): ProvenanceSeed {
    switch (category) {
        case 'structural-element':
            return { kind: PROVENANCE_KIND.presentation, addressable: false, refusal: 'outsideProjection',
                reason: 'structural-projection-has-no-coordinate', containerKey: '', containerAddress: null,
                inlineIndex: -1, inlineType: '' };
        case 'placeholder-element':
            return { kind: PROVENANCE_KIND.presentation, addressable: false, refusal: 'positionUnmappable',
                reason: 'placeholder', containerKey: '', containerAddress: null,
                inlineIndex: -1, inlineType: '' };
        case 'placeholder-label':
            return { kind: PROVENANCE_KIND.presentation, addressable: false, refusal: 'positionUnmappable',
                reason: 'placeholder-label', containerKey: '', containerAddress: null,
                inlineIndex: -1, inlineType: '' };
        case 'caret-affordance':
            return { kind: PROVENANCE_KIND.presentation, addressable: false, refusal: 'positionUnmappable',
                reason: 'caret-affordance', containerKey: '', containerAddress: null,
                inlineIndex: -1, inlineType: '' };
        default:
            // `inline-wrapper`, `inline-text` and `table-auxiliary`: owned, but nothing inside them is a coordinate.
            return { kind: PROVENANCE_KIND.presentation, addressable: false, refusal: 'positionUnmappable',
                reason: 'no-addressable-interior', containerKey: '', containerAddress: null,
                inlineIndex: -1, inlineType: '' };
    }
}

/** One fault the renderer can report. Codes are Playground-layer codes, never engine codes. */
export interface RenderFault {
    code: PlaygroundCode;
    detail: string;
}

/**
 * The closed set of node categories R1 F02 accounts for.
 *
 * `caret-affordance` is part of the inventory because an empty paragraph is a supported caret target: P.1 generated
 * none and reported the category at zero so a reader could tell "measured and absent" from "never measured", and P.2b
 * generates exactly one per empty flow block so the bridge has an addressable node for logical offset zero (CC-12).
 * Every category stays present even at zero for that same reason.
 */
export const NODE_LEDGER_CATEGORIES = [
    'structural-element',
    'placeholder-element',
    'placeholder-label',
    'table-auxiliary',
    'inline-wrapper',
    'inline-text',
    'caret-affordance',
] as const;

const ELEMENT_CATEGORIES: readonly string[] = [
    'structural-element',
    'placeholder-element',
    'table-auxiliary',
    'inline-wrapper',
    'caret-affordance',
];

const TEXT_CATEGORIES: readonly string[] = [
    'placeholder-label',
    'inline-text',
];

/** The outcome of one projection build. R1 F02 separates the four accounting domains. */
export interface RenderOutcome {
    ok: boolean;
    /** The projected root, or null when the build was refused. */
    root: HTMLElement | null;
    /** The projection generation this outcome belongs to. Unchanged by a refusal (R1 F03). */
    projectionId: number;
    /** Canonical structural occurrences the bounded traversal reported, including marks and inline occurrences. */
    nodes: number;
    /** Every node this projection created, of every category. */
    domNodes: number;
    /** Elements among those nodes. */
    elements: number;
    /** Text nodes among those nodes. */
    textNodes: number;
    /** Code units of authored text carried into the projection. Renderer-owned labels are not authored text. */
    textUnits: number;
    /** Derived index entries the projection published for structural and inline addresses. */
    indexEntries: number;
    /** Unsupported or opaque content replaced by a renderer-owned placeholder. */
    placeholders: number;
    /** Read-only structural projections (blockquote, group, list, table). */
    readOnly: number;
    /** Inert link affordances applied to projected runs. */
    linkAffordances: number;
    /** P.2b (plan §7.1): projection-owned DOM nodes that carry a coordinate, charged in the aggregate bridge budget. */
    addressableNodes: number;
    /** R1 F02: per-category node accounting, with every category present even at zero. */
    nodeLedger: { category: string; count: number }[];
    faults: RenderFault[];
}

/**
 * The node budget for one build (R1 F02).
 *
 * `fits` is a check and charges nothing; `chargeOrFail` is the reservation an allocation site makes before it creates
 * the node. Because the two are separate, a projection can be refused for a whole block before any of that block's
 * DOM exists, which is the property the directive asks for.
 */
class ProjectionBudget {
    private readonly counts = new Map<string, number>();

    used = 0;
    elements = 0;
    textNodes = 0;

    constructor(private readonly allowance: number) {
        for (const category of NODE_LEDGER_CATEGORIES) {
            this.counts.set(category, 0);
        }
    }

    /** True when `count` more nodes still fit. Charges nothing. */
    fits(count: number): boolean {
        return count >= 0 && this.used + count <= this.allowance;
    }

    /** Reserve `count` nodes before the caller allocates them. */
    chargeOrFail(count: number, category: string): boolean {
        if (!this.fits(count)) {
            return false;
        }
        this.used += count;
        this.counts.set(category, (this.counts.get(category) ?? 0) + count);
        if (ELEMENT_CATEGORIES.indexOf(category) >= 0) {
            this.elements += count;
        } else if (TEXT_CATEGORIES.indexOf(category) >= 0) {
            this.textNodes += count;
        }
        return true;
    }

    /** The remaining allowance, for a refusal message that says how close the build got. */
    remaining(): number {
        return this.allowance - this.used;
    }

    ledger(): { category: string; count: number }[] {
        const listed: { category: string; count: number }[] = [];
        for (const category of NODE_LEDGER_CATEGORIES) {
            listed.push({ category, count: this.counts.get(category) ?? 0 });
        }
        return listed;
    }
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
    '.we-accentPurple{color:#800080}.we-accentOrange{color:#ff8c00}.we-accentTeal{color:#008080}',
    // WE-M1.4-A4 (Amendment A4): `color` and `highlight` are independent canonical marks, so a yellow foreground needs
    // a foreground token of its own. Before A4 the colour table pointed `ffff00` at `we-highlightYellow`, which painted
    // yellow text with a yellow background. `we-highlightYellow` stays exactly as it was for background highlighting.
    '.we-colorYellow{color:#ffff00}',
    // P.3 §6.3: a highlight is a canonical mark with its own colour value, so each supported value needs a background of
    // its own. Before P.3 only `we-highlightYellow` existed and the renderer applied it for every highlight colour,
    // which stored a colour it never displayed.
    '.we-highlightYellow{background:#ffff00}.we-highlightSilver{background:#c0c0c0}',
    '.we-highlightGreen{background:#90e0a0}.we-highlightBlue{background:#a0d0ff}.we-highlightRose{background:#ffb0b0}',
    // Hidden text is an inspection policy, not a canonical change: it stays in the document and is presented as an
    // affordance only while the Playground is showing it (amendment F06.4).
    '.we-hidden{opacity:.35;text-decoration:underline dotted}',
    '.we-link-inert{text-decoration:underline dotted}',
    '.we-mark-deferred{outline:1px dotted #aaa}',
    '.we-title-token{font-weight:600}',
    // R1-06 (TD-68): the empty-block caret affordance is presentation-only but must be a target a real user can aim at.
    // It is given a box of its own — a caret bar sized to the line — without any authored or invented character entering
    // the projection, so the coordinate mapping and the node ledger are untouched.
    '.we-caret{display:inline-block;width:.5em;height:1.2em;border-left:1px solid #000;vertical-align:text-bottom;cursor:text}',
].join('\n');

/**
 * The attribute the installed stylesheet carries. It exists so "install once" can be decided against the document
 * rather than against one renderer instance, and so nothing else on the page can be mistaken for the renderer's own
 * stylesheet.
 */
export const STYLESHEET_MARKER = 'data-we-renderer';

export class FlowRenderer {
    private readonly allowances: PresentationAllowances;
    private readonly allowanceFaults: string[];

    // The active projection. Replaced only by a completed build (R1 F03).
    private root: HTMLElement | null = null;
    private generation = 0;
    private identity: string | null = null;
    private handles = new Map<string, HTMLElement>();
    private active: RenderOutcome | null = null;
    /** The most recent build attempt, successful or refused, so the host can report why nothing changed. */
    private last: RenderOutcome | null = null;

    // The build in progress. Never published unless it completes.
    private budget: ProjectionBudget;
    private candidateHandles: Map<string, HTMLElement> | null = null;
    private candidateRoot: HTMLElement | null = null;
    private indexEntries = 0;

    // P.2b: renderer-issued node provenance (AD-S01). One WeakMap per projection generation, keyed on the actual node,
    // so ownership is proved against the node itself and a superseded generation's records are released by dropping the
    // map rather than by walking a DOM tree (PO-05/PO-07/PO-08).
    private provenance: WeakMap<Node, NodeProvenance> | null = null;
    private candidateProvenance: WeakMap<Node, NodeProvenance> | null = null;
    private candidateAddressable = 0;
    // The addressable records of the generation in force, and of the build in progress. Records, never nodes.
    private addressableRecordsOfActive: readonly NodeProvenance[] = Object.freeze([]) as readonly NodeProvenance[];
    private candidateAddressableRecords: NodeProvenance[] = [];
    // The snapshot identity of the build in progress, needed while nodes are stamped and before the commit adopts it.
    private pendingIdentity: string | null = null;
    // Every node this renderer has ever stamped, held weakly. It is what lets a node from a superseded projection be
    // recognised as `staleNode` instead of `outsideProjection` while retaining none of that projection (PO-02/PO-08).
    private everStamped: WeakSet<Node> = new WeakSet<Node>();

    constructor(allowances?: Partial<PresentationAllowances> | null) {
        // `allowancesOf` is idempotent over an already-resolved record, so a session may hand it its own effective
        // record and the renderer enforces exactly the same gates, ceilings and defaults.
        const merged = allowancesOf(allowances ?? null);
        this.allowances = merged.allowances;
        this.allowanceFaults = merged.faults;
        this.budget = new ProjectionBudget(this.allowances.maxProjectedNodes);
    }

    /** R1 F01: the effective allowances this renderer enforces, as a frozen record. */
    allowancesEnforced(): PresentationAllowances {
        return this.allowances;
    }

    /**
     * Project a published snapshot into a fresh DOM tree.
     *
     * The previous projection is discarded rather than patched: amendment F05 requires that a rebuild invalidate old
     * DOM handles even when the snapshot did not change, and rebuilding from the snapshot is the only way to guarantee
     * that. Nothing is attached to the caller's document until the whole build has passed its gates, and the active
     * projection is replaced only at the end of a build that completed (R1 F03).
     */
    render(snapshot: Snapshot): RenderOutcome {
        const faults: RenderFault[] = [];
        for (let index = 0; index < this.allowanceFaults.length; index += 1) {
            // A misconfigured presentation allowance is a permanent condition, so it is reported on every build
            // rather than being silently replaced by the default.
            faults.push({ code: 'oversizeProjection', detail: this.allowanceFaults[index] });
        }

        const allowance = this.allowances.maxProjectedNodes;
        this.budget = new ProjectionBudget(allowance);
        this.candidateHandles = new Map<string, HTMLElement>();
        this.candidateRoot = null;
        this.indexEntries = 0;
        // A build stamps a fresh generation's provenance; the generation still in force keeps its own map until this
        // build completes, which is what keeps a refused replacement from invalidating handles the caller holds.
        this.candidateProvenance = new WeakMap<Node, NodeProvenance>();
        this.candidateAddressable = 0;
        this.candidateAddressableRecords = [];
        this.pendingIdentity = snapshot.identity;

        // R1 F02: the structural bound is applied to the traversal rather than to a fully materialized walk. The
        // snapshot publishes its own node count as a scalar, so an over-bound document costs a comparison instead of
        // a walk; the bounded walk then proves that count against the traversal the projection is built from.
        const structural = snapshot.structuralNodeCount();
        if (structural > allowance) {
            faults.push({
                code: 'oversizeProjection',
                detail: structural + ' structural occurrences exceed the projection allowance of ' + allowance,
            });
            return this.refused(faults, structural, 0, 0, 0, 0);
        }

        // `Snapshot.walk` clamps a supplied budget down to the snapshot's own allowance and never up, so a budget of
        // allowance + 1 is the boundary probe: a document that fits is walked whole, and one that does not stops
        // inside the traversal instead of after it.
        const probe = allowance + 1 < snapshot.limits.maxNodes ? allowance + 1 : snapshot.limits.maxNodes;
        const walked = snapshot.walk({ maxNodes: probe });
        if (!walked.ok) {
            faults.push({
                code: 'oversizeProjection',
                detail: walked.truncated
                    ? 'the snapshot reports more structural occurrences than its own allowance publishes'
                    : 'the structural walk refused: ' + walked.diagnostics
                        .map((finding) => finding.code + ': ' + finding.message).join('; '),
            });
            return this.refused(faults, walked.nodes.length, 0, 0, 0, 0);
        }
        // `truncated` is the traversal's own signal that its diagnostic window was cut. A partial traversal is never
        // presented as a complete document, whatever else the result claims.
        if (walked.truncated) {
            faults.push({
                code: 'oversizeProjection',
                detail: 'the structural walk returned a truncated result; a partial document is never presented as complete',
            });
            return this.refused(faults, walked.nodes.length, 0, 0, 0, 0);
        }
        if (walked.nodes.length > allowance) {
            faults.push({
                code: 'oversizeProjection',
                detail: walked.nodes.length + ' structural occurrences exceed the projection allowance of ' + allowance,
            });
            return this.refused(faults, walked.nodes.length, 0, 0, 0, 0);
        }

        let textUnits = 0;
        let placeholders = 0;
        let readOnly = 0;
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

            // A block's own inline content is read once, at the block. The occurrences it returns are charged - as
            // nodes and as authored text - before any of that block's DOM exists, so an inline projection that
            // cannot fit is refused rather than built and then counted.
            //
            // R1 F02 limitation, reported rather than worked around: `Snapshot.inlineContentOf` is the accepted public
            // query for a block's inline content, and it accepts no bound narrower than the whole block - its only
            // resource limit is the canonical model limit already enforced at publication. The presentation budget
            // therefore applies to the read's *result*, not to its cost, and the block is charged before allocation.
            // A narrower bound would need a new engine API, which this milestone does not authorize.
            let inline: InlineContentOutcome | null = null;
            let projected: InlineOccurrenceRecord[] | null = null;
            if (node.kind === 'block') {
                inline = snapshot.inlineContentOf(node.address);
                projected = this.projectedInlineOf(inline);
                if (projected !== null) {
                    let blockNodes = 0;
                    let blockUnits = 0;
                    for (let at = 0; at < projected.length; at += 1) {
                        blockNodes += this.inlineNodeCost(projected[at]);
                        blockUnits += projected[at].text.length;
                    }
                    // CC-12: an empty flow block projects one caret affordance, so the prediction made before this
                    // block's DOM exists includes it. The builder beneath still makes the actual reservation.
                    if (projected.length === 0) {
                        blockNodes += 1;
                    }
                    if (textUnits + blockUnits > this.allowances.maxProjectedTextCodeUnits) {
                        faults.push({
                            code: 'oversizeProjection',
                            detail: 'authored text exceeds the projection allowance of '
                                + this.allowances.maxProjectedTextCodeUnits + ' code units',
                        });
                        aborted = true;
                        break;
                    }
                    if (!this.budget.fits(blockNodes)) {
                        faults.push({
                            code: 'oversizeProjection',
                            detail: 'a block inline projection of ' + blockNodes + ' nodes does not fit the remaining '
                                + 'projection allowance of ' + this.budget.remaining(),
                        });
                        aborted = true;
                        break;
                    }
                    textUnits += blockUnits;
                }
            }

            // A placeholder block projects an element plus its label text node; any other structural occurrence
            // projects one element. This is a prediction only - `createStructuralElement` and the builders beneath it
            // make the actual reservation through `tag` and `textNode`, so the ledger can never double-count a node
            // the DOM does not contain.
            const label = this.placeholderLabelOf(node, inline);
            const elementNodes = label === null ? 1 : 2;
            if (!this.budget.fits(elementNodes)) {
                faults.push({
                    code: 'oversizeProjection',
                    detail: 'projection exceeded the node allowance of ' + allowance + ' before allocating a ' + node.kind,
                });
                aborted = true;
                break;
            }

            const element = this.createStructuralElement(node, inline, label);
            if (element === null) {
                // A kind the coverage tables do not describe. Refuse rather than invent a projection for it.
                faults.push({ code: 'oversizeProjection', detail: 'unprojectable structural kind: ' + node.kind });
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

            this.claimHandle(pathKeyOf(node.address.path), element);

            if (label !== null) {
                placeholders += 1;
            }
            if (element.classList.contains('we-readonly')) {
                readOnly += 1;
            }

            if (projected !== null) {
                const created = this.fillInlineContent(element, projected, node.address);
                if (created !== projected.length) {
                    faults.push({
                        code: 'oversizeProjection',
                        detail: 'projection exceeded the node allowance of ' + allowance + ' inside a block projection',
                    });
                    aborted = true;
                    break;
                }
                // CC-12: a flow block with no inline occurrences still has a caret at logical offset zero, so it projects
                // one affordance node for that position. The node was charged for above, before this block's DOM existed.
                if (projected.length === 0 && !this.appendCaretAffordance(element, node.address)) {
                    faults.push({
                        code: 'oversizeProjection',
                        detail: 'projection exceeded the node allowance of ' + allowance
                            + ' at an empty block caret affordance',
                    });
                    aborted = true;
                    break;
                }
            }

            const entry: Slot = { depth: node.depth, element, columnSlot: null, rowSlot: null };
            if (element.classList.contains('we-table')) {
                // The column and row groups are renderer-generated presentation nodes a structural count would never
                // predict, which is why they carry their own ledger category.
                if (!this.budget.chargeOrFail(2, 'table-auxiliary')) {
                    faults.push({
                        code: 'oversizeProjection',
                        detail: 'projection exceeded the node allowance of ' + allowance + ' at a table row and column group',
                    });
                    aborted = true;
                    break;
                }
                const colgroup = document.createElement('colgroup');
                const tbody = document.createElement('tbody');
                colgroup.setAttribute('data-we-role', 'column-group');
                tbody.setAttribute('data-we-role', 'row-group');
                element.appendChild(colgroup);
                element.appendChild(tbody);
                entry.columnSlot = colgroup;
                entry.rowSlot = tbody;
            }
            stack.push(entry);

            if (node.depth === 0) {
                this.candidateRoot = element;
            }
        }

        if (aborted) {
            return this.refused(faults, walked.nodes.length, textUnits, placeholders, readOnly, 0);
        }

        if (this.candidateRoot === null) {
            faults.push({ code: 'oversizeProjection', detail: 'the traversal produced no root projection' });
            return this.refused(faults, walked.nodes.length, textUnits, placeholders, readOnly, 0);
        }

        const linkAffordances = this.countLinkAffordances(this.candidateRoot);

        // R1 F02: the ledger is checked against the tree that was actually built. A node the renderer created without
        // charging it would otherwise be an unmeasured projection, so a mismatch is a refusal rather than a report.
        const built = this.countNodes(this.candidateRoot);
        if (built !== this.budget.used) {
            faults.push({
                code: 'oversizeProjection',
                detail: 'projection accounting mismatch: ' + built + ' nodes built against ' + this.budget.used + ' accounted',
            });
            return this.refused(faults, walked.nodes.length, textUnits, placeholders, readOnly, linkAffordances);
        }

        // Commit. This is the only place the active projection changes: the candidate root, its identity, its handle
        // index and its provenance map are adopted together, and the projection generation advances. A same-snapshot
        // refresh advances the generation too, which retires the previous projection's handles and provenance records
        // (PO-05).
        this.releasePreviousRoot();
        this.root = this.candidateRoot;
        this.identity = snapshot.identity;
        this.handles = this.candidateHandles;
        this.provenance = this.candidateProvenance;
        this.addressableRecordsOfActive = Object.freeze(this.candidateAddressableRecords) as readonly NodeProvenance[];
        this.generation += 1;

        const outcome: RenderOutcome = {
            ok: true,
            root: this.root,
            projectionId: this.generation,
            nodes: walked.nodes.length,
            domNodes: this.budget.used,
            elements: this.budget.elements,
            textNodes: this.budget.textNodes,
            textUnits,
            indexEntries: this.indexEntries,
            placeholders,
            readOnly,
            linkAffordances,
            addressableNodes: this.candidateAddressable,
            nodeLedger: this.budget.ledger(),
            faults,
        };
        this.last = outcome;
        this.active = outcome;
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

    /**
     * The element the projection in force created for an address, whether or not the host has attached it yet.
     *
     * `elementOf` deliberately refuses a node that is no longer on the page, because a caller's stale DOM handle must
     * become a refusal (amendment F05). Index construction has to ask the opposite question: the session builds the
     * coordinate index as part of the commit, before the host attaches the new root, so a projection that is not yet
     * on the page is still the projection in force. Connectivity is re-proved on every conversion instead (PO-04),
     * so this lookup cannot be used to adopt a detached node as an editable position.
     */
    handleOf(address: SnapshotAddress): HTMLElement | null {
        if (this.root === null || address.snapshotId !== this.identity) {
            return null;
        }
        const key = pathKeyOf(address.path);
        if (key === null) {
            return null;
        }
        const found = this.handles.get(key);
        return found === undefined ? null : found;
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

    /**
     * R1 F03: the outcome of the projection that is actually in force.
     *
     * Distinct from `lastOutcome()` because the most recent attempt may have been refused: the counts the host shows
     * and the root it can re-attach belong to the projection on the page, not to the attempt that failed.
     */
    activeOutcome(): RenderOutcome | null {
        return this.active;
    }

    /** Detach the projection and release every DOM handle it held. */
    dispose(): void {
        this.detach();
        this.last = null;
        this.active = null;
    }

    private detach(): void {
        this.releasePreviousRoot();
        this.root = null;
        this.identity = null;
        this.handles = new Map<string, HTMLElement>();
        this.active = null;
        // PO-07: disposal releases the generation-scoped provenance as well as the DOM handles. Nothing is retained
        // across a disposal, and a later `render` on a disposed renderer starts a fresh generation.
        this.provenance = null;
        this.candidateProvenance = new WeakMap<Node, NodeProvenance>();
        this.candidateAddressable = 0;
        this.candidateAddressableRecords = [];
        this.addressableRecordsOfActive = Object.freeze([]) as readonly NodeProvenance[];
        this.everStamped = new WeakSet<Node>();
    }

    /** Take the active root off the page, if something else put it there. */
    private releasePreviousRoot(): void {
        if (this.root === null) {
            return;
        }
        const parent = this.root.parentNode;
        if (parent !== null) {
            parent.removeChild(this.root);
        }
    }

    /**
     * Report a refused build without touching the active projection (R1 F03).
     *
     * The counts describe the attempt, so a developer can see how far the build got, and `projectionId` is the
     * generation still in force rather than a generation that never happened.
     */
    private refused(faults: RenderFault[], nodes: number, textUnits: number, placeholders: number,
        readOnly: number, linkAffordances: number): RenderOutcome {
        const outcome: RenderOutcome = {
            ok: false,
            root: null,
            projectionId: this.generation,
            nodes,
            domNodes: this.budget.used,
            elements: this.budget.elements,
            textNodes: this.budget.textNodes,
            textUnits,
            indexEntries: this.indexEntries,
            placeholders,
            readOnly,
            linkAffordances,
            // A refused build stamps no generation, so this describes the attempt that was discarded.
            addressableNodes: this.candidateAddressable,
            nodeLedger: this.budget.ledger(),
            faults,
        };
        // A refusal is still the most recent build, so the host can report why nothing changed.
        this.last = outcome;
        return outcome;
    }

    /** Record one derived index entry for a projected node. */
    private claimHandle(key: string | null, element: HTMLElement): void {
        if (key === null || this.candidateHandles === null) {
            return;
        }
        this.candidateHandles.set(key, element);
        this.indexEntries += 1;
    }

    private createStructuralElement(node: TraversalNode, inline: InlineContentOutcome | null,
        label: string | null): HTMLElement | null {
        switch (node.kind) {
            case 'document':
                return this.tag('div', 'we-flow', 'flow', 'structural-element');
            case 'section':
                return this.tag('div', 'we-section', 'section', 'structural-element', node.contentId);
            case 'block':
                return this.blockElement(node, inline, label);
            case 'list-item':
                return this.tag('li', 'we-list-item', 'list-item', 'structural-element', node.contentId);
            case 'table-row':
                return this.tag('tr', 'we-table-row', 'table-row', 'structural-element', node.contentId);
            case 'table-column':
                return this.tag('col', 'we-table-column', 'table-column', 'structural-element');
            case 'table-cell':
                return this.tag('td', 'we-table-cell', 'table-cell', 'structural-element', node.contentId);
            default:
                return null;
        }
    }

    /**
     * The renderer-owned placeholder label for a block, or null when the kind projects a real element.
     *
     * This is the single definition of "this block is a placeholder": the budget charge and the element builder both
     * read it, so the accounting cannot disagree with the DOM about which blocks carry a label text node.
     */
    private placeholderLabelOf(node: TraversalNode, inline: InlineContentOutcome | null): string | null {
        if (node.kind !== 'block') {
            return null;
        }
        const blockType = inline === null ? '' : inline.blockType;
        const coverage = Object.prototype.hasOwnProperty.call(BLOCK_COVERAGE, blockType)
            ? BLOCK_COVERAGE[blockType]
            : null;
        if (coverage === null) {
            return isExtensionName(blockType) ? '[extension]' : '[unsupported]';
        }
        if (coverage.render === BLOCK_RENDER.placeholder) {
            return '[' + blockType + ']';
        }
        return null;
    }

    private blockElement(node: TraversalNode, inline: InlineContentOutcome | null, label: string | null): HTMLElement | null {
        if (label !== null) {
            // An `ext:` block, an unknown block name and a block the coverage tables do not describe all project the
            // same way: a placeholder. Rendering support is never inferred from a name (RenderingCoverage §5). A
            // placeholder is block-level because an extension block may legitimately nest blocks, and those children
            // still have to be projected somewhere.
            return this.placeholder(node.contentId, label);
        }

        const blockType = inline === null ? '' : inline.blockType;
        const coverage = Object.prototype.hasOwnProperty.call(BLOCK_COVERAGE, blockType)
            ? BLOCK_COVERAGE[blockType]
            : null;
        const readOnly = coverage !== null && coverage.render === BLOCK_RENDER.readOnly;
        let element: HTMLElement | null;

        switch (blockType) {
            case 'paragraph':
                element = this.tag('p', 'we-paragraph', 'block', 'structural-element', node.contentId);
                break;
            case 'heading':
                // The heading level is not published through the read surface, so no level is invented: the
                // projection is a styled block, and the limitation is recorded rather than papered over.
                element = this.tag('div', 'we-heading', 'block', 'structural-element', node.contentId);
                break;
            case 'code':
                element = this.tag('pre', 'we-code', 'block', 'structural-element', node.contentId);
                break;
            case 'blockquote':
                element = this.tag('blockquote', 'we-blockquote', 'block', 'structural-element', node.contentId);
                break;
            case 'group':
                element = this.tag('div', 'we-group', 'block', 'structural-element', node.contentId);
                break;
            case 'list':
                // Ordered and unordered lists are not distinguishable through the read surface either.
                element = this.tag('ul', 'we-list', 'block', 'structural-element', node.contentId);
                break;
            case 'table':
                element = this.tag('table', 'we-table', 'block', 'structural-element', node.contentId);
                break;
            default:
                element = this.tag('div', 'we-block', 'block', 'structural-element', node.contentId);
                break;
        }

        if (element === null) {
            return null;
        }
        // CC-11: only a flow block owns an addressable canonical text container. A read-only structural projection is
        // genuinely part of the projection, so the bridge refuses its coordinates as outside the addressable projection
        // rather than as foreign, and a flow block nested inside one keeps its own addressability (CC-13: the nesting is
        // not flattened and the projection is not made read-only as a whole).
        if (coverage !== null && coverage.render === BLOCK_RENDER.flow) {
            this.markContainer(element, node.address);
        }
        if (readOnly) {
            element.classList.add('we-readonly');
        }
        return element;
    }

    /** The outcome of the projection that is actually in force. */
    provenanceOf(node: Node): NodeProvenance | null {
        if (this.provenance === null) {
            return null;
        }
        const found = this.provenance.get(node);
        return found === undefined ? null : found;
    }

    /**
     * The addressable provenance records of the projection in force.
     *
     * The bridge builds its coordinate index from exactly these records, which is why the index is established during
     * authorized rendering rather than reconstructed from DOM content (directive §4). The records name containers and
     * occurrence indices; they hold no DOM node, so publishing them retains no projection.
     */
    addressableRecords(): readonly NodeProvenance[] {
        return this.addressableRecordsOfActive;
    }

    /**
     * True when this renderer stamped the node in any generation it has ever built.
     *
     * This is what separates a node from a superseded projection (`staleNode`) from a node the renderer never made
     * (`outsideProjection`) without retaining the superseded projection or its nodes (PO-02/PO-08).
     */
    wasEverStamped(node: Node): boolean {
        return this.everStamped.has(node);
    }

    /**
     * Stamp a node this build created with its provenance (AD-S01, PO-01).
     *
     * The map key is the actual node, which is why no attribute, class name or caller-supplied record can stand in for
     * this record. A stamp never demotes a coordinate-bearing record: the builders stamp a category default first and
     * the three addressable sites upgrade it, so the order in which a node is built cannot change what it proves.
     */
    private stamp(node: Node, seed: ProvenanceSeed): void {
        if (this.candidateProvenance === null) {
            return;
        }
        const previous = this.candidateProvenance.get(node);
        if (previous !== undefined && previous.addressable && !seed.addressable) {
            return;
        }
        const record = Object.freeze({
            kind: seed.kind,
            addressable: seed.addressable,
            refusal: seed.refusal,
            reason: seed.reason,
            containerKey: seed.containerKey,
            containerAddress: seed.containerAddress,
            inlineIndex: seed.inlineIndex,
            inlineType: seed.inlineType,
            // The generation this build will be committed as. A node built during a build belongs to the next
            // generation, which is what lets a superseded node be recognised without retaining its projection.
            snapshotId: this.pendingIdentity === null ? '' : this.pendingIdentity,
            projectionGeneration: this.generation + 1,
        }) as NodeProvenance;
        this.candidateProvenance.set(node, record);
        this.everStamped.add(node);
        if (record.addressable && (previous === undefined || !previous.addressable)) {
            this.candidateAddressable += 1;
            this.candidateAddressableRecords.push(record);
        }
    }

    /** Upgrade a flow block element to an addressable canonical text container. */
    private markContainer(element: HTMLElement, address: SnapshotAddress): void {
        this.stamp(element, {
            kind: PROVENANCE_KIND.container,
            addressable: true,
            refusal: null,
            reason: '',
            containerKey: pathKeyOf(address.path) ?? '',
            containerAddress: address,
            inlineIndex: -1,
            inlineType: '',
        });
    }

    /**
     * Upgrade a projected run's wrapper and text node to addressable records for the same occurrence.
     *
     * The occurrence index is the block's own inline-content index, which is the coordinate the bridge needs to find
     * the run's canonical text in the snapshot; it is never derived from the DOM.
     */
    private markRun(element: HTMLElement, text: Text, containerAddress: SnapshotAddress, inlineIndex: number,
        inlineType: string): void {
        const seed: ProvenanceSeed = {
            kind: PROVENANCE_KIND.run,
            addressable: true,
            refusal: null,
            reason: '',
            containerKey: pathKeyOf(containerAddress.path) ?? '',
            containerAddress,
            inlineIndex,
            inlineType,
        };
        this.stamp(element, seed);
        this.stamp(text, seed);
    }

    /**
     * Append the caret affordance for an empty flow block (CC-12, Q-P2-04).
     *
     * The node is presentation-only: it carries no text at all, so no authored or invented placeholder character enters
     * the projection, and it cannot reach canonical serialization because serialization reads the snapshot rather than
     * the DOM. It is charged in the `caret-affordance` ledger category and stamped as an addressable record for
     * logical offset zero, which makes it the only addressable node in an empty flow block.
     */
    private appendCaretAffordance(element: HTMLElement, containerAddress: SnapshotAddress): boolean {
        const affordance = this.tag('span', 'we-caret', 'caret-affordance', 'caret-affordance');
        if (affordance === null) {
            return false;
        }
        affordance.setAttribute('aria-hidden', 'true');
        element.appendChild(affordance);
        this.stamp(affordance, {
            kind: PROVENANCE_KIND.affordance,
            addressable: true,
            refusal: null,
            reason: '',
            containerKey: pathKeyOf(containerAddress.path) ?? '',
            containerAddress,
            inlineIndex: -1,
            inlineType: 'caret-affordance',
        });
        return true;
    }

    /**
     * Give a non-text inline occurrence its container and occurrence index.
     *
     * A line break, a tab or a placeholder contributes a logical position but no addressable interior, so the record stays
     * non-addressable and keeps the category's refusal; naming the occurrence is what lets the bridge resolve a container
     * child boundary on either side of it instead of refusing an owned position as unmappable.
     */
    private stampInlineOccurrence(element: HTMLElement | null, containerAddress: SnapshotAddress,
        inlineIndex: number, inlineType: string): HTMLElement | null {
        if (element === null) {
            return null;
        }
        const previous = this.candidateProvenance === null
            ? undefined
            : this.candidateProvenance.get(element);
        if (previous === undefined || !previous.addressable) {
            this.stamp(element, {
                kind: PROVENANCE_KIND.presentation,
                addressable: false,
                refusal: previous === undefined || previous.refusal === null ? 'positionUnmappable' : previous.refusal,
                reason: previous === undefined ? 'no-addressable-interior' : previous.reason,
                containerKey: pathKeyOf(containerAddress.path) ?? '',
                containerAddress,
                inlineIndex,
                inlineType,
            });
        }
        return element;
    }

    /** Create one element, charging the budget first so no allocation happens outside the ledger. */
    private tag(tag: string, className: string, role: string, category: string, contentId?: string): HTMLElement | null {
        if (!this.budget.chargeOrFail(1, category)) {
            return null;
        }
        const element = document.createElement(tag);
        element.className = className;
        element.setAttribute('data-we-role', role);
        if (contentId !== undefined && contentId !== '') {
            // An authored id is untrusted text, but it reaches the DOM only through setAttribute, which parses no
            // markup, and it is bounded by the canonical limits. It is published for inspection, never interpreted.
            element.setAttribute('data-we-id', contentId);
        }
        this.stamp(element, defaultSeedOf(category));
        return element;
    }

    /** Create one text node, charging the budget first. */
    private textNode(text: string, category: string): Text | null {
        if (!this.budget.chargeOrFail(1, category)) {
            return null;
        }
        const node = document.createTextNode(text);
        this.stamp(node, defaultSeedOf(category));
        return node;
    }

    private placeholder(contentId: string, label: string): HTMLElement | null {
        const element = this.tag('div', 'we-placeholder', 'placeholder', 'placeholder-element', contentId);
        if (element === null) {
            return null;
        }
        // The label is renderer-owned and drawn from a closed vocabulary, so authored content cannot reach the page
        // through it. Its length is bounded by the label allowance (allowance F07.4).
        const capped = capText(label, this.allowances.maxLabelChars).text;
        const text = this.textNode(capped, 'placeholder-label');
        if (text === null) {
            return null;
        }
        element.appendChild(text);
        return element;
    }

    /**
     * The occurrences of a block that are projected as flow text, or null when they are not.
     *
     * Read-only and placeholder blocks carry no projected inline content of their own. This is the single gate the
     * cost model, the text charge and the builder all share, so a block cannot be charged for text it will not show.
     */
    private projectedInlineOf(outcome: InlineContentOutcome): InlineOccurrenceRecord[] | null {
        const blockType = outcome.blockType;
        const coverage = Object.prototype.hasOwnProperty.call(BLOCK_COVERAGE, blockType)
            ? BLOCK_COVERAGE[blockType]
            : null;
        if (coverage === null || coverage.render !== BLOCK_RENDER.flow) {
            return null;
        }
        return outcome.occurrences;
    }

    /**
     * The nodes one inline occurrence will generate, exactly as `inlineElement` generates them.
     *
     * A wrapper plus its text node for a run or a tab, a bare `br` for a line break, a placeholder element plus its
     * label otherwise. The equality between this prediction and the actual DOM is proved by the accounting check at
     * the end of every build, so the two definitions cannot drift apart silently.
     */
    private inlineNodeCost(occurrence: InlineOccurrenceRecord): number {
        const coverage = Object.prototype.hasOwnProperty.call(INLINE_COVERAGE, occurrence.type)
            ? INLINE_COVERAGE[occurrence.type]
            : null;
        if (coverage === null) {
            return 2;
        }
        switch (coverage.render) {
            case 'text':
                return 2;
            case 'break':
                return 1;
            case 'tab':
                return 2;
            default:
                return 2;
        }
    }

    /**
     * Project a flow block's own inline occurrences into its element.
     *
     * Returns the number of occurrences projected. A short count means the node allowance ran out mid-block, which
     * the caller treats as a refusal; the candidate is discarded, so no partial block is ever presented.
     */
    private fillInlineContent(element: HTMLElement, occurrences: InlineOccurrenceRecord[],
        containerAddress: SnapshotAddress): number {
        let created = 0;
        for (let index = 0; index < occurrences.length; index += 1) {
            const occurrence = occurrences[index];
            const child = this.inlineElement(occurrence, containerAddress, index);
            if (child === null) {
                return created;
            }
            element.appendChild(child);
            this.claimHandle(pathKeyOf(occurrence.address.path), child);
            created += 1;
        }
        return created;
    }

    private inlineElement(occurrence: InlineOccurrenceRecord, containerAddress: SnapshotAddress,
        inlineIndex: number): HTMLElement | null {
        const coverage = Object.prototype.hasOwnProperty.call(INLINE_COVERAGE, occurrence.type)
            ? INLINE_COVERAGE[occurrence.type]
            : null;

        if (coverage === null) {
            // An unrecognised inline occurrence still occupies one logical position in the container, so the placeholder
            // that stands for it must still name the occurrence: the container's child boundaries on either side of it
            // are coordinates even though the placeholder itself has no addressable interior (CC-09).
            return this.stampInlineOccurrence(
                this.placeholder('', isExtensionName(occurrence.type) ? '[extension]' : '[inline-unsupported]'),
                containerAddress, inlineIndex, occurrence.type);
        }

        switch (coverage.render) {
            case 'text': {
                const element = this.tag('span', 'we-run', 'run', 'inline-wrapper');
                if (element === null) {
                    return null;
                }
                const text = this.textNode(occurrence.text, 'inline-text');
                if (text === null) {
                    return null;
                }
                element.appendChild(text);
                // The wrapper and its text node are the two addressable nodes for this occurrence: the bridge resolves
                // an element child boundary through the wrapper and a text coordinate through the text node, and both
                // records name the same container and occurrence index.
                this.markRun(element, text, containerAddress, inlineIndex, occurrence.type);
                this.applyMarks(element, occurrence.marks);
                return element;
            }
            case 'break': {
                const lineBreak = this.tag('br', 'we-break', 'break', 'inline-wrapper');
                // The element is owned but has no addressable interior (CC-08); its record still names the occurrence,
                // so a container child boundary on either side of it can be resolved.
                this.stampInlineOccurrence(lineBreak, containerAddress, inlineIndex, occurrence.type);
                return lineBreak;
            }
            case 'tab': {
                // A presentation-only label. The canonical tab inline is not replaced by a literal tab character
                // (amendment F04.7), and the label is not canonical content (amendment F06.4).
                const element = this.tag('span', 'we-tab', 'tab', 'inline-wrapper');
                if (element === null) {
                    return null;
                }
                element.setAttribute('aria-hidden', 'true');
                // A renderer-owned glyph, not a literal tab character and not canonical content.
                const glyph = this.textNode('\u2192', 'inline-text');
                if (glyph === null) {
                    return null;
                }
                element.appendChild(glyph);
                this.stampInlineOccurrence(element, containerAddress, inlineIndex, occurrence.type);
                return element;
            }
            default:
                return this.stampInlineOccurrence(
                    this.placeholder('', '[' + occurrence.type + ']'), containerAddress, inlineIndex, occurrence.type);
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
                    const className = colorClassName(mark.color, COLOR_TOKENS);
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
                case 'highlight': {
                    // P.3 §6.3: a highlight carries its own colour value, and that value decides the background. Before
                    // P.3 this case applied one hard-coded background for every highlight colour, so a canonical highlight
                    // colour could be stored without ever being displayed - the claim §6.3 forbids. The lookup, the
                    // unmapped fallback and the "nothing authored reaches the DOM" rule are the `color` case's, unchanged.
                    const className = colorClassName(mark.color, HIGHLIGHT_TOKENS);
                    if (className === '') {
                        element.classList.add('we-mark-deferred');
                        element.setAttribute('data-we-highlight', 'unmapped');
                    } else {
                        element.classList.add(className);
                    }
                    break;
                }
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

    private countLinkAffordances(root: HTMLElement): number {
        return root.querySelectorAll('[data-we-link]').length;
    }

    /**
     * Count the nodes of the tree that was actually built, bounded by the allowance plus one.
     *
     * Used only to prove the ledger. The bound means a runaway tree costs one extra visit rather than an unbounded
     * walk, and a mismatch is reported as a refusal.
     */
    private countNodes(node: Node): number {
        let count = 1;
        for (let child = node.firstChild; child !== null; child = child.nextSibling) {
            count += this.countNodes(child);
            if (count > this.allowances.maxProjectedNodes + 1) {
                return count;
            }
        }
        return count;
    }
}
