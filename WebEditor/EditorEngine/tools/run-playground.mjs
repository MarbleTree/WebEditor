// WE-M1.4-P.1 (WP5): permanent real-browser Playground verification.
//
// Builds the Blazor host with the development tooling enabled (WP1 makes that opt-in), starts it, blocks until the
// served Playground and browser artifacts match the artifacts this run published, runs the Playwright specs in
// e2e/playground against the live page, then stops the host.
//
// WE-M1.4-P.4.2a-R1 (TD-71): the run owns the host it verifies against. It publishes the artifacts first, uses an
// isolated verification port rather than the shared development port, refuses to proceed if anything is already
// listening there instead of borrowing or terminating it, notices a host that died during startup rather than waiting
// out the whole timeout, and shuts down only the process tree it started.
//
// WE-M1.4-P.4.3 (WP-P43-03): the host lifecycle now lives in `tools/playground-host.mjs`, which the stage benchmark
// also uses. The ownership rules are a property of the harness rather than of one script, so they have one owner here
// and this file keeps only what belongs to this suite: the port it reserves, the Playwright invocation, and the
// arguments a caller may pass through to it.
//
// Usage: npm run test:playground
import process from 'node:process';
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withPlaygroundHost } from './playground-host.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const engineRoot = resolve(here, '..');

// TD-71: the verification host runs on its own port. 5190 is the port `WebEditor/Properties/launchSettings.json`
// hands to a developer's own `dotnet run --profile http`, so a verification run that shared it could silently measure
// against whatever that developer happened to have running. 5197 is reserved here for verification only, and can be
// moved with PLAYGROUND_HOST_PORT when several runs must coexist. Because that launch profile also *sets* ASPNETCORE_URLS
// for the process it starts, the profile has to be suppressed (`--no-launch-profile`) for this run's own port to take
// effect at all; the shared host module does that.
const HOST_PORT = Number(process.env.PLAYGROUND_HOST_PORT ?? 5197);
const HOST_URL = process.env.PLAYGROUND_HOST_URL ?? `http://127.0.0.1:${HOST_PORT}`;
const HOST_WAIT_MS = Number(process.env.PLAYGROUND_HOST_WAIT_MS ?? 300_000);

// TD-71 escape hatch, opt-in and reported: when this workspace cannot rebuild the host because another session's
// development host holds the build output, PLAYGROUND_HOST_ASSEMBLY names an already-compiled assembly to run instead
// of `dotnet run`. This changes only how the host process is produced - the run still owns the process it starts, still
// binds its own port, still refuses an occupied port, and still proves the page is serving the artifacts this run
// published. It does not let the run borrow a host it did not start.
const HOST_ASSEMBLY = process.env.PLAYGROUND_HOST_ASSEMBLY ?? null;

const PLAYWRIGHT_CLI = join(engineRoot, 'node_modules', 'playwright', 'cli.js');
const CONFIG = join(engineRoot, 'playwright.playground.config.ts');

/**
 * The Playwright arguments this run passes through. `npm run test:playground` runs the whole suite on the
 * configured default browser; PLAYGROUND_PLAYWRIGHT_ARGS lets a caller narrow that run — `--browser firefox`,
 * or `--grep navigation` for the navigation subset — while still getting the host ownership, the port refusal,
 * the served-artifact proof and the confirmed shutdown the entry point provides. It is a verification-only
 * convenience: it cannot make the run borrow a host, and it is reported so the recorded command is visible.
 */
async function runSpecs(pageUrl) {
    const playwrightArgs = (process.env.PLAYGROUND_PLAYWRIGHT_ARGS ?? '').trim();
    console.log(`[playground] running Playwright specs against ${pageUrl}`
        + (playwrightArgs === '' ? '' : ` with ${playwrightArgs}`));
    const child = spawn(
        process.execPath,
        [PLAYWRIGHT_CLI, 'test', '--config', CONFIG, ...(playwrightArgs === '' ? [] : playwrightArgs.split(/\s+/))],
        {
            cwd: engineRoot,
            stdio: 'inherit',
            env: { ...process.env, PLAYGROUND_URL: pageUrl },
        },
    );
    return await new Promise((done) => {
        child.once('error', () => done(1));
        child.once('close', (code, signal) => done(code ?? (signal === null ? 1 : 0)));
    });
}

process.exitCode = await withPlaygroundHost({
    port: HOST_PORT,
    url: HOST_URL,
    waitMs: HOST_WAIT_MS,
    assembly: HOST_ASSEMBLY,
    label: 'playground',
}, runSpecs);
