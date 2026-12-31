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

import { EngineModule, isEngineModule, utf8Length, DEFAULT_ALLOWANCES, capText, PlaygroundCode, codeText } from '../../browser/src/index';
import {
    PlaygroundHost, HostOutcome, HostSummary, ProbeReport, SelectionReport,
    FormatReport, ToolbarReport, EditingReport, ClipboardReport, HistoryReport, HistoryStateReport,
    fitFindingsList, fitTextResponse, wrapperBytes,
} from './host';
import type { PerformancePanel } from './perfPanel';

/** The one host the page drives. A page has one Playground, so a second attach of the same page reuses it. */
let host: PlaygroundHost | null = null;
let hostEngineUrl: string | null = null;

/**
 * CP0 C02: the lifecycle counter.
 *
 * R1 F05 counted attaches, and that is not enough: an attach whose engine import is in flight has published nothing,
 * so a disposal during that window has no host to replace and no counter to move. Every attach attempt and every
 * disposal path moves this counter, which makes "has my attempt been superseded?" one question that covers both.
 */
let lifecycleSequence = 0;
/**
 * CP0 C02: the attachment the current host was published under.
 *
 * The token is issued by the page rather than by this module, because an attach that has not returned has given the
 * page nothing to hold. Carrying it lets a disposal invalidate an in-flight attach, and lets an obsolete component's
 * delayed disposal be refused instead of releasing a newer component's host.
 */
let hostToken: string | null = null;
/**
 * CP0 C02: the element the current host was published into.
 *
 * Identity is the node, not the name: a replacement container carrying the same id is a different element, and a
 * detached element with the right id is no longer in the page.
 */
let hostContainerElement: HTMLElement | null = null;
/**
 * The token of the most recent attach attempt, published or still in flight.
 *
 * This is what makes disposal answerable while nothing is published: the attachment that started the pending attach
 * may release it, and any other caller is refused.
 */
let lastAttachment: string | null = null;
/**
 * The attach attempt that is still in flight, if any.
 *
 * Distinguishing "a disposal may release this pending attach" from "this Playground was already detached" is what keeps
 * the accepted post-detach contract (a repeat detach is a `notAttached` refusal) while still letting a disposal
 * invalidate an attachment whose engine import has not resolved.
 */
let pendingAttachment: string | null = null;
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
 * CP0 C03: the fixed cost of the envelopes these commands publish.
 *
 * `responseBytes` is only an upper bound on the response if the discriminator and the field that names the payload
 * are counted too, so each shape's wrapper is measured once with the same encoder the fitters use.
 */
const EXPORT_WRAPPER_BYTES = wrapperBytes('export', null);
const INSPECT_WRAPPER_BYTES = wrapperBytes('inspect', 'inspect');

/**
 * CP0 C03: bound a refusal line.
 *
 * Most refusal details are constants, but several are built from a caller-supplied name - a command, a container id,
 * a sample name - and none of those is bounded by anything else. They are cut to the diagnostic payload allowance,
 * the same gate every other diagnostic field uses, and the cut is reported rather than left to the reader's guess.
 */
function refusal(code: PlaygroundCode, detail: string): { kind: 'refusal'; code: string; detail: string; detailTruncated: boolean } {
    const bound = host === null
        ? DEFAULT_ALLOWANCES.maxDiagnosticPayloadChars
        : host.diagnosticPayloadBound();
    const capped = capText(detail, bound);
    return { kind: 'refusal', code: codeText(code), detail: capped.text, detailTruncated: capped.truncated };
}

/** The same bound applied to an attach failure, which is reported through its own `error` field. */
function refusalText(detail: string): string {
    const bound = host === null
        ? DEFAULT_ALLOWANCES.maxDiagnosticPayloadChars
        : host.diagnosticPayloadBound();
    return capText(detail, bound).text;
}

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
    hostContainerElement = null;
    hostToken = null;
    // CP0 C02: releasing the host also invalidates an attach that is still in flight. This is the case the R1
    // attach counter could not see - nothing had been published, so there was no host for a newer attach to replace.
    lifecycleSequence += 1;
    disconnectLifecycleGuard();
}

function disconnectLifecycleGuard(): void {
    if (lifecycleObserver !== null) {
        lifecycleObserver.disconnect();
        lifecycleObserver = null;
    }
}

/**
 * Watch for the page taking the stage away, which is what component disposal and navigation look like in the DOM.
 *
 * CP0 C02: the guard is bound to one attachment. A guard left behind by an obsolete attachment disconnects itself
 * rather than releasing whatever host happens to be current, so a delayed teardown cannot take a newer page's
 * Playground off the page.
 */
function installLifecycleGuard(container: HTMLElement, token: string): void {
    disconnectLifecycleGuard();
    lifecycleObserver = new MutationObserver(() => {
        if (hostToken !== token) {
            disconnectLifecycleGuard();
            return;
        }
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
 *
 * CP0 C02: the page also supplies an attachment token. It has to come from the page, because an attach whose engine
 * import is still in flight has returned nothing the page could hold, and a component disposed during that window
 * still has to be able to invalidate it.
 */
export async function wePlaygroundAttach(
    engineModuleUrl: string,
    containerId: string,
    attachment: string | null,
): Promise<HostSummary & { attachedNow: boolean; error: string | null }> {
    if (attachment === null || attachment === '') {
        return {
            ...(host === null ? emptySummary() : host.summary()),
            attachedNow: false,
            error: 'attach needs an attachment token',
        };
    }

    const container = document.getElementById(containerId);
    if (container === null) {
        // CP0 C03: the container id comes from the page, so this is the one attach failure whose text is caller-derived
        // and therefore needs the same per-field bound every other diagnostic field gets.
        return {
            ...(host === null ? emptySummary() : host.summary()),
            attachedNow: false,
            error: refusalText('no container element with id ' + containerId),
        };
    }

    const attempt = lifecycleSequence + 1;
    lifecycleSequence = attempt;
    lastAttachment = attachment;
    pendingAttachment = attachment;

    const engine = await engineAt(engineModuleUrl);

    // CP0 C02: the page moved on while the module import was in flight - it disposed its component, navigated away,
    // or started a newer attach. Nothing is created, disposed or published.
    if (attempt !== lifecycleSequence) {
        if (pendingAttachment === attachment) {
            pendingAttachment = null;
        }
        return {
            ...(host === null ? emptySummary() : host.summary()),
            attachedNow: false,
            error: 'a newer attach or a disposal superseded this one',
        };
    }

    // CP0 C02: the element the page named may no longer be in the page, and an element carrying the same id is not
    // necessarily the element the page meant. The recheck is against the node, immediately before publication.
    if (!container.isConnected || document.getElementById(containerId) !== container) {
        if (pendingAttachment === attachment) {
            pendingAttachment = null;
        }
        return {
            ...(host === null ? emptySummary() : host.summary()),
            attachedNow: false,
            error: 'the container element is no longer in the page',
        };
    }

    // The same attachment of the same page reattaches to the same host. The comparison is the element and the token,
    // not the id string, so a replacement container is recognised as a replacement.
    if (host !== null && hostEngineUrl === engineModuleUrl && hostToken === attachment && hostContainerElement === container) {
        pendingAttachment = null;
        return { ...host.summary(), attachedNow: false, error: null };
    }

    // R1 F05: a replaced host is disposed rather than dropped. Otherwise its snapshot, its projection DOM, its engine
    // root and its file listener would stay alive behind a module reference nobody can reach.
    if (host !== null) {
        host.detach();
    }

    revokeDownload();
    pendingAttachment = null;
    host = new PlaygroundHost(engine);
    hostEngineUrl = engineModuleUrl;
    hostContainerElement = container;
    hostToken = attachment;
    detachedSummary = null;
    const attached = host.attach(container);
    installLifecycleGuard(container, attachment);
    return { ...host.summary(), attachedNow: attached, error: null };
}

/**
 * Run one document control.
 *
 * Unknown commands are refused with a code rather than ignored, so a typo in the page shows up as a visible refusal
 * instead of a silent no-op.
 *
 * CP0 C02: `attachment` is the token the caller's attach used. It is checked for `detach`, which is the one command
 * that has to be answerable when no host is published, because the attachment it would release may still be in
 * flight.
 */
export async function wePlaygroundCommand(
    engineModuleUrl: string,
    command: string,
    argument: string | null,
    attachment: string | null,
): Promise<
    | { kind: 'outcome'; outcome: HostOutcome }
    | { kind: 'summary'; summary: HostSummary }
    | { kind: 'export'; ok: boolean; bytes: number; chars: number; preview: string; previewChars: number; previewTruncated: boolean; name: string; downloadUrl: string | null; findings: string[]; findingsOmitted: number; responseBytes: number }
    | { kind: 'inspect'; inspect: InspectorOutcomeShape }
    | { kind: 'samples'; samples: { name: string; description: string }[] }
    | { kind: 'probe'; probe: ProbeReport }
    | { kind: 'selection'; selection: SelectionReport }
    | { kind: 'format'; format: FormatReport }
    | { kind: 'toolbar'; toolbar: ToolbarReport }
    | { kind: 'editing'; editing: EditingReport }
    | { kind: 'clipboard'; clipboard: ClipboardReport }
    | { kind: 'history'; history: HistoryReport }
    | { kind: 'history-state'; historyState: HistoryStateReport }
    | { kind: 'palette'; palette: { color: string[]; highlight: string[] } }
    | { kind: 'diagnostics'; diagnostics: DiagnosticShape[]; diagnosticsTotal: number; diagnosticsRetained: number; diagnosticsDropped: number; diagnosticsOmitted: number; diagnosticsBytes: number }
    | { kind: 'performance'; performance: PerformancePanel }
    | { kind: 'performance-clear'; performanceClear: { ok: true; cleared: number; basis: string } }
    | { kind: 'refusal'; code: string; detail: string; detailTruncated: boolean }
> {
    // CP0 C02: disposal is handled before the attached guard, and before the engine-URL guard, because an obsolete
    // component may hold a different engine URL and may be disposing while a newer attachment has not published
    // yet. Ownership is decided by the token, not by what happens to be current.
    if (command === 'detach') {
        if (host !== null) {
            if (hostEngineUrl !== engineModuleUrl || hostToken !== attachment) {
                // An obsolete component: the host now in force belongs to a newer attachment and is left alone.
                return refusal('staleGeneration', 'this component no longer owns the Playground host');
            }
            const detached = host.detach();
            const summary = host.summary();
            if (detached) {
                revokeDownload();
                disconnectLifecycleGuard();
                host = null;
                hostEngineUrl = null;
                hostContainerElement = null;
                hostToken = null;
                detachedSummary = summary;
                // CP0 C02: the counter moves even though the host was already released, so an attach that is still
                // importing its engine module cannot publish afterwards.
                lifecycleSequence += 1;
            }
            return { kind: 'summary', summary };
        }

        // Nothing is published, but an attachment may still be in flight. Only the caller that started that attachment
        // may release it; an obsolete component's delayed disposal is refused rather than disturbing the newer attachment.
        if (pendingAttachment !== null) {
            if (attachment !== pendingAttachment) {
                return refusal('staleGeneration', 'this component no longer owns the Playground host');
            }

            // The caller owns the pending attachment. Releasing it means invalidating it: the pending attach's own
            // post-import recheck turns it into a refusal, so no host is ever published for it. A disposal that lands
            // before anything was published still leaves the page needing a final state to render, so the cached
            // summary the detached page reads is filled in with the empty one rather than left null and turning the
            // page's status read into a refusal.
            lifecycleSequence += 1;
            pendingAttachment = null;
            detachedSummary = detachedSummary ?? emptySummary();
            return { kind: 'summary', summary: detachedSummary };
        }

        // Accepted post-detach contract: with no live host and no attachment in flight, a further detach is a refusal
        // rather than a second disposal, and the counter stays where it is.
        return refusal('notAttached', 'the Playground is not attached');
    }

    if (host === null || hostEngineUrl !== engineModuleUrl) {
        // After a detach the page still has to render its own final state, so one command is still answerable from
        // the cached summary. Everything else is refused rather than silently re-attaching.
        if (detachedSummary !== null && command === 'summary') {
            return { kind: 'summary', summary: detachedSummary };
        }
        return refusal('notAttached', 'the Playground is not attached');
    }

    switch (command) {
        case 'new':
            return { kind: 'outcome', outcome: host.newDocument() };
        case 'open':
            if (argument === null) {
                return refusal('documentRefused', 'open needs document text');
            }
            return { kind: 'outcome', outcome: host.openText(argument) };
        case 'openSupplied':
            return { kind: 'outcome', outcome: host.openSuppliedText() };
        // WE-M1.4-P.4.1-R1 (WP3): the page's sample control is a dropdown, and C# never learns which option was chosen,
        // so a missing name is not an error - it means "open whatever the dropdown currently holds". host.openSample
        // reads the selector for the empty name and refuses if it holds nothing.
        case 'sample':
            return { kind: 'outcome', outcome: host.openSample(argument ?? '') };
        case 'refresh':
            return { kind: 'outcome', outcome: host.refresh() };
        case 'export': {
            const exported = host.exportText();
            // CP0 C03: a download is offered only for a successful, complete canonical serialization. A failed or
            // truncated export must not hand the developer a file they would reasonably believe is the document.
            // The previous export's URL is revoked first, so a refusal cannot leave a stale download on the page.
            revokeDownload();
            const url = exported.ok && !exported.truncated ? offerDownload(exported.text) : null;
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
            // R1 F06: the canonical text leaves as an object URL and is never cut. What is bounded is the response
            // beside it - the preview and the findings - which is the part that crosses into C#.
            // CP0 C03: the measurement includes this response's discriminator and wrapper, so responseBytes bounds
            // the whole browser-to-host message rather than only the record inside it.
            if (!fitFindingsList(envelope, host.responseBudget(), EXPORT_WRAPPER_BYTES)) {
                // The preview is the only variable field left once the findings are trimmed. Dropping it keeps the
                // scalars and the download intact and says so, rather than publishing an oversized response.
                envelope.preview = '';
                envelope.previewChars = 0;
                envelope.previewTruncated = true;
                fitFindingsList(envelope, host.responseBudget(), EXPORT_WRAPPER_BYTES);
            }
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
            if (!fitTextResponse(envelope, host.responseBudget(), INSPECT_WRAPPER_BYTES)) {
                // Shortening the text cannot rescue this record - the fixed part alone exceeds the budget - so the
                // inspector's own overflow shape is published instead: nothing shown, the total still reported, and
                // the code that already means "this view did not fit".
                envelope.ok = false;
                envelope.text = '';
                envelope.shownChars = 0;
                envelope.truncated = inspected.totalChars > 0;
                envelope.code = codeText('inspectorOverflow');
                fitTextResponse(envelope, host.responseBudget(), INSPECT_WRAPPER_BYTES);
            }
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
                return refusal('notAttached', 'bindFile needs a file control id');
            }
            return { kind: 'outcome', outcome: host.bindFileInput(argument) };
        case 'openFile':
            return { kind: 'outcome', outcome: await host.openFile() };
        case 'probe':
            // P.2b: one coordinate probe. The page only clicks the button - the request is read from the page's own
            // control and the report is scalars only, so no coordinate comes in through C# and no node, provenance
            // record, coordinate index or engine handle goes out (directive section 11).
            return { kind: 'probe', probe: host.probe() };
        case 'selection':
            // P.2c WP6: one selection interaction plus the bounded inspector record. As with the probe, the page only
            // clicks the button: the request is read from the page's own control, and the report is scalars only, so no
            // key press, DOM node, snapshot, coordinate index or engine handle crosses the interop boundary in either
            // direction (directive section 11).
            return { kind: 'selection', selection: host.selection() };
        // ------------------------------------------------------------------ P.3: controlled editing
        //
        // The editing commands follow the same rule as the probe and selection commands: the page names a control and
        // clicks a button, and everything that is document content - a colour, an href - is read from the page's own
        // element inside the browser layer. No colour value, no href and no mark payload crosses the interop boundary in
        // either direction, and what comes back is a bounded scalar record.
        case 'editOn':
            return { kind: 'outcome', outcome: host.setEditing(true) };
        case 'captureTarget':
            // P.3 §7.2: a diagnostic that retains the current selection as a command target, so a later document
            // replacement can be shown to invalidate it. No selection crosses the boundary in either direction.
            return { kind: 'outcome', outcome: host.captureTarget() };
        case 'editOff':
            return { kind: 'outcome', outcome: host.setEditing(false) };
        case 'editing':
            return { kind: 'editing', editing: host.editingReport() };
        // WE-M1.5-C WP2: the two history controls. The command names no target, no direction and no document content - the
        // page only says which of the two buttons was pressed - and the host routes both through the same session
        // operation the Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z shortcuts reach, so neither affordance has a path of its own to
        // drift from the other.
        case 'undo':
            return { kind: 'history', history: host.undo() };
        case 'redo':
            return { kind: 'history', history: host.redo() };
        case 'history-state':
            // WE-M1.5-D WP3: the history state without an operation. Every field is a scalar the session already
            // publishes, so the record has a fixed size whatever the history holds, and the retained groups themselves
            // stay inside the session rather than crossing into the diagnostics envelope.
            return { kind: 'history-state', historyState: host.historyState() };
        case 'format':
            if (argument === null || argument.length === 0) {
                return refusal('commandUnknown', 'the formatting command needs a mark kind');
            }
            return { kind: 'format', format: host.format(argument) };
        case 'formatStyle': {
            // `underline:dotted`, `strike:double` - the accepted mark vocabulary is parsed here and refused by the
            // formatting layer when the style is outside it, so the page cannot invent a mark property (directive §6.1).
            const styleArgument = argument ?? '';
            const separator = styleArgument.indexOf(':');
            const kind = separator < 0 ? styleArgument : styleArgument.slice(0, separator);
            const style = separator < 0 ? '' : styleArgument.slice(separator + 1);
            if (kind !== 'underline' && kind !== 'strike') {
                return refusal('commandUnknown', 'the styled formatting command needs underline or strike');
            }
            return {
                kind: 'format',
                format: host.formatStyle(kind, style === 'double' ? '' : style, style === 'double'),
            };
        }
        case 'color': {
            // The colour itself is read from the page's own select control; the argument only says which of the two
            // controls to read. An empty select value means "remove the existing colour", which is the removal option
            // directive §6.3 asks for.
            if (argument !== 'color' && argument !== 'highlight') {
                return refusal('commandUnknown', 'the colour command needs color or highlight');
            }
            return { kind: 'format', format: host.formatColor(argument, host.colorControlValue(argument)) };
        }
        case 'link':
            return { kind: 'format', format: host.formatLink(host.linkControlValue()) };
        case 'clearFormat':
            return { kind: 'format', format: host.clearFormatting() };
        case 'toolbar':
            return { kind: 'toolbar', toolbar: host.toolbarReport() };
        case 'clipboard':
            return { kind: 'clipboard', clipboard: host.clipboardReport() };
        case 'palette':
            // P.3 §6.3: the page renders its colour options from this list rather than restating the palette in C#, so
            // the controls cannot drift from the values the renderer is verified to display.
            return { kind: 'palette', palette: host.palette() };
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
        case 'performance':
            // WE-M1.4-P.4.3 §3: the seven-stage panel. The rows are the contract's stage vocabulary, so the payload
            // has a fixed size and the response budget is measured rather than assumed; every field is a count, a
            // duration or a label this layer owns, so no document content and no engine object crosses the boundary.
            return { kind: 'performance', performance: host.performanceReport() };
        case 'performance-clear':
            // WE-M1.4-P.4.3 §3: the same inspector with its window emptied, so a measurement run can isolate one
            // batch of interactions. The count says what was dropped; nothing about those samples is kept.
            return { kind: 'performance-clear', performanceClear: host.clearPerformanceSamples() };
        case 'summary':
            return { kind: 'summary', summary: host.summary() };
        default:
            // CP0 C02: `detach` never reaches the switch - it is answered by the ownership check above, so it stays
            // available when no host is published. `commandUnknown` is the only way this arm is reached.
            return refusal('commandUnknown', 'unknown Playground command ' + command);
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
        editing: false,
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
