// WE-M1.6-A / WP1 — the production browser adapter.
//
// This is the second consumer of the shared browser layer. It is not an editor
// implementation: it composes the same EditorSession, renderer, selection bridge,
// command dispatcher, navigation, formatting and history that the Playground
// uses, and adds only what a production host needs around them — a per-instance
// root claim, per-instance identity, bounded document transfer, and a bounded
// state-notification policy.
//
// What it deliberately does NOT do (checkpoint B): define a Razor component, a
// public Blazor host API, a toolbar, or saved-state acknowledgement semantics.
// Those need the RCL project, which is out of scope here.
//
// Invariants this module owns:
//   * One canonical engine module identity. The engine is injected once and
//     validated; nothing here reaches for a second copy.
//   * One independent EditorSession and history owner per instance, with its own
//     root claim, so two editors can be open at once without sharing state.
//   * No import of any Playground module. The dependency runs one way.
//
// @see Docs/v2/milestones/WE-M1.6-HostIntegrationContract.md

import { EngineModule, isEngineModule, editorRootName } from './engine';
import { EditorSession, ReplacementAuthorization } from './session';
import {
    PresentationAllowances,
    allowancesOf,
    TransferAllowances,
    transferAllowancesOf,
} from './limits';
import {
    DOCUMENT_CHUNK_ENVELOPE,
    ChunkBudget,
    planChunkBudget,
    captureExport,
    ChunkedExport,
    DocumentImport,
    ExportCapture,
    TransferCode,
    TransferOutcome,
} from './transfer';
import {
    ChangeToken,
    ChangeTokenMinter,
    DocumentSafetySnapshot,
    OperationLedger,
    OperationReceipt,
    OperationLookup,
    OperationOutcome,
} from './identity';
import { HistorySettings } from './session';

// --- Bounded state notification (HostIntegrationContract §7) ---
//
// Animation-frame coalescing alone is NOT sufficient: a frame fires on every
// painted keystroke, so coalescing to frames still means one .NET call per
// keystroke. The policy here is a bounded latest-state delivery:
//
//   * a debounce interval, so a burst of edits collapses;
//   * a maximum delay, so a healthy host is never starved;
//   * at most one callback in flight;
//   * one pending slot holding the LATEST state (payload computed at delivery
//     time, not at request time, which is what makes it latest-state);
//   * bounded failure recovery — after a run of failures the adapter stops
//     retrying and requires an explicit synchronise;
//   * explicit synchronisation for the cases that must not wait.
//
// Notification identity is a separate sequence from the document change token:
// two notifications may legitimately carry the same document state, and one
// document commit may legitimately produce no notification at all.
const NOTIFICATION_INTERVAL_MS = 250;
const NOTIFICATION_MAX_DELAY_MS = 1_000;
const NOTIFICATION_FAILURE_LIMIT = 8;

/** Injectable so a test can drive time without waiting for it. */
export interface TimerScheduler {
    schedule(callback: () => void, delayMs: number): number | object;
    cancel(handle: number | object): void;
}

const DEFAULT_SCHEDULER: TimerScheduler = {
    schedule(callback: () => void, delayMs: number): number | object {
        return setTimeout(callback, delayMs) as object;
    },
    cancel(handle: number | object): void {
        clearTimeout(handle as ReturnType<typeof setTimeout>);
    },
};

/**
 * What the host connection is doing, as far as the browser can tell.
 * `lost` is definitive: the browser session survives, so browser-local recovery
 * is available and a destructive reload is not the first resort.
 */
export type HostConnectionState = 'connected' | 'unavailable' | 'lost';

/**
 * The bounded state payload a host receives. Scalars and small numbers only —
 * the payload must stay cheap no matter how large the document is, because the
 * whole point of the policy is that it runs on every edit.
 */
export interface EditorStatePayload {
    /** Distinct from any document identity; strictly increasing per instance. */
    notificationId: number;
    currentToken: string;
    exportedToken: string;
    persistedToken: string;
    dirty: boolean;
    unexportedEditsExist: boolean;
    hasDocument: boolean;
    editing: boolean;
    suspended: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    structuralNodes: number;
    undoGroups: number;
    redoGroups: number;
    hostConnection: HostConnectionState;
}

/** How this instance was built. Everything is injected; nothing is defaulted from the Playground. */
export interface AdapterConfiguration {
    engine: EngineModule;
    allowances?: Partial<PresentationAllowances> | null;
    transfer?: Partial<TransferAllowances> | null;
    /** How this instance's history is configured, passed through to the session unchanged. */
    history?: HistorySettings | null;
    scheduler?: TimerScheduler | null;
}

/** A load attempt that was refused before any chunk could be sent. */
export interface LoadStart {
    ok: boolean;
    transferId: string;
    operationId: string;
    code: TransferCode | 'ok';
    detail: string;
    declaredBytes: number;
}

/**
 * The production browser adapter.
 *
 * One instance owns one root claim, one EditorSession, one history, one operation ledger and one document transfer at a
 * time. Two instances can be open side by side and share nothing but the engine module they were both given.
 */
export class ProductionEditor {
    private readonly engine: EngineModule;
    private readonly presentation: PresentationAllowances;
    private readonly transfer: TransferAllowances;
    private readonly scheduler: TimerScheduler;
    private readonly session: EditorSession;
    private readonly ledger: OperationLedger;
    private readonly rootName: string;

    /** The transfer currently in flight, import or export. Only one at a time, by design. */
    private activeImport: DocumentImport | null = null;
    private activeExport: ChunkedExport | null = null;
    /** The operation identity behind each in-flight transfer, so a terminal step can close the right receipt. */
    private activeImportOperation = '';
    private activeExportOperation = '';
    private transferSequence = 0;

    // --- Notification policy state (HostIntegrationContract §7) ---
    private listener: (payload: EditorStatePayload) => void = () => {};
    private notificationSequence = 0;
    /** The one pending slot. It holds a request, not a payload: the payload is read at delivery time. */
    private pendingHandle: number | object | null = null;
    private pendingSince = 0;
    private inFlight = false;
    private consecutiveFailures = 0;
    private connection: HostConnectionState = 'connected';
    /** The editing mode the host last authorized, so a reconnect can resume to it and nothing else. */
    private authorizedEditing = true;
    private attached = false;
    private closed = false;
    /** The container placement this instance's painter was given, kept so a replacement can repaint. */
    private painter: (root: HTMLElement | null) => void = () => {};

    constructor(configuration: AdapterConfiguration) {
        if (!isEngineModule(configuration.engine)) {
            throw new TypeError('the production adapter needs the canonical engine module');
        }

        const presentation = allowancesOf(configuration.allowances ?? null);
        if (presentation.faults.length > 0) {
            throw new TypeError('the production adapter was given unacceptable allowances: '
                + presentation.faults.join('; '));
        }
        const transfer = transferAllowancesOf(configuration.transfer ?? null);
        if (transfer.faults.length > 0) {
            throw new TypeError('the production adapter was given unacceptable transfer allowances: '
                + transfer.faults.join('; '));
        }

        this.engine = configuration.engine;
        this.presentation = presentation.allowances;
        this.transfer = transfer.allowances;
        this.scheduler = configuration.scheduler ?? DEFAULT_SCHEDULER;

        // One session, one history, one root claim per instance. The root name is derived from the session's own instance
        // token, so the root this browser claims and the change tokens it mints name the same editor.
        this.session = new EditorSession(configuration.engine, this.presentation, configuration.history ?? null);
        this.rootName = editorRootName(this.session.instanceTokenOf());
        this.ledger = new OperationLedger(this.transfer.maxOperationReceipts, this.session.instanceTokenOf());
    }

    // --- Identity and reporting ---

    /** This instance's identity, shared by its root claim and its change tokens. */
    instanceId(): string {
        return this.session.instanceTokenOf();
    }

    /** The root element name this instance claimed. */
    rootNameOf(): string {
        return this.rootName;
    }

    presentationAllowances(): PresentationAllowances {
        return this.presentation;
    }

    transferAllowances(): TransferAllowances {
        return this.transfer;
    }

    changeToken(): string {
        return this.session.changeToken();
    }

    /** The committed / exported / persisted distinctions for this instance. */
    safety(): DocumentSafetySnapshot {
        return this.session.documentSafety();
    }

    /**
     * What became of an operation the caller names.
     *
     * A receipt that expired or was never minted is reported as such. Neither is turned into a success or a refusal,
     * and neither is inferred from the document token now in force.
     */
    operationReceipt(operationId: string): OperationLookup {
        return this.ledger.lookup(operationId);
    }

    /** The receipts currently retained, oldest first. Bounded by the reviewed receipt allowance. */
    retainedReceipts(): OperationReceipt[] {
        return this.ledger.retained();
    }

    // --- Attachment and lifecycle ---

    /**
     * Claim this instance's root and wire the shared renderer and selection bridge into it.
     *
     * Returns false rather than throwing when the engine declines the claim, so a caller can tell that this instance
     * never owned anything and must not try to release it.
     */
    attach(painter: (root: HTMLElement | null) => void, document: Document): boolean {
        if (this.attached || this.closed) {
            return false;
        }
        if (!this.engine.registerRoot(this.rootName)) {
            return false;
        }
        this.session.initialize();
        this.session.setProjectionPainter(painter);
        this.painter = painter;
        this.session.setCommitObserver(() => {
            this.requestState();
        });
        if (!this.session.attachSelection(document)) {
            this.engine.disposeRoot(this.rootName);
            return false;
        }
        // WP1: the same controlled editing and clipboard listeners the Playground attaches. Without them this adapter
        // would render and transfer but never edit, which would make it a second editor implementation rather than a
        // second consumer of the shared browser layer.
        this.session.attachEditing(document);
        this.session.attachClipboard(document);
        this.attached = true;
        return true;
    }

    /**
     * Release this instance: its session, its history and its root claim.
     *
     * Idempotent, because a page that tears an editor down twice should not see an error the second time.
     */
    dispose(): boolean {
        if (this.closed) {
            return false;
        }
        this.closed = true;
        this.cancelTimer();
        this.activeImport = null;
        this.activeExport = null;
        const released = this.session.dispose();
        this.engine.disposeRoot(this.rootName);
        this.attached = false;
        return released;
    }

    /**
     * Retire the temporary resources this instance holds without closing it.
     *
     * Used when the host is going away but the browser session survives: the transfer buffers and the receipt window
     * are released, the document and history stay.
     */
    releaseBrowserResources(): { retainedChunks: number; retainedReceipts: number } {
        const retainedChunks = (this.activeImport?.retainedChunks() ?? 0) + (this.activeExport === null ? 0 : 0);
        this.activeImport = null;
        this.activeExport = null;
        this.cancelTimer();
        return { retainedChunks, retainedReceipts: this.ledger.retained().length };
    }

    // --- Document import (WP2) ---

    /**
     * Begin a bounded document import.
     *
     * The transfer identity and the operation identity are minted here, before the first chunk is dispatched, so a host
     * that is interrupted can reconcile the operation by the exact identity it was given. The replacement authorization
     * is held by the transfer and checked where the replacement actually commits, not here.
     */
    loadBegin(expectedChangeToken: string | null, declaredBytes: number, declaredDigest: string): LoadStart {
        if (this.closed) {
            return { ok: false, transferId: '', operationId: '', code: 'sessionDisposed', detail: 'this adapter is closed', declaredBytes: 0 };
        }
        if (this.activeImport !== null || this.activeExport !== null) {
            return { ok: false, transferId: '', operationId: '', code: 'transferUnknown', detail: 'another transfer is in flight', declaredBytes };
        }

        const transferId = this.nextTransferId('load');
        const begun = this.ledger.begin('load', expectedChangeToken ?? '');
        const budget = this.chunkBudget(transferId, declaredDigest);
        if (!budget.ok) {
            return { ok: false, transferId, operationId: begun.operationId, code: 'budgetUnavailable', detail: budget.detail, declaredBytes };
        }

        const candidate = new DocumentImport(this.session, transferId, DOCUMENT_CHUNK_ENVELOPE, this.presentation,
            this.transfer, budget, expectedChangeToken);
        const started = candidate.begin(declaredBytes, declaredDigest);
        if (!started.ok) {
            this.ledger.record(begun.operationId, 'refused', '');
            return { ok: false, transferId, operationId: begun.operationId, code: started.code === '' ? 'transferUnknown' : started.code, detail: started.detail, declaredBytes };
        }
        this.activeImport = candidate;
        this.activeImportOperation = begun.operationId;
        return { ok: true, transferId, operationId: begun.operationId, code: 'ok', detail: '', declaredBytes };
    }

    /** Accept one chunk of an import the caller names. */
    loadChunk(transferId: string, index: number, text: string): TransferOutcome {
        const active = this.activeImport;
        if (active === null || active.transferId !== transferId) {
            return this.noImport(transferId);
        }
        return active.accept(index, text);
    }

    /** Publish a completed import. */
    loadCommit(transferId: string): TransferOutcome {
        const active = this.activeImport;
        if (active === null || active.transferId !== transferId) {
            return this.noImport(transferId);
        }
        const operationId = this.activeImportOperation;
        const committed = active.commit();
        this.activeImport = null;
        this.activeImportOperation = '';
        this.ledger.record(operationId, committed.ok ? 'committed' : 'refused', committed.changeToken);
        if (committed.ok) {
            // WP1: a replacement is a presentation change as well as a document change. The session projected the
            // document on its open path, and this is the call that puts that projection where the person can see and
            // edit it - the same placement the Playground host performs after an open. A refused commit repaints
            // nothing, so the document still in force stays on screen.
            this.paintCurrentProjection();
        }
        return committed;
    }

    /** Abandon an import. The document in force is untouched. */
    loadCancel(transferId: string, reason: string): TransferOutcome {
        const active = this.activeImport;
        if (active === null || active.transferId !== transferId) {
            return this.noImport(transferId);
        }
        const operationId = this.activeImportOperation;
        const cancelled = active.cancel(reason);
        this.activeImport = null;
        this.activeImportOperation = '';
        this.ledger.record(operationId, 'cancelled', '');
        return cancelled;
    }

    // --- Document export (WP2, WP3) ---

    /**
     * Begin an ordinary export of the document in force.
     *
     * The canonical bytes are captured once, here, and bound to the change token of the state they came from. Chunk
     * three of forty still comes from that capture after the person has kept typing, which is what makes an export a
     * claim about a specific document state rather than about whatever is on screen when the last message is sent.
     */
    exportBegin(): ExportStart {
        return this.beginExport(false);
    }

    /**
     * Begin a recovery export.
     *
     * The second boundary WP3 keeps apart: the same bytes, handed out when they sit above the ordinary export bound,
     * with `reimportSupported` stating honestly whether the same host configuration could put them back. A recovery
     * export is not persistence and does not clear the dirty state.
     */
    recoveryExportBegin(): ExportStart {
        return this.beginExport(true);
    }

    /** One chunk of an export the caller names, as the host will receive it. */
    exportChunk(transferId: string, index: number): DocumentChunk | null {
        const active = this.activeExport;
        if (active === null || active.transferIdOf() !== transferId) {
            return null;
        }
        return active.chunkAt(index);
    }

    /**
     * Finish an export.
     *
     * Only here does the exported token move, because only here have the bytes actually left the browser. The token that
     * moves is the one the capture was taken under, not whatever the document has become in the meantime.
     */
    exportEnd(transferId: string): ExportEnd {
        const active = this.activeExport;
        if (active === null || active.transferIdOf() !== transferId) {
            return { ok: false, code: 'transferUnknown', detail: 'no export is in flight under that transfer identity', changeToken: '', bytes: 0, digest: '' };
        }
        const capture = active.capture;
        const operationId = this.activeExportOperation;
        this.activeExport = null;
        this.activeExportOperation = '';
        this.session.noteExported(capture.changeToken);
        this.ledger.record(operationId, 'committed', capture.changeToken);
        this.requestState();
        return { ok: true, code: '', detail: '', changeToken: capture.changeToken, bytes: capture.bytes, digest: capture.digest };
    }

    /**
     * Recover this document's canonical bytes inside the browser, with no host connection involved.
     *
     * This is the recovery opportunity the contract requires when the connection is definitively lost but the browser
     * session survives: the bytes are produced by the session's own export path and returned whole, so nothing has to
     * cross the transport that is not working. It is not persistence, and it does not clear the dirty state.
     */
    recoverLocal(): ExportCapture {
        return captureExport(this.session, this.presentation, this.transfer, true);
    }

    /** Place the projection currently in force into this instance's container. */
    private paintCurrentProjection(): void {
        const root = this.session.projectedRoot();
        if (root !== null) {
            this.painter(root);
        }
    }

    /**
     * Tell this instance that the host has stored the state the caller names.
     *
     * This is the only thing that can move the persisted token, and therefore the only thing that can clear a dirty
     * state. An export cannot do it, and nothing here does it on its own.
     */
    notePersisted(changeToken: string): boolean {
        const accepted = this.session.notePersisted(changeToken);
        if (accepted) {
            this.requestState();
        }
        return accepted;
    }

    // --- Bounded state notification (HostIntegrationContract §7) ---

    /**
     * Register the host's state callback. One listener per instance, and the adapter never calls it more than once at a
     * time.
     */
    onChange(listener: (payload: EditorStatePayload) => void): void {
        this.listener = listener;
    }

    /**
     * Request a state delivery.
     *
     * Cheap and safe to call on every commit, which is why the commit observer calls it rather than the host's callback.
     * A burst of keystrokes collapses into one delivery, and a delivery cannot be pushed past the maximum delay.
     */
    requestState(): void {
        if (this.closed) {
            return;
        }
        if (this.pendingHandle !== null) {
            // One pending slot. The payload is read at delivery time, so the slot already guarantees the latest state;
            // a second request has nothing to add and must not extend the wait. It can, however, reach the maximum
            // delay, in which case it is served immediately rather than deferred again.
            if (this.now() - this.pendingSince >= NOTIFICATION_MAX_DELAY_MS) {
                this.deliver();
            }
            return;
        }
        this.pendingSince = this.now();
        this.pendingHandle = this.scheduler.schedule(() => {
            // The slot is consumed by the delivery it was standing for. A commit after this point opens a fresh slot
            // rather than being swallowed by a handle that has already fired.
            this.pendingHandle = null;
            this.pendingSince = 0;
            this.deliver();
        }, NOTIFICATION_INTERVAL_MS);
    }

    /**
     * Deliver the state now, and re-open the failure budget.
     *
     * This is the explicit synchronisation the contract requires: a host that needs an answer immediately, or that has
     * to recover from a run of failed deliveries, calls this rather than waiting for the debounce.
     */
    syncState(): boolean {
        if (this.closed) {
            return false;
        }
        this.cancelTimer();
        this.consecutiveFailures = 0;
        return this.deliver();
    }

    /** Stop a scheduled delivery. Used on close, and by a host that is going away. */
    cancelTimer(): void {
        if (this.pendingHandle === null) {
            return;
        }
        this.scheduler.cancel(this.pendingHandle);
        this.pendingHandle = null;
        this.pendingSince = 0;
    }

    private deliver(): boolean {
        if (this.inFlight) {
            // At most one callback in flight. A listener that provokes another request gets a fresh scheduled slot,
            // never a nested call.
            this.requestState();
            return false;
        }
        if (this.consecutiveFailures >= NOTIFICATION_FAILURE_LIMIT) {
            // Bounded failure recovery: a host that is not accepting callbacks is not chased. The state stays correct
            // in the browser, and an explicit synchronise is the way back.
            return false;
        }

        this.inFlight = true;
        this.notificationSequence += 1;
        try {
            this.listener(this.buildPayload(this.notificationSequence));
            this.inFlight = false;
            this.consecutiveFailures = 0;
            return true;
        } catch {
            this.inFlight = false;
            this.consecutiveFailures += 1;
            return false;
        }
    }

    /**
     * The state payload, read at delivery time.
     *
     * Every field is a scalar, so the cost of a delivery does not grow with the document. `notificationId` comes from
     * this instance's own sequence and is deliberately not the change token: two notifications can carry the same
     * document state, and one commit can produce no notification at all.
     */
    private buildPayload(notificationId: number): EditorStatePayload {
        const safety = this.session.documentSafety();
        const summary = this.session.summary();
        const history = this.session.historyAvailability();
        return {
            notificationId,
            currentToken: safety.currentToken,
            exportedToken: safety.exportedToken,
            persistedToken: safety.persistedToken,
            dirty: safety.dirty,
            unexportedEditsExist: safety.unexportedEditsExist,
            hasDocument: summary.hasDocument,
            editing: this.session.isEditing(),
            suspended: this.session.isEditingSuspended(),
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            structuralNodes: summary.structuralNodes ?? 0,
            undoGroups: history.undoGroups,
            redoGroups: history.redoGroups,
            hostConnection: this.connection,
        };
    }

    // --- Host connection state (HostIntegrationContract §7) ---

    /**
     * Report what the host connection is doing.
     *
     * While communication is unavailable, editing is suspended and the browser's state is retained rather than reloaded.
     * A resume goes only to the mode the host confirmed, never to whatever the browser would have preferred.
     */
    noteHostConnectionState(state: HostConnectionState): void {
        if (this.closed) {
            return;
        }
        this.connection = state;
        if (state === 'unavailable' || state === 'lost') {
            if (!this.session.isEditingSuspended()) {
                this.session.suspendEditing('host communication is ' + state, 'host');
            }
            this.syncState();
            return;
        }
        // 'connected': resume only to the host-authorized mode.
        this.session.setEditing(this.authorizedEditing);
        this.syncState();
    }

    /** The editing mode the host has authorized, recorded so a reconnect can resume to it. */
    setHostAuthorizedEditing(enabled: boolean): boolean {
        const accepted = this.session.setEditing(enabled);
        this.authorizedEditing = enabled;
        return accepted;
    }

    hostConnectionState(): HostConnectionState {
        return this.connection;
    }

    // --- Internals ---

    /**
     * The per-message text capacity for one transfer.
     *
     * Derived from the measured protocol envelope and the effective `maxInteropResponseBytes`, with the transfer identity
     * and digest at their actual widths and the counters reserved at their widest. Nothing here can widen the transport:
     * a tightened response allowance tightens chunks by itself.
     */
    private chunkBudget(transferId: string, digest: string): ChunkBudget {
        return planChunkBudget(DOCUMENT_CHUNK_ENVELOPE, this.presentation.maxInteropResponseBytes,
            { transferId, digest });
    }

    /** Mint a transfer identity, prefixed by this instance so it cannot be confused with another editor's. */
    private nextTransferId(kind: string): string {
        this.transferSequence += 1;
        return this.session.instanceTokenOf() + '-' + kind + this.transferSequence;
    }

    private beginExport(recovery: boolean): ExportStart {
        if (this.closed) {
            return this.exportRefusal('sessionDisposed', 'this adapter is closed');
        }
        if (this.activeExport !== null || this.activeImport !== null) {
            return this.exportRefusal('transferUnknown', 'another transfer is in flight');
        }

        // The operation identity is minted before any chunk is dispatched, so an export that was interrupted can be
        // reconciled by the identity the caller already holds.
        const begun = this.ledger.begin(recovery ? 'recoveryExport' : 'export', this.session.changeToken());

        const capture = captureExport(this.session, this.presentation, this.transfer, recovery);
        if (!capture.ok) {
            this.ledger.record(begun.operationId, 'refused', '');
            return {
                ok: false, transferId: '', operationId: begun.operationId,
                code: capture.code === '' ? 'documentRefused' : capture.code,
                detail: capture.detail,
                count: 0, bytes: capture.bytes, digest: '', changeToken: capture.changeToken,
                reimportSupported: capture.reimportSupported, recoveryOnly: false,
                ordinaryLimit: capture.ordinaryLimit, maxMessageBytes: 0,
            };
        }

        const transferId = this.nextTransferId(recovery ? 'recover' : 'export');
        const budget = this.chunkBudget(transferId, capture.digest);
        if (!budget.ok) {
            this.ledger.record(begun.operationId, 'refused', '');
            return this.exportRefusal('budgetUnavailable', budget.detail, transferId, begun.operationId, capture);
        }

        const candidate = new ChunkedExport(capture, DOCUMENT_CHUNK_ENVELOPE, budget, this.transfer.maxTransferChunks);
        const fault = candidate.fault();
        if (fault.code !== '') {
            this.ledger.record(begun.operationId, 'refused', '');
            return this.exportRefusal(fault.code, fault.detail, transferId, begun.operationId, capture);
        }

        candidate.setTransferId(transferId);
        this.activeExport = candidate;
        this.activeExportOperation = begun.operationId;
        return {
            ok: true,
            transferId,
            operationId: begun.operationId,
            code: 'ok',
            detail: '',
            count: candidate.count(),
            bytes: capture.bytes,
            digest: capture.digest,
            changeToken: capture.changeToken,
            reimportSupported: capture.reimportSupported,
            recoveryOnly: capture.recoveryOnly,
            ordinaryLimit: capture.ordinaryLimit,
            maxMessageBytes: candidate.maxMessageBytes(),
        };
    }

    private exportRefusal(code: TransferCode, detail: string, transferId = '', operationId = '',
        capture: ExportCapture | null = null): ExportStart {
        return {
            ok: false,
            transferId,
            operationId,
            code,
            detail,
            count: 0,
            bytes: capture === null ? 0 : capture.bytes,
            digest: '',
            changeToken: capture === null ? '' : capture.changeToken,
            reimportSupported: capture === null ? false : capture.reimportSupported,
            recoveryOnly: false,
            ordinaryLimit: capture === null ? 0 : capture.ordinaryLimit,
            maxMessageBytes: 0,
        };
    }

    private now(): number {
        return Date.now();
    }

    /** The shape of "there is no such import in flight", built once rather than written three times. */
    private noImport(transferId: string): TransferOutcome {
        return {
            ok: false,
            code: 'transferUnknown',
            detail: 'no import is in flight under that transfer identity',
            phase: 'idle',
            transferId,
            receivedBytes: 0,
            chunks: 0,
            declaredBytes: -1,
            nodeCount: 0,
            snapshotGeneration: 0,
            projectionGeneration: 0,
            changeToken: '',
        };
    }
}

/** One chunk of an export, as the host will receive it. */
export interface DocumentChunk {
    transferId: string;
    index: number;
    count: number;
    bytes: number;
    digest: string;
    text: string;
}

/** What starting an export produced, including the transport bound a host can check its own messages against. */
export interface ExportStart {
    ok: boolean;
    transferId: string;
    operationId: string;
    code: TransferCode | 'ok';
    detail: string;
    /** The messages this export produces, or 0 when it was refused. */
    count: number;
    /** The declared canonical byte count of the whole document. */
    bytes: number;
    digest: string;
    /** The change token of the state these bytes came from. */
    changeToken: string;
    /** Whether the same host configuration could re-import these bytes. */
    reimportSupported: boolean;
    /** Whether these bytes are above the ordinary export bound and are recovery-only. */
    recoveryOnly: boolean;
    /** The bound an ordinary export had to satisfy. */
    ordinaryLimit: number;
    /** The largest message this export produces, measured under the host's encoder. */
    maxMessageBytes: number;
}

/** What finishing an export produced. */
export interface ExportEnd {
    ok: boolean;
    code: TransferCode | '';
    detail: string;
    changeToken: string;
    bytes: number;
    digest: string;
}
