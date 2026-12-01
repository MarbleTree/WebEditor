// WebEditor-authored tests for diagnostic truncation. A diagnostic budget is a reporting limit,
// not a licence to forget: when any stage cannot retain one of its findings, validity is unknown
// and the document is refused. The binding context records truncation independently of the merged
// collection, so these tests pin that the fact survives the merge.
import { describe, test, expect } from 'vitest';
import { loadDocument, serializeDocument, validateDocument } from '../src/api';
import { CODE, Finding } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';
import { WireLimitOverrides } from '../src/validation/limits';
import { LoadResult } from '../src/api';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding) => finding.code);
}

function wireWith(maxDiagnostics: number): WireLimitOverrides {
    return { maxDiagnostics };
}

function loadWith(input: string, maxDiagnostics: number): LoadResult {
    return loadDocument(input, { wire: wireWith(maxDiagnostics), model: null });
}

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

// Two declared capabilities the M1 profile defers: the binder warns about each of them, and a
// warning is not an error, so a document that only warns would be accepted if the dropped
// warning were invisible.
const TWO_WARNINGS = '{"schema":"djson","version":2,"layoutMode":"flow","features":["notes","comments"],"sections":[{"id":"s1","blocks":[]}]}';
const THREE_WARNINGS = '{"schema":"djson","version":2,"layoutMode":"flow","features":["notes","comments","tracked-changes"],"sections":[{"id":"s1","blocks":[]}]}';

// Two features the draft does not define (a warning the validator reports first) and one dangling
// style reference (a semantic error reported later).
const WARNING_THEN_ERROR = '{"schema":"djson","version":2,"layoutMode":"flow","features":["alpha","beta"],"sections":[{"id":"s1","blocks":[{"id":"b1","type":"paragraph","styleId":"missing-style"}]}]}';

// A deferred capability the binder warns about and an unknown feature the validator warns about:
// two stages that each report within the budget, whose merged collection still has to be bounded.
const TWO_STAGES = '{"schema":"djson","version":2,"layoutMode":"flow","features":["notes","alpha"],"sections":[{"id":"s1","blocks":[]}]}';

// Loads cleanly (warnings only), so the model can be reached and then made invalid in memory.
const WARNING_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","features":["notes","alpha"],"sections":[{"id":"s1","blocks":[]}]}';

describe('warnings fill the budget before a structural error', () => {
    test('a dropped binder finding still refuses the read', () => {
        const outcome = loadWith(TWO_WARNINGS, 1);
        expect(outcome.accepted).toBe(false);
        expect(outcome.truncated).toBe(true);
        expect(outcome.diagnostics.length).toBe(1);
        expect(outcome.diagnostics[0].severity).toBe('warning');
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.unsupportedCapability]);
    });

    test('the same document fits a budget of two and is accepted', () => {
        const outcome = loadWith(TWO_WARNINGS, 2);
        expect(outcome.accepted).toBe(true);
        expect(outcome.truncated).toBe(false);
        expect(outcome.diagnostics.length).toBe(2);
        expect(outcome.classification).toBe('accepted');
    });
});

describe('warnings fill the budget before a semantic error', () => {
    test('a semantic error behind a full budget is refused', () => {
        const outcome = loadWith(WARNING_THEN_ERROR, 1);
        expect(outcome.accepted).toBe(false);
        expect(outcome.truncated).toBe(true);
        expect(outcome.diagnostics.length).toBe(1);
        expect(codesFor(outcome.diagnostics)).toEqual(['validation.featureUnknown']);
        expect(outcome.classification).toBe('structural');
    });

    test('the same document with room for both findings reports the semantic error', () => {
        const outcome = loadWith(WARNING_THEN_ERROR, 4);
        expect(outcome.accepted).toBe(false);
        expect(outcome.truncated).toBe(false);
        expect(outcome.diagnostics.length).toBe(3);
        expect(codesFor(outcome.diagnostics)).toContain('validation.dangling-reference');
        expect(outcome.classification).toBe('semantic');
    });
});

describe('several stages exhaust their budgets', () => {
    test('a binder finding and a validator finding compete for one budget', () => {
        const outcome = loadWith(TWO_STAGES, 1);
        expect(outcome.accepted).toBe(false);
        expect(outcome.truncated).toBe(true);
        expect(outcome.diagnostics.length).toBe(1);
    });

    test('the same document with room for both stages is accepted', () => {
        const outcome = loadWith(TWO_STAGES, 2);
        expect(outcome.accepted).toBe(true);
        expect(outcome.truncated).toBe(false);
        expect(outcome.diagnostics.length).toBe(2);
    });

    test('a stage that fills the budget exactly is not truncation', () => {
        const outcome = loadWith(THREE_WARNINGS, 3);
        expect(outcome.accepted).toBe(true);
        expect(outcome.truncated).toBe(false);
        expect(outcome.diagnostics.length).toBe(3);
    });

    test('one finding past the budget is truncation', () => {
        const outcome = loadWith(THREE_WARNINGS, 2);
        expect(outcome.accepted).toBe(false);
        expect(outcome.truncated).toBe(true);
        expect(outcome.diagnostics.length).toBe(2);
    });
});

describe('a valid document still reports nonfatal diagnostics', () => {
    test('warnings within the budget do not refuse a valid document', () => {
        const outcome = loadWith(TWO_WARNINGS, 64);
        expect(outcome.accepted).toBe(true);
        expect(outcome.classification).toBe('accepted');
        expect(outcome.diagnostics.every((finding) => finding.severity === 'warning')).toBe(true);
    });

    test('a clean document with a budget of one is accepted', () => {
        const outcome = loadWith(MIN_DOC, 1);
        expect(outcome.accepted).toBe(true);
        expect(outcome.truncated).toBe(false);
        expect(outcome.diagnostics.length).toBe(0);
    });
});

describe('truncation during serialization', () => {
    function invalidModel(): DocumentModel {
        const model = loadDocument(WARNING_DOC, { wire: wireWith(64), model: null }).document as DocumentModel;

        model.meta.created = 'not-a-timestamp';

        return model;
    }

    test('an invalid model is refused even when its error finding is dropped', () => {
        const model = invalidModel();
        const written = serializeDocument(model, { wire: wireWith(1), model: null });
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics)).toContain(CODE.writeRefused);
    });

    test('the validator alone reports the truncation of an invalid model', () => {
        const model = invalidModel();
        const check = validateDocument(model, { wire: wireWith(1), model: null });
        expect(check.valid).toBe(false);
        expect(check.truncated).toBe(true);
        expect(check.diagnostics.length).toBe(1);
    });

    test('a valid model with a full warning budget still writes', () => {
        const model = loadDocument(TWO_WARNINGS, null).document as DocumentModel;
        const written = serializeDocument(model, { wire: wireWith(2), model: null });
        expect(written.ok).toBe(true);
    });
});
