// WebEditor-authored tests for resource-limit enforcement. The limits are charged while the
// document is processed, not after: an over-allowance input is refused before its bytes are
// materialised, an over-allowance output is refused while it is being generated, and a
// nonserializable in-memory model is refused instead of exhausting the stack.
import { describe, test, expect } from 'vitest';
import { loadDocument, serializeDocument, validateDocument } from '../src/api';
import { CODE, Finding } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';
import { DomObject, DomArray, DomValue } from '../src/serialization/wire';
import { WireLimitOverrides } from '../src/validation/limits';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding) => finding.code);
}

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

function model(input: string): DocumentModel {
    const outcome = loadDocument(input, null);

    if (outcome.document === null) {
        throw new Error('the authored document must load: ' + outcome.classification);
    }

    return outcome.document;
}

describe('input size boundaries', () => {
    const size = new TextEncoder().encode(MIN_DOC).length;

    test('an input exactly at the allowance is read', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxEncodedBytes: size }, model: null });
        expect(outcome.accepted).toBe(true);
    });

    test('an input one byte above the allowance is refused', () => {
        const outcome = loadDocument(MIN_DOC, { wire: { maxEncodedBytes: size - 1 }, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.oversized]);
    });

    test('a multibyte input is measured in bytes, not code units', () => {
        const text = '{"schema":"djson","version":2,"layoutMode":"flow","vendor":"éééé","sections":[{"id":"s1","blocks":[]}]}';
        const bytes = new TextEncoder().encode(text).length;
        const outcome = loadDocument(text, { wire: { maxEncodedBytes: bytes - 1 }, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.oversized]);
    });

    test('a huge string past its allowance is refused without being encoded', () => {
        const huge = MIN_DOC.slice(0, -1) + ',"vendor":"' + 'x'.repeat(200000) + '"}';
        const outcome = loadDocument(huge, { wire: { maxEncodedBytes: 256 }, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.oversized]);
    });

    test('a byte array input is measured the same way', () => {
        const bytes = new TextEncoder().encode(MIN_DOC);
        const outcome = loadDocument(bytes, { wire: { maxEncodedBytes: bytes.length - 1 }, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.oversized]);
    });
});

describe('output size boundaries', () => {
    const canonical = serializeDocument(model(MIN_DOC), null);

    test('an output allowance exactly the canonical size is written', () => {
        const written = serializeDocument(model(MIN_DOC), { wire: { maxEncodedBytes: canonical.text.length }, model: null });
        expect(written.ok).toBe(true);
        expect(written.text).toBe(canonical.text);
    });

    test('an output allowance one byte short refuses without emitting partial JSON', () => {
        const written = serializeDocument(model(MIN_DOC), { wire: { maxEncodedBytes: canonical.text.length - 1 }, model: null });
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics)).toContain(CODE.outputOversized);
    });

    test('a multibyte preserved value is counted in bytes on the write', () => {
        const authored = '{"schema":"djson","version":2,"layoutMode":"flow","vendor":"' + 'é'.repeat(64) + '","sections":[{"id":"s1","blocks":[]}]}';
        const written = serializeDocument(model(authored), { wire: { maxEncodedBytes: 128 }, model: null });
        expect(written.ok).toBe(false);
        expect(codesFor(written.diagnostics)).toContain(CODE.outputOversized);
    });

    test('an extreme exponent is preserved as a lexeme rather than expanded to fit a limit', () => {
        const authored = '{"schema":"djson","version":2,"layoutMode":"flow","vendor":{"huge":1e2000000000},"sections":[{"id":"s1","blocks":[]}]}';
        const written = serializeDocument(model(authored), { wire: { maxEncodedBytes: 256 }, model: null });
        expect(written.ok).toBe(true);
        expect(written.text.includes('"huge":1e2000000000')).toBe(true);
        expect(written.text.length < 200).toBe(true);
    });
});

describe('nesting boundaries', () => {
    const nested = '{"schema":"djson","version":2,"layoutMode":"flow","vendor":{"a":{"b":{"c":1}}},"sections":[{"id":"s1","blocks":[]}]}';

    test('an allowance exactly the nesting the document uses is read', () => {
        const outcome = loadDocument(nested, { wire: { maxNestingDepth: 4 }, model: null });
        expect(outcome.accepted).toBe(true);
    });

    test('one level past the allowance is refused', () => {
        const outcome = loadDocument(nested, { wire: { maxNestingDepth: 3 }, model: null });
        expect(outcome.accepted).toBe(false);
        expect(codesFor(outcome.diagnostics)).toContain(CODE.tooDeep);
    });

    test('the canonical write refuses a model that nests past the allowance', () => {
        const written = serializeDocument(model(nested), { wire: { maxNestingDepth: 3 }, model: null });
        expect(written.ok).toBe(false);
        expect(codesFor(written.diagnostics)).toContain(CODE.tooDeep);
    });
});

describe('diagnostic collection limits', () => {
    const many = '{"schema":"djson","version":2,"layoutMode":"flow","features":["notes","comments","tracked-changes","fixed-layout","east-asian","math"],"sections":[{"id":"s1","blocks":[]}]}';

    test('a budget exactly the number of findings retains them all', () => {
        const outcome = loadDocument(many, { wire: { maxDiagnostics: 6 }, model: null });
        expect(outcome.truncated).toBe(false);
        expect(outcome.diagnostics.length).toBe(6);
        expect(outcome.accepted).toBe(true);
    });

    test('a budget one short of the findings reports truncation', () => {
        const outcome = loadDocument(many, { wire: { maxDiagnostics: 5 }, model: null });
        expect(outcome.truncated).toBe(true);
        expect(outcome.diagnostics.length).toBe(5);
        expect(outcome.accepted).toBe(false);
    });

    test('validation charges the budget while it walks, not after', () => {
        const authored = '{"schema":"djson","version":2,"layoutMode":"flow","features":["alpha","beta","gamma","delta"],"sections":[{"id":"s1","blocks":[]}]}';
        const check = validateDocument(model(authored), { wire: { maxDiagnostics: 3 }, model: null });
        expect(check.diagnostics.length).toBe(3);
        expect(check.truncated).toBe(true);
        expect(check.valid).toBe(false);
    });
});

describe('malformed in-memory models', () => {
    test('a cyclic preserved payload is refused without exhausting the stack', () => {
        const cycle: DomObject = { kind: 'object', members: new Map<string, DomValue>() };
        cycle.members.set('self', cycle);

        const model = loadDocument(MIN_DOC, null).document as DocumentModel;
        (model as unknown as Record<string, unknown>).unknown = new Map<string, unknown>([['loop', cycle]]);

        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics)).toContain(CODE.writeRefused);
    });

    test('a self-referencing array is refused without exhausting the stack', () => {
        const loop: DomArray = { kind: 'array', items: [] };
        loop.items.push(loop);

        const model = loadDocument(MIN_DOC, null).document as DocumentModel;
        (model as unknown as Record<string, unknown>).unknown = new Map<string, unknown>([['loop', loop]]);

        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
    });

    test('a preserved payload past the raw-JSON allowance is refused', () => {
        const model = loadDocument(MIN_DOC, null).document as DocumentModel;
        let deep: unknown = { kind: 'string', value: 'deep' };

        for (let level = 0; level < 200; level += 1) {
            deep = { kind: 'object', members: new Map<string, unknown>([['nested', deep]]) };
        }

        (model as unknown as Record<string, unknown>).unknown = new Map<string, unknown>([['deep', deep]]);

        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
    });
});
