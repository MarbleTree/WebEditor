// WE-M1.4.6 (WP5): the consolidated performance baseline for the complete WE-M1.4 transaction engine.
//
// WE-M1.4.1..WE-M1.4.5-R1 each measured their own primitives as they landed. This run re-measures the
// representative rows of that evidence against the single artifact the Blazor host actually loads - the
// published WE-M1.4.6 bundle - so the milestone tables describe one build rather than six.
//
//   I01  Small documents: the applied single-command floor.
//   I02  Long text containers: does a text command stay bounded by the occurrences it touches?
//   I03  Many inline runs: does a mark command stay bounded by the affected run window?
//   I04  Wide documents: what does one structural command cost when it must publish many corrections?
//   I05  Deeply nested documents: does a deep structural path stay bounded?
//   I06  Mixed multi-command transactions: charges read back through the public allowance boundary.
//   I07  Repeated public position and selection mapping over one composed mapping.
//   I08  Wide-document net correction publication: charge paid versus records published.
//   I09  Early versus late refusal, applied and refused rows kept apart.
//   I10  No-change planning work: charged, but cheaper than the applied command.
//   I11  CP0-A counting boundaries: exact-at-allowance acceptance, capped-count refusal, payload domain,
//        and an intermediate violation refused before the next command runs.
//
// Methodology, stated so the rows can be read honestly:
//   * Every timing row names its warmup and iteration counts. Warmup runs the same closure and is discarded.
//   * "elapsed" rows are wall-clock measurements of a public call. "proxy" rows are the nearest observable
//     public operation for a phase, NOT a decomposition of any total: the public surface exposes no per-phase hook.
//   * Applied and refused outcomes are labelled in the row, because a refusal and an application are different
//     amounts of work.
//   * The allowance-boundary rows are the source-level evidence: the smallest allowance at which a whole command
//     list applies is exactly the charge the implementation paid for that family.
//   * Heap deltas are reported as corroboration only; they are not allocation evidence.
//   * Nothing here fails on a threshold. The numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-4-6-consolidated.mjs

const fs = (await import('node:fs')).default;
const crypto = (await import('node:crypto')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_URL = new URL('../dist/webeditor-engine.esm.js', import.meta.url);
const BUNDLE_BYTES = fs.readFileSync(BUNDLE_URL).length;
const BUNDLE_SHA = crypto.createHash('sha256').update(fs.readFileSync(BUNDLE_URL)).digest('hex');

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

const HEAD = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[';
const TAIL = ']}]}';

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

function plainText(text) {
    return '[{"type":"text","text":"' + text + '"}]';
}

function manyRuns(count, marker) {
    const runs = [];

    for (let run = 0; run < count; run += 1) {
        runs.push('{"type":"text","text":"' + marker + run + '"}');
    }

    return runs.join(',');
}

function wideSiblings(count) {
    const blocks = [];

    for (let sibling = 0; sibling < count; sibling += 1) {
        blocks.push(paragraph('p' + sibling, plainText('ab' + sibling)));
    }

    return blocks.join(',');
}

function nestedChain(depth, leafBlocks, prefix) {
    let inner = leafBlocks;

    for (let level = 0; level < depth; level += 1) {
        const kind = level % 3;
        const tag = prefix + level;

        if (kind === 0) {
            inner = '{"id":"' + tag + 'i","blocks":[' + inner + ']}';
        } else if (kind === 1) {
            inner = '{"id":"' + tag + 'c","blocks":[' + paragraph(tag + 'cp', plainText('cell')) + ',' + inner + ']}';
        } else {
            inner = '{"id":"' + tag + 'b","type":"group","blocks":[' + inner + ']}';
        }

        if (kind === 0) {
            inner = '{"id":"' + tag + '","type":"list","ordered":true,"numberingId":"n1","numberingInstanceId":"i1","items":[' + inner + ']}';
        } else if (kind === 1) {
            inner = '{"id":"' + tag + '","type":"table","columns":[{"width":165}],"rows":[{"id":"' + tag + 'r","cells":[' + inner + ']}]}';
        } else {
            inner = '{"id":"' + tag + '","type":"blockquote","quoteStyle":"accent","blocks":[' + inner + ']}';
        }
    }

    return inner;
}

const NUMBERING = '"numbering":{"n1":{"levels":[{"level":0,"format":"decimal","text":"%1.","start":1}]}}';
const INSTANCES = '"numberingInstances":{"i1":{"numberingId":"n1"}}';

function documentWithRegistries(sections, registries) {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],' +
        '"sections":[' + sections.join(',') + '],' + registries + '}';
}

function sectionWith(blocks) {
    return '{"id":"s1","blocks":[' + blocks + ']}';
}

const BOLD = { type: 'bold' };
const COLOUR = { type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } };

// CP0-A fixtures, at a scale small enough to read. Authored JSON carries the short colour form while commands carry
// the in-memory colour shape above, so the two forms are deliberately different and are not interchangeable.
const CP0A_PLAIN = HEAD +
    paragraph('p1', plainText('abcdef')) + ',' +
    paragraph('p2', plainText('ghij')) +
    TAIL;
const CP0A_MODEL = HEAD +
    paragraph('p1', '[{"type":"text","text":"abc","marks":[{"type":"color","value":"#FF0000"}]},{"type":"text","text":"def"}]') + ',' +
    paragraph('p2', '[{"type":"text","text":"ghi","marks":[{"type":"color","value":"#FF0000"}]},{"type":"text","text":"j"}]') +
    TAIL;

function cp0aPayloadSource(items) {
    let bag = '{"a":[';

    for (let i = 1; i <= items; i += 1) {
        bag += (i === 1 ? '' : ',') + i;
    }

    bag += ']}';

    return HEAD +
        paragraph('pA', '[{"type":"text","text":"abcdef","customField":' + bag + '}]') + ',' +
        paragraph('pB', plainText('ghij')) + TAIL;
}

// ---------------------------------------------------------------------------
// Commands (every coordinate belongs to the origin snapshot)
// ---------------------------------------------------------------------------

function position(container, offset, affinity) {
    return { container, offset, affinity };
}

function selection(container, first, second) {
    return { anchor: position(container, first, 'downstream'), focus: position(container, second, 'downstream') };
}

function insertText(container, offset, text) {
    return { kind: 'insertText', container, offset, affinity: 'downstream', text };
}

function deleteSelection(container, first, second) {
    return { kind: 'deleteSelection', selection: selection(container, first, second) };
}

function replaceSelection(container, first, second, text) {
    return { kind: 'replaceSelection', selection: selection(container, first, second), text };
}

function setMarks(container, first, second, marks) {
    return { kind: 'setMarks', selection: selection(container, first, second), marks };
}

function clearMarks(container, first, second, marks) {
    return { kind: 'clearMarks', selection: selection(container, first, second), marks };
}

function splitBlock(container, offset, newId) {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId };
}

function mergeBlocks(first, second) {
    return { kind: 'mergeBlocks', first, second };
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

function load(source) {
    const loaded = engine.loadDocument(source, null);

    if (!loaded.accepted) {
        const blocking = loaded.diagnostics.filter((finding) => finding.severity === 'error').map((finding) => finding.code);

        throw new Error('the shape must be accepted: ' + blocking.join(', '));
    }

    const made = engine.createSnapshot(loaded.document, null);

    if (!made.ok) {
        throw new Error('the shape must publish as a snapshot: ' + JSON.stringify(made.diagnostics).slice(0, 200));
    }

    return made.snapshot;
}

function addressOf(snapshot, id) {
    const found = engine.findById(snapshot, id, null);

    if (found.status !== 'found') {
        throw new Error('the container must resolve: ' + found.status);
    }

    return found.address;
}

function withAllowances(overrides) {
    const widened = {
        maxCommands: 4096,
        maxInsertedCodePoints: 65536,
        maxAffectedOccurrences: 65536,
        maxStructuralChanges: 65536,
        maxMappingSteps: 65536,
        maxAddressCorrections: 65536,
        maxWorkingCopyNodes: 65536,
        maxResultNodes: 65536,
    };

    return { limits: Object.assign(widened, overrides) };
}

// warmup runs the same closure first and is discarded; iterations are the timed repetitions.
function measure(label, warmup, iterations, work) {
    for (let probe = 0; probe < warmup; probe += 1) {
        work(probe);
    }

    const heapBefore = process.memoryUsage().heapUsed;
    const startedAt = process.hrtime.bigint();
    let sink = 0;

    for (let probe = 0; probe < iterations; probe += 1) {
        sink += work(probe);
    }

    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const heapAfter = process.memoryUsage().heapUsed;

    return {
        label,
        warmup,
        iterations,
        totalMs: Math.round(elapsedMs * 100) / 100,
        perOperationMs: Math.round((elapsedMs / iterations) * 10000) / 10000,
        heapDeltaKb: Math.round((heapAfter - heapBefore) / 1024),
        sink,
    };
}

function report(rows) {
    for (const row of rows) {
        console.log('  ' + row.label + ' | warmup ' + row.warmup + ' | ' + row.iterations + ' ops | ' +
            row.totalMs + ' ms total | ' + row.perOperationMs + ' ms/op | ' + row.heapDeltaKb + ' kB heap');
    }
}

function outcomeOf(transaction) {
    return transaction.status + ' / ' + transaction.commandsApplied + ' applied' +
        (transaction.diagnostics.length > 0 ? ' · ' + transaction.diagnostics[0].code : '');
}

function messageOf(transaction) {
    return transaction.diagnostics.length > 0 ? transaction.diagnostics[0].message : '';
}

function stepsOf(transaction) {
    return transaction.mapping === null || transaction.mapping === undefined ? -1 : transaction.mapping.steps.length;
}

function correctionsOf(transaction) {
    return transaction.mapping === null || transaction.mapping === undefined ? -1 : transaction.mapping.addressCorrections.length;
}

// The smallest allowance at which the whole list applies is the figure the transaction actually paid. A no-change
// outcome is not a refusal, so it counts as paying within the allowance. Raising one allowance can only accept more
// work, so the boundary is found by bisection (13 probes) rather than by a linear scan, which would re-run an
// expensive wide-document transaction thousands of times. The search starts at 1 because a public allowance of 0 is
// refused as settings rather than treated as a charge of zero.
function smallestAllowance(snapshot, commands, key, ceiling) {
    const applies = (allowance) => {
        const overrides = {};
        overrides[key] = allowance;

        return ['applied', 'no-change'].includes(engine.applyTransaction(snapshot, commands, withAllowances(overrides)).status);
    };

    if (!applies(ceiling)) {
        return -1;
    }

    let low = 1;
    let high = ceiling;

    while (low < high) {
        const middle = (low + high) >> 1;

        if (applies(middle)) {
            high = middle;
        } else {
            low = middle + 1;
        }
    }

    return low;
}

function pathOf(address) {
    return address.path.map((step) => step.container + '[' + step.index + ']').join('.');
}

console.log('WE-M1.4.6 consolidated transaction-engine baseline');
console.log('node ' + process.version + ' · bundle ' + BUNDLE_BYTES + ' bytes · sha256 ' + BUNDLE_SHA);
console.log('unicode ' + process.versions.unicode + ' · Intl.Segmenter: ' + (typeof Intl.Segmenter === 'undefined' ? 'false' : 'true'));

// ---------------------------------------------------------------------------
// Shape inventory
// ---------------------------------------------------------------------------

const SHAPES = [
    { name: 'small ordinary (3 paragraphs, one marked)', containerId: 'p1', source: HEAD +
        paragraph('p1', '[{"type":"text","text":"abcdef","marks":[' + JSON.stringify(BOLD) + ']}]') + ',' +
        paragraph('p2', plainText('ghij')) + ',' +
        paragraph('p3', plainText('klmnop')) + TAIL },
    { name: 'long text container (one 20 000-unit run)', containerId: 'pLong', source: HEAD + paragraph('pLong', plainText('a'.repeat(20000))) + TAIL },
    { name: 'many inline runs (600 runs in one paragraph)', containerId: 'pRuns', source: HEAD + paragraph('pRuns', '[' + manyRuns(600, 'r') + ']') + TAIL },
    { name: 'wide document (600 sibling paragraphs)', containerId: 'p300', source: HEAD + wideSiblings(600) + TAIL },
    { name: 'deeply nested parents (12 levels)', containerId: 'pDeepA', source: documentWithRegistries([sectionWith(nestedChain(12, [
        paragraph('pDeepA', plainText('abcdef')),
        paragraph('pDeepB', plainText('ghij')),
        paragraph('pDeepC', plainText('klmn')),
    ], 'n'))], NUMBERING + ',' + INSTANCES) },
];

console.log('');
console.log('shape inventory');

for (const shape of SHAPES) {
    const snapshot = load(shape.source);
    shape.snapshot = snapshot;
    shape.canonical = snapshot.canonicalText().text;
    console.log('  ' + shape.name + ' | ' + shape.source.length + ' source bytes | ' + shape.canonical.length +
        ' canonical bytes | ' + snapshot.structuralNodeCount() + ' structural nodes');
}

// ---------------------------------------------------------------------------
// I01-I05: one applied command per shape, plus the public mapping it publishes
// ---------------------------------------------------------------------------

const SINGLE = [
    { name: 'small ordinary', shape: SHAPES[0], commands: (s) => [insertText(addressOf(s, 'p2'), 2, 'Q')] },
    { name: 'long text container', shape: SHAPES[1], commands: (s) => [insertText(addressOf(s, 'pLong'), 10000, 'Q')] },
    { name: 'many inline runs', shape: SHAPES[2], commands: (s) => [setMarks(addressOf(s, 'pRuns'), 1, 4, [BOLD])] },
    { name: 'wide document', shape: SHAPES[3], commands: (s) => [splitBlock(addressOf(s, 'p0'), 2, 'pSplit')] },
    { name: 'deeply nested parents', shape: SHAPES[4], commands: (s) => [splitBlock(addressOf(s, 'pDeepA'), 2, 'pDeepSplit')] },
];

console.log('');
console.log('I01-I05: one applied command per shape (elapsed, applied outcome)');

for (const entry of SINGLE) {
    const snapshot = entry.shape.snapshot;
    const commands = entry.commands(snapshot);
    const applied = engine.applyTransaction(snapshot, commands, withAllowances({}));
    const iterations = applied.status === 'applied' ? 200 : 0;

    console.log('  ' + entry.name + ' | ' + outcomeOf(applied) + ' | steps ' + stepsOf(applied) +
        ' | corrections ' + correctionsOf(applied));

    if (iterations > 0) {
        const ownContainer = commands[0].container;
        report([
            measure('single command total (elapsed, applied)', 20, iterations, () => engine.applyTransaction(snapshot, commands, withAllowances({})).commandsApplied),
            measure('public position mapping of the commanded container (elapsed)', 20, iterations, () => engine.mapPosition(applied.mapping, { container: ownContainer, offset: 1, affinity: 'downstream' }, null).status === 'ok' ? 1 : 0),
        ]);
    }
}

// ---------------------------------------------------------------------------
// I02: long text container, three text commands
// ---------------------------------------------------------------------------

console.log('');
console.log('I02: long text container (bounded by touched occurrences, not by the 20 000-unit container)');
{
    const snapshot = SHAPES[1].snapshot;
    const rows = [];

    for (const [name, commands] of [
        ['insertText at the container midpoint', [insertText(addressOf(snapshot, 'pLong'), 10000, 'Q')]],
        ['deleteSelection over 200 units', [deleteSelection(addressOf(snapshot, 'pLong'), 1000, 1200)]],
        ['replaceSelection over 200 units', [replaceSelection(addressOf(snapshot, 'pLong'), 1000, 1200, 'XY')]],
    ]) {
        const applied = engine.applyTransaction(snapshot, commands, withAllowances({}));
        console.log('  ' + name + ' | ' + outcomeOf(applied) + ' | steps ' + stepsOf(applied));
        rows.push(measure(name + ' (elapsed, ' + applied.status + ')', 20, 100, () => engine.applyTransaction(snapshot, commands, withAllowances({})).commandsApplied));
    }

    report(rows);
    console.log('  affected-occurrence charge read back: ' + smallestAllowance(snapshot, [insertText(addressOf(snapshot, 'pLong'), 10000, 'Q')], 'maxAffectedOccurrences', 4096));
}

// ---------------------------------------------------------------------------
// I03: many inline runs, mark commands
// ---------------------------------------------------------------------------

console.log('');
console.log('I03: many inline runs (600 runs, three-run window)');
{
    const snapshot = SHAPES[2].snapshot;
    const rows = [];

    for (const [name, commands] of [
        ['setMarks over a three-run window', [setMarks(addressOf(snapshot, 'pRuns'), 1, 4, [BOLD])]],
        ['clearMarks over the same window', [clearMarks(addressOf(snapshot, 'pRuns'), 1, 4, [BOLD])]],
        ['three setMarks commands, disjoint windows', [
            setMarks(addressOf(snapshot, 'pRuns'), 1, 4, [BOLD]),
            setMarks(addressOf(snapshot, 'pRuns'), 10, 13, [BOLD]),
            setMarks(addressOf(snapshot, 'pRuns'), 20, 23, [BOLD]),
        ]],
    ]) {
        const applied = engine.applyTransaction(snapshot, commands, withAllowances({}));
        console.log('  ' + name + ' | ' + outcomeOf(applied) + ' | steps ' + stepsOf(applied));
        rows.push(measure(name + ' (elapsed, ' + applied.status + ')', 20, 100, () => engine.applyTransaction(snapshot, commands, withAllowances({})).commandsApplied));
    }

    report(rows);
    console.log('  affected-occurrence charge for the three-command list: ' +
        smallestAllowance(snapshot, [
            setMarks(addressOf(snapshot, 'pRuns'), 1, 4, [BOLD]),
            setMarks(addressOf(snapshot, 'pRuns'), 10, 13, [BOLD]),
            setMarks(addressOf(snapshot, 'pRuns'), 20, 23, [BOLD]),
        ], 'maxAffectedOccurrences', 4096));
}

// ---------------------------------------------------------------------------
// I04 / I08: wide document, correction publication
// ---------------------------------------------------------------------------

console.log('');
console.log('I04/I08: wide document correction publication');
{
    const snapshot = SHAPES[3].snapshot;
    const commands = [splitBlock(addressOf(snapshot, 'p0'), 2, 'pSplit')];
    const applied = engine.applyTransaction(snapshot, commands, withAllowances({}));

    console.log('  one split at the first sibling | ' + outcomeOf(applied) + ' | steps ' + stepsOf(applied) +
        ' | published net corrections ' + correctionsOf(applied));
    console.log('  address-correction charge read back: ' + smallestAllowance(snapshot, commands, 'maxAddressCorrections', 4096));

    const far = addressOf(snapshot, 'p599');
    report([
        measure('split at the first sibling (elapsed, applied)', 10, 25, () => engine.applyTransaction(snapshot, commands, withAllowances({})).commandsApplied),
        measure('mapPosition of the last sibling through the published mapping (elapsed)', 20, 200, () => engine.mapPosition(applied.mapping, { container: far, offset: 1, affinity: 'downstream' }, null).status === 'ok' ? 1 : 0),
    ]);

    const threeSplits = [
        splitBlock(addressOf(snapshot, 'p0'), 2, 'pS1'),
        splitBlock(addressOf(snapshot, 'p1'), 2, 'pS2'),
        splitBlock(addressOf(snapshot, 'p2'), 2, 'pS3'),
        setMarks(addressOf(snapshot, 'p3'), 1, 3, [BOLD]),
    ];
    const wideMixed = engine.applyTransaction(snapshot, threeSplits, withAllowances({}));
    console.log('  three splits plus a format | ' + outcomeOf(wideMixed) + ' | steps ' + stepsOf(wideMixed) +
        ' | published net corrections ' + correctionsOf(wideMixed));
    console.log('  charges read back: structural=' + smallestAllowance(snapshot, threeSplits, 'maxStructuralChanges', 4096) +
        ' corrections=' + smallestAllowance(snapshot, threeSplits, 'maxAddressCorrections', 4096) +
        ' workingCopyNodes=' + smallestAllowance(snapshot, threeSplits, 'maxWorkingCopyNodes', 4096));
    report([measure('three splits plus a format (elapsed, applied)', 5, 25, () => engine.applyTransaction(snapshot, threeSplits, withAllowances({})).commandsApplied)]);
}

// ---------------------------------------------------------------------------
// I05: deeply nested document
// ---------------------------------------------------------------------------

console.log('');
console.log('I05: deeply nested document (12 levels, leaf paragraph)');
{
    const snapshot = SHAPES[4].snapshot;
    const leaf = addressOf(snapshot, 'pDeepA');
    console.log('  leaf address depth: ' + leaf.path.length + ' steps');

    const commands = [splitBlock(leaf, 2, 'pDeepSplit')];
    const applied = engine.applyTransaction(snapshot, commands, withAllowances({}));
    console.log('  split at the leaf | ' + outcomeOf(applied) + ' | steps ' + stepsOf(applied) + ' | corrections ' + correctionsOf(applied));

    report([
        measure('split at the leaf (elapsed, applied)', 20, 100, () => engine.applyTransaction(snapshot, commands, withAllowances({})).commandsApplied),
        measure('mapPosition of the leaf through the published mapping (elapsed)', 20, 200, () => engine.mapPosition(applied.mapping, { container: leaf, offset: 1, affinity: 'downstream' }, null).status === 'ok' ? 1 : 0),
    ]);
}

// ---------------------------------------------------------------------------
// I06: mixed multi-command transactions, charges read back
// ---------------------------------------------------------------------------

console.log('');
console.log('I06: mixed multi-command transactions (structural first, then text and mark mutation)');

const MIXED = [
    { name: 'small mixed transaction', shape: SHAPES[0], commands: (s) => [
        splitBlock(addressOf(s, 'p2'), 2, 'pMix1'),
        insertText(addressOf(s, 'p3'), 2, 'Q'),
        setMarks(addressOf(s, 'p1'), 1, 3, [BOLD]),
        deleteSelection(addressOf(s, 'p3'), 4, 6),
    ] },
    { name: 'nested mixed transaction', shape: SHAPES[4], commands: (s) => [
        splitBlock(addressOf(s, 'pDeepA'), 2, 'pMix2'),
        setMarks(addressOf(s, 'pDeepB'), 1, 3, [BOLD]),
        insertText(addressOf(s, 'pDeepC'), 1, 'Q'),
    ] },
];

for (const entry of MIXED) {
    const snapshot = entry.shape.snapshot;
    const commands = entry.commands(snapshot);
    const applied = engine.applyTransaction(snapshot, commands, withAllowances({}));

    console.log('  ' + entry.name + ' | ' + outcomeOf(applied) + ' | steps ' + stepsOf(applied) + ' | corrections ' + correctionsOf(applied));
    console.log('    charges read back: affected=' + smallestAllowance(snapshot, commands, 'maxAffectedOccurrences', 4096) +
        ' structural=' + smallestAllowance(snapshot, commands, 'maxStructuralChanges', 4096) +
        ' steps=' + smallestAllowance(snapshot, commands, 'maxMappingSteps', 4096) +
        ' corrections=' + smallestAllowance(snapshot, commands, 'maxAddressCorrections', 4096) +
        ' workingCopyNodes=' + smallestAllowance(snapshot, commands, 'maxWorkingCopyNodes', 4096));

    report([measure(entry.name + ' total (elapsed, applied)', 10, 50, () => engine.applyTransaction(snapshot, commands, withAllowances({})).commandsApplied)]);

    const resultModel = applied.status === 'applied' ? engine.loadDocument(applied.snapshot.canonicalText().text, null).document : null;
    console.log('    phase proxies (explicitly NOT a decomposition of the total above):');
    report([
        measure('  proxy: working-copy construction (canonical print + accepted re-read)', 10, 50, () => engine.loadDocument(snapshot.canonicalText().text, null).nodeCount),
        measure('  proxy: current-state derivation (findById + getSelectionRange + resolvePosition per command)', 10, 50, () => {
            let hits = 0;
            for (const command of commands) {
                const container = command.container !== undefined ? command.container : command.selection.anchor.container;
                const docPosition = { container, offset: 1, affinity: 'downstream' };
                hits += engine.findById(snapshot, 'p1', null).status === 'found' ? 1 : 0;
                hits += engine.getSelectionRange(snapshot, { anchor: docPosition, focus: docPosition }).status === 'ok' ? 1 : 0;
                hits += engine.resolvePosition(snapshot, docPosition).status === 'ok' ? 1 : 0;
            }
            return hits;
        }),
        measure('  proxy: final canonical validation (validateDocument over the result model)', 10, 50, () => (resultModel === null ? 0 : (engine.validateDocument(resultModel, null).ok ? 1 : 0))),
        measure('  proxy: result snapshot construction (createSnapshot over the result model)', 10, 50, () => (resultModel === null ? 0 : (engine.createSnapshot(resultModel, null).ok ? 1 : 0))),
    ]);
}

// ---------------------------------------------------------------------------
// I07: repeated public mapping over one composed mapping
// ---------------------------------------------------------------------------

console.log('');
console.log('I07: repeated public position and selection mapping over one composed mapping');

for (const shape of SHAPES) {
    const snapshot = shape.snapshot;
    const container = addressOf(snapshot, shape.containerId);
    const composed = engine.applyTransaction(snapshot, [
        splitBlock(container, 1, 'pMap1'),
        splitBlock(container, 2, 'pMap2'),
    ], withAllowances({}));

    if (composed.status !== 'applied') {
        console.log('  ' + shape.name + ' | ' + outcomeOf(composed) + ' (mapping rows skipped)');
        continue;
    }

    console.log('  ' + shape.name + ' | ' + outcomeOf(composed) + ' | steps ' + stepsOf(composed) + ' | corrections ' + correctionsOf(composed));
    report([
        measure('mapPosition repeated (elapsed)', 20, 2000, () => engine.mapPosition(composed.mapping, { container, offset: 3, affinity: 'downstream' }, null).status === 'ok' ? 1 : 0),
        measure('mapSelection repeated (elapsed)', 20, 1000, () => engine.mapSelection(composed.mapping, selection(container, 1, 4), null).status === 'ok' ? 1 : 0),
    ]);
}

// ---------------------------------------------------------------------------
// I09: early versus late refusal
// ---------------------------------------------------------------------------

console.log('');
console.log('I09: early versus late refusal (both publish nothing)');
{
    const snapshot = SHAPES[0].snapshot;

    const early = engine.applyTransaction(snapshot, [
        insertText(addressOf(snapshot, 'p2'), 99, 'Q'),
        insertText(addressOf(snapshot, 'p3'), 1, 'Z'),
    ], withAllowances({}));
    const late = engine.applyTransaction(snapshot, [
        insertText(addressOf(snapshot, 'p2'), 1, 'A'),
        insertText(addressOf(snapshot, 'p3'), 1, 'B'),
        insertText(addressOf(snapshot, 'p1'), 1, 'C'),
    ], withAllowances({ maxInsertedCodePoints: 2 }));
    const all = engine.applyTransaction(snapshot, [
        insertText(addressOf(snapshot, 'p2'), 1, 'A'),
        insertText(addressOf(snapshot, 'p3'), 1, 'B'),
        insertText(addressOf(snapshot, 'p1'), 1, 'C'),
    ], withAllowances({}));

    console.log('  early refusal (command 1 invalid) | ' + outcomeOf(early) + ' | ' + (early.snapshot === null ? 'publishes nothing' : 'publishes a snapshot'));
    console.log('  late refusal (three commands, cumulative allowance trips) | ' + outcomeOf(late) + ' | ' + (late.snapshot === null ? 'publishes nothing' : 'publishes a snapshot'));
    console.log('  all three applied | ' + outcomeOf(all) + ' | steps ' + stepsOf(all));

    report([
        measure('early refusal (elapsed, refused)', 20, 200, () => engine.applyTransaction(snapshot, [insertText(addressOf(snapshot, 'p2'), 99, 'Q'), insertText(addressOf(snapshot, 'p3'), 1, 'Z')], withAllowances({})).commandsApplied),
        measure('late refusal (elapsed, refused)', 20, 200, () => engine.applyTransaction(snapshot, [insertText(addressOf(snapshot, 'p2'), 1, 'A'), insertText(addressOf(snapshot, 'p3'), 1, 'B'), insertText(addressOf(snapshot, 'p1'), 1, 'C')], withAllowances({ maxInsertedCodePoints: 2 })).commandsApplied),
        measure('all three applied (elapsed, applied)', 20, 200, () => engine.applyTransaction(snapshot, [insertText(addressOf(snapshot, 'p2'), 1, 'A'), insertText(addressOf(snapshot, 'p3'), 1, 'B'), insertText(addressOf(snapshot, 'p1'), 1, 'C')], withAllowances({})).commandsApplied),
    ]);
}

// ---------------------------------------------------------------------------
// I10: no-change planning work
// ---------------------------------------------------------------------------

console.log('');
console.log('I10: no-change planning work (charged, cheaper than the applied command)');
{
    const snapshot = SHAPES[0].snapshot;
    const noChange = [
        setMarks(addressOf(snapshot, 'p1'), 1, 3, [BOLD]),
        setMarks(addressOf(snapshot, 'p1'), 1, 3, [BOLD]),
        setMarks(addressOf(snapshot, 'p1'), 1, 3, [BOLD]),
    ];
    const applied = [
        setMarks(addressOf(snapshot, 'p1'), 1, 3, [BOLD]),
        setMarks(addressOf(snapshot, 'p2'), 1, 3, [BOLD]),
        setMarks(addressOf(snapshot, 'p3'), 1, 3, [BOLD]),
    ];

    const noChangeResult = engine.applyTransaction(snapshot, noChange, withAllowances({}));
    const appliedResult = engine.applyTransaction(snapshot, applied, withAllowances({}));

    console.log('  three no-change mark commands | ' + outcomeOf(noChangeResult) + ' | steps ' + stepsOf(noChangeResult) + ' | origin kept ' + (noChangeResult.snapshot === null));
    console.log('  three applied mark commands | ' + outcomeOf(appliedResult) + ' | steps ' + stepsOf(appliedResult));
    console.log('  affected-occurrence charge for the no-change list: ' + smallestAllowance(snapshot, noChange, 'maxAffectedOccurrences', 4096));

    report([
        measure('three no-change mark commands (elapsed, no-change)', 20, 200, () => engine.applyTransaction(snapshot, noChange, withAllowances({})).commandsApplied),
        measure('three applied mark commands (elapsed, applied)', 20, 200, () => engine.applyTransaction(snapshot, applied, withAllowances({})).commandsApplied),
    ]);
}

// ---------------------------------------------------------------------------
// I11: CP0-A counting boundaries
// ---------------------------------------------------------------------------

console.log('');
console.log('I11: CP0-A counting boundaries (public allowance probing only)');
{
    const LOWER_BOUND = 'The count stopped at its own boundary, so the figure above is a lower bound and the model is larger still.';
    const plainSnapshot = load(CP0A_PLAIN);
    const modelSnapshot = load(CP0A_MODEL);
    const commands = [insertText(addressOf(modelSnapshot, 'p2'), 1, 'X')];
    const originText = modelSnapshot.canonicalText().text;

    const exact = smallestAllowance(modelSnapshot, commands, 'maxWorkingCopyNodes', 4096);
    const atAllowance = engine.applyTransaction(modelSnapshot, commands, withAllowances({ maxWorkingCopyNodes: exact }));
    const below = engine.applyTransaction(modelSnapshot, commands, withAllowances({ maxWorkingCopyNodes: exact - 1 }));

    console.log('  canonical model-node domain, two colour-marked paragraphs (13 model nodes, 10 structures)');
    console.log('    working-copy charge read back | ' + exact);
    console.log('    exactly at the allowance    | allowance ' + exact + ' | ' + outcomeOf(atAllowance));
    console.log('    one node below            | allowance ' + (exact - 1) + ' | ' + outcomeOf(below));
    console.log('    refusal message           | ' + messageOf(below));
    console.log('    publishes nothing         | ' + (below.snapshot === null && below.mapping === null));
    console.log('    origin kept intact        | ' + (modelSnapshot.canonicalText().text === originText));

    // An origin state that already exceeds the allowance is refused on the private copy, before any command runs, in the
    // copy gate's own wording. The gate that has to distinguish an exact count from a capped one is the working-view gate
    // below, because that is the gate which sees a state the origin never had.

    // The preserved payload domain is a separate counting domain: the model figure says nothing about it.
    const payloadSnapshot = load(cp0aPayloadSource(8));
    const payloadCommands = [insertText(addressOf(payloadSnapshot, 'pB'), 1, 'X'), insertText(addressOf(payloadSnapshot, 'pB'), 2, 'Y')];
    const deeperPayload = load(cp0aPayloadSource(9));
    const deeperCommands = [insertText(addressOf(deeperPayload, 'pB'), 1, 'X'), insertText(addressOf(deeperPayload, 'pB'), 2, 'Y')];
    const payloadExact = smallestAllowance(payloadSnapshot, payloadCommands, 'maxWorkingCopyNodes', 4096);
    const payloadAtAllowance = engine.applyTransaction(payloadSnapshot, payloadCommands, withAllowances({ maxWorkingCopyNodes: payloadExact }));
    const payloadBelow = engine.applyTransaction(payloadSnapshot, payloadCommands, withAllowances({ maxWorkingCopyNodes: payloadExact - 1 }));
    const payloadCapped = engine.applyTransaction(deeperPayload, deeperCommands, withAllowances({ maxWorkingCopyNodes: payloadExact - 1 }));

    console.log('  preserved payload domain, 8-item payload array (7 model nodes, 10 payload nodes)');
    console.log('    payload charge read back    | ' + payloadExact);
    console.log('    exactly at the allowance    | allowance ' + payloadExact + ' | ' + outcomeOf(payloadAtAllowance));
    console.log('    one node below            | allowance ' + (payloadExact - 1) + ' | ' + outcomeOf(payloadBelow));
    console.log('    refusal message           | ' + messageOf(payloadBelow));
    console.log('    allowance below the peak  | 11-item payload, allowance ' + (payloadExact - 1) + ' | ' + outcomeOf(payloadCapped) + ' | distinguishing clause ' + messageOf(payloadCapped).includes('structural walk alone') + ' | capped-count sentence ' + messageOf(payloadCapped).includes(LOWER_BOUND));

    // Intermediate growth followed by shrinkage: the first command peaks the model above the allowance, the second
    // would bring it back down. The gate charges the peak, so a later command cannot conceal the violation.
    const growThenShrink = [
        setMarks(addressOf(plainSnapshot, 'p1'), 1, 3, [COLOUR]),
        clearMarks(addressOf(plainSnapshot, 'p1'), 1, 3, [COLOUR]),
    ];
    const grown = engine.applyTransaction(plainSnapshot, growThenShrink, withAllowances({}));
    const peakAllowance = smallestAllowance(plainSnapshot, growThenShrink, 'maxWorkingCopyNodes', 4096);
    const peakRefusal = engine.applyTransaction(plainSnapshot, growThenShrink, withAllowances({ maxWorkingCopyNodes: peakAllowance - 1 }));
    const cappedRefusal = engine.applyTransaction(plainSnapshot, growThenShrink, withAllowances({ maxWorkingCopyNodes: 9 }));
    const plainTextBefore = plainSnapshot.canonicalText().text;

    console.log('  intermediate growth then shrinkage, plain paragraphs (7 model nodes, peak 11, walk sees 9)');
    console.log('    widened allowances        | ' + outcomeOf(grown) + ' | steps ' + stepsOf(grown));
    console.log('    peak charge read back     | ' + peakAllowance);
    console.log('    exactly at the peak       | allowance ' + peakAllowance + ' | ' + outcomeOf(engine.applyTransaction(plainSnapshot, growThenShrink, withAllowances({ maxWorkingCopyNodes: peakAllowance }))));
    console.log('    one node below the peak   | allowance ' + (peakAllowance - 1) + ' | ' + outcomeOf(peakRefusal) + ' | distinguishing clause ' + messageOf(peakRefusal).includes('structural walk alone') + ' | capped-count sentence ' + messageOf(peakRefusal).includes(LOWER_BOUND));
    console.log('    refusal message           | ' + messageOf(peakRefusal));
    console.log('    publishes nothing         | ' + (peakRefusal.snapshot === null && peakRefusal.mapping === null) + ' | origin kept ' + (plainSnapshot.canonicalText().text === plainTextBefore));
    console.log('    allowance below the walk  | allowance 9, above the 9-structure walk | ' + outcomeOf(cappedRefusal) + ' | distinguishing clause ' + messageOf(cappedRefusal).includes('structural walk alone') + ' | capped-count sentence ' + messageOf(cappedRefusal).includes(LOWER_BOUND));
    console.log('    refusal message           | ' + messageOf(cappedRefusal));
    console.log('    publishes nothing         | ' + (cappedRefusal.snapshot === null && cappedRefusal.mapping === null) + ' | origin kept ' + (plainSnapshot.canonicalText().text === plainTextBefore));
    console.log('    (the capped-count sentence needs the internal counting boundary itself, which the public bundle fixes');
    console.log('     at MODEL_NODE_CEILING; the CP0-A unit suite lowers that boundary and covers the capped path in 24 tests)');

    // The final-result allowance is independent of the working-copy allowance: a generous working copy still refuses
    // when the published result does not fit its own allowance.
    const resultBelow = engine.applyTransaction(modelSnapshot, commands, withAllowances({ maxWorkingCopyNodes: 4096, maxResultNodes: exact - 1 }));
    const resultExact = engine.applyTransaction(modelSnapshot, commands, withAllowances({ maxWorkingCopyNodes: 4096, maxResultNodes: exact }));
    console.log('  independent final-result allowance (working copy left generous)');
    console.log('    result allowance ' + (exact - 1) + ' | ' + outcomeOf(resultBelow) + ' | publishes ' + (resultBelow.snapshot === null ? 'nothing' : 'a snapshot'));
    console.log('    result allowance ' + exact + ' | ' + outcomeOf(resultExact));

    report([
        measure('working-copy gate at the charge (elapsed, applied)', 20, 200, () => engine.applyTransaction(modelSnapshot, commands, withAllowances({ maxWorkingCopyNodes: exact })).commandsApplied),
        measure('working-copy gate one node below the charge (elapsed, refused)', 20, 200, () => engine.applyTransaction(modelSnapshot, commands, withAllowances({ maxWorkingCopyNodes: exact - 1 })).commandsApplied),
        measure('capped-count refusal before the next command (elapsed, refused)', 20, 200, () => engine.applyTransaction(plainSnapshot, growThenShrink, withAllowances({ maxWorkingCopyNodes: 9 })).commandsApplied),
        measure('intermediate peak refusal with a shrinking second command (elapsed, refused)', 20, 200, () => engine.applyTransaction(plainSnapshot, growThenShrink, withAllowances({ maxWorkingCopyNodes: peakAllowance - 1 })).commandsApplied),
    ]);
}

console.log('');
console.log('Limitations these rows do not remove: the private working copy is still acquired by print and re-read, bounded');
console.log('by the conservative origin-node allowance plus one (TD-42); compact address mapping is still unimplemented, so');
console.log('charged corrections exceed the published net records (TD-52); the mark result-node prediction still prices nodes');
console.log('rather than run length (TD-62); planning work is visible only in refusal prose (TD-63); a bounded temporary');
console.log('materialization still happens before refusal (TD-65); the retained stage replay records grow with the command');
console.log('count (TD-66); and no row above is a phase decomposition of another row.');
