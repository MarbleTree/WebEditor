import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const BUNDLE_PATH = new URL('../../dist/webeditor-engine.esm.js', import.meta.url);

const HARNESS_HTML = `<!doctype html>
<meta charset="utf-8">
<title>engine harness</title>
<script type="module">
import * as engine from '/editor-engine.mjs';
window.__enginePing = engine.ping();
window.__engineLayerCount = engine.LAYERS.length;
window.__engineImplementedLayers = engine.LAYERS.filter(l => l.status === 'implemented').map(l => l.layer);
window.__engineAccepted = engine.loadDocument('{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null).accepted;
window.__engineRefused = engine.loadDocument('{"schema":"djson","version":2,"layoutMode":"flow","sections":[],"a":1,"a":2}', null).accepted;
window.__engineSnapshot = (() => {
  const loaded = engine.loadDocument('{"schema":"djson","version":2,"layoutMode":"flow","sections":[{"id":"s1","blocks":[]}]}', null);
  const created = engine.createSnapshot(loaded.document, null);
  if (!created.ok) { return { ok: false, stable: false }; }
  const before = created.snapshot.canonicalText().text;
  loaded.document.sections[0].id = 'mutated-after-snapshot';
  const after = created.snapshot.canonicalText().text;
  return { ok: true, stable: before === after };
})();
</script>
`;

async function startHarnessServer(port: number): Promise<() => void> {
    const bundle = await readFile(BUNDLE_PATH);

    const server = createServer((_req, res) => {
        const url = _req.url ?? '/';

        if (url === '/editor-engine.mjs') {
            res.statusCode = 200;
            res.setHeader('content-type', 'application/javascript; charset=utf-8');
            res.end(bundle);
            return;
        }

        if (url === '/harness.html') {
            res.statusCode = 200;
            res.setHeader('content-type', 'text/html; charset=utf-8');
            res.end(HARNESS_HTML);
            return;
        }

        res.statusCode = 404;
        res.end('not found');
    });

    server.listen({ port, host: '127.0.0.1' });

    return () => {
        server.close();
    };
}

test('compiled engine bundle loads as an ES module in a browser', async ({ page }) => {
    const port = 8231;
    const stop = await startHarnessServer(port);

    try {
        await page.goto(`http://127.0.0.1:${port}/harness.html`);

        await page.waitForFunction(
            () => (window as any).__enginePing !== undefined,
            { timeout: 10_000 },
        );

        const ping = await page.evaluate(() => (window as any).__enginePing);
        const layerCount = await page.evaluate(() => (window as any).__engineLayerCount);
        const implemented = await page.evaluate(() => (window as any).__engineImplementedLayers);
        const accepted = await page.evaluate(() => (window as any).__engineAccepted);
        const refused = await page.evaluate(() => (window as any).__engineRefused);
        const snapshot = await page.evaluate(() => (window as any).__engineSnapshot);

        expect(ping).toMatch(/^@marbletree\/webeditor-engine@2\.0\.0\+WE-M1\.3$/);
        expect(layerCount).toBe(10);
        expect(implemented).toEqual(['interop', 'model', 'serialization', 'validation', 'identity', 'selection']);
        expect(accepted).toBe(true);
        expect(refused).toBe(false);
        expect(snapshot.ok).toBe(true);
        expect(snapshot.stable).toBe(true);
    } finally {
        await stop();
    }
});
