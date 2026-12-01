// The framework-independent engine surface: load, validate, serialize. Nothing here touches
// the DOM, Blazor, ArticleService or StorageService, and no read ever falls back to a second
// document format. A result is either a complete accepted document or a refusal with
// structured diagnostics; a partially bound model is never handed out as valid.

import { CLASSIFICATION, CODE, Finding, BindContext, decideClassification, classifyScan, boundedKey } from './validation/diagnostics';
import { WireLimits, ModelLimits, defaultWireLimits, defaultModelLimits, wireLimitsOf, rejectInvalidWireSettings, rejectInvalidModelSettings } from './validation/limits';
import { scanWire, parseDom, DomObject, DomValue } from './serialization/wire';
import { envelopeDecision, bindDocument } from './model/binder';
import { validateDocument as validateModelShape } from './validation/validator';
import { serializeDocument as writeCanonical } from './serialization/writer';
import { DocumentModel } from './model/kinds';

export interface LoadOptions {
    wire: WireLimits | null;
    model: ModelLimits | null;
    policyMode: string;
}

export interface ValidateOptions {
    model: ModelLimits | null;
}

export interface SerializeOptions {
    model: ModelLimits | null;
    wire: WireLimits | null;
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
    diagnostics: Finding[];
    nodeCount: number;
}

export interface SerializeResult {
    ok: boolean;
    text: string;
    diagnostics: Finding[];
}

function optionsForLoad(options: LoadOptions | null): LoadOptions {
    if (options === null) {
        return { wire: null, model: null, policyMode: 'canonicalV2' };
    }

    return {
        wire: options.wire,
        model: options.model,
        policyMode: options.policyMode === '' ? 'canonicalV2' : options.policyMode,
    };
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

export function loadDocument(input: Uint8Array | string, options: LoadOptions | null): LoadResult {
    const settings = optionsForLoad(options);
    const wire = wireLimitsOf(settings.wire);
    const modelLimits = settings.model === null ? defaultModelLimits() : settings.model;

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

    const settingsFindings = rejectInvalidWireSettings(wire, settings.policyMode);

    if (settingsFindings.length > 0) {
        return refused(settingsFindings, CLASSIFICATION.structural);
    }

    const modelFindings = rejectInvalidModelSettings(modelLimits);

    if (modelFindings.length > 0) {
        return refused(modelFindings, CLASSIFICATION.structural);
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
    const transitional = settings.policyMode === 'transitional';
    const ctx = new BindContext(wire.maxDiagnostics);

    if (envelopeDecision(ctx, root, transitional) !== '') {
        const merged = mergeFindings(ctx.findings, [], wire.maxDiagnostics);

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

    const model = bindDocument(ctx, root, transitional);
    const validation = validateModelShape(model, modelLimits);
    const merged = mergeFindings(ctx.findings, validation.diagnostics, wire.maxDiagnostics);

    let hasError = false;

    for (const finding of merged.findings) {
        if (finding.severity === 'error') {
            hasError = true;
            break;
        }
    }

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

function mergeFindings(first: Finding[], second: Finding[], maxDiagnostics: number): { findings: Finding[]; truncated: boolean } {
    const findings: Finding[] = [];
    let truncated = false;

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
    const limits = options !== null && options.model !== null ? options.model : defaultModelLimits();
    const settingsFindings = rejectInvalidModelSettings(limits);

    if (settingsFindings.length > 0) {
        return { valid: false, diagnostics: settingsFindings, nodeCount: 0 };
    }

    const result = validateModelShape(model, limits);

    return { valid: result.valid, diagnostics: result.diagnostics, nodeCount: result.nodeCount };
}

export function serializeDocument(model: DocumentModel, options: SerializeOptions | null): SerializeResult {
    const limits = options !== null && options.model !== null ? options.model : defaultModelLimits();
    const wire = options !== null && options.wire !== null ? options.wire : defaultWireLimits();
    const settingsFindings = rejectInvalidModelSettings(limits);

    if (settingsFindings.length > 0) {
        return { ok: false, text: '', diagnostics: settingsFindings };
    }

    const result = writeCanonical(model, limits, wire);

    return { ok: result.ok, text: result.text, diagnostics: result.diagnostics };
}
