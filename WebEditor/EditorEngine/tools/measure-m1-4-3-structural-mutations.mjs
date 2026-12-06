// WE-M1.4.3 targeted measurements: structural split and merge across document shapes.
//
// WE-M1.4.2's baseline tool prices text mutations, which never touch the structural address space.
// This tool answers the questions the structural checkpoint raises and that sweep cannot isolate:
//
//   P01  Does a split or merge in a wide sibling run stay bounded by the address-correction
//        allowance rather than the document size? The correction count decides that, not the
//        wall clock alone, so both are reported.
//   P02  Does the correction enumeration refuse before allocating records when the allowance is
//        exhausted? The refusal latency next to the applying latency separates the preflight from
//        the execution it protects.
//   P03  Does a deeply nested document pay for the whole ID-bearing subtree below the split point,
//        or only for the paragraph? The correction count per shape decides that.
//   P04  Does the reconstructed straddling run dominate the split cost as the run count grows?
//        The run count and the affected-occurrence charge decide that.
//
// It measures the published bundle (dist/webeditor-engine.esm.js), because that artifact is what the
// Blazor host loads. Nothing here fails on a threshold: the numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-4-3-structural-mutations.mjs

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

function document(sections) {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],' +
        '"sections":[' + sections.join(',') + ']}';
}

function section(id, blocks) {
    return '{"id":"' + id + '","blocks":[' + blocks + ']}';
}

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

function plainText(text) {
    return '[{"type":"text","text":"' + text + '"}]';
}

// A paragraph whose text is spread over many runs, so the partition loop and the single
// reconstructed straddling run are exercised at width.
function manyRuns(count, marker) {
    const runs = [];

    for (let index = 0; index < count; index += 1) {
        runs.push('{"type":"text","text":"' + marker + index + '"}');
    }

    return runs.join(',');
}

// A wide sibling run: every paragraph is ID-bearing, so every sibling after the split point
// contributes one structural address correction.
function wideSiblings(count) {
    const blocks = [];

    for (let index = 0; index < count; index += 1) {
        blocks.push(paragraph('p' + index, plainText('ab' + index)));
    }

    return blocks.join(',');
}

// A deeply nested chain of canonically supported parents. The split happens in the innermost
// paragraph, so the correction domain is the ID-bearing subtree of every later sibling below it.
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

const SHAPES = [
    {
        name: 'small paragraph',
        source: document([section('s1', [
            paragraph('p0', plainText('abcdef')),
            paragraph('p1', plainText('ghij')),
            paragraph('p2', plainText('kl')),
        ])]),
        split: { container: 'p0', offset: 3, newId: 'pNew' },
        merge: { first: 'p0', second: 'p1' },
    },
    {
        name: 'wide sibling run (2000 paragraphs)',
        source: document([section('s1', wideSiblings(2000))]),
        split: { container: 'p0', offset: 2, newId: 'pNew' },
        merge: { first: 'p0', second: 'p1' },
    },
    {
        name: 'run-heavy paragraph (1200 runs)',
        source: document([section('s1', [paragraph('p0', '[' + manyRuns(1200, 'r') + ']'), paragraph('p1', plainText('tail'))])]),
        split: { container: 'p0', offset: 601, newId: 'pNew' },
        merge: { first: 'p0', second: 'p1' },
    },
    {
        name: 'deeply nested parents (12 levels)',
        source: documentWithRegistries([section('s1', nestedChain(12, [
            paragraph('pDeepA', plainText('abcdef')),
            paragraph('pDeepB', plainText('ghij')),
            paragraph('pDeepC', plainText('kl')),
            nestedChain(3, [
                paragraph('pDeepD', plainText('one')),
                paragraph('pDeepE', plainText('two')),
            ].join(','), 'x'),
        ].join(','), 'd'))], NUMBERING + ',' + INSTANCES),
        split: { container: 'pDeepA', offset: 3, newId: 'pNew' },
        merge: { first: 'pDeepA', second: 'pDeepB' },
    },
];

function load(source) {
    const loaded = engine.loadDocument(source, null);

    if (!loaded.accepted) {
        const blocking = loaded.diagnostics.filter((finding) => finding.severity === 'error').map((finding) => finding.code);

        throw new Error('the shape must be accepted: ' + blocking.join(', '));
    }

    const made = engine.createSnapshot(loaded.document, null);

    if (!made.ok) {
        throw new Error('the shape must publish as a snapshot');
    }

    return made.snapshot;
}

function addressOf(snapshot, id) {
    const found = engine.findById(snapshot, id, null);

    if (found.status !== 'found') {
        throw new Error('the container must resolve');
    }

    return found.address;
}

function splitBlock(container, offset, affinity, newId) {
    return { kind: 'splitBlock', container, offset, affinity, newId };
}

function mergeBlocks(first, second) {
    return { kind: 'mergeBlocks', first, second };
}

// The other allowances are widened to a ceiling well above every shape below, so the probe and
// the applying rows price the correction allowance alone.
function withCorrectionAllowance(allowance) {
    return { limits: { maxAddressCorrections: allowance, maxAffectedOccurrences: 65536 } };
}

const WIDE = withCorrectionAllowance(8192);

// ---------------------------------------------------------------------------
// Measurement helper
// ---------------------------------------------------------------------------

function measure(label, iterations, work) {
    const heapBefore = process.memoryUsage().heapUsed;
    const startedAt = process.hrtime.bigint();
    let sink = 0;

    for (let index = 0; index < iterations; index += 1) {
        sink += work(index);
    }

    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const heapAfter = process.memoryUsage().heapUsed;

    return {
        label,
        iterations,
        totalMs: Math.round(elapsedMs * 100) / 100,
        perOperationMs: Math.round((elapsedMs / iterations) * 10000) / 10000,
        heapDeltaKb: Math.round((heapAfter - heapBefore) / 1024),
        sink,
    };
}

function report(rows) {
    for (const row of rows) {
        console.log(row.label + ' | ' + row.iterations + ' ops | ' + row.totalMs + ' ms total | ' +
            row.perOperationMs + ' ms/op | ' + row.heapDeltaKb + ' kB heap');
    }
}

function outcomeOf(transaction) {
    return transaction.status + ' / ' + transaction.commandsApplied + ' applied' +
        (transaction.diagnostics.length > 0 ? ' · ' + transaction.diagnostics[0].code : '');
}

function structuralNodeCount(snapshot) {
    return snapshot.structuralNodeCount();
}

function correctionCount(mapping) {
    if (mapping === null) {
        return -1;
    }

    return mapping.addressCorrections.length;
}

console.log('WE-M1.4.3 structural measurements');
console.log('node ' + process.version + ' · bundle ' + BUNDLE_BYTES + ' bytes');

for (const shape of SHAPES) {
    const source = shape.source;
    const snapshot = load(source);
    const nodes = structuralNodeCount(snapshot);

    const splitCommand = splitBlock(addressOf(snapshot, shape.split.container), shape.split.offset, 'downstream', shape.split.newId);
    const mergeCommand = mergeBlocks(addressOf(snapshot, shape.merge.first), addressOf(snapshot, shape.merge.second));

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + source.length + ' source bytes · ' + nodes + ' structural nodes');

    const coldSplit = engine.applyTransaction(snapshot, [splitCommand], null);

    console.log('cold split | outcome: ' + outcomeOf(coldSplit));

    const defaultSplit = engine.applyTransaction(snapshot, [splitCommand], null);
    const defaultMerge = engine.applyTransaction(snapshot, [mergeCommand], null);

    console.log('default allowances | split: ' + outcomeOf(defaultSplit) + ' | merge: ' + outcomeOf(defaultMerge));

    // The widened allowance isolates the structural work from the allowance policy: a wide
    // document refuses at the inherited default, so the applying rows below must be widened.
    for (let index = 0; index < 20; index += 1) {
        engine.applyTransaction(snapshot, [splitCommand], WIDE);
        engine.applyTransaction(snapshot, [mergeCommand], WIDE);
    }

    const warmRows = [
        measure('splitBlock at an interior caret', 100,
            () => engine.applyTransaction(snapshot, [splitCommand], WIDE).commandsApplied),
        measure('mergeBlocks of adjacent paragraphs', 100,
            () => engine.applyTransaction(snapshot, [mergeCommand], WIDE).commandsApplied),
    ];

    report(warmRows);

    const appliedSplit = engine.applyTransaction(snapshot, [splitCommand], WIDE);
    const appliedMerge = engine.applyTransaction(snapshot, [mergeCommand], WIDE);

    console.log('');
    console.log('structural growth | split: ' + nodes + ' -> ' + structuralNodeCount(appliedSplit.snapshot) +
        ' | merge: ' + nodes + ' -> ' + structuralNodeCount(appliedMerge.snapshot));
    console.log('address corrections | split: ' + correctionCount(appliedSplit.mapping) +
        ' | merge: ' + correctionCount(appliedMerge.mapping));

    // Charge probe: the smallest correction allowance that still applies is the charge.
    let low = 0;
    let high = 8192;

    if (engine.applyTransaction(snapshot, [splitCommand], withCorrectionAllowance(high)).status !== 'applied') {
        low = high;
    } else {
        while (low < high) {
            const middle = (low + high) >>> 1;

            if (engine.applyTransaction(snapshot, [splitCommand], withCorrectionAllowance(middle)).status === 'applied') {
                high = middle;
            } else {
                low = middle + 1;
            }
        }
    }

    const charge = low;
    const atCharge = engine.applyTransaction(snapshot, [splitCommand], withCorrectionAllowance(charge));
    const beyondCharge = charge === 0 ? null : engine.applyTransaction(snapshot, [splitCommand], withCorrectionAllowance(charge - 1));

    console.log('correction charge | exact: ' + charge + ' (' + outcomeOf(atCharge) +
        ') | one beyond: ' + (charge === 0 ? 'allowance floor' : charge - 1) +
        ' (' + (beyondCharge === null ? 'allowance floor' : outcomeOf(beyondCharge)) + ')');

    const refusalRows = charge === 0 ? [] : [
        measure('split refused one correction beyond the allowance', 100,
            () => engine.applyTransaction(snapshot, [splitCommand], withCorrectionAllowance(charge - 1)).commandsApplied),
    ];

    console.log('');
    report(refusalRows);

    // Isolated phases, priced through the public API. applyTransaction already contains every
    // phase; these rows separate the parts that grow with the document so the total can be
    // attributed rather than guessed.
    const resultText = appliedSplit.snapshot.canonicalText().text;
    const resultModel = engine.loadDocument(resultText, null).document;

    const phaseRows = [
        measure('origin load and snapshot creation (for contrast)', 20,
            () => structuralNodeCount(load(source))),
        measure('canonical serialization of the result', 100,
            () => resultText.length),
        measure('canonical validation of the result model', 20,
            () => engine.validateDocument(resultModel, null).diagnostics.length),
        measure('result snapshot publication', 20,
            () => structuralNodeCount(engine.createSnapshot(resultModel, null).snapshot)),
    ];

    console.log('');
    report(phaseRows);

    // Mapping consumption: the published mapping must answer every origin position.
    const originContainer = addressOf(snapshot, shape.split.container);

    console.log('');

    if (appliedSplit.mapping !== null) {
        const positions = [];

        for (let offset = 0; offset <= 3; offset += 1) {
            positions.push(engine.createPosition(originContainer, offset, 'downstream'));
        }

        const mappingRows = [
            measure('mapPosition through the published split mapping', 100,
                () => {
                    let changed = 0;

                    for (const position of positions) {
                        const mapped = engine.mapPosition(appliedSplit.mapping, position);

                        if (mapped.status === 'ok' && mapped.changed) {
                            changed += 1;
                        }
                    }

                    return changed;
                }),
        ];

        report(mappingRows);
    }
}

// ---------------------------------------------------------------------------
// F02 (WE-M1.4.3-R1): bounded structural-address enumeration
//
// Latency alone is not evidence that enumeration stopped at the allowance: a fast refusal could simply be
// a fast walk. The refusal reason reports how many ID-bearing occurrences the bounded walk visited, so the
// count is reported next to the latency and the two claims stay separate.
// ---------------------------------------------------------------------------

function tableSubtree(rows, cells) {
    const columns = [];

    for (let index = 0; index < cells; index += 1) {
        columns.push('{"width":165}');
    }

    const rowJson = [];

    for (let row = 0; row < rows; row += 1) {
        const cellJson = [];

        for (let cell = 0; cell < cells; cell += 1) {
            cellJson.push('{"id":"c' + row + '_' + cell + '","blocks":[' + paragraph('cp' + row + '_' + cell, plainText('cell')) + ']}');
        }

        rowJson.push('{"id":"r' + row + '","cells":[' + cellJson.join(',') + ']}');
    }

    return '{"id":"tbl","type":"table","columns":[' + columns.join(',') + '],"rows":[' + rowJson.join(',') + ']}';
}

const ENUMERATION_SHAPES = [
    {
        name: 'wide sibling run (2000 paragraphs)',
        source: document([section('s1', wideSiblings(2000))]),
        container: 'p0',
        offset: 2,
        newId: 'pNew',
    },
    {
        name: 'single large following subtree (table, 200 rows x 3 cells)',
        source: document([section('s1', [paragraph('p0', plainText('abcdef')), tableSubtree(200, 3)])]),
        container: 'p0',
        offset: 2,
        newId: 'pNew',
    },
    {
        name: 'deeply nested parents (12 levels)',
        source: documentWithRegistries([section('s1', nestedChain(12, [
            paragraph('pDeepA', plainText('abcdef')),
            paragraph('pDeepB', plainText('ghij')),
        ].join(','), 'd'))], NUMBERING + ',' + INSTANCES),
        container: 'pDeepA',
        offset: 2,
        newId: 'pNew',
    },
];

function reasonOf(transaction) {
    return transaction.diagnostics.length === 0 ? '' : transaction.diagnostics[0].message;
}

// WE-M1.4.3-R1 (CP01): the refusal reason reports the whole work record of the bounded enumeration, so every
// figure is read back out of it rather than modelled here. Visited occurrences alone do not prove that child
// enumeration and frame allocation are bounded, so all five are reported.
// The widest block or inline collection anywhere in the loaded model. This is the quantity an eager traversal
// would have turned into pending frames, so it is the denominator for the peak pending frame figure.
function widestCollection(snapshot) {
    let widest = 0;
    const plain = JSON.parse(snapshot.canonicalText().text);

    const walk = (value) => {
        if (Array.isArray(value)) {
            if (value.length > widest) {
                widest = value.length;
            }

            for (const child of value) {
                walk(child);
            }
        } else if (value !== null && typeof value === 'object') {
            for (const key of Object.keys(value)) {
                walk(value[key]);
            }
        }
    };

    walk(plain);

    return widest;
}

// How many structural addresses the command actually rewrites. A refusal has no mapping, which is itself the
// point: the enumeration stopped before any correction record existed.
function correctionsOf(transaction) {
    return correctionCount(transaction.mapping);
}

function workOf(transaction) {
    const reason = reasonOf(transaction);
    const visited = /visiting (\d+) ID-bearing occurrences/.exec(reason);
    const children = /having inspected (\d+) child entries/.exec(reason);
    const frames = /created (\d+) traversal frames/.exec(reason);
    const pending = /at most (\d+) pending at once/.exec(reason);
    const records = /materialized (\d+) correction records/.exec(reason);

    return {
        visited: visited === null ? -1 : Number(visited[1]),
        childrenInspected: children === null ? -1 : Number(children[1]),
        framesCreated: frames === null ? -1 : Number(frames[1]),
        peakPendingFrames: pending === null ? -1 : Number(pending[1]),
        correctionRecords: records === null ? -1 : Number(records[1]),
    };
}

console.log('');
console.log('F02/CP01 bounded-enumeration instrumentation (every figure comes from the refusal reason)');

for (const shape of ENUMERATION_SHAPES) {
    const snapshot = load(shape.source);
    const command = splitBlock(addressOf(snapshot, shape.container), shape.offset, 'downstream', shape.newId);
    const nodes = structuralNodeCount(snapshot);

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + shape.source.length + ' source bytes · ' + nodes + ' structural nodes');

    for (const allowance of [1, 8, 64, 1024]) {
        const refusal = engine.applyTransaction(snapshot, [command], withCorrectionAllowance(allowance));
        const work = workOf(refusal);

        console.log('allowance ' + allowance + ' | outcome: ' + outcomeOf(refusal) +
            ' | visited: ' + (work.visited < 0 ? 'n/a (applied)' : work.visited + (work.visited === allowance + 1 ? ' = allowance + 1' : ' != allowance + 1')) +
            ' | child entries: ' + work.childrenInspected + ' | frames created: ' + work.framesCreated +
            ' | peak pending frames: ' + work.peakPendingFrames + ' | correction records: ' + work.correctionRecords);
    }

    // The allocation claim CP01 makes is about frames pending, not about occurrences visited: a wide collection
    // must not become a stack of one frame per sibling. The peak pending count next to the collection width is
    // the direct evidence, so the width of the widest collection anywhere in the shape is measured out of the
    // loaded model rather than assumed, and the number of corrections the command actually needs is reported so a
    // row that cannot refuse at all is not mistaken for a bounded walk.
    const widest = widestCollection(snapshot);
    const atOne = engine.applyTransaction(snapshot, [command], withCorrectionAllowance(1));
    const needed = correctionsOf(engine.applyTransaction(snapshot, [command], withCorrectionAllowance(65536)));

    console.log('corrections needed: ' + needed + ' | widest collection in the shape: ' + widest + ' entries | peak pending frames at allowance 1: ' + workOf(atOne).peakPendingFrames);

    const boundedRows = [
        // The allowance is labelled with the outcome the engine actually produced, so a shape that needs few
        // corrections (the deep chain needs one) cannot be mistaken for a refusal.
        measure('split at allowance 0 (' + outcomeOf(engine.applyTransaction(snapshot, [command], withCorrectionAllowance(0))) + ')', 100,
            () => engine.applyTransaction(snapshot, [command], withCorrectionAllowance(0)).commandsApplied),
        measure('split at allowance 1 (' + outcomeOf(atOne) + ')', 100,
            () => engine.applyTransaction(snapshot, [command], withCorrectionAllowance(1)).commandsApplied),
        measure('split at allowance 1024', 100,
            () => engine.applyTransaction(snapshot, [command], withCorrectionAllowance(1024)).commandsApplied),
        // CP01 attribution: the working copy is acquired before the correction preflight runs, so the price of
        // that acquisition is priced here on its own, through the same public route the engine uses internally
        // (canonical print, then the accepted reader). The difference between the two refusal rows below is the
        // cost of everything after the copy exists: acquisition, planning, prediction and enumeration.
        measure('working-copy acquisition alone (canonical print + accepted re-read)', 100,
            () => engine.loadDocument(snapshot.canonicalText().text, null).nodeCount),
        measure('split refused before any working copy (unresolved container)', 100,
            () => engine.applyTransaction(snapshot, [splitBlock(addressOf(snapshot, shape.container), 999999, 'downstream', shape.newId)], withCorrectionAllowance(1)).commandsApplied),
    ];

    console.log('');
    report(boundedRows);
}

// ---------------------------------------------------------------------------
// CP02/CP03 (WE-M1.4.3-R1): the resource charges, probed through the public API
//
// The affected-occurrence charge and the predicted result-node requirement are engine internals, but each has an
// observable boundary: the smallest allowance at which the command applies. Probing that boundary prices the charge
// without restating the rule, and the refusal reason at one below names the figure the engine itself used.
// ---------------------------------------------------------------------------

const ACCOUNTING_SHAPES = [
    { name: 'empty paragraph split', source: document([section('s1', [paragraph('pEmpty', '[]'), paragraph('pZ', plainText('xy'))])]), command: (snapshot) => splitBlock(addressOf(snapshot, 'pEmpty'), 0, 'downstream', 'pTailEmpty') },
    { name: 'split inside one text run', source: document([section('s1', [paragraph('pOne', plainText('abcdef')), paragraph('pZ', plainText('xy'))])]), command: (snapshot) => splitBlock(addressOf(snapshot, 'pOne'), 2, 'downstream', 'pTailOne') },
    { name: 'boundary split of a three-run paragraph', source: document([section('s1', [paragraph('pThree', '[{"type":"text","text":"ab"},{"type":"text","text":"cd"},{"type":"text","text":"ef"}]'), paragraph('pZ', plainText('xy'))])]), command: (snapshot) => splitBlock(addressOf(snapshot, 'pThree'), 4, 'downstream', 'pTailThree') },
    { name: 'merge of two single-run paragraphs', source: document([section('s1', [paragraph('pM1', plainText('ab')), paragraph('pM2', plainText('cd'))])]), command: (snapshot) => mergeBlocks(addressOf(snapshot, 'pM1'), addressOf(snapshot, 'pM2')) },
    { name: 'merge retiring a paragraph with a layout record', source: document([section('s1', ['{"id":"pL1","type":"paragraph","layout":{"width":165,"height":40},"content":[{"text":"ab"}]}', '{"id":"pL2","type":"paragraph","layout":{"width":165,"height":40},"content":[{"text":"cd"}]}'].join(','))]), command: (snapshot) => mergeBlocks(addressOf(snapshot, 'pL1'), addressOf(snapshot, 'pL2')) },
    { name: 'split whose tail copies a format record', source: document([section('s1', ['{"id":"pFmt","type":"paragraph","format":{"align":"center","indent":{"firstLine":12},"spacing":{"before":6,"after":6}},"content":[{"text":"abcdef"}]}', paragraph('pZ', plainText('xy'))].join(','))]), command: (snapshot) => splitBlock(addressOf(snapshot, 'pFmt'), 2, 'downstream', 'pTailFmt') },
];

function withAllowances(overrides) {
    return { limits: Object.assign({ maxAddressCorrections: 65536, maxAffectedOccurrences: 65536, maxResultNodes: 65536 }, overrides) };
}

// The smallest allowance at which the command applies is the charge. Probing upward from zero is fine here: every
// shape below is small, and the boundary is what matters, not the search cost.
function smallestAllowance(snapshot, command, key) {
    for (let allowance = 0; allowance <= 4096; allowance += 1) {
        const overrides = {};
        overrides[key] = allowance;
        const result = engine.applyTransaction(snapshot, [command], withAllowances(overrides));

        if (result.status === 'applied') {
            return allowance;
        }
    }

    return -1;
}

console.log('');
console.log('CP02/CP03 resource charges (boundary probed through the public allowances)');

for (const shape of ACCOUNTING_SHAPES) {
    const snapshot = load(shape.source);
    const applied = shape.command(snapshot);

    const occurrenceCharge = smallestAllowance(snapshot, applied, 'maxAffectedOccurrences');
    const resultNodes = smallestAllowance(snapshot, applied, 'maxResultNodes');

    const occurrenceOverrides = { maxAffectedOccurrences: occurrenceCharge - 1 };
    const nodeOverrides = { maxResultNodes: resultNodes - 1 };
    const occurrenceRefusal = engine.applyTransaction(snapshot, [applied], withAllowances(occurrenceOverrides));
    const nodeRefusal = engine.applyTransaction(snapshot, [applied], withAllowances(nodeOverrides));

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + shape.source.length + ' source bytes · ' + structuralNodeCount(snapshot) + ' structural nodes');
    console.log('affected-occurrence charge: ' + occurrenceCharge + ' | one below refuses: ' + outcomeOf(occurrenceRefusal));
    console.log('  reason: ' + reasonOf(occurrenceRefusal));
    console.log('result-node requirement: ' + resultNodes + ' (structural walk ' + structuralNodeCount(snapshot) + ') | one below refuses: ' + outcomeOf(nodeRefusal));
    console.log('  reason: ' + reasonOf(nodeRefusal));
}
