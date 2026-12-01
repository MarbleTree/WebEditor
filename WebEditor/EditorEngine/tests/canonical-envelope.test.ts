// WebEditor-authored tests for the canonical v2 boundary. WebEditor v2 is the first official
// editor and DJSON v2 is the only supported format (ADR-007): the loader, the validator and the
// writer refuse the same non-canonical shapes, and a model assembled at runtime is refused
// exactly like one the compiler would have rejected.
import { describe, test, expect } from 'vitest';
import { loadDocument, serializeDocument, validateDocument } from '../src/api';
import { CODE, Finding } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';

function codesFor(diagnostics: Finding[]): string[] {
    return diagnostics.map((finding) => finding.code);
}

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

function loadModel(input: string): DocumentModel {
    const outcome = loadDocument(input, null);

    if (outcome.document === null) {
        throw new Error('the authored document must load: ' + outcome.classification);
    }

    return outcome.document;
}

// A hand-built model never went through the declared literal types, so the runtime check is the
// only thing that can refuse it.
function asModel(value: unknown): DocumentModel {
    return value as unknown as DocumentModel;
}

function envelopeOf(model: DocumentModel): Record<string, unknown> {
    return model as unknown as Record<string, unknown>;
}

describe('legacy schema identifiers', () => {
    test('a we-content document is refused rather than migrated', () => {
        const outcome = loadDocument('{"schema":"we-content","version":1,"sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('migrationRequired');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.migrationRequired);
        expect(outcome.document === null).toBe(true);
    });

    test('an unknown schema identifier is refused', () => {
        const outcome = loadDocument('{"schema":"other","version":2,"layoutMode":"flow","sections":[]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.envelopeConflict);
    });

    test('a model carrying a legacy schema is refused by the validator', () => {
        const model = loadModel(MIN_DOC);
        envelopeOf(model).schema = 'we-content';
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain('validation.envelopeUnsupported');
    });

    test('a model carrying a legacy schema is refused by the writer', () => {
        const model = loadModel(MIN_DOC);
        envelopeOf(model).schema = 'we-content';
        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
        expect(codesFor(written.diagnostics)).toContain(CODE.writeRefused);
        expect(codesFor(written.diagnostics)).toContain('validation.envelopeUnsupported');
    });
});

describe('document versions', () => {
    test('a version 1 document is refused rather than migrated', () => {
        const outcome = loadDocument('{"schema":"djson","version":1,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('migrationRequired');
    });

    test('a future major version is refused as an unsupported capability', () => {
        const outcome = loadDocument('{"schema":"djson","version":3,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('unsupportedCapability');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.unsupportedCapability);
    });

    test('a version below the canonical one is refused', () => {
        const outcome = loadDocument('{"schema":"djson","version":0,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
    });

    test('a fractional version is refused', () => {
        const outcome = loadDocument('{"schema":"djson","version":2.5,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.envelopeConflict);
    });

    test('a model with a non-canonical version is refused by the validator and the writer', () => {
        const model = loadModel(MIN_DOC);
        envelopeOf(model).version = 1;
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(codesFor(written.diagnostics)).toContain('validation.envelopeUnsupported');
    });
});

describe('layout mode', () => {
    test('paged layout is refused rather than approximated', () => {
        const outcome = loadDocument('{"schema":"djson","version":2,"layoutMode":"paged","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('unsupportedCapability');
    });

    test('fixed layout is refused rather than approximated', () => {
        const outcome = loadDocument('{"schema":"djson","version":2,"layoutMode":"fixed","pages":[{"id":"p1"}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('unsupportedCapability');
    });

    test('a layout mode the draft does not name is refused', () => {
        const outcome = loadDocument('{"schema":"djson","version":2,"layoutMode":"vertical","sections":[]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.envelopeConflict);
    });

    test('the old top-level layout string is not read as a layout mode', () => {
        const outcome = loadDocument('{"schema":"djson","version":2,"layout":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(true);
        const written = serializeDocument(outcome.document as DocumentModel, null);
        expect(written.ok).toBe(true);
        expect(written.text.includes('"layoutMode":"flow"')).toBe(true);
        expect(written.text.includes('"layout":"flow"')).toBe(true);
    });

    test('an absent layout mode keeps the contract default and is written explicitly', () => {
        const outcome = loadDocument('{"schema":"djson","version":2,"sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(true);
        const written = serializeDocument(outcome.document as DocumentModel, null);
        expect(written.ok).toBe(true);
        expect(written.text.includes('"layoutMode":"flow"')).toBe(true);
    });
});

describe('missing canonical envelope properties', () => {
    test('a missing schema is refused', () => {
        const outcome = loadDocument('{"version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.envelopeConflict);
    });

    test('a missing version is refused', () => {
        const outcome = loadDocument('{"schema":"djson","layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.envelopeConflict);
    });

    test('a missing sections array is refused', () => {
        const outcome = loadDocument('{"schema":"djson","version":2,"layoutMode":"flow"}', null);
        expect(outcome.accepted).toBe(false);
        expect(outcome.classification).toBe('structural');
        expect(codesFor(outcome.diagnostics)).toContain(CODE.envelopeConflict);
    });

    test('a model whose sections are not an array is refused', () => {
        const model = loadModel(MIN_DOC);
        envelopeOf(model).sections = 'not-an-array';
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
    });
});

describe('models assembled outside the declared types', () => {
    test('a hand-built non-canonical model is refused', () => {
        const model = asModel({
            schema: 'we-content',
            version: 1,
            minor: 0,
            layout: 'flow',
            features: [],
            meta: {
                title: '', subject: '', description: '', category: '', language: '', created: '', modified: '',
                lastModifiedBy: '', keywords: [], authors: [], revision: 0, custom: [],
            },
            settings: null,
            styles: null,
            numbering: null,
            numberingInstances: null,
            resources: null,
            sections: [],
            x: null,
            unknown: null,
        });

        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain('validation.envelopeUnsupported');

        const written = serializeDocument(model, null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
    });

    test('a model whose envelope values have the wrong runtime type is refused', () => {
        const model = asModel({
            schema: 7,
            version: '2',
            minor: -1,
            layout: null,
            features: 'sections',
            meta: {},
            settings: null,
            styles: null,
            numbering: null,
            numberingInstances: null,
            resources: null,
            sections: null,
            x: null,
            unknown: null,
        });

        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(check.diagnostics.length >= 5).toBe(true);
    });

    test('a canonical model still writes the canonical envelope', () => {
        const written = serializeDocument(loadModel(MIN_DOC), null);
        expect(written.ok).toBe(true);
        expect(written.text.startsWith('{"schema":"djson","version":2,"layoutMode":"flow"')).toBe(true);
    });
});
