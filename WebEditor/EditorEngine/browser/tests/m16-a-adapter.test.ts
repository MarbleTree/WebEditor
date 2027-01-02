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
    type EngineModule,
    type TransferAllowances,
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

function adapter(transfer: Partial<TransferAllowances> | null = null): ProductionEditor {
    const created = new ProductionEditor({ engine: ENGINE, transfer } as AdapterConfiguration);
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
function loadWholeDocument(a: ProductionEditor, source: string, expectedToken: string | null = null) {
    const begun = a.loadBegin(expectedToken, source.length, digestOf(source));
    const accepted = a.loadChunk(begun.transferId, 0, source);
    const committed = a.loadCommit(begun.transferId);
    return { begun, accepted, committed };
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
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const before = a.recoverLocal();

        const source = paragraph('p2', 400, 'b');
        const begun = a.loadBegin(null, source.length, digestOf(source));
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
        const begun = a.loadBegin(null, source.length, 'wrong-digest');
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
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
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
        const begun = a.loadBegin(null, 100, 'not-a-real-digest');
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
        const second = loadWholeDocument(a, paragraph('p2', 100, 'b'));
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
        const begun = a.loadBegin(null, 100, 'not-a-real-digest');
        const unknown = a.operationReceipt('op-never-dispatched');
        expect(unknown.found).toBe(false);
        if (!unknown.found) {
            expect(unknown.reason).toBe('neverMinted');
        }
        expect(a.operationReceipt(begun.operationId).found).toBe(true);
    });

    test('retiring temporary resources releases an in-flight transfer but keeps the document', () => {
        const a = adapter();
        expect(loadWholeDocument(a, paragraph('p1', 300, 'a')).committed.ok).toBe(true);
        const source = paragraph('p2', 400, 'b');
        const begun = a.loadBegin(null, source.length, digestOf(source));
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

