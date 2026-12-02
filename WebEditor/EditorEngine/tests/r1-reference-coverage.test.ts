// WE-M1.2-R1 (M12-F05): the reference inventory covers every contract-defined reference role.
//
// The pinned upstream validator decides where a reference may live; the collector has to agree with
// it. WE-M1.2 stopped at the registry entry, so holders inside an entry (a style mark, a style
// condition mark) were invisible to resolution. Each role the pinned contract defines is exercised
// below against the holder that carries it, and the roles the pinned validator evaluates before the
// registries are populated are pinned as refusals, which is what the coverage matrix records.
// Opaque extension payloads stay opaque: a payload carrying xml or json names nothing, and nothing
// here invents semantics for it. The documents are synthesized by mutating a pinned fixture at test
// time, because no pinned fixture carries these roles.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, resolveReferences } from '../src/api';
import { Snapshot } from '../src/snapshot/snapshot';
import { ReferenceEdge, ReferenceResolution } from '../src/references/types';
import { Finding } from '../src/validation/diagnostics';
import { StructuralPath, addressText } from '../src/traversal/types';

const CRM = 'com.example.crm';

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

// The fixture is a JSON shape the tests mutate, so it is held untyped; the engine sees the same
// bytes a host would send.
function authored(name: string): any {
    return JSON.parse(fixtureText(name));
}

function snapshotFor(name: string, mutate: (document: any) => void): Snapshot {
    const object = authored(name);

    mutate(object);

    const loaded = loadDocument(JSON.stringify(object), null);

    if (!loaded.accepted || loaded.document === null) {
        throw new Error('the synthesized document must be accepted: ' + loaded.classification + ' ' + loaded.diagnostics.map((finding: Finding) => finding.code + ' at ' + finding.path).join(', '));
    }

    const made = createSnapshot(loaded.document, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the synthesized document must build a snapshot: ' + made.diagnostics.map((finding: Finding) => finding.code).join(', '));
    }

    return made.snapshot;
}

function locationOf(address: unknown): string {
    const record = address as Record<string, unknown>;

    if (record.kind === 'registry') {
        return 'registry ' + record.namespace + '[' + record.key + ']';
    }

    if (record.kind === 'registry-location') {
        return 'registry-location ' + record.namespace + '[' + record.entry + '].' + record.path;
    }

    if (record.kind === 'document-location') {
        return 'document-location ' + record.path;
    }

    return 'structural ' + addressText((address as unknown as { path: StructuralPath; }).path);
}

function edgesFor(snapshot: Snapshot, role: string, key: string): ReferenceEdge[] {
    const matches: ReferenceEdge[] = [];

    for (const edge of snapshot.referenceEdges()) {
        if (edge.role === role && edge.key === key) {
            matches.push(edge);
        }
    }

    if (matches.length === 0) {
        throw new Error('no reference edge was collected for role ' + role + ' naming ' + key);
    }

    return matches;
}

function resolutionFor(snapshot: Snapshot, role: string, key: string): ReferenceResolution {
    const resolutions = resolveReferences(snapshot).resolutions;

    for (const resolution of resolutions) {
        if (resolution.role === role && resolution.key === key) {
            return resolution;
        }
    }

    throw new Error('no resolution was reported for role ' + role + ' naming ' + key);
}

describe('a style entry mark carries references resolved against the entry that holds it', () => {
    const snapshot = snapshotFor('accept-full-m1-flow', (document: any) => {
        document.styles.items.Heading1.marks.push({ type: 'style', styleId: 'Em', x: { [CRM]: { resourceId: 'f1' } } });
    });

    test('the mark styleId is collected against the entry, not the run', () => {
        const edges = edgesFor(snapshot, 'marks.styleId', 'Em');

        expect(edges.length).toBe(1);
        expect(edges.every((edge) => edge.namespace === 'styles' && edge.expectKind === 'character')).toBe(true);
        expect(locationOf(edges[0].address)).toBe('registry-location styles[Heading1].marks[2]');
    });

    test('the mark carrier is collected against the same holder', () => {
        const edges = edgesFor(snapshot, 'marks.x.resourceId', 'f1');

        expect(edges.length).toBe(1);
        expect(edges.every((edge) => edge.namespace === 'resources' && edge.expectKind === 'file')).toBe(true);
        expect(locationOf(edges[0].address)).toBe('registry-location styles[Heading1].marks[2]');
    });

    test('the resolver answers both mark roles', () => {
        expect(resolveReferences(snapshot).ok).toBe(true);
        expect(resolutionFor(snapshot, 'marks.styleId', 'Em').status).toBe('resolved');
        expect(resolutionFor(snapshot, 'marks.styleId', 'Em').targetKind).toBe('character');
        expect(resolutionFor(snapshot, 'marks.x.resourceId', 'f1').status).toBe('resolved');
        expect(resolutionFor(snapshot, 'marks.x.resourceId', 'f1').targetKind).toBe('file');
    });
});

describe('the catalog defaults and a style condition are holders recorded by location', () => {
    const defaults = snapshotFor('accept-full-m1-flow', (document: any) => {
        document.styles.defaults.marks.push({ type: 'fontSize', pt: 12, x: { [CRM]: { resourceId: 'f1' } } });
    });

    test('the defaults holder is located inside the entry rather than at the entry', () => {
        const edges = edgesFor(defaults, 'marks.x.resourceId', 'f1');

        expect(edges.length).toBe(1);
        expect(edges[0].namespace).toBe('resources');
        expect(edges[0].expectKind).toBe('file');
        expect(locationOf(edges[0].address)).toBe('registry-location styles[defaults].marks[1]');
    });

    const conditioned = snapshotFor('accept-styles-resources', (document: any) => {
        document.styles.items.Grid.conditions.firstRow.marks = [{ type: 'style', styleId: 'Em', x: { [CRM]: { resourceId: 'r3' } } }];
    });

    test('the condition marks of a table style are collected', () => {
        const edges = edgesFor(conditioned, 'conditions.firstRow.marks.styleId', 'Em');

        expect(edges.length).toBe(1);
        expect(edges[0].namespace).toBe('styles');
        expect(edges[0].expectKind).toBe('character');
        expect(locationOf(edges[0].address)).toBe('registry-location styles[Grid].conditions.firstRow.marks[0]');
    });

    test('the condition mark carrier is collected too', () => {
        const edges = edgesFor(conditioned, 'conditions.firstRow.marks.x.resourceId', 'r3');

        expect(edges.length).toBe(1);
        expect(edges[0].expectKind).toBe('file');
        expect(locationOf(edges[0].address)).toBe('registry-location styles[Grid].conditions.firstRow.marks[0]');
    });

    test('the resolver answers both condition roles', () => {
        expect(resolveReferences(conditioned).ok).toBe(true);
        expect(resolutionFor(conditioned, 'conditions.firstRow.marks.styleId', 'Em').status).toBe('resolved');
        expect(resolutionFor(conditioned, 'conditions.firstRow.marks.x.resourceId', 'r3').status).toBe('resolved');
    });
});

describe('a style format numbering and a registry entry carrier are reference sources', () => {
    const snapshot = snapshotFor('accept-full-m1-flow', (document: any) => {
        document.styles.items.Heading1.format.numbering = { numberingId: 'n1' };
        document.styles.items.Heading1.x = { [CRM]: { resourceId: 'f1' } };
        document.x = { [CRM]: { resourceId: 'f1' } };
    });

    test('the style format names a numbering definition at the entry', () => {
        const edges = edgesFor(snapshot, 'format.numbering.numberingId', 'n1');

        expect(edges.length).toBe(1);
        expect(edges.every((edge) => edge.namespace === 'numbering')).toBe(true);
        expect(locationOf(edges[0].address)).toBe('registry styles[Heading1]');
    });

    test('the entry carrier and the document carrier share one role at two addresses', () => {
        const edges = edgesFor(snapshot, 'x.resourceId', 'f1');

        expect(edges.length).toBe(2);
        expect(edges.every((edge) => edge.namespace === 'resources' && edge.expectKind === 'file')).toBe(true);
        expect(edges.some((edge) => locationOf(edge.address) === 'registry styles[Heading1]')).toBe(true);
        expect(edges.some((edge) => locationOf(edge.address) === 'structural document')).toBe(true);
    });

    test('the resolver answers the numbering and the carriers', () => {
        const result = resolveReferences(snapshot);

        expect(result.ok).toBe(true);
        expect(result.unresolved).toBe(0);
        expect(result.mismatched).toBe(0);
        expect(resolutionFor(snapshot, 'format.numbering.numberingId', 'n1').status).toBe('resolved');
        expect(resolutionFor(snapshot, 'x.resourceId', 'f1').status).toBe('resolved');
    });
});

describe('an opaque payload names nothing and contributes no edge', () => {
    const snapshot = snapshotFor('accept-full-m1-flow', (_document: any) => {});

    test('the preserved carriers carry no reference', () => {
        const edges = snapshot.referenceEdges();

        expect(edges.some((edge) => edge.role === 'x.resourceId')).toBe(false);
        expect(edges.some((edge) => edge.role === 'marks.x.resourceId')).toBe(false);
    });
});

describe('the contract rule the collector assumes is the rule the validator applies', () => {
    test('a document carrier naming a non-file resource is refused', () => {
        const document = authored('accept-full-m1-flow');

        document.x = { [CRM]: { resourceId: 'img1' } };

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.resourceKindMismatch')).toBe(true);
    });

    test('a style format numbering that names nothing is refused', () => {
        const document = authored('accept-full-m1-flow');

        document.styles.items.Heading1.format.numbering = { numberingId: 'missing' };

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.dangling-reference')).toBe(true);
    });

    test('a mark naming a paragraph style is refused', () => {
        const document = authored('accept-full-m1-flow');

        document.styles.items.Heading1.marks.push({ type: 'style', styleId: 'Normal' });

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.styleKindMismatch')).toBe(true);
    });

    test('a block format numbering is refused because the contract puts that field on a style', () => {
        const document = authored('accept-full-m1-flow');

        document.sections[0].blocks[0].format = { numbering: { numberingId: 'n1' } };

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.numberingFieldMisplaced')).toBe(true);
    });
});

describe('holders the pinned validator evaluates before the registries exist stay refused', () => {
    // The pinned validator walks settings, then numbering, then numberingInstances, then resources,
    // then styles. A payload that names a resource or a style is therefore checked against a registry
    // that has not been populated yet at these positions, so no accepted document can carry one. The
    // collector still covers the positions, which keeps the inventory correct if the upstream order
    // ever changes; nothing here changes that order.
    test('a settings carrier naming a file resource is refused by the pinned order', () => {
        const document = authored('accept-full-m1-flow');

        document.settings.x = { [CRM]: { resourceId: 'f1' } };

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.dangling-reference' && finding.path === 'settings.x[0]')).toBe(true);
    });

    test('a numbering definition carrier naming a file resource is refused by the pinned order', () => {
        const document = authored('accept-full-m1-flow');

        document.numbering.n1.x = { [CRM]: { resourceId: 'f1' } };

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.dangling-reference' && finding.path === 'numbering.n1.x[0]')).toBe(true);
    });

    test('a numbering level carrier naming a file resource is refused by the pinned order', () => {
        const document = authored('accept-full-m1-flow');

        document.numbering.n1.levels[0].x = { [CRM]: { resourceId: 'f1' } };

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.dangling-reference' && finding.path === 'numbering.n1 level[0].x[0]')).toBe(true);
    });

    test('a numbering level mark naming a character style is refused by the pinned order', () => {
        const document = authored('accept-full-m1-flow');

        document.numbering.n1.levels[0].marks = [{ type: 'style', styleId: 'Em' }];

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.dangling-reference' && finding.path === 'numbering.n1 level[0].marks[0]')).toBe(true);
    });

    test('a catalog default mark naming a character style is refused by the pinned order', () => {
        const document = authored('accept-full-m1-flow');

        document.styles.defaults.marks.push({ type: 'style', styleId: 'Em' });

        const loaded = loadDocument(JSON.stringify(document), null);

        expect(loaded.accepted).toBe(false);
        expect(loaded.diagnostics.some((finding: Finding) => finding.code === 'validation.dangling-reference' && finding.path === 'styles defaults.marks[1]')).toBe(true);
    });
});
