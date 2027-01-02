// WE-M1.4-P.1 (WP2): how the browser layer reaches the engine.
//
// The engine is injected, not imported. The Blazor page resolves the published engine asset's fingerprinted URL,
// passes that URL to the Playground, and the Playground imports it once and hands the resulting module to the session.
// Because every consumer names the same resolved URL, the browser's module cache gives one module object to all of
// them, which is what makes the "host, browser layer and Playground use the same engine module instance" requirement
// true by construction rather than by a build-time rewrite of an import specifier (Q-P05).
//
// The types below are the engine's own, imported as types only, so they are erased at build time: the shipped browser
// artifact carries no engine code and no engine import at all.

import type { DocumentModel } from '../../src/model/kinds';
import type { LoadResult, MoveOptions, CollapseOptions } from '../../src/api';
import type { LookupResult } from '../../src/identity/types';
import type { AddressList } from '../../src/traversal/address';
import type { SnapshotAddress } from '../../src/traversal/types';
import type { SnapshotResult, Snapshot } from '../../src/snapshot/snapshot';
import type {
    PositionContextResult, PositionResult, SelectionResult, SelectionContentResult,
    DocumentPosition, DocumentSelection,
} from '../../src/selection/types';
import type {
    TransactionCommand, TransactionOptions, TransactionResult, TransactionMapping,
    MappedPositionResult, MappedSelectionResult,
} from '../../src/transactions/types';
import type { History, HistoryActivation, HistoryCloseResult, HistoryGroupSummary, HistoryLimits,
    HistoryLimitOverrides, HistoryRetention, HistoryRestoreResult, HistoryRecordOptions, HistoryRecordResult,
    HistoryGuardOptions, HistoryDisposeResult } from '../../src/history/types';
import type { HistoryResult } from '../../src/history/history';

export interface EngineModule {
    /** The published canonical boundary: parse, validate and build a model in one call. */
    loadDocument(input: Uint8Array | string, options: null): LoadResult;
    /** Publish a validated model as an immutable snapshot. */
    createSnapshot(model: DocumentModel, options: null): SnapshotResult;
    /**
     * Claim a loaded root in the engine's own module-local registry.
     *
     * The host reads the count back through its own reference to the same module, so a Playground that registered a
     * root is visible to the host only when both hold one engine module instance (Q-P05).
     */
    registerRoot(root: string): boolean;
    /** Release a previously claimed root. */
    disposeRoot(root: string): boolean;
    /**
     * P.2b: resolve one canonical position into its full context.
     *
     * This is the published API the coordinate bridge uses to prove a position exists and to learn whether its offset
     * is a legal caret: `context.caret` is false for an offset inside a grapheme cluster, and the call never relocates
     * the coordinate it was given (plan §9, CC-07, CC-16). It is declared here as a type only - the engine bundle
     * already exports it, so no engine code is added or changed, and the browser artifact still carries no engine
     * import.
     */
    resolvePosition(snapshot: Snapshot, position: unknown): PositionContextResult;

    // P.2c: the four published position, selection and navigation entry points the selection controller calls. They are
    // already exported by the pinned engine artifact, so this is a browser-layer declaration of an existing capability
    // and not an engine change: the declarations are type-only, the shipped browser artifact still carries no engine
    // import, and the engine bundle stays byte-identical (plan §5.5, §11 PR-01, R1-05).
    //
    // R1-05 keeps this list honest in both directions. `normalizePosition` is deliberately absent: it relocates a
    // coordinate rather than reporting whether the coordinate supplied may be used, and P.2c never uses it as a fallback
    // (CC-16). `createPosition` and `getSelectionRange` are absent because no browser-layer call site uses them - a
    // capability the layer does not exercise must not be claimed, or an engine missing it would be accepted and then
    // fail somewhere unrelated.
    /** Move the caret by extended grapheme clusters, across atomic occurrences and container boundaries. */
    moveCursor(snapshot: Snapshot, position: DocumentPosition, direction: string,
        options: MoveOptions | null): PositionResult;
    /** Build a selection, keeping the anchor and focus exactly as supplied. */
    createSelection(snapshot: Snapshot, anchor: DocumentPosition, focus: DocumentPosition): SelectionResult;
    /** Collapse a selection to one of its four documented endpoints, preserving affinity by default. */
    collapseSelection(snapshot: Snapshot, selection: DocumentSelection, target: string,
        options: CollapseOptions | null): PositionResult;

    // P.3: the canonical transaction surface, the mapping surface that turns a pre-command coordinate into a post-command
    // one, the selection-content enumeration the clipboard and toolbar-state paths read, and the two identity queries the
    // session-authored `newId` needs. Every one of these is already exported by the pinned engine artifact, so this is a
    // browser-layer declaration of an existing capability: the declarations are type-only, the shipped browser artifact
    // still carries no engine import, and the engine bundle stays byte-identical (directive §1.2, §3.2).
    /**
     * Run one accepted transaction against a snapshot.
     *
     * The editing layer calls this exactly once per accepted editing intent (directive §3.2). The result's `mapping` is
     * the only route from a pre-command coordinate to a post-command one (contract B-17).
     */
    applyTransaction(snapshot: Snapshot, commands: TransactionCommand[],
        options: TransactionOptions | null): TransactionResult;
    /** Map one pre-command position onto the transaction's result snapshot. */
    mapPosition(mapping: TransactionMapping, position: DocumentPosition,
        options: { affinity?: string | null } | null): MappedPositionResult;
    /** Map a pre-command selection onto the transaction's result snapshot, keeping anchor and focus distinct. */
    mapSelection(mapping: TransactionMapping, selection: DocumentSelection,
        options: { collapse?: string | null; normalize?: string | null } | null): MappedSelectionResult;
    /** The selection's content as ordered story spans, each keeping its source address. */
    selectRange(snapshot: Snapshot, selection: DocumentSelection,
        options: { maxFragments?: number | null; maxSpans?: number | null; maxBoundaries?: number | null } | null
    ): SelectionContentResult;
    /** Look up an authored content id inside this snapshot, used only to prove a candidate `newId` is unused. */
    findById(snapshot: Snapshot, id: string, foreign: null): LookupResult;
    /** The qualified addresses of the collection an occurrence's own step indexes. */
    getSiblingAddresses(snapshot: Snapshot, address: SnapshotAddress): AddressList;

    // WE-M1.5-B: the history factory. `createHistory` is already exported by the pinned engine artifact, so this is a
    // browser-layer declaration of an existing capability and not an engine change: the declaration is type-only, the
    // shipped browser artifact still carries no engine import, and the engine bundle stays byte-identical (Q-P05, AD-P01,
    // R1-05). `isOwnedHistory` is deliberately absent - no browser-layer call site needs it, and a capability the layer
    // does not exercise must not be claimed.
    /** Open one bounded snapshot history for one editing session (WE-M1.5-A, ADR-013). */
    createHistory(options: unknown): HistoryResult;
}

/** The entry points an injected module must provide to be the engine this layer was written against. */
const ENGINE_CAPABILITIES = [
    'loadDocument',
    'createSnapshot',
    'registerRoot',
    'disposeRoot',
    'resolvePosition',
    'moveCursor',
    'createSelection',
    'collapseSelection',
    // P.3: the transaction, mapping, selection-content and identity entry points the editing layer calls. R1-05 still
    // applies in both directions: nothing listed here is unused, and an engine missing any of them is refused at
    // construction naming the entry point it lacks rather than failing later.
    'applyTransaction',
    'mapPosition',
    'mapSelection',
    'selectRange',
    'findById',
    'getSiblingAddresses',
    // WE-M1.5-B: the history factory every editing session opens. An engine without it is refused at construction
    // naming the entry point it lacks, which is what keeps a session from half-integrating history.
    'createHistory',
] as const;

/** The root name this layer claims in the engine's registry. */
export const PLAYGROUND_ROOT = 'we-playground';

/**
 * WE-M1.6-A (WP1): the root name one production editor instance claims.
 *
 * The engine's root registry refuses a second claim of a name already in force, so a single shared name would let the
 * first editor on a page own the registry and leave every later one unable to integrate at all. Each instance therefore
 * claims a name derived from its own instance token, and releases it when it is disposed - which is what makes root
 * ownership per-instance rather than per-page (ImplementationPlan A-1).
 */
export function editorRootName(instanceToken: string): string {
    if (typeof instanceToken !== 'string' || instanceToken.length === 0) {
        throw new TypeError('an editor instance must be given a non-empty instance token');
    }
    return 'we-editor-' + instanceToken;
}

/**
 * Prove an injected module actually is the engine before anything is read from it.
 *
 * A page can be served the wrong file - a stale asset, a proxy's error page, a different build. Refusing here keeps
 * the Playground from presenting a document through something that merely looks like an engine.
 */
export function missingEngineCapability(candidate: unknown): string | null {
    if (typeof candidate !== 'object' || candidate === null) {
        return 'an object';
    }
    const record = candidate as Record<string, unknown>;
    for (const capability of ENGINE_CAPABILITIES) {
        if (typeof record[capability] !== 'function') {
            return capability;
        }
    }
    return null;
}

export function isEngineModule(candidate: unknown): boolean {
    return missingEngineCapability(candidate) === null;
}

/**
 * The refusal a consumer gets when an injected module is not the engine this layer was written against (plan §11
 * PR-01). Naming the missing entry point is what lets an older engine answer "`moveCursor`" rather than a generic
 * refusal, so a developer can tell a stale asset from a broken page.
 */
export function engineCapabilityFault(candidate: unknown): string {
    const missing = missingEngineCapability(candidate);
    return missing === null
        ? ''
        : 'the injected module is not the engine this layer was written against: ' + missing;
}
