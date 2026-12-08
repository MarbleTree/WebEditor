// WE-M1.4.6 WP4 / AD-I03: the compiled production module exercised in a real browser.
//
// The harness below runs the shipped ES module exactly as a browser host would: canonical DJSON
// loading, owned snapshot creation, each of the seven authorized commands, a mixed transaction,
// public position and selection mapping, canonical serialization, typed refusals and mapping
// ownership. Every expectation is written from the document semantics of the fixture - the text
// each command must produce, the caret each origin address must land on, the code each invalid
// command must report - rather than read back from the engine, so the shipped JavaScript is
// checked against an independently specified result.
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const BUNDLE_PATH = new URL('../../dist/webeditor-engine.esm.js', import.meta.url);

const HARNESS_HTML = `<!doctype html>
<meta charset="utf-8">
<title>transaction runtime harness</title>
<script type="module">
import * as engine from '/editor-engine.mjs';

// One section: paragraph p1 "abcdef", a list whose item holds paragraph pn "one", and paragraph
// pEnd built from two runs, "kl" unmarked and "mn" bold.
const doc = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"l1","type":"list","items":[{"id":"li1","blocks":[{"id":"pn","type":"paragraph","content":[{"text":"one"}]}]}]},{"id":"pEnd","type":"paragraph","content":[{"text":"kl"},{"text":"mn","marks":["bold"]}]}]}]}';
// A separate fixture for mergeBlocks: three adjacent paragraphs, the middle one marked.
const pair = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pA","type":"paragraph","content":[{"text":"ab"}]},{"id":"pB","type":"paragraph","content":[{"text":"cd","marks":["bold"]}]},{"id":"pC","type":"paragraph","content":[{"text":"ef"}]}]}]}';

function snapshot(text) {
  const loaded = engine.loadDocument(text, null);
  if (!loaded.accepted) { throw new Error('the document must be accepted'); }
  const created = engine.createSnapshot(loaded.document, null);
  if (!created.ok) { throw new Error('the snapshot must be created'); }
  return created.snapshot;
}

function addressOf(snap, id) {
  const found = engine.findById(snap, id, null);
  if (found.status !== 'found') { throw new Error('the block ' + id + ' must resolve'); }
  return found.address;
}

function pathOf(address) {
  return address.path.map((step) => step.container + '[' + step.index + ']').join('.');
}

function print(snap) {
  const printed = snap.canonicalText();
  if (!printed.ok) { throw new Error('the snapshot must serialize'); }
  return printed.text;
}

// Canonical-form readers: walk the serialized document for one authored id.
function eachNode(canonical, visit) {
  const stack = [JSON.parse(canonical)];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== 'object') { continue; }
    if (visit(node)) { return; }
    for (const key of ['sections', 'blocks', 'items', 'rows', 'cells', 'columns']) {
      if (Array.isArray(node[key])) { for (const child of node[key]) { stack.push(child); } }
    }
  }
  throw new Error('the id must be present in the canonical form');
}

function text(canonical, id) {
  let found = null;
  eachNode(canonical, (node) => { if (node.id === id) { found = (node.content ?? []).map((item) => item.text ?? '').join(''); return true; } return false; });
  return found;
}

function runs(canonical, id) {
  let found = null;
  eachNode(canonical, (node) => {
    if (node.id === id) {
      found = (node.content ?? []).map((item) => (item.text ?? '') + '|' + (item.marks ?? []).map((mark) => typeof mark === 'string' ? mark : mark.type).join(','));
      return true;
    }
    return false;
  });
  return found;
}

function ledger(result) {
  return result.mapping.steps.map((step) =>
    step.kind + '@' + (step.container === null ? '-' : pathOf(step.container)) + ':' +
    step.startOffset + '..' + step.endOffset + '/-' + step.removedLength + '/+' + step.insertedLength +
    (step.targetContainer === null ? '' : '->' + pathOf(step.targetContainer)));
}

function corrections(result) {
  return result.mapping.addressCorrections.map((c) => pathOf(c.origin) + '->' + pathOf(c.result));
}

window.__runtime = (() => {
  const report = {};

  // Canonical loading, snapshot ownership and byte-stable serialization.
  const base = snapshot(doc);
  report.canonical = print(base);
  report.owned = engine.isOwnedSnapshot(base);
  report.stable = print(snapshot(print(base))) === report.canonical;
  report.marker = engine.ping();

  // insertText at the caret between "ab" and "cdef".
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [{ kind: 'insertText', container: addressOf(s, 'p1'), offset: 2, affinity: 'downstream', text: 'X' }], null);
    const c = print(r.snapshot);
    const m = engine.mapPosition(r.mapping, { container: addressOf(s, 'pn'), offset: 1, affinity: 'downstream' }, null);
    report.insert = {
      status: r.status, applied: r.commandsApplied,
      p1: text(c, 'p1'), pEnd: text(c, 'pEnd'),
      ledger: ledger(r), corrections: corrections(r),
      mapped: m.status + '@' + pathOf(m.position.container) + ':' + m.position.offset + ':' + m.position.affinity + ':changed=' + m.changed,
    };
  }

  // deleteSelection over "bcd".
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [{ kind: 'deleteSelection', selection: { anchor: { container: addressOf(s, 'p1'), offset: 1, affinity: 'downstream' }, focus: { container: addressOf(s, 'p1'), offset: 4, affinity: 'downstream' } } }], null);
    report.delete = { status: r.status, p1: text(print(r.snapshot), 'p1'), ledger: ledger(r) };
  }

  // replaceSelection over "ab".
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [{ kind: 'replaceSelection', selection: { anchor: { container: addressOf(s, 'p1'), offset: 0, affinity: 'downstream' }, focus: { container: addressOf(s, 'p1'), offset: 2, affinity: 'downstream' } }, text: 'XY' }], null);
    report.replace = { status: r.status, p1: text(print(r.snapshot), 'p1'), ledger: ledger(r) };
  }

  // setMarks bold over "abc".
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [{ kind: 'setMarks', selection: { anchor: { container: addressOf(s, 'p1'), offset: 0, affinity: 'downstream' }, focus: { container: addressOf(s, 'p1'), offset: 3, affinity: 'downstream' } }, marks: [{ type: 'bold' }] }], null);
    report.setMarks = { status: r.status, runs: runs(print(r.snapshot), 'p1'), ledger: ledger(r) };
  }

  // clearMarks bold over the pre-marked pEnd run "mn".
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [{ kind: 'clearMarks', selection: { anchor: { container: addressOf(s, 'pEnd'), offset: 1, affinity: 'downstream' }, focus: { container: addressOf(s, 'pEnd'), offset: 4, affinity: 'downstream' } }, marks: [{ type: 'bold' }] }], null);
    report.clearMarks = { status: r.status, runs: runs(print(r.snapshot), 'pEnd'), ledger: ledger(r) };
  }

  // splitBlock cuts p1 after "ab"; the list and pEnd shift down one sibling slot.
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [{ kind: 'splitBlock', container: addressOf(s, 'p1'), offset: 2, affinity: 'downstream', newId: 'pT' }], null);
    const c = print(r.snapshot);
    const m = engine.mapPosition(r.mapping, { container: addressOf(s, 'pn'), offset: 2, affinity: 'downstream' }, null);
    report.split = {
      status: r.status, p1: text(c, 'p1'), pT: text(c, 'pT'), pEnd: text(c, 'pEnd'),
      ledger: ledger(r), corrections: corrections(r),
      mapped: m.status + '@' + pathOf(m.position.container) + ':' + m.position.offset,
    };
  }

  // mergeBlocks joins pA and pB; pB is retired and pC shifts up one sibling slot.
  {
    const s = snapshot(pair);
    const r = engine.applyTransaction(s, [{ kind: 'mergeBlocks', first: addressOf(s, 'pA'), second: addressOf(s, 'pB') }], null);
    const c = print(r.snapshot);
    const m = engine.mapPosition(r.mapping, { container: addressOf(s, 'pC'), offset: 1, affinity: 'downstream' }, null);
    report.merge = {
      status: r.status, applied: r.commandsApplied,
      pA: text(c, 'pA'), pARuns: runs(c, 'pA'), pC: text(c, 'pC'),
      corrections: corrections(r),
      mapped: m.status + '@' + pathOf(m.position.container) + ':' + m.position.offset,
      retiredStatus: engine.findById(r.snapshot, 'pB', null).status,
    };
  }

  // Mixed transaction: split, insert, mark, delete. The mark selection stays strictly inside
  // the split head so no caret is required inside a container created in the same transaction.
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [
      { kind: 'splitBlock', container: addressOf(s, 'p1'), offset: 3, affinity: 'downstream', newId: 'pT' },
      { kind: 'insertText', container: addressOf(s, 'pn'), offset: 1, affinity: 'downstream', text: 'Q' },
      { kind: 'setMarks', selection: { anchor: { container: addressOf(s, 'p1'), offset: 0, affinity: 'downstream' }, focus: { container: addressOf(s, 'p1'), offset: 2, affinity: 'downstream' } }, marks: [{ type: 'bold' }] },
      { kind: 'deleteSelection', selection: { anchor: { container: addressOf(s, 'pEnd'), offset: 0, affinity: 'downstream' }, focus: { container: addressOf(s, 'pEnd'), offset: 1, affinity: 'downstream' } } },
    ], null);
    const c = print(r.snapshot);
    const sel = engine.mapSelection(r.mapping, { anchor: { container: addressOf(s, 'pn'), offset: 0, affinity: 'downstream' }, focus: { container: addressOf(s, 'pn'), offset: 2, affinity: 'downstream' } }, null);
    report.mixed = {
      status: r.status, applied: r.commandsApplied,
      p1: text(c, 'p1'), p1Runs: runs(c, 'p1'), pT: text(c, 'pT'), pn: text(c, 'pn'), pEnd: text(c, 'pEnd'),
      corrections: corrections(r),
      selection: sel.status + '@' + pathOf(sel.selection.anchor.container) + ':' + sel.selection.anchor.offset + '..' + sel.selection.focus.offset + ':' + sel.direction,
    };
  }

  // Failure atomicity: the second command names an offset past the end of p1, so nothing is
  // published and the origin snapshot is untouched.
  {
    const s = snapshot(doc);
    const before = print(s);
    const r = engine.applyTransaction(s, [
      { kind: 'insertText', container: addressOf(s, 'p1'), offset: 1, affinity: 'downstream', text: 'Z' },
      { kind: 'insertText', container: addressOf(s, 'p1'), offset: 99, affinity: 'downstream', text: 'Y' },
    ], null);
    report.refusal = {
      status: r.status, code: (r.diagnostics[0] ?? {}).code ?? '', applied: r.commandsApplied,
      snapshotNull: r.snapshot === null, mappingNull: r.mapping === null,
      originUnchanged: print(s) === before, owned: engine.isOwnedSnapshot(s),
    };
  }

  // A mark caret that would have to land inside the paragraph created earlier in the same
  // transaction is refused rather than guessed at.
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [
      { kind: 'splitBlock', container: addressOf(s, 'p1'), offset: 3, affinity: 'downstream', newId: 'pT' },
      { kind: 'setMarks', selection: { anchor: { container: addressOf(s, 'p1'), offset: 0, affinity: 'downstream' }, focus: { container: addressOf(s, 'p1'), offset: 3, affinity: 'downstream' } }, marks: [{ type: 'bold' }] },
    ], null);
    report.crossContainer = { status: r.status, code: (r.diagnostics[0] ?? {}).code ?? '', applied: r.commandsApplied };
  }

  // Mapping ownership: published records are deep-frozen, and records revived through JSON
  // (or forged with the published identity) are refused by the public mapping entry point.
  {
    const s = snapshot(doc);
    const r = engine.applyTransaction(s, [{ kind: 'insertText', container: addressOf(s, 'p1'), offset: 2, affinity: 'downstream', text: 'X' }], null);
    const revived = JSON.parse(JSON.stringify(r.mapping));
    const forged = { kind: 'transaction-mapping', identity: r.mapping.identity, originSnapshotId: r.mapping.originSnapshotId, resultSnapshotId: r.mapping.resultSnapshotId, steps: [], addressCorrections: [] };
    report.immutability = {
      stepsFrozen: Object.isFrozen(r.mapping.steps),
      stepFrozen: Object.isFrozen(r.mapping.steps[0]),
      correctionsFrozen: Object.isFrozen(r.mapping.addressCorrections),
      revivedCode: (engine.mapPosition(revived, { container: addressOf(s, 'p1'), offset: 3, affinity: 'downstream' }, null).diagnostics[0] ?? {}).code ?? '',
      forgedCode: (engine.mapPosition(forged, { container: addressOf(s, 'p1'), offset: 3, affinity: 'downstream' }, null).diagnostics[0] ?? {}).code ?? '',
      ownedMapping: engine.isOwnedMapping(r.mapping),
      ownedResult: engine.isOwnedSnapshot(r.snapshot),
    };
  }

  return report;
})();
</script>
`;

async function startHarnessServer(port: number): Promise<() => void> {
    const bundle = await readFile(BUNDLE_PATH);

    const server = createServer((req, res) => {
        const url = req.url ?? '/';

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

test('compiled module runs the WE-M1.4 transaction and mapping contract in a browser', async ({ page }) => {
    const port = 8240;
    const stop = await startHarnessServer(port);

    try {
        await page.goto(`http://127.0.0.1:${port}/harness.html`);

        await page.waitForFunction(
            () => (window as unknown as { __runtime?: unknown }).__runtime !== undefined,
            { timeout: 15_000 },
        );

        const runtime = await page.evaluate(() => (window as unknown as { __runtime: unknown }).__runtime) as {
            canonical: string;
            owned: boolean;
            stable: boolean;
            marker: string;
            insert: { status: string; applied: number; p1: string; pEnd: string; ledger: string[]; corrections: string[]; mapped: string };
            delete: { status: string; p1: string; ledger: string[] };
            replace: { status: string; p1: string; ledger: string[] };
            setMarks: { status: string; runs: string[]; ledger: string[] };
            clearMarks: { status: string; runs: string[]; ledger: string[] };
            split: { status: string; p1: string; pT: string; pEnd: string; ledger: string[]; corrections: string[]; mapped: string };
            merge: { status: string; applied: number; pA: string; pARuns: string[]; pC: string; corrections: string[]; mapped: string; retiredStatus: string };
            mixed: { status: string; applied: number; p1: string; p1Runs: string[]; pT: string; pn: string; pEnd: string; corrections: string[]; selection: string };
            refusal: { status: string; code: string; applied: number; snapshotNull: boolean; mappingNull: boolean; originUnchanged: boolean; owned: boolean };
            crossContainer: { status: string; code: string; applied: number };
            immutability: { stepsFrozen: boolean; stepFrozen: boolean; correctionsFrozen: boolean; revivedCode: string; forgedCode: string; ownedMapping: boolean; ownedResult: boolean };
        };

        // Canonical loading: the fixture round-trips through the module byte-for-byte, and the
        // snapshot it produces is an owned engine object rather than a deserialized record.
        expect(runtime.canonical).toBe('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"type":"text","text":"abcdef"}]},{"id":"l1","type":"list","items":[{"id":"li1","blocks":[{"id":"pn","type":"paragraph","content":[{"type":"text","text":"one"}]}]}]},{"id":"pEnd","type":"paragraph","content":[{"type":"text","text":"kl"},{"type":"text","text":"mn","marks":[{"type":"bold"}]}]}]}]}');
        expect(runtime.owned).toBe(true);
        expect(runtime.stable).toBe(true);
        expect(runtime.marker).toBe('@marbletree/webeditor-engine@2.0.0+WE-M1.3');

        // insertText: "ab" + "X" + "cdef"; an untouched container maps to itself unchanged.
        expect(runtime.insert.status).toBe('applied');
        expect(runtime.insert.applied).toBe(1);
        expect(runtime.insert.p1).toBe('abXcdef');
        expect(runtime.insert.pEnd).toBe('klmn');
        expect(runtime.insert.ledger).toEqual(['insert@sections[0].blocks[0]:2..2/-0/+1']);
        expect(runtime.insert.corrections).toEqual([]);
        expect(runtime.insert.mapped).toBe('ok@sections[0].blocks[1].items[0].blocks[0]:1:downstream:changed=false');

        // deleteSelection removes "bcd"; replaceSelection turns "ab" into "XY".
        expect(runtime.delete.status).toBe('applied');
        expect(runtime.delete.p1).toBe('aef');
        expect(runtime.delete.ledger).toEqual(['delete@sections[0].blocks[0]:1..4/-3/+0']);
        expect(runtime.replace.status).toBe('applied');
        expect(runtime.replace.p1).toBe('XYcdef');
        expect(runtime.replace.ledger).toEqual(['replace@sections[0].blocks[0]:0..2/-2/+2']);

        // setMarks splits "abcdef" so only "abc" is bold; clearMarks removes the bold run from
        // pEnd and the two remaining runs merge into one.
        expect(runtime.setMarks.status).toBe('applied');
        expect(runtime.setMarks.runs).toEqual(['abc|bold', 'def|']);
        expect(runtime.setMarks.ledger).toEqual(['mark@sections[0].blocks[0]:0..3/-0/+0']);
        expect(runtime.clearMarks.status).toBe('applied');
        expect(runtime.clearMarks.runs).toEqual(['klmn|']);
        expect(runtime.clearMarks.ledger).toEqual(['mark@sections[0].blocks[2]:1..4/-0/+0']);

        // splitBlock: the tail becomes a new paragraph and every later sibling shifts down one
        // slot, including the nested paragraph inside the list item.
        expect(runtime.split.status).toBe('applied');
        expect(runtime.split.p1).toBe('ab');
        expect(runtime.split.pT).toBe('cdef');
        expect(runtime.split.pEnd).toBe('klmn');
        expect(runtime.split.ledger).toEqual(['split@sections[0].blocks[0]:2..2/-0/+0->sections[0].blocks[1]']);
        expect(runtime.split.corrections).toEqual([
            'sections[0].blocks[1]->sections[0].blocks[2]',
            'sections[0].blocks[1].items[0]->sections[0].blocks[2].items[0]',
            'sections[0].blocks[1].items[0].blocks[0]->sections[0].blocks[2].items[0].blocks[0]',
            'sections[0].blocks[2]->sections[0].blocks[3]',
        ]);
        expect(runtime.split.mapped).toBe('ok@sections[0].blocks[2].items[0].blocks[0]:2');

        // mergeBlocks: the marked tail is appended run-by-run, the retired id no longer resolves,
        // and the following paragraph shifts up one slot.
        expect(runtime.merge.status).toBe('applied');
        expect(runtime.merge.applied).toBe(1);
        expect(runtime.merge.pA).toBe('abcd');
        expect(runtime.merge.pARuns).toEqual(['ab|', 'cd|bold']);
        expect(runtime.merge.pC).toBe('ef');
        expect(runtime.merge.corrections).toEqual(['sections[0].blocks[2]->sections[0].blocks[1]']);
        expect(runtime.merge.mapped).toBe('ok@sections[0].blocks[1]:1');
        expect(runtime.merge.retiredStatus).toBe('not-found');

        // Mixed transaction: four commands, structural first then text and mark mutation. The
        // nested insert and the pEnd delete leave each other's containers untouched.
        expect(runtime.mixed.status).toBe('applied');
        expect(runtime.mixed.applied).toBe(4);
        expect(runtime.mixed.p1).toBe('abc');
        expect(runtime.mixed.p1Runs).toEqual(['ab|bold', 'c|']);
        expect(runtime.mixed.pT).toBe('def');
        expect(runtime.mixed.pn).toBe('oQne');
        expect(runtime.mixed.pEnd).toBe('lmn');
        expect(runtime.mixed.corrections).toEqual([
            'sections[0].blocks[1]->sections[0].blocks[2]',
            'sections[0].blocks[1].items[0]->sections[0].blocks[2].items[0]',
            'sections[0].blocks[1].items[0].blocks[0]->sections[0].blocks[2].items[0].blocks[0]',
            'sections[0].blocks[2]->sections[0].blocks[3]',
        ]);
        // The origin caret 2 in "one" follows the inserted "Q", so it lands on result caret 3.
        expect(runtime.mixed.selection).toBe('ok@sections[0].blocks[2].items[0].blocks[0]:0..3:forward');

        // Failure atomicity: an out-of-range caret in the second command refuses the whole
        // transaction, publishes nothing and leaves the origin snapshot byte-identical.
        expect(runtime.refusal.status).toBe('invalid');
        expect(runtime.refusal.code).toBe('selection.offsetInvalid');
        expect(runtime.refusal.applied).toBe(0);
        expect(runtime.refusal.snapshotNull).toBe(true);
        expect(runtime.refusal.mappingNull).toBe(true);
        expect(runtime.refusal.originUnchanged).toBe(true);
        expect(runtime.refusal.owned).toBe(true);

        // A caret that would have to land in a container created earlier in the same transaction
        // is refused, not guessed.
        expect(runtime.crossContainer.status).toBe('refused');
        expect(runtime.crossContainer.code).toBe('transaction.crossContainerUnsupported');
        expect(runtime.crossContainer.applied).toBe(0);

        // Mapping immutability and ownership: published records are frozen, and JSON-revived or
        // forged records cannot drive public mapping.
        expect(runtime.immutability.stepsFrozen).toBe(true);
        expect(runtime.immutability.stepFrozen).toBe(true);
        expect(runtime.immutability.correctionsFrozen).toBe(true);
        expect(runtime.immutability.revivedCode).toBe('transaction.mappingInvalid');
        expect(runtime.immutability.forgedCode).toBe('transaction.mappingInvalid');
        expect(runtime.immutability.ownedMapping).toBe(true);
        expect(runtime.immutability.ownedResult).toBe(true);
    } finally {
        await stop();
    }
});

test('the served module is byte-identical to the published bundle', async ({ page }) => {
    const port = 8241;
    const stop = await startHarnessServer(port);

    try {
        await page.goto(`http://127.0.0.1:${port}/harness.html`);

        const served = await page.request.get(`http://127.0.0.1:${port}/editor-engine.mjs`);
        const servedBody = await served.body();
        const onDisk = await readFile(BUNDLE_PATH);

        expect(createHash('sha256').update(servedBody).digest('hex')).toBe(createHash('sha256').update(onDisk).digest('hex'));
        expect(served.headers()['content-type']).toBe('application/javascript; charset=utf-8');
    } finally {
        await stop();
    }
});
