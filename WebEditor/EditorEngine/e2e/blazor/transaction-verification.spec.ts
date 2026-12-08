import { test, expect } from '@playwright/test';
import process from 'node:process';

// WE-M1.4.6 (WP4, AD-I03): the published engine module driven through the live Blazor host.
//
// Every expectation below is written from the document semantics of the fixture the harness starts from -
// a section holding p1 "abcdef" and p2 "klmn" - not from anything the engine produced. The harness only
// reports JSON-safe fields, so the assertions also prove that no engine-owned object had to cross the
// interop boundary as data for the transaction to work.

const baseUrl = process.env.BLAZOR_INTEROP_URL ?? 'http://127.0.0.1:8123';

const engineMarker = '@marbletree/webeditor-engine@2.0.0+WE-M1.3';

// The canonical form the fixture must print: the writer spells out each inline run's type, orders the
// section's paragraphs by their authored position, and carries the section-level features it was authored with.
const canonicalFixture = [
    '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],',
    '"sections":[{"id":"s1","blocks":[',
    '{"id":"p1","type":"paragraph","content":[{"type":"text","text":"abcdef"}]},',
    '{"id":"p2","type":"paragraph","content":[{"type":"text","text":"klmn"}]}',
    ']}]}',
].join('');

async function reportFor(page: import('@playwright/test').Page, caseName: string): Promise<Record<string, unknown>> {
    await page.goto(`${baseUrl}/engine-interop`, { waitUntil: 'domcontentloaded' });

    const ping = page.locator('[data-role="engine-ping"]');
    await expect(ping, 'the page must have imported the published engine module').toHaveText(engineMarker, { timeout: 30_000 });

    const trigger = page.locator(`button[data-role="engine-verify"][data-case="${caseName}"]`);
    await expect(trigger, 'the harness module must be imported before a case can run').toBeEnabled({ timeout: 30_000 });

    await trigger.click();

    const report = page.locator(`[data-role="engine-verify-report"][data-case="${caseName}"]`);
    await expect(report, 'the case must publish a report').not.toHaveText('', { timeout: 30_000 });

    return JSON.parse((await report.textContent()) ?? '{}') as Record<string, unknown>;
}

test('the compiled module loads a canonical document, owns its snapshot and prints byte-stable canonical output', async ({ page }) => {
    test.setTimeout(90_000);
    const report = await reportFor(page, 'load');

    expect(report).toEqual({
        case: 'load',
        // The harness and the page hold the same module instance, so the marker matches the page's own ping.
        marker: engineMarker,
        rootRegistered: true,
        rootCount: 1,
        owned: true,
        // A JSON round-tripped record is data, not an engine object; re-opening through loadDocument owns it again.
        revivedOwned: false,
        reopenedOwned: true,
        identityIsText: true,
        identitiesDiffer: true,
        canonicalStable: true,
        canonical: canonicalFixture,
    });

    // The root the harness registered through the module is visible to the page's own module reference.
    await expect(page.locator('[data-role="engine-root-count"]')).toHaveText('1');
});

test('insertText through the browser module edits one container and maps a caret past the insertion', async ({ page }) => {
    test.setTimeout(90_000);
    const report = await reportFor(page, 'text');

    expect(report).toEqual({
        case: 'text',
        status: 'applied',
        commandsApplied: 1,
        // 'X' authored at offset 2 of "abcdef"; the sibling paragraph is untouched.
        p1: 'abXcdef',
        p2: 'klmn',
        // No container moved, so there is nothing to correct.
        corrections: [],
        mappedStatus: 'ok',
        // The caret at origin offset 3 sits after the insertion point, so it shifts by one.
        mappedOffset: 4,
        mappedContainer: 'sections[0].blocks[0]',
        mappedChanged: true,
    });
});

test('setMarks through the browser module divides the run and leaves caret positions alone', async ({ page }) => {
    test.setTimeout(90_000);
    const report = await reportFor(page, 'mark');

    expect(report).toEqual({
        case: 'mark',
        status: 'applied',
        // Bold over offsets 0..3 splits "abcdef" into a bold run and a plain run; the text is unchanged.
        p1: 'abcdef',
        p1Runs: ['abc|bold', 'def|'],
        stepKinds: ['mark'],
        mappedStatus: 'ok',
        // A caret outside the formatted range keeps its offset and its container.
        mappedOffset: 4,
        mappedChanged: false,
    });
});

test('splitBlock through the browser module authors the tail identity and corrects the displaced sibling', async ({ page }) => {
    test.setTimeout(90_000);
    const report = await reportFor(page, 'structural');

    expect(report).toEqual({
        case: 'structural',
        status: 'applied',
        p1: 'ab',
        pT: 'cdef',
        p2: 'klmn',
        // The created tail takes the index after p1, so p2 is the only origin occurrence that moves.
        corrections: ['sections[0].blocks[1]->sections[0].blocks[2]'],
        mappedStatus: 'ok',
        // The caret keeps its offset inside p2 and follows p2's corrected address.
        mappedOffset: 1,
        mappedContainer: 'sections[0].blocks[2]',
    });
});

test('a mixed transaction runs structural, text and mark commands atomically and maps a selection', async ({ page }) => {
    test.setTimeout(90_000);
    const report = await reportFor(page, 'mixed');

    expect(report).toEqual({
        case: 'mixed',
        status: 'applied',
        commandsApplied: 4,
        stepKinds: ['split', 'insert', 'mark', 'split'],
        // p1 split at origin offset 3, then bold over origin 0..2, which stays inside the head.
        p1: 'abc',
        p1Runs: ['ab|bold', 'c|'],
        pT: 'def',
        // p2 gained 'Q' at origin offset 1 and was then split at origin offset 2, i.e. before 'm'.
        p2: 'kQl',
        pU: 'mn',
        corrections: ['sections[0].blocks[1]->sections[0].blocks[2]'],
        selectionStatus: 'ok',
        selectionDirection: 'forward',
        // The selection covered origin 'k'; the inserted 'Q' lands inside it, so the focus shifts by one.
        anchorOffset: 0,
        focusOffset: 2,
        anchorContainer: 'sections[0].blocks[2]',
    });
});

test('a refusal through the browser module is typed, publishes nothing and leaves the origin intact', async ({ page }) => {
    test.setTimeout(90_000);
    const report = await reportFor(page, 'refusal');

    expect(report).toEqual({
        case: 'refusal',
        status: 'invalid',
        // Offset 9 is past the logical length 6 of the container the command names.
        code: 'selection.offsetInvalid',
        snapshotPublished: false,
        mappingPublished: false,
        originUnchanged: true,
        originStillOwned: true,
    });
});

test('JSON round-tripped snapshots and mappings are refused instead of adopted as owned engine objects', async ({ page }) => {
    test.setTimeout(90_000);
    const report = await reportFor(page, 'ownership');

    expect(report).toEqual({
        case: 'ownership',
        publishedMappingOwned: true,
        revivedMappingOwned: false,
        mapStatus: 'invalid',
        mapCode: 'transaction.mappingInvalid',
        publishedSnapshotOwned: true,
        revivedSnapshotOwned: false,
        revivedApplyStatus: 'invalid',
        revivedApplyCode: 'validation.snapshotUnowned',
    });
});
