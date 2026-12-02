// The framework-independent engine surface: load, validate, serialize. Nothing here touches
// the DOM, Blazor, ArticleService or StorageService, and no read ever falls back to a second
// document format. A result is either a complete accepted document or a refusal with
// structured diagnostics; a partially bound model is never handed out as valid.

import { CLASSIFICATION, CODE, Finding, BindContext, decideClassification, classifyScan, boundedKey } from './validation/diagnostics';
import { WireLimits, ModelLimits, defaultWireLimits, defaultModelLimits, wireLimitsOf, modelLimitsOf, rejectInvalidWireSettings, rejectInvalidModelSettings, WireLimitOverrides, ModelLimitOverrides } from './validation/limits';
import { scanWire, parseDom, DomObject, DomValue } from './serialization/wire';
import { envelopeDecision, bindDocument } from './model/binder';
import { validateDocument as validateModelShape } from './validation/validator';
import { serializeDocument as writeCanonical } from './serialization/writer';
import { DocumentModel } from './model/kinds';
import { Snapshot, createSnapshot as createOwnedSnapshot, SnapshotResult } from './snapshot/snapshot';
import { SnapshotOptions } from './snapshot/types';
import { WalkOptions, TraversalResult, StructuralAddress } from './traversal/types';
import { LookupResult, AncestorResult, RegistryResult, ContentIndexHandle, RegistryIndexHandle } from './identity/types';
import { AddressList } from './traversal/address';
import { ReferenceResult } from './references/types';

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

function optionsForLoad(options: LoadOptions | null): LoadOptions {
    if (options === null) {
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
    const settings = optionsForLoad(options);
    const wire = wireLimitsOf(settings.wire);
    const modelLimits = modelLimitsOf(settings.model);

    const refused = (diagnostics: Finding[], classification: string): LoadResult => {
        return {
            accepted: false,
            document: null,
            classification,
            diagnostics,
            truncated: false,
            unrepresentable: false,
            nodeCount: 0,
        };
    };

    const settingsFindings = rejectInvalidWireSettings(settings.wire, wire).concat(rejectInvalidModelSettings(settings.model, modelLimits));

    if (settingsFindings.length > 0) {
        return refused(settingsFindings, CLASSIFICATION.structural);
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
        return refused(scan.diagnostics, classifyScan(scan.diagnostics));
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

        return refused(diagnostics, CLASSIFICATION.structural);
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
    const modelOverrides = options === null ? null : options.model;
    const wireOverrides = options === null ? null : options.wire;
    const limits = modelLimitsOf(modelOverrides);
    const wire = wireLimitsOf(wireOverrides);
    const settingsFindings = rejectInvalidModelSettings(modelOverrides, limits).concat(rejectInvalidWireSettings(wireOverrides, wire));

    if (settingsFindings.length > 0) {
        return { valid: false, truncated: false, diagnostics: settingsFindings, nodeCount: 0 };
    }

    const result = validateModelShape(model, limits, wire.maxDiagnostics);

    return { valid: result.valid, truncated: result.truncated, diagnostics: result.diagnostics, nodeCount: result.nodeCount };
}

export function serializeDocument(model: DocumentModel, options: SerializeOptions | null): SerializeResult {
    const modelOverrides = options === null ? null : options.model;
    const wireOverrides = options === null ? null : options.wire;
    const limits = modelLimitsOf(modelOverrides);
    const wire = wireLimitsOf(wireOverrides);
    const settingsFindings = rejectInvalidModelSettings(modelOverrides, limits).concat(rejectInvalidWireSettings(wireOverrides, wire));

    if (settingsFindings.length > 0) {
        return { ok: false, text: '', diagnostics: settingsFindings, truncated: false };
    }

    const result = writeCanonical(model, limits, wire);

    return { ok: result.ok, text: result.text, diagnostics: result.diagnostics, truncated: result.truncated };
}

// ---------------------------------------------------------------------------
// Snapshot ownership and derived queries (WE-M1.2).
//
// A snapshot owns an independent canonical model: nothing the caller kept can reach the snapshot's
// content, and nothing the snapshot hands out can reach back into its own state. Indexes belong to
// the snapshot that built them, so a handle from another snapshot is refused rather than answered
// with the wrong document's data. Nothing here serializes derived editor state into DJSON.
export function createSnapshot(model: DocumentModel, options: SnapshotOptions | null): SnapshotResult {
    return createOwnedSnapshot(model, options);
}

/** Deterministic document-order traversal of the snapshot's own model. */
export function walk(snapshot: Snapshot, options: WalkOptions | null): TraversalResult {
    return snapshot.walk(options);
}

/** Look up an authored content id inside this snapshot. */
export function findById(snapshot: Snapshot, id: string, foreign: ContentIndexHandle | null): LookupResult {
    return snapshot.findById(id, foreign);
}

/** Resolve a structural address against this snapshot's own model. */
export function resolveAddress(snapshot: Snapshot, address: StructuralAddress, foreign: ContentIndexHandle | null): LookupResult {
    return snapshot.resolveAddressQuery(address, foreign);
}

/** The structural address one level above an occurrence. */
export function getParent(snapshot: Snapshot, address: StructuralAddress): LookupResult {
    return snapshot.getParent(address);
}

/** Every enclosing occurrence, outermost first. */
export function getAncestors(snapshot: Snapshot, address: StructuralAddress): AncestorResult {
    return snapshot.getAncestors(address);
}

/** The addresses of an occurrence's children, in the documented traversal order. */
export function getChildAddresses(snapshot: Snapshot, address: StructuralAddress): AddressList {
    return snapshot.childrenOf(address);
}

/** The addresses of the collection the occurrence's own step indexes. */
export function getSiblingAddresses(snapshot: Snapshot, address: StructuralAddress): AddressList {
    return snapshot.siblingsOf(address);
}

/** Find a registry entry by namespace and key. Namespaces stay distinct; keys are never merged. */
export function findRegistryEntry(snapshot: Snapshot, namespace: string, key: string, foreign: RegistryIndexHandle | null): RegistryResult {
    return snapshot.findRegistryEntry(namespace, key, foreign);
}

/** Resolve every reference edge this snapshot holds, against this snapshot's registries only. */
export function resolveReferences(snapshot: Snapshot): ReferenceResult {
    return snapshot.resolveReferences();
}
