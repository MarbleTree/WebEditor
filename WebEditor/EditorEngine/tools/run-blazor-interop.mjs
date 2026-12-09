// WE-M1.0 Blazor <-> EditorEngine interop smoke test.
//
// Starts the Blazor host (the same app the .NET tests exercise), waits until it answers,
// runs the Playwright spec in e2e/blazor against it, then stops the host.
//
// Usage: npm run test:blazor
import process from 'node:process';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const engineRoot = resolve(here, '..');
const repoRoot = resolve(engineRoot, '..', '..');

const HOST_URL = process.env.BLAZOR_HOST_URL ?? 'http://localhost:5190';
const PAGE_URL = `${HOST_URL}/engine-interop`;
// `dotnet run` restores and compiles the whole Blazor host before it starts listening, which on a
// fresh CI container takes well over a minute. The wait is therefore five minutes by default and
// can be overridden with BLAZOR_HOST_WAIT_MS.
const HOST_WAIT_MS = Number(process.env.BLAZOR_HOST_WAIT_MS ?? 300_000);
const PLAYWRIGHT_CLI = join(engineRoot, 'node_modules', 'playwright', 'cli.js');
const CONFIG = join(engineRoot, 'playwright.blazor.config.ts');

function probe(url) {
    return new Promise((resolvePromise) => {
        const req = request(url);
        req.on('error', () => resolvePromise(false));
        req.on('response', (res) => {
            res.destroy();
            resolvePromise(res.statusCode === 200);
        });
        req.method = 'GET';
        req.setTimeout(2000, () => {
            req.destroy();
            resolvePromise(false);
        });
        req.end();
    });
}

// Fetches a whole response so the published engine asset can be checked before any browser work.
function get(url) {
    return new Promise((done) => {
        const req = request(url);
        req.on('error', () => done({ status: 0, body: '' }));
        req.on('response', (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk.toString()));
            res.on('end', () => done({ status: res.statusCode, body: chunks.join('') }));
        });
        req.method = 'GET';
        req.setTimeout(10_000, () => {
            req.destroy();
            done({ status: 0, body: '' });
        });
        req.end();
    });
}

// Returns the number of whole seconds the host took to start answering, or null if it never did.
async function waitForHost(url) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < HOST_WAIT_MS) {
        if (await probe(url)) {
            return Math.round((Date.now() - startedAt) / 1000);
        }
        await sleep(1000);
    }
    return null;
}

function spawnAndWait(command, args, options) {
    const child = spawn(command, args, options);
    return new Promise((done) => {
        child.once('error', () => done(1));
        child.once('close', (code, signal) => done(code ?? (signal === null ? 1 : 0)));
    });
}

async function stopHost(pid) {
    if (process.platform === 'win32') {
        // dotnet run keeps the compiled app as a child process; kill the whole tree.
        await spawnAndWait('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore' });
    } else {
        process.kill(pid, 'SIGTERM');
    }
}

async function main() {
    console.log(`[blazor-interop] starting host: dotnet run --profile http with WebEditorDevTooling=true (${HOST_URL})`);
    const host = spawn(
        'dotnet',
        // WE-M1.4-P.1 (WP1, Q-P04): the verification harness and the /engine-interop page are development-only and
        // excluded from a default host build, so the live interop run has to opt in explicitly.
        ['run', '--project', 'WebEditor/WebEditor.csproj', '--profile', 'http', '--property:WebEditorDevTooling=true'],
        { cwd: repoRoot, stdio: 'inherit' },
    );

    try {
        const hostStartSeconds = await waitForHost(PAGE_URL);
        if (hostStartSeconds === null) {
            console.error(`[blazor-interop] the Blazor host never answered at ${PAGE_URL} within ${Math.round(HOST_WAIT_MS / 1000)} s; the host build (its own output above) never reached the point of listening`);
            return 1;
        }

        console.log(`[blazor-interop] host is live after ${hostStartSeconds} s; running Playwright spec against ${PAGE_URL}`);

        // The Blazor static asset root is compiled into the .NET app, so the published bundle must already
        // be on disk when `dotnet run` compiles it. Checking before any browser work turns a missing or
        // stale asset into a precise failure instead of an empty ping placeholder and a browser timeout.
        const assetPath = 'js/engine/index.mjs';
        const asset = await get(`${HOST_URL}/${assetPath}`);
        if (asset.status !== 200) {
            console.error(`[blazor-interop] the host did not serve /${assetPath} (HTTP ${asset.status}); the compiled app was built without the published engine asset`);
            return 1;
        }
        if (!asset.body.includes('@marbletree/webeditor-engine')) {
            console.error(`[blazor-interop] the served engine asset (${asset.body.length} chars) carries no engine namespace; it is a stale bundle`);
            return 1;
        }

        // WE-M1.1-R1 (M11-F08) strengthening, deliberately non-blocking: the served bundle is compared,
        // byte for byte, with the bundle this run built. A mismatch is reported but does not fail the run,
        // because the browser spec below asserts the engine marker in the page that actually loaded it.
        const builtBundle = await readFile(join(engineRoot, 'dist', 'webeditor-engine.esm.js'), 'utf8');
        const servedDigest = createHash('sha256').update(asset.body).digest('hex');
        const builtDigest = createHash('sha256').update(builtBundle).digest('hex');
        if (servedDigest === builtDigest) {
            console.log(`[blazor-interop] engine asset served at /${assetPath} (${asset.body.length} chars), sha256 ${builtDigest} — identical to the bundle built this run`);
        } else {
            console.warn(`[blazor-interop] non-blocking: served asset at /${assetPath} (${asset.body.length} chars, sha256 ${servedDigest}) is not the bundle built this run (sha256 ${builtDigest})`);
        }

        // WE-M1.4.6 (WP4, AD-I03): the transaction cases run against the published verification harness, which
        // is a host asset in its own right. A missing or stale copy would verify something other than what this
        // run shipped, so this check is blocking.
        const harnessPath = 'js/engine-interop/verification.mjs';
        const harness = await get(`${HOST_URL}/${harnessPath}`);
        if (harness.status !== 200) {
            console.error(`[blazor-interop] the host did not serve /${harnessPath} (HTTP ${harness.status}); the compiled app was built without the verification harness`);
            return 1;
        }

        const harnessOnDisk = await readFile(join(repoRoot, 'WebEditor', 'wwwroot', 'js', 'engine-interop', 'verification.mjs'), 'utf8');
        const harnessServedDigest = createHash('sha256').update(harness.body).digest('hex');
        const harnessDiskDigest = createHash('sha256').update(harnessOnDisk).digest('hex');
        if (harnessServedDigest !== harnessDiskDigest) {
            console.error(`[blazor-interop] the served harness at /${harnessPath} (sha256 ${harnessServedDigest}) is not the harness on disk (sha256 ${harnessDiskDigest})`);
            return 1;
        }
        console.log(`[blazor-interop] verification harness served at /${harnessPath} (${harness.body.length} chars), sha256 ${harnessDiskDigest} — identical to the asset on disk`);

        const code = await spawnAndWait(
            process.execPath,
            [PLAYWRIGHT_CLI, 'test', '--config', CONFIG],
            {
                cwd: engineRoot,
                stdio: 'inherit',
                env: { ...process.env, BLAZOR_INTEROP_URL: HOST_URL },
            },
        );

        return code ?? 1;
    } finally {
        await stopHost(host.pid);
    }
}

const code = await main();
process.exitCode = code;
