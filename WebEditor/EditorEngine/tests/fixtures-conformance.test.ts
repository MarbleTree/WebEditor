// WebEditor-authored conformance runner. It executes the pinned upstream corpus under
// fixtures/upstream/djson-v2-m2/ against the engine and applies the upstream comparison
// rules: acceptance/refusal, classification, required diagnostic codes, fixture-specific
// limits, and canonical round-trip stability for every accepted fixture.
//
// Fixture contents and expected outcomes are read, never written. Provenance is verified
// before any conformance assertion runs, so a drifted corpus fails as provenance rather
// than as a silently different expectation.
import { describe, test, expect } from 'vitest';
import { loadDocument, serializeDocument, validateDocument } from '../src/api';
import { Finding } from '../src/validation/diagnostics';
import { defaultWireLimits, defaultModelLimits, wireLimitsOf, WireLimits, WireLimitOverrides } from '../src/validation/limits';
import { structuralDifference, preservedProbe } from './model-equivalence';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

function fixturesRoot(): string {
    let dir = process.cwd();

    for (let step = 0; step < 8; step += 1) {
        const candidate = join(dir, 'fixtures', 'upstream', 'djson-v2-m2');

        if (existsSync(join(candidate, 'manifest.json'))) {
            return candidate;
        }

        const parent = join(dir, '..');

        if (parent === dir) {
            break;
        }

        dir = parent;
    }

    throw new Error('the pinned upstream corpus could not be located from the test working directory');
}

function sha256Hex(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex').toUpperCase();
}

// Provenance gate: every committed file must match the hash recorded in PROVENANCE.json,
// and no untracked fixture may be present.
function provenanceProblems(root: string): string[] {
    const provenancePath = join(root, '..', 'PROVENANCE.json');
    const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'));
    const recorded = new Map<string, string>();

    for (const entry of provenance.files) {
        recorded.set(entry.name, entry.sha256);
    }

    const problems: string[] = [];
    const present = readdirSync(root).sort();

    for (const entry of provenance.files) {
        if (!present.includes(entry.name)) {
            problems.push('missing: ' + entry.name);
            continue;
        }

        const actual = sha256Hex(new Uint8Array(readFileSync(join(root, entry.name))));

        if (actual !== entry.sha256) {
            problems.push('hash mismatch: ' + entry.name + ' expected ' + entry.sha256 + ' got ' + actual);
        }
    }

    for (const name of present) {
        if (!recorded.has(name)) {
            problems.push('untracked local fixture: ' + name);
        }
    }

    return problems;
}

// A fixture declares only the allowances it cares about. The rest stay omitted, so the engine
// keeps its approved defaults rather than a zero placeholder that the resolver would have to
// reinterpret. A declared allowance is carried through verbatim, so a fixture that declares an
// unusable one is refused as a configuration fault rather than silently re-defaulted.
function wireFor(declared: unknown): WireLimitOverrides {
    const overrides: WireLimitOverrides = {};

    if (typeof declared !== 'object' || declared === null) {
        return overrides;
    }

    const record = declared as Record<string, unknown>;

    if (typeof record.maxEncodedBytes === 'number') {
        overrides.maxEncodedBytes = record.maxEncodedBytes;
    }

    if (typeof record.maxNestingDepth === 'number') {
        overrides.maxNestingDepth = record.maxNestingDepth;
    }

    if (typeof record.maxDiagnostics === 'number') {
        overrides.maxDiagnostics = record.maxDiagnostics;
    }

    return overrides;
}

function sourceIds(source: string): string[] {
    const ids: string[] = [];
    const pattern = /"id"\s*:\s*"([^"]*)"/g;
    let match = pattern.exec(source);

    while (match !== null) {
        if (!ids.includes(match[1])) {
            ids.push(match[1]);
        }

        match = pattern.exec(source);
    }

    return ids;
}

function codeSignature(codes: string[]): string {
    const unique: string[] = [];

    for (const code of codes) {
        if (!unique.includes(code)) {
            unique.push(code);
        }
    }

    return unique.sort().join('|');
}

function codesOf(findings: Finding[]): string[] {
    const codes: string[] = [];

    for (const finding of findings) {
        codes.push(finding.code);
    }

    return codes;
}

interface FixtureRun {
    id: string;
    category: string;
    accepted: boolean;
    classification: string;
    codes: string[];
    findings: number;
    roundTrip: string;
}

function runCorpus(root: string): { runs: FixtureRun[]; failures: string[] } {
    const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
    const runs: FixtureRun[] = [];
    const failures: string[] = [];

    for (const entry of manifest.fixtures) {
        const id = entry.id;
        const expect = entry.expect;
        const overrides = wireFor(expect.limits);
        const wire = wireLimitsOf(overrides);
        const bytes = new Uint8Array(readFileSync(join(root, id + '.json')));
        const result = loadDocument(bytes, { wire: overrides, model: null });
        const codes: string[] = [];

        for (const finding of result.diagnostics) {
            codes.push(finding.code);
        }

        let roundTrip = '-';

        if (expect.accepted === true && result.document === null) {
            failures.push(id + ': accepted fixture exposed no document');
        }

        if (expect.accepted === true && result.document !== null) {
            const loaded = result.document;
            const first = serializeDocument(loaded, { model: defaultModelLimits(), wire });

            if (!first.ok) {
                failures.push(id + ': canonical serialization refused (' + first.diagnostics.map((f) => f.code).join(',') + ')');
                roundTrip = 'write-refused';
            } else {
                const canonicalEnvelope = '{"schema":"djson","version":2,"layoutMode":"flow"';

                if (!first.text.startsWith(canonicalEnvelope)) {
                    failures.push(id + ': canonical output does not start with the canonical v2 envelope');
                }

                const probe = preservedProbe(loaded);

                for (const name of probe.names) {
                    if (!first.text.includes('"' + name + '":')) {
                        failures.push(id + ': preserved member ' + name + ' is missing from the canonical output');
                    }
                }

                for (const lexeme of probe.lexemes) {
                    if (!first.text.includes(lexeme)) {
                        failures.push(id + ': preserved lexeme ' + lexeme + ' is missing from the canonical output');
                    }
                }

                for (const name of probe.nulls) {
                    if (!first.text.includes('"' + name + '":null')) {
                        failures.push(id + ': preserved member ' + name + ' is not written as an explicit null');
                    }
                }

                for (const authored of sourceIds(new TextDecoder().decode(bytes))) {
                    if (!first.text.includes('"' + authored + '"')) {
                        failures.push(id + ': authored content id ' + authored + ' is missing from the canonical output');
                    }
                }

                const reloaded = loadDocument(first.text, { wire: overrides, model: null });

                if (!reloaded.accepted || reloaded.document === null) {
                    failures.push(id + ': canonical output refused on reload (' + reloaded.classification + ' / ' + codesOf(reloaded.diagnostics).join(',') + ')');
                    roundTrip = 'reload-refused';
                } else {
                    const reloadedModel = reloaded.document;
                    const second = serializeDocument(reloadedModel, { model: defaultModelLimits(), wire });
                    const third = serializeDocument(reloadedModel, { model: defaultModelLimits(), wire });

                    if (!second.ok || !third.ok) {
                        failures.push(id + ': canonical serialization of the reloaded model refused');
                        roundTrip = 'second-write-refused';
                    } else if (first.text !== second.text || second.text !== third.text) {
                        failures.push(id + ': canonical output is not byte-stable');
                        roundTrip = 'unstable';
                    } else if (structuralDifference(loaded, reloadedModel, '') !== null) {
                        failures.push(id + ': reloaded model is not equivalent to the loaded model at ' + structuralDifference(loaded, reloadedModel, ''));
                        roundTrip = 'model-drift';
                    } else {
                        roundTrip = 'stable';
                    }

                    if (codeSignature(codesOf(reloaded.diagnostics)) !== codeSignature(expect.codes)) {
                        failures.push(id + ': reload diagnostics ' + codeSignature(codesOf(reloaded.diagnostics)) + ' vs expected ' + codeSignature(expect.codes));
                    }
                }
            }
        }

        if (expect.accepted === true) {
            if (!result.accepted) {
                failures.push(id + ': expected acceptance, got refusal (' + result.classification + ')');
            } else if (result.classification !== expect.classification) {
                failures.push(id + ': classification ' + result.classification + ' vs expected ' + expect.classification);
            } else if (codeSignature(codes) !== codeSignature(expect.codes)) {
                failures.push(id + ': diagnostic codes ' + codeSignature(codes) + ' vs expected ' + codeSignature(expect.codes));
            }

            for (const finding of result.diagnostics) {
                if (finding.severity === 'error') {
                    failures.push(id + ': accepted fixture carries an error finding ' + finding.code);
                    break;
                }
            }
        } else {
            if (result.accepted) {
                failures.push(id + ': expected refusal, got acceptance');
            } else if (result.classification !== expect.classification) {
                failures.push(id + ': classification ' + result.classification + ' vs expected ' + expect.classification);
            } else if (result.document !== null) {
                failures.push(id + ': refused fixture exposed a document');
            }

            if (result.diagnostics.length < 1 || result.diagnostics.length > wire.maxDiagnostics) {
                failures.push(id + ': finding count ' + result.diagnostics.length + ' outside 1..' + wire.maxDiagnostics);
            }

            for (const required of expect.codes) {
                if (!codes.includes(required)) {
                    failures.push(id + ': missing required diagnostic code ' + required);
                }
            }
        }

        runs.push({
            id,
            category: entry.category,
            accepted: result.accepted,
            classification: result.classification,
            codes,
            findings: result.diagnostics.length,
            roundTrip,
        });
    }

    return { runs, failures };
}

describe('upstream fixture provenance', () => {
    test('every committed fixture matches its recorded upstream SHA-256', () => {
        const problems = provenanceProblems(fixturesRoot());
        expect(problems).toEqual([]);
    });
});

describe('upstream fixture conformance', () => {
    test('all 53 upstream fixtures match their expected runtime outcomes', () => {
        const root = fixturesRoot();
        const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
        const outcome = runCorpus(root);

        const table = outcome.runs.map((run) => {
            const codes = run.codes.length === 0 ? '-' : run.codes.join(',');
            return `${run.id} | ${run.accepted ? 'accept' : 'refuse'} | ${run.classification} | ${codes} | ${run.findings} | ${run.roundTrip}`;
        });

        const emit = (line: string) => process.stdout.write(line + '\n');

        emit('fixture conformance table (' + table.length + ' fixtures):');

        for (const line of table) {
            emit('  ' + line);
        }

        emit('failures (' + outcome.failures.length + '):');

        for (const failure of outcome.failures) {
            emit('  ' + failure);
        }
        expect(outcome.runs.length).toBe(53);
        expect(outcome.runs.filter((run) => run.category === 'accept').length).toBe(19);
        expect(outcome.runs.filter((run) => run.category === 'refuse').length).toBe(34);
        expect(outcome.failures).toEqual([]);
    });

    test('every accepted fixture round-trips deterministically', () => {
        const outcome = runCorpus(fixturesRoot());
        const accepted = outcome.runs.filter((run) => run.category === 'accept');
        expect(accepted.filter((run) => run.roundTrip === 'stable').length).toBe(accepted.length);
    });

    test('validateDocument agrees with loadDocument for every accepted fixture', () => {
        const root = fixturesRoot();
        const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
        let mismatches = 0;

        for (const entry of manifest.fixtures) {
            if (entry.expect.accepted !== true) {
                continue;
            }

            const bytes = new Uint8Array(readFileSync(join(root, entry.id + '.json')));
            const result = loadDocument(bytes, null);

            if (!result.accepted || result.document === null) {
                mismatches += 1;
                continue;
            }

            const check = validateDocument(result.document, null);

            if (!check.valid || check.truncated) {
                mismatches += 1;
            }
        }

        expect(mismatches).toBe(0);
    });

    test('a canonical v2 envelope is the only shape the validator and writer accept', () => {
        const root = fixturesRoot();
        const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
        let accepted = 0;

        for (const entry of manifest.fixtures) {
            if (entry.expect.accepted !== true) {
                continue;
            }

            const bytes = new Uint8Array(readFileSync(join(root, entry.id + '.json')));
            const result = loadDocument(bytes, null);

            if (!result.accepted || result.document === null) {
                continue;
            }

            accepted += 1;
            const model = result.document as unknown as Record<string, unknown>;

            expect(model.schema).toBe('djson');
            expect(model.version).toBe(2);
            expect(model.layout).toBe('flow');
        }

        expect(accepted).toBe(19);
    });
});
