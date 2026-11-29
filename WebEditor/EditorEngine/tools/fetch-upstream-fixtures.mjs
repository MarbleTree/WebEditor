// Reproducible acquisition of the approved DocumentPlatform canonical DJSON fixtures.
// Usage: node tools/fetch-upstream-fixtures.mjs --commit <sha>
// Run from the EditorEngine directory. Files are copied byte-for-byte; fixture content is never rewritten.
//
// Upstream bytes are read from git blobs (`git cat-file`), never from a working copy, so the recorded
// SHA-256 values are identical on Windows and Linux regardless of checkout line-ending settings.
import { spawnSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

const UPSTREAM_REPO = 'MarbleTree/DocumentPlatform';
const UPSTREAM_URL = 'https://github.com/MarbleTree/DocumentPlatform.git';
const UPSTREAM_BRANCH = 'main';
const UPSTREAM_PATH = 'tests/fixtures/djson-v2-m2';

const FIXTURES_DIR = join('fixtures', 'upstream', 'djson-v2-m2');
const PROVENANCE_FILE = join('fixtures', 'upstream', 'PROVENANCE.json');

function sha256(bytes) {
    return createHash('sha256').update(bytes).digest('hex').toUpperCase();
}

const args = process.argv.slice(2);
const options = {};
for (let i = 0; i + 1 < args.length; i += 2) {
    options[args[i]] = args[i + 1];
}

const commit = options['--commit'];
if (commit === undefined) {
    console.log('usage: node tools/fetch-upstream-fixtures.mjs --commit <sha>');
    process.exit(1);
}

function git(args, encoding) {
    const run = spawnSync('git', args, encoding === undefined ? undefined : { encoding, maxBuffer: 1 << 28 });
    if (run.status !== 0) {
        const message = (encoding === undefined ? run.stderr?.toString('utf8') : run.stderr) ?? '';
        throw new Error(`git ${args.join(' ')} failed: ${message || run.status}`);
    }
    return run.stdout;
}

const cloneDir = join(tmpdir(), 'webeditor-fixture-fetch');
await rm(cloneDir, { recursive: true, force: true });
git(['clone', '--depth', '1', '--branch', UPSTREAM_BRANCH, UPSTREAM_URL, cloneDir]);

const head = git(['-C', cloneDir, 'rev-parse', 'HEAD'], 'utf8').trim();
if (head !== commit) {
    // The pinned commit is not the current default-branch head: fetch it explicitly and refuse on mismatch.
    git(['-C', cloneDir, 'fetch', '--depth', '1', 'origin', commit]);
    const fetched = git(['-C', cloneDir, 'rev-parse', commit], 'utf8').trim();
    if (fetched !== commit) {
        console.log(`refusing: pinned commit ${commit} is not retrievable (got ${fetched})`);
        process.exit(1);
    }
}

const names = git(['-C', cloneDir, 'ls-tree', '--name-only', `${commit}:${UPSTREAM_PATH}`], 'utf8')
    .split(/\r?\n/)
    .filter((name) => name.length > 0)
    .sort();

await mkdir(FIXTURES_DIR, { recursive: true });

const files = [];
for (const name of names) {
    const bytes = git(['-C', cloneDir, 'cat-file', 'blob', `${commit}:${UPSTREAM_PATH}/${name}`]);
    const target = join(FIXTURES_DIR, name);
    await writeFile(target, bytes);
    files.push({ name, bytes: bytes.length, sha256: sha256(bytes) });
}

const provenance = {
    schema: 'webeditor-fixture-provenance-v1',
    upstream: { repo: UPSTREAM_REPO, branch: UPSTREAM_BRANCH, commit, path: UPSTREAM_PATH, fileCount: files.length },
    corpus: 'djson-v2-m2',
    spec: 'djson-r0.4',
    profile: 'm1-flow',
    schemaId: 'urn:djson:schema:v2:r0.4:profile:m1-flow',
    fetchedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    note: 'Bytes and sha256 come from upstream git blobs, so they are platform-independent; fixture content is never rewritten.',
    files,
};

await writeFile(PROVENANCE_FILE, `${JSON.stringify(provenance, { indent: 2 })}\n`);
console.log(`acquired ${files.length} files from ${UPSTREAM_REPO}@${commit} (byte-for-byte, no fixture content modified)`);
