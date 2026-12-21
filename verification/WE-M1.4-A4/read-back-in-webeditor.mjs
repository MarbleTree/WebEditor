// WE-M1.4-A4 C01 symmetry harness (verification-only).
//
// Reads the canonical bytes DocumentPlatform's accepted A4 canonical writer produced back through the published
// WebEditor engine, so the interoperability claim holds in both directions.
//
//   node verification/WE-M1.4-A4/read-back-in-webeditor.mjs
import { readFileSync } from 'node:fs';

const HERE = import.meta.url;
const ENGINE = new URL('../../WebEditor/wwwroot/js/engine/index.mjs', HERE);
const engine = await import(ENGINE.href);
const IN = new URL('./documentplatform-a4-reexport.json', HERE);
const text = readFileSync(IN, 'utf8');

const loaded = engine.loadDocument(text, null);
console.log('webeditor read of the DocumentPlatform re-export: accepted=' + loaded.accepted + ' classification=' + loaded.classification);
console.log('diagnostics: ' + JSON.stringify(loaded.diagnostics));

const serialized = engine.serializeDocument(loaded.document, null);
console.log('webeditor re-serialize ok=' + serialized.ok + ' bytes=' + Buffer.byteLength(serialized.text, 'utf8'));
console.log('webeditor re-serialize equals the DocumentPlatform bytes: ' + (serialized.text === text));
console.log('webeditor canonical form: ' + serialized.text);

const made = engine.createSnapshot(loaded.document, null);
const found = engine.findById(made.snapshot, 'p1', null);
const read = made.snapshot.inlineContentOf(found.address);
for (const occurrence of read.occurrences) {
    const marks = occurrence.marks.map((m) => m.type + (m.color === null ? '' : '/' + m.color.kind + ':' + m.color.hex + ':' + m.color.theme + ':' + m.color.tint));
    console.log('run: ' + occurrence.type + '|' + occurrence.text + '|' + marks.join(','));
}