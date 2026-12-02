// WE-M1.2-R1 (M12-F06) traversal allocation harness.
//
// WE-M1.2 built the whole pending child list of a frame before it consulted the node allowance, so a
// small budget applied to a wide section still materialised every child of that section. WE-M1.2-R1
// enumerates children through a cursor, so one child exists at a time and the allowance is charged
// before the next frame is built. This harness measures the result rather than asserting a target:
// nothing here fails on a threshold.
//
// Run after building:  npm run build && node tools/measure-traversal-allocation.mjs

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

function wideDocument(blocks) {
    let body = '';

    for (let index = 0; index < blocks; index += 1) {
        body += (index === 0 ? '' : ',') + '{"id":"b' + index + '","type":"paragraph","content":[{"text":"x"}]}';
    }

    return '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[' + body + ']}]}';
}

function deepDocument(groups) {
    let inner = '{"id":"leaf","type":"paragraph","content":[{"text":"x"}]}';

    for (let level = 0; level < groups; level += 1) {
        inner = '{"id":"g' + level + '","type":"group","blocks":[' + inner + ']}';
    }

    return '{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[' + inner + ']}]}';
}

function snapshotOf(text) {
    const loaded = engine.loadDocument(text, null);

    if (!loaded.accepted) {
        throw new Error('the synthesized document must be accepted: ' + loaded.classification);
    }

    const made = engine.createSnapshot(loaded.document, { limits: null, wire: null, maxDiagnostics: 64, revision: 1 });

    if (!made.ok) {
        throw new Error('the synthesized document must build a snapshot: ' + made.diagnostics.map((f) => f.code).join(','));
    }

    return made.snapshot;
}

function measure(label, body) {
    const before = process.memoryUsage().heapUsed;
    const started = process.hrtime.bigint();
    const outcome = body();
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1_000_000;
    const after = process.memoryUsage().heapUsed;

    return { label, elapsedMs, heapGrowthMb: (after - before) / 1024 / 1024, outcome };
}

function report(row) {
    console.log(
        row.label +
            ' | ' +
            row.elapsedMs.toFixed(1) +
            ' ms | ' +
            row.heapGrowthMb.toFixed(2) +
            ' MB | ' +
            row.detail
    );
}

console.log('# WE-M1.2-R1 traversal allocation');
console.log('node ' + process.version + ' | bundle ' + BUNDLE_BYTES + ' bytes | forced gc: ' + (typeof global.gc === 'function'));

// ---------------------------------------------------------------------------
// Wide documents: one section owning many blocks.
// ---------------------------------------------------------------------------

for (const blocks of [1000, 100000]) {
    const built = measure('build the ' + blocks + '-block document', () => wideDocument(blocks));
    const snapshot = snapshotOf(wideDocument(blocks));
    const full = measure('walk every occurrence (allowance permits it)', () => engine.walk(snapshot, null));

    console.log('');
    console.log('## wide ' + blocks + ' blocks');
    console.log('wire bytes ' + built.outcome.length + ' | structural occurrences ' + full.outcome.nodes.length);
    report({ ...built, detail: 'document text built'});
    report({ ...full, detail: full.outcome.nodes.length + ' nodes | ' + (full.elapsedMs * 1e6 / full.outcome.nodes.length).toFixed(1) + ' ns per occurrence' });

    const limited = measure('walk with an allowance of 8', () => engine.walk(snapshot, { maxNodes: 8 }));

    report({ ...limited, detail: limited.outcome.nodes.length + ' nodes | over-budget diagnostic present: ' + limited.outcome.diagnostics.some((f) => f.code === 'validation.limit-exceeded') });

    // The WE-M1.2 strategy, reconstructed here so the temporary allocation it incurred is measurable
    // on the same process as the incremental one above. It is not a re-run of the superseded walker.
    const eager = measure('eager child-frame list of the same width (WE-M1.2 strategy)', () => {
        const frames = [];

        for (let index = 0; index < blocks; index += 1) {
            frames.push({ kind: 'block', container: 'blocks', childIndex: index, depth: 2, address: { snapshotId: snapshot.identity, path: [{ container: 'sections', index: 0 }, { container: 'blocks', index }] }, parent: null, contentId: 'b' + index });
        }

        return frames;
    });

    report({ ...eager, detail: eager.outcome.length + ' frames materialised before any allowance was consulted' });
    console.log('');
}

// ---------------------------------------------------------------------------
// Deep documents: nesting at the supported canonical limit.
// ---------------------------------------------------------------------------

for (const groups of [16, 63]) {
    const snapshot = snapshotOf(deepDocument(groups));
    const walked = measure('walk every occurrence', () => engine.walk(snapshot, null));
    let deepest = 0;

    for (const node of walked.outcome.nodes) {
        if (node.depth > deepest) {
            deepest = node.depth;
        }
    }

    console.log('');
    console.log('## deep ' + groups + ' nested groups');
    report({ ...walked, detail: walked.outcome.nodes.length + ' nodes | deepest depth ' + deepest + ' | ' + (walked.elapsedMs * 1e6 / walked.outcome.nodes.length).toFixed(1) + ' ns per occurrence' });

    const limited = measure('walk with an allowance of 4', () => engine.walk(snapshot, { maxNodes: 4 }));

    report({ ...limited, detail: limited.outcome.nodes.length + ' nodes | stopped mid-chain' });
    console.log('');
}
