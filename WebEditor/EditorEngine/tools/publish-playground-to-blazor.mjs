// WE-M1.4-P.1 (WP1, Q-P05): publishes the browser layer and the Playground driver into the Blazor static-asset
// root as two separate artifacts, alongside the accepted engine asset, which this tool never touches.
//
// Run by `npm run publish:playground`; the outputs are generated and are not committed. Both outputs live under
// development-only roots, so a default host publication excludes them (WP1) - see WebEditor.csproj.
//
// Sizes and SHA-256 digests are reported per artifact, as the milestone record requires them separately.
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';

const ARTIFACTS = [
    ['../dist-browser/webeditor-browser.esm.js', '../../wwwroot/js/browser/index.mjs'],
    ['../dist-playground/webeditor-playground.esm.js', '../../wwwroot/js/playground/index.mjs'],
];

for (const [source, target] of ARTIFACTS) {
    const sourceUrl = new URL(source, import.meta.url);
    const targetUrl = new URL(target, import.meta.url);
    const bundle = await readFile(sourceUrl);
    await mkdir(new URL('.', targetUrl), { recursive: true });
    await writeFile(targetUrl, bundle);

    const size = (await stat(targetUrl)).size;
    console.log(
        `published ${targetUrl.pathname} (${size} bytes, sha256 ${createHash('sha256').update(bundle).digest('hex')}) from ${sourceUrl.pathname}`,
    );
}
