// WE-M1.2 (work packages E and F): typed registry indexing and reference resolution.
//
// Registry identity is namespace plus key, and the same key in two registries stays two distinct
// entries. Reference resolution is a separate operation from structural traversal: a paragraph that
// names a style does not contain the style, and a resource reference resolves to its descriptor
// only - acquiring bytes remains a host responsibility, and nothing here fetches anything.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, findRegistryEntry, resolveReferences } from '../src/api';
import { REGISTRY_NAMESPACES, RegistryIndexOutcome, buildRegistryIndex } from '../src/identity/registry-index';
import { ReferenceEdge, ReferenceResolution } from '../src/references/types';
import { ReferenceOutcome, ReferenceChain, followReferenceChain, resolveReferenceEdges } from '../src/references/resolver';
import { DiagnosticSink, Finding, SEVERITY_ERROR } from '../src/validation/diagnostics';
import { DocumentModel } from '../src/model/kinds';

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

// WE-M1.2-R1: the standalone index helpers below are not snapshots, but every address they mint is
// snapshot-qualified, so they carry this token instead of a bare structural path.
const STANDALONE = 'test-snapshot';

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

function loadModel(input: string): DocumentModel {
    const outcome = loadDocument(input, null);

    if (outcome.document === null) {
        throw new Error('the authored document must load: ' + outcome.classification);
    }

    return outcome.document;
}

function fieldsOf(value: unknown): Record<string, unknown> {
    return value as unknown as Record<string, unknown>;
}

function asModel(value: unknown): DocumentModel {
    return value as unknown as DocumentModel;
}

function registryOf(model: DocumentModel): RegistryIndexOutcome {
    const findings: Finding[] = [];
    const sink: DiagnosticSink = {
        add: (code: string, severity: string, message: string, path: string | null) => {
            findings.push({ code, severity, message, path });
        },
    };
    const outcome = buildRegistryIndex(model, STANDALONE, 1_024, sink);

    return { index: outcome.index, entries: outcome.entries, overBudget: outcome.overBudget };
}

describe('WE-M1.2 typed registry indexes', () => {
    test('the same key in different registries stays distinct', () => {
        const model = loadModel(fixtureText('accept-cross-registry-same-key'));
        const outcome = createSnapshot(model, null);

        expect(outcome.ok).toBe(true);

        const snapshot = outcome.snapshot;

        if (snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        expect(findRegistryEntry(snapshot, 'styles', 'k1', null).status).toBe('found');
        expect(findRegistryEntry(snapshot, 'numbering', 'k1', null).status).toBe('found');
        expect(findRegistryEntry(snapshot, 'numberingInstances', 'k1', null).status).toBe('found');
        expect(findRegistryEntry(snapshot, 'resources', 'k1', null).status).toBe('found');

        const styles = findRegistryEntry(snapshot, 'styles', 'k1', null);
        const resources = findRegistryEntry(snapshot, 'resources', 'k1', null);

        if (styles.entry === null || resources.entry === null) {
            throw new Error('both registries must contain the key');
        }

        expect(styles.status).toBe('found');
        expect(resources.status).toBe('found');
        expect(styles.entry.namespace).toBe('styles');
        expect(styles.entry.key).toBe('k1');
        expect(styles.entry.kind).toBe('paragraph');
        expect(resources.entry.namespace).toBe('resources');
        expect(resources.entry.kind).toBe('image');
        expect(JSON.stringify(styles.entry) === JSON.stringify(resources.entry)).toBe(false);

        const handle = snapshot.registryIndexHandle();

        expect(handle.namespaces).toEqual(REGISTRY_NAMESPACES);
        expect(handle.keys('styles')).toEqual(['k1']);
        expect(handle.keys('numbering')).toEqual(['k1']);

        const stylesFromHandle = handle.lookup('styles', 'k1');
        const resourcesFromHandle = handle.lookup('resources', 'k1');

        if (stylesFromHandle === null || resourcesFromHandle === null) {
            throw new Error('the handle must answer for the entries it indexed');
        }

        expect(stylesFromHandle.kind).toBe('paragraph');
        expect(resourcesFromHandle.kind).toBe('image');

        // A key is never collapsed into the content-id namespace.
        expect(findRegistryEntry(snapshot, 'styles', 's1', null).status).toBe('not-found');
        expect(findRegistryEntry(snapshot, '', 'k1', null).status).toBe('invalid');
    });

    test('registry ordering follows the model order the writer preserves', () => {
        const model = loadModel(fixtureText('accept-styles-resources'));
        const indexed = registryOf(model);

        expect(indexed.overBudget).toBe(false);
        expect(indexed.entries > 0).toBe(true);

        const styles = indexed.index.get('styles');

        if (styles === undefined) {
            throw new Error('the fixture authors styles');
        }

        const keys = Array.from(styles.keys());

        expect(keys.length > 0).toBe(true);

        const snapshot = createSnapshot(model, null);

        if (snapshot.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        expect(snapshot.snapshot.registryIndexHandle().keys('styles')).toEqual(keys);
    });

    test('the registry budget refuses rather than indexing without bound', () => {
        const model = loadModel(fixtureText('accept-full-m1-flow'));
        const findings: Finding[] = [];
        const sink: DiagnosticSink = {
            add: (code: string, severity: string, message: string, path: string | null) => {
                findings.push({ code, severity, message, path });
            },
        };
        const outcome = buildRegistryIndex(model, STANDALONE, 2, sink);

        expect(outcome.overBudget).toBe(true);
        expect(outcome.entries).toBe(2);
        expect(findings.some((finding) => finding.code === 'validation.registryBudgetExceeded')).toBe(true);
    });
});

describe('WE-M1.2 reference resolution', () => {
    test('every reference of an accepted document resolves to its target', () => {
        const outcome = createSnapshot(loadModel(fixtureText('accept-full-m1-flow')), null);

        expect(outcome.ok).toBe(true);

        const snapshot = outcome.snapshot;

        if (snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const resolved = resolveReferences(snapshot);

        expect(resolved.ok).toBe(true);
        expect(resolved.unresolved).toBe(0);
        expect(resolved.mismatched).toBe(0);
        expect(resolved.resolutions.length > 0).toBe(true);

        const styleEdge = resolved.resolutions.filter((entry: ReferenceResolution) => entry.namespace === 'styles' && entry.key === 'Normal');

        expect(styleEdge.length >= 2).toBe(true);

        for (const entry of resolved.resolutions) {
            expect(entry.status).toBe('resolved');
            expect(entry.target === null).toBe(false);
        }
    });

    test('a reference to an entry this snapshot does not contain is dangling', () => {
        const model = loadModel(fixtureText('accept-full-m1-flow'));
        const sections = fieldsOf(model).sections as unknown as unknown[];
        const blocks = fieldsOf(sections[0]).blocks as unknown as unknown[];

        fieldsOf(blocks[0]).styleId = 'ghost';

        const refused = createSnapshot(asModel(model), null);

        expect(refused.ok).toBe(false);
        expect(refused.snapshot).toBe(null);
        expect(refused.diagnostics.some((finding) => finding.code === 'validation.dangling-reference')).toBe(true);

        // The resolver itself answers with the same existing code.
        const findings: Finding[] = [];
        const sink: DiagnosticSink = {
            add: (code: string, severity: string, message: string, path: string | null) => {
                findings.push({ code, severity, message, path });
            },
        };
        const registry = registryOf(loadModel(fixtureText('accept-minimal-flow'))).index;
        const edge: ReferenceEdge = {
            sourceKind: 'structural',
            address: { snapshotId: STANDALONE, path: [{ container: 'sections', index: 0 }] },
            role: 'styleId',
            namespace: 'styles',
            key: 'ghost',
            expectKind: 'paragraph',
        };
        const outcome = resolveReferenceEdges([edge], registry, sink);

        expect(outcome.unresolved).toBe(1);
        expect(outcome.resolutions.length).toBe(0);
        expect(findings.some((finding) => finding.code === 'validation.dangling-reference')).toBe(true);
    });

    test('a reference to the wrong kind inside a namespace is a mismatch', () => {
        const model = loadModel(fixtureText('accept-full-m1-flow'));
        const sections = fieldsOf(model).sections as unknown as unknown[];
        const blocks = fieldsOf(sections[0]).blocks as unknown as unknown[];

        // Em is a character style, which a paragraph block may not name.
        fieldsOf(blocks[0]).styleId = 'Em';

        const refused = createSnapshot(asModel(model), null);

        expect(refused.ok).toBe(false);
        expect(refused.snapshot).toBe(null);
        expect(refused.diagnostics.some((finding) => finding.code === 'validation.styleKindMismatch')).toBe(true);

        const findings: Finding[] = [];
        const sink: DiagnosticSink = {
            add: (code: string, severity: string, message: string, path: string | null) => {
                findings.push({ code, severity, message, path });
            },
        };
        const registry = registryOf(loadModel(fixtureText('accept-full-m1-flow'))).index;
        const edge: ReferenceEdge = {
            sourceKind: 'structural',
            address: { snapshotId: STANDALONE, path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }] },
            role: 'styleId',
            namespace: 'styles',
            key: 'Em',
            expectKind: 'paragraph',
        };
        const outcome = resolveReferenceEdges([edge], registry, sink);

        expect(outcome.mismatched).toBe(1);
        expect(outcome.unresolved).toBe(0);
        expect(findings.some((finding) => finding.code === 'validation.styleKindMismatch')).toBe(true);
    });

    test('several references to one shared target are not a cycle', () => {
        const outcome = createSnapshot(loadModel(fixtureText('accept-full-m1-flow')), null);

        if (outcome.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const resolved = resolveReferences(outcome.snapshot);
        const shared = resolved.resolutions.filter((entry) => entry.namespace === 'styles' && entry.key === 'Normal');

        expect(shared.length >= 2).toBe(true);
        expect(resolved.unresolved).toBe(0);
        expect(resolved.mismatched).toBe(0);

        // The chain walk uses visited-state tracking: a shared target reached twice is a chain,
        // and only a return to an entry already visited is a cycle.
        const chain: ReferenceChain = followReferenceChain(
            outcome.snapshot.referenceEdges(),
            outcome.snapshot.identity,
            'styles',
            'Heading1',
            'basedOn',
            16,
        );

        expect(chain.cycle).toBe(false);
        expect(chain.truncated).toBe(false);
        expect(chain.steps.length).toBe(2);
        expect(chain.steps[0].key).toBe('Heading1');
        expect(chain.steps[1].key).toBe('Normal');
    });

    test('a reference cycle is detected by visited-state tracking', () => {
        const loop: ReferenceEdge[] = [
            {
                sourceKind: 'registry',
                address: { kind: 'registry', snapshotId: STANDALONE, namespace: 'styles', key: 'a' },
                role: 'basedOn',
                namespace: 'styles',
                key: 'b',
                expectKind: 'paragraph',
            },
            {
                sourceKind: 'registry',
                address: { kind: 'registry', snapshotId: STANDALONE, namespace: 'styles', key: 'b' },
                role: 'basedOn',
                namespace: 'styles',
                key: 'a',
                expectKind: 'paragraph',
            },
        ];

        const chain = followReferenceChain(loop, STANDALONE, 'styles', 'a', 'basedOn', 16);

        expect(chain.cycle).toBe(true);
        expect(chain.steps.length).toBe(2);

        const long: ReferenceEdge[] = [];

        for (let step = 0; step < 40; step += 1) {
            long.push({
                sourceKind: 'registry',
                address: { kind: 'registry', snapshotId: STANDALONE, namespace: 'styles', key: 'k' + step },
                role: 'basedOn',
                namespace: 'styles',
                key: 'k' + (step + 1),
                expectKind: 'paragraph',
            });
        }

        const bounded = followReferenceChain(long, STANDALONE, 'styles', 'k0', 'basedOn', 8);

        expect(bounded.cycle).toBe(false);
        expect(bounded.truncated).toBe(true);
        expect(bounded.steps.length).toBe(8);
    });

    test('resource references stop at the descriptor and nothing is fetched', () => {
        const model = loadModel(fixtureText('accept-full-m1-flow'));
        const outcome = createSnapshot(model, null);

        if (outcome.snapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        const resolved = resolveReferences(outcome.snapshot);
        const images = resolved.resolutions.filter((entry) => entry.namespace === 'resources');

        expect(images.length > 0).toBe(true);

        for (const entry of images) {
            expect(entry.targetKind).toBe('image');
            expect(entry.target === null).toBe(false);
        }

        // The external hrefs the document authors are never consulted.
        const source = fixtureText('accept-full-m1-flow');

        expect(source.includes('https://example.com/media/image.png')).toBe(true);
        expect(resolved.diagnostics.some((finding) => finding.code === 'validation.remote-blocked')).toBe(false);
        expect(resolved.resolutions.some((entry) => entry.key.includes('http'))).toBe(false);

        // A mark href is an external relationship, not a registry reference.
        const marks = loadModel(fixtureText('accept-paragraph-runs-marks'));
        const markOutcome = createSnapshot(marks, null);

        expect(markOutcome.ok).toBe(true);

        const markSnapshot = markOutcome.snapshot;

        if (markSnapshot === null) {
            throw new Error('the fixture must produce a snapshot');
        }

        expect(markSnapshot.referenceEdges().some((edge) => edge.namespace === 'styles' && edge.key.includes('http'))).toBe(false);
        expect(markSnapshot.canonicalText().text.includes('https://example.com/a?b=c')).toBe(true);
    });
});
