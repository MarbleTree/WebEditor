// WE-M1.2 (work package B): snapshot ownership and snapshot identity.
//
// A snapshot owns an independent canonical model, so the two directions of aliasing are both
// refused: nothing a caller kept can reach the snapshot's content, and nothing the snapshot hands
// out can reach back into its own state. These tests also hold the identity rules - a revision is
// not an identity, a foreign index or address is refused rather than answered with the wrong
// document's data, and an older snapshot stays valid beside a newer one.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, serializeDocument, createSnapshot, walk, findById, resolveAddress, findRegistryEntry, resolveReferences, snapshotAddress } from '../src/api';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotOptions } from '../src/snapshot/types';
import { DocumentModel } from '../src/model/kinds';
import { defaultModelLimits, defaultWireLimits } from '../src/validation/limits';
import { StructuralPath, SnapshotAddress } from '../src/traversal/types';

const MIN_DOC = '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}';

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

function fixtureModel(name: string): DocumentModel {
    return loadModel(fixtureText(name));
}

function asModel(value: unknown): DocumentModel {
    return value as unknown as DocumentModel;
}

function fieldsOf(value: unknown): Record<string, unknown> {
    return value as unknown as Record<string, unknown>;
}

function own(model: DocumentModel, options: SnapshotOptions | null): Snapshot {
    const outcome = createSnapshot(model, options);

    if (!outcome.ok || outcome.snapshot === null) {
        const codes = outcome.diagnostics.map((finding) => finding.code).join(',');

        throw new Error('the model must be accepted as a snapshot: ' + (codes === '' ? 'no code' : codes));
    }

    return outcome.snapshot;
}

// WE-M1.2-R1: a structural path only becomes queryable once a snapshot qualifies it.
function qualified(snapshot: Snapshot, path: StructuralPath): SnapshotAddress {
    const address = snapshotAddress(snapshot, path);

    if (address === null) {
        throw new Error('a snapshot always qualifies its own structural paths');
    }

    return address;
}

describe('WE-M1.2 snapshot ownership', () => {
    test('mutating the original model after creation cannot change the snapshot', () => {
        const model = fixtureModel('accept-full-m1-flow');
        const snapshot = own(model, null);
        const before = snapshot.canonicalText();
        const nodeCount = walk(snapshot, null).nodes.length;

        fieldsOf(model).minor = 99;
        fieldsOf(model).version = 3;
        fieldsOf(model).layoutMode = 'flow';

        const settings = fieldsOf(model).settings;
        if (settings !== null) {
            fieldsOf(settings).defaultTabStop = 999;
        }

        const after = snapshot.canonicalText();

        expect(after.ok).toBe(true);
        expect(after.text).toBe(before.text);
        expect(walk(snapshot, null).nodes.length).toBe(nodeCount);
    });

    test('mutating the original nested arrays cannot change the snapshot', () => {
        const model = fixtureModel('accept-full-m1-flow');
        const snapshot = own(model, null);
        const before = snapshot.canonicalText();
        const nodeCount = walk(snapshot, null).nodes.length;

        const sections = fieldsOf(model).sections as unknown as unknown[];
        const firstSection = fieldsOf(sections[0]);
        const blocks = firstSection.blocks as unknown as unknown[];

        // A whole extra section, an extra block at the front, and a block removed from the end.
        sections.push(sections[0]);
        blocks.unshift(blocks[blocks.length - 1]);
        blocks.pop();
        firstSection.blocks = [];

        const after = snapshot.canonicalText();

        expect(after.text).toBe(before.text);
        expect(walk(snapshot, null).nodes.length).toBe(nodeCount);
    });

    test('mutating the original registry maps cannot change the snapshot', () => {
        const model = fixtureModel('accept-full-m1-flow');
        const snapshot = own(model, null);

        expect(findRegistryEntry(snapshot, 'styles', 'Heading1', null).status).toBe('found');
        expect(findRegistryEntry(snapshot, 'numbering', 'n1', null).status).toBe('found');
        expect(findRegistryEntry(snapshot, 'resources', 'img1', null).status).toBe('found');

        const styles = fieldsOf(model).styles;
        const items = fieldsOf(styles).items as unknown as Map<string, unknown>;

        items.set('Injected', {});
        items.delete('Normal');
        items.clear();

        const numbering = fieldsOf(model).numbering as unknown as Map<string, unknown>;
        numbering.clear();

        expect(findRegistryEntry(snapshot, 'styles', 'Injected', null).status).toBe('not-found');
        expect(findRegistryEntry(snapshot, 'styles', 'Heading1', null).status).toBe('found');
        expect(findRegistryEntry(snapshot, 'numbering', 'n1', null).status).toBe('found');
        expect(findRegistryEntry(snapshot, 'resources', 'img1', null).status).toBe('found');
    });

    test('mutating the original opaque payloads cannot change the snapshot', () => {
        const model = fixtureModel('accept-unknown-data');
        const snapshot = own(model, null);
        const before = snapshot.canonicalText();

        const sections = fieldsOf(model).sections as unknown as unknown[];
        const blocks = fieldsOf(sections[0]).blocks as unknown as unknown[];
        const bag = fieldsOf(blocks[0]).unknown as unknown as Map<string, unknown>;

        expect(bag.has('vendorBlockExtra')).toBe(true);

        // Replace a whole payload, remove one, and reach inside a preserved object payload.
        bag.set('vendorBlockExtra', 'replaced with a bare string');
        const nested = bag.get('vendorBlockExtra');
        expect(typeof nested).toBe('string');

        const content = fieldsOf(blocks[0]).content as unknown as unknown[];
        const runBag = fieldsOf(content[0]).unknown as unknown as Map<string, unknown>;
        const arrayPayload = runBag.get('vendorRunExtra') as unknown as { items: unknown[] };

        arrayPayload.items.push('an extra element');
        runBag.delete('vendorRunExtra');

        const after = snapshot.canonicalText();

        expect(after.ok).toBe(true);
        expect(after.text).toBe(before.text);
        expect(after.text).toContain('vendorBlockExtra');
        expect(after.text).toContain('vendorRunExtra');
    });

    test('mutating the original extension carriers cannot change the snapshot', () => {
        const model = fixtureModel('accept-x-carriers');
        const snapshot = own(model, null);
        const before = snapshot.canonicalText();

        const carriers = fieldsOf(model).x as unknown as Map<string, unknown>;

        expect(carriers.has('com.example.file')).toBe(true);

        carriers.set('com.example.injected', carriers.get('com.example.crm'));
        carriers.delete('com.example.crm');

        const after = snapshot.canonicalText();

        expect(after.ok).toBe(true);
        expect(after.text).toBe(before.text);
        expect(after.text.includes('com.example.crm')).toBe(true);
    });

    test('numeric lexemes survive the copy exactly as authored', () => {
        const model = fixtureModel('accept-opaque-extreme-exponent');
        const snapshot = own(model, null);
        const text = snapshot.canonicalText().text;

        expect(text).toContain('"big":1e401');
        expect(text).toContain('"under":1e-400');
        expect(text).toContain('"exact":9007199254740993');
        expect(text).toContain('"padded":1e000000000000000000401');

        const bag = fieldsOf(model).unknown as unknown as Map<string, unknown>;
        const vendor = bag.get('vendor');

        if (vendor === undefined) {
            throw new Error('the document authors a vendor carrier');
        }

        const members = (vendor as unknown as { members: Map<string, unknown> }).members;
        const big = members.get('big');

        if (big === undefined) {
            throw new Error('the vendor carrier holds the authored lexemes');
        }

        (big as unknown as { lexeme: string }).lexeme = '7';

        expect(snapshot.canonicalText().text).toBe(text);
    });

    test('public query results cannot be written back into the snapshot', () => {
        const model = fixtureModel('accept-full-m1-flow');
        const snapshot = own(model, null);

        const traversal = walk(snapshot, null);
        const address = traversal.nodes[1].address;
        let refused = 0;

        try {
            (address.path as unknown as unknown[])[0] = { container: 'sections', index: 99 };
            refused += 1;
        } catch (error) {
            expect(error).toBeInstanceOf(Error);
        }

        const entry = findRegistryEntry(snapshot, 'styles', 'Normal', null).entry;

        if (entry === null) {
            throw new Error('the style entry must be present');
        }

        try {
            entry.key = 'rewritten';
            refused += 1;
        } catch (error) {
            expect(error).toBeInstanceOf(Error);
        }

        const edges = snapshot.referenceEdges();

        if (edges.length === 0) {
            throw new Error('the fixture authors reference edges');
        }

        try {
            edges[0].key = 'rewritten';
            refused += 1;
        } catch (error) {
            expect(error).toBeInstanceOf(Error);
        }

        expect(refused).toBe(0);
        expect(findRegistryEntry(snapshot, 'styles', 'rewritten', null).status).toBe('not-found');
        expect(JSON.stringify(snapshot.referenceEdges()) === JSON.stringify(edges)).toBe(true);
    });

    test('a malformed or cyclic model is refused without publishing a snapshot', () => {
        const nullModel = createSnapshot(asModel(null), null);

        expect(nullModel.ok).toBe(false);
        expect(nullModel.snapshot).toBe(null);
        expect(nullModel.diagnostics.length).toBeGreaterThan(0);

        const emptyModel = createSnapshot(asModel({}), null);

        expect(emptyModel.ok).toBe(false);
        expect(emptyModel.snapshot).toBe(null);

        const cyclic = loadModel(MIN_DOC);
        const sections = fieldsOf(cyclic).sections as unknown as unknown[];
        const section = sections[0] as unknown as Record<string, unknown>;

        section.blocks = [section];

        const refused = createSnapshot(asModel(cyclic), null);

        expect(refused.ok).toBe(false);
        expect(refused.snapshot).toBe(null);
        expect(refused.diagnostics.some((finding) => finding.code === 'validation.cycleDetected')).toBe(true);
    });

    test('a snapshot at the configured resource boundary refuses without partial publication', () => {
        const model = fixtureModel('accept-full-m1-flow');
        const roomy = createSnapshot(model, { limits: null, wire: null, maxDiagnostics: 8, revision: 1 });

        expect(roomy.ok).toBe(true);
        expect(roomy.snapshot === null).toBe(false);

        const tight = createSnapshot(model, { limits: { maxNodes: 8 }, wire: null, maxDiagnostics: 8, revision: 1 });

        expect(tight.ok).toBe(false);
        expect(tight.snapshot).toBe(null);
        expect(tight.diagnostics.length).toBeGreaterThan(0);

        const invalidSettings = createSnapshot(model, { limits: { maxNodes: 0 }, wire: null, maxDiagnostics: 8, revision: 1 });

        expect(invalidSettings.ok).toBe(false);
        expect(invalidSettings.snapshot).toBe(null);
        expect(invalidSettings.diagnostics[0].code).toBe('validation.settingsInvalid');
    });
});

describe('WE-M1.2 snapshot identity', () => {
    test('two independent snapshots may share a revision and still differ', () => {
        const model = fixtureModel('accept-minimal-flow');
        const first = own(model, { limits: null, wire: null, maxDiagnostics: 8, revision: 1 });
        const second = own(model, { limits: null, wire: null, maxDiagnostics: 8, revision: 1 });

        expect(first.revision).toBe(1);
        expect(second.revision).toBe(1);
        expect(first.identity === second.identity).toBe(false);
    });

    test('a foreign index handle is refused rather than answered with this snapshot', () => {
        const model = fixtureModel('accept-full-m1-flow');
        const mine = own(model, null);
        const other = own(model, null);

        const foreign = other.contentIndexHandle();

        expect(findById(mine, 'p1', foreign).status).toBe('snapshot-mismatch');
        expect(resolveAddress(mine, qualified(mine, [{ container: 'sections', index: 0 }]), foreign).status).toBe('snapshot-mismatch');

        const foreignRegistry = other.registryIndexHandle();

        expect(findRegistryEntry(mine, 'styles', 'Normal', foreignRegistry).status).toBe('snapshot-mismatch');
        expect(findRegistryEntry(mine, 'styles', 'Normal', null).status).toBe('found');
        expect(mine.contentIndexHandle().token).toBe(mine.identity);
    });

    test('an address from another snapshot does not resolve inside this one', () => {
        const rich = own(fixtureModel('accept-full-m1-flow'), null);
        const spare = own(fixtureModel('accept-minimal-flow'), null);

        const deep = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 5 }];

        expect(resolveAddress(rich, qualified(rich, deep), null).status).toBe('found');
        expect(resolveAddress(spare, qualified(spare, deep), null).status).toBe('not-found');

        // WE-M1.2-R1: the same structural path in two snapshots is two different addresses.
        expect(resolveAddress(spare, qualified(rich, deep), null).status).toBe('snapshot-mismatch');

        const malformed = [{ container: 'sections', index: 0 }, { container: 'items', index: 0 }];

        expect(resolveAddress(rich, qualified(rich, malformed), null).status).toBe('invalid');
    });

    test('an older snapshot stays valid beside a newer one', () => {
        const first = own(fixtureModel('accept-minimal-flow'), { limits: null, wire: null, maxDiagnostics: 8, revision: 1 });
        const second = own(fixtureModel('accept-full-m1-flow'), { limits: null, wire: null, maxDiagnostics: 8, revision: 2 });

        // The newer snapshot exists; the older one is still answerable with its own indexes.
        expect(first.identity === second.identity).toBe(false);
        expect(findById(first, 's1', null).status).toBe('found');
        expect(resolveAddress(first, qualified(first, [{ container: 'sections', index: 0 }]), null).status).toBe('found');
        expect(walk(first, null).ok).toBe(true);
        expect(first.registryIndexHandle().token).toBe(first.identity);
        expect(first.canonicalText().ok).toBe(true);
    });

    test('indexing does not change the canonical output of the document', () => {
        const model = fixtureModel('accept-full-m1-flow');
        const authored = serializeDocument(model, { model: defaultModelLimits(), wire: defaultWireLimits() });
        const snapshot = own(model, null);

        // Every derived surface is consulted before the output is read back.
        expect(walk(snapshot, null).ok).toBe(true);
        expect(findById(snapshot, 't1', null).status).toBe('found');
        expect(findRegistryEntry(snapshot, 'resources', 'img1', null).status).toBe('found');
        expect(resolveReferences(snapshot).ok).toBe(true);

        const after = snapshot.canonicalText();

        expect(after.ok).toBe(true);
        expect(after.text).toBe(authored.text);
        expect(after.text.includes('snapshot:')).toBe(false);
        expect(after.text.includes('structural-address')).toBe(false);
    });
});
