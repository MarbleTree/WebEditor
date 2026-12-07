// WE-M1.4.5 targeted measurements: atomic multi-command execution.
//
// WE-M1.4.1..4 priced one command at a time. WE-M1.4.5 runs several commands against a single private working
// copy and publishes one snapshot and one composed mapping, so the questions change:
//
//   Q01  Does a mixed transaction cost roughly the sum of its commands, or does the shared working copy make it
//        cheaper than N independent single-command transactions? The multi-command row sits beside the same commands
//        run as separate transactions.
//   Q02  Does a command's cost track the current working state rather than the origin, i.e. does a long text container
//        stay bounded by the occurrences it touches?
//   Q03  Does a many-run document stay bounded by the affected-occurrence allowance across several commands, with the
//        charge accumulating rather than resetting?
//   Q04  Does a wide structural document pay one correction stage per structural command, and does the address-correction
//        allowance accumulate across those stages?
//   Q05  Does a deeply nested document keep the correction domain bounded when several structural commands run in one
//        transaction?
//   Q06  Is a composed mapping cheap to consume? Repeated mapping over the one published mapping is priced separately
//        from the transaction that produced it.
//   Q07  Does an early refusal cost much less than a late one? The refusal at command 1 next to the refusal at command
//        N prices the abort path against the work it discards.
//   Q08  What are the cumulative charges? Each allowance's smallest applying value over the whole list is the figure
//        the transaction actually paid.
//
// Total transaction latency and the isolated proxies are reported separately and are NOT a phase decomposition of
// one another: the public surface exposes no per-phase hook, so the proxies below are the nearest observable
// operations (canonical print + accepted re-read for the working copy, address/selection/caret resolution for
// current-state derivation, validateDocument for the final gate, createSnapshot for snapshot construction, and
// mapPosition for mapping consumption). The difference between a total and a proxy is a set of phases, not one.
//
// It measures the published bundle (dist/webeditor-engine.esm.js), because that artifact is what the Blazor host
// loads. Nothing here fails on a threshold: the numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-4-5-multi-command.mjs

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

const HEAD = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[';
const TAIL = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}]}]}';

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

function plainText(text) {
    return '[{"type":"text","text":"' + text + '"}]';
}

function manyRuns(count, marker) {
    const runs = [];

    for (let index = 0; index < count; index += 1) {
        runs.push('{"type":"text","text":"' + marker + index + '"}');
    }

    return runs.join(',');
}

// The runs `manyRuns` builds are `a0`, `a1`, ... so their code-point widths vary with the index. Every offset below
// is derived from that generator rather than assumed.
function startOffsetOf(count, runIndex) {
    let offset = 0;

    for (let index = 0; index < runIndex; index += 1) {
        offset += 1 + String(index).length;
    }

    return offset;
}

function wideSiblings(count) {
    const blocks = [];

    for (let index = 0; index < count; index += 1) {
        blocks.push(paragraph('p' + index, plainText('ab' + index)));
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

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

function position(container, offset, affinity) {
    return { container, offset, affinity };
}

function selection(container, first, second) {
    return {
        anchor: position(container, first, 'downstream'),
        focus: position(container, second, 'downstream'),
    };
}

function insertText(container, offset, text, affinity) {
    return { kind: 'insertText', container, offset, affinity, text };
}

function deleteSelection(container, first, second) {
    return { kind: 'deleteSelection', selection: selection(container, first, second) };
}

function setMarks(container, first, second, marks) {
    return { kind: 'setMarks', selection: selection(container, first, second), marks };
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

// Every allowance except the one under test is widened well above any shape below, so a probe prices one family.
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
        console.log('  ' + row.label + ' | ' + row.iterations + ' ops | ' + row.totalMs + ' ms total | ' +
            row.perOperationMs + ' ms/op | ' + row.heapDeltaKb + ' kB heap');
    }
}

function outcomeOf(transaction) {
    return transaction.status + ' / ' + transaction.commandsApplied + ' applied' +
        (transaction.diagnostics.length > 0 ? ' · ' + transaction.diagnostics[0].code : '');
}

function stepsOf(transaction) {
    return transaction.mapping === null ? -1 : transaction.mapping.steps.length;
}

function correctionsOf(transaction) {
    return transaction.mapping === null ? -1 : transaction.mapping.addressCorrections.length;
}

// The smallest allowance at which the whole list applies is the figure the transaction paid across all its commands.
function smallestAllowance(snapshot, commands, key) {
    for (let allowance = 0; allowance <= 65536; allowance += 1) {
        const overrides = {};
        overrides[key] = allowance;

        if (engine.applyTransaction(snapshot, commands, withAllowances(overrides)).status === 'applied') {
            return allowance;
        }
    }

    return -1;
}

console.log('WE-M1.4.5 multi-command measurements');
console.log('node ' + process.version + ' · bundle ' + BUNDLE_BYTES + ' bytes');

// ---------------------------------------------------------------------------
// Q01..Q05: total transaction latency next to the isolated proxies
// ---------------------------------------------------------------------------

const SHAPES = [
    {
        name: 'small mixed transaction (text + mark + text)',
        source: HEAD +
            paragraph('p1', plainText('abcdef')) + ',' +
            paragraph('p2', plainText('ghij')) + ',' +
            paragraph('p3', plainText('klmn')) + ',' + TAIL,
        commands: (snapshot) => [
            insertText(addressOf(snapshot, 'p1'), 2, 'XY', 'downstream'),
            setMarks(addressOf(snapshot, 'p2'), 1, 3, [{ type: 'bold' }]),
            insertText(addressOf(snapshot, 'p3'), 1, 'Q', 'downstream'),
        ],
        // The same three commands run as three independent transactions, for comparison.
        singles: (snapshot) => [
            [insertText(addressOf(snapshot, 'p1'), 2, 'XY', 'downstream')],
            [setMarks(addressOf(snapshot, 'p2'), 1, 3, [{ type: 'bold' }])],
            [insertText(addressOf(snapshot, 'p3'), 1, 'Q', 'downstream')],
        ],
    },
    {
        name: 'long text container (1,200 code points, two interior edits)',
        source: HEAD + paragraph('pL', plainText('a'.repeat(1200))) + ',' + TAIL,
        commands: (snapshot) => {
            const container = addressOf(snapshot, 'pL');
            return [
                insertText(container, 100, 'XY', 'downstream'),
                deleteSelection(container, 600, 604),
                setMarks(container, 900, 902, [{ type: 'bold' }]),
            ];
        },
        singles: (snapshot) => {
            const container = addressOf(snapshot, 'pL');
            return [
                [insertText(container, 100, 'XY', 'downstream')],
                [deleteSelection(container, 600, 604)],
                [setMarks(container, 900, 902, [{ type: 'bold' }])],
            ];
        },
    },
    {
        name: 'many-run document (600 runs, three disjoint formatting commands)',
        source: HEAD + paragraph('pM', '[' + manyRuns(600, 'r') + ']') + ',' + TAIL,
        commands: (snapshot) => {
            const container = addressOf(snapshot, 'pM');
            return [
                setMarks(container, startOffsetOf(600, 10), startOffsetOf(600, 10) + 3, [{ type: 'bold' }]),
                setMarks(container, startOffsetOf(600, 300), startOffsetOf(600, 300) + 4, [{ type: 'italic' }]),
                setMarks(container, startOffsetOf(600, 590), startOffsetOf(600, 590) + 4, [{ type: 'bold' }]),
            ];
        },
        singles: (snapshot) => {
            const container = addressOf(snapshot, 'pM');
            return [
                [setMarks(container, startOffsetOf(600, 10), startOffsetOf(600, 10) + 3, [{ type: 'bold' }])],
                [setMarks(container, startOffsetOf(600, 300), startOffsetOf(600, 300) + 4, [{ type: 'italic' }])],
                [setMarks(container, startOffsetOf(600, 590), startOffsetOf(600, 590) + 4, [{ type: 'bold' }])],
            ];
        },
    },
    {
        name: 'wide structural document (600 paragraphs, three splits at increasing offsets)',
        source: HEAD + wideSiblings(600) + ',' + TAIL,
        commands: (snapshot) => [
            splitBlock(addressOf(snapshot, 'p10'), 2, 'pS1'),
            splitBlock(addressOf(snapshot, 'p200'), 2, 'pS2'),
            splitBlock(addressOf(snapshot, 'p400'), 2, 'pS3'),
        ],
        singles: (snapshot) => [
            [splitBlock(addressOf(snapshot, 'p10'), 2, 'pS1')],
            [splitBlock(addressOf(snapshot, 'p200'), 2, 'pS2')],
            [splitBlock(addressOf(snapshot, 'p400'), 2, 'pS3')],
        ],
    },
    {
        name: 'deeply nested parents (12 levels, split then format then split)',
        source: documentWithRegistries([sectionWith(nestedChain(12, [
            paragraph('pDeepA', plainText('abcdef')),
            paragraph('pDeepB', plainText('ghij')),
            paragraph('pDeepC', plainText('klmn')),
        ], 'n'))], NUMBERING + ',' + INSTANCES),
        commands: (snapshot) => [
            splitBlock(addressOf(snapshot, 'pDeepA'), 3, 'pNew'),
            setMarks(addressOf(snapshot, 'pDeepB'), 1, 3, [{ type: 'bold' }]),
            splitBlock(addressOf(snapshot, 'pDeepC'), 2, 'pNew2'),
        ],
        singles: (snapshot) => [
            [splitBlock(addressOf(snapshot, 'pDeepA'), 3, 'pNew')],
            [setMarks(addressOf(snapshot, 'pDeepB'), 1, 3, [{ type: 'bold' }])],
            [splitBlock(addressOf(snapshot, 'pDeepC'), 2, 'pNew2')],
        ],
    },
];

function sectionWith(blocks) {
    return '{"id":"s1","blocks":[' + blocks + ']}';
}

for (const shape of SHAPES) {
    const snapshot = load(shape.source);
    const commands = shape.commands(snapshot);
    const widened = withAllowances({});

    const applied = engine.applyTransaction(snapshot, commands, widened);
    const defaultRun = engine.applyTransaction(snapshot, commands, null);
    const resultModel = applied.status === 'applied' ? engine.loadDocument(applied.snapshot.canonicalText().text, null).document : null;

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + shape.source.length + ' source bytes · ' + snapshot.structuralNodeCount() + ' structural nodes');
    console.log('default allowances | ' + outcomeOf(defaultRun));
    console.log('widened allowances | ' + outcomeOf(applied) + ' · mapping steps ' + stepsOf(applied) + ' · address corrections ' + correctionsOf(applied));

    const iterations = applied.status === 'applied' ? 25 : 0;
    const rows = [
        // Q01: the whole multi-command transaction, end to end through the public entry point.
        measure('multi-command transaction total (widened allowances)', iterations, () => engine.applyTransaction(snapshot, commands, widened).commandsApplied),
        // Q01 comparison: the same commands run as separate transactions from the same origin.
        measure('the same commands as separate single-command transactions', iterations, () => {
            let appliedCount = 0;
            for (const single of shape.singles(snapshot)) {
                appliedCount += engine.applyTransaction(snapshot, single, widened).commandsApplied;
            }
            return appliedCount;
        }),
        // Proxy: the working copy the transaction copies before any command runs.
        measure('working-copy proxy (canonical print + accepted re-read)', iterations, () => engine.loadDocument(snapshot.canonicalText().text, null).nodeCount),
        // Proxy: current-state derivation, i.e. the address / selection / caret resolution each command repeats.
        measure('current-state derivation proxy (findById + getSelectionRange + resolvePosition per command)', iterations, () => {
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
        // Proxy: the final canonical gate over the model the transaction produced.
        measure('final-validation proxy (validateDocument over the result model)', iterations, () => (resultModel === null ? 0 : (engine.validateDocument(resultModel, null).ok ? 1 : 0))),
        // Proxy: snapshot construction over the same model.
        measure('snapshot-construction proxy (createSnapshot over the result model)', iterations, () => (resultModel === null ? 0 : (engine.createSnapshot(resultModel, null).ok ? 1 : 0))),
    ];

    console.log('');
    report(rows);
}

console.log('');
console.log('These rows are not a phase decomposition of the total. The public surface exposes no per-phase hook, so');
console.log('each proxy is the nearest observable operation for that phase and the total additionally covers command');
console.log('normalization, origin validation, mapping composition, publication and the canonical gate together.');

// ---------------------------------------------------------------------------
// Q06: repeated mapping over the one composed mapping
// ---------------------------------------------------------------------------

console.log('');
console.log('Q06 mapping consumption (repeated mapping over one composed mapping)');

const MAP_SOURCE = HEAD +
    paragraph('p1', plainText('abcdef')) + ',' +
    paragraph('p2', plainText('ghij')) + ',' +
    paragraph('p3', plainText('klmn')) + ',' + TAIL;
const MAP_SNAPSHOT = load(MAP_SOURCE);
const MAP_COMMANDS = [
    insertText(addressOf(MAP_SNAPSHOT, 'p1'), 2, 'XY', 'downstream'),
    splitBlock(addressOf(MAP_SNAPSHOT, 'p3'), 2, 'pT'),
    setMarks(addressOf(MAP_SNAPSHOT, 'p2'), 1, 3, [{ type: 'bold' }]),
];
const MAP_TRANSACTION = engine.applyTransaction(MAP_SNAPSHOT, MAP_COMMANDS, withAllowances({}));
const MAP_MAPPING = MAP_TRANSACTION.mapping;

console.log('transaction: ' + outcomeOf(MAP_TRANSACTION) + ' · steps ' + stepsOf(MAP_TRANSACTION) + ' · address corrections ' + correctionsOf(MAP_TRANSACTION));

if (MAP_MAPPING !== null) {
    const originContainer = addressOf(MAP_SNAPSHOT, 'p1');

    report([
        measure('mapPosition x1000 over the composed mapping', 20, () => {
            let hits = 0;
            for (let index = 0; index < 1000; index += 1) {
                hits += engine.mapPosition(MAP_MAPPING, position(originContainer, index % 6, 'downstream'), null).status === 'ok' ? 1 : 0;
            }
            return hits;
        }),
        measure('mapSelection x1000 over the composed mapping', 20, () => {
            let hits = 0;
            for (let index = 0; index < 1000; index += 1) {
                hits += engine.mapSelection(MAP_MAPPING, selection(originContainer, index % 3, 2 + (index % 4)), null).status === 'ok' ? 1 : 0;
            }
            return hits;
        }),
    ]);
}

// ---------------------------------------------------------------------------
// Q04/Q07: multiple structural correction stages, and early versus late refusal
// ---------------------------------------------------------------------------

console.log('');
console.log('Q04/Q07 correction stages and refusal position');

const STAGE_SOURCE = HEAD +
    paragraph('p1', plainText('abcdef')) + ',' +
    paragraph('p2', plainText('ghij')) + ',' +
    paragraph('p3', plainText('klmn')) + ',' +
    paragraph('p4', plainText('opqr')) + ',' + TAIL;
const STAGE_SNAPSHOT = load(STAGE_SOURCE);

const stageCommands = [
    splitBlock(addressOf(STAGE_SNAPSHOT, 'p1'), 2, 'pS1'),
    splitBlock(addressOf(STAGE_SNAPSHOT, 'p2'), 2, 'pS2'),
    splitBlock(addressOf(STAGE_SNAPSHOT, 'p3'), 2, 'pS3'),
    setMarks(addressOf(STAGE_SNAPSHOT, 'p4'), 1, 3, [{ type: 'bold' }]),
];

const stages = engine.applyTransaction(STAGE_SNAPSHOT, stageCommands, withAllowances({}));
console.log('four commands, three structural stages | ' + outcomeOf(stages) + ' · steps ' + stepsOf(stages) + ' · address corrections ' + correctionsOf(stages));

// A command whose origin offset the preflight walk rejects never reaches execution, so this row prices the cheapest
// possible refusal. The late refusal below is a cumulative allowance that only trips after three commands have
// actually executed against the working copy, which is the abort path the milestone has to pay for.
const PROTECTED_SOURCE = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":['
    + '{"id":"q1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"comment"}]}]},'
    + paragraph('p1', plainText('abcdef')) + ',' +
    paragraph('p2', plainText('ghij')) + ',' +
    paragraph('p3', plainText('klmn')) + ',' + TAIL;
const PROTECTED_SNAPSHOT = load(PROTECTED_SOURCE);

const earlyCommands = [
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'q1'), 1, 3, [{ type: 'bold' }]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p1'), 1, 3, [{ type: 'bold' }]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p2'), 1, 3, [{ type: 'bold' }]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p3'), 1, 3, [{ type: 'bold' }]),
];

const lateCommands = [
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p1'), 1, 3, [{ type: 'bold' }]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p2'), 1, 3, [{ type: 'bold' }]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p3'), 1, 3, [{ type: 'bold' }]),
    insertText(addressOf(PROTECTED_SNAPSHOT, 'p1'), 2, 'X', 'downstream'),
];

const earlyRefusal = engine.applyTransaction(PROTECTED_SNAPSHOT, earlyCommands, withAllowances({}));
const lateRefusal = engine.applyTransaction(PROTECTED_SNAPSHOT, lateCommands, withAllowances({ maxMappingSteps: 3 }));

console.log('early refusal (protected target, command 1) | ' + outcomeOf(earlyRefusal));
console.log('late refusal (cumulative allowance, command 4) | ' + outcomeOf(lateRefusal));

report([
    measure('early refusal (refused before the working copy exists)', 200, () => engine.applyTransaction(PROTECTED_SNAPSHOT, earlyCommands, withAllowances({})).commandsApplied),
    measure('late refusal (three commands executed, then the allowance trips)', 200, () => engine.applyTransaction(PROTECTED_SNAPSHOT, lateCommands, withAllowances({ maxMappingSteps: 3 })).commandsApplied),
    measure('all four commands applied', 200, () => engine.applyTransaction(PROTECTED_SNAPSHOT, lateCommands, withAllowances({})).commandsApplied),
]);

// ---------------------------------------------------------------------------
// Q08: the cumulative charges, probed through the public allowances
// ---------------------------------------------------------------------------

console.log('');
console.log('Q08 cumulative charges (smallest applying allowance over the whole list)');

const CHARGE_SETS = [
    { name: 'three text insertions', commands: (snapshot) => [
        insertText(addressOf(snapshot, 'p1'), 2, 'XYZ', 'downstream'),
        insertText(addressOf(snapshot, 'p2'), 2, 'XYZ', 'downstream'),
        insertText(addressOf(snapshot, 'p3'), 2, 'XYZ', 'downstream'),
    ] },
    { name: 'three formatting commands over one run each', commands: (snapshot) => [
        setMarks(addressOf(snapshot, 'p1'), 1, 3, [{ type: 'bold' }]),
        setMarks(addressOf(snapshot, 'p2'), 1, 3, [{ type: 'bold' }]),
        setMarks(addressOf(snapshot, 'p3'), 1, 3, [{ type: 'bold' }]),
    ] },
    { name: 'repeated work on the same occurrence (set then clear bold)', commands: (snapshot) => [
        setMarks(addressOf(snapshot, 'p1'), 1, 3, [{ type: 'bold' }]),
        setMarks(addressOf(snapshot, 'p1'), 1, 3, [{ type: 'bold' }]),
    ] },
    { name: 'three structural splits', commands: (snapshot) => [
        splitBlock(addressOf(snapshot, 'p1'), 2, 'pS1'),
        splitBlock(addressOf(snapshot, 'p2'), 2, 'pS2'),
        splitBlock(addressOf(snapshot, 'p3'), 2, 'pS3'),
    ] },
];

for (const set of CHARGE_SETS) {
    const snapshot = load(STAGE_SOURCE);
    const commands = set.commands(snapshot);

    const charges = {};
    for (const key of ['maxCommands', 'maxInsertedCodePoints', 'maxAffectedOccurrences', 'maxStructuralChanges', 'maxMappingSteps', 'maxAddressCorrections']) {
        charges[key] = smallestAllowance(snapshot, commands, key);
    }

    console.log('');
    console.log('set: ' + set.name);
    console.log('  ' + Object.keys(charges).map((key) => key + '=' + charges[key]).join(' · '));
}

console.log('');
console.log('Remaining WE-M1.4.5 limitations the rows above do not remove: cross-container selections stay refused,');
console.log('a command cannot name a container this transaction created, and the correction-stage staleness recorded');
console.log('as TD-64 still applies to a split tail path that a later command shifts.');
