// WE-M1.4-P.4.2a (WP2-WP9): the browser-local visual navigation mechanism (AD-P05, directive §§4-12).
//
// This module answers one question and nothing else: *given a caret the coordinate bridge has already proven, where
// does this keyboard navigation intent put it?* It never writes a selection, never calls `applyTransaction`, never
// rebuilds a projection and never decides whether an event is owned - the selection controller and the session do that.
// What it publishes is a candidate canonical destination that was itself produced by the coordinate bridge, plus the
// bounded resource accounting directive §12 requires.
//
// ## What a visual line is here
//
// A visual line is a rendered presentation concept: the band of a `Range.getClientRects()` group inside one projected
// flow block. It is not a canonical paragraph, not a text run and not a structural block. A paragraph that wraps is
// several visual lines in one container; a container with an explicit line break has one visual line per hard break;
// an empty paragraph has one synthetic line made from the renderer's caret affordance. Nothing about a visual line
// enters the canonical engine, and no canonical concept is redefined to represent one (directive §2.1, §6).
//
// ## Browser APIs selected, and what is assumed about them
//
// | API | Used for | Assumption |
// |---|---|---|
// | `Range.getClientRects()` | the caret's own box, and the line boxes of one projected block | supported in Chromium and Firefox; viewport-relative CSS pixels, possibly fractional, one rect per box fragment per line box |
// | `Document.caretPositionFromPoint` | the primary caret hit-test | the standard entry point, exposed by Firefox and Chromium; returns an `offsetNode`/`offset` pair |
// | `Document.caretRangeFromPoint` | the fallback hit-test where only the legacy entry point exists | exposed by Chromium and Safari; read and validated the same way |
// | `Element.getBoundingClientRect()` | the projected root's origin for the preferred horizontal position, and an empty block's affordance box | universally supported |
// | `Intl.Segmenter` with `granularity: 'word'` | the word-boundary policy | available in Chromium and Firefox with full ICU; **locale-dependent**, so no locale-independent claim is made (directive §9) |
//
// Every hit-test result is a *candidate DOM coordinate* and nothing more. It is converted through
// `CoordinateBridge.mapDomPosition`, which proves ownership, re-proves the run's slot and text, converts UTF-16
// offsets through the run's offset map and asks the published engine whether the resulting coordinate is a legal caret.
// A hit that lands on a placeholder, a read-only projection's interior, a grapheme interior or a superseded node is
// therefore refused rather than adopted (directive §6.2). No native selection navigation facility is used as an
// authority: the browser's own `Selection` is only ever *written* by the selection controller, after validation.
//
// ## Refusal behaviour
//
// A navigation this module cannot answer returns a typed refusal naming the gate it hit. It never clamps, never snaps
// to a nearby coordinate, and never jumps to an unrelated document location. The only traversal it performs is
// strictly adjacent-block order (visual-line policy, §6.2) or the engine's own story order (document boundaries,
// §10), and both are bounded by the presentation allowances.
//
// ## Resource accounting (directive §12)
//
// Five gates, all resolved once into the session's own effective allowance record and enforced by reference:
// `maxNavigationGeometryQueries` (layout queries), `maxNavigationCandidates` (caret destinations examined through the
// bridge), `maxNavigationTextChars` (projected text inspected for word segmentation), `maxNavigationTraversal`
// (projected nodes or engine cursor steps) and `maxNavigationScrollQueries` (layout queries spent keeping the caret
// visible). Exhaustion is a typed refusal, reported with the limit and the count.
//
// Retained state is bounded and holds no snapshot, projection or DOM reference beyond live projected nodes: the
// preferred horizontal caret position (two numbers plus the generations that own it), one caret-line record naming the
// block and text node the caret is on with its box measured *relative to that block's own client rect*, and one
// generation-qualified visual-line cache that lives only for the operation that built it. All three are released on
// replacement, layout change, ownership loss and disposal (directive §6.2, §12).
//
// ## WE-M1.4-P.4.2a-R1: what the corrective milestone adds to this mechanism
//
// | Finding | What the mechanism now does |
// |---|---|
// | F-P42a-01 | A bridge-valid hit test is still only a *candidate*. Every accepted destination is additionally proved to belong to the intended target visual line and to the block that owns it, independently of the hit test that produced it. A caret that cannot be associated with a source visual line is refused by name (`navigationSourceLineUnavailable`) rather than answered with the block's first or last line. |
// | F-P42a-03 | `releaseGeometry()` runs at every lifecycle boundary the R1 directive lists, and the cache entry is dropped as soon as its own witness box stops matching, so obsolete projected elements and their line records are actually released rather than merely never selected. |
// | F-P42a-04 | Every bounded operation is charged *before* it is performed, and exhaustion is reported as `navigationBudgetExceeded` naming the gate - never as a document boundary, a no-change, a capability refusal or an ordinary line refusal. |
//

import type { Snapshot } from '../../src/snapshot/snapshot';
import type { SnapshotAddress } from '../../src/traversal/types';
import type { DocumentPosition } from '../../src/selection/types';

import type { EngineModule } from './engine';
import type { BridgeAffinity, BridgeConversion, BridgeCoordinate } from './bridge';
import { PlaygroundCode } from './codes';
import type { PresentationAllowances } from './limits';

/**
 * The navigation intents this module answers.
 *
 * The spellings are the browser layer's own, not the engine's: the engine has `forward`/`backward` grapheme movement
 * and nothing layout-dependent (its own `MOVE_DIRECTION` comment says so). Logical Left/Right stay where they are -
 * in the selection controller, through the engine's cursor - and never come through here.
 */
export const NAVIGATION_INTENT = {
    lineBackward: 'lineBackward',
    lineForward: 'lineForward',
    lineStart: 'lineStart',
    lineEnd: 'lineEnd',
    wordBackward: 'wordBackward',
    wordForward: 'wordForward',
    documentStart: 'documentStart',
    documentEnd: 'documentEnd',
} as const;

export type NavigationIntent = (typeof NAVIGATION_INTENT)[keyof typeof NAVIGATION_INTENT];

/** The three dispositions directive §12 asks a navigation to distinguish. */
export const NAVIGATION_STATUS = {
    moved: 'moved',
    noChange: 'no-change',
    refused: 'refused',
} as const;

/**
 * The seam this module needs from the session.
 *
 * Deliberately the same shape the selection controller uses for its own seam, plus the two provenance scalars the
 * geometry needs: this module may ask *who owns this node and what kind of node it is*, and may not ask for a
 * provenance record, a snapshot handle, an index or an engine object. Everything it learns about the projection it
 * learns through these calls, and every coordinate it produces it produces through `mapDomPosition`.
 */
export interface NavigationContext {
    snapshot(): Snapshot | null;
    snapshotGeneration(): number;
    projectionGeneration(): number;
    projectedRoot(): HTMLElement | null;
    /** The renderer's two published ownership scalars for a node, or null when the renderer never stamped it. */
    nodeOwnershipOf(node: Node): { kind: string; addressable: boolean } | null;
    mapDomPosition(node: Node, domOffset: number, affinity: string): BridgeConversion;
    mapLogicalPosition(container: SnapshotAddress, offset: number, affinity: string): BridgeConversion;
}

/**
 * The bounded resource line for one navigation (directive §12, §14).
 *
 * Every field is a counter of work this module performed, not a retained structure: the record is produced fresh per
 * operation and nothing in it outlives the call that returned it.
 */
export interface NavigationMetrics {
    /** `getClientRects` / `getBoundingClientRect` calls. */
    geometryQueries: number;
    /** Caret hit-tests issued against the browser. */
    hitTests: number;
    /** Caret destinations examined through the coordinate bridge. */
    candidates: number;
    /** Visual lines stepped across. */
    lineSteps: number;
    /** Projected flow blocks stepped across. */
    blockSteps: number;
    /** Coordinate-bridge conversions performed. */
    bridgeConversions: number;
    /** Canonical engine calls made directly by this module. */
    delegatedCalls: number;
    /** UTF-16 code units of projected text inspected for word segmentation. */
    textCharsInspected: number;
    /** Word segments the segmentation produced. */
    segments: number;
    /** Projected nodes or engine cursor steps traversed. */
    traversal: number;
    /**
     * WE-M1.4-P.4.2a-R1 (F-P42a-04): vertical-overlap comparisons performed while grouping a block's rendered rects
     * into visual lines. Enumerating the rects and deciding which rendered line each one belongs to are two different
     * kinds of work, and only the first used to be charged; the grouping pass is now visible and bounded in its own
     * right, against `maxNavigationLineGroupComparisons`.
     */
    lineGroupComparisons: number;
    /**
     * Visual-line measurements answered from the cache instead of by enumerating the block's rendered rects.
     *
     * This is the only saving grace a tall paragraph has: one `getClientRects()` over a block's contents returns one
     * rect per rendered line, so the enumeration below is proportional to that block's line count. Caching it is what
     * keeps repeated Up/Down navigation inside the directive's "prefer local and bounded discovery around the current
     * caret" requirement instead of paying that enumeration per keypress (directive §12).
     */
    lineCacheHits: number;
    /** R1-01 (F-P42a-04) §8.1: line-box measurements that did not come from the cache, counted separately from hits. */
    lineCacheMisses: number;
}

/** A fresh counter line, used by `navigate()` and by the readback equivalence probe below. */
function freshMetrics(): NavigationMetrics {
    return {
        geometryQueries: 0,
        hitTests: 0,
        candidates: 0,
        lineSteps: 0,
        blockSteps: 0,
        bridgeConversions: 0,
        delegatedCalls: 0,
        textCharsInspected: 0,
        segments: 0,
        traversal: 0,
        lineGroupComparisons: 0,
        lineCacheHits: 0,
        lineCacheMisses: 0,
    };
}

/**
 * R1-FINAL (F-P42a-05): what the visual-line equivalence probe could say about two caret boundaries.
 *
 * `sameLine` and `differentLines` are measured answers. `undecided` means the host gave no rendered box for one of
 * the boundaries, which is not evidence of a difference; `budget` means the geometry allowance closed before the
 * comparison could be charged, which is a typed resource exhaustion rather than a visual one.
 */
export const LINE_EQUIVALENCE = {
    sameLine: 'same-line',
    differentLines: 'different-lines',
    undecided: 'undecided',
    budget: 'budget',
} as const;

export interface LineEquivalence {
    status: (typeof LINE_EQUIVALENCE)[keyof typeof LINE_EQUIVALENCE];
    /** Geometry queries actually performed. A declined charge is never counted (R1-FINAL F-P42a-04). */
    queries: number;
    /** The allowance the probe ran out of, when it ran out of one. */
    limit: number | null;
}

/** What one navigation decided: a status, one proven canonical position, and the resource line. */
export interface NavigationOutcome {
    ok: boolean;
    status: (typeof NAVIGATION_STATUS)[keyof typeof NAVIGATION_STATUS];
    /** The destination the bridge proved, when the operation produced one. Null for `no-change` and `refused`. */
    destination: DocumentPosition | null;
    metrics: NavigationMetrics;
    code: PlaygroundCode | null;
    reason: string;
    /** The allowance an exhaustion refusal hit, and what it counted. */
    limit: number | null;
    counted: number | null;
    /** The preferred horizontal caret position in force after the operation, in CSS px from the root's left edge. */
    preferredX: number | null;
    /** True when this operation established the preferred position rather than carrying one forward. */
    preferredEstablished: boolean;
}

/**
 * The renderer's node kinds this module reads.
 *
 * Restated rather than imported, exactly as the selection controller restates the bridge's: the shipped browser
 * artifact keeps no runtime dependency on a renderer internal, and the equivalence is asserted in the unit tests
 * rather than assumed.
 */
const NODE_KIND = {
    container: 'container',
    run: 'run',
    affordance: 'affordance',
    presentation: 'presentation',
} as const;

/** The affinity pair, restated from the bridge for the same reason. */
const AFFINITY = {
    upstream: 'upstream',
    downstream: 'downstream',
} as const;

/**
 * How far this module will walk up the DOM looking for the flow block that owns a caret.
 *
 * A projection nests a handful of levels deep - section, block, group, cell, paragraph - and the ancestor walk the
 * bridge performs is itself bounded by the conversion allowance. 32 is far past any supported nesting and keeps a
 * malformed ancestor chain from turning into an unbounded loop.
 */
const ANCESTOR_LIMIT = 32;

/**
 * The subpixel tolerance used when comparing rendered boxes.
 *
 * Browsers report fractional geometry and round it differently per platform, so two boxes on the same line can differ
 * by a fraction of a pixel. 0.5 px is below any real line gap and above any reported rounding, which is what makes
 * "is this the same visual line?" a question with a stable answer without depending on exact subpixel equality
 * (directive §6.2).
 */
const GEOMETRY_TOLERANCE = 0.5;

/**
 * The separators this module substitutes for non-text projected occurrences while inspecting a block's text.
 *
 * They exist only inside the local inspection string, so `Intl.Segmenter` sees a boundary where a hard break, a tab
 * or an atomic placeholder is: nothing here is written into the document, and nothing here is read back as canonical
 * text. A line break becomes `'\n'`, a tab `'\t'`, and every other non-text occurrence `'\uFFFD'`.
 */
const SEPARATOR_FOR_BREAK = '\n';
const SEPARATOR_FOR_TAB = '\t';
const SEPARATOR_FOR_ATOMIC = '\uFFFD';

/** True when a character is whitespace for the word policy's purposes. */
function isSpaceUnit(unit: string): boolean {
    return unit === ' ' || unit === '\t' || unit === '\n' || unit === '\r' || unit === '\f' || unit === '\v';
}

/** One container address as a comparable string, built from the engine's own path steps. */
function addressKeyOf(address: SnapshotAddress): string {
    return address.path.map((step) => step.container + ':' + step.index).join('/');
}

/**
 * True when two canonical positions name the same place in the document.
 *
 * The affinity is deliberately not compared: at a soft-wrapped boundary the two affinities are two *spellings* of one
 * logical position, and a Home or End that leaves the caret at the offset it already occupies has moved nothing,
 * whichever spelling it happened to ask for (directive §8.2: affinity semantics are used, not redefined).
 */
function sameLogicalPlace(first: DocumentPosition, second: DocumentPosition): boolean {
    return first.offset === second.offset
        && addressKeyOf(first.container) === addressKeyOf(second.container);
}

/**
 * True when a word segment is one the cursor may stop after.
 *
 * The policy is stated in the navigation contract: whitespace and the substituted separators are skipped over, and
 * every other segment - a word, a run of punctuation, a number, one CJK character - is a stop. This is what makes
 * Ctrl+Right from `hello| world` land after `world` rather than on the space, and it is deterministic for a given
 * browser segmentation environment without claiming another editor's behaviour (directive §9).
 */
function isStopSegment(text: string): boolean {
    for (let index = 0; index < text.length; index += 1) {
        if (!isSpaceUnit(text.charAt(index))) {
            return true;
        }
    }
    return false;
}

/** One rendered visual line. */
interface LineBox {
    top: number;
    bottom: number;
    left: number;
    right: number;
}

/** One caret box: a horizontal position and the vertical band it belongs to. */
interface CaretBox {
    left: number;
    top: number;
    bottom: number;
    /**
     * R1-FINAL (F-P42a-01): set when the box was measured from the character the caret's affinity points at rather than
     * from an element's own box. Only such a box can say which half of a line the caret sits in; the renderer's caret
     * affordance and an inline atom's own box straddle both halves at once, so no side is provable from them and the
     * membership proof stands alone for those.
     */
    character?: boolean;
}

/** The navigation allowances a visual measurement can stop at. */
type NavigationLimitKey = 'maxNavigationGeometryQueries' | 'maxNavigationCandidates'
    | 'maxNavigationTextChars' | 'maxNavigationTraversal' | 'maxNavigationLineGroupComparisons';

/**
 * The visual lines of one block, plus the allowance that stopped the measurement if one did.
 *
 * R1 directive §6.3: an exhausted geometry allowance is a resource condition and must not surface as "this block has
 * no visual line", which would tell the host its layout is empty rather than that the bounded measurement stopped.
 */
interface LineMeasurement {
    boxes: LineBox[];
    limit: NavigationLimitKey | null;
}

export class VisualNavigator {
    private readonly engine: EngineModule;
    private readonly context: NavigationContext;
    private readonly allowances: PresentationAllowances;

    /**
     * The preferred horizontal caret position (directive §6.1).
     *
     * Five numbers plus the two generations they belong to, and nothing else. It is browser-local presentation state,
     * not document state: it is dropped when either generation changes, when the root's own horizontal box moved (a
     * viewport resize), when a non-vertical operation runs, when ownership is lost and when the session is disposed.
     * Because it holds no node, no snapshot and no projection object, §6.2's "must not retain obsolete DOM references"
     * requirement is satisfied by construction rather than by a release protocol.
     */
    private preferred: {
        x: number;
        snapshotGeneration: number;
        projectionGeneration: number;
        rootLeft: number;
        rootWidth: number;
    } | null = null;
    /** True when the last accepted navigation was vertical, so the preferred position carries forward. */
    private verticalSequenceActive = false;

    /**
     * The visual lines of the one block the last visual navigation measured (directive §12 caching rules).
     *
     * One entry, never a history. It is qualified by the block element itself, both generations, and a *witness box*:
     * the block's own rendered box at the moment the lines were measured. Re-reading that one box is the whole invalidation
     * test, and it is what catches a viewport resize, which moves neither generation and so could not otherwise be
     * detected - a narrower content width changes the block's box even when it changes nothing else. The boxes are plain
     * numbers, so the entry retains no snapshot, no projection object and no obsolete geometry history; the block
     * reference is replaced on every measurement and can never outlive the projection it belongs to.
     */
    private lineCache: {
        block: HTMLElement;
        snapshotGeneration: number;
        projectionGeneration: number;
        witness: { left: number; top: number; right: number; bottom: number };
        boxes: LineBox[];
    } | null = null;

    /**
     * The visual line the navigator last established a caret on (directive §8.2).
     *
     * At a soft wrap the browser measures one caret twice, and the canonical affinity that decides which of the two is
     * the accepted capture convention - a caret re-read from the browser at an interior text offset is `downstream`,
     * whatever affinity the navigator published for it. So the two spellings of a wrapped boundary cannot be carried
     * in canonical state, and directive §8 forbids changing canonical affinity semantics to represent visual layout.
     * What §8.2 authorizes instead is exactly this: a bounded browser-local record of the presentation position a
     * navigation itself established, keyed by the canonical position it was established at and by both generations.
     * It holds three numbers and a key - no node, no snapshot, no projection - and it is released with the preferred
     * position, with the geometry cache, and on every caret change this layer did not measure. A visual-line Home or End
     * releases the preferred position but then refreshes this record for the boundary caret it just resolved, because
     * that is precisely the fact it exists to carry. The three numbers are
     * relative to the projected block's own box, not to the viewport: keyboard navigation scrolls the document to keep
     * the caret visible, and a viewport-relative record would then name the wrong line after the very keypress that
     * scrolled it (directive §11 and §12: retained geometry must be qualified by the layout it was measured in).
     */
    private caretHint: {
        containerKey: string;
        offset: number;
        snapshotGeneration: number;
        projectionGeneration: number;
        left: number;
        top: number;
        bottom: number;
    } | null = null;

    /**
     * R1-FINAL (F-P42a-04): whether a geometry allowance gate declined a measurement before performing it.
     *
     * The counters record work this module actually did, so a query the allowance declined leaves `geometryQueries`
     * where it was (directive §6.2: "Charge relevant work against the applicable allowance before performing the
     * operation"). The callers still have to tell "the browser gave no box" from "the box was never asked for", and
     * the decline itself is what they read. It is reset with the metrics at the start of every operation and read only
     * immediately after the call that could have set it, so it can never carry over from one gesture to the next.
     */
    private geometryExhausted = false;

    constructor(engine: EngineModule, context: NavigationContext, allowances: PresentationAllowances) {
        this.engine = engine;
        this.context = context;
        // `allowancesOf` is idempotent over an already-resolved record, so the session may hand this module its own
        // effective record and all layers enforce the same gates through the same reference (R1 F01, C03).
        this.allowances = allowances;
    }

    // ------------------------------------------------------------------ state lifecycle

    /**
     * Drop the preferred horizontal position.
     *
     * Called by the session for every occasion directive §6.2 lists: horizontal navigation, word navigation, visual-line
     * Home/End, document-boundary navigation, canonical mutation, document replacement, projection replacement, layout
     * change, loss of selection ownership and disposal. It is deliberately *not* called for a delayed native
     * `selectionchange` that reports the selection this layer's own vertical navigation just wrote - the controller's
     * restoration token is what qualifies that event, and a vertical move that lands on a shorter line must keep the
     * horizontal position the user was aiming at.
     */
    releasePreferred(): void {
        this.preferred = null;
        this.verticalSequenceActive = false;
        this.caretHint = null;
    }

    /**
     * Drop the cached visual lines and the caret-line record.
     *
     * The cache is generation-qualified, so an obsolete entry could never be *used*; that alone is not enough, because
     * an entry that is merely never selected still holds its projected block element and its whole line-box array alive
     * (WE-M1.4-P.4.2a-R1, F-P42a-03). The entry is therefore released outright at every lifecycle boundary the directive
     * lists - document replacement, projection replacement, an applied canonical mutation, a layout invalidation, a
     * projection integrity failure, loss of selection ownership, session disposal and a superseded attachment - and
     * `lineBoxesOf` drops it as soon as its own witness box stops matching, before it measures anything new.
     */
    releaseGeometry(): void {
        this.lineCache = null;
        this.caretHint = null;
    }

    /**
     * The bounded, DOM-free shape of what this module currently retains (R1 directive §5.3).
     *
     * The maximum retained state is one cache entry - one projected block element plus that block's line boxes, the
     * number of which is bounded by `maxNavigationTraversal` - one caret-line record of five numbers, and one preferred
     * position of two numbers plus two generations. Nothing else is retained, and the ownership boundary is the session
     * that constructed this navigator: every reference is released by `releaseGeometry()`, which the session calls on
     * each of the lifecycle events above. These are scalars, so a host can observe "nothing retained" without waiting
     * on a garbage collector.
     */
    geometryRetained(): { cacheEntry: boolean; lineCount: number; blockConnected: boolean; caretHintEntry: boolean;
        preferredEntry: boolean; } {
        const cache = this.lineCache;
        return {
            cacheEntry: cache !== null,
            lineCount: cache === null ? 0 : cache.boxes.length,
            blockConnected: cache === null ? false : cache.block.isConnected,
            caretHintEntry: this.caretHint !== null,
            preferredEntry: this.preferred !== null,
        };
    }

    /** The preferred position as a bounded scalar, for the navigation report (directive §14). */
    preferredSummary(): { x: number; snapshotGeneration: number; projectionGeneration: number } | null {
        if (this.preferred === null) {
            return null;
        }
        return {
            x: this.preferred.x,
            snapshotGeneration: this.preferred.snapshotGeneration,
            projectionGeneration: this.preferred.projectionGeneration,
        };
    }

    // ------------------------------------------------------------------ the operation

    /**
     * P.4.2a directive §11: keep the caret a navigation just moved reasonably visible.
     *
     * This is presentation, not navigation: it runs only after the canonical selection and the native selection have
     * both been written and verified, and its outcome can never change the navigation's. It reads one collapsed-range
     * box at the caret the controller just wrote, and scrolls only on an axis the caret has actually left - so a
     * vertical move inside a tall document never causes a horizontal jump, and a move that is already on screen costs
     * no scroll at all.
     *
     * `behavior: 'auto'` is explicit rather than left to the page. The Playground's Bootstrap reboot sheet sets
     * `scroll-behavior: smooth` on the root element, and an animated scroll started by one keypress would still be
     * in flight when the next one measures its caret - the asynchronous race directive §11 rules out.
     *
     * Only the document scrolls. The Playground stage is deliberately flow layout with no nested scroller, and
     * directive §11 forbids introducing a new pagination or scrolling architecture, so there is no inner element to
     * move.
     */
    ensureCaretVisible(node: Node, domOffset: number): { status: string; queries: number } {
        const metrics = { queries: 0 };
        const root = this.context.projectedRoot();
        if (root === null || !root.isConnected) {
            return { status: 'no-projection', queries: 0 };
        }
        const view = root.ownerDocument?.defaultView ?? null;
        if (view === null) {
            return { status: 'no-viewport', queries: 0 };
        }
        const document = root.ownerDocument;
        const range = document.createRange();
        // A synthetic host exposes no layout geometry, and scrolling for it would be meaningless. The navigation result
        // is unaffected either way: this can only ever skip a scroll.
        if (typeof range.getBoundingClientRect !== 'function' || typeof view.scrollTo !== 'function') {
            return { status: 'unsupported', queries: 0 };
        }
        try {
            range.setStart(node, domOffset);
            range.collapse(true);
        } catch {
            // The caret the controller wrote is no longer addressable in this document. Nothing is scrolled and nothing
            // is changed: the navigation already succeeded, and inventing a scroll target would be worse than none.
            return { status: 'no-caret', queries: 0 };
        }

        if (metrics.queries >= this.allowances.maxNavigationScrollQueries) {
            return { status: 'budget', queries: metrics.queries };
        }
        let box = range.getBoundingClientRect();
        metrics.queries += 1;
        if (box.width === 0 && box.height === 0) {
            if (metrics.queries >= this.allowances.maxNavigationScrollQueries) {
                return { status: 'budget', queries: metrics.queries };
            }
            const rects = range.getClientRects();
            metrics.queries += 1;
            const first = rects.length > 0 ? rects[0] : null;
            if (first !== null && (first.width !== 0 || first.height !== 0)) {
                box = first;
            } else {
                return { status: 'no-box', queries: metrics.queries };
            }
        }

        const viewportWidth = view.innerWidth;
        const viewportHeight = view.innerHeight;
        // A caret box is a few subpixels wide at best, so the visibility test uses the same half-pixel tolerance the
        // line grouping does. The tolerance has to be applied to the *overshoot*, not to the box: inflating the box
        // first and then scrolling whatever overflow it produces would scroll a caret sitting exactly on the fold by
        // half a pixel, which is the unnecessary jump directive §11 rules out.
        const downOvershoot = box.bottom - viewportHeight;
        const upOvershoot = 0 - box.top;
        const rightOvershoot = box.right - viewportWidth;
        const leftOvershoot = 0 - box.left;

        let dx = 0;
        let dy = 0;
        if (downOvershoot > GEOMETRY_TOLERANCE) {
            dy = downOvershoot;
        } else if (upOvershoot > GEOMETRY_TOLERANCE) {
            dy = upOvershoot;
        }
        if (rightOvershoot > GEOMETRY_TOLERANCE) {
            dx = rightOvershoot;
        } else if (leftOvershoot > GEOMETRY_TOLERANCE) {
            dx = leftOvershoot;
        }
        if (dx === 0 && dy === 0) {
            return { status: 'visible', queries: metrics.queries };
        }
        try {
            view.scrollTo({ left: view.scrollX + dx, top: view.scrollY + dy, behavior: 'auto' });
        } catch {
            return { status: 'unsupported', queries: metrics.queries };
        }
        return { status: 'scrolled', queries: metrics.queries };
    }

    /**
     * Resolve one visual, word or document-boundary navigation intent.
     *
     * `from` is the canonical focus endpoint the selection controller established through the caret ownership gate.
     * The first thing this does is convert it to a DOM caret through the bridge, because a caret this module cannot
     * prove is on the page is not a caret it may navigate from; the last thing it does is convert whatever it found
     * back through the same bridge. Nothing in between is trusted as a coordinate.
     */
    navigate(intent: NavigationIntent, from: DocumentPosition): NavigationOutcome {
        const metrics: NavigationMetrics = freshMetrics();
        this.geometryExhausted = false;

        const snapshot = this.context.snapshot();
        if (snapshot === null) {
            // A snapshot the session no longer owns is a projection-integrity condition: whatever geometry this
            // navigator measured belongs to a document that is gone (R1 directive §5.2).
            this.releaseGeometry();
            return this.refuse('snapshotStale', 'there is no snapshot in force to navigate', metrics, null, null);
        }
        const root = this.context.projectedRoot();
        if (root === null || !root.isConnected) {
            this.releaseGeometry();
            return this.refuse('projectionStale', 'there is no projected root in force to navigate', metrics, null, null);
        }

        // The caret's DOM coordinate, proved by the bridge before any geometry is read.
        const caret = this.context.mapLogicalPosition(from.container, from.offset, from.affinity);
        metrics.bridgeConversions += 1;
        if (!caret.ok) {
            return this.refuse(caret.code, 'the current caret is not an addressable position on the projection: '
                + caret.reason, metrics, caret.limit, caret.counted);
        }

        const block = this.flowBlockOf(caret.node);
        if (block === null) {
            return this.refuse('outsideProjection', 'the caret does not sit inside a projected flow block', metrics, null,
                null);
        }

        switch (intent) {
            case NAVIGATION_INTENT.lineForward:
            case NAVIGATION_INTENT.lineBackward:
            case NAVIGATION_INTENT.lineStart:
            case NAVIGATION_INTENT.lineEnd: {
                // Only the visual-line intents need layout. The root's box is measured here rather than before the switch
                // so that word and document-boundary navigation - which are canonical and projection-order operations and
                // read no geometry at all - are not refused by a host that happens to have no layout.
                //
                // A zero-width projected root, or a host with no geometry entry point at all, is a capability condition
                // rather than a staleness one: the projection is in force and connected, it simply reports no box to
                // measure against. Naming it honestly matters, because `projectionStale` would tell the host to rebuild a
                // projection that does not need rebuilding (directive §2.1: no fabricated destination).
                if (typeof root.getBoundingClientRect !== 'function') {
                    return this.refuse('navigationCapabilityUnavailable',
                        'this environment exposes no layout geometry, so no visual-line destination can be proved',
                        metrics, null, null);
                }
                const origin = this.rootOrigin(root, metrics);
                if (origin === null) {
                    if (this.geometryExhausted) {
                        return this.exhausted('maxNavigationGeometryQueries', metrics);
                    }
                    return this.refuse('navigationCapabilityUnavailable', 'the projected root reports no box to measure '
                        + 'against, so no visual-line destination can be proved', metrics, null, null);
                }
                if (intent === NAVIGATION_INTENT.lineForward) {
                    return this.moveVertically(true, caret, block, origin, metrics);
                }
                if (intent === NAVIGATION_INTENT.lineBackward) {
                    return this.moveVertically(false, caret, block, origin, metrics);
                }
                return this.moveWithinLine(intent === NAVIGATION_INTENT.lineEnd, from, caret, block, origin, metrics);
            }
            case NAVIGATION_INTENT.wordForward:
                return this.moveByWord(true, from, caret, block, metrics);
            case NAVIGATION_INTENT.wordBackward:
                return this.moveByWord(false, from, caret, block, metrics);
            case NAVIGATION_INTENT.documentEnd:
                return this.moveDocumentBoundary(true, snapshot, from, metrics);
            case NAVIGATION_INTENT.documentStart:
                return this.moveDocumentBoundary(false, snapshot, from, metrics);
            default:
                return this.refuse('navigationCapabilityUnavailable', 'the intent ' + intent
                    + ' is not one this module answers', metrics, null, null);
        }
    }

    // ------------------------------------------------------------------ geometry

    /** The projected flow block that owns a caret node, found by walking up to the nearest stamped container. */
    private flowBlockOf(node: Node): HTMLElement | null {
        let current: Node | null = node;
        for (let steps = 0; steps < ANCESTOR_LIMIT && current !== null; steps += 1) {
            if (current.nodeType === 1) {
                const ownership = this.context.nodeOwnershipOf(current);
                if (ownership !== null && ownership.kind === NODE_KIND.container) {
                    return current as HTMLElement;
                }
            }
            current = current.parentNode;
        }
        return null;
    }

    /**
     * R1-FINAL (F-P42a-04): charge one geometry query, or decline it.
     *
     * Every geometry site used to increment `geometryQueries` and only then test the allowance, so a refused measurement
     * was still reported as performed work: the counter could exceed the number of boxes the host was actually asked
     * for, and a caller reading `counted` saw a query that never happened. The charge now comes first, and the decline
     * is recorded so the callers can distinguish "no box" from "no charge" (directive §6.2: charge the work before
     * performing it; §6.4: "Counters reflect actual performed work").
     */
    private chargeGeometry(metrics: NavigationMetrics): boolean {
        if (metrics.geometryQueries >= this.allowances.maxNavigationGeometryQueries) {
            this.geometryExhausted = true;
            return false;
        }
        metrics.geometryQueries += 1;
        return true;
    }

    /**
     * The projected root's horizontal origin, in the same viewport-relative space the geometry queries return.
     *
     * The preferred horizontal position is stored relative to this edge rather than as a viewport coordinate, so a
     * vertical scroll - which changes every viewport coordinate and no document one - cannot corrupt it, and a
     * horizontal change of the root's own box is detected and used to invalidate it (directive §6.2, §11).
     */
    private rootOrigin(root: HTMLElement, metrics: NavigationMetrics): { left: number; width: number } | null {
        if (!this.chargeGeometry(metrics)) {
            return null;
        }
        const box = root.getBoundingClientRect();
        if (box.width <= 0) {
            return null;
        }
        return { left: box.left, width: box.width };
    }

    /**
     * The caret's own box at one DOM coordinate.
     *
     * A collapsed range at a text offset gives a zero-width box at the caret. At an element child boundary the same
     * range can report no box at all, and the box of the whole child is not a substitute: a run that wraps is several
     * lines tall, and treating it as the caret's box would put the caret on the wrong line. So the fallback steps into
     * the child's own text boundary nearest this boundary and measures the caret there. Only when the child carries no
     * text at all - an affordance, a placeholder - is the child's own box used, and there it is genuinely one line.
     * A box is never inferred from authored text length or from a fixed character width (directive §6.2).
     *
     * At a soft wrap the browser reports one caret twice: at the end of the line above and at the start of the line
     * below. Which of the two the user is looking at is the caret's own canonical affinity, so the upstream spelling
     * takes the higher box and the downstream spelling the lower one. Without that, a caret at the start of a wrapped
     * line is measured on the line above it and Home walks it backwards (directive §8.2).
     */
    private caretBox(node: Node, domOffset: number, affinity: BridgeAffinity, metrics: NavigationMetrics): CaretBox | null {
        const document = node.ownerDocument;
        if (document === null) {
            return null;
        }
        const range = document.createRange();
        try {
            range.setStart(node, domOffset);
            range.setEnd(node, domOffset);
        } catch {
            return null;
        }
        if (!this.chargeGeometry(metrics)) {
            return null;
        }
        let rects = range.getClientRects();
        if (rects.length === 0 && node.nodeType === 1) {
            const children = (node as HTMLElement).childNodes;
            const before = domOffset < children.length ? null : children.item(domOffset - 1);
            const after = domOffset < children.length ? children.item(domOffset) : null;
            const probe = before !== null ? before : after;
            if (probe !== null) {
                const edge = this.textEdgeOf(probe, before === null);
                if (edge !== null) {
                    if (!this.chargeGeometry(metrics)) {
                        return null;
                    }
                    const inner = document.createRange();
                    try {
                        inner.setStart(edge.node, edge.offset);
                        inner.setEnd(edge.node, edge.offset);
                    } catch {
                        return null;
                    }
                    rects = inner.getClientRects();
                } else {
                    if (!this.chargeGeometry(metrics)) {
                        return null;
                    }
                    const box = (probe as Element).getBoundingClientRect();
                    if (box.height > 0) {
                        return { left: box.left, top: box.top, bottom: box.bottom };
                    }
                }
            } else if (node.nodeType === 1) {
                // The caret is anchored on an element with no children at all. The renderer's caret affordance for an
                // empty paragraph is exactly this: a real element whose own box is the only rendered evidence of
                // canonical offset zero, and there is no adjacent child to measure instead.
                if (!this.chargeGeometry(metrics)) {
                    return null;
                }
                const own = (node as Element).getBoundingClientRect();
                if (own.height > 0) {
                    return { left: own.left, top: own.top, bottom: own.bottom };
                }
            }
        }
        let chosen: CaretBox | null = null;
        for (let index = 0; index < rects.length; index += 1) {
            const rect = rects[index];
            if (rect.height <= 0) {
                continue;
            }
            if (chosen === null) {
                chosen = { left: rect.left, top: rect.top, bottom: rect.bottom };
                continue;
            }
            // The two spellings of one ambiguous boundary differ only vertically, so the caret's own affinity decides
            // which one it is: upstream follows the previous character and belongs to the earlier line, downstream
            // precedes the next character and belongs to the later one.
            if (affinity === AFFINITY.upstream ? rect.top < chosen.top : rect.top > chosen.top) {
                chosen = { left: rect.left, top: rect.top, bottom: rect.bottom };
            }
        }
        return chosen;
    }

    /**
     * The caret's box, honouring the presentation hint this navigator established for the same canonical position.
     *
     * A hint hit costs no caret measurement: the record is re-expressed in current viewport coordinates from the block's
     * own box, which the line cache already measured. A miss falls back to measuring the caret with its own canonical
     * affinity, which is the accepted convention for a caret this layer did not place (directive §6.2, §12).
     */
    private caretBoxFor(caret: BridgeCoordinate, block: HTMLElement, metrics: NavigationMetrics): CaretBox | null {
        const hint = this.caretHint;
        if (hint !== null
            && hint.offset === caret.logicalOffset
            && hint.containerKey === addressKeyOf(caret.container)
            && hint.snapshotGeneration === this.context.snapshotGeneration()
            && hint.projectionGeneration === this.context.projectionGeneration()) {
            const witness = this.witnessOf(block, metrics);
            if (witness !== null) {
                return { left: hint.left + witness.left, top: hint.top + witness.top, bottom: hint.bottom + witness.top };
            }
        }
        return this.caretBox(caret.node, caret.domOffset, caret.affinity, metrics);
    }

    /**
     * R1-FINAL (F-P42a-05): whether two caret boundaries sit on the same visual line.
     *
     * The selection layer needs this to decide whether a caret the browser established at a *different* DOM boundary
     * from the one it asked for is the same caret in another legitimate DOM representation, or a caret on the other
     * side of a line break. Character identity cannot answer that question: two boundaries that map to one canonical
     * position differ both at a soft wrap, where they are genuinely two visual lines and must be refused, and at a
     * formatting-run boundary inside one line, where they are the caret the user is looking at and must be accepted. Only
     * the rendered geometry distinguishes them, and the directive asks for the existing bounded browser-local geometry
     * rather than a second coordinate model.
     *
     * "Same visual line" is the same test this navigator uses to group a block's rendered rects into lines: the two
     * caret boxes must overlap vertically within `GEOMETRY_TOLERANCE`. Measuring the two carets directly costs at most
     * two geometry queries, so the answer does not grow with the number of lines in the paragraph, and each caret's
     * own affinity picks the right one of the two boxes a collapsed range reports at a wrap.
     *
     * The probe is charged against the same `maxNavigationGeometryQueries` allowance navigation uses, before each
     * measurement, and reports what it performed so the caller can publish an honest count when the allowance closed.
     * A host that cannot report a caret box at all - a jsdom document, whose `Range` has no `getClientRects` - answers
     * `undecided`, because the absence of a measurement is not evidence that two carets sit apart.
     */
    caretLineEquivalence(
        a: { node: Node; offset: number; affinity: BridgeAffinity },
        b: { node: Node; offset: number; affinity: BridgeAffinity },
    ): LineEquivalence {
        // The flag is per-operation everywhere else in this module; this probe is its own operation.
        this.geometryExhausted = false;
        const metrics = freshMetrics();
        const first = this.probeCaretBox(a, metrics);
        if (first === null) {
            return this.geometryExhausted
                ? { status: LINE_EQUIVALENCE.budget, queries: metrics.geometryQueries,
                    limit: this.allowances.maxNavigationGeometryQueries }
                : { status: LINE_EQUIVALENCE.undecided, queries: metrics.geometryQueries, limit: null };
        }
        const second = this.probeCaretBox(b, metrics);
        if (second === null) {
            return this.geometryExhausted
                ? { status: LINE_EQUIVALENCE.budget, queries: metrics.geometryQueries,
                    limit: this.allowances.maxNavigationGeometryQueries }
                : { status: LINE_EQUIVALENCE.undecided, queries: metrics.geometryQueries, limit: null };
        }
        // The vertical-overlap test `lineBoxesOf` applies to two rendered rects that might belong to one line.
        const sameLine = first.top < second.bottom - GEOMETRY_TOLERANCE
            && first.bottom > second.top + GEOMETRY_TOLERANCE;
        return {
            status: sameLine ? LINE_EQUIVALENCE.sameLine : LINE_EQUIVALENCE.differentLines,
            queries: metrics.geometryQueries,
            limit: null,
        };
    }

    /**
     * One caret box, measured for the equivalence probe.
     *
     * `caretBox` itself is left alone: navigation treats a host that cannot answer a geometry question as a fault it must
     * not paper over. The readback comparison has the opposite obligation - it may only reject a caret it can *show* to
     * be elsewhere - so a missing or throwing caret API is reported here as no box, with any charge already made still
     * counted as work performed.
     */
    private probeCaretBox(caret: { node: Node; offset: number; affinity: BridgeAffinity },
        metrics: NavigationMetrics): CaretBox | null {
        try {
            return this.caretBox(caret.node, caret.offset, caret.affinity, metrics);
        } catch {
            return null;
        }
    }

    /**
     * The projected block's own box, taken from the line cache when it still describes that block.
     *
     * Every visual line of a block is positioned relative to that block, so a record made in one scroll position can be
     * re-expressed in another. The cache witness is the same measurement the line boxes were grouped against, which is
     * why reusing it adds no geometry query.
     */
    private witnessOf(block: HTMLElement, metrics: NavigationMetrics): { left: number; top: number } | null {
        const cache = this.lineCache;
        if (cache !== null && cache.block === block
            && cache.snapshotGeneration === this.context.snapshotGeneration()
            && cache.projectionGeneration === this.context.projectionGeneration()) {
            return { left: cache.witness.left, top: cache.witness.top };
        }
        if (!this.chargeGeometry(metrics)) {
            return null;
        }
        const rect = block.getBoundingClientRect();
        return { left: rect.left, top: rect.top };
    }

    /**
     * Record the visual line a destination caret was established on.
     *
     * The line box the destination was chosen from is reused rather than measured again: the caret this module just
     * placed sits on that line, and browsers disagree about which box a caret at a soft wrap reports, so measuring the
     * destination would reintroduce the very ambiguity the record exists to remove. The numbers are stored relative to
     * the destination's own projected block, so a scroll between keypresses cannot turn the record into a different
     * line. Two numbers, the aim and a canonical key; nothing is retained about the DOM (directive §8.2, §12).
     */
    private rememberCaretLine(found: BridgeCoordinate, line: LineBox, x: number, block: HTMLElement,
        metrics: NavigationMetrics): void {
        const witness = this.witnessOf(block, metrics);
        this.caretHint = witness === null ? null : {
            containerKey: addressKeyOf(found.container),
            offset: found.logicalOffset,
            snapshotGeneration: this.context.snapshotGeneration(),
            projectionGeneration: this.context.projectionGeneration(),
            left: x - witness.left,
            top: line.top - witness.top,
            bottom: line.bottom - witness.top,
        };
    }

    /**
     * The text boundary inside one projected child that sits nearest to the child boundary.
     *
     * A child boundary is not a caret the browser can measure, but the first or last text offset inside that child is.
     * The descent is bounded by the same ancestor limit the ownership walk uses, so a deeply nested or malformed subtree
     * costs a bounded walk and a refusal rather than an unbounded one.
     */
    private textEdgeOf(node: Node, atStart: boolean): { node: Text; offset: number } | null {
        let current: Node | null = node;
        for (let steps = 0; steps < ANCESTOR_LIMIT && current !== null; steps += 1) {
            if (current.nodeType === 3) {
                return {
                    node: current as Text,
                    offset: atStart ? 0 : (current as Text).data.length,
                };
            }
            if (current.nodeType !== 1) {
                return null;
            }
            const children: NodeList = (current as HTMLElement).childNodes;
            if (children.length === 0) {
                return null;
            }
            current = atStart ? children.item(0) : children.item(children.length - 1);
        }
        return null;
    }

    /**
     * The visual lines of one projected flow block.
     *
     * One range over the block's contents, and its rects grouped by vertical overlap. Grouping rather than taking
     * rects one at a time is what lets several formatted runs on the same rendered line, runs of different heights,
     * and a line whose text is split across wrapper elements all count as one visual line (directive §6.2). The
     * empty-block case is the renderer's caret affordance, which is a real box a real user can aim at.
     */
    private lineBoxesOf(block: HTMLElement, metrics: NavigationMetrics): LineMeasurement {
        const document = block.ownerDocument;
        if (document === null) {
            return { boxes: [], limit: null };
        }

        // The cache test. One box read, compared against the witness recorded when these lines were measured. A hit costs
        // one geometry query and no traversal at all, which is what makes a repeated vertical sequence in a 20 000
        // character paragraph cost the same as one in a short one.
        const cached = this.lineCache;
        if (cached !== null && cached.block === block
            && cached.snapshotGeneration === this.context.snapshotGeneration()
            && cached.projectionGeneration === this.context.projectionGeneration()) {
            if (!this.chargeGeometry(metrics)) {
                return { boxes: [], limit: 'maxNavigationGeometryQueries' };
            }
            const witness = block.getBoundingClientRect();
            if (Math.abs(witness.left - cached.witness.left) <= GEOMETRY_TOLERANCE
                && Math.abs(witness.top - cached.witness.top) <= GEOMETRY_TOLERANCE
                && Math.abs(witness.right - cached.witness.right) <= GEOMETRY_TOLERANCE
                && Math.abs(witness.bottom - cached.witness.bottom) <= GEOMETRY_TOLERANCE) {
                metrics.lineCacheHits += 1;
                return { boxes: cached.boxes, limit: null };
            }
            // R1 directive §5.2: a witness mismatch is a relevant layout invalidation, and invalidating means *releasing*
            // the obsolete entry, not only declining to reuse it. The entry is dropped before anything new is measured,
            // so the superseded line boxes and the block they were measured in are not kept alive behind a cache slot.
            this.lineCache = null;
        }

        // R1 directive §8.1: a measurement that did not come from the cache is counted as a miss, whether there was no
        // entry for this block or the entry was invalidated. Reporting hits alone let a reader mistake measurement work
        // for cache reuse. R1-FINAL (F-P42a-04) §6.2: the charge comes first, so a measurement that was never performed
        // leaves both `geometryQueries` and `lineCacheMisses` where they were, and no range is built for it.
        if (!this.chargeGeometry(metrics)) {
            return { boxes: [], limit: 'maxNavigationGeometryQueries' };
        }
        metrics.lineCacheMisses += 1;
        const range = document.createRange();
        range.selectNodeContents(block);
        const rects = range.getClientRects();
        const boxes: LineBox[] = [];
        for (let index = 0; index < rects.length; index += 1) {
            if (metrics.traversal >= this.allowances.maxNavigationTraversal) {
                return { boxes, limit: 'maxNavigationTraversal' };
            }
            metrics.traversal += 1;
            const rect = rects[index];
            if (rect.height <= 0) {
                continue;
            }
            // Grouping is charged against its own gate before each comparison is made (R1 directive §6.2: "Visual-line
            // grouping comparisons" must be charged before the operation, and §6.4: "Visual-line grouping work is
            // accounted for"). The scan runs from the newest line backwards and stops at the first line that ends above
            // the rect, which is what keeps the pass proportional to the rendered rect count rather than quadratic in it.
            let placed = false;
            for (let candidate = boxes.length - 1; candidate >= 0; candidate -= 1) {
                if (metrics.lineGroupComparisons >= this.allowances.maxNavigationLineGroupComparisons) {
                    return { boxes, limit: 'maxNavigationLineGroupComparisons' };
                }
                metrics.lineGroupComparisons += 1;
                const box = boxes[candidate];
                if (box.bottom <= rect.top + GEOMETRY_TOLERANCE) {
                    // Every earlier line ends no lower than this one, so none of them can reach this rect either.
                    break;
                }
                if (rect.top < box.bottom - GEOMETRY_TOLERANCE && rect.bottom > box.top + GEOMETRY_TOLERANCE) {
                    box.top = Math.min(box.top, rect.top);
                    box.bottom = Math.max(box.bottom, rect.bottom);
                    box.left = Math.min(box.left, rect.left);
                    box.right = Math.max(box.right, rect.right);
                    placed = true;
                    break;
                }
            }
            if (!placed) {
                boxes.push({
                    top: rect.top,
                    bottom: rect.bottom,
                    left: rect.left,
                    right: Math.max(rect.right, rect.left),
                });
            }
        }
        if (boxes.length > 0) {
            boxes.sort((a, b) => a.top - b.top || a.left - b.left);
            if (!this.chargeGeometry(metrics)) {
                // The witness the cache needs could not be charged for, so nothing is retained: an entry without a
                // witness would be reused on a stale box and then invalidated by a mismatch that is really a missing
                // measurement. The geometry allowance is exhausted, and that is what is reported.
                return { boxes, limit: 'maxNavigationGeometryQueries' };
            }
            const witness = block.getBoundingClientRect();
            this.lineCache = {
                block,
                snapshotGeneration: this.context.snapshotGeneration(),
                projectionGeneration: this.context.projectionGeneration(),
                witness: { left: witness.left, top: witness.top, right: witness.right, bottom: witness.bottom },
                boxes,
            };
            return { boxes, limit: null };
        }

        // An empty flow block has no text boxes to group. Its caret affordance is the box the renderer published for
        // logical offset zero, and it is the only aim point that block has.
        for (const child of block.children) {
            const ownership = this.context.nodeOwnershipOf(child);
            if (ownership === null || ownership.kind !== NODE_KIND.affordance) {
                continue;
            }
            if (!this.chargeGeometry(metrics)) {
                return { boxes, limit: 'maxNavigationGeometryQueries' };
            }
            const box = (child as HTMLElement).getBoundingClientRect();
            if (box.height > 0) {
                boxes.push({ top: box.top, bottom: box.bottom, left: box.left, right: box.right });
            }
        }
        return { boxes, limit: null };
    }

    /** The index of the visual line a caret box sits on, or -1 when the caret is not on any of them. */
    private lineIndexFor(boxes: LineBox[], box: CaretBox | null): number {
        if (box === null) {
            return -1;
        }
        const centreY = box.top + (box.bottom - box.top) / 2;
        let best = -1;
        let bestOverlap = 0;
        for (let index = 0; index < boxes.length; index += 1) {
            const candidate = boxes[index];
            if (candidate.top - GEOMETRY_TOLERANCE > centreY || centreY > candidate.bottom + GEOMETRY_TOLERANCE) {
                continue;
            }
            const overlap = Math.min(candidate.bottom, box.bottom) - Math.max(candidate.top, box.top);
            if (overlap > bestOverlap) {
                best = index;
                bestOverlap = overlap;
            }
        }
        if (best >= 0) {
            return best;
        }
        // A caret box that overlaps no line box is still on *a* line: take the one it overlaps most rather than
        // inventing a position. This happens for a zero-height caret box at a block's edge, not for a caret that
        // belongs to another block, which `flowBlockOf` already excluded.
        for (let index = 0; index < boxes.length; index += 1) {
            const candidate = boxes[index];
            const overlap = Math.min(candidate.bottom, box.bottom) - Math.max(candidate.top, box.top);
            if (overlap > bestOverlap) {
                best = index;
                bestOverlap = overlap;
            }
        }
        return best;
    }

    /**
     * The browser's caret hit-test, using whichever published entry point this browser exposes.
     *
     * `caretPositionFromPoint` is the standard one and is tried first; `caretRangeFromPoint` is the legacy spelling
     * Chromium and Safari still expose. Neither result is ever used as a coordinate: it is a DOM position the bridge
     * must convert (directive §4: "Do not assume that these APIs have identical behavior across browsers").
     */
    private hitTest(x: number, y: number, metrics: NavigationMetrics): { node: Node; offset: number } | null {
        const root = this.context.projectedRoot();
        const document = root === null ? null : root.ownerDocument;
        if (document === null) {
            return null;
        }
        metrics.hitTests += 1;
        const page = document as unknown as {
            caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
            caretRangeFromPoint?: (x: number, y: number) => Range | null;
        };
        if (typeof page.caretPositionFromPoint === 'function') {
            const hit = page.caretPositionFromPoint(x, y);
            if (hit === null || hit === undefined) {
                return null;
            }
            return { node: hit.offsetNode, offset: hit.offset };
        }
        if (typeof page.caretRangeFromPoint === 'function') {
            const range = page.caretRangeFromPoint(x, y);
            if (range === null) {
                return null;
            }
            return { node: range.startContainer, offset: range.startOffset };
        }
        return null;
    }

    /**
     * The canonical caret at a viewport point.
     *
     * The browser's answer is a DOM coordinate and nothing more. It is converted through the bridge with both affinities
     * tried, because a point on a soft-wrapped boundary is genuinely ambiguous and the two affinities are the
     * existing canonical way to distinguish "end of the line above" from "start of the line below" without inventing
     * a presentation concept in the engine (directive §8.2). A result the bridge refuses is not adopted.
     *
     * R1 directive §6.2: the candidate allowance is charged *before* the hit test is issued, so an exhausted search
     * cannot perform one more browser hit test and a bridge conversion and only then report that it ran out.
     */
    private caretAtPoint(x: number, y: number, affinityFirst: string, metrics: NavigationMetrics): {
        ok: boolean;
        coordinate: BridgeCoordinate | null;
        exhausted: boolean;
    } {
        if (metrics.candidates >= this.allowances.maxNavigationCandidates) {
            return { ok: false, coordinate: null, exhausted: true };
        }
        const hit = this.hitTest(x, y, metrics);
        if (hit === null) {
            return { ok: false, coordinate: null, exhausted: false };
        }
        const converted = this.positionFromDom(hit, affinityFirst, metrics);
        return { ok: converted.coordinate !== null, coordinate: converted.coordinate,
            exhausted: converted.exhausted };
    }

    /**
     * Whether a bridge-valid caret is a destination for the visual operation that asked for it.
     *
     * Canonical validity says the caret exists; it says nothing about *which* caret. A hit test aimed at one rendered
     * line can answer with an adjacent line, a neighbouring paragraph, a block this operation was never asked to leave,
     * or a structural container, and adopting that answer would report a move the user did not make (R1 directive §4.2:
     * "Validate destination membership independently of the original hit-test result").
     *
     * The structural test runs first because it costs nothing and rejects the neighbouring-block case without a
     * measurement. The vertical test then asks which visual line the caret *begins*, measured through the character its
     * own affinity points at rather than through the caret's own box (see `ownerBoxOf`), because that is the half of the
     * accepted soft-wrap convention from §8.2 every browser can evidence. When that spelling falls outside the target
     * line, the other spelling of the *same* DOM boundary is offered - the bridge already accepts both, they carry one
     * logical offset, and choosing between them is the existing disambiguation rather than a new equivalence rule. A
     * genuinely different visual position has a different DOM boundary, so it is not admitted by this step.
     *
     * R1-FINAL (F-P42a-01): a Home or End destination must additionally sit at the boundary that gesture asked for.
     * Membership alone is not enough, because the candidate list for an End press offers the line's *left* edge as a
     * fallback: that caret is inside the line, the bridge accepts it, and a Home destination then gets published for an
     * End keypress (and the mirror for Home). The requested boundary is the far half of the line, so a destination
     * measured in the near half is refused and the next candidate is tried.
     */
    private acceptDestination(found: BridgeCoordinate, line: LineBox, block: HTMLElement,
        edge: 'end' | 'start' | null, metrics: NavigationMetrics): { coordinate: BridgeCoordinate | null;
        exhausted: boolean; limit: NavigationLimitKey | null; } {
        if (this.flowBlockOf(found.node) !== block) {
            return { coordinate: null, exhausted: false, limit: null };
        }
        const box = this.ownerBoxOf(found.node, found.domOffset, found.affinity, metrics);
        if (box === null) {
            return { coordinate: null,
                exhausted: this.geometryExhausted,
                limit: this.geometryExhausted ? 'maxNavigationGeometryQueries' : null };
        }
        if (this.onLineBand(box, line) && this.onRequestedEdge(box, line, edge)) {
            return { coordinate: found, exhausted: false, limit: null };
        }
        if (metrics.candidates >= this.allowances.maxNavigationCandidates) {
            return { coordinate: null, exhausted: true, limit: 'maxNavigationCandidates' };
        }
        const other = found.affinity === AFFINITY.upstream ? AFFINITY.downstream : AFFINITY.upstream;
        const alternate = this.caretAtDom(found.node, found.domOffset, other, metrics);
        if (alternate.exhausted) {
            return { coordinate: null, exhausted: true, limit: 'maxNavigationCandidates' };
        }
        // Only the same DOM boundary spelled the other way is considered. A conversion that resolves somewhere else is
        // a different caret, and a different caret on a different line is exactly the defect this check exists to stop.
        if (alternate.coordinate === null || alternate.coordinate.node !== found.node
            || alternate.coordinate.domOffset !== found.domOffset) {
            return { coordinate: null, exhausted: false, limit: null };
        }
        const alternateBox = this.ownerBoxOf(alternate.coordinate.node, alternate.coordinate.domOffset,
            alternate.coordinate.affinity, metrics);
        if (alternateBox === null) {
            return { coordinate: null,
                exhausted: this.geometryExhausted,
                limit: this.geometryExhausted ? 'maxNavigationGeometryQueries' : null };
        }
        if (!this.onLineBand(alternateBox, line) || !this.onRequestedEdge(alternateBox, line, edge)) {
            return { coordinate: null, exhausted: false, limit: null };
        }
        return { coordinate: alternate.coordinate, exhausted: false, limit: null };
    }

    /**
     * The box of the visual line a caret begins, as opposed to the box the browser drew the caret in.
     *
     * A caret is the edge between two characters, and the accepted convention (§8.2) is that an upstream caret follows
     * the previous character and belongs to that character's line while a downstream caret precedes the next one and
     * belongs to that character's line. Measuring the character the caret's affinity points at reads the same convention
     * off the character rather than off the caret, and the two agree wherever the browser publishes both spellings of a
     * wrapped boundary. They do not agree where it publishes only one: Firefox draws the caret at a soft wrap on the line
     * above whatever its affinity is, so a caret box alone cannot say which line that caret begins - and reading the caret
     * box alone is what let the caret at the *end* of one line be accepted as a destination for that line when it is really
     * the start of the line below it. Where there is no character in the direction the affinity points - the paragraph's
     * own edge, or a caret anchored on an element - the caret's own box is the only evidence there is, and `caretBox` is
     * used unchanged.
     *
     * This costs one geometry query for a text-anchored caret, the same one the caret's own box already paid.
     */
    private ownerBoxOf(node: Node, domOffset: number, affinity: BridgeAffinity,
        metrics: NavigationMetrics): CaretBox | null {
        const document = node.ownerDocument;
        if (document === null) {
            return null;
        }
        if (node.nodeType === 3) {
            const length = (node as Text).data.length;
            const from = affinity === AFFINITY.upstream ? domOffset - 1 : domOffset;
            const to = affinity === AFFINITY.upstream ? domOffset : domOffset + 1;
            if (from >= 0 && to <= length) {
                const range = document.createRange();
                try {
                    range.setStart(node, from);
                    range.setEnd(node, to);
                } catch {
                    return this.caretBox(node, domOffset, affinity, metrics);
                }
                if (!this.chargeGeometry(metrics)) {
                    return null;
                }
                const rects = range.getClientRects();
                let chosen: CaretBox | null = null;
                for (let index = 0; index < rects.length; index += 1) {
                    const rect = rects[index];
                    if (rect.height <= 0) {
                        continue;
                    }
                    // A character the browser itself splits across more than one box is read the way the caret's own box
                    // is read: the affinity decides which of the boxes it belongs to.
                    if (chosen === null
                        || (affinity === AFFINITY.upstream ? rect.top < chosen.top : rect.top > chosen.top)) {
                        chosen = { left: rect.left, top: rect.top, bottom: rect.bottom, character: true };
                    }
                }
                return chosen;
            }
        }
        return this.caretBox(node, domOffset, affinity, metrics);
    }

    /** Whether a caret box's own vertical centre falls inside one visual line's band. */
    private onLineBand(box: CaretBox, line: LineBox): boolean {
        const centreY = box.top + (box.bottom - box.top) / 2;
        return !(line.top - GEOMETRY_TOLERANCE > centreY || centreY > line.bottom + GEOMETRY_TOLERANCE);
    }

    /**
     * R1-FINAL (F-P42a-01): whether a destination sits at the boundary the gesture asked for.
     *
     * The requested boundary is the far half of the line, so a destination whose measured box sits in the near half is
     * refused. The test is deliberately half-the-line rather than "within a few pixels of the edge": a line's last box
     * can be a wide glyph, an inline atom or a subpixel-antialiased run, and none of those is a wrong destination. A
     * box measured from an element's own box rather than from a character (`character` not set) straddles both halves,
     * and a vertical destination asks for no boundary at all; both pass on membership alone.
     */
    private onRequestedEdge(box: CaretBox, line: LineBox, edge: 'end' | 'start' | null): boolean {
        if (edge === null || box.character !== true) {
            return true;
        }
        const midX = line.left + (line.right - line.left) / 2;
        return edge === 'end'
            ? box.left >= midX - GEOMETRY_TOLERANCE
            : box.left <= midX + GEOMETRY_TOLERANCE;
    }

    // ------------------------------------------------------------------ vertical navigation

    /**
     * Up and Down.
     *
     * The target line is the next line box of the same block, or the first/last line box of the next/previous flow
     * block in projection order. The destination on that line is the valid caret nearest the preferred horizontal
     * position, which is established once at the start of a vertical sequence and carried across the shorter lines
     * it passes through (directive §6.1). At the first or last eligible line the result is a deterministic boundary
     * no-change, never a wrap (directive §6.3).
     */
    private moveVertically(forward: boolean, caret: BridgeCoordinate, block: HTMLElement,
        origin: { left: number; width: number }, metrics: NavigationMetrics): NavigationOutcome {
        const measurement = this.lineBoxesOf(block, metrics);
        if (measurement.limit !== null) {
            return this.exhausted(measurement.limit, metrics);
        }
        const boxes = measurement.boxes;
        if (boxes.length === 0) {
            return this.refuse('navigationLineUnavailable', 'the current projected block reports no visual line', metrics,
                null, null);
        }
        // The block's lines are measured first because the caret record is expressed relative to the block: the cached
        // witness is what turns that record back into a viewport position.
        const caretBox = this.caretBoxFor(caret, block, metrics);
        if (this.geometryExhausted) {
            return this.exhausted('maxNavigationGeometryQueries', metrics);
        }
        if (caretBox === null) {
            // R1 directive §4.3: the current caret cannot be associated with a visual line. Substituting the first or
            // last line the block happens to have would answer a Down or an Up with a destination the user never asked
            // for, so the operation is refused instead.
            return this.refuse('navigationSourceLineUnavailable', 'the current caret cannot be associated with a visual '
                + 'line of its own block, so no vertical destination can be proved', metrics, null, null);
        }
        let index = this.lineIndexFor(boxes, caretBox);
        if (index < 0) {
            return this.refuse('navigationSourceLineUnavailable', 'the current caret does not sit on any visual line of '
                + 'its own block, so no vertical destination can be proved', metrics, null, null);
        }

        // The preferred position is established from the caret the user is actually looking at, and only at the
        // start of a sequence. A move that lands on a shorter line never overwrites it with that line's endpoint.
        const aim = this.preferredXFor(caretBox, origin);
        if (aim === null) {
            return this.refuse('navigationLineUnavailable', 'the current caret reports no horizontal position to aim at',
                metrics, null, null);
        }

        let target: LineBox | null = null;
        let currentBlock = block;
        let currentBoxes = boxes;
        let current = index;
        for (;;) {
            if (forward ? current + 1 < currentBoxes.length : current - 1 >= 0) {
                target = currentBoxes[forward ? current + 1 : current - 1];
                metrics.lineSteps += 1;
                break;
            }
            const next = this.adjacentFlowBlock(currentBlock, forward, metrics);
            if (next.exhausted) {
                // R1 directive §6.4: running out of traversal allowance must never be reported as a document boundary.
                return this.exhausted('maxNavigationTraversal', metrics);
            }
            if (next.block === null) {
                break;
            }
            currentBlock = next.block;
            const nextMeasurement = this.lineBoxesOf(currentBlock, metrics);
            if (nextMeasurement.limit !== null) {
                return this.exhausted(nextMeasurement.limit, metrics);
            }
            currentBoxes = nextMeasurement.boxes;
            metrics.blockSteps += 1;
            if (currentBoxes.length === 0) {
                // A block with no measurable line at all - off-page, or collapsed by the browser - is stepped over
                // rather than answered. The traversal and geometry allowances bound how far this can go.
                current = forward ? -1 : 0;
                continue;
            }
            target = currentBoxes[forward ? 0 : currentBoxes.length - 1];
            metrics.lineSteps += 1;
            break;
        }

        if (target === null) {
            // A document boundary: the first or last eligible visual line. Nothing wraps, and nothing moves.
            return {
                ok: true,
                status: NAVIGATION_STATUS.noChange,
                destination: null,
                metrics,
                code: null,
                reason: 'there is no ' + (forward ? 'following' : 'preceding') + ' eligible visual line',
                limit: null,
                counted: null,
                preferredX: aim.x,
                preferredEstablished: aim.established,
            };
        }

        const found = this.caretOnLine(target, aim.x, origin, currentBlock, metrics);
        if (found.exhausted) {
            return this.exhausted(found.limit ?? 'maxNavigationCandidates', metrics);
        }
        if (found.coordinate === null) {
            return this.refuse('navigationLineUnavailable', 'the target visual line exposes no caret destination that '
                + 'both the coordinate bridge accepts and the target line itself contains',
                metrics, null, null);
        }
        this.verticalSequenceActive = true;
        this.rememberCaretLine(found.coordinate, target, found.x, currentBlock, metrics);
        return {
            ok: true,
            status: NAVIGATION_STATUS.moved,
            destination: this.positionOf(found.coordinate),
            metrics,
            code: null,
            reason: '',
            limit: null,
            counted: null,
            preferredX: aim.x,
            preferredEstablished: aim.established,
        };
    }

    /**
     * The caret nearest a horizontal position on one visual line.
     *
     * The aim is the preferred position clamped into the line's own box, and the candidates after it are the line's
     * two ends and a bounded set of nudges - never one probe per character (directive §12). A line whose every
     * candidate the bridge refuses produces a typed refusal rather than a jump to some other line: the only
     * cross-block movement this module makes is to the *adjacent* block, and that decision is already made above.
     *
     * R1 directive §4.2: a bridge-valid caret is not by itself a destination. Every candidate the bridge accepts is
     * additionally proved to lie inside the target line and inside the block that owns it, independently of the point
     * the hit test was aimed at, and a candidate that fails that proof is discarded and the next one tried.
     */
    private caretOnLine(line: LineBox, preferredX: number, origin: { left: number; width: number },
        block: HTMLElement, metrics: NavigationMetrics): {
        coordinate: BridgeCoordinate | null;
        x: number;
        exhausted: boolean;
        limit: NavigationLimitKey | null;
    } {
        const y = line.top + (line.bottom - line.top) / 2;
        const aim = Math.min(Math.max(origin.left + preferredX, line.left + GEOMETRY_TOLERANCE),
            Math.max(line.right - GEOMETRY_TOLERANCE, line.left + GEOMETRY_TOLERANCE));
        // The ends are tried as well because the aim can fall in a gap between two runs' boxes, where the browser
        // reports no caret at all. Two pixels of nudge covers the subpixel cases a wrapped boundary produces.
        const xs = [aim, line.left + GEOMETRY_TOLERANCE, line.right - GEOMETRY_TOLERANCE, aim - 2, aim + 2];
        for (const x of xs) {
            if (metrics.candidates >= this.allowances.maxNavigationCandidates) {
                return { coordinate: null, x, exhausted: true, limit: 'maxNavigationCandidates' };
            }
            const found = this.caretAtPoint(x, y, AFFINITY.downstream, metrics);
            if (found.exhausted) {
                return { coordinate: null, x, exhausted: true, limit: 'maxNavigationCandidates' };
            }
            if (!found.ok || found.coordinate === null) {
                continue;
            }
            const accepted = this.acceptDestination(found.coordinate, line, block, null, metrics);
            if (accepted.exhausted) {
                return { coordinate: null, x, exhausted: true, limit: accepted.limit };
            }
            if (accepted.coordinate === null) {
                continue;
            }
            return { coordinate: accepted.coordinate, x, exhausted: false, limit: null };
        }
        return { coordinate: null, x: 0, exhausted: false, limit: null };
    }

    /**
     * The next or previous projected flow block, in projection order.
     *
     * Projection order is the renderer's walk of the snapshot, so adjacent blocks here are adjacent in the document's
     * story - the geometry is only ever used to *aim*, never to decide what comes next (directive §6.4: "Do not infer
     * canonical story adjacency solely from visual proximity"). A block the bridge will not address - a read-only
     * structural projection, a placeholder - is stepped over; if the walk reaches the end of the projection the
     * caller reports the boundary rather than inventing a destination.
     */
    private adjacentFlowBlock(block: HTMLElement, forward: boolean, metrics: NavigationMetrics): {
        block: HTMLElement | null;
        exhausted: boolean;
    } {
        const root = this.context.projectedRoot();
        if (root === null) {
            return { block: null, exhausted: false };
        }
        const walker = forward
            ? (node: Node): Node | null => node.nextSibling
            : (node: Node): Node | null => node.previousSibling;
        const descend = forward
            ? (node: Node): Node | null => node.firstChild
            : (node: Node): Node | null => node.lastChild;

        const isAddressableContainer = (node: Node): boolean => {
            if (node.nodeType !== 1) {
                return false;
            }
            const ownership = this.context.nodeOwnershipOf(node);
            return ownership !== null && ownership.kind === NODE_KIND.container;
        };

        let current: Node = block;
        for (let steps = 0; steps < this.allowances.maxNavigationTraversal; steps += 1) {
            // R1 directive §6.2: the allowance is charged before the step is taken, and an exhausted walk is reported
            // as exhaustion rather than as "there is nothing on that side", which the caller would read as a document
            // boundary.
            if (metrics.traversal >= this.allowances.maxNavigationTraversal) {
                return { block: null, exhausted: true };
            }
            metrics.traversal += 1;
            // Step out to the next sibling at some level of the tree. The walk leaves the current subtree rather than
            // the current *line*, which is what keeps "what comes next" a projection-order question.
            let next: Node | null = walker(current);
            while (next === null) {
                const parent: Node | null = current.parentNode;
                if (parent === null || parent === root) {
                    return { block: null, exhausted: false };
                }
                if (metrics.traversal >= this.allowances.maxNavigationTraversal) {
                    return { block: null, exhausted: true };
                }
                metrics.traversal += 1;
                current = parent;
                next = walker(current);
            }
            if (next === null) {
                return { block: null, exhausted: false };
            }
            // Then walk back *down* into that subtree in projection order, taking the first stamped container found.
            // Descending to the deepest node and testing only that node would miss every container whose descendants
            // are runs, which is the normal shape of a projected paragraph.
            let candidate: Node = next;
            for (;;) {
                if (candidate === block || candidate === root) {
                    return { block: null, exhausted: false };
                }
                if (isAddressableContainer(candidate)) {
                    return { block: candidate as HTMLElement, exhausted: false };
                }
                if (metrics.traversal >= this.allowances.maxNavigationTraversal) {
                    return { block: null, exhausted: true };
                }
                metrics.traversal += 1;
                const child: Node | null = descend(candidate);
                if (child === null) {
                    break;
                }
                candidate = child;
            }
            // This subtree holds no addressable container - a read-only structural projection or a placeholder. Continue
            // outward from it; the traversal allowance bounds how far that can go.
            current = next;
        }
        return { block: null, exhausted: true };
    }

    // ------------------------------------------------------------------ visual-line Home/End

    /**
     * Home and End within the current rendered line.
     *
     * For a wrapped paragraph these target the *rendered* line, not the paragraph (directive §8). Two mechanisms
     * together decide which rendered line a wrapped boundary caret belongs to. The first is the presentation hint this
     * navigator records for a destination it established, which is authoritative for a caret this module placed. The
     * second is the affinity the destination is built with: End of a wrapped line takes `upstream` first, so the caret
     * stays on the line the user was looking at rather than moving to the start of the next one, and Home takes
     * `downstream` first for the mirror reason. Canonical affinity semantics are used, not changed (directive §8.2).
     */
    private moveWithinLine(end: boolean, from: DocumentPosition, caret: BridgeCoordinate, block: HTMLElement,
        origin: { left: number; width: number }, metrics: NavigationMetrics): NavigationOutcome {
        const measurement = this.lineBoxesOf(block, metrics);
        if (measurement.limit !== null) {
            return this.exhausted(measurement.limit, metrics);
        }
        const boxes = measurement.boxes;
        if (boxes.length === 0) {
            return this.refuse('navigationLineUnavailable', 'the current projected block reports no visual line', metrics,
                null, null);
        }
        const caretBox = this.caretBoxFor(caret, block, metrics);
        if (this.geometryExhausted) {
            return this.exhausted('maxNavigationGeometryQueries', metrics);
        }
        if (caretBox === null) {
            return this.refuse('navigationSourceLineUnavailable', 'the current caret cannot be associated with a visual '
                + 'line of its own block, so no visual-line edge can be proved', metrics, null, null);
        }
        let index = this.lineIndexFor(boxes, caretBox);
        if (index < 0) {
            // R1 directive §4.3: an unresolved source line is refused, not replaced by whichever line the block happens
            // to have first or last. Home on an unknown line is not a licence to jump to an arbitrary one.
            return this.refuse('navigationSourceLineUnavailable', 'the current caret does not sit on any visual line of '
                + 'its own block, so no visual-line edge can be proved', metrics, null, null);
        }
        const line = boxes[index];
        const affinityFirst = end ? AFFINITY.upstream : AFFINITY.downstream;
        const y = line.top + (line.bottom - line.top) / 2;
        const x = end
            ? Math.max(line.right - GEOMETRY_TOLERANCE, line.left + GEOMETRY_TOLERANCE)
            : line.left + GEOMETRY_TOLERANCE;
        const alternatives = end
            ? [x, line.left + GEOMETRY_TOLERANCE, x - 2, x + 2]
            : [x, line.right - GEOMETRY_TOLERANCE, x - 2, x + 2];

        let found: BridgeCoordinate | null = null;
        let exhausted = false;
        let limit: NavigationLimitKey | null = null;
        for (const candidate of alternatives) {
            if (metrics.candidates >= this.allowances.maxNavigationCandidates) {
                exhausted = true;
                limit = 'maxNavigationCandidates';
                break;
            }
            const probe = this.caretAtPoint(candidate, y, affinityFirst, metrics);
            if (probe.exhausted) {
                exhausted = true;
                limit = 'maxNavigationCandidates';
                break;
            }
            if (!probe.ok || probe.coordinate === null) {
                continue;
            }
            // R1 directive §4.2: Home and End must land on the line the caret is on. A hit test aimed at this line's
            // edge can still answer with the neighbouring line of a wrapped paragraph, and adopting that answer would
            // move the caret to a line the user was not looking at.
            const accepted = this.acceptDestination(probe.coordinate, line, block, end ? 'end' : 'start', metrics);
            if (accepted.exhausted) {
                exhausted = true;
                limit = accepted.limit;
                break;
            }
            if (accepted.coordinate === null) {
                continue;
            }
            found = accepted.coordinate;
            break;
        }
        if (exhausted) {
            return this.exhausted(limit ?? 'maxNavigationCandidates', metrics);
        }
        if (found === null) {
            return this.refuse('navigationLineUnavailable', 'the current visual line exposes no caret destination that '
                + 'both the coordinate bridge accepts and the line itself contains at its ' + (end ? 'end' : 'start'),
                metrics, null, null);
        }

        // Home and End are horizontal operations, so the preferred horizontal position is invalidated rather than
        // carried (directive §6.2). The caret-line record is different: it says which rendered line this caret belongs
        // to, and this operation has just established that, so it is refreshed for both outcomes below.
        this.releasePreferred();
        const destination = this.positionOf(found);
        this.rememberCaretLine(found, line, x, block, metrics);
        if (sameLogicalPlace(destination, from)) {
            // The caret is already at its own line boundary. Conventional editors do nothing here, and republishing an
            // identical selection would write the native selection for no reason, so this is the third outcome rather
            // than a move to the place the caret already occupies.
            return this.noChange('the caret is already at the ' + (end ? 'end' : 'start')
                + ' of its visual line', metrics);
        }
        return this.moved(destination, metrics);
    }

    // ------------------------------------------------------------------ word navigation

    /**
     * Ctrl + Left / Ctrl + Right.
     *
     * The policy is `Intl.Segmenter` at word granularity over the *container's* projected text, so a formatting-run
     * boundary is not automatically a word boundary (directive §9): the runs of one paragraph are concatenated into one
     * inspection string before they are segmented. Non-text occurrences are replaced by single-character separators
     * that exist only in that string, so a hard break, a tab or an atomic placeholder is a boundary without any of
     * them being read back as canonical text.
     *
     * Every destination this produces is a DOM coordinate handed to the coordinate bridge, which converts UTF-16
     * offsets through the run's own offset map and asks the engine whether the result is a legal caret. A boundary the
     * segmentation puts inside a surrogate pair or a grapheme cluster is therefore refused rather than adopted -
     * `Intl.Segmenter` does not produce one, and the bridge is what makes that a checked fact rather than an assumption.
     */
    private moveByWord(forward: boolean, from: DocumentPosition, caret: BridgeCoordinate, block: HTMLElement,
        metrics: NavigationMetrics): NavigationOutcome {
        const snapshot = this.context.snapshot();
        if (snapshot === null) {
            return this.refuse('snapshotStale', 'there is no snapshot in force to navigate', metrics, null, null);
        }
        const model = this.textModelOf(block, metrics);
        if (model === null) {
            if (metrics.textCharsInspected > this.allowances.maxNavigationTextChars) {
                return this.exhausted('maxNavigationTextChars', metrics);
            }
            return this.refuse('navigationLineUnavailable', 'the current block exposes no inspectable projected text',
                metrics, null, null);
        }
        const at = this.offsetInModel(model, caret.node, caret.domOffset);
        if (at === null) {
            return this.refuse('outsideProjection', 'the current caret does not sit at a position the inspected text '
                + 'model can address', metrics, null, null);
        }
        const segmentation = this.wordSegments(model.text, metrics);
        if (segmentation.exhausted) {
            // R1 directive §6.4: running out of word-traversal allowance is a resource condition, not a statement that
            // this browser lacks `Intl.Segmenter`. The count reported is the segments actually taken, since that is the
            // work the gate stopped rather than a structural walk.
            return this.exhausted('maxNavigationTraversal', metrics, metrics.segments);
        }
        if (segmentation.segments === null) {
            return this.refuse('navigationCapabilityUnavailable', 'this browser exposes no Intl.Segmenter at word '
                + 'granularity, and no ASCII-only substitute is authorized for the word policy', metrics, null, null);
        }
        const segments = segmentation.segments;

        let target: number | null = null;
        if (forward) {
            // Inside a segment: stop at that segment's end. Otherwise skip whitespace and stop at the end of the
            // next segment that is not whitespace.
            for (const segment of segments) {
                if (segment.start < at && at < segment.end) {
                    target = segment.end;
                    break;
                }
            }
            if (target === null) {
                for (const segment of segments) {
                    if (segment.start >= at && isStopSegment(segment.text)) {
                        target = segment.end;
                        break;
                    }
                }
            }
        } else {
            for (const segment of segments) {
                if (segment.start < at && at < segment.end) {
                    target = segment.start;
                    break;
                }
            }
            if (target === null) {
                for (let index = segments.length - 1; index >= 0; index -= 1) {
                    const segment = segments[index];
                    if (segment.end <= at && isStopSegment(segment.text)) {
                        target = segment.start;
                        break;
                    }
                }
            }
        }

        if (target === null) {
            // No further word in this container. The paragraph boundary is crossed through the engine's own story
            // order rather than by continuing the local scan into the next block (directive §9: "Preserve canonical
            // document ordering"; §10: no new canonical traversal contract is invented).
            const crossed = this.engine.moveCursor(snapshot, from, forward ? 'forward' : 'backward', null);
            metrics.delegatedCalls += 1;
            if (crossed.status === 'ok' && crossed.position !== null) {
                return this.moved(crossed.position, metrics);
            }
            if (crossed.status === 'boundary') {
                return this.noChange('the caret is already at the ' + (forward ? 'end' : 'start')
                    + ' of the document story', metrics);
            }
            return this.refuse('navigationBoundaryUnresolved', 'the paragraph boundary could not be crossed: '
                + crossed.status, metrics, null, null);
        }
        if (target === at) {
            return this.noChange('there is no further word boundary in this direction', metrics);
        }

        const site = this.siteForOffset(model, block, target);
        if (site === null) {
            return this.refuse('positionUnmappable', 'the word boundary does not address a projected position', metrics,
                null, null);
        }
        const affinityFirst = forward ? AFFINITY.downstream : AFFINITY.upstream;
        const found = this.positionFromDom(site, affinityFirst, metrics);
        if (found.exhausted) {
            return this.exhausted('maxNavigationCandidates', metrics);
        }
        if (found.coordinate === null) {
            return this.refuse('positionUnmappable', 'the word boundary is not a caret the coordinate bridge accepts',
                metrics, null, null);
        }

        // Word navigation is horizontal, so the preferred horizontal position is invalidated (directive §6.2).
        this.releasePreferred();
        return this.moved(this.positionOf(found.coordinate), metrics);
    }

    /**
     * The bounded text model of one projected flow block.
     *
     * One pass over the block's own children, charged against `maxNavigationTextChars` *before* the text is appended
     * rather than after, so a 20 000-character paragraph costs a comparison and a refusal rather than a 20 000-character
     * allocation on every Ctrl+Right. The model is built per operation and discarded: nothing here is cached, and
     * nothing here duplicates the canonical text beyond the one block being navigated (directive §12).
     *
     * A projected run contributes its own text. Every other projected child contributes exactly one separator
     * character - a hard break, a tab and an atomic placeholder each contribute exactly one logical unit canonically,
     * so one character is the faithful local stand-in for all three. The empty block's caret affordance contributes
     * nothing, because an empty block has no text and its single caret is addressed by the block's own child boundary.
     */
    private textModelOf(block: HTMLElement, metrics: NavigationMetrics): NavigationTextModel | null {
        const runs: NavigationRun[] = [];
        const boundaries: NavigationBoundary[] = [];
        const parts: string[] = [];
        let length = 0;
        const children = block.childNodes;
        for (let childIndex = 0; childIndex < children.length; childIndex += 1) {
            boundaries.push({ childIndex, at: length });
            const child = children.item(childIndex);
            if (child === null) {
                return null;
            }
            const ownership = this.context.nodeOwnershipOf(child);
            if (ownership !== null && ownership.kind === NODE_KIND.run && child.nodeType === 1
                && child.firstChild !== null && child.firstChild.nodeType === 3) {
                const node = child.firstChild as Text;
                const value = node.data;
                if (length + value.length > this.allowances.maxNavigationTextChars) {
                    metrics.textCharsInspected = length + value.length;
                    return null;
                }
                metrics.textCharsInspected += value.length;
                runs.push({ node, start: length, end: length + value.length });
                parts.push(value);
                length += value.length;
                continue;
            }
            if (ownership !== null && ownership.kind === NODE_KIND.affordance) {
                continue;
            }
            if (length + 1 > this.allowances.maxNavigationTextChars) {
                metrics.textCharsInspected = length + 1;
                return null;
            }
            metrics.textCharsInspected += 1;
            parts.push(SEPARATOR_FOR_BREAK);
            length += 1;
        }
        boundaries.push({ childIndex: children.length, at: length });
        return { text: parts.join(''), runs, boundaries };
    }

    /** The inspection-string offset a DOM caret sits at, or null when the model cannot address it. */
    private offsetInModel(model: NavigationTextModel, node: Node, domOffset: number): number | null {
        for (const run of model.runs) {
            if (run.node === node) {
                if (domOffset < 0 || domOffset > run.end - run.start) {
                    return null;
                }
                return run.start + domOffset;
            }
            // A run wrapper addressed at one of its child boundaries names the same boundary as its own text node.
            if (run.node.parentNode === node) {
                if (domOffset === 0) {
                    return run.start;
                }
                if (domOffset >= node.childNodes.length) {
                    return run.end;
                }
            }
        }
        for (const boundary of model.boundaries) {
            if (boundary.childIndex === domOffset) {
                return boundary.at;
            }
        }
        return null;
    }

    /** The DOM coordinate an inspection-string offset names, or null when it names none. */
    private siteForOffset(model: NavigationTextModel, block: HTMLElement, offset: number): {
        node: Node;
        offset: number;
    } | null {
        if (offset < 0 || offset > model.text.length) {
            return null;
        }
        for (const run of model.runs) {
            if (run.start <= offset && offset <= run.end) {
                return { node: run.node, offset: offset - run.start };
            }
        }
        // The offset sits at a child boundary of the block itself. The bridge resolves such a boundary through the
        // container's child-slot table, which is what makes a boundary beside a hard break or a placeholder a real
        // canonical coordinate rather than an approximation of one.
        for (const boundary of model.boundaries) {
            if (boundary.at === offset) {
                return { node: block, offset: boundary.childIndex };
            }
        }
        return null;
    }

    /**
     * The word segmentation of one block's inspected text.
     *
     * `Intl.Segmenter` is feature-detected rather than assumed: the directive forbids an ASCII-only regular expression
     * as the complete algorithm, so a browser without the segmenter gets a typed refusal rather than a substitute.
     * The locale is `undefined`, which means the runtime's default - the reason the contract makes no locale-independent
     * claim (directive §9). The segment count is bounded by the traversal allowance, so segmentation cannot grow past
     * the gate the navigation is already accountable to.
     *
     * R1 directive §6.4: an absent segmenter and an exhausted segment budget are different conditions and must not be
     * reported as each other. A browser that has the capability but ran out of allowance is not missing a capability,
     * and telling it to add one would be a false diagnosis. The count is charged before the segment is taken.
     */
    private wordSegments(text: string, metrics: NavigationMetrics): {
        segments: NavigationSegment[] | null;
        capabilityMissing: boolean;
        exhausted: boolean;
    } {
        const segmenterConstructor = (typeof Intl === 'undefined'
            ? undefined
            : (Intl as { Segmenter?: new (locale?: string, options?: { granularity?: string }) => unknown; })
                .Segmenter);
        if (typeof segmenterConstructor !== 'function') {
            return { segments: null, capabilityMissing: true, exhausted: false };
        }
        let segmenter: { segment(input: string): Iterable<unknown> };
        try {
            segmenter = new segmenterConstructor(undefined, { granularity: 'word' }) as {
                segment(input: string): Iterable<unknown>;
            };
        } catch {
            return { segments: null, capabilityMissing: true, exhausted: false };
        }
        const segments: NavigationSegment[] = [];
        for (const entry of segmenter.segment(text)) {
            const part = entry as { index: number; segment: string };
            if (typeof part.index !== 'number' || typeof part.segment !== 'string') {
                return { segments: null, capabilityMissing: true, exhausted: false };
            }
            if (segments.length >= this.allowances.maxNavigationTraversal) {
                return { segments: null, capabilityMissing: false, exhausted: true };
            }
            metrics.segments += 1;
            segments.push({ start: part.index, end: part.index + part.segment.length, text: part.segment });
        }
        return { segments, capabilityMissing: false, exhausted: false };
    }

    // ------------------------------------------------------------------ document boundaries

    /**
     * Ctrl + Home / Ctrl + End.
     *
     * The projected DOM supplies only a *candidate*: the first or last addressable position in projection order. It is
     * converted through the bridge, and then the engine's own cursor is asked whether the caret can move further in
     * that direction. A `boundary` status is what makes the candidate the document's edge; if the cursor can still
     * move, this module follows the engine's story order - never its own - for a bounded number of steps. The
     * assumption that the first DOM text node is the first canonical position is therefore tested, not trusted
     * (directive §10).
     */
    private moveDocumentBoundary(end: boolean, snapshot: Snapshot, from: DocumentPosition,
        metrics: NavigationMetrics): NavigationOutcome {
        const root = this.context.projectedRoot();
        if (root === null) {
            return this.refuse('projectionStale', 'there is no projected root to find a document edge in', metrics, null,
                null);
        }
        const edge = this.edgeAddressableSite(root, end, metrics);
        if (edge.exhausted) {
            return this.exhausted('maxNavigationTraversal', metrics);
        }
        const site = edge.site;
        if (site === null) {
            return this.refuse('navigationBoundaryUnresolved', 'the projection exposes no addressable caret at its '
                + (end ? 'last' : 'first') + ' position', metrics, null, null);
        }
        const affinityFirst = end ? AFFINITY.upstream : AFFINITY.downstream;
        const found = this.positionFromDom(site, affinityFirst, metrics);
        if (found.exhausted) {
            return this.exhausted('maxNavigationCandidates', metrics);
        }
        if (found.coordinate === null) {
            return this.refuse('navigationBoundaryUnresolved', 'the projected document edge is not a caret the '
                + 'coordinate bridge accepts', metrics, null, null);
        }

        let current = this.positionOf(found.coordinate);
        for (let steps = 0; steps < this.allowances.maxNavigationTraversal; steps += 1) {
            if (metrics.traversal >= this.allowances.maxNavigationTraversal) {
                return this.exhausted('maxNavigationTraversal', metrics);
            }
            metrics.traversal += 1;
            const moved = this.engine.moveCursor(snapshot, current, end ? 'forward' : 'backward', null);
            metrics.delegatedCalls += 1;
            if (moved.status === 'boundary') {
                break;
            }
            if (moved.status !== 'ok' || moved.position === null) {
                return this.refuse('navigationBoundaryUnresolved', 'the engine could not establish the document '
                    + (end ? 'end' : 'start') + ': ' + moved.status, metrics, null, null);
            }
            current = moved.position;
        }

        // A document-boundary move is neither a vertical nor a word move: the preferred position goes away.
        this.releasePreferred();
        if (sameLogicalPlace(current, from)) {
            // The caret is already at this edge. Conventional editors do nothing, and republishing an identical
            // selection would write the native selection for no reason, so this is the third outcome rather than a
            // move to the place the caret already occupies (directive §12: moved / no-change / refused).
            return this.noChange('the caret is already at the ' + (end ? 'end' : 'start')
                + ' of the document story', metrics);
        }
        return this.moved(current, metrics);
    }

    /**
     * The first or last addressable caret the projection exposes, in projection order.
     *
     * "Addressable" is the renderer's own answer, not a guess from tag names: a projected run's text node or an empty
     * block's caret affordance. A placeholder, a label, a line break, a tab and a read-only structural projection are
     * skipped, which is what keeps Ctrl+Home from selecting an inaccessible placeholder (directive §10). The walk is
     * charged against the traversal allowance, so the cost of one Ctrl+End is bounded and reported rather than open-ended.
     */
    private edgeAddressableSite(root: HTMLElement, end: boolean, metrics: NavigationMetrics): {
        site: { node: Node; offset: number } | null;
        exhausted: boolean;
    } {
        const visit = (node: Node): { node: Node; offset: number } | null => {
            if (node.nodeType !== 1 && node.nodeType !== 3) {
                return null;
            }
            const ownership = this.context.nodeOwnershipOf(node);
            if (ownership === null) {
                return null;
            }
            if (ownership.kind === NODE_KIND.run) {
                if (node.nodeType === 3) {
                    return { node, offset: end ? (node as Text).data.length : 0 };
                }
                const first = node.firstChild;
                if (first !== null && first.nodeType === 3) {
                    return { node: first, offset: end ? (first as Text).data.length : 0 };
                }
                return null;
            }
            if (ownership.kind === NODE_KIND.affordance) {
                return { node, offset: 0 };
            }
            return null;
        };

        const walk = (node: Node): { node: Node; offset: number } | null => {
            const children = node.childNodes;
            if (!end) {
                for (let index = 0; index < children.length; index += 1) {
                    if (metrics.traversal >= this.allowances.maxNavigationTraversal) {
                        return null;
                    }
                    metrics.traversal += 1;
                    const child = children.item(index);
                    if (child === null) {
                        continue;
                    }
                    const found = visit(child);
                    if (found !== null) {
                        return found;
                    }
                    const nested = walk(child);
                    if (nested !== null) {
                        return nested;
                    }
                }
                return null;
            }
            for (let index = children.length - 1; index >= 0; index -= 1) {
                if (metrics.traversal >= this.allowances.maxNavigationTraversal) {
                    return null;
                }
                metrics.traversal += 1;
                const child = children.item(index);
                if (child === null) {
                    continue;
                }
                const nested = walk(child);
                if (nested !== null) {
                    return nested;
                }
                const found = visit(child);
                if (found !== null) {
                    return found;
                }
            }
            return null;
        };
        const site = walk(root);
        // R1 directive §6.4: a walk that ran out of allowance is a resource condition. Reporting it as "the projection
        // exposes no addressable caret" would tell the host its projection is malformed when the real answer is that
        // the bounded search stopped early.
        return { site, exhausted: metrics.traversal > this.allowances.maxNavigationTraversal };
    }

    // ------------------------------------------------------------------ shared reporting

    /** A typed refusal. Nothing was changed and nothing was relocated. */
    private refuse(code: PlaygroundCode, reason: string, metrics: NavigationMetrics, limit: number | null,
        counted: number | null): NavigationOutcome {
        return {
            ok: false,
            status: NAVIGATION_STATUS.refused,
            destination: null,
            metrics,
            code,
            reason,
            limit,
            counted,
            preferredX: null,
            preferredEstablished: false,
        };
    }

    /** The caret did not move. The selection stays exactly as it was, and the result is not an error. */
    private noChange(reason: string, metrics: NavigationMetrics): NavigationOutcome {
        return {
            ok: true,
            status: NAVIGATION_STATUS.noChange,
            destination: null,
            metrics,
            code: null,
            reason,
            limit: null,
            counted: null,
            preferredX: this.preferred === null ? null : this.preferred.x,
            preferredEstablished: false,
        };
    }

    /** The caret moved to a destination the bridge proved. */
    private moved(destination: DocumentPosition, metrics: NavigationMetrics): NavigationOutcome {
        return {
            ok: true,
            status: NAVIGATION_STATUS.moved,
            destination,
            metrics,
            code: null,
            reason: '',
            limit: null,
            counted: null,
            preferredX: this.preferred === null ? null : this.preferred.x,
            preferredEstablished: false,
        };
    }

    /** A navigation allowance was exhausted. The gate that was hit is named, and so is the count that hit it. */
    private exhausted(key: NavigationLimitKey, metrics: NavigationMetrics,
        countedFor: number | null = null): NavigationOutcome {
        const counted = countedFor !== null
            ? countedFor
            // R1-FINAL (F-P42a-04): `geometryQueries` now holds only the measurements that were performed, so this is
            // the honest figure the gate was closed by. It used to name the declined charge as well, which reported a
            // query the host was never asked for. The other gates charge before performing too, so their counters
            // already named performed work.
            : key === 'maxNavigationGeometryQueries'
            ? metrics.geometryQueries
            : key === 'maxNavigationCandidates'
            ? metrics.candidates
            : key === 'maxNavigationTextChars'
                ? metrics.textCharsInspected
                : key === 'maxNavigationLineGroupComparisons'
                    ? metrics.lineGroupComparisons
                    : metrics.traversal;
        return {
            ...this.refuse('navigationBudgetExceeded', 'the navigation allowance ' + key + ' was exhausted', metrics,
                this.allowances[key], counted),
        };
    }

    /** The canonical position a bridge coordinate expresses, in the engine's own shape. */
    private positionOf(coordinate: BridgeCoordinate): DocumentPosition {
        return {
            container: coordinate.container,
            offset: coordinate.logicalOffset,
            affinity: coordinate.affinity,
        };
    }

    /**
     * The canonical caret a DOM coordinate names, with both affinities tried.
     *
     * The order carries the presentation intent - `upstream` at a line end, `downstream` at a line start, `downstream`
     * for a forward word move - and the other is tried only because the first may be refused for a reason that has
     * nothing to do with ambiguity. Neither attempt relocates a coordinate: the bridge either accepts the one it was
     * given or refuses it (directive §2.1: "Do not fabricate, clamp or silently normalize invalid canonical coordinates").
     */
    private positionFromDom(site: { node: Node; offset: number }, affinityFirst: string,
        metrics: NavigationMetrics): { coordinate: BridgeCoordinate | null; exhausted: boolean } {
        const other = affinityFirst === AFFINITY.upstream ? AFFINITY.downstream : AFFINITY.upstream;
        for (const affinity of [affinityFirst, other]) {
            const converted = this.caretAtDom(site.node, site.offset, affinity, metrics);
            if (converted.exhausted) {
                return converted;
            }
            if (converted.coordinate !== null) {
                return converted;
            }
        }
        return { coordinate: null, exhausted: false };
    }

    /**
     * One bridge conversion of one DOM coordinate at one affinity.
     *
     * The candidate allowance is charged before the conversion is issued, so an exhausted search never performs one
     * more conversion and only then reports that it ran out (R1 directive §6.2).
     */
    private caretAtDom(node: Node, offset: number, affinity: string,
        metrics: NavigationMetrics): { coordinate: BridgeCoordinate | null; exhausted: boolean } {
        if (metrics.candidates >= this.allowances.maxNavigationCandidates) {
            return { coordinate: null, exhausted: true };
        }
        metrics.candidates += 1;
        const converted = this.context.mapDomPosition(node, offset, affinity);
        metrics.bridgeConversions += 1;
        return { coordinate: converted.ok ? converted : null, exhausted: false };
    }

    /**
     * The horizontal position a vertical move should aim at.
     *
     * Carried forward while a vertical sequence is in force and while the generations and the root's own horizontal
     * box still match the ones it was taken against; otherwise re-established from the caret the user is looking at
     * now. A viewport resize changes the root's box, which is the signal that retakes it (directive §6.2, §11).
     */
    private preferredXFor(caretBox: CaretBox | null, origin: { left: number; width: number }): {
        x: number;
        established: boolean;
    } | null {
        const snapshotGeneration = this.context.snapshotGeneration();
        const projectionGeneration = this.context.projectionGeneration();
        const stored = this.preferred;
        if (stored !== null
            && this.verticalSequenceActive
            && stored.snapshotGeneration === snapshotGeneration
            && stored.projectionGeneration === projectionGeneration
            && Math.abs(stored.rootLeft - origin.left) <= GEOMETRY_TOLERANCE
            && Math.abs(stored.rootWidth - origin.width) <= GEOMETRY_TOLERANCE) {
            return { x: stored.x, established: false };
        }
        if (caretBox === null) {
            return null;
        }
        this.preferred = {
            x: caretBox.left - origin.left,
            snapshotGeneration,
            projectionGeneration,
            rootLeft: origin.left,
            rootWidth: origin.width,
        };
        return { x: this.preferred.x, established: true };
    }
}

/** One projected run's text and the span it occupies in the inspected text model. */
interface NavigationRun {
    node: Text;
    start: number;
    end: number;
}

/** One block child boundary and the inspected-text offset it names. */
interface NavigationBoundary {
    childIndex: number;
    at: number;
}

/** One word segment the segmentation produced, in inspected-text coordinates. */
interface NavigationSegment {
    start: number;
    end: number;
    text: string;
}

/** The inspected text model of one projected flow block. */
interface NavigationTextModel {
    text: string;
    runs: NavigationRun[];
    boundaries: NavigationBoundary[];
}





