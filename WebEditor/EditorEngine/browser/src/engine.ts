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
import type { LoadResult } from '../../src/api';
import type { SnapshotResult, Snapshot } from '../../src/snapshot/snapshot';
import type { PositionContextResult } from '../../src/selection/types';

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
}

/** The root name this layer claims in the engine's registry. */
export const PLAYGROUND_ROOT = 'we-playground';

/**
 * Prove an injected module actually is the engine before anything is read from it.
 *
 * A page can be served the wrong file - a stale asset, a proxy's error page, a different build. Refusing here keeps
 * the Playground from presenting a document through something that merely looks like an engine.
 */
export function isEngineModule(candidate: unknown): boolean {
    if (typeof candidate !== 'object' || candidate === null) {
        return false;
    }
    const record = candidate as Record<string, unknown>;
    return typeof record.loadDocument === 'function'
        && typeof record.createSnapshot === 'function'
        && typeof record.registerRoot === 'function'
        && typeof record.disposeRoot === 'function'
        // P.2b: a module that cannot answer whether a canonical position is a legal caret is not the engine this
        // layer's coordinate bridge was written against.
        && typeof record.resolvePosition === 'function';
}
