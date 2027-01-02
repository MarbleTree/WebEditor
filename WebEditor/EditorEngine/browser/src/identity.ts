// WE-M1.6-A (WP4): browser-side operation identity.
//
// A host that asks this layer to replace a document has to be able to say *which* document it meant to replace, and a
// host that was interrupted partway through an operation has to be able to ask what became of it. Neither question can
// be answered from the current document alone: the current token says what is in force now, not what was in force when
// the request was made, and the absence of a receipt says nothing about whether the operation succeeded.
//
// Three separate pieces of state answer three separate questions, and keeping them distinct is the point of this module:
//
//   - the **change token** identifies the document state this layer has committed;
//   - the **export token** identifies the state whose canonical bytes this layer has handed out;
//   - the **persisted token** identifies the state the host has confirmed it stored.
//
// A document is dirty when the first and the third differ. An export moves the second and nothing else, which is what
// stops "the bytes left the browser" from being mistaken for "the person's work is safe" (HostIntegrationContract §4.2).
//
// Operation identities are minted *before* the operation is dispatched, so an operation that was started and never
// finished still has an identity a later reconciliation can name.

/**
 * The instance tokens this layer has minted, in order. One sequence for the whole browser layer, so a session's change
 * tokens and an adapter's root claim come from the same identity namespace and can never collide across instances.
 *
 * A module counter rather than a random or timestamp-derived value, in keeping with the rule this layer already holds for
 * authored identity: two instances on one page must not mint colliding tokens, and a reproducible token is easier to line
 * up with a diagnostic than one that is not.
 */
let INSTANCE_SEQUENCE = 0;

export function nextInstanceToken(): string {
    INSTANCE_SEQUENCE += 1;
    return `i${INSTANCE_SEQUENCE}`;
}

/**
 * A change token.
 *
 * Minted by this layer, never by the host, and never derived from document content: two documents with identical text
 * still get different tokens, because a token identifies a committed *state of the session*, not a text. The counter
 * is per-session, so a token from one adapter instance can never validate against another's.
 */
export interface ChangeToken {
    /** The token's text, as handed to hosts and stored in receipts. */
    readonly value: string;
    /** The monotonic commit number behind it, so a comparison can say which of two tokens is later. */
    readonly revision: number;
}

/** Mints this layer's change tokens for one editor instance. */
export class ChangeTokenMinter {
    private revision = 0;

    /**
     * The prefix makes a token self-describing in a log without making it guessable across instances: two adapters
     * minting their first token produce different strings, so a stale token from a replaced instance cannot be mistaken
     * for a live one by a person reading a report.
     */
    constructor(instanceToken: string) {
        if (typeof instanceToken !== 'string' || instanceToken.length === 0) {
            throw new TypeError('an editor instance must be given a non-empty instance token');
        }
        this.prefix = 'we-' + instanceToken + '-';
    }

    private readonly prefix: string;

    next(): ChangeToken {
        this.revision += 1;
        return { value: this.prefix + this.revision, revision: this.revision };
    }

    /**
     * Read a token a caller supplied back into the mint's own form.
     *
     * A host can name a state it wants exported or persisted, but it can only name it as a string, and a string it invented
     * or carried over from another instance must not be accepted. Parsing against this mint's prefix is what makes a
     * foreign token fail on its face rather than being compared against a counter that happens to agree.
     */
    parse(value: string): ChangeToken | null {
        if (typeof value !== 'string' || !value.startsWith(this.prefix)) {
            return null;
        }
        const digits = value.slice(this.prefix.length);
        if (!/^\d+$/.test(digits)) {
            return null;
        }
        const revision = Number(digits);
        if (!Number.isSafeInteger(revision) || revision <= 0 || revision > this.revision) {
            return null;
        }
        return { value: this.prefix + revision, revision };
    }
}

/**
 * What this layer knows about one document's safety, as three independent facts.
 *
 * `dirty` is derived, never stored, so it cannot drift out of agreement with the tokens it comes from: an operation that
 * moves one token moves dirtiness with it by construction rather than by remembering to update a flag.
 */
/** The committed / exported / persisted distinctions for one editor instance, as a scalar snapshot. */
export interface DocumentSafetySnapshot {
    currentToken: string;
    exportedToken: string;
    persistedToken: string;
    dirty: boolean;
    unexportedEditsExist: boolean;
    /**
     * WE-M1.6-A-R1 (F-A03): true when the bytes last handed out were handed out through the recovery path, above the
     * ordinary export bound. Such an export is not a persistence step, and the snapshot says so rather than leaving a
     * host to infer it from `exportedToken` merely being set.
     */
    recoveryOnlyExport: boolean;
    /**
     * WE-M1.6-A-R1 targeted closure (C02): the token the replacement boundary minted for the document now in force, and
     * whether anything has been committed against that document since. These two facts are what separate "the host loaded
     * its own copy and knows it is stored" from "the person edited this and the host says it saved it".
     */
    loadedToken: string;
    editedSinceLoad: boolean;
    /** The token whose bytes were handed out through an ordinary (not recovery) export, and their measured shape. */
    ordinaryExportedToken: string;
}

export class DocumentSafetyState {
    private current: ChangeToken | null = null;
    private exported: ChangeToken | null = null;
    private persisted: ChangeToken | null = null;
    /**
     * WE-M1.6-A-R1 (F-A03): the token whose bytes were handed out through the recovery path and never through an
     * ordinary export. A document above the ordinary bound can only ever be in this state, and a host that received
     * those bytes still has no evidence it could store them, so this is what a persistence acknowledgment is checked
     * against.
     */
    private recoveryOnly: ChangeToken | null = null;
    /**
     * WE-M1.6-A-R1 targeted closure (C02): the token minted when the document now in force was established, and whether
     * any commit has been made against it since. A persistence acknowledgment is only believed without export evidence
     * while both hold, which is the contract's "the host independently knows this document is already stored" case and
     * nothing more.
     */
    private loaded: ChangeToken | null = null;
    private editedSinceLoad = false;
    /**
     * WE-M1.6-A-R1 targeted closure (C02): the ordinary export of the state a persistence acknowledgment names, together
     * with the byte count and digest this browser measured for the bytes it handed out. A cancelled, incomplete, refused
     * or recovery-only export leaves this field pointing somewhere else, which is what makes such an acknowledgment refuse.
     */
    private ordinaryExported: ChangeToken | null = null;
    private ordinaryExportBytes = -1;
    private ordinaryExportDigest = '';

    /**
     * The state this layer has committed most recently.
     *
     * WE-M1.6-A-R1 targeted closure (C02): `kind` is what tells a document replacement - which establishes a document and
     * its persistence baseline - apart from an edit or a restoration, which disturbs it. The kind is optional so a caller
     * that has no document lifecycle to describe (the bare record, as used by the identity tests) keeps its old behaviour.
     */
    noteCommit(token: ChangeToken, kind = ''): void {
        this.current = token;
        if (kind === 'replaced') {
            this.loaded = token;
            this.editedSinceLoad = false;
        } else if (kind === 'commit' || kind === 'restored') {
            this.editedSinceLoad = true;
        }
    }

    /**
     * The canonical bytes of the state named by `token` were handed out.
     *
     * The token is supplied rather than read from the current state, because an export is taken of a state captured
     * when the export began: if the person kept editing while the export was in flight, the export describes the older
     * state and must say so rather than being credited to the newest one.
     *
     * WE-M1.6-A-R1 (F-A03): `recoveryOnly` keeps the two export boundaries apart. A recovery export hands out bytes
     * that sit above the ordinary export bound, which the same host configuration has already refused to accept back;
     * recording those bytes as an ordinary export would let a host acknowledge a persistence step it cannot perform.
     */
    noteExport(token: ChangeToken, recoveryOnly = false, exportBytes = -1, exportDigest = ''): void {
        if (this.current === null || token.revision > this.current.revision) {
            return;
        }
        this.exported = token;
        if (recoveryOnly) {
            this.recoveryOnly = token;
        } else {
            this.ordinaryExported = token;
            this.ordinaryExportBytes = exportBytes;
            this.ordinaryExportDigest = exportDigest;
        }
    }

    /**
     * The host confirmed it stored the canonical bytes of the state named by `token`.
     *
     * Only a host acknowledgment reaches this method. Nothing in this layer calls it, which is what keeps an export
     * from quietly clearing the dirty state (ImplementationPlan A-11, HostIntegrationContract §4.2).
     *
     * WE-M1.6-A-R1 (F-A03): two refusals are made here rather than assumed of the caller. A state whose bytes were only
     * ever handed out through the recovery path has no ordinary export behind it, so acknowledging it as stored would
     * report a document clean on the strength of bytes the host could not have put back. And an acknowledgment of an
     * older state cannot move the record backwards: §5.4 makes the acknowledgment token-qualified in both directions,
     * so a late save of a superseded state must not turn a clean document dirty or undo a newer confirmation.
     */
    notePersist(token: ChangeToken, receiverBytes = -1, receiverDigest = ''): boolean {
        if (this.current === null || token.revision > this.current.revision) {
            return false;
        }
        if (this.recoveryOnly !== null && token.value === this.recoveryOnly.value) {
            return false;
        }
        if (this.persisted !== null && token.revision < this.persisted.revision) {
            return false;
        }
        if (this.loaded !== null) {
            // The contract's initial-loaded-document attestation: the state named is the one this boundary established,
            // and nothing has been committed against it since. The host is reporting its own storage of a document it
            // handed this browser, which is evidence this layer cannot produce and does not need an export for.
            const attestation = token.value === this.loaded.value && !this.editedSinceLoad;
            if (!attestation) {
                // WE-M1.6-A-R1 targeted closure (C02): for anything else, a current token is not sufficient. The state
                // has to have had an ordinary export of exactly this token completed, and where the receiver reported
                // what it received, that report has to match the bytes this browser says it handed over.
                if (this.ordinaryExported === null || this.ordinaryExported.value !== token.value) {
                    return false;
                }
                if (receiverBytes >= 0 && receiverBytes !== this.ordinaryExportBytes) {
                    return false;
                }
                if (receiverDigest !== '' && receiverDigest !== this.ordinaryExportDigest) {
                    return false;
                }
            }
        }
        this.persisted = token;
        return true;
    }

    snapshot(): DocumentSafetySnapshot {
        return {
            currentToken: this.current === null ? '' : this.current.value,
            exportedToken: this.exported === null ? '' : this.exported.value,
            persistedToken: this.persisted === null ? '' : this.persisted.value,
            // Dirty means "the state in force is not the state the host last confirmed it stored". A persisted token
            // behind the current one is still unsaved work, so the comparison is of the tokens themselves rather than
            // of whether a persistence acknowledgment exists. A document that has never been committed is not dirty:
            // there is nothing unsaved about it.
            dirty: this.current !== null
                && (this.persisted === null || this.persisted.value !== this.current.value),
            // Distinct from dirty: the person may have edited since the last export even though nothing is persisted
            // yet, and a discard authorization has to be about edits that were never handed out at all.
            unexportedEditsExist: this.current !== null
                && (this.exported === null || this.exported.value !== this.current.value),
            recoveryOnlyExport: this.recoveryOnly !== null
                && this.exported !== null && this.recoveryOnly.value === this.exported.value,
            loadedToken: this.loaded === null ? '' : this.loaded.value,
            editedSinceLoad: this.editedSinceLoad,
            ordinaryExportedToken: this.ordinaryExported === null ? '' : this.ordinaryExported.value,
        };
    }

    /**
     * True when the state named by `value` is the state currently in force.
     *
     * This is the question a replacement authorization asks, and it is asked of the *record*, not of a token string
     * compared at request time: the answer has to be taken at the commit boundary, after whatever the transfer took
     * to complete (CP0 C02).
     */
    isCurrentToken(value: string): boolean {
        return this.current !== null && this.current.value === value;
    }
}

/**
 * The four outcomes an operation can have, as far as this layer can honestly report them.
 *
 * `unknown` is a first-class outcome rather than a fallback: an expired receipt, an interrupted dispatch or a host
 * that never answered all mean this layer cannot say what happened, and saying `committed` or `refused` in that case
 * would be inventing a fact about the person's document.
 */
export type OperationOutcome = 'committed' | 'refused' | 'cancelled' | 'unknown';

/** One retained operation receipt. Every field is a scalar, so a receipt is safe across an interop boundary. */
export interface OperationReceipt {
    readonly operationId: string;
    /** The operation this receipt describes, in the vocabulary the host contract names. */
    readonly kind: string;
    /** The token the operation was authorized against, as supplied at dispatch. */
    readonly expectedToken: string;
    /** The token in force once the operation finished, or the empty string when none was produced. */
    readonly resultingToken: string;
    /** The dispatch sequence number, so two receipts can be put in the order they actually ran. */
    readonly sequence: number;
    readonly outcome: OperationOutcome;
}

/**
 * The ledger's own working form of a receipt.
 *
 * A receipt is published frozen and immutable, but it has to be writable while the operation it describes is still in
 * flight: the identity is minted before dispatch, and the outcome is filled in afterwards. Keeping the two shapes apart
 * is what lets a caller hold a receipt it cannot quietly edit into a different outcome.
 */
interface ReceiptRecord {
    operationId: string;
    kind: string;
    expectedToken: string;
    resultingToken: string;
    sequence: number;
    outcome: OperationOutcome;
}

/**
 * The published form of one receipt.
 *
 * Frozen and shallow, so a caller that keeps a receipt cannot edit the outcome it describes, and cannot reach the
 * ledger's own working record through it.
 */
function published(record: ReceiptRecord): OperationReceipt {
    return Object.freeze({
        operationId: record.operationId,
        kind: record.kind,
        expectedToken: record.expectedToken,
        resultingToken: record.resultingToken,
        sequence: record.sequence,
        outcome: record.outcome,
    });
}

/**
 * What a lookup of an operation identity returns.
 *
 * A receipt that was never minted and a receipt that was minted and retired are reported differently, because they
 * answer different questions - "this is not an operation this adapter started" and "this adapter can no longer say".
 * Neither one is reported as a success or a refusal.
 */
export type OperationLookup =
    { found: true; receipt: OperationReceipt }
    | { found: false; reason: 'neverMinted' | 'retired' };

/**
 * The bounded ledger of operations one adapter has dispatched.
 *
 * Identities are minted before dispatch, so an operation that is interrupted mid-flight still has a receipt slot
 * holding `unknown`, and a later reconciliation can fill it in against the identity the caller already has. Retention
 * is bounded by the reviewed `maxOperationReceipts`: the oldest receipt is retired when the window is full, and a
 * retired receipt is an unknown outcome forever after.
 *
 * WE-M1.6-A-R1 (F-A04): the identity *namespace* is bounded by arithmetic rather than by a retained collection. An
 * earlier revision kept every identity it had ever minted in a `Set`, so the ledger's total retained identity state
 * grew without bound even though its receipts did not - a long-running editor accumulated one string per operation
 * forever. Because identities are minted from a strictly increasing per-instance counter, two integers say the same
 * thing: the highest sequence ever minted, and the lowest sequence still retained. A name below the second is retired,
 * a name above the first was never minted, and neither answer needs a retained string. The ledger's total retained
 * state is therefore `maxReceipts` records plus four scalars, whatever the number of operations the session dispatches.
 */
export class OperationLedger {
    private readonly receipts = new Map<string, ReceiptRecord>();
    private sequence = 0;
    /** The highest sequence this ledger has ever minted. 0 means it has minted nothing at all. */
    private mintedUpTo = 0;
    /** The lowest sequence still inside the window. 0 means nothing has been retired yet. */
    private retainedFrom = 0;
    /** How many identities this ledger has retired, so a stress regression can name the number rather than infer it. */
    private retiredCount = 0;

    constructor(maxReceipts: number, instanceToken = '') {
        if (!Number.isSafeInteger(maxReceipts) || maxReceipts <= 0) {
            throw new TypeError('the operation receipt window must be a positive safe integer');
        }
        this.maxReceipts = maxReceipts;
        // Operation identities are minted per instance, but a host that holds an id needs to be able to tell which
        // editor it came from. The instance token is the same one the root claim and the change tokens use.
        this.prefix = instanceToken === '' ? 'op-' : instanceToken + '-op-';
    }

    private readonly maxReceipts: number;
    private readonly prefix: string;

    /**
     * Mint an operation identity before the operation runs.
     *
     * The caller keeps this id and uses it on every chunk and every reconciliation of the same operation, which is what
     * lets an interrupted operation be resolved by its exact identity rather than inferred from current state.
     */
    begin(kind: string, expectedToken: string): { operationId: string; sequence: number } {
        this.sequence += 1;
        this.mintedUpTo = this.sequence;
        if (this.retainedFrom === 0) {
            this.retainedFrom = this.sequence;
        }
        const operationId = this.prefix + this.sequence;
        this.receipts.set(operationId, {
            operationId,
            kind,
            expectedToken,
            resultingToken: '',
            sequence: this.sequence,
            outcome: 'unknown',
        });
        this.retireOldest();
        return { operationId, sequence: this.sequence };
    }

    /**
     * Read a supplied operation identity back as this ledger's own sequence number.
     *
     * Parsing against this ledger's prefix is what makes an identity from another editor instance fail on its face
     * rather than being compared against a counter that happens to agree - the same rule the change-token mint applies
     * to a token a host echoes back.
     */
    private sequenceOf(operationId: string): number {
        if (typeof operationId !== 'string' || !operationId.startsWith(this.prefix)) {
            return -1;
        }
        const digits = operationId.slice(this.prefix.length);
        if (!/^\d+$/.test(digits)) {
            return -1;
        }
        const sequence = Number(digits);
        return Number.isSafeInteger(sequence) && sequence > 0 ? sequence : -1;
    }

    /**
     * Record what an operation turned out to be.
     *
     * An operation whose receipt has already been retired is not resurrected: the window is what bounds retention, and
     * a late answer about an operation this layer can no longer describe is reported as such to the caller rather than
     * reopening the window.
     *
     * WE-M1.6-A-R1 (F-A04): a terminal outcome is also not rewritable. An adapter that reached a terminal step twice -
     * a host that retried a commit after a timeout, say - must not be able to turn a `refused` into a `committed`,
     * because the two describe different facts about the person's document. The first terminal answer stands, and a
     * later conflicting one is declined rather than silently overwriting it.
     */
    record(operationId: string, outcome: OperationOutcome, resultingToken: string): boolean {
        const receipt = this.receipts.get(operationId);
        if (receipt === undefined) {
            return false;
        }
        if (receipt.outcome !== 'unknown') {
            return false;
        }
        receipt.outcome = outcome;
        receipt.resultingToken = resultingToken;
        return true;
    }

    lookup(operationId: string): OperationLookup {
        const receipt = this.receipts.get(operationId);
        if (receipt !== undefined) {
            return { found: true, receipt: published(receipt) };
        }
        const sequence = this.sequenceOf(operationId);
        if (sequence < 0 || sequence > this.mintedUpTo) {
            // Not a name this ledger can have issued: a foreign identity, a malformed one, or one from a dispatch that
            // has not happened.
            return { found: false, reason: 'neverMinted' };
        }
        // Inside the minted range but outside the retained range: this ledger did issue that identity and can no longer
        // describe it.
        return { found: false, reason: 'retired' };
    }

    /** The receipts currently held, oldest first. A bounded read of the window, not a history of the session. */
    retained(): OperationReceipt[] {
        const kept: OperationReceipt[] = [];
        for (const receipt of this.receipts.values()) {
            kept.push(published(receipt));
        }
        // The map is insertion-ordered and identities are minted in increasing sequence, so `values()` is already oldest
        // first; nothing has to be sorted into place.
        return kept;
    }

    /**
     * The ledger's total retained identity state, as scalars a regression can assert against.
     *
     * `retained` is the window and can never exceed the reviewed allowance; `retired` is a count rather than a collection,
     * so it costs the same whether the session has dispatched twelve operations or twelve million.
     */
    accounting(): { retained: number; window: number; retired: number; mintedUpTo: number; retainedFrom: number } {
        return {
            retained: this.receipts.size,
            window: this.maxReceipts,
            retired: this.retiredCount,
            mintedUpTo: this.mintedUpTo,
            retainedFrom: this.retainedFrom,
        };
    }

    private retireOldest(): void {
        while (this.receipts.size > this.maxReceipts) {
            const oldest = this.receipts.keys().next().value as string | undefined;
            if (oldest === undefined) {
                break;
            }
            this.receipts.delete(oldest);
            this.retiredCount += 1;
            const sequence = this.sequenceOf(oldest);
            if (sequence >= 0 && sequence >= this.retainedFrom) {
                this.retainedFrom = sequence + 1;
            }
        }
    }
}
