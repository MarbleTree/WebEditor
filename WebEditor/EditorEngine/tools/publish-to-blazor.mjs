// Publishes the compiled engine bundle and the shared browser layer into the Blazor static-asset root.
// Run as part of `npm run build`; the outputs are generated and are not committed.
//
// WE-M1.6-A (WP5): the shared browser layer is production-available, so the ordinary production build publishes it
// alongside the engine bundle. The engine bundle is still published from its own build output and is never rebuilt or
// rewritten here, and the browser layer never bundles a second copy of the engine: browser/src/engine.ts holds only
// `import type` references, which erase at build time.
//
// Sizes and SHA-256 digests are reported per artifact, as the milestone record requires them separately.
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import process from 'node:process';

const ARTIFACTS = [
    ['../dist/webeditor-engine.esm.js', '../../wwwroot/js/engine/index.mjs'],
    ['../dist-browser/webeditor-browser.esm.js', '../../wwwroot/js/browser/index.mjs'],
];

for (const [source, target] of ARTIFACTS) {
    const sourceUrl = new URL(source, import.meta.url);
    const targetUrl = new URL(target, import.meta.url);
    let bundle;
    try {
        bundle = await readFile(sourceUrl);
    } catch {
        // A production build that silently published no browser layer would leave the host without its editing
        // surface, so a missing input is a build failure rather than a skipped artifact.
        console.error(`publish failed: ${sourceUrl.pathname} does not exist; run the build that produces it first`);
        process.exitCode = 1;
        continue;
    }
    await mkdir(new URL('.', targetUrl), { recursive: true });
    await writeFile(targetUrl, bundle);

    const size = (await stat(targetUrl)).size;
    console.log(
        `published ${targetUrl.pathname} (${size} bytes, sha256 ${createHash('sha256').update(bundle).digest('hex')}) `
        + `from ${sourceUrl.pathname}`,
    );
}

