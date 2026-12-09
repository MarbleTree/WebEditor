// WE-M1.4-P.1 (WP4): the published Playground entry.
//
// This is the module the Blazor page imports, and the only thing the page calls. It mirrors the pattern the accepted
// engine-interop verification harness already uses: the page resolves the published engine asset's fingerprinted URL
// and passes it as an argument, and this module imports that URL. Because the page and this module name the same
// resolved URL, the browser hands both the same module object, which is the single-instance property Q-P05 asks for
// rather than something a build step has to arrange by rewriting an import specifier.
//
// Every command returns a plain JSON-safe record. Nothing engine-shaped crosses the interop boundary: no snapshot,
// no mapping, no DOM node and no function is ever returned to C#.
//
// The layer is development-only (Q-P09). The page that loads it is excluded from a default production publication
// (WP1), and this entry refuses to run when it is loaded without a container the page provided.
//
// R1 (F05) adds the other half of that promise: replacing this module's host disposes the host it replaces, and an
// attach whose engine import was still in flight when the page moved on cannot bring an obsolete host back. R1 (F04)
// adds the browser-local file controls, which stay browser-local in this module too - the page only ever names the
// control. R1 (F06) puts the aggregate response budget on the diagnostic envelope as well as on the records inside it.

import { EngineModule, isEngineModule, utf8Length } from '../../browser/src/index';
import { PlaygroundHost, HostOutcome, HostSummary, fitFindingsList, fitTextResponse } from './host';
import { PlaygroundCode, codeText } from '../../browser/src/codes';

/** The one host the page drives. A page has one Playground, so a second attach of the same page reuses it. */
let host: PlaygroundHost | null = null;
let hostEngineUrl: string | null = null;
/** Which container the current host was attached to, so a reattachment elsewhere is recognised as a replacement. */
let hostContainerId: string | null = null;
/**
 * R1 F05: the attach counter.
 *
 * Importing the engine module is the only await in an attach, and it is the window in which the page can dispose its
 * component, navigate away or start a newer attach. A call whose number has moved on must not publish a host.
 */
let attachSequence = 0;
/**
 * The state a detached Playground last reported.
 *
 * Detaching releases the host, but the page still has to show what it just released - disposed, not attached, no
 * document - so the final summary outlives the host that produced it. Every other command is refused after a detach.
 */
let detachedSummary: HostSummary | null = null;
/** The object URL holding the current export, revoked as soon as a newer export replaces it. */
let downloadUrl: string | null = null;
/**
 * R1 F05: the browser-side half of the disposal contract.
 *
 * The page also disposes what it imported, but a Blazor server-mode circuit is often already disconnected by the time
 * a component is torn down, so the browser layer cannot depend on that call arriving. This observer is the mechanism
 * that does not: the moment the page takes the stage element away, the host it was attached to is released. One observer
 * per attached host, disconnected when that host is released, so nothing outlives the Playground it belongs to.
 */
let lifecycleObserver: MutationObserver | null = null;

/** The name the browser gives a downloaded export. */
const DOWNLOAD_NAME = 'document.djson';
/** How much of the canonical text the report may show. The downloaded file is never cut. */
const EXPORT_PREVIEW_CHARS = 512;

/**
 * Release the current host without being asked to (R1 F05).
 *
 * Used when the page removes the stage the host was attached to. The host's own detach releases its projection DOM,
 * its session and snapshot, its engine root and its file listener; this adds the module-level pieces - the object URL
 * and the observer - and leaves the entry in the same "detached" state an explicit detach command produces.
 */
function releaseHost(): void {
    if (host === null) {
        return;
    }
    host.detach();
    detachedSummary = host.summary();
    revokeDownload();
    host = null;
    hostEngineUrl = null;
    hostContainerId = null;
    disconnectLifecycleGuard();
}

function disconnectLifecycleGuard(): void {
    if (lifecycleObserver !== null) {
        lifecycleObserver.disconnect();
        lifecycleObserver = null;
    }
}

/** Watch for the page taking the stage away, which is what component disposal and navigation look like in the DOM. */
function installLifecycleGuard(container: HTMLElement): void {
    disconnectLifecycleGuard();
    lifecycleObserver = new MutationObserver(() => {
        if (host === null || container.isConnected) {
            return;
        }
        releaseHost();
    });
    lifecycleObserver.observe(document.documentElement, { childList: true, subtree: true });
}

async function engineAt(engineModuleUrl: string): Promise<EngineModule> {
    const loaded = await import(engineModuleUrl);
    if (!isEngineModule(loaded)) {
        throw new TypeError('the served module is not the published engine module');
    }
    return loaded;
}

/**
 * Attach the Playground to a container the page supplied.
 *
 * The container is named rather than passed as an element handle so the page keeps ownership of the DOM: the Playground
 * is only ever allowed to write inside the element the page put there.
 */
export async function wePlaygroundAttach(
    engineModuleUrl: string,
    containerId: string,
): Promise<HostSummary & { attachedNow: boolean; error: string | null }> {
    const container = document.getElementById(containerId);
    if (container === null) {
        return {
            ...(host === null ? emptySummary() : host.summary()),
            attachedNow: false,
            error: 'no container element with id ' + containerId,
        };
    }

    const attempt = attachSequence + 1;
    attachSequence = attempt;

    const engine = await engineAt(engineModuleUrl);

    // R1 F05: the page moved on while the module import was in flight. Nothing is created, disposed or published.
    if (attempt !== attachSequence) {
        return {
            ...(host === null ? emptySummary() : host.summary()),
            attachedNow: false,
            error: 'a newer attach superseded this one',
        };
    }

    if (host !== null && hostEngineUrl === engineModuleUrl && hostContainerId === containerId) {
        return { ...host.summary(), attachedNow: false, error: null };
    }

    // R1 F05: a replaced host is disposed rather than dropped. Otherwise its snapshot, its projection DOM, its engine
    // root and its file listener would stay alive behind a module reference nobody can reach.
    if (host !== null) {
        host.detach();
    }

    revokeDownload();
    host = new PlaygroundHost(engine);
    hostEngineUrl = engineModuleUrl;
    hostContainerId = containerId;
    detachedSummary = null;
    const attached = host.attach(container);
    installLifecycleGuard(container);
    return { ...host.summary(), attachedNow: attached, error: null };
}

/**
 * Run one document control.
 *
 * Unknown commands are refused with a code rather than ignored, so a typo in the page shows up as a visible refusal
 * instead of a silent no-op.
 */
export async function wePlaygroundCommand(
    engineModuleUrl: string,
    command: string,
    argument: string | null,
): Promise<
    | { kind: 'outcome'; outcome: HostOutcome }
    | { kind: 'summary'; summary: HostSummary }
    | { kind: 'export'; ok: boolean; bytes: number; chars: number; preview: string; previewChars: number; previewTruncated: boolean; name: string; downloadUrl: string | null; findings: string[]; findingsOmitted: number; responseBytes: number }
    | { kind: 'inspect'; inspect: InspectorOutcomeShape }
    | { kind: 'samples'; samples: { name: string; description: string }[] }
    | { kind: 'diagnostics'; diagnostics: DiagnosticShape[]; diagnosticsTotal: number; diagnosticsRetained: number; diagnosticsDropped: number; diagnosticsOmitted: number; diagnosticsBytes: number }
    | { kind: 'refusal'; code: string; detail: string }
> {
    if (host === null || hostEngineUrl !== engineModuleUrl) {
        // After a detach the page still has to render its own final state, so one command is still answerable from
        // the cached summary. Everything else is refused rather than silently re-attaching.
        if (detachedSummary !== null && command === 'summary') {
            return { kind: 'summary', summary: detachedSummary };
        }
        return { kind: 'refusal', code: codeText('notAttached'), detail: 'the Playground is not attached' };
    }

    switch (command) {
        case 'new':
            return { kind: 'outcome', outcome: host.newDocument() };
        case 'open':
            if (argument === null) {
                return { kind: 'refusal', code: codeText('documentRefused'), detail: 'open needs document text' };
            }
            return { kind: 'outcome', outcome: host.openText(argument) };
        case 'openSupplied':
            return { kind: 'outcome', outcome: host.openSuppliedText() };
        case 'sample':
            if (argument === null) {
                return { kind: 'refusal', code: codeText('sampleRefused'), detail: 'sample needs a name' };
            }
            return { kind: 'outcome', outcome: host.openSample(argument) };
        case 'refresh':
            return { kind: 'outcome', outcome: host.refresh() };
        case 'export': {
            const exported = host.exportText();
            const url = offerDownload(exported.text);
            // R1 F06: the canonical text leaves as an object URL and is never cut. What is bounded is the response
            // beside it - the preview and the findings - which is the part that crosses into C#.
            const envelope = {
                ok: exported.ok,
                bytes: utf8Length(exported.text),
                chars: exported.text.length,
                preview: exported.text.slice(0, EXPORT_PREVIEW_CHARS),
                previewChars: Math.min(exported.text.length, EXPORT_PREVIEW_CHARS),
                previewTruncated: exported.text.length > EXPORT_PREVIEW_CHARS,
                name: DOWNLOAD_NAME,
                downloadUrl: url,
                findings: exported.findings,
                findingsOmitted: 0,
                responseBytes: 0,
            };
            fitFindingsList(envelope, host.responseBudget());
            return { kind: 'export', ...envelope };
        }
        case 'inspect': {
            const inspected = host.inspect();
            const envelope = {
                ok: inspected.ok,
                text: inspected.text,
                totalChars: inspected.totalChars,
                shownChars: inspected.shownChars,
                truncated: inspected.truncated,
                code: inspected.code === null ? null : codeText(inspected.code),
                responseBytes: 0,
                charsOmitted: 0,
            };
            // R1 F06: the inspector allowance is a character bound; this is the byte bound on the same view, because
            // the interop encoder expands markup and non-ASCII text. The counters it updates only ever shrink the
            // record (shownChars gets no larger, truncated only ever goes false to true), so the measured size stays
            // an upper bound on what is published.
            fitTextResponse(envelope, host.responseBudget());
            envelope.shownChars = envelope.text.length;
            if (envelope.charsOmitted > 0) {
                envelope.truncated = true;
            }
            return { kind: 'inspect', inspect: envelope };
        }
        case 'samples':
            return { kind: 'samples', samples: host.samples() };
        case 'bindFile':
            // R1 F04: the page names its file control; the selection itself never leaves the browser.
            if (argument === null) {
                return { kind: 'refusal', code: codeText('notAttached'), detail: 'bindFile needs a file control id' };
            }
            return { kind: 'outcome', outcome: host.bindFileInput(argument) };
        case 'openFile':
            return { kind: 'outcome', outcome: await host.openFile() };
        case 'diagnostics': {
            // R1 F06: the records stay an array for the page, and the scalars beside them say what the budget left out.
            const report = host.diagnosticsReport();
            return {
                kind: 'diagnostics',
                diagnostics: host.diagnostics(),
                diagnosticsTotal: report.total,
                diagnosticsRetained: report.retained,
                diagnosticsDropped: report.dropped,
                diagnosticsOmitted: report.omitted,
                diagnosticsBytes: report.serializedBytes,
            };
        }
        case 'summary':
            return { kind: 'summary', summary: host.summary() };
        case 'detach': {
            const detached = host.detach();
            const summary = host.summary();
            if (detached) {
                revokeDownload();
                disconnectLifecycleGuard();
                host = null;
                hostEngineUrl = null;
                hostContainerId = null;
                detachedSummary = summary;
            }
            return { kind: 'summary', summary };
        }
        default:
            return { kind: 'refusal', code: codeText('commandUnknown'), detail: 'unknown Playground command ' + command };
    }
}

/** The shape a detached host reports, so an attach failure still returns a complete record. */
function emptySummary(): HostSummary {
    return {
        attached: false,
        disposed: false,
        hasDocument: false,
        snapshotGeneration: 0,
        projectionGeneration: 0,
        snapshotIdentity: null,
        revision: null,
        structuralNodes: null,
        projectedElements: null,
        projectedTextUnits: null,
        placeholders: null,
        readOnlyProjections: null,
        linkAffordances: null,
        diagnosticRecords: 0,
        latestDiagnostic: null,
        engineRootRegistered: false,
    };
}

/**
 * The export envelope is deliberately bounded.
 *
 * A Blazor server-mode JS to .NET message carrying the whole canonical text of a large document kills the page's
 * WebSocket (observed: a return of roughly 640 KB disconnects the connection, after which the page stops responding
 * to commands), and the report element is a presentation surface rather than a file transfer. So the canonical text
 * leaves the browser as an object URL the page hands to a download control, and only scalars plus a short preview
 * cross into C#. The downloaded file is lossless; the canonical document is never cut.
 */
function offerDownload(text: string): string | null {
    revokeDownload();
    if (text.length === 0) {
        return null;
    }
    try {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        downloadUrl = url;
        return url;
    } catch {
        // Object URLs are unavailable in this environment; the page reports no download instead of a dead link.
        downloadUrl = null;
        return null;
    }
}

function revokeDownload(): void {
    if (downloadUrl !== null) {
        URL.revokeObjectURL(downloadUrl);
        downloadUrl = null;
    }
}

/** JSON-safe forms of the inspector and diagnostic records, so the entry does not export browser-layer types. */
interface InspectorOutcomeShape {
    ok: boolean;
    text: string;
    totalChars: number;
    shownChars: number;
    truncated: boolean;
    code: string | null;
    /** R1 F06: characters the aggregate byte budget left out of the view. */
    charsOmitted: number;
    /** R1 F06: serialized size of this response as published. */
    responseBytes: number;
}

interface DiagnosticShape {
    kind: string;
    code: string | null;
    detail: string;
    snapshotGeneration: number | null;
    projectionGeneration: number | null;
}

/** Re-exported so the page can label a refusal without importing the code vocabulary separately. */
export function playgroundCodeText(code: PlaygroundCode): string {
    return codeText(code);
}
