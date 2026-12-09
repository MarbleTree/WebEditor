// WE-M1.4-P.1 (WP4): the Playground host.
//
// This is the presentation and document-control layer the Blazor page drives. It owns exactly one editor session,
// puts that session's projection into one container element, and turns every session result into a plain JSON-safe
// record so nothing engine-shaped crosses the interop boundary.
//
// The host is deliberately thin: it does not read documents, project them or decide anything about them. Every
// operation is delegated to the session, which is the single owner of the document (AD-P01). What the host adds is
// only the affordances a developer needs - New, Open, Samples, Export, Inspect - and the DOM plumbing that puts a
// projection on the page.
//
// There is no editing affordance here at all. P.1 has no toolbar, no keyboard handling and no mutation path, so there
// is nothing in this layer that could change a document.

import { EditorSession, EngineModule, isEngineModule, PLAYGROUND_ROOT } from '../../browser/src/index';
import { DEFAULT_ALLOWANCES, PresentationAllowances } from '../../browser/src/limits';
import { RENDERER_STYLESHEET, STYLESHEET_MARKER } from '../../browser/src/renderer';
import { PlaygroundCode, codeText } from '../../browser/src/codes';
import { projectInspectorJson, InspectorOutcome, inspectorCodeText } from './inspectorJson';
import { SAMPLE_NAMES, SAMPLE_DESCRIPTIONS, sampleText } from './samples';

/**
 * The page's document-supply control, named by this layer rather than read out of a Blazor field.
 *
 * Blazor's `@bind` would need a server round trip for every paste before the text could reach the session. Reading
 * the element here keeps document text browser-local (AD-P03) and means the value the developer sees is the value
 * that is opened.
 */
export const OPEN_INPUT_ID = 'we-playground-open';

/** A document control's result. Every field is JSON-safe, which is what lets Blazor deserialize it. */
export interface HostOutcome {
    ok: boolean;
    /** What the control did, in one line. */
    detail: string;
    /** The Playground code when this layer refused, otherwise null. */
    code: string | null;
    /** The canonical classification the boundary reported, or `playground` when this layer declined first. */
    classification: string;
    /** The engine's own findings, already bounded by the session. */
    findings: { code: string; severity: string; message: string; path: string | null }[];
    /** Generations now in force. */
    snapshotGeneration: number;
    projectionGeneration: number;
    /** Structural occurrences and projection counters for the current state. */
    nodeCount: number;
    projectedElements: number;
    placeholders: number;
    readOnlyProjections: number;
    linkAffordances: number;
    /** True when the projection is on the page. */
    attached: boolean;
}

/** The host's own state, for the status strip. */
export interface HostSummary {
    attached: boolean;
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
    diagnosticRecords: number;
    latestDiagnostic: string | null;
    /** True while this host holds a claimed root in the engine's registry. */
    engineRootRegistered: boolean;
}

export class PlaygroundHost {
    private readonly engine: EngineModule;
    private readonly session: EditorSession;
    private container: HTMLElement | null = null;
    private stylesheetInstalled = false;

    constructor(engine: EngineModule, allowances?: Partial<PresentationAllowances> | null) {
        if (!isEngineModule(engine)) {
            throw new TypeError('the injected module is not the published engine module');
        }
        this.engine = engine;
        this.session = new EditorSession(engine, allowances ?? null);
    }

    /**
     * Put the host onto the page.
     *
     * The container is the only element the host is allowed to write into, and it writes nothing but the renderer's
     * own projection. The stylesheet is installed once per document and is entirely renderer-owned: no authored value
     * from a document reaches it (amendment F06.2).
     */
    attach(container: HTMLElement): boolean {
        if (this.container !== null) {
            return false;
        }
        this.container = container;
        this.installStylesheet();
        this.session.initialize();
        // Claiming a root in the engine's own registry is what lets the host prove, by reading the count back through
        // its own module reference, that the host and the Playground resolved to one engine module instance.
        this.engine.registerRoot(PLAYGROUND_ROOT);
        return true;
    }

    private installStylesheet(): void {
        if (this.stylesheetInstalled) {
            return;
        }
        // The rule is per-document, not per-host: a page that ever hosts more than one Playground must not accumulate
        // duplicate copies of the same renderer-owned stylesheet.
        if (document.querySelector('style[' + STYLESHEET_MARKER + ']') !== null) {
            this.stylesheetInstalled = true;
            return;
        }
        const style = document.createElement('style');
        style.setAttribute('data-we-renderer', 'flow');
        style.textContent = RENDERER_STYLESHEET;
        document.head.appendChild(style);
        this.stylesheetInstalled = true;
    }

    /**
     * Create a valid empty document.
     *
     * The document goes through the same canonical boundary as every other open, so "valid" is the boundary's answer.
     */
    newDocument(): HostOutcome {
        return this.publish(this.session.newEmpty(), 'created a valid empty document');
    }

    /**
     * Open canonical DJSON text supplied by the page.
     *
     * A refused open leaves the current document and projection untouched, which is what the caller reports back to
     * the developer as "the current document is still the one you were looking at".
     */
    openText(text: string): HostOutcome {
        return this.publish(this.session.open(text), 'opened the supplied document');
    }

    /**
     * Open whatever text the page's document-supply control currently holds.
     *
     * A missing or empty control is an ordinary refusal, not a crash: the session's own boundary reports an empty
     * input, and the current document is left in place.
     */
    openSuppliedText(): HostOutcome {
        const control = document.getElementById(OPEN_INPUT_ID) as HTMLTextAreaElement | null;
        return this.publish(this.session.open(control === null ? '' : control.value), 'opened the supplied document');
    }

    /** Open one of the built-in sample documents by name. */
    openSample(name: string): HostOutcome {
        const text = sampleText(name);
        if (text === null) {
            return this.refuse('sampleRefused', 'no built-in sample named ' + name);
        }
        return this.publish(this.session.open(text), 'loaded the ' + name + ' sample');
    }

    /** The names the Samples control can offer. */
    samples(): { name: string; description: string }[] {
        const listed: { name: string; description: string }[] = [];
        for (const name of SAMPLE_NAMES) {
            listed.push({ name, description: SAMPLE_DESCRIPTIONS[name] });
        }
        return listed;
    }

    /**
     * The canonical serialization of the current document.
     *
     * Export returns the engine's canonical text unchanged. It is not run through the inspector allowance, because
     * export is the document itself rather than a display of it.
     */
    exportText(): { ok: boolean; text: string; truncated: boolean; findings: string[] } {
        const exported = this.session.exportCanonical();
        const findings: string[] = [];
        for (const finding of exported.findings) {
            findings.push(finding.code + ': ' + finding.message);
        }
        return { ok: exported.ok, text: exported.text, truncated: exported.truncated, findings };
    }

    /** The bounded canonical JSON display. */
    inspect(): InspectorOutcome {
        const exported = this.session.exportCanonical();
        return projectInspectorJson(exported.text, this.session.presentationAllowances().maxInspectorChars);
    }
    /**
     * Re-project the current document.
     *
     * The snapshot generation does not move; the projection generation does, which is the F05 rule: handles from the
     * previous projection are invalid even though the document did not change.
     */
    refresh(): HostOutcome {
        const render = this.session.render();
        if (render === null) {
            return this.refuse('sessionDisposed', 'the session holds no document to project');
        }
        this.paint(render);
        return {
            ok: render.ok,
            detail: 're-projected the current document',
            code: render.ok ? null : codeText(render.faults[0].code),
            classification: render.ok ? 'accepted' : 'playground',
            findings: [],
            snapshotGeneration: this.session.summary().snapshotGeneration,
            projectionGeneration: render.projectionId,
            nodeCount: render.nodes,
            projectedElements: render.elements,
            placeholders: render.placeholders,
            readOnlyProjections: render.readOnly,
            linkAffordances: render.linkAffordances,
            attached: this.container !== null,
        };
    }

    private publish(open: ReturnType<EditorSession['open']>, detail: string): HostOutcome {
        if (open.render !== null) {
            this.paint(open.render);
        }
        const summary = this.session.summary();
        return {
            ok: open.ok,
            detail: open.ok ? detail : this.refusalDetail(open.code),
            code: open.code === null ? null : codeText(open.code),
            classification: open.classification,
            findings: open.findings.map((finding) => ({
                code: finding.code,
                severity: finding.severity,
                message: finding.message,
                path: finding.path,
            })),
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            nodeCount: open.nodeCount,
            projectedElements: summary.projectedElements ?? 0,
            placeholders: summary.placeholders ?? 0,
            readOnlyProjections: summary.readOnlyProjections ?? 0,
            linkAffordances: summary.linkAffordances ?? 0,
            attached: this.container !== null,
        };
    }

    /**
     * Name the boundary that declined.
     *
     * The three Playground-layer refusals mean different things to a developer - the text was never parsed, the document
     * was accepted but cannot be displayed, or the canonical boundary itself said no - so the one-line report says which.
     * In every case the document the developer was looking at is unchanged.
     */
    private refusalDetail(code: string | null): string {
        switch (code) {
            case 'oversizeImport':
                return 'the supplied text exceeds the import allowance and was not parsed; the current document is unchanged';
            case 'oversizeProjection':
                return 'the document is too large to project within the presentation allowance; the current document is unchanged';
            default:
                return 'the document was refused; the previous document is unchanged';
        }
    }

    private refuse(code: PlaygroundCode, detail: string): HostOutcome {
        const summary = this.session.summary();
        return {
            ok: false,
            detail,
            code: codeText(code),
            classification: 'playground',
            findings: [],
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            nodeCount: 0,
            projectedElements: summary.projectedElements ?? 0,
            placeholders: summary.placeholders ?? 0,
            readOnlyProjections: summary.readOnlyProjections ?? 0,
            linkAffordances: summary.linkAffordances ?? 0,
            attached: this.container !== null,
        };
    }

    /** Replace the container's children with the renderer's projection, or clear it when nothing is projected. */
    private paint(render: { root: HTMLElement | null }): void {
        if (this.container === null) {
            return;
        }
        while (this.container.firstChild !== null) {
            this.container.removeChild(this.container.firstChild);
        }
        if (render.root !== null) {
            this.container.appendChild(render.root);
        }
    }

    /** The host's state plus the bounded diagnostic tail, for the status strip. */
    summary(): HostSummary {
        const session = this.session.summary();
        const diagnostics = this.session.diagnosticsSummary();
        const latest = diagnostics.records.length > 0
            ? diagnostics.records[diagnostics.records.length - 1]
            : null;
        return {
            attached: this.container !== null,
            disposed: session.disposed,
            hasDocument: session.hasDocument,
            snapshotGeneration: session.snapshotGeneration,
            projectionGeneration: session.projectionGeneration,
            snapshotIdentity: session.snapshotIdentity,
            revision: session.revision,
            structuralNodes: session.structuralNodes,
            projectedElements: session.projectedElements,
            projectedTextUnits: session.projectedTextUnits,
            placeholders: session.placeholders,
            readOnlyProjections: session.readOnlyProjections,
            linkAffordances: session.linkAffordances,
            diagnosticRecords: diagnostics.records.length,
            latestDiagnostic: latest === null ? null : latest.kind,
            engineRootRegistered: this.container !== null,
        };
    }

    /** The bounded diagnostic records, as JSON-safe scalars. */
    diagnostics(): { kind: string; code: string | null; detail: string; snapshotGeneration: number | null; projectionGeneration: number | null }[] {
        const listed: { kind: string; code: string | null; detail: string; snapshotGeneration: number | null; projectionGeneration: number | null }[] = [];
        for (const record of this.session.diagnosticsSummary().records) {
            listed.push({
                kind: record.kind,
                code: record.code,
                detail: record.detail,
                snapshotGeneration: record.snapshotGeneration,
                projectionGeneration: record.projectionGeneration,
            });
        }
        return listed;
    }

    /**
     * Take the host off the page.
     *
     * The projection is detached and the session is disposed, which releases every DOM handle and the snapshot
     * reference. A second detach is a no-op, and every later control reports `sessionDisposed` rather than throwing.
     */
    detach(): boolean {
        if (this.container === null) {
            return this.session.summary().disposed;
        }
        while (this.container.firstChild !== null) {
            this.container.removeChild(this.container.firstChild);
        }
        this.container = null;
        this.engine.disposeRoot(PLAYGROUND_ROOT);
        return this.session.dispose();
    }
}

/** The allowances the host was built with, so the page can show what it is enforcing. */
export const HOST_ALLOWANCES: PresentationAllowances = DEFAULT_ALLOWANCES;

/** The published form of a host code, re-exported so the page needs only this module for labels. */
export function hostCodeText(code: PlaygroundCode): string {
    return codeText(code);
}
