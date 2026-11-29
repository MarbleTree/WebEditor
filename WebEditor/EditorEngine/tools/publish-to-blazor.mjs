// Publishes the compiled engine bundle into the Blazor static-asset root.
// Run as part of `npm run build`; the output is generated and is not committed.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';

const SOURCE = new URL('../dist/webeditor-engine.esm.js', import.meta.url);
const TARGET = new URL('../../wwwroot/js/engine/index.mjs', import.meta.url);

const bundle = await readFile(SOURCE);
await mkdir(new URL('../../wwwroot/js/engine', import.meta.url), { recursive: true });
await writeFile(TARGET, bundle);

const size = (await stat(TARGET)).size;
console.log(`published ${TARGET.pathname} (${size} bytes) from ${SOURCE.pathname}`);
