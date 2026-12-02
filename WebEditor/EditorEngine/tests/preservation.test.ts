// A.3 negative tests. A preservation checker that only asked whether a name appeared somewhere
// in the canonical output would be worthless, so these tests deliberately damage preserved content
// between the authored document and the canonical output and assert that the checker reports the
// damage at the structural location where it happened.
import { describe, test, expect } from 'vitest';
import { loadDocument, serializeDocument } from '../src/api';
import { DocumentModel, ExtensionPayload } from '../src/model/kinds';
import { DomValue, DomArray, DomNumber } from '../src/serialization/wire';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkSourcePreservation, preservationExpectations } from './preservation';

function fixtureText(id: string): string {
    let dir = process.cwd();

    for (let step = 0; step < 8; step += 1) {
        const candidate = join(dir, 'fixtures', 'upstream', 'djson-v2-m2', id + '.json');

        if (existsSync(candidate)) {
            return readFileSync(candidate, 'utf8');
        }

        const parent = resolve(dir, '..');

        if (parent === dir) {
            break;
        }

        dir = parent;
    }

    throw new Error('the pinned fixture ' + id + ' could not be located');
}

// The model is deliberately mutated by each test, so the mutation is applied to a freshly loaded
// copy and the canonical output is produced from the damaged model.
function canonicalOf(model: DocumentModel): string {
    const out = serializeDocument(model, null);

    if (!out.ok) {
        throw new Error('the mutated model refused to serialize');
    }

    return out.text;
}

describe('source-to-output preservation', () => {
    test('expectations carry the structural location of every authored fact', () => {
        const source = fixtureText('accept-unknown-data');
        const derived = preservationExpectations(source, null);
        const paths = derived.expectations.map((expectation) => expectation.path);

        expect(derived.rejected).toBe(null);
        expect(paths).toContain('sections[0].blocks[0].vendorBlockExtra');
        expect(paths).toContain('sections[0].blocks[0].content[0].vendorRunExtra');
        expect(paths).toContain('sections[0].blocks[0].content[1].marks[0].vendorMarkExtra');
        expect(paths).toContain('sections[0].vendorSectionExtra');
        expect(paths).toContain('sections[0].blocks[0].id');

        const result = loadDocument(source, null);
        expect(result.accepted).toBe(true);
        const first = serializeDocument(result.document as DocumentModel, null);
        expect(first.ok).toBe(true);

        const verdict = checkSourcePreservation(source, first.text, null);
        expect(verdict.problems).toEqual([]);
        expect(verdict.checked).toBeGreaterThan(0);
    });

    test('a removed unknown property is reported at the location it was removed from', () => {
        const source = fixtureText('accept-unknown-data');
        const result = loadDocument(source, null);
        expect(result.accepted).toBe(true);
        const model = result.document as DocumentModel;
        const bag = model.sections[0].blocks[0].unknown as Map<string, DomValue>;

        expect(bag.has('vendorBlockExtra')).toBe(true);
        bag.delete('vendorBlockExtra');

        expect(checkSourcePreservation(source, canonicalOf(model), null).problems).toEqual([
            'sections[0].blocks[0].vendorBlockExtra: verbatim content is absent from the canonical output',
        ]);
    });

    test('a relocated unknown property is reported where it was lost, not where it was planted', () => {
        const source = fixtureText('accept-unknown-data');
        const result = loadDocument(source, null);
        expect(result.accepted).toBe(true);
        const model = result.document as DocumentModel;
        const section = model.sections[0];
        const block = section.blocks[0];
        const blockBag = block.unknown as Map<string, DomValue>;
        const sectionBag = section.unknown as Map<string, DomValue>;
        const moved = blockBag.get('vendorBlockExtra');

        if (moved === undefined) {
            throw new Error('the fixture authors no vendorBlockExtra on the block');
        }

        blockBag.delete('vendorBlockExtra');
        sectionBag.set('vendorBlockExtra', moved);

        const problems = checkSourcePreservation(source, canonicalOf(model), null).problems;

        expect(problems.some((problem) => problem.startsWith('sections[0].blocks[0].vendorBlockExtra'))).toBe(true);
        expect(problems.some((problem) => problem.startsWith('sections[0].vendorBlockExtra'))).toBe(false);
    });

    test('an altered numeric lexeme inside preserved content is reported', () => {
        const source = fixtureText('accept-unknown-data');
        const result = loadDocument(source, null);
        expect(result.accepted).toBe(true);
        const model = result.document as DocumentModel;
        const bag = model.sections[0].blocks[0].content[0].unknown as Map<string, DomValue>;
        const items = (bag.get('vendorRunExtra') as DomArray).items;

        expect(items[0]).toStrictEqual({ kind: 'number', lexeme: '1' } as DomNumber);
        items[0] = { kind: 'number', lexeme: '1.5' } as DomNumber;

        const problems = checkSourcePreservation(source, canonicalOf(model), null).problems;

        expect(problems).toEqual([
            'sections[0].blocks[0].content[0].vendorRunExtra: verbatim content changed between the authored document and the canonical output',
        ]);
    });

    test('a dropped extension carrier is reported at its holder', () => {
        const source = fixtureText('accept-x-carriers');
        const result = loadDocument(source, null);
        expect(result.accepted).toBe(true);
        const model = result.document as DocumentModel;
        const carriers = model.sections[0].blocks[0].x as Map<string, ExtensionPayload>;

        expect(carriers.size).toBe(1);
        carriers.clear();

        const problems = checkSourcePreservation(source, canonicalOf(model), null).problems;

        expect(problems.some((problem) => problem.startsWith('sections[0].blocks[0].x'))).toBe(true);
    });

    test('a renamed authored content id is reported', () => {
        const source = fixtureText('accept-unknown-data');
        const result = loadDocument(source, null);
        expect(result.accepted).toBe(true);
        const model = result.document as DocumentModel;

        model.sections[0].blocks[0].id = 'p-renamed';

        const problems = checkSourcePreservation(source, canonicalOf(model), null).problems;

        expect(problems).toEqual([
            'sections[0].blocks[0].id: authored content id is not carried to the same location',
        ]);
    });
});
