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
    chunkOffsets,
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
import { PlaygroundCode } from './codes';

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
 * A New Document request, decided at the same replacement boundary a Load is decided at.
 *
 * WE-M1.6-A-R1 (F-A01): the contract treats a new document as a replacement — it discards the document in force — so it
 * reports the same three outcomes a load does at its commit: accepted, refused on the token, or refused because the caller
 * did not declare the discard of work the host was never given.
 */
export interface NewDocumentResult {
    ok: boolean;
    /** The operation identity minted for this request, so its receipt can be reconciled later. */
    operationId: string;
    /** The replacement boundary's Playground code when it refused, otherwise null. */
    code: PlaygroundCode | null;
    /** The canonical classification when the boundary itself declined the document. */
    classification: string;
    detail: string;
    /** The change token the new document now carries, or the empty string when nothing was created. */
    changeToken: string;
    nodeCount: number;
    snapshotGeneration: number;
    projectionGeneration: number;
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
    /**
     * WE-M1.6-A-R1 targeted closure (C03): the transfers this instance has ended on a definite refusal, as one small
     * record each, kept inside the reviewed receipt window. This is what lets a late request against an identity this
     * instance has finished with be answered honestly, without keeping the transfer - or its buffers - alive, and without
     * retaining one entry per transfer forever.
     */
    private terminalTransfers = new Map<string, string>();
    private terminalTransfersRetainedFrom = 0;
    private terminalTransfersRetired = 0;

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
    /** Whether this instance currently holds the engine root claim, so it can be released exactly once. */
    private rootClaimed = false;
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
        this.rootClaimed = true;
        this.session.initialize();
        this.session.setProjectionPainter(painter);
        this.painter = painter;
        this.session.setCommitObserver(() => {
            this.requestState();
        });
        if (!this.session.attachSelection(document)) {
            // WE-M1.6-A-R1 (F-A05): the claim this instance made is released here, and the claim is recorded as released,
            // so a later dispose() does not release the same root a second time. The instance is left unattached rather
            // than closed: the caller may attach again, and until it does this adapter owns nothing.
            this.engine.disposeRoot(this.rootName);
            this.rootClaimed = false;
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
        this.cancelTimer();
        const released = this.session.dispose();
        if (!released) {
            // WE-M1.6-A-R1 (F-A05): the session declined disposal — it is still completing an update — so this instance
            // still owns its session, its history and its root. Marking the adapter closed and releasing the root anyway
            // would strand a live document behind an adapter that reports itself dead, and would leave the root released
            // by an attempt that did not happen. Nothing is marked closed and the root stays claimed, so the caller can
            // make a valid disposal once the update it is running inside has returned.
            return false;
        }
        this.closed = true;
        this.activeImport = null;
        this.activeExport = null;
        if (this.rootClaimed) {
            this.engine.disposeRoot(this.rootName);
            this.rootClaimed = false;
        }
        this.attached = false;
        return true;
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
        // WE-M1.6-A-R1 targeted closure (C03): the terminal transfer records are released with the rest of the temporary
        // resources. A later request against one of those identities is then honestly an unknown one: this instance said
        // what it could say at the time, and can no longer describe it.
        this.terminalTransfers.clear();
        this.terminalTransfersRetainedFrom = this.transferSequence + 1;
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
     *
     * WE-M1.6-A-R1 (F-A01): the discard declaration is part of the authorization the transfer carries, so a load cannot
     * replace a document the person has unsaved work in unless the caller said it may.
     */
    loadBegin(expectedChangeToken: string | null, declaredBytes: number, declaredDigest: string,
        discardUnexportedEdits = false): LoadStart {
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
            // WE-M1.6-A-R1 targeted closure (C03): an unavailable chunk budget is a definite terminal refusal - no chunk
            // of this payload can be sent under this configuration - so the operation receipt is closed here rather than
            // left unknown for a terminal step the host will never take.
            this.ledger.record(begun.operationId, 'refused', '');
            this.recordTerminalTransfer(transferId, 'budgetUnavailable');
            return { ok: false, transferId, operationId: begun.operationId, code: 'budgetUnavailable', detail: budget.detail, declaredBytes };
        }

        const candidate = new DocumentImport(this.session, transferId, DOCUMENT_CHUNK_ENVELOPE, this.presentation,
            this.transfer, budget, expectedChangeToken, discardUnexportedEdits);
        const started = candidate.begin(declaredBytes, declaredDigest);
        if (!started.ok) {
            this.ledger.record(begun.operationId, 'refused', '');
            this.recordTerminalTransfer(transferId, started.code);
            return { ok: false, transferId, operationId: begun.operationId, code: started.code === '' ? 'transferUnknown' : started.code, detail: started.detail, declaredBytes };
        }
        this.activeImport = candidate;
        this.activeImportOperation = begun.operationId;
        return { ok: true, transferId, operationId: begun.operationId, code: 'ok', detail: '', declaredBytes };
    }

    /**
     * Accept one chunk of an import the caller names.
     *
     * WE-M1.6-A-R1 (F-A04): a chunk refusal that retires the transfer is already a terminal outcome for this operation
     * — a payload that arrived out of order, or that broke the declared byte count or digest, cannot be repaired by
     * waiting — so the receipt is finalized as refused here rather than left open for a terminal step the host may never
     * take. A refusal that leaves the transfer accepting keeps the receipt open, which is the honest answer.
     */
    loadChunk(transferId: string, index: number, text: string): TransferOutcome {
        const active = this.activeImport;
        if (active === null || active.transferId !== transferId) {
            return this.noImport(transferId);
        }
        const accepted = active.accept(index, text);
        if (accepted.phase === 'retired') {
            // WE-M1.6-A-R1 (F-A04): a chunk refusal that retires the transfer is already a known terminal outcome, so the
            // receipt is finalized rather than left unknown.
            this.ledger.record(this.activeImportOperation, 'refused', '');
            // WE-M1.6-A-R1 targeted closure (C03): the import released its buffers as it retired, and its ownership of
            // this instance ends at the same moment. An earlier revision kept the emptied import in the active slot, so
            // the host had to send a redundant cancel or commit before it could start the next transfer. The terminal
            // record is what keeps the retired identity answerable after that.
            this.recordTerminalTransfer(transferId, accepted.code);
            this.activeImport = null;
            this.activeImportOperation = '';
        }
        return accepted;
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
        if (!committed.ok && committed.phase === 'retired') {
            this.recordTerminalTransfer(transferId, committed.code);
        }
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

    /**
     * Create a new empty document, under the same replacement protection a Load is subject to.
     *
     * WE-M1.6-A-R1 (F-A01): a new document discards the one in force, so the accepted contract authorizes it against the
     * current token and requires the discard declaration in exactly the way `loadCommit` does. The work happens on the
     * session's single open path — this method mints the operation identity and hands the authorization over, and adds no
     * second replacement boundary of its own.
     */
    newDocument(expectedChangeToken: string | null, discardUnexportedEdits: boolean): NewDocumentResult {
        if (this.closed) {
            return { ok: false, operationId: '', code: null, classification: 'sessionDisposed', detail: 'this adapter is closed',
                changeToken: '', nodeCount: 0, snapshotGeneration: 0, projectionGeneration: 0 };
        }
        if (this.activeImport !== null || this.activeExport !== null) {
            return { ok: false, operationId: '', code: null, classification: 'transferInFlight',
                detail: 'a document transfer is in flight, so a replacement is refused',
                changeToken: '', nodeCount: 0, snapshotGeneration: 0, projectionGeneration: 0 };
        }

        const begun = this.ledger.begin('newDocument', expectedChangeToken ?? '');
        const authorization: ReplacementAuthorization = {
            expectedChangeToken,
            requireDistinctDocument: true,
            discardUnexportedEdits,
        };
        const opened = this.session.newEmpty(authorization);
        this.ledger.record(begun.operationId, opened.ok ? 'committed' : 'refused',
            opened.ok ? this.session.changeToken() : '');
        if (opened.ok) {
            // The same placement a committed load performs: the session projected the new document, and this is the call
            // that puts that projection where the person can see and edit it. A refused replacement repaints nothing.
            this.paintCurrentProjection();
            this.requestState();
        }
        return {
            ok: opened.ok,
            operationId: begun.operationId,
            code: opened.code,
            classification: opened.classification,
            detail: opened.ok ? '' : opened.classification,
            changeToken: opened.ok ? this.session.changeToken() : '',
            nodeCount: opened.nodeCount,
            snapshotGeneration: opened.snapshotGeneration,
            projectionGeneration: opened.projectionGeneration,
        };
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

    /**
     * One chunk of an export the caller names, as the host will receive it.
     *
     * WE-M1.6-A-R1 (F-A03): handing a chunk out is recorded, so this is the delivery path rather than a read. A chunk
     * index outside the range this export produces, or one that repeats or skips, is refused and the export remembers that
     * its sequence is broken.
     */
    exportChunk(transferId: string, index: number): DocumentChunk | null {
        const active = this.activeExport;
        if (active === null || active.transferIdOf() !== transferId) {
            return null;
        }
        return active.deliver(index).chunk;
    }

    /**
     * Finish an export.
     *
     * Only here does the exported token move, and only when every chunk of the capture has actually been delivered in
     * order and carries the capture's whole byte count. WE-M1.6-A-R1 (F-A03): invoking this method is not evidence that
     * bytes left the browser — an earlier revision advanced the token on the strength of the call alone, which turned
     * "the host said it was done" into "the browser sent it". A refusal leaves the export in flight and its receipt
     * unresolved, so the host can still deliver what is missing and finish honestly.
     *
     * A recovery export does move the exported token, because the bytes did go out, but it records that the move was
     * recovery-only: that is what lets a later persistence acknowledgment for the same token be refused rather than
     * clearing a dirty state on the strength of bytes that were never stored.
     */
    exportEnd(transferId: string): ExportEnd {
        const active = this.activeExport;
        if (active === null || active.transferIdOf() !== transferId) {
            const terminal = this.terminalTransfers.get(transferId);
            if (terminal !== undefined) {
                return { ok: false, code: 'transferRetired', detail: 'the export under that transfer identity ended terminally: ' + terminal,
                    changeToken: '', bytes: 0, digest: '' };
            }
            return { ok: false, code: 'transferUnknown', detail: 'no export is in flight under that transfer identity',
                changeToken: '', bytes: 0, digest: '' };
        }
        const capture = active.capture;
        const delivery = active.deliveryComplete();
        if (!delivery.complete) {
            return { ok: false, code: delivery.code, detail: delivery.detail,
                changeToken: capture.changeToken, bytes: capture.bytes, digest: capture.digest };
        }
        const operationId = this.activeExportOperation;
        this.activeExport = null;
        this.activeExportOperation = '';
        // WE-M1.6-A-R1 targeted closure (C02): the byte count and digest this browser measured for the bytes it handed
        // out cross this seam, so a later host acknowledgment can be checked against them rather than taken on trust.
        this.session.noteExported(capture.changeToken, capture.recoveryOnly, capture.bytes, capture.digest);
        this.ledger.record(operationId, 'committed', capture.changeToken);
        this.requestState();
        return { ok: true, code: '', detail: '', changeToken: capture.changeToken, bytes: capture.bytes,
            digest: capture.digest };
    }

    /**
     * Abandon an export.
     *
     * WE-M1.6-A-R1 (F-A03/F-A04): an interrupted export has to be closable, and closing it has to retire the transfer and
     * finalize its receipt rather than leaving an operation whose outcome is known but unrecorded. The document and its
     * dirty state are untouched: nothing about an export that did not finish changes what the browser holds.
     */
    exportCancel(transferId: string, reason: string): ExportEnd {
        const active = this.activeExport;
        if (active === null || active.transferIdOf() !== transferId) {
            return { ok: false, code: 'transferUnknown', detail: 'no export is in flight under that transfer identity',
                changeToken: '', bytes: 0, digest: '' };
        }
        const capture = active.capture;
        const operationId = this.activeExportOperation;
        this.activeExport = null;
        this.activeExportOperation = '';
        this.ledger.record(operationId, 'cancelled', '');
        return { ok: false, code: 'transferRetired', detail: 'the export was cancelled: ' + reason,
            changeToken: capture.changeToken, bytes: capture.bytes, digest: capture.digest };
    }

    /**
     * Recover this document's canonical bytes inside the browser, with no host connection involved.
     *
     * This is the recovery opportunity the contract requires when the connection is definitively lost but the browser
     * session survives: the bytes are produced by the session's own export path and returned whole, so nothing has to
     * cross the transport that is not working. It is not persistence, and it does not clear the dirty state.
     */
    recoverLocal(): ExportCapture {
        const capture = captureExport(this.session, this.presentation, this.transfer, true);
        const reimport = this.reimportJustified(capture);
        return capture.reimportSupported === reimport ? capture : { ...capture, reimportSupported: reimport };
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
     *
     * WE-M1.6-A-R1 targeted closure (C02): where the receiver can say what it received, it says so here. For a state the
     * person has edited, an acknowledgment is credited only against a completed ordinary export of that same state, and
     * a receiver report that disagrees with the bytes this browser handed out refuses the acknowledgment rather than
     * clearing the dirty state on the strength of a document the host may not have written.
     */
    notePersisted(changeToken: string, receiverBytes = -1, receiverDigest = ''): boolean {
        const accepted = this.session.notePersisted(changeToken, receiverBytes, receiverDigest);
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
                // WE-M1.6-A-R1 (F-A06): the slot is retired before the immediate delivery, not after it. Serving the
                // maximum delay while leaving the handle in place left a scheduled callback standing for a request that
                // had already been answered, so the host got the same state twice and the "at most one outstanding
                // callback" property was a matter of timing rather than of construction.
                this.cancelTimer();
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
     * to recover from a run of failed deliveries, calls this rather than waiting for the debounce. It reports that a
     * callback was made; for an asynchronous listener the callback is still running when it returns, and
     * `notificationOutstanding()` is how a caller can tell.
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

    /** Whether a listener this instance called has still not finished. */
    notificationOutstanding(): boolean {
        return this.inFlight;
    }

    /** How many deliveries have failed in a row, which is what the failure budget is made of. */
    notificationFailures(): number {
        return this.consecutiveFailures;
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
        let produced: unknown;
        try {
            produced = this.listener(this.buildPayload(this.notificationSequence));
        } catch {
            this.inFlight = false;
            this.consecutiveFailures += 1;
            return false;
        }

        // WE-M1.6-A-R1 (F-A06): a listener that returned a promise has not finished, and a listener that returned one
        // that later rejects has failed — a thrown exception was never the only way a host callback can go wrong. The
        // slot stays occupied until the listener's own work settles, so a second delivery cannot overtake it, and a
        // rejection enters the same bounded failure budget a throw does.
        if (typeof produced === 'object' && produced !== null
            && typeof (produced as { then?: unknown }).then === 'function') {
            void Promise.resolve(produced).then(
                () => {
                    this.finishDelivery();
                },
                () => {
                    this.failDelivery();
                },
            );
            return true;
        }

        this.finishDelivery();
        return true;
    }

    /** A delivery that completed: the slot is free again and the failure budget is re-opened. */
    private finishDelivery(): void {
        this.inFlight = false;
        this.consecutiveFailures = 0;
    }

    /** A delivery that failed, by throw or by rejected promise. */
    private failDelivery(): void {
        this.inFlight = false;
        this.consecutiveFailures += 1;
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

    /**
     * The editing mode the host has authorized, recorded so a reconnect can resume to it and nothing else.
     *
     * WE-M1.6-A-R1 (F-A06): while host communication is unavailable, editing stays suspended whatever the caller asks for,
     * and the request is not recorded either — an authorization made into a broken transport is not a valid one, so it
     * must not take effect retroactively when the connection comes back. The only event that can lift the suspension is a
     * confirmed connection restoration, and the mode it restores to is the last one the host authorized while it was
     * genuinely connected. A request for read-only is recorded the same way, so a read-only posture survives a disconnect
     * and a reconnect rather than defaulting back to editing.
     */
    setHostAuthorizedEditing(enabled: boolean): boolean {
        if (this.connection !== 'connected') {
            return false;
        }
        this.authorizedEditing = enabled;
        return this.session.setEditing(enabled);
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

    /** The trailing sequence of a transfer identity this instance minted, or -1 for anything else. */
    private transferSequenceOf(transferId: string): number {
        if (typeof transferId !== 'string' || !transferId.startsWith(this.session.instanceTokenOf() + '-')) {
            return -1;
        }
        const match = /\d+$/.exec(transferId);
        if (match === null) {
            return -1;
        }
        const sequence = Number(match[0]);
        return Number.isSafeInteger(sequence) && sequence > 0 ? sequence : -1;
    }

    /**
     * WE-M1.6-A-R1 targeted closure (C03): record that a transfer this instance minted ended on a definite refusal.
     *
     * One small record per transfer, inside a window the size of the reviewed receipt allowance, plus two scalars. A
     * late request against a recorded identity is answered with the code that ended it; a request against an identity
     * that has aged out of the window is answered as an unknown one, which is the same honesty the operation ledger
     * applies to a retired receipt. Nothing here keeps a payload alive, and nothing here grows with the number of
     * transfers the session runs.
     */
    private recordTerminalTransfer(transferId: string, code: string): void {
        if (transferId === '' || code === '' || this.terminalTransfers.has(transferId)) {
            return;
        }
        this.terminalTransfers.set(transferId, code);
        while (this.terminalTransfers.size > this.transfer.maxOperationReceipts) {
            const oldest = this.terminalTransfers.keys().next().value as string | undefined;
            if (oldest === undefined) {
                break;
            }
            this.terminalTransfers.delete(oldest);
            this.terminalTransfersRetired += 1;
            const sequence = this.transferSequenceOf(oldest);
            if (sequence >= this.terminalTransfersRetainedFrom) {
                this.terminalTransfersRetainedFrom = sequence + 1;
            }
        }
    }

    /**
     * The total retained transfer-receipt state, as scalars a regression can assert against.
     *
     * `retained` can never exceed the reviewed allowance however many transfers the session runs; `retired` is a count
     * rather than a collection.
     */
    transferReceiptAccounting(): { retained: number; window: number; retired: number; mintedUpTo: number; retainedFrom: number } {
        return {
            retained: this.terminalTransfers.size,
            window: this.transfer.maxOperationReceipts,
            retired: this.terminalTransfersRetired,
            mintedUpTo: this.transferSequence,
            retainedFrom: this.terminalTransfersRetainedFrom,
        };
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
                reimportSupported: false, recoveryOnly: false,
                ordinaryLimit: capture.ordinaryLimit, maxMessageBytes: 0,
            };
        }

        // WE-M1.6-A-R1 (F-A07): the answer is measured once, against the boundaries a re-import would really face, and
        // every path below reports that same answer. A capture that never produced bytes cannot be re-imported, so the
        // refusal above says so rather than passing on the capture's byte-gate answer about a payload it never measured.
        const reimport = this.reimportJustified(capture);

        const transferId = this.nextTransferId(recovery ? 'recover' : 'export');
        const budget = this.chunkBudget(transferId, capture.digest);
        if (!budget.ok) {
            this.ledger.record(begun.operationId, 'refused', '');
            this.recordTerminalTransfer(transferId, 'budgetUnavailable');
            return this.exportRefusal('budgetUnavailable', budget.detail, transferId, begun.operationId, capture,
                reimport);
        }

        const candidate = new ChunkedExport(capture, DOCUMENT_CHUNK_ENVELOPE, budget, this.transfer.maxTransferChunks);
        const fault = candidate.fault();
        if (fault.code !== '') {
            this.ledger.record(begun.operationId, 'refused', '');
            this.recordTerminalTransfer(transferId, fault.code);
            return this.exportRefusal(fault.code, fault.detail, transferId, begun.operationId, capture, reimport);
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
            reimportSupported: reimport,
            recoveryOnly: capture.recoveryOnly,
            ordinaryLimit: capture.ordinaryLimit,
            maxMessageBytes: candidate.maxMessageBytes(),
        };
    }

    private exportRefusal(code: TransferCode, detail: string, transferId = '', operationId = '',
        capture: ExportCapture | null = null, reimport = false): ExportStart {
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
            reimportSupported: reimport,
            recoveryOnly: false,
            ordinaryLimit: capture === null ? 0 : capture.ordinaryLimit,
            maxMessageBytes: 0,
        };
    }

    /**
     * Whether this host configuration could actually put the captured bytes back through its own import path.
     *
     * WE-M1.6-A-R1 (F-A07): the capture's own figure is the byte-count gate, and a byte-count gate alone is not enough
     * to call a re-import supported. The same configuration also has to be able to carry the bytes: the response
     * allowance in force has to leave room for a chunk envelope at all, and the split that capacity produces has to
     * fit inside the chunk-count allowance. A document that clears the import gate but cannot be delivered inside the
     * transport is reported as unsupported, because this layer never claims a re-import it has no evidence for.
     *
     * The probe identity is the one the next transfer would mint if it were a load, which is the width the host's own
     * re-import identity will have; the counters in the envelope are already reserved at their widest.
     */
    private reimportJustified(capture: ExportCapture): boolean {
        if (!capture.reimportSupported) {
            return false;
        }
        const budget = this.chunkBudget(this.session.instanceTokenOf() + '-load' + (this.transferSequence + 1),
            capture.digest);
        if (!budget.ok) {
            return false;
        }
        return chunkOffsets(capture.text, budget.textBytes).length <= this.transfer.maxTransferChunks;
    }

    private now(): number {
        return Date.now();
    }

    /** The shape of "there is no such import in flight", built once rather than written three times. */
    private noImport(transferId: string): TransferOutcome {
        const terminal = this.terminalTransfers.get(transferId);
        if (terminal !== undefined) {
            // WE-M1.6-A-R1 targeted closure (C03): this instance finished with that transfer on a definite refusal and
            // still owns the answer. The code that ended it is reported rather than a fresh guess, and a further step
            // against the same identity cannot turn it into a publication.
            return {
                ok: false,
                code: 'transferRetired',
                detail: 'the import under that transfer identity ended terminally: ' + terminal,
                phase: 'retired',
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
