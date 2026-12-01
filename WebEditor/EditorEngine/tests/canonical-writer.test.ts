// WebEditor-authored tests for the canonical writer. They pin the stability contract (a write is
// a pure function of the model, and a reloaded model writes the same bytes) and the refusal
// contract (an invalid model is never emitted).

import { describe, test, expect } from 'vitest';
import { loadDocument, serializeDocument, validateDocument } from '../src/api';
import { CODE, Finding } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding) => finding.code);
}

function modelOf(input: string): DocumentModel {
    const outcome = loadDocument(input, null);

    if (outcome.document === null) {
        throw new Error('the authored document must load: ' + outcome.classification);
    }

    return outcome.document;
}

function modelFromOutcome(outcome: { document: DocumentModel | null; classification: string }): DocumentModel {
    if (outcome.document === null) {
        throw new Error('the authored document must load: ' + outcome.classification);
    }

    return outcome.document;
}

// A flow document whose single paragraph block carries one unknown property; the boundary
// tests mutate the resulting model, so they need a model that already loads.
function withVendor(vendor: string): string {
    return '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[{"id":"b1","type":"paragraph","styleId":null,' + vendor + '}]}]}';
}

describe('canonical stability', () => {
    const source = '{\n  "schema": "djson",\n  "version": 2,\n  "layoutMode": "flow",\n  "sections": [\n    { "id": "s1", "blocks": [] }\n  ]\n}';

    test('a write is a pure function of the model', () => {
        const model = modelOf(source);
        const first = serializeDocument(model, null);
        const second = serializeDocument(model, null);
        const third = serializeDocument(model, null);
        expect(first.ok).toBe(true);
        expect(first.text).toBe(second.text);
        expect(second.text).toBe(third.text);
    });

    test('canonical output carries none of the source formatting', () => {
        const written = serializeDocument(modelOf(source), null);
        expect(written.ok).toBe(true);
        expect(written.text.includes('\n')).toBe(false);
        expect(written.text.includes('\t')).toBe(false);
        expect(written.text.includes(': ')).toBe(false);
        expect(written.text.startsWith('{"schema":"djson","version":2,"layoutMode":"flow"')).toBe(true);
    });

    test('load, write, reload, write is idempotent', () => {
        const authored = withVendor('"vendor":{"kept":[1,"two",true,null,{"deep":{"deeper":1e401}}]}');
        const first = serializeDocument(modelOf(authored), null);
        expect(first.ok).toBe(true);
        const reloaded = loadDocument(first.text, null);
        expect(reloaded.accepted).toBe(true);
        const second = serializeDocument(modelFromOutcome(reloaded), null);
        expect(second.ok).toBe(true);
        expect(second.text).toBe(first.text);
    });

    test('the canonical member order is fixed regardless of authored order', () => {
        const reversed = '{"sections":[{"id":"s1","blocks":[]}],"layoutMode":"flow","version":2,"schema":"djson"}';
        const written = serializeDocument(modelOf(reversed), null);
        expect(written.ok).toBe(true);
        expect(written.text.startsWith('{"schema":"djson","version":2,"layoutMode":"flow","sections"')).toBe(true);
    });
});

describe('invalid models are refused', () => {
    test('an unknown block type is refused rather than emitted', () => {
        const model = modelOf(withVendor('"vendor":{}'));
        model.sections[0].blocks[0].type = 'not-a-block';
        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics)).toEqual([CODE.writeRefused, 'validation.blockTypeUnknown']);
    });

    test('a duplicated content id is refused rather than emitted', () => {
        const model = modelOf(withVendor('"vendor":{}'));
        model.sections[0].blocks[0].id = 's1';
        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics)).toContain(CODE.writeRefused);
        expect(codesFor(written.diagnostics)).toContain('validation.duplicateId');
    });

    test('a dangling style reference is refused rather than emitted', () => {
        const model = modelOf(withVendor('"vendor":{}'));
        model.sections[0].blocks[0].styleId = 'missing-style';
        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics)).toContain('validation.dangling-reference');
    });

    test('a non-finite length has no JSON form and is refused', () => {
        const model = modelOf('{"schema":"djson","version":2,"layoutMode":"flow","settings":{"defaultTabStop":12},"sections":[{"id":"s1","blocks":[]}]}');

        if (model.settings !== null && model.settings.defaultTabStop !== null) {
            model.settings.defaultTabStop.value = Number.POSITIVE_INFINITY;
        }

        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics).some((code) => code === CODE.writeRefused || code === CODE.nonFiniteNumber)).toBe(true);
    });

    test('validateDocument reports the same invalidity as the writer', () => {
        const model = modelOf(withVendor('"vendor":{}'));
        model.sections[0].blocks[0].type = 'not-a-block';
        const validation = validateDocument(model, null);
        expect(validation.valid).toBe(false);
        expect(codesFor(validation.diagnostics)).toContain('validation.blockTypeUnknown');
    });
});

describe('preservation through the writer', () => {
    test('unknown content survives at every supported level', () => {
        const authored = '{"schema":"djson","version":2,"layoutMode":"flow","vendorEnvelope":{"a":1},"settings":{"vendorSetting":{"b":"two"}},"sections":[{"id":"s1","vendorSection":{"c":true},"blocks":[{"id":"b1","type":"paragraph","vendorBlock":null,"content":[{"text":"x","vendorRun":[1e401],"marks":[{"type":"bold","vendorMark":{"d":9007199254740993}}]}]}]}]}';
        const written = serializeDocument(modelOf(authored), null);
        expect(written.ok).toBe(true);
        expect(written.text).toContain('"vendorEnvelope":{"a":1}');
        expect(written.text).toContain('"vendorSetting":{"b":"two"}');
        expect(written.text).toContain('"vendorSection":{"c":true}');
        expect(written.text).toContain('"vendorBlock":null');
        expect(written.text).toContain('"vendorRun":[1e401]');
        expect(written.text).toContain('"vendorMark":{"d":9007199254740993}');
    });

    test('a preserved explicit null stays distinct from an absent property', () => {
        const written = serializeDocument(modelOf(withVendor('"vendorExplicit":null,"vendorAbsent":1')), null);
        expect(written.ok).toBe(true);
        expect(written.text.includes('"vendorExplicit":null')).toBe(true);

        const absent = serializeDocument(modelOf(withVendor('"vendorAbsent":1')), null);
        expect(absent.ok).toBe(true);
        expect(absent.text.includes('"vendorExplicit"')).toBe(false);
    });

    test('a known optional field the model holds as null is not invented on the wire', () => {
        const written = serializeDocument(modelOf(withVendor('"vendor":{}')), null);
        expect(written.ok).toBe(true);
        expect(written.text.includes('"styleId"')).toBe(false);
    });

    test('an authored false inside preserved content is kept', () => {
        const authored = withVendor('"vendor":{"off":false,"none":null}');
        const written = serializeDocument(modelOf(authored), null);
        expect(written.ok).toBe(true);
        expect(written.text.includes('"off":false')).toBe(true);
        expect(written.text.includes('"none":null')).toBe(true);
    });

    test('a known boolean whose authored value is the upstream default is not re-emitted', () => {
        const authored = '{"schema":"djson","version":2,"layoutMode":"flow","settings":{"defaultLanguage":"en-US","trackRevisions":false},"sections":[{"id":"s1","blocks":[]}]}';
        const first = serializeDocument(modelOf(authored), null);
        expect(first.ok).toBe(true);
        expect(first.text.includes('"trackRevisions"')).toBe(false);

        const second = serializeDocument(modelOf(first.text), null);
        expect(second.ok).toBe(true);
        expect(second.text).toBe(first.text);
    });

    test('collection order is preserved', () => {
        const authored = '{"schema":"djson","version":2,"layoutMode":"flow","features":["sections","styles"],"sections":[{"id":"s2","blocks":[]},{"id":"s1","blocks":[]}]}';
        const written = serializeDocument(modelOf(authored), null);
        expect(written.ok).toBe(true);
        expect(written.text.includes('"features":["sections","styles"]')).toBe(true);
        expect(written.text.includes('"s2"')).toBe(true);
        expect(written.text.indexOf('"s2"') < written.text.indexOf('"s1"')).toBe(true);
    });

    test('no derived editor state reaches the wire', () => {
        const written = serializeDocument(modelOf(withVendor('"vendor":{}')), null);
        expect(written.ok).toBe(true);
        expect(written.text.includes('selection')).toBe(false);
        expect(written.text.includes('history')).toBe(false);
        expect(written.text.includes('revision')).toBe(false);
    });
});
