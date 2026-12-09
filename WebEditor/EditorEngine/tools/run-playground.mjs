// WE-M1.4-P.1 (WP5): permanent real-browser Playground verification.
//
// Builds the Blazor host with the development tooling enabled (WP1 makes that opt-in), starts it, blocks until the
// served Playground and browser artifacts match the artifacts this run published, runs the Playwright specs in
// e2e/playground against the live page, then stops the host.
//
// Usage: npm run test:playground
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

const HOST_URL = process.env.PLAYGROUND_HOST_URL ?? 'http://localhost:5190';
const PAGE_URL = `${HOST_URL}/playground`;
const HOST_WAIT_MS = Number(process.env.PLAYGROUND_HOST_WAIT_MS ?? 300_000);
const PLAYWRIGHT_CLI = join(engineRoot, 'node_modules', 'playwright', 'cli.js');
const CONFIG = join(engineRoot, 'playwright.playground.config.ts');

// The artifacts the page needs, in the order they matter: the engine first, then the browser layer and the
// Playground entry the page imports.
const SERVED_ASSETS = [
    'js/engine/index.mjs',
    'js/browser/index.mjs',
    'js/playground/index.mjs',
];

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
    console.log(`[playground] starting host with the development tooling enabled: dotnet run --profile http --property:WebEditorDevTooling=true (${HOST_URL})`);
    const host = spawn(
        'dotnet',
        ['run', '--project', 'WebEditor/WebEditor.csproj', '--profile', 'http', '--property:WebEditorDevTooling=true'],
        { cwd: repoRoot, stdio: 'inherit' },
    );

    try {
        const hostStartSeconds = await waitForHost(`${HOST_URL}/js/engine/index.mjs`);
        if (hostStartSeconds === null) {
            console.error(`[playground] the host never answered at ${HOST_URL} within ${Math.round(HOST_WAIT_MS / 1000)} s; the host build (its own output above) never reached the point of listening`);
            return 1;
        }
        console.log(`[playground] host is live after ${hostStartSeconds} s; running Playwright specs against ${PAGE_URL}`);

        // The Playground's .razor pages and its two artifacts are development-only, so a host built without the
        // opt-in serves 404 for all three. Checking the served copies against the artifacts this run published
        // turns a stale or missing asset into a precise failure instead of a page with empty placeholders.
        for (const assetPath of SERVED_ASSETS) {
            const served = await get(`${HOST_URL}/${assetPath}`);
            if (served.status !== 200) {
                console.error(`[playground] the host did not serve /${assetPath} (HTTP ${served.status}); it was built without the development tooling or without this run's artifact`);
                return 1;
            }
            const onDisk = await readFile(join(repoRoot, 'WebEditor', 'wwwroot', ...assetPath.split('/')));
            const servedDigest = createHash('sha256').update(served.body).digest('hex');
            const diskDigest = createHash('sha256').update(onDisk).digest('hex');
            if (servedDigest !== diskDigest) {
                console.error(`[playground] the served artifact at /${assetPath} (sha256 ${servedDigest}) is not the artifact on disk (sha256 ${diskDigest})`);
                return 1;
            }
            console.log(`[playground] /${assetPath} served (${served.body.length} chars), sha256 ${diskDigest} — identical to the artifact on disk`);
        }

        const code = await spawnAndWait(
            process.execPath,
            [PLAYWRIGHT_CLI, 'test', '--config', CONFIG],
            {
                cwd: engineRoot,
                stdio: 'inherit',
                env: { ...process.env, PLAYGROUND_URL: PAGE_URL },
            },
        );

        return code ?? 1;
    } finally {
        await stopHost(host.pid);
    }
}

process.exitCode = await main();
