// WE-M1.4-P.4.2b-R3 (Phase B): the entry point of the development-only IME proof-of-concept page.
//
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////
// WHAT THIS PAGE IS FOR
//
// The product owner has to be able to type the same Korean phrase into three different editing implementations in one
// sitting, on a real Windows keyboard, and see what each one did. Everything the comparison needs is on this page and
// nothing else is: no toolbar, no canonical document controls, no C# in the event path.
//
// The page is deliberately static once attached. The module builds the three surfaces and the readout; the page's own
// button asks the module for a comparison. There is no Blazor interop in the keystroke path, because a round trip
// through C# during typing is itself a perturbation of the thing under measurement.
//
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////
// WHAT IS NOT PROVED HERE
//
// A browser test that drives these surfaces through CDP shows what the engine does with a supplied composition buffer.
// It does not show what the Windows Korean IME does with a physical keystroke, and it is not accepted as native IME
// evidence (R3 §5). The numbers below are only meaningful once a person has typed into the three stages.
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////

import type { EngineModule } from '../../browser/src/index';
import {
    CurrentBehaviourSurface,
    NativeSurface,
    PersistentHostSurface,
} from './surfaces';

/** One surface's comparison row. Every value is read from that surface alone. */
export interface PocRow {
    id: string;
    label: string;
    mechanism: string;
    /** What the surface currently holds, read from its own authority. */
    text: string;
    textUnits: number;
    caretOffset: number;
    caretInSurface: boolean;
    /** The element kind currently carrying the editing attribute for this surface. */
    editableHostKind: string;
    /** Times this surface replaced its own editable host element. */
    hostReplacements: number;
    /** Times the recorder saw the host node it was given change identity. */
    hostReplacementsObserved: number;
    /** Times the session asked this surface to paint, split by whether it handed over a root at all. */
    paintsNull: number;
    paintsRoot: number;
    paintsAdopted: number;
    /** Times the engine had already taken this surface's own root off the page before the painter was called. */
    paintsDetached: number;
    episodes: number;
    compositionStarts: number;
    compositionUpdates: number;
    compositionEnds: number;
    keydowns: number;
    beforeinputs: number;
    inputs: number;
    selectionChanges: number;
    /** Key presses that arrived while no composition episode was open: the keystroke-level loss signal. */
    keydownsOutsideEpisode: number;
    focusLeftHost: number;
    focusEnteredHost: number;
    selectionOutsideHost: number;
    /** Events aimed at one of the other two surfaces, which this recorder deliberately ignored. */
    eventsOutsideSurface: number;
    eventsPrevented: number;
    probeErrors: number;
    /** What the canonical transaction engine did for this surface, or null when the surface has no engine. */
    canonicalCommits: number | null;
    canonicalRefusals: number | null;
    /** The composition trace tokens of the newest episode, oldest first. */
    lastTokens: string;
    /** The largest number of delivered units an episode lost, and where the recorder saw the loss. */
    maxLostUnits: number;
    gapBoundary: string;
    gapDetail: string;
}

/** The whole comparison: one row per surface, plus the honest note about what has and has not been measured. */
export interface PocReport {
    attached: boolean;
    rows: PocRow[];
    note: string;
}

/** How many events of one type this recorder saw. */
function countOf(events: { type: string; count: number; }[], type: string): number {
    for (const entry of events) {
        if (entry.type === type) {
            return entry.count;
        }
    }
    return 0;
}

/** The three surfaces, kept apart by name so a reader of the report cannot mix them up. */
interface PocSurfaceBundle {
    native: NativeSurface;
    current: CurrentBehaviourSurface;
    persistent: PersistentHostSurface;
}

class PocPage {
    private surfaces: PocSurfaceBundle;
    private readout: HTMLElement;

    constructor(container: HTMLElement, engine: EngineModule) {
        const doc = container.ownerDocument;
        const native = new NativeSurface(doc);
        const current = new CurrentBehaviourSurface(engine, doc);
        const persistent = new PersistentHostSurface(engine, doc);
        this.surfaces = { native, current, persistent };

        for (const surface of [native, current, persistent]) {
            container.appendChild(surface.stage);
        }

        const readout = doc.createElement('pre');
        readout.id = 'we-ime-poc-readout';
        readout.setAttribute('aria-live', 'polite');
        readout.textContent = 'Type into all three stages, then press Compare.';
        container.appendChild(readout);
        this.readout = readout;

        // The recorder is the only listener any of these surfaces adds, and it is attached to the document with a
        // surface filter, so each of the three traces names only its own stage's events.
        native.attach(doc);
        current.attach(doc);
        persistent.attach(doc);
    }

    dispose(): void {
        this.surfaces.native.dispose();
        this.surfaces.current.dispose();
        this.surfaces.persistent.dispose();
        // A detached page leaves nothing behind: the three stages and the readout go with the recorders, so a page
        // that re-attaches the proof of concept does not find a stale stage from the previous one.
        for (const surface of [this.surfaces.native, this.surfaces.current, this.surfaces.persistent]) {
            surface.stage.remove();
        }
        this.readout.remove();
    }

    /** The comparison, computed from the three recorders and each surface's own reads. */
    report(): PocReport {
        const rows: PocRow[] = [];
        for (const surface of [this.surfaces.native, this.surfaces.current, this.surfaces.persistent]) {
            const trace = surface.recorder.report(0);
            const counters = trace.counters;
            const caret = surface.caret();
            const host = surface.editableHost();
            const text = surface.text();
            const outcome = surface.compositionOutcome();
            const paints = surface.paintCalls();
            let maxLost = 0;
            let boundary = 'none';
            let detail = '';
            for (const gap of trace.gaps) {
                if (gap.lostUnits > maxLost) {
                    maxLost = gap.lostUnits;
                    boundary = gap.boundary;
                    detail = 'episode ' + gap.episode + ' delivered ' + gap.deliveredUnits +
                        ' unit(s), canonical grew by ' + gap.canonicalDelta;
                }
            }
            const lastEpisode = trace.episodes.length === 0 ? null : trace.episodes[trace.episodes.length - 1];
            rows.push({
                id: surface.id,
                label: surface.label,
                mechanism: surface.mechanism,
                text,
                textUnits: text.length,
                caretOffset: caret === null ? -1 : caret.offset,
                caretInSurface: caret === null ? false : caret.inSurface,
                editableHostKind: host === null ? 'none' : host.nodeName,
                hostReplacements: surface.hostReplacements(),
                hostReplacementsObserved: counters.hostReplacements,
                paintsNull: paints === null ? 0 : paints.null,
                paintsRoot: paints === null ? 0 : paints.root,
                paintsAdopted: paints === null ? 0 : paints.adopted,
                paintsDetached: paints === null ? 0 : paints.detached,
                episodes: counters.episodes,
                compositionStarts: counters.compositionStarts,
                compositionUpdates: countOf(counters.events, 'compositionupdate'),
                compositionEnds: countOf(counters.events, 'compositionend'),
                keydowns: countOf(counters.events, 'keydown'),
                beforeinputs: countOf(counters.events, 'beforeinput'),
                inputs: countOf(counters.events, 'input'),
                selectionChanges: countOf(counters.events, 'selectionchange'),
                keydownsOutsideEpisode: counters.keydownsOutsideEpisode,
                focusLeftHost: counters.focusLeftHost,
                focusEnteredHost: counters.focusEnteredHost,
                selectionOutsideHost: counters.selectionOutsideHost,
                eventsOutsideSurface: counters.eventsOutsideSurface,
                eventsPrevented: counters.eventsPrevented,
                probeErrors: counters.probeErrors,
                canonicalCommits: outcome === null ? null : outcome.commits,
                canonicalRefusals: outcome === null ? null : outcome.refusals,
                lastTokens: lastEpisode === null ? '' : lastEpisode.tokens,
                maxLostUnits: maxLost,
                gapBoundary: boundary,
                gapDetail: detail,
            });
        }
        return {
            attached: true,
            rows,
            note: 'Native Windows Korean IME acceptance is not measured by this page on its own. It is measured by a ' +
                'person typing the six R3 phrases into all three stages on the product owner\'s machine, and the result ' +
                'reported back to PL.',
        };
    }

    /** Render the comparison into the readout and return the same text. */
    compare(): string {
        const report = this.report();
        const lines: string[] = [];
        for (const row of report.rows) {
            lines.push(row.label);
            lines.push('  mechanism: ' + row.mechanism);
            lines.push('  committed text: ' + JSON.stringify(row.text) + ' (' + row.textUnits + ' units)');
            lines.push('  caret: ' + (row.caretInSurface
                ? 'offset ' + row.caretOffset + ' inside this surface'
                : 'outside this surface'));
            lines.push('  editable host: ' + row.editableHostKind +
                ' | replaced ' + row.hostReplacements + ' time(s) by this surface' +
                ' | ' + row.hostReplacementsObserved + ' identity change(s) observed');
            lines.push('  events: keydown ' + row.keydowns + ' | compositionstart ' + row.compositionStarts +
                ' | compositionupdate ' + row.compositionUpdates + ' | compositionend ' + row.compositionEnds +
                ' | beforeinput ' + row.beforeinputs + ' | input ' + row.inputs +
                ' | selectionchange ' + row.selectionChanges);
            lines.push('  episodes: ' + row.episodes + ' | keydowns outside an episode: ' + row.keydownsOutsideEpisode +
                ' | focus left host ' + row.focusLeftHost + ' | focus entered host ' + row.focusEnteredHost +
                ' | selection outside host ' + row.selectionOutsideHost);
            lines.push('  canonical: ' + (row.canonicalCommits === null
                ? 'no engine on this surface'
                : 'commits ' + row.canonicalCommits + ', refusals ' + row.canonicalRefusals));
            lines.push('  lost units: ' + row.maxLostUnits + ' at boundary ' + row.gapBoundary +
                (row.gapDetail === '' ? '' : ' (' + row.gapDetail + ')'));
            lines.push('  trace of the newest episode: ' + row.lastTokens);
            lines.push('  other surfaces: ' + row.eventsOutsideSurface + ' event(s) ignored' +
                ' | prevented: ' + row.eventsPrevented + ' | probe errors: ' + row.probeErrors);
            lines.push('');
        }
        lines.push(report.note);
        const text = lines.join('\n');
        this.readout.textContent = text;
        return text;
    }
}

let page: PocPage | null = null;

/**
 * Build the three surfaces inside the page's container and arm one passive recorder per surface.
 *
 * Returns false when the page is already attached, so a double attach cannot leave two sets of stages, two sets of
 * sessions or six recorders on one document.
 */
export function weImePocAttach(container: HTMLElement, engine: EngineModule): boolean {
    if (page !== null) {
        return false;
    }
    page = new PocPage(container, engine);
    return true;
}

/** Ask the page for its comparison, and put it in the readout. */
export function weImePocCompare(): string {
    return page === null ? 'the proof-of-concept page is not attached' : page.compare();
}

/** The same comparison in structured form, for a test or a developer console. */
export function weImePocReport(): PocReport | null {
    return page === null ? null : page.report();
}

/** Release the three surfaces and their recorders. */
export function weImePocDetach(): boolean {
    if (page === null) {
        return false;
    }
    page.dispose();
    page = null;
    return true;
}
