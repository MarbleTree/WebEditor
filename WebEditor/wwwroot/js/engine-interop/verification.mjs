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

// ---------------------------------------------------------------------------
// WE-M1.6-A (WP6, A-6): the live document-transfer lane.
//
// Everything below drives the *served browser artifact* (`js/browser/index.mjs`) rather than a copy of it, and drives
// it through the production adapter rather than the Playground host. The point of this lane is that a chunk of a
// document crossed a real Blazor transport: the .NET side of the page owns the message loop, asks this harness for
// one chunk at a time, serializes every message it sends and receives with its own JSON encoder, and hands the chunk
// back. A browser-only simulation of the same sequence would prove the state machine works and nothing about the
// transport (ImplementationPlan A-6), so the loop deliberately lives in the host and not here.
//
// Three adapter instances are used, and each is a separate `ProductionEditor` over its own `EditorSession`:
//
//   a - default allowances (the 64 KiB response allowance the accepted configuration ships with)
//   b - default allowances, the target for canonical re-imports
//   c - tightened allowances: the 4 KiB minimum response allowance and a four-receipt operation window
//   d - the same 4 KiB minimum response allowance with an 8 KiB ordinary export bound, used only by the recovery case
//     so the boundary it proves is the ordinary export limit rather than the response allowance. Nothing here widens
//     an accepted allowance.
//
// Each instance claims its own root in the page's own containers, which is what lets the host read the registered
// root count back through the engine module it imported and see the roots the harness claimed.

const transport = {
    browser: null,
    engine: null,
    hosts: new Map(),
    caseName: '',
    specs: [],
    index: -1,
    active: null,
    results: [],
    observed: {},
    // The allowance in force for the transfer currently running, so a wire measurement has something to compare to.
    wireAllowance: 0,
    // Whether this case asks the host to put the bytes it reassembled back through an import of its own.
    hostImportWanted: false,
    hostImportInstance: '',
    // Case-scoped observations are reset per case; this memory is not, so a two-phase workload case can carry what
    // its first phase measured into the phase that finishes it.
    memory: {},
};

async function browserAt(browserUrl, engineUrl) {
    if (transport.browser !== null) {
        return;
    }

    // The engine is resolved through the same fingerprinted URL the page already imported, so the browser layer,
    // this harness and the page hold one engine module instance rather than three.
    transport.engine = await engineFor(engineUrl);

    const loaded = await import(browserUrl);

    if (typeof loaded.ProductionEditor !== 'function'
        || typeof loaded.editorRootName !== 'function'
        || typeof loaded.planChunkBudget !== 'function'
        || typeof loaded.digestOf !== 'function'
        || typeof loaded.utf8Length !== 'function') {
        throw new Error('the served module is not the published browser module');
    }

    if (document.querySelector('style[' + loaded.STYLESHEET_MARKER + ']') === null) {
        const style = document.createElement('style');
        style.setAttribute('data-we-renderer', 'flow');
        style.textContent = loaded.RENDERER_STYLESHEET;
        document.head.appendChild(style);
    }

    transport.browser = loaded;
}

function hostFor(key) {
    const cached = transport.hosts.get(key);

    if (cached !== undefined) {
        return cached;
    }

    const browser = transport.browser;
    let editor;
    if (key === 'c') {
        editor = new browser.ProductionEditor({
            engine: transport.engine,
            allowances: { maxInteropResponseBytes: 4096 },
            transfer: { maxOperationReceipts: 4 },
        });
    } else if (key === 'd') {
        editor = new browser.ProductionEditor({
            engine: transport.engine,
            allowances: { maxInteropResponseBytes: 4096 },
            transfer: { maxDocumentExportBytes: 8192 },
        });
    } else if (key === 'e') {
        // The instance the .NET host re-imports its own reassembled bytes into. It starts empty on purpose: a
        // replacement of an instance that already holds those exact bytes would be refused as a duplicate, which
        // would prove the duplicate check rather than that the host's bytes survive an import. It carries the
        // 4 KiB minimum response allowance so that leg is measured against the tightest boundary the project
        // supports, whatever the exporting instance used.
        editor = new browser.ProductionEditor({
            engine: transport.engine,
            allowances: { maxInteropResponseBytes: 4096 },
        });
    } else {
        editor = new browser.ProductionEditor({ engine: transport.engine });
    }

    const container = document.getElementById('we-transport-' + key);
    const painter = (root) => {
        while (container.firstChild !== null) {
            container.removeChild(container.firstChild);
        }
        if (root !== null) {
            container.appendChild(root);
        }
    };

    const attached = editor.attach(painter, document);
    // The host authorizes the editing mode rather than the browser assuming one: the adapter starts read-only, and
    // this is the call that says the host has this editor in an editing mode. It is also the mode a reconnect resumes
    // to.
    const authorized = editor.setHostAuthorizedEditing(true);
    const host = { editor, attached, authorized, container, notifications: [] };

    editor.onChange((payload) => {
        host.notifications.push(payload);
    });

    transport.hosts.set(key, host);

    return host;
}

function value(spec, key) {
    const supplied = spec[key];
    return typeof supplied === 'function' ? supplied() : supplied;
}

// Every record the harness hands back is a message the browser itself encoded, so it is counted with the browser's own
// encoder: JSON.stringify plus the transport's UTF-8 counter. The host's encoder escapes differently - System.Text.Json
// expands '/', '+' and every non-ASCII code point - so re-encoding one of these records in C# would charge bytes the
// wire never carried. Each direction is therefore measured by the encoder that produced it.
function wireRecord(record) {
    const bytes = transport.browser.utf8Length(JSON.stringify(record));
    transport.observed.wireMessages = (transport.observed.wireMessages ?? 0) + 1;
    transport.observed.wireMaxBytes = Math.max(transport.observed.wireMaxBytes ?? 0, bytes);
    const allowance = transport.wireAllowance;
    if (allowance > 0 && bytes > allowance) {
        transport.observed.wireOverAllowance = (transport.observed.wireOverAllowance ?? 0) + 1;
    }
    transport.observed.wireAllowance = allowance;
    // WE-M1.6-A-R1 (C04): the same figure split by the allowance in force when the record crossed. A case can pass
    // through two allowances, and a maximum from one must not be read as a maximum of the other.
    const buckets = transport.observed.wireBuckets ?? (transport.observed.wireBuckets = {});
    const key = String(allowance);
    const entry = buckets[key] ?? (buckets[key] = { messages: 0, maxBytes: 0, overAllowance: 0 });
    entry.messages += 1;
    if (bytes > entry.maxBytes) {
        entry.maxBytes = bytes;
    }
    if (allowance > 0 && bytes > allowance) {
        entry.overAllowance += 1;
    }
    return record;
}

// WE-M1.6-A-R1 (C04): the third measurement level. `wireRecord` and the host's `MeasureHostMessage` count the
// serialized arguments and records each side encodes for itself; the page's own recorder counts the complete
// interop protocol frames that carry them, as the transport actually wrote them. The harness only reads that log -
// it never produces an entry - and stamps the response allowance in force so one case can report its maxima
// separately per direction and per allowance instead of averaging across both.
function frameLog() {
    return window.__weWireRecorder ?? null;
}

function stampAllowance(allowance) {
    transport.wireAllowance = allowance;
    const log = frameLog();
    if (log !== null) {
        log.setAllowance(allowance);
    }
}

function importSpec(editorKey, source, options) {
    const settings = options ?? {};
    return {
        editor: editorKey,
        direction: 'import',
        source,
        declaredBytes: settings.declaredBytes ?? null,
        declaredDigest: settings.declaredDigest ?? null,
        expectedToken: settings.expectedToken ?? null,
        // WE-M1.6-A-R1 (F-A01): the accepted C02 contract makes replacement of a document that is in force name the
        // state it replaces, and makes replacement of a document holding unsaved work declare the discard. A live
        // lane that omitted both would be driving a path the contract says must not exist, so the scenarios below
        // state the authorization they mean to exercise rather than relying on an unprotected default.
        discardUnexportedEdits: settings.discardUnexportedEdits === true,
        // An explicit emission plan is how a transport fault is provoked: the host is handed the chunks in the
        // order the plan names, so an out-of-order or truncated sequence is a real arrival rather than a mock.
        plan: settings.plan ?? null,
        corruptAt: settings.corruptAt ?? null,
        terminal: settings.terminal ?? 'commit',
    };
}

// The token currently in force on one instance. A host that means to replace a document names it, which is what
// this reads: the live lane authorizes its replacements the way a real host would, so the refusals this case
// provokes are the ones the contract adds rather than the ones an unprotected caller used to avoid.
function currentToken(editorKey) {
    return () => hostFor(editorKey).editor.changeToken();
}

function exportSpec(editorKey, recovery) {
    return {
        editor: editorKey,
        direction: 'export',
        recovery: recovery === true,
    };
}

function startTransfer(spec) {
    const browser = transport.browser;
    const host = hostFor(spec.editor);
    const editor = host.editor;
    const allowance = editor.presentationAllowances().maxInteropResponseBytes;
    stampAllowance(allowance);

    if (spec.direction === 'import') {
        const source = value(spec, 'source');
        const declaredBytes = value(spec, 'declaredBytes') ?? browser.utf8Length(source);
        const declaredDigest = value(spec, 'declaredDigest') ?? browser.digestOf(source);
        const expectedToken = value(spec, 'expectedToken');

        const begun = editor.loadBegin(expectedToken, declaredBytes, declaredDigest,
            spec.discardUnexportedEdits === true);

        if (!begun.ok) {
            transport.results.push({ step: 'begin', editor: spec.editor, ok: false, code: begun.code });
            recordDescriptor({ ok: false, kind: 'import', editor: spec.editor, code: begun.code, allowanceBytes: allowance });
            return {
                ok: false,
                kind: 'import',
                editor: spec.editor,
                transferId: begun.transferId,
                count: 0,
                direction: 'import',
                allowanceBytes: allowance,
                beginCode: begun.code,
            };
        }

        // The chunk plan is derived from the same budget the transfer itself derived, against the transfer identity
        // the adapter actually minted, so the host is sending chunks the transfer will accept at the allowance
        // actually in force rather than chunks sized by a guess.
        const budget = browser.planChunkBudget(browser.DOCUMENT_CHUNK_ENVELOPE, allowance,
            { transferId: begun.transferId, digest: declaredDigest });
        const offsets = browser.chunkOffsets(source, budget.textBytes);
        const plan = spec.plan === null
            ? offsets.map((_, index) => index)
            : spec.plan;

        transport.active = {
            spec,
            editor,
            transferId: begun.transferId,
            source,
            offsets,
            plan,
            declaredBytes,
            declaredDigest,
            position: 0,
            allowance,
        };
        transport.observed.operationIds = (transport.observed.operationIds ?? []).concat([begun.operationId]);
        recordDescriptor({
            ok: true,
            kind: 'import',
            editor: spec.editor,
            count: plan.length,
            allowanceBytes: allowance,
            declaredBytes,
            maxMessageBytes: budget.messageBytes,
            textBytes: budget.textBytes,
            overheadBytes: budget.overheadBytes,
        });

        return {
            ok: true,
            kind: 'import',
            editor: spec.editor,
            transferId: begun.transferId,
            operationId: begun.operationId,
            count: plan.length,
            direction: 'import',
            allowanceBytes: allowance,
            declaredBytes,
            declaredDigest,
            maxMessageBytes: budget.messageBytes,
        };
    }

    const begun = spec.recovery === true ? editor.recoveryExportBegin() : editor.exportBegin();

    if (!begun.ok) {
        recordDescriptor({
            ok: false,
            kind: 'export',
            editor: spec.editor,
            recovery: spec.recovery === true,
            code: begun.code,
            // A refused export plans no messages, so a host that asked it for one has nothing to be given. This is
            // what makes an atomic refusal observable from the receiving side rather than only asserted in the browser.
            count: 0,
            bytes: begun.bytes,
            ordinaryLimit: begun.ordinaryLimit,
            reimportSupported: begun.reimportSupported,
            allowanceBytes: allowance,
        });
        transport.results.push({
            step: spec.recovery === true ? 'recoveryBegin' : 'exportBegin',
            editor: spec.editor,
            ok: false,
            code: begun.code,
            bytes: begun.bytes,
            ordinaryLimit: begun.ordinaryLimit,
            reimportSupported: begun.reimportSupported,
        });
        return {
            ok: false,
            kind: 'export',
            editor: spec.editor,
            transferId: begun.transferId,
            count: 0,
            direction: 'export',
            allowanceBytes: allowance,
            beginCode: begun.code,
            bytes: begun.bytes,
            ordinaryLimit: begun.ordinaryLimit,
            reimportSupported: begun.reimportSupported,
        };
    }

    transport.active = {
        spec,
        editor,
        transferId: begun.transferId,
        count: begun.count,
        position: 0,
        allowance,
        collected: '',
        // Whether this instance had been edited since the document in force was established. A state that was only
        // ever loaded is the contract's initial-loaded-document attestation, which needs no export behind it; a state
        // the person changed is the one whose acknowledgment has to be qualified by a completed ordinary export, and
        // that distinction is what the receiving side needs in order to acknowledge the right instance.
        editedSinceLoad: editor.safety().editedSinceLoad === true,
    };
    transport.observed.operationIds = (transport.observed.operationIds ?? []).concat([begun.operationId]);
    recordDescriptor({
        ok: true,
        kind: 'export',
        editor: spec.editor,
        recovery: spec.recovery === true,
        count: begun.count,
        allowanceBytes: allowance,
        bytes: begun.bytes,
        ordinaryLimit: begun.ordinaryLimit,
        reimportSupported: begun.reimportSupported,
        recoveryOnly: begun.recoveryOnly,
        maxMessageBytes: begun.maxMessageBytes,
        editedSinceLoad: editor.safety().editedSinceLoad === true,
    });

    return {
        ok: true,
        kind: 'export',
        editor: spec.editor,
        transferId: begun.transferId,
        operationId: begun.operationId,
        count: begun.count,
        direction: 'export',
        allowanceBytes: allowance,
        bytes: begun.bytes,
        digest: begun.digest,
        changeToken: begun.changeToken,
        reimportSupported: begun.reimportSupported,
        recoveryOnly: begun.recoveryOnly,
        ordinaryLimit: begun.ordinaryLimit,
        maxMessageBytes: begun.maxMessageBytes,
    };
}

export async function weTransportBegin(caseName, browserUrl, engineUrl) {
    await browserAt(browserUrl, engineUrl);

    transport.caseName = caseName;
    transport.specs = scenarioFor(caseName);
    transport.index = -1;
    transport.active = null;
    transport.results = [];
    transport.observed = {};
    transport.wireAllowance = 0;
    // Where this case's frames begin in the page's log. The log is page-scoped and this lane runs many cases over one
    // connection, so a case reports only the frames that crossed while it was running.
    transport.frameStart = (frameLog()?.frames.length) ?? 0;
    // The cases whose exported bytes the host puts back through an import of its own. The re-import leg carries the
    // payload the host reassembled from the chunk messages it received, so it belongs on the cases whose whole point
    // is that the bytes survive the boundary byte for byte.
    transport.hostImportWanted = caseName === 'transport-unicode'
        || caseName === 'growth-export'
        || /^workload-(sparse|formatted)(30000|60000)-export$/.test(caseName);
    // Always a fresh instance: the point of this leg is that bytes the host reassembled can go back through an
    // import, so it must not be aimed at an instance that is already holding those bytes.
    transport.hostImportInstance = 'e';

    return wireRecord(startNextTransfer());
}

function startNextTransfer() {
    transport.index += 1;

    if (transport.index >= transport.specs.length) {
        transport.active = null;
        return { done: true, case: transport.caseName };
    }

    return startTransfer(transport.specs[transport.index]);
}

export function weTransportChunk(transferId) {
    const active = transport.active;

    if (active === null || active.transferId !== transferId) {
        return wireRecord({ done: true, reason: 'no such transfer' });
    }

    if (active.spec.direction === 'import') {
        if (active.position >= active.plan.length) {
            return wireRecord({ done: true });
        }
        const index = active.plan[active.position];
        const start = index === 0 ? 0 : active.offsets[index - 1];
        const end = active.offsets[index];
        let text = active.source.slice(start, end);
        if (active.spec.corruptAt === active.position) {
            // A substitution rather than an insertion: the byte count still matches the declaration, so the refusal
            // this transfer reaches is the digest check rather than the byte-count check.
            text = text.slice(0, text.length - 1) + 'z';
        }
        active.position += 1;
        // The chunk text is measured with the encoder the host uses when it sends, because that is the encoder that
        // carries these bytes on the host's own leg of the transport. A quote costs six bytes there, not two, so a
        // plan built on the response-encoder cost would under-charge a quote-heavy document. The figure is the exact
        // argument array the host is about to send, so the host's own count of the same message can be checked against
        // it rather than assumed.
        const hostEncoded = transport.browser.hostSerializedBytes([transferId, index, text]);
        transport.observed.chunkHostEncodedMaxBytes = Math.max(transport.observed.chunkHostEncodedMaxBytes ?? 0,
            hostEncoded);
        if (transport.wireAllowance > 0 && hostEncoded > transport.wireAllowance) {
            transport.observed.chunkHostEncodedOverAllowance = (transport.observed.chunkHostEncodedOverAllowance ?? 0) + 1;
        }
        // The record is the shape the accepted protocol models a chunk message as: the transfer identity, the position
        // within the plan, and the whole document's declared byte count and digest alongside the text, so a host that
        // receives chunk nine of forty can see for itself that a message is missing.
        return wireRecord({
            transferId,
            index,
            count: active.plan.length,
            bytes: active.declaredBytes,
            digest: active.declaredDigest,
            text,
        });
    }

    const chunk = active.editor.exportChunk(transferId, active.position);

    if (chunk === null) {
        return wireRecord({ done: true });
    }

    active.position += 1;
    active.collected += chunk.text;

    return wireRecord(chunk);
}

export function weTransportAccept(transferId, index, text) {
    const active = transport.active;

    if (active === null || active.transferId !== transferId) {
        return { ok: false, code: 'transferUnknown' };
    }

    const outcome = active.editor.loadChunk(transferId, index, text);

    if (!outcome.ok) {
        transport.results.push({ step: 'accept', editor: active.spec.editor, index, ok: false, code: outcome.code });
    }

    return wireRecord({
        ok: outcome.ok,
        code: outcome.code,
        detail: outcome.detail,
        phase: outcome.phase,
        receivedBytes: outcome.receivedBytes,
        chunks: outcome.chunks,
    });
}

export function weTransportTerminal(transferId) {
    const active = transport.active;

    if (active === null || active.transferId !== transferId) {
        return { ok: false, code: 'transferUnknown' };
    }

    const editor = active.editor;
    const step = { editor: active.spec.editor };
    // Which leg this terminal belongs to: a host-driven re-import is a transfer the host itself planned and sent.
    step.hostDriven = active.spec.hostDriven === true;
    let answer;

    if (active.spec.direction === 'import') {
        if (active.spec.terminal === 'cancel') {
            answer = editor.loadCancel(transferId, 'verification cancellation');
            step.code = answer.code;
            step.ok = answer.ok;
        } else if (active.spec.terminal === 'release') {
            // Retire the transfer's buffers while the transfer is still in flight, then hand it one more chunk:
            // a retired transfer holds nothing, and the chunk that arrives afterwards is refused on that fact
            // rather than being appended to a document nobody asked for.
            const released = editor.releaseBrowserResources();
            const after = editor.loadChunk(transferId, active.position, 'x');
            step.retainedChunks = released.retainedChunks;
            step.retainedReceipts = released.retainedReceipts;
            step.code = after.code;
            step.ok = after.ok;
            answer = after;
        } else {
            answer = editor.loadCommit(transferId);
            step.code = answer.ok ? 'committed' : answer.code;
            step.ok = answer.ok;
            if (answer.ok) {
                transport.memory.lastCommittedToken = answer.changeToken;
                transport.observed.firstCommitToken = transport.observed.firstCommitToken ?? answer.changeToken;
            }
        }
    } else {
        const ended = editor.exportEnd(transferId);
        step.code = ended.ok ? 'exported' : ended.code;
        step.ok = ended.ok;
        step.recovery = active.spec.recovery === true;
        step.editedSinceLoad = active.editedSinceLoad === true;
        transport.memory.exportedText = active.collected;
        transport.memory.exportedBytes = ended.bytes;
        transport.memory.exportedDigest = ended.digest;
        transport.memory.exportedToken = ended.changeToken;
        // Which instance produced it and whether it was a recovery capture: the host is only allowed to acknowledge
        // persistence for an ordinary export it has itself reassembled and validated, and it needs both facts to say
        // which instance to acknowledge.
        transport.memory.exportedEditor = active.spec.editor;
        transport.memory.exportedRecoveryOnly = active.spec.recovery === true;
        transport.observed.exports = (transport.observed.exports ?? []).concat([{
            editor: active.spec.editor,
            transferId: active.transferId,
            recovery: active.spec.recovery === true,
            editedSinceLoad: active.editedSinceLoad === true,
            ok: ended.ok,
            digest: ended.digest,
            bytes: ended.bytes,
            changeToken: ended.changeToken,
            text: active.collected,
        }]);
        answer = ended;
    }

    transport.results.push(step);
    transport.active = null;

    return wireRecord({
        ok: answer.ok,
        code: answer.code ?? '',
        detail: answer.detail ?? '',
        changeToken: answer.changeToken ?? '',
        bytes: answer.bytes ?? 0,
        digest: answer.digest ?? '',
        retainedChunks: step.retainedChunks ?? -1,
        retainedReceipts: step.retainedReceipts ?? -1,
        // A recovery capture is not ordinary persistence, and the receiving side has to be able to tell the two
        // apart before it decides whether an acknowledgment is admissible at all.
        recovery: step.recovery === true,
        // And whether the captured state had been edited since it was established, which is what separates the
        // contract's initial-loaded-document attestation from an edited state that needs an ordinary export behind
        // its acknowledgment.
        editedSinceLoad: step.editedSinceLoad === true,
    });
}

export function weTransportNextTransfer(caseName) {
    if (caseName !== transport.caseName) {
        return wireRecord({ done: true, reason: 'case changed' });
    }
    return wireRecord(startNextTransfer());
}

// WE-M1.6-A-R1 (F-A07): the host's own re-import. The payload on this leg is not a copy the browser still holds -
// it is the bytes the .NET host reassembled from the chunk messages it actually received, declared with the byte
// count and the digest the host computed for itself. What the harness hands back is only the chunk plan, so the
// payload crossing the boundary is the host's. If any chunk had been dropped, reordered, truncated or corrupted
// in transport, the host's payload would not carry the digest the host computed for it, and this transfer would be
// refused rather than committed.
export function weTransportHostImportBegin(caseName, declaredBytes, declaredDigest) {
    if (caseName !== transport.caseName || transport.hostImportWanted !== true) {
        return wireRecord({ done: true, reason: 'this case has no host re-import leg' });
    }

    const browser = transport.browser;
    const editorKey = transport.hostImportInstance;
    const editor = hostFor(editorKey).editor;
    const allowance = editor.presentationAllowances().maxInteropResponseBytes;
    stampAllowance(allowance);

    // The instance this leg replaces already holds a document, so the replacement names the state in force and
    // declares the discard, exactly as every other replacement in this lane does.
    const begun = editor.loadBegin(editor.changeToken(), declaredBytes, declaredDigest, true);
    if (!begun.ok) {
        recordDescriptor({ ok: false, kind: 'hostImport', editor: editorKey, code: begun.code, allowanceBytes: allowance });
        transport.results.push({ step: 'hostBegin', editor: editorKey, ok: false, code: begun.code });
        return {
            ok: false,
            kind: 'hostImport',
            editor: editorKey,
            transferId: begun.transferId,
            count: 0,
            allowanceBytes: allowance,
            beginCode: begun.code,
        };
    }

    // The split is planned against the same budget the transfer derived, over the bytes the browser intended to
    // send. The host slices its own reassembled string at these offsets, so a payload that had lost or gained bytes
    // in transport would not fill the plan and would be refused by the declared byte count.
    const budget = browser.planChunkBudget(browser.DOCUMENT_CHUNK_ENVELOPE, allowance,
        { transferId: begun.transferId, digest: declaredDigest });
    const offsets = browser.chunkOffsets(transport.memory.exportedText ?? '', budget.textBytes);

    transport.memory.hostDeclaredBytes = declaredBytes;
    transport.memory.hostDeclaredDigest = declaredDigest;
    transport.active = {
        spec: { direction: 'import', editor: editorKey, hostDriven: true },
        editor,
        transferId: begun.transferId,
        offsets,
        plan: offsets.map((_, index) => index),
        position: 0,
        allowance,
        declaredBytes,
        declaredDigest,
    };
    transport.observed.operationIds = (transport.observed.operationIds ?? []).concat([begun.operationId]);
    recordDescriptor({
        ok: true,
        kind: 'hostImport',
        editor: editorKey,
        count: offsets.length,
        allowanceBytes: allowance,
        declaredBytes,
        maxMessageBytes: budget.messageBytes,
        textBytes: budget.textBytes,
    });

    return {
        ok: true,
        kind: 'hostImport',
        editor: editorKey,
        transferId: begun.transferId,
        operationId: begun.operationId,
        count: offsets.length,
        allowanceBytes: allowance,
        offsets,
        maxMessageBytes: budget.messageBytes,
    };
}

function recordDescriptor(descriptor) {
    transport.observed.transferDescriptors = (transport.observed.transferDescriptors ?? []).concat([descriptor]);
}

// WE-M1.6-A-R1 (C02): a persistence acknowledgment is only worth sending once the receiving side has checked the bytes
// it was handed. The host below reassembles the export chunk messages, recomputes the byte count and the digest from
// them, and only then puts those figures through this call - so what the browser is being asked to accept is the
// receiver's own measurement of what actually crossed the transport, not a restatement of the browser's capture. The
// transfer identity names which export the host validated, and therefore which instance is being told its work was
// stored. `corrupt` is the negative control: the same acknowledgment with the receiver's figures deliberately wrong,
// which the browser must refuse and after which the document must still be dirty.
export function weTransportAcknowledge(caseName, transferId, receiverBytes, receiverDigest, corrupt) {
    if (caseName !== transport.caseName) {
        return { ok: false, code: 'caseChanged', dirty: false };
    }

    const exports = transport.observed.exports ?? [];
    let produced = null;
    for (const record of exports) {
        if (record.transferId === transferId) {
            produced = record;
        }
    }
    if (produced === null) {
        return { ok: false, code: 'exportUnknown', dirty: false };
    }

    const host = hostFor(produced.editor);
    const editor = host.editor;
    const token = produced.changeToken;
    const bytes = corrupt === true ? receiverBytes + 1 : receiverBytes;
    const digest = corrupt === true
        ? receiverDigest.slice(0, Math.max(0, receiverDigest.length - 1)) + '0'
        : receiverDigest;

    const dirtyBefore = editor.safety().dirty;
    const accepted = editor.notePersisted(token, bytes, digest);
    editor.syncState();
    const notifications = host.notifications;
    const payload = notifications.length === 0 ? null : notifications[notifications.length - 1];

    return {
        ok: accepted,
        dirtyBefore: dirtyBefore,
        dirty: editor.safety().dirty,
        // The notification the host would have been told about, so the report says what the page saw as well as what
        // this call returned.
        dirtyInPayload: payload?.dirty ?? false,
        persistedToken: editor.safety().persistedToken,
        currentToken: editor.safety().currentToken,
        // Which instance and which state this acknowledgment was aimed at, so the record can be read against the
        // export it belongs to instead of being assumed of one.
        editor: produced.editor,
        recoveryOnly: produced.recovery === true,
        editedSinceLoad: produced.editedSinceLoad === true,
    };
}

// The four representative workloads the ImplementationPlan names for A-4, in the shape that matters for transport:
// a sparse document is one long run, a formatted document carries per-run markup on the wire, and the character
// count is deliberately the same for both so the difference the measurements show is the markup and not the text.
function flowDocument(blocks) {
    return JSON.stringify({
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks }],
    });
}

function paragraph(id, text) {
    return { id, type: 'paragraph', content: [{ text }] };
}

function formattedParagraph(id, text) {
    const runs = [];
    const run = 200;
    for (let start = 0, index = 0; start < text.length; start += run, index += 1) {
        const piece = text.slice(start, start + run);
        runs.push(index % 2 === 0
            ? { text: piece, marks: ['bold'] }
            : { text: piece, marks: [{ type: 'color', value: '#123456' }] });
    }
    return { id, type: 'paragraph', content: runs };
}

function sparseDocument(chars) {
    return flowDocument([paragraph('p1', 'a'.repeat(chars))]);
}

function formattedDocument(chars) {
    const unit = 'lorem ipsum dolor ';
    let text = '';
    while (text.length < chars) {
        text += unit;
    }
    return flowDocument([formattedParagraph('p1', text.slice(0, chars))]);
}

function unicodeDocument() {
    // The characters that cost the transport the most: astral pairs the chunker must not split, and the marks the
    // host's encoder expands to six-byte escapes. They are inside ordinary text so a cut can land between them.
    const heavy = '😀🎉你好é̈"\\<>&𝿧';
    let text = '';
    while (text.length < 12000) {
        text += 'a'.repeat(40) + heavy;
    }
    return flowDocument([paragraph('p1', text.slice(0, 12000))]);
}

function scenarioFor(caseName) {
    if (caseName === 'transport-identity') {
        const first = flowDocument([paragraph('p1', 'the first editor document')]);
        const second = flowDocument([paragraph('p1', 'a completely different document for the second editor')]);
        return [
            importSpec('a', first, null),
            importSpec('b', second, null),
            exportSpec('a', false),
            exportSpec('b', false),
        ];
    }

    if (caseName === 'transport-unicode') {
        // The 4 KiB minimum response allowance, so the chunk boundaries land inside the escaping-heavy text rather
        // than around it.
        return [
            importSpec('c', unicodeDocument(), null),
            exportSpec('c', false),
            importSpec('b', () => transport.memory.exportedText, null),
            exportSpec('b', false),
        ];
    }

    if (caseName === 'transport-refusals') {
        const inForce = flowDocument([paragraph('p1', 'the document that stays in force throughout')]);
        const multi = flowDocument([paragraph('p1', 'b'.repeat(12000))]);
        const cancelled = flowDocument([paragraph('p1', 'a document cancelled mid-transfer')]);
        const committed = flowDocument([paragraph('p1', 'c'.repeat(12000))]);
        const stale = flowDocument([paragraph('p1', 'd'.repeat(12000))]);
        // The authorization a real host supplies when it means to replace a document it knows the person may have
        // unsaved work in: name the state in force, and declare the discard.
        const authorized = { expectedToken: currentToken('c'), discardUnexportedEdits: true };
        return [
            importSpec('c', inForce, null),
            // WE-M1.6-A-R1 (F-A01): a replacement of the document in force that names no document state. The contract
            // makes the expectation mandatory, so omitting it is a refusal of its own rather than an opt-out.
            importSpec('c', multi, null),
            // WE-M1.6-A-R1 (F-A01): the token is current, but the document in force holds work the host has never
            // been told is stored, and the caller did not declare the discard.
            importSpec('c', multi, { expectedToken: currentToken('c') }),
            // Truncated: the host is handed two chunks of a many-chunk transfer and then asked to publish.
            importSpec('c', multi, { plan: [0, 1], ...authorized }),
            // Reordered: chunk two arrives while chunk one is still outstanding.
            importSpec('c', multi, { plan: [0, 2, 1], ...authorized }),
            // Oversized: the declaration alone is past the import gate, so no chunk is ever sent.
            importSpec('c', multi, {
                declaredBytes: () => hostFor('c').editor.presentationAllowances().maxImportBytes + 1,
                ...authorized,
            }),
            // Corrupted in transit: the byte count still matches, so the digest is what refuses it.
            importSpec('c', multi, { corruptAt: 1, ...authorized }),
            // Cancelled before publication.
            importSpec('c', cancelled, { terminal: 'cancel', ...authorized }),
            // A committed replacement, which is what makes the next authorizations meaningful. The discard is declared
            // because the document this load replaces is dirty: nothing in this lane has told the host it was stored.
            importSpec('c', committed, authorized),
            // Stale: authorized against the token that was current when this case's first load committed. The stale
            // check runs ahead of the discard gate, so this names the token that is no longer in force rather than
            // the work at risk.
            importSpec('c', stale, { expectedToken: () => transport.observed.firstCommitToken }),
            // Identical: authorized against the token in force, carrying the document already in force. A no-op is
            // distinguished from a discard the caller failed to declare, so this reports the duplicate rather than
            // a loss that cannot happen.
            importSpec('c', committed, { expectedToken: () => transport.memory.lastCommittedToken }),
        ];
    }

    if (caseName === 'transport-recovery') {
        // An 8 KiB ordinary export bound on this instance, and a document above it that the accepted engine can
        // still serialize. The instance is separate from the refusal instance so the boundary this case proves is the
        // ordinary export limit rather than the response allowance it shares with the other cases.
        const large = flowDocument([paragraph('p1', 'r'.repeat(12000))]);
        return [
            importSpec('d', large, null),
            exportSpec('d', false),
            exportSpec('d', true),
        ];
    }

    if (caseName === 'transport-retirement') {
        const docs = [];
        for (let index = 0; index < 6; index += 1) {
            docs.push(flowDocument([paragraph('p1', 'receipt document ' + index)]));
        }
        // Every load after the first replaces a document that is in force and dirty, so each one names the state
        // it replaces and declares the discard, exactly as the refusal case's authorized replacements do.
        const authorized = { expectedToken: currentToken('c'), discardUnexportedEdits: true };
        return [
            importSpec('c', docs[0], null),
            importSpec('c', docs[1], authorized),
            importSpec('c', docs[2], authorized),
            importSpec('c', docs[3], authorized),
            importSpec('c', docs[4], authorized),
            importSpec('c', docs[5], authorized),
            // Retired mid-transfer: the buffers go away while chunks are still outstanding, and the chunk that
            // arrives afterwards has no transfer to be appended to.
            importSpec('c', flowDocument([paragraph('p1', 'e'.repeat(12000))]),
                { plan: [0, 1], terminal: 'release', ...authorized }),
        ];
    }

    if (caseName === 'growth-load') {
        // WE-M1.6-A-R1 (F-A07): an editing-driven growth case. Instance 'd' carries the 8 KiB ordinary export bound,
        // so a 7,000-character sparse document is deliberately captured just inside it: the ordinary export below
        // succeeds, and the keystrokes the page types afterwards are what cross the boundary.
        return [
            importSpec('d', sparseDocument(7000), null),
            exportSpec('d', false),
        ];
    }

    if (caseName === 'growth-export') {
        // The document in force is now the edited one. The ordinary export refuses atomically — it hands out no
        // chunks and moves no token — and the recovery export hands the same bytes out under the recovery path.
        return [
            exportSpec('d', false),
            exportSpec('d', true),
        ];
    }

    const workload = /^workload-(sparse|formatted)(30000|60000)-(load|export)$/.exec(caseName);

    if (workload !== null) {
        const chars = Number(workload[2]);
        const source = workload[1] === 'sparse' ? sparseDocument(chars) : formattedDocument(chars);
        if (workload[3] === 'load') {
            // The baseline export is what makes the keystroke measurable: the export phase compares its own byte
            // count against the canonical bytes captured here, before the page typed anything.
            return [importSpec('a', source, null), exportSpec('a', false)];
        }
        // The export phase runs after the page has typed into the live root, so the bytes it hands out are the
        // edited document's, and the re-import goes into a second independent instance.
        return [
            exportSpec('a', false),
            importSpec('b', () => transport.memory.exportedText, null),
            exportSpec('b', false),
        ];
    }

    return [];
}

export function weTransportFinish(caseName) {
    const out = { case: caseName };
    const descriptors = transport.observed.transferDescriptors ?? [];
    const exports = transport.observed.exports ?? [];
    const hosts = [...transport.hosts.values()];

    out.results = transport.results;
    out.transfers = descriptors;

    // The browser's own count of the messages it put on the wire, measured with the encoder that produced them. The
    // host reports the same kind of figure for the messages it encodes; together they bound both directions.
    out.wireMessages = transport.observed.wireMessages ?? 0;
    out.wireMaxBytes = transport.observed.wireMaxBytes ?? 0;
    out.wireOverAllowance = transport.observed.wireOverAllowance ?? 0;
    out.wireAllowance = transport.observed.wireAllowance ?? 0;
    out.wireBuckets = transport.observed.wireBuckets ?? {};
    out.chunkHostEncodedMaxBytes = transport.observed.chunkHostEncodedMaxBytes ?? 0;
    out.chunkHostEncodedOverAllowance = transport.observed.chunkHostEncodedOverAllowance ?? 0;

    // WE-M1.6-A-R1 (C04): the complete interop protocol message envelope, counted by the transport itself. `host`
    // is the direction the browser received (the host's chunk arguments), `browser` the direction it sent (its own
    // response records). Each is reported per allowance in force, because a maximum measured at the 64 KiB default
    // says nothing about a transfer that ran at the 4 KiB minimum.
    const log = frameLog();
    out.frameTransport = log === null ? 'absent' : (log.transports.join('+') || 'none');
    out.frameHost = {};
    out.frameBrowser = {};
    if (log !== null) {
        const from = transport.frameStart ?? 0;
        for (const side of ['host', 'browser']) {
            const bucket = side === 'host' ? out.frameHost : out.frameBrowser;
            for (const frame of log.frames.slice(from)) {
                if (frame.side !== (side === 'host' ? 'received' : 'sent')) {
                    continue;
                }
                const allowance = frame.allowance;
                const key = String(allowance);
                const entry = bucket[key] ?? (bucket[key] = { messages: 0, maxBytes: 0, overAllowance: 0 });
                entry.messages += 1;
                if (frame.bytes > entry.maxBytes) {
                    entry.maxBytes = frame.bytes;
                }
                if (allowance > 0 && frame.bytes > allowance) {
                    entry.overAllowance += 1;
                }
            }
        }
    }

    const lastNotification = (host) => {
        const notifications = host.notifications;
        return notifications.length === 0 ? null : notifications[notifications.length - 1];
    };

    if (caseName === 'transport-identity') {
        const a = hostFor('a').editor;
        const b = hostFor('b').editor;
        out.instanceIdsDiffer = a.instanceId() !== b.instanceId();
        out.rootNamesDiffer = a.rootNameOf() !== b.rootNameOf();
        out.tokensDiffer = a.changeToken() !== b.changeToken();
        out.attachedBoth = hostFor('a').attached && hostFor('b').attached;
        out.authorizedBoth = hostFor('a').authorized && hostFor('b').authorized;
        out.exportDigestsDiffer = exports.length >= 2 && exports[0].digest !== exports[1].digest;
        out.firstDocumentInFirstExport = (exports[0]?.text ?? '').includes('first editor document');
        out.secondDocumentInSecondExport = (exports[1]?.text ?? '').includes('completely different document');
        out.independentDocuments = (exports[0]?.text ?? '') !== (exports[1]?.text ?? '');
    }

    if (caseName === 'transport-unicode') {
        const text = exports.length >= 2 ? exports[1].text : '';
        out.chunkCount = descriptors[0]?.count ?? 0;
        out.allowanceBytes = descriptors[0]?.allowanceBytes ?? 0;
        out.maxMessageBytes = descriptors[0]?.maxMessageBytes ?? 0;
        out.reimportOk = out.results.some((result) => result.code === 'committed' && result.ok);
        out.canonicalStableAcrossInstances = exports.length >= 2 && exports[0].digest === exports[1].digest;
        out.unicodeSurvived = text.includes('😀') && text.includes('你好') && text.includes('𝿧') && text.includes('🎉');
        out.escapingSurvived = text.includes('\\\\') || text.includes('<') || text.includes('>');
    }

    if (caseName === 'transport-refusals') {
        const editor = hostFor('c').editor;
        out.codes = out.results.map((result) => result.code ?? '');
        out.documentStillInForce = (exports.length === 0 ? '' : exports[0].text).includes('stays in force')
            || editor.changeToken() === transport.memory.lastCommittedToken;
        out.tokenAfterRefusals = editor.changeToken();
        out.tokenEqualsLastCommit = editor.changeToken() === transport.memory.lastCommittedToken;
    }

    if (caseName === 'transport-recovery') {
        const editor = hostFor('d').editor;
        out.ordinaryRefused = descriptors.some((descriptor) => descriptor.ok === false && descriptor.kind === 'export'
            && descriptor.recovery !== true && descriptor.code === 'aggregateBytesExceeded');
        out.ordinaryLimit = descriptors.find((descriptor) => descriptor.ok === false && descriptor.recovery !== true)
            ?.ordinaryLimit ?? 0;
        out.recoveryOk = descriptors.some((descriptor) => descriptor.ok === true && descriptor.recovery === true);
        out.recoveryOnly = descriptors.find((descriptor) => descriptor.ok === true && descriptor.recovery === true)
            ?.recoveryOnly ?? false;
        out.reimportSupported = descriptors.find((descriptor) => descriptor.ok === true && descriptor.recovery === true)
            ?.reimportSupported ?? false;
        out.recoveryBytes = exports.length >= 1 ? exports[exports.length - 1].bytes : 0;

        // Definitive connection loss with the browser session alive: editing is suspended, the state is retained,
        // and the canonical bytes are recovered inside the browser rather than through the transport that stopped.
        editor.noteHostConnectionState('lost');
        const local = editor.recoverLocal();
        editor.syncState();
        const payload = lastNotification(hostFor('d'));
             out.localRecoveryOk = local.ok;
             out.localRecoveryEqualsExportBytes = local.bytes === transport.memory.exportedBytes;
             out.suspendedWhileLost = payload?.suspended ?? false;
             out.connectionReportedLost = payload?.hostConnection === 'lost';
             out.dirtyStillTrue = payload?.dirty ?? false;

             // WE-M1.6-A-R1 (F-A07): a recovery-only export is not persistence. The host acknowledging the exact token
             // the recovery export handed out is refused, and the dirty state survives that acknowledgment rather than
             // being cleared by bytes that were never stored.
             out.recoveryToken = transport.memory.exportedToken ?? '';
             out.recoveryAcknowledgmentRefused = editor.notePersisted(out.recoveryToken) === false;
             editor.syncState();
             const afterAcknowledgment = lastNotification(hostFor('d'));
             out.dirtyAfterRecoveryAcknowledgment = afterAcknowledgment?.dirty ?? false;

             // WE-M1.6-A-R1 (F-A06): an editing authorization issued while the transport is broken is refused and not
             // recorded, so it cannot take effect retroactively when the connection comes back. Editing resumes only on
             // a confirmed restoration, and resumes to the mode the host authorized while it was genuinely connected.
             out.authorizationWhileLostRefused = editor.setHostAuthorizedEditing(true) === false;
             editor.syncState();
             const stillSuspended = lastNotification(hostFor('d'));
             out.stillSuspendedAfterRefusedAuthorization = stillSuspended?.suspended === true;
             editor.noteHostConnectionState('connected');
             const resumed = lastNotification(hostFor('d'));
                 out.editingResumedOnReconnect = resumed?.suspended === false && editor.hostConnectionState() === 'connected';

                 // WE-M1.6-A-R1 (F-A06): a read-only posture the host authorized while it was genuinely connected is what a
                 // reconnect resumes to, rather than the mode defaulting back to editing.
                 out.readOnlyAuthorizedWhileConnected = editor.setHostAuthorizedEditing(false) === true;
                 editor.noteHostConnectionState('lost');
                 editor.noteHostConnectionState('connected');
                 editor.syncState();
                 const readOnlyPayload = lastNotification(hostFor('d'));
                 out.readOnlySurvivesReconnect = readOnlyPayload?.editing === false;
             }

        if (caseName === 'growth-load') {
            // WE-M1.6-A-R1 (F-A07): the pre-edit half of the growth case. The canonical bytes are deliberately captured
            // inside the 8 KiB ordinary export bound this instance carries, so the boundary the export phase crosses is
            // one the editing caused rather than one the document was loaded past.
            const editor = hostFor('d').editor;
            out.loadedOk = out.results.some((result) => result.code === 'committed' && result.ok);
            out.loadedBytes = descriptors[0]?.declaredBytes ?? 0;
            out.chunkCount = descriptors[0]?.count ?? 0;
            out.allowanceBytes = descriptors[0]?.allowanceBytes ?? 0;
            out.maxMessageBytes = descriptors[0]?.maxMessageBytes ?? 0;
            out.baselineOk = exports.length >= 1 && exports[0].ok === true;
            out.baselineBytes = exports.length >= 1 ? exports[0].bytes : 0;
            out.baselineDigest = exports.length >= 1 ? exports[0].digest : '';
            out.baselineWithinOrdinaryBound = out.baselineBytes > 0 && out.baselineBytes < 8192;
            out.tokenAfterLoad = transport.memory.lastCommittedToken ?? '';
            out.dirtyAfterBaselineExport = editor.safety().dirty;
        }

        if (caseName === 'growth-export') {
            // WE-M1.6-A-R1 (F-A07): the post-edit half. The page typed into the live root since the load phase, so the
            // document in force is now above the ordinary bound the same instance carries.
            const editor = hostFor('d').editor;
            const refusal = descriptors.find((descriptor) => descriptor.ok === false && descriptor.kind === 'export'
                && descriptor.recovery !== true) ?? {};
            out.ordinaryRefused = refusal.code === 'aggregateBytesExceeded';
            out.ordinaryLimit = refusal.ordinaryLimit ?? 0;
            out.ordinaryBytes = refusal.bytes ?? 0;
            out.grewPastOrdinaryBound = out.ordinaryBytes > out.ordinaryLimit;
            // The refusal is atomic: a refused ordinary export plans no messages, so the receiving side was handed
            // nothing at all for it, and the only export this case delivered chunks for is the recovery export.
            out.ordinaryPlannedNoChunks = refusal.count === 0;
            const recovery = descriptors.find((descriptor) => descriptor.ok === true && descriptor.recovery === true) ?? {};
            out.recoveryOk = recovery.ok === true;
            out.recoveryOnly = recovery.recoveryOnly ?? false;
            out.recoveryChunkCount = recovery.count ?? 0;
            out.recoveryBytes = exports.length >= 1 ? exports[exports.length - 1].bytes : 0;
            out.recoveryDigest = exports.length >= 1 ? exports[exports.length - 1].digest : '';
            out.recoveryAboveOrdinaryBound = out.recoveryBytes > out.ordinaryLimit;
            // The bytes the host reassembled from the recovery export's chunk messages went back through an import of
            // the host's own, and browser-local recovery afterwards produces the same bytes without any host connection.
            out.hostReimportOk = out.results.some((result) => result.hostDriven === true && result.ok === true
                && result.code === 'committed');
            editor.noteHostConnectionState('lost');
            const local = editor.recoverLocal();
            editor.syncState();
            const payload = lastNotification(hostFor('d'));
            out.localRecoveryOk = local.ok;
            out.localRecoveryBytes = local.bytes;
            out.localRecoveryDigest = local.digest;
            out.localRecoveryEqualsHostReadback = local.bytes === (transport.memory.hostDeclaredBytes ?? 0)
                && local.digest === (transport.memory.hostDeclaredDigest ?? '');
            out.recoveredWithHostDisconnected = editor.hostConnectionState() === 'lost';
            out.dirtyStillTrue = payload?.dirty ?? false;
            out.suspendedWhileLost = payload?.suspended ?? false;
        }

    if (caseName === 'transport-retirement') {
        const editor = hostFor('c').editor;
        const ids = transport.observed.operationIds ?? [];
        out.retainedReceipts = editor.retainedReceipts().length;
        out.oldestReceiptUnknown = editor.operationReceipt(ids[0]).found === false;
        out.oldestReceiptReason = editor.operationReceipt(ids[0]).reason ?? '';
        out.newestReceiptFound = editor.operationReceipt(ids[ids.length - 2]).found === true;
        out.retirementStep = out.results.find((result) => result.retainedChunks !== undefined) ?? null;
    }

    if (/^workload-(sparse|formatted)(30000|60000)-(load|export)$/.test(caseName)) {
        const a = hostFor('a').editor;
        if (caseName.endsWith('-load')) {
            transport.memory.workloadLoadedBytes = descriptors[0]?.declaredBytes ?? 0;
            transport.memory.workloadChunkCount = descriptors[0]?.count ?? 0;
            transport.memory.workloadToken = transport.memory.lastCommittedToken ?? '';
            transport.memory.workloadBaselineBytes = exports[0]?.bytes ?? 0;
            out.loadedOk = out.results.some((result) => result.code === 'committed' && result.ok);
            out.loadedBytes = transport.memory.workloadLoadedBytes;
            out.chunkCount = transport.memory.workloadChunkCount;
            out.allowanceBytes = descriptors[0]?.allowanceBytes ?? 0;
            out.maxMessageBytes = descriptors[0]?.maxMessageBytes ?? 0;
            out.tokenAfterLoad = transport.memory.workloadToken;
            out.canonicalBytesBeforeEdit = transport.memory.workloadBaselineBytes;
        } else {
            out.exportBytes = exports[0]?.bytes ?? 0;
            out.editReflectedInExport = out.exportBytes === transport.memory.workloadBaselineBytes + 1;
            out.typedCharInExport = (exports[0]?.text ?? '').includes('X');
            out.tokenMovedByEdit = a.changeToken() !== transport.memory.workloadToken;
            out.reimportOk = out.results.some((result) => result.code === 'committed' && result.ok);
            out.canonicalStableAcrossInstances = exports.length >= 2 && exports[0].digest === exports[1].digest;
            // The delivery policy debounces, so the payload is pulled explicitly rather than waited on: this is the
            // contract's "explicit state synchronization", and it is what a host that needs an answer now would call.
            a.syncState();
            const payload = lastNotification(hostFor('a'));
            out.dirtyStillTrue = payload?.dirty ?? false;
            out.unexportedEditsCleared = payload?.unexportedEditsExist === false;
            out.chunkCount = descriptors[0]?.count ?? 0;
            out.allowanceBytes = descriptors[0]?.allowanceBytes ?? 0;
            out.maxMessageBytes = descriptors[0]?.maxMessageBytes ?? 0;
        }
    }

    // WE-M1.6-A-R1 (F-A07): the host's own re-import leg. The byte count and digest below are the figures the .NET
    // host computed for the bytes it reassembled from the chunk messages it received, and the commit is the browser
    // accepting that payload under its own integrity check. A chunk lost or reordered in transport would not survive
    // it, so this is the readback evidence rather than a restatement of the browser's own copy.
    out.hostDeclaredBytes = transport.memory.hostDeclaredBytes ?? 0;
    out.hostDeclaredDigest = transport.memory.hostDeclaredDigest ?? '';
    out.hostReimportOk = out.results.some((result) => result.hostDriven === true && result.ok === true
        && result.code === 'committed');
    out.hostReimportMatchesExport = out.hostReimportOk === true
        && (transport.memory.hostDeclaredBytes ?? 0) === (transport.memory.exportedBytes ?? 0)
        && (transport.memory.hostDeclaredDigest ?? '') === (transport.memory.exportedDigest ?? '');

    out.hosts = hosts.map((host) => ({
        attached: host.attached,
        authorized: host.authorized,
        instanceId: host.editor.instanceId(),
        rootName: host.editor.rootNameOf(),
        notifications: host.notifications.length,
    }));

    return out;
}
