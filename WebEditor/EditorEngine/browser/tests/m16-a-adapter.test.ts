// @vitest-environment jsdom
// WE-M1.6-A (WP1, WP4, HostIntegrationContract §7): the production browser adapter.
//
// The adapter is the second consumer of the shared browser layer, so what is under test here is not an editor
// implementation but the ownership around one: one engine module identity, one session and history per instance, a
// per-instance root claim, bounded document transfer, operation identity that survives an interrupted operation, and a
// state-notification policy that does not turn into a host call per keystroke.
//
// The Playground is not involved anywhere in this file. Nothing here imports a Playground module, and the adapter is
// driven directly, with no Playground harness.
//
// @see Docs/v2/milestones/WE-M1.6-HostIntegrationContract.md

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition, moveCursor,
    createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection, selectRange,
    findById, getSiblingAddresses, createHistory } from '../../src/index';
import {
    ProductionEditor,
    AdapterConfiguration,
    TimerScheduler,
    EditorStatePayload,
    digestOf,
    editorRootName,
    utf8Length,
    type EngineModule,
    type TransferAllowances,
    type PresentationAllowances,
} from '../src/index';

const ENGINE: EngineModule = { loadDocument, createSnapshot, registerRoot, disposeRoot, resolvePosition,
    moveCursor, createSelection, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory };

function flowDocument(blocks: { id: string; type: string; content: unknown[] }[]): string {
    return JSON.stringify({
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks }],
    });
}

function paragraph(id: string, chars: number, letter: string): string {
    return flowDocument([{ id, type: 'paragraph', content: [{ text: letter.repeat(chars) }] }]);
}

const adapters: ProductionEditor[] = [];

function adapter(transfer: Partial<TransferAllowances> | null = null,
    allowances: Partial<PresentationAllowances> | null = null): ProductionEditor {
    const created = new ProductionEditor({ engine: ENGINE, transfer, allowances } as AdapterConfiguration);
    adapters.push(created);
    return created;
}

// A scheduler the test owns. Deliveries happen only when the test says so, which is what lets a burst of requests be
// counted rather than raced against real time.
interface ManualClock {
    scheduler: TimerScheduler;
    pending(): number;
    run(): number;
    cancelled(): number;
}

function manualClock(): ManualClock {
    const slots: { handle: number; live: boolean; callback: () => void }[] = [];
    let handles = 0;
    let cancelled = 0;
    const clock: ManualClock = {
        scheduler: {
            schedule: (callback: () => void, _delayMs: number): number => {
                handles += 1;
                slots.push({ handle: handles, live: true, callback });
                return handles;
            },
            cancel: (handle: number | object): void => {
                for (const slot of slots) {
                    if (slot.handle === handle) {
                        slot.live = false;
                        cancelled += 1;
                    }
                }
            },
        },
        pending: () => slots.filter((slot) => slot.live).length,
        run: () => {
            const live = slots.filter((slot) => slot.live);
            for (const slot of live) {
                slot.live = false;
            }
            let delivered = 0;
            for (const slot of live) {
                slot.callback();
                delivered += 1;
            }
            return delivered;
        },
        cancelled: () => cancelled,
    };
    return clock;
}

// What became of an operation, read through the lookup's own discrimination so an expired receipt cannot be read as
// an outcome.
function receiptOutcome(a: ProductionEditor, operationId: string): string {
    const lookup = a.operationReceipt(operationId);
    return lookup.found ? lookup.receipt.outcome : 'notFound';
}

// Drive a whole import through the adapter, the way a host would. A refused start still runs the same three calls,
// so the caller sees one shape either way.
//
// WE-M1.6-A-R1 (F-A01): the expectation defaults to the state actually in force, because the accepted contract makes
// naming it mandatory once a document exists — a host that omits it is refused, not permitted. Tests that want the
// unprotected-looking call pass it explicitly, and the ones that want a refusal say so in their names.
function loadWholeDocument(a: ProductionEditor, source: string, expectedToken: string | null = a.changeToken()) {
    const begun = a.loadBegin(expectedToken, source.length, digestOf(source));
    const accepted = a.loadChunk(begun.transferId, 0, source);
    const committed = a.loadCommit(begun.transferId);
    return { begun, accepted, committed };
}

// A document the host has stored. Only the host can establish persistence, and a host that has just loaded a document
// from its own storage acknowledges the token it was handed; without that acknowledgment the document stays dirty and
// the next replacement is correctly refused (HostIntegrationContract §4.2).
function storeDocument(a: ProductionEditor, source: string) {
    const run = loadWholeDocument(a, source);
    const acknowledged = run.committed.ok
        ? a.notePersisted(run.committed.changeToken)
        : false;
    return { ...run, acknowledged };
}

// A document too large for one message, stored by the host. The host splits it at whatever width its own transport allows;
// 20,000 characters sits comfortably inside the per-message capacity at the default response allowance, and the import
// reassembles any split that arrives in order. Used by the export tests, which need a document that itself needs more
// than one message on the way out.
function storeInChunks(a: ProductionEditor, source: string, chunkChars = 20_000) {
    const begun = a.loadBegin(a.changeToken(), source.length, digestOf(source));
    expect(begun.ok).toBe(true);
    let accepted = { ok: true, code: '', detail: '' };
    let index = 0;
    for (let start = 0; start < source.length; start += chunkChars) {
        accepted = a.loadChunk(begun.transferId, index, source.slice(start, start + chunkChars));
        if (!accepted.ok) {
            return { begun, accepted, committed: accepted, acknowledged: false };
        }
        index += 1;
    }
    const committed = a.loadCommit(begun.transferId);
    return { begun, accepted, committed, acknowledged: committed.ok && a.notePersisted(committed.changeToken) };
}

afterEach(() => {
    for (const created of adapters.splice(0)) {
        created.dispose();
    }
});

describe('one engine module, one session, one root claim per instance', () => {
    test('an adapter that is not given the canonical engine module refuses to be built', () => {
        expect(() => new ProductionEditor({ engine: null as unknown as EngineModule })).toThrow(TypeError);
        expect(() => new ProductionEditor({ engine: {} as EngineModule })).toThrow(TypeError);
    });

    test('allowances outside the accepted bounds are refused at construction, not silently widened', () => {
        expect(() => new ProductionEditor({
            engine: ENGINE,
            allowances: { maxInteropResponseBytes: 16 },
        } as AdapterConfiguration)).toThrow(TypeError);
        expect(() => new ProductionEditor({
            engine: ENGINE,
            transfer: { maxDocumentExportBytes: 1024 * 1024 * 1024 },
        } as AdapterConfiguration)).toThrow(TypeError);
    });

    test('the defaults an adapter reports are the accepted ones', () => {
        const a = adapter();
        expect(a.presentationAllowances().maxInteropResponseBytes).toBe(64 * 1024);
        expect(a.transferAllowances().maxDocumentExportBytes).toBe(2 * 1024 * 1024);
        expect(a.transferAllowances().maxTransferChunks).toBe(4_096);
        expect(a.transferAllowances().maxOperationReceipts).toBe(64);
    });

    test('two instances share nothing but the engine module', () => {
        const first = adapter();
        const second = adapter();
        expect(first.instanceId()).not.toBe(second.instanceId());
        expect(first.rootNameOf()).not.toBe(second.rootNameOf());

        const loaded = loadWholeDocument(first, paragraph('p1', 200, 'a'));
        expect(loaded.begun.ok).toBe(true);
        expect(loaded.committed.ok).toBe(true);

        // The second instance has no document, no receipts and no exported state of its own.
        expect(second.retainedReceipts().length).toBe(0);
        expect(second.safety().currentToken).toBe('');
        const refusedExport = second.exportBegin();
        expect(refusedExport.code).toBe('documentRefused');
        // A refused export still has an operation identity, and its receipt says refused.
        expect(second.retainedReceipts().length).toBe(1);
        expect(receiptOutcome(second, refusedExport.operationId)).toBe('refused');
        expect(first.safety().currentToken).toBe(first.changeToken());

        // And the first instance's document is not visible through the second one's identity namespace.
        expect(first.operationReceipt(loaded.begun.operationId).found).toBe(true);
        expect(second.operationReceipt(loaded.begun.operationId).found).toBe(false);
    });

    test('the root claim is derived from the instance identity and can be held by both instances at once', () => {
        const first = adapter();
        const second = adapter();
        expect(first.rootNameOf()).toBe(editorRootName(first.instanceId()));

        const painter = () => {};
        expect(first.attach(painter, document)).toBe(true);
        expect(second.attach(painter, document)).toBe(true);

        // Re-attaching the same instance does not claim a second root, and does not disturb the first claim.
        expect(first.attach(painter, document)).toBe(false);
        expect(first.exportBegin().ok).toBe(false);
    });

    test('releasing an instance releases its session and its root, and a later attach cannot revive it', () => {
        const a = adapter();
        expect(a.attach(() => {}, document)).toBe(true);
        expect(a.dispose()).toBe(true);
        expect(a.dispose()).toBe(false);
        expect(a.attach(() => {}, document)).toBe(false);
    });
});

describe('bounded document transfer across the production boundary', () => {
    test('a load publishes atomically and mints this instance\'s change token', () => {
        const a = adapter();
        const source = paragraph('p1', 200, 'a');
        const run = loadWholeDocument(a, source);
        expect(run.accepted.ok).toBe(true);
        expect(run.committed.ok).toBe(true);
        expect(a.changeToken()).not.toBe('');
        expect(a.safety().dirty).toBe(true);
        expect(a.safety().persistedToken).toBe('');
        expect(a.recoverLocal().digest).toBe(digestOf(a.recoverLocal().text));
    });

    test('a declared payload above the import allowance is refused before a chunk can be sent', () => {
        const a = adapter();
        const begun = a.loadBegin(null, 1024 * 1024 * 1024, 'anything');
        expect(begun.ok).toBe(false);
        expect(begun.code).toBe('aggregateBytesExceeded');
        expect(a.retainedReceipts()[0].outcome).toBe('refused');
    });

    test('a truncated transfer publishes nothing and leaves the document in force alone', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const before = a.recoverLocal();

        const source = paragraph('p2', 400, 'b');
        const begun = a.loadBegin(a.changeToken(), source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source.slice(0, 100)).ok).toBe(true);
        const committed = a.loadCommit(begun.transferId);
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('transferIncomplete');

        expect(a.recoverLocal().digest).toBe(before.digest);
        expect(receiptOutcome(a, begun.operationId)).toBe('refused');
    });

    test('a digest mismatch publishes nothing', () => {
        const a = adapter();
        const source = paragraph('p1', 300, 'a');
        // WE-M1.6-A-R1 (F-A02): the declaration itself is now checked for shape, so this is a well-formed digest that
        // simply belongs to different bytes — the payload-level mismatch this test is about.
        const begun = a.loadBegin(null, source.length, digestOf('some other payload'));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        const committed = a.loadCommit(begun.transferId);
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('digestMismatch');
        expect(a.exportBegin().code).toBe('documentRefused');
    });

    test('reordered and repeated chunks are transport faults, not something to be reassembled anyway', () => {
        const a = adapter();
        const source = paragraph('p1', 400, 'a');
        const begun = a.loadBegin(null, source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 1, source.slice(0, 100)).code).toBe('chunkOutOfOrder');
        // The transfer has retired itself, so the honest chunk cannot rescue it.
        expect(a.loadChunk(begun.transferId, 0, source.slice(0, 100)).code).toBe('transferRetired');
        expect(a.loadCommit(begun.transferId).code).toBe('transferRetired');
        expect(a.exportBegin().code).toBe('documentRefused');
    });

    test('cancellation before publication retires the transfer and releases its buffers', () => {
        const a = adapter();
        const source = paragraph('p1', 400, 'a');
        const begun = a.loadBegin(null, source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source.slice(0, 200)).ok).toBe(true);
        const cancelled = a.loadCancel(begun.transferId, 'the host changed its mind');
        expect(cancelled.ok).toBe(false);
        expect(cancelled.code).toBe('transferRetired');
        expect(a.loadCommit(begun.transferId).code).toBe('transferUnknown');
        expect(receiptOutcome(a, begun.operationId)).toBe('cancelled');
    });

    test('only one transfer may be in flight at a time', () => {
        const a = adapter();
        const source = paragraph('p1', 400, 'a');
        const begun = a.loadBegin(null, source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        expect(a.exportBegin().code).toBe('transferUnknown');
        expect(a.loadBegin(null, source.length, digestOf(source)).code).toBe('transferUnknown');
        expect(a.loadCommit(begun.transferId).ok).toBe(true);
    });

    test('stale replacement authorization is checked where the replacement commits', () => {
        const a = adapter();
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const before = a.recoverLocal();
        const token = a.changeToken();

        // A transfer started against a token the browser no longer holds completes its transport honestly, and is then
        // refused at the commit boundary rather than overwriting work the caller never saw.
        const source = paragraph('p2', 500, 'b');
        const begun = a.loadBegin('we-not-current', source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        const committed = a.loadCommit(begun.transferId);
        expect(committed.ok).toBe(false);
        expect(committed.code).toBe('staleExpectedToken');
        expect(a.recoverLocal().digest).toBe(before.digest);
        expect(a.changeToken()).toBe(token);
    });

    test('an identical replacement is refused rather than silently re-opened', () => {
        const a = adapter();
        const source = paragraph('p1', 300, 'a');
        expect(loadWholeDocument(a, source).committed.ok).toBe(true);

        const repeat = loadWholeDocument(a, source);
        expect(repeat.begun.ok).toBe(true);
        expect(repeat.committed.ok).toBe(false);
        expect(repeat.committed.code).toBe('identicalReplacement');
        expect(receiptOutcome(a, repeat.begun.operationId)).toBe('refused');
    });

    test('a transfer started under the token still in force publishes normally', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const tokenAtStart = a.changeToken();
        const source = paragraph('p2', 500, 'b');

        const begun = a.loadBegin(tokenAtStart, source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        const committed = a.loadCommit(begun.transferId);
        expect(committed.ok).toBe(true);
        // The published state is a new commit, not the one the caller authorised.
        expect(committed.changeToken).not.toBe(tokenAtStart);
        expect(a.changeToken()).toBe(committed.changeToken);
    });
});

describe('bounded state notification, not a host call per keystroke', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    function wired(transfer: Partial<TransferAllowances> | null, scheduler: TimerScheduler | null): ProductionEditor {
        const created = new ProductionEditor({ engine: ENGINE, transfer, scheduler } as AdapterConfiguration);
        adapters.push(created);
        return created;
    }

    test('a burst of requests collapses into one delivery in one pending slot', () => {
        const clock = manualClock();
        const a = wired(null, clock.scheduler);
        const payloads: EditorStatePayload[] = [];
        a.onChange((payload) => {
            payloads.push(payload);
        });

        for (let keystroke = 0; keystroke < 40; keystroke += 1) {
            a.requestState();
        }
        expect(payloads.length).toBe(0);
        expect(clock.pending()).toBe(1);

        expect(clock.run()).toBe(1);
        expect(payloads.length).toBe(1);
    });

    test('the payload is read at delivery time, so the slot carries the latest state', () => {
        const clock = manualClock();
        const a = wired(null, clock.scheduler);
        const payloads: EditorStatePayload[] = [];
        a.onChange((payload) => {
            payloads.push(payload);
        });

        a.requestState();
        // The document arrives after the request was made. The delivery must describe the document, not the moment.
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        clock.run();

        expect(payloads.length).toBe(1);
        const payload = payloads[0];
        expect(payload.hasDocument).toBe(true);
        expect(payload.currentToken).toBe(a.changeToken());
        expect(payload.dirty).toBe(true);
        expect(payload.persistedToken).toBe('');
        expect(payload.exportedToken).toBe('');
    });

    test('a pending request cannot be starved past the maximum delay', () => {
        const clock = manualClock();
        const a = wired(null, clock.scheduler);
        const payloads: EditorStatePayload[] = [];
        a.onChange((payload) => {
            payloads.push(payload);
        });

        a.requestState();
        vi.advanceTimersByTime(1_000);
        // The slot is still outstanding, and the wait has reached the ceiling: this request is served now rather
        // than deferred again.
        a.requestState();
        expect(payloads.length).toBe(1);
    });

    test('at most one callback is in flight, even when the listener asks for another delivery', () => {
        const clock = manualClock();
        const a = wired(null, clock.scheduler);
        let depth = 0;
        let maxDepth = 0;
        let asked = false;
        a.onChange(() => {
            depth += 1;
            maxDepth = Math.max(maxDepth, depth);
            if (!asked) {
                asked = true;
                a.requestState();
            }
            depth -= 1;
        });

        a.requestState();
        clock.run();
        expect(clock.pending()).toBe(1);
        clock.run();

        expect(maxDepth).toBe(1);
    });

    test('a host that rejects callbacks is chased a bounded number of times, then requires an explicit synchronise', () => {
        const clock = manualClock();
        const a = wired(null, clock.scheduler);
        let attempts = 0;
        a.onChange(() => {
            attempts += 1;
            throw new Error('the host bridge threw');
        });

        for (let round = 0; round < 20; round += 1) {
            a.requestState();
            clock.run();
        }
        expect(attempts).toBe(8);

        // The browser's own state is unaffected by the failed deliveries, and an explicit synchronise is the way back
        // in: it re-opens the failure budget and makes one delivery attempt immediately.
        expect(a.syncState()).toBe(false);
        expect(attempts).toBe(9);
    });

    test('notification identity is its own sequence, distinct from the document change token', () => {
        const clock = manualClock();
        const a = wired(null, clock.scheduler);
        const ids: number[] = [];
        a.onChange((payload) => {
            ids.push(payload.notificationId);
        });

        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        for (let round = 0; round < 3; round += 1) {
            a.requestState();
            clock.run();
        }

        expect(ids.length).toBe(3);
        expect(ids).toEqual([...new Set(ids)]);
        expect(ids.every((id, index) => index === 0 || id > ids[index - 1])).toBe(true);
        expect(String(ids[0])).not.toBe(a.changeToken());
        expect(a.changeToken()).not.toBe('');
    });
});

describe('host connection and editing mode', () => {
    test('unavailable host communication suspends editing and retains the browser state', () => {
        const a = adapter();
        expect(a.attach(() => {}, document)).toBe(true);
        const payloads: EditorStatePayload[] = [];
        a.onChange((payload) => {
            payloads.push(payload);
        });
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);

        a.noteHostConnectionState('unavailable');
        const last = payloads[payloads.length - 1];
        expect(last.suspended).toBe(true);
        expect(last.editing).toBe(false);
        expect(last.hostConnection).toBe('unavailable');

        // Nothing was reloaded: the document and its canonical bytes are still in the browser.
        expect(a.recoverLocal().ok).toBe(true);
        expect(a.safety().dirty).toBe(true);
    });

    test('a reconnect resumes only to the mode the host authorized', () => {
        const a = adapter();
        expect(a.attach(() => {}, document)).toBe(true);
        const payloads: EditorStatePayload[] = [];
        a.onChange((payload) => {
            payloads.push(payload);
        });

        // The host has this editor in a read-only mode. A reconnect must not hand it an editing mode it never granted.
        expect(a.setHostAuthorizedEditing(false)).toBe(true);
        a.noteHostConnectionState('unavailable');
        a.noteHostConnectionState('connected');
        expect(payloads[payloads.length - 1].editing).toBe(false);

        // And once the host confirms editing, the same reconnect path resumes it.
        expect(a.setHostAuthorizedEditing(true)).toBe(true);
        a.noteHostConnectionState('connected');
        expect(payloads[payloads.length - 1].editing).toBe(true);
        expect(payloads[payloads.length - 1].suspended).toBe(false);
    });

    test('definitive connection loss leaves browser-local recovery available', () => {
        const a = adapter();
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const before = a.recoverLocal();

        a.noteHostConnectionState('lost');
        const recovered = a.recoverLocal();
        expect(recovered.ok).toBe(true);
        expect(recovered.digest).toBe(before.digest);
        expect(a.hostConnectionState()).toBe('lost');
        // The bytes are available without a host, and the work is still honestly dirty.
        expect(a.safety().dirty).toBe(true);
        expect(a.safety().persistedToken).toBe('');
    });
});

describe('operation identity and resource retirement', () => {
    test('an interrupted operation keeps a receipt that says unknown, and can be closed by its exact identity', () => {
        const a = adapter();
        const begun = a.loadBegin(null, 100, digestOf('a payload that never arrives'));
        expect(begun.ok).toBe(true);

        const open = a.operationReceipt(begun.operationId);
        expect(open.found).toBe(true);
        if (open.found) {
            expect(open.receipt.outcome).toBe('unknown');
            expect(open.receipt.operationId).toBe(begun.operationId);
        }

        // Nothing crossed the transport. The receipt closes against the identity the caller already holds, and the
        // document in force is still the one that was there before.
        expect(a.loadCommit(begun.transferId).ok).toBe(false);
        expect(receiptOutcome(a, begun.operationId)).toBe('refused');
    });

    test('the receipt window is bounded, and an expired receipt is an unknown outcome rather than a guess', () => {
        const a = adapter({ maxOperationReceipts: 2 });
        const first = loadWholeDocument(a, paragraph('p1', 100, 'a'));
        // WE-M1.6-A-R1 (F-A01): each of these replacements names the document it replaces and is acknowledged as stored
        // before the next one is authorised, which is what a host actually does and what the contract requires.
        expect(a.notePersisted(first.committed.changeToken)).toBe(true);
        const second = loadWholeDocument(a, paragraph('p2', 100, 'b'));
        expect(a.notePersisted(second.committed.changeToken)).toBe(true);
        const third = loadWholeDocument(a, paragraph('p3', 100, 'c'));

        expect(a.retainedReceipts().length).toBe(2);
        const expired = a.operationReceipt(first.begun.operationId);
        expect(expired.found).toBe(false);
        if (!expired.found) {
            expect(expired.reason).toBe('retired');
        }
        expect(a.operationReceipt(third.begun.operationId).found).toBe(true);
        expect(receiptOutcome(a, third.begun.operationId)).toBe('committed');
    });

    test('an identity that was never minted is reported differently from one that expired', () => {
        const a = adapter();
        const begun = a.loadBegin(null, 100, digestOf('a payload that never arrives'));
        const unknown = a.operationReceipt('op-never-dispatched');
        expect(unknown.found).toBe(false);
        if (!unknown.found) {
            expect(unknown.reason).toBe('neverMinted');
        }
        expect(a.operationReceipt(begun.operationId).found).toBe(true);
    });

    test('retiring temporary resources releases an in-flight transfer but keeps the document', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const source = paragraph('p2', 400, 'b');
        const begun = a.loadBegin(a.changeToken(), source.length, digestOf(source));
        expect(begun.ok).toBe(true);
        expect(a.loadChunk(begun.transferId, 0, source.slice(0, 200)).ok).toBe(true);

        const released = a.releaseBrowserResources();
        expect(released.retainedChunks).toBe(1);
        expect(a.loadCommit(begun.transferId).code).toBe('transferUnknown');
        expect(a.recoverLocal().ok).toBe(true);
        expect(a.safety().currentToken).not.toBe('');
    });

    test('a closed adapter refuses later operations instead of inventing outcomes', () => {
        const a = adapter();
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        expect(a.dispose()).toBe(true);

        expect(a.loadBegin(null, 100, 'x').code).toBe('sessionDisposed');
        expect(a.exportBegin().code).toBe('sessionDisposed');
        expect(a.recoveryExportBegin().code).toBe('sessionDisposed');
        expect(a.syncState()).toBe(false);
        expect(a.recoverLocal().code).toBe('documentRefused');
        a.requestState();
        a.noteHostConnectionState('connected');
    });
});

// ---------------------------------------------------------------------------
// WE-M1.6-A-R1 (F-A03, F-A05, F-A06): export completion, disposal ownership and
// notification safety.
//
// What these blocks refuse to let the adapter do is claim a fact it has no evidence for: that bytes left the browser
// because a method was called, that an instance is gone because a disposal was attempted, or that a host callback
// finished because it was started.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// WE-M1.6-A-R1 (F-A01): the accepted C02 replacement contract through the production adapter.
//
// The session-level cases in m16-a-transfer.test.ts prove where the decision is made. What is under test here is that
// the production path cannot get around it: the adapter is the only way a host reaches this session, and every route
// that can replace a document — Load and New Document — has to carry the authorization down to that one boundary.
// ---------------------------------------------------------------------------

describe('the production path cannot reach an unprotected replacement (F-A01)', () => {
    // Drive a load to its commit with the authorization the case wants. The declaration names the payload's real byte
    // count, so a refusal here can only be the replacement gate and not a mistake about how much is coming.
    function replaceWith(a: ProductionEditor, source: string, expectedToken: string | null, discard = false) {
        const begun = a.loadBegin(expectedToken, utf8Length(source), digestOf(source), discard);
        const accepted = a.loadChunk(begun.transferId, 0, source);
        const committed = a.loadCommit(begun.transferId);
        return { begun, accepted, committed };
    }

    test('a load that names no document is refused once one is in force', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const token = a.changeToken();
        const before = a.safety();

        for (const omitted of [null, '']) {
            const run = replaceWith(a, paragraph('p2', 300, 'b'), omitted);
            // The start is not where the gate lives, so the transfer begins and takes its chunks; the refusal comes at
            // the commit, against the state actually in force at that moment.
            expect(run.begun.ok).toBe(true);
            expect(run.accepted.ok).toBe(true);
            expect(run.committed.ok).toBe(false);
            expect(run.committed.code).toBe('replacementUnauthorized');
            expect(a.changeToken()).toBe(token);
            expect(a.safety()).toEqual(before);
        }
    });

    test('a load authorized against a state the browser no longer holds is refused', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const run = replaceWith(a, paragraph('p2', 300, 'b'), 'we-00000000-00000000');
        expect(run.accepted.ok).toBe(true);
        expect(run.committed.ok).toBe(false);
        expect(run.committed.code).toBe('staleExpectedToken');
        expect(a.safety().currentToken).not.toBe('');
        // The refused replacement published nothing, so the projection still shows the document the person was looking
        // at rather than a half-applied payload.
        expect(a.recoverLocal().text).toContain('a'.repeat(300));
    });

    test('a document the host has not confirmed storing cannot be replaced without the discard declaration', () => {
        const a = adapter();
        // Loaded, never acknowledged: dirty, which is the condition the contract says makes replacement unsafe.
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        expect(a.safety().dirty).toBe(true);
        const token = a.changeToken();

        const run = replaceWith(a, paragraph('p2', 300, 'b'), token);
        expect(run.committed.ok).toBe(false);
        expect(run.committed.code).toBe('discardUnauthorized');
        expect(a.changeToken()).toBe(token);
        expect(a.recoverLocal().text).toContain('a'.repeat(300));
    });

    test('an export that completed without a persistence acknowledgment leaves the same protection in force', () => {
        const a = adapter();
        // Loaded but never acknowledged as stored, so the document starts dirty; the export below is what changes.
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const begun = a.exportBegin();
        for (let index = 0; index < begun.count; index += 1) {
            expect(a.exportChunk(begun.transferId, index)).not.toBeNull();
        }
        expect(a.exportEnd(begun.transferId).ok).toBe(true);
        // The bytes reached the host, so nothing is unexported; nothing was confirmed stored, so the document is still
        // dirty and an ordinary replacement is still refused.
        expect(a.safety().unexportedEditsExist).toBe(false);
        expect(a.safety().dirty).toBe(true);

        const token = a.changeToken();
        const refused = replaceWith(a, paragraph('p2', 300, 'b'), token);
        expect(refused.committed.code).toBe('discardUnauthorized');

        // Declaring the discard is what the host does when it has decided to throw the unsaved work away.
        const authorized = replaceWith(a, paragraph('p2', 300, 'b'), token, true);
        expect(authorized.committed.ok).toBe(true);
        expect(a.changeToken()).toBe(authorized.committed.changeToken);
        expect(a.recoverLocal().text).toContain('b'.repeat(300));
    });

    test('a document the host confirmed storing is replaced without any declaration', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        expect(a.safety().dirty).toBe(false);
        const replaced = loadWholeDocument(a, paragraph('p2', 300, 'b'));
        expect(replaced.committed.ok).toBe(true);
        expect(a.recoverLocal().text).toContain('b'.repeat(300));
    });

    test('a new document is authorized at the same boundary as a load, and no other way', () => {
        const a = adapter();
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const token = a.changeToken();
        const before = a.safety();

        // No expectation: refused, and the discard declaration cannot stand in for one.
        expect(a.newDocument(null, true).code).toBe('replacementUnauthorized');
        // Expectation but no discard, against a dirty document: refused.
        const refused = a.newDocument(token, false);
        expect(refused.ok).toBe(false);
        expect(refused.code).toBe('discardUnauthorized');
        expect(a.safety()).toEqual(before);
        expect(a.changeToken()).toBe(token);
        expect(a.recoverLocal().text).toContain('a'.repeat(300));

        // A stale expectation: refused.
        expect(a.newDocument('we-00000000-00000000', true).code).toBe('staleExpectedToken');

        // Token plus discard: authorized, and the operation identity is recorded as committed rather than left open.
        const created = a.newDocument(token, true);
        expect(created.ok).toBe(true);
        expect(created.changeToken).not.toBe(token);
        expect(a.changeToken()).toBe(created.changeToken);
        expect(receiptOutcome(a, created.operationId)).toBe('committed');
        expect(a.safety().dirty).toBe(true);
    });

    test('a replacement is refused while a transfer holds the document it was authorized against', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const source = paragraph('p2', 300, 'b');
        const begun = a.loadBegin(a.changeToken(), utf8Length(source), digestOf(source));
        expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
        // A new document cannot slip in beside a load that has taken every chunk and is standing at its commit, which
        // is what would let the transfer's expectation be resolved by a replacement the caller never authorized.
        expect(a.newDocument(a.changeToken(), true).classification).toBe('transferInFlight');
        expect(a.exportBegin().code).toBe('transferUnknown');
        expect(a.loadCommit(begun.transferId).ok).toBe(true);
    });
});

describe('an export is complete when its bytes left the browser (F-A03)', () => {
    test('ending an export that delivered nothing does not advance the exported token', () => {
        const a = adapter();
        // Large enough to need two messages at the default response allowance, so "not every chunk went out" is a real
        // possibility rather than a vacuity about a single-message export.
        expect(storeInChunks(a, paragraph('p1', 70_000, 'a')).committed.ok).toBe(true);
        const begun = a.exportBegin();
        expect(begun.ok).toBe(true);
        expect(begun.count).toBeGreaterThan(1);

        const ended = a.exportEnd(begun.transferId);
        expect(ended.ok).toBe(false);
        expect(ended.code).toBe('transferIncomplete');
        expect(a.safety().exportedToken).toBe('');
        // The export is still in flight and its receipt is still open: the caller can deliver the chunks it has not
        // sent and finish honestly, which is why a premature end is a refusal rather than a retirement.
        expect(receiptOutcome(a, begun.operationId)).toBe('unknown');

        for (let index = 0; index < begun.count; index += 1) {
            expect(a.exportChunk(begun.transferId, index)).not.toBeNull();
        }
        const completed = a.exportEnd(begun.transferId);
        expect(completed.ok).toBe(true);
        expect(a.safety().exportedToken).toBe(begun.changeToken);
        expect(receiptOutcome(a, begun.operationId)).toBe('committed');
    });

    test('a skipped chunk leaves the sequence broken, and the export is closable only by cancelling it', () => {
        const a = adapter();
        expect(storeInChunks(a, paragraph('p1', 200_000, 'a')).committed.ok).toBe(true);
        const begun = a.exportBegin();
        expect(begun.ok).toBe(true);
        expect(begun.count).toBeGreaterThan(2);

        expect(a.exportChunk(begun.transferId, 0)).not.toBeNull();
        // Chunk one is never sent; the host asks for two. A document whose messages arrived out of order is a different
        // document, so the sequence is recorded as broken rather than repaired.
        expect(a.exportChunk(begun.transferId, 2)).toBeNull();
        const ended = a.exportEnd(begun.transferId);
        expect(ended.ok).toBe(false);
        expect(ended.code).toBe('chunkOutOfOrder');
        expect(a.safety().exportedToken).toBe('');

        const cancelled = a.exportCancel(begun.transferId, 'the host lost its place');
        expect(cancelled.ok).toBe(false);
        expect(cancelled.code).toBe('transferRetired');
        expect(receiptOutcome(a, begun.operationId)).toBe('cancelled');
        // Nothing about an export that did not finish changes what the browser holds.
        expect(a.safety().exportedToken).toBe('');
        expect(a.safety().currentToken).toBe(begun.changeToken);
        // The transfer is gone, so a later end for the same identity is an unknown transfer rather than a second answer.
        expect(a.exportEnd(begun.transferId).code).toBe('transferUnknown');
    });

    test('an index outside the messages this export produces is refused rather than answered', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const begun = a.exportBegin();
        expect(a.exportChunk(begun.transferId, begun.count)).toBeNull();
        expect(a.exportChunk(begun.transferId, -1)).toBeNull();
        const ended = a.exportEnd(begun.transferId);
        expect(ended.ok).toBe(false);
        expect(ended.code).toBe('chunkInvalid');
        expect(a.exportCancel(begun.transferId, 'giving up').code).toBe('transferRetired');
    });

    test('the accepted way of ending an export is not mistaken for a broken delivery', () => {
        const a = adapter();
        expect(storeInChunks(a, paragraph('p1', 70_000, 'a')).committed.ok).toBe(true);
        const begun = a.exportBegin();
        expect(begun.count).toBeGreaterThan(1);

        // The accepted protocol has no "I am done asking" message: the host asks for the next chunk and receives
        // nothing. Once every chunk has been handed out in order, that one past-the-end question is how the export
        // terminates, so it must not poison the completion check — while an out-of-range index asked for *before*
        // the sequence is exhausted still is a fault, which is the test above.
        for (let index = 0; index < begun.count; index += 1) {
            expect(a.exportChunk(begun.transferId, index)).not.toBeNull();
        }
        expect(a.exportChunk(begun.transferId, begun.count)).toBeNull();

        const ended = a.exportEnd(begun.transferId);
        expect(ended.ok).toBe(true);
        expect(ended.code).toBe('');
        expect(ended.bytes).toBe(begun.bytes);
        expect(ended.digest).toBe(begun.digest);
        expect(a.safety().exportedToken).toBe(begun.changeToken);
    });

    test('an interrupted export has a receipt that says cancelled, not one that still says unknown', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const begun = a.exportBegin();
        expect(a.exportChunk(begun.transferId, 0)).not.toBeNull();
        expect(receiptOutcome(a, begun.operationId)).toBe('unknown');
        expect(a.exportCancel(begun.transferId, 'the host went away').code).toBe('transferRetired');
        expect(receiptOutcome(a, begun.operationId)).toBe('cancelled');
        // A terminal outcome is not rewritable: a host that retried the cancellation cannot turn it into a commit.
        expect(a.exportEnd(begun.transferId).code).toBe('transferUnknown');
        expect(receiptOutcome(a, begun.operationId)).toBe('cancelled');
    });

    test('an ordinary export does not clear the dirty state, and only a host acknowledgment can', () => {
        const a = adapter();
        const loaded = loadWholeDocument(a, paragraph('p1', 300, 'a'));
        expect(loaded.committed.ok).toBe(true);
        expect(a.safety().dirty).toBe(true);

        const begun = a.exportBegin();
        for (let index = 0; index < begun.count; index += 1) {
            expect(a.exportChunk(begun.transferId, index)).not.toBeNull();
        }
        expect(a.exportEnd(begun.transferId).ok).toBe(true);
        expect(a.safety().dirty).toBe(true);
        expect(a.safety().exportedToken).toBe(begun.changeToken);
        expect(a.safety().persistedToken).toBe('');

        expect(a.notePersisted(begun.changeToken)).toBe(true);
        expect(a.safety().dirty).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.6-A-R1 (F-A07, item 5): re-import support is a claim about every boundary.
//
// The capture's own figure is the import byte-count gate. Calling a re-import supported on that alone would promise the
// host something it cannot do: the same configuration also has to be able to carry the bytes back inside its own
// transport. These cases hold the byte gate open and close a transport boundary, so the answer can only come from the
// boundaries that actually apply.
// ---------------------------------------------------------------------------

describe('a re-import is reported supported only when the transport can carry it (F-A07)', () => {
    test('the re-import claim is measured against the allowance in force and reports its figures', () => {
        // The claim is not the import byte-count check: it is derived from the per-message capacity the response
        // allowance actually leaves and the chunk count that capacity produces. Both figures are reported, so a run
        // that did not derive them cannot pass this lane. The same document is measured twice here, at the default
        // allowance and at the 4 KiB minimum, and the tighter allowance has to produce more messages.
        const wide = adapter();
        expect(storeInChunks(wide, paragraph('p1', 12_000, 'a'), 4_000).committed.ok).toBe(true);
        const atDefault = wide.recoveryExportBegin();
        expect(atDefault.ok).toBe(true);
        expect(atDefault.maxMessageBytes).toBeLessThanOrEqual(64 * 1024);
        expect(atDefault.reimportSupported).toBe(true);

        const tight = adapter(null, { maxInteropResponseBytes: 4 * 1024 });
        expect(storeInChunks(tight, paragraph('p1', 12_000, 'a'), 3_000).committed.ok).toBe(true);
        const atMinimum = tight.recoveryExportBegin();
        expect(atMinimum.ok).toBe(true);
        expect(atMinimum.maxMessageBytes).toBeLessThanOrEqual(4 * 1024);
        expect(atMinimum.count).toBeGreaterThan(atDefault.count);
        expect(atMinimum.reimportSupported).toBe(true);
        expect(atMinimum.count).toBeLessThanOrEqual(tight.transferAllowances().maxTransferChunks);
    });

    test('browser-local recovery makes the same claim the transport did', () => {
        // Recovery produces the bytes inside the browser, but the re-import it advertises would still have to cross
        // the transport, so both paths have to arrive at the same answer from the same boundaries rather than one
        // quoting the byte gate and the other quoting the transport.
        const a = adapter(null, { maxInteropResponseBytes: 4 * 1024 });
        expect(storeInChunks(a, paragraph('p1', 12_000, 'a'), 3_000).committed.ok).toBe(true);

        const recovery = a.recoverLocal();
        expect(recovery.ok).toBe(true);
        expect(recovery.recoveryOnly).toBe(false);

        const transport = a.recoveryExportBegin();
        expect(transport.ok).toBe(true);
        expect(transport.digest).toBe(recovery.digest);
        expect(transport.bytes).toBe(recovery.bytes);
        expect(transport.reimportSupported).toBe(recovery.reimportSupported);
    });
});

// ---------------------------------------------------------------------------
// WE-M1.6-A-R1 (F-A04): every terminal path finalizes the receipt it reached.
//
// An operation whose outcome this layer knows but has not written down is a hole: the host reconciles by identity, and
// an `unknown` where a `refused` is true tells it nothing. Each case below drives one terminal path and then reads the
// receipt back, checks that the transfer holds no buffers, and checks that the adapter has given up ownership of it.
// ---------------------------------------------------------------------------

describe('terminal paths finalize their receipts and release what they held (F-A04)', () => {
    // One import terminal path, described once so the sweep cannot quietly skip a case. Each case builds the adapter
    // it needs — the oversized-chunk case needs a tightened response allowance — and reports the identities the checks
    // below read back.
    interface TerminalCase {
        name: string;
        run: () => { a: ProductionEditor; transferId: string; operationId: string; code: string };
        outcome: string;
    }

    const cases: TerminalCase[] = [
        {
            name: 'a declaration that is not a positive byte count',
            run: () => {
                const a = adapter();
                const begun = a.loadBegin(null, 0, digestOf('anything'));
                return { a, transferId: begun.transferId, operationId: begun.operationId, code: begun.code };
            },
            outcome: 'refused',
        },
        {
            name: 'a declaration naming a digest this layer cannot verify',
            run: () => {
                const a = adapter();
                const begun = a.loadBegin(null, 100, 'DEADBEEF');
                return { a, transferId: begun.transferId, operationId: begun.operationId, code: begun.code };
            },
            outcome: 'refused',
        },
        {
            name: 'a commit asked for before the declared bytes arrived',
            run: () => {
                const a = adapter();
                const source = paragraph('p1', 300, 'a');
                const begun = a.loadBegin(null, utf8Length(source), digestOf(source));
                expect(a.loadChunk(begun.transferId, 0, source.slice(0, 100)).ok).toBe(true);
                const committed = a.loadCommit(begun.transferId);
                return { a, transferId: begun.transferId, operationId: begun.operationId, code: committed.code };
            },
            outcome: 'refused',
        },
        {
            name: 'a payload that does not match its declared digest',
            run: () => {
                const a = adapter();
                const source = paragraph('p1', 300, 'a');
                const begun = a.loadBegin(null, utf8Length(source), digestOf(source));
                expect(a.loadChunk(begun.transferId, 0, source.replace('aaa', 'bbb')).ok).toBe(true);
                const committed = a.loadCommit(begun.transferId);
                return { a, transferId: begun.transferId, operationId: begun.operationId, code: committed.code };
            },
            outcome: 'refused',
        },
        {
            name: 'a chunk that arrived out of order',
            run: () => {
                const a = adapter();
                const source = paragraph('p1', 300, 'a');
                const begun = a.loadBegin(null, utf8Length(source), digestOf(source));
                const accepted = a.loadChunk(begun.transferId, 1, source);
                return { a, transferId: begun.transferId, operationId: begun.operationId, code: accepted.code };
            },
            outcome: 'refused',
        },
        {
            name: 'a chunk that repeats one already taken',
            run: () => {
                const a = adapter();
                const source = paragraph('p1', 300, 'a');
                const begun = a.loadBegin(null, utf8Length(source), digestOf(source));
                // Only the first 100 characters are sent, so the transfer is still accepting and the repeat is seen as
                // a repeated chunk rather than a message about a transfer that has already finished.
                expect(a.loadChunk(begun.transferId, 0, source.slice(0, 100)).ok).toBe(true);
                const accepted = a.loadChunk(begun.transferId, 0, source.slice(0, 100));
                return { a, transferId: begun.transferId, operationId: begun.operationId, code: accepted.code };
            },
            outcome: 'refused',
        },
        {
            name: 'a chunk whose message exceeds the response allowance in force',
            run: () => {
                // A 4 KiB response allowance leaves a per-message text capacity well below the payload this case sends.
                const a = adapter(null, { maxInteropResponseBytes: 4 * 1024 });
                const source = paragraph('p1', 6_000, 'a');
                const begun = a.loadBegin(null, utf8Length(source), digestOf(source));
                const accepted = a.loadChunk(begun.transferId, 0, source);
                return { a, transferId: begun.transferId, operationId: begun.operationId, code: accepted.code };
            },
            outcome: 'refused',
        },
        {
            name: 'a cancellation, which is a terminal outcome the host chose',
            run: () => {
                const a = adapter();
                const source = paragraph('p1', 300, 'a');
                const begun = a.loadBegin(null, utf8Length(source), digestOf(source));
                expect(a.loadChunk(begun.transferId, 0, source).ok).toBe(true);
                const cancelled = a.loadCancel(begun.transferId, 'the host walked away');
                return { a, transferId: begun.transferId, operationId: begun.operationId, code: cancelled.code };
            },
            outcome: 'cancelled',
        },
    ];

    for (const scenario of cases) {
        test(scenario.name, () => {
            const run = scenario.run();
            expect(run.code).not.toBe('');
            expect(receiptOutcome(run.a, run.operationId)).toBe(scenario.outcome);

            // Whatever ended the import, no retained chunk survives it.
            expect(run.a.releaseBrowserResources().retainedChunks).toBe(0);

            // A terminal outcome that has already been recorded is not rewritten by a later step against the same
            // identity. WE-M1.6-A-R1 targeted closure (C03): a transfer that retired itself released its ownership when
            // it retired, so these late steps are answered from the bounded terminal receipt rather than from an import
            // still held in the slot - and the answer they give must not change the receipt the refusal already wrote.
            expect(receiptOutcome(run.a, run.operationId)).toBe(scenario.outcome);
            run.a.loadCancel(run.transferId, 'a late cancellation');
            run.a.loadCommit(run.transferId);
            expect(receiptOutcome(run.a, run.operationId)).toBe(scenario.outcome);
            expect(run.a.releaseBrowserResources().retainedChunks).toBe(0);

            // And the instance is free to start the next transfer, which is what released ownership means in practice.
            const next = run.a.loadBegin(null, 100, digestOf('anything'));
            expect(next.ok).toBe(true);
            expect(run.a.loadCancel(next.transferId, 'done').code).toBe('transferRetired');
        });
    }

    test('an export that never completed is closed by a cancellation, not left open', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const begun = a.exportBegin();
        expect(a.exportChunk(begun.transferId, 0)).not.toBeNull();
        // A broken delivery sequence is not terminal on its own: the export is still in flight and the host can still
        // cancel it, so the receipt honestly stays open until that happens.
        expect(a.exportChunk(begun.transferId, 5)).toBeNull();
        expect(receiptOutcome(a, begun.operationId)).toBe('unknown');
        expect(a.exportEnd(begun.transferId).ok).toBe(false);
        expect(receiptOutcome(a, begun.operationId)).toBe('unknown');

        expect(a.exportCancel(begun.transferId, 'the host lost its place').code).toBe('transferRetired');
        expect(receiptOutcome(a, begun.operationId)).toBe('cancelled');
        expect(a.releaseBrowserResources().retainedChunks).toBe(0);
        // Ownership released: a fresh export can start.
        expect(a.exportBegin().ok).toBe(true);
    });

    test('a disposal reports what it could not resolve rather than resolving it', () => {
        const a = adapter();
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const begun = a.exportBegin();
        expect(a.exportChunk(begun.transferId, 0)).not.toBeNull();
        expect(receiptOutcome(a, begun.operationId)).toBe('unknown');

        expect(a.dispose()).toBe(true);
        // The instance is closed, so it can no longer be asked; the receipt it left behind was an operation whose
        // outcome this layer never learned, and it says so rather than inventing one.
        const lookup = a.operationReceipt(begun.operationId);
        expect(lookup.found).toBe(true);
        if (lookup.found) {
            expect(lookup.receipt.outcome).toBe('unknown');
        }
        expect(a.releaseBrowserResources().retainedChunks).toBe(0);
    });
});

describe('a declined disposal leaves the adapter owning what it owned (F-A05)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    // An engine that counts the root operations this instance performed, so "released exactly once" is a measurement
    // rather than an inference. `accepts` lets a test model an engine that declines the claim instead of granting it.
    function countingEngine(accepts: boolean = true): { engine: EngineModule; counts: { register: number; dispose: number } } {
        const counts = { register: 0, dispose: 0 };
        const engine: EngineModule = {
            ...ENGINE,
            registerRoot: (name: string): boolean => {
                counts.register += 1;
                return accepts && ENGINE.registerRoot(name);
            },
            disposeRoot: (name: string): boolean => {
                counts.dispose += 1;
                return ENGINE.disposeRoot(name);
            },
        };
        return { engine, counts };
    }

    function owned(engine: EngineModule, scheduler: TimerScheduler | null): ProductionEditor {
        const created = new ProductionEditor({ engine, transfer: null, scheduler } as AdapterConfiguration);
        adapters.push(created);
        return created;
    }

    test('a disposal attempted while the session is still completing an update is declined, and can be retried', () => {
        const clock = manualClock();
        const counted = countingEngine();
        const a = owned(counted.engine, clock.scheduler);
        expect(a.attach(() => { }, document)).toBe(true);
        expect(counted.counts.register).toBe(1);

        let declined = false;
        a.onChange(() => {
            declined = a.dispose() === false;
        });

        // A request that has already reached the maximum delay is served inside the commit that provoked it, which is
        // the moment at which the session is mid-update and must decline a disposal.
        a.requestState();
        vi.advanceTimersByTime(1_000);
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        expect(declined).toBe(true);

        // The refusal left the instance exactly where it was: open, holding its document, still holding its root.
        expect(a.changeToken()).not.toBe('');
        expect(a.recoverLocal().ok).toBe(true);
        expect(counted.counts.dispose).toBe(0);

        // And once the update has returned, the same instance can be disposed validly, releasing the root once.
        expect(a.dispose()).toBe(true);
        expect(counted.counts.dispose).toBe(1);
        expect(a.dispose()).toBe(false);
        expect(counted.counts.dispose).toBe(1);
    });

    test('an engine that declines the root claim leaves the instance owning nothing to release', () => {
        const counted = countingEngine(false);
        const a = owned(counted.engine, null);
        expect(a.attach(() => { }, document)).toBe(false);
        expect(counted.counts.register).toBe(1);
        expect(counted.counts.dispose).toBe(0);

        // Disposal of an instance that never claimed a root releases no root, and the second attempt does not either.
        expect(a.dispose()).toBe(true);
        expect(a.dispose()).toBe(false);
        expect(counted.counts.dispose).toBe(0);
    });

    test('two instances own their lifecycles independently', () => {
        const first = countingEngine();
        const second = countingEngine();
        const a = owned(first.engine, null);
        const b = owned(second.engine, null);
        expect(a.attach(() => { }, document)).toBe(true);
        expect(b.attach(() => { }, document)).toBe(true);
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        expect(storeDocument(b, paragraph('p2', 300, 'b')).committed.ok).toBe(true);

        expect(a.dispose()).toBe(true);
        expect(b.changeToken()).not.toBe('');
        expect(b.recoverLocal().ok).toBe(true);
        expect(b.exportBegin().ok).toBe(true);
        expect(first.counts.dispose).toBe(1);
        expect(second.counts.dispose).toBe(0);
        expect(b.dispose()).toBe(true);
        expect(second.counts.dispose).toBe(1);
    });
});

describe('notification and connection safety (F-A06)', () => {
    beforeEach(() => {
        // The maximum-delay rule is about elapsed time, so the block owns the clock rather than sleeping against it.
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    function wired(scheduler: TimerScheduler | null): ProductionEditor {
        const created = new ProductionEditor({ engine: ENGINE, transfer: null, scheduler } as AdapterConfiguration);
        adapters.push(created);
        return created;
    }

    test('an asynchronous listener holds the one slot until it settles, and no second callback overtakes it', async () => {
        const clock = manualClock();
        const a = wired(clock.scheduler);
        let calls = 0;
        let resolveIt: () => void = () => { };
        a.onChange(() => {
            calls += 1;
            return new Promise<void>((resolve) => {
                resolveIt = resolve;
            });
        });

        expect(a.syncState()).toBe(true);
        expect(calls).toBe(1);
        expect(a.notificationOutstanding()).toBe(true);

        // The listener is still running. A fresh request and a scheduled delivery must not make a second callback.
        a.requestState();
        clock.run();
        expect(calls).toBe(1);
        expect(a.notificationOutstanding()).toBe(true);

        resolveIt();
        await Promise.resolve();
        expect(a.notificationOutstanding()).toBe(false);

        // The request that arrived during the delivery is served now, in its own slot, one callback at a time.
        clock.run();
        expect(calls).toBe(2);
    });

    test('a rejected host callback enters the same bounded failure budget a thrown one does', async () => {
        const clock = manualClock();
        const a = wired(clock.scheduler);
        let calls = 0;
        let rejectIt: (reason: Error) => void = () => { };
        a.onChange(() => {
            calls += 1;
            return new Promise<void>((_resolve, reject) => {
                rejectIt = reject;
            });
        });

        for (let round = 0; round < 20; round += 1) {
            a.requestState();
            clock.run();
            rejectIt(new Error('the host bridge failed'));
            await Promise.resolve();
        }

        expect(calls).toBe(8);
        expect(a.notificationFailures()).toBe(8);
        // The browser's own state is unaffected, and an explicit synchronise is the way back in.
        expect(a.syncState()).toBe(true);
        expect(calls).toBe(9);
        expect(a.notificationFailures()).toBe(0);
    });

    test('a maximum-delay delivery retires its slot, leaving no duplicate scheduled callback', () => {
        const clock = manualClock();
        const a = wired(clock.scheduler);
        const payloads: EditorStatePayload[] = [];
        a.onChange((payload) => {
            payloads.push(payload);
        });

        a.requestState();
        vi.advanceTimersByTime(1_000);
        a.requestState();
        expect(payloads.length).toBe(1);
        // The slot the first request was standing for is gone, so nothing is left to deliver the same state twice.
        expect(clock.pending()).toBe(0);
        clock.run();
        expect(payloads.length).toBe(1);
    });

    test('a mode request issued into a broken transport cannot lift the suspension', () => {
        const a = wired(null);
        expect(a.attach(() => { }, document)).toBe(true);
        const payloads: EditorStatePayload[] = [];
        a.onChange((payload) => {
            payloads.push(payload);
        });
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);

        a.noteHostConnectionState('unavailable');
        const suspended = payloads[payloads.length - 1];
        expect(suspended.suspended).toBe(true);
        expect(suspended.editing).toBe(false);

        // The host asks for editing while its transport is down. The request is recorded, and refused: the only event
        // that can lift the suspension is a confirmed connection restoration.
        expect(a.setHostAuthorizedEditing(true)).toBe(false);
        expect(a.hostConnectionState()).toBe('unavailable');
        const last = payloads[payloads.length - 1];
        expect(last.editing).toBe(false);
        expect(last.suspended).toBe(true);

        // The reconnect goes to the mode the host last authorized while it was genuinely connected, which is editing.
        // The refused request is not what decides this: an authorization made into a broken transport is not a valid one,
        // so it does not take effect retroactively once the transport returns.
        a.noteHostConnectionState('connected');
        expect(payloads[payloads.length - 1].editing).toBe(true);
        expect(payloads[payloads.length - 1].suspended).toBe(false);
    });

    test('a read-only posture survives a disconnect and a reconnect', () => {
        const a = wired(null);
        expect(a.attach(() => { }, document)).toBe(true);
        const payloads: EditorStatePayload[] = [];
        a.onChange((payload) => {
            payloads.push(payload);
        });

        expect(a.setHostAuthorizedEditing(false)).toBe(true);
        a.noteHostConnectionState('unavailable');
        expect(a.setHostAuthorizedEditing(true)).toBe(false);
        a.noteHostConnectionState('connected');
        expect(payloads[payloads.length - 1].editing).toBe(false);
        expect(payloads[payloads.length - 1].suspended).toBe(false);
    });

    test('a host that disposes the adapter from inside a notification leaves it closed, not half-closed', () => {
        const clock = manualClock();
        const a = wired(clock.scheduler);
        a.onChange(() => {
            a.dispose();
        });
        expect(a.attach(() => { }, document)).toBe(true);
        expect(storeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);

        a.syncState();
        expect(a.syncState()).toBe(false);
        expect(a.exportBegin().code).toBe('sessionDisposed');
        expect(a.loadBegin(null, 100, digestOf('anything')).code).toBe('sessionDisposed');
    });
});

