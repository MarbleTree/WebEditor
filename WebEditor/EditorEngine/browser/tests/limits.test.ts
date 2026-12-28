// WE-M1.4-P.1-R1 (F01, F06.1): ownership and ceilings of the presentation allowances, and the measurement of
// an interop response.
//
// F01 asks for four things, and each is asserted here rather than assumed: the reviewed defaults cannot be edited
// in place; every effective record is owned and frozen; a caller override may narrow a gate but cannot widen one
// past an approved ceiling; and the record the session resolves is the record every layer enforces.
//
// F06.1 asks that a response budget be measured against the serialized encoding rather than a character count,
// which is what `serializedBytes` and `capText` provide.

// @vitest-environment jsdom
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import { EditorSession, EngineModule } from '../src/index';
import { FlowRenderer } from '../src/renderer';
import { DiagnosticsCollector } from '../src/diagnostics';
import {
    DEFAULT_ALLOWANCES,
    PRESENTATION_ALLOWANCE_KEYS,
    PRESENTATION_CEILINGS,
    MIN_INTEROP_RESPONSE_BYTES,
    allowancesOf,
    utf8Length,
    serializedBytes,
    capText,
} from '../src/limits';

// The capability surface P.2c's engine proof requires (plan §11 PR-01, R1-05): only the entry points the browser
// layer actually calls are claimed. P.3 extends the proof with the transaction, mapping, selection-content and
// identity entry points its editing layer calls, so an engine missing any of them is still refused by name.
const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

const ALL_KEYS = [
    'maxImportBytes',
    'maxProjectedNodes',
    'maxProjectedTextCodeUnits',
    'maxLabelChars',
    'maxInspectorChars',
    'maxDiagnosticRecords',
    'maxDiagnosticPayloadChars',
    'maxInteropResponseBytes',
    // P.2a Q-P2-06 adds these two gates. The inherited expectation above is updated because the allowance inventory
    // test asserts the complete key list by equality: a new key has to appear, which is exactly how a forgotten key
    // would be caught.
    'maxBridgeIndexEntries',
    'maxConversionSteps',
    // P.4.2a WP9 adds these five gates. As with the P.2a pair above, the inventory test asserts the complete key list
    // by equality, so a navigation gate that was declared but never registered would fail here rather than silently
    // leaving the navigation unbounded. They are listed here because they are part of the reviewed policy, not because
    // an existing assertion was weakened: no inherited figure changed.
    'maxNavigationGeometryQueries',
    'maxNavigationCandidates',
    'maxNavigationTextChars',
    'maxNavigationTraversal',
    // WE-M1.4-P.4.2a-R1 (F-P42a-04) adds this gate. Visual-line grouping was previously work that no allowance covered
    // at all, so it is a new bounded dimension rather than a changed figure: it has a documented purpose, a default of
    // twice the traversal default and a ceiling of twice the traversal ceiling, and it is exercised at and beyond its
    // limit in the navigation suite. As with every key above, the inventory test asserts the complete list by equality,
    // which is how a declared-but-unregistered gate would be caught.
    'maxNavigationLineGroupComparisons',
    'maxNavigationScrollQueries',
    // WE-M1.4-P.4.2b WP5 adds this gate. It bounds a new resource class - the temporary composing text one composition
    // session retains - and bounds nothing that was already bounded, so no inherited figure changes. As with every key
    // above, the inventory test asserts the complete list by equality, which is how a declared-but-unregistered gate
    // would be caught here rather than leaving composition unbounded.
    'maxCompositionTextUnits',
    // WE-M1.4-P.4.3 §6 adds this gate. It bounds a new retained resource class - the stage samples the performance
    // inspector keeps for the interactions this session has dispatched - and bounds nothing that was already bounded. As
    // with every key above, the inventory test asserts the complete list by equality, which is how a declared-but-unregistered
    // gate would be caught here rather than leaving the inspector's retention unbounded.
    'maxPerformanceSamples',
];

describe('allowance record ownership (R1 F01)', () => {
    test('the reviewed defaults are frozen and complete', () => {
        expect(Object.isFrozen(DEFAULT_ALLOWANCES)).toBe(true);
        expect(Object.keys(DEFAULT_ALLOWANCES).sort()).toEqual([...ALL_KEYS].sort());
        expect(PRESENTATION_ALLOWANCE_KEYS).toEqual(ALL_KEYS);
        expect(Object.isFrozen(PRESENTATION_ALLOWANCE_KEYS)).toBe(true);
    });

    test('writing through the defaults record faults instead of editing policy', () => {
        const before = DEFAULT_ALLOWANCES.maxImportBytes;
        // The module is strict-mode code, so an assignment to a frozen record is a fault, not a silent no-op.
        expect(() => {
            (DEFAULT_ALLOWANCES as unknown as Record<string, number>).maxImportBytes = before + 1;
        }).toThrow(TypeError);
        expect(DEFAULT_ALLOWANCES.maxImportBytes).toBe(before);

        expect(() => {
            delete (DEFAULT_ALLOWANCES as unknown as Record<string, number>).maxImportBytes;
        }).toThrow(TypeError);
        expect(DEFAULT_ALLOWANCES.maxImportBytes).toBe(before);
    });

    test('the ceilings are frozen and never below the defaults', () => {
        expect(Object.isFrozen(PRESENTATION_CEILINGS)).toBe(true);
        for (const key of PRESENTATION_ALLOWANCE_KEYS) {
            expect(PRESENTATION_CEILINGS[key]).toBeGreaterThanOrEqual(DEFAULT_ALLOWANCES[key]);
        }
    });

    test('a resolved record is a fresh frozen object owned by the caller', () => {
        const first = allowancesOf(null);
        const second = allowancesOf(null);
        expect(first.allowances).not.toBe(DEFAULT_ALLOWANCES);
        expect(first.allowances).not.toBe(second.allowances);
        expect(Object.isFrozen(first.allowances)).toBe(true);
        expect(first.faults).toEqual([]);
        expect(first.allowances).toEqual(DEFAULT_ALLOWANCES);

        expect(() => {
            (first.allowances as unknown as Record<string, number>).maxProjectedNodes = 1;
        }).toThrow(TypeError);
        expect(first.allowances.maxProjectedNodes).toBe(DEFAULT_ALLOWANCES.maxProjectedNodes);
    });

    test('mutating the caller override after resolution cannot change the effective record', () => {
        const override: Partial<Record<keyof typeof DEFAULT_ALLOWANCES, number>> = { maxProjectedNodes: 40 };
        const resolved = allowancesOf(override);
        expect(resolved.allowances.maxProjectedNodes).toBe(40);

        // The caller keeps its own object and edits it; the effective record was copied at resolution.
        override.maxProjectedNodes = 999_999;
        (override as Record<string, number>).maxImportBytes = 123_456_789;
        expect(resolved.allowances.maxProjectedNodes).toBe(40);
        expect(resolved.allowances.maxImportBytes).toBe(DEFAULT_ALLOWANCES.maxImportBytes);
        expect(Object.isFrozen(resolved.allowances)).toBe(true);
    });

    test('resolution is idempotent, which is how one record is shared by every layer', () => {
        const narrowed = allowancesOf({ maxProjectedNodes: 12, maxDiagnosticRecords: 3 });
        expect(narrowed.faults).toEqual([]);
        const reResolved = allowancesOf(narrowed.allowances);
        expect(reResolved.faults).toEqual([]);
        expect(reResolved.allowances).toEqual(narrowed.allowances);
        // A record this layer resolved is returned as-is, so the session, renderer and collector hold one object.
        expect(reResolved.allowances).toBe(narrowed.allowances);
    });
});

describe('allowance ceilings and fault behaviour (R1 F01)', () => {
    test('an override may narrow any gate', () => {
        for (const key of PRESENTATION_ALLOWANCE_KEYS) {
            // CP0 C03 changes this inherited expectation for one gate only. The interop response budget now has a
            // supported minimum as well as a ceiling: a budget below it cannot carry the fixed part of any response
            // this layer publishes, so narrowing it to 1 is no longer a valid configuration. Every other gate still
            // narrows to 1 unchanged.
            if (key === 'maxInteropResponseBytes') {
                const resolved = allowancesOf({ [key]: 1 } as Record<string, number>);
                expect(resolved.faults).toEqual([
                    'the interop response budget may not be below the supported minimum ' + MIN_INTEROP_RESPONSE_BYTES,
                ]);
                expect(resolved.allowances[key]).toBe(MIN_INTEROP_RESPONSE_BYTES);
                continue;
            }
            const resolved = allowancesOf({ [key]: 1 } as Record<string, number>);
            expect(resolved.faults).toEqual([]);
            expect(resolved.allowances[key]).toBe(1);
        }
    });

    test('a value exactly at the approved ceiling is accepted', () => {
        for (const key of PRESENTATION_ALLOWANCE_KEYS) {
            const resolved = allowancesOf({ [key]: PRESENTATION_CEILINGS[key] } as Record<string, number>);
            expect(resolved.faults).toEqual([]);
            expect(resolved.allowances[key]).toBe(PRESENTATION_CEILINGS[key]);
        }
    });

    test('a value one past the ceiling faults and is clamped, never widened', () => {
        for (const key of PRESENTATION_ALLOWANCE_KEYS) {
            const resolved = allowancesOf({ [key]: PRESENTATION_CEILINGS[key] + 1 } as Record<string, number>);
            expect(resolved.faults.length).toBe(1);
            expect(resolved.faults[0]).toContain('may not exceed the approved presentation ceiling');
            expect(resolved.allowances[key]).toBe(PRESENTATION_CEILINGS[key]);
        }
    });

    test('the existing configuration fault behaviour for invalid values is preserved', () => {
        const invalid: unknown[] = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '20', null, undefined];
        for (const value of invalid) {
            const resolved = allowancesOf({ maxProjectedNodes: value } as Record<string, unknown>);
            expect(resolved.faults.length).toBe(1);
            expect(resolved.faults[0]).toContain('must be a positive safe integer');
            expect(resolved.allowances.maxProjectedNodes).toBe(DEFAULT_ALLOWANCES.maxProjectedNodes);
        }
    });

    test('an unrecognised allowance name is reported rather than ignored', () => {
        const resolved = allowancesOf({ maxProjectedNodez: 10 } as Record<string, number>);
        expect(resolved.faults.length).toBe(1);
        expect(resolved.faults[0]).toContain('unrecognised presentation allowance');
    });

    test('faults accumulate so a host sees every misconfiguration at once', () => {
        const resolved = allowancesOf({
            maxProjectedNodes: 0,
            maxLabelChars: PRESENTATION_CEILINGS.maxLabelChars + 1,
            nonsense: 5,
        } as Record<string, number>);
        expect(resolved.faults.length).toBe(3);
    });

    test('the effective allowances are consistent across the session, renderer and collector', () => {
        const session = new EditorSession(ENGINE, { maxProjectedNodes: 64, maxDiagnosticRecords: 4 });
        const enforced = session.presentationAllowances();
        expect(Object.isFrozen(enforced)).toBe(true);
        expect(enforced.maxProjectedNodes).toBe(64);
        expect(enforced.maxDiagnosticRecords).toBe(4);
        expect(enforced.maxImportBytes).toBe(DEFAULT_ALLOWANCES.maxImportBytes);

        // The renderer and the collector are constructed from this same record, so re-resolving it is a no-op and
        // the three layers cannot drift apart.
        const reResolved = allowancesOf(enforced);
        expect(reResolved.faults).toEqual([]);
        expect(reResolved.allowances).toEqual(enforced);

        const renderer = new FlowRenderer(enforced);
        const collector = new DiagnosticsCollector(enforced);
        expect(renderer.allowancesEnforced()).toBe(enforced);
        expect(collector.allowancesEnforced()).toBe(enforced);
        expect(renderer.allowancesEnforced()).toBe(collector.allowancesEnforced());
    });
});

describe('effective allowance provenance (CP0 C01)', () => {
    /** The reviewed default for one allowance, read by name. */
    function defaultFor(key: string): number {
        const values: Record<string, number> = { ...DEFAULT_ALLOWANCES };
        return values[key];
    }

    /** A complete, in-range record built by the test rather than by the resolver. */
    function externalRecord(valueFor: (key: string) => number): Record<string, number> {
        const record: Record<string, number> = {};
        for (const key of PRESENTATION_ALLOWANCE_KEYS) {
            record[key] = valueFor(key);
        }
        return record;
    }

    test('an externally frozen record is sampled, never adopted as the effective record', () => {
        const frozen = Object.freeze(externalRecord(defaultFor));
        const resolved = allowancesOf(frozen);
        expect(resolved.faults).toEqual([]);
        expect(resolved.allowances).toEqual(frozen);
        // Identity is provenance, not shape: being frozen, complete and in range is not enough to be reused by reference.
        expect(resolved.allowances).not.toBe(frozen);
        // The record this layer built is eligible, so sharing one object across the layers still works.
        expect(allowancesOf(resolved.allowances).allowances).toBe(resolved.allowances);
    });

    test('a frozen record with accessor properties is read exactly once per allowance', () => {
        let reads = 0;
        let current = 12;
        const accessors = {} as Record<string, unknown>;
        for (const key of PRESENTATION_ALLOWANCE_KEYS) {
            const fallback = defaultFor(key);
            Object.defineProperty(accessors, key, {
                enumerable: true,
                get: () => {
                    reads += 1;
                    return key === 'maxLabelChars' ? current : fallback;
                },
            });
        }
        const frozen = Object.freeze(accessors);

        const first = allowancesOf(frozen);
        expect(first.faults).toEqual([]);
        expect(first.allowances.maxLabelChars).toBe(12);
        // One read per allowance: the value that is validated is the value that is consumed.
        expect(reads).toBe(PRESENTATION_ALLOWANCE_KEYS.length);

        // Freezing does not make an accessor's value stable. The drift is real, and the record already resolved does not
        // follow it, because its gates were captured as scalars rather than held as a live reference.
        current = 20;
        expect(first.allowances.maxLabelChars).toBe(12);
        const second = allowancesOf(frozen);
        expect(second.allowances.maxLabelChars).toBe(20);
        expect(second.allowances).not.toBe(first.allowances);
    });

    test('the reviewed defaults are sampled rather than handed out as an effective record', () => {
        const resolved = allowancesOf(DEFAULT_ALLOWANCES);
        expect(resolved.faults).toEqual([]);
        expect(resolved.allowances).toEqual(DEFAULT_ALLOWANCES);
        expect(resolved.allowances).not.toBe(DEFAULT_ALLOWANCES);
        expect(Object.isFrozen(resolved.allowances)).toBe(true);
        expect(allowancesOf(resolved.allowances).allowances).toBe(resolved.allowances);
    });

    test('an accessor that throws is a configuration fault rather than an exception through the resolver', () => {
        const accessors = {} as Record<string, unknown>;
        for (const key of PRESENTATION_ALLOWANCE_KEYS) {
            const fallback = defaultFor(key);
            const hostile = key === 'maxImportBytes';
            Object.defineProperty(accessors, key, {
                enumerable: true,
                get: hostile
                    ? () => {
                        throw new Error('hostile accessor');
                    }
                    : () => fallback,
            });
        }
        const resolved = allowancesOf(Object.freeze(accessors));
        expect(resolved.faults).toEqual(['the presentation allowance maxImportBytes could not be read']);
        expect(resolved.allowances.maxImportBytes).toBe(DEFAULT_ALLOWANCES.maxImportBytes);
    });

    test('a record whose own key list throws keeps every default', () => {
        const hostile = new Proxy({} as Record<string, number>, {
            ownKeys: () => {
                throw new Error('hostile record');
            },
            get: () => 1,
        });
        const resolved = allowancesOf(hostile);
        expect(resolved.faults).toEqual(['the supplied presentation allowance record could not be read']);
        expect(resolved.allowances).toEqual(DEFAULT_ALLOWANCES);
    });

    test('a session handed an external record still shares one owned record with the renderer and collector', () => {
        const external = Object.freeze(externalRecord(defaultFor));
        const session = new EditorSession(ENGINE, external);
        const effective = session.presentationAllowances();
        expect(effective).not.toBe(external);
        expect(effective).toEqual(external);

        const renderer = new FlowRenderer(effective);
        const collector = new DiagnosticsCollector(effective);
        expect(renderer.allowancesEnforced()).toBe(effective);
        expect(collector.allowancesEnforced()).toBe(effective);

        // The caller still holds its own object; widening it cannot move any gate the layers enforce.
        expect(() => {
            (external as Record<string, number>).maxLabelChars = 1;
        }).toThrow();
        expect(renderer.allowancesEnforced().maxLabelChars).toBe(DEFAULT_ALLOWANCES.maxLabelChars);
    });
});

describe('derived-index allowances (P.2a Q-P2-06)', () => {
    test('the approved defaults and ceilings are exactly the reviewed values', () => {
        expect(DEFAULT_ALLOWANCES.maxBridgeIndexEntries).toBe(20_000);
        expect(PRESENTATION_CEILINGS.maxBridgeIndexEntries).toBe(100_000);
        expect(DEFAULT_ALLOWANCES.maxConversionSteps).toBe(4_096);
        expect(PRESENTATION_CEILINGS.maxConversionSteps).toBe(65_536);
    });

    test('every allowance the earlier milestones approved keeps its value', () => {
        // The P.2a directive requires the existing gates to be extended, never re-tuned. Pinned here so a later edit
        // to this file cannot quietly move a reviewed default, ceiling or floor.
        expect(DEFAULT_ALLOWANCES.maxImportBytes).toBe(2 * 1024 * 1024);
        expect(DEFAULT_ALLOWANCES.maxProjectedNodes).toBe(20_000);
        expect(DEFAULT_ALLOWANCES.maxProjectedTextCodeUnits).toBe(1_000_000);
        expect(DEFAULT_ALLOWANCES.maxLabelChars).toBe(64);
        expect(DEFAULT_ALLOWANCES.maxInspectorChars).toBe(64 * 1024);
        expect(DEFAULT_ALLOWANCES.maxDiagnosticRecords).toBe(200);
        expect(DEFAULT_ALLOWANCES.maxDiagnosticPayloadChars).toBe(512);
        expect(DEFAULT_ALLOWANCES.maxInteropResponseBytes).toBe(64 * 1024);
        expect(DEFAULT_ALLOWANCES.maxPerformanceSamples).toBe(200);

        expect(PRESENTATION_CEILINGS.maxImportBytes).toBe(8 * 1024 * 1024);
        expect(PRESENTATION_CEILINGS.maxProjectedNodes).toBe(100_000);
        expect(PRESENTATION_CEILINGS.maxProjectedTextCodeUnits).toBe(4_000_000);
        expect(PRESENTATION_CEILINGS.maxLabelChars).toBe(256);
        expect(PRESENTATION_CEILINGS.maxInspectorChars).toBe(256 * 1024);
        expect(PRESENTATION_CEILINGS.maxDiagnosticRecords).toBe(1_000);
        expect(PRESENTATION_CEILINGS.maxDiagnosticPayloadChars).toBe(2_048);
        expect(PRESENTATION_CEILINGS.maxInteropResponseBytes).toBe(128 * 1024);
        expect(PRESENTATION_CEILINGS.maxPerformanceSamples).toBe(1_000);

        expect(MIN_INTEROP_RESPONSE_BYTES).toBe(4 * 1024);
    });

    test('the new gates join the shared record, so one resolution reaches every layer', () => {
        const resolved = allowancesOf({ maxBridgeIndexEntries: 8, maxConversionSteps: 2 });
        expect(resolved.faults).toEqual([]);
        expect(resolved.allowances.maxBridgeIndexEntries).toBe(8);
        expect(resolved.allowances.maxConversionSteps).toBe(2);
        expect(Object.keys(resolved.allowances).sort()).toEqual([...ALL_KEYS].sort());

        const session = new EditorSession(ENGINE, { maxBridgeIndexEntries: 8, maxConversionSteps: 2 });
        const effective = session.presentationAllowances();
        expect(effective.maxBridgeIndexEntries).toBe(8);
        expect(effective.maxConversionSteps).toBe(2);
        expect(new FlowRenderer(effective).allowancesEnforced()).toBe(effective);
        expect(new DiagnosticsCollector(effective).allowancesEnforced()).toBe(effective);
    });

    test('a selection endpoint count is not an allowance', () => {
        // Q-P2-06: a selection has exactly two endpoints. A third is a defect, not a limit, so no configuration may
        // express it. It is refused as an unrecognised name rather than accepted as a gate.
        const resolved = allowancesOf({ maxSelectionEndpoints: 4 } as Record<string, number>);
        expect(resolved.faults).toEqual(['unrecognised presentation allowance maxSelectionEndpoints']);
        expect(PRESENTATION_ALLOWANCE_KEYS).not.toContain('maxSelectionEndpoints');
    });
});

describe('interop response measurement (R1 F06.1)', () => {
    test('a plain string costs its JSON encoding, not its character count', () => {
        expect(serializedBytes('')).toBe(2);
        expect(serializedBytes('abc')).toBe(5);
        expect(utf8Length('abc')).toBe(3);
    });

    test('worst-case escaping costs far more than the authored characters', () => {
        // The host's encoder renders a markup or non-ASCII character as a six-byte escape, so a payload made of them
        // is the worst case the budget has to survive. The measure must not report it as its character count.
        const markup = '<'.repeat(100);
        const measured = serializedBytes(markup);
        expect(measured).toBe(602);
        expect(measured).toBeGreaterThan(utf8Length(markup));

        for (const character of ['<', '>', '&', "'", 'é', '\u0001']) {
            expect(serializedBytes(character)).toBe(8);
        }
        // A quote keeps its two-byte JSON escape rather than gaining a six-byte one.
        expect(serializedBytes('"')).toBe(4);
        expect(serializedBytes('\\')).toBe(4);
        // The five control characters with a short form cost two bytes each.
        for (const character of ['\b', '\t', '\n', '\f', '\r']) {
            expect(serializedBytes(character)).toBe(4);
        }
    });

    test('non-ASCII text is measured in bytes, not characters', () => {
        expect(serializedBytes('é')).toBe(8);
        expect(serializedBytes('𝑥')).toBe(14);
        expect(utf8Length('é')).toBe(2);
    });

    test('a structured response is measured as a whole, not field by field', () => {
        const record = { code: 'playground.documentRefused', message: 'a'.repeat(200), path: 'sections/0/blocks/1' };
        const aggregate = serializedBytes([record, record, record]);
        const individual = serializedBytes(record);
        expect(aggregate).toBeGreaterThan(individual * 3 - 10);
        expect(aggregate).toBeLessThan(individual * 3 + 10);
    });

    test('capText reports the cut rather than hiding it', () => {
        expect(capText('abcdef', 10)).toEqual({ text: 'abcdef', truncated: false });
        expect(capText('abcdef', 3)).toEqual({ text: 'abc', truncated: true });
        expect(capText('abcdef', 0)).toEqual({ text: '', truncated: true });
        expect(capText('abcdef', -1)).toEqual({ text: '', truncated: true });
        expect(capText('abcdef', Number.NaN)).toEqual({ text: '', truncated: true });
    });

    test('capText never splits a surrogate pair', () => {
        const pair = 'ab𝑥cd';
        const capped = capText(pair, 3);
        expect(capped.truncated).toBe(true);
        // The high surrogate would have been the third unit, so the cut falls back to two.
        expect(capped.text).toBe('ab');
        expect(capped.text.length).toBe(2);
    });
});
