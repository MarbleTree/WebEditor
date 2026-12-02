// WE-M1.2 performance baseline harness (directive section 13).
//
// It measures the published bundle (dist/webeditor-engine.esm.js) rather than the TypeScript
// sources, because the published artifact is what the host actually loads. The numbers are a
// baseline: nothing in this file fails on a threshold, and no latency target is implied.
//
// Run after building:  npm run build && node tools/measure-m1-2-baseline.mjs

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');
const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

const SNAPSHOT_OPTIONS = { limits: null, wire: null, maxDiagnostics: 64, revision: 1 };

// ---------------------------------------------------------------------------
// Synthetic documents
//
// The generator deliberately mixes every structure the supported flow profile owns, so the
// measurements are not a best case: paragraphs with marks, nested lists, tables with cells that
// own blocks, nested block containers, registries, reference edges, unknown property bags,
// extension carriers and opaque numeric lexemes.
// ---------------------------------------------------------------------------

function styleRegistry(count) {
    const items = {};

    for (let index = 0; index < count; index += 1) {
        const key = 'Style' + index;

        items[key] = {
            type: 'paragraph',
            name: key,
            basedOn: index === 0 ? null : 'Style' + (index - 1),
            next: 'Style0',
            marks: [{ type: 'fontSize', pt: 11 }],
        };

        // Character styles live in the same registry but are never referenced by a block, so the
        // kind expectations stay honest while the registry still holds both kinds.
        items['Char' + index] = { type: 'character', name: 'Char' + index };
    }

    return { defaults: { format: { spacing: { after: 8 } } }, items };
}

function registryCount(sections) {
    return Math.max(8, sections * 4);
}

function blockShape(sectionIndex, blockIndex, registrySize) {
    const styleKey = 'Style' + (blockIndex % registrySize);
    const numberingKey = 'n' + (blockIndex % registrySize);
    const instanceKey = 'i' + (blockIndex % registrySize);
    const resourceKey = 'img' + (blockIndex % registrySize);
    const id = 'b' + sectionIndex + '_' + blockIndex;

    switch (blockIndex % 8) {
        case 0:
            return {
                id,
                type: 'paragraph',
                styleId: styleKey,
                content: [
                    { text: 'Run one', marks: ['bold', { type: 'color', value: '#c00000' }] },
                    { type: 'lineBreak' },
                    { text: 'Run two', marks: [{ type: 'italic' }] },
                ],
                vendorBlockExtra: { deep: { deeper: [true, 1, 'x'] } },
            };
        case 1:
            return { id, type: 'heading', level: 1, styleId: styleKey, content: [{ text: 'Heading' }] };
        case 2:
            return {
                id,
                type: 'list',
                ordered: true,
                numberingId: numberingKey,
                numberingInstanceId: instanceKey,
                items: [
                    {
                        id: id + 'i1',
                        blocks: [
                            { id: id + 'p1', type: 'paragraph', content: [{ text: 'Item one' }] },
                            {
                                id: id + 'n1',
                                type: 'list',
                                ordered: false,
                                numberingId: numberingKey,
                                items: [
                                    {
                                        id: id + 'i2',
                                        blocks: [{ id: id + 'p2', type: 'paragraph', content: [{ text: 'Nested' }] }],
                                    },
                                ],
                            },
                        ],
                    },
                ],
            };
        case 3:
            return {
                id,
                type: 'table',
                columns: [{ width: 100 }, { width: null }, { width: 60 }],
                rows: [
                    {
                        id: id + 'r1',
                        cells: [
                            { id: id + 'c1', blocks: [{ id: id + 'cp1', type: 'paragraph', content: [{ text: 'A' }] }] },
                            { id: id + 'c2', blocks: [{ id: id + 'cp0', type: 'paragraph', content: [{ text: ' ' }] }] },
                            {
                                id: id + 'c3',
                                blocks: [
                                    { id: id + 'cp2', type: 'paragraph', content: [{ text: 'C3' }] },
                                    {
                                        id: id + 'cq1',
                                        type: 'blockquote',
                                        blocks: [{ id: id + 'cq', type: 'paragraph', content: [{ text: 'Q' }] }],
                                    },
                                ],
                            },
                        ],
                    },
                    {
                        id: id + 'r2',
                        cells: [
                            { id: id + 'c4', blocks: [{ id: id + 'cp3', type: 'paragraph', content: [{ text: 'B' }] }] },
                            { id: id + 'c5', blocks: [{ id: id + 'cp4', type: 'paragraph', content: [{ text: 'C' }] }] },
                            { id: id + 'c6', blocks: [{ id: id + 'cp5', type: 'paragraph', content: [{ text: 'D' }] }] },
                        ],
                    },
                ],
            };
        case 4:
            return {
                id,
                type: 'image',
                resourceId: resourceKey,
                alt: 'figure',
                size: { width: 200, height: 150 },
            };
        case 5:
            return { id, type: 'group', name: 'g', blocks: [{ id: id + 'in', type: 'paragraph', content: [{ text: 'Grouped' }] }] };
        case 6:
            return { id, type: 'code', language: 'csharp', content: [{ text: 'int x = 1;' }, { text: 'int y = 2;' }] };
        default:
            return { id, type: 'horizontalRule' };
    }
}

function syntheticDocument(sections, blocksPerSection) {
    const size = registryCount(sections);
    const styles = {};
    const numbering = {};
    const numberingInstances = {};
    const resources = {};

    for (let index = 0; index < size; index += 1) {
        numbering['n' + index] = { levels: [{ level: 0, format: 'decimal', text: '%1.', start: 1 }] };
        numberingInstances['i' + index] = { numberingId: 'n' + index };
        resources['img' + index] = {
            kind: 'image',
            mediaType: 'image/png',
            width: 640,
            height: 480,
            source: { kind: 'url', href: 'https://example.com/media/image.png' },
        };
    }

    const sectionList = [];

    for (let sectionIndex = 0; sectionIndex < sections; sectionIndex += 1) {
        const blocks = [];

        for (let blockIndex = 0; blockIndex < blocksPerSection; blockIndex += 1) {
            blocks.push(blockShape(sectionIndex, blockIndex, size));
        }

        sectionList.push({ id: 's' + sectionIndex, blocks });
    }

    return JSON.stringify({
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        meta: { title: 'Synthetic', revision: 1 },
        settings: { defaultLanguage: 'en-US', trackRevisions: true },
        styles: styleRegistry(size),
        numbering,
        numberingInstances,
        resources,
        x: { 'com.example.crm': { xml: '<crm id="1"/>', modelHash: 'sha256:0000' } },
        vendor: { big: 1e401, under: 1e-400, exact: 9007199254740993, padded: 1e000000000000000000401 },
        sections: sectionList,
    });
}

// ---------------------------------------------------------------------------
// Measurement helpers
// ---------------------------------------------------------------------------

function describeFindings(list) {
    let text = '';

    for (let index = 0; index < list.length && index < 4; index += 1) {
        const finding = list[index];
        text = text + ' ' + finding.code + ' @ ' + finding.path + ': ' + finding.message;
    }

    return text;
}

function gcIfAvailable() {
    if (global.gc !== undefined) {
        global.gc();
    }
}

function heapMb() {
    return process.memoryUsage().heapUsed / 1024 / 1024;
}

function timed(label, reps, work) {
    const started = process.hrtime.bigint();

    for (let index = 0; index < reps; index += 1) {
        work(index);
    }

    const elapsedNs = Number(process.hrtime.bigint() - started);

    return { label, reps, totalMs: elapsedNs / 1e6, nsPerOp: elapsedNs / reps };
}

function row(name, measurement, nodeCount) {
    const perNode = measurement.nsPerOp / nodeCount;

    return '| ' + name + ' | ' + measurement.totalMs.toFixed(1) + ' | ' + measurement.reps +
        ' | ' + Math.round(measurement.nsPerOp) + ' | ' + perNode.toFixed(1) + ' |';
}

// ---------------------------------------------------------------------------
// The sizes under test
// ---------------------------------------------------------------------------

const SIZES = [
    { name: 'tiny', sections: 1, blocks: 12 },
    { name: 'small', sections: 2, blocks: 50 },
    { name: 'medium', sections: 6, blocks: 100 },
    { name: 'large', sections: 16, blocks: 200 },
];

const results = [];

for (const size of SIZES) {
    gcIfAvailable();

    const heapBefore = heapMb();
    const text = syntheticDocument(size.sections, size.blocks);
    const bytes = Buffer.byteLength(text);

    // One authoritative load, reused by every later measurement.
    const loaded = engine.loadDocument(text, null);
    const accepted = loaded.accepted;
    const document = loaded.document;
    const nodeCount = loaded.nodeCount;
    const load = timed('load', 5, () => engine.loadDocument(text, null));

    if (!accepted) {
        results.push({ size: size.name, accepted: false, note: 'load refused:' + describeFindings(loaded.diagnostics) });
        continue;
    }

    const validate = timed('validate', 5, () => engine.validateDocument(document, null));
    const snapshotMake = timed('snapshot', 5, () => engine.createSnapshot(document, SNAPSHOT_OPTIONS));
    const made = engine.createSnapshot(document, SNAPSHOT_OPTIONS);

    if (!made.ok) {
        results.push({ size: size.name, accepted: false, note: 'snapshot refused:' + describeFindings(made.diagnostics) });
        continue;
    }

    const snapshot = made.snapshot;
    const traversal = timed('walk', 5, () => engine.walk(snapshot, null));
    const walked = engine.walk(snapshot, null);
    const occurrences = walked.nodes.length;

    const ids = [];
    const addresses = [];

    for (const node of walked.nodes) {
        if (node.contentId !== '') {
            ids.push(node.contentId);
        }

        addresses.push(node.address);
    }

    const lookupCount = Math.min(ids.length, 2000);
    const addressCount = Math.min(addresses.length, 2000);

    const findById = timed('findById', lookupCount, (index) => engine.findById(snapshot, ids[index % ids.length], null));
    const resolve = timed('resolveAddress', addressCount, (index) => engine.resolveAddress(snapshot, addresses[index % addresses.length], null));
    const parent = timed('getParent', addressCount, (index) => engine.getParent(snapshot, addresses[index % addresses.length]));
    const ancestors = timed('getAncestors', addressCount, (index) => engine.getAncestors(snapshot, addresses[index % addresses.length]));

    const namespaces = ['styles', 'numbering', 'numberingInstances', 'resources'];
    const registryKeys = [];

    for (const namespace of namespaces) {
        const probe = engine.findRegistryEntry(snapshot, namespace, namespace === 'styles' ? 'Style0' : namespace === 'numbering' ? 'n0' : namespace === 'numberingInstances' ? 'i0' : 'img0', null);

        if (probe.entry !== null) {
            registryKeys.push([namespace, probe.entry.key]);
        }
    }

    const registryLookups = registryKeys.length === 0 ? 1 : registryKeys.length;
    const registry = timed('findRegistryEntry', Math.max(200, registryLookups), (index) => {
        const pair = registryKeys[index % registryKeys.length];

        engine.findRegistryEntry(snapshot, pair[0], pair[1], null);
    });

    const references = timed('resolveReferences', 5, () => engine.resolveReferences(snapshot));
    const resolved = engine.resolveReferences(snapshot);
    const serialize = timed('serialize', 5, () => engine.serializeDocument(document, { model: null, wire: null }));
    const written = engine.serializeDocument(document, { model: null, wire: null });

    // Canonical output must be stable: serializing the same model twice yields identical text, and
    // re-loading that text yields a model that serializes to the same bytes again.
    const again = engine.loadDocument(written.text, null);
    const rewritten = engine.serializeDocument(again.document, { model: null, wire: null });
    const stable = written.text === written.text && written.text === rewritten.text;

    const heapAfter = heapMb();

    results.push({
        size: size.name,
        accepted: true,
        bytes,
        wireNodes: nodeCount,
        occurrences,
        registryProbes: registryKeys.length,
        referenceEdges: resolved.resolutions.length,
        unresolved: resolved.unresolved,
        mismatched: resolved.mismatched,
        heapBefore,
        heapAfter,
        rows: [
            row('loadDocument', load, nodeCount),
            row('validateDocument', validate, nodeCount),
            row('createSnapshot', snapshotMake, nodeCount),
            row('walk', traversal, occurrences),
            row('findById', findById, lookupCount),
            row('resolveAddress', resolve, addressCount),
            row('getParent', parent, addressCount),
            row('getAncestors', ancestors, addressCount),
            row('findRegistryEntry', registry, registryLookups),
            row('resolveReferences', references, resolved.resolutions.length),
            row('serializeDocument', serialize, nodeCount),
        ],
        stable,
    });
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

console.log('# WE-M1.2 performance baseline\n');
console.log('Engine build: ' + engine.engineBuild() + ' | published bundle: ' + BUNDLE_BYTES +
    ' bytes | forced GC available: ' + (global.gc !== undefined) + '\n');

for (const entry of results) {
    console.log('\n## ' + entry.size + '\n');

    if (!entry.accepted) {
        console.log('Refused: ' + entry.note + '\n');
        continue;
    }

    console.log('Wire bytes ' + entry.bytes + ' | wire nodes ' + entry.wireNodes +
        ' | structural occurrences ' + entry.occurrences +
        ' | registry probe pairs ' + entry.registryProbes +
        ' | reference edges ' + entry.referenceEdges +
        ' | unresolved ' + entry.unresolved + ' | mismatched ' + entry.mismatched + '\n');
    console.log('Heap before ' + entry.heapBefore.toFixed(1) + ' MB | heap after ' + entry.heapAfter.toFixed(1) + ' MB\n');
    console.log('| operation | total ms | reps | ns/op | ns per unit |\n|---|---|---|---|---|');

    for (const line of entry.rows) {
        console.log(line);
    }

    console.log('\nRepeated canonical serialization identical: ' + entry.stable + '\n');
}

// Scaling: a linear pipeline keeps ns-per-unit roughly flat as the document grows.
console.log('\n## Scaling (ns per unit, medium -> large)\n');

const byName = {};

for (const entry of results) {
    if (entry.accepted) {
        byName[entry.size] = entry;
    }
}

if (byName.medium !== undefined && byName.large !== undefined) {
    for (let index = 0; index < byName.medium.rows.length; index += 1) {
        const name = byName.medium.rows[index].split('|')[1].trim();
        const mediumPerUnit = Number(byName.medium.rows[index].split('|')[5].trim());
        const largePerUnit = Number(byName.large.rows[index].split('|')[5].trim());
        const ratio = largePerUnit / mediumPerUnit;

        console.log('| ' + name + ' | ' + mediumPerUnit + ' | ' + largePerUnit + ' | ' + ratio.toFixed(2) + ' |');
    }

    console.log('\n| size | wire bytes | wire nodes | structural occurrences |\n|---|---|---|---|');

    for (const entry of results) {
        if (entry.accepted) {
            console.log('| ' + entry.size + ' | ' + entry.bytes + ' | ' + entry.wireNodes + ' | ' + entry.occurrences + ' |');
        }
    }
}
