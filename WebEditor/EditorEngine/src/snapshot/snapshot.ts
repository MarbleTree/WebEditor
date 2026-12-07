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
import { ModelLimits, ModelLimitOverrides, WireLimits, WireLimitOverrides, modelLimitsOf, wireLimitsOf, rejectInvalidModelSettings, rejectInvalidWireSettings, rejectInvalidSnapshotSettings, rejectInvalidWalkOptions, rejectInvalidAllowanceRecord, SNAPSHOT_OPTION_KEYS, MODEL_LIMIT_KEYS, WIRE_LIMIT_KEYS, MAX_DIAGNOSTICS_CEILING } from '../validation/limits';
import { serializeDocument as writeCanonical } from '../serialization/writer';
import { checkModelShape, ShapeFaultSink, SHAPE_CYCLE_CODE, SHAPE_LIMIT_CODE } from '../validation/model-shape';
import { copyCanonicalModel, CopyOutcome } from './ownership';
import { walkStructure, WalkOutcome } from '../traversal/walker';
import { resolveAddress, AddressOutcome, AddressList, parentAddressOf, ancestorAddressesOf, childAddressesOf, siblingAddressesOf } from '../traversal/address';
import { TraversalNode, TraversalResult, WalkOptions, StructuralPath, SnapshotAddress, frozenSnapshotAddress, isSnapshotAddress } from '../traversal/types';
import { LOOKUP_STATUS, LookupResult, AncestorResult, RegistryResult, RegistryEntry, ContentIndexHandle, RegistryIndexHandle } from '../identity/types';
import { buildContentIndex, ContentIndexOutcome } from '../identity/content-index';
import { buildRegistryIndex, RegistryIndexOutcome } from '../identity/registry-index';
import { ReferenceEdge, ReferenceResult } from '../references/types';
import { collectReferenceEdges, ReferenceIndexOutcome } from '../references/reference-index';
import { resolveReferenceEdges, ReferenceOutcome } from '../references/resolver';
import { SnapshotOptions, SnapshotLimitSummary, EffectiveSnapshotConstraints, InlineContentOutcome } from './types';
import { SnapshotSurface } from './surface';
import { inlineContentOf } from './inline-read';
import { validateDocument } from '../validation/validator';

const DEFAULT_SNAPSHOT_DIAGNOSTICS = 64;

/** Opaque, unique, per-process snapshot identity. It is never derived from a revision. */
let snapshotSequence = 0;

function nextSnapshotToken(): string {
    snapshotSequence += 1;

    return 'snapshot:' + snapshotSequence.toString(36) + ':' + Math.random().toString(36).substring(2, 10);
}
// WE-M1.2-R1 (CP-01): the construction capability. It is module-private and never leaves the
// module, so no caller can present it - not even one that reaches the constructor through a
// published instance's prototype (`snapshot.constructor`), which is how a JavaScript caller can
// name a class the type system hides. The constructor refuses without the exact token, so the
// validated factory stays the only construction path at runtime as well as at compile time.
const CONSTRUCTION_TOKEN = { sealed: 'snapshot-construction' };

/** A frozen defensive copy of a registry index record, for the public query surface. */
function frozenRegistryEntry(entry: RegistryEntry): RegistryEntry {
    return Object.freeze({
        namespace: entry.namespace,
        key: entry.key,
        kind: entry.kind,
        address: entry.address,
    }) as unknown as RegistryEntry;
}

export interface SnapshotResult {
    ok: boolean;
    snapshot: Snapshot | null;
    diagnostics: Finding[];
    truncated: boolean;
}

// WE-M1.2-R1: the public surface of a snapshot is an interface, and the concrete implementation
// below it is module-private. A consumer cannot name the implementation, so it cannot construct an
// object that skipped the validated pipeline; createSnapshot is the only supported construction
// path. The WeakSet records authenticity at runtime, which is what protects JavaScript callers
// that ignore the type system: a hand-built look-alike is refused by the query surface rather than
// answered with whatever state it happens to carry.
const OWNED_SNAPSHOTS = new WeakSet<object>();

export function isOwnedSnapshot(candidate: unknown): boolean {
    return candidate !== null && typeof candidate === 'object' && OWNED_SNAPSHOTS.has(candidate);
}

/**
 * The read-only query surface every published snapshot offers. The six members declared by SnapshotSurface
 * (identity, limits, walk, findById, inlineContentOf, referenceEdges) are inherited from that interface, so
 * the selection and mutation layers can ask for the narrow surface without losing anything on a published
 * snapshot.
 */
export interface Snapshot extends SnapshotSurface {
    /** The opaque identity of this snapshot. Two snapshots with the same revision differ here. */
    readonly identity: string;
    readonly revision: number;
    readonly limits: SnapshotLimitSummary;
    canonicalText(): { ok: boolean; text: string; diagnostics: Finding[]; truncated: boolean };
    contentIndexHandle(): ContentIndexHandle;
    registryIndexHandle(): RegistryIndexHandle;
    walk(options: WalkOptions | null): TraversalResult;
    findById(id: string, foreign: ContentIndexHandle | null): LookupResult;
    resolveAddressQuery(address: SnapshotAddress, foreign: ContentIndexHandle | null): LookupResult;
    getParent(address: SnapshotAddress): LookupResult;
    getAncestors(address: SnapshotAddress): AncestorResult;
    childrenOf(address: SnapshotAddress): AddressList;
    siblingsOf(address: SnapshotAddress): AddressList;
    findRegistryEntry(namespace: string, key: string, foreign: RegistryIndexHandle | null): RegistryResult;
    resolveReferences(): ReferenceResult;
    referenceEdges(): ReferenceEdge[];
    structuralNodeCount(): number;
    snapshotAddress(path: StructuralPath): SnapshotAddress;
    inlineContentOf(address: SnapshotAddress): InlineContentOutcome;
}

class OwnedSnapshot {
    #model: DocumentModel;
    #nodes: TraversalNode[];
    #values: unknown[];
    #content: Map<string, SnapshotAddress>;
    #registry: Map<string, Map<string, RegistryEntry>>;
    #edges: ReferenceEdge[];
    #token: string;
    #revision: number;
    #limits: ModelLimits;
    #wire: WireLimits;
    #depthBound: number;
    #maxDiagnostics: number;

    constructor(token: unknown, model: DocumentModel, nodes: TraversalNode[], values: unknown[], content: Map<string, SnapshotAddress>, registry: Map<string, Map<string, RegistryEntry>>, edges: ReferenceEdge[], token2: string, revision: number, limits: ModelLimits, wire: WireLimits, depthBound: number, maxDiagnostics: number) {
        if (token !== CONSTRUCTION_TOKEN) {
            throw new Error('a snapshot can only be published by the validated factory');
        }

        this.#model = model;
        this.#nodes = nodes;
        this.#values = values;
        this.#content = content;
        this.#registry = registry;
        this.#edges = edges;
        this.#token = token2;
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
     * WE-M1.4.2-R1 (CP03): the complete effective constraint records this snapshot was built under,
     * as frozen defensive copies. This is deliberately NOT a member of the read-only query surface
     * above: the published summary reports the depth family only as the combined `depthBound`, which
     * is not an invertible representation of the individual allowances, so the transaction layer needs
     * the records themselves to inherit a snapshot's constraints exactly. The method lives inside the
     * implementation class because the records are private state, and the only way to reach it is the
     * ownership-guarded accessor below, so a caller cannot name the implementation, present a look-alike
     * to it, or use it to reach the canonical model the snapshot owns.
     */
    effectiveConstraints(): EffectiveSnapshotConstraints {
        const model = this.#limits;
        const wire = this.#wire;

        return {
            model: Object.freeze({
                maxBlockDepth: model.maxBlockDepth,
                maxListDepth: model.maxListDepth,
                maxTableDepth: model.maxTableDepth,
                maxNodes: model.maxNodes,
                maxTextRunCodePoints: model.maxTextRunCodePoints,
                maxInlineExtensionBytes: model.maxInlineExtensionBytes,
                maxResourceInlineBytes: model.maxResourceInlineBytes,
            }) as unknown as ModelLimits,
            wire: Object.freeze({
                maxEncodedBytes: wire.maxEncodedBytes,
                maxNestingDepth: wire.maxNestingDepth,
                maxDiagnostics: wire.maxDiagnostics,
            }) as unknown as WireLimits,
            maxDiagnostics: this.#maxDiagnostics,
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

                return entry === undefined ? null : frozenRegistryEntry(entry);
            },
            keys: (namespace: string) => {
                const bucket = registry.get(namespace);

                return bucket === undefined ? [] : Array.from(bucket.keys());
            },
        };
    }

    walk(options: WalkOptions | null): TraversalResult {
        // The option record is proved to be a record before its budget is read out of it, so a
        // malformed record cannot drive an allowance read (CP-04).
        const optionFaults = rejectInvalidWalkOptions(options);

        if (optionFaults.length > 0) {
            const kept = optionFaults.length > this.#maxDiagnostics ? optionFaults.slice(0, this.#maxDiagnostics) : optionFaults;

            return { ok: false, nodes: [], diagnostics: kept, truncated: optionFaults.length > kept.length };
        }

        // An omitted budget (absent record, absent property, `null` or `undefined`) inherits the
        // snapshot's own node allowance; a supplied budget is clamped down to it, so a caller can
        // ask for a smaller walk but never for one wider than the snapshot was built to hold.
        const requested = options === null || options === undefined ? null : (options as WalkOptions).maxNodes;
        const maxNodes = requested === null || requested === undefined
            ? this.#limits.maxNodes
            : (requested < this.#limits.maxNodes ? requested : this.#limits.maxNodes);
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

        const outcome = walkStructure(this.#model, maxNodes, this.#token);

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
     * Classify a caller-supplied address before anything is read from this snapshot. A value that is
     * not a qualified address at all is invalid; a qualified address from another snapshot is a
     * mismatch. Nothing here infers ownership from revision numbers, matching content, or path
     * shape, so two snapshots built from identical documents stay distinct.
     */
    addressOwnership(address: SnapshotAddress): string {
        if (!isSnapshotAddress(address)) {
            return 'invalid';
        }

        if ((address as unknown as SnapshotAddress).snapshotId !== this.#token) {
            return LOOKUP_STATUS.mismatch;
        }

        return 'ok';
    }

    /**
     * Qualify a raw structural path with this snapshot. The path is a shape on its own; this is the
     * documented way to give it snapshot-qualified meaning. The caller's array is never mutated.
     */
    snapshotAddress(path: StructuralPath): SnapshotAddress {
        return frozenSnapshotAddress(this.#token, path);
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

        const resolved = resolveAddress(this.#model, this.#token, address.path, this.#depthBound);

        if (resolved.status !== 'found') {
            return { status: LOOKUP_STATUS.invalid, node: null, address: null };
        }

        return { status: LOOKUP_STATUS.found, node: resolved.node, address };
    }

    /**
     * Resolve a snapshot-qualified address. Ownership is checked first, so an address that came from
     * another snapshot cannot resolve against this one even when both hold identical content.
     */
    resolveAddressQuery(address: SnapshotAddress, foreign: ContentIndexHandle | null): LookupResult {
        if (foreign !== null && foreign.token !== this.#token) {
            return { status: LOOKUP_STATUS.mismatch, node: null, address: null };
        }

        const ownership = this.addressOwnership(address);

        if (ownership !== 'ok') {
            return { status: ownership, node: null, address: null };
        }

        const outcome = resolveAddress(this.#model, this.#token, (address as unknown as SnapshotAddress).path, this.#depthBound);

        if (outcome.status !== 'found' || outcome.node === null) {
            return { status: outcome.status === 'found' ? LOOKUP_STATUS.invalid : outcome.status, node: null, address: null };
        }

        return { status: LOOKUP_STATUS.found, node: outcome.node, address: outcome.node.address };
    }

    /** The enclosing occurrence of a qualified address, under the same ownership rules. */
    getParent(address: SnapshotAddress): LookupResult {
        const ownership = this.addressOwnership(address);

        if (ownership !== 'ok') {
            return { status: ownership, node: null, address: null };
        }

        const qualified = address as unknown as SnapshotAddress;

        // The document root has no enclosing occurrence; that is the documented answer rather than
        // a refusal.
        if (qualified.path.length === 0) {
            return { status: LOOKUP_STATUS.notFound, node: null, address: null };
        }

        // The complete source address is proved before its parent is taken (CP-03), so an
        // occurrence that does not exist, a container this kind cannot hold, or an index past the
        // end of a real collection refuses with the same status direct resolution gives.
        const source = resolveAddress(this.#model, this.#token, qualified.path, this.#depthBound);

        if (source.status !== LOOKUP_STATUS.found) {
            return { status: source.status, node: null, address: null };
        }

        return this.resolveAddressQuery(parentAddressOf(qualified), null);
    }

    /** Every enclosing occurrence, outermost first, under the same ownership rules. */
    getAncestors(address: SnapshotAddress): AncestorResult {
        const ownership = this.addressOwnership(address);

        if (ownership !== 'ok') {
            return { status: ownership, ancestors: [] };
        }

        const qualified = address as unknown as SnapshotAddress;
        const outcome = resolveAddress(this.#model, this.#token, qualified.path, this.#depthBound);

        if (outcome.status !== 'found') {
            return { status: outcome.status, ancestors: [] };
        }

        return { status: LOOKUP_STATUS.found, ancestors: ancestorAddressesOf(qualified) };
    }

    /** The addresses of every child, in the documented traversal order. */
    childrenOf(address: SnapshotAddress): AddressList {
        const ownership = this.addressOwnership(address);

        if (ownership !== 'ok') {
            return { status: ownership, addresses: [] };
        }

        return childAddressesOf(this.#model, this.#token, (address as unknown as SnapshotAddress).path, this.#depthBound);
    }

    /** The addresses of every sibling: the whole collection the node's own step indexes. */
    siblingsOf(address: SnapshotAddress): AddressList {
        const ownership = this.addressOwnership(address);

        if (ownership !== 'ok') {
            return { status: ownership, addresses: [] };
        }

        return siblingAddressesOf(this.#model, this.#token, (address as unknown as SnapshotAddress).path, this.#depthBound);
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

        // The index record itself stays private: the caller receives a frozen defensive copy, so a
        // write into a handed-out entry cannot reach the record this snapshot looks up with.
        return { status: LOOKUP_STATUS.found, entry: frozenRegistryEntry(entry) };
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

    /**
     * WE-M1.3: the inline occurrences of one container, as frozen derived records. Ownership is
     * proved before the model is read, so an address from another snapshot answers with the
     * snapshot-mismatch status rather than the other document's content. The records are the
     * snapshot's own copies: no canonical object this snapshot owns is ever handed out.
     */
    inlineContentOf(address: SnapshotAddress): InlineContentOutcome {
        const ownership = this.addressOwnership(address);

        if (ownership !== 'ok') {
            return { status: ownership, kind: '', blockType: '', blockKind: '', occurrences: [] };
        }

        return inlineContentOf(this.#model, this.#token, (address as unknown as SnapshotAddress).path, this.#depthBound);
    }
}

/**
 * WE-M1.4.2-R1 (CP03): the engine-owned route to a published snapshot's effective constraints.
 * Ownership is proved before a single allowance is read, so a hand-built look-alike answers null
 * rather than whatever limit record it happens to carry. The records handed back are frozen copies
 * the caller cannot use to reach or mutate the snapshot's own state.
 */
export function effectiveConstraintsOf(candidate: unknown): EffectiveSnapshotConstraints | null {
    if (!isOwnedSnapshot(candidate)) {
        return null;
    }

    return (candidate as unknown as OwnedSnapshot).effectiveConstraints();
}

export function createSnapshot(model: DocumentModel, options: SnapshotOptions | null): SnapshotResult {
    // The option record is proved to be a record before any allowance is read out of it (CP-04),
    // so a malformed record cannot drive a read of the limit families it names.
    const snapshotFaults = rejectInvalidSnapshotSettings(options);

    if (snapshotFaults.length > 0) {
        const kept = snapshotFaults.length > DEFAULT_SNAPSHOT_DIAGNOSTICS
            ? snapshotFaults.slice(0, DEFAULT_SNAPSHOT_DIAGNOSTICS)
            : snapshotFaults;

        return { ok: false, snapshot: null, diagnostics: kept, truncated: snapshotFaults.length > kept.length };
    }

    const modelOverrides: ModelLimitOverrides | null = options === null || options === undefined ? null : (options as unknown as SnapshotOptions).limits;
    const wireOverrides: WireLimitOverrides | null = options === null || options === undefined ? null : (options as unknown as SnapshotOptions).wire;
    const limits = modelLimitsOf(modelOverrides);
    const wire = wireLimitsOf(wireOverrides);

    // An omitted budget keeps the approved default; a supplied budget has already been validated,
    // so it is carried through verbatim rather than truncated or clamped.
    const suppliedDiagnostics = options === null || options === undefined ? undefined : (options as unknown as SnapshotOptions).maxDiagnostics;
    const rawRevision = options === null || options === undefined ? null : (options as unknown as SnapshotOptions).revision;
    const maxDiagnostics = suppliedDiagnostics === undefined ? DEFAULT_SNAPSHOT_DIAGNOSTICS : suppliedDiagnostics;
    const revision = rawRevision === null || rawRevision === undefined ? 1 : rawRevision;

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

    // The two limit records the snapshot options name are checked after the record itself has been
    // proved, so an unusable family is reported apart from the document content it would govern.
    const settingsFaults = rejectInvalidModelSettings(modelOverrides, limits)
        .concat(rejectInvalidWireSettings(wireOverrides, wire))
        .concat(rejectInvalidAllowanceRecord(modelOverrides, 'the model limit record', MODEL_LIMIT_KEYS, 'validation.settingsInvalid'))
        .concat(rejectInvalidAllowanceRecord(wireOverrides, 'the wire limit record', WIRE_LIMIT_KEYS, 'validation.settingsInvalid'));

    if (settingsFaults.length > 0) {
        // The settings are unusable, so the refusal is reported with the approved default budget
        // rather than a budget the caller might have corrupted.
        const budget = DEFAULT_SNAPSHOT_DIAGNOSTICS;
        const kept = settingsFaults.length > budget ? settingsFaults.slice(0, budget) : settingsFaults;

        return { ok: false, snapshot: null, diagnostics: kept, truncated: settingsFaults.length > kept.length };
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

    // The qualifier exists before the indexes are built, because every address they store is
    // qualified by it.
    const token = nextSnapshotToken();

    const walk = walkStructure(copy.model, limits.maxNodes, token);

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
    const registry = buildRegistryIndex(copy.model, token, limits.maxNodes, sink);
    const references = collectReferenceEdges(walk.nodes, walk.values, copy.model, token, limits.maxNodes, sink);

    if (content.overBudget || content.duplicates > 0 || registry.overBudget || references.overBudget) {
        return { ok: false, snapshot: null, diagnostics, truncated };
    }

    const depthBound = (limits.maxBlockDepth + limits.maxListDepth + limits.maxTableDepth) * 4 + 16;
    const snapshot = new OwnedSnapshot(CONSTRUCTION_TOKEN, copy.model, walk.nodes, walk.values, content.index, registry.index, references.edges, token, revision, limits, wire, depthBound, maxDiagnostics);

    // A published instance is frozen, so a caller cannot shadow a query method or replace a
    // property on the object the factory handed out (CP-01). The accessors on the query surface
    // stay readable because they belong to the implementation, not to the instance.
    Object.freeze(snapshot);

    // Registration is the only place an object becomes a snapshot, and only this factory can reach
    // it, so a hand-built look-alike is never a member of the set.
    OWNED_SNAPSHOTS.add(snapshot);

    return {
        ok: true,
        snapshot,
        diagnostics,
        truncated,
    };
}
