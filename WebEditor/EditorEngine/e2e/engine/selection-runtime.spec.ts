// WE-M1.3-R1: compiled-bundle regression coverage for the four confirmed defects.
//
// The harness runs the published ES module in a browser, so the fixes are proved in the shipped
// JavaScript rather than only in the TypeScript sources: numerical caret ordering (M13-F01),
// collision-free structural identity (M13-F02), bounded selection enumeration (M13-F03), and
// snapshot-mismatch reporting through the exported moveCursor wrapper (M13-F04).
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const BUNDLE_PATH = new URL('../../dist/webeditor-engine.esm.js', import.meta.url);

const HARNESS_HTML = `<!doctype html>
<meta charset="utf-8">
<title>selection runtime harness</title>
<script type="module">
import * as engine from '/editor-engine.mjs';

const wide = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"' + 'a'.repeat(105) + '"}]},{"id":"hr1","type":"horizontalRule"},{"id":"p2","type":"paragraph","content":[{"text":"xy"}]}]}]}';
const runs = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[' + Array(30).fill('{"text":"ab"}').join(',') + ']}]}]}';
const blocks = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"}]}' + Array.from({length: 20}, (n, i) => ',{"id":"hr' + i + '","type":"horizontalRule"}').join('') + ',{"id":"p2","type":"paragraph","content":[{"text":"cd"}]}]}]}';
const uni = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"🇺🇸e\\u0301ab"}]}]}]}';

function snapshot(text) {
  const loaded = engine.loadDocument(text, null);
  const created = engine.createSnapshot(loaded.document, null);
  if (!created.ok) { throw new Error('the document must be accepted'); }
  return created.snapshot;
}

function addressOf(snap, id) {
  const found = engine.findById(snap, id, null);
  if (found.status !== 'found') { throw new Error('the block ' + id + ' must resolve'); }
  return found.address;
}

window.__runtime = (() => {
  const snap = snapshot(wide);
  const container = addressOf(snap, 'p1');
  const paragraphPath = JSON.stringify(container.path);

  const forward = [];
  let position = { container, offset: 0, affinity: 'downstream' };
  let crossOffset = null;
  for (let step = 0; step < 200; step += 1) {
    const moved = engine.moveCursor(snap, position, 'forward', null);
    if (moved.status !== 'ok') { break; }
    const next = moved.position;
    if (JSON.stringify(next.container.path) !== paragraphPath) { crossOffset = next.offset; break; }
    position = next;
    forward.push(next.offset);
  }

  const backward = [];
  let back = { container, offset: 105, affinity: 'upstream' };
  for (let step = 0; step < 200; step += 1) {
    const moved = engine.moveCursor(snap, back, 'backward', null);
    if (moved.status !== 'ok') { break; }
    const next = moved.position;
    if (JSON.stringify(next.container.path) !== paragraphPath) { break; }
    back = next;
    backward.push(next.offset);
  }

  const uniSnap = snapshot(uni);
  const uniContainer = addressOf(uniSnap, 'p1');
  const uniForward = [];
  let uniPosition = { container: uniContainer, offset: 0, affinity: 'downstream' };
  for (let step = 0; step < 20; step += 1) {
    const moved = engine.moveCursor(uniSnap, uniPosition, 'forward', null);
    if (moved.status !== 'ok') { break; }
    uniPosition = moved.position;
    uniForward.push(uniPosition.offset);
  }
  const uniBackward = [];
  let uniBack = { container: uniContainer, offset: 6, affinity: 'upstream' };
  for (let step = 0; step < 20; step += 1) {
    const moved = engine.moveCursor(uniSnap, uniBack, 'backward', null);
    if (moved.status !== 'ok') { break; }
    uniBack = moved.position;
    uniBackward.push(uniBack.offset);
  }
  const snappedDown = engine.normalizePosition(uniSnap, { container: uniContainer, offset: 1, affinity: 'downstream' }, { direction: 'downstream' });
  const snappedUp = engine.normalizePosition(uniSnap, { container: uniContainer, offset: 1, affinity: 'downstream' }, { direction: 'upstream' });
  const beyondEnd = engine.normalizePosition(uniSnap, { container: uniContainer, offset: 9, affinity: 'downstream' }, null);

  const twin = snapshot(wide);
  const foreign = addressOf(twin, 'p1');
  const forged = { snapshotId: snap.identity, path: [{ container: 'sections[0].blocks', index: 0 }] };
  const displayTwin = { snapshotId: twin.identity, path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }] };

  const runSnap = snapshot(runs);
  const runContainer = addressOf(runSnap, 'p1');
  const wholeRun = { anchor: { container: runContainer, offset: 0, affinity: 'downstream' }, focus: { container: runContainer, offset: 60, affinity: 'upstream' } };

  const blockSnap = snapshot(blocks);
  const blockStart = addressOf(blockSnap, 'p1');
  const blockEnd = addressOf(blockSnap, 'p2');
  const wholeBlock = { anchor: { container: blockStart, offset: 0, affinity: 'downstream' }, focus: { container: blockEnd, offset: 2, affinity: 'upstream' } };

  return {
    forward,
    forwardAscending: forward.every((value, index) => index === 0 || value === forward[index - 1] + 1),
    backward,
    backwardDescending: backward.every((value, index) => index === 0 || value === backward[index - 1] - 1),
    crossOffset,
    uniForward,
    uniBackward,
    snappedDownStatus: snappedDown.status,
    snappedDownOffset: snappedDown.position?.offset,
    snappedUpStatus: snappedUp.status,
    snappedUpOffset: snappedUp.position?.offset,
    beyondEndStatus: beyondEnd.status,
    forgedStatus: engine.createPosition(snap, { container: forged }).status,
    forgedDisplayStatus: engine.createPosition(snap, { container: displayTwin }).status,
    foreignMoveStatus: engine.moveCursor(snap, { container: foreign, offset: 0, affinity: 'downstream' }, 'forward', null).status,
    foreignResolveStatus: engine.resolvePosition(snap, { container: foreign, offset: 0, affinity: 'downstream' }).status,
    spansFull: engine.selectRange(runSnap, wholeRun, null).fragments[0].spans.length,
    spansRefused: engine.selectRange(runSnap, wholeRun, { maxSpans: 29 }).status,
    spansRefusedTruncated: engine.selectRange(runSnap, wholeRun, { maxSpans: 29 }).truncated,
    boundariesFull: engine.selectRange(blockSnap, wholeBlock, null).boundaries.length,
    boundariesRefused: engine.selectRange(blockSnap, wholeBlock, { maxBoundaries: 19 }).status,
    boundariesRefusedFragments: engine.selectRange(blockSnap, wholeBlock, { maxBoundaries: 19 }).fragments.length,
  };
})();
</script>
`;

async function startHarnessServer(port: number): Promise<() => void> {
    const bundle = await readFile(BUNDLE_PATH);

    const server = createServer((_req, res) => {
        const url = _req.url ?? '/';

        if (url === '/editor-engine.mjs') {
            res.statusCode = 200;
            res.setHeader('content-type', 'application/javascript; charset=utf-8');
            res.end(bundle);
            return;
        }

        if (url === '/harness.html') {
            res.statusCode = 200;
            res.setHeader('content-type', 'text/html; charset=utf-8');
            res.end(HARNESS_HTML);
            return;
        }

        res.statusCode = 404;
        res.end('not found');
    });

    server.listen({ port, host: '127.0.0.1' });

    return () => {
        server.close();
    };
}

test('compiled bundle keeps caret, identity, budget and ownership semantics', async ({ page }) => {
    const port = 8232;
    const stop = await startHarnessServer(port);

    try {
        await page.goto(`http://127.0.0.1:${port}/harness.html`);

        await page.waitForFunction(
            () => (window as unknown as { __runtime?: unknown }).__runtime !== undefined,
            { timeout: 15_000 },
        );

        const runtime = await page.evaluate(() => (window as unknown as { __runtime: unknown }).__runtime) as {
            forward: number[];
            forwardAscending: boolean;
            backward: number[];
            backwardDescending: boolean;
            crossOffset: number | null;
            uniForward: number[];
            uniBackward: number[];
            snappedDownStatus: string;
            snappedDownOffset: number | null;
            snappedUpStatus: string;
            snappedUpOffset: number | null;
            beyondEndStatus: string;
            forgedStatus: string;
            forgedDisplayStatus: string;
            foreignMoveStatus: string;
            foreignResolveStatus: string;
            spansFull: number;
            spansRefused: string;
            spansRefusedTruncated: boolean;
            boundariesFull: number;
            boundariesRefused: string;
            boundariesRefusedFragments: number;
        };

        // M13-F01: a 105-unit paragraph walks every caret boundary in numerical order.
        expect(runtime.forwardAscending).toBe(true);
        expect(runtime.forward.length).toBe(105);
        expect(runtime.forward[0]).toBe(1);
        expect(runtime.forward[8]).toBe(9);
        expect(runtime.forward[9]).toBe(10);
        expect(runtime.forward[10]).toBe(11);
        expect(runtime.forward[98]).toBe(99);
        expect(runtime.forward[104]).toBe(105);

        // M13-F01: backward movement revisits the same boundaries in reverse numerical order.
        expect(runtime.backwardDescending).toBe(true);
        expect(runtime.backward.length).toBe(105);
        expect(runtime.backward[0]).toBe(104);
        expect(runtime.backward[94]).toBe(10);
        expect(runtime.backward[104]).toBe(0);

        // Movement exits the text-bearing container at the next paragraph's start boundary.
        expect(runtime.crossOffset).toBe(0);

        // M13-F01 and M13-F05: caret steps follow grapheme clusters, not UTF-16 or code-point counts.
        expect(runtime.uniForward).toEqual([2, 4, 5, 6]);
        expect(runtime.uniBackward).toEqual([5, 4, 2, 0]);
        expect(runtime.snappedDownStatus).toBe('ok');
        expect(runtime.snappedDownOffset).toBe(2);
        expect(runtime.snappedUpStatus).toBe('ok');
        expect(runtime.snappedUpOffset).toBe(0);
        expect(runtime.beyondEndStatus === 'ok').toBe(false);

        // M13-F02: a display-style path never resolves to a real occurrence.
        expect(runtime.forgedStatus === 'ok').toBe(false);
        expect(runtime.forgedDisplayStatus === 'ok').toBe(false);

        // M13-F04: the exported moveCursor wrapper reports the existing mismatch status.
        expect(runtime.foreignMoveStatus).toBe('snapshot-mismatch');
        expect(runtime.foreignResolveStatus).toBe('snapshot-mismatch');

        // M13-F03: spans and boundary records are each bounded and counted before allocation.
        expect(runtime.spansFull).toBe(30);
        expect(runtime.spansRefused).toBe('refused');
        expect(runtime.spansRefusedTruncated).toBe(true);
        expect(runtime.boundariesFull).toBe(20);
        expect(runtime.boundariesRefused).toBe('refused');
        expect(runtime.boundariesRefusedFragments).toBe(0);
    } finally {
        await stop();
    }
});
