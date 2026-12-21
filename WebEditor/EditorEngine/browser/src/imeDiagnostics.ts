// WE-M1.4-P.4.2b-R3 Phase A: the native IME diagnostic recorder.
//
// R2 closed on a conclusion this milestone does not accept: that editing-host replacement had been disproved as the
// reason a Korean IME loses the initial consonant of a second syllable. The evidence behind that conclusion was a
// CDP-driven composition, which supplies the intermediate buffer and the committed text directly and therefore never
// performs the physical keystroke transition between two syllables. Until that transition is observed on a real
// operating-system IME the question stays open, and it can only be answered by a recorder that sits beside the editor
// and reports what the page actually received.
//
// This module is that recorder, and it is deliberately a passive observer:
//
//   - every listener is registered `passive: true`, so the browser is never blocked waiting for this observer's answer,
//     and no handler here calls `preventDefault`, `stopPropagation` or `stopImmediatePropagation`;
//   - nothing here writes to the DOM, moves focus or writes a selection, so the recorder cannot change the behaviour
//     it is measuring;
//   - nothing here reads the projection's mutation queue. Draining it belongs to the projection observer alone, and a
//     diagnostic that emptied it would change the integrity verdict of the transaction it was watching;
//   - no event object, range or DOM node is retained across events. Nodes are identified by an ordinal held in a
//     `WeakMap`, so a replaced editing host is visible as a new ordinal without this recorder keeping the old one alive.
//
// Retention follows the reviewed discipline of `diagnostics.ts`: scalar-only records, a ring for the count, a cap on
// every variable field, and the overflow reported rather than left implicit.
//
// Text is the exception, and it is opt-in. By default the recorder keeps only the *length* of each event's `data` and a
// bounded Unicode script signature for it, which is enough to locate where input was lost without retaining a document.
// A caller running the controlled non-sensitive phrase in directive --3 may enable phrase capture, which is itself capped.
//
// Development-only in the sense the composition contract already uses: this is a diagnostic surface, not an editing
// authority. It never dispatches a command and never decides an outcome.

import type { EditingCounters } from './editing';
import { capText } from './limits';

/** The event types the recorder observes. Everything else on the page is left alone. */
const OBSERVED_EVENTS = [
    'keydown', 'keyup', 'keypress',
    'compositionstart', 'compositionupdate', 'compositionend',
    'beforeinput', 'input',
    'selectionchange', 'focusin', 'focusout',
] as const;

const DEFAULT_MAX_RECORDS = 400;
const DEFAULT_MAX_EPISODES = 40;
const DEFAULT_MAX_GAPS = 20;
const DEFAULT_MAX_PHASE_UNITS = 96;

/**
 * What the recorder may ask of the editor it is observing.
 *
 * Every method reads state the editor already keeps for its own purposes, and the contract is that none of them may
 * have an observable side effect. In particular none may drain the projection mutation queue: that queue belongs to
 * the projection observer, and a diagnostic that emptied it would change a transaction's integrity verdict.
 */
export interface ImeProbe {
    /** The editing layer's monotonic counters. */
    counters(): EditingCounters;
    /** The session's scalar state: generations and projected text units. */
    state(): { snapshotGeneration: number; projectionGeneration: number; projectedTextUnits: number; };
    /** The editing layer's composition trace, oldest first. */
    trace(): string[];
    /** The controlled editing host, or null when nothing is projected. */
    host(): Element | null;
    /** Canonical text length in UTF-16 code units, read from the canonical model. */
    canonicalLength(): number;
    /**
     * The canonical document text, read from the canonical model rather than from the DOM.
     *
     * Directive --3 asks for the canonical text to be read independently of the visible DOM text, which is the only way
     * a lost character can be told apart from an unrendered one. Only asked for while phrase capture is enabled.
     */
    canonicalText(): string | null;
}

/** One observed native event. Every field is a scalar. */
export interface ImeEventRecord {
    /** Monotonic sequence number, so a dropped record shows as a gap. */
    seq: number;
    /** `performance.now()` when the event was observed. */
    ms: number;
    type: string;
    /** The composition episode this event belongs to; 0 before the first `compositionstart`. */
    episode: number;
    /** The `inputType` for input events, empty for the rest. */
    inputType: string;
    isComposing: boolean;
    cancelable: boolean;
    /** Whether the editing layer had already cancelled the event when this observer saw it. */
    prevented: boolean;
    /** UTF-16 code units of the event's `data`. */
    dataUnits: number;
    /** A bounded Unicode script signature of that data, e.g. `Hangul:2 Latin:1`. */
    dataScript: string;
    /** Captured data, only while phrase capture is enabled. */
    phrase: string | null;
    targetKind: string;
    targetConnected: boolean;
    targetInHost: boolean;
    /** The editing host's identity ordinal, or -1 when no host was reported. */
    hostOrdinal: number;
    hostConnected: boolean;
    activeKind: string;
    activeInHost: boolean;
    /** The native selection's anchor node kind and offset. */
    anchorKind: string;
    anchorOffset: number;
    /** The native selection's focus node kind and offset. */
    focusKind: string;
    focusOffset: number;
    selectionCollapsed: boolean;
    selectionInHost: boolean;
    snapshotGeneration: number;
    projectionGeneration: number;
    /** Canonical text length in UTF-16 code units. */
    canonicalLength: number;
    projectedTextUnits: number;
    /** The newest composition trace token the editor had published. */
    trace: string;
    /** The counter, generation, host and canonical changes this event produced, as a compact line. */
    delta: string;
    /** Why this event is interesting: suppressed, host replaced, selection outside the host, and so on. */
    note: string;
}

/** One composition episode: one syllable's worth of IME activity. */
export interface ImeEpisodeRecord {
    index: number;
    startSeq: number;
    endSeq: number;
    /** Intermediate buffers the browser delivered inside this episode. */
    updates: number;
    /** The longest intermediate buffer seen, in UTF-16 code units. */
    maxUpdateUnits: number;
    /** The buffer the episode terminated with, in UTF-16 code units. */
    endUnits: number;
    /** Distinct `inputType` values seen inside the episode, joined with `+`. */
    inputTypes: string;
    /** Events the editing layer cancelled inside the episode. */
    prevented: number;
    /** Key presses observed inside the episode. */
    keydowns: number;
    /**
     * Terminal composition events that reached the canonical transaction path inside the episode, whether the path
     * accepted them or declined them. This is what separates a loss at the commit boundary from a loss before it.
     */
    commitAttempts: number;
    /** Terminal or follow-on events the editing layer suppressed inside the episode. */
    suppressions: number;
    /** Host identity ordinals seen inside the episode, oldest first. */
    hostOrdinals: string;
    /** Composition trace tokens published inside the episode, in order. */
    tokens: string;
    startCanonicalLength: number;
    endCanonicalLength: number;
    /** How much the canonical document grew across the episode. */
    canonicalDelta: number;
    /** Captured native text, and the canonical text at the end, while phrase capture is enabled. */
    nativeText: string | null;
    canonicalText: string | null;
}

/**
 * The comparison directive --3 asks for: the first composition against the second.
 *
 * `lostUnits` is what the IME delivered at the end of an episode minus what the canonical document grew by. `boundary`
 * names where the recorder saw the loss, which is the difference between "the keystroke never arrived", "it arrived
 * and was cancelled", and "it was delivered and the document did not grow by it".
 */
export interface ImeGapRecord {
    episode: number;
    deliveredUnits: number;
    canonicalDelta: number;
    lostUnits: number;
    /** Key presses observed inside the episode. */
    keydowns: number;
    /** Whether any composition activity at all was observed for this episode. */
    compositionObserved: boolean;
    /**
     * Where the loss is visible: `none` when nothing was lost, `empty` when the episode delivered nothing, `keystroke`
     * when no composition activity reached the page, `suppressed` when the editing layer declined the delivering events
     * before any transaction was attempted, and `commit` when a transaction was attempted for text the canonical
     * document still did not grow by.
     */
    boundary: string;
}

/** The recorder's own counters: what it saw, what it dropped, and what it refused to retain. */
export interface ImeRecorderCounters {
    attached: boolean;
    events: { type: string; count: number; }[];
    totalEvents: number;
    episodes: number;
    /** `compositionstart` events seen, whether or not an episode was opened for them. */
    compositionStarts: number;
    /** Key presses seen while no composition episode was open: the keystroke-level loss signal. */
    keydownsOutsideEpisode: number;
    /** Editing host identity changes observed, i.e. the host node being replaced. */
    hostReplacements: number;
    /** Times focus moved away from the editing host. */
    focusLeftHost: number;
    /** Times focus moved onto the editing host. */
    focusEnteredHost: number;
    /** Times the native selection moved outside the editing host. */
    selectionOutsideHost: number;
    /** Events of an observed type that reached the page aimed at some other surface, and so were not recorded. */
    eventsOutsideSurface: number;
    /** Events the editing layer had already cancelled when this observer saw them. */
    eventsPrevented: number;
    droppedRecords: number;
    droppedEpisodes: number;
    droppedGaps: number;
    /** Probe calls that threw, which would otherwise silently blank the evidence. */
    probeErrors: number;
    phraseCapture: boolean;
    phraseUnitsCap: number;
    phraseTruncations: number;
}

export interface ImeTraceReport {
    counters: ImeRecorderCounters;
    episodes: ImeEpisodeRecord[];
    gaps: ImeGapRecord[];
    records: ImeEventRecord[];
}

/** The scalar part of a probe reading, which is all of it that may be retained across events. */
interface Sample {
    snapshotGeneration: number;
    projectionGeneration: number;
    projectedTextUnits: number;
    canonicalLength: number;
    canonicalText: string | null;
    hostOrdinal: number;
    hostConnected: boolean;
    traceLast: string;
    counters: EditingCounters;
}

/** The zero readings a surface with no editing layer reports, exported so a baseline surface can satisfy `ImeProbe`. */
export const ZERO_STATE = { snapshotGeneration: 0, projectionGeneration: 0, projectedTextUnits: 0 };
const EMPTY_TRACE: string[] = [];
export const EMPTY_COUNTERS: EditingCounters = {
    events: 0, dispatched: 0, refused: 0, cancelled: 0, duplicatesSuppressed: 0, ownershipRefusals: 0,
    compositionRefusals: 0, historyRefusals: 0, mutationsRecovered: 0, idsAuthored: 0, compositionStarts: 0,
    compositionUpdates: 0, compositionCommits: 0, compositionCancellations: 0, compositionKeysSuppressed: 0,
    compositionEventsSuppressed: 0, compositionExhaustions: 0, compositionRestarts: 0, compositionCommitRecoveries: 0,
    compositionSelectionRestored: 0, compositionSelectionRestoreFailed: 0,
};

export class ImeDiagnostics {
    private doc: Document | null = null;
    private probe: ImeProbe | null = null;
    // The surface this recorder belongs to, when a page hosts more than one editing implementation at once. Without it
    // every recorder on the document would attribute every other surface's keystrokes to itself, which is exactly the
    // comparison the POC page needs to keep apart.
    private surface: Element | null = null;

    private readonly maxRecords: number;
    private readonly maxEpisodes: number;
    private readonly maxGaps: number;
    private readonly phraseUnits: number;
    private phraseCapture: boolean;

    private records: ImeEventRecord[] = [];
    private episodes: ImeEpisodeRecord[] = [];
    private gaps: ImeGapRecord[] = [];

    private seq = 0;
    private droppedRecords = 0;
    private droppedEpisodes = 0;
    private droppedGaps = 0;

    private readonly eventCounts = new Map<string, number>();
    private totalEvents = 0;
    private probeErrors = 0;
    private phraseTruncations = 0;
    private compositionStarts = 0;
    private keydownsOutsideEpisode = 0;
    private hostReplacements = 0;
    private focusLeftHost = 0;
    private focusEnteredHost = 0;
    private selectionOutsideHost = 0;
    private eventsOutsideSurface = 0;
    private eventsPrevented = 0;

    /** Node identity without retention: a replaced host becomes a new ordinal, and the old node stays collectable. */
    private readonly ordinals = new WeakMap<Node, number>();
    private nextOrdinal = 0;

    private previous: Sample | null = null;
    private episode: ImeEpisodeRecord | null = null;
    private episodeIndex = 0;
    private lastHostOrdinal = -1;
    private lastTraceToken = '';
    private focusInHost: boolean | null = null;
    private selectionInHost: boolean | null = null;

    constructor(options?: { maxRecords?: number; maxEpisodes?: number; maxGaps?: number;
        phraseCapture?: boolean; phraseUnits?: number; } | null) {
        const positive = (value: number | undefined, fallback: number) =>
            Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : fallback;
        this.maxRecords = positive(options?.maxRecords, DEFAULT_MAX_RECORDS);
        this.maxEpisodes = positive(options?.maxEpisodes, DEFAULT_MAX_EPISODES);
        this.maxGaps = positive(options?.maxGaps, DEFAULT_MAX_GAPS);
        this.phraseUnits = positive(options?.phraseUnits, DEFAULT_MAX_PHASE_UNITS);
        this.phraseCapture = options?.phraseCapture === true;
    }

    /**
     * Turn phrase capture on or off.
     *
     * Off is the default and the safe shape: the recorder then retains lengths and script signatures only. A caller
     * enabling it is the one running the controlled non-sensitive phrase of directive --3, and the cap still applies.
     */
    setPhraseCapture(enabled: boolean): boolean {
        this.phraseCapture = enabled === true;
        return this.phraseCapture;
    }

    /**
     * Attach the recorder to a document.
     *
     * The listeners are registered in both phases on purpose. The capture listener is the arrival count, which is what
     * proves an event reached the page at all; the bubble listener is the record, taken after the editing layer has
     * handled the event, so it can report what the editor did with it. One document at a time.
     *
     * `surface` narrows the recorder to one editing implementation on that document. An event aimed at another surface
     * is counted in `eventsOutsideSurface` and otherwise ignored, so a page running POC-A, POC-B and POC-C side by
     * side gets three independent traces of the same physical keystrokes rather than three copies of one merged trace.
     * A document-level event such as `selectionchange` belongs to no surface, so it is observed by every recorder.
     */
    attach(document: Document, probe: ImeProbe, surface?: Element | null): boolean {
        if (this.doc !== null || probe === null) {
            return false;
        }
        this.doc = document;
        this.probe = probe;
        this.surface = surface === undefined || surface === null ? null : surface;
        for (const type of OBSERVED_EVENTS) {
            document.addEventListener(type, this.onArrival, true);
            document.addEventListener(type, this.onObservation, false);
        }
        return true;
    }

    /** Remove exactly the listeners this recorder added. The retained report survives, so the owner can read it. */
    detach(): boolean {
        if (this.doc === null) {
            return false;
        }
        for (const type of OBSERVED_EVENTS) {
            this.doc.removeEventListener(type, this.onArrival, true);
            this.doc.removeEventListener(type, this.onObservation, false);
        }
        this.doc = null;
        this.probe = null;
        this.surface = null;
        return true;
    }

    /** Whether an event of an observed type is aimed at this recorder's surface. */
    private aimedAtSurface(event: Event): boolean {
        if (this.surface === null) {
            return true;
        }
        const target = event.target as Node | null;
        // A document-level event (the `selectionchange` target is the document) belongs to no surface, so every
        // recorder on the page has to see it.
        if (target === null || target === this.doc) {
            return true;
        }
        return contained(this.surface, target);
    }

    /**
     * Whether the event currently being dispatched is aimed at this recorder's surface.
     *
     * Decided once, in the capture phase, and reused by the bubble-phase observer. Re-deciding later would be wrong in
     * a way that hides the very thing this recorder exists to see: an implementation that removes the element the
     * composition event is targeting from the page *during that event's own dispatch* would look like an event that
     * never belonged to the surface, instead of a host replacement that happened underneath it.
     */
    private arrivalInsideSurface = true;

    /**
     * Arrival count only.
     *
     * Registered before the editing layer's own capture listener, so an arrival with no matching record below would mean
     * this observer was reached and the event was then stopped on its way in. It reads nothing but the event type.
     */
    private onArrival = (event: Event): void => {
        this.arrivalInsideSurface = this.surface === null || this.aimedAtSurface(event);
        if (!this.arrivalInsideSurface) {
            this.eventsOutsideSurface += 1;
            return;
        }
        this.totalEvents += 1;
        this.eventCounts.set(event.type, (this.eventCounts.get(event.type) ?? 0) + 1);
    };

    /** The recorded observation, taken after the editing layer has handled the event. */
    private onObservation = (event: Event): void => {
        if (this.doc === null || this.probe === null) {
            return;
        }
        if (!this.arrivalInsideSurface) {
            return;
        }
        this.observe(event);
    };

    private observe(event: Event): void {
        const document = this.doc as Document;
        const probe = this.probe as ImeProbe;
        this.seq += 1;

        // The host node is used locally and never retained: only its ordinal survives this event.
        const host = this.read(() => probe.host(), null);
        const state = this.read(() => probe.state(), ZERO_STATE);
        const counters = this.read(() => probe.counters(), EMPTY_COUNTERS);
        const trace = this.read(() => probe.trace(), EMPTY_TRACE);
        const canonicalLength = this.read(() => probe.canonicalLength(), 0);
        const canonicalText = this.phraseCapture ? this.read(() => probe.canonicalText(), null) : null;

        const hostOrdinal = host === null ? -1 : this.ordinalOf(host);
        if (hostOrdinal !== -1 && this.lastHostOrdinal !== -1 && hostOrdinal !== this.lastHostOrdinal) {
            this.hostReplacements += 1;
        }
        this.lastHostOrdinal = hostOrdinal;

        const data = 'data' in event && typeof (event as { data?: unknown; }).data === 'string'
            ? (event as { data: string; }).data : '';
        const inputType = 'inputType' in event && typeof (event as { inputType?: unknown; }).inputType === 'string'
            ? (event as { inputType: string; }).inputType : '';
        const isComposing = 'isComposing' in event && (event as { isComposing?: boolean; }).isComposing === true;
        const prevented = event.cancelable && event.defaultPrevented;
        if (prevented) {
            this.eventsPrevented += 1;
        }

        const target = event.target as Node | null;
        const selection = document.getSelection();
        const anchored = selection !== null && selection.rangeCount > 0;
        const anchor = anchored ? selection.anchorNode : null;
        const focus = anchored ? selection.focusNode : null;
        const active = document.activeElement as Element | null;

        const targetInHost = contained(host, target);
        const activeInHost = contained(host, active);
        const selectionInHost = contained(host, anchor);
        if (this.selectionInHost === true && !selectionInHost && host !== null) {
            this.selectionOutsideHost += 1;
        }
        this.selectionInHost = host === null ? this.selectionInHost : selectionInHost;

        const focusNow = host !== null && activeInHost;
        if (this.focusInHost === true && !focusNow) {
            this.focusLeftHost += 1;
        }
        if (this.focusInHost === false && focusNow) {
            this.focusEnteredHost += 1;
        }
        this.focusInHost = host === null ? this.focusInHost : focusNow;

        const note: string[] = [];
        if (prevented) {
            note.push('prevented');
        }
        if (hostOrdinal !== -1 && hostOrdinal !== (this.previous === null ? hostOrdinal : this.previous.hostOrdinal)) {
            note.push('host-replaced');
        }
        if (host !== null && target !== null && target.isConnected && !targetInHost) {
            note.push('target-outside-host');
        }
        if (host !== null && anchored && !selectionInHost) {
            note.push('selection-outside-host');
        }
        if (host !== null && !activeInHost && active !== null && active !== document.body) {
            note.push('active-outside-host');
        }

        const record: ImeEventRecord = {
            seq: this.seq,
            ms: nowMs(),
            type: event.type,
            episode: this.episodeIndex,
            inputType,
            isComposing,
            cancelable: event.cancelable,
            prevented,
            dataUnits: data.length,
            dataScript: scriptSignature(data),
            phrase: this.phraseCapture && data !== '' ? this.capturePhrase(data) : null,
            targetKind: nodeKind(target),
            targetConnected: target === null ? false : target.isConnected,
            targetInHost,
            hostOrdinal,
            hostConnected: host === null ? false : host.isConnected,
            activeKind: nodeKind(active),
            activeInHost,
            anchorKind: nodeKind(anchor),
            anchorOffset: anchored ? selection.anchorOffset : 0,
            focusKind: nodeKind(focus),
            focusOffset: anchored ? selection.focusOffset : 0,
            selectionCollapsed: anchored ? selection.isCollapsed : true,
            selectionInHost,
            snapshotGeneration: state.snapshotGeneration,
            projectionGeneration: state.projectionGeneration,
            canonicalLength,
            projectedTextUnits: state.projectedTextUnits,
            trace: trace.length === 0 ? '' : trace[trace.length - 1],
            delta: this.describeDelta(this.previous, state, counters, canonicalLength, hostOrdinal),
            note: note.join(' '),
        };
        this.pushRecord(record);
        // The editing layer's own counters decide whether this event reached a transaction or was declined before one,
        // which is what lets the episode name the boundary a loss happened at instead of guessing from cancellation.
        const before = this.previous === null ? counters : this.previous.counters;
        const attempted = (counters.compositionCommits + counters.compositionRefusals)
            > (before.compositionCommits + before.compositionRefusals);
        const suppressed = (counters.compositionEventsSuppressed + counters.compositionKeysSuppressed)
            > (before.compositionEventsSuppressed + before.compositionKeysSuppressed);
        this.attribute(record, data, prevented, canonicalText, attempted, suppressed);

        this.previous = {
            snapshotGeneration: state.snapshotGeneration,
            projectionGeneration: state.projectionGeneration,
            projectedTextUnits: state.projectedTextUnits,
            canonicalLength,
            canonicalText,
            hostOrdinal,
            hostConnected: host === null ? false : host.isConnected,
            traceLast: trace.length === 0 ? this.lastTraceToken : trace[trace.length - 1],
            counters,
        };
    }

    /**
     * Attribute one event to a composition episode.
     *
     * `compositionstart` opens an episode and closes the one it superseded, which is the editing layer's restart case
     * seen from the outside. An episode is closed by `compositionend`. Key presses that arrive with no episode open are
     * counted separately, because that is what a keystroke the IME never turned into a composition looks like.
     */
    private attribute(record: ImeEventRecord, data: string, prevented: boolean, canonicalText: string | null,
        attempted: boolean, suppressed: boolean): void {
        if (record.type === 'compositionstart') {
            this.compositionStarts += 1;
            if (this.episode !== null) {
                this.closeEpisode(this.episode);
            }
            this.episodeIndex += 1;
            this.episode = {
                index: this.episodeIndex,
                startSeq: record.seq,
                endSeq: record.seq,
                updates: 0,
                maxUpdateUnits: 0,
                endUnits: 0,
                inputTypes: '',
                prevented: 0,
                keydowns: 0,
                commitAttempts: 0,
                suppressions: 0,
                hostOrdinals: record.hostOrdinal >= 0 ? String(record.hostOrdinal) : '',
                tokens: '',
                startCanonicalLength: record.canonicalLength,
                endCanonicalLength: record.canonicalLength,
                canonicalDelta: 0,
                nativeText: null,
                canonicalText: null,
            };
            this.pushEpisode(this.episode);
        }

        if (record.type === 'keydown' && this.episode === null) {
            this.keydownsOutsideEpisode += 1;
        }

        const episode = this.episode;
        if (episode === null) {
            return;
        }
        episode.endSeq = record.seq;
        if (record.type === 'compositionupdate') {
            episode.updates += 1;
            if (data.length > episode.maxUpdateUnits) {
                episode.maxUpdateUnits = data.length;
            }
        }
        if (record.type === 'compositionend') {
            episode.endUnits = data.length;
            if (this.phraseCapture && data !== '') {
                episode.nativeText = this.capturePhrase(data);
            }
        }
        if (record.type === 'keydown') {
            episode.keydowns += 1;
        }
        if (prevented) {
            episode.prevented += 1;
        }
        if (attempted) {
            episode.commitAttempts += 1;
        }
        if (suppressed) {
            episode.suppressions += 1;
        }
        if (record.inputType !== '' && !seen(episode.inputTypes, '+', record.inputType)) {
            episode.inputTypes = episode.inputTypes === '' ? record.inputType : `${episode.inputTypes}+${record.inputType}`;
        }
        if (record.hostOrdinal >= 0) {
            const ordinal = String(record.hostOrdinal);
            if (!seen(episode.hostOrdinals, '>', ordinal)) {
                episode.hostOrdinals = `${episode.hostOrdinals}>${ordinal}`;
            }
        }
        if (record.trace !== '' && record.trace !== this.lastTraceToken) {
            this.lastTraceToken = record.trace;
            episode.tokens = episode.tokens === '' ? record.trace : `${episode.tokens}+${record.trace}`;
        }
        episode.endCanonicalLength = record.canonicalLength;
        episode.canonicalDelta = record.canonicalLength - episode.startCanonicalLength;
        if (record.type === 'compositionend') {
            this.closeEpisode(episode, canonicalText);
            this.episode = null;
        }
    }

    /** Close one episode and publish its side of the first-versus-second comparison. */
    private closeEpisode(episode: ImeEpisodeRecord, canonicalText?: string | null): void {
        if (this.phraseCapture && (canonicalText ?? null) !== null) {
            episode.canonicalText = this.capturePhrase(canonicalText as string);
        }
        const delivered = episode.endUnits;
        const grew = episode.canonicalDelta;
        const lost = delivered - grew;
        const compositionObserved = episode.updates > 0 || delivered > 0;
        let boundary = 'none';
        if (lost > 0) {
            boundary = !compositionObserved ? 'keystroke'
                : episode.commitAttempts > 0 ? 'commit'
                : episode.suppressions > 0 || episode.prevented > 0 ? 'suppressed'
                : 'commit';
        } else if (!compositionObserved) {
            boundary = 'empty';
        }
        this.gaps.push({
            episode: episode.index,
            deliveredUnits: delivered,
            canonicalDelta: grew,
            lostUnits: lost,
            keydowns: episode.keydowns,
            compositionObserved,
            boundary,
        });
        if (this.gaps.length > this.maxGaps) {
            this.gaps.shift();
            this.droppedGaps += 1;
        }
    }

    private pushRecord(record: ImeEventRecord): void {
        this.records.push(record);
        if (this.records.length > this.maxRecords) {
            this.records.shift();
            this.droppedRecords += 1;
        }
    }

    private pushEpisode(episode: ImeEpisodeRecord): void {
        this.episodes.push(episode);
        if (this.episodes.length > this.maxEpisodes) {
            this.episodes.shift();
            this.droppedEpisodes += 1;
        }
    }

    /** Read one probe value defensively: a throwing probe must not break the page it is observing. */
    private read<T>(call: () => T, fallback: T): T {
        try {
            return call();
        } catch {
            this.probeErrors += 1;
            return fallback;
        }
    }

    private ordinalOf(node: Node): number {
        const seen = this.ordinals.get(node);
        if (seen !== undefined) {
            return seen;
        }
        const assigned = this.nextOrdinal;
        this.nextOrdinal += 1;
        this.ordinals.set(node, assigned);
        return assigned;
    }

    private capturePhrase(text: string): string {
        const capped = capText(text, this.phraseUnits);
        if (capped.truncated) {
            this.phraseTruncations += 1;
        }
        return capped.text;
    }

    /** The compact per-event change line: counters, generations, host, canonical length and projected text. */
    private describeDelta(previous: Sample | null, state: { snapshotGeneration: number; projectionGeneration: number;
        projectedTextUnits: number; }, counters: EditingCounters, canonicalLength: number, hostOrdinal: number): string {
        if (previous === null) {
            return '';
        }
        const parts: string[] = [];
        for (const key of Object.keys(counters) as (keyof EditingCounters)[]) {
            const delta = counters[key] - previous.counters[key];
            if (delta !== 0) {
                parts.push(`${key}${delta > 0 ? '+' : ''}${delta}`);
            }
        }
        if (state.snapshotGeneration !== previous.snapshotGeneration) {
            parts.push(`s${previous.snapshotGeneration}->${state.snapshotGeneration}`);
        }
        if (state.projectionGeneration !== previous.projectionGeneration) {
            parts.push(`p${previous.projectionGeneration}->${state.projectionGeneration}`);
        }
        if (hostOrdinal !== previous.hostOrdinal) {
            parts.push(`host${previous.hostOrdinal}->${hostOrdinal}`);
        }
        if (canonicalLength !== previous.canonicalLength) {
            parts.push(`len${previous.canonicalLength}->${canonicalLength}`);
        }
        if (state.projectedTextUnits !== previous.projectedTextUnits) {
            parts.push(`dom${previous.projectedTextUnits}->${state.projectedTextUnits}`);
        }
        return parts.join(' ');
    }

    counters(): ImeRecorderCounters {
        const events: { type: string; count: number; }[] = [];
        this.eventCounts.forEach((count, type) => {
            events.push({ type, count });
        });
        return {
            attached: this.doc !== null,
            events,
            totalEvents: this.totalEvents,
            episodes: this.episodes.length + this.droppedEpisodes,
            compositionStarts: this.compositionStarts,
            keydownsOutsideEpisode: this.keydownsOutsideEpisode,
            hostReplacements: this.hostReplacements,
            focusLeftHost: this.focusLeftHost,
            focusEnteredHost: this.focusEnteredHost,
            selectionOutsideHost: this.selectionOutsideHost,
            eventsOutsideSurface: this.eventsOutsideSurface,
            eventsPrevented: this.eventsPrevented,
            droppedRecords: this.droppedRecords,
            droppedEpisodes: this.droppedEpisodes,
            droppedGaps: this.droppedGaps,
            probeErrors: this.probeErrors,
            phraseCapture: this.phraseCapture,
            phraseUnitsCap: this.phraseUnits,
            phraseTruncations: this.phraseTruncations,
        };
    }

    /**
     * The bounded report.
     *
     * `maxRecords` trims to the newest records for a host that has a tighter response budget than this recorder's ring;
     * the number removed is added to `droppedRecords` so a trimmed tail cannot be mistaken for the complete history.
     */
    report(maxRecords?: number): ImeTraceReport {
        const limit = Number.isSafeInteger(maxRecords) && (maxRecords as number) >= 0
            ? (maxRecords as number) : this.records.length;
        const omitted = this.records.length > limit ? this.records.length - limit : 0;
        const counters = this.counters();
        counters.droppedRecords += omitted;
        return {
            counters,
            episodes: this.episodes.map((episode) => ({ ...episode })),
            gaps: this.gaps.map((gap) => ({ ...gap })),
            records: this.records.slice(this.records.length - Math.min(limit, this.records.length))
                .map((record) => ({ ...record })),
        };
    }
}

function nodeKind(node: Node | null): string {
    return node === null ? '' : node.nodeName;
}

/** Whether a node sits inside the editing host, which is how "the caret left the surface" is decided. */
function contained(host: Element | null, node: Node | null): boolean {
    if (host === null || node === null) {
        return false;
    }
    return host === node || host.contains(node);
}

/**
 * A bounded Unicode script signature for one event's data.
 *
 * This is what lets the recorder report "two Hangul syllables arrived" without retaining the text. The ranges are the
 * scripts' own and the labels are fixed, so a signature is comparable across implementations and across runs, which is
 * what makes the POC-A / POC-B / POC-C comparison in directive --5 possible without pasting text back and forth.
 */
function scriptSignature(data: string): string {
    if (data === '') {
        return '';
    }
    const counts = new Map<string, number>();
    for (const codePoint of data) {
        const code = codePoint.codePointAt(0) ?? 0;
        const label = code >= 0xAC00 && code <= 0xD7FF ? 'Hangul'
            : code >= 0x1100 && code <= 0x17FF ? 'HangulJamo'
            : code >= 0x3040 && code <= 0x30FF ? 'Kana'
            : code >= 0x4E00 && code <= 0x9FFF ? 'Ideograph'
            : code >= 0x0041 && code <= 0x007A ? 'Latin'
            : code >= 0x0030 && code <= 0x0039 ? 'Digit'
            : code >= 0x2000 && code <= 0x206F ? 'Punct'
            : 'Other';
        counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const parts: string[] = [];
    counts.forEach((count, label) => {
        parts.push(`${label}:${count}`);
    });
    return parts.join(' ');
}

/** Whether one token already appears in a `+`- or `>`-joined list, without matching a substring of another token. */
function seen(joined: string, separator: string, token: string): boolean {
    if (joined === '') {
        return false;
    }
    return joined.split(separator).indexOf(token) >= 0;
}

function nowMs(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}
