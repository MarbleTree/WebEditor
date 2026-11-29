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

const here = dirname(fileURLToPath(import.meta.url));
const engineRoot = resolve(here, '..');
const repoRoot = resolve(engineRoot, '..', '..');

const HOST_URL = process.env.BLAZOR_HOST_URL ?? 'http://localhost:5190';
const PAGE_URL = `${HOST_URL}/engine-interop`;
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

async function waitForHost(url) {
    for (let attempt = 0; attempt < 60; attempt++) {
        if (await probe(url)) {
            return true;
        }
        await sleep(1000);
    }
    return false;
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
    console.log(`[blazor-interop] starting host: dotnet run --profile http (${HOST_URL})`);
    const host = spawn(
        'dotnet',
        ['run', '--project', 'WebEditor/WebEditor.csproj', '--profile', 'http'],
        { cwd: repoRoot, stdio: 'inherit' },
    );

    try {
        if (!await waitForHost(PAGE_URL)) {
            console.error(`[blazor-interop] the Blazor host never answered at ${PAGE_URL}`);
            return 1;
        }

        console.log(`[blazor-interop] host is live; running Playwright spec against ${PAGE_URL}`);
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
