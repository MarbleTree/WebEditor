// @vitest-environment jsdom
// WE-M1.4-P.2-CP0 (C03): the aggregate interop response budget, measured end to end.
//
// R1 F06 bounded the record a command returns. C03 bounds the *response* the page actually receives, which is that
// record inside its discriminator and wrapper, and puts a supported floor under the budget so a configuration cannot
// ask for a message too small to carry its own fixed part.
//
// Every byte assertion here is made with the encoder defined at the bottom of this file, which is written from the
// host's documented escaping rules rather than by calling the browser layer's own measurement. That is the point: a
// budget checked only with the helper that implements it cannot discover that the helper is wrong.

import { describe, beforeEach, afterEach, test, expect } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition, createPosition,
    normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection, applyTransaction, mapPosition,
    mapSelection, selectRange, findById, getSiblingAddresses, createHistory } from '../../src/index';
import { wePlaygroundAttach, wePlaygroundCommand } from '../src/index';
import {
    DEFAULT_ALLOWANCES, PRESENTATION_CEILINGS, MIN_INTEROP_RESPONSE_BYTES,
    allowancesOf, serializedBytes,
} from '../../browser/src/index';
import { PlaygroundHost, fitFindingsList, fitTextResponse, fitProbeReport, OUTCOME_WRAPPER_BYTES } from '../src/host';

const ENGINE_URL = '../../src/index';
// The engine module the host is injected with, including the P.2c navigation and selection surface (plan §11 PR-01)
// and the P.3 transaction, mapping, selection-content and identity surface the editing layer declares.
const ENGINE = { loadDocument, createSnapshot, registerRoot, disposeRoot, registeredRootCount, resolvePosition,
    createPosition, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection,
    applyTransaction, mapPosition, mapSelection, selectRange, findById, getSiblingAddresses, createHistory };
const BUDGET = DEFAULT_ALLOWANCES.maxInteropResponseBytes;

/** How much of the canonical text the export response may show. The downloaded file is never cut. */
const EXPORT_PREVIEW_CHARS = 512;

let token = '';

async function attach(): Promise<void> {
    const container = document.createElement('div');
    container.id = 'cp0-budget-stage';
    document.body.appendChild(container);
    token = 'cp0-budget-attachment';
    const attached = await wePlaygroundAttach(ENGINE_URL, container.id, token);
    if (!attached.attachedNow) {
        throw new Error('the budget fixture could not attach: ' + attached.error);
    }
}

async function run(command: string, argument: string | null = null) {
    return await wePlaygroundCommand(ENGINE_URL, command, argument, token);
}

/** Open text that must be accepted; a refusal here would silently turn the next assertion into a vacuous one. */
async function open(text: string): Promise<void> {
    const response = await run('open', text);
    if (response.kind !== 'outcome' || !response.outcome.ok) {
        throw new Error('the budget fixture document was refused: ' + JSON.stringify(response).slice(0, 400));
    }
}

// The blocks are spliced into the document as raw JSON. Building the document with JSON.stringify over an array of
// pre-serialized blocks would embed them as quoted strings, which the engine rejects for a reason that has nothing to
// do with the response budget.
function documentText(blocks: string[]): string {
    return '{"schema":"djson","version":2,"minor":0,"layoutMode":"flow","features":["styles","sections"],'
        + '"sections":[{"id":"s1","blocks":[' + blocks.join(',') + ']}]}';
}

/** A document whose blocks are all rejected, so the engine reports as many findings as it will. */
function envelopeWith(badBlocks: number): string {
    const blocks: string[] = [];
    for (let index = 0; index < badBlocks; index += 1) {
        blocks.push(`{"id":"b${index}","type":"not-a-block-type","content":[]}`);
    }
    return documentText(blocks);
}

/** A document of plain ASCII paragraphs, so a character count and a byte count must agree exactly. */
function asciiDocument(paragraphs: number, text: string): string {
    const blocks: string[] = [];
    for (let index = 0; index < paragraphs; index += 1) {
        blocks.push(`{"id":"p${index}","type":"paragraph","content":[{"text":${JSON.stringify(text.repeat(20))}}]}`);
    }
    return documentText(blocks);
}

/** A document whose text is markup, which the interop encoder expands from one character to six bytes. */
function markupDocument(paragraphs: number): string {
    const blocks: string[] = [];
    for (let index = 0; index < paragraphs; index += 1) {
        blocks.push(`{"id":"p${index}","type":"paragraph","content":[{"text":${JSON.stringify('<>&'.repeat(67))}}]}`);
    }
    return documentText(blocks);
}

beforeEach(async () => {
    await attach();
});

afterEach(async () => {
    await run('detach');
});

describe('the supported interop response budget (CP0 C03)', () => {

    test('the approved minimum, default and ceiling are the published ones', () => {
        expect(MIN_INTEROP_RESPONSE_BYTES).toBe(4 * 1024);
        expect(DEFAULT_ALLOWANCES.maxInteropResponseBytes).toBe(64 * 1024);
        expect(PRESENTATION_CEILINGS.maxInteropResponseBytes).toBe(128 * 1024);
    });

    test('a budget below the supported minimum is reported and raised, never taken in force', () => {
        const resolved = allowancesOf({ maxInteropResponseBytes: MIN_INTEROP_RESPONSE_BYTES - 1 });
        expect(resolved.faults).toEqual([
            'the interop response budget may not be below the supported minimum ' + MIN_INTEROP_RESPONSE_BYTES,
        ]);
        expect(resolved.allowances.maxInteropResponseBytes).toBe(MIN_INTEROP_RESPONSE_BYTES);
    });

    test('a host configured below the minimum is refused rather than built', () => {
        let message = '';
        try {
            new PlaygroundHost(ENGINE, { maxInteropResponseBytes: MIN_INTEROP_RESPONSE_BYTES - 1 });
        } catch (error) {
            message = error instanceof Error ? error.message : String(error);
        }
        expect(message).toContain('interop response budget');
    });

    test('the fixed part of every published envelope fits inside the supported minimum', async () => {
        // This is what makes the minimum a real floor rather than an arbitrary number: no response this layer publishes
        // can be oversized before a single variable field has been added to it.
        const responses = [
            await run('summary'),
            await run('samples'),
            await run('export'),
            await run('inspect'),
            await run('diagnostics'),
            await run('probe'),
            await run('no-such-command'),
            await run('open', null),
        ];
        for (const response of responses) {
            const measured = wireBytes(response);
            expect(
                measured < MIN_INTEROP_RESPONSE_BYTES,
                `the empty shape of a ${String(response.kind)} response measures ${measured} bytes`,
            ).toBe(true);
        }
    });
});

describe('complete response envelopes (CP0 C03)', () => {

    test('a refusal envelope with a caller-derived detail is bounded at the exact boundary and one past it', async () => {
        // The detail is built from the command name, which nothing else bounds.
        const prefix = 'unknown Playground command ';
        const fits = 'x'.repeat(DEFAULT_ALLOWANCES.maxDiagnosticPayloadChars - prefix.length);

        const exact = await run(fits);
        if (exact.kind !== 'refusal') {
            throw new Error('expected a refusal, got ' + exact.kind);
        }
        expect(exact.detail).toBe(prefix + fits);
        expect(exact.detail.length).toBe(DEFAULT_ALLOWANCES.maxDiagnosticPayloadChars);
        expect(exact.detailTruncated).toBe(false);

        const over = await run(fits + 'y');
        if (over.kind !== 'refusal') {
            throw new Error('expected a refusal, got ' + over.kind);
        }
        expect(over.detail.length).toBe(DEFAULT_ALLOWANCES.maxDiagnosticPayloadChars);
        expect(over.detailTruncated).toBe(true);

        expect(wireBytes(exact)).toBeLessThanOrEqual(BUDGET);
        expect(wireBytes(over)).toBeLessThanOrEqual(BUDGET);
    });

    test('an outcome response is bounded including its discriminator and wrapper', async () => {
        await run('open', envelopeWith(64));
        const response = await run('open', envelopeWith(64));
        if (response.kind !== 'outcome') {
            throw new Error('expected an outcome, got ' + response.kind);
        }
        const outcome = response.outcome;
        expect(outcome.ok).toBe(false);
        expect(outcome.findings.length).toBeGreaterThan(0);

        // `responseBytes` is published as an upper bound on the whole message. The independent encoder confirms the
        // message really is no larger than that figure, and the figure is inside the budget.
        const measured = wireBytes(response);
        expect(measured).toBeLessThanOrEqual(outcome.responseBytes);
        expect(outcome.responseBytes).toBeLessThanOrEqual(BUDGET);
        expect(measured).toBeLessThanOrEqual(BUDGET);
    });

    test('fitFindingsList keeps every item at the boundary and one less one byte past it', () => {
        const item = 'x'.repeat(64);
        const envelopeFor = (count: number) => ({
            findings: Array.from({ length: count }, () => item),
            findingsOmitted: 0,
            responseBytes: 0,
        });

        // The widest the two counters written after the measurement can be is reserved up front, so the boundary is
        // located with the same reservation the fitter makes.
        let largest = 0;
        for (let count = 1; count <= 40; count += 1) {
            if (wireBytes(envelopeFor(count)) + 2 * 19 + OUTCOME_WRAPPER_BYTES > BUDGET) {
                break;
            }
            largest = count;
        }
        expect(largest).toBeGreaterThan(0);
        // The derived budget is only meaningful if both encoders see the same size for the same record.
        expect(wireBytes(envelopeFor(largest))).toBe(serializedBytes(envelopeFor(largest)));

        const budget = wireBytes(envelopeFor(largest)) + 2 * 19 + OUTCOME_WRAPPER_BYTES;

        const atBoundary = envelopeFor(largest);
        expect(fitFindingsList(atBoundary, budget, OUTCOME_WRAPPER_BYTES)).toBe(true);
        expect(atBoundary.findings.length).toBe(largest);
        expect(atBoundary.findingsOmitted).toBe(0);
        expect(wireBytes({ kind: 'outcome', outcome: atBoundary })).toBeLessThanOrEqual(budget);

        const oneBytePast = envelopeFor(largest);
        expect(fitFindingsList(oneBytePast, budget - 1, OUTCOME_WRAPPER_BYTES)).toBe(true);
        expect(oneBytePast.findings.length).toBe(largest - 1);
        expect(oneBytePast.findingsOmitted).toBe(1);
        expect(wireBytes({ kind: 'outcome', outcome: oneBytePast })).toBeLessThanOrEqual(budget - 1);
    });

    test('fitTextResponse cuts to the byte budget rather than the character budget, and reports when the fixed part cannot fit', () => {
        const budget = 2048;
        // Markup is the payload a character allowance gets wrong about: the host renders each of these as six bytes.
        const text = '<>&'.repeat(400);
        const envelope = { text, charsOmitted: 0, responseBytes: 0 };

        expect(fitTextResponse(envelope, budget, OUTCOME_WRAPPER_BYTES)).toBe(true);
        expect(envelope.charsOmitted).toBeGreaterThan(0);
        expect(envelope.text.length).toBeLessThan(text.length);
        expect(envelope.responseBytes).toBeLessThanOrEqual(budget);
        expect(wireBytes({ kind: 'inspect', inspect: envelope })).toBeLessThanOrEqual(budget);

        // A fixed part that cannot fit is reported as not fitting, so the caller publishes a bounded record of the
        // same kind instead of an oversized one.
        const fixedOnly = { text: '', charsOmitted: 0, responseBytes: 0 };
        expect(fitTextResponse(fixedOnly, 16, OUTCOME_WRAPPER_BYTES)).toBe(false);
    });

    test('a probe report is capped field by field, and its published figure bounds the envelope', async () => {
        // The report starts as the real one the layer publishes for a refused request, so the shape under test is the
        // published shape rather than a hand-written approximation of it.
        const base = await run('probe');
        if (base.kind !== 'probe') {
            throw new Error('expected a probe envelope, got ' + base.kind);
        }
        const report = base.probe;

        // Every variable field is pushed past its own allowance at once: the reason line and the canonical container
        // path past the per-record diagnostic allowance, the child-index path past its published maximum entry count.
        const bound = DEFAULT_ALLOWANCES.maxDiagnosticPayloadChars;
        report.reason = 'z'.repeat(bound + 500);
        report.containerPath = 'c'.repeat(bound + 500);
        report.domPath = Array.from({ length: 70 }, (_, index) => index);

        fitProbeReport(report, BUDGET, bound);

        expect(report.reason.length).toBe(bound);
        expect(report.reasonTruncated).toBe(true);
        if (report.containerPath === null) {
            throw new Error('the container path should have been capped, not dropped');
        }
        expect(report.containerPath.length).toBe(bound);
        expect(report.containerPathTruncated).toBe(true);
        if (report.domPath === null) {
            throw new Error('the child-index path should have been capped, not dropped');
        }
        expect(report.domPath.length).toBe(64);
        expect(report.domPathTruncated).toBe(true);

        // The independent encoder confirms the message really is no larger than the published figure, and the figure
        // is inside the budget.
        const measured = wireBytes({ kind: 'probe', probe: report });
        expect(measured).toBeLessThanOrEqual(report.responseBytes);
        expect(report.responseBytes).toBeLessThanOrEqual(BUDGET);
    });

    test('a probe report that cannot fit even when capped drops its variable fields and keeps the scalars', async () => {
        const base = await run('probe');
        if (base.kind !== 'probe') {
            throw new Error('expected a probe envelope, got ' + base.kind);
        }
        const report = base.probe;
        const bound = DEFAULT_ALLOWANCES.maxDiagnosticPayloadChars;
        report.reason = 'z'.repeat(bound);
        report.containerPath = 'c'.repeat(bound);
        report.domPath = Array.from({ length: 64 }, (_, index) => index);

        // A budget far below the fixed part: the three variable fields are dropped, and the fields that say what
        // happened - the code, the accounting, the allowances - survive untouched.
        const code = report.code;
        const entryAllowance = report.indexEntryAllowance;
        fitProbeReport(report, 64, bound);

        expect(report.reason).toBe('');
        expect(report.reasonTruncated).toBe(true);
        expect(report.containerPath).toBeNull();
        expect(report.containerPathTruncated).toBe(true);
        expect(report.domPath).toBeNull();
        expect(report.domPathTruncated).toBe(true);
        expect(report.code).toBe(code);
        expect(report.indexEntryAllowance).toBe(entryAllowance);
        expect(wireBytes({ kind: 'probe', probe: report })).toBeLessThanOrEqual(report.responseBytes);
    });

    test('an inspector view that exceeds the byte allowance is cut to bytes, not to characters', async () => {
        // 201 markup characters per paragraph, 200 paragraphs: the canonical text is inside the inspector's character
        // allowance, so the inspector is happy with it, and far outside the response budget, because the encoder
        // expands each of those characters to six bytes. A character bound alone would not notice.
        await open(markupDocument(200));
        const response = await run('inspect');
        if (response.kind !== 'inspect') {
            throw new Error('expected an inspect envelope, got ' + response.kind);
        }
        const inspect = response.inspect;
        expect(inspect.ok).toBe(true);
        expect(inspect.shownChars).toBeGreaterThan(0);
        expect(inspect.shownChars).toBeLessThan(inspect.totalChars);
        expect(inspect.truncated).toBe(true);
        expect(inspect.shownChars).toBe(inspect.text.length);
        expect(wireBytes(response)).toBeLessThanOrEqual(BUDGET);
    });

    test('a full diagnostic window is bounded as one response, with the shortfall reported', async () => {
        // Each refusal records one diagnostic whose detail is capped per field; the aggregate is what has to fit.
        for (let index = 0; index < 150; index += 1) {
            await run('open', envelopeWith(64));
        }
        const response = await run('diagnostics');
        if (response.kind !== 'diagnostics') {
            throw new Error('expected a diagnostics envelope, got ' + response.kind);
        }
        expect(response.diagnosticsTotal).toBeGreaterThan(response.diagnosticsRetained);
        expect(response.diagnosticsRetained).toBeGreaterThan(0);
        expect(response.diagnostics.length).toBe(response.diagnosticsRetained);
        expect(response.diagnosticsBytes).toBeLessThanOrEqual(BUDGET);
        expect(wireBytes(response)).toBeLessThanOrEqual(BUDGET);
    });

    test('a successful export keeps the canonical text whole and bounds only the response beside it', async () => {
        await open(asciiDocument(60, 'a'));
        const response = await run('export');
        if (response.kind !== 'export') {
            throw new Error('expected an export envelope, got ' + response.kind);
        }
        expect(response.ok).toBe(true);
        // The canonical text is the document, not a display of it: the response reports its full size and shows only
        // a preview, while the download carries the whole thing.
        expect(response.chars).toBeGreaterThan(EXPORT_PREVIEW_CHARS);
        expect(response.previewChars).toBe(EXPORT_PREVIEW_CHARS);
        expect(response.preview.length).toBe(EXPORT_PREVIEW_CHARS);
        expect(response.previewTruncated).toBe(true);
        // An ASCII canonical document costs one byte per character, so the two figures must agree exactly: the byte
        // count is the whole document, not the preview's worth of it.
        expect(response.bytes).toBe(response.chars);
        expect(response.bytes).toBe(utf8Bytes(response.preview) + (response.chars - response.previewChars));
        expect(wireBytes(response)).toBeLessThanOrEqual(BUDGET);
    });

    test('a failed or incomplete serialization never offers a download', async () => {
        // A session holding no document: the export has nothing complete to hand over.
        const response = await run('export');
        if (response.kind !== 'export') {
            throw new Error('expected an export envelope, got ' + response.kind);
        }
        expect(response.ok).toBe(false);
        expect(response.downloadUrl).toBe(null);
        expect(response.bytes).toBe(0);
        expect(response.preview).toBe('');
        expect(response.previewChars).toBe(0);
    });

    test('a refused document leaves the previous export untouched rather than replacing it with a stale one', async () => {
        await open(asciiDocument(2, 'a'));
        const good = await run('export');
        await run('open', envelopeWith(8));
        const afterRefusal = await run('export');
        if (good.kind !== 'export' || afterRefusal.kind !== 'export') {
            throw new Error('expected two export envelopes');
        }
        expect(good.ok).toBe(true);
        expect(afterRefusal.ok).toBe(true);
        expect(afterRefusal.chars).toBe(good.chars);
        expect(afterRefusal.bytes).toBe(good.bytes);
    });
});

describe('the measurement itself (CP0 C03)', () => {

    test('the independent encoder and the layer\'s measurement agree on adversarial payloads', () => {
        const payloads = [
            '',
            'plain ascii',
            'a"b\\c',
            '<b>&</b>',
            "it's",
            'é',
            'clap 👏 end',
            'tab\there\nnewline',
            'zero\u0000char',
            'lone high surrogate',
        ];
        for (const payload of payloads) {
            expect(wireBytes(payload), `the payload ${JSON.stringify(payload)}`).toBe(serializedBytes(payload));
        }
        // And on whole records, so the wrapper accounting is not a separate guess.
        const record = { kind: 'refusal', code: 'playground.commandUnknown', detail: '<x>', detailTruncated: true };
        expect(wireBytes(record)).toBe(serializedBytes(record));
        expect(wireBytes({ kind: 'outcome', outcome: record }))
            .toBe(serializedBytes({ kind: 'outcome', outcome: record }));
    });
});

// ---------------------------------------------------------------------------
// The independent measurement.
//
// The host serializes a browser-to-host response with a JSON encoder that renders `<`, `>`, `&`, `'`, every control
// character without a short form, and every non-ASCII character as a six-byte `\uXXXX` escape, while a quote and a
// backslash keep a two-byte JSON escape. This is written from that specification rather than from the browser layer's
// helper. It is a conservative encoded-byte estimate of the JSON payload; it is not a measurement of the transport
// framing around that payload, and it is not claimed to be.
// ---------------------------------------------------------------------------

const SHORT_FORM = new Set([0x08, 0x09, 0x0a, 0x0c, 0x0d, 0x22, 0x5c]);

function stringBytes(text: string): number {
    let bytes = 0;
    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);
        if (SHORT_FORM.has(unit)) {
            bytes += 2;
        } else if (unit < 0x20 || unit === 0x26 || unit === 0x27 || unit === 0x3c || unit === 0x3e || unit >= 0x80) {
            bytes += 6;
        } else {
            bytes += 1;
        }
    }
    return bytes;
}

function wireBytes(value: unknown): number {
    if (value === null) {
        return 4;
    }
    if (typeof value === 'number') {
        return String(value).length;
    }
    if (typeof value === 'boolean') {
        return value ? 4 : 5;
    }
    if (typeof value === 'string') {
        return 2 + stringBytes(value);
    }
    if (Array.isArray(value)) {
        let bytes = 2;
        for (let index = 0; index < value.length; index += 1) {
            if (index > 0) {
                bytes += 1;
            }
            bytes += wireBytes(value[index]);
        }
        return bytes;
    }
    const record = value as Record<string, unknown>;
    let bytes = 2;
    let members = 0;
    for (const key of Object.keys(record)) {
        const member = record[key];
        if (member === undefined || typeof member === 'function') {
            continue;
        }
        if (members > 0) {
            bytes += 1;
        }
        bytes += 2 + stringBytes(key) + 1 + wireBytes(member);
        members += 1;
    }
    return bytes;
}

function utf8Bytes(text: string): number {
    let bytes = 0;
    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);
        if (unit < 0x80) {
            bytes += 1;
        } else if (unit < 0x800) {
            bytes += 2;
        } else if (unit >= 0xd800 && unit <= 0xdbff) {
            if (index + 1 < text.length) {
                index += 1;
            }
            bytes += 4;
        } else {
            bytes += 3;
        }
    }
    return bytes;
}
