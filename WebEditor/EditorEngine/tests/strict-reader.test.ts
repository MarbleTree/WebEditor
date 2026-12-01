// WebEditor-authored tests for the strict reader. These are NOT upstream fixtures: they probe the
// reader behaviours the shared corpus under-tests, namely numeric lexeme refusal, opaque extreme
// numerics, duplicate detection through escaped names, Unicode integrity, prototype-named keys,
// limit boundaries and the diagnostic budget.

import { describe, test, expect } from 'vitest';
import { loadDocument, serializeDocument } from '../src/api';
import { CODE, Finding } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';
import { WireLimits } from '../src/validation/limits';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding) => finding.code);
}

function modelOf(outcome: { document: DocumentModel | null; classification: string }): DocumentModel {
    if (outcome.document === null) {
        throw new Error('the authored document must load: ' + outcome.classification);
    }

    return outcome.document;
}

// The smallest document the approved profile accepts: one section with no blocks.
const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

// The minimal document with one extra envelope-level member, which the binder carries as unknown.
function withVendor(vendor: string): string {
    return MIN_DOC.slice(0, MIN_DOC.length - 1) + ',' + vendor + '}';
}

function csv(count: number): string {
    let out = '';

    for (let index = 0; index < count; index += 1) {
        out += (index === 0 ? '' : ',') + String(index);
    }

    return out;
}

function lexicalOnly(outcome: { accepted: boolean; classification: string; diagnostics: Finding[] }): void {
    expect(outcome.accepted).toBe(false);
    expect(outcome.classification).toBe('syntax');
    expect(outcome.diagnostics.length > 0).toBe(true);
    expect(codesFor(outcome.diagnostics).every((code) => code === CODE.syntax)).toBe(true);
}

describe('strict numeric lexemes', () => {
    test('a number with a leading zero is refused', () => {
        lexicalOnly(loadDocument(withVendor('"vendor":010'), null));
    });

    test('a number with no digits after its decimal point is refused', () => {
        lexicalOnly(loadDocument(withVendor('"vendor":1.'), null));
    });

    test('a number with no digits after its exponent marker is refused', () => {
        lexicalOnly(loadDocument(withVendor('"vendor":1e'), null));
    });

    test('a number with a leading plus is refused', () => {
        lexicalOnly(loadDocument(withVendor('"vendor":+1'), null));
    });

    test('a document cut off inside a number is refused as syntax', () => {
        lexicalOnly(loadDocument(withVendor('"vendor":1').slice(0, -1), null));
    });

    test('a number in an exponent beyond the finite range still reads', () => {
        const outcome = loadDocument(withVendor('"vendor":{"big":1e401,"under":1e-400}'), null);
        expect(outcome.accepted).toBe(true);
        expect(outcome.classification).toBe('accepted');
    });
});

describe('opaque extreme numerics', () => {
    const opaque = withVendor('"vendor":{"big":1e401,"under":1e-400,"exact":9007199254740993,"padded":1e000000000000000000401,"neg":-1.5e-300}');

    test('extreme opaque values load without overflow or underflow', () => {
        const outcome = loadDocument(opaque, null);
        expect(outcome.accepted).toBe(true);
        expect(outcome.classification).toBe('accepted');
    });

    test('extreme opaque values keep their authored lexemes on the canonical write', () => {
        const written = serializeDocument(modelOf(loadDocument(opaque, null)), null);
        expect(written.ok).toBe(true);
        expect(written.text).toContain('"big":1e401');
        expect(written.text).toContain('"under":1e-400');
        expect(written.text).toContain('"exact":9007199254740993');
        expect(written.text).toContain('"padded":1e000000000000000000401');
        expect(written.text).toContain('"neg":-1.5e-300');
    });

    test('an extreme exponent is not expanded into an unbounded literal', () => {
        const outcome = loadDocument(withVendor('"vendor":{"huge":1e2000000000}'), null);
        expect(outcome.accepted).toBe(true);
        const written = serializeDocument(modelOf(outcome), null);
        expect(written.ok).toBe(true);
        expect(written.text.length < 400).toBe(true);
        expect(written.text).toContain('"huge":1e2000000000');
    });

    test('nested unknown numerics keep their lexemes at every depth', () => {
        const outcome = loadDocument(withVendor('"vendor":{"a":{"b":[1e400,{"c":9007199254740993},1e-400]}}'), null);
        expect(outcome.accepted).toBe(true);
        const written = serializeDocument(modelOf(outcome), null);
        expect(written.ok).toBe(true);
        expect(written.text).toContain('"a":{"b":[1e400,{"c":9007199254740993},1e-400]}');
    });
});

describe('duplicate member detection', () => {
    test('an escaped spelling of a name already present is a duplicate', () => {
        const outcome = loadDocument(withVendor('"s\\u0063hema":"other"'), null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.duplicateMember]);
    });

    test('duplicates are found before the envelope is bound', () => {
        const outcome = loadDocument('{"schema":"we-content","schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.duplicateMember]);
    });

    test('duplicates inside a nested unknown object are found', () => {
        const outcome = loadDocument(withVendor('"vendor":{"a":{"b":1,"b":2}}'), null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.duplicateMember]);
    });

    test('the same name in two different objects stays legal', () => {
        const outcome = loadDocument(withVendor('"vendor":{"a":{"id":1},"b":{"id":2}}'), null);
        expect(outcome.accepted).toBe(true);
        expect(outcome.classification).toBe('accepted');
    });
});

describe('unicode integrity', () => {
    test('an unpaired surrogate in the encoded bytes is refused', () => {
        const head = Array.from(new TextEncoder().encode(withVendor('"a":"').slice(0, -1)));
        const tail = Array.from(new TextEncoder().encode('"}'));
        const bytes = new Uint8Array(head.concat([0xed, 0xa0, 0x40], tail));

        const outcome = loadDocument(bytes, null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('syntax');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.invalidUnicode);
    });

    test('an unpaired surrogate reaching a string entry point is refused', () => {
        const outcome = loadDocument('{"a":"\ud800"}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('syntax');
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.invalidUnicode]);
    });

    test('a valid surrogate pair is preserved rather than normalised', () => {
        const outcome = loadDocument(withVendor('"vendor":{"face":"\ud83d\ude00"}'), null);
        expect(outcome.accepted).toBe(true);
        const written = serializeDocument(modelOf(outcome), null);
        expect(written.ok).toBe(true);
        expect(written.text).toContain('\ud83d\ude00');
    });

    test('a lone low surrogate is refused', () => {
        const outcome = loadDocument('{"a":"\udc00"}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('syntax');
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.invalidUnicode]);
    });
});

describe('prototype safety', () => {
    const hostile = withVendor('"vendor":{"__proto__":{"polluted":1},"constructor":{"polluted":1},"prototype":{"polluted":1}}');

    test('prototype-named keys are carried as data', () => {
        const outcome = loadDocument(hostile, null);
        expect(outcome.accepted).toBe(true);
        const written = serializeDocument(modelOf(outcome), null);
        expect(written.ok).toBe(true);
        expect(written.text).toContain('"__proto__"');
        expect(written.text).toContain('"constructor"');
        expect(written.text).toContain('"prototype"');
    });

    test('no read pollutes Object.prototype', () => {
        loadDocument(hostile, null);
        expect(Object.prototype.hasOwnProperty('polluted')).toBe(false);
        expect(Object.prototype.hasOwnProperty('vendor')).toBe(false);
        expect(({} as Record<string, unknown>)['polluted'] === undefined).toBe(true);
    });

    test('a hostile key round-trips without becoming reachable', () => {
        const outcome = loadDocument(hostile, null);
        const written = serializeDocument(modelOf(outcome), null);
        const again = loadDocument(written.text, null);
        expect(again.accepted).toBe(true);
        expect(again.classification).toBe('accepted');
        expect(({} as Record<string, unknown>)['polluted'] === undefined).toBe(true);
    });
});

describe('limit boundaries', () => {
    const size = new TextEncoder().encode(MIN_DOC).length;

    test('an allowance exactly the encoded size is accepted', () => {
        const wire: WireLimits = { maxEncodedBytes: size, maxNestingDepth: 256, maxDiagnostics: 64 };
        const outcome = loadDocument(MIN_DOC, { wire, model: null, policyMode: 'canonicalV2' });
        expect(outcome.accepted).toBe(true);
        expect(outcome.classification).toBe('accepted');
    });

    test('one byte over the allowance is refused before the input is parsed', () => {
        const wire: WireLimits = { maxEncodedBytes: size - 1, maxNestingDepth: 256, maxDiagnostics: 64 };
        const outcome = loadDocument(MIN_DOC, { wire, model: null, policyMode: 'canonicalV2' });
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.oversized]);
    });

    test('the nesting allowance counts the root object as one level', () => {
        const nested = withVendor('"vendor":{"a":{"b":1}}');
        const allowed: WireLimits = { maxEncodedBytes: 67108864, maxNestingDepth: 4, maxDiagnostics: 64 };
        const refused: WireLimits = { maxEncodedBytes: 67108864, maxNestingDepth: 3, maxDiagnostics: 64 };

        expect(loadDocument(nested, { wire: allowed, model: null, policyMode: 'canonicalV2' }).accepted).toBe(true);

        const tooDeep = loadDocument(nested, { wire: refused, model: null, policyMode: 'canonicalV2' });
        expect(tooDeep.accepted).toBe(false);
        expect(tooDeep.classification).toBe('structural');
        expect(codesFor(tooDeep.diagnostics)).toContain(CODE.tooDeep);
    });

    test('a raw-JSON payload beyond the allowance is refused rather than kept', () => {
        const outcome = loadDocument(withVendor('"vendor":[' + csv(4097) + ']'), null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toEqual([CODE.limitExceeded]);
    });
});

describe('diagnostic budget', () => {
    const crowded = withVendor('"a":1,"a":2,"b":1,"b":2');

    test('a budget of one reports a single finding and refuses the read', () => {
        const wire: WireLimits = { maxEncodedBytes: 67108864, maxNestingDepth: 256, maxDiagnostics: 1 };
        const outcome = loadDocument(crowded, { wire, model: null, policyMode: 'canonicalV2' });
        expect(outcome.diagnostics.length).toBe(1);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
    });

    test('a budget of one still accepts a document with nothing to report', () => {
        const wire: WireLimits = { maxEncodedBytes: 67108864, maxNestingDepth: 256, maxDiagnostics: 1 };
        const outcome = loadDocument(withVendor('"vendor":{"a":1}'), { wire, model: null, policyMode: 'canonicalV2' });
        expect(outcome.accepted).toBe(true);
        expect(outcome.diagnostics.length <= 1).toBe(true);
    });
});
