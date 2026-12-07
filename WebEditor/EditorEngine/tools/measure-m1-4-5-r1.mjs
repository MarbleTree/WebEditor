// WE-M1.4.5-R1 targeted measurements: mapping composition and transaction safety hardening.
//
// WE-M1.4.5 priced a multi-command transaction as a whole. R1 changed the *internal* records that transaction
// keeps, so the questions below are about whether the corrected records still cost the work they describe:
//
//   R01  Does stage-local rebound protection keep correction work bounded when several structural stages run in
//        one transaction? The address-correction charge is probed through the public allowance and compared with
//        the number of corrections the mapping actually publishes.
//   R02  Is a mapping that carries several structural stages still cheap to consume publicly? Repeated mapPosition
//        and mapSelection over one composed mapping are priced separately from the transaction that built it.
//   R03  Does the published net correction list refer only to genuine origin occurrences? Every published origin
//        address is resolved back against the origin snapshot, and the stage charge is compared with the net count.
//   R04  Is the intermediate working-copy bound the canonical model-node bound rather than the structural walk
//        count? The smallest applying maxWorkingCopyNodes is reported beside snapshot.structuralNodeCount().
//   R05  Does a no-change command pay for the planning work it actually did, and does that work accumulate?
//   R06  Is a predictable mapping-step failure cheaper than the command it replaces? The refusal at a zero
//        mapping-step allowance sits beside the same command when it is allowed to run.
//   R07  Does a late refusal (after earlier commands executed) cost more than an early one, and does it still
//        publish nothing?
//   R08  Do small, wide and deeply nested mixed transactions stay bounded after the R1 record changes?
//
// The allowance-boundary rows are the source-level evidence, not the timings: the smallest allowance at which a
// whole command list applies is exactly the charge the implementation paid for that family, so a boundary that
// tracks the shape's size is proof that the work is bounded by the shape rather than by the document. Timings and
// heap deltas are reported alongside as corroboration only.
//
// Proxies are NOT a phase decomposition of a total: the public surface exposes no per-phase hook, so each proxy is
// the nearest observable operation for that phase.
//
// It measures the published bundle (dist/webeditor-engine.esm.js), because that artifact is what the Blazor host
// loads. Nothing here fails on a threshold: the numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-4-5-r1.mjs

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

const COLOUR = { type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } };
const BOLD = { type: 'bold' };

// ---------------------------------------------------------------------------
// Commands (every coordinate below belongs to the origin snapshot)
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

function measure(label, iterations, work) {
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
// outcome is not a refusal, so it counts as paying within the allowance. The search starts at 1 because a public
// allowance of 0 is refused as settings rather than treated as a charge of zero.
function smallestAllowance(snapshot, commands, key, ceiling) {
    for (let allowance = 1; allowance <= ceiling; allowance += 1) {
        const overrides = {};
        overrides[key] = allowance;
        const outcome = engine.applyTransaction(snapshot, commands, withAllowances(overrides)).status;

        if (outcome === 'applied' || outcome === 'no-change') {
            return allowance;
        }
    }

    return -1;
}

// Resolve a published address under the snapshot that is supposed to own it, and report the authored id it names.
function resolveIn(snapshot, address) {
    const found = engine.resolveAddress(snapshot, address, null);

    if (found.status !== 'found' || found.node === null) {
        return { status: found.status, id: '-' };
    }

    return { status: 'found', id: found.node.id };
}

function published(result) {
    return result.snapshot === null ? 'publishes nothing' : 'publishes a snapshot';
}

function codesOf(transaction) {
    return transaction.diagnostics.map((finding) => finding.code).join(',');
}

console.log('WE-M1.4.5-R1 mapping and safety measurements');
console.log('node ' + process.version + ' · bundle ' + BUNDLE_BYTES + ' bytes');

// ---------------------------------------------------------------------------
// R01 / R02: multiple structural rebounds and correction stages
// ---------------------------------------------------------------------------

const STAGE_SOURCE = HEAD +
    paragraph('p1', plainText('abcdef')) + ',' +
    paragraph('p2', plainText('ghij')) + ',' +
    paragraph('p3', plainText('klmn')) + ',' +
    paragraph('p4', plainText('opqr')) + ',' + TAIL;
const STAGE_SNAPSHOT = load(STAGE_SOURCE);

// Split p2 first, then split the earlier p1: the second split shifts the tail the first one created, so the tail
// carries a correction produced by a stage other than the one that rebound it. The final command targets an origin
// position that legitimately maps into that shifted tail.
const REBOUND_COMMANDS = [
    splitBlock(addressOf(STAGE_SNAPSHOT, 'p2'), 2, 'pT'),
    splitBlock(addressOf(STAGE_SNAPSHOT, 'p1'), 2, 'pU'),
    insertText(addressOf(STAGE_SNAPSHOT, 'p2'), 3, 'Z', 'downstream'),
    setMarks(addressOf(STAGE_SNAPSHOT, 'p4'), 1, 3, [BOLD]),
];

console.log('');
console.log('R01 multiple structural rebounds and correction stages');
console.log('shape: ' + STAGE_SOURCE.length + ' source bytes · ' + STAGE_SNAPSHOT.structuralNodeCount() + ' structural nodes');

const rebound = engine.applyTransaction(STAGE_SNAPSHOT, REBOUND_COMMANDS, withAllowances({}));
console.log('four commands, two structural stages | ' + outcomeOf(rebound) + ' · steps ' + stepsOf(rebound) + ' · net address corrections ' + correctionsOf(rebound));
console.log('stage correction charge (smallest applying maxAddressCorrections) = ' +
    smallestAllowance(STAGE_SNAPSHOT, REBOUND_COMMANDS, 'maxAddressCorrections', 64));
console.log('structural-change charge = ' + smallestAllowance(STAGE_SNAPSHOT, REBOUND_COMMANDS, 'maxStructuralChanges', 64) +
    ' · mapping-step charge = ' + smallestAllowance(STAGE_SNAPSHOT, REBOUND_COMMANDS, 'maxMappingSteps', 64));

report([
    measure('multi-stage transaction total (widened allowances)', 100, () => engine.applyTransaction(STAGE_SNAPSHOT, REBOUND_COMMANDS, withAllowances({})).commandsApplied),
    measure('the same commands as separate single-command transactions', 100, () => {
        let applied = 0;
        for (const command of REBOUND_COMMANDS) {
            applied += engine.applyTransaction(STAGE_SNAPSHOT, [command], withAllowances({})).commandsApplied;
        }
        return applied;
    }),
]);

// ---------------------------------------------------------------------------
// R02: public repeated mapping over a multi-stage mapping
// ---------------------------------------------------------------------------

console.log('');
console.log('R02 public repeated mapping over the composed multi-stage mapping');

const MAPPING = rebound.mapping;
if (MAPPING !== null && MAPPING !== undefined) {
    const originContainer = addressOf(STAGE_SNAPSHOT, 'p1');
    report([
        measure('mapPosition x1000 over the composed mapping', 20, () => {
            let hits = 0;
            for (let probe = 0; probe < 1000; probe += 1) {
                hits += engine.mapPosition(MAPPING, position(originContainer, probe % 6, 'downstream'), null).status === 'ok' ? 1 : 0;
            }
            return hits;
        }),
        measure('mapSelection x1000 over the composed mapping', 20, () => {
            let hits = 0;
            for (let probe = 0; probe < 1000; probe += 1) {
                hits += engine.mapSelection(MAPPING, selection(originContainer, probe % 3, 2 + (probe % 4)), null).status === 'ok' ? 1 : 0;
            }
            return hits;
        }),
    ]);
    console.log('mapping ownership: origin ' + (MAPPING.originSnapshotId === STAGE_SNAPSHOT.identity ? 'origin snapshot' : 'other') +
        ' · result ' + (MAPPING.resultSnapshotId === rebound.snapshot.identity ? 'result snapshot' : 'other') +
        ' · engine-owned ' + engine.isOwnedMapping(MAPPING));
}

// ---------------------------------------------------------------------------
// R03: net correction composition and occurrence provenance
// ---------------------------------------------------------------------------

console.log('');
console.log('R03 net correction composition and occurrence provenance');

const NESTED_SOURCE = HEAD +
    paragraph('p1', plainText('abcdef')) + ',' +
    '{"id":"L","type":"list","items":[{"id":"i1","blocks":[' +
    paragraph('p2', plainText('ghij')) + ',' + paragraph('p3', plainText('klmn')) + ']}]}'
    + ',' + TAIL;

const NESTED_SNAPSHOT = load(NESTED_SOURCE);

const PROVENANCE_SETS = [
    { name: 'split-created tail shifted by a later split', snapshot: STAGE_SNAPSHOT, commands: REBOUND_COMMANDS },
    { name: 'split then merge retires a previously corrected occurrence', snapshot: STAGE_SNAPSHOT, commands: [
        splitBlock(addressOf(STAGE_SNAPSHOT, 'p2'), 2, 'pT'),
        mergeBlocks(addressOf(STAGE_SNAPSHOT, 'p1'), addressOf(STAGE_SNAPSHOT, 'p2')),
        splitBlock(addressOf(STAGE_SNAPSHOT, 'p3'), 2, 'pV'),
    ] },
    { name: 'nested descendants shifted by a structural command', snapshot: NESTED_SNAPSHOT, commands: [
        splitBlock(addressOf(NESTED_SNAPSHOT, 'p1'), 2, 'pT'),
        setMarks(addressOf(NESTED_SNAPSHOT, 'p2'), 1, 3, [BOLD]),
    ] },
];

for (const set of PROVENANCE_SETS) {
    const applied = engine.applyTransaction(set.snapshot, set.commands, withAllowances({}));
    console.log('');
    console.log('set: ' + set.name);
    console.log('  ' + outcomeOf(applied) + ' · steps ' + stepsOf(applied) + ' · net address corrections ' + correctionsOf(applied));
    console.log('  stage correction charge = ' + smallestAllowance(set.snapshot, set.commands, 'maxAddressCorrections', 64));

    if (applied.mapping !== null && applied.mapping !== undefined) {
        let sameOccurrence = 0;
        let unresolved = 0;
        let differentOccurrence = 0;

        for (const correction of applied.mapping.addressCorrections) {
            const originNode = resolveIn(set.snapshot, correction.origin);
            const resultNode = resolveIn(applied.snapshot, correction.result);

            if (originNode.status !== 'found' || resultNode.status !== 'found') {
                unresolved += 1;
            } else if (originNode.id === resultNode.id) {
                sameOccurrence += 1;
            } else {
                differentOccurrence += 1;
            }
        }

        console.log('  published entries naming the same authored occurrence in both snapshots: ' + sameOccurrence +
            ' · naming no occurrence in one snapshot: ' + unresolved +
            ' · naming different occurrences: ' + differentOccurrence);
    }
}

// ---------------------------------------------------------------------------
// R04: intermediate canonical shape accounting
// ---------------------------------------------------------------------------

console.log('');
console.log('R04 intermediate canonical shape accounting');

const SHAPE_SOURCE = HEAD +
    paragraph('p1', plainText('abcdef')) + ',' +
    paragraph('p2', plainText('ghij')) + ',' + TAIL;
const SHAPE_SNAPSHOT = load(SHAPE_SOURCE);

// Two colour partitions of one plain run: each partition adds a run plus a nested ColorValue record, so the canonical
// model-node peak is well above the number of structures the structural walk visits.
const COLOUR_COMMANDS = [
    setMarks(addressOf(SHAPE_SNAPSHOT, 'p1'), 0, 2, [COLOUR]),
    setMarks(addressOf(SHAPE_SNAPSHOT, 'p1'), 4, 6, [COLOUR]),
];

const shapeApplied = engine.applyTransaction(SHAPE_SNAPSHOT, COLOUR_COMMANDS, withAllowances({}));
const shapeBoundary = smallestAllowance(SHAPE_SNAPSHOT, COLOUR_COMMANDS, 'maxWorkingCopyNodes', 64);
const shapeBelow = engine.applyTransaction(SHAPE_SNAPSHOT, COLOUR_COMMANDS, withAllowances({ maxWorkingCopyNodes: shapeBoundary - 1 }));

console.log('shape: ' + SHAPE_SNAPSHOT.structuralNodeCount() + ' structural nodes (the walk domain)');
console.log('colour pair | ' + outcomeOf(shapeApplied) + ' · steps ' + stepsOf(shapeApplied));
console.log('smallest applying maxWorkingCopyNodes (the canonical model-node domain) = ' + shapeBoundary);
console.log('one node below | ' + outcomeOf(shapeBelow));
console.log('  ' + messageOf(shapeBelow));

const BOLD_COMMANDS = [
    setMarks(addressOf(SHAPE_SNAPSHOT, 'p1'), 0, 2, [BOLD]),
    setMarks(addressOf(SHAPE_SNAPSHOT, 'p1'), 4, 6, [BOLD]),
];
console.log('bold pair boundary (no nested value records) = ' + smallestAllowance(SHAPE_SNAPSHOT, BOLD_COMMANDS, 'maxWorkingCopyNodes', 64));

report([
    measure('colour pair at the applying working-copy allowance', 100, () => engine.applyTransaction(SHAPE_SNAPSHOT, COLOUR_COMMANDS, withAllowances({ maxWorkingCopyNodes: shapeBoundary })).commandsApplied),
    measure('colour pair one node below the allowance (refused before the next command runs)', 100, () => engine.applyTransaction(SHAPE_SNAPSHOT, COLOUR_COMMANDS, withAllowances({ maxWorkingCopyNodes: shapeBoundary - 1 })).commandsApplied),
]);

// ---------------------------------------------------------------------------
// R05: repeated no-change planning work
// ---------------------------------------------------------------------------

console.log('');
console.log('R05 repeated no-change planning work');

const RUNS_SOURCE = HEAD +
    paragraph('p1', '[{"type":"text","text":"ab"},{"type":"text","text":"cd"},{"type":"text","text":"ef"}]') + ',' +
    paragraph('p2', plainText('ghij')) + ',' + TAIL;
const RUNS_SNAPSHOT = load(RUNS_SOURCE);

// Clearing a mark the document never carries changes nothing, but the command still inspects every run in its
// window, so the charge below is the planning work rather than a canonical change.
const NOCHANGE_COMMANDS = [
    clearMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 6, [BOLD]),
    clearMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 6, [BOLD]),
    clearMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 6, [BOLD]),
];

const noChangeApplied = engine.applyTransaction(RUNS_SNAPSHOT, NOCHANGE_COMMANDS, withAllowances({}));
console.log('three no-change mark commands over a three-run window | ' + outcomeOf(noChangeApplied) +
    ' · origin snapshot kept ' + (noChangeApplied.snapshot === RUNS_SNAPSHOT));
console.log('cumulative affected-occurrence charge = ' + smallestAllowance(RUNS_SNAPSHOT, NOCHANGE_COMMANDS, 'maxAffectedOccurrences', 64));
console.log('mapping-step boundary for the same list = ' + smallestAllowance(RUNS_SNAPSHOT, NOCHANGE_COMMANDS, 'maxMappingSteps', 64) +
    ' (the public allowance floor; no step is published, so this is a floor rather than a charge)');

const wideNoChange = [];
for (let probe = 0; probe < 20; probe += 1) {
    wideNoChange.push(clearMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 6, [BOLD]));
}
console.log('twenty no-change commands over the same window charge = ' + smallestAllowance(RUNS_SNAPSHOT, wideNoChange, 'maxAffectedOccurrences', 4096));

report([
    measure('three no-change mark commands (planning work, no canonical change)', 200, () => engine.applyTransaction(RUNS_SNAPSHOT, NOCHANGE_COMMANDS, withAllowances({})).commandsApplied),
    measure('three applied mark commands over the same window', 200, () => engine.applyTransaction(RUNS_SNAPSHOT, [
        setMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 2, [BOLD]),
        setMarks(addressOf(RUNS_SNAPSHOT, 'p2'), 0, 4, [BOLD]),
        setMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 2, [BOLD]),
    ], withAllowances({})).commandsApplied),
]);

// ---------------------------------------------------------------------------
// R06: predictable early refusal before materialization
// ---------------------------------------------------------------------------

console.log('');
console.log('R06 predictable mapping-step refusal before materialization');

// A public allowance of zero is refused as settings, so the preflight is exercised the way a transaction actually
// hits it: an earlier command spends the whole mapping-step allowance and the next proved-changing command has
// nothing left to publish into.
const spentStep = [
    setMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 6, [BOLD]),
    setMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 1, 3, [COLOUR]),
];
const zeroStep = engine.applyTransaction(RUNS_SNAPSHOT, spentStep, withAllowances({ maxMappingSteps: 1 }));
const oneStep = engine.applyTransaction(RUNS_SNAPSHOT, spentStep, withAllowances({ maxMappingSteps: 2 }));
const noChangeZero = engine.applyTransaction(RUNS_SNAPSHOT, [
    setMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 6, [BOLD]),
    setMarks(addressOf(RUNS_SNAPSHOT, 'p1'), 0, 6, [BOLD]),
], withAllowances({ maxMappingSteps: 1 }));

console.log('second command with the allowance spent | ' + outcomeOf(zeroStep));
console.log('  ' + messageOf(zeroStep));
console.log('same list with an allowance of two | ' + outcomeOf(oneStep) + ' · steps ' + stepsOf(oneStep));
console.log('no-change second command with the allowance spent | ' + outcomeOf(noChangeZero) + ' · steps ' + stepsOf(noChangeZero));

report([
    measure('proved-changing command refused once the allowance is spent', 200, () => engine.applyTransaction(RUNS_SNAPSHOT, spentStep, withAllowances({ maxMappingSteps: 1 })).commandsApplied),
    measure('the same list when both commands may run', 200, () => engine.applyTransaction(RUNS_SNAPSHOT, spentStep, withAllowances({ maxMappingSteps: 2 })).commandsApplied),
]);

// ---------------------------------------------------------------------------
// R07: early versus late refusal
// ---------------------------------------------------------------------------

console.log('');
console.log('R07 early versus late refusal');

const PROTECTED_SOURCE = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":['
    + '{"id":"q1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"comment"}]}]},'
    + paragraph('p1', plainText('abcdef')) + ',' +
    paragraph('p2', plainText('ghij')) + ',' +
    paragraph('p3', plainText('klmn')) + ',' + TAIL;
const PROTECTED_SNAPSHOT = load(PROTECTED_SOURCE);

const earlyCommands = [
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'q1'), 1, 3, [BOLD]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p1'), 1, 3, [BOLD]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p2'), 1, 3, [BOLD]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p3'), 1, 3, [BOLD]),
];
const lateCommands = [
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p1'), 1, 3, [BOLD]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p2'), 1, 3, [BOLD]),
    setMarks(addressOf(PROTECTED_SNAPSHOT, 'p3'), 1, 3, [BOLD]),
    insertText(addressOf(PROTECTED_SNAPSHOT, 'p1'), 2, 'X', 'downstream'),
];

const earlyRefusal = engine.applyTransaction(PROTECTED_SNAPSHOT, earlyCommands, withAllowances({}));
const lateRefusal = engine.applyTransaction(PROTECTED_SNAPSHOT, lateCommands, withAllowances({ maxMappingSteps: 3 }));
console.log('early refusal (protected target, command 1) | ' + outcomeOf(earlyRefusal) + ' · codes ' + codesOf(earlyRefusal) + ' · ' + published(earlyRefusal));
console.log('late refusal (three commands executed, allowance trips) | ' + outcomeOf(lateRefusal) + ' · ' + published(lateRefusal));

report([
    measure('early refusal (before the working copy exists)', 200, () => engine.applyTransaction(PROTECTED_SNAPSHOT, earlyCommands, withAllowances({})).commandsApplied),
    measure('late refusal (three commands executed against the working copy, then refused)', 200, () => engine.applyTransaction(PROTECTED_SNAPSHOT, lateCommands, withAllowances({ maxMappingSteps: 3 })).commandsApplied),
    measure('all four commands applied', 200, () => engine.applyTransaction(PROTECTED_SNAPSHOT, lateCommands, withAllowances({})).commandsApplied),
]);

// ---------------------------------------------------------------------------
// R08: small, wide and deeply nested mixed transactions
// ---------------------------------------------------------------------------

console.log('');
console.log('R08 small, wide and deeply nested mixed transactions');

const MIXED_SHAPES = [
    {
        name: 'small mixed transaction (text + mark + split)',
        source: STAGE_SOURCE,
        commands: (snapshot) => [
            insertText(addressOf(snapshot, 'p1'), 2, 'XY', 'downstream'),
            setMarks(addressOf(snapshot, 'p2'), 1, 3, [BOLD]),
            splitBlock(addressOf(snapshot, 'p3'), 2, 'pT'),
        ],
    },
    {
        name: 'wide document (600 paragraphs, three splits and a format)',
        source: HEAD + wideSiblings(600) + ',' + TAIL,
        commands: (snapshot) => [
            splitBlock(addressOf(snapshot, 'p10'), 2, 'pS1'),
            splitBlock(addressOf(snapshot, 'p200'), 2, 'pS2'),
            splitBlock(addressOf(snapshot, 'p400'), 2, 'pS3'),
            setMarks(addressOf(snapshot, 'p300'), 1, 3, [BOLD]),
        ],
    },
    {
        name: 'many-run document (600 runs, three formatting commands)',
        source: HEAD + paragraph('pM', '[' + manyRuns(600, 'r') + ']') + ',' + TAIL,
        commands: (snapshot) => {
            const container = addressOf(snapshot, 'pM');
            return [
                setMarks(container, 12, 15, [BOLD]),
                setMarks(container, 370, 374, [COLOUR]),
                setMarks(container, 590, 594, [BOLD]),
            ];
        },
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
            setMarks(addressOf(snapshot, 'pDeepB'), 1, 3, [BOLD]),
            splitBlock(addressOf(snapshot, 'pDeepC'), 2, 'pNew2'),
        ],
    },
];

for (const shape of MIXED_SHAPES) {
    const snapshot = load(shape.source);
    const commands = shape.commands(snapshot);
    const widened = withAllowances({});
    const applied = engine.applyTransaction(snapshot, commands, widened);
    const resultModel = applied.status === 'applied' ? engine.loadDocument(applied.snapshot.canonicalText().text, null).document : null;

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + shape.source.length + ' source bytes · ' + snapshot.structuralNodeCount() + ' structural nodes');
    console.log('  ' + outcomeOf(applied) + ' · steps ' + stepsOf(applied) + ' · net address corrections ' + correctionsOf(applied));
    console.log('  charges: affected=' + smallestAllowance(snapshot, commands, 'maxAffectedOccurrences', 4096) +
        ' structural=' + smallestAllowance(snapshot, commands, 'maxStructuralChanges', 4096) +
        ' steps=' + smallestAllowance(snapshot, commands, 'maxMappingSteps', 4096) +
        ' corrections=' + smallestAllowance(snapshot, commands, 'maxAddressCorrections', 4096) +
        ' workingCopyNodes=' + smallestAllowance(snapshot, commands, 'maxWorkingCopyNodes', 4096));

    const iterations = applied.status === 'applied' ? 25 : 0;
    report([
        measure('mixed transaction total (widened allowances)', iterations, () => engine.applyTransaction(snapshot, commands, widened).commandsApplied),
        measure('working-copy proxy (canonical print + accepted re-read)', iterations, () => engine.loadDocument(snapshot.canonicalText().text, null).nodeCount),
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
        measure('final-validation proxy (validateDocument over the result model)', iterations, () => (resultModel === null ? 0 : (engine.validateDocument(resultModel, null).ok ? 1 : 0))),
        measure('snapshot-construction proxy (createSnapshot over the result model)', iterations, () => (resultModel === null ? 0 : (engine.createSnapshot(resultModel, null).ok ? 1 : 0))),
    ]);
}

console.log('');
console.log('Remaining WE-M1.4.5-R1 limitations the rows above do not remove: the working-copy bound is still a');
console.log('conservative origin-node allowance plus one (TD-42), the final-result node prediction stays a lower bound');
console.log('(TD-62), the intermediate shape gate runs after each command rather than before the oversized materialization');
console.log('it prevents, and a command still cannot name a container this transaction created.');
