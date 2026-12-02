// WE-M1.2-R1 (M12-F02): the truncation indicator tells the truth on every refusal path.
//
// Three states are distinct and must stay distinct in the result: complete reporting (every finding
// the pass produced fits the budget), exact-budget reporting (the budget is full but nothing was
// dropped), and incomplete reporting (a finding really was dropped, so validity is unknown). The
// milestone removed the early-return helpers that hard-coded truncated=false, so a scan failure, a
// duplicate-member refusal, a canonical validation refusal and a snapshot construction refusal all
// report the same way. An invalid document stays refused whatever the budget, because truncation
// refuses rather than under-reports.
import { describe, test, expect } from 'vitest';
import { loadDocument, validateDocument, serializeDocument, createSnapshot } from '../src/api';
import { CODE, Finding } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';
import { WireLimitOverrides } from '../src/validation/limits';
import { LoadResult } from '../src/api';
import { SnapshotOptions } from '../src/snapshot/types';
import { ValidationResult } from '../src/api';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding: Finding) => finding.code);
}

function loadWith(input: string, maxDiagnostics: number): LoadResult {
    return loadDocument(input, { wire: { maxDiagnostics } as WireLimitOverrides, model: null });
}

// Five members declared twice: the duplicate-member pass produces one finding per repeat.
const MANY_DUPLICATES = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[],"dup":1,"dup":2,"dup":3,"dup":4,"dup":5}';

// A document the engine reports nothing about, so any budget at all is enough to publish it.
const CLEAN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

// Two features the draft does not define: two warnings, and nothing that refuses the read.
const TWO_FEATURE_WARNINGS = '{"schema":"djson","version":2,"layoutMode":"flow","features":["alpha","beta"],"sections":[{"id":"s1","blocks":[]}]}';

// Two undefined features (validator warnings) and one dangling style reference (a semantic error).
const WARNING_THEN_ERROR = '{"schema":"djson","version":2,"layoutMode":"flow","features":["alpha","beta"],"sections":[{"id":"s1","blocks":[{"id":"b1","type":"paragraph","styleId":"missing-style"}]}]}';

// A byte input whose strings carry five sequences the encoding refuses.
function bytesOf(ascii: string): Uint8Array {
    const bytes = new Uint8Array(ascii.length);

    for (let index = 0; index < ascii.length; index += 1) {
        bytes[index] = ascii.charCodeAt(index);
    }

    return bytes;
}

const BAD_BYTES = bytesOf('{"a":"\u00ff\u00ff\u00ff\u00ff\u00ff"}');

describe('wire scanning failures report truncation honestly', () => {
    const roomy = loadDocument(BAD_BYTES, { wire: { maxDiagnostics: 64 } as WireLimitOverrides, model: null });
    const produced = roomy.diagnostics.length;

    test('every scan finding is retained when the budget has room', () => {
        expect(roomy.accepted).toBe(false);
        expect(roomy.truncated).toBe(false);
        expect(codesFor(roomy.diagnostics)).toContain(CODE.invalidUnicode);
    });

    test('a budget exactly the finding count is not truncation', () => {
        const exact = loadDocument(BAD_BYTES, { wire: { maxDiagnostics: produced } as WireLimitOverrides, model: null });
        expect(exact.accepted).toBe(false);
        expect(exact.truncated).toBe(false);
        expect(exact.diagnostics.length).toBe(produced);
    });

    test('one finding past the budget is reported as truncation', () => {
        const tight = loadDocument(BAD_BYTES, { wire: { maxDiagnostics: produced - 1 } as WireLimitOverrides, model: null });
        expect(tight.accepted).toBe(false);
        expect(tight.truncated).toBe(true);
        expect(tight.diagnostics.length).toBe(produced - 1);
    });

    test('the refusal survives even a budget of one', () => {
        const single = loadDocument(BAD_BYTES, { wire: { maxDiagnostics: 1 } as WireLimitOverrides, model: null });
        expect(single.accepted).toBe(false);
        expect(single.truncated).toBe(true);
        expect(single.diagnostics.length).toBe(1);
    });
});

describe('duplicate JSON member refusal reports truncation honestly', () => {
    const roomy = loadWith(MANY_DUPLICATES, 64);
    const produced = roomy.diagnostics.length;

    test('every duplicate finding is retained when the budget has room', () => {
        expect(roomy.truncated).toBe(false);
        expect(codesFor(roomy.diagnostics)).toContain(CODE.duplicateMember);
    });

    test('a budget exactly the finding count is not truncation', () => {
        const exact = loadWith(MANY_DUPLICATES, produced);
        expect(exact.truncated).toBe(false);
        expect(exact.diagnostics.length).toBe(produced);
    });

    test('a budget one short of the finding count is truncation', () => {
        const tight = loadWith(MANY_DUPLICATES, produced - 1);
        expect(tight.accepted).toBe(false);
        expect(tight.truncated).toBe(true);
        expect(tight.diagnostics.length).toBe(produced - 1);
    });
});

describe('canonical validation refusals report truncation honestly', () => {
    const roomy = loadWith(WARNING_THEN_ERROR, 64);
    const produced = roomy.diagnostics.length;

    test('the semantic error is reported when the budget has room', () => {
        expect(roomy.accepted).toBe(false);
        expect(roomy.truncated).toBe(false);
        expect(roomy.classification).toBe('semantic');
        expect(codesFor(roomy.diagnostics)).toContain('validation.dangling-reference');
    });

    test('the same document at its exact budget is not truncation', () => {
        const exact = loadWith(WARNING_THEN_ERROR, produced);
        expect(exact.accepted).toBe(false);
        expect(exact.truncated).toBe(false);
        expect(exact.classification).toBe('semantic');
    });

    test('a budget that hides the semantic error still refuses the document', () => {
        const tight = loadWith(WARNING_THEN_ERROR, 1);
        expect(tight.accepted).toBe(false);
        expect(tight.truncated).toBe(true);
        expect(tight.classification).toBe('structural');
    });

    test('the validator alone distinguishes exact from incomplete reporting', () => {
        const model = loadWith(WARNING_THEN_ERROR, 64).document as DocumentModel;
        const roomyCheck = validateDocument(model, { wire: { maxDiagnostics: 64 } as WireLimitOverrides, model: null });
        const found = roomyCheck.diagnostics.length;
        const exact: ValidationResult = validateDocument(model, { wire: { maxDiagnostics: found } as WireLimitOverrides, model: null });
        const tight: ValidationResult = validateDocument(model, { wire: { maxDiagnostics: found - 1 } as WireLimitOverrides, model: null });
        expect(exact.valid).toBe(false);
        expect(exact.truncated).toBe(false);
        expect(tight.valid).toBe(false);
        expect(tight.truncated).toBe(true);
    });
});

describe('snapshot construction reports truncation honestly', () => {
    const warned = loadWith(TWO_FEATURE_WARNINGS, 64).document as DocumentModel;
    const produced = validateDocument(warned, { wire: { maxDiagnostics: 64 } as WireLimitOverrides, model: null }).diagnostics.length;

    test('every finding is retained when the budget has room', () => {
        const roomy = createSnapshot(warned, { maxDiagnostics: produced } as unknown as SnapshotOptions);
        expect(roomy.ok).toBe(true);
        expect(roomy.truncated).toBe(false);
        expect(roomy.diagnostics.length).toBe(produced);
    });

    test('a snapshot is not published when its reporting was incomplete', () => {
        const tight = createSnapshot(warned, { maxDiagnostics: produced - 1 } as unknown as SnapshotOptions);
        expect(tight.ok).toBe(false);
        expect(tight.snapshot).toBeNull();
        expect(tight.truncated).toBe(true);
        expect(tight.diagnostics.length).toBe(produced - 1);
    });

    test('a clean model publishes at a budget of one', () => {
        const clean = loadWith(CLEAN_DOC, 64).document as DocumentModel;
        const built = createSnapshot(clean, { maxDiagnostics: 1 } as unknown as SnapshotOptions);
        expect(built.ok).toBe(true);
        expect(built.truncated).toBe(false);
    });

    test('an invalid model is refused at a budget of one', () => {
        const broken = loadWith(TWO_FEATURE_WARNINGS, 64).document as DocumentModel;
        broken.meta.created = 'not-a-timestamp';
        const built = createSnapshot(broken, { maxDiagnostics: 1 } as unknown as SnapshotOptions);
        expect(built.ok).toBe(false);
        expect(built.snapshot).toBeNull();
    });
});

describe('serialization keeps the same three states', () => {
    function brokenModel(): DocumentModel {
        const model = loadWith(CLEAN_DOC, 64).document as DocumentModel;
        model.meta.created = 'not-a-timestamp';
        model.meta.modified = 'also-not-a-timestamp';

        return model;
    }

    const roomy = serializeDocument(brokenModel(), { wire: { maxDiagnostics: 64 } as WireLimitOverrides, model: null });
    const produced = roomy.diagnostics.length;

    test('the writer produces more than one finding to bound', () => {
        expect(produced).toBeGreaterThan(1);
        expect(roomy.ok).toBe(false);
        expect(roomy.truncated).toBe(false);
    });

    test('a budget exactly the finding count is not truncation', () => {
        const exact = serializeDocument(brokenModel(), { wire: { maxDiagnostics: produced } as WireLimitOverrides, model: null });
        expect(exact.ok).toBe(false);
        expect(exact.truncated).toBe(false);
        expect(exact.diagnostics.length).toBe(produced);
    });

    test('a budget that drops a finding refuses the write and says so', () => {
        const tight = serializeDocument(brokenModel(), { wire: { maxDiagnostics: produced - 1 } as WireLimitOverrides, model: null });
        expect(tight.ok).toBe(false);
        expect(tight.truncated).toBe(true);
        expect(tight.text).toBe('');
    });

    test('a clean model writes whatever the budget is', () => {
        const clean = loadWith(CLEAN_DOC, 64).document as DocumentModel;
        const written = serializeDocument(clean, { wire: { maxDiagnostics: 1 } as WireLimitOverrides, model: null });
        expect(written.ok).toBe(true);
        expect(written.truncated).toBe(false);
    });
});
