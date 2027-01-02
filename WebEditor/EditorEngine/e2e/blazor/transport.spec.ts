import { test, expect } from '@playwright/test';
import process from 'node:process';

// WE-M1.6-A (WP6, A-4 and A-6): the production browser adapter driven through the live Blazor host.
//
// The report each case publishes carries two halves. `browser` is what the served browser artifact observed about
// its own transfers, including the byte length of every record it put on the wire under its own encoder; `transport`
// is what the .NET host measured about the messages it actually sent, serialized with its own JSON encoder. A browser-only
// simulation could not produce the second half, which is why this lane exists at all: the sizes below are the sizes a
// real Blazor message carried. The two encoders escape differently, so each direction is counted by the encoder that
// produced it rather than by a re-encoding of the other's bytes.

const baseUrl = process.env.BLAZOR_INTEROP_URL ?? 'http://127.0.0.1:8123';

const engineMarker = '@marbletree/webeditor-engine@2.0.0+WE-M1.3';

// The accepted response allowance: 64 KiB by default, 4 KiB as the smallest supported value. Neither is widened
// anywhere, and the measurements below are taken against them.
const defaultAllowance = 65_536;
const minimumAllowance = 4_096;

type TransportReport = {
    verificationCase: string;
    browser: Record<string, unknown>;
    transport: {
        hostMessages: number;
        hostMaxBytes: number;
        allowanceBytes: number;
        hostOverAllowance: number;
        // WE-M1.6-A-R1 (C04): the host's own serialized-argument measurement split by the allowance in force when each
        // message crossed, so the two allowances a case can pass through are reported apart from one another.
        hostBuckets: Record<string, { messages: number; maxBytes: number; overAllowance: number }>;
        rootCount: number;
        // WE-M1.6-A-R1 (F-A07): what this host reassembled from the export chunk messages it received, and what it
        // then put back through an import of its own. These are the .NET side's own figures, not the browser's.
        exportReadbacks: Array<{
            transferId: string;
            chunks: number;
            orderOk: boolean;
            bytes: number;
            digest: string;
            browserBytes: number;
            browserDigest: string;
            matches: boolean;
            recoveryOnly: boolean;
            terminalOk: boolean;
            editedSinceLoad: boolean;
        }>;
        exportReadbackCount: number;
        exportReadbacksMatch: boolean;
        hostImportChunks: number;
        hostImportDeclaredBytes: number;
        hostImportDeclaredDigest: string;
        hostImportAccepted: boolean;
        hostImportCommitOk: boolean;
        hostImportCommitCode: string;
        // WE-M1.6-A-R1 (C02): the persistence acknowledgment this host only sends after it has validated the export
        // it received, with the byte count and digest it measured for itself.
        persistenceAckSent: boolean;
        persistenceAckOk: boolean;
        persistenceAckDirty: boolean;
        persistenceAckDirtyBefore: boolean;
        persistenceAckCorruptRefused: boolean;
        persistenceAckCorruptKeptDirty: boolean;
        persistenceAckTransferId: string;
        persistenceAckEditor: string;
        // The contract's other branch: a state established by loading and unchanged since is attested by the host on
        // its own knowledge rather than on an ordinary export, and is reported apart from the qualified leg.
        attestationAckSent: boolean;
        attestationAckOk: boolean;
        attestationAckTransferId: string;
    };
};

async function openPage(page: import('@playwright/test').Page): Promise<void> {
    await page.goto(`${baseUrl}/engine-interop`, { waitUntil: 'domcontentloaded' });

    const ping = page.locator('[data-role="engine-ping"]');
    await expect(ping, 'the page must have imported the published engine module').toHaveText(engineMarker, { timeout: 30_000 });

    const trigger = page.locator('button[data-role="engine-transport"]');
    await expect(trigger.first(), 'the served browser artifact must be imported before a transport case can run')
        .toBeEnabled({ timeout: 30_000 });
}

async function runTransport(page: import('@playwright/test').Page, caseName: string): Promise<TransportReport> {
    await page.locator(`button[data-role="engine-transport"][data-case="${caseName}"]`).click();

    const report = page.locator(`[data-role="engine-transport-report"][data-case="${caseName}"]`);
    await expect(report, 'the host must publish a measured envelope for the case').not.toHaveText('', { timeout: 60_000 });

    const parsed = JSON.parse((await report.textContent()) ?? '{}') as TransportReport;

    // The measured envelope is the evidence A-6 asks for, so it is printed rather than only asserted against: the
    // completion record quotes these figures, and a run that did not produce them cannot have passed this lane.
    process.stdout.write(`[transport-envelope] ${JSON.stringify(parsed.transport)}\n`);
    process.stdout.write(`[transport-browser] ${JSON.stringify(parsed.browser)}\n`);

    // WE-M1.6-A-R1 (C04): the complete protocol frames are checked and printed for every case, at the boundary of
    // whichever allowance was in force when each frame crossed.
    checkFrames(parsed);
    checkSerializedBuckets(parsed);

    return parsed;
}

function numberIn(record: Record<string, unknown>, key: string): number {
    return Number(record[key]);
}

// WE-M1.6-A-R1 (C04): the third measurement level. `transport.hostMaxBytes` is the serialized argument array the host
// encoded, and `browser.wireMaxBytes` is the serialized response record the browser encoded - neither is the whole
// message. `frameHost` and `frameBrowser` are the complete interop protocol frames as the transport actually framed
// them, recorded by the page's own recorder, bucketed by the response allowance in force when each crossed. A
// maximum reached at the 64 KiB default is therefore never credited to a transfer that ran at the 4 KiB minimum.
type FrameBucket = { messages: number; maxBytes: number; overAllowance: number };

function framesOf(report: TransportReport, key: 'frameHost' | 'frameBrowser'): Array<[number, FrameBucket]> {
    const buckets = (report.browser[key] ?? {}) as Record<string, FrameBucket>;
    return Object.entries(buckets)
        .map(([allowance, bucket]) => [Number(allowance), bucket] as [number, FrameBucket])
        .sort((left, right) => left[0] - right[0]);
}

function checkFrames(report: TransportReport): void {
    process.stdout.write(`[wire-frames] ${JSON.stringify({
        case: report.verificationCase,
        transport: report.browser['frameTransport'],
        host: report.browser['frameHost'],
        browser: report.browser['frameBrowser'],
    })}\n`);

    for (const key of ['frameHost', 'frameBrowser'] as const) {
        const buckets = framesOf(report, key);
        expect(buckets.length, `the recorder saw no ${key} frames for ${report.verificationCase}`).toBeGreaterThan(0);
        let measured = 0;
        for (const [allowance, bucket] of buckets) {
            if (allowance === 0) {
                // Frames that crossed before any transfer began are the transport's own bookkeeping, not chunk
                // messages, so there is no transfer boundary for them to sit inside.
                continue;
            }
            measured += 1;
            expect(bucket.overAllowance, `${key} frame crossed the ${allowance}-byte boundary in ${report.verificationCase}`)
                .toBe(0);
            expect(bucket.maxBytes, `${key} frame maximum exceeded the ${allowance}-byte boundary in force`)
                .toBeLessThanOrEqual(allowance);
        }
        expect(measured, `no frame in ${report.verificationCase} crossed while a transfer allowance was in force`)
            .toBeGreaterThan(0);
    }
}

// WE-M1.6-A-R1 (C04): the second measurement level, split the same way as the frames. `transport.hostBuckets` counts
// the argument arrays this host serialized and `browser.wireBuckets` the response records the browser serialized, each
// bucketed by the response allowance in force when the record crossed. A maximum from the 64 KiB default is therefore
// never attributed to a transfer that ran at the 4 KiB minimum.
function checkSerializedBuckets(report: TransportReport): void {
    const directions: [string, Record<string, FrameBucket>][] = [
        ['host', report.transport.hostBuckets],
        ['browser', (report.browser['wireBuckets'] ?? {}) as Record<string, FrameBucket>],
    ];

    for (const [direction, buckets] of directions) {
        const entries = Object.entries(buckets).sort((left, right) => Number(left[0]) - Number(right[0]));
        expect(entries.length, `no ${direction} serialized-message buckets for ${report.verificationCase}`).toBeGreaterThan(0);
        for (const [allowance, bucket] of entries) {
            expect(
                bucket.overAllowance,
                `${direction} ${bucket.maxBytes}B serialized message over the ${allowance}-byte allowance in ${report.verificationCase}`,
            ).toBe(0);
            process.stdout.write(
                `[transport-envelope] ${report.verificationCase} ${direction} allowance=${allowance} ` +
                `messages=${bucket.messages} maxBytes=${bucket.maxBytes}\n`,
            );
        }
    }
}

// WE-M1.6-A-R1 (C02): the receiving side only acknowledges persistence for an export it has itself reassembled and
// validated, and only for the instance that produced that export. Two branches of the contract are reported apart from
// one another: the qualified leg, for a state the person had edited, which needs a completed ordinary export of that
// same state and is checked against the receiver's own figures; and the attestation leg, for a state that was only ever
// loaded, which the host may attest on its own knowledge. A `false` expectation is the rule refusing to acknowledge
// rather than an acknowledgment that was never attempted by accident.
function checkPersistenceAck(report: TransportReport, qualified: boolean, attested: boolean): void {
    if (!qualified) {
        expect(report.transport.persistenceAckSent,
            `${report.verificationCase} acknowledged persistence without a validated ordinary export of an edited state`)
            .toBe(false);
    } else {
        const acknowledged = report.transport.exportReadbacks
            .find((readback) => readback.transferId === report.transport.persistenceAckTransferId);
        expect(acknowledged, 'the acknowledged export is not one this host reassembled').not.toBeUndefined();
        expect(acknowledged?.matches, 'an export this host did not validate was acknowledged').toBe(true);
        expect(acknowledged?.terminalOk, 'an export the browser did not complete was acknowledged').toBe(true);
        expect(acknowledged?.recoveryOnly, 'a recovery-only export was acknowledged as persistence').toBe(false);
        expect(acknowledged?.editedSinceLoad, 'the acknowledgment was aimed at a document nobody had edited').toBe(true);

        expect(report.transport.persistenceAckDirtyBefore, 'the acknowledged instance held no unsaved work').toBe(true);
        expect(report.transport.persistenceAckCorruptRefused, 'a receiver figure mismatch was accepted as persistence')
            .toBe(true);
        expect(report.transport.persistenceAckCorruptKeptDirty, 'the refused acknowledgment cleared the dirty state')
            .toBe(true);
        expect(report.transport.persistenceAckOk, 'the receiver-qualified acknowledgment was refused').toBe(true);
        expect(report.transport.persistenceAckDirty, 'the qualified acknowledgment did not clear the dirty state')
            .toBe(false);
    }

    if (!attested) {
        expect(report.transport.attestationAckSent,
            `${report.verificationCase} attested a document that was not a validated unchanged load`).toBe(false);
        return;
    }

    const loaded = report.transport.exportReadbacks
        .find((readback) => readback.transferId === report.transport.attestationAckTransferId);
    expect(loaded, 'the attested export is not one this host reassembled').not.toBeUndefined();
    expect(loaded?.matches, 'an export this host did not validate was attested').toBe(true);
    expect(loaded?.terminalOk, 'an attestation was made for an export the browser did not complete').toBe(true);
    expect(loaded?.recoveryOnly, 'a recovery-only export was attested as persistence').toBe(false);
    expect(loaded?.editedSinceLoad, 'an edited state was attested rather than qualified').toBe(false);
    expect(report.transport.attestationAckOk, 'the loaded-document attestation was refused').toBe(true);
}

// --- A-1/A-2: one shared browser implementation, one engine module, independent per-instance state ---

test('two adapter instances claim their own roots and hold independent documents under one engine module', async ({ page }) => {
    test.setTimeout(120_000);
    await openPage(page);

    const report = await runTransport(page, 'transport-identity');
    const observed = report.browser;

    expect(observed['instanceIdsDiffer'], 'each instance mints its own instance identity').toBe(true);
    expect(String(observed['frameTransport']), 'the lane must have measured real transport frames').toContain('websocket');
    expect(observed['rootNamesDiffer'], 'each instance claims its own root').toBe(true);
    expect(observed['tokensDiffer'], 'each instance owns its own change token').toBe(true);
    expect(observed['attachedBoth'], 'both instances attach through the shared layer').toBe(true);
    expect(observed['authorizedBoth'], 'the host authorizes the editing mode per instance').toBe(true);

    // The documents are the two different ones this case loaded, and each export carries only its own instance's.
    expect(observed['firstDocumentInFirstExport']).toBe(true);
    expect(observed['secondDocumentInSecondExport']).toBe(true);
    expect(observed['independentDocuments']).toBe(true);
    expect(observed['exportDigestsDiffer']).toBe(true);

    // The page reads the registered root count through its own engine module reference: the two roots the harness
    // claimed are visible there only because page, harness and browser artifact resolved to one engine module.
    expect(report.transport.rootCount, 'one engine module, two claimed roots').toBe(2);
    expect(report.transport.hostMessages, 'the host drove the transfers').toBeGreaterThan(0);
    expect(report.transport.hostOverAllowance).toBe(0);
    expect(numberIn(observed, 'wireMessages'), 'the browser put records on the wire too').toBeGreaterThan(0);
    expect(numberIn(observed, 'wireOverAllowance'), 'and none of them crossed the allowance').toBe(0);
});

// --- A-7: the production adapter is driven without a single Playground module being loaded ---

test('the production adapter reaches a document state with nothing under playground/ loaded', async ({ page }) => {
    test.setTimeout(120_000);

    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));

    await openPage(page);
    const report = await runTransport(page, 'transport-identity');

    // The harness imports the browser artifact through its fingerprinted URL, so the assertion matches the asset
    // directory rather than a literal filename.
    const browserAsset = requested.find((url) => url.includes('/js/browser/') && url.endsWith('.mjs'));
    expect(browserAsset, `the page must obtain the adapter from the shared browser artifact; requests were ${requested.join(' | ')}`).toBeTruthy();
    expect(requested.some((url) => url.includes('/js/playground/')), 'no Playground driver may be reachable').toBe(false);
    expect(requested.some((url) => url.includes('/playground')), 'no Playground route may be reachable').toBe(false);

    // A document state, reached through the production adapter alone: both instances committed and exported their own
    // canonical bytes, which is only observable because the adapter — not a Playground module — owns the session.
    const observed = report.browser;
    expect(observed['attachedBoth']).toBe(true);
    expect(observed['independentDocuments']).toBe(true);
    expect(numberIn(observed, 'wireMessages'), 'the adapter put its own records on the wire').toBeGreaterThan(0);
});

// --- A-6: Unicode and escaping-heavy payloads across the smallest supported allowance ---

test('an escaping-heavy document crosses the minimum response allowance without losing a character', async ({ page }) => {
    test.setTimeout(120_000);
    await openPage(page);

    const report = await runTransport(page, 'transport-unicode');
    const observed = report.browser;

    expect(numberIn(observed, 'allowanceBytes'), 'this case runs at the 4 KiB minimum').toBe(minimumAllowance);
    expect(numberIn(observed, 'chunkCount'), 'the payload must be split by the derived capacity').toBeGreaterThan(1);
    expect(numberIn(observed, 'maxMessageBytes'), 'the browser\'s own plan bound').toBeLessThanOrEqual(minimumAllowance);

    // The host's measurement, not the browser's estimate. This case runs at two allowances - the 4 KiB minimum on one
    // instance and the 64 KiB default on the re-import instance - so each message is checked against the allowance of
    // the transfer that produced it rather than against one figure.
    expect(report.transport.allowanceBytes, 'the tightest allowance this case reached').toBe(minimumAllowance);
    expect(report.transport.hostMaxBytes, 'the host really did carry chunk-sized messages').toBeGreaterThan(0);
    expect(report.transport.hostOverAllowance, 'no host message crossed its transfer allowance').toBe(0);

    expect(numberIn(observed, 'wireMaxBytes'), 'the largest browser-produced message').toBeGreaterThan(0);
    expect(numberIn(observed, 'wireOverAllowance'), 'no browser message crossed its transfer allowance').toBe(0);

    expect(observed['reimportOk'], 'the bytes came back through a second instance').toBe(true);
    expect(observed['canonicalStableAcrossInstances'], 'the canonical bytes are byte-stable across instances').toBe(true);
    expect(observed['unicodeSurvived'], 'astral pairs and multi-byte runs survive the chunk boundaries').toBe(true);
    expect(observed['escapingSurvived'], 'the characters the host encoder expands survive').toBe(true);

    // WE-M1.6-A-R1 (F-A07): the host reassembled the export chunk messages it received, in order, and its own byte
    // count and digest match the browser's canonical capture. These are the .NET side's arithmetic over the bytes
    // that actually crossed the transport, not a figure the browser reported about itself.
    expect(report.transport.exportReadbackCount, 'the host received no export chunks to reassemble').toBeGreaterThan(0);
    expect(report.transport.exportReadbacksMatch, 'the host readback does not match the browser capture').toBe(true);
    for (const readback of report.transport.exportReadbacks) {
        expect(readback.orderOk, `export chunks for ${readback.transferId} arrived out of order`).toBe(true);
        expect(readback.bytes).toBe(readback.browserBytes);
        expect(readback.digest).toBe(readback.browserDigest);
    }

    // WE-M1.6-A-R1 (F-A07): the host then put those received bytes back through an import of its own at the allowance
    // in force. Only the host can know this succeeded, so the report says so.
    expect(report.transport.hostImportAccepted, 'the host did not accept its own readback as an import').toBe(true);
    expect(report.transport.hostImportCommitOk, 'the host could not commit its own readback').toBe(true);
    expect(report.transport.hostImportChunks).toBeGreaterThan(0);

    // WE-M1.6-A-R1 (C02): this host validated the export it received, but neither export in this case was taken from a
    // state the person had edited, so the qualified leg puts nothing through; the unchanged loads are the contract's
    // attestation instead.
    checkPersistenceAck(report, false, true);
});

// --- A-8/A-9: typed refusals, and the document that stays in force throughout ---

test('truncated, reordered, oversized, corrupted, cancelled, stale and identical transfers are refused by name', async ({ page }) => {
    test.setTimeout(180_000);
    await openPage(page);

    const report = await runTransport(page, 'transport-refusals');
    const observed = report.browser;
    const results = (observed['results'] ?? []) as Array<Record<string, unknown>>;
    const codes = results.map((result) => String(result['code'] ?? ''));

    // Each fault is named by the outcome it produced rather than collapsing into one generic failure.
    expect(codes).toContain('transferIncomplete');
    expect(codes).toContain('chunkOutOfOrder');
    expect(codes).toContain('aggregateBytesExceeded');
    expect(codes).toContain('digestMismatch');
    expect(codes).toContain('staleExpectedToken');
    expect(codes).toContain('identicalReplacement');

    // WE-M1.6-A-R1 (F-A01): the replacement authorization itself is enforced on the live path. A replacement of the
    // document in force that names no document state is refused, and a replacement that names the current state but
    // does not declare the discard of a document holding unsaved work is refused separately.
    expect(codes, 'a replacement must name the document state it replaces').toContain('replacementUnauthorized');
    expect(codes, 'replacing a dirty document requires a declared discard').toContain('discardUnauthorized');

    // The cancellation is an outcome of its own: the transfer retires and publishes nothing, which is why the token
    // in force is still the one the last accepted commit minted.
    expect(codes).toContain('transferRetired');

    // None of the refusals moved the document: the token in force is still the one the last accepted commit minted.
    expect(observed['tokenEqualsLastCommit'], 'a refused replacement leaves the document in force').toBe(true);

    // Every transfer in this case runs at the 4 KiB minimum, so both directions' largest message is a measurement against
    // that smallest supported allowance rather than a figure averaged over the case.
    expect(report.transport.allowanceBytes).toBe(minimumAllowance);
    expect(report.transport.hostMaxBytes).toBeLessThanOrEqual(minimumAllowance);
    expect(report.transport.hostOverAllowance).toBe(0);
    expect(numberIn(observed, 'wireAllowance')).toBe(minimumAllowance);
    expect(numberIn(observed, 'wireMaxBytes')).toBeLessThanOrEqual(minimumAllowance);
    expect(numberIn(observed, 'wireOverAllowance')).toBe(0);
});

// --- A-7/A-10: ordinary export bound, recovery export, and browser-local recovery with no host connection ---

test('an oversized document is refused by ordinary export, recovered by recovery export, and recoverable with the host gone', async ({ page }) => {
    test.setTimeout(120_000);
    await openPage(page);

    const report = await runTransport(page, 'transport-recovery');
    const observed = report.browser;

    expect(observed['ordinaryRefused'], 'an ordinary export above the re-import allowance refuses').toBe(true);
    expect(numberIn(observed, 'ordinaryLimit'), 'the bound is the tightened re-import allowance, not a new one').toBe(8_192);
    expect(observed['recoveryOk'], 'the same bytes are handed out for recovery').toBe(true);
    expect(observed['recoveryOnly'], 'the recovery capture says what it is').toBe(true);
    expect(numberIn(observed, 'recoveryBytes'), 'the recovered bytes are above the ordinary bound').toBeGreaterThan(8_192);

    // The bytes are recovered inside the browser, and they are the same bytes the export handed out.
    expect(observed['localRecoveryOk'], 'recovery needs no active host connection').toBe(true);
    expect(observed['localRecoveryEqualsExportBytes'], 'recovery preserves the exact canonical bytes').toBe(true);

    // Definitive connection loss suspends editing, retains the state, and does not pretend the document is saved.
    expect(observed['suspendedWhileLost'], 'editing is suspended while the host is unreachable').toBe(true);
    expect(observed['connectionReportedLost']).toBe(true);
    expect(observed['dirtyStillTrue'], 'recovery never falsely clears a dirty state').toBe(true);

    // WE-M1.6-A-R1 (C02): a recovery-only capture is never acknowledged as persistence, whatever the receiver measured,
    // so this case sends no acknowledgment at all.
    checkPersistenceAck(report, false, false);

    // This case runs entirely on the instance whose response allowance is the 4 KiB minimum, so the recovery bytes
    // crossed the wire in messages measured against the smallest supported allowance.
    expect(report.transport.allowanceBytes).toBe(minimumAllowance);
    expect(report.transport.hostMaxBytes).toBeLessThanOrEqual(minimumAllowance);
    expect(report.transport.hostOverAllowance).toBe(0);
    expect(numberIn(observed, 'wireMaxBytes')).toBeLessThanOrEqual(minimumAllowance);
    expect(numberIn(observed, 'wireOverAllowance')).toBe(0);

    // WE-M1.6-A-R1 (F-A07) item 6: the host acknowledging the exact token a recovery-only export handed out is refused,
    // and the dirty state survives that acknowledgment. Bytes that were never stored cannot clear a dirty document,
    // even when the host names the right token.
    expect(String(observed['recoveryToken'] ?? ''), 'the recovery export named a token for the host to acknowledge').not.toBe('');
    expect(observed['recoveryAcknowledgmentRefused'], 'a recovery-only export was acknowledged as persistence').toBe(true);
    expect(observed['dirtyAfterRecoveryAcknowledgment'], 'the dirty state was cleared by unrecovered bytes').toBe(true);
});

// --- WE-M1.6-A-R1 (F-A07): editing-driven growth across the ordinary export boundary ---

test('a document that grows past the ordinary export bound by editing refuses atomically and recovers exactly', async ({ page }) => {
    test.setTimeout(180_000);
    await openPage(page);

    // The load phase captures the document inside the 8 KiB ordinary export bound the instance carries, so the
    // boundary the export phase crosses is one the page's own typing caused rather than one the document was loaded
    // past. This is the case the accepted evidence did not previously exercise.
    const load = await runTransport(page, 'growth-load');
    const loaded = load.browser;

    expect(loaded['loadedOk'], 'the document loaded through the transport').toBe(true);
    expect(numberIn(loaded, 'loadedBytes'), 'the declared payload is the document, not a summary').toBeGreaterThan(6_000);
    expect(loaded['baselineOk'], 'the ordinary export succeeds before any editing').toBe(true);
    expect(loaded['baselineWithinOrdinaryBound'], 'the pre-edit capture starts inside the ordinary bound').toBe(true);
    expect(numberIn(loaded, 'baselineBytes'), 'and is genuinely close to it').toBeGreaterThan(6_000);

    // A real keystroke sequence in a real browser: the caret is placed by a click into the rendered document and the
    // text is inserted by the page, so the growth is editing rather than a second, larger load.
    const paragraph = page.locator('#we-transport-d p');
    await expect(paragraph, 'the loaded document must be rendered before it can be edited').toHaveCount(1, { timeout: 30_000 });
    // The centre of the paragraph, not a point 8 px below its top: this document wraps to more than a viewport of
    // lines, and the application's sticky header sits over the top of the viewport once the paragraph is scrolled
    // into view. The caret still lands inside the text either way.
    await paragraph.click();
    await page.keyboard.insertText('grown'.repeat(400));

    const report = await runTransport(page, 'growth-export');
    const observed = report.browser;

    // The ordinary export now refuses, and it refuses by name and by measurement rather than by truncation.
    expect(observed['ordinaryRefused'], 'an ordinary export above the ordinary bound refuses').toBe(true);
    expect(numberIn(observed, 'ordinaryLimit'), 'the bound is the tightened ordinary export bound').toBe(8_192);
    expect(observed['grewPastOrdinaryBound'], 'the edited document really is above that bound').toBe(true);
    expect(numberIn(observed, 'ordinaryBytes'), 'and the refusal reports the bytes it measured').toBeGreaterThan(8_192);

    // The refusal is atomic: it plans no messages at all, so the receiving side was handed nothing for the export it
    // refused. The only export this case delivered chunks for is the recovery export.
    expect(observed['ordinaryPlannedNoChunks'], 'a refused ordinary export still handed out chunks').toBe(true);

    // Browser-local recovery returns the exact canonical bytes under the recovery path.
    expect(observed['recoveryOk'], 'the same bytes are handed out for recovery').toBe(true);
    expect(observed['recoveryOnly'], 'the recovery capture says what it is').toBe(true);
    expect(observed['recoveryAboveOrdinaryBound'], 'the recovered bytes are above the ordinary bound').toBe(true);
    expect(numberIn(observed, 'recoveryChunkCount'), 'and crossed the wire in more than one message').toBeGreaterThan(1);

    // WE-M1.6-A-R1 (F-A07) item 2: the .NET host reassembled those recovery chunk messages in order, computed its own
    // byte count and digest, and put them back through an import of its own. The host is the only party that can know
    // this completed, so the report says so.
    expect(report.transport.exportReadbackCount, 'the host received no export chunks to reassemble').toBeGreaterThan(0);
    expect(report.transport.exportReadbacksMatch, 'the host readback does not match the browser capture').toBe(true);
    for (const readback of report.transport.exportReadbacks) {
        expect(readback.orderOk, `export chunks for ${readback.transferId} arrived out of order`).toBe(true);
        expect(readback.bytes).toBe(readback.browserBytes);
        expect(readback.digest).toBe(readback.browserDigest);
    }
    expect(observed['hostReimportOk'], 'the host could not put its own readback back through an import').toBe(true);

    // WE-M1.6-A-R1 (F-A07) item 7: browser-local recovery with no host connection at all, and the recovered bytes are
    // the same bytes the host had received.
    expect(observed['localRecoveryOk'], 'recovery needs no active host connection').toBe(true);
    expect(observed['recoveredWithHostDisconnected'], 'and the host really was disconnected for it').toBe(true);
    expect(observed['localRecoveryEqualsHostReadback'], 'recovery returns the exact bytes the host received').toBe(true);

    // WE-M1.6-A-R1 (C02): a recovery-only capture is never acknowledged as persistence, whatever the receiver measured,
    // so this case sends no acknowledgment at all.
    checkPersistenceAck(report, false, false);

    // The growth case runs on the instance at the 4 KiB minimum response allowance, so the recovery bytes crossed in
    // messages measured against the smallest supported allowance.
    expect(report.transport.allowanceBytes).toBe(minimumAllowance);
    expect(report.transport.hostMaxBytes).toBeLessThanOrEqual(minimumAllowance);
    expect(report.transport.hostOverAllowance).toBe(0);
    expect(numberIn(observed, 'wireMaxBytes')).toBeLessThanOrEqual(minimumAllowance);
    expect(numberIn(observed, 'wireOverAllowance')).toBe(0);
});

// --- A-11: resource retirement, and receipts that stay bounded without inventing an outcome ---

test('retired transfers hold nothing and an over-budget receipt history reports an unknown outcome', async ({ page }) => {
    test.setTimeout(180_000);
    await openPage(page);

    const report = await runTransport(page, 'transport-retirement');
    const observed = report.browser;

    expect(numberIn(observed, 'retainedReceipts'), 'the receipt history is bounded by the instance allowance').toBe(4);
    expect(observed['oldestReceiptUnknown'], 'an expired receipt is not an invented success').toBe(true);
    expect(observed['oldestReceiptReason'], 'and it says why').toBe('retired');
    expect(observed['newestReceiptFound'], 'a retained receipt still reconciles').toBe(true);

    const retirement = (observed['retirementStep'] ?? {}) as Record<string, unknown>;
    expect(numberIn(retirement, 'retainedChunks'), 'the in-flight buffers were released while chunks remained').toBe(2);
    expect(retirement['code'], 'the chunk that arrives afterwards is refused as unknown, not appended').toBe('transferUnknown');

    // Again a single-allowance case: the receipt history and the retirement both happened at the 4 KiB minimum.
    expect(report.transport.allowanceBytes).toBe(minimumAllowance);
    expect(report.transport.hostMaxBytes).toBeLessThanOrEqual(minimumAllowance);
    expect(report.transport.hostOverAllowance).toBe(0);
    expect(numberIn(observed, 'wireMaxBytes')).toBeLessThanOrEqual(minimumAllowance);
    expect(numberIn(observed, 'wireOverAllowance')).toBe(0);
});

// --- A-4: the four representative workloads, edited by a real keystroke between load and export ---

async function runWorkload(page: import('@playwright/test').Page, shape: string, chars: number): Promise<{
    load: TransportReport;
    export: TransportReport;
}> {
    await openPage(page);

    const load = await runTransport(page, `workload-${shape}${chars}-load`);

    // A real keystroke in a real browser: the caret is placed by a click into the rendered document, and the
    // character is typed by the browser. Nothing here calls into the editing layer directly.
    const paragraph = page.locator('#we-transport-a p');
    await expect(paragraph, 'the loaded document must be rendered before it can be edited').toHaveCount(1, { timeout: 30_000 });
    // The centre of the paragraph: these documents wrap to more than a viewport of lines, and the application's
    // sticky header sits over the top of the viewport once a paragraph that tall is scrolled into view.
    await paragraph.click();
    await page.keyboard.type('X');

    const exported = await runTransport(page, `workload-${shape}${chars}-export`);
    return { load, export: exported };
}

for (const shape of ['sparse', 'formatted'] as const) {
    for (const chars of [30_000, 60_000] as const) {
        test(`${shape} ${chars}-character document loads, edits, exports and re-imports through the live host`, async ({ page }) => {
            test.setTimeout(180_000);
            const { load, export: report } = await runWorkload(page, shape, chars);

            const loaded = load.browser;
            expect(loaded['loadedOk'], 'the document loaded through the transport').toBe(true);
            expect(numberIn(loaded, 'allowanceBytes'), 'the default response allowance is in force').toBe(defaultAllowance);
            expect(numberIn(loaded, 'maxMessageBytes'), 'the browser planned its chunks inside that allowance').toBeLessThanOrEqual(defaultAllowance);
            expect(numberIn(loaded, 'chunkCount'), 'the document is split as its own plan says').toBeGreaterThanOrEqual(1);
            expect(numberIn(loaded, 'canonicalBytesBeforeEdit'), 'the canonical bytes are the document, not a summary').toBeGreaterThan(chars);
            expect(load.transport.hostMaxBytes).toBeLessThanOrEqual(defaultAllowance);
            expect(load.transport.hostOverAllowance).toBe(0);
            expect(numberIn(loaded, 'wireMaxBytes'), 'the browser messages fit the same allowance').toBeLessThanOrEqual(defaultAllowance);
            expect(numberIn(loaded, 'wireOverAllowance')).toBe(0);

            const observed = report.browser;
            expect(observed['typedCharInExport'], 'the typed character is in the exported bytes').toBe(true);
            expect(observed['editReflectedInExport'], 'the export is one byte longer than the pre-edit capture').toBe(true);
            expect(observed['tokenMovedByEdit'], 'the edit minted a new change token').toBe(true);
            expect(observed['reimportOk'], 'the exported bytes went back through a second instance').toBe(true);
            expect(observed['canonicalStableAcrossInstances'], 'and came back byte-identical').toBe(true);
            expect(observed['dirtyStillTrue'], 'an export is not persistence').toBe(true);
            expect(observed['unexportedEditsCleared'], 'the exported state is recorded as exported').toBe(true);
            expect(report.transport.hostMaxBytes).toBeLessThanOrEqual(defaultAllowance);
            expect(report.transport.hostOverAllowance).toBe(0);
            expect(numberIn(observed, 'wireMaxBytes'), 'the browser messages fit the same allowance').toBeLessThanOrEqual(defaultAllowance);
            expect(numberIn(observed, 'wireOverAllowance')).toBe(0);
            expect(report.transport.rootCount, 'the workload used three independent instances').toBe(3);

            // WE-M1.6-A-R1 (F-A07): the host reassembled the export chunk messages for this workload, in order, and
            // its own byte count and digest match the browser's post-edit canonical capture. The typed character is
            // therefore present in the bytes the host actually received, not merely in a figure the browser claimed.
            expect(report.transport.exportReadbackCount, 'the host received no export chunks to reassemble').toBeGreaterThan(0);
            expect(report.transport.exportReadbacksMatch, 'the host readback does not match the browser capture').toBe(true);
            for (const readback of report.transport.exportReadbacks) {
                expect(readback.orderOk, `export chunks for ${readback.transferId} arrived out of order`).toBe(true);
                expect(readback.bytes).toBe(readback.browserBytes);
                expect(readback.digest).toBe(readback.browserDigest);
            }

            // WE-M1.6-A-R1 (F-A07) item 5: the re-import support the browser reported is corroborated by the host
            // actually completing an import of those bytes at the allowance in force.
            expect(report.transport.hostImportAccepted, 'the host did not accept its own readback as an import').toBe(true);
            expect(report.transport.hostImportCommitOk, 'the host could not commit its own readback').toBe(true);
            expect(report.transport.hostImportChunks).toBeGreaterThan(0);

            // WE-M1.6-A-R1 (C02): the persistence acknowledgment only goes out because this host validated the export
            // it received, and it carries the byte count and digest this host measured for those bytes. The page typed
            // into this instance between the two phases, so this is the qualified leg for a state the person edited.
            checkPersistenceAck(report, true, true);
        });
}
}
