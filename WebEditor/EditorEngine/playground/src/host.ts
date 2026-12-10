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
//
// R1 adds three things to this layer, none of which is an editing affordance:
//   - F04: a real browser-local file-open control. The browser hands this layer a File object, the import allowance is
//     checked against `File.size` before any contents are read, and the read is checked against the host's lifecycle
//     when it completes, so a superseded or disposed host can never replace a newer document;
//   - F05: the host releases everything it owns on detach - the projection, the session, the engine root, the file
//     listener and the selected file - so replacing a host cannot leave an obsolete one alive;
//   - F06: every response this layer hands across the interop boundary is measured in its serialized encoding and
//     trimmed to an aggregate budget, with the omission reported. Canonical export content is the one thing that is
//     never trimmed, because it leaves as an object URL rather than as a message.
//
// R1 F03 also changes what a refused replacement paints: the host only writes to the container when a projection
// completed, so a rejected document leaves the page showing the document it was already showing.

// CP0-WP2: the Playground depends on the browser layer through its entry module only. The published artifact therefore
// carries one import of that module instead of a second copy of its implementation (D-P01-02), which is what keeps one
// editor runtime per page.
import {
    EditorSession, EngineModule, isEngineModule, PLAYGROUND_ROOT,
    DEFAULT_ALLOWANCES, PresentationAllowances, capText, escapeByteFor, serializedBytes,
    RENDERER_STYLESHEET, STYLESHEET_MARKER,
    PlaygroundCode, codeText,
} from '../../browser/src/index';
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

/**
 * The page's file-selection control (R1 F04).
 *
 * Named here for the same reason as the open control: the browser layer owns the element it reads. The page passes this
 * id to `bindFile`, and the selected File object never travels through C# in either direction.
 */
export const FILE_INPUT_ID = 'we-playground-file';

/**
 * The widest a JSON number for a safe integer can be. `fitFindings` reserves two of these because the two counters
 * it writes (`findingsOmitted`, `responseBytes`) are not known when the envelope is measured.
 */
const COUNTER_DIGITS = 19;

/**
 * CP0 C03: the fixed cost of the `{ kind: 'outcome', outcome: ... }` envelope every HostOutcome is published inside.
 * Measured once with the same encoder the fitters use, so a reported `responseBytes` bounds the complete response.
 * Exported so verification can state the envelope cost rather than assume it away.
 */
export const OUTCOME_WRAPPER_BYTES = wrapperBytes('outcome', 'outcome');

/** A document control's result. Every field is JSON-safe, which is what lets Blazor deserialize it. */
export interface HostOutcome {
    ok: boolean;
    /** What the control did, in one line. */
    detail: string;
    /** CP0 C03: true when `detail` was cut to the diagnostic payload allowance. Absent when nothing was cut. */
    detailTruncated?: boolean;
    /** The Playground code when this layer refused, otherwise null. */
    code: string | null;
    /** The canonical classification the boundary reported, or `playground` when this layer declined first. */
    classification: string;
    /** The engine's own findings, bounded field by field by the session. */
    findings: {
        code: string;
        severity: string;
        message: string;
        messageTruncated: boolean;
        path: string | null;
        pathTruncated: boolean;
    }[];
    /** R1 F06: findings removed to fit the aggregate response budget, reported rather than hidden. */
    findingsOmitted: number;
    /** R1 F06: serialized size of this envelope as published, measured after JSON encoding. */
    responseBytes: number;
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

    // R1 F04: the page's file control and the selection it currently holds. The File is the browser's own handle and
    // its contents are only read on demand, after the import allowance has been checked against its size. The listener
    // belongs to this host so detach can release it (F05), and the sequence number lets a completed read tell whether
    // it is still the current one.
    private fileControl: HTMLInputElement | null = null;
    private selectedFile: File | null = null;
    private importSequence = 0;
    /** The handler is a stable reference so addEventListener and removeEventListener name the same function. */
    private readonly onFileChange = (event: Event): void => {
        const target = event.target as HTMLInputElement | null;
        // A canceled selection or a cleared input yields no file, which is an ordinary "nothing selected" state rather
        // than an error: the previous document stays open and the next command reports the refusal.
        this.selectedFile = target !== null && target.files !== null && target.files.length > 0 ? target.files[0] : null;
    };

    constructor(engine: EngineModule, allowances?: Partial<PresentationAllowances> | null) {
        if (!isEngineModule(engine)) {
            throw new TypeError('the injected module is not the published engine module');
        }
        this.engine = engine;
        this.session = new EditorSession(engine, allowances ?? null);
    }

    /**
     * R1 F01: the effective allowances this host's session enforces.
     *
     * Published as the session's own frozen record, so the page can show and size itself against the gates actually
     * in force - including the aggregate interop response budget - without being able to widen any of them.
     */
    allowancesEnforced(): PresentationAllowances {
        return this.session.presentationAllowances();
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

    /**
     * Bind the page's file control (R1 F04).
     *
     * The selection stays browser-local: the browser hands this layer a File object through the native change event,
     * and no file contents travel through C# in either direction. Binding is idempotent, and the listener is owned by
     * this host so that detach releases it (F05) - a disposed host never keeps a file, a listener or a selection alive.
     */
    bindFileInput(inputId: string): HostOutcome {
        if (this.container === null) {
            return this.note(false, 'the Playground is not attached', 'notAttached');
        }
        const control = document.getElementById(inputId) as HTMLInputElement | null;
        if (control === null || control.type !== 'file') {
            return this.note(false, 'no file input with id ' + inputId, 'notAttached');
        }
        if (this.fileControl === control) {
            return this.note(true, 'the file control is already bound', null);
        }
        if (this.fileControl !== null) {
            this.fileControl.removeEventListener('change', this.onFileChange);
        }
        control.addEventListener('change', this.onFileChange);
        this.fileControl = control;
        this.selectedFile = control.files !== null && control.files.length > 0 ? control.files[0] : null;
        return this.note(true, 'the file control is bound; choose a file to open it', null);
    }

    /**
     * Open the file the page's control currently has selected (R1 F04).
     *
     * The import allowance is checked against `File.size` before a single byte is read, so an oversized file costs a
     * stat rather than a decode. The read is then re-checked against the host's own lifecycle: a newer selection, a
     * newer document or a disposal that happened while the read was in flight all supersede it, and in every one of
     * those cases the current document is left exactly as it was. A failed read - a file the browser will no longer
     * hand over - is an ordinary refusal.
     */
    async openFile(): Promise<HostOutcome> {
        if (this.container === null) {
            return this.note(false, 'the Playground is not attached', 'notAttached');
        }
        const file = this.selectedFile;
        if (file === null) {
            return this.note(false, 'no file is selected; the current document is unchanged', 'documentRefused');
        }

        const allowance = this.session.presentationAllowances().maxImportBytes;
        if (file.size > allowance) {
            return this.note(false,
                file.size + ' bytes exceed the import allowance of ' + allowance
                    + '; the file was not read and the current document is unchanged',
                'oversizeImport');
        }

        const attempt = this.importSequence + 1;
        this.importSequence = attempt;
        const generationBefore = this.session.summary().snapshotGeneration;

        let text: string;
        try {
            text = await file.text();
        } catch {
            return this.note(false, 'the selected file could not be read; the current document is unchanged',
                'documentRefused');
        }

        if (this.container === null || this.session.summary().disposed) {
            return this.note(false, 'the Playground was disposed during the read; the current document is unchanged',
                'sessionDisposed');
        }
        if (attempt !== this.importSequence) {
            return this.note(false, 'a newer file selection superseded this read; the current document is unchanged',
                'documentRefused');
        }
        if (this.selectedFile !== file) {
            return this.note(false, 'the file selection changed during the read; the current document is unchanged',
                'documentRefused');
        }
        if (this.session.summary().snapshotGeneration !== generationBefore) {
            return this.note(false, 'a newer document replaced the one this read started against; the current document is unchanged',
                'documentRefused');
        }

        return this.publish(this.session.open(text), 'opened the selected file');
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
     *
     * R1 F03: the container is only rewritten when a projection completed. A refresh that was refused leaves the page
     * showing the projection that is in force rather than clearing it, because the document did not change.
     */
    refresh(): HostOutcome {
        const render = this.session.render();
        if (render === null) {
            return this.refuse('sessionDisposed', 'the session holds no document to project');
        }
        if (render.ok) {
            this.paint(render);
        }
        const summary = this.session.summary();
        const outcome: HostOutcome = {
            ok: render.ok,
            detail: render.ok
                ? 're-projected the current document'
                : 'the current document could not be re-projected; the projection on the page is unchanged',
            code: render.ok ? null : codeText(render.faults[0].code),
            classification: render.ok ? 'accepted' : 'playground',
            findings: [],
            findingsOmitted: 0,
            responseBytes: 0,
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            nodeCount: render.nodes,
            projectedElements: summary.projectedElements ?? 0,
            placeholders: summary.placeholders ?? 0,
            readOnlyProjections: summary.readOnlyProjections ?? 0,
            linkAffordances: summary.linkAffordances ?? 0,
            attached: this.container !== null,
        };
        this.fitFindings(outcome);
        return outcome;
    }

    private publish(open: ReturnType<EditorSession['open']>, detail: string): HostOutcome {
        // R1 F03: a refused open carries no projection, so nothing is painted and the page keeps showing the document
        // that is still in force.
        if (open.render !== null) {
            this.paint(open.render);
        }
        const summary = this.session.summary();
        const outcome: HostOutcome = {
            ok: open.ok,
            detail: open.ok ? detail : this.refusalDetail(open.code),
            code: open.code === null ? null : codeText(open.code),
            classification: open.classification,
            findings: open.findings.map((finding) => ({
                code: finding.code,
                severity: finding.severity,
                message: finding.message,
                messageTruncated: finding.messageTruncated,
                path: finding.path,
                pathTruncated: finding.pathTruncated,
            })),
            findingsOmitted: 0,
            responseBytes: 0,
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            nodeCount: open.nodeCount,
            projectedElements: summary.projectedElements ?? 0,
            placeholders: summary.placeholders ?? 0,
            readOnlyProjections: summary.readOnlyProjections ?? 0,
            linkAffordances: summary.linkAffordances ?? 0,
            attached: this.container !== null,
        };
        this.fitFindings(outcome);
        return outcome;
    }

    /**
     * R1 F06: trim a variable-length response to the aggregate interop budget.
     *
     * The per-record bounds are already applied by the session; this is the aggregate one.
     *
     * CP0 C03: the measurement includes the envelope this record is published inside, and the two variable fields
     * are bounded in order - the findings array first, then the caller-derived detail line, which is built from a
     * sample name, a command name or a container id and is therefore not bounded by anything else. A response is
     * never published oversized: if the fixed part alone cannot fit, the detail line is dropped and the code and
     * generations still say what happened.
     */
    private fitFindings(outcome: HostOutcome): void {
        if (fitFindingsList(outcome, this.responseBudget(), OUTCOME_WRAPPER_BYTES)) {
            return;
        }

        const capped = capText(outcome.detail, this.session.presentationAllowances().maxDiagnosticPayloadChars);
        outcome.detail = capped.text;
        outcome.detailTruncated = capped.truncated;
        if (fitFindingsList(outcome, this.responseBudget(), OUTCOME_WRAPPER_BYTES)) {
            return;
        }

        // The supported minimum budget makes this path unreachable in a supported configuration - `response-budget.test.ts`
        // measures the fixed part of every published envelope and proves it fits inside MIN_INTEROP_RESPONSE_BYTES -
        // so it only runs for a configuration that has already been reported as unsupportable.
        outcome.detail = '';
        outcome.detailTruncated = true;
        fitFindingsList(outcome, this.responseBudget(), OUTCOME_WRAPPER_BYTES);
    }

    /** The aggregate budget every response this layer publishes is measured against (R1 F06). */
    responseBudget(): number {
        return this.session.presentationAllowances().maxInteropResponseBytes;
    }

    /**
     * CP0 C03: the per-field bound for a refusal line this entry builds itself.
     *
     * The entry, not the host, produces a few refusal details (an unknown command, a missing argument), so it needs the
     * same gate the host uses rather than a second constant that could drift from the effective allowance.
     */
    diagnosticPayloadBound(): number {
        return this.session.presentationAllowances().maxDiagnosticPayloadChars;
    }

    /**
     * A one-line result for a control that has no document outcome of its own.
     *
     * Used by the file controls (F04), whose refusals are about the selection or the host's lifecycle rather than about
     * a document the canonical boundary rejected. The current document and projection are unchanged in every case.
     */
    private note(ok: boolean, detail: string, code: PlaygroundCode | null): HostOutcome {
        const summary = this.session.summary();
        const outcome: HostOutcome = {
            ok,
            detail,
            code: code === null ? null : codeText(code),
            classification: ok ? 'accepted' : 'playground',
            findings: [],
            findingsOmitted: 0,
            responseBytes: 0,
            snapshotGeneration: summary.snapshotGeneration,
            projectionGeneration: summary.projectionGeneration,
            nodeCount: 0,
            projectedElements: summary.projectedElements ?? 0,
            placeholders: summary.placeholders ?? 0,
            readOnlyProjections: summary.readOnlyProjections ?? 0,
            linkAffordances: summary.linkAffordances ?? 0,
            attached: this.container !== null,
        };
        this.fitFindings(outcome);
        return outcome;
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
        return this.note(false, detail, code);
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

    /**
     * CP0 C03: the fixed cost of the diagnostics response this layer publishes.
     *
     * The collector trims against the summary shape it measures itself. What the page actually publishes is a
     * differently shaped record - the window is named `diagnostics` and five differently-named scalars sit beside it -
     * so the difference between the two shapes is declared rather than assumed. It is measured against the summary's
     * own record shape, which carries `seq` and `detailTruncated` that the published records do not, so the declared
     * figure over-states rather than under-states the cost.
     */
    diagnosticsWrapperBytes(): number {
        const summaryShape = {
            total: 0,
            retained: 0,
            dropped: 0,
            byCode: [] as { code: string; count: number }[],
            records: [] as unknown[],
            omitted: 0,
            serializedBytes: 0,
        };
        const publishedShape = {
            kind: 'diagnostics',
            diagnostics: [] as unknown[],
            diagnosticsTotal: 0,
            diagnosticsRetained: 0,
            diagnosticsDropped: 0,
            diagnosticsOmitted: 0,
            diagnosticsBytes: 0,
        };
        return Math.max(0, serializedBytes(publishedShape) - serializedBytes(summaryShape));
    }

    /**
     * The diagnostic window as it may cross the interop boundary (R1 F06).
     *
     * `publish()` applies the aggregate response budget on top of the per-record payload cap, so a full ring of
     * maximum-size records still fits one message. Records stay in chronological order; the ones removed are the oldest
     * ones, and the removal is reported by `diagnosticsReport` rather than being left implicit.
     */
    diagnostics(): {
        kind: string;
        code: string | null;
        detail: string;
        snapshotGeneration: number | null;
        projectionGeneration: number | null;
    }[] {
        const listed: {
            kind: string;
            code: string | null;
            detail: string;
            snapshotGeneration: number | null;
            projectionGeneration: number | null;
        }[] = [];
        for (const record of this.session.diagnosticsPublished(this.diagnosticsWrapperBytes()).records) {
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

    /** R1 F06: how much of the diagnostic window the response budget carried, and how much it had to leave out. */
    diagnosticsReport(): { total: number; retained: number; dropped: number; omitted: number; serializedBytes: number } {
        const published = this.session.diagnosticsPublished(this.diagnosticsWrapperBytes());
        return {
            total: published.total,
            retained: published.retained,
            dropped: published.dropped,
            omitted: published.omitted,
            serializedBytes: published.serializedBytes,
        };
    }

    /**
     * Take the host off the page (R1 F05).
     *
     * Everything this host owns is released: the projection is detached and its DOM handles dropped, the session is
     * disposed and its snapshot reference let go, the engine root is unregistered, the file listener is removed and the
     * selected file is released. A second detach is a no-op, and every later control reports `sessionDisposed` rather
     * than throwing, so a host that has been replaced cannot be driven back into life.
     */
    detach(): boolean {
        if (this.container === null) {
            return this.session.summary().disposed;
        }
        if (this.fileControl !== null) {
            this.fileControl.removeEventListener('change', this.onFileChange);
            this.fileControl = null;
        }
        this.selectedFile = null;
        // A read still in flight is superseded by the sequence bump below, so a completed file read cannot resurrect
        // this host or replace the document a later page is showing.
        this.importSequence += 1;
        while (this.container.firstChild !== null) {
            this.container.removeChild(this.container.firstChild);
        }
        this.container = null;
        this.engine.disposeRoot(PLAYGROUND_ROOT);
        return this.session.dispose();
    }
}

/**
 * CP0 C03: the fixed cost the published response envelope adds on top of the record the fitters measure.
 *
 * A response is never only the record: the host wraps it in `{ kind, ... }` or `{ kind, name: record }`, and that
 * wrapper is part of what crosses the interop boundary. Measuring it by building the envelope around a minimal
 * payload and subtracting the minimal payload gives the exact wrapper cost under the same encoder the fitters use,
 * because the wrapper text does not depend on the payload. `key === null` means the response fields are spread
 * into the same object as the discriminator, which costs the same as naming a wrapper field.
 */
export function wrapperBytes(kind: string, key: string | null): number {
    const payload = { probe: '' };
    const envelope = key === null
        ? { kind, probe: '' }
        : { kind, [key]: payload };
    return serializedBytes(envelope) - serializedBytes(payload);
}

/**
 * R1 F06: trim a findings array to the aggregate response budget.
 *
 * The envelope is measured with an empty findings array and then grown item by item against the serialized encoding,
 * so a response can never exceed the budget no matter how many findings the boundary produced. What did not fit is
 * counted rather than left implicit. The two counters are written after the measurement, so their final width is
 * reserved up front: a safe integer is at most 19 digits, which makes the reported size an upper bound on the
 * envelope as published rather than an estimate of it.
 *
 * CP0 C03: `wrapper` is the fixed cost of the envelope this record is published inside, so `responseBytes` bounds
 * the complete browser-to-host response rather than only the record within it. The return value says whether the
 * complete response fits; a caller told it does not must publish a bounded refusal instead of this record.
 */
export function fitFindingsList(
    envelope: { findings: unknown[]; findingsOmitted: number; responseBytes: number },
    budget: number,
    wrapper = 0,
): boolean {
    const supplied = envelope.findings;
    const kept: unknown[] = [];
    envelope.findings = kept;

    let serialized = serializedBytes(envelope) + 2 * COUNTER_DIGITS + wrapper;
    for (let index = 0; index < supplied.length; index += 1) {
        const cost = serializedBytes(supplied[index]) + (kept.length === 0 ? 0 : 1);
        if (serialized + cost > budget) {
            break;
        }
        kept.push(supplied[index]);
        serialized += cost;
    }

    envelope.findingsOmitted = supplied.length - kept.length;
    envelope.responseBytes = serialized;
    return serialized <= budget;
}

/**
 * R1 F06: cut a long text field to the aggregate response budget, measured in serialized bytes.
 *
 * The inspector allowance bounds that view by characters, which is the right unit for what a developer reads and the
 * wrong unit for what the transport carries: the interop encoder turns markup and non-ASCII text into six bytes per
 * code unit, so a view inside the character allowance can still be several times the byte budget. The cut is made at
 * the largest prefix the budget can carry and the characters it left out are counted, not dropped silently.
 *
 * CP0 C03: `wrapper` is the fixed cost of the envelope this record is published inside, and the return value says
 * whether the complete response fits. When it does not, shortening the text field cannot rescue the record: the
 * caller must publish a bounded refusal instead.
 */
export function fitTextResponse(
    envelope: { text: string; charsOmitted: number; responseBytes: number },
    budget: number,
    wrapper = 0,
): boolean {
    // The envelope is measured with the text removed, so what is left is the fixed cost of the record itself plus the
    // widest the two counters written after the measurement can be, plus the envelope published around it.
    const overhead = serializedBytes({ ...envelope, text: '' }) + 2 * COUNTER_DIGITS + wrapper;
    const allowed = budget - overhead;

    let used = 0;
    let cut = 0;
    for (let index = 0; index < envelope.text.length; index += 1) {
        const cost = escapeByteFor(envelope.text.charCodeAt(index));
        if (used + cost > allowed) {
            break;
        }
        used += cost;
        cut += 1;
    }

    // A cut that lands between the halves of a surrogate pair would publish half a character, so it is pulled back
    // one code unit; the six bytes that high half would have cost are given back.
    if (cut > 0 && cut < envelope.text.length) {
        const last = envelope.text.charCodeAt(cut - 1);
        if (last >= 0xd800 && last <= 0xdbff) {
            cut -= 1;
            used -= 6;
        }
    }

    envelope.charsOmitted = envelope.text.length - cut;
    envelope.text = envelope.text.slice(0, cut);
    envelope.responseBytes = overhead + used;
    return overhead <= budget;
}

/** The allowances the host was built with, so the page can show what it is enforcing. */
export const HOST_ALLOWANCES: PresentationAllowances = DEFAULT_ALLOWANCES;

/** The published form of a host code, re-exported so the page needs only this module for labels. */
export function hostCodeText(code: PlaygroundCode): string {
    return codeText(code);
}
