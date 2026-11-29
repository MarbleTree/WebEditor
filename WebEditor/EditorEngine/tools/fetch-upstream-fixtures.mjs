// Reproducible acquisition of the approved DocumentPlatform canonical DJSON fixtures.
// Usage: node tools/fetch-upstream-fixtures.mjs --commit <sha> [--source <existing-checkout>]
// Run from the EditorEngine directory. Files are copied byte-for-byte; fixture content is never rewritten.
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const UPSTREAM_REPO = 'MarbleTree/DocumentPlatform';
const UPSTREAM_URL = 'https://github.com/MarbleTree/DocumentPlatform.git';
const UPSTREAM_BRANCH = 'main';
const UPSTREAM_PATH = 'tests\\fixtures\\djson-v2-m2';

const FIXTURES_DIR = 'fixtures\\upstream\\djson-v2-m2';
const PROVENANCE_FILE = 'fixtures\\upstream\\PROVENANCE.json';
const CLONE_DIR = '..\\..\\..\\_fixture-fetch-tmp';

function sha256(bytes) {
    return createHash('sha256').update(bytes).digest('hex').toUpperCase();
}

const args = process.argv.slice(2);
const options = {};
for (let i = 0; i < args.length; i += 2) {
    options[args[i]] = args[i + 1];
}

const commit = options['--commit'];
if (commit === undefined) {
    console.log('usage: node tools/fetch-upstream-fixtures.mjs --commit <sha> [--source <existing-checkout>]');
    process.exit(1);
}

const source = options['--source'];
let checkout;

if (source === undefined) {
    checkout = CLONE_DIR;
    await rm(CLONE_DIR, { recursive: true, force: true });
    await mkdir(CLONE_DIR, { recursive: true });
    spawnSync('git', ['clone', '--depth', '1', '--branch', UPSTREAM_BRANCH, UPSTREAM_URL, CLONE_DIR], { stdio: 'inherit' });
    const head = spawnSync('git', ['-C', CLONE_DIR, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
    if (head !== commit) {
        console.log(`refusing: cloned HEAD ${head} does not match pinned --commit ${commit}`);
        process.exit(1);
    }
} else {
    checkout = source.replace(/\\+$/, '');
}

const upstreamDir = `${checkout}\\${UPSTREAM_PATH}`;
const names = (await readdir(upstreamDir)).sort();

await mkdir(FIXTURES_DIR, { recursive: true });

const files = [];
for (const name of names) {
    const bytes = await readFile(`${upstreamDir}\\${name}`);
    const target = `${FIXTURES_DIR}\\${name}`;
    await writeFile(target, bytes);
    files.push({ name, bytes: (await stat(target)).size, sha256: sha256(bytes) });
}

const provenance = {
    schema: 'webeditor-fixture-provenance-v1',
    upstream: {
        repo: UPSTREAM_REPO,
        branch: UPSTREAM_BRANCH,
        commit,
        path: UPSTREAM_PATH,
        fileCount: files.length,
    },
    corpus: 'djson-v2-m2',
    spec: 'djson-r0.4',
    profile: 'm1-flow',
    schemaId: 'urn:djson:schema:v2:r0.4:profile:m1-flow',
    fetchedAtUtc: new Date().toISOString(),
    files,
};

await writeFile(PROVENANCE_FILE, `${JSON.stringify(provenance, { indent: 2 })}\n`);
console.log(`acquired ${files.length} files from ${UPSTREAM_REPO}@${commit} (byte-for-byte, no fixture content modified)`);
