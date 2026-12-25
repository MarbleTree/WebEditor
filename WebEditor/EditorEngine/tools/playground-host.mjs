// WE-M1.4-P.4.3 (WP-P43-03): the Playground host lifecycle, shared by every tool that drives a live page.
//
// TD-71 established how a verification run must treat the host it measures against, and that set of rules is a property
// of the harness rather than of one script: publish the artifacts this run built, bind a port this run owns, refuse
// an occupied port instead of borrowing or terminating someone else's host, notice a host that died during startup
// rather than waiting out the timeout, prove the page serves the artifacts this run published, and stop only the
// process tree this run started. `run-playground.mjs` (the Playwright suite) and `measure-m1-4-p43-stages.mjs` (the
// stage benchmark) both need exactly that, so the rules live here once and neither tool is free to drift from them.
//
// The caller supplies what it does with the live page; this module supplies the page and takes the host away again.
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

// The artifacts the page needs, in the order they matter: the engine first, then the browser layer and the
// Playground entry the page imports.
const SERVED_ASSETS = [
    'js/engine/index.mjs',
    'js/browser/index.mjs',
    'js/playground/index.mjs',
];

const VITE = join(engineRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const PUBLISH_STEPS = [
    { label: 'vite build (browser layer)', script: VITE, args: ['build', '--config', 'vite.browser.config.ts'] },
    { label: 'vite build (Playground driver)', script: VITE, args: ['build', '--config', 'vite.playground.config.ts'] },
    { label: 'publish into the Blazor static-asset root',
        script: join(engineRoot, 'tools', 'publish-playground-to-blazor.mjs'), args: [] },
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
 * True when nothing is listening on `host:port`. Answering that question is what lets a run decline to share an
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

function spawnAndWait(command, args, options) {
    const child = spawn(command, args, options);
    return new Promise((done) => {
        child.once('error', () => done(1));
        child.once('close', (code, signal) => done(code ?? (signal === null ? 1 : 0)));
    });
}

// Starts the host with its output echoed as it would be with `stdio: 'inherit'`, while retaining the addresses the host
// says it is listening on. A host that bound a different address from this run's port is then named in the failure
// rather than being reported as a timeout (TD-71: "Clear failure when the expected host cannot be established").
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

/**
 * Run `work` against a Playground page this call owns, then take the host away again.
 *
 * @param options.port The port this call binds. It must not be the shared development port; a caller that cannot get
 *     it passes its own environment override so several runs can coexist.
 * @param options.url The address the host is asked to bind.
 * @param options.waitMs How long to wait for the host to answer before declaring the startup a failure.
 * @param options.assembly An already-compiled assembly to run instead of `dotnet run` (TD-71 escape hatch).
 * @param options.label The name used in this call's own output.
 * @param options.work Called with the page URL once the host is live and proven; its return value is this call's.
 * @returns The work's result, or 1 when the host could not be established. The host this call started is always
 *     stopped before returning.
 */
export async function withPlaygroundHost(options, work) {
    const port = options.port;
    const url = options.url;
    const label = options.label ?? 'playground';
    const waitMs = options.waitMs ?? 300_000;

    // TD-71: publish the browser layer and the Playground entry first, so the digests compared below are digests of
    // artifacts this run built rather than of whatever happened to be on disk from an earlier one. The steps are the
    // ones `npm run publish:playground` runs, invoked directly through this process's own node binary so the tool
    // has no dependency on a package manager being on PATH.
    console.log(`[${label}] publishing the browser and Playground artifacts this run will use`);
    for (const step of PUBLISH_STEPS) {
        const stepCode = await spawnAndWait(process.execPath, [step.script, ...step.args], {
            cwd: engineRoot,
            stdio: 'inherit',
        });
        if (stepCode !== 0) {
            console.error(`[${label}] ${step.label} failed with exit code ${stepCode}; nothing is measured against a stale artifact`);
            return 1;
        }
    }

    // TD-71: own the port or decline. An occupied port is reported precisely and left alone.
    if (!await portIsFree('127.0.0.1', port)) {
        console.error(`[${label}] port ${port} is already in use; this run will not measure against, or `
            + 'terminate, a host it did not start. Choose another port with the environment override.');
        return 1;
    }

    // `--no-launch-profile` is what makes the isolated port real: without it, `dotnet run` reads
    // WebEditor/Properties/launchSettings.json, and that profile's applicationUrl is handed to the app as ASPNETCORE_URLS,
    // overriding the value set below and pinning the host back to the shared development port 5190. The profile also
    // sets ASPNETCORE_ENVIRONMENT, which is therefore supplied explicitly, and would try to open a browser.
    const hostArgs = options.assembly ?? null;
    const spawnArgs = hostArgs === null
        ? ['run', '--project', 'WebEditor/WebEditor.csproj', '--property:WebEditorDevTooling=true', '--no-launch-profile']
        : [hostArgs];
    // An assembly launched directly resolves its wwwroot from the working directory, so it is started from the host
    // project's own directory; `dotnet run` is started from the repository root as before.
    const hostCwd = hostArgs === null ? repoRoot : join(repoRoot, 'WebEditor');
    console.log(`[${label}] starting a host this run owns at ${url}: dotnet ${spawnArgs.join(' ')}`);
    const host = startHost(
        'dotnet',
        spawnArgs,
        {
            cwd: hostCwd,
            stdio: 'pipe',
            // The launch profile is suppressed above, so binding through the environment keeps the run on its own port
            // and keeps the ASPNETCORE_ENVIRONMENT value the profile would otherwise have set.
            env: {
                ...process.env,
                ASPNETCORE_URLS: url,
                ASPNETCORE_ENVIRONMENT: 'Development',
            },
        },
    );

    try {
        const started = host.child;
        const startedAt = Date.now();
        let hostStartSeconds = null;
        while (Date.now() - startedAt < waitMs) {
            if ((await get(`${url}/js/engine/index.mjs`)).status !== 0) {
                hostStartSeconds = Math.round((Date.now() - startedAt) / 1000);
                break;
            }
            // TD-71: a host that exited during startup would otherwise be waited out in full, and the failure would name
            // a timeout rather than the build error that already ended the process.
            if (started.exitCode !== null || started.signalCode !== null) {
                break;
            }
            await sleep(1000);
        }
        if (hostStartSeconds === null) {
            const died = started.exitCode !== null || started.signalCode !== null;
            const bound = [...host.listening];
            console.error(`[${label}] no host this run started answered at ${url}`
                + (died
                    ? `; the host process exited with code ${started.exitCode ?? 'null'} / signal ${started.signalCode ?? 'none'} during startup - its own output is above`
                    : bound.length === 0
                        ? `; the host never reached the point of listening within ${Math.round(waitMs / 1000)} s`
                        : `; within ${Math.round(waitMs / 1000)} s the host reported listening on ${bound.join(', ')}, which is not this run's port ${port} - something overrode the requested address`));
            return 1;
        }
        console.log(`[${label}] the host this run started is live after ${hostStartSeconds} s`);

        // The Playground's .razor pages and its two artifacts are development-only, so a host built without the
        // opt-in serves 404 for all three. Checking the served copies against the artifacts this run published
        // turns a stale or missing asset into a precise failure instead of a page with empty placeholders.
        for (const assetPath of SERVED_ASSETS) {
            const served = await get(`${url}/${assetPath}`);
            if (served.status !== 200) {
                console.error(`[${label}] the host did not serve /${assetPath} (HTTP ${served.status}); it was built without the development tooling or without this run's artifact`);
                return 1;
            }
            const onDisk = await readFile(join(repoRoot, 'WebEditor', 'wwwroot', ...assetPath.split('/')));
            const servedDigest = createHash('sha256').update(served.body).digest('hex');
            const diskDigest = createHash('sha256').update(onDisk).digest('hex');
            if (servedDigest !== diskDigest) {
                console.error(`[${label}] the served artifact at /${assetPath} (sha256 ${servedDigest}) is not the artifact on disk (sha256 ${diskDigest})`);
                return 1;
            }
            console.log(`[${label}] /${assetPath} served (${served.body.length} chars), sha256 ${diskDigest} — identical to the artifact on disk`);
        }

        return await work(`${url}/playground`);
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
            console.error(`[${label}] the host this run started (pid ${host.child.pid}) is still running after shutdown was requested`);
        } else {
            console.log(`[${label}] the host this run started has stopped`);
        }
    }
}
