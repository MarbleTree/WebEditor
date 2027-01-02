// WE-M1.4-P.1 (WP1, Q-P04, TD-67) / WE-M1.6-A (WP5): default-production isolation evidence.
//
// Publishes the Blazor host with WebEditorDevTooling left at its default (false) and proves what that publication
// contains and what it does not. The development-only assets are not published, and the development-only routes are
// not served. Both production artifacts are checked byte for byte against their pinned identities, so the isolation
// cannot have been achieved by altering an artifact the repository builds.
//
// WE-M1.6-A (WP5) moved the shared browser layer out of the development-only set: the production adapter and the
// Playground consume the same reviewed browser artifact, so a default production build publishes it without
// WebEditorDevTooling=true. The browser identity below is the one measured from the generated output at this
// checkpoint. The WE-M1.4-P.1 browser artifact (260 723 bytes `3b329933...`) is not carried forward as an unchanged-
// artifact expectation; the layer has since gained the production adapter, transfer and identity modules.
//
// Usage: npm run test:production-isolation
//        npm run test:production-isolation -- --skip-publish   (reuse an existing publication)
import process from 'node:process';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { readdir, readFile } from 'node:fs/promises';

const here = dirname(fileURLToPath(import.meta.url));
const engineRoot = resolve(here, '..');
const repoRoot = resolve(engineRoot, '..', '..');

// The publication goes at the repository root, never inside WebEditor/: a nested publish output is enumerated
// as a second copy of the static web assets and the host build fails with BLAZOR106.
const OUT_DIR = process.env.PRODUCTION_ISOLATION_OUT ?? 'dist-production-isolation';
const HOST_PORT = Number(process.env.PRODUCTION_ISOLATION_PORT ?? 5291);
const HOST_URL = `http://localhost:${HOST_PORT}`;
const HOST_WAIT_MS = Number(process.env.PRODUCTION_ISOLATION_WAIT_MS ?? 300_000);

// The engine artifact identity this gate pins, re-recorded at the WE-M1.5-A-R1 closure revision: the C01-C04 corrections
// to the bounded snapshot history layer change the published engine surface, so the bundle the gate pins necessarily
// changes (421 282 -> 424 678 bytes). WE-M1.5-A-R1's architectural acceptance is still pending review, so this is the
// current engine revision rather than an accepted one; what the gate proves is unchanged - a default publication must
// serve exactly the engine artifact the repository builds, byte for byte, and cannot have bought isolation by altering
// it. The superseded identity was 421 282 bytes `c094e73621b6c5a72a04726805cd91831e51d3c0c7ec4cb9981196d407e107d1`, itself
// superseding 414 649 bytes `a4a2c9549163cda856885a7edfae1efb0057019710a24e7501b5254d6207e9eb`, 389 325 bytes
// `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` and, before that, 389 556 bytes
// `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`.
const ENGINE_BYTES = 424_678;
const ENGINE_SHA256 = 'fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e';

// The shared browser artifact identity, measured from the generated output at WE-M1.6-A-R1. A default production build
// must publish exactly this artifact, and the engine pin above must not move because the browser layer changed. Two
// earlier identities are superseded rather than carried forward as unchanged expectations: the WE-M1.6-A artifact at
// 291 021 bytes `ba4af1da95514b341a34076f9bd0e5c5a5b75509dd7adb53bf1d2cc0cb1cabab`, and the 298 807-byte
// `8e457fc26aff30fb29b42043cd85acd0e0c4e2b2c8c04d83661fe95c86c088b4` measured part-way through this corrective
// checkpoint, before the F-A03 end-of-stream delivery probe was distinguished from a broken delivery. The 298 916-byte
// `90d3b1505b59c3f53e4e9d16d07520d2c790231ff295f896c5f122523a89df8a` measured at the WE-M1.6-A-R1 round-one delivery is
// superseded by the targeted closure, which changed the replacement boundary, the persistence qualification and the
// terminal transfer store in the shared browser layer.
const BROWSER_BYTES = 302_679;
const BROWSER_SHA256 = 'b8ad24997003a161340c7799a8cb006a0c42c4ef4ad3ec09f1396239a41b713c';

// Development-only assets that a default publication must not contain. The browser layer is not in this list: since
// WE-M1.6-A (WP5) it is production-available.
const EXCLUDED_ASSETS = [
    'wwwroot/js/playground/index.mjs',
    'wwwroot/js/engine-interop/verification.mjs',
    // WE-M1.6-A-R1 (C04): the complete-envelope recorder the live transport page loads. It measures the transport;
    // it is not part of any production page.
    'wwwroot/js/engine-interop/wire-recorder.js',
];

// Development-only URLs that a default publication must not serve, and the production URLs it must still serve.
const EXCLUDED_URLS = [
    '/playground',
    '/engine-interop',
    '/js/playground/index.mjs',
    '/js/engine-interop/verification.mjs',
    '/js/engine-interop/wire-recorder.js',
];
// The published app's root page calls the article service, which is not running here, so host liveness is probed
// through a static asset. Both production artifacts are also URLs the default publication must still serve.
const REQUIRED_URLS = [
    ['/js/engine/index.mjs', 200],
    ['/js/browser/index.mjs', 200],
];
const PROBE_URL = '/js/engine/index.mjs';

// WE-M1.6-A (A-5): the development control identities and labels that the Playground markup contributes. None of them
// may appear in HTML a default-publication host serves, nor in any HTML file the publication writes. This is the
// negative half of the isolation claim: excluding the Playground *asset* is not enough if its controls could still be
// rendered into a production page.
const DEV_CONTROL_IDENTITIES = [
    'we-playground-toolbar', 'we-playground-history', 'we-playground-color', 'we-playground-highlight',
    'we-playground-link', 'we-playground-probe', 'we-playground-selection', 'we-playground-open-file',
    'we-playground-sample-select', 'we-playground-stage',
];
const DEV_CONTROL_LABELS = [
    'Toggle developer tools', 'Enable editing', 'Disable editing', 'Inspect canonical JSON', 'Probe a coordinate',
    'Inspect the selection', 'Show diagnostics', 'Show interaction performance', 'Clear interaction performance samples',
    'Show toolbar state', 'Show editing state', 'Show history state', 'Show clipboard state', 'Re-project',
    'Detach playground', 'Open pasted DJSON',
];
const DEV_MARKERS = [...DEV_CONTROL_IDENTITIES, ...DEV_CONTROL_LABELS];

function spawnAndWait(command, args, options) {
    const child = spawn(command, args, options);
    return new Promise((done) => {
        child.once('error', () => done(1));
        child.once('close', (code, signal) => done(code ?? (signal === null ? 1 : 0)));
    });
}

function get(url, timeoutMs = 10_000) {
    return new Promise((done) => {
        const req = request(url);
        req.on('error', () => done({ status: 0, body: Buffer.alloc(0) }));
        req.on('response', (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => done({ status: res.statusCode, body: Buffer.concat(chunks) }));
        });
        req.method = 'GET';
        req.setTimeout(timeoutMs, () => {
            req.destroy();
            done({ status: 0, body: Buffer.alloc(0) });
        });
        req.end();
    });
}

async function waitForHost(url) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < HOST_WAIT_MS) {
        if ((await get(url)).status !== 0) {
            return Math.round((Date.now() - startedAt) / 1000);
        }
        await sleep(1000);
    }
    return null;
}

async function stopHost(pid) {
    if (process.platform === 'win32') {
        // The published app is started through `dotnet`, which keeps the app as a child process; kill the tree.
        await spawnAndWait('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore' });
    } else {
        process.kill(pid, 'SIGTERM');
    }
}

async function sizeAndDigest(path) {
    try {
        const bytes = await stat(path);
        const contents = await (await import('node:fs/promises')).readFile(path);
        return { exists: true, bytes: bytes.size, sha256: createHash('sha256').update(contents).digest('hex') };
    } catch {
        return { exists: false, bytes: 0, sha256: '' };
    }
}

async function main() {
    const skipPublish = process.argv.slice(2).includes('--skip-publish');
    const outDir = resolve(repoRoot, OUT_DIR);

    if (!skipPublish) {
        console.log(`[production-isolation] publishing the host with the default tooling setting: dotnet publish WebEditor/WebEditor.csproj -o ${OUT_DIR}`);
        const published = await spawnAndWait('dotnet', ['publish', 'WebEditor/WebEditor.csproj', '-o', OUT_DIR], {
            cwd: repoRoot,
            stdio: 'inherit',
        });
        if (published !== 0) {
            console.error(`[production-isolation] the default publication failed with exit code ${published}`);
            return 1;
        }
    }

    let failures = 0;

    // 1. Asset exclusion.
    console.log('[production-isolation] checking published assets');
    for (const relative of EXCLUDED_ASSETS) {
        const found = await sizeAndDigest(join(outDir, ...relative.split('/')));
        if (found.exists) {
            console.error(`  FAIL ${relative} is published (${found.bytes} bytes) although it is development-only`);
            failures += 1;
        } else {
            console.log(`  ok   ${relative} is not published`);
        }
    }

    const engine = await sizeAndDigest(join(outDir, 'wwwroot', 'js', 'engine', 'index.mjs'));
    if (!engine.exists) {
        console.error('  FAIL the engine asset is not published; isolation removed the engine artifact');
        failures += 1;
    } else if (engine.bytes !== ENGINE_BYTES || engine.sha256 !== ENGINE_SHA256) {
        console.error(`  FAIL the published engine asset is ${engine.bytes} bytes sha256 ${engine.sha256}, not the pinned ${ENGINE_BYTES} bytes sha256 ${ENGINE_SHA256}`);
        failures += 1;
    } else {
        console.log(`  ok   the engine asset is published unchanged: ${engine.bytes} bytes sha256 ${engine.sha256}`);
    }

    // WE-M1.6-A (WP5): the shared browser artifact must be present in a default publication, byte-identical to the
    // generated output, while no Playground driver is published alongside it.
    const browser = await sizeAndDigest(join(outDir, 'wwwroot', 'js', 'browser', 'index.mjs'));
    if (!browser.exists) {
        console.error('  FAIL the shared browser asset is not published; a default host has no production editing surface');
        failures += 1;
    } else if (browser.bytes !== BROWSER_BYTES || browser.sha256 !== BROWSER_SHA256) {
        console.error(`  FAIL the published browser asset is ${browser.bytes} bytes sha256 ${browser.sha256}, not the pinned ${BROWSER_BYTES} bytes sha256 ${BROWSER_SHA256}`);
        failures += 1;
    } else {
        console.log(`  ok   the shared browser asset is published: ${browser.bytes} bytes sha256 ${browser.sha256}`);
    }

    // 2. Route and URL isolation, served by the published app in Production.
    console.log(`[production-isolation] starting the published app in Production at ${HOST_URL}`);
    const host = spawn('dotnet', [join(outDir, 'WebEditor.dll')], {
        cwd: outDir,
        stdio: 'inherit',
        env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Production', ASPNETCORE_HTTP_PORTS: String(HOST_PORT) },
    });

    try {
        const hostStartSeconds = await waitForHost(`${HOST_URL}${PROBE_URL}`);
        if (hostStartSeconds === null) {
            console.error(`[production-isolation] the published app never answered at ${HOST_URL}${PROBE_URL} within ${Math.round(HOST_WAIT_MS / 1000)} s`);
            return 1;
        }
        console.log(`[production-isolation] the published app is live after ${hostStartSeconds} s`);

        for (const url of EXCLUDED_URLS) {
            const response = await get(`${HOST_URL}${url}`);
            if (response.status === 200) {
                console.error(`  FAIL ${url} is served by the default production publication (HTTP 200)`);
                failures += 1;
            } else {
                console.log(`  ok   ${url} is not served (HTTP ${response.status})`);
            }
        }

        for (const [url, expected] of REQUIRED_URLS) {
            const response = await get(`${HOST_URL}${url}`);
            if (response.status !== expected) {
                console.error(`  FAIL ${url} returned HTTP ${response.status}, expected ${expected}`);
                failures += 1;
            } else {
                console.log(`  ok   ${url} is served (HTTP ${response.status})`);
            }
        }

        // Served-asset identity: the bytes the default publication actually answers with must be the generated
        // artifacts, not a rewritten or truncated copy of them.
        for (const [url, bytes, sha256] of [
            ['/js/engine/index.mjs', ENGINE_BYTES, ENGINE_SHA256],
            ['/js/browser/index.mjs', BROWSER_BYTES, BROWSER_SHA256],
        ]) {
            const response = await get(`${HOST_URL}${url}`);
            const served = createHash('sha256').update(response.body).digest('hex');
            if (response.body.length !== bytes || served !== sha256) {
                console.error(`  FAIL ${url} is served as ${response.body.length} bytes sha256 ${served}, not the generated ${bytes} bytes sha256 ${sha256}`);
                failures += 1;
            } else {
                console.log(`  ok   ${url} is served byte-identical to the generated artifact (${bytes} bytes sha256 ${served})`);
            }
        }

        // A-5: no development control identity or label may appear in any HTML the publication produces. Both the
        // HTML the host serves and the HTML files the publication writes are scanned, and at least one HTML body must
        // have been scanned for the assertion to count.
        console.log('[production-isolation] scanning published HTML for development control identities and labels');
        const htmlBodies = [];
        for (const url of ['/', ...EXCLUDED_URLS]) {
            // The article page waits on the article service, which is deliberately not running here; the host's own
            // resilience policy retries for tens of seconds before it answers. The scan waits for that answer rather
            // than treating the page as unreachable - the bytes it eventually returns are HTML this publication produced.
            const response = await get(`${HOST_URL}${url}`, 120_000);
            if (response.status !== 0 && response.body.length > 0) {
                htmlBodies.push([url, response.body.toString('utf8')]);
            }
        }
        const publishedHtml = [];
        try {
            const wwwroot = join(outDir, 'wwwroot');
            for (const entry of await readdir(wwwroot, { recursive: true })) {
                if (/\.html?$/i.test(entry)) {
                    publishedHtml.push([entry, await readFile(join(wwwroot, entry), 'utf8')]);
                }
            }
        } catch {
            // No wwwroot directory: the served HTML scan still applies.
        }
        for (const [label, body] of [...htmlBodies, ...publishedHtml]) {
            const found = DEV_MARKERS.filter((marker) => body.includes(marker));
            if (found.length > 0) {
                console.error(`  FAIL ${label} contains development control marker(s): ${found.join(', ')}`);
                failures += 1;
            }
        }
        const scanned = htmlBodies.length + publishedHtml.length;
        if (scanned === 0) {
            console.error('  FAIL no HTML was scanned; the development control assertion proves nothing');
            failures += 1;
        } else if (failures === 0) {
            console.log(`  ok   ${scanned} HTML body(ies) contain none of the ${DEV_MARKERS.length} development control identities or labels`);
        }

        if (failures === 0) {
            console.log('[production-isolation] the default production publication serves the pinned engine and shared browser artifacts byte for byte, excludes the Playground, its routes and the verification harness, and carries no development control identity or label');
            return 0;
        }
        console.error(`[production-isolation] ${failures} isolation check(s) failed`);
        return 1;
    } finally {
        await stopHost(host.pid);
    }
}

process.exitCode = await main();
