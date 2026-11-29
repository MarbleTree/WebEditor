// Verifies the committed upstream corpus against PROVENANCE.json and prints the
// fixture classification table. Exits non-zero on any provenance mismatch.
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const FIXTURES_DIR = new URL('../fixtures/upstream/djson-v2-m2/', import.meta.url);
const PROVENANCE_FILE = new URL('../fixtures/upstream/PROVENANCE.json', import.meta.url);

function sha256(bytes) {
    return createHash('sha256').update(bytes).digest('hex').toUpperCase();
}

const provenance = JSON.parse(await readFile(PROVENANCE_FILE, 'utf8'));
const expected = new Map(provenance.files.map((entry) => [entry.name, entry]));

const localNames = (await readdir(FIXTURES_DIR)).sort();
const problems = [];

for (const entry of provenance.files) {
    if (!localNames.includes(entry.name)) {
        problems.push(`missing: ${entry.name}`);
        continue;
    }
    const actual = sha256(await readFile(new URL(entry.name, FIXTURES_DIR)));
    if (actual !== entry.sha256) {
        problems.push(`hash mismatch: ${entry.name} expected ${entry.sha256} got ${actual}`);
    }
}

for (const name of localNames) {
    if (!expected.has(name)) {
        problems.push(`untracked local fixture: ${name}`);
    }
}

const manifest = JSON.parse(await readFile(new URL('manifest.json', FIXTURES_DIR), 'utf8'));

const byCategory = new Map();
for (const fixture of manifest.fixtures) {
    const key = `${fixture.category}/${fixture.expect.classification}`;
    byCategory.set(key, (byCategory.get(key) ?? 0) + 1);
}

console.log(`upstream: ${provenance.upstream.repo}@${provenance.upstream.commit}`);
console.log(`corpus: ${provenance.corpus} | spec: ${provenance.spec} | profile: ${provenance.profile}`);
console.log(`files recorded: ${provenance.files.length} | files present: ${localNames.length}`);
console.log('');
console.log('fixture disposition (upstream expectations, unchanged):');
for (const key of [...byCategory.keys()].sort()) {
    console.log(`  ${key}: ${byCategory.get(key)}`);
}
console.log('');
console.log(`accept fixtures: ${manifest.fixtures.filter((f) => f.expect.accepted === true).length}`);
console.log(`refuse fixtures: ${manifest.fixtures.filter((f) => f.expect.accepted === false).length}`);
console.log('');

if (problems.length > 0) {
    console.log('PROVENANCE MISMATCH:');
    for (const problem of problems) {
        console.log(`  ${problem}`);
    }
    process.exit(1);
}

console.log('provenance verified: every committed fixture matches its recorded upstream SHA-256');
