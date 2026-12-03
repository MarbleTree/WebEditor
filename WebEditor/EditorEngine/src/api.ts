// The framework-independent engine surface: load, validate, serialize. Nothing here touches
// the DOM, Blazor, ArticleService or StorageService, and no read ever falls back to a second
// document format. A result is either a complete accepted document or a refusal with
// structured diagnostics; a partially bound model is never handed out as valid.

import { CLASSIFICATION, CODE, Finding, BindContext, decideClassification, classifyScan, boundedKey, SEVERITY_ERROR } from './validation/diagnostics';
import { WireLimits, ModelLimits, defaultWireLimits, defaultModelLimits, wireLimitsOf, modelLimitsOf, rejectInvalidWireSettings, rejectInvalidModelSettings, rejectInvalidAllowanceRecord, rejectInvalidSnapshotSettings, LOAD_OPTION_KEYS, VALIDATE_OPTION_KEYS, SERIALIZE_OPTION_KEYS, WIRE_LIMIT_KEYS, MODEL_LIMIT_KEYS, SNAPSHOT_OPTION_KEYS, MAX_DIAGNOSTICS_CEILING, REVISION_CEILING, WireLimitOverrides, ModelLimitOverrides } from './validation/limits';
import { scanWire, parseDom, DomObject, DomValue } from './serialization/wire';
import { envelopeDecision, bindDocument } from './model/binder';
import { validateDocument as validateModelShape } from './validation/validator';
import { serializeDocument as writeCanonical } from './serialization/writer';
import { DocumentModel } from './model/kinds';
import { Snapshot, createSnapshot as createOwnedSnapshot, isOwnedSnapshot, SnapshotResult } from './snapshot/snapshot';
import { SnapshotOptions } from './snapshot/types';
import { WalkOptions, TraversalResult, SnapshotAddress, StructuralPath } from './traversal/types';
import { LOOKUP_STATUS, LookupResult, AncestorResult, RegistryResult, ContentIndexHandle, RegistryIndexHandle } from './identity/types';
import { AddressList } from './traversal/address';
import { ReferenceResult } from './references/types';
import {
    COLLAPSE_TARGET,
    COLLAPSE_OPTION_KEYS,
    ContainerContext,
    DocumentPosition,
    DocumentSelection,
    GraphemeContext,
    InlineContext,
    MOVE_DIRECTION,
    NormalizationResult,
    OccurrenceSpan,
    POSITION_AFFINITY,
    POSITION_OPTION_KEYS,
    PositionComparisonResult,
    PositionContext,
    PositionContextResult,
    PositionResult,
    RangeResult,
    SELECTION_CODE,
    SELECTION_DIRECTION,
    SELECTION_STATUS,
    SelectionContentResult,
    SelectionFragment,
    SelectionResult,
    SELECT_RANGE_OPTION_KEYS,
    BoundaryRecord,
} from './selection/types';
import { createPosition as createPositionInEngine, normalizePosition as normalizePositionInEngine, resolvePosition as resolvePositionInEngine, comparePositions as comparePositionsInEngine } from './selection/position';
import { moveCursor as moveCursorInEngine } from './selection/movement';
import { collapseSelection as collapseSelectionInEngine, createSelection as createSelectionInEngine, getSelectionRange as getSelectionRangeInEngine, selectRange as selectRangeInEngine } from './selection/selection';

// Every public operation takes the same two limit families. A limit may be omitted, which keeps
// the approved default, or supplied, in which case it must be an integer within its approved
// ceiling. A supplied value outside that range is a configuration fault: it is reported with
// `settings.invalid` (wire) or `validation.settingsInvalid` (model) before any document input is
// touched, is never replaced by a default, and is kept apart from a document refusal. There is no
// read policy to select: the engine implements the canonical v2 profile only (ADR-007).
export interface LoadOptions {
    wire: WireLimitOverrides | null;
    model: ModelLimitOverrides | null;
}

export interface ValidateOptions {
    model: ModelLimitOverrides | null;
    wire: WireLimitOverrides | null;
}

export interface SerializeOptions {
    model: ModelLimitOverrides | null;
    wire: WireLimitOverrides | null;
}

export interface LoadResult {
    accepted: boolean;
    document: DocumentModel | null;
    classification: string;
    diagnostics: Finding[];
    truncated: boolean;
    unrepresentable: boolean;
    nodeCount: number;
}

export interface ValidationResult {
    valid: boolean;
    truncated: boolean;
    diagnostics: Finding[];
    nodeCount: number;
}

export interface SerializeResult {
    ok: boolean;
    text: string;
    diagnostics: Finding[];
    truncated: boolean;
}

function optionsForLoad(options: LoadOptions | null | undefined): LoadOptions {
    if (options === null || options === undefined) {
        return { wire: null, model: null };
    }

    return { wire: options.wire, model: options.model };
}

// A string entry point carries Unicode scalars already, so its integrity is checked
// directly; a byte entry point is validated by the byte-oriented pre-scan instead.
function scanScalarSurrogates(text: string): number {
    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);

        if (unit < 0xd800 || unit > 0xdfff) {
            continue;
        }

        if (unit < 0xdc00) {
            const next = index + 1 < text.length ? text.charCodeAt(index + 1) : 0;

            if (next >= 0xdc00 && next <= 0xdfff) {
                index += 1;
                continue;
            }

            return index;
        }

        return index;
    }

    return -1;
}

// The encoded size of a string entry point, counted only up to the allowance the read was given.
// Counting before encoding means an over-allowance document is refused without first allocating a
// UTF-8 copy of itself, which is what keeps a huge input from doubling the peak memory.
function encodedSizeWithin(text: string, maxBytes: number): number {
    let bytes = 0;

    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);
        let width: number;

        if (unit < 0x80) {
            width = 1;
        } else if (unit < 0x800) {
            width = 2;
        } else if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < text.length) {
            width = 4;
            index += 1;
        } else {
            width = 3;
        }

        if (bytes > maxBytes - width) {
            return maxBytes + 1;
        }

        bytes += width;
    }

    return bytes;
}

export function loadDocument(input: Uint8Array | string, options: LoadOptions | null): LoadResult {
    // Every refusal funnels through here, so the diagnostic budget is enforced once
    // and `truncated` is derived from whether a finding was actually dropped rather
    // than being hard-coded. Callers may assert that a path already knows it dropped
    // findings (the scanner does), which is OR-ed with the drop check below.
    const refused = (diagnostics: Finding[], classification: string, knownTruncated: boolean = false, budget: number = wire.maxDiagnostics): LoadResult => {
        const kept = diagnostics.length > budget ? diagnostics.slice(0, budget) : diagnostics;

        return {
            accepted: false,
            document: null,
            classification,
            diagnostics: kept,
            truncated: knownTruncated || diagnostics.length > kept.length,
            unrepresentable: false,
            nodeCount: 0,
        };
    };

    // The option record is proved to be a record before any allowance is read out of it (CP-04),
    // so a malformed record cannot drive a read of the limit families it names.
    const recordFaults = rejectInvalidAllowanceRecord(options, 'the load options', LOAD_OPTION_KEYS, CODE.settingsInvalid);

    if (recordFaults.length > 0) {
        return refused(recordFaults, CLASSIFICATION.structural, false, defaultWireLimits().maxDiagnostics);
    }

    const settings = optionsForLoad(options);
    const wire = wireLimitsOf(settings.wire);
    const modelLimits = modelLimitsOf(settings.model);

    const settingsFindings = rejectInvalidWireSettings(settings.wire, wire)
        .concat(rejectInvalidModelSettings(settings.model, modelLimits))
        .concat(rejectInvalidAllowanceRecord(settings.wire, 'the wire limit record', WIRE_LIMIT_KEYS, CODE.settingsInvalid))
        .concat(rejectInvalidAllowanceRecord(settings.model, 'the model limit record', MODEL_LIMIT_KEYS, 'validation.settingsInvalid'));

    if (settingsFindings.length > 0) {
        // A configured budget that is itself unusable cannot be honoured, so the configuration
        // fault is reported at the approved default budget rather than being suppressed by it.
        return refused(settingsFindings, CLASSIFICATION.structural, false, defaultWireLimits().maxDiagnostics);
    }

    let bytes: Uint8Array;

    if (typeof input === 'string') {
        const broken = scanScalarSurrogates(input);

        if (broken >= 0) {
            return refused(
                [{
                    code: CODE.invalidUnicode,
                    severity: 'error',
                    message: 'a string carries an unpaired surrogate, which no JSON encoding can hold.',
                    path: null,
                }],
                CLASSIFICATION.syntax,
            );
        }

        // The encoded-size allowance is charged before the bytes are materialised, so an
        // over-allowance document never allocates its encoded form.
        if (encodedSizeWithin(input, wire.maxEncodedBytes) > wire.maxEncodedBytes) {
            return refused(
                [{
                    code: CODE.oversized,
                    severity: 'error',
                    message: 'the encoded JSON is larger than the configured ' + wire.maxEncodedBytes + ' byte allowance.',
                    path: null,
                }],
                CLASSIFICATION.structural,
            );
        }

        const encoder = new TextEncoder();
        bytes = encoder.encode(input);
    } else {
        bytes = input;
    }

    const scan = scanWire(bytes, wire);

    if (!scan.valid) {
        return refused(scan.diagnostics, classifyScan(scan.diagnostics), scan.truncated);
    }

    const parsed = parseDom(bytes, wire);

    if (parsed.failure !== null) {
        const failure = parsed.failure;
        const diagnostics: Finding[] = [
            { code: failure.code, severity: 'error', message: failure.message, path: null },
        ];

        return refused(diagnostics, CLASSIFICATION.syntax);
    }

    if (parsed.duplicates.length > 0) {
        const diagnostics: Finding[] = [];

        for (const duplicate of parsed.duplicates) {
            if (diagnostics.length >= wire.maxDiagnostics) {
                break;
            }

            diagnostics.push({
                code: CODE.duplicateMember,
                severity: 'error',
                message: 'the property ' + boundedKey(duplicate.name) + ' is authored more than once in the same object; a reader would have to choose one.',
                path: duplicate.path,
            });
        }

        return refused(diagnostics, CLASSIFICATION.structural, parsed.duplicates.length > diagnostics.length);
    }

    if (parsed.root === null || parsed.root.kind !== 'object') {
        return refused(
            [{ code: CODE.typeMismatch, severity: 'error', message: 'the document root must be a JSON object.', path: '' }],
            CLASSIFICATION.structural,
        );
    }

    const root = parsed.root as DomObject;
    const ctx = new BindContext(wire.maxDiagnostics);

    if (envelopeDecision(ctx, root) !== '') {
        const merged = mergeFindings(ctx.findings, [], wire.maxDiagnostics, ctx.truncated);

        return {
            accepted: false,
            document: null,
            classification: decideClassification(merged.findings, merged.truncated, ctx.unrepresentable),
            diagnostics: merged.findings,
            truncated: merged.truncated,
            unrepresentable: ctx.unrepresentable,
            nodeCount: 0,
        };
    }

    const model = bindDocument(ctx, root);
    const validation = validateModelShape(model, modelLimits, wire.maxDiagnostics);
    const merged = mergeFindings(ctx.findings, validation.diagnostics, wire.maxDiagnostics, ctx.truncated || validation.truncated);

    let hasError = false;

    for (const finding of merged.findings) {
        if (finding.severity === 'error') {
            hasError = true;
            break;
        }
    }

    // A dropped diagnostic is a fact, not a gap in the report: when any stage could not retain one
    // of its findings, validity is unknown and the document is refused rather than accepted on the
    // evidence that happens to have survived.
    const accepted = !hasError && !merged.truncated && !ctx.unrepresentable && validation.valid;

    return {
        accepted,
        document: accepted ? model : null,
        classification: accepted ? CLASSIFICATION.accepted : decideClassification(merged.findings, merged.truncated, ctx.unrepresentable),
        diagnostics: merged.findings,
        truncated: merged.truncated,
        unrepresentable: ctx.unrepresentable,
        nodeCount: validation.nodeCount,
    };
}

// Truncation is carried in from every stage: the binding context records it independently of the
// merged collection, so a finding the binder could not retain still refuses the read.
function mergeFindings(first: Finding[], second: Finding[], maxDiagnostics: number, alreadyTruncated: boolean): { findings: Finding[]; truncated: boolean } {
    const findings: Finding[] = [];
    let truncated = alreadyTruncated;

    const take = (source: Finding[]): void => {
        for (const finding of source) {
            if (findings.length >= maxDiagnostics) {
                truncated = true;
                return;
            }

            findings.push(finding);
        }
    };

    take(first);
    take(second);

    return { findings, truncated };
}

export function validateDocument(model: DocumentModel, options: ValidateOptions | null): ValidationResult {
    // The option record is proved to be a record before any allowance is read out of it (CP-04).
    const recordFaults = rejectInvalidAllowanceRecord(options, 'the validation options', VALIDATE_OPTION_KEYS, CODE.settingsInvalid);

    if (recordFaults.length > 0) {
        const kept = recordFaults.length > defaultWireLimits().maxDiagnostics
            ? recordFaults.slice(0, defaultWireLimits().maxDiagnostics)
            : recordFaults;

        return { valid: false, truncated: recordFaults.length > kept.length, diagnostics: kept, nodeCount: 0 };
    }

    const modelOverrides = options === null || options === undefined ? null : (options as unknown as ValidateOptions).model;
    const wireOverrides = options === null || options === undefined ? null : (options as unknown as ValidateOptions).wire;
    const limits = modelLimitsOf(modelOverrides);
    const wire = wireLimitsOf(wireOverrides);
    const settingsFindings = rejectInvalidModelSettings(modelOverrides, limits)
        .concat(rejectInvalidWireSettings(wireOverrides, wire))
        .concat(rejectInvalidAllowanceRecord(wireOverrides, 'the wire limit record', WIRE_LIMIT_KEYS, CODE.settingsInvalid))
        .concat(rejectInvalidAllowanceRecord(modelOverrides, 'the model limit record', MODEL_LIMIT_KEYS, 'validation.settingsInvalid'));

    if (settingsFindings.length > 0) {
        const budget = defaultWireLimits().maxDiagnostics;
        const kept = settingsFindings.length > budget ? settingsFindings.slice(0, budget) : settingsFindings;

        return { valid: false, truncated: settingsFindings.length > kept.length, diagnostics: kept, nodeCount: 0 };
    }

    const result = validateModelShape(model, limits, wire.maxDiagnostics);

    return { valid: result.valid, truncated: result.truncated, diagnostics: result.diagnostics, nodeCount: result.nodeCount };
}

export function serializeDocument(model: DocumentModel, options: SerializeOptions | null): SerializeResult {
    // The option record is proved to be a record before any allowance is read out of it (CP-04).
    const recordFaults = rejectInvalidAllowanceRecord(options, 'the serialization options', SERIALIZE_OPTION_KEYS, CODE.settingsInvalid);

    if (recordFaults.length > 0) {
        const kept = recordFaults.length > defaultWireLimits().maxDiagnostics
            ? recordFaults.slice(0, defaultWireLimits().maxDiagnostics)
            : recordFaults;

        return { ok: false, text: '', diagnostics: kept, truncated: recordFaults.length > kept.length };
    }

    const modelOverrides = options === null || options === undefined ? null : (options as unknown as SerializeOptions).model;
    const wireOverrides = options === null || options === undefined ? null : (options as unknown as SerializeOptions).wire;
    const limits = modelLimitsOf(modelOverrides);
    const wire = wireLimitsOf(wireOverrides);
    const settingsFindings = rejectInvalidModelSettings(modelOverrides, limits)
        .concat(rejectInvalidWireSettings(wireOverrides, wire))
        .concat(rejectInvalidAllowanceRecord(wireOverrides, 'the wire limit record', WIRE_LIMIT_KEYS, CODE.settingsInvalid))
        .concat(rejectInvalidAllowanceRecord(modelOverrides, 'the model limit record', MODEL_LIMIT_KEYS, 'validation.settingsInvalid'));

    if (settingsFindings.length > 0) {
        const budget = defaultWireLimits().maxDiagnostics;
        const kept = settingsFindings.length > budget ? settingsFindings.slice(0, budget) : settingsFindings;

        return { ok: false, text: '', diagnostics: kept, truncated: settingsFindings.length > kept.length };
    }

    const result = writeCanonical(model, limits, wire);

    return { ok: result.ok, text: result.text, diagnostics: result.diagnostics, truncated: result.truncated };
}

// ---------------------------------------------------------------------------
// Snapshot ownership and derived queries (WE-M1.2, corrected by WE-M1.2-R1).
//
// A snapshot owns an independent canonical model: nothing the caller kept can reach the snapshot's
// content, and nothing the snapshot hands out can reach back into its own state. Indexes belong to
// the snapshot that built them, so a handle from another snapshot is refused rather than answered
// with the wrong document's data. Nothing here serializes derived editor state into DJSON.
//
// WE-M1.2-R1 adds two rules to this surface. Only an object the validated factory published is
// accepted: a hand-built look-alike is refused with `validation.snapshotUnowned`, which is an
// engine query diagnostic and not one of the document validation codes. And every address a caller
// supplies is snapshot-qualified, so an address that came from another snapshot is refused with the
// `snapshot-mismatch` status instead of resolving against this snapshot's model.
const UNOWNED_MESSAGE = 'the snapshot was not published by the validated factory, so its state is unverified; the query is refused.';

function unownedFinding(): Finding {
    return { code: 'validation.snapshotUnowned', severity: SEVERITY_ERROR, message: UNOWNED_MESSAGE, path: null };
}

export function createSnapshot(model: DocumentModel, options: SnapshotOptions | null): SnapshotResult {
    return createOwnedSnapshot(model, options);
}

/** Deterministic document-order traversal of the snapshot's own model. */
export function walk(snapshot: Snapshot, options: WalkOptions | null): TraversalResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { ok: false, nodes: [], diagnostics: [unownedFinding()], truncated: false };
    }

    return Object.freeze(snapshot.walk(options));
}

/** Look up an authored content id inside this snapshot. */
export function findById(snapshot: Snapshot, id: string, foreign: ContentIndexHandle | null): LookupResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: LOOKUP_STATUS.invalid, node: null, address: null };
    }

    return Object.freeze(snapshot.findById(id, foreign));
}

/** Resolve a snapshot-qualified address against this snapshot's own model. */
export function resolveAddress(snapshot: Snapshot, address: SnapshotAddress, foreign: ContentIndexHandle | null): LookupResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: LOOKUP_STATUS.invalid, node: null, address: null };
    }

    return Object.freeze(snapshot.resolveAddressQuery(address, foreign));
}

/** The qualified address one level above an occurrence, under the same ownership rules. */
export function getParent(snapshot: Snapshot, address: SnapshotAddress): LookupResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: LOOKUP_STATUS.invalid, node: null, address: null };
    }

    return Object.freeze(snapshot.getParent(address));
}

/** Every enclosing occurrence, outermost first, under the same ownership rules. */
export function getAncestors(snapshot: Snapshot, address: SnapshotAddress): AncestorResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: LOOKUP_STATUS.invalid, ancestors: [] };
    }

    return Object.freeze(snapshot.getAncestors(address));
}

/** The qualified addresses of an occurrence's children, in the documented traversal order. */
export function getChildAddresses(snapshot: Snapshot, address: SnapshotAddress): AddressList {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: LOOKUP_STATUS.invalid, addresses: [] };
    }

    return Object.freeze(snapshot.childrenOf(address));
}

/** The qualified addresses of the collection the occurrence's own step indexes. */
export function getSiblingAddresses(snapshot: Snapshot, address: SnapshotAddress): AddressList {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: LOOKUP_STATUS.invalid, addresses: [] };
    }

    return Object.freeze(snapshot.siblingsOf(address));
}

/** Find a registry entry by namespace and key. Namespaces stay distinct; keys are never merged. */
export function findRegistryEntry(snapshot: Snapshot, namespace: string, key: string, foreign: RegistryIndexHandle | null): RegistryResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: LOOKUP_STATUS.invalid, entry: null };
    }

    return Object.freeze(snapshot.findRegistryEntry(namespace, key, foreign));
}

/** Resolve every reference edge this snapshot holds, against this snapshot's registries only. */
export function resolveReferences(snapshot: Snapshot): ReferenceResult {
    if (!isOwnedSnapshot(snapshot)) {
        return {
            ok: false,
            resolutions: [],
            unresolved: 0,
            mismatched: 0,
            diagnostics: [unownedFinding()],
            truncated: false,
        };
    }

    return Object.freeze(snapshot.resolveReferences());
}

/**
 * Qualify a raw structural path with this snapshot. A path is a shape on its own; this is the
 * documented way to give it snapshot-qualified meaning. The caller's array is never mutated, and
 * null is returned when the snapshot was not published by the validated factory.
 */
export function snapshotAddress(snapshot: Snapshot, path: StructuralPath): SnapshotAddress | null {
    if (!isOwnedSnapshot(snapshot)) {
        return null;
    }

    return snapshot.snapshotAddress(path);
}

// ---------------------------------------------------------------------------
// WE-M1.3: the logical editing surface. Every entry point proves snapshot ownership before anything
// is read, so a hand-built look-alike never answers with derived state, and each result is frozen
// before it is handed out. Positions and selections are immutable, snapshot-scoped values: nothing
// here mutates a caller's object, mutates the document, or touches the DOM.
export interface PositionOptions {
    /** The snapshot-qualified container the position is taken in. */
    container: SnapshotAddress | null;
    /** A code-point offset, 0 through the container's logical length. */
    offset?: number | null;
    /** Omitted means downstream. Any other value is refused rather than guessed. */
    affinity?: string | null;
}

export interface NormalizeOptions {
    /** The snap direction. Omitted, the position's own affinity decides. */
    direction?: string | null;
}

export interface MoveOptions {
    /** Grapheme units to move. Omitted means one. */
    steps?: number | null;
}

export interface CollapseOptions {
    /** An explicit affinity override. Omitted, the endpoint's own affinity is preserved. */
    affinity?: string | null;
}

export interface SelectRangeOptions {
    /** How many story fragments the enumeration may return. Omitted, the ceiling bounds it. */
    maxFragments?: number | null;
    /** How many inline occurrence spans the enumeration may return. Omitted, the ceiling bounds it. */
    maxSpans?: number | null;
    /** How many structural boundary records the enumeration may return. Omitted, the ceiling bounds it. */
    maxBoundaries?: number | null;
}

/** Take a logical position in one of this snapshot's text-bearing containers. */
export function createPosition(snapshot: Snapshot, options: PositionOptions | null): PositionResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: SELECTION_STATUS.invalid, position: null, diagnostics: [unownedFinding()], truncated: false };
    }

    return Object.freeze(createPositionInEngine(snapshot, options));
}

/** Resolve a position into its owning block, inline occurrence, and affinity-resolved formatting context. */
export function resolvePosition(snapshot: Snapshot, position: unknown): PositionContextResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: SELECTION_STATUS.invalid, position: null, context: null, diagnostics: [unownedFinding()], truncated: false };
    }

    return Object.freeze(resolvePositionInEngine(snapshot, position));
}

/** Order two positions in the story, separating logical equality from equality including affinity. */
export function comparePositions(snapshot: Snapshot, first: DocumentPosition, second: DocumentPosition): PositionComparisonResult {
    if (!isOwnedSnapshot(snapshot)) {
        return {
            status: SELECTION_STATUS.invalid,
            order: 0,
            logicalEqual: false,
            exactEqual: false,
            sameContainer: false,
            firstStoryIndex: -1,
            secondStoryIndex: -1,
            diagnostics: [unownedFinding()],
            truncated: false,
        };
    }

    return Object.freeze(comparePositionsInEngine(snapshot, first, second));
}

/** Snap a logical position onto a caret boundary in an explicit direction. */
export function normalizePosition(snapshot: Snapshot, position: DocumentPosition, options: NormalizeOptions | null): NormalizationResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: SELECTION_STATUS.invalid, position: null, alreadyCaret: false, snappedDirection: '', diagnostics: [unownedFinding()], truncated: false };
    }

    return Object.freeze(normalizePositionInEngine(snapshot, position, options));
}

/** Move the caret by grapheme clusters, across atomic occurrences and container boundaries. */
export function moveCursor(snapshot: Snapshot, position: DocumentPosition, direction: string, options: MoveOptions | null): PositionResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: SELECTION_STATUS.invalid, position: null, diagnostics: [unownedFinding()], truncated: false };
    }

    return Object.freeze(moveCursorInEngine(snapshot, position, direction, options));
}

/** Build a selection, keeping the anchor and focus exactly as supplied. */
export function createSelection(snapshot: Snapshot, anchor: DocumentPosition, focus: DocumentPosition): SelectionResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: SELECTION_STATUS.invalid, selection: null, direction: '', collapsed: false, diagnostics: [unownedFinding()], truncated: false };
    }

    return Object.freeze(createSelectionInEngine(snapshot, anchor, focus));
}

/** The derived ordered range: start and end, with direction and collapse kept separate. */
export function getSelectionRange(snapshot: Snapshot, selection: DocumentSelection): RangeResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: SELECTION_STATUS.invalid, start: null, end: null, direction: '', collapsed: false, diagnostics: [unownedFinding()], truncated: false };
    }

    return Object.freeze(getSelectionRangeInEngine(snapshot, selection));
}

/** Collapse a selection to one of its four documented endpoints, preserving affinity by default. */
export function collapseSelection(snapshot: Snapshot, selection: DocumentSelection, target: string, options: CollapseOptions | null): PositionResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: SELECTION_STATUS.invalid, position: null, diagnostics: [unownedFinding()], truncated: false };
    }

    return Object.freeze(collapseSelectionInEngine(snapshot, selection, target, options));
}

/** The selection's content as ordered story spans, each keeping its source address. */
export function selectRange(snapshot: Snapshot, selection: DocumentSelection, options: SelectRangeOptions | null): SelectionContentResult {
    if (!isOwnedSnapshot(snapshot)) {
        return { status: SELECTION_STATUS.invalid, fragments: [], boundaries: [], truncated: false, diagnostics: [unownedFinding()] };
    }

    return Object.freeze(selectRangeInEngine(snapshot, selection, options));
}

// Only the runtime vocabularies are re-exported. The result and position shapes are type-only
// declarations, so callers name them through `src/selection/types`, exactly as the address,
// identity and reference layers already do.
export {
    SELECTION_STATUS,
    SELECTION_DIRECTION,
    COLLAPSE_TARGET,
    MOVE_DIRECTION,
    POSITION_AFFINITY,
};
