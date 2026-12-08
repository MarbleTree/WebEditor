// WE-M1.4.5: the transaction-local working view.
//
// A multi-command transaction mutates one private canonical model (AD-09, section 4 of the directive). The
// mutation primitives resolve coordinates through snapshot-qualified facilities, so after the first command
// changes the model they must resolve against the *current* state, not the origin snapshot they were handed
// before. This module builds that current state's resolution surface over the private model.
//
// It is deliberately not a snapshot:
//
//   - it never passes `isOwnedSnapshot`, so it cannot be published, mapped or handed to a caller;
//   - it runs no canonical validation, because the transaction validates once at the end (section 11);
//   - it offers only the six members of SnapshotSurface, so it cannot serialize a document or expose a
//     registry index.
//
// The indexes it derives are built by the same accepted builders the snapshot layer uses, bounded by the
// working-copy allowance. They are rebuilt wholesale whenever the model changes: a text command can rewrite
// one run, a structural command can retire a container and shift every sibling address after it, and an
// incremental patch of four indexes would be more state and more failure modes than a bounded rebuild. The
// cost is O(structural nodes + inline occurrences) per rebuild, so a transaction of k commands costs
// O(k x document) for resolution. That cost is documented and measured, not hidden.
import { DocumentModel } from '../model/kinds';
import { Finding, DiagnosticSink, SEVERITY_ERROR } from '../validation/diagnostics';
import { ModelLimits, rejectInvalidWalkOptions, MODEL_NODE_CEILING } from '../validation/limits';
import { walkStructure } from '../traversal/walker';
import { resolveAddress } from '../traversal/address';
import { SHAPE_LIMIT_CODE, SHAPE_CYCLE_CODE, countShapeNodes } from '../validation/model-shape';
import { countingLimitsOf } from './structuralMutation';
import { SnapshotAddress, StructuralPath, WalkOptions, TraversalResult, isSnapshotAddress, frozenSnapshotAddress } from '../traversal/types';
import { LOOKUP_STATUS, LookupResult, ContentIndexHandle } from '../identity/types';
import { buildContentIndex } from '../identity/content-index';
import { ReferenceEdge } from '../references/types';
import { collectReferenceEdges } from '../references/reference-index';
import { SnapshotLimitSummary, InlineContentOutcome } from '../snapshot/types';
import { SnapshotSurface } from '../snapshot/surface';
import { inlineContentOf } from '../snapshot/inline-read';

/**
 * Opaque, unique, per-process identity for a working view. It lives in its own `working:` namespace, so a
 * working-view address can never be mistaken for a snapshot address in either direction: a snapshot refuses
 * it as a mismatch and a view refuses a snapshot address as a mismatch.
 */
let workingSequence = 0;

function nextWorkingToken(): string {
    workingSequence += 1;

    return 'working:' + workingSequence.toString(36) + ':' + Math.random().toString(36).substring(2, 10);
}

export interface WorkingViewOutcome {
    ok: boolean;
    /** The current state's resolution surface, or null when the model no longer fits the allowance. */
    view: WorkingView | null;
    /** True when the structural walk or the canonical shape gate stopped because the model exceeds the working-copy allowance. */
    overBudget: boolean;
    /** The structural nodes the walk visited, used for the intermediate-materialization bound. */
    nodes: number;
    /** WE-M1.4.5-R1 (F04): the canonical model nodes the shape gate charged for this state. */
    modelNodes: number;
    /** WE-M1.4.5-R1 (F04): the preserved payload nodes the shape gate charged for this state. */
    payloadNodes: number;
    /**
     * WE-M1.4.6 (CP0-A): true when either counter stopped before the model was fully counted, so the two figures
     * above are lower bounds. A refusal whose count is incomplete is a refusal of a model at least that large, not
     * of one that merely equals it.
     */
    countIncomplete: boolean;
    diagnostics: Finding[];
}

export interface WorkingView extends SnapshotSurface {
    /** The structural nodes the view's own walk visited. Not part of SnapshotSurface. */
    structuralNodeCount(): number;
}

class WorkingViewImpl {
    readonly identity: string;
    readonly limits: SnapshotLimitSummary;

    #model: DocumentModel;
    #nodes: number;
    #content: { get(id: string): SnapshotAddress | undefined };
    #edges: ReferenceEdge[];
    #depthBound: number;
    #maxNodes: number;
    #maxDiagnostics: number;

    constructor(
        token: string,
        model: DocumentModel,
        nodes: number,
        content: { get(id: string): SnapshotAddress | undefined },
        edges: ReferenceEdge[],
        depthBound: number,
        maxNodes: number,
        maxDiagnostics: number,
    ) {
        this.identity = token;
        this.limits = Object.freeze({ maxNodes, maxDiagnostics, depthBound }) as unknown as SnapshotLimitSummary;
        this.#model = model;
        this.#nodes = nodes;
        this.#content = content;
        this.#edges = edges;
        this.#depthBound = depthBound;
        this.#maxNodes = maxNodes;
        this.#maxDiagnostics = maxDiagnostics;
    }

    structuralNodeCount(): number {
        return this.#nodes;
    }

    walk(options: WalkOptions | null): TraversalResult {
        const optionFaults = rejectInvalidWalkOptions(options);

        if (optionFaults.length > 0) {
            const kept = optionFaults.length > this.#maxDiagnostics ? optionFaults.slice(0, this.#maxDiagnostics) : optionFaults;

            return { ok: false, nodes: [], diagnostics: kept, truncated: optionFaults.length > kept.length };
        }

        const requested = options === null || options === undefined ? null : (options as WalkOptions).maxNodes;
        const maxNodes = requested === null || requested === undefined
            ? this.#maxNodes
            : (requested < this.#maxNodes ? requested : this.#maxNodes);
        const collected: Finding[] = [];
        let truncated = false;
        const sink: DiagnosticSink = {
            add: (code: string, severity: string, message: string, path: string | null) => {
                if (collected.length >= this.#maxDiagnostics) {
                    truncated = true;

                    return;
                }

                collected.push({ code, severity, message, path });
            },
        };
        const outcome = walkStructure(this.#model, maxNodes, this.identity);

        if (outcome.overBudget) {
            sink.add(SHAPE_LIMIT_CODE, SEVERITY_ERROR, 'the working document holds more structures than the configured allowance permits; the walk stopped rather than continuing without bound.', null);
        }

        if (outcome.cycles > 0) {
            sink.add(SHAPE_CYCLE_CODE, SEVERITY_ERROR, 'a structure contains itself; the working view refuses to traverse a cyclic object graph.', null);
        }

        return {
            ok: !outcome.overBudget && outcome.cycles === 0,
            nodes: outcome.nodes,
            diagnostics: collected,
            truncated,
        };
    }

    findById(id: string, foreign: ContentIndexHandle | null): LookupResult {
        if (foreign !== null && foreign.token !== this.identity) {
            return { status: LOOKUP_STATUS.mismatch, node: null, address: null };
        }

        if (id.length === 0) {
            return { status: LOOKUP_STATUS.invalid, node: null, address: null };
        }

        const address = this.#content.get(id);

        if (address === undefined) {
            return { status: LOOKUP_STATUS.notFound, node: null, address: null };
        }

        const resolved = resolveAddress(this.#model, this.identity, address.path, this.#depthBound);

        if (resolved.status !== 'found') {
            return { status: LOOKUP_STATUS.invalid, node: null, address: null };
        }

        return { status: LOOKUP_STATUS.found, node: resolved.node, address };
    }

    inlineContentOf(address: SnapshotAddress): InlineContentOutcome {
        if (!isSnapshotAddress(address) || (address as unknown as SnapshotAddress).snapshotId !== this.identity) {
            return { status: LOOKUP_STATUS.mismatch, kind: '', blockType: '', blockKind: '', occurrences: [] };
        }

        return inlineContentOf(this.#model, this.identity, (address as unknown as SnapshotAddress).path, this.#depthBound);
    }

    referenceEdges(): ReferenceEdge[] {
        const copies: ReferenceEdge[] = [];

        for (const edge of this.#edges) {
            copies.push(Object.freeze({
                sourceKind: edge.sourceKind,
                address: edge.address,
                role: edge.role,
                namespace: edge.namespace,
                key: edge.key,
                expectKind: edge.expectKind,
            }) as unknown as ReferenceEdge);
        }

        return copies;
    }
}

/**
 * Build the current state's resolution surface over the private working model.
 *
 * Two different bounds are charged against the working-copy allowance, and WE-M1.4.5-R1 (F04) is the reason
 * both are stated rather than one:
 *
 *   - the structural walk bounds the *resolution indexes* this function materializes;
 *   - the accepted canonical shape gate bounds the *complete model*, which additionally charges the document's
 *     `meta`, `settings` and `styles` records, paragraph format and block-layout records, nested mark-value
 *     records and registry entries, and separately charges preserved payload nodes.
 *
 * A model can pass the first bound and fail the second, which is how a nested formatting or mark-value growth
 * could otherwise hide in an intermediate state a later command might shrink away. The final canonical validation
 * stays a mandatory backstop for the published result; this pass is a preflight on states a later command must
 * resolve against, so it runs the gate's counting traversal through a silent sink and performs no semantic checks,
 * because the mutation primitives already enforce semantic safety at each mutation.
 *
 * WE-M1.4.6 (CP0-A): `countingCeiling` is the boundary the tally is taken under. It defaults to the contract's
 * node ceiling and is raised to at least one node past `maxNodes`, so the comparison below can never be made at
 * the boundary a capped count produces. With the default ceiling the internal counting boundary can therefore reach
 * MODEL_NODE_CEILING + 1; that is the counting domain's overflow probe, not a wider resource allowance. The public
 * model allowance stays `maxNodes`, which is what the refusal below is charged against, and a caller can lower the
 * boundary only for measurement - it cannot raise the allowance.
 */
export function createWorkingView(model: DocumentModel, maxNodes: number, modelLimits: ModelLimits, maxDiagnostics: number, countingCeiling: number = MODEL_NODE_CEILING): WorkingViewOutcome {
    const token = nextWorkingToken();
    const diagnostics: Finding[] = [];
    let truncated = false;
    const sink: DiagnosticSink = {
        add: (code: string, severity: string, message: string, path: string | null) => {
            if (diagnostics.length >= maxDiagnostics) {
                truncated = true;

                return;
            }

            diagnostics.push({ code, severity, message, path });
        },
    };

    const walked = walkStructure(model, maxNodes, token);

    if (walked.overBudget) {
        sink.add(SHAPE_LIMIT_CODE, SEVERITY_ERROR, 'the working document holds more structures than the working-copy allowance permits, so the transaction refuses before executing another command against it.', null);

        return { ok: false, view: null, overBudget: true, nodes: walked.nodes.length, modelNodes: 0, payloadNodes: 0, countIncomplete: false, diagnostics };
    }

    if (walked.cycles > 0) {
        sink.add(SHAPE_CYCLE_CODE, SEVERITY_ERROR, 'the working document contains itself, so the transaction refuses rather than resolve coordinates against a cyclic object graph.', null);

        return { ok: false, view: null, overBudget: false, nodes: walked.nodes.length, modelNodes: 0, payloadNodes: 0, countIncomplete: false, diagnostics };
    }

    // WE-M1.4.5-R1 (F04): the complete canonical count of the intermediate state, charged against the working-copy
    // allowance before any index is built. The node allowance is raised for the count itself (the accepted prediction
    // pattern) so an over-run reports its true size instead of a capped figure. The structural walk above bounds only
    // the structural occurrences it visited: canonical model nodes and preserved payload nodes are separate counting
    // domains, so nothing the walk proved makes the complete model small enough to count, and the count needs its own
    // boundary.
    //
    // WE-M1.4.6 (CP0-A): raising the count to the contract's ceiling is not enough on its own. The working-copy
    // allowance inherits the origin snapshot's node allowance, and the approved range for that allowance reaches
    // MODEL_NODE_CEILING, so an allowance can equal the boundary the tally is taken under. A counter that stops at
    // its allowance reports the same figure for a model that exactly fits it and for one that overflows it, and a
    // greater-than comparison against that allowance then accepts an oversized intermediate state a later command
    // could shrink away. So the boundary is lifted one node past the allowance as well, which makes the comparison
    // exact, and the gate's own truncation flags are checked as well, so a count that stopped early is refused even
    // by a caller that pins the boundary at the allowance.
    const countingBoundary = countingCeiling > maxNodes ? countingCeiling : maxNodes + 1;
    const tally = countShapeNodes(model, 'Document', countingLimitsOf(modelLimits, countingBoundary));
    const countIncomplete = tally.modelCountIncomplete || tally.payloadCountIncomplete;

    if (countIncomplete || tally.modelNodes > maxNodes || tally.payloadNodes > maxNodes) {
        sink.add(SHAPE_LIMIT_CODE, SEVERITY_ERROR, 'the working document holds more canonical model nodes than the working-copy allowance permits, so the transaction refuses before executing another command against an oversized intermediate state: ' + tally.modelNodes + ' canonical model nodes and ' + tally.payloadNodes + ' preserved payload nodes against an allowance of ' + maxNodes + ', where the structural walk alone visited only ' + walked.nodes.length + ' structures.' + (countIncomplete ? ' The count stopped at its own boundary, so the figure above is a lower bound and the model is larger still.' : ''), null);

        return { ok: false, view: null, overBudget: true, nodes: walked.nodes.length, modelNodes: tally.modelNodes, payloadNodes: tally.payloadNodes, countIncomplete, diagnostics };
    }

    // WE-M1.4.5-R1 (F04): an intermediate text run longer than the inherited run allowance is a semantic violation
    // the final validation would catch only if the run is still oversized at publication. A UTF-16 length at or under
    // the allowance cannot hold more code points than the allowance, so the exact count is taken only for a run that
    // already fails that cheaper bound.
    const runAllowance = modelLimits.maxTextRunCodePoints;

    for (let index = 0; index < walked.values.length; index += 1) {
        if (walked.nodes[index].kind !== 'inline') {
            continue;
        }

        const item = walked.values[index] as { text?: unknown } | null;
        const text = item === null || item === undefined ? null : item.text;

        if (typeof text !== 'string' || text.length <= runAllowance) {
            continue;
        }

        let codePoints = 0;

        for (let cursor = 0; cursor < text.length; cursor += 1) {
            codePoints += 1;

            const lead = text.charCodeAt(cursor);

            if (lead >= 0xd800 && lead <= 0xdbff && cursor + 1 < text.length) {
                const trail = text.charCodeAt(cursor + 1);

                if (trail >= 0xdc00 && trail <= 0xdfff) {
                    cursor += 1;
                }
            }
        }

        if (codePoints > runAllowance) {
            sink.add(SHAPE_LIMIT_CODE, SEVERITY_ERROR, 'the working document holds a text run longer than the inherited run allowance permits, so the transaction refuses rather than let a later command conceal an intermediate semantic violation: ' + codePoints + ' code points against an allowance of ' + runAllowance + '.', null);

            return { ok: false, view: null, overBudget: false, nodes: walked.nodes.length, modelNodes: tally.modelNodes, payloadNodes: tally.payloadNodes, countIncomplete, diagnostics };
        }
    }

    const content = buildContentIndex(walked.nodes, maxNodes, sink);
    const references = collectReferenceEdges(walked.nodes, walked.values, model, token, maxNodes, sink);

    if (content.overBudget || content.duplicates > 0 || references.overBudget) {
        return { ok: false, view: null, overBudget: content.overBudget || references.overBudget, nodes: walked.nodes.length, modelNodes: tally.modelNodes, payloadNodes: tally.payloadNodes, countIncomplete, diagnostics };
    }

    const depthBound = (modelLimits.maxBlockDepth + modelLimits.maxListDepth + modelLimits.maxTableDepth) * 4 + 16;

    return {
        ok: true,
        view: new WorkingViewImpl(token, model, walked.nodes.length, content.index, references.edges, depthBound, maxNodes, maxDiagnostics),
        overBudget: false,
        nodes: walked.nodes.length,
        modelNodes: tally.modelNodes,
        payloadNodes: tally.payloadNodes,
        countIncomplete: false,
        diagnostics: [],
    };
}
