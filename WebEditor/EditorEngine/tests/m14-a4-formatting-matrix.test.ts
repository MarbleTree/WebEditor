// WE-M1.4-A4 (WP4.1 / WP4.2): the Amendment A4 formatting verification matrix.
//
// DocumentPlatform Amendment A4 (DJSON specification revision r0.4.1) declares the canonical `color` and `highlight`
// marks independent, so one text run may carry both at once. This file is the engine-side proof of that independence:
// every row of the directive's matrix is asserted against the published snapshot read back through the accepted inline
// reader, with each run's complete mark signature, so "the other mark was untouched" is a provable statement rather than
// an inference. The rows the directive assigns to the browser (exact computed foreground and background values) are
// covered in e2e/playground/editing.spec.ts; the rows assigned to the canonical contract are covered here and by the
// pinned upstream fixtures.
//
// Where an expectation here replaces an earlier refusal, the authority is the accepted DocumentPlatform amendment, not
// a WebEditor-local decision. Fixture contents and expected outcomes are read, never written.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { loadDocument, serializeDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    ClearMarksCommand,
    SetMarksCommand,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionResult,
} from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';
const tail = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}';

function wrap(blocks: string, styles: string): string {
    return head + (styles === '' ? '' : '"styles":' + styles + ',') + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// A run carrying the foreground colour only.
const colorOnlySource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#FF0000"}]}]},' + tail, '');
// A run carrying the background highlight only.
const highlightOnlySource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
// A run carrying both, which is the state Amendment A4 authorizes.
const pairSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
// Two adjacent runs carrying the same ordinary mark, so a shared colour can be proved to merge them.
const twinSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"italic"}]},{"text":"cd","marks":[{"type":"italic"}]}]},' + tail, '');
// Two adjacent runs carrying different foreground values, so nothing may merge them.
const splitSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"color","value":"#FF0000"}]},{"text":"cd","marks":[{"type":"color","value":"#0000FF"}]}]},' + tail, '');
// A run whose foreground and highlight are the same canonical value.
const sameValueSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#FFFF00"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
// A run whose foreground value the WebEditor renderer cannot display but whose highlight it can.
const unsupportedColorSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#123456"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
// The mirror image: a displayable foreground over an undisplayable highlight.
const unsupportedHighlightSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#123456"}]}]},' + tail, '');
// A run carrying an opaque payload bag, which stays protected whatever this amendment says about colours.
const opaqueSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","customField":7}]},' + tail, '');

function own(source: string): Snapshot {
    const made = createSnapshot(modelOf(source), null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(made));
    }

    return made.snapshot;
}

/** The accepted document model behind a source string, for the entry points that take a model rather than a snapshot. */
function modelOf(source: string): DocumentModel {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted || loaded.document === null) {
        throw new Error('the source must be accepted: ' + JSON.stringify(loaded.diagnostics));
    }

    return loaded.document as DocumentModel;
}

const colorOnly = own(colorOnlySource);
const highlightOnly = own(highlightOnlySource);
const pair = own(pairSource);
const twins = own(twinSource);
const split = own(splitSource);
const sameValue = own(sameValueSource);
const unsupportedColor = own(unsupportedColorSource);
const unsupportedHighlight = own(unsupportedHighlightSource);
const opaque = own(opaqueSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function selection(container: SnapshotAddress, first: number, second: number, affinity: string): unknown {
    return {
        anchor: { container, offset: first, affinity },
        focus: { container, offset: second, affinity },
    };
}

function setMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[], affinity: string): SetMarksCommand {
    return { kind: 'setMarks', selection: selection(container, first, second, affinity === '' ? 'downstream' : affinity), marks } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): ClearMarksCommand {
    return { kind: 'clearMarks', selection: selection(container, first, second, 'downstream'), marks } as unknown as ClearMarksCommand;
}

// A colour command payload in the shape the model stores: the nested ColorValue record, hex digits without a `#`.
const hex = (value: string, tint: number): unknown => ({ kind: 'hex', hex: value, theme: '', tint });

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/**
 * The container's ordered run list exactly as the accepted inline reader reports it, each run reduced to
 * `type|text|mark signature`. A colour signature is `kind:hex:theme:tint`, so a changed colour, a lost mark or a
 * substituted foreground-versus-background property is visible here rather than hidden behind a type-only name.
 */
function runs(published: Snapshot | null, id: string): string[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const read = published.inlineContentOf(addressIn(published, id));

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    const signature: string[] = [];

    for (const occurrence of read.occurrences) {
        const marks: string[] = [];

        for (const mark of occurrence.marks) {
            let text = mark.type;

            if (mark.color !== null) {
                text += '/' + mark.color.kind + ':' + mark.color.hex + ':' + mark.color.theme + ':' + mark.color.tint;
            }

            marks.push(text);
        }

        signature.push(occurrence.type + '|' + occurrence.text + '|' + marks.join(','));
    }

    return signature;
}

function fixtureDir(): string {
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

    throw new Error('the pinned upstream corpus could not be located');
}

/** The severity-tagged codes the accepted validator reports for a fixture, read from the fixture's own bytes. */
function diagnosticOf(name: string): { accepted: boolean; classification: string; codes: string[] } {
    const text = readFileSync(join(fixtureDir(), name + '.json'), 'utf8');
    const loaded = loadDocument(text, null);
    const codes: string[] = [];

    for (const diagnostic of loaded.diagnostics) {
        codes.push(diagnostic.code);
    }

    return { accepted: loaded.accepted, classification: loaded.classification, codes: codes.sort() };
}

// --------------------------------------------------------------------------- WP4.1: the canonical contract

describe('the canonical contract treats color and highlight as independent marks', () => {
    test('a foreground colour alone is accepted with no diagnostic', () => {
        expect(validateDocument(modelOf(colorOnlySource), null).valid).toBe(true);
    });

    test('a background highlight alone is accepted with no diagnostic', () => {
        expect(validateDocument(modelOf(highlightOnlySource), null).valid).toBe(true);
    });

    test('both marks on one run are accepted with no diagnostic', () => {
        const check = validateDocument(modelOf(pairSource), null);

        expect(check.valid).toBe(true);
        expect(check.diagnostics.length).toBe(0);
    });

    test('the pinned both-marks fixture is accepted with no diagnostic codes', () => {
        const observed = diagnosticOf('accept-mark-color-highlight-both');

        expect(observed.accepted).toBe(true);
        expect(observed.classification).toBe('accepted');
        expect(observed.codes).toStrictEqual([]);
    });

    test('a duplicate colour mark is still refused', () => {
        const observed = diagnosticOf('refuse-mark-duplicate-color');

        expect(observed.accepted).toBe(false);
        expect(observed.codes).toContain('validation.markDuplicate');
    });

    test('the subscript/superscript conflict is still refused even when both colour marks are present', () => {
        // The negative control for the validator change: the only clause Amendment A4 removes is the colour pair, so a
        // document carrying subscript, superscript and both colours must still be refused with the conflict code alone.
        const observed = diagnosticOf('refuse-mark-color-highlight-plus-sub-sup');

        expect(observed.accepted).toBe(false);
        expect(observed.codes).toStrictEqual(['validation.markConflict']);
    });

    test('an invalid highlight value is still refused, with the fixture\'s own code and schema outcome', () => {
        // The fixture names `validation.colorInvalid` and declares the document schema-invalid. The engine adopts the
        // fixture's expectation rather than the earlier CP0 proposal wording, and the schema is not relaxed to suit it.
        const observed = diagnosticOf('refuse-mark-highlight-payload-invalid');

        expect(observed.accepted).toBe(false);
        expect(observed.codes).toContain('validation.colorInvalid');
    });

    test('a document combining the colour pair with subscript and superscript is still refused', () => {
        // The negative control for the validator change: the only clause Amendment A4 removes is the colour pair, so a
        // document carrying subscript, superscript and both colours must still be refused, with the conflict code and
        // nothing else.
        const source = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"subscript"},{"type":"superscript"},{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
        const loaded = loadDocument(source, null);
        const codes: string[] = [];

        for (const diagnostic of loaded.diagnostics) {
            codes.push(diagnostic.code);
        }

        expect(loaded.accepted).toBe(false);
        expect(Array.from(new Set(codes))).toStrictEqual(['validation.markConflict']);
    });
});

// --------------------------------------------------------------------------- WP4.2: the formatting matrix

describe('applying one mark preserves the other', () => {
    test('apply red, then yellow highlight: both marks are present', () => {
        const plain = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, ''));
        const result = applyTransaction(
            plain,
            [
                setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'color', value: hex('FF0000', 1) }], ''),
                setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'highlight', value: hex('FFFF00', 1) }], ''),
            ],
            null,
        );

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|color/hex:FF0000::1,highlight/hex:FFFF00::1']);
    });

    test('apply highlight, then foreground colour: both marks are present', () => {
        const plain = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, ''));
        const result = applyTransaction(
            plain,
            [
                setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'highlight', value: hex('FFFF00', 1) }], ''),
                setMarks(addressIn(plain, 'p1'), 0, 6, [{ type: 'color', value: hex('FF0000', 1) }], ''),
            ],
            null,
        );

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|highlight/hex:FFFF00::1,color/hex:FF0000::1']);
    });

    test('replacing the foreground colour leaves the highlight unchanged', () => {
        const result = applyTransaction(pair, [setMarks(addressIn(pair, 'p1'), 0, 6, [{ type: 'color', value: hex('0000FF', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|color/hex:0000FF::1,highlight/hex:FFFF00::1']);
    });

    test('replacing the highlight leaves the foreground colour unchanged', () => {
        const result = applyTransaction(pair, [setMarks(addressIn(pair, 'p1'), 0, 6, [{ type: 'highlight', value: hex('90E0A0', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|color/hex:FF0000::1,highlight/hex:90E0A0::1']);
    });

    test('removing the foreground colour leaves the highlight unchanged', () => {
        const result = applyTransaction(pair, [clearMarks(addressIn(pair, 'p1'), 0, 6, [{ type: 'color' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|highlight/hex:FFFF00::1']);
    });

    test('removing the highlight leaves the foreground colour unchanged', () => {
        const result = applyTransaction(pair, [clearMarks(addressIn(pair, 'p1'), 0, 6, [{ type: 'highlight' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|color/hex:FF0000::1']);
    });
});

describe('partial and mixed selections keep correct run boundaries', () => {
    test('applying a highlight to a partial selection splits the run at the selection edges only', () => {
        const plain = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail, ''));
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 4, [{ type: 'highlight', value: hex('FFFF00', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|a|', 'text|bcd|highlight/hex:FFFF00::1', 'text|ef|']);
    });

    test('applying a highlight to a selection that already carries a foreground colour keeps the colour on every slice', () => {
        const result = applyTransaction(pair, [setMarks(addressIn(pair, 'p1'), 1, 4, [{ type: 'highlight', value: hex('90E0A0', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|a|color/hex:FF0000::1,highlight/hex:FFFF00::1',
            'text|bcd|color/hex:FF0000::1,highlight/hex:90E0A0::1',
            'text|ef|color/hex:FF0000::1,highlight/hex:FFFF00::1',
        ]);
    });

    test('applying a foreground colour across a mixed-format selection gives each run its own correct result', () => {
        const mixed = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"bold"}]},{"text":"cd","marks":[{"type":"italic"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, ''));
        const result = applyTransaction(mixed, [setMarks(addressIn(mixed, 'p1'), 0, 4, [{ type: 'color', value: hex('FF0000', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|ab|bold,color/hex:FF0000::1',
            'text|cd|italic,highlight/hex:FFFF00::1,color/hex:FF0000::1',
        ]);
    });
});

describe('run merging follows the existing compatibility rules', () => {
    test('adjacent runs that end up with identical marks merge', () => {
        const result = applyTransaction(twins, [setMarks(addressIn(twins, 'p1'), 0, 4, [{ type: 'color', value: hex('FF0000', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcd|italic,color/hex:FF0000::1']);
    });

    test('adjacent runs with different foreground values stay distinct', () => {
        const result = applyTransaction(split, [setMarks(addressIn(split, 'p1'), 0, 4, [{ type: 'highlight', value: hex('FFFF00', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|ab|color/hex:FF0000::1,highlight/hex:FFFF00::1',
            'text|cd|color/hex:0000FF::1,highlight/hex:FFFF00::1',
        ]);
    });

    test('clearing one half of a pair does not merge a run with its differently marked neighbour', () => {
        const result = applyTransaction(split, [clearMarks(addressIn(split, 'p1'), 0, 2, [{ type: 'color' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|ab|', 'text|cd|color/hex:0000FF::1']);
    });
});

describe('colour values outside the authoring palettes are preserved, never substituted', () => {
    test('identical foreground and highlight values are both represented', () => {
        expect(runs(own(sameValueSource), 'p1')).toStrictEqual(['text|abcdef|color/hex:FFFF00::1,highlight/hex:FFFF00::1']);
    });

    test('a foreground value the renderer cannot display is preserved beside a displayable highlight', () => {
        expect(validateDocument(modelOf(unsupportedColorSource), null).valid).toBe(true);
        expect(runs(unsupportedColor, 'p1')).toStrictEqual(['text|abcdef|color/hex:123456::1,highlight/hex:FFFF00::1']);
    });

    test('a highlight value the renderer cannot display is preserved beside a displayable foreground', () => {
        expect(validateDocument(modelOf(unsupportedHighlightSource), null).valid).toBe(true);
        expect(runs(unsupportedHighlight, 'p1')).toStrictEqual(['text|abcdef|color/hex:FF0000::1,highlight/hex:123456::1']);
    });

    test('a yellow foreground colour is stored as a foreground, not converted into a highlight', () => {
        const imported = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#ffff00"}]}]},' + tail, ''));
        const observed = runs(imported, 'p1');

        expect(observed).toStrictEqual(['text|abcdef|color/hex:ffff00::1']);
    });
});

describe('protection and atomicity are unchanged by the amendment', () => {
    test('a run carrying an opaque payload bag is still refused', () => {
        const result = applyTransaction(opaque, [setMarks(addressIn(opaque, 'p1'), 0, 6, [{ type: 'color', value: hex('FF0000', 1) }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a command that would put subscript and superscript on a colour pair is refused atomically', () => {
        const result = applyTransaction(pair, [setMarks(addressIn(pair, 'p1'), 0, 6, [{ type: 'subscript' }, { type: 'superscript' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
        expect(runs(pair, 'p1')).toStrictEqual(['text|abcdef|color/hex:FF0000::1,highlight/hex:FFFF00::1']);
    });

    test('a refused command leaves the position mapping unpublished', () => {
        const result = applyTransaction(opaque, [setMarks(addressIn(opaque, 'p1'), 0, 6, [{ type: 'bold' }], '')], null);

        expect(result.mapping).toBe(null);
        expect(result.commandsApplied).toBe(0);
    });
});

describe('canonical readback and round-trip preserve both marks', () => {
    test('a pair survives serialize, reload and re-serialize byte-stably', () => {
        const first = serializeDocument(modelOf(pairSource), null);

        expect(first.ok).toBe(true);

        const reloaded = loadDocument(first.text, null);
        expect(reloaded.accepted).toBe(true);

        const second = serializeDocument(reloaded.document as DocumentModel, null);
        expect(second.ok).toBe(true);
        expect(second.text).toBe(first.text);
        expect(second.text).toContain('"type":"color"');
        expect(second.text).toContain('"type":"highlight"');
    });

    test('a pair authored by a transaction survives the same round-trip', () => {
        const applied = applyTransaction(colorOnly, [setMarks(addressIn(colorOnly, 'p1'), 0, 6, [{ type: 'highlight', value: hex('FFFF00', 1) }], '')], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);

        const first = (applied.snapshot as Snapshot).canonicalText();
        const reloaded = loadDocument(first.text, null);
        expect(reloaded.accepted).toBe(true);

        const second = serializeDocument(reloaded.document as DocumentModel, null);
        expect(second.ok).toBe(true);

        const reloadedSnapshot = createSnapshot(reloaded.document as DocumentModel, null);
        expect(reloadedSnapshot.ok).toBe(true);
        expect(runs(reloadedSnapshot.snapshot, 'p1')).toStrictEqual([
            'text|abcdef|color/hex:FF0000::1,highlight/hex:FFFF00::1',
        ]);
        expect(second.text).toContain('"type":"color"');
        expect(second.text).toContain('"type":"highlight"');
    });

    test('the pinned round-trip fixture is accepted and byte-stable', () => {
        const text = readFileSync(join(fixtureDir(), 'accept-mark-color-highlight-roundtrip.json'), 'utf8');
        const loaded = loadDocument(text, null);

        expect(loaded.accepted).toBe(true);

        const first = serializeDocument(loaded.document as DocumentModel, null);
        expect(first.ok).toBe(true);

        const reloaded = loadDocument(first.text, null);
        expect(reloaded.accepted).toBe(true);

        const second = serializeDocument(reloaded.document as DocumentModel, null);
        expect(second.ok).toBe(true);
        expect(second.text).toBe(first.text);
    });
});

// --------------------------------------------------------------------------- C02: the structural paths a combined-mark run can take
//
// The rows above drive the colour pair through mark commands. The verification-closure directive asks for the same
// independence proved through the structural paths: merging, splitting at an interior position, and paragraph merging.
// Each assertion names both mark values, the exact text boundaries, the marks and metadata the command did not target,
// and the protection rules the amendment leaves untouched.

// Two adjacent runs carrying the same ordinary mark and the same colour pair, so a shared command can be proved to merge
// them rather than leave two identical neighbours behind.
const pairTwinsSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"italic"},{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]},{"text":"cd","marks":[{"type":"italic"},{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
// Two adjacent runs sharing a highlight but differing in the foreground, so the shared highlight may not merge them.
const pairDifferentForegroundSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]},{"text":"cd","marks":[{"type":"color","value":"#0000FF"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
// The mirror image: a shared foreground over two different highlights.
const pairDifferentHighlightSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]},{"text":"cd","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#90E0A0"}]}]},' + tail, '');
// A combined-mark run that also carries marks and attributes no colour command may disturb.
const markedMetadataSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"},{"type":"underline","style":"single"},{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
// A combined-mark run sitting beside an opaque run, so the pair never widens the protected-content refusal.
const pairBesideOpaqueSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]},{"text":"cd","customField":7}]},' + tail, '');
// Two paragraphs whose runs carry the same colour pair, for the paragraph merge.
const pairParagraphsSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abc","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]}]},{"id":"p2","type":"paragraph","content":[{"text":"def","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');
// The same shape with different foreground values, so a merge may not blend them.
const pairParagraphsDifferentSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abc","marks":[{"type":"color","value":"#FF0000"},{"type":"highlight","value":"#FFFF00"}]}]},{"id":"p2","type":"paragraph","content":[{"text":"def","marks":[{"type":"color","value":"#0000FF"},{"type":"highlight","value":"#FFFF00"}]}]},' + tail, '');

const pairTwins = own(pairTwinsSource);
const pairDifferentForeground = own(pairDifferentForegroundSource);
const pairDifferentHighlight = own(pairDifferentHighlightSource);
const markedMetadata = own(markedMetadataSource);
const pairBesideOpaque = own(pairBesideOpaqueSource);
const pairParagraphs = own(pairParagraphsSource);
const pairParagraphsDifferent = own(pairParagraphsDifferentSource);

function splitBlock(container: SnapshotAddress, offset: number, newId: string): SetMarksCommand {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId } as unknown as SetMarksCommand;
}

function mergeBlocks(first: SnapshotAddress, second: SnapshotAddress): SetMarksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as SetMarksCommand;
}

/** The canonical bytes a published snapshot carries, for the assertions that speak about metadata rather than runs. */
function canonicalOf(result: TransactionResult): string {
    if (result.snapshot === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    return (result.snapshot as Snapshot).canonicalText().text;
}

describe('combined-mark runs merge, split and re-flow under the existing rules', () => {
    test('adjacent runs carrying identical colour and highlight marks merge into one run', () => {
        const result = applyTransaction(pairTwins, [setMarks(addressIn(pairTwins, 'p1'), 0, 4, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcd|italic,color/hex:FF0000::1,highlight/hex:FFFF00::1,bold']);
    });

    test('a shared highlight does not merge runs whose foreground values differ', () => {
        const result = applyTransaction(pairDifferentForeground, [setMarks(addressIn(pairDifferentForeground, 'p1'), 0, 4, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|ab|color/hex:FF0000::1,highlight/hex:FFFF00::1,bold',
            'text|cd|color/hex:0000FF::1,highlight/hex:FFFF00::1,bold',
        ]);
    });

    test('a shared foreground does not merge runs whose highlight values differ', () => {
        const result = applyTransaction(pairDifferentHighlight, [setMarks(addressIn(pairDifferentHighlight, 'p1'), 0, 4, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|ab|color/hex:FF0000::1,highlight/hex:FFFF00::1,bold',
            'text|cd|color/hex:FF0000::1,highlight/hex:90E0A0::1,bold',
        ]);
    });

    test('removing the foreground from a combined-mark run leaves the highlight, the other marks and the unrelated metadata intact', () => {
        const result = applyTransaction(markedMetadata, [clearMarks(addressIn(markedMetadata, 'p1'), 0, 6, [{ type: 'color' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|bold,underline,highlight/hex:FFFF00::1']);

        const canonical = canonicalOf(result);
        expect(canonical).toContain('"type":"underline"');
        expect(canonical).toContain('"style":"single"');
        expect(canonical).toContain('"id":"pZ"');
        expect(canonical).not.toContain('"type":"color"');
    });

    test('clearing one colour from the middle of a combined-mark run splits it at the selection edges only', () => {
        const result = applyTransaction(pair, [clearMarks(addressIn(pair, 'p1'), 1, 4, [{ type: 'highlight' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|a|color/hex:FF0000::1,highlight/hex:FFFF00::1',
            'text|bcd|color/hex:FF0000::1',
            'text|ef|color/hex:FF0000::1,highlight/hex:FFFF00::1',
        ]);
    });

    test('splitting a combined-mark paragraph at an interior offset carries both marks into each half', () => {
        const result = applyTransaction(pair, [splitBlock(addressIn(pair, 'p1'), 3, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abc|color/hex:FF0000::1,highlight/hex:FFFF00::1']);
        expect(runs(result.snapshot, 'pNew')).toStrictEqual(['text|def|color/hex:FF0000::1,highlight/hex:FFFF00::1']);
    });

    test('merging two paragraphs keeps both colour marks on every run of the merged paragraph', () => {
        const result = applyTransaction(pairParagraphs, [mergeBlocks(addressIn(pairParagraphs, 'p1'), addressIn(pairParagraphs, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        // The existing merge rule concatenates the two paragraphs' runs; it does not blend neighbours whose marks happen
        // to match, so each run keeps its own complete colour pair.
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|abc|color/hex:FF0000::1,highlight/hex:FFFF00::1',
            'text|def|color/hex:FF0000::1,highlight/hex:FFFF00::1',
        ]);
        expect(findById(result.snapshot as Snapshot, 'p2', null).status).toBe('not-found');
        expect(canonicalOf(result)).toContain('"id":"pZ"');
    });

    test('merging two paragraphs whose foreground values differ keeps the runs distinct with their own values', () => {
        const result = applyTransaction(pairParagraphsDifferent, [mergeBlocks(addressIn(pairParagraphsDifferent, 'p1'), addressIn(pairParagraphsDifferent, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([
            'text|abc|color/hex:FF0000::1,highlight/hex:FFFF00::1',
            'text|def|color/hex:0000FF::1,highlight/hex:FFFF00::1',
        ]);
    });

    test('a combined-mark run beside an opaque run is still refused, so the pair widens no protection', () => {
        const result = applyTransaction(pairBesideOpaque, [setMarks(addressIn(pairBesideOpaque, 'p1'), 0, 4, [{ type: 'bold' }], '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
        expect(runs(pairBesideOpaque, 'p1')).toStrictEqual([
            'text|ab|color/hex:FF0000::1,highlight/hex:FFFF00::1',
            'text|cd|',
        ]);
    });
});

describe('transaction-authored canonical bytes are stable across read and write', () => {
    test('a transaction-authored pair survives reload, re-serialize and a second cycle byte-for-byte', () => {
        const authored = applyTransaction(
            pairTwins,
            [setMarks(addressIn(pairTwins, 'p1'), 0, 2, [{ type: 'color', value: hex('0000FF', 1) }], '')],
            null,
        );

        expect(authored.status).toBe(TRANSACTION_STATUS.applied);

        const first = canonicalOf(authored);
        expect(first).toContain('"type":"color","value":"#0000FF"');
        expect(first).toContain('"type":"color","value":"#FF0000"');
        expect(first).toContain('"type":"highlight","value":"#FFFF00"');
        expect(first).toContain('"id":"pZ"');

        const reloaded = loadDocument(first, null);
        expect(reloaded.accepted).toBe(true);
        expect(reloaded.diagnostics.length).toBe(0);

        const second = serializeDocument(reloaded.document as DocumentModel, null);
        expect(second.ok).toBe(true);
        expect(second.text).toBe(first);

        const third = serializeDocument(loadDocument(second.text, null).document as DocumentModel, null);
        expect(third.ok).toBe(true);
        expect(third.text).toBe(first);
    });
});
