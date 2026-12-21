// WE-M1.4-A4 C01 evidence harness (verification-only: not compiled, not published, not run by any CI lane).
//
// Produces canonical DJSON through an actual WebEditor formatting transaction carrying BOTH the foreground
// colour and the background highlight on one run. It imports the published production engine bundle
// (WebEditor/wwwroot/js/engine/index.mjs) rather than the TypeScript sources, so the bytes written here are
// the bytes the shipped editor writes. No dependency is added: the engine bundle is WebEditor's own artifact.
//
//   node verification/WE-M1.4-A4/export-from-webeditor.mjs
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = import.meta.url;
const ENGINE = new URL('../../WebEditor/wwwroot/js/engine/index.mjs', HERE);
const OUT = fileURLToPath(new URL('./webeditor-a4-export.json', HERE));

const engine = await import(ENGINE.href);

// A plain flow document: one paragraph to format, one untouched neighbour as the metadata control.
const base = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],'
    + '"sections":[{"id":"s1","blocks":['
    + '{"id":"p1","type":"paragraph","content":[{"text":"The quick brown fox"}]},'
    + '{"id":"pZ","type":"paragraph","content":[{"text":"untouched neighbour"}]}'
    + ']}]}';

const loaded = engine.loadDocument(base, null);
if (!loaded.accepted) { throw new Error('base document refused: ' + JSON.stringify(loaded.diagnostics)); }

const made = engine.createSnapshot(loaded.document, null);
if (!made.ok || made.snapshot === null) { throw new Error('base model refused as snapshot: ' + JSON.stringify(made)); }

const snapshot = made.snapshot;
const found = engine.findById(snapshot, 'p1', null);
if (found.status !== 'found' || found.address === null) { throw new Error('p1 must resolve: ' + found.status); }

const selection = {
    anchor: { container: found.address, offset: 0, affinity: 'downstream' },
    focus: { container: found.address, offset: 19, affinity: 'downstream' },
};

// One formatting transaction carrying both marks: the state Amendment A4 authorizes.
const result = engine.applyTransaction(
    snapshot,
    [{
        kind: 'setMarks',
        selection,
        marks: [
            { type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } },
            { type: 'highlight', value: { kind: 'hex', hex: 'ffff00', theme: '', tint: 1 } },
        ],
    }],
    null,
);

if (result.status !== 'applied') { throw new Error('transaction refused: ' + result.status + ' ' + JSON.stringify(result.diagnostics)); }

const canonical = result.snapshot.canonicalText();
if (!canonical.ok) { throw new Error('snapshot must serialize: ' + JSON.stringify(canonical)); }

const text = canonical.text;
const bytes = Buffer.from(text, 'utf8');
writeFileSync(OUT, text, 'utf8');

console.log('engine identity: ' + JSON.stringify(engine.engineId()) + ' ' + JSON.stringify(engine.engineVersion()));
console.log('engine bundle: ' + fileURLToPath(ENGINE));
console.log('transaction: status=' + result.status + ' commandsApplied=' + result.commandsApplied + ' diagnostics=' + JSON.stringify(result.diagnostics));
console.log('export path: ' + OUT);
console.log('export bytes=' + bytes.length + ' characters=' + text.length);
console.log('export sha256: ' + createHash('sha256').update(bytes).digest('hex'));
console.log('export canonical text: ' + text);

const reloaded = engine.loadDocument(text, null);
const reSerialized = engine.serializeDocument(reloaded.document, null);
console.log('engine readback: accepted=' + reloaded.accepted + ' classification=' + reloaded.classification + ' diagnostics=' + JSON.stringify(reloaded.diagnostics) + ' byteStable=' + (reSerialized.ok && reSerialized.text === text));