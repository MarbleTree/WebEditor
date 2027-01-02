// WE-M1.0 Blazor <-> EditorEngine interop smoke test.
//
// Starts the Blazor host (the same app the .NET tests exercise), waits until it answers,
// runs the Playwright spec in e2e/blazor against it, then stops the host.
//
// WE-M1.4-P.4.2a-R1 (TD-71): the run now owns the host it verifies against. It uses an isolated verification port
// rather than the shared development port, refuses to proceed if anything is already listening there instead of
// borrowing or terminating it, notices a host that died during startup rather than waiting out the whole timeout, and
// shuts down only the process tree it started.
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
import { createServer } from 'node:net';

const here = dirname(fileURLToPath(import.meta.url));
const engineRoot = resolve(here, '..');
const repoRoot = resolve(engineRoot, '..', '..');

// TD-71: the verification host runs on its own port. 5190 is the port `WebEditor/Properties/launchSettings.json`
// hands to a developer's own `dotnet run --profile http`, so a verification run that shared it could silently measure
// against whatever that developer happened to have running. 5198 is reserved here for verification only, and can be
// moved with BLAZOR_HOST_PORT when several runs must coexist. Because that launch profile also *sets* ASPNETCORE_URLS
// for the process it starts, the profile has to be suppressed (`--no-launch-profile`) for this run's own port to take
// effect at all; see the spawn below.
const HOST_PORT = Number(process.env.BLAZOR_HOST_PORT ?? 5198);
const HOST_URL = process.env.BLAZOR_HOST_URL ?? `http://127.0.0.1:${HOST_PORT}`;
const PAGE_URL = `${HOST_URL}/engine-interop`;
// `dotnet run` restores and compiles the whole Blazor host before it starts listening, which on a
// fresh CI container takes well over a minute. The wait is therefore five minutes by default and
// can be overridden with BLAZOR_HOST_WAIT_MS.
const HOST_WAIT_MS = Number(process.env.BLAZOR_HOST_WAIT_MS ?? 300_000);
// TD-71 escape hatch, opt-in and reported: when this workspace cannot rebuild the host because another session's
// development host holds the build output, BLAZOR_HOST_ASSEMBLY names an already-compiled assembly to run instead of
// `dotnet run`. This changes only how the host process is produced - the run still owns the process it starts, still
// binds its own port, still refuses an occupied port, and still proves below that the host serves the assets this run
// published. It does not let the run borrow a host it did not start.
const HOST_ASSEMBLY = process.env.BLAZOR_HOST_ASSEMBLY ?? null;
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

// Returns the number of whole seconds the host took to start answering, or null if it never did.
async function waitForHost(url, child) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < HOST_WAIT_MS) {
        if (await probe(url)) {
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
    // TD-71: own the port or decline. An occupied verification port is reported precisely and left alone.
    if (!await portIsFree('127.0.0.1', HOST_PORT)) {
        console.error('[blazor-interop] port ' + HOST_PORT + ' is already in use; this run will not verify against, or '
            + 'terminate, a host it did not start. Choose another port with BLAZOR_HOST_PORT.');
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
    console.log(`[blazor-interop] starting a host this run owns at ${HOST_URL}: dotnet ${hostArgs.join(' ')}`);
    const host = startHost(
        'dotnet',
        // WE-M1.4-P.1 (WP1, Q-P04): the verification harness and the /engine-interop page are development-only and
        // excluded from a default host build, so the live interop run has to opt in explicitly.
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
        const hostStartSeconds = await waitForHost(PAGE_URL, host.child);
        if (hostStartSeconds === null) {
            const died = host.child.exitCode !== null || host.child.signalCode !== null;
            const bound = [...host.listening];
            console.error(`[blazor-interop] no host this run started answered at ${PAGE_URL}`
                + (died
                    ? `; the host process exited with code ${host.child.exitCode ?? 'null'} / signal ${host.child.signalCode ?? 'none'} during startup - its own output is above`
                    : bound.length === 0
                        ? `; the host never reached the point of listening within ${Math.round(HOST_WAIT_MS / 1000)} s`
                        : `; within ${Math.round(HOST_WAIT_MS / 1000)} s the host reported listening on ${bound.join(', ')}, which is not this run's verification port ${HOST_PORT} - something overrode the requested address`));
            return 1;
        }

        console.log(`[blazor-interop] the host this run started is live after ${hostStartSeconds} s; running Playwright spec against ${PAGE_URL}`);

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

        // WE-M1.6-A (WP5/WP6): the transport lane drives the shared browser artifact, so the served copy must be the
        // bundle this run built. This is blocking: a stale artifact would measure transport envelopes for a module
        // that no longer matches the reviewed source, which is exactly the evidence A-6 depends on.
        const browserPath = 'js/browser/index.mjs';
        const browserAsset = await get(`${HOST_URL}/${browserPath}`);
        if (browserAsset.status !== 200) {
            console.error(`[blazor-interop] the host did not serve /${browserPath} (HTTP ${browserAsset.status}); the compiled app was built without the shared browser artifact`);
            return 1;
        }

        const builtBrowser = await readFile(join(engineRoot, 'dist-browser', 'webeditor-browser.esm.js'), 'utf8');
        const browserServedDigest = createHash('sha256').update(browserAsset.body).digest('hex');
        const browserBuiltDigest = createHash('sha256').update(builtBrowser).digest('hex');
        if (browserServedDigest !== browserBuiltDigest) {
            console.error(`[blazor-interop] the served browser artifact at /${browserPath} (sha256 ${browserServedDigest}) is not the bundle built this run (sha256 ${browserBuiltDigest})`);
            return 1;
        }
        console.log(`[blazor-interop] shared browser artifact served at /${browserPath} (${browserAsset.body.length} chars), sha256 ${browserBuiltDigest} — identical to the bundle built this run`);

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
        // Only the process this run started is ever stopped, and the shutdown is confirmed rather than assumed.
        await stopHost(host.child.pid);
        for (let waited = 0; waited < 30; waited += 1) {
            if (host.child.exitCode !== null || host.child.signalCode !== null) {
                break;
            }
            await sleep(500);
        }
        if (host.child.exitCode === null && host.child.signalCode === null) {
            console.error(`[blazor-interop] the host this run started (pid ${host.child.pid}) is still running after shutdown was requested`);
        } else {
            console.log('[blazor-interop] the host this run started has stopped');
        }
    }
}

const code = await main();
process.exitCode = code;
