// Diagnostic records, the read/bind context that collects them, and the refusal vocabulary.
// The codes, severities and classification precedence follow the pinned DocumentPlatform
// contract (upstream revision 78975aabd08a42ba13f0040e03e40c9b61fbcd0d) exactly.

export interface Finding {
    code: string;
    severity: string;
    message: string;
    path: string | null;
}

export const SEVERITY_INFO = 'info';
export const SEVERITY_WARNING = 'warning';
export const SEVERITY_ERROR = 'error';

export const CODE = {
    syntax: 'json.syntax',
    duplicateMember: 'json.duplicateMember',
    tooDeep: 'json.tooDeep',
    oversized: 'json.oversized',
    invalidUnicode: 'json.invalidUnicode',
    nonFiniteNumber: 'json.nonFiniteNumber',
    typeMismatch: 'json.typeMismatch',
    envelopeConflict: 'json.envelopeConflict',
    migrationRequired: 'json.migrationRequired',
    unsupportedCapability: 'json.unsupportedCapability',
    unknownPayloadInvalid: 'json.unknownPayloadInvalid',
    limitExceeded: 'json.limitExceeded',
    writeRefused: 'json.writeRefused',
    outputOversized: 'json.outputOversized',
    settingsInvalid: 'settings.invalid',
} as Record<string, string>;

export const CLASSIFICATION = {
    accepted: 'accepted',
    syntax: 'syntax',
    structural: 'structural',
    semantic: 'semantic',
    unsupportedCapability: 'unsupportedCapability',
    recoveryNeeded: 'recoveryNeeded',
    migrationRequired: 'migrationRequired',
} as Record<string, string>;

export const KEY_BOUND = 64;
export const PATH_BOUND = 256;

export function boundedKey(name: string): string {
    return name.length <= KEY_BOUND ? name : name.slice(0, KEY_BOUND) + '...';
}

export function boundedPath(path: string | null): string | null {
    if (path === null) {
        return null;
    }

    return path.length <= PATH_BOUND ? path : path.slice(0, PATH_BOUND) + '...';
}

// A collector a derived-index pass can charge a finding into without first building an
// intermediate array of findings: the collector itself decides whether the finding is retained,
// and a finding that cannot be retained still leaves the caller aware that validation failed.
export interface DiagnosticSink {
    add(code: string, severity: string, message: string, path: string | null): void;
}

// A mutable collector threaded through the whole read. Recording is bounded by the
// diagnostic budget: once the budget is full, further findings are dropped and the read
// is marked truncated, which is what refuses the document rather than under-reporting it.
export class BindContext {
    readonly maxDiagnostics: number;
    findings: Finding[];
    truncated: boolean;
    unrepresentable: boolean;

    constructor(maxDiagnostics: number) {
        this.maxDiagnostics = maxDiagnostics;
        this.findings = [];
        this.truncated = false;
        this.unrepresentable = false;
    }

    noteAtSeverity(code: string, severity: string, message: string, path: string | null): void {
        if (this.findings.length >= this.maxDiagnostics) {
            this.truncated = true;
            return;
        }

        this.findings.push({ code, severity, message, path: boundedPath(path) });
    }

    note(code: string, message: string, path: string | null): void {
        this.noteAtSeverity(code, SEVERITY_ERROR, message, path);
    }

    noteWarning(code: string, message: string, path: string | null): void {
        this.noteAtSeverity(code, SEVERITY_WARNING, message, path);
    }

    noteUnrepresentable(name: string, path: string | null): void {
        this.unrepresentable = true;
        this.note(
            CODE.unknownPayloadInvalid,
            'the property ' + boundedKey(name) + ' has no carrier in the accepted model, so it cannot be preserved; the document is refused rather than reduced.',
            path,
        );
    }
}

// Why a bound document was refused. The order is the draft's: data the model cannot hold
// needs recovery before anything else, then the structural findings, then the capabilities
// this milestone lacks.
export function decideClassification(
    found: Finding[],
    truncated: boolean,
    unrepresentable: boolean,
): string {
    if (unrepresentable) {
        return CLASSIFICATION.recoveryNeeded;
    }

    if (truncated) {
        return CLASSIFICATION.structural;
    }

    for (const finding of found) {
        if (finding.code === CODE.syntax) {
            return CLASSIFICATION.syntax;
        }
    }

    for (const finding of found) {
        if (finding.code === CODE.duplicateMember
            || finding.code === CODE.typeMismatch
            || finding.code === CODE.envelopeConflict
            || finding.code === CODE.limitExceeded
            || finding.code === CODE.nonFiniteNumber
        ) {
            return CLASSIFICATION.structural;
        }
    }

    for (const finding of found) {
        if (finding.severity === SEVERITY_ERROR && finding.code === CODE.unsupportedCapability) {
            return CLASSIFICATION.unsupportedCapability;
        }
    }

    for (const finding of found) {
        if (finding.code === CODE.migrationRequired) {
            return CLASSIFICATION.migrationRequired;
        }
    }

    return CLASSIFICATION.semantic;
}

// The pre-scan has its own, narrower vocabulary: a byte-count, nesting or numeric-range
// finding is structural, and everything the lexical scan reports is a syntax refusal.
export function classifyScan(found: Finding[]): string {
    for (const finding of found) {
        if (finding.code === CODE.oversized
            || finding.code === CODE.tooDeep
            || finding.code === CODE.nonFiniteNumber
        ) {
            return CLASSIFICATION.structural;
        }
    }

    return CLASSIFICATION.syntax;
}
