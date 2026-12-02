// WE-M1.2 (R1-F01): the canonical model boundary gate.
//
// A model can arrive from a host that never saw the declared TypeScript types, so every public
// model operation runs the shape gate before it dereferences anything. These tests hold that
// boundary honest: a malformed root, section, block, inline, registry or extension structure is
// refused with an existing diagnostic code, the refusal is predictable rather than a TypeError
// escaping from part way through a walk, and nothing about a malformed model is normalised into
// something the writer would then accept.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, serializeDocument, validateDocument } from '../src/api';
import { Finding } from '../src/validation/diagnostics';
import { DocumentModel, SectionModel, BlockModel, InlineItemModel } from '../src/model/kinds';
import { DomObject, DomValue } from '../src/serialization/wire';
import { checkModelShape, ShapeFaultSink } from '../src/validation/model-shape';
import { defaultModelLimits } from '../src/validation/limits';

// The gate charges codes from the validator's own vocabulary; the engine exposes them as strings.
const ENVELOPE = 'validation.envelopeUnsupported';
const CYCLE = 'validation.cycleDetected';
const LIMIT = 'validation.limit-exceeded';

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

// A fixture model is the richest canonical shape the pinned profile can hold; the tests below
// damage one field of it at a time.
function fixtureModel(name: string): DocumentModel {
    const outcome = loadDocument(fixtureText(name), null);

    if (outcome.document === null) {
        throw new Error('the fixture document must load: ' + name);
    }

    return outcome.document;
}

function fixtureText(name: string): string {
    let dir = process.cwd();

    for (let step = 0; step < 8; step += 1) {
        const candidate = join(dir, 'fixtures', 'upstream', 'djson-v2-m2', name + '.json');

        if (existsSync(candidate)) {
            return readFileSync(candidate, 'utf8');
        }

        dir = dirname(dir);
    }

    throw new Error('the fixture ' + name + ' is not present');
}

function asModel(value: unknown): DocumentModel {
    return value as unknown as DocumentModel;
}

function fieldsOf(value: unknown): Record<string, unknown> {
    return value as unknown as Record<string, unknown>;
}

function sectionsOf(model: DocumentModel): SectionModel[] {
    return fieldsOf(model).sections as unknown as SectionModel[];
}

function blocksOf(model: DocumentModel): BlockModel[] {
    return sectionsOf(model)[0].blocks as unknown as BlockModel[];
}

function envelopeSet(model: DocumentModel, name: string, value: unknown): DocumentModel {
    fieldsOf(model)[name] = value;
    return model;
}

// A canonical block straight from the loader, so a chain built from it is malformed only in the
// way the test intends (depth or size), not in shape.
const BLOCK_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[{"id":"b1","type":"paragraph","content":[]}]}]}';

function freshBlock(): BlockModel {
    return blocksOf(loadModel(BLOCK_DOC))[0];
}

// The gate on its own, so a test can name what the boundary decided rather than what the whole
// validator decided on top of it.
function gateCodes(model: unknown): { ok: boolean; codes: string[] } {
    const codes: string[] = [];
    const sink: ShapeFaultSink = {
        add: (code: string, severity: string, message: string, path: string | null) => {
            codes.push(code);
        },
    };
    const ok = checkModelShape(model, sink, defaultModelLimits());
    return { ok, codes };
}

describe('a malformed root is refused before its properties are read', () => {
    test('a null root is refused', () => {
        const check = validateDocument(asModel(null), null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a root that is a primitive is refused', () => {
        const check = validateDocument(asModel(42), null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a root that is an array is refused', () => {
        const check = validateDocument(asModel([]), null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a root missing the metadata object is refused', () => {
        const model = loadModel(MIN_DOC);
        delete fieldsOf(model).meta;
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a root whose metadata is undefined rather than null is refused', () => {
        const model = envelopeSet(loadModel(MIN_DOC), 'meta', undefined);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a root carrying a property the model does not define is refused', () => {
        const model = envelopeSet(loadModel(MIN_DOC), 'surprise', true);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('the writer refuses the same malformed roots', () => {
        const written = serializeDocument(asModel(null), null);
        expect(written.ok).toBe(false);
        expect(written.text).toBe('');
    });
});

describe('malformed sections, blocks and containers', () => {
    test('a section that is null is refused', () => {
        const model = loadModel(MIN_DOC);
        sectionsOf(model)[0] = null as unknown as SectionModel;
        expect(validateDocument(model, null).valid).toBe(false);
    });

    test('a section whose block container is not an array is refused', () => {
        const model = loadModel(MIN_DOC);
        fieldsOf(sectionsOf(model)[0]).blocks = 'not-an-array';
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a block that is null is refused', () => {
        const model = fixtureModel('accept-paragraph-runs-marks');
        blocksOf(model).push(null as unknown as BlockModel);
        expect(validateDocument(model, null).valid).toBe(false);
    });

    test('a block missing its type is refused', () => {
        const model = fixtureModel('accept-paragraph-runs-marks');
        delete fieldsOf(blocksOf(model)[0]).type;
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a block whose inline container is not an array is refused', () => {
        const model = fixtureModel('accept-paragraph-runs-marks');
        fieldsOf(blocksOf(model)[0]).content = { length: 0 };
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a nested block container holding a malformed block is refused', () => {
        const model = fixtureModel('accept-table-columns-spans');
        const block = blocksOf(model)[0];
        block.blocks.push({} as unknown as BlockModel);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });
});

describe('malformed inline content and marks', () => {
    test('an inline item that is null is refused', () => {
        const model = fixtureModel('accept-paragraph-runs-marks');
        const content = fieldsOf(blocksOf(model)[0]).content as unknown as InlineItemModel[];
        content.push(null as unknown as InlineItemModel);
        expect(validateDocument(model, null).valid).toBe(false);
    });

    test('an inline item whose marks are not an array is refused', () => {
        const model = fixtureModel('accept-paragraph-runs-marks');
        const content = fieldsOf(blocksOf(model)[0]).content as unknown as InlineItemModel[];
        fieldsOf(content[0]).marks = 'bold';
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });
});

describe('malformed registries', () => {
    test('a registry entry that is null is refused', () => {
        const model = fixtureModel('accept-nested-lists-numbering');
        const numbering = fieldsOf(model).numbering as unknown as Map<string, unknown>;
        const key = [...numbering.keys()][0];
        numbering.set(key, null);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a registry keyed by something other than a string is refused', () => {
        const model = fixtureModel('accept-styles-resources');
        const resources = fieldsOf(model).resources as unknown as Map<unknown, unknown>;
        const key = [...resources.keys()][0];
        const descriptor = resources.get(key);
        resources.delete(key);
        resources.set(7, descriptor);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a style catalog whose item map is missing is refused', () => {
        const model = fixtureModel('accept-styles-resources');
        const styles = fieldsOf(fieldsOf(model).styles) as Record<string, unknown>;
        delete styles.items;
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });
});

describe('malformed extension carriers and preserved payloads', () => {
    test('an extension carrier that is null is refused', () => {
        const model = fixtureModel('accept-x-carriers');
        const carriers = fieldsOf(model).x as unknown as Map<string, unknown>;
        const key = [...carriers.keys()][0];
        carriers.set(key, null);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('an extension payload missing its xml field is refused', () => {
        const model = fixtureModel('accept-x-carriers');
        const carriers = fieldsOf(model).x as unknown as Map<string, unknown>;
        const key = [...carriers.keys()][0];
        delete fieldsOf(carriers.get(key)).xml;
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a preserved payload that is not one of the six DOM value shapes is refused', () => {
        const model = loadModel(MIN_DOC);
        const unknown = new Map<string, DomValue>();
        unknown.set('extra', { kind: 'object' } as unknown as DomValue);
        envelopeSet(model, 'unknown', unknown);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a preserved payload carrying an undeclared property is refused', () => {
        const model = loadModel(MIN_DOC);
        const unknown = new Map<string, DomValue>();
        unknown.set('extra', { kind: 'string', value: 'x', extra: 1 } as unknown as DomValue);
        envelopeSet(model, 'unknown', unknown);
        expect(validateDocument(model, null).valid).toBe(false);
    });
});

describe('cyclic and aliased object graphs', () => {
    test('a block that contains itself is refused as a cycle', () => {
        const model = fixtureModel('accept-paragraph-runs-marks');
        const block = blocksOf(model)[0];
        block.blocks.push(block);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(CYCLE);
    });

    test('a preserved payload that contains itself is refused as a cycle', () => {
        const model = loadModel(MIN_DOC);
        const loop = { kind: 'object', members: new Map<string, DomValue>() } as unknown as DomObject;
        loop.members.set('self', loop as unknown as DomValue);
        const unknown = new Map<string, DomValue>();
        unknown.set('extra', loop as unknown as DomValue);
        envelopeSet(model, 'unknown', unknown);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(CYCLE);
    });

    test('content that merely appears twice is not a cycle at the boundary', () => {
        const model = fixtureModel('accept-paragraph-runs-marks');
        const shared = blocksOf(model)[0];
        const host = blocksOf(model)[1];
        host.blocks.push(shared);
        const gate = gateCodes(model);
        expect(gate.ok).toBe(true);
        expect(gate.codes.includes(CYCLE)).toBe(false);
    });
});

describe('runtime values the model contract does not permit', () => {
    test('a class instance standing in for a section is refused', () => {
        class Impostor {
            static marker: string = 'not a canonical model';
        }

        const model = loadModel(MIN_DOC);
        sectionsOf(model)[0] = new Impostor() as unknown as SectionModel;
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('an accessor property is refused without ever being evaluated', () => {
        let read = false;
        const model = loadModel(MIN_DOC);
        const section = fieldsOf(sectionsOf(model)[0]);
        Object.defineProperty(section, 'id', { get: (): string => { read = true; return 's1'; } });
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(read).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('hostile runtime values are refused rather than thrown', () => {
        const model = loadModel(MIN_DOC);
        const unknown = new Map<unknown, unknown>();
        unknown.set('aDate', new Date());
        unknown.set('aRegExp', /x/);
        unknown.set('aFunction', (): number => 1);
        unknown.set('aSymbol', Symbol('x'));
        unknown.set('aBigInt', 1n);
        envelopeSet(model, 'unknown', unknown);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });

    test('a preserved number whose lexeme is not authored text is refused', () => {
        const model = loadModel(MIN_DOC);
        const unknown = new Map<string, DomValue>();
        unknown.set('extra', { kind: 'number', lexeme: 7 } as unknown as DomValue);
        envelopeSet(model, 'unknown', unknown);
        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(ENVELOPE);
    });
});

describe('bounded processing before any copying or indexing', () => {
    test('a model nesting past the approved budgets is refused and the walk terminates', () => {
        const model = loadModel(MIN_DOC);
        let target = sectionsOf(model)[0].blocks;

        for (let level = 0; level < 400; level += 1) {
            const block = freshBlock();
            target.push(block);
            target = block.blocks;
        }

        const check = validateDocument(model, null);
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(LIMIT);
    });

    test('a model past the node budget is refused and the walk terminates', () => {
        const model = loadModel(MIN_DOC);

        for (let index = 0; index < 5000; index += 1) {
            sectionsOf(model)[0].blocks.push(freshBlock());
        }

        const check = validateDocument(model, { model: { maxNodes: 64 }, wire: null });
        expect(check.valid).toBe(false);
        expect(codesFor(check.diagnostics)).toContain(LIMIT);
    });
});
