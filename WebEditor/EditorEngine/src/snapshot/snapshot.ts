// WE-M1.2: snapshot ownership.
//
// A snapshot owns an independent canonical model. It is not a view of a caller's model, so nothing a
// caller keeps can reach the snapshot's content, and nothing the snapshot hands out can reach back
// into its own state. Construction is a strict pipeline, and no partially built snapshot escapes it:
//
//   bounded shape gate -> independent structural copy -> full validation of the copy -> derived
//   indexes -> publication through a read-only query surface.
//
// Indexes are private, bound to this snapshot's opaque identity, and rebuilt for every snapshot. An
// older snapshot stays valid with its own indexes; a foreign index is refused.
import { DocumentModel } from '../model/kinds';
import { Finding, DiagnosticSink, SEVERITY_ERROR } from '../validation/diagnostics';
import { ModelLimits, ModelLimitOverrides, WireLimits, WireLimitOverrides, modelLimitsOf, wireLimitsOf, rejectInvalidModelSettings, rejectInvalidWireSettings, MAX_DIAGNOSTICS_CEILING } from '../validation/limits';
import { serializeDocument as writeCanonical } from '../serialization/writer';
import { checkModelShape, ShapeFaultSink, SHAPE_CYCLE_CODE, SHAPE_LIMIT_CODE } from '../validation/model-shape';
import { copyCanonicalModel, CopyOutcome } from './ownership';
import { walkStructure, WalkOutcome } from '../traversal/walker';
import { resolveAddress, AddressOutcome, AddressList, parentAddressOf, ancestorAddressesOf, childAddressesOf, siblingAddressesOf } from '../traversal/address';
import { TraversalNode, TraversalResult, WalkOptions, StructuralAddress, frozenAddress } from '../traversal/types';
import { LOOKUP_STATUS, LookupResult, AncestorResult, RegistryResult, RegistryEntry, ContentIndexHandle, RegistryIndexHandle } from '../identity/types';
import { buildContentIndex, ContentIndexOutcome } from '../identity/content-index';
import { buildRegistryIndex, RegistryIndexOutcome } from '../identity/registry-index';
import { ReferenceEdge, ReferenceResult } from '../references/types';
import { collectReferenceEdges, ReferenceIndexOutcome } from '../references/reference-index';
import { resolveReferenceEdges, ReferenceOutcome } from '../references/resolver';
import { SnapshotOptions, SnapshotLimitSummary } from './types';
import { validateDocument } from '../validation/validator';

const DEFAULT_SNAPSHOT_DIAGNOSTICS = 64;

/** Opaque, unique, per-process snapshot identity. It is never derived from a revision. */
let snapshotSequence = 0;

function nextSnapshotToken(): string {
    snapshotSequence += 1;

    return 'snapshot:' + snapshotSequence.toString(36) + ':' + Math.random().toString(36).substring(2, 10);
}

export interface SnapshotResult {
    ok: boolean;
    snapshot: Snapshot | null;
    diagnostics: Finding[];
    truncated: boolean;
}

export class Snapshot {
    #model: DocumentModel;
    #nodes: TraversalNode[];
    #values: unknown[];
    #content: Map<string, StructuralAddress>;
    #registry: Map<string, Map<string, RegistryEntry>>;
    #edges: ReferenceEdge[];
    #token: string;
    #revision: number;
    #limits: ModelLimits;
    #wire: WireLimits;
    #depthBound: number;
    #maxDiagnostics: number;

    constructor(model: DocumentModel, nodes: TraversalNode[], values: unknown[], content: Map<string, StructuralAddress>, registry: Map<string, Map<string, RegistryEntry>>, edges: ReferenceEdge[], token: string, revision: number, limits: ModelLimits, wire: WireLimits, depthBound: number, maxDiagnostics: number) {
        this.#model = model;
        this.#nodes = nodes;
        this.#values = values;
        this.#content = content;
        this.#registry = registry;
        this.#edges = edges;
        this.#token = token;
        this.#revision = revision;
        this.#limits = limits;
        this.#wire = wire;
        this.#depthBound = depthBound;
        this.#maxDiagnostics = maxDiagnostics;
    }

    /** The opaque identity of this snapshot. Two snapshots with the same revision differ here. */
    get identity(): string {
        return this.#token;
    }

    get revision(): number {
        return this.#revision;
    }

    get limits(): SnapshotLimitSummary {
        return {
            maxNodes: this.#limits.maxNodes,
            maxDiagnostics: this.#maxDiagnostics,
            depthBound: this.#depthBound,
        };
    }

    /**
     * Canonical serialization of the owned model. Indexing is derived state and never reaches this
     * output, so a snapshot reads back exactly the content it owns.
     */
    canonicalText(): { ok: boolean; text: string; diagnostics: Finding[]; truncated: boolean } {
        const result = writeCanonical(this.#model, this.#limits, this.#wire);

        return { ok: result.ok, text: result.text, diagnostics: result.diagnostics, truncated: result.truncated };
    }

    /**
     * A handle to this snapshot's content index. The handle carries this snapshot's identity and
     * exposes a lookup closure, never the map, so handing it to another snapshot is detectable.
     */
    contentIndexHandle(): ContentIndexHandle {
        const index = this.#content;

        return {
            token: this.#token,
            size: index.size,
            lookup: (id: string) => {
                const address = index.get(id);

                return address === undefined ? null : address;
            },
        };
    }

    registryIndexHandle(): RegistryIndexHandle {
        const registry = this.#registry;

        return {
            token: this.#token,
            namespaces: Array.from(registry.keys()),
            lookup: (namespace: string, key: string) => {
                const bucket = registry.get(namespace);
                const entry = bucket === undefined ? undefined : bucket.get(key);

                return entry === undefined ? null : entry;
            },
            keys: (namespace: string) => {
                const bucket = registry.get(namespace);

                return bucket === undefined ? [] : Array.from(bucket.keys());
            },
        };
    }

    walk(options: WalkOptions | null): TraversalResult {
        const requested = options === null ? null : options.maxNodes;
        const maxNodes = requested === null || requested <= 0 ? this.#limits.maxNodes : Math.min(requested, this.#limits.maxNodes);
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

        const outcome = walkStructure(this.#model, maxNodes);

        if (outcome.overBudget) {
            sink.add(SHAPE_LIMIT_CODE, SEVERITY_ERROR, 'the document holds more structures than the configured allowance permits; traversal stopped rather than continuing without bound.', null);
        }

        if (outcome.cycles > 0) {
            sink.add(SHAPE_CYCLE_CODE, SEVERITY_ERROR, 'a structure contains itself; the snapshot refuses to traverse a cyclic object graph.', null);
        }

        return {
            ok: !outcome.overBudget && outcome.cycles === 0,
            nodes: outcome.nodes,
            diagnostics: collected,
            truncated,
        };
    }

    /**
     * Look an authored content id up. A foreign handle is refused with its own status rather than
     * answered with this snapshot's data.
     */
    findById(id: string, foreign: ContentIndexHandle | null): LookupResult {
        if (foreign !== null && foreign.token !== this.#token) {
            return { status: LOOKUP_STATUS.mismatch, node: null, address: null };
        }

        if (id.length === 0) {
            return { status: LOOKUP_STATUS.invalid, node: null, address: null };
        }

        const address = this.#content.get(id);

        if (address === undefined) {
            return { status: LOOKUP_STATUS.notFound, node: null, address: null };
        }

        const resolved = resolveAddress(this.#model, address, this.#depthBound);

        if (resolved.status !== 'found') {
            return { status: LOOKUP_STATUS.invalid, node: null, address: null };
        }

        return { status: LOOKUP_STATUS.found, node: resolved.node, address };
    }

    resolveAddressQuery(address: StructuralAddress, foreign: ContentIndexHandle | null): LookupResult {
        if (foreign !== null && foreign.token !== this.#token) {
            return { status: LOOKUP_STATUS.mismatch, node: null, address: null };
        }

        const outcome = resolveAddress(this.#model, address, this.#depthBound);

        if (outcome.status !== 'found') {
            return { status: outcome.status === 'found' ? LOOKUP_STATUS.invalid : outcome.status, node: null, address: null };
        }

        return { status: LOOKUP_STATUS.found, node: outcome.node, address: frozenAddress(address) };
    }

    getParent(address: StructuralAddress): LookupResult {
        if (address.length === 0) {
            return { status: LOOKUP_STATUS.notFound, node: null, address: null };
        }

        return this.resolveAddressQuery(parentAddressOf(address), null);
    }

    getAncestors(address: StructuralAddress): AncestorResult {
        const outcome = resolveAddress(this.#model, address, this.#depthBound);

        if (outcome.status !== 'found') {
            return { status: outcome.status, ancestors: [] };
        }

        return { status: LOOKUP_STATUS.found, ancestors: ancestorAddressesOf(address) };
    }

    childrenOf(address: StructuralAddress): AddressList {
        return childAddressesOf(this.#model, address, this.#depthBound);
    }

    siblingsOf(address: StructuralAddress): AddressList {
        return siblingAddressesOf(this.#model, address, this.#depthBound);
    }

    findRegistryEntry(namespace: string, key: string, foreign: RegistryIndexHandle | null): RegistryResult {
        if (foreign !== null && foreign.token !== this.#token) {
            return { status: LOOKUP_STATUS.mismatch, entry: null };
        }

        if (namespace.length === 0 || key.length === 0) {
            return { status: LOOKUP_STATUS.invalid, entry: null };
        }

        const bucket = this.#registry.get(namespace);
        const entry = bucket === undefined ? undefined : bucket.get(key);

        if (entry === undefined) {
            return { status: LOOKUP_STATUS.notFound, entry: null };
        }

        return { status: LOOKUP_STATUS.found, entry };
    }

    /** Resolve every reference edge this snapshot holds, against this snapshot's registries only. */
    resolveReferences(): ReferenceResult {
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

        const outcome = resolveReferenceEdges(this.#edges, this.#registry, sink);

        return {
            ok: outcome.unresolved === 0 && outcome.mismatched === 0,
            resolutions: outcome.resolutions,
            unresolved: outcome.unresolved,
            mismatched: outcome.mismatched,
            diagnostics: collected,
            truncated,
        };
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

    structuralNodeCount(): number {
        return this.#nodes.length;
    }
}

export function createSnapshot(model: DocumentModel, options: SnapshotOptions | null): SnapshotResult {
    const modelOverrides: ModelLimitOverrides | null = options === null ? null : options.limits;
    const wireOverrides: WireLimitOverrides | null = options === null ? null : options.wire;
    const limits = modelLimitsOf(modelOverrides);
    const wire = wireLimitsOf(wireOverrides);
    const requestedDiagnostics = options === null || options.maxDiagnostics <= 0 ? DEFAULT_SNAPSHOT_DIAGNOSTICS : options.maxDiagnostics;
    const maxDiagnostics = Math.min(Math.trunc(requestedDiagnostics), MAX_DIAGNOSTICS_CEILING);
    const revision = options === null || options.revision === null ? 1 : options.revision;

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

    // Invalid configuration is kept distinct from invalid document content.
    const settingsFaults = rejectInvalidModelSettings(modelOverrides, limits).concat(rejectInvalidWireSettings(wireOverrides, wire));

    if (settingsFaults.length > 0) {
        return { ok: false, snapshot: null, diagnostics: settingsFaults.slice(0, maxDiagnostics), truncated: settingsFaults.length > maxDiagnostics };
    }

    const shapeSink: ShapeFaultSink = {
        add: (code: string, severity: string, message: string, path: string | null) => sink.add(code, severity, message, path),
    };

    if (!checkModelShape(model, shapeSink, limits)) {
        return { ok: false, snapshot: null, diagnostics, truncated };
    }

    const copy = copyCanonicalModel(model, limits);

    if (copy.model === null) {
        if (copy.cycles > 0) {
            sink.add(SHAPE_CYCLE_CODE, SEVERITY_ERROR, 'the supplied model contains itself; the snapshot refuses to copy a cyclic object graph.', null);
        }

        return { ok: false, snapshot: null, diagnostics, truncated };
    }

    // The owned representation is fully validated before publication, so a snapshot can never carry
    // content the rest of the engine would refuse.
    const validation = validateDocument(copy.model, limits, maxDiagnostics);

    for (const finding of validation.diagnostics) {
        sink.add(finding.code, finding.severity, finding.message, finding.path);
    }

    if (!validation.valid || validation.truncated) {
        return { ok: false, snapshot: null, diagnostics, truncated: truncated || validation.truncated };
    }

    const walk = walkStructure(copy.model, limits.maxNodes);

    if (walk.overBudget) {
        sink.add(SHAPE_LIMIT_CODE, SEVERITY_ERROR, 'the document holds more structures than the configured allowance permits; no partial snapshot is published.', null);
    }

    if (walk.cycles > 0) {
        sink.add(SHAPE_CYCLE_CODE, SEVERITY_ERROR, 'a structure contains itself; no partial snapshot is published.', null);
    }

    if (walk.overBudget || walk.cycles > 0) {
        return { ok: false, snapshot: null, diagnostics, truncated };
    }

    const content = buildContentIndex(walk.nodes, limits.maxNodes, sink);
    const registry = buildRegistryIndex(copy.model, limits.maxNodes, sink);
    const references = collectReferenceEdges(walk.nodes, walk.values, copy.model, limits.maxNodes, sink);

    if (content.overBudget || content.duplicates > 0 || registry.overBudget || references.overBudget) {
        return { ok: false, snapshot: null, diagnostics, truncated };
    }

    const token = nextSnapshotToken();
    const depthBound = (limits.maxBlockDepth + limits.maxListDepth + limits.maxTableDepth) * 4 + 16;

    return {
        ok: true,
        snapshot: new Snapshot(copy.model, walk.nodes, walk.values, content.index, registry.index, references.edges, token, revision, limits, wire, depthBound, maxDiagnostics),
        diagnostics,
        truncated,
    };
}
