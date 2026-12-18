// WE-M1.4-P.1 (WP5): permanent real-browser Playground verification.
//
// Builds the Blazor host with the development tooling enabled (WP1 makes that opt-in), starts it, blocks until the
// served Playground and browser artifacts match the artifacts this run published, runs the Playwright specs in
// e2e/playground against the live page, then stops the host.
//
// WE-M1.4-P.4.2a-R1 (TD-71): the run now owns the host it verifies against. It publishes the artifacts first, uses
// an isolated verification port rather than the shared development port, refuses to proceed if anything is already
// listening there instead of borrowing or terminating it, notices a host that died during startup rather than waiting
// out the whole timeout, and shuts down only the process tree it started.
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
import { createServer } from 'node:net';

const here = dirname(fileURLToPath(import.meta.url));
const engineRoot = resolve(here, '..');
const repoRoot = resolve(engineRoot, '..', '..');

// TD-71: the verification host runs on its own port. 5190 is the port `WebEditor/Properties/launchSettings.json`
// hands to a developer's own `dotnet run --profile http`, so a verification run that shared it could silently measure
// against whatever that developer happened to have running. 5197 is reserved here for verification only, and can be
// moved with PLAYGROUND_HOST_PORT when several runs must coexist. Because that launch profile also *sets* ASPNETCORE_URLS
// for the process it starts, the profile has to be suppressed (`--no-launch-profile`) for this run's own port to take
// effect at all; see the spawn below.
const HOST_PORT = Number(process.env.PLAYGROUND_HOST_PORT ?? 5197);
const HOST_URL = process.env.PLAYGROUND_HOST_URL ?? `http://127.0.0.1:${HOST_PORT}`;
const PAGE_URL = `${HOST_URL}/playground`;

// TD-71 escape hatch, opt-in and reported: when this workspace cannot rebuild the host because another session's
// development host holds the build output, PLAYGROUND_HOST_ASSEMBLY names an already-compiled assembly to run instead
// of `dotnet run`. This changes only how the host process is produced - the run still owns the process it starts, still
// binds its own port, still refuses an occupied port, and still proves below that the page is serving the artifacts
// this run published. It does not let the run borrow a host it did not start.
const HOST_ASSEMBLY = process.env.PLAYGROUND_HOST_ASSEMBLY ?? null;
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

/**
 * True when nothing is listening on `host:port`. Answering that question is what lets this run decline to share an
 * occupied port - the safe alternative to terminating someone else's host (TD-71: "Do not terminate unrelated user
 * processes") is to refuse to borrow it.
 */
async function portIsFree(host, port) {
    return await new Promise((done) => {
        const probe = createServer();
        probe.once('error', () => done(false));
        probe.listen({ host, port }, () => {
            probe.close(() => done(true));
        });
    });
}

async function waitForHost(url, child) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < HOST_WAIT_MS) {
        if ((await get(url)).status !== 0) {
            return Math.round((Date.now() - startedAt) / 1000);
        }
        // TD-71: a host that exited during startup would otherwise be waited out in full, and the failure would name
        // a timeout rather than the build error that already ended the process.
        if (child.exitCode !== null || child.signalCode !== null) {
            return null;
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

// Starts the host with its output echoed as it would be with `stdio: 'inherit'`, while retaining the addresses the host
// says it is listening on. A host that bound a different address from this run's verification port is then named in the
// failure rather than being reported as a timeout (TD-71: "Clear failure when the expected host cannot be established").
function startHost(command, args, options) {
    const child = spawn(command, args, options);
    const listening = new Set();
    const onChunk = (chunk) => {
        const text = chunk.toString();
        process.stdout.write(text);
        for (const match of text.matchAll(/Now listening on:\s*(\S+)/gi)) {
            listening.add(match[1]);
        }
    };
    child.stdout.on('data', onChunk);
    child.stderr.on('data', onChunk);
    return { child, listening };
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
    // TD-71: publish the browser layer and the Playground entry first, so the digests compared below are digests of
    // artifacts this run built rather than of whatever happened to be on disk from an earlier one. The three steps are
    // the ones `npm run publish:playground` runs, invoked directly through this process's own node binary so the tool
    // has no dependency on a package manager being on PATH.
    console.log('[playground] publishing the browser and Playground artifacts this run will verify');
    const VITE = join(engineRoot, 'node_modules', 'vite', 'bin', 'vite.js');
    const steps = [
        { label: 'vite build (browser layer)', script: VITE, args: ['build', '--config', 'vite.browser.config.ts'] },
        { label: 'vite build (Playground driver)', script: VITE, args: ['build', '--config', 'vite.playground.config.ts'] },
        { label: 'publish into the Blazor static-asset root',
            script: join(engineRoot, 'tools', 'publish-playground-to-blazor.mjs'), args: [] },
    ];
    for (const step of steps) {
        const stepCode = await spawnAndWait(process.execPath, [step.script, ...step.args], {
            cwd: engineRoot,
            stdio: 'inherit',
        });
        if (stepCode !== 0) {
            console.error(`[playground] ${step.label} failed with exit code ${stepCode}; nothing is verified against a stale artifact`);
            return 1;
        }
    }

    // TD-71: own the port or decline. An occupied verification port is reported precisely and left alone.
    if (!await portIsFree('127.0.0.1', HOST_PORT)) {
        console.error('[playground] port ' + HOST_PORT + ' is already in use; this run will not verify against, or '
            + 'terminate, a host it did not start. Choose another port with PLAYGROUND_HOST_PORT.');
        return 1;
    }

    const hostArgs = HOST_ASSEMBLY === null
        // `--no-launch-profile` is what makes the isolated port real: without it, `dotnet run` reads
        // WebEditor/Properties/launchSettings.json, and that profile's applicationUrl is handed to the app as ASPNETCORE_URLS,
        // overriding the value set below and pinning the host back to the shared development port 5190. The profile also
        // sets ASPNETCORE_ENVIRONMENT, which is therefore supplied explicitly, and would try to open a browser.
        ? ['run', '--project', 'WebEditor/WebEditor.csproj', '--property:WebEditorDevTooling=true', '--no-launch-profile']
        : [HOST_ASSEMBLY];
    // An assembly launched directly resolves its wwwroot from the working directory, so it is started from the host
    // project's own directory; `dotnet run` is started from the repository root as before.
    const hostCwd = HOST_ASSEMBLY === null ? repoRoot : join(repoRoot, 'WebEditor');
    console.log(`[playground] starting a host this run owns at ${HOST_URL}: dotnet ${hostArgs.join(' ')}`);
    const host = startHost(
        'dotnet',
        hostArgs,
        {
            cwd: hostCwd,
            stdio: 'pipe',
            // The launch profile is suppressed above, so binding through the environment keeps the run on its own port
            // and keeps the ASPNETCORE_ENVIRONMENT value the profile would otherwise have set.
            env: {
                ...process.env,
                ASPNETCORE_URLS: HOST_URL,
                ASPNETCORE_ENVIRONMENT: 'Development',
            },
        },
    );

    try {
        const hostStartSeconds = await waitForHost(`${HOST_URL}/js/engine/index.mjs`, host.child);
        if (hostStartSeconds === null) {
            const died = host.child.exitCode !== null || host.child.signalCode !== null;
            const bound = [...host.listening];
            console.error(`[playground] no host this run started answered at ${HOST_URL}`
                + (died
                    ? `; the host process exited with code ${host.child.exitCode ?? 'null'} / signal ${host.child.signalCode ?? 'none'} during startup - its own output is above`
                    : bound.length === 0
                        ? `; the host never reached the point of listening within ${Math.round(HOST_WAIT_MS / 1000)} s`
                        : `; within ${Math.round(HOST_WAIT_MS / 1000)} s the host reported listening on ${bound.join(', ')}, which is not this run's verification port ${HOST_PORT} - something overrode the requested address`));
            return 1;
        }
        console.log(`[playground] the host this run started is live after ${hostStartSeconds} s; running Playwright specs against ${PAGE_URL}`);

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

        // The Playwright arguments this run passes through. `npm run test:playground` runs the whole suite on the
        // configured default browser; PLAYGROUND_PLAYWRIGHT_ARGS lets a caller narrow that run — `--browser firefox`,
        // or `--grep navigation` for the navigation subset — while still getting the host ownership, the port refusal,
        // the served-artifact proof and the confirmed shutdown this entry point provides. It is a verification-only
        // convenience: it cannot make the run borrow a host, and it is reported so the recorded command is visible.
        const playwrightArgs = (process.env.PLAYGROUND_PLAYWRIGHT_ARGS ?? '').trim();
        const code = await spawnAndWait(
            process.execPath,
            [PLAYWRIGHT_CLI, 'test', '--config', CONFIG, ...(playwrightArgs === '' ? [] : playwrightArgs.split(/\s+/))],
            {
                cwd: engineRoot,
                stdio: 'inherit',
                env: { ...process.env, PLAYGROUND_URL: PAGE_URL },
            },
        );

        return code ?? 1;
    } finally {
        // Only the process this run started is ever stopped, and the shutdown is confirmed rather than assumed.
        await stopHost(host.child.pid);
        for (let waited = 0; waited < 30; waited += 1) {
            if (host.child.exitCode !== null || host.child.signalCode !== null) {
                break;
            }
            await sleep(500);
        }
        if (host.child.exitCode === null && host.child.signalCode === null) {
            console.error(`[playground] the host this run started (pid ${host.child.pid}) is still running after shutdown was requested`);
        } else {
            console.log('[playground] the host this run started has stopped');
        }
    }
}

process.exitCode = await main();
