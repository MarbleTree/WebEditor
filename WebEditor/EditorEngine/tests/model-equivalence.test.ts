// Targeted tests for the structural comparison the conformance runner uses. The fingerprint it
// replaces stopped descending at depth 96 and proved equality by comparing a delimited encoding,
// so these tests pin that a difference below that depth is found, that the comparison is a walk
// rather than an encoding, and that the preservation probe sees content at every level.
import { describe, test, expect } from 'vitest';
import { structuralDifference, preservedProbe } from './model-equivalence';
import { loadDocument, serializeDocument } from '../src/api';
import { DocumentModel } from '../src/model/kinds';

function nestOnce(inner: unknown, count: number): unknown {
    let value = inner;

    for (let level = 0; level < count; level += 1) {
        value = { nested: value };
    }

    return value;
}

describe('structural equivalence beyond the old depth cap', () => {
    test('a difference at depth 120 is detected', () => {
        const first = nestOnce({ leaf: 'first' }, 120);
        const second = nestOnce({ leaf: 'second' }, 120);

        expect(structuralDifference(first, second, '') === null).toBe(false);
    });

    test('the same structure at depth 120 compares equal', () => {
        const first = nestOnce({ leaf: 'same' }, 120);
        const second = nestOnce({ leaf: 'same' }, 120);

        expect(structuralDifference(first, second, '')).toBe(null);
    });

    test('a difference carried in a map below the cap is detected', () => {
        const deep = (leaf: number): unknown => {
            let value: unknown = new Map<string, unknown>([['leaf', leaf]]);

            for (let level = 0; level < 120; level += 1) {
                value = new Map<string, unknown>([['nested', value]]);
            }

            return value;
        };

        expect(structuralDifference(deep(1), deep(2), '') === null).toBe(false);
    });

    test('an absent member is not the same shape as a member authored as null', () => {
        expect(structuralDifference({ a: null }, {}, '') === null).toBe(false);
    });

    test('an empty array is not the same shape as an absent member', () => {
        expect(structuralDifference({ a: [] }, {}, '') === null).toBe(false);
    });

    test('insertion order in a map is part of the structure', () => {
        const first = new Map<string, number>([['a', 1], ['b', 2]]);
        const second = new Map<string, number>([['b', 2], ['a', 1]]);

        expect(structuralDifference(first, second, '') === null).toBe(false);
    });

    test('a number and its string spelling are different values', () => {
        expect(structuralDifference(1, '1', '') === null).toBe(false);
    });
});

describe('preservation probes over the engine model', () => {
    const authored = '{"schema":"djson","version":2,"layoutMode":"flow","vendorEnvelope":{"big":1e401,"exact":9007199254740993,"gone":null},"sections":[{"id":"s1","blocks":[{"id":"b1","type":"paragraph","vendorBlock":{"deep":{"deeper":[1e-400]}}}]}]}';

    test('the probe sees preserved names, lexemes and explicit nulls', () => {
        const outcome = loadDocument(authored, null);
        expect(outcome.accepted).toBe(true);
        const probe = preservedProbe(outcome.document);
        expect(probe.names.includes('vendorEnvelope')).toBe(true);
        expect(probe.names.includes('vendorBlock')).toBe(true);
        expect(probe.lexemes.includes('1e401')).toBe(true);
        expect(probe.lexemes.includes('9007199254740993')).toBe(true);
        expect(probe.lexemes.includes('1e-400')).toBe(true);
        expect(probe.nulls.includes('gone')).toBe(true);
    });

    test('every preserved name and lexeme reaches the canonical output', () => {
        const model = loadDocument(authored, null).document as DocumentModel;
        const written = serializeDocument(model, null);
        expect(written.ok).toBe(true);

        const probe = preservedProbe(model);

        for (const name of probe.names) {
            expect(written.text.includes('"' + name + '":')).toBe(true);
        }

        for (const lexeme of probe.lexemes) {
            expect(written.text.includes(lexeme)).toBe(true);
        }

        for (const name of probe.nulls) {
            expect(written.text.includes('"' + name + '":null')).toBe(true);
        }
    });

    test('a reloaded model is structurally equal to the loaded one', () => {
        const model = loadDocument(authored, null).document as DocumentModel;
        const written = serializeDocument(model, null);
        const reloaded = loadDocument(written.text, null);
        expect(reloaded.accepted).toBe(true);
        expect(structuralDifference(model, reloaded.document, '')).toBe(null);
    });
});
