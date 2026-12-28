// WE-M1.4-P.1 (WP1, Q-P04, TD-67): default-production isolation evidence.
//
// Publishes the Blazor host with WebEditorDevTooling left at its default (false) and proves two things about
// that publication: the development-only assets are not published, and the development-only routes are not
// served. The engine asset is checked byte for byte against the pinned engine artifact identity, so the isolation
// cannot have been achieved by altering the engine artifact the repository builds.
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

// Development-only assets that a default publication must not contain.
const EXCLUDED_ASSETS = [
    'wwwroot/js/browser/index.mjs',
    'wwwroot/js/playground/index.mjs',
    'wwwroot/js/engine-interop/verification.mjs',
];

// Development-only URLs that a default publication must not serve, and the production URLs it must still serve.
const EXCLUDED_URLS = [
    '/playground',
    '/engine-interop',
    '/js/browser/index.mjs',
    '/js/playground/index.mjs',
    '/js/engine-interop/verification.mjs',
];
// The published app's root page calls the article service, which is not running here, so host liveness is probed
// through a static asset. The engine asset is also the production URL that must still be served.
const REQUIRED_URLS = [
    ['/js/engine/index.mjs', 200],
];
const PROBE_URL = '/js/engine/index.mjs';

function spawnAndWait(command, args, options) {
    const child = spawn(command, args, options);
    return new Promise((done) => {
        child.once('error', () => done(1));
        child.once('close', (code, signal) => done(code ?? (signal === null ? 1 : 0)));
    });
}

function get(url) {
    return new Promise((done) => {
        const req = request(url);
        req.on('error', () => done({ status: 0, body: Buffer.alloc(0) }));
        req.on('response', (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => done({ status: res.statusCode, body: Buffer.concat(chunks) }));
        });
        req.method = 'GET';
        req.setTimeout(10_000, () => {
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

        if (failures === 0) {
            console.log('[production-isolation] the default production publication excludes the Playground, the browser layer and the verification harness, and preserves the pinned engine asset byte for byte');
            return 0;
        }
        console.error(`[production-isolation] ${failures} isolation check(s) failed`);
        return 1;
    } finally {
        await stopHost(host.pid);
    }
}

process.exitCode = await main();
