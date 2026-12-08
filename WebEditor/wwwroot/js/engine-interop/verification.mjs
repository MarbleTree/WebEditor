// WE-M1.4.6 (WP4, AD-I03): transaction and mapping verification across the Blazor JS interop boundary.
//
// This module is a verification harness, not an editor API. It is the only code on the /engine-interop page
// that touches the published engine module, and it keeps every engine object (snapshot, mapping) owned inside
// its own registry: nothing engine-shaped crosses the interop boundary as JSON. Only JSON-safe report fields -
// strings, numbers, booleans and arrays - are returned to C#, and the Playwright spec in
// EditorEngine/e2e/blazor asserts those fields against independently specified expectations.
//
// The `ownership` case proves the other half of the rule: a snapshot or mapping that has been round-tripped
// through JSON is refused by the engine instead of being adopted as an owned object.

const engines = new Map();
const registry = new Map();

function pathOf(address) {
    return address.path.map((step) => step.container + '[' + step.index + ']').join('.');
}

async function engineFor(engineUrl) {
    const cached = engines.get(engineUrl);

    if (cached !== undefined) {
        return cached;
    }

    const loaded = await import(engineUrl);

    if (typeof loaded.applyTransaction !== 'function' || typeof loaded.createSnapshot !== 'function') {
        throw new Error('the served module is not the published engine module');
    }

    engines.set(engineUrl, loaded);

    return loaded;
}

function openSnapshot(engine, canonical) {
    const loaded = engine.loadDocument(canonical, null);

    if (!loaded.accepted) {
        throw new Error('the canonical document must load: ' + JSON.stringify(loaded.diagnostics));
    }

    const created = engine.createSnapshot(loaded.document, null);

    if (!created.ok) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(created.diagnostics));
    }

    return created.snapshot;
}

function addressOf(snapshot, engine, id) {
    const found = engine.findById(snapshot, id, null);

    if (found.status !== 'found') {
        throw new Error('the occurrence ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function blockIn(canonical, id) {
    const parsed = JSON.parse(canonical);

    const walk = (node) => {
        if (node === null || typeof node !== 'object') {
            return null;
        }

        if (node.id === id) {
            return node;
        }

        for (const key of ['sections', 'blocks', 'items', 'rows', 'cells', 'columns']) {
            const children = node[key];

            if (!Array.isArray(children)) {
                continue;
            }

            for (const child of children) {
                const found = walk(child);

                if (found !== null) {
                    return found;
                }
            }
        }

        return null;
    };

    return walk(parsed);
}

function textIn(canonical, id) {
    const block = blockIn(canonical, id);

    if (block === null) {
        throw new Error('the container ' + id + ' is not in the printed document');
    }

    return (block.content ?? []).map((item) => item.text ?? '').join('');
}

// The container's inline runs read out of the canonical form as `text|mark,mark` labels, so an expectation
// states the formatting the document is supposed to have without depending on field order.
function runsIn(canonical, id) {
    const block = blockIn(canonical, id);

    if (block === null) {
        throw new Error('the container ' + id + ' is not in the printed document');
    }

    return (block.content ?? []).map((item) => {
        const marks = (item.marks ?? []).map((mark) => typeof mark === 'string'
            ? mark
            : mark.type + (mark.value === undefined ? '' : ':' + JSON.stringify(mark.value)));

        return (item.text ?? '') + '|' + marks.join(',');
    });
}

function print(snapshot) {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(printed.diagnostics));
    }

    return printed.text;
}

// The document every case below starts from. It is written here, in the harness, so the expectations the
// browser spec asserts are specified independently of the engine's own output.
const CANONICAL = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"klmn"}]}]}]}';

async function runLoad(engine) {
    const snapshot = openSnapshot(engine, CANONICAL);
    const canonical = print(snapshot);
    // A canonical text becomes a model only through loadDocument; createSnapshot takes the loaded model,
    // so the byte-stability check re-opens the printed text through the same supported path.
    const reopened = openSnapshot(engine, canonical);

    return {
        case: 'load',
        marker: engine.ping(),
        // The page reads registeredRootCount() back through its own module reference, so a root registered
        // here is only visible there when both sides hold the same engine module instance.
        rootRegistered: engine.registerRoot('we-m1.4.6-verification'),
        rootCount: engine.registeredRootCount(),
        owned: engine.isOwnedSnapshot(snapshot),
        revivedOwned: engine.isOwnedSnapshot(JSON.parse(canonical)),
        reopenedOwned: engine.isOwnedSnapshot(reopened),
        identityIsText: typeof snapshot.identity === 'string',
        identitiesDiffer: snapshot.identity !== reopened.identity,
        canonicalStable: canonical === print(reopened),
        canonical,
    };
}

async function runText(engine) {
    const snapshot = openSnapshot(engine, CANONICAL);
    const result = engine.applyTransaction(snapshot, [
        { kind: 'insertText', container: addressOf(snapshot, engine, 'p1'), offset: 2, affinity: 'downstream', text: 'X' },
    ], null);
    const canonical = print(result.snapshot);
    const mapped = engine.mapPosition(result.mapping, {
        container: addressOf(snapshot, engine, 'p1'),
        offset: 3,
        affinity: 'downstream',
    }, null);

    return {
        case: 'text',
        status: result.status,
        commandsApplied: result.commandsApplied,
        p1: textIn(canonical, 'p1'),
        p2: textIn(canonical, 'p2'),
        corrections: result.mapping.addressCorrections.map((correction) => pathOf(correction.origin.path)),
        mappedStatus: mapped.status,
        mappedOffset: mapped.position === null ? null : mapped.position.offset,
        mappedContainer: mapped.position === null ? null : pathOf(mapped.position.container),
        mappedChanged: mapped.changed,
    };
}

async function runMark(engine) {
    const snapshot = openSnapshot(engine, CANONICAL);
    const result = engine.applyTransaction(snapshot, [
        {
            kind: 'setMarks',
            selection: {
                anchor: { container: addressOf(snapshot, engine, 'p1'), offset: 0, affinity: 'downstream' },
                focus: { container: addressOf(snapshot, engine, 'p1'), offset: 3, affinity: 'downstream' },
            },
            marks: [{ type: 'bold' }],
        },
    ], null);
    const canonical = print(result.snapshot);
    const mapped = engine.mapPosition(result.mapping, {
        container: addressOf(snapshot, engine, 'p1'),
        offset: 4,
        affinity: 'downstream',
    }, null);

    return {
        case: 'mark',
        status: result.status,
        p1: textIn(canonical, 'p1'),
        p1Runs: runsIn(canonical, 'p1'),
        stepKinds: result.mapping.steps.map((step) => step.kind),
        mappedStatus: mapped.status,
        mappedOffset: mapped.position === null ? null : mapped.position.offset,
        mappedChanged: mapped.changed,
    };
}

async function runStructural(engine) {
    const snapshot = openSnapshot(engine, CANONICAL);
    const result = engine.applyTransaction(snapshot, [
        { kind: 'splitBlock', container: addressOf(snapshot, engine, 'p1'), offset: 2, affinity: 'downstream', newId: 'pT' },
    ], null);
    const canonical = print(result.snapshot);
    const mapped = engine.mapPosition(result.mapping, {
        container: addressOf(snapshot, engine, 'p2'),
        offset: 1,
        affinity: 'downstream',
    }, null);

    return {
        case: 'structural',
        status: result.status,
        p1: textIn(canonical, 'p1'),
        pT: textIn(canonical, 'pT'),
        p2: textIn(canonical, 'p2'),
        corrections: result.mapping.addressCorrections.map((correction) => pathOf(correction.origin) + '->' + pathOf(correction.result)),
        mappedStatus: mapped.status,
        mappedOffset: mapped.position === null ? null : mapped.position.offset,
        mappedContainer: mapped.position === null ? null : pathOf(mapped.position.container),
    };
}

async function runMixed(engine) {
    const snapshot = openSnapshot(engine, CANONICAL);
    const result = engine.applyTransaction(snapshot, [
        { kind: 'splitBlock', container: addressOf(snapshot, engine, 'p1'), offset: 3, affinity: 'downstream', newId: 'pT' },
        { kind: 'insertText', container: addressOf(snapshot, engine, 'p2'), offset: 1, affinity: 'downstream', text: 'Q' },
        {
            kind: 'setMarks',
            selection: {
                // The split above divided p1 at origin offset 3, so the formatting endpoints stay inside the head:
                // a caret at origin offset 3 would map into the created tail and the command would be refused as
                // a cross-container edit.
                anchor: { container: addressOf(snapshot, engine, 'p1'), offset: 0, affinity: 'downstream' },
                focus: { container: addressOf(snapshot, engine, 'p1'), offset: 2, affinity: 'downstream' },
            },
            marks: [{ type: 'bold' }],
        },
        { kind: 'splitBlock', container: addressOf(snapshot, engine, 'p2'), offset: 2, affinity: 'downstream', newId: 'pU' },
    ], null);
    const canonical = print(result.snapshot);
    const mapped = engine.mapSelection(result.mapping, {
        // Both endpoints sit before the insertion point's shift and before the split of p2, so the selection
        // stays inside one container in the result.
        anchor: { container: addressOf(snapshot, engine, 'p2'), offset: 0, affinity: 'downstream' },
        focus: { container: addressOf(snapshot, engine, 'p2'), offset: 1, affinity: 'downstream' },
    }, null);

    return {
        case: 'mixed',
        status: result.status,
        commandsApplied: result.commandsApplied,
        stepKinds: result.mapping.steps.map((step) => step.kind),
        p1: textIn(canonical, 'p1'),
        p1Runs: runsIn(canonical, 'p1'),
        pT: textIn(canonical, 'pT'),
        p2: textIn(canonical, 'p2'),
        pU: textIn(canonical, 'pU'),
        corrections: result.mapping.addressCorrections.map((correction) => pathOf(correction.origin) + '->' + pathOf(correction.result)),
        selectionStatus: mapped.status,
        selectionDirection: mapped.direction,
        anchorOffset: mapped.selection === null ? null : mapped.selection.anchor.offset,
        focusOffset: mapped.selection === null ? null : mapped.selection.focus.offset,
        anchorContainer: mapped.selection === null ? null : pathOf(mapped.selection.anchor.container),
    };
}

async function runRefusal(engine) {
    const snapshot = openSnapshot(engine, CANONICAL);
    const before = print(snapshot);
    const result = engine.applyTransaction(snapshot, [
        { kind: 'insertText', container: addressOf(snapshot, engine, 'p1'), offset: 9, affinity: 'downstream', text: 'X' },
    ], null);

    return {
        case: 'refusal',
        status: result.status,
        code: result.diagnostics[0].code,
        snapshotPublished: result.snapshot !== null,
        mappingPublished: result.mapping !== null,
        originUnchanged: print(snapshot) === before,
        originStillOwned: engine.isOwnedSnapshot(snapshot),
    };
}

async function runOwnership(engine) {
    const snapshot = openSnapshot(engine, CANONICAL);
    const result = engine.applyTransaction(snapshot, [
        { kind: 'insertText', container: addressOf(snapshot, engine, 'p1'), offset: 2, affinity: 'downstream', text: 'X' },
    ], null);

    // A snapshot or mapping that has been through JSON is a record, not an engine object. The engine must refuse
    // it rather than adopt it.
    const revivedSnapshotRecord = JSON.parse(print(result.snapshot));
    const revivedMappingRecord = JSON.parse(JSON.stringify(result.mapping));

    const mapped = engine.mapPosition(revivedMappingRecord, {
        container: addressOf(snapshot, engine, 'p1'),
        offset: 3,
        affinity: 'downstream',
    }, null);
    const applied = engine.applyTransaction(revivedSnapshotRecord, [
        { kind: 'insertText', container: addressOf(snapshot, engine, 'p1'), offset: 0, affinity: 'downstream', text: 'Y' },
    ], null);

    return {
        case: 'ownership',
        publishedMappingOwned: engine.isOwnedMapping(result.mapping),
        revivedMappingOwned: engine.isOwnedMapping(revivedMappingRecord),
        mapStatus: mapped.status,
        mapCode: mapped.diagnostics[0].code,
        publishedSnapshotOwned: engine.isOwnedSnapshot(snapshot),
        revivedSnapshotOwned: engine.isOwnedSnapshot(revivedSnapshotRecord),
        revivedApplyStatus: applied.status,
        revivedApplyCode: applied.diagnostics[0].code,
    };
}

const CASES = {
    load: runLoad,
    text: runText,
    mark: runMark,
    structural: runStructural,
    mixed: runMixed,
    refusal: runRefusal,
    ownership: runOwnership,
};

export async function weEditorReport(engineUrl, caseName) {
    const engine = await engineFor(engineUrl);
    const run = CASES[caseName];

    if (run === undefined) {
        return { case: caseName, status: 'unknown-case' };
    }

    return run(engine);
}

export function weEditorEngineMarker(engineUrl) {
    const cached = engines.get(engineUrl);

    return cached === undefined ? null : cached.engineBuild();
}
