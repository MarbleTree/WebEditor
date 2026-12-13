// WE-M1.4-P.1 (WP2): the browser-local editor session.
//
// The session is the single owner of the document the Playground is presenting. It holds one published snapshot,
// one renderer and one bounded diagnostic collector, and it is the only place a document enters the browser layer.
// Everything it publishes about the document is derived from that snapshot through the public query surface, so there
// is no second mutable document model anywhere in the browser layer (AD-P01).
//
// P.1 is read-only by decision: there is no mutation dispatch here, no DOM selection integration and no fabricated
// initial caret. The session deliberately has no method that could change a document, which is what makes the read-only
// posture a structural fact rather than a UI convention.
//
// R1 F03 changes how a replacement is adopted. P.1 installed the candidate snapshot, projected it, and rolled the
// adoption back by re-projecting the previous snapshot when the projection was refused - which moved the projection
// generation and replaced every DOM handle the caller held, for an open that was rejected. The session now prepares
// first: the candidate snapshot is projected, and only a completed projection is committed together with the snapshot.
// A refusal leaves the snapshot, both generations, the projected root and every handle exactly as they were, and
// publishes a bounded refusal diagnostic and nothing else.
//
// R1 F01 also fixes what the session owns: allowances are resolved once into a frozen effective record, and that same
// record - not a caller-supplied copy of it - is handed to the renderer and the diagnostic collector, so the three
// layers enforce identical gates and no caller can widen one through a reference it still holds.

import type { Snapshot, SnapshotResult } from '../../src/snapshot/snapshot';
import type { SnapshotAddress } from '../../src/traversal/types';
import type { Finding } from '../../src/validation/diagnostics';
import type { RenderOutcome, RenderFault, ProvenanceKind } from './renderer';

import { FlowRenderer } from './renderer';
import { CoordinateBridge } from './bridge';
import type { BridgeAffinity, BridgeCoordinate, BridgeRefusal, BridgeIndexSummary,
    BridgeVerification } from './bridge';
import { DiagnosticSummary, DiagnosticsCollector } from './diagnostics';
import { PresentationAllowances, allowancesOf, capText, utf8Length } from './limits';
import { PlaygroundCode, codeText } from './codes';
import { EngineModule, isEngineModule } from './engine';
import { SelectionController } from './selection';
import type { InteractionOutcome, SelectionCounters, SelectionSummary } from './selection';

/**
 * An engine finding bounded for display (R1 F06).
 *
 * The shape belongs to the browser layer rather than the engine because the truncation indicators are this layer's
 * concern: the engine reports what it found, and the Playground reports how much of it it was allowed to show.
 */
export interface BoundedFinding {
    code: string;
    severity: string;
    message: string;
    messageTruncated: boolean;
    path: string | null;
    pathTruncated: boolean;
}

/** What one open attempt did. Every field is a scalar or an engine finding, so the outcome can be displayed safely. */
export interface OpenOutcome {
    ok: boolean;
    /** The canonical classification the boundary reported, or the Playground layer's own when it declined first. */
    classification: string;
    /** A Playground-layer code when this layer refused, otherwise null. */
    code: PlaygroundCode | null;
    /** The engine's own findings, bounded for display. Never used to decide anything. */
    findings: BoundedFinding[];
    /** The snapshot generation now in force. Unchanged when the open was refused. */
    snapshotGeneration: number;
    /** The projection generation now in force. Unchanged when the open was refused. */
    projectionGeneration: number;
    /** Structural occurrences the boundary counted for the accepted document. */
    nodeCount: number;
    /** The projection built for the accepted document, or null. */
    render: RenderOutcome | null;
}

/** A scalar summary of the session, for the host's status strip and the inspectors. */
export interface SessionSummary {
    disposed: boolean;
    hasDocument: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    snapshotIdentity: string | null;
    revision: number | null;
    structuralNodes: number | null;
    projectedElements: number | null;
    projectedTextUnits: number | null;
    placeholders: number | null;
    readOnlyProjections: number | null;
    linkAffordances: number | null;
}

export class EditorSession {
    private readonly engine: EngineModule;
    private readonly allowances: PresentationAllowances;
    private readonly renderer: FlowRenderer;
    private readonly diagnostics: DiagnosticsCollector;
    /**
     * P.2b: the coordinate bridge belongs to the session, not to the caller. It is constructed with the session's
     * own fault-free effective allowance record, which is the only configuration it will consume (C03), and it
     * owns one coordinate index per projection generation so the aggregate index accounting (C01) has a single
     * owner across the whole projection.
     */
    private readonly bridge: CoordinateBridge;

    /**
     * P.2c WP2: the canonical selection owner. The session owns it, so there is exactly one authoritative interaction
     * selection per browser session, qualified by the snapshot and projection generations this session is presenting.
     */
    private readonly selection: SelectionController;

    /**
     * The host's DOM insertion for a projection this session created. The session never touches the page itself, so a
     * controlled projection recovery has to ask the host to place the root it just made; without that, the recovered
     * projection is off-page and every coordinate in it is refused as outside the projected root.
     */
    private painter: ((root: HTMLElement | null) => void) | null = null;

    private snapshot: Snapshot | null = null;
    private snapshotGeneration = 0;
    private initialized = false;
    private disposed = false;

    /**
     * The engine is injected rather than imported, so the host, the browser layer and the Playground all name the
     * same resolved module URL and therefore share one module instance (Q-P05).
     */
    constructor(engine: EngineModule, allowances?: Partial<PresentationAllowances> | null) {
        if (!isEngineModule(engine)) {
            throw new TypeError('the injected module is not the published engine module');
        }
        const resolved = allowancesOf(allowances ?? null);
        if (resolved.faults.length > 0) {
            throw new TypeError(
                'invalid presentation allowance: ' + resolved.faults.join('; '));
        }
        this.engine = engine;
        this.allowances = resolved.allowances;
        // The collector is built after the allowances are resolved, so an override bounds diagnostic retention and
        // payload size as well as projection size.
        this.diagnostics = new DiagnosticsCollector(this.allowances);
        this.renderer = new FlowRenderer(this.allowances);
        this.bridge = new CoordinateBridge(this.engine, this.renderer, this.allowances);
        this.selection = new SelectionController(this.engine, {
            snapshot: () => this.snapshot,
            snapshotGeneration: () => this.snapshotGeneration,
            projectionGeneration: () => this.renderer.projectionId(),
            ownershipOf: (node) => this.renderer.provenanceOf(node) !== null
                ? 'owned'
                : this.renderer.wasEverStamped(node) ? 'stale' : 'foreign',
            mapDomPosition: (node, domOffset, affinity) =>
                this.domPositionForSelection(node, domOffset, affinity),
            mapLogicalPosition: (container, offset, affinity) =>
                this.logicalPositionForSelection(container, offset, affinity),
            recoverProjection: () => this.recoverProjection(),
        });
    }

    /**
     * The presentation allowances this session enforces.
     *
     * Published read-only so a host can show what it is enforcing and size its own display work to the same
     * allowance, without being able to widen anything.
     */
    presentationAllowances(): PresentationAllowances {
        return this.allowances;
    }

    /**
     * Put the session into its empty live state.
     *
     * Initialization deliberately does not create a document. A session with no snapshot is a distinct state from a
     * session holding an empty document, and the host needs to be able to tell them apart.
     */
    initialize(): void {
        if (this.initialized || this.disposed) {
            return;
        }
        this.initialized = true;
        this.diagnostics.record('session-initialize', null, 'session initialized with no document', 0, 0);
    }

    /**
     * Open a canonical DJSON document, replacing whatever the session holds.
     *
     * One path serves both the first open and every later replacement, so a replacement cannot drift from an
     * initialization. A refused open leaves the current snapshot, the current projection and both generations
     * exactly as they were: the session is never left holding a half-loaded document.
     */
    open(input: string | Uint8Array): OpenOutcome {
        if (this.disposed) {
            return this.refuse('sessionDisposed', 'the session has been disposed', null, null);
        }

        // Allowance F07.1: the size gate runs before any decode or parse, so an oversized import is refused without
        // first allocating a parsed copy of itself.
        const bytes = typeof input === 'string' ? utf8Length(input) : input.byteLength;
        if (bytes > this.allowances.maxImportBytes) {
            this.diagnostics.record('open', 'oversizeImport',
                bytes + ' bytes exceed the import allowance of ' + this.allowances.maxImportBytes,
                this.snapshotGeneration, this.renderer.projectionId());
            return this.refuse('oversizeImport',
                bytes + ' bytes exceed the import allowance of ' + this.allowances.maxImportBytes,
                null, null);
        }

        const loaded = this.engine.loadDocument(input, null);
        if (!loaded.accepted || loaded.document === null) {
            const findings = this.bound(loaded.diagnostics);
            this.diagnostics.record('open', 'documentRefused',
                'classification ' + loaded.classification + ': ' + findings.map((f) => f.code).join(', '),
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: false,
                classification: loaded.classification,
                code: 'documentRefused',
                findings,
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                nodeCount: loaded.nodeCount,
                render: null,
            };
        }

        const created: SnapshotResult = this.engine.createSnapshot(loaded.document, null);
        if (!created.ok || created.snapshot === null) {
            const findings = this.bound(created.diagnostics);
            this.diagnostics.record('open', 'documentRefused',
                'the accepted document could not be published as a snapshot',
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: false,
                classification: 'snapshot',
                code: 'documentRefused',
                findings,
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                nodeCount: loaded.nodeCount,
                render: null,
            };
        }

        // R1 F03: prepare, then commit. The candidate snapshot is projected *before* anything about the session changes,
        // so a presentation refusal cannot adopt a document it has decided not to show, and it cannot disturb the
        // projection that is already in force. There is no rollback path because nothing is adopted speculatively.
        // R1-02: the observer of the projection in force stays attached for the whole preparation window. The candidate
        // root is built off-page, so the session's own authorized writes cannot reach that observer, and a refused
        // replacement leaves the active projection, its observer and the caller's valid selection exactly as they were.
        const render = this.renderer.render(created.snapshot);
        if (!render.ok) {
            // Nothing moved: the owned snapshot, its generation, the projection generation, the projected root and
            // every DOM handle the caller holds are exactly as they were. Only a bounded refusal diagnostic is
            // published, and the candidate snapshot is left for the caller to release.
            this.diagnostics.record('open', render.faults[0].code, render.faults[0].detail,
                this.snapshotGeneration, this.renderer.projectionId());
            return {
                ok: false,
                classification: 'playground',
                code: render.faults[0].code,
                findings: [],
                snapshotGeneration: this.snapshotGeneration,
                projectionGeneration: this.renderer.projectionId(),
                nodeCount: loaded.nodeCount,
                render: null,
            };
        }

        // Commit. The validated candidate snapshot and its completed projection are adopted together, in one step, so
        // there is no interval in which the session holds a document the page is not showing. The coordinate index
        // for the new projection is built as part of the same commit; if it is refused, the projection is still
        // adopted and still readable, and only coordinate conversion reports the refusal (P.2b section 8).
        // P.2c WP2 (plan §2.3): the selection belonging to the superseded snapshot is released *before* the new
        // generation is published, so there is no interval in which the controller holds a selection that belongs to a
        // document the session no longer has. A refused open never reaches here, which is what preserves the caller's
        // current valid selection across a refused replacement.
        this.selection.release();
        this.snapshot = created.snapshot;
        this.snapshotGeneration += 1;
        this.bridge.attach(created.snapshot, render);

        this.diagnostics.record('open', null, 'opened ' + loaded.nodeCount + ' structural occurrences',
            this.snapshotGeneration, render.projectionId);

        return {
            ok: true,
            classification: 'accepted',
            code: null,
            findings: [],
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: render.projectionId,
            nodeCount: loaded.nodeCount,
            render,
        };
    }

    /**
     * Create a valid empty document.
     *
     * The document is built as canonical text and then run through the same boundary as every other open, so its
     * validity is the boundary's answer rather than an assumption made here. It carries one section with one empty
     * paragraph, which is a supported caret target; nothing invents a caret itself.
     */
    newEmpty(): OpenOutcome {
        return this.open(EMPTY_DOCUMENT_TEXT);
    }

    /**
     * Re-project the current snapshot without re-reading any input.
     *
     * Used when the host needs a fresh projection - after the page changed around it, or when the inspector wants a
     * new set of handles. The snapshot generation does not move; the projection generation does. This is the controlled
     * projection-recovery primitive of P.2c WP1: it takes no input, cannot change the accepted snapshot, and replaces
     * the projection and its coordinate index as one commit, so a caller that finds the projection invalid recovers it
     * and then re-reads the coordinate it needs.
     */
    render(): RenderOutcome | null {
        if (this.disposed) {
            return null;
        }
        if (this.snapshot === null) {
            return null;
        }
        const outcome = this.renderer.render(this.snapshot);
        // A successful refresh retires the previous projection's handles and coordinate index; a refused refresh
        // leaves both exactly as they were, because nothing was adopted.
        if (outcome !== null && outcome.ok) {
            this.bridge.attach(this.snapshot, outcome);
            // P.2c WP2 / R1-03: the projection generation moved, so the selection captured against the previous projection
            // is obsolete as a set of DOM coordinates. Its logical coordinates came from the accepted snapshot, so it is
            // revalidated against the projection now in force and kept only if both endpoints still resolve there; anything
            // else is cleared rather than retained as active state. A snapshot replacement is different, and releases the
            // selection outright (see `open`).
            this.selection.requalifyForProjection();
        }
        return outcome;
    }

    /**
     * The canonical serialization of the current document.
     *
     * Serialization goes through the snapshot's own canonical text, so what the Playground exports is the byte
     * sequence the accepted engine would publish for the state it holds - which is what makes an import/export
     * round trip a byte-stability test rather than a formatting comparison.
     */
    exportCanonical(): { ok: boolean; text: string; findings: BoundedFinding[]; truncated: boolean } {
        if (this.disposed || this.snapshot === null) {
            return { ok: false, text: '', findings: [], truncated: false };
        }

        const serialized = this.snapshot.canonicalText();
        return {
            ok: serialized.ok,
            text: serialized.text,
            findings: this.bound(serialized.diagnostics),
            truncated: serialized.truncated,
        };
    }

    /** The element this session's projection created for an address, or null when it is not part of it. */
    elementOf(address: SnapshotAddress): HTMLElement | null {
        return this.renderer.elementOf(address);
    }

    /**
     * P.2b: the scalar ownership facts for one node, for a developer report.
     *
     * The provenance record itself is deliberately not handed out: it carries a canonical container address, which is
     * engine-shaped and must not cross an interop boundary. These two scalars say whether the node is one this projection
     * stamped and whether it carries a coordinate, which is all a bounded report can honestly claim about it.
     */
    nodeOwnershipOf(node: Node): { kind: ProvenanceKind; addressable: boolean } | null {
        const provenance = this.renderer.provenanceOf(node);
        return provenance === null ? null : { kind: provenance.kind, addressable: provenance.addressable };
    }

    /** P.2b: browser coordinate to canonical logical coordinate. See `CoordinateBridge.mapDomPosition`. */
    mapDomPosition(node: Node, domOffset: number, affinity: BridgeAffinity,
        projectionGeneration?: number): BridgeCoordinate | BridgeRefusal {
        return this.bridge.mapDomPosition(node, domOffset, affinity, projectionGeneration);
    }

    /**
     * P.2b: canonical logical coordinate to browser coordinate. See `CoordinateBridge.mapLogicalPosition`.
     *
     * The session supplies its own current snapshot rather than asking the caller for one: a snapshot is an engine-owned
     * handle, and the host is not allowed to hold or transport one (directive section 11).
     */
    mapLogicalPosition(container: SnapshotAddress, offset: number, affinity: BridgeAffinity,
        projectionGeneration?: number): BridgeCoordinate | BridgeRefusal {
        return this.bridge.mapLogicalPosition(this.snapshot, container, offset, affinity, projectionGeneration);
    }

    /** P.2b: the scalar shape of the current coordinate index, including its aggregate accounting inventory. */
    coordinateIndexSummary(): BridgeIndexSummary | null {
        return this.bridge.indexSummary();
    }

    /**
     * P.2c WP1: register the host's DOM insertion.
     *
     * The session never touches the page, so a controlled projection recovery has to ask the host to place the root it
     * just made. Without a painter, recovery still replaces the projection and its index, but the root stays off-page
     * and the bridge's accepted on-page check then refuses every coordinate in it.
     */
    setProjectionPainter(painter: (root: HTMLElement | null) => void): void {
        this.painter = painter;
    }

    /**
     * P.2c WP2: attach the `selectionchange` and `keydown` listeners to the projection's owner document.
     *
     * The document rather than the root: `selectionchange` is only delivered on the document, and the projection is not
     * contenteditable, so a root-level key listener would never fire while the page's focus is on the body.
     */
    attachSelection(document: Document): boolean {
        if (this.disposed) {
            return false;
        }
        this.selection.attach(document);
        return true;
    }

    /** P.2c WP3: capture the browser's current selection as the canonical selection. */
    selectionCapture(): InteractionOutcome {
        return this.selection.capture();
    }

    /** P.2c WP4: write the canonical selection back to the current projection. */
    selectionRestore(): InteractionOutcome {
        return this.selection.restore();
    }

    /** P.2c WP5: one keyboard caret navigation. */
    selectionNavigate(key: string, shift: boolean): InteractionOutcome {
        return this.selection.navigate(key, shift);
    }

    /** P.2c WP6: the bounded selection inspector record. */
    selectionSummary(): SelectionSummary {
        return this.selection.summary();
    }

    /** P.2c WP6: the controller's counters, so a host can show that repeated interaction retains no state. */
    selectionCounters(): SelectionCounters {
        return this.selection.countersSummary();
    }

    /**
     * P.2c WP1: the projection-integrity accounting line.
     *
     * Section 10 of the plan reports verification work separately from charged, reserved and delegated work, so a host
     * can show what one generation's drain and text comparisons cost without folding them into the conversion totals.
     * The record belongs to a single projection generation and every field is a bounded scalar.
     */
    projectionVerification(): BridgeVerification {
        return this.bridge.verificationSummary();
    }

    /**
     * The projected root, or null when nothing is projected.
     *
     * R1 F03: this is the projection in force, not the most recent attempt. A refused replacement leaves the root
     * the page is already showing available, rather than reporting nothing.
     */
    projectedRoot(): HTMLElement | null {
        const outcome = this.renderer.activeOutcome();
        return outcome === null || !outcome.ok ? null : outcome.root;
    }

    /** The scalar state of the session. Nothing here retains a snapshot, a mapping or a DOM node. */
    summary(): SessionSummary {
        // R1 F03: the counts describe the projection actually in force, so a refused replacement reports the document
        // still being shown rather than the attempt that was rejected.
        const outcome = this.renderer.activeOutcome();
        const projected = outcome !== null && outcome.ok;

        return {
            disposed: this.disposed,
            hasDocument: this.snapshot !== null,
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
            snapshotIdentity: this.snapshot === null ? null : this.snapshot.identity,
            revision: this.snapshot === null ? null : this.snapshot.revision,
            structuralNodes: projected ? outcome.nodes : null,
            projectedElements: projected ? outcome.elements : null,
            projectedTextUnits: projected ? outcome.textUnits : null,
            placeholders: projected ? outcome.placeholders : null,
            readOnlyProjections: projected ? outcome.readOnly : null,
            linkAffordances: projected ? outcome.linkAffordances : null,
        };
    }

    /** The bounded diagnostic summary. */
    diagnosticsSummary() {
        return this.diagnostics.summary();
    }

    /**
     * R1 F06: the diagnostic window as it may be handed across the interop boundary.
     *
     * The per-record payload cap bounds one record; this bounds the whole response. The number of records removed is
     * reported rather than left implicit, so a developer can tell a trimmed tail from the complete retained set.
     *
     * CP0 C03: `responseOverheadBytes` is the fixed cost of the envelope the caller publishes this window inside.
     * The caller measures it with `serializedBytes` rather than estimating it, so the reported size bounds the
     * complete browser-to-host response instead of only the window within it.
     */
    diagnosticsPublished(responseOverheadBytes = 0): DiagnosticSummary {
        return this.diagnostics.publish(responseOverheadBytes);
    }

    /**
     * Dispose the session.
     *
     * Idempotent: a second disposal is a no-op, and every later operation reports `sessionDisposed` rather than
     * throwing. The projection is detached, every DOM handle is released, the diagnostic store is cleared and the
     * snapshot reference is dropped, so a disposed session cannot keep a document alive through a closure.
     */
    dispose(): boolean {
        if (this.disposed) {
            return false;
        }
        this.disposed = true;
        // P.2c WP2: the listeners and the retained selection go away with the session, so a disposed session cannot
        // keep a document alive through a selection closure any more than it can through a snapshot reference.
        this.selection.dispose();
        this.bridge.detach();
        this.renderer.dispose();
        this.diagnostics.clear();
        this.snapshot = null;
        this.diagnostics.record('session-dispose', null, 'session disposed', this.snapshotGeneration, this.renderer.projectionId());
        return true;
    }

    /**
     * P.2c WP3: the bridge seam for a selection endpoint, from the browser's side.
     *
     * The affinity arrives as a plain string because that is how the engine types `DocumentPosition.affinity`, and it is
     * passed through without a default: the bridge is the single authority for the affinity vocabulary and refuses a
     * spelling it does not define, so an unknown affinity can never be silently relocated to one the bridge does define.
     */
    private domPositionForSelection(node: Node, domOffset: number, affinity: string): BridgeCoordinate | BridgeRefusal {
        return this.bridge.mapDomPosition(node, domOffset, affinity);
    }

    /** P.2c WP3: the bridge seam for a selection endpoint, from the canonical side. See `mapLogicalPosition`. */
    private logicalPositionForSelection(container: SnapshotAddress, offset: number, affinity: string):
        BridgeCoordinate | BridgeRefusal {
        return this.bridge.mapLogicalPosition(this.snapshot, container, offset, affinity);
    }

    /**
     * P.2c WP1: the controller's one controlled projection recovery.
     *
     * `render()` re-projects the accepted snapshot without re-reading any input, so the snapshot is preserved and mutated
     * DOM content is never imported into it. The painter then places the new root on the page, which is what makes the
     * recovered coordinates addressable again; without a painter the recovery still retires the old projection, and the
     * bridge's accepted on-page check refuses coordinates in a root that is not on the page.
     */
    private recoverProjection(): boolean {
        if (this.snapshot === null) {
            return false;
        }
        const outcome = this.renderer.render(this.snapshot);
        if (outcome === null || !outcome.ok) {
            return false;
        }
        this.bridge.attach(this.snapshot, outcome);
        if (this.painter !== null) {
            this.painter(outcome.root);
        }
        // R1-03: the retained selection is revalidated here rather than inside `render`, and after the recovered root is
        // on the page. A revalidation that ran before the painter had placed the root could only ever be refused by the
        // bridge's on-page check, so a recovery could never preserve a selection whose logical coordinates are still valid.
        this.selection.requalifyForProjection();
        return true;
    }

    private refuse(code: PlaygroundCode, detail: string, classification: string | null, nodeCount: number | null): OpenOutcome {
        return {
            ok: false,
            classification: classification === null ? 'playground' : classification,
            code,
            findings: [],
            snapshotGeneration: this.snapshotGeneration,
            projectionGeneration: this.renderer.projectionId(),
            nodeCount: nodeCount === null ? 0 : nodeCount,
            render: null,
        };
    }

    /**
     * Bound engine findings for display, without using them to decide anything (allowances F07.6/F07.7, R1 F06).
     *
     * R1 bounds every variable-length field, including the finding's path: a long canonical path is unbounded text
     * from the document's point of view, and a host that escapes quotes expands it again on the wire. Each cut is
     * reported by its own indicator rather than being silently applied.
     */
    private bound(findings: Finding[]): BoundedFinding[] {
        const kept: BoundedFinding[] = [];
        for (let index = 0; index < findings.length && index < this.allowances.maxDiagnosticRecords; index += 1) {
            const finding = findings[index];
            const message = capText(finding.message, this.allowances.maxDiagnosticPayloadChars);
            const path = capText(finding.path ?? '', this.allowances.maxDiagnosticPayloadChars);
            kept.push({
                code: finding.code,
                severity: finding.severity,
                message: message.text,
                messageTruncated: message.truncated,
                path: path.text === '' ? null : path.text,
                pathTruncated: path.truncated,
            });
        }
        return kept;
    }
}

/**
 * The canonical text of a valid empty document: one section holding one empty paragraph.
 *
 * The paragraph carries an empty `content` collection rather than no content at all, so the document is a supported
 * caret target from the moment it is created.
 */
const EMPTY_DOCUMENT_TEXT = JSON.stringify({
    schema: 'djson',
    version: 2,
    minor: 0,
    layoutMode: 'flow',
    features: ['styles', 'sections'],
    sections: [
        {
            id: 's1',
            blocks: [
                { id: 'p1', type: 'paragraph', content: [] },
            ],
        },
    ],
});

/** The published form of a Playground code, re-exported so a caller does not import two modules for one label. */
export function playgroundCodeText(code: PlaygroundCode): string {
    return codeText(code);
}

/** A fault shape is re-exported so the host can type a render fault without importing the renderer. */
export type SessionRenderFault = RenderFault;
